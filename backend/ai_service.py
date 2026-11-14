"""AI persistence/approval policy. Network calls are outside these transactions."""

import hashlib

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select

from backend.ai_context import merge_scope, require_scope, retrieve_context
from backend.ai_schemas import GeneratedAnswer, GeneratedPlan, Intelligence
from backend.models import AIConversation, AIMessage, AIProposal, User
from backend.projects import project_context, require_active
from backend.schemas import TaskInput
from backend.security import locked_workspace_context
from backend.tasks import create_task_in_transaction


def fingerprint(data):
    return hashlib.sha256(data.model_dump_json().encode()).hexdigest()


def fresh_context(db, workspace_id, user_id):
    return locked_workspace_context(db, workspace_id, db.get(User, user_id))


def owned_conversation(db, context, conversation_id, *, check_sources=True):
    conversation = db.scalar(
        select(AIConversation)
        .where(
            AIConversation.id == conversation_id,
            AIConversation.workspace_id == context.workspace_id,
            AIConversation.creator_id == context.user.id,
        )
        .execution_options(populate_existing=True)
    )
    if conversation is None:
        raise HTTPException(404, "Conversation not found")
    if check_sources:
        if conversation.project_id:
            project_context(db, context, conversation.project_id)
        require_scope(db, context, conversation.scope)
    return conversation


def owned_proposal(db, context, proposal_id):
    proposal = db.scalar(
        select(AIProposal)
        .where(
            AIProposal.id == proposal_id,
            AIProposal.workspace_id == context.workspace_id,
            AIProposal.creator_id == context.user.id,
        )
        .execution_options(populate_existing=True)
    )
    if proposal is None:
        raise HTTPException(404, "Plan proposal not found")
    project_context(db, context, proposal.project_id)
    require_scope(db, context, proposal.scope)
    return proposal


def existing_plan(db, context, request):
    proposal = db.scalar(
        select(AIProposal).where(
            AIProposal.creator_id == context.user.id,
            AIProposal.workspace_id == context.workspace_id,
            AIProposal.request_id == str(request.request_id),
        )
    )
    if proposal and proposal.request_hash != fingerprint(request):
        raise HTTPException(409, "Request identifier already used for a different plan")
    return proposal


def prepare_plan(db, context, project_id, request):
    from backend.models import utcnow

    require_active(project_context(db, context, project_id))
    previous = existing_plan(db, context, request)
    if previous:
        if previous.project_id != project_id:
            raise HTTPException(409, "Request identifier already used in a different project")
        owned_proposal(db, context, previous.id)
        return previous, None
    if request.deadline and request.deadline < utcnow().date():
        raise HTTPException(422, "Choose a deadline that has not passed")
    snapshot = retrieve_context(db, context, project_id)
    db.rollback()  # Release the read transaction before waiting for a provider.
    return None, snapshot


def save_plan(db, workspace_id, user_id, project_id, request, snapshot, generated):
    try:
        plan = GeneratedPlan.model_validate(generated.model_dump())
    except (ValidationError, AttributeError):
        raise HTTPException(502, "AI returned an invalid plan") from None
    if any(
        task.due_date and (not request.deadline or task.due_date > request.deadline)
        for task in plan.tasks
    ):
        raise HTTPException(502, "AI suggested dates outside the requested timeline. Try again.")
    context = fresh_context(db, workspace_id, user_id)
    require_active(project_context(db, context, project_id, lock=True))
    require_scope(db, context, snapshot["scope"])
    previous = existing_plan(db, context, request)
    if previous:
        if previous.project_id != project_id:
            raise HTTPException(409, "Request identifier already used in a different project")
        return owned_proposal(db, context, previous.id)
    proposal = AIProposal(
        creator_id=user_id,
        workspace_id=workspace_id,
        project_id=project_id,
        request_id=str(request.request_id),
        request_hash=fingerprint(request),
        plan=plan.model_dump(mode="json"),
        scope=snapshot["scope"],
    )
    db.add(proposal)
    db.commit()
    db.refresh(proposal)
    return proposal


def approve_plan(db, context, proposal_id, data):
    context = fresh_context(db, context.workspace_id, context.user.id)
    proposal = owned_proposal(db, context, proposal_id)
    require_active(project_context(db, context, proposal.project_id, lock=True))
    digest = fingerprint(data)
    if proposal.status == "approved":
        if proposal.approval_hash != digest:
            raise HTTPException(409, "This proposal has already been approved")
        return proposal
    known = {task["key"] for task in proposal.plan["tasks"]}
    selected = {task.key for task in data.tasks}
    if not selected <= known:
        raise HTTPException(422, "Only tasks from this proposal can be approved")
    if any(
        not set(task.depends_on) <= selected or task.key in task.depends_on for task in data.tasks
    ):
        raise HTTPException(422, "Select each suggested predecessor or remove that dependency")
    # Validate the edited selection as a DAG in its original execution order.
    ordered = sorted(
        data.tasks,
        key=lambda task: next(
            i for i, row in enumerate(proposal.plan["tasks"]) if row["key"] == task.key
        ),
    )
    try:
        GeneratedPlan(summary=proposal.plan["summary"], assumptions=[], tasks=ordered)
    except ValidationError:
        raise HTTPException(422, "Dependencies must follow the proposed execution order") from None
    created = []
    predecessors = {}
    for item in ordered:
        description = f"{item.description}\n\nWorkstream: {item.workstream}"
        if item.acceptance_criteria:
            description += "\n\nAcceptance criteria:\n" + "\n".join(
                f"- {c}" for c in item.acceptance_criteria
            )
        if item.depends_on:
            description += "\n\nSuggested predecessors: " + ", ".join(
                f"task #{predecessors[key]}" for key in item.depends_on
            )
        description += "\n\nCreated from a user-approved CYKEEN AI draft. Sequencing is advisory."
        task = create_task_in_transaction(
            db,
            context,
            TaskInput(
                title=item.title,
                description=description,
                priority=item.priority,
                due_date=item.due_date,
                project_id=proposal.project_id,
            ),
        )
        created.append(task.id)
        predecessors[item.key] = task.id
    proposal.status = "approved"
    proposal.approval_hash = digest
    proposal.task_ids = created
    db.commit()
    db.refresh(proposal)
    return proposal


def validate_answer(snapshot, generated):
    try:
        answer = GeneratedAnswer.model_validate(generated.model_dump())
    except (ValidationError, AttributeError):
        raise HTTPException(502, "AI returned an invalid answer") from None
    valid = {entry["id"] for entry in snapshot["evidence"]}
    cited = set(answer.evidence_ids) | {
        ref for item in answer.observations for ref in item.evidence_ids
    }
    if not cited <= valid:
        raise HTTPException(502, "AI returned unsupported evidence references. Please try again.")
    if not snapshot["tasks"] and not snapshot["projects"]:
        answer.insufficient_information = True
    return Intelligence(
        as_of=snapshot["as_of"],
        metrics=snapshot["metrics"],
        interpretation=answer,
        evidence=[entry for entry in snapshot["evidence"] if entry["id"] in cited],
        context_limited=snapshot["context_limited"],
    )


def finish_intelligence(db, workspace_id, user_id, project_id, snapshot, generated):
    context = fresh_context(db, workspace_id, user_id)
    project_context(db, context, project_id)
    require_scope(db, context, snapshot["scope"])
    result = validate_answer(snapshot, generated)
    db.rollback()
    return result


def prior_turn(db, conversation_id, data):
    turn = db.scalar(
        select(AIMessage).where(
            AIMessage.conversation_id == conversation_id,
            AIMessage.request_id == str(data.request_id),
        )
    )
    if turn and turn.question != data.question:
        raise HTTPException(409, "Request identifier already used for a different question")
    return turn


def prepare_message(db, context, conversation_id, data):
    conversation = owned_conversation(db, context, conversation_id)
    previous = prior_turn(db, conversation_id, data)
    if previous:
        return previous, None, None, None, conversation.project_id
    if conversation.revision >= 50:
        raise HTTPException(409, "Conversation is full. Start a new conversation.")
    snapshot = retrieve_context(db, context, conversation.project_id, data.question)
    history = db.scalars(
        select(AIMessage)
        .where(AIMessage.conversation_id == conversation.id)
        .order_by(AIMessage.id.desc())
        .limit(6)
    ).all()
    excerpts = [
        {"question": turn.question[:500], "answer": turn.result["interpretation"]["answer"][:1000]}
        for turn in reversed(history)
    ]
    revision = conversation.revision
    project_id = conversation.project_id
    db.rollback()
    return None, snapshot, excerpts, revision, project_id


def save_message(db, workspace_id, user_id, conversation_id, data, snapshot, generated, revision):
    context = fresh_context(db, workspace_id, user_id)
    conversation = owned_conversation(db, context, conversation_id)
    require_scope(db, context, snapshot["scope"])
    previous = prior_turn(db, conversation_id, data)
    if previous:
        return previous
    if conversation.revision != revision:
        raise HTTPException(
            409, "Conversation changed while answering. Please retry your question."
        )
    result = validate_answer(snapshot, generated)
    turn = AIMessage(
        conversation_id=conversation_id,
        request_id=str(data.request_id),
        question=data.question,
        result=result.model_dump(mode="json"),
    )
    conversation.scope = merge_scope(conversation.scope, snapshot["scope"])
    conversation.revision += 1
    db.add(turn)
    db.commit()
    db.refresh(turn)
    return turn

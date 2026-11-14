"""Authenticated AI routes. Provider awaits never hold database locks."""

from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response
from sqlalchemy import case, delete, func, or_, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from backend.ai_context import provider_snapshot, retrieve_context, scope_accessible
from backend.ai_provider import availability
from backend.ai_runtime import run_generation
from backend.ai_schemas import (
    AIStatus,
    AIUsageSummary,
    ApprovePlan,
    ConversationCreate,
    GeneratedAnswer,
    GeneratedPlan,
    Intelligence,
    MessageRequest,
    PlanRequest,
    PublicConversation,
    PublicMessage,
    PublicProposal,
)
from backend.ai_service import (
    approve_plan,
    finish_intelligence,
    fresh_context,
    owned_conversation,
    owned_proposal,
    prepare_message,
    prepare_plan,
    save_message,
    save_plan,
)
from backend.database import get_db
from backend.models import AIConversation, AIMessage, AIProposal, AIUsageRecord, utcnow
from backend.projects import project_context
from backend.security import WorkspaceContext, workspace_context

router = APIRouter(prefix="/api/ai", tags=["AI"])
Identifier = Annotated[int, Path(gt=0, le=9_223_372_036_854_775_807)]


def provider_for(request, context):
    ready, message = availability(request.app.state.settings)
    if not ready:
        raise HTTPException(503, message)
    return request.app.state.ai_provider


@router.get("/status", response_model=AIStatus)
def status(request: Request, context: WorkspaceContext = Depends(workspace_context)):
    ready, message = availability(request.app.state.settings)
    return AIStatus(available=ready, message=message)


@router.get("/usage", response_model=AIUsageSummary)
def usage(
    request: Request,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    since = utcnow() - timedelta(days=30)
    row = db.execute(
        select(
            func.count(AIUsageRecord.id),
            *(
                func.sum(case((AIUsageRecord.status == state, 1), else_=0))
                for state in ("succeeded", "failed", "discarded", "in_progress")
            ),
            func.coalesce(func.sum(AIUsageRecord.input_tokens), 0),
            func.coalesce(func.sum(AIUsageRecord.output_tokens), 0),
            func.sum(
                case(
                    (
                        or_(
                            AIUsageRecord.input_tokens.is_(None),
                            AIUsageRecord.output_tokens.is_(None),
                        ),
                        1,
                    ),
                    else_=0,
                )
            ),
        ).where(
            AIUsageRecord.creator_id == context.user.id,
            AIUsageRecord.workspace_id == context.workspace_id,
            AIUsageRecord.created_at >= since,
        )
    ).one()
    remaining, active = request.app.state.ai_controls.state(context.user.id)
    settings = request.app.state.settings
    return AIUsageSummary(
        since=since,
        requests=row[0],
        succeeded=row[1] or 0,
        failed=row[2] or 0,
        discarded=row[3] or 0,
        in_progress=row[4] or 0,
        known_input_tokens=row[5],
        known_output_tokens=row[6],
        requests_with_unknown_usage=row[7] or 0,
        requests_per_minute=settings.cykeen_ai_requests_per_minute,
        requests_remaining=remaining,
        active_requests=active,
        concurrent_limit=settings.cykeen_ai_max_concurrent_per_user,
        max_input_chars=settings.cykeen_ai_max_input_chars,
        max_input_tokens=settings.cykeen_ai_max_input_tokens,
        max_output_tokens=settings.cykeen_ai_max_output_tokens,
    )


@router.post("/projects/{project_id}/plans", response_model=PublicProposal, status_code=201)
async def generate_plan(
    project_id: Identifier,
    data: PlanRequest,
    request: Request,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    workspace_id, user_id = context.workspace_id, context.user.id
    provider = provider_for(request, context)
    previous, snapshot = await run_in_threadpool(prepare_plan, db, context, project_id, data)
    if previous:
        return previous
    return await run_generation(
        request,
        db,
        workspace_id,
        user_id,
        project_id,
        "plan",
        provider,
        GeneratedPlan,
        {
            "operation": "draft_project_plan",
            "request": data.model_dump(mode="json"),
            "snapshot": provider_snapshot(snapshot),
        },
        lambda generated: PublicProposal.model_validate(
            save_plan(
                db,
                workspace_id,
                user_id,
                project_id,
                data,
                snapshot,
                generated,
            )
        ),
    )


@router.get("/projects/{project_id}/plans", response_model=list[PublicProposal])
def list_plans(
    project_id: Identifier,
    before: int | None = Query(None, gt=0, le=9_223_372_036_854_775_807),
    limit: int = Query(20, ge=1, le=25),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    project_context(db, context, project_id)
    query = select(AIProposal).where(
        AIProposal.creator_id == context.user.id,
        AIProposal.workspace_id == context.workspace_id,
        AIProposal.project_id == project_id,
    )
    if before is not None:
        query = query.where(AIProposal.id < before)
    candidates = db.scalars(query.order_by(AIProposal.id.desc()).limit(limit)).all()
    return [row for row in candidates if scope_accessible(db, context, row.scope)]


@router.get("/plans/{proposal_id}", response_model=PublicProposal)
def get_plan(
    proposal_id: Identifier,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    return owned_proposal(db, context, proposal_id)


@router.post("/plans/{proposal_id}/approve", response_model=PublicProposal)
def approve(
    proposal_id: Identifier,
    data: ApprovePlan,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    return approve_plan(db, context, proposal_id, data)


@router.post("/projects/{project_id}/intelligence", response_model=Intelligence)
async def intelligence(
    project_id: Identifier,
    request: Request,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    workspace_id, user_id = context.workspace_id, context.user.id
    provider = provider_for(request, context)

    def prepare():
        snapshot = retrieve_context(db, context, project_id)
        db.rollback()
        return snapshot

    snapshot = await run_in_threadpool(prepare)
    return await run_generation(
        request,
        db,
        workspace_id,
        user_id,
        project_id,
        "intelligence",
        provider,
        GeneratedAnswer,
        {
            "operation": "project_progress_intelligence",
            "snapshot": provider_snapshot(snapshot),
        },
        lambda generated: finish_intelligence(
            db, workspace_id, user_id, project_id, snapshot, generated
        ),
    )


@router.post("/conversations", response_model=PublicConversation, status_code=201)
def create_conversation(
    data: ConversationCreate,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = fresh_context(db, context.workspace_id, context.user.id)
    if data.project_id:
        project_context(db, context, data.project_id)
    row = AIConversation(
        creator_id=context.user.id,
        workspace_id=context.workspace_id,
        project_id=data.project_id,
        scope={"projects": [data.project_id] if data.project_id else [], "tasks": []},
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


@router.get("/conversations", response_model=list[PublicConversation])
def list_conversations(
    project_id: int | None = Query(None, gt=0, le=9_223_372_036_854_775_807),
    before: int | None = Query(None, gt=0, le=9_223_372_036_854_775_807),
    limit: int = Query(20, ge=1, le=25),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    if project_id:
        project_context(db, context, project_id)
    query = select(AIConversation).where(
        AIConversation.creator_id == context.user.id,
        AIConversation.workspace_id == context.workspace_id,
    )
    if project_id:
        query = query.where(AIConversation.project_id == project_id)
    if before is not None:
        query = query.where(AIConversation.id < before)
    # Metadata is generic (no cached title or content). Owners may delete unavailable
    # conversations; content endpoints still reauthorize every source dependency.
    return db.scalars(query.order_by(AIConversation.id.desc()).limit(limit)).all()


@router.get("/conversations/{conversation_id}/messages", response_model=list[PublicMessage])
def messages(
    conversation_id: Identifier,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    owned_conversation(db, context, conversation_id)
    return db.scalars(
        select(AIMessage).where(AIMessage.conversation_id == conversation_id).order_by(AIMessage.id)
    ).all()


@router.post(
    "/conversations/{conversation_id}/messages", response_model=PublicMessage, status_code=201
)
async def send_message(
    conversation_id: Identifier,
    data: MessageRequest,
    request: Request,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    workspace_id, user_id = context.workspace_id, context.user.id
    provider = provider_for(request, context)
    previous, snapshot, history, revision, project_id = await run_in_threadpool(
        prepare_message, db, context, conversation_id, data
    )
    if previous:
        return previous
    return await run_generation(
        request,
        db,
        workspace_id,
        user_id,
        project_id,
        "message",
        provider,
        GeneratedAnswer,
        {
            "operation": "answer_workspace_question",
            "question": data.question,
            "history_excerpts": history,
            "snapshot": provider_snapshot(snapshot),
        },
        lambda generated: PublicMessage.model_validate(
            save_message(
                db,
                workspace_id,
                user_id,
                conversation_id,
                data,
                snapshot,
                generated,
                revision,
            )
        ),
    )


@router.delete("/conversations/{conversation_id}", status_code=204)
def delete_conversation(
    conversation_id: Identifier,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = fresh_context(db, context.workspace_id, context.user.id)
    row = owned_conversation(db, context, conversation_id, check_sources=False)
    db.execute(delete(AIMessage).where(AIMessage.conversation_id == row.id))
    db.delete(row)
    db.commit()
    return Response(status_code=204)

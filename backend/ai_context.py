"""Bounded, permission-filtered retrieval and deterministic project measurements."""

import re
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import case, func, or_, select

from backend.ai_schemas import Evidence, Metrics, UpcomingDeadline, Workload
from backend.models import Project, ProjectEvent, Task, TaskActivity, TaskComment, utcnow
from backend.projects import project_access_filter, project_context
from backend.tasks import task_visibility


def merge_scope(*scopes):
    combined = {
        kind: sorted({value for scope in scopes for value in scope.get(kind, [])})
        for kind in ("projects", "tasks")
    }
    if sum(map(len, combined.values())) > 500:
        raise HTTPException(409, "Conversation context limit reached. Start a new conversation.")
    return combined


def scope_accessible(db, context, scope):
    for kind, model, policy in (
        ("projects", Project, project_access_filter(context)),
        ("tasks", Task, task_visibility(context)),
    ):
        ids = scope.get(kind, [])
        if ids and db.scalar(
            select(func.count()).select_from(model).where(model.id.in_(ids), policy)
        ) != len(ids):
            return False
    return True


def require_scope(db, context, scope):
    if not scope_accessible(db, context, scope):
        raise HTTPException(
            409, "Source access changed. This AI history is unavailable. Start a new conversation."
        )


def measure(db, scope_filter, today, *, coverage):
    row = db.execute(
        select(
            func.count(Task.id),
            func.sum(case((Task.status == "done", 1), else_=0)),
            func.sum(case((Task.status == "in_progress", 1), else_=0)),
            func.sum(case(((Task.due_date < today) & (Task.status != "done"), 1), else_=0)),
            func.sum(case((Task.assignee_id.is_(None), 1), else_=0)),
        ).where(scope_filter)
    ).one()
    priorities = dict(
        db.execute(
            select(Task.priority, func.count()).where(scope_filter).group_by(Task.priority)
        ).all()
    )
    workload = db.execute(
        select(Task.assignee_id, func.count().label("count"))
        .where(scope_filter, Task.status != "done")
        .group_by(Task.assignee_id)
        .order_by(func.count().desc(), Task.assignee_id)
        .limit(21)
    ).all()
    return Metrics(
        total=row[0],
        completed=row[1] or 0,
        in_progress=row[2] or 0,
        overdue=row[3] or 0,
        unassigned=row[4] or 0,
        priority_distribution=priorities,
        workload=[Workload(assignee_id=uid, count=count) for uid, count in workload[:20]],
        workload_truncated=len(workload) > 20,
        upcoming_deadlines=[
            UpcomingDeadline(task_id=task.id, title=task.title, due_date=task.due_date)
            for task in db.scalars(
                select(Task)
                .where(scope_filter, Task.status != "done", Task.due_date >= today)
                .order_by(Task.due_date, Task.id)
                .limit(10)
            )
        ],
        coverage=coverage,
    )


def retrieve_context(db, context, project_id=None, question=""):
    as_of = utcnow()
    today = as_of.date()
    if project_id is not None:
        project_context(db, context, project_id)
    projects = db.scalars(
        select(Project)
        .where(
            project_access_filter(context),
            Project.id == project_id if project_id else True,
        )
        .order_by(Project.id.desc())
        .limit(9)
    ).all()
    task_filter = task_visibility(context)
    if project_id:
        task_filter &= Task.project_id == project_id
    query_filter = task_filter
    # Bounded retrieval follows common work questions without model-controlled SQL.
    text = question.lower()
    quoted = re.findall(r'["“]([^"”]{2,80})["”]', question)
    stopwords = set(
        "what which when where why how are the this that with have has been for and "
        "our about please show tell work tasks task project projects workspace status "
        "outstanding overdue unassigned assignee without remain remains recent recently "
        "changed activity priorities priority week main summarise summarize completed".split()
    )
    terms = (
        quoted[:3]
        or [term for term in re.findall(r"[a-z0-9_-]{3,50}", text) if term not in stopwords][:5]
    )
    relevance = (
        or_(
            *(
                or_(
                    Task.title.icontains(term, autoescape=True),
                    Task.description.icontains(term, autoescape=True),
                )
                for term in terms
            )
        )
        if terms
        else None
    )
    if "overdue" in text:
        query_filter &= (Task.due_date < today) & (Task.status != "done")
    elif "unassigned" in text or "no assignee" in text or "without assignee" in text:
        query_filter &= Task.assignee_id.is_(None) & (Task.status != "done")
    elif "outstanding" in text or "remain" in text:
        query_filter &= Task.status != "done"
    elif "week" in text:
        query_filter &= Task.due_date.between(today, today + timedelta(days=6))
    order = [case((relevance, 0), else_=1)] if relevance is not None else []
    if any(word in text for word in ("recent", "changed", "activity")):
        order.append(Task.updated_at.desc())
    tasks = db.scalars(
        select(Task)
        .where(query_filter)
        .order_by(
            *order,
            case((Task.status == "done", 1), else_=0),
            Task.due_date.is_(None),
            Task.due_date,
            Task.id,
        )
        .limit(41)
    ).all()
    limited = len(tasks) > 40 or len(projects) > 8
    tasks = tasks[:40]
    projects = projects[:8]
    # Include only project metadata needed by retrieved tasks, bounded to 40 IDs.
    project_ids = {p.id for p in projects} | {t.project_id for t in tasks if t.project_id}
    projects = db.scalars(
        select(Project).where(Project.id.in_(project_ids), project_access_filter(context))
    ).all()
    scope = {"projects": sorted(project_ids), "tasks": [t.id for t in tasks]}
    metrics = measure(
        db,
        task_filter if project_id else Task.id.in_(scope["tasks"]),
        today,
        coverage="entire_project" if project_id else "retrieved_tasks",
    )
    if project_id and metrics.total > len(tasks):
        limited = True
    extra_ids = {item.task_id for item in metrics.upcoming_deadlines} - set(scope["tasks"])
    if extra_ids:
        tasks.extend(db.scalars(select(Task).where(task_filter, Task.id.in_(extra_ids))).all())
        scope["tasks"] = [task.id for task in tasks]
    evidence = [Evidence(id="metrics", label="Measured task metrics", href=None)]
    project_data = []
    for p in projects:
        evidence.append(Evidence(id=f"project:{p.id}", label=p.name, href=f"/projects/{p.id}"))
        project_data.append(
            {"id": p.id, "name": p.name, "description": p.description[:600], "status": p.status}
        )
    task_data = []
    for task in tasks:
        href = (
            f"/projects/{task.project_id}?tab=tasks&task={task.id}"
            if task.project_id
            else f"/tasks?task={task.id}"
        )
        evidence.append(Evidence(id=f"task:{task.id}", label=task.title, href=href))
        task_data.append(
            {
                "id": task.id,
                "project_id": task.project_id,
                "title": task.title,
                "description": task.description[:400],
                "status": task.status,
                "priority": task.priority,
                "due_date": str(task.due_date) if task.due_date else None,
                "assignee_id": task.assignee_id,
            }
        )
    comments = db.scalars(
        select(TaskComment)
        .where(
            TaskComment.workspace_id == context.workspace_id,
            TaskComment.task_id.in_(scope["tasks"]),
        )
        .order_by(TaskComment.id.desc())
        .limit(10)
    ).all()
    comment_data = []
    for comment in comments:
        task_evidence = next(e for e in evidence if e.id == f"task:{comment.task_id}")
        evidence.append(
            Evidence(
                id=f"comment:{comment.id}",
                label=f"Comment on {task_evidence.label}",
                href=f"{task_evidence.href}&comment={comment.id}",
            )
        )
        comment_data.append(
            {"id": comment.id, "task_id": comment.task_id, "body": comment.body[:400]}
        )
    activities = db.scalars(
        select(TaskActivity)
        .where(
            TaskActivity.workspace_id == context.workspace_id,
            TaskActivity.task_id.in_(scope["tasks"]),
        )
        .order_by(TaskActivity.id.desc())
        .limit(10)
    ).all()
    activity_data = []
    for activity in activities:
        target = next(e for e in evidence if e.id == f"task:{activity.task_id}")
        evidence.append(
            Evidence(
                id=f"activity:{activity.id}",
                label=f"Task activity: {activity.kind}",
                href=f"{target.href}&discussion=activity&activity={activity.id}",
            )
        )
        activity_data.append(
            {
                "id": activity.id,
                "task_id": activity.task_id,
                "kind": activity.kind,
                "detail": activity.detail,
                "created_at": activity.created_at.isoformat(),
            }
        )
    events = db.scalars(
        select(ProjectEvent)
        .where(
            ProjectEvent.workspace_id == context.workspace_id,
            ProjectEvent.project_id.in_(scope["projects"]),
        )
        .order_by(ProjectEvent.id.desc())
        .limit(10)
    ).all()
    event_data = []
    for event in events:
        evidence.append(
            Evidence(
                id=f"project-event:{event.id}",
                label=f"Project activity: {event.kind}",
                href=f"/projects/{event.project_id}?tab=activity",
            )
        )
        event_data.append(
            {
                "id": event.id,
                "project_id": event.project_id,
                "kind": event.kind,
                "created_at": event.created_at.isoformat(),
            }
        )
    return {
        "as_of": as_of.isoformat(),
        "metrics": metrics.model_dump(mode="json"),
        "context_limited": limited,
        "scope": scope,
        "evidence": [e.model_dump() for e in evidence],
        "projects": project_data,
        "tasks": task_data,
        "comments": comment_data,
        "task_activity": activity_data,
        "project_activity": event_data,
        "coverage_note": (
            "Project metrics cover every project task. Workspace metrics cover only retrieved "
            "tasks. Detail and history samples are bounded; absence from a sample does not "
            "establish absence from the workspace. Week retrieval means today through the "
            "next six UTC dates. Literal search terms rank matches before the fallback sample."
        ),
    }


def provider_snapshot(snapshot):
    """Provider needs evidence identifiers; labels and navigation stay server-owned."""
    return {
        **{key: value for key, value in snapshot.items() if key not in {"scope", "evidence"}},
        "evidence_ids": [entry["id"] for entry in snapshot["evidence"]],
    }

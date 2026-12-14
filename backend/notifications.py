"""Transactional in-app delivery; authoritative task/project history stays separate."""

import re
from datetime import UTC

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import (
    CommentMention,
    Notification,
    Project,
    ProjectMembership,
    Task,
    TaskComment,
    User,
    WorkspaceMembership,
    utcnow,
)
from backend.schemas import (
    NotificationCount,
    NotificationReadResult,
    PublicNotification,
    PublicUser,
)
from backend.security import (
    ResourceID,
    WorkspaceContext,
    locked_workspace_context,
    workspace_context,
)

router = APIRouter(prefix="/api", tags=["notifications"])


def history_event_key(prefix, event):
    """Stable across SQLite's naive timestamp reloads and PostgreSQL time zones."""
    timestamp = event.created_at
    if timestamp.tzinfo is None:
        timestamp = timestamp.replace(tzinfo=UTC)
    return f"{prefix}:{event.id}:{timestamp.astimezone(UTC).isoformat()}"


def emit_notification(
    db,
    *,
    recipient_id,
    actor_id,
    workspace_id,
    kind,
    event_key,
    content,
    project_id=None,
    task_id=None,
    comment_id=None,
):
    """Insert once per recipient/event, without committing or swallowing other failures."""
    if recipient_id == actor_id:
        return
    if db.get_bind().dialect.name == "postgresql":
        from sqlalchemy.dialects.postgresql import insert
    else:
        from sqlalchemy.dialects.sqlite import insert
    db.execute(
        insert(Notification)
        .values(
            recipient_id=recipient_id,
            actor_id=actor_id,
            workspace_id=workspace_id,
            project_id=project_id,
            task_id=task_id,
            comment_id=comment_id,
            kind=kind,
            event_key=event_key,
            content=content[:600],
        )
        .on_conflict_do_nothing(index_elements=["recipient_id", "event_key"])
    )


def notify_assignment(db, task, actor_id, event):
    if not task.assignee_id:
        return
    db.flush()
    emit_notification(
        db,
        recipient_id=task.assignee_id,
        actor_id=actor_id,
        workspace_id=task.workspace_id,
        project_id=task.project_id,
        task_id=task.id,
        kind="task_assigned",
        # SQLite may reuse a deleted history row's integer ID. Include the
        # persisted creation time so a later event cannot collide with it.
        event_key=history_event_key("activity", event),
        content=f"Task assigned to you: {task.title}",
    )


def notify_project_member(db, context, event, user_id, role, *, added=False):
    db.flush()
    project = context.project
    emit_notification(
        db,
        recipient_id=user_id,
        actor_id=context.workspace.user.id,
        workspace_id=project.workspace_id,
        project_id=project.id,
        kind="project_added" if added else "project_role_changed",
        event_key=f"project-event:{event.id}",
        content=f"Added to project: {project.name}"
        if added
        else f"Your project role is now {role}: {project.name}",
    )


def eligible_task_users(task, context, project=None):
    """Candidate/recipient scope is task read access, never arbitrary caller IDs."""
    query = (
        select(User)
        .join(WorkspaceMembership, WorkspaceMembership.user_id == User.id)
        .where(WorkspaceMembership.workspace_id == context.workspace_id)
    )
    admin = or_(WorkspaceMembership.role == "admin", User.id == context.workspace.owner_user_id)
    if task.project_id is None:
        return query.where(or_(admin, User.id == task.owner_id, User.id == task.assignee_id))
    if project.access_mode == "restricted":
        explicit = (
            select(ProjectMembership.user_id)
            .where(
                ProjectMembership.workspace_id == context.workspace_id,
                ProjectMembership.project_id == project.id,
                ProjectMembership.user_id == User.id,
            )
            .exists()
        )
        return query.where(or_(admin, explicit))
    return query


def add_comment_mentions_and_notifications(db, task, comment, context, mentioned_user_ids):
    project = db.get(Project, task.project_id) if task.project_id else None
    eligible = eligible_task_users(task, context, project)
    mentioned = set(mentioned_user_ids)
    users = db.scalars(eligible.where(User.id.in_(mentioned))).all() if mentioned else []
    if {u.id for u in users} != mentioned:
        raise HTTPException(400, "Mentioned users must currently have access to this task")
    for user in users:
        if not re.search(r"(?<![\w@])@" + re.escape(user.email) + r"(?![\w.@+-])", comment.body):
            raise HTTPException(422, "Each selected mention must appear in the comment")
    db.flush()
    db.add_all(CommentMention(comment_id=comment.id, user_id=u.id, email=u.email) for u in users)
    participants = (
        set(
            db.scalars(
                select(TaskComment.author_id).where(
                    TaskComment.workspace_id == task.workspace_id, TaskComment.task_id == task.id
                )
            ).all()
        )
        | {task.owner_id, task.assignee_id}
        | mentioned
    )
    recipients = db.scalars(
        eligible.where(User.id.in_(participants - {None, context.user.id}))
    ).all()
    for recipient in recipients:
        direct = recipient.id in mentioned
        emit_notification(
            db,
            recipient_id=recipient.id,
            actor_id=context.user.id,
            workspace_id=task.workspace_id,
            project_id=task.project_id,
            task_id=task.id,
            comment_id=comment.id,
            kind="task_mentioned" if direct else "task_comment",
            event_key=history_event_key("comment", comment),
            content=f"{'Mentioned you' if direct else 'New comment'}: {task.title}",
        )
    return [{"user_id": u.id, "email": u.email} for u in users]


def visible_notifications(context):
    from backend.projects import project_access_filter
    from backend.tasks import task_visibility

    project_access = (
        select(Project.id)
        .where(Project.id == Notification.project_id, project_access_filter(context))
        .exists()
    )
    task_access = (
        select(Task.id).where(Task.id == Notification.task_id, task_visibility(context)).exists()
    )
    comment_access = (
        select(TaskComment.id)
        .where(
            TaskComment.id == Notification.comment_id,
            TaskComment.task_id == Notification.task_id,
            TaskComment.workspace_id == context.workspace_id,
        )
        .exists()
    )
    return and_(
        Notification.recipient_id == context.user.id,
        Notification.workspace_id == context.workspace_id,
        or_(Notification.project_id.is_(None), project_access),
        or_(
            and_(Notification.kind.in_(["project_added", "project_role_changed"]), project_access),
            and_(Notification.kind == "task_assigned", task_access),
            and_(
                Notification.kind.in_(["task_comment", "task_mentioned"]),
                task_access,
                comment_access,
            ),
        ),
    )


@router.get("/notifications", response_model=list[PublicNotification])
def list_notifications(
    limit: int = Query(25, ge=1, le=100),
    before: int | None = Query(None, gt=0, le=9_223_372_036_854_775_807),
    unread: bool = False,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    query = (
        select(Notification, User.email)
        .outerjoin(User, User.id == Notification.actor_id)
        .where(visible_notifications(context))
    )
    if before is not None:
        query = query.where(Notification.id < before)
    if unread:
        query = query.where(Notification.read_at.is_(None))
    return [
        PublicNotification.model_validate(
            {
                **{
                    key: getattr(n, key)
                    for key in PublicNotification.model_fields
                    if key != "actor_email"
                },
                "actor_email": email,
            }
        )
        for n, email in db.execute(query.order_by(Notification.id.desc()).limit(limit))
    ]


@router.get("/notifications/unread-count", response_model=NotificationCount)
def unread_count(
    db: Session = Depends(get_db), context: WorkspaceContext = Depends(workspace_context)
):
    count = db.scalar(
        select(func.count(Notification.id)).where(
            visible_notifications(context), Notification.read_at.is_(None)
        )
    )
    return NotificationCount(count=count)


@router.patch("/notifications/read-all", response_model=NotificationReadResult)
def read_all(
    through_id: int | None = Query(None, gt=0, le=9_223_372_036_854_775_807),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, context.user)
    statement = update(Notification).where(
        visible_notifications(context), Notification.read_at.is_(None)
    )
    if through_id is not None:
        statement = statement.where(Notification.id <= through_id)
    result = db.execute(
        statement.values(read_at=utcnow()).execution_options(synchronize_session=False)
    )
    db.commit()
    return NotificationReadResult(updated=result.rowcount)


@router.patch("/notifications/{notification_id}/read", status_code=204)
def read_notification(
    notification_id: ResourceID,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    if notification_id <= 0 or notification_id > 9_223_372_036_854_775_807:
        raise HTTPException(422, "Invalid notification identifier")
    context = locked_workspace_context(db, context.workspace_id, context.user)
    notification = db.scalar(
        select(Notification).where(
            visible_notifications(context), Notification.id == notification_id
        )
    )
    if notification is None:
        raise HTTPException(404, "Notification not found")
    if notification.read_at is None:
        notification.read_at = utcnow()
    db.commit()
    return Response(status_code=204)


@router.get("/tasks/{task_id}/mention-candidates", response_model=list[PublicUser])
def mention_candidates(
    task_id: ResourceID,
    q: str = Query("", max_length=254),
    limit: int = Query(25, ge=1, le=100),
    offset: int = Query(0, ge=0, le=100_000),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    from backend.tasks import authorized_task

    task = authorized_task(db, task_id, context)
    project = db.get(Project, task.project_id) if task.project_id else None
    query = eligible_task_users(task, context, project)
    if q.strip():
        query = query.where(User.email.icontains(q.strip(), autoescape=True))
    return db.scalars(query.order_by(User.email, User.id).offset(offset).limit(limit)).all()

"""Task CRUD and category routes with owner/admin authorization."""

import logging
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import (
    Category,
    CommentMention,
    Project,
    ProjectMembership,
    Task,
    TaskActivity,
    TaskComment,
    User,
    Workspace,
    WorkspaceMembership,
    utcnow,
)
from backend.notifications import add_comment_mentions_and_notifications, notify_assignment
from backend.projects import project_access_filter, project_context, require_active
from backend.schemas import (
    Analytics,
    CategoryInput,
    CommentInput,
    PublicActivity,
    PublicCategory,
    PublicComment,
    PublicTask,
    PublicUser,
    PublicWorkspace,
    StatusInput,
    TaskInput,
    TaskPriority,
    TaskProjectInput,
    TaskStatus,
)
from backend.security import (
    ResourceID,
    WorkspaceContext,
    current_user,
    locked_workspace_context,
    require_workspace_admin,
    require_workspace_membership,
    workspace_context,
)

router = APIRouter(prefix="/api", tags=["tasks"])
logger = logging.getLogger(__name__)


@router.get("/workspaces", response_model=list[PublicWorkspace], tags=["workspaces"])
def list_workspaces(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Workspace, WorkspaceMembership)
        .join(
            WorkspaceMembership,
            WorkspaceMembership.workspace_id == Workspace.id,
        )
        .where(WorkspaceMembership.user_id == user.id)
        .order_by(Workspace.name, Workspace.id)
    ).all()
    return [
        PublicWorkspace(
            id=workspace.id,
            name=workspace.name,
            slug=workspace.slug,
            role=membership.role,
            is_owner=workspace.owner_user_id == user.id,
        )
        for workspace, membership in rows
    ]


def task_visibility(context: WorkspaceContext):
    workspace_scope = Task.workspace_id == context.workspace_id
    workspace_task = Task.project_id.is_(None)
    if not context.is_admin:
        workspace_task = and_(
            workspace_task,
            or_(Task.owner_id == context.user.id, Task.assignee_id == context.user.id),
        )
    accessible_project = (
        select(Project.id)
        .where(Project.id == Task.project_id, project_access_filter(context))
        .exists()
    )
    return and_(workspace_scope, or_(workspace_task, accessible_project))


def authorized_task(db, task_id, context: WorkspaceContext, manage=False):
    task = db.scalar(
        select(Task).where(Task.id == task_id, Task.workspace_id == context.workspace_id)
    )
    if task is None:
        raise HTTPException(404, "Task not found")
    project = project_context(db, context, task.project_id) if task.project_id is not None else None
    allowed = context.is_admin or task.owner_id == context.user.id
    if project is not None:
        allowed = (
            (
                context.is_admin
                or project.is_owner
                or project.is_manager
                or task.owner_id == context.user.id
            )
            if manage
            else True
        )
    if not manage and task.assignee_id == context.user.id:
        allowed = True
    if not allowed:
        logger.warning("task_access_denied")
        raise HTTPException(403, "Task access denied")
    return task


def validate_category(db, category_id, context: WorkspaceContext):
    if (
        category_id is not None
        and db.scalar(
            select(Category.id).where(
                Category.id == category_id, Category.workspace_id == context.workspace_id
            )
        )
        is None
    ):
        raise HTTPException(400, "Unknown category")


def validate_assignment(db, data, context: WorkspaceContext, task=None, *, creating=False):
    if "assignee_id" not in data.model_fields_set:
        return
    # A full task update may repeat the existing assignee. Only a changed
    # assignment (including clearing one) requires assignment authority.
    if not creating and task is not None and data.assignee_id == task.assignee_id:
        return
    if data.assignee_id is None and task is not None and task.assignee_id is None:
        return
    project = project_context(db, context, task.project_id) if task and task.project_id else None
    if project is not None:
        if not (project.is_owner or project.is_manager or context.is_admin):
            raise HTTPException(403, "Project manager or administrator access required")
    else:
        require_workspace_admin(context)
    if (
        data.assignee_id is not None
        and require_workspace_membership(db, context.workspace_id, data.assignee_id) is None
    ):
        raise HTTPException(400, "Unknown workspace member")
    if (
        data.assignee_id is not None
        and project is not None
        and project.project.access_mode == "restricted"
    ):
        if not db.scalar(
            select(ProjectMembership.user_id).where(
                ProjectMembership.workspace_id == context.workspace_id,
                ProjectMembership.project_id == project.project.id,
                ProjectMembership.user_id == data.assignee_id,
            )
        ):
            raise HTTPException(400, "Assignee must be a restricted project member")


def record_activity(db, task, user, context: WorkspaceContext, kind, detail):
    # Assignment labels can include an email up to 254 characters; keep history
    # within its database limit without rejecting an otherwise valid assignment.
    detail = detail if len(detail) <= 250 else detail[:249] + "…"
    if task.workspace_id != context.workspace_id or user.id != context.user.id:
        raise HTTPException(403, "Workspace membership required")
    event = TaskActivity(
        workspace_id=task.workspace_id,
        task_id=task.id,
        actor_id=user.id,
        kind=kind,
        detail=detail,
    )
    db.add(event)
    return event


def change_task_project(db, task_id, destination_id, context: WorkspaceContext):
    """Change association under the workspace lock; caller commits activity and task together.

    Project association is administration: require management on each project.
    Workspace tasks retain their existing owner/admin management boundary.
    Never rewrite owners, assignees or memberships to make a move eligible.
    """
    context = locked_workspace_context(db, context.workspace_id, context.user)
    task = authorized_task(db, task_id, context, manage=True)
    source_id = task.project_id
    for project_id in sorted({p for p in (source_id, destination_id) if p is not None}):
        project = project_context(db, context, project_id, lock=True)
        require_active(project)
        if not (context.is_admin or project.is_owner or project.is_manager):
            raise HTTPException(403, "Project manager or administrator access required")
    if source_id == destination_id:
        raise HTTPException(409, "Task already has that project association")
    destination = (
        project_context(db, context, destination_id) if destination_id is not None else None
    )
    for user_id in {task.owner_id, task.assignee_id} - {None}:
        membership = require_workspace_membership(db, context.workspace_id, user_id)
        if membership is None:
            raise HTTPException(409, "Resolve task owner and assignee eligibility before moving")
        if destination is not None and destination.project.access_mode == "restricted":
            explicit = db.scalar(
                select(ProjectMembership.user_id).where(
                    ProjectMembership.workspace_id == context.workspace_id,
                    ProjectMembership.project_id == destination_id,
                    ProjectMembership.user_id == user_id,
                )
            )
            # Match existing project access: owners/admins have oversight, but
            # restricted-project assignment always needs explicit membership.
            oversight = user_id == context.workspace.owner_user_id or membership.role == "admin"
            if not explicit and (user_id == task.assignee_id or not oversight):
                raise HTTPException(409, "Task owner or assignee cannot access destination project")
    task.project_id = destination_id
    task.ever_project_linked = task.ever_project_linked or destination_id is not None
    task.updated_at = utcnow()
    record_activity(
        db,
        task,
        context.user,
        context,
        "project_changed",
        f"Project association: {source_id or 'workspace'} -> {destination_id or 'workspace'}",
    )
    db.flush()
    return task


@router.patch("/tasks/{task_id}/project", response_model=PublicTask)
def move_task(
    task_id: ResourceID,
    data: TaskProjectInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    task = change_task_project(db, task_id, data.project_id, context)
    db.commit()
    db.refresh(task)
    return task


class TaskFilters:
    def __init__(
        self,
        q: str = Query("", max_length=200),
        status: TaskStatus | None = None,
        priority: TaskPriority | None = None,
        category_id: int | None = Query(None, gt=0, le=9_223_372_036_854_775_807),
        project_id: int | None = Query(None, gt=0, le=9_223_372_036_854_775_807),
        assignee_id: str | None = Query(None, max_length=10, pattern=r"^(unassigned|[1-9]\d*)$"),
        overdue: bool = False,
        uncategorized: bool = False,
        due_from: date | None = None,
        due_to: date | None = None,
        undated: bool = False,
        workspace_only: bool = False,
    ):
        if due_from and due_to and due_from > due_to:
            raise HTTPException(422, "Due-date start must be on or before the end")
        if undated and (due_from or due_to):
            raise HTTPException(422, "Undated tasks cannot have a due-date range")
        if workspace_only and project_id is not None:
            raise HTTPException(422, "Choose a project or workspace-only tasks, not both")
        self.q, self.status, self.priority = q.strip(), status, priority
        self.category_id, self.assignee_id, self.overdue = category_id, assignee_id, overdue
        self.project_id = project_id
        self.uncategorized = uncategorized
        self.due_from, self.due_to = due_from, due_to
        self.undated, self.workspace_only = undated, workspace_only

    def apply(self, query):
        if self.q:
            query = query.where(
                or_(
                    Task.title.icontains(self.q, autoescape=True),
                    Task.description.icontains(self.q, autoescape=True),
                )
            )
        for field in ("status", "priority", "category_id", "project_id"):
            if getattr(self, field) is not None:
                query = query.where(getattr(Task, field) == getattr(self, field))
        if self.assignee_id is not None:
            query = query.where(
                Task.assignee_id.is_(None)
                if self.assignee_id == "unassigned"
                else Task.assignee_id == int(self.assignee_id)
            )
        if self.overdue:
            query = query.where(Task.due_date < utcnow().date(), Task.status != "done")
        if self.uncategorized:
            query = query.where(Task.category_id.is_(None))
        if self.due_from:
            query = query.where(Task.due_date >= self.due_from)
        if self.due_to:
            query = query.where(Task.due_date <= self.due_to)
        if self.undated:
            query = query.where(Task.due_date.is_(None))
        if self.workspace_only:
            query = query.where(Task.project_id.is_(None))
        return query


@router.get("/tasks", response_model=list[PublicTask])
def list_tasks(
    limit: int = Query(100, ge=1, le=100),
    offset: int = Query(0, ge=0, le=100_000),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    filters: TaskFilters = Depends(),
    context: WorkspaceContext = Depends(workspace_context),
):
    query = filters.apply(select(Task).where(task_visibility(context)))
    return db.scalars(
        query.order_by(Task.created_at.desc(), Task.id.desc()).offset(offset).limit(limit)
    ).all()


@router.get("/tasks/{task_id}", response_model=PublicTask)
def get_task(
    task_id: ResourceID,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    return authorized_task(db, task_id, context)


@router.post("/tasks", response_model=PublicTask, status_code=201)
def create_task(
    data: TaskInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, user)
    task = create_task_in_transaction(db, context, data)
    db.commit()
    db.refresh(task)
    logger.info("task_created")
    return task


def create_task_in_transaction(db, context: WorkspaceContext, data: TaskInput):
    """Shared creation policy/history. Caller holds workspace lock and commits once."""
    user = context.user
    validate_category(db, data.category_id, context)
    if data.project_id is not None:
        require_active(project_context(db, context, data.project_id, lock=True))
    task = Task(
        workspace_id=context.workspace_id,
        owner_id=user.id,
        ever_project_linked=data.project_id is not None,
        **data.model_dump(),
    )
    validate_assignment(db, data, context, task, creating=True)
    db.add(task)
    db.flush()
    record_activity(db, task, user, context, "created", "Task created")
    if task.assignee_id:
        assignment_event = record_activity(
            db,
            task,
            user,
            context,
            "assigned",
            f"Assigned to {db.get(User, task.assignee_id).email}",
        )
        notify_assignment(db, task, user.id, assignment_event)
    return task


@router.put("/tasks/{task_id}", response_model=PublicTask)
def update_task(
    task_id: ResourceID,
    data: TaskInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, user)
    task = authorized_task(db, task_id, context, manage=True)
    if "project_id" in data.model_fields_set and data.project_id != task.project_id:
        raise HTTPException(400, "Task project association cannot change through ordinary updates")
    if task.project_id is not None:
        require_active(project_context(db, context, task.project_id))
    validate_category(db, data.category_id, context)
    validate_assignment(db, data, context, task)
    if task.status != data.status:
        record_activity(
            db, task, user, context, "status_changed", f"{task.status} -> {data.status}"
        )
    assignment_event = None
    if "assignee_id" in data.model_fields_set and task.assignee_id != data.assignee_id:
        target = db.get(User, data.assignee_id).email if data.assignee_id else "Unassigned"
        assignment_event = record_activity(
            db, task, user, context, "assigned", f"Assignment changed: {target}"
        )
        task.assignee_id = data.assignee_id
    for field, value in data.model_dump(exclude={"assignee_id", "project_id"}).items():
        setattr(task, field, value)
    task.updated_at = utcnow()
    if assignment_event is not None:
        notify_assignment(db, task, user.id, assignment_event)
    db.commit()
    db.refresh(task)
    logger.info("task_updated")
    return task


@router.delete("/tasks/{task_id}", status_code=204)
def delete_task(
    task_id: ResourceID,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, user)
    task = authorized_task(db, task_id, context, manage=True)
    if task.ever_project_linked:
        raise HTTPException(
            status_code=409, detail="Tasks ever linked to a project must be retained"
        )
    # Remove history attached to a deliberately deleted task in this same commit.
    # PostgreSQL's tenant composite task FKs are restrictive without explicit CASCADE.
    db.execute(
        delete(TaskComment).where(
            TaskComment.workspace_id == context.workspace_id,
            TaskComment.task_id == task.id,
        )
    )
    db.execute(
        delete(TaskActivity).where(
            TaskActivity.workspace_id == context.workspace_id,
            TaskActivity.task_id == task.id,
        )
    )
    db.delete(task)
    db.commit()
    logger.info("task_deleted")
    return Response(status_code=204)


@router.patch("/tasks/{task_id}/status", response_model=PublicTask)
def change_status(
    task_id: ResourceID,
    data: StatusInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, user)
    task = authorized_task(db, task_id, context)
    if task.project_id is not None:
        require_active(project_context(db, context, task.project_id))
    if task.status != data.status:
        record_activity(
            db, task, user, context, "status_changed", f"{task.status} -> {data.status}"
        )
        task.status = data.status
        task.updated_at = utcnow()
        db.commit()
        db.refresh(task)
    return task


@router.get("/analytics", response_model=Analytics)
def analytics(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    scope = task_visibility(context)
    grouped = dict(
        db.execute(select(Task.status, func.count()).where(scope).group_by(Task.status)).all()
    )
    counts = {
        status: grouped.get(status, 0) for status in ("todo", "in_progress", "review", "done")
    }
    total = sum(counts.values())
    overdue = db.scalar(
        select(func.count(Task.id)).where(
            scope, Task.due_date < utcnow().date(), Task.status != "done"
        )
    )
    demos = db.scalar(select(func.count(Task.id)).where(scope, Task.demo_key.is_not(None)))
    return Analytics(
        total=total,
        completed=counts["done"],
        overdue=overdue,
        completion_rate=round(counts["done"] * 100 / total, 1) if total else 0,
        by_status=counts,
        demo_tasks=demos,
    )


@router.get("/team", response_model=list[PublicUser])
def team(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    return db.scalars(
        select(User)
        .join(WorkspaceMembership, WorkspaceMembership.user_id == User.id)
        .where(WorkspaceMembership.workspace_id == context.workspace_id)
        .order_by(User.email)
        .limit(1000)
    ).all()


@router.get("/tasks/{task_id}/comments", response_model=list[PublicComment])
def comments(
    task_id: ResourceID,
    limit: int = Query(100, ge=1, le=100),
    offset: int = Query(0, ge=0, le=100_000),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    task = authorized_task(db, task_id, context)
    rows = db.execute(
        select(TaskComment, User.email)
        .join(User, User.id == TaskComment.author_id)
        .where(
            TaskComment.task_id == task_id,
            TaskComment.workspace_id == context.workspace_id,
            TaskComment.workspace_id == task.workspace_id,
        )
        .order_by(TaskComment.created_at.desc(), TaskComment.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    mention_rows = (
        db.scalars(
            select(CommentMention).where(
                CommentMention.comment_id.in_([comment.id for comment, _ in rows])
            )
        ).all()
        if rows
        else []
    )
    mentions = {}
    for mention in mention_rows:
        mentions.setdefault(mention.comment_id, []).append(
            {"user_id": mention.user_id, "email": mention.email}
        )
    return [
        PublicComment(
            mentions=mentions.get(comment.id, []),
            id=comment.id,
            task_id=task_id,
            author_id=comment.author_id,
            author_email=email,
            body=comment.body,
            created_at=comment.created_at,
        )
        for comment, email in reversed(rows)
    ]


@router.get("/tasks/{task_id}/comments/{comment_id}", response_model=PublicComment)
def get_comment(
    task_id: ResourceID,
    comment_id: ResourceID,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    authorized_task(db, task_id, context)
    row = db.execute(
        select(TaskComment, User.email)
        .join(User, User.id == TaskComment.author_id)
        .where(
            TaskComment.id == comment_id,
            TaskComment.task_id == task_id,
            TaskComment.workspace_id == context.workspace_id,
        )
    ).first()
    if row is None:
        raise HTTPException(404, "Comment not found")
    comment, email = row
    mentions = db.scalars(
        select(CommentMention).where(CommentMention.comment_id == comment_id)
    ).all()
    return PublicComment(
        id=comment.id,
        task_id=task_id,
        author_id=comment.author_id,
        author_email=email,
        body=comment.body,
        created_at=comment.created_at,
        mentions=[{"user_id": m.user_id, "email": m.email} for m in mentions],
    )


@router.post("/tasks/{task_id}/comments", response_model=PublicComment, status_code=201)
def add_comment(
    task_id: ResourceID,
    data: CommentInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, user)
    task = authorized_task(db, task_id, context)
    if task.project_id is not None:
        require_active(project_context(db, context, task.project_id))
    comment = TaskComment(
        workspace_id=task.workspace_id, task_id=task.id, author_id=user.id, body=data.body
    )
    db.add(comment)
    mentions = add_comment_mentions_and_notifications(
        db, task, comment, context, data.mentioned_user_ids
    )
    db.commit()
    db.refresh(comment)
    return PublicComment(
        mentions=mentions,
        id=comment.id,
        task_id=task_id,
        author_id=user.id,
        author_email=user.email,
        body=comment.body,
        created_at=comment.created_at,
    )


@router.get("/tasks/{task_id}/activity", response_model=list[PublicActivity])
def activity(
    task_id: ResourceID,
    limit: int = Query(100, ge=1, le=100),
    offset: int = Query(0, ge=0, le=100_000),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    task = authorized_task(db, task_id, context)
    rows = db.execute(
        select(TaskActivity, User.email)
        .join(User, User.id == TaskActivity.actor_id)
        .where(
            TaskActivity.task_id == task_id,
            TaskActivity.workspace_id == context.workspace_id,
            TaskActivity.workspace_id == task.workspace_id,
        )
        .order_by(TaskActivity.created_at.desc(), TaskActivity.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    return [
        PublicActivity(
            id=item.id,
            actor_email=email,
            kind=item.kind,
            detail=item.detail,
            created_at=item.created_at,
        )
        for item, email in rows
    ]


@router.get("/tasks/{task_id}/activity/{activity_id}", response_model=PublicActivity)
def get_activity(
    task_id: ResourceID,
    activity_id: ResourceID,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    authorized_task(db, task_id, context)
    row = db.execute(
        select(TaskActivity, User.email)
        .join(User, User.id == TaskActivity.actor_id)
        .where(
            TaskActivity.id == activity_id,
            TaskActivity.task_id == task_id,
            TaskActivity.workspace_id == context.workspace_id,
        )
    ).first()
    if row is None:
        raise HTTPException(404, "Activity not found")
    item, email = row
    return PublicActivity(
        id=item.id,
        actor_email=email,
        kind=item.kind,
        detail=item.detail,
        created_at=item.created_at,
    )


@router.get("/categories", response_model=list[PublicCategory])
def list_categories(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    return db.scalars(
        select(Category)
        .where(Category.workspace_id == context.workspace_id)
        .order_by(Category.name)
    ).all()


@router.post("/categories", response_model=PublicCategory, status_code=201)
def create_category(
    data: CategoryInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, user)
    require_workspace_admin(context)
    category = Category(workspace_id=context.workspace_id, name=data.name)
    db.add(category)
    db.commit()
    db.refresh(category)
    return category


@router.get("/admin/users", response_model=list[PublicUser], tags=["administration"])
def list_users(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    require_workspace_admin(context)
    return db.scalars(
        select(User)
        .join(WorkspaceMembership, WorkspaceMembership.user_id == User.id)
        .where(WorkspaceMembership.workspace_id == context.workspace_id)
        .order_by(User.id)
        .limit(100)
    ).all()

"""Transactional project policy. Callers commit once after every mutation."""

from dataclasses import dataclass

from fastapi import HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from backend.models import (
    Project,
    ProjectEvent,
    ProjectMembership,
    Task,
    User,
    WorkspaceMembership,
    utcnow,
)
from backend.schemas import PublicProject, PublicProjectEvent, PublicProjectMember
from backend.security import WorkspaceContext


@dataclass(frozen=True)
class ProjectContext:
    workspace: WorkspaceContext
    project: Project
    membership: ProjectMembership | None

    @property
    def is_owner(self):
        return self.project.owner_user_id == self.workspace.user.id

    @property
    def is_manager(self):
        return self.membership is not None and self.membership.role == "manager"

    @property
    def is_admin(self):
        return self.workspace.is_admin

    @property
    def can_manage_members(self):
        return self.is_owner or self.is_admin or self.is_manager

    @property
    def effective_role(self):
        return "owner" if self.is_owner else "manager" if self.is_manager else "member"


def project_access_filter(context: WorkspaceContext):
    """Restrict every list to the selected workspace and currently accessible projects."""
    scope = Project.workspace_id == context.workspace_id
    if context.is_admin:
        return scope
    explicit = (
        select(ProjectMembership.user_id)
        .where(
            ProjectMembership.workspace_id == Project.workspace_id,
            ProjectMembership.project_id == Project.id,
            ProjectMembership.user_id == context.user.id,
        )
        .exists()
    )
    return scope & or_(Project.access_mode == "workspace", explicit)


def project_context(
    db: Session, context: WorkspaceContext, project_id: int, *, lock: bool = False
) -> ProjectContext:
    query = select(Project).where(
        Project.id == project_id, Project.workspace_id == context.workspace_id
    )
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    project = db.scalar(query)
    if project is None:
        raise HTTPException(404, "Project not found")
    membership = db.scalar(
        select(ProjectMembership).where(
            ProjectMembership.workspace_id == context.workspace_id,
            ProjectMembership.project_id == project_id,
            ProjectMembership.user_id == context.user.id,
        )
    )
    if project.access_mode == "restricted" and not context.is_admin and membership is None:
        raise HTTPException(404, "Project not found")
    return ProjectContext(context, project, membership)


def public_project(project: Project, context: ProjectContext) -> PublicProject:
    return PublicProject(
        id=project.id,
        workspace_id=project.workspace_id,
        name=project.name,
        description=project.description,
        status=project.status,
        access_mode=project.access_mode,
        owner_user_id=project.owner_user_id,
        created_by_id=project.created_by_id,
        archived_at=project.archived_at,
        created_at=project.created_at,
        updated_at=project.updated_at,
        effective_role=context.effective_role,
        is_explicit_member=context.membership is not None,
    )


def require_project_settings(context: ProjectContext):
    if not (context.is_owner or context.is_admin):
        raise HTTPException(403, "Project owner or workspace administrator access required")


def require_active(context: ProjectContext):
    if context.project.status != "active":
        raise HTTPException(409, "Archived projects are read-only")


def create_project(
    db: Session, context: WorkspaceContext, name: str, description: str, access_mode: str
):
    project = Project(
        workspace_id=context.workspace_id,
        name=name,
        description=description,
        access_mode=access_mode,
        owner_user_id=context.user.id,
        created_by_id=context.user.id,
    )
    db.add(project)
    db.flush()
    membership = ProjectMembership(
        workspace_id=context.workspace_id,
        project_id=project.id,
        user_id=context.user.id,
        role="member",
    )
    db.add(membership)
    db.flush()
    return ProjectContext(context, project, membership)


def record_event(db: Session, context: ProjectContext, kind: str, **values):
    event = ProjectEvent(
        workspace_id=context.workspace.workspace_id,
        project_id=context.project.id,
        actor_id=context.workspace.user.id,
        kind=kind,
        **values,
    )
    db.add(event)
    return event


def ensure_restricted_eligibility(db: Session, context: ProjectContext, *, excluded_user_id=None):
    """Do not strand task owners or assignees outside restricted project access."""
    rows = db.execute(
        select(Task.owner_id, Task.assignee_id).where(
            Task.workspace_id == context.workspace.workspace_id,
            Task.project_id == context.project.id,
        )
    ).all()
    involved = {user_id for row in rows for user_id in row if user_id is not None}
    if excluded_user_id is not None:
        involved &= {excluded_user_id}
    if not involved:
        return
    active = {
        member.user_id: member.role
        for member in db.scalars(
            select(WorkspaceMembership).where(
                WorkspaceMembership.workspace_id == context.workspace.workspace_id,
                WorkspaceMembership.user_id.in_(involved),
            )
        )
    }
    explicit = set(
        db.scalars(
            select(ProjectMembership.user_id).where(
                ProjectMembership.workspace_id == context.workspace.workspace_id,
                ProjectMembership.project_id == context.project.id,
                ProjectMembership.user_id.in_(involved),
            )
        )
    )
    if excluded_user_id is not None:
        explicit.discard(excluded_user_id)
    for user_id in involved:
        if user_id not in active or (
            user_id != context.workspace.workspace.owner_user_id
            and active[user_id] != "admin"
            and user_id not in explicit
        ):
            raise HTTPException(409, "Resolve project task ownership and assignments first")


def change_access_mode(db: Session, context: ProjectContext, access_mode: str):
    require_project_settings(context)
    require_active(context)
    old = context.project.access_mode
    if old == access_mode:
        raise HTTPException(409, "Project already has that access mode")
    if access_mode == "restricted":
        ensure_restricted_eligibility(db, context)
    context.project.access_mode = access_mode
    context.project.updated_at = utcnow()
    record_event(db, context, "access_mode_changed", old_value=old, new_value=access_mode)


def change_metadata(db: Session, context: ProjectContext, data):
    """Apply changed fields and their complete before/after audit in one transaction."""
    require_project_settings(context)
    require_active(context)
    changes = {}
    for field in ("name", "description"):
        value = getattr(data, field)
        previous = getattr(context.project, field)
        if value is not None and value != previous:
            changes[field] = {"before": previous, "after": value}
    if not changes:
        return False
    for field, values in changes.items():
        setattr(context.project, field, values["after"])
    context.project.updated_at = utcnow()
    record_event(db, context, "metadata_changed", metadata_payload=changes)
    return True


def archive_project(db: Session, context: ProjectContext):
    require_project_settings(context)
    require_active(context)
    now = utcnow()
    context.project.status = "archived"
    context.project.archived_at = now
    context.project.updated_at = now
    record_event(
        db, context, "archived", old_value="active", new_value="archived", archive_timestamp=now
    )


def restore_project(db: Session, context: ProjectContext):
    require_project_settings(context)
    if context.project.status != "archived":
        raise HTTPException(409, "Project is already active")
    archive_time = context.project.archived_at
    context.project.status = "active"
    context.project.archived_at = None
    context.project.updated_at = utcnow()
    record_event(
        db,
        context,
        "restored",
        old_value="archived",
        new_value="active",
        archive_timestamp=archive_time,
    )


def project_member(db: Session, context: ProjectContext, user_id: int):
    return db.scalar(
        select(ProjectMembership).where(
            ProjectMembership.workspace_id == context.workspace.workspace_id,
            ProjectMembership.project_id == context.project.id,
            ProjectMembership.user_id == user_id,
        )
    )


def require_member_admin(context: ProjectContext, role: str):
    if not context.can_manage_members:
        raise HTTPException(403, "Project membership administration required")
    if role == "manager" and not (context.is_owner or context.is_admin):
        raise HTTPException(403, "Only project owners and workspace administrators manage managers")


def add_project_member(db: Session, context: ProjectContext, user_id: int, role: str):
    require_member_admin(context, role)
    require_active(context)
    if (
        db.scalar(
            select(WorkspaceMembership.id).where(
                WorkspaceMembership.workspace_id == context.workspace.workspace_id,
                WorkspaceMembership.user_id == user_id,
            )
        )
        is None
    ):
        raise HTTPException(400, "Target must be an active member of this workspace")
    if project_member(db, context, user_id) is not None:
        raise HTTPException(409, "User is already a project member")
    member = ProjectMembership(
        workspace_id=context.workspace.workspace_id,
        project_id=context.project.id,
        user_id=user_id,
        role=role,
    )
    db.add(member)
    event = record_event(db, context, "member_added", subject_user_id=user_id, new_value=role)
    from backend.notifications import notify_project_member

    notify_project_member(db, context, event, user_id, role, added=True)
    return member


def change_project_member_role(db: Session, context: ProjectContext, user_id: int, role: str):
    require_member_admin(context, role)
    require_active(context)
    member = project_member(db, context, user_id)
    if member is None:
        raise HTTPException(404, "Project member not found")
    if user_id == context.project.owner_user_id:
        raise HTTPException(400, "The owner role derives from project ownership")
    if member.role == "manager" and not (context.is_owner or context.is_admin):
        raise HTTPException(403, "Only project owners and workspace administrators manage managers")
    if member.role == role:
        raise HTTPException(409, "Project member already has that role")
    old = member.role
    member.role = role
    event = record_event(
        db, context, "member_role_changed", subject_user_id=user_id, old_value=old, new_value=role
    )
    from backend.notifications import notify_project_member

    notify_project_member(db, context, event, user_id, role)
    return member


def remove_project_member(db: Session, context: ProjectContext, user_id: int):
    member = project_member(db, context, user_id)
    if member is None:
        raise HTTPException(404, "Project member not found")
    if user_id == context.project.owner_user_id:
        raise HTTPException(400, "The project owner cannot be removed")
    require_member_admin(context, member.role)
    if context.project.status == "archived" and not (context.is_owner or context.is_admin):
        raise HTTPException(409, "Archived projects allow administrator cleanup only")
    if context.project.access_mode == "restricted":
        ensure_restricted_eligibility(db, context, excluded_user_id=user_id)
    record_event(db, context, "member_removed", subject_user_id=user_id, old_value=member.role)
    db.delete(member)


def list_project_members(db: Session, context: ProjectContext):
    rows = db.execute(
        select(ProjectMembership, User.email)
        .join(User, User.id == ProjectMembership.user_id)
        .where(
            ProjectMembership.workspace_id == context.workspace.workspace_id,
            ProjectMembership.project_id == context.project.id,
        )
        .order_by(User.email, ProjectMembership.user_id)
    ).all()
    return [
        PublicProjectMember(
            user_id=member.user_id,
            email=email,
            role="owner" if member.user_id == context.project.owner_user_id else member.role,
            stored_role=member.role,
            joined_at=member.created_at,
        )
        for member, email in rows
    ]


def list_project_events(db: Session, context: ProjectContext, limit: int, offset: int):
    events = db.scalars(
        select(ProjectEvent)
        .where(
            ProjectEvent.workspace_id == context.workspace.workspace_id,
            ProjectEvent.project_id == context.project.id,
        )
        .order_by(ProjectEvent.created_at.desc(), ProjectEvent.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    return [PublicProjectEvent.model_validate(event, from_attributes=True) for event in events]

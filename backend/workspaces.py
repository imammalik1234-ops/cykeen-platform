"""Transactional service primitives for workspace ownership and membership lifecycle."""

from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session

from backend.models import (
    MembershipEvent,
    Project,
    ProjectEvent,
    ProjectMembership,
    Task,
    WorkspaceMembership,
    utcnow,
)
from backend.security import lock_workspace_row


def transfer_workspace_ownership(
    db: Session, workspace_id: int, new_owner_user_id: int, actor_user_id: int
) -> None:
    """Transfer ownership to an active member; caller owns the transaction."""
    workspace = lock_workspace_row(db, workspace_id)
    if workspace is None:
        raise ValueError("workspace does not exist")
    if workspace.owner_user_id != actor_user_id:
        raise ValueError("only the current workspace owner can transfer ownership")
    if (
        db.scalar(
            select(WorkspaceMembership.id).where(
                WorkspaceMembership.workspace_id == workspace_id,
                WorkspaceMembership.user_id == new_owner_user_id,
            )
        )
        is None
    ):
        raise ValueError("new owner must be an active workspace member")
    previous_owner_user_id = workspace.owner_user_id
    if previous_owner_user_id == new_owner_user_id:
        return
    workspace.owner_user_id = new_owner_user_id
    workspace.updated_at = utcnow()
    db.add_all(
        [
            MembershipEvent(
                workspace_id=workspace_id,
                user_id=affected_user_id,
                actor_id=actor_user_id,
                kind="owner_transferred",
            )
            for affected_user_id in (previous_owner_user_id, new_owner_user_id)
        ]
    )


def remove_workspace_member(
    db: Session,
    workspace_id: int,
    user_id: int,
    actor_user_id: int,
    transfer_owned_tasks_to: int | None = None,
) -> None:
    """Remove membership after task transfer, clearing assignments and preserving history."""
    workspace = lock_workspace_row(db, workspace_id)
    if workspace is None:
        raise ValueError("workspace does not exist")
    actor = db.scalar(
        select(WorkspaceMembership)
        .where(
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.user_id == actor_user_id,
        )
        .execution_options(populate_existing=True)
    )
    if actor is None or (
        actor_user_id != user_id
        and actor_user_id != workspace.owner_user_id
        and actor.role != "admin"
    ):
        raise ValueError("current workspace administrator access required")
    if workspace.owner_user_id == user_id:
        raise ValueError("transfer workspace ownership before removing its owner")
    membership = db.scalar(
        select(WorkspaceMembership)
        .where(
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.user_id == user_id,
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if membership is None:
        raise ValueError("membership does not exist")
    projects = db.scalars(
        select(Project)
        .join(
            ProjectMembership,
            (ProjectMembership.workspace_id == Project.workspace_id)
            & (ProjectMembership.project_id == Project.id),
        )
        .where(Project.workspace_id == workspace_id, ProjectMembership.user_id == user_id)
        .order_by(Project.id)
        .with_for_update()
    ).all()
    if any(project.owner_user_id == user_id for project in projects):
        raise ValueError("transfer project ownership before removing this workspace member")
    if (
        membership.role == "admin"
        and actor_user_id != workspace.owner_user_id
        and actor_user_id != user_id
    ):
        raise ValueError("only the current owner can remove workspace administrators")
    # Workspace -> membership -> task IDs is the common lock order for removals.
    db.scalars(
        select(Task.id)
        .where(
            Task.workspace_id == workspace_id,
            or_(Task.owner_id == user_id, Task.assignee_id == user_id),
        )
        .order_by(Task.id)
        .with_for_update()
    ).all()
    owns_tasks = (
        db.scalar(
            select(Task.id)
            .where(Task.workspace_id == workspace_id, Task.owner_id == user_id)
            .limit(1)
        )
        is not None
    )
    if owns_tasks and transfer_owned_tasks_to is None:
        raise ValueError("transfer owned tasks before removing this member")
    if transfer_owned_tasks_to is not None:
        if (
            transfer_owned_tasks_to == user_id
            or db.scalar(
                select(WorkspaceMembership.id).where(
                    WorkspaceMembership.workspace_id == workspace_id,
                    WorkspaceMembership.user_id == transfer_owned_tasks_to,
                )
            )
            is None
        ):
            raise ValueError("task transfer target must be another active workspace member")
        target_membership = db.scalar(
            select(WorkspaceMembership).where(
                WorkspaceMembership.workspace_id == workspace_id,
                WorkspaceMembership.user_id == transfer_owned_tasks_to,
            )
        )
        restricted_projects = db.scalars(
            select(Project)
            .join(Task, Task.project_id == Project.id)
            .where(
                Task.workspace_id == workspace_id,
                Task.owner_id == user_id,
                Project.workspace_id == workspace_id,
                Project.access_mode == "restricted",
            )
            .distinct()
        ).all()
        for project in restricted_projects:
            if (
                transfer_owned_tasks_to != workspace.owner_user_id
                and target_membership.role != "admin"
                and db.scalar(
                    select(ProjectMembership.user_id).where(
                        ProjectMembership.workspace_id == workspace_id,
                        ProjectMembership.project_id == project.id,
                        ProjectMembership.user_id == transfer_owned_tasks_to,
                    )
                )
                is None
            ):
                raise ValueError("task transfer target must be eligible for the restricted project")
        db.execute(
            update(Task)
            .where(Task.workspace_id == workspace_id, Task.owner_id == user_id)
            .values(owner_id=transfer_owned_tasks_to, updated_at=utcnow())
        )
    db.execute(
        update(Task)
        .where(Task.workspace_id == workspace_id, Task.assignee_id == user_id)
        .values(assignee_id=None)
    )
    for project in projects:
        project_member = db.scalar(
            select(ProjectMembership).where(
                ProjectMembership.workspace_id == workspace_id,
                ProjectMembership.project_id == project.id,
                ProjectMembership.user_id == user_id,
            )
        )
        db.add(
            ProjectEvent(
                workspace_id=workspace_id,
                project_id=project.id,
                actor_id=actor_user_id,
                kind="member_removed",
                subject_user_id=user_id,
                old_value=project_member.role,
            )
        )
        db.delete(project_member)
    db.flush()
    db.add(
        MembershipEvent(
            workspace_id=workspace_id,
            user_id=user_id,
            actor_id=actor_user_id,
            kind="removed",
            old_role=membership.role,
        )
    )
    db.delete(membership)

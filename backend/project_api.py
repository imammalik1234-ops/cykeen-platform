"""Authenticated project routes; business policy lives in backend.projects."""

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Project, ProjectMembership, User
from backend.projects import (
    ProjectContext,
    add_project_member,
    archive_project,
    change_access_mode,
    change_metadata,
    change_project_member_role,
    create_project,
    list_project_events,
    list_project_members,
    project_access_filter,
    project_context,
    public_project,
    remove_project_member,
    restore_project,
)
from backend.schemas import (
    ProjectAccessInput,
    ProjectCreate,
    ProjectMemberInput,
    ProjectMemberRoleInput,
    ProjectSettingsInput,
    PublicProject,
    PublicProjectEvent,
    PublicProjectMember,
)
from backend.security import (
    ResourceID,
    WorkspaceContext,
    current_user,
    locked_workspace_context,
    workspace_context,
)

router = APIRouter(prefix="/api/projects", tags=["projects"])


@router.post("", response_model=PublicProject, status_code=201)
def create(
    data: ProjectCreate,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, user)
    project = create_project(db, context, data.name, data.description, data.access_mode)
    db.commit()
    db.refresh(project.project)
    return public_project(project.project, project)


@router.get("", response_model=list[PublicProject])
def list_projects(
    limit: int = Query(100, ge=1, le=100),
    offset: int = Query(0, ge=0, le=100_000),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    projects = db.scalars(
        select(Project)
        .where(project_access_filter(context))
        .order_by(Project.created_at.desc(), Project.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    if not projects:
        return []
    membership_by_project = {
        member.project_id: member
        for member in db.scalars(
            select(ProjectMembership).where(
                ProjectMembership.workspace_id == context.workspace_id,
                ProjectMembership.user_id == context.user.id,
                ProjectMembership.project_id.in_([project.id for project in projects]),
            )
        )
    }
    return [
        public_project(
            project, ProjectContext(context, project, membership_by_project.get(project.id))
        )
        for project in projects
    ]


@router.get("/{project_id}", response_model=PublicProject)
def retrieve(
    project_id: ResourceID,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    project = project_context(db, context, project_id)
    return public_project(project.project, project)


@router.patch("/{project_id}", response_model=PublicProject)
def update_metadata(
    project_id: ResourceID,
    data: ProjectSettingsInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, user)
    project = project_context(db, context, project_id, lock=True)
    change_metadata(db, project, data)
    db.commit()
    db.refresh(project.project)
    return public_project(project.project, project)


@router.patch("/{project_id}/access-mode", response_model=PublicProject)
def set_access_mode(
    project_id: ResourceID,
    data: ProjectAccessInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, user)
    project = project_context(db, context, project_id, lock=True)
    change_access_mode(db, project, data.access_mode)
    db.commit()
    db.refresh(project.project)
    return public_project(project.project, project)


@router.post("/{project_id}/archive", response_model=PublicProject)
def archive(
    project_id: ResourceID,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, user)
    project = project_context(db, context, project_id, lock=True)
    archive_project(db, project)
    db.commit()
    db.refresh(project.project)
    return public_project(project.project, project)


@router.post("/{project_id}/restore", response_model=PublicProject)
def restore(
    project_id: ResourceID,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, user)
    project = project_context(db, context, project_id, lock=True)
    restore_project(db, project)
    db.commit()
    db.refresh(project.project)
    return public_project(project.project, project)


@router.get("/{project_id}/members", response_model=list[PublicProjectMember])
def members(
    project_id: ResourceID,
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    project = project_context(db, context, project_id)
    return list_project_members(db, project)


@router.post("/{project_id}/members", response_model=PublicProjectMember, status_code=201)
def add_member(
    project_id: ResourceID,
    data: ProjectMemberInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, user)
    project = project_context(db, context, project_id, lock=True)
    member = add_project_member(db, project, data.user_id, data.role)
    db.commit()
    db.refresh(member)
    return PublicProjectMember(
        user_id=member.user_id,
        email=db.get(User, member.user_id).email,
        role=member.role,
        stored_role=member.role,
        joined_at=member.created_at,
    )


@router.patch("/{project_id}/members/{member_id}", response_model=PublicProjectMember)
def change_member_role(
    project_id: ResourceID,
    member_id: ResourceID,
    data: ProjectMemberRoleInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, user)
    project = project_context(db, context, project_id, lock=True)
    member = change_project_member_role(db, project, member_id, data.role)
    db.commit()
    db.refresh(member)
    return PublicProjectMember(
        user_id=member.user_id,
        email=db.get(User, member.user_id).email,
        role=member.role,
        stored_role=member.role,
        joined_at=member.created_at,
    )


@router.delete("/{project_id}/members/{member_id}", status_code=204)
def remove_member(
    project_id: ResourceID,
    member_id: ResourceID,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    context = locked_workspace_context(db, context.workspace_id, user)
    project = project_context(db, context, project_id, lock=True)
    remove_project_member(db, project, member_id)
    db.commit()
    return Response(status_code=204)


@router.get("/{project_id}/activity", response_model=list[PublicProjectEvent])
def activity(
    project_id: ResourceID,
    limit: int = Query(100, ge=1, le=100),
    offset: int = Query(0, ge=0, le=100_000),
    db: Session = Depends(get_db),
    context: WorkspaceContext = Depends(workspace_context),
):
    project = project_context(db, context, project_id)
    return list_project_events(db, project, limit, offset)

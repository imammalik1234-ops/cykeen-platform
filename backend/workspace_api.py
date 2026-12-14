"""Workspace creation, invitations, and membership lifecycle endpoints."""

import re
import secrets
import unicodedata
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import (
    MembershipEvent,
    User,
    Workspace,
    WorkspaceInvitation,
    WorkspaceMembership,
    utcnow,
)
from backend.schemas import (
    CreatedInvitation,
    InvitationAccept,
    InvitationCreate,
    MemberRoleInput,
    MembershipRemovalInput,
    OwnershipTransferInput,
    PublicInvitation,
    PublicMember,
    PublicWorkspace,
    WorkspaceCreate,
    WorkspaceSettingsInput,
)
from backend.security import (
    ResourceID,
    WorkspaceContext,
    current_user,
    is_expired,
    lock_workspace_row,
    locked_workspace_context,
    token_hash,
)
from backend.workspaces import remove_workspace_member, transfer_workspace_ownership

router = APIRouter(prefix="/api", tags=["workspaces"])


def public_workspace(db: Session, workspace: Workspace, user_id: int) -> PublicWorkspace:
    membership = db.scalar(
        select(WorkspaceMembership).where(
            WorkspaceMembership.workspace_id == workspace.id,
            WorkspaceMembership.user_id == user_id,
        )
    )
    if membership is None:
        raise HTTPException(404, "Workspace not found")
    return PublicWorkspace(
        id=workspace.id,
        name=workspace.name,
        slug=workspace.slug,
        role=membership.role,
        is_owner=workspace.owner_user_id == user_id,
    )


def context_for(db: Session, workspace_id: int, user: User) -> WorkspaceContext:
    membership = db.scalar(
        select(WorkspaceMembership).where(
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.user_id == user.id,
        )
    )
    if membership is None:
        raise HTTPException(404, "Workspace not found")
    workspace = db.get(Workspace, workspace_id)
    if workspace is None:
        raise HTTPException(404, "Workspace not found")
    return WorkspaceContext(workspace, membership, user)


def require_admin(context: WorkspaceContext):
    if not context.is_admin:
        raise HTTPException(403, "Workspace administrator access required")


def slug_base(name: str) -> str:
    value = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    value = re.sub(r"[^a-z0-9]+", "-", value).strip("-")[:90].strip("-")
    return value or "workspace"


@router.post("/workspaces", response_model=PublicWorkspace, status_code=201)
def create_workspace(
    data: WorkspaceCreate, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    base = slug_base(data.name)
    slug = base
    suffix = 2
    while db.scalar(select(Workspace.id).where(Workspace.slug == slug)) is not None:
        slug = f"{base[:90]}-{suffix}"
        suffix += 1
    workspace = Workspace(name=data.name, slug=slug, owner_user_id=user.id, created_by_id=user.id)
    db.add(workspace)
    try:
        db.flush()
        membership = WorkspaceMembership(workspace_id=workspace.id, user_id=user.id, role="member")
        db.add(membership)
        db.flush()
        db.add(
            MembershipEvent(
                workspace_id=workspace.id,
                user_id=user.id,
                actor_id=user.id,
                kind="added",
                new_role="member",
            )
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Workspace could not be created") from None
    db.refresh(workspace)
    return public_workspace(db, workspace, user.id)


@router.patch("/workspaces/{workspace_id}", response_model=PublicWorkspace)
def update_workspace(
    workspace_id: ResourceID,
    data: WorkspaceSettingsInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    context = locked_workspace_context(db, workspace_id, user)
    require_admin(context)
    if data.name is not None:
        context.workspace.name = data.name
    if data.slug is not None:
        context.workspace.slug = data.slug
    context.workspace.updated_at = utcnow()
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Workspace slug is already in use") from None
    return public_workspace(db, context.workspace, user.id)


@router.get("/workspaces/{workspace_id}/members", response_model=list[PublicMember])
def list_members(
    workspace_id: ResourceID, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    context_for(db, workspace_id, user)
    rows = db.execute(
        select(WorkspaceMembership, User, Workspace)
        .join(User, User.id == WorkspaceMembership.user_id)
        .join(Workspace, Workspace.id == WorkspaceMembership.workspace_id)
        .where(WorkspaceMembership.workspace_id == workspace_id)
        .order_by(User.email)
    ).all()
    return [
        PublicMember(
            user_id=m.user_id,
            email=member.email,
            role=m.role,
            is_owner=w.owner_user_id == m.user_id,
            joined_at=m.created_at,
        )
        for m, member, w in rows
    ]


@router.patch("/workspaces/{workspace_id}/members/{member_id}", response_model=PublicMember)
def change_member_role(
    workspace_id: ResourceID,
    member_id: ResourceID,
    data: MemberRoleInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    context = locked_workspace_context(db, workspace_id, user)
    require_admin(context)
    if not context.is_owner:
        raise HTTPException(403, "Only the workspace owner can change member roles")
    target = db.scalar(
        select(WorkspaceMembership)
        .where(
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.user_id == member_id,
        )
        .execution_options(populate_existing=True)
    )
    target_user = db.get(User, member_id)
    if target is None or target_user is None:
        raise HTTPException(404, "Workspace member not found")
    if member_id == context.workspace.owner_user_id:
        raise HTTPException(400, "The owner role is derived from workspace ownership")
    old_role = target.role
    target.role = data.role
    db.add(
        MembershipEvent(
            workspace_id=workspace_id,
            user_id=member_id,
            actor_id=user.id,
            kind="role_changed",
            old_role=old_role,
            new_role=data.role,
        )
    )
    db.commit()
    return PublicMember(
        user_id=member_id,
        email=target_user.email,
        role=target.role,
        is_owner=False,
        joined_at=target.created_at,
    )


@router.delete("/workspaces/{workspace_id}/members/{member_id}", status_code=204)
def delete_member(
    workspace_id: ResourceID,
    member_id: ResourceID,
    data: MembershipRemovalInput | None = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    context = locked_workspace_context(db, workspace_id, user)
    require_admin(context)
    if member_id == user.id:
        raise HTTPException(400, "Use the leave-workspace action to remove yourself")
    target = db.scalar(
        select(WorkspaceMembership).where(
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.user_id == member_id,
        )
    )
    if target is None:
        raise HTTPException(404, "Workspace member not found")
    if target.role == "admin" and not context.is_owner:
        raise HTTPException(403, "Only the owner can remove workspace administrators")
    try:
        remove_workspace_member(
            db, workspace_id, member_id, user.id, data.transfer_owned_tasks_to if data else None
        )
        db.commit()
    except ValueError as error:
        db.rollback()
        raise HTTPException(400, str(error)) from None
    return None


@router.post("/workspaces/{workspace_id}/ownership-transfer", response_model=PublicWorkspace)
def change_owner(
    workspace_id: ResourceID,
    data: OwnershipTransferInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    context = locked_workspace_context(db, workspace_id, user)
    if not context.is_owner:
        raise HTTPException(403, "Only the workspace owner can transfer ownership")
    try:
        transfer_workspace_ownership(db, workspace_id, data.new_owner_user_id, user.id)
        db.commit()
    except ValueError as error:
        db.rollback()
        raise HTTPException(400, str(error)) from None
    db.refresh(context.workspace)
    return public_workspace(db, context.workspace, data.new_owner_user_id)


@router.post("/workspaces/{workspace_id}/leave", status_code=204)
def leave_workspace(
    workspace_id: ResourceID,
    data: MembershipRemovalInput | None = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    locked_workspace_context(db, workspace_id, user)
    try:
        remove_workspace_member(
            db, workspace_id, user.id, user.id, data.transfer_owned_tasks_to if data else None
        )
        db.commit()
    except ValueError as error:
        db.rollback()
        raise HTTPException(400, str(error)) from None
    return None


@router.post(
    "/workspaces/{workspace_id}/invitations", response_model=CreatedInvitation, status_code=201
)
def create_invitation(
    workspace_id: ResourceID,
    data: InvitationCreate,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    context = locked_workspace_context(db, workspace_id, user)
    require_admin(context)
    if data.role == "admin" and not context.is_owner:
        raise HTTPException(403, "Only the owner can invite workspace administrators")
    if (
        db.scalar(
            select(WorkspaceMembership.id)
            .join(User, User.id == WorkspaceMembership.user_id)
            .where(WorkspaceMembership.workspace_id == workspace_id, User.email == data.email)
        )
        is not None
    ):
        raise HTTPException(409, "That user is already a workspace member")
    pending = db.scalar(
        select(WorkspaceInvitation).where(
            WorkspaceInvitation.workspace_id == workspace_id,
            WorkspaceInvitation.invitee_email == data.email,
            WorkspaceInvitation.status == "pending",
        )
    )
    now = utcnow()
    if pending is not None:
        if not is_expired(pending.expires_at):
            raise HTTPException(409, "A pending invitation already exists for that email")
        pending.status = "expired"
    token = secrets.token_urlsafe(32)
    invite = WorkspaceInvitation(
        workspace_id=workspace_id,
        invitee_email=data.email,
        role=data.role,
        inviter_user_id=user.id,
        token_hash=token_hash(token),
        status="pending",
        expires_at=now + timedelta(days=7),
    )
    db.add(invite)
    db.commit()
    db.refresh(invite)
    return CreatedInvitation(
        id=invite.id,
        workspace_id=workspace_id,
        invitee_email=invite.invitee_email,
        role=invite.role,
        status=invite.status,
        expires_at=invite.expires_at,
        accepted_at=invite.accepted_at,
        revoked_at=invite.revoked_at,
        created_at=invite.created_at,
        invitation_token=token,
    )


@router.get("/workspaces/{workspace_id}/invitations", response_model=list[PublicInvitation])
def list_invitations(
    workspace_id: ResourceID, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    context = context_for(db, workspace_id, user)
    require_admin(context)
    rows = db.scalars(
        select(WorkspaceInvitation)
        .where(WorkspaceInvitation.workspace_id == workspace_id)
        .order_by(WorkspaceInvitation.created_at.desc())
    ).all()
    utcnow()
    return [
        PublicInvitation(
            id=i.id,
            workspace_id=i.workspace_id,
            invitee_email=i.invitee_email,
            role=i.role,
            status="expired" if i.status == "pending" and is_expired(i.expires_at) else i.status,
            expires_at=i.expires_at,
            accepted_at=i.accepted_at,
            revoked_at=i.revoked_at,
            created_at=i.created_at,
        )
        for i in rows
    ]


@router.delete(
    "/workspaces/{workspace_id}/invitations/{invitation_id}", response_model=PublicInvitation
)
def revoke_invitation(
    workspace_id: ResourceID,
    invitation_id: ResourceID,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    context = locked_workspace_context(db, workspace_id, user)
    require_admin(context)
    invite = db.scalar(
        select(WorkspaceInvitation)
        .where(
            WorkspaceInvitation.id == invitation_id,
            WorkspaceInvitation.workspace_id == workspace_id,
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if invite is None:
        raise HTTPException(404, "Invitation not found")
    if invite.status != "pending":
        raise HTTPException(409, "Only a pending invitation can be revoked")
    invite.status = "revoked"
    invite.revoked_at = utcnow()
    db.commit()
    return PublicInvitation(
        id=invite.id,
        workspace_id=invite.workspace_id,
        invitee_email=invite.invitee_email,
        role=invite.role,
        status=invite.status,
        expires_at=invite.expires_at,
        accepted_at=invite.accepted_at,
        revoked_at=invite.revoked_at,
        created_at=invite.created_at,
    )


@router.post("/invitations/accept", response_model=PublicWorkspace)
def accept_invitation(
    data: InvitationAccept, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    workspace_id = db.scalar(
        select(WorkspaceInvitation.workspace_id).where(
            WorkspaceInvitation.token_hash == token_hash(data.token)
        )
    )
    if workspace_id is None:
        raise HTTPException(404, "Invitation is invalid or no longer available")
    workspace = lock_workspace_row(db, workspace_id)
    if workspace is None:
        raise HTTPException(404, "Invitation is invalid or no longer available")
    invite = db.scalar(
        select(WorkspaceInvitation)
        .where(
            WorkspaceInvitation.token_hash == token_hash(data.token),
            WorkspaceInvitation.workspace_id == workspace_id,
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if invite is None or invite.status != "pending":
        raise HTTPException(404, "Invitation is invalid or no longer available")
    if is_expired(invite.expires_at):
        invite.status = "expired"
        db.commit()
        raise HTTPException(410, "Invitation has expired")
    if not secrets.compare_digest(invite.invitee_email, user.email):
        raise HTTPException(403, "Sign in with the email address this invitation was sent to")
    if (
        db.scalar(
            select(WorkspaceMembership.id).where(
                WorkspaceMembership.workspace_id == invite.workspace_id,
                WorkspaceMembership.user_id == user.id,
            )
        )
        is not None
    ):
        raise HTTPException(409, "You are already a workspace member")
    invite.status = "accepted"
    invite.accepted_at = utcnow()
    invite.accepted_user_id = user.id
    db.add(WorkspaceMembership(workspace_id=workspace.id, user_id=user.id, role=invite.role))
    db.add(
        MembershipEvent(
            workspace_id=workspace.id,
            user_id=user.id,
            actor_id=user.id,
            kind="added",
            new_role=invite.role,
        )
    )
    db.commit()
    return public_workspace(db, workspace, user.id)

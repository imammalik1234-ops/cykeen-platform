"""Argon2id hashing, opaque server sessions and owner/admin dependencies."""

import hashlib
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Annotated

from argon2 import PasswordHasher, Type
from fastapi import Depends, HTTPException, Path, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import LoginSession, User, Workspace, WorkspaceMembership

PASSWORD_HASHER = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=4, type=Type.ID)
DUMMY_HASH = PASSWORD_HASHER.hash(secrets.token_urlsafe(32))
COOKIE_NAME = "apexium_session"
ResourceID = Annotated[int, Path(gt=0, le=9_223_372_036_854_775_807)]


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def is_expired(expires_at):
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    return expires_at <= datetime.now(UTC)


def current_user(request: Request, db: Session = Depends(get_db)):
    token = request.cookies.get(COOKIE_NAME)
    if not token or len(token) > 128:
        raise HTTPException(401, "Sign in required")
    session = db.get(LoginSession, token_hash(token))
    if session is None or is_expired(session.expires_at):
        raise HTTPException(401, "Session expired or invalid; sign in again")
    user = db.get(User, session.user_id)
    if user is None:
        raise HTTPException(401, "Sign in required")
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        supplied = request.headers.get("X-CSRF-Token", "")
        if not secrets.compare_digest(supplied.encode(), session.csrf_token.encode()):
            raise HTTPException(403, "Invalid CSRF token; refresh and retry")
    request.state.login_session = session
    request.app.state.api_limiter.check(user.id, request.method not in {"GET", "HEAD", "OPTIONS"})
    return user


def require_admin(user):
    if user.role != "admin":
        raise HTTPException(403, "Administrator access required")
    return user


@dataclass(frozen=True)
class WorkspaceContext:
    workspace: Workspace
    membership: WorkspaceMembership
    user: User

    @property
    def workspace_id(self):
        return self.workspace.id

    @property
    def is_owner(self):
        return self.user.id == self.workspace.owner_user_id

    @property
    def is_admin(self):
        return self.is_owner or self.membership.role == "admin"

    @property
    def is_member(self):
        return self.membership.role == "member" and not self.is_owner


def require_workspace_membership(db: Session, workspace_id: int, user_id: int):
    membership = db.scalar(
        select(WorkspaceMembership).where(
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.user_id == user_id,
        )
    )
    return membership


def lock_workspace_row(db: Session, workspace_id: int) -> Workspace | None:
    """Serialize workspace writes; SQLite needs a write transaction before reads."""
    if db.get_bind().dialect.name == "sqlite":
        connection = db.connection()
        raw = connection.connection.driver_connection
        if not raw.in_transaction:
            connection.exec_driver_sql("BEGIN IMMEDIATE")
    return db.scalar(
        select(Workspace)
        .where(Workspace.id == workspace_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )


def locked_workspace_context(db: Session, workspace_id: int, user: User) -> WorkspaceContext:
    """Lock workspace before reading current permissions for an administration write."""
    workspace = lock_workspace_row(db, workspace_id)
    if workspace is None:
        raise HTTPException(404, "Workspace not found")
    membership = db.scalar(
        select(WorkspaceMembership)
        .where(
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.user_id == user.id,
        )
        .execution_options(populate_existing=True)
    )
    if membership is None:
        raise HTTPException(404, "Workspace not found")
    return WorkspaceContext(workspace, membership, user)


def workspace_context(
    request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> WorkspaceContext:
    """Resolve request workspace only through an active membership."""
    raw_workspace_id = request.headers.get("X-Workspace-ID")
    if raw_workspace_id is not None:
        if (
            not raw_workspace_id.isascii()
            or not raw_workspace_id.isdecimal()
            or len(raw_workspace_id) > 19
            or int(raw_workspace_id) < 1
            or int(raw_workspace_id) > 9_223_372_036_854_775_807
        ):
            raise HTTPException(400, "Invalid X-Workspace-ID")
        membership = require_workspace_membership(db, int(raw_workspace_id), user.id)
        if membership is None:
            # Keep nonexistent and inaccessible workspace responses indistinguishable.
            raise HTTPException(404, "Workspace not found")
        workspace = db.get(Workspace, membership.workspace_id)
        return WorkspaceContext(workspace, membership, user)

    memberships = db.scalars(
        select(WorkspaceMembership).where(WorkspaceMembership.user_id == user.id)
    ).all()
    if not memberships:
        raise HTTPException(403, "No active workspace membership")
    if len(memberships) > 1:
        raise HTTPException(409, "Workspace selection required; send X-Workspace-ID")
    membership = memberships[0]
    workspace = db.get(Workspace, membership.workspace_id)
    if workspace is None:
        raise HTTPException(403, "No active workspace membership")
    return WorkspaceContext(workspace, membership, user)


def require_workspace_admin(context: WorkspaceContext):
    if not context.is_admin:
        raise HTTPException(403, "Workspace administrator access required")
    return context


def require_workspace_member(context: WorkspaceContext):
    if context.membership is None:
        raise HTTPException(403, "Workspace membership required")
    return context

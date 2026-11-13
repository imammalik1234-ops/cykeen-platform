"""Real PostgreSQL transactions competing for workspace administration locks."""

import time
from concurrent.futures import ThreadPoolExecutor
from threading import Event

from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from backend.models import User, Workspace, WorkspaceInvitation, WorkspaceMembership
from backend.schemas import (
    InvitationAccept,
    InvitationCreate,
    MemberRoleInput,
    OwnershipTransferInput,
    WorkspaceSettingsInput,
)
from backend.workspace_api import (
    accept_invitation,
    change_member_role,
    change_owner,
    create_invitation,
    revoke_invitation,
    update_workspace,
)
from backend.workspaces import remove_workspace_member


def _setup(engine):
    with Session(engine) as db, db.begin():
        users = [
            User(email=f"race-{name}@example.test", password_hash="fixture")
            for name in ("owner", "admin", "member", "invitee")
        ]
        db.add_all(users)
        db.flush()
        workspace = Workspace(
            name="Race workspace",
            slug="race-workspace",
            owner_user_id=users[0].id,
            created_by_id=users[0].id,
        )
        db.add(workspace)
        db.flush()
        db.add_all(
            WorkspaceMembership(
                workspace_id=workspace.id,
                user_id=user.id,
                role="admin" if index == 1 else "member",
            )
            for index, user in enumerate(users[:3])
        )
        return workspace.id, [user.id for user in users]


def _compete(engine, workspace_id, first, second):
    locked, started, release = Event(), Event(), Event()

    def run_first():
        with Session(engine) as db:
            db.execute(text("SET LOCAL lock_timeout = '5s'"))
            result = first(db, locked, release)
            return result

    def run_second():
        assert locked.wait(5)
        with Session(engine) as db:
            db.execute(text("SET LOCAL lock_timeout = '5s'"))
            # Populate the identity map before the first transaction commits.
            assert db.get(Workspace, workspace_id) is not None
            started.set()
            try:
                return second(db)
            except HTTPException as error:
                return error.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        first_result = pool.submit(run_first)
        second_result = pool.submit(run_second)
        assert started.wait(5)
        time.sleep(0.1)
        assert not second_result.done(), "competing transaction did not wait for workspace lock"
        release.set()
        return first_result.result(timeout=10), second_result.result(timeout=10)


def _hold_workspace(db, workspace_id, locked, release):
    db.scalar(select(Workspace.id).where(Workspace.id == workspace_id).with_for_update())
    locked.set()
    assert release.wait(5)


def test_transfer_revokes_old_owner_authority(postgres_engine):
    workspace_id, (owner_id, admin_id, member_id, _) = _setup(postgres_engine)

    def first(db, locked, release):
        _hold_workspace(db, workspace_id, locked, release)
        return change_owner(
            workspace_id,
            OwnershipTransferInput(new_owner_user_id=member_id),
            db.get(User, owner_id),
            db,
        )

    def second(db):
        return change_owner(
            workspace_id,
            OwnershipTransferInput(new_owner_user_id=admin_id),
            db.get(User, owner_id),
            db,
        )

    _, denied = _compete(postgres_engine, workspace_id, first, second)
    assert denied == 403
    with Session(postgres_engine) as db:
        assert db.get(Workspace, workspace_id).owner_user_id == member_id


def test_admin_demotion_blocks_pending_admin_operation(postgres_engine):
    workspace_id, (owner_id, admin_id, _, _) = _setup(postgres_engine)

    def first(db, locked, release):
        _hold_workspace(db, workspace_id, locked, release)
        return change_member_role(
            workspace_id, admin_id, MemberRoleInput(role="member"), db.get(User, owner_id), db
        )

    def second(db):
        return create_invitation(
            workspace_id,
            InvitationCreate(email="race-new@example.test"),
            db.get(User, admin_id),
            db,
        )

    _, denied = _compete(postgres_engine, workspace_id, first, second)
    assert denied == 403
    with Session(postgres_engine) as db:
        assert db.scalar(select(WorkspaceInvitation.id)) is None


def test_member_removal_blocks_pending_settings_write(postgres_engine):
    workspace_id, (owner_id, admin_id, _, _) = _setup(postgres_engine)

    def first(db, locked, release):
        _hold_workspace(db, workspace_id, locked, release)
        remove_workspace_member(db, workspace_id, admin_id, owner_id)
        db.commit()

    def second(db):
        return update_workspace(
            workspace_id,
            WorkspaceSettingsInput(name="Unauthorized rename"),
            db.get(User, admin_id),
            db,
        )

    _, denied = _compete(postgres_engine, workspace_id, first, second)
    assert denied == 404
    with Session(postgres_engine) as db:
        assert db.get(Workspace, workspace_id).name == "Race workspace"


def test_invitation_acceptance_and_revocation_have_one_terminal_outcome(postgres_engine):
    workspace_id, (owner_id, _, _, invitee_id) = _setup(postgres_engine)

    def invitation(email):
        with Session(postgres_engine) as db:
            created = create_invitation(
                workspace_id,
                InvitationCreate(email=email),
                db.get(User, owner_id),
                db,
            )
            return created.id, created.invitation_token

    invite_id, token = invitation("race-invitee@example.test")

    def accept_first(db, locked, release):
        _hold_workspace(db, workspace_id, locked, release)
        return accept_invitation(InvitationAccept(token=token), db.get(User, invitee_id), db)

    def revoke_second(db):
        return revoke_invitation(workspace_id, invite_id, db.get(User, owner_id), db)

    _, denied = _compete(postgres_engine, workspace_id, accept_first, revoke_second)
    assert denied == 409
    with Session(postgres_engine) as db:
        assert db.get(WorkspaceInvitation, invite_id).status == "accepted"
        assert (
            db.scalar(
                select(WorkspaceMembership.id).where(
                    WorkspaceMembership.workspace_id == workspace_id,
                    WorkspaceMembership.user_id == invitee_id,
                )
            )
            is not None
        )

    with Session(postgres_engine) as db, db.begin():
        second_invitee = User(email="race-second@example.test", password_hash="fixture")
        db.add(second_invitee)
        db.flush()
        second_invitee_id = second_invitee.id
    second_id, second_token = invitation("race-second@example.test")

    def revoke_first(db, locked, release):
        _hold_workspace(db, workspace_id, locked, release)
        return revoke_invitation(workspace_id, second_id, db.get(User, owner_id), db)

    def accept_second(db):
        return accept_invitation(
            InvitationAccept(token=second_token), db.get(User, second_invitee_id), db
        )

    _, denied = _compete(postgres_engine, workspace_id, revoke_first, accept_second)
    assert denied == 404
    with Session(postgres_engine) as db:
        assert db.get(WorkspaceInvitation, second_id).status == "revoked"
        assert (
            db.scalar(
                select(WorkspaceMembership.id).where(
                    WorkspaceMembership.workspace_id == workspace_id,
                    WorkspaceMembership.user_id == second_invitee_id,
                )
            )
            is None
        )

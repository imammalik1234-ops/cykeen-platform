from contextlib import contextmanager

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from backend.models import (
    Project,
    ProjectMembership,
    Task,
    User,
    Workspace,
    WorkspaceMembership,
)


@contextmanager
def rejected_constraint_write(engine):
    # Frozen PostgreSQL guards use RAISE EXCEPTION (P0001), which psycopg
    # classifies as ProgrammingError; SQLite RAISE(ABORT) is IntegrityError.
    # Do not accept unrelated SQL/programming failures as successful rejection.
    with pytest.raises(DBAPIError) as error:
        yield
    assert isinstance(error.value, IntegrityError) or (
        engine.dialect.name == "postgresql"
        and getattr(error.value.orig, "sqlstate", None) == "P0001"
    )


def test_project_and_project_membership_constraints(engine):
    assert "ix_tasks_workspace_project" in {
        index["name"] for index in inspect(engine).get_indexes("tasks")
    }
    with Session(engine) as db:
        owner = User(email="project-owner@example.test", password_hash="fixture-only")
        member = User(email="project-member@example.test", password_hash="fixture-only")
        other = User(email="project-other@example.test", password_hash="fixture-only")
        db.add_all([owner, member, other])
        db.flush()
        workspace = Workspace(
            name="Project workspace",
            slug="project-workspace",
            owner_user_id=owner.id,
            created_by_id=owner.id,
        )
        other_workspace = Workspace(
            name="Other workspace",
            slug="other-project-workspace",
            owner_user_id=other.id,
            created_by_id=other.id,
        )
        db.add_all([workspace, other_workspace])
        db.flush()
        db.add_all(
            [
                WorkspaceMembership(workspace_id=workspace.id, user_id=owner.id, role="admin"),
                WorkspaceMembership(workspace_id=workspace.id, user_id=member.id, role="member"),
                WorkspaceMembership(
                    workspace_id=other_workspace.id, user_id=other.id, role="admin"
                ),
            ]
        )
        db.flush()
        first = Project(
            workspace_id=workspace.id,
            name="First project",
            description="Retain historical creator attribution",
            created_by_id=member.id,
            owner_user_id=member.id,
        )
        second = Project(
            workspace_id=other_workspace.id,
            name="Second project",
            created_by_id=other.id,
            owner_user_id=other.id,
        )
        db.add_all([first, second])
        db.flush()

        db.add_all(
            [
                ProjectMembership(
                    workspace_id=workspace.id,
                    project_id=first.id,
                    user_id=member.id,
                    role="manager",
                ),
                ProjectMembership(
                    workspace_id=workspace.id,
                    project_id=first.id,
                    user_id=owner.id,
                    role="member",
                ),
            ]
        )
        db.add_all(
            [
                ProjectMembership(
                    workspace_id=other_workspace.id,
                    project_id=second.id,
                    user_id=other.id,
                    role="member",
                ),
                Task(workspace_id=workspace.id, owner_id=owner.id, title="Workspace task"),
                Task(
                    workspace_id=workspace.id,
                    project_id=first.id,
                    ever_project_linked=True,
                    owner_id=member.id,
                    title="Project task",
                ),
            ]
        )
        db.commit()
        first_id, second_id = first.id, second.id
        workspace_id, other_workspace_id = workspace.id, other_workspace.id
        owner_id, member_id, other_id = owner.id, member.id, other.id

    def rejects(row):
        with Session(engine) as db:
            db.add(row)
            with rejected_constraint_write(engine):
                db.commit()
            db.rollback()

    rejects(
        Project(
            workspace_id=99999,
            name="No workspace",
            created_by_id=owner_id,
            owner_user_id=owner_id,
        )
    )
    rejects(
        ProjectMembership(
            workspace_id=workspace_id,
            project_id=first_id,
            user_id=member_id,
            role="member",
        )
    )
    rejects(
        ProjectMembership(
            workspace_id=workspace_id,
            project_id=second_id,
            user_id=member_id,
            role="member",
        )
    )
    rejects(
        ProjectMembership(
            workspace_id=workspace_id,
            project_id=first_id,
            user_id=other_id,
            role="member",
        )
    )
    rejects(
        ProjectMembership(
            workspace_id=workspace_id,
            project_id=first_id,
            user_id=owner_id,
            role="owner",
        )
    )
    rejects(
        Project(
            workspace_id=workspace_id,
            name="Invalid status",
            status="planning",
            created_by_id=owner_id,
            owner_user_id=owner_id,
        )
    )

    with Session(engine) as db:
        empty_project = Project(
            workspace_id=workspace_id,
            name="Archive instead of delete",
            created_by_id=owner_id,
            owner_user_id=owner_id,
        )
        db.add(empty_project)
        db.flush()
        db.add(
            ProjectMembership(
                workspace_id=workspace_id,
                project_id=empty_project.id,
                user_id=owner_id,
                role="member",
            )
        )
        db.commit()
        db.delete(empty_project)
        with rejected_constraint_write(engine):
            db.commit()
        db.rollback()
    rejects(
        Project(
            workspace_id=workspace_id,
            name="Invalid access",
            access_mode="public",
            created_by_id=owner_id,
            owner_user_id=owner_id,
        )
    )
    rejects(
        Task(
            workspace_id=workspace_id,
            project_id=second_id,
            ever_project_linked=True,
            owner_id=owner_id,
            title="Cross-workspace project task",
        )
    )
    assert workspace_id != other_workspace_id


@pytest.mark.postgres
def test_project_constraints_and_archive_guard_on_postgres(postgres_engine):
    with Session(postgres_engine) as db:
        owner = User(email="pg-project-owner@example.test", password_hash="fixture-only")
        member = User(email="pg-project-member@example.test", password_hash="fixture-only")
        outsider = User(email="pg-project-outsider@example.test", password_hash="fixture-only")
        db.add_all([owner, member, outsider])
        db.flush()
        workspace = Workspace(
            name="Project workspace",
            slug="pg-project-workspace",
            owner_user_id=owner.id,
            created_by_id=owner.id,
        )
        second_workspace = Workspace(
            name="Other project workspace",
            slug="pg-other-project-workspace",
            owner_user_id=outsider.id,
            created_by_id=outsider.id,
        )
        db.add_all([workspace, second_workspace])
        db.flush()
        db.add_all(
            [
                WorkspaceMembership(workspace_id=workspace.id, user_id=owner.id, role="admin"),
                WorkspaceMembership(workspace_id=workspace.id, user_id=member.id, role="member"),
                WorkspaceMembership(
                    workspace_id=second_workspace.id, user_id=outsider.id, role="admin"
                ),
            ]
        )
        db.flush()
        project = Project(
            workspace_id=workspace.id,
            name="Restricted project",
            access_mode="restricted",
            created_by_id=member.id,
            owner_user_id=member.id,
        )
        other_project = Project(
            workspace_id=second_workspace.id,
            name="Other project",
            created_by_id=outsider.id,
            owner_user_id=outsider.id,
        )
        db.add_all([project, other_project])
        db.flush()
        db.add(
            ProjectMembership(
                workspace_id=workspace.id,
                project_id=project.id,
                user_id=member.id,
                role="manager",
            )
        )
        db.add(
            ProjectMembership(
                workspace_id=second_workspace.id,
                project_id=other_project.id,
                user_id=outsider.id,
                role="member",
            )
        )
        db.commit()
        project_id = project.id
        workspace_id = workspace.id
        other_project_id = other_project.id
        owner_id = owner.id
        member_id = member.id
        outsider_id = outsider.id

    def rejects(statement, params):
        with rejected_constraint_write(postgres_engine):
            with postgres_engine.begin() as conn:
                conn.execute(text(statement), params)

    rejects(
        "INSERT INTO project_memberships VALUES (:ws,:project,:user,'member',CURRENT_TIMESTAMP)",
        {"ws": workspace_id, "project": project_id, "user": member_id},
    )
    rejects(
        "INSERT INTO project_memberships VALUES (:ws,:project,:user,'member',CURRENT_TIMESTAMP)",
        {"ws": workspace_id, "project": other_project_id, "user": member_id},
    )
    rejects(
        "INSERT INTO project_memberships VALUES (:ws,:project,:user,'member',CURRENT_TIMESTAMP)",
        {"ws": workspace_id, "project": project_id, "user": outsider_id},
    )
    rejects(
        "INSERT INTO projects(workspace_id,name,status,created_by_id,owner_user_id) "
        "VALUES (:ws,'Bad status','planning',:owner,:owner)",
        {"ws": workspace_id, "owner": owner_id},
    )
    rejects(
        "INSERT INTO projects(workspace_id,name,access_mode,created_by_id,owner_user_id) "
        "VALUES (:ws,'Bad access','public',:owner,:owner)",
        {"ws": workspace_id, "owner": owner_id},
    )
    with pytest.raises(IntegrityError):
        with Session(postgres_engine) as db:
            db.add(
                Task(
                    workspace_id=workspace_id,
                    project_id=other_project_id,
                    ever_project_linked=True,
                    owner_id=owner_id,
                    title="Cross-workspace project task",
                )
            )
            db.commit()

    rejects(
        "DELETE FROM project_memberships WHERE workspace_id=:ws AND project_id=:project",
        {"ws": workspace_id, "project": project_id},
    )
    rejects(
        "DELETE FROM workspace_memberships WHERE workspace_id=:ws AND user_id=:user",
        {"ws": workspace_id, "user": member_id},
    )
    with postgres_engine.connect() as conn:
        assert (
            conn.execute(
                text("SELECT created_by_id FROM projects WHERE id=:id"), {"id": project_id}
            ).scalar_one()
            == member_id
        )
    rejects("DELETE FROM projects WHERE id=:id", {"id": project_id})

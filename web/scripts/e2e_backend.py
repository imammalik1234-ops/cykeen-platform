"""Serve the real FastAPI app using owned, disposable SQLite storage for browser tests."""

import sys
from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from e2e_ai import BrowserAIProvider  # noqa: E402

from backend.auth import LoginLimiter  # noqa: E402
from backend.config import Settings  # noqa: E402
from backend.database import initialize, make_engine  # noqa: E402
from backend.main import create_app  # noqa: E402
from backend.models import User, Workspace, WorkspaceInvitation, WorkspaceMembership, utcnow  # noqa: E402
from backend.security import PASSWORD_HASHER  # noqa: E402
from backend.seed_demo import seed_demo  # noqa: E402


def main():
    # No configured DATABASE_URL or existing PostgreSQL schema is used.
    with TemporaryDirectory(prefix="cykeen-e2e-") as temporary:
        engine = make_engine(f"sqlite:///{Path(temporary) / 'browser-test.db'}")
        initialize(engine, target_version=8)
        # Fixtures exist only in this newly created temporary database. Real
        # Argon2 verification, cookies, CSRF, and authorization remain enabled.
        seed_demo(engine)
        initialize(engine, target_version=11)
        with Session(engine) as session, session.begin():
            admin = None
            fixtures = []
            accounts = [("admin", "admin"), ("member", "user"), ("outsider", "user")]
            # Independent shell scenarios retain real per-user API admission.
            # A fast CI worker must not share the original scenarios' request budget.
            accounts.extend(
                (f"shell-{scenario}", "user")
                for scenario in (
                    "desktop",
                    "workspace",
                    "320",
                    "375",
                    "768",
                    "1024",
                    "1440",
                    "member",
                )
            )
            for name, role in accounts:
                user = User(
                    email=f"{name}@cykeen.example.test",
                    password_hash=PASSWORD_HASHER.hash("Isolated-browser-password-123"),
                    role=role,
                )
                session.add(user)
                fixtures.append((name, user))
                if name == "admin":
                    admin = user
            session.flush()
            demo = session.query(Workspace).filter_by(slug="cykeen-demo-workspace").one()
            for name, user in fixtures:
                session.add(
                    WorkspaceMembership(
                        workspace_id=demo.id,
                        user_id=user.id,
                        role="admin" if name == "admin" else "member",
                    )
                )
            qa = Workspace(
                name="CYKEEN QA Workspace",
                slug="cykeen-qa-workspace",
                owner_user_id=admin.id,
                created_by_id=admin.id,
            )
            session.add(qa)
            session.flush()
            session.add(WorkspaceMembership(workspace_id=qa.id, user_id=admin.id, role="admin"))
            project_qa = Workspace(
                name="CYKEEN Project QA",
                slug="cykeen-project-qa",
                owner_user_id=admin.id,
                created_by_id=admin.id,
            )
            session.add(project_qa)
            session.flush()
            for name, user in fixtures:
                if name in {"admin", "member"}:
                    session.add(
                        WorkspaceMembership(
                            workspace_id=project_qa.id,
                            user_id=user.id,
                            role="admin" if name == "admin" else "member",
                        )
                    )
        settings = Settings(
            _env_file=None,
            environment="test",
            database_url="sqlite://",
            app_origin="http://127.0.0.1:18000",
            secure_cookies=False,
            allowed_hosts="127.0.0.1,localhost",
            cykeen_ai_enabled=True,
            cykeen_ai_model="browser-fixture-model",
            openai_api_key="browser-fixture-not-a-key",
        )
        try:
            app = create_app(settings, engine)
            app.state.ai_provider = BrowserAIProvider()
            # Browser workflows share one local IP; keep production's default limit unchanged.
            app.state.login_limiter = LoginLimiter(max_attempts=100)

            @app.post("/__e2e/expire-invitation/{invitation_id}")
            def expire_synthetic_invitation(invitation_id: int):
                # This route exists only in the isolated browser-test server.
                with Session(engine) as db, db.begin():
                    invitation = db.get(WorkspaceInvitation, invitation_id)
                    if invitation is None:
                        return {"expired": False}
                    invitation.expires_at = utcnow() - timedelta(seconds=1)
                return {"expired": True}

            # The application mounts static files at '/', so place this test route first.
            app.router.routes.insert(0, app.router.routes.pop())

            uvicorn.run(
                app,
                host="127.0.0.1",
                port=18000,
                proxy_headers=False,
                http="h11",
                limit_concurrency=64,
                timeout_keep_alive=5,
            )
        finally:
            engine.dispose()


if __name__ == "__main__":
    main()

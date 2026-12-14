"""Phase 8A controlled security regressions; disposable databases and local ASGI only."""

# ruff: noqa: F811 -- Imported parametrized fixtures are pytest dependencies.

import asyncio
import json
import secrets
from types import SimpleNamespace

import pytest
from pydantic import ValidationError
from test_project_api import login, project_environment  # noqa: F401
from test_project_foundation import disposable_pg_url, foundation_engine  # noqa: F401

from backend.request_limits import APIBodyLimit, APIRequestLimiter
from backend.schemas import Credentials


def test_api_body_limit_precedes_json_validation(client):
    response = client.post(
        "/api/auth/register",
        content=b" " * 524289,
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 413
    assert response.headers["cache-control"] == "no-store"


def test_deep_json_fails_safely_before_decoder_recursion(client):
    response = client.post(
        "/api/auth/register",
        content="[" * 1100 + "0" + "]" * 1100,
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 413


def test_normalized_email_cannot_exceed_database_boundary():
    # Lowercasing U+0130 expands to two code points. Original input is exactly 254.
    email = "\u0130" * 247 + "@a.test"
    assert len(email) == 254
    with pytest.raises(ValidationError):
        Credentials(email=email, password="synthetic-password-123")


def test_early_security_rejection_is_never_cacheable(client):
    response = client.post(
        "/api/auth/login",
        json={"email": "a@example.test", "password": "fixture-password-123"},
        headers={"Origin": "https://untrusted.example.test"},
    )
    assert response.status_code == 403
    assert response.headers.get("cache-control") == "no-store"
    assert response.headers.get("x-content-type-options") == "nosniff"


def test_validation_error_output_is_bounded_and_never_echoes_values(client):
    payload = {"long-key-" * 1000: "private-fixture-value"}
    payload.update({f"unexpected_{i}": "private-fixture-value" for i in range(1000)})
    response = client.post("/api/auth/register", json=payload)
    assert response.status_code == 422
    assert len(response.json()["detail"]) <= 20
    assert len(response.content) < 8192
    assert "private-fixture-value" not in response.text
    assert all(len(str(part)) <= 120 for item in response.json()["detail"] for part in item["loc"])


def test_database_identifiers_and_pagination_are_bounded(api_client):
    oversized = str(2**100)
    for path in (f"/api/tasks/{oversized}", f"/api/tasks?offset={oversized}"):
        response = api_client.get(path)
        assert response.status_code == 422, path


def test_user_request_budget_rejects_repeated_expensive_reads(project_environment):
    api_client = login(project_environment, "owner")
    api_client.app.state.settings.api_requests_per_minute = 2
    from backend.request_limits import APIRequestLimiter

    api_client.app.state.api_limiter = APIRequestLimiter(api_client.app.state.settings)
    assert api_client.get("/api/analytics").status_code == 200
    assert api_client.get("/api/analytics").status_code == 200
    response = api_client.get("/api/analytics")
    assert response.status_code == 429
    assert response.headers["retry-after"] == "60"


def test_json_prototype_keys_are_rejected_without_assignment(api_client):
    response = api_client.post(
        "/api/tasks",
        content=json.dumps({"title": "Safe task", "__proto__": {"role": "admin"}}),
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 422


@pytest.mark.parametrize(
    "case,expected",
    [
        ("stream", 413),
        ("declared", 413),
        ("length_mismatch", 400),
        ("ambiguous", 400),
        ("duplicate", 400),
        ("slow", 408),
        ("quoted", 200),
    ],
)
def test_bounded_asgi_ingress_without_database_or_decoder(case, expected):
    called = []

    async def exercise():
        body = b'{"text":"' + b"[" * 80 + b'"}' if case == "quoted" else b"x" * 12
        headers = [(b"content-type", b"application/json")]
        if case in {"declared", "length_mismatch", "ambiguous", "duplicate"}:
            headers.append((b"content-length", b"999" if case == "declared" else b"1"))
        if case == "ambiguous":
            headers.append((b"transfer-encoding", b"chunked"))
        if case == "duplicate":
            headers.append((b"content-length", b"2"))
        chunks = [
            {"type": "http.request", "body": body, "more_body": case == "stream"},
            {"type": "http.request", "body": body, "more_body": False},
        ]

        async def receive():
            if case == "slow":
                await asyncio.sleep(0.1)
            return chunks.pop(0)

        async def inner(scope, receive, send):
            called.append((await receive())["body"])
            await send({"type": "http.response.start", "status": 200, "headers": []})

        app = APIBodyLimit(inner, max_bytes=128 if case == "quoted" else 16, timeout=0.02)
        await app(
            {"type": "http", "path": "/api/auth/register", "headers": headers}, receive, capture
        )

    # send must be asynchronous; each case remains a single bounded request.
    received = []

    async def capture(message):
        received.append(message)

    asyncio.run(exercise())
    assert received[0]["status"] == expected
    assert len(called) == (1 if expected == 200 else 0)


def test_authentication_cost_slots_reject_before_hashing_and_release(client, monkeypatch):
    import backend.auth as module

    hashed = []
    monkeypatch.setattr(
        module, "PASSWORD_HASHER", SimpleNamespace(hash=lambda value: hashed.append(value))
    )
    slots = client.app.state.auth_slots
    assert slots.acquire(False) and slots.acquire(False)
    try:
        response = client.post(
            "/api/auth/register",
            json={
                "email": "bounded@example.test",
                "password": "fixture-password-123",
            },
        )
        assert response.status_code == 429 and not hashed
    finally:
        slots.release()
        slots.release()
    from backend.request_limits import authentication_slot

    request = SimpleNamespace(app=client.app)
    with pytest.raises(RuntimeError), authentication_slot(request):
        raise RuntimeError("synthetic verifier failure")
    assert slots.acquire(False) and slots.acquire(False)
    slots.release()
    slots.release()


def test_api_mutation_budget_is_user_scoped_and_cannot_amplify_notifications(project_environment):
    env = project_environment
    client = login(env, "owner")
    client.app.state.settings.api_mutations_per_minute = 2
    client.app.state.api_limiter = APIRequestLimiter(client.app.state.settings)
    assert client.post("/api/tasks", json={"title": "One"}).status_code == 201
    assert client.post("/api/tasks", json={"title": "Two"}).status_code == 201
    assert client.post("/api/tasks", json={"title": "Three"}).status_code == 429
    assert len(client.get("/api/tasks").json()) == 2
    login(env, "member")
    assert client.post("/api/tasks", json={"title": "Another user's allowance"}).status_code == 201


def test_dummy_verification_and_secret_comparison_control_flow(project_environment, monkeypatch):
    from argon2.exceptions import VerificationError

    import backend.auth as module
    import backend.security as security

    client = project_environment[0]
    seen = []

    def verify(hashed, password):
        seen.append(hashed)
        raise VerificationError("synthetic failure")

    monkeypatch.setattr(module, "PASSWORD_HASHER", SimpleNamespace(verify=verify))
    replies = [
        client.post("/api/auth/login", json={"email": email, "password": "fixture-password-123"})
        for email in ("missing@example.test", "project-owner@example.test")
    ]
    assert all(row.status_code == 401 for row in replies)
    assert replies[0].json() == replies[1].json()
    assert seen[0] == security.DUMMY_HASH and seen[1] != security.DUMMY_HASH
    login(project_environment, "owner")
    comparisons = []
    real_compare = secrets.compare_digest

    def compare(left, right):
        comparisons.append((type(left), type(right)))
        return real_compare(left, right)

    monkeypatch.setattr(security.secrets, "compare_digest", compare)
    assert client.post("/api/tasks", json={"title": "CSRF control"}).status_code == 201
    assert comparisons == [(bytes, bytes)]


@pytest.mark.parametrize(
    "field", ["owner_id", "workspace_id", "role", "ever_project_linked", "created_at"]
)
def test_mass_assignment_never_reaches_task_mutation(api_client, field):
    response = api_client.post("/api/tasks", json={"title": "Attempted injection", field: 999})
    assert response.status_code == 422
    assert api_client.get("/api/tasks").json() == []


def test_email_boundaries_and_unicode_identity_consistency(client):
    password = "fixture-password-123"
    for email in ("a" * 39 + "@example.test", "b" * 241 + "@example.test", "Müller@example.test"):
        assert len(email) in {52, 254, 19}
        response = client.post("/api/auth/register", json={"email": email, "password": password})
        assert response.status_code == 201, response.text
        duplicate = client.post(
            "/api/auth/register", json={"email": email.upper(), "password": password}
        )
        assert duplicate.status_code == 409
    assert (
        client.post(
            "/api/auth/register",
            json={
                "email": "c" * 242 + "@example.test",
                "password": password,
            },
        ).status_code
        == 422
    )


def test_unicode_confusables_and_normalization_forms_do_not_share_authority(client):
    from unicodedata import normalize

    emails = (
        "alice@example.test",
        "\u0430lice@example.test",
        "café@example.test",
        "cafe\u0301@example.test",
    )
    assert normalize("NFC", emails[2]) == normalize("NFC", emails[3])
    identities = []
    for email in emails:
        credentials = {"email": email, "password": "fixture-password-123"}
        registered = client.post("/api/auth/register", json=credentials)
        assert registered.status_code == 201
        signed_in = client.post("/api/auth/login", json=credentials)
        assert signed_in.status_code == 200
        assert signed_in.json()["user"]["id"] == registered.json()["id"]
        assert signed_in.json()["user"]["role"] == "user"
        assert client.get("/api/tasks").status_code == 403
        identities.append(registered.json()["id"])
    assert len(set(identities)) == 4


def test_unimplemented_protocols_are_not_hidden_authentication_paths(client):
    for path in (
        "/api/graphql",
        "/api/auth/saml",
        "/api/auth/oauth/callback",
        "/api/auth/mfa/verify",
        "/api/ws",
    ):
        assert client.get(path).status_code == 404
    jwt = "eyJhbGciOiJub25lIn0.eyJzdWIiOjF9."
    client.cookies.set("apexium_session", jwt)
    assert client.get("/api/auth/me").status_code == 401
    assert (
        client.post(
            "/api/auth/register",
            content='<!DOCTYPE x [<!ENTITY a SYSTEM "file:///not-read">]><x>&a;</x>',
            headers={"Content-Type": "application/xml"},
        ).status_code
        == 415
    )


def test_adversarial_validation_and_mention_patterns_are_bounded():
    import re
    import time

    from backend.schemas import WorkspaceSettingsInput

    started = time.monotonic()
    for _ in range(50):
        with pytest.raises(ValidationError):
            Credentials(email="a" * 250 + "@@..", password="fixture-password-123")
        with pytest.raises(ValidationError):
            WorkspaceSettingsInput(slug="a-" * 49 + "!")
        email = "literal+user[a].name@example.test"
        pattern = r"(?<![\w@])@" + re.escape(email) + r"(?![\w.@+-])"
        assert re.search(pattern, "@" + email)
        assert not re.search(pattern, "@literalXuseraXname@example.test")
    assert time.monotonic() - started < 5


def test_isolated_postgres_view_function_and_rls_inventory(foundation_engine):
    if foundation_engine.dialect.name != "postgresql":
        pytest.skip("PostgreSQL catalog inventory is not applicable to SQLite")
    from sqlalchemy import text

    from backend.database import initialize

    initialize(foundation_engine, target_version=11)
    with foundation_engine.connect() as connection:
        assert not connection.execute(
            text("SELECT viewname FROM pg_views WHERE schemaname=current_schema()")
        ).all()
        assert not connection.execute(
            text(
                "SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace "
                "WHERE n.nspname=current_schema() AND p.prosecdef"
            )
        ).all()
        assert not connection.execute(
            text(
                "SELECT tablename FROM pg_tables WHERE schemaname=current_schema() AND rowsecurity"
            )
        ).all()
    # These are API policies and invoker guard functions, not views/RLS. A test
    # DBA's privileges say nothing about a deployment's application grants.

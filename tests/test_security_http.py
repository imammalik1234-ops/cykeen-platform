"""Small raw-HTTP probes against an owned loopback Uvicorn/h11 instance only."""

import socket
import threading
import time
from importlib.metadata import version

import httpx
import pytest
import uvicorn
from packaging.version import Version

from backend.database import make_engine


@pytest.fixture
def local_http(app):
    listener = socket.socket()
    listener.bind(("127.0.0.1", 0))
    port = listener.getsockname()[1]
    config = uvicorn.Config(
        app,
        host="127.0.0.1",
        port=port,
        proxy_headers=False,
        http="h11",
        limit_concurrency=64,
        timeout_keep_alive=5,
        lifespan="off",
        access_log=False,
        log_level="error",
    )
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
    thread.start()
    try:
        deadline = time.monotonic() + 10
        while not server.started:
            assert thread.is_alive() and time.monotonic() < deadline
            time.sleep(0.01)
        yield app, config, port
    finally:
        server.should_exit = True
        thread.join(10)
        listener.close()
        assert not thread.is_alive(), "owned local test server did not stop"


def raw_reply(port, headers, body):
    request = (
        b"POST /api/auth/register HTTP/1.1\r\nHost: 127.0.0.1\r\n"
        b"Origin: http://testserver\r\nContent-Type: application/json\r\n"
        b"Connection: close\r\n" + headers + b"\r\n" + body
    )
    with socket.create_connection(("127.0.0.1", port), timeout=3) as connection:
        connection.settimeout(3)
        connection.sendall(request)
        received = b""
        while len(received) < 16384:
            part = connection.recv(4096)
            if not part:
                break
            received += part
        return received


def test_registration_returns_503_when_postgres_connection_stalls(local_http):
    """A silent owned TCP peer reproduces an unresponsive PostgreSQL handshake."""
    app, _, port = local_http
    release = threading.Event()
    accepted = threading.Event()
    with socket.socket() as peer:
        peer.bind(("127.0.0.1", 0))
        peer.listen()
        peer.settimeout(10)

        def stall():
            with peer.accept()[0]:
                accepted.set()
                release.wait(10)

        thread = threading.Thread(target=stall, daemon=True)
        thread.start()
        engine = make_engine(
            f"postgresql+psycopg://synthetic@127.0.0.1:{peer.getsockname()[1]}/synthetic"
        )
        original = app.state.engine
        app.state.engine = engine
        try:
            with httpx.Client(timeout=8) as client:
                response = client.post(
                    f"http://127.0.0.1:{port}/api/auth/register",
                    headers={"Origin": "http://testserver"},
                    json={"email": "stall@example.test", "password": "synthetic-password-123"},
                )
            assert accepted.is_set(), "registration never attempted a database connection"
            assert response.status_code == 503
            assert response.json() == {"detail": "Database unavailable; check server configuration"}
        finally:
            release.set()
            thread.join(10)
            app.state.engine = original
            engine.dispose()


@pytest.mark.parametrize(
    "headers,body",
    [
        (b"Content-Length: 2\r\nContent-Length: 3\r\n", b"{}"),
        (b"Content-Length: 2\r\nTransfer-Encoding: chunked\r\n", b"2\r\n{}\r\n0\r\n\r\n"),
        (b"Transfer-Encoding: chunked\r\n", b"2\r\n{}XX0\r\n\r\n"),
    ],
)
def test_local_http_rejects_ambiguous_framing_and_malformed_chunks(local_http, headers, body):
    reply = raw_reply(local_http[2], headers, body)
    assert reply.startswith(b"HTTP/1.1 400"), reply[:80]
    assert reply.count(b"HTTP/1.1 ") == 1


def test_local_chunked_json_remains_supported_and_http2_is_not_enabled(local_http):
    _, config, port = local_http
    assert config.http_protocol_class.__module__ == "uvicorn.protocols.http.h11_impl"
    assert Version(version("h11")) >= Version("0.16.0")
    reply = raw_reply(port, b"Transfer-Encoding: chunked\r\n", b"2\r\n{}\r\n0\r\n\r\n")
    assert reply.startswith(b"HTTP/1.1 422")


def test_forged_forwarding_headers_cannot_rotate_authentication_budget(local_http):
    app, _, port = local_http
    app.state.login_limiter.max_attempts = 2
    statuses = []
    with httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=5) as client:
        for i in range(3):
            response = client.post(
                "/api/auth/login",
                json={
                    "email": "nobody@example.test",
                    "password": "synthetic-password-123",
                },
                headers={
                    "Origin": "http://testserver",
                    "X-Forwarded-For": f"203.0.113.{i + 1}",
                    "Forwarded": f"for=203.0.113.{i + 1}",
                    "X-Forwarded-Host": "untrusted.example.test",
                },
            )
            statuses.append(response.status_code)
    assert statuses == [401, 401, 429]
    assert set(app.state.login_limiter.entries) == {"127.0.0.1"}

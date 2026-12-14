"""Bounded API ingress and process-local admission; no database or provider access."""

import asyncio
import threading
import time
from collections import deque
from contextlib import contextmanager

from fastapi import HTTPException
from starlette.datastructures import Headers
from starlette.responses import JSONResponse


def security_headers(response, path):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    if path == "/api" or path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    elif not path.startswith(("/docs", "/redoc")):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self'; "
            "img-src 'self' data:; connect-src 'self'; object-src 'none'; "
            "base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        )
    return response


class APIBodyLimit:
    """Read at most one bounded body before JSON parsing, authentication or DB work.

    Actual received bytes are counted even without Content-Length. Transfer framing
    belongs to the HTTP server; buffering avoids raising after an inner response starts.
    """

    def __init__(self, app, *, max_bytes, timeout):
        self.app, self.max_bytes, self.timeout = app, max_bytes, timeout

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            return await self.app(scope, receive, send)
        headers = Headers(scope=scope)

        async def reject(code, detail):
            response = security_headers(JSONResponse({"detail": detail}, code), scope["path"])
            await response(scope, receive, send)

        sizes = headers.getlist("content-length")
        if sizes:
            if len(sizes) != 1 or not sizes[0].isascii() or not sizes[0].isdecimal():
                return await reject(400, "Invalid request framing")
            if len(sizes[0]) > 10 or int(sizes[0]) > self.max_bytes:
                return await reject(413, "Request body is too large")
        if sizes and headers.get("transfer-encoding"):
            return await reject(400, "Ambiguous request framing")
        buffered, size = bytearray(), 0
        try:
            async with asyncio.timeout(self.timeout):
                while True:
                    message = await receive()
                    if message["type"] == "http.disconnect":
                        return
                    chunk = message.get("body", b"")
                    size += len(chunk)
                    if size > self.max_bytes:
                        return await reject(413, "Request body is too large")
                    buffered.extend(chunk)
                    if not message.get("more_body", False):
                        break
        except TimeoutError:
            return await reject(408, "Request body timed out")
        if sizes and size != int(sizes[0]):
            return await reject(400, "Request body length does not match Content-Length")
        body = bytes(buffered)
        if headers.get("content-type", "").split(";")[0] == "application/json":
            depth, quoted, escaped = 0, False, False
            for byte in body:
                if quoted:
                    if escaped:
                        escaped = False
                    elif byte == 92:
                        escaped = True
                    elif byte == 34:
                        quoted = False
                elif byte == 34:
                    quoted = True
                elif byte in (91, 123):
                    depth += 1
                    if depth > 64:
                        return await reject(413, "JSON nesting exceeds the request limit")
                elif byte in (93, 125):
                    depth -= 1

        consumed = False

        async def replay():
            nonlocal consumed
            if not consumed:
                consumed = True
                return {"type": "http.request", "body": body, "more_body": False}
            return await receive()

        await self.app(scope, replay, send)


class APIRequestLimiter:
    """Fail-fast per-user rolling-minute request/write budgets, bounded to 4,000 users."""

    def __init__(self, settings):
        self.read_limit = settings.api_requests_per_minute
        self.write_limit = settings.api_mutations_per_minute
        self.entries = {}
        self.lock = threading.Lock()

    def check(self, user_id, mutation=False):
        now = time.monotonic()
        with self.lock:
            self.entries = {k: v for k, v in self.entries.items() if v[0][-1] > now - 60}
            if user_id not in self.entries and len(self.entries) >= 4000:
                raise HTTPException(429, "API is busy; retry later", headers={"Retry-After": "60"})
            reads, writes = self.entries.get(user_id, (deque(), deque()))
            for times in (reads, writes):
                while times and times[0] <= now - 60:
                    times.popleft()
            if len(reads) >= self.read_limit or (mutation and len(writes) >= self.write_limit):
                raise HTTPException(429, "API request limit reached", headers={"Retry-After": "60"})
            reads.append(now)
            if mutation:
                writes.append(now)
            self.entries[user_id] = reads, writes


@contextmanager
def authentication_slot(request):
    slots = request.app.state.auth_slots
    if not slots.acquire(blocking=False):
        raise HTTPException(
            429, "Authentication is busy; retry shortly", headers={"Retry-After": "1"}
        )
    try:
        yield
    finally:
        slots.release()

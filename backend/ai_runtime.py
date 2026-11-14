"""Per-process admission controls and a content-free provider-attempt ledger."""

import threading
import time
import uuid
from contextlib import contextmanager

from fastapi import HTTPException
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from backend.ai_provider import ProviderResult, bounded_input
from backend.auth import LoginLimiter
from backend.models import AIUsageRecord


class AIControls:
    def __init__(self, settings):
        self.rate = LoginLimiter(max_attempts=settings.cykeen_ai_requests_per_minute)
        self.global_limit = settings.cykeen_ai_max_concurrent_requests
        self.user_limit = settings.cykeen_ai_max_concurrent_per_user
        self.lock = threading.Lock()
        self.active = {}
        self.total = 0

    @contextmanager
    def slot(self, user_id):
        # No waiting queue and no event-loop-specific semaphore: TestClient and
        # worker threads can safely share the same application controls.
        with self.lock:
            if self.total >= self.global_limit or self.active.get(user_id, 0) >= self.user_limit:
                raise HTTPException(
                    429,
                    "AI is busy. Wait for an active request to finish.",
                    headers={"Retry-After": "5"},
                )
            self.total += 1
            self.active[user_id] = self.active.get(user_id, 0) + 1
        try:
            try:
                # A user cannot multiply their allowance by switching workspaces.
                self.rate.check(str(user_id))
            except HTTPException:
                raise HTTPException(
                    429,
                    "AI request limit reached. Please wait a minute.",
                    headers={"Retry-After": "60"},
                ) from None
            yield
        finally:
            with self.lock:
                self.total -= 1
                remaining = self.active[user_id] - 1
                if remaining:
                    self.active[user_id] = remaining
                else:
                    del self.active[user_id]

    def state(self, user_id):
        with self.rate.lock:
            now = time.monotonic()
            used = sum(stamp > now - 60 for stamp in self.rate.entries.get(str(user_id), []))
        with self.lock:
            active = self.active.get(user_id, 0)
        return max(0, self.rate.max_attempts - used), active


def start_usage(engine, *, user_id, workspace_id, project_id, operation, input_bound, output_limit):
    with Session(engine) as db, db.begin():
        row = AIUsageRecord(
            creator_id=user_id,
            workspace_id=workspace_id,
            project_id=project_id,
            operation=operation,
            request_id=str(uuid.uuid4()),
            input_token_bound=input_bound,
            output_token_limit=output_limit,
        )
        db.add(row)
        db.flush()
        return row.id


def finish_usage(engine, record_id, *, status, result, duration_ms, error_status):
    with Session(engine) as db, db.begin():
        row = db.get(AIUsageRecord, record_id)
        # A user/workspace deletion may already have cascaded the minimal ledger.
        if row is None:
            return
        row.status = status
        row.input_tokens = result.input_tokens if result else None
        row.output_tokens = result.output_tokens if result else None
        row.duration_ms = duration_ms
        row.error_status = error_status


async def run_generation(
    request, db, workspace_id, user_id, project_id, operation, provider, schema, payload, finalize
):
    settings = request.app.state.settings
    _, token_bound = bounded_input(settings, schema, payload)
    with request.app.state.ai_controls.slot(user_id):
        # Save before the paid request; no provider call if metadata persistence fails.
        record_id = await run_in_threadpool(
            start_usage,
            request.app.state.engine,
            user_id=user_id,
            workspace_id=workspace_id,
            project_id=project_id,
            operation=operation,
            input_bound=token_bound,
            output_limit=settings.cykeen_ai_max_output_tokens,
        )
        started = time.monotonic()
        result = None
        outcome = "failed"
        error_status = None
        try:
            generated = await provider.generate(settings, schema, payload)
            result = (
                generated if isinstance(generated, ProviderResult) else ProviderResult(generated)
            )
            # Finalizers reauthorize and return detached public DTOs, not live ORM rows.
            response = await run_in_threadpool(finalize, result.output)
            outcome = "succeeded"
            return response
        except HTTPException as error:
            error_status = error.status_code
            if result is not None:
                outcome = "discarded"
            raise
        except Exception:
            error_status = 500
            if result is not None:
                outcome = "discarded"
            raise
        finally:
            # Release any failed business transaction/permission lock before the
            # independent ledger write. Usage describes attempts, not task approval.
            await run_in_threadpool(db.rollback)
            await run_in_threadpool(
                finish_usage,
                request.app.state.engine,
                record_id,
                status=outcome,
                result=result,
                duration_ms=max(0, int((time.monotonic() - started) * 1000)),
                error_status=error_status,
            )

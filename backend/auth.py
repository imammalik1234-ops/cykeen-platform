"""Registration, login, session restoration and logout invalidation."""

import logging
import secrets
import threading
import time
from collections import deque
from datetime import timedelta

from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import LoginSession, User, utcnow
from backend.request_limits import authentication_slot
from backend.schemas import AuthSession, Credentials, PublicUser
from backend.security import COOKIE_NAME, DUMMY_HASH, PASSWORD_HASHER, current_user, token_hash

router = APIRouter(prefix="/api/auth", tags=["authentication"])
logger = logging.getLogger(__name__)


class LoginLimiter:
    """Bounded per-process, per-client-IP authentication throttle for local demo."""

    def __init__(self, max_attempts: int = 10):
        self.entries = {}
        self.lock = threading.Lock()
        self.max_attempts = max_attempts

    def check(self, key):
        now = time.monotonic()
        with self.lock:
            self.entries = {
                key: times for key, times in self.entries.items() if times and times[-1] > now - 60
            }
            if key not in self.entries and len(self.entries) >= 4000:
                raise HTTPException(
                    429, "Too many attempts; wait a minute", headers={"Retry-After": "60"}
                )
            times = self.entries.setdefault(key, deque())
            while times and times[0] <= now - 60:
                times.popleft()
            if len(times) >= self.max_attempts:
                logger.warning("authentication_throttled")
                raise HTTPException(
                    429, "Too many attempts; wait a minute", headers={"Retry-After": "60"}
                )
            times.append(now)


def throttle(request):
    host = request.client.host if request.client else "unknown"
    request.app.state.login_limiter.check(host)


@router.post("/register", response_model=PublicUser, status_code=201)
def register(data: Credentials, request: Request, db: Session = Depends(get_db)):
    throttle(request)
    with authentication_slot(request):
        password_hash = PASSWORD_HASHER.hash(data.password)
    user = User(email=data.email, password_hash=password_hash, role="user")
    db.add(user)
    db.commit()
    db.refresh(user)
    logger.info("user_registered")
    return user


@router.post("/login", response_model=AuthSession)
def login(data: Credentials, request: Request, response: Response, db: Session = Depends(get_db)):
    throttle(request)
    with authentication_slot(request):
        user = db.scalar(select(User).where(User.email == data.email))
        try:
            PASSWORD_HASHER.verify(user.password_hash if user else DUMMY_HASH, data.password)
            if user is None:
                raise VerificationError("unknown user")
        except (VerificationError, InvalidHashError):
            logger.warning("login_rejected")
            raise HTTPException(401, "Invalid email or password") from None
        if PASSWORD_HASHER.check_needs_rehash(user.password_hash):
            user.password_hash = PASSWORD_HASHER.hash(data.password)
    old_token = request.cookies.get(COOKIE_NAME)
    if old_token:
        old_session = db.get(LoginSession, token_hash(old_token))
        if old_session:
            db.delete(old_session)
    token, csrf = secrets.token_urlsafe(32), secrets.token_hex(32)
    settings = request.app.state.settings
    expires = utcnow() + timedelta(hours=settings.session_hours)
    db.add(
        LoginSession(
            token_hash=token_hash(token), user_id=user.id, csrf_token=csrf, expires_at=expires
        )
    )
    db.commit()
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=settings.session_hours * 3600,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="strict",
        path="/",
    )
    logger.info("login_succeeded")
    return {"user": PublicUser.model_validate(user), "csrf_token": csrf}


@router.get("/me", response_model=AuthSession)
def me(request: Request, user: User = Depends(current_user)):
    return {
        "user": PublicUser.model_validate(user),
        "csrf_token": request.state.login_session.csrf_token,
    }


@router.post("/logout", status_code=204)
def logout(request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(request.state.login_session)
    db.commit()
    response = Response(status_code=204)
    response.delete_cookie(
        COOKIE_NAME,
        path="/",
        secure=request.app.state.settings.secure_cookies,
        httponly=True,
        samesite="strict",
    )
    logger.info("logout_succeeded")
    return response

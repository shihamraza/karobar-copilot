"""Auth dependencies (FR-SEC-1, FR-SEC-2, NFR-SEC-3). Single owner PIN and a staff PIN.

Token = base64(role:expiry) + "." + HMAC-SHA256(secret, payload). Send as `Authorization: Bearer <token>`.
AUTH_DISABLED=true skips checks for local development only.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import time

from fastapi import Depends, Header, HTTPException

from app.config import get_settings

TOKEN_TTL_S = 7 * 24 * 3600


def make_token(role: str) -> str:
    payload = base64.urlsafe_b64encode(f"{role}:{int(time.time()) + TOKEN_TTL_S}".encode()).decode()
    sig = hmac.new(get_settings().secret_key.encode(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def read_token(token: str) -> str | None:
    try:
        payload, sig = token.split(".", 1)
        good = hmac.new(get_settings().secret_key.encode(), payload.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(good, sig):
            return None
        role, exp = base64.urlsafe_b64decode(payload.encode()).decode().split(":")
        return role if int(exp) > time.time() else None
    except Exception:
        return None


def current_role(authorization: str | None = Header(default=None)) -> str:
    if get_settings().auth_disabled:
        return "owner"
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Login required")
    role = read_token(authorization.split(" ", 1)[1].strip())
    if role is None:
        raise HTTPException(401, "Invalid or expired token")
    return role


def require_owner(role: str = Depends(current_role)) -> str:
    if role != "owner":
        raise HTTPException(403, "Owner only")
    return role


def require_staff(role: str = Depends(current_role)) -> str:
    if role not in ("owner", "staff"):
        raise HTTPException(403, "Staff only")
    return role

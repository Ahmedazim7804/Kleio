import hashlib
import hmac
import os
import secrets
import sqlite3

from fastapi import Cookie, Header, HTTPException, Response

from server.db import get_connection
from server.utils import now_ms

SESSION_COOKIE = "kleio_session"
SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
PASSWORD_KEY = "password_hash"


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1)
    return f"{salt.hex()}:{derived.hex()}"


def verify_password(password: str, stored: str) -> bool:
    salt_hex, hash_hex = stored.split(":", 1)
    expected = bytes.fromhex(hash_hex)
    actual = hashlib.scrypt(
        password.encode("utf-8"),
        salt=bytes.fromhex(salt_hex),
        n=2**14,
        r=8,
        p=1,
    )
    return hmac.compare_digest(actual, expected)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def issue_session(conn: sqlite3.Connection, response: Response) -> None:
    token = secrets.token_urlsafe(32)
    now = now_ms()
    conn.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
    conn.execute(
        "INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)",
        (hash_token(token), now, now + SESSION_TTL_MS),
    )
    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        max_age=SESSION_TTL_MS // 1000,
        httponly=True,
        samesite="lax",
    )


def has_valid_session(conn: sqlite3.Connection, token: str | None) -> bool:
    if not token:
        return False
    row = conn.execute(
        "SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?",
        (hash_token(token), now_ms()),
    ).fetchone()
    return row is not None


def require_dashboard(kleio_session: str | None = Cookie(default=None)) -> None:
    with get_connection() as conn:
        if not has_valid_session(conn, kleio_session):
            raise HTTPException(status_code=401, detail="Authentication required")


def require_client(authorization: str | None = Header(default=None)) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token")
    raw_token = authorization.removeprefix("Bearer ").strip()
    if not raw_token:
        raise HTTPException(status_code=401, detail="Empty Bearer token")

    with get_connection() as conn:
        row = conn.execute(
            "SELECT id FROM clients WHERE token_hash = ? AND revoked_at IS NULL",
            (hash_token(raw_token),),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=401, detail="Invalid or revoked token")

        client_id: str = row["id"]
        conn.execute(
            "UPDATE clients SET last_seen_at = ? WHERE id = ?",
            (now_ms(), client_id),
        )
        return client_id


def require_auth(
    kleio_session: str | None = Cookie(default=None),
    authorization: str | None = Header(default=None),
) -> None:
    if authorization:
        require_client(authorization)
    else:
        require_dashboard(kleio_session)

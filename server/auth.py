import hashlib
import hmac
import os
import secrets
import sqlite3
import uuid

from fastapi import Cookie, Header, HTTPException

from server.db import get_connection
from server.utils import now_ms

SESSION_COOKIE_NAME = "kleio_session"
SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000  # 30 days
PASSWORD_CONFIG_KEY = "password_hash"


def hash_password(password: str) -> str:
    """Hash a password with scrypt and a random 16-byte salt."""
    salt = os.urandom(16)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1)
    return f"{salt.hex()}:{derived.hex()}"


def verify_password(password: str, stored: str) -> bool:
    """Verify a password against a stored 'salt:hash' scrypt string."""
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
    """Hash an opaque high-entropy token with SHA-256."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def is_auth_configured(conn: sqlite3.Connection) -> bool:
    row = conn.execute(
        "SELECT 1 FROM app_config WHERE key = ?",
        (PASSWORD_CONFIG_KEY,),
    ).fetchone()
    return row is not None


def create_session(conn: sqlite3.Connection) -> str:
    """Create a dashboard session row and return the raw session token."""
    token = secrets.token_urlsafe(32)
    now = now_ms()
    conn.execute(
        "DELETE FROM sessions WHERE expires_at <= ?",
        (now,),
    )
    conn.execute(
        "INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)",
        (hash_token(token), now, now + SESSION_TTL_MS),
    )
    return token


def is_valid_session(conn: sqlite3.Connection, token: str | None) -> bool:
    if not token:
        return False
    row = conn.execute(
        "SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?",
        (hash_token(token), now_ms()),
    ).fetchone()
    return row is not None


def create_client_token(conn: sqlite3.Connection, name: str) -> tuple[str, str, int]:
    """Create a paired client entry and return (client_id, raw_token, created_at)."""
    client_id = str(uuid.uuid4())
    raw_token = f"kl_{secrets.token_urlsafe(32)}"
    created_at = now_ms()
    conn.execute(
        """
        INSERT INTO clients (id, name, token_hash, created_at)
        VALUES (?, ?, ?, ?)
        """,
        (client_id, name, hash_token(raw_token), created_at),
    )
    return client_id, raw_token, created_at


def require_dashboard(
    kleio_session: str | None = Cookie(default=None),
) -> None:
    """FastAPI dependency enforcing an authenticated dashboard session cookie."""
    with get_connection() as conn:
        if not is_valid_session(conn, kleio_session):
            raise HTTPException(status_code=401, detail="Dashboard authentication required")


def require_client(authorization: str | None = Header(default=None)) -> str:
    """FastAPI dependency validating a client Bearer token and returning client_id."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token")

    raw_token = authorization.removeprefix("Bearer ").strip()
    if not raw_token:
        raise HTTPException(status_code=401, detail="Empty Bearer token")

    with get_connection() as conn:
        row = conn.execute(
            "SELECT id FROM clients WHERE token_hash = ?",
            (hash_token(raw_token),),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=401, detail="Invalid client token")

        client_id: str = row["id"]
        conn.execute(
            "UPDATE clients SET last_seen_at = ? WHERE id = ?",
            (now_ms(), client_id),
        )
        return client_id

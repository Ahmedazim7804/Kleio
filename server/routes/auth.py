import secrets
import uuid

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response

from server.auth import (
    PASSWORD_KEY,
    SESSION_COOKIE,
    has_valid_session,
    hash_password,
    hash_token,
    issue_session,
    require_dashboard,
    verify_password,
)
from server.db import get_connection
from server.models import (
    AuthStatusResponse,
    ClientCreatedResponse,
    ClientCreateIn,
    ClientOut,
    PasswordIn,
)
from server.utils import now_ms

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/status", response_model=AuthStatusResponse)
def auth_status(
    kleio_session: str | None = Cookie(default=None),
) -> AuthStatusResponse:
    with get_connection() as conn:
        configured = (
            conn.execute(
                "SELECT 1 FROM app_config WHERE key = ?", (PASSWORD_KEY,)
            ).fetchone()
            is not None
        )
        return AuthStatusResponse(
            configured=configured,
            authenticated=has_valid_session(conn, kleio_session),
        )


@router.post("/setup", status_code=201)
def setup_password(payload: PasswordIn, response: Response) -> dict[str, str]:
    with get_connection() as conn:
        exists = conn.execute(
            "SELECT 1 FROM app_config WHERE key = ?", (PASSWORD_KEY,)
        ).fetchone()
        if exists is not None:
            raise HTTPException(status_code=409, detail="Password already configured")
        conn.execute(
            "INSERT INTO app_config (key, value) VALUES (?, ?)",
            (PASSWORD_KEY, hash_password(payload.password)),
        )
        issue_session(conn, response)
    return {"status": "ok"}


@router.post("/login")
def login(payload: PasswordIn, response: Response) -> dict[str, str]:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT value FROM app_config WHERE key = ?", (PASSWORD_KEY,)
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=409, detail="Password not configured yet")
        if not verify_password(payload.password, row["value"]):
            raise HTTPException(status_code=401, detail="Invalid password")
        issue_session(conn, response)
    return {"status": "ok"}


@router.post("/logout")
def logout(
    response: Response,
    kleio_session: str | None = Cookie(default=None),
) -> dict[str, str]:
    if kleio_session:
        with get_connection() as conn:
            conn.execute(
                "DELETE FROM sessions WHERE token_hash = ?",
                (hash_token(kleio_session),),
            )
    response.delete_cookie(key=SESSION_COOKIE, samesite="lax")
    return {"status": "ok"}


@router.get(
    "/clients",
    response_model=list[ClientOut],
    dependencies=[Depends(require_dashboard)],
)
def list_clients() -> list[ClientOut]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT id, name, created_at, last_seen_at, revoked_at FROM clients ORDER BY created_at DESC"
        ).fetchall()
        return [ClientOut(**dict(row)) for row in rows]


@router.post(
    "/clients",
    response_model=ClientCreatedResponse,
    status_code=201,
    dependencies=[Depends(require_dashboard)],
)
def create_client(payload: ClientCreateIn) -> ClientCreatedResponse:
    client_id = str(uuid.uuid4())
    token = f"kl_{secrets.token_urlsafe(32)}"
    created_at = now_ms()
    with get_connection() as conn:
        conn.execute(
            "INSERT INTO clients (id, name, token_hash, created_at) VALUES (?, ?, ?, ?)",
            (client_id, payload.name, hash_token(token), created_at),
        )
    return ClientCreatedResponse(
        id=client_id,
        name=payload.name,
        token=token,
        created_at=created_at,
    )


@router.delete(
    "/clients/{client_id}",
    status_code=204,
    dependencies=[Depends(require_dashboard)],
)
def revoke_client(client_id: str, purge: bool = False) -> None:
    with get_connection() as conn:
        if purge:
            cursor = conn.execute("DELETE FROM clients WHERE id = ?", (client_id,))
        else:
            cursor = conn.execute(
                "UPDATE clients SET revoked_at = COALESCE(revoked_at, ?) WHERE id = ?",
                (now_ms(), client_id),
            )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Client not found")

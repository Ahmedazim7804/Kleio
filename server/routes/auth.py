from fastapi import APIRouter, Cookie, Depends, HTTPException, Response

from server.auth import (
    PASSWORD_CONFIG_KEY,
    SESSION_COOKIE_NAME,
    SESSION_TTL_MS,
    create_client_token,
    create_session,
    hash_password,
    hash_token,
    is_auth_configured,
    is_valid_session,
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

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=SESSION_TTL_MS // 1000,
        httponly=True,
        samesite="lax",
    )


@router.get("/status", response_model=AuthStatusResponse)
def auth_status(
    kleio_session: str | None = Cookie(default=None),
) -> AuthStatusResponse:
    with get_connection() as conn:
        return AuthStatusResponse(
            configured=is_auth_configured(conn),
            authenticated=is_valid_session(conn, kleio_session),
        )


@router.post("/setup", status_code=201)
def setup_password(payload: PasswordIn, response: Response) -> dict[str, str]:
    with get_connection() as conn:
        if is_auth_configured(conn):
            raise HTTPException(status_code=409, detail="Password already configured")
        conn.execute(
            "INSERT INTO app_config (key, value) VALUES (?, ?)",
            (PASSWORD_CONFIG_KEY, hash_password(payload.password)),
        )
        token = create_session(conn)
    _set_session_cookie(response, token)
    return {"status": "ok"}


@router.post("/login")
def login(payload: PasswordIn, response: Response) -> dict[str, str]:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT value FROM app_config WHERE key = ?",
            (PASSWORD_CONFIG_KEY,),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=409, detail="Password not configured yet")
        if not verify_password(payload.password, row["value"]):
            raise HTTPException(status_code=401, detail="Invalid password")
        token = create_session(conn)
    _set_session_cookie(response, token)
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
    response.delete_cookie(key=SESSION_COOKIE_NAME, samesite="lax")
    return {"status": "ok"}


@router.get(
    "/clients",
    response_model=list[ClientOut],
    dependencies=[Depends(require_dashboard)],
)
def list_clients() -> list[ClientOut]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT id, name, created_at, last_seen_at FROM clients ORDER BY created_at DESC"
        ).fetchall()
        return [ClientOut(**dict(row)) for row in rows]


@router.post(
    "/clients",
    response_model=ClientCreatedResponse,
    status_code=201,
    dependencies=[Depends(require_dashboard)],
)
def create_client(payload: ClientCreateIn) -> ClientCreatedResponse:
    with get_connection() as conn:
        client_id, token, created_at = create_client_token(conn, payload.name)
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
def revoke_client(client_id: str) -> None:
    with get_connection() as conn:
        cursor = conn.execute("DELETE FROM clients WHERE id = ?", (client_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Client not found")

from pathlib import Path

from fastapi import APIRouter, Cookie, Depends, HTTPException

from server.auth import (
    PASSWORD_KEY,
    hash_password,
    hash_token,
    require_dashboard,
    verify_password,
)
from server.db import DATA_DIR, DB_PATH, DOM_DIR, SCREENSHOTS_DIR, get_connection
from server.models import PasswordChangeIn, PruneDataIn, PruneDataOut, StorageStatsOut
from server.utils import now_ms, unlink_safe

router = APIRouter(
    prefix="/settings",
    tags=["settings"],
    dependencies=[Depends(require_dashboard)],
)


def _dir_bytes(directory: Path) -> int:
    if not directory.exists():
        return 0
    return sum(p.stat().st_size for p in directory.iterdir() if p.is_file())


@router.get("/storage", response_model=StorageStatsOut)
def get_storage_stats() -> StorageStatsOut:
    with get_connection() as conn:
        counts = conn.execute(
            """
            SELECT
              (SELECT COUNT(*) FROM visits) AS visits_count,
              (SELECT COUNT(*) FROM pages) AS pages_count,
              (SELECT COUNT(*) FROM screenshots) AS screenshots_count,
              (SELECT COUNT(*) FROM pages WHERE dom_path IS NOT NULL) AS dom_count
            """
        ).fetchone()

    return StorageStatsOut(
        visits_count=counts["visits_count"],
        pages_count=counts["pages_count"],
        screenshots_count=counts["screenshots_count"],
        dom_count=counts["dom_count"],
        db_bytes=DB_PATH.stat().st_size if DB_PATH.is_file() else 0,
        screenshots_bytes=_dir_bytes(SCREENSHOTS_DIR),
        dom_bytes=_dir_bytes(DOM_DIR),
    )


@router.post("/password")
def change_password(
    payload: PasswordChangeIn,
    kleio_session: str | None = Cookie(default=None),
) -> dict[str, str]:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT value FROM app_config WHERE key = ?",
            (PASSWORD_KEY,),
        ).fetchone()
        if row is None or not verify_password(payload.current_password, row["value"]):
            raise HTTPException(status_code=400, detail="Invalid current password")

        conn.execute(
            "UPDATE app_config SET value = ? WHERE key = ?",
            (hash_password(payload.new_password), PASSWORD_KEY),
        )
        if kleio_session:
            conn.execute(
                "DELETE FROM sessions WHERE token_hash != ?",
                (hash_token(kleio_session),),
            )
    return {"status": "ok"}


@router.post("/prune", response_model=PruneDataOut)
def prune_data(payload: PruneDataIn) -> PruneDataOut:
    if payload.older_than_days is None and not payload.domain:
        raise HTTPException(
            status_code=400,
            detail="Specify older_than_days or domain",
        )

    where: list[str] = []
    params: list[object] = []
    if payload.older_than_days is not None:
        where.append("v.opened_at < ?")
        params.append(now_ms() - payload.older_than_days * 86_400_000)
    if payload.domain:
        where.append("v.domain = ?")
        params.append(payload.domain)

    where_sql = f"WHERE {' AND '.join(where)}"
    deleted_visits = 0

    with get_connection() as conn:
        rows = conn.execute(
            f"""
            SELECT v.id, s.file_path, p.dom_path
            FROM visits v
            LEFT JOIN screenshots s ON s.visit_id = v.id
            LEFT JOIN pages p ON p.visit_id = v.id
            {where_sql}
            """,
            params,
        ).fetchall()
        visit_ids = [r["id"] for r in rows]
        if not visit_ids:
            return PruneDataOut(
                deleted_visits=0,
                deleted_screenshots=0,
                deleted_doms=0,
            )

        placeholders = ",".join("?" for _ in visit_ids)
        if payload.media_only:
            conn.execute(
                f"DELETE FROM screenshots WHERE visit_id IN ({placeholders})",
                visit_ids,
            )
            conn.execute(
                f"UPDATE pages SET dom_path = NULL WHERE visit_id IN ({placeholders})",
                visit_ids,
            )
        else:
            cursor = conn.execute(
                f"DELETE FROM visits WHERE id IN ({placeholders})",
                visit_ids,
            )
            deleted_visits = cursor.rowcount

    deleted_screenshots = sum(1 for r in rows if unlink_safe(DATA_DIR, r["file_path"]))
    deleted_doms = sum(1 for r in rows if unlink_safe(DATA_DIR, r["dom_path"]))

    return PruneDataOut(
        deleted_visits=deleted_visits,
        deleted_screenshots=deleted_screenshots,
        deleted_doms=deleted_doms,
    )

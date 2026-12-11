import gzip
import sqlite3
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from server.auth import require_client
from server.db import DOM_DIR, SCREENSHOTS_DIR, get_connection
from server.models import (
    ScreenshotUploadResponse,
    SyncBatchRequest,
    SyncBatchResponse,
)
from server.utils import atomic_write, now_ms

router = APIRouter(prefix="/sync", tags=["sync"])

MAX_SCREENSHOT_BYTES = 20 * 1024 * 1024
MIME_TO_EXT = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


def _resolve_visit_ids(
    conn: sqlite3.Connection,
    client_id: str,
    local_ids: set[int],
) -> dict[int, int]:
    """Map client-local visit IDs to server visits.id values."""
    if not local_ids:
        return {}
    placeholders = ",".join("?" for _ in local_ids)
    rows = conn.execute(
        f"SELECT local_id, id FROM visits WHERE client_id = ? AND local_id IN ({placeholders})",
        [client_id, *local_ids],
    ).fetchall()
    return {row["local_id"]: row["id"] for row in rows}


@router.post("", response_model=SyncBatchResponse)
def sync_batch(
    payload: SyncBatchRequest,
    client_id: str = Depends(require_client),
) -> SyncBatchResponse:
    """Idempotently upsert visits, focus spans, and captured page content."""
    now = now_ms()
    synced_visit_ids: list[int] = []
    synced_span_ids: list[int] = []
    synced_page_visit_ids: list[int] = []
    skipped_span_ids: list[int] = []
    skipped_page_visit_ids: list[int] = []
    dom_writes: list[tuple[Path, bytes]] = []

    with get_connection() as conn:
        # Pass 1: upsert all visits ordered by local_id so parents precede children.
        ordered_visits = sorted(payload.visits, key=lambda v: v.local_id)
        for v in ordered_visits:
            conn.execute(
                """
                INSERT INTO visits (
                  client_id, local_id, domain, url, title, opened_at, closed_at, synced_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(client_id, local_id) DO UPDATE SET
                  domain    = excluded.domain,
                  url       = excluded.url,
                  title     = excluded.title,
                  opened_at = excluded.opened_at,
                  closed_at = excluded.closed_at,
                  synced_at = excluded.synced_at
                """,
                (
                    client_id,
                    v.local_id,
                    v.domain,
                    v.url,
                    v.title,
                    v.opened_at,
                    v.closed_at,
                    now,
                ),
            )
            synced_visit_ids.append(v.local_id)

        needed_local_ids: set[int] = set()
        for v in ordered_visits:
            if v.parent_local_id is not None:
                needed_local_ids.add(v.parent_local_id)
        for s in payload.focus_spans:
            needed_local_ids.add(s.visit_local_id)
        for p in payload.pages:
            needed_local_ids.add(p.visit_local_id)

        visit_map = _resolve_visit_ids(conn, client_id, needed_local_ids)

        # Pass 2: link parent_visit_id now that all batch visits exist.
        for v in ordered_visits:
            if v.parent_local_id is None:
                continue
            parent_id = visit_map.get(v.parent_local_id)
            if parent_id is not None:
                conn.execute(
                    """
                    UPDATE visits
                    SET parent_visit_id = ?
                    WHERE client_id = ? AND local_id = ?
                    """,
                    (parent_id, client_id, v.local_id),
                )

        # Upsert focus spans.
        for s in payload.focus_spans:
            visit_id = visit_map.get(s.visit_local_id)
            if visit_id is None:
                skipped_span_ids.append(s.local_id)
                continue
            conn.execute(
                """
                INSERT INTO focus_spans (
                  client_id, local_id, visit_id, domain, started_at, ended_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(client_id, local_id) DO UPDATE SET
                  visit_id   = excluded.visit_id,
                  domain     = excluded.domain,
                  started_at = excluded.started_at,
                  ended_at   = excluded.ended_at
                """,
                (
                    client_id,
                    s.local_id,
                    visit_id,
                    s.domain,
                    s.started_at,
                    s.ended_at,
                ),
            )
            synced_span_ids.append(s.local_id)

        # Upsert pages and stage gzipped DOM files.
        for p in payload.pages:
            visit_id = visit_map.get(p.visit_local_id)
            if visit_id is None:
                skipped_page_visit_ids.append(p.visit_local_id)
                continue

            dom_path: str | None = None
            if p.dom is not None:
                filename = f"{visit_id}.html.gz"
                dom_path = f"dom/{filename}"
                dom_writes.append(
                    (
                        DOM_DIR / filename,
                        gzip.compress(p.dom.encode("utf-8"), compresslevel=6),
                    )
                )

            conn.execute(
                """
                INSERT INTO pages (
                  visit_id, title, description, markdown, content, dom_path
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(visit_id) DO UPDATE SET
                  title       = excluded.title,
                  description = excluded.description,
                  markdown    = excluded.markdown,
                  content     = excluded.content,
                  dom_path    = COALESCE(excluded.dom_path, pages.dom_path)
                """,
                (
                    visit_id,
                    p.title,
                    p.description,
                    p.markdown,
                    p.content,
                    dom_path,
                ),
            )
            synced_page_visit_ids.append(p.visit_local_id)

    for target, compressed in dom_writes:
        atomic_write(target, compressed)

    return SyncBatchResponse(
        synced_visit_ids=synced_visit_ids,
        synced_span_ids=synced_span_ids,
        synced_page_visit_ids=synced_page_visit_ids,
        skipped_span_ids=skipped_span_ids,
        skipped_page_visit_ids=skipped_page_visit_ids,
    )


@router.post("/screenshot", response_model=ScreenshotUploadResponse)
def upload_screenshot(
    visit_local_id: int = Form(...),
    file: UploadFile = File(...),
    client_id: str = Depends(require_client),
) -> ScreenshotUploadResponse:
    """Store a screenshot image on disk and record its metadata for an existing visit."""
    mime_type = (file.content_type or "image/jpeg").lower()
    ext = MIME_TO_EXT.get(mime_type)
    if ext is None:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported screenshot media type: {mime_type}",
        )

    data = file.file.read(MAX_SCREENSHOT_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="Empty screenshot file")
    if len(data) > MAX_SCREENSHOT_BYTES:
        raise HTTPException(status_code=413, detail="Screenshot exceeds 20 MB limit")

    with get_connection() as conn:
        row = conn.execute(
            "SELECT id FROM visits WHERE client_id = ? AND local_id = ?",
            (client_id, visit_local_id),
        ).fetchone()
        if row is None:
            raise HTTPException(
                status_code=404,
                detail="Referenced visit not synced yet; sync visit before uploading screenshot",
            )
        visit_id: int = row["id"]

        filename = f"{visit_id}{ext}"
        atomic_write(SCREENSHOTS_DIR / filename, data)

        conn.execute(
            """
            INSERT INTO screenshots (
              visit_id, file_path, mime_type, byte_size, created_at
            ) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(visit_id) DO UPDATE SET
              file_path  = excluded.file_path,
              mime_type  = excluded.mime_type,
              byte_size  = excluded.byte_size,
              created_at = excluded.created_at
            """,
            (visit_id, f"screenshots/{filename}", mime_type, len(data), now_ms()),
        )

    return ScreenshotUploadResponse(
        visit_local_id=visit_local_id,
        visit_id=visit_id,
        byte_size=len(data),
        mime_type=mime_type,
    )

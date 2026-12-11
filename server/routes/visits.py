import gzip
import re
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import FileResponse

from server.auth import require_auth, require_dashboard
from server.db import DATA_DIR, DOM_DIR, SCREENSHOTS_DIR, get_connection
from server.models import (
    FocusSpanOut,
    TimelineSpanOut,
    TimelineVisitOut,
    TrailNodeOut,
    TrailRefOut,
    VisitDetailOut,
    VisitListResponse,
    VisitSummaryOut,
)
from server.utils import safe_path, unlink_safe

router = APIRouter(tags=["visits"])

_MD_IMAGE_RE = re.compile(r"!\[[^\]]*\]\([^)]+\)")
_MD_LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]+\)")
_MD_SYNTAX_RE = re.compile(r"[#*_`>]+")
_WS_RE = re.compile(r"\s+")


def _build_fts_query(raw: str) -> str:
    tokens = [t.replace('"', '""') for t in raw.strip().split() if t.strip()]
    return " ".join(f'"{t}"*' for t in tokens)


def _clean_snippet(description: str, markdown: str) -> str:
    desc = description.strip()
    if desc:
        return desc[:240]
    text = _MD_IMAGE_RE.sub("", markdown)
    text = _MD_LINK_RE.sub(r"\1", text)
    text = _MD_SYNTAX_RE.sub("", text)
    return _WS_RE.sub(" ", text).strip()[:240]


@router.get(
    "/visits",
    response_model=VisitListResponse,
    dependencies=[Depends(require_auth)],
)
def list_visits(
    q: str = "",
    domain: str | None = None,
    client_id: str | None = None,
    min_focus_ms: Annotated[int, Query(ge=0)] = 0,
    from_ms: int | None = None,
    to_ms: int | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> VisitListResponse:
    where: list[str] = []
    params: list[object] = []

    fts_query = _build_fts_query(q)
    if fts_query:
        like_pat = f"%{q.strip()}%"
        where.append(
            "(v.id IN (SELECT rowid FROM pages_fts WHERE pages_fts MATCH ?) "
            "OR v.title LIKE ? OR v.domain LIKE ? OR v.url LIKE ?)"
        )
        params.extend([fts_query, like_pat, like_pat, like_pat])

    if domain:
        where.append("v.domain = ?")
        params.append(domain)
    if client_id:
        where.append("v.client_id = ?")
        params.append(client_id)
    if from_ms is not None:
        where.append("v.opened_at >= ?")
        params.append(from_ms)
    if to_ms is not None:
        where.append("v.opened_at <= ?")
        params.append(to_ms)

    where_sql = f"WHERE {' AND '.join(where)}" if where else ""
    having_sql = "HAVING focus_ms >= ?" if min_focus_ms > 0 else ""

    base_select = f"""
        SELECT
          v.id,
          v.client_id,
          c.name AS client_name,
          v.domain,
          v.url,
          COALESCE(NULLIF(p.title, ''), v.title) AS title,
          v.opened_at,
          v.closed_at,
          v.parent_visit_id,
          COALESCE(SUM(MAX(0, fs.ended_at - fs.started_at)), 0) AS focus_ms,
          (s.visit_id IS NOT NULL) AS has_screenshot,
          (p.visit_id IS NOT NULL) AS has_page,
          (p.dom_path IS NOT NULL) AS has_dom,
          COALESCE(p.description, '') AS description,
          COALESCE(p.markdown, '') AS markdown
        FROM visits v
        JOIN clients c ON c.id = v.client_id
        LEFT JOIN pages p ON p.visit_id = v.id
        LEFT JOIN screenshots s ON s.visit_id = v.id
        LEFT JOIN focus_spans fs ON fs.visit_id = v.id
        {where_sql}
        GROUP BY v.id
        {having_sql}
    """

    query_params = [*params, min_focus_ms] if min_focus_ms > 0 else params

    with get_connection() as conn:
        total_row = conn.execute(
            f"SELECT COUNT(*) AS cnt FROM ({base_select})",
            query_params,
        ).fetchone()
        rows = conn.execute(
            f"{base_select} ORDER BY v.opened_at DESC LIMIT ? OFFSET ?",
            [*query_params, limit, offset],
        ).fetchall()
        domain_rows = conn.execute(
            "SELECT DISTINCT domain FROM visits WHERE domain != '' ORDER BY domain ASC"
        ).fetchall()

    items = [
        VisitSummaryOut(
            id=r["id"],
            client_id=r["client_id"],
            client_name=r["client_name"],
            domain=r["domain"],
            url=r["url"],
            title=r["title"],
            opened_at=r["opened_at"],
            closed_at=r["closed_at"],
            parent_visit_id=r["parent_visit_id"],
            focus_ms=r["focus_ms"],
            has_screenshot=bool(r["has_screenshot"]),
            has_page=bool(r["has_page"]),
            has_dom=bool(r["has_dom"]),
            snippet=_clean_snippet(r["description"], r["markdown"]),
        )
        for r in rows
    ]

    return VisitListResponse(
        items=items,
        total=int(total_row["cnt"]) if total_row else 0,
        domains=[r["domain"] for r in domain_rows],
    )


@router.get(
    "/visits/{visit_id}",
    response_model=VisitDetailOut,
    dependencies=[Depends(require_auth)],
)
def get_visit(visit_id: int) -> VisitDetailOut:
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT
              v.id,
              v.client_id,
              c.name AS client_name,
              v.domain,
              v.url,
              COALESCE(NULLIF(p.title, ''), v.title) AS title,
              v.opened_at,
              v.closed_at,
              v.parent_visit_id,
              (s.visit_id IS NOT NULL) AS has_screenshot,
              (p.dom_path IS NOT NULL) AS has_dom,
              COALESCE(p.description, '') AS description,
              COALESCE(p.markdown, '') AS markdown,
              COALESCE(p.content, '') AS content
            FROM visits v
            JOIN clients c ON c.id = v.client_id
            LEFT JOIN pages p ON p.visit_id = v.id
            LEFT JOIN screenshots s ON s.visit_id = v.id
            WHERE v.id = ?
            """,
            (visit_id,),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Visit not found")

        span_rows = conn.execute(
            "SELECT id, started_at, ended_at FROM focus_spans WHERE visit_id = ? ORDER BY started_at ASC",
            (visit_id,),
        ).fetchall()

        parent_id = row["parent_visit_id"]
        rel_rows = conn.execute(
            """
            SELECT
              v.id,
              COALESCE(NULLIF(p.title, ''), v.title) AS title,
              v.domain,
              v.url,
              v.opened_at,
              COALESCE(SUM(MAX(0, fs.ended_at - fs.started_at)), 0) AS focus_ms
            FROM visits v
            LEFT JOIN pages p ON p.visit_id = v.id
            LEFT JOIN focus_spans fs ON fs.visit_id = v.id
            WHERE v.parent_visit_id = ? OR v.id = ?
            GROUP BY v.id
            ORDER BY v.opened_at ASC
            """,
            (visit_id, parent_id if parent_id is not None else -1),
        ).fetchall()

    spans = [FocusSpanOut(**dict(s)) for s in span_rows]
    focus_ms = sum(max(0, s.ended_at - s.started_at) for s in spans)

    parent = None
    children: list[TrailRefOut] = []
    for r in rel_rows:
        ref = TrailRefOut(**dict(r))
        if parent_id is not None and r["id"] == parent_id:
            parent = ref
        else:
            children.append(ref)

    return VisitDetailOut(
        id=row["id"],
        client_id=row["client_id"],
        client_name=row["client_name"],
        domain=row["domain"],
        url=row["url"],
        title=row["title"],
        opened_at=row["opened_at"],
        closed_at=row["closed_at"],
        parent_visit_id=parent_id,
        focus_ms=focus_ms,
        focus_spans=spans,
        has_screenshot=bool(row["has_screenshot"]),
        has_dom=bool(row["has_dom"]),
        description=row["description"],
        markdown=row["markdown"],
        content=row["content"],
        parent=parent,
        children=children,
    )


@router.get(
    "/visits/{visit_id}/screenshot",
    dependencies=[Depends(require_auth)],
)
def get_visit_screenshot(visit_id: int) -> FileResponse:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT file_path, mime_type FROM screenshots WHERE visit_id = ?",
            (visit_id,),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Screenshot not found")

    target = safe_path(DATA_DIR, row["file_path"])
    if target is None or SCREENSHOTS_DIR.resolve() not in target.parents:
        raise HTTPException(status_code=404, detail="Screenshot file missing")
    return FileResponse(target, media_type=row["mime_type"])


@router.get(
    "/visits/{visit_id}/dom",
    dependencies=[Depends(require_auth)],
)
def get_visit_dom(visit_id: int) -> Response:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT dom_path FROM pages WHERE visit_id = ?",
            (visit_id,),
        ).fetchone()
    if row is None or not row["dom_path"]:
        raise HTTPException(status_code=404, detail="DOM snapshot not found")

    target = safe_path(DATA_DIR, row["dom_path"])
    if target is None or DOM_DIR.resolve() not in target.parents:
        raise HTTPException(status_code=404, detail="DOM snapshot file missing")

    html = gzip.decompress(target.read_bytes()).decode("utf-8", errors="replace")
    return Response(
        content=html,
        media_type="text/html; charset=utf-8",
        headers={
            "Content-Security-Policy": (
                "sandbox; default-src 'none'; "
                "style-src 'unsafe-inline'; "
                "img-src https: http: data:; "
                "font-src https: http: data:;"
            ),
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete(
    "/visits/{visit_id}",
    status_code=204,
    dependencies=[Depends(require_dashboard)],
)
def delete_visit(visit_id: int) -> None:
    with get_connection() as conn:
        media = conn.execute(
            """
            SELECT s.file_path, p.dom_path
            FROM visits v
            LEFT JOIN screenshots s ON s.visit_id = v.id
            LEFT JOIN pages p ON p.visit_id = v.id
            WHERE v.id = ?
            """,
            (visit_id,),
        ).fetchone()
        if media is None:
            raise HTTPException(status_code=404, detail="Visit not found")
        conn.execute("DELETE FROM visits WHERE id = ?", (visit_id,))

    unlink_safe(DATA_DIR, media["file_path"])
    unlink_safe(DATA_DIR, media["dom_path"])


@router.get(
    "/trails",
    response_model=list[TrailNodeOut],
    dependencies=[Depends(require_auth)],
)
def list_trails(
    limit: Annotated[int, Query(ge=1, le=500)] = 200,
) -> list[TrailNodeOut]:
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT
              v.id,
              COALESCE(NULLIF(p.title, ''), v.title) AS title,
              v.domain,
              v.url,
              v.opened_at,
              v.parent_visit_id,
              COALESCE(SUM(MAX(0, fs.ended_at - fs.started_at)), 0) AS focus_ms,
              (s.visit_id IS NOT NULL) AS has_screenshot
            FROM visits v
            LEFT JOIN pages p ON p.visit_id = v.id
            LEFT JOIN screenshots s ON s.visit_id = v.id
            LEFT JOIN focus_spans fs ON fs.visit_id = v.id
            GROUP BY v.id
            ORDER BY v.opened_at DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()

    nodes: dict[int, TrailNodeOut] = {}
    parent_map: dict[int, int | None] = {}
    for r in rows:
        nodes[r["id"]] = TrailNodeOut(
            id=r["id"],
            title=r["title"] or r["url"],
            domain=r["domain"],
            url=r["url"],
            opened_at=r["opened_at"],
            focus_ms=r["focus_ms"],
            total_focus_ms=r["focus_ms"],
            has_screenshot=bool(r["has_screenshot"]),
            children=[],
        )
        parent_map[r["id"]] = r["parent_visit_id"]

    roots: list[TrailNodeOut] = []
    for visit_id, node in nodes.items():
        pid = parent_map[visit_id]
        if pid is not None and pid in nodes and pid != visit_id:
            nodes[pid].children.append(node)
        else:
            roots.append(node)

    def finalize(node: TrailNodeOut, seen: set[int]) -> int:
        seen.add(node.id)
        node.children.sort(key=lambda c: c.opened_at)
        total = node.focus_ms
        children: list[TrailNodeOut] = []
        for child in node.children:
            if child.id in seen:
                continue
            total += finalize(child, seen)
            children.append(child)
        node.children = children
        node.total_focus_ms = total
        return total

    for root in roots:
        finalize(root, set())

    roots.sort(key=lambda r: r.opened_at, reverse=True)
    return roots


@router.get(
    "/timeline",
    response_model=list[TimelineVisitOut],
    dependencies=[Depends(require_auth)],
)
def timeline(from_ms: int, to_ms: int) -> list[TimelineVisitOut]:
    """Visits open at any point inside [from_ms, to_ms), with their focus spans."""
    overlaps = "v.opened_at < ? AND (v.closed_at IS NULL OR v.closed_at > ?)"
    with get_connection() as conn:
        visits = conn.execute(
            f"""
            SELECT v.id, COALESCE(NULLIF(p.title, ''), v.title) AS title,
                   v.domain, v.url, v.opened_at, v.closed_at
            FROM visits v
            LEFT JOIN pages p ON p.visit_id = v.id
            WHERE {overlaps}
            ORDER BY v.opened_at
            """,
            (to_ms, from_ms),
        ).fetchall()
        spans = conn.execute(
            f"""
            SELECT fs.visit_id, fs.started_at, fs.ended_at
            FROM focus_spans fs
            JOIN visits v ON v.id = fs.visit_id
            WHERE {overlaps} AND fs.started_at < ? AND fs.ended_at > ?
            ORDER BY fs.started_at
            """,
            (to_ms, from_ms, to_ms, from_ms),
        ).fetchall()

    by_visit: dict[int, list[TimelineSpanOut]] = {}
    for s in spans:
        by_visit.setdefault(s["visit_id"], []).append(
            TimelineSpanOut(started_at=s["started_at"], ended_at=s["ended_at"])
        )
    return [
        TimelineVisitOut(**dict(v), focus_spans=by_visit.get(v["id"], []))
        for v in visits
    ]

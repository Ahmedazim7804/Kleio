from collections import defaultdict
from datetime import datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from server.auth import require_auth
from server.db import get_connection
from server.models import (
    StatsClientOut,
    StatsDayOut,
    StatsDomainOut,
    StatsHourOut,
    StatsResponse,
)
from server.utils import now_ms

router = APIRouter(tags=["stats"], dependencies=[Depends(require_auth)])


def _range_bounds(range_key: str, now: int) -> tuple[int, int]:
    dt_now = datetime.fromtimestamp(now / 1000)
    if range_key == "today":
        start = dt_now.replace(hour=0, minute=0, second=0, microsecond=0)
        return int(start.timestamp() * 1000), now
    if range_key == "7d":
        start = (dt_now - timedelta(days=6)).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        return int(start.timestamp() * 1000), now
    if range_key == "30d":
        start = (dt_now - timedelta(days=29)).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        return int(start.timestamp() * 1000), now
    return 0, now


def _accumulate_clamped_span(
    start_ms: int,
    end_ms: int,
    daily_focus: dict[str, int],
    hourly_focus: list[int],
) -> None:
    """Split a focus span across local day and hour boundaries."""
    cursor = start_ms
    while cursor < end_ms:
        dt = datetime.fromtimestamp(cursor / 1000)
        next_hour_dt = dt.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
        next_hour_ms = int(next_hour_dt.timestamp() * 1000)
        chunk_end = min(end_ms, next_hour_ms)
        dur = chunk_end - cursor
        if dur > 0:
            daily_focus[dt.strftime("%Y-%m-%d")] += dur
            hourly_focus[dt.hour] += dur
        cursor = chunk_end


@router.get("/stats", response_model=StatsResponse)
def get_stats(
    period: Annotated[Literal["today", "7d", "30d", "all"], Query(alias="range")] = "7d",
) -> StatsResponse:
    """Aggregate active focus time, top domains, and daily/hourly activity."""
    now = now_ms()
    start_ms, end_ms = _range_bounds(period, now)

    with get_connection() as conn:
        span_rows = conn.execute(
            """
            SELECT fs.visit_id, fs.client_id, fs.domain, fs.started_at, fs.ended_at
            FROM focus_spans fs
            WHERE fs.ended_at > ? AND fs.started_at < ?
            """,
            (start_ms, end_ms),
        ).fetchall()

        visit_rows = conn.execute(
            """
            SELECT v.id, v.client_id, v.domain, v.opened_at
            FROM visits v
            WHERE v.opened_at >= ? AND v.opened_at <= ?
            """,
            (start_ms, end_ms),
        ).fetchall()

        pages_row = conn.execute(
            """
            SELECT COUNT(*) AS cnt
            FROM pages p
            JOIN visits v ON v.id = p.visit_id
            WHERE v.opened_at >= ? AND v.opened_at <= ?
            """,
            (start_ms, end_ms),
        ).fetchone()

        client_rows = conn.execute("SELECT id, name FROM clients").fetchall()

    client_names = {r["id"]: r["name"] for r in client_rows}
    visit_focus: dict[int, int] = defaultdict(int)
    domain_focus: dict[str, int] = defaultdict(int)
    client_focus: dict[str, int] = defaultdict(int)
    daily_focus: dict[str, int] = defaultdict(int)
    hourly_focus = [0] * 24
    total_focus_ms = 0

    for s in span_rows:
        eff_start = max(s["started_at"], start_ms)
        eff_end = min(s["ended_at"], end_ms)
        dur = eff_end - eff_start
        if dur <= 0:
            continue
        total_focus_ms += dur
        visit_focus[s["visit_id"]] += dur
        domain_focus[s["domain"]] += dur
        client_focus[s["client_id"]] += dur
        _accumulate_clamped_span(eff_start, eff_end, daily_focus, hourly_focus)

    domain_visits: dict[str, int] = defaultdict(int)
    client_visits: dict[str, int] = defaultdict(int)
    daily_visits: dict[str, int] = defaultdict(int)
    for v in visit_rows:
        domain_visits[v["domain"]] += 1
        client_visits[v["client_id"]] += 1
        day_key = datetime.fromtimestamp(v["opened_at"] / 1000).strftime("%Y-%m-%d")
        daily_visits[day_key] += 1

    visits_count = len(visit_rows)
    pages_count = int(pages_row["cnt"]) if pages_row else 0
    deep_reads_count = sum(1 for ms in visit_focus.values() if ms >= 120_000)
    avg_focus_ms = total_focus_ms // visits_count if visits_count else 0

    all_domains = set(domain_focus) | set(domain_visits)
    top_domains = [
        StatsDomainOut(
            domain=d,
            focus_ms=domain_focus[d],
            visit_count=domain_visits[d],
            avg_focus_ms=(
                domain_focus[d] // domain_visits[d] if domain_visits[d] else 0
            ),
        )
        for d in all_domains
        if d
    ]
    top_domains.sort(key=lambda item: (item.focus_ms, item.visit_count), reverse=True)

    all_days = sorted(set(daily_focus) | set(daily_visits))
    daily_out = [
        StatsDayOut(
            day=day,
            focus_ms=daily_focus[day],
            visit_count=daily_visits[day],
        )
        for day in all_days
    ]

    clients_out = [
        StatsClientOut(
            id=cid,
            name=name,
            focus_ms=client_focus[cid],
            visit_count=client_visits[cid],
        )
        for cid, name in client_names.items()
        if client_focus[cid] > 0 or client_visits[cid] > 0
    ]
    clients_out.sort(key=lambda c: c.focus_ms, reverse=True)

    return StatsResponse(
        total_focus_ms=total_focus_ms,
        visits_count=visits_count,
        pages_count=pages_count,
        deep_reads_count=deep_reads_count,
        avg_focus_ms=avg_focus_ms,
        top_domains=top_domains[:12],
        daily_focus=daily_out,
        hourly_focus=[
            StatsHourOut(hour=h, focus_ms=hourly_focus[h]) for h in range(24)
        ],
        clients=clients_out,
    )

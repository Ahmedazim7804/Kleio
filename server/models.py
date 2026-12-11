from __future__ import annotations

from pydantic import BaseModel, Field


class PasswordIn(BaseModel):
    password: str = Field(min_length=8)


class PasswordChangeIn(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=8)


class AuthStatusResponse(BaseModel):
    configured: bool
    authenticated: bool


class ClientCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class ClientOut(BaseModel):
    id: str
    name: str
    created_at: int
    last_seen_at: int | None = None
    revoked_at: int | None = None


class ClientCreatedResponse(ClientOut):
    token: str


class VisitIn(BaseModel):
    local_id: int
    domain: str
    url: str
    title: str = ""
    opened_at: int
    closed_at: int | None = None
    parent_local_id: int | None = None


class FocusSpanIn(BaseModel):
    local_id: int
    visit_local_id: int
    domain: str
    started_at: int
    ended_at: int


class PageIn(BaseModel):
    visit_local_id: int
    title: str = ""
    description: str = ""
    markdown: str = ""
    content: str = ""
    dom: str | None = None


class SyncBatchRequest(BaseModel):
    visits: list[VisitIn] = Field(default_factory=list)
    focus_spans: list[FocusSpanIn] = Field(default_factory=list)
    pages: list[PageIn] = Field(default_factory=list)


class SyncBatchResponse(BaseModel):
    synced_visit_ids: list[int]
    synced_span_ids: list[int]
    synced_page_visit_ids: list[int]
    skipped_span_ids: list[int]
    skipped_page_visit_ids: list[int]


class ScreenshotUploadResponse(BaseModel):
    visit_local_id: int
    visit_id: int
    byte_size: int
    mime_type: str


class VisitBase(BaseModel):
    id: int
    client_id: str
    client_name: str
    domain: str
    url: str
    title: str
    opened_at: int
    closed_at: int | None = None
    parent_visit_id: int | None = None
    focus_ms: int
    has_screenshot: bool
    has_dom: bool


class VisitSummaryOut(VisitBase):
    has_page: bool
    snippet: str


class VisitListResponse(BaseModel):
    items: list[VisitSummaryOut]
    total: int
    domains: list[str]


class TrailRefOut(BaseModel):
    id: int
    title: str
    domain: str
    url: str
    opened_at: int
    focus_ms: int


class FocusSpanOut(BaseModel):
    id: int
    started_at: int
    ended_at: int


class VisitDetailOut(VisitBase):
    focus_spans: list[FocusSpanOut]
    description: str
    markdown: str
    content: str
    parent: TrailRefOut | None = None
    children: list[TrailRefOut]


class TrailNodeOut(BaseModel):
    id: int
    title: str
    domain: str
    url: str
    opened_at: int
    focus_ms: int
    total_focus_ms: int
    has_screenshot: bool
    children: list[TrailNodeOut]


class TimelineSpanOut(BaseModel):
    started_at: int
    ended_at: int


class TimelineVisitOut(BaseModel):
    id: int
    title: str
    domain: str
    url: str
    opened_at: int
    closed_at: int | None = None
    focus_spans: list[TimelineSpanOut]


class StatsDomainOut(BaseModel):
    domain: str
    focus_ms: int
    visit_count: int
    avg_focus_ms: int


class StatsDayOut(BaseModel):
    day: str
    focus_ms: int
    visit_count: int


class StatsHourOut(BaseModel):
    hour: int
    focus_ms: int


class StatsClientOut(BaseModel):
    id: str
    name: str
    focus_ms: int
    visit_count: int


class StatsResponse(BaseModel):
    total_focus_ms: int
    visits_count: int
    pages_count: int
    deep_reads_count: int
    avg_focus_ms: int
    top_domains: list[StatsDomainOut]
    daily_focus: list[StatsDayOut]
    hourly_focus: list[StatsHourOut]
    clients: list[StatsClientOut]


class StorageStatsOut(BaseModel):
    visits_count: int
    pages_count: int
    screenshots_count: int
    dom_count: int
    db_bytes: int
    screenshots_bytes: int
    dom_bytes: int


class PruneDataIn(BaseModel):
    older_than_days: int | None = Field(default=None, ge=1)
    domain: str | None = None
    media_only: bool = True


class PruneDataOut(BaseModel):
    deleted_visits: int
    deleted_screenshots: int
    deleted_doms: int

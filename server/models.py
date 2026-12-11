from pydantic import BaseModel, Field


class PasswordIn(BaseModel):
    password: str = Field(min_length=8)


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

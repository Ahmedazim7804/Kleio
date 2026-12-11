FROM node:22-slim AS web
WORKDIR /web
RUN npm install -g pnpm@12.26.0
COPY web/package.json web/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/ ./
RUN pnpm build

FROM ghcr.io/astral-sh/uv:python3.11-bookworm-slim AS deps
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy uv sync --frozen --no-dev --no-install-project

FROM python:3.11-slim-bookworm
WORKDIR /app
COPY --from=deps /app/.venv .venv
COPY server/ server/
COPY --from=web /web/dist web/dist

RUN useradd --uid 1000 --create-home kleio && mkdir data && chown kleio data
USER kleio
VOLUME /app/data

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health')"]
CMD [".venv/bin/python", "-m", "uvicorn", "server.app:app", "--host", "0.0.0.0", "--port", "8000"]

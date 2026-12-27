FROM node:24-slim AS node

FROM python:3.12-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium-headless-shell \
    curl \
    ffmpeg \
    poppler-utils \
    tini \
    && rm -rf /var/lib/apt/lists/*

# Print styles: Node runs the print engine, which drives Chromium.
COPY --from=node /usr/local/bin/node /usr/local/bin/node

RUN pip install --no-cache-dir uv==0.9.26

COPY pyproject.toml uv.lock* ./
RUN uv sync --frozen --no-dev 2>/dev/null || uv sync --no-dev

COPY . .
ARG CACHE_BUST=1
COPY docker/start.sh /start.sh

RUN useradd --create-home --shell /usr/sbin/nologin appuser \
    && mkdir -p /data/media /data/backups \
    && chown -R appuser:appuser /app /data \
    && useradd --system --no-create-home --shell /usr/sbin/nologin printer \
    && chmod +x /start.sh

# Containers do not allow Chromium's own sandbox, so it runs as `printer`, which cannot read /data.
ENV PRINT_CHROME=/usr/bin/chromium-headless-shell \
    PRINT_CHROME_FLAGS="--no-sandbox --disable-dev-shm-usage" \
    PRINT_USER=printer

EXPOSE 8000

# tini clears up finished browser processes, which would otherwise pile up.
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["/start.sh"]

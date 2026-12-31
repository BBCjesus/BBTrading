# syntax=docker/dockerfile:1
FROM node:24.14.1-bookworm-slim AS node

FROM node AS frontend
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
COPY backend/src/ /build/backend/src/
COPY docs/PUBLIC_USER_GUIDE.md /build/docs/PUBLIC_USER_GUIDE.md
COPY LICENSE LICENSE-PUBLIC.md LICENSE-BBLIFE.txt THIRD_PARTY_NOTICES.md /build/
RUN npm run build

FROM node AS backend
WORKDIR /build/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM python:3.12.15-slim-bookworm AS core
RUN test "$(dpkg --print-architecture)" = amd64 \
    && apt-get update && apt-get install -y --no-install-recommends ca-certificates bash git libatomic1 libstdc++6 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/LICENSE /usr/local/share/doc/node/LICENSE
COPY --from=node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -s /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -s /usr/local/lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
    && python -m venv /opt/python
COPY docker/requirements-linux-x64.lock.txt /opt/requirements-linux-x64.lock.txt
RUN --mount=type=cache,id=bbtrading-pip,target=/root/.cache/pip /opt/python/bin/pip install -r /opt/requirements-linux-x64.lock.txt \
    && /opt/python/bin/pip install --no-deps --force-reinstall mini-racer==0.14.1 \
    && /opt/python/bin/pip check \
    && /opt/python/bin/python -c "import requests,pandas,akshare,baostock,mootdx,numpy; from py_mini_racer import MiniRacer; assert MiniRacer().eval('1+1') == 2"
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./backend/
COPY backend/src/ ./backend/src/
COPY --from=backend /build/backend/node_modules ./backend/node_modules
COPY --from=frontend /build/frontend/dist ./frontend/dist
COPY frontend/remote-access.ts ./frontend/remote-access.ts
COPY scripts/check-node.mjs ./scripts/check-node.mjs
COPY scripts/local/ ./scripts/local/
COPY research/ ./research/
COPY calc/ ./calc/
COPY backtest/ ./backtest/
COPY datasources/ ./datasources/
COPY providers/ ./providers/
COPY knowledge/ ./knowledge/
COPY assets/ ./assets/
COPY bbtrading.config.json LICENSE LICENSE-PUBLIC.md LICENSE-BBLIFE.txt THIRD_PARTY_NOTICES.md ./
COPY docker/README-runtime.md ./RUNTIME-NOTICES.md
RUN groupadd --gid 1000 bbtrading && useradd --uid 1000 --gid 1000 --no-create-home bbtrading \
    && mkdir -p /state/data /state/config /state/agents \
    && chown -R 1000:1000 /state \
    && node scripts/check-node.mjs
ENV BBTRADING_STATE_ROOT=/state PYTHONDONTWRITEBYTECODE=1 PYTHONIOENCODING=utf-8 TZ=Asia/Shanghai
EXPOSE 8080
USER 1000:1000
ENTRYPOINT ["node", "backend/src/container.ts"]
CMD ["serve"]

# Optional CLI target: installations happen only at explicit image-build time.
# These are candidate versions, not a claim of Linux login/model verification.
FROM core AS subscriptions
USER root
ARG CODEX_VERSION=0.180.0
ARG CLAUDE_VERSION=2.1.318
ARG CODEBUDDY_VERSION=2.161.0
RUN npm install --global --no-audit --no-fund \
    "@openai/codex@${CODEX_VERSION}" \
    "@anthropic-ai/claude-code@${CLAUDE_VERSION}" \
    "@tencent-ai/codebuddy-code@${CODEBUDDY_VERSION}"
USER 1000:1000

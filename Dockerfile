FROM node:24.14.1-bookworm-slim@sha256:b506e7321f176aae77317f99d67a24b272c1f09f1d10f1761f2773447d8da26c AS node
FROM python:3.12.15-slim-bookworm@sha256:6a0e06f5ba0b373d051aabd3fffb9b873f27f9a2a3a14bcbe37dee6f0e3bbc70 AS application
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONIOENCODING=utf-8 PYTHONUNBUFFERED=1 TZ=Asia/Shanghai
WORKDIR /app
COPY backend/package.json backend/package-lock.json backend/
COPY frontend/package.json frontend/package-lock.json frontend/
RUN npm ci --prefix backend --ignore-scripts --no-audit --no-fund && npm ci --prefix frontend --ignore-scripts --no-audit --no-fund
COPY deploy/requirements-linux.txt deploy/requirements-linux.txt
COPY deploy/python-constraints.txt deploy/python-constraints.txt
RUN python -m pip install --no-cache-dir -c deploy/python-constraints.txt -r deploy/requirements-linux.txt
COPY --chown=1000:1000 . .
RUN node scripts/check-node.mjs && npm run typecheck --prefix backend && npm run build --prefix frontend
RUN groupadd --gid 1000 bbtrading && useradd --uid 1000 --gid 1000 --create-home bbtrading
ENV HOME=/instance/runtime-home
USER 1000:1000
RUN node --check deploy/start.mjs && node --check deploy/healthcheck.mjs
EXPOSE 5931
HEALTHCHECK --interval=30s --timeout=8s --start-period=45s --retries=3 CMD ["node", "deploy/healthcheck.mjs"]
CMD ["node", "deploy/start.mjs"]

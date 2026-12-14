# AIDMP API (Express + Prisma). Build context: repository root.
FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates curl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install dependencies (workspace manifests first for layer caching; prisma schema is needed by postinstall)
COPY package.json package-lock.json ./
COPY shared/package.json shared/package.json
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY prisma prisma
RUN npm ci --no-audit --no-fund --workspace backend --include-workspace-root

COPY shared shared
COPY backend backend
COPY docker/api-entrypoint.sh /usr/local/bin/api-entrypoint.sh
# strip CRLF in case the repo was checked out on Windows
RUN sed -i 's/\r$//' /usr/local/bin/api-entrypoint.sh && chmod +x /usr/local/bin/api-entrypoint.sh && mkdir -p /app/workspaces

ENV NODE_ENV=production \
    PORT=4000 \
    WORKSPACES_DIR=/app/workspaces

EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD curl -fsS http://localhost:4000/api/health || exit 1

ENTRYPOINT ["api-entrypoint.sh"]

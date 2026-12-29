# syntax=docker/dockerfile:1.7

# ---- Stage 1: Build Frontend & Backend ----
FROM node:22-bookworm-slim AS builder
WORKDIR /src

COPY package.json package-lock.json tsconfig.base.json ./
COPY server/package.json server/tsconfig.json ./server/
COPY web/package.json web/tsconfig.json web/vite.config.ts web/index.html ./web/

RUN npm ci --no-audit --no-fund

COPY server/src ./server/src
COPY web/src ./web/src

RUN npm run typecheck && npm run build && npm test

# ---- Stage 2: Production Runtime ----
FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production \
    PORT=3621 \
    HOST=0.0.0.0 \
    CONFIG_DIR=/config \
    TZ=UTC \
    PUID=99 \
    PGID=100 \
    NOVNC_ENABLED=false \
    NOVNC_PORT=3721 \
    DISPLAY=:99

# Install timezone data, gosu (PUID/PGID drop), curl (healthcheck),
# optional lightweight noVNC desktop stack (Xvfb + x11vnc + fluxbox + novnc + websockify + chromium),
# and xclip + xdotool for bidirectional copy/paste bar & URL quick-navigation
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates \
      curl \
      gosu \
      tini \
      tzdata \
      xvfb \
      x11vnc \
      fluxbox \
      novnc \
      websockify \
      chromium \
      chromium-sandbox \
      xclip \
      xdotool \
    && if [ -f /usr/lib/chromium/chrome-sandbox ]; then chmod 4755 /usr/lib/chromium/chrome-sandbox; fi \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json ./server/
COPY web/package.json ./web/
RUN npm ci --omit=dev --workspace=server --no-audit --no-fund && npm cache clean --force

COPY --from=builder /src/server/dist ./server/dist
COPY --from=builder /src/web/dist ./web/dist
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh

RUN chmod +x /usr/local/bin/entrypoint.sh \
    && sed -i 's/\r$//' /usr/local/bin/entrypoint.sh \
    && mkdir -p /config/sessions /config/cache/images

VOLUME ["/config"]
EXPOSE 3621 3721

HEALTHCHECK --interval=30s --timeout=10s --start-period=25s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT}/api/health" || exit 1

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/entrypoint.sh"]

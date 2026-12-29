#!/usr/bin/env bash
set -euo pipefail

PUID="${PUID:-99}"
PGID="${PGID:-100}"
CONFIG_DIR="${CONFIG_DIR:-/config}"
PORT="${PORT:-3621}"
NOVNC_ENABLED="${NOVNC_ENABLED:-false}"
NOVNC_PORT="${NOVNC_PORT:-3721}"

# Create/adjust claimora group & user to match Unraid PUID/PGID (default 99:100 nobody:users)
if ! getent group "${PGID}" >/dev/null 2>&1; then
  groupadd -g "${PGID}" claimora
fi
GROUP_NAME="$(getent group "${PGID}" | cut -d: -f1)"

if ! getent passwd "${PUID}" >/dev/null 2>&1; then
  useradd -u "${PUID}" -g "${PGID}" -d "${CONFIG_DIR}" -s /bin/bash -M claimora
fi
USER_NAME="$(getent passwd "${PUID}" | cut -d: -f1)"

# Ensure persistent directory hierarchy
mkdir -p "${CONFIG_DIR}" "${CONFIG_DIR}/sessions" "${CONFIG_DIR}/sessions/interactive" "${CONFIG_DIR}/cache/images"
chown -R "${PUID}:${PGID}" "${CONFIG_DIR}"

# Configure timezone if present
if [[ -n "${TZ:-}" && -f "/usr/share/zoneinfo/${TZ}" ]]; then
  ln -snf "/usr/share/zoneinfo/${TZ}" /etc/localtime
  echo "${TZ}" > /etc/timezone
fi

# Clean stale Chromium singleton locks from previous restarts
rm -f "${CONFIG_DIR}/sessions/interactive/SingletonLock" \
      "${CONFIG_DIR}/sessions/interactive/SingletonSocket" \
      "${CONFIG_DIR}/sessions/interactive/SingletonCookie" 2>/dev/null || true

# Optional embedded noVNC interactive browser desktop for Epic/Steam fallback login
if [[ "${NOVNC_ENABLED}" == "true" ]]; then
  echo "[claimora] Starting optional noVNC desktop stack on port ${NOVNC_PORT}..."
  export DISPLAY=:99
  export HOME="${CONFIG_DIR}"
  gosu "${USER_NAME}:${GROUP_NAME}" Xvfb :99 -screen 0 1280x800x24 -ac &
  sleep 1
  gosu "${USER_NAME}:${GROUP_NAME}" fluxbox &
  gosu "${USER_NAME}:${GROUP_NAME}" x11vnc -display :99 -nopw -forever -shared -rfbport 5900 -listen 127.0.0.1 &
  gosu "${USER_NAME}:${GROUP_NAME}" websockify --web=/usr/share/novnc "${NOVNC_PORT}" 127.0.0.1:5900 &
  # Run Chromium sandboxed as non-root (NO --no-sandbox flag!)
  # Expose CDP strictly on loopback 127.0.0.1:9222 so Claimora can save signed-in sessions with one click.
  gosu "${USER_NAME}:${GROUP_NAME}" chromium \
    --disable-dev-shm-usage \
    --no-first-run \
    --no-default-browser-check \
    --start-maximized \
    --disable-infobars \
    --remote-debugging-address=127.0.0.1 \
    --remote-debugging-port=9222 \
    --user-data-dir="${CONFIG_DIR}/sessions/interactive" \
    "https://store.epicgames.com/en-US/login" &
fi

echo "[claimora] Launching Claimora as ${PUID}:${PGID} (CONFIG_DIR=${CONFIG_DIR}, PORT=${PORT}, TZ=${TZ:-UTC})"
exec gosu "${USER_NAME}:${GROUP_NAME}" node --no-warnings=ExperimentalWarning /app/server/dist/index.js

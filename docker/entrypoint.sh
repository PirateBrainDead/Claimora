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

# Ensure persistent directory hierarchy; only chown recursively when /config root mismatches,
# and fix any newly created subfolders if /config already existed with the right owner
mkdir -p "${CONFIG_DIR}" "${CONFIG_DIR}/sessions" "${CONFIG_DIR}/sessions/interactive" "${CONFIG_DIR}/cache" "${CONFIG_DIR}/cache/images"
CURRENT_OWNER="$(stat -c '%u:%g' "${CONFIG_DIR}" 2>/dev/null || echo '')"
if [[ "${CURRENT_OWNER}" != "${PUID}:${PGID}" ]]; then
  chown -R "${PUID}:${PGID}" "${CONFIG_DIR}"
else
  for dir in "${CONFIG_DIR}/sessions" "${CONFIG_DIR}/sessions/interactive" "${CONFIG_DIR}/cache" "${CONFIG_DIR}/cache/images"; do
    DIR_OWNER="$(stat -c '%u:%g' "${dir}" 2>/dev/null || echo '')"
    if [[ "${DIR_OWNER}" != "${PUID}:${PGID}" ]]; then
      chown "${PUID}:${PGID}" "${dir}"
    fi
  done
fi

# Configure timezone if present
if [[ -n "${TZ:-}" && -f "/usr/share/zoneinfo/${TZ}" ]]; then
  ln -snf "/usr/share/zoneinfo/${TZ}" /etc/localtime
  echo "${TZ}" > /etc/timezone
fi

# Clean stale Chromium singleton locks from previous restarts
rm -f "${CONFIG_DIR}/sessions/interactive/SingletonLock" \
      "${CONFIG_DIR}/sessions/interactive/SingletonSocket" \
      "${CONFIG_DIR}/sessions/interactive/SingletonCookie" 2>/dev/null || true

# Helper script to (re)launch sandboxed Chromium cleanly with PER-ACCOUNT profile isolation (NO --no-sandbox!)
cat >/usr/local/bin/claimora-launch-browser <<EOF
#!/usr/bin/env bash
export DISPLAY=:99
export HOME="${CONFIG_DIR}"
export XDG_CONFIG_HOME="${CONFIG_DIR}/.config"
export XDG_CACHE_HOME="${CONFIG_DIR}/.cache"
TARGET_URL="\${1:-https://store.epicgames.com/en-US/login}"
PROFILE_DIR="\${2:-${CONFIG_DIR}/sessions/interactive}"
mkdir -p "\${XDG_CONFIG_HOME}" "\${XDG_CACHE_HOME}" "\${PROFILE_DIR}"
# Gracefully close existing Chromium so profile locks release cleanly
pkill -TERM -x chromium 2>/dev/null || true
for i in \$(seq 1 10); do
  pgrep -x chromium >/dev/null 2>&1 || break
  sleep 0.25
done
pkill -KILL -x chromium 2>/dev/null || true
rm -f "\${PROFILE_DIR}/SingletonLock" \
      "\${PROFILE_DIR}/SingletonSocket" \
      "\${PROFILE_DIR}/SingletonCookie" 2>/dev/null || true
echo "[claimora-browser] Launching sandboxed Chromium -> \${TARGET_URL} (profile: \${PROFILE_DIR})" > /tmp/chromium.log
nohup chromium \
  --disable-dev-shm-usage \
  --no-first-run \
  --no-default-browser-check \
  --start-maximized \
  --window-position=0,0 \
  --window-size=1280,760 \
  --disable-infobars \
  --remote-debugging-address=127.0.0.1 \
  --remote-debugging-port=9222 \
  --user-data-dir="\${PROFILE_DIR}" \
  "\${TARGET_URL}" >> /tmp/chromium.log 2>&1 &
EOF
chmod +x /usr/local/bin/claimora-launch-browser
chown "${PUID}:${PGID}" /usr/local/bin/claimora-launch-browser

# Optional embedded noVNC interactive browser desktop for Epic/Steam fallback login
if [[ "${NOVNC_ENABLED}" == "true" ]]; then
  echo "[claimora] Starting optional noVNC desktop stack on port ${NOVNC_PORT}..."
  export DISPLAY=:99
  export HOME="${CONFIG_DIR}"
  rm -f /tmp/.X99-lock /tmp/.X11-unix/X99 2>/dev/null || true
  touch /tmp/chromium.log
  chown "${PUID}:${PGID}" /tmp/chromium.log

  gosu "${USER_NAME}:${GROUP_NAME}" Xvfb :99 -screen 0 1280x800x24 -ac &
  for i in $(seq 1 20); do
    [[ -S /tmp/.X11-unix/X99 ]] && break
    sleep 0.25
  done

  # Keep Fluxbox locked to 1 workspace so Chromium never hides on Workspace 3/4
  mkdir -p "${CONFIG_DIR}/.fluxbox"
  cat >"${CONFIG_DIR}/.fluxbox/init" <<FBEOF
session.screen0.workspaces: 1
session.screen0.workspaceNames: Claimora,
session.screen0.toolbar.visible: true
session.screen0.toolbar.placement: BottomCenter
FBEOF
  chown -R "${PUID}:${PGID}" "${CONFIG_DIR}/.fluxbox"

  gosu "${USER_NAME}:${GROUP_NAME}" fluxbox &
  sleep 0.5
  gosu "${USER_NAME}:${GROUP_NAME}" x11vnc -display :99 -nopw -forever -shared -rfbport 5900 -listen 127.0.0.1 &
  gosu "${USER_NAME}:${GROUP_NAME}" websockify --web=/usr/share/novnc "${NOVNC_PORT}" 127.0.0.1:5900 &
  gosu "${USER_NAME}:${GROUP_NAME}" /usr/local/bin/claimora-launch-browser "https://store.epicgames.com/en-US/login" &
fi

echo "[claimora] Launching Claimora as ${PUID}:${PGID} (CONFIG_DIR=${CONFIG_DIR}, PORT=${PORT}, TZ=${TZ:-UTC})"
exec gosu "${USER_NAME}:${GROUP_NAME}" node --no-warnings=ExperimentalWarning /app/server/dist/index.js

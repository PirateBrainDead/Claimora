# Claimora

**Claimora** is a self-hosted Docker application for **Unraid** that discovers free games and DLC across 12 storefronts and community aggregators, manages multiple **Epic Games** and **Steam** accounts with encrypted session storage and isolated browser profiles, runs idempotent scheduled claim jobs, and displays each account's owned library alphabetically with cached cover art inside an **Editorial Obsidian** dark-first web interface.

> **Attribution:** Free game and giveaway discovery includes data from [GamerPower.com](https://www.gamerpower.com/) (free, no-authentication JSON API, credited per their terms).

## Key Features

- **Editorial Obsidian Game Vault UI**
  - Floating glass top navigation bar (`Overview`, `Discover`, `Library`, `Accounts`, `Activity`, `Remote`) with a `Ctrl+K` / `Cmd+K` **Command Palette** and URL hash routing.
  - **5 live curated themes** (**Obsidian**, **Midnight Slate**, **OLED Pure Black**, **Carbon Warm**, and **Daylight** light mode) with zero-flash `localStorage` persistence, **7 accent presets + custom hex picker**, Ambient Artwork Glow toggle, Reduced Glass mode, and Grid Card Density (`Comfortable` / `Compact`).
  - Cinematic featured hero banner, sticky filter toolbars, live SSE terminal log viewer, expandable job accordions, React ErrorBoundary, and smoked-glass confirmation dialogs.
- **Multi-Account Support (Split by Storefront)**
  - **Accounts** and **Library** are cleanly split side-by-side into **Epic Games** and **Steam** columns.
  - Every account gets its own isolated Chromium profile directory under `/config/sessions/<provider>/<accountId>/browser`, so switching accounts never bleeds cookies or logins.
  - New accounts start in **dry-run mode** by default.
- **Epic Games & Steam Providers**
  - **Epic Games Store**: OAuth Authorization Code flow (paste raw `authorizationCode` or the full JSON output) with silent refresh-token renewal, live `freeGamesPromotions` feed, bulk Catalog metadata & cover art resolution (`DieselGameBox` / `OfferImageWide`), one-click **Save Signed-In Session** via loopback CDP, and best-effort browser claiming (stops cleanly on CAPTCHAs without bypassing).
  - **Steam**: Native CM client protocol via `steam-user` (SteamKit equivalent), Steam Guard email/TOTP challenges, encrypted refresh-token persistence/import, best-effort `requestFreeLicense` claiming (verifies granted package/app IDs), and owned-apps sync.
- **Sandboxed Remote Browser (noVNC Fallback)**
  - Runs Debian `chromium` + `chromium-sandbox` (`chmod 4755`) as non-root (`PUID:PGID`) with **no `--no-sandbox` flag**.
  - Fluxbox locked to a single workspace (`Claimora`).
  - Bidirectional **Copy / Paste Clipboard Bar** (detached `xclip` + `xdotool`) with **Type into Browser**, **Copy from Browser**, and password masking toggle.
  - **Quick Go** shortcuts (`Epic Login`, `Open Epic Auth Code`, `Steam Login`), optional **Auto-Fill & Sign In** using encrypted credentials, live crash diagnostics, **Relaunch Browser**, and automatic profile switching when changing the account dropdown.
  - Serialized by an internal browser mutex so background claims and interactive logins never kill each other.
- **Encrypted Credential Vault & Hardening**
  - OAuth tokens, Steam refresh tokens, and optional auto-fill credentials are sealed at rest with **AES-256-GCM** using per-account **HKDF-SHA256** derived keys (`account:<id>` and `creds:<id>`). Plaintext passwords are never stored or logged.
  - Dedicated `account_credentials` table with `ON DELETE CASCADE` (no per-poll decryption).
  - Same-origin CORS by default (`CLAIMORA_CORS_ORIGIN` opt-in) and optional HTTP Basic Auth (`CLAIMORA_ADMIN_PASSWORD` + `CLAIMORA_ADMIN_USER`; `/api/health` stays open for Docker healthchecks).
  - Strict Zod validation on `PUT /api/settings`, prototype-pollution guards in `deepMerge`, and `http://`/`https://` allowlisting on browser navigation.
  - **SSRF-hardened image cache proxy** (`/config/cache/images`): DNS resolution rejects loopback, private LAN, link-local, CGNAT/Tailscale (`100.64.0.0/10`), and IPv4-mapped IPv6 targets; validates every manual redirect hop (max 3); enforces a streaming 8 MB cap; and prunes cached files older than 30 days automatically.
- **Idempotent Claim Engine & Scheduler**
  - Per-account locks, global + per-provider concurrency semaphores, sliding-window rate limits, exponential backoff, randomized pacing delay, orphaned `'running'` job recovery on startup, and post-claim library refresh.
  - Separate full-game, DLC, beta, and loot toggles globally, per provider (**Epic** / **Steam**), and per account.
  - Run on container start (with delay), daily `HH:MM` in configured timezone (`TZ` default with Settings override), custom cron expression, per-account override, or manual **Run Now** (all / provider / account).
- **12-Source Free Game Discovery & 4-Tier Deduplication**
  - Direct & storefront watchers: Epic Games Store, Steam, IndieGala, PlayStation Store, Xbox Store, Fanatical, Humble Bundle, Lenovo Gaming, Ubisoft Store, and optional **SteamDB** (disabled by default).
  - Community aggregators: [GamerPower](https://www.gamerpower.com/) (shared 30s in-memory cached fetch across GamerPower-backed adapters) and r/FreeGameFindings (JSON + Atom RSS fallback).
  - 4-tier matching: exact store ID → exact normalized title+platform → strict DLC base+name → conservative fuzzy match queued for manual review.
  - Canonical cards display the primary authoritative claim link plus interactive `+` pills revealing every alternate source and URL. Stale open-ended offers unseen for >48h are automatically marked expired.
- **Owned Games Library**
  - Split **Epic Games / Steam** account overview + deduplicated **All Unique Games** mode.
  - Default A–Z alphabetical sort, **A–Z jump bar**, grid/list toggle, search, store/content-type filters, lazy-loaded cached cover art with typographic fallback tiles, and manual **Refresh Library**.

## Default Ports

| Service | Port | Notes |
| --- | --- | --- |
| Claimora WebUI & API | `3621` | `http://<UNRAID-IP>:3621` |
| noVNC Remote Browser | `3721` | Only active when `NOVNC_ENABLED=true` |

## Unraid Installation

### Option 1: Unraid User Template (Recommended)

Prebuilt images are published automatically by GitHub Actions to `ghcr.io/piratebraindead/claimora:latest`.

> **Note:** If you keep the repository private, either set the GHCR package visibility to **Public** (GitHub → Repo → **Packages** → `claimora` → **Package settings** → Change visibility) or run `docker login ghcr.io` once on Unraid.

1. Download the template in the Unraid Web Terminal:
   ```bash
   mkdir -p /boot/config/plugins/dockerMan/templates-user
   curl -fsSL https://raw.githubusercontent.com/PirateBrainDead/Claimora/main/unraid/claimora.xml \
     -o /boot/config/plugins/dockerMan/templates-user/my-claimora.xml
   ```
2. Go to **Docker** → **Add Container** → choose **Claimora** under **User Templates**.
3. Verify the defaults:
   - **WebUI Port**: `3621`
   - **noVNC Port**: `3721` (only needed if `NOVNC_ENABLED=true`)
   - **Config Path**: `/mnt/user/appdata/claimora` → `/config`
   - **PUID / PGID**: `99` / `100`
   - **TZ**: your IANA timezone (e.g. `America/New_York`, `Europe/Dublin`)
   - **Extra Parameters**: `--restart=unless-stopped --shm-size=1g --security-opt seccomp=unconfined` *(required for sandboxed Chromium without `--no-sandbox`)*
4. Click **Apply** and open `http://<UNRAID-IP>:3621`.

### Option 2: Docker Compose

```bash
git clone https://github.com/PirateBrainDead/Claimora.git /mnt/user/appdata/claimora-src
cd /mnt/user/appdata/claimora-src
docker compose up -d
```

## Updating on Unraid

1. *(Only needed when template variables change)* Re-run the `curl` command from Step 1 above.
2. In Unraid **Docker**, click **Force Update** on **Claimora** (or **Check for Updates → Update**).
3. Hard-refresh your browser (`Ctrl+Shift+R`). All data under `/mnt/user/appdata/claimora` is preserved across updates.

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3621` | WebUI & API port |
| `HOST` | `0.0.0.0` | Bind address |
| `CONFIG_DIR` | `/config` | Persistent data directory (`claimora.db`, `master.key`, `sessions/`, `cache/images/`) |
| `PUID` / `PGID` | `99` / `100` | Unraid file ownership (`nobody:users`) |
| `TZ` | `UTC` | Default schedule timezone |
| `NOVNC_ENABLED` | `false` | Enable embedded Xvfb + Fluxbox + x11vnc + noVNC + sandboxed Chromium |
| `NOVNC_PORT` | `3721` | noVNC WebSocket/HTML port |
| `NOVNC_PUBLIC_URL` | *(empty)* | Optional reverse-proxy URL for noVNC |
| `CLAIMORA_SECRET_KEY` | *(auto)* | Optional 64-hex master key override (otherwise auto-generated at `/config/master.key` `0600`) |
| `CLAIMORA_ADMIN_USER` | `admin` | Username when `CLAIMORA_ADMIN_PASSWORD` is enabled |
| `CLAIMORA_ADMIN_PASSWORD` | *(empty)* | Optional password to enable HTTP Basic Auth on WebUI & API (`/api/health` remains open) |
| `CLAIMORA_CORS_ORIGIN` | *(empty)* | Optional comma-separated allowed CORS origins (same-origin by default) |
| `CLAIMORA_ENABLE_MOCK_PROVIDER` | `false` | Enable sandbox mock provider for testing without live accounts |

## Security Notes for Unraid

- **Protect noVNC:** When `NOVNC_ENABLED=true`, port `3721` serves the live browser desktop without a VNC password. Keep it strictly on your trusted LAN/VPN and **do not** port-forward `3721` to the public internet.
- **Optional WebUI Auth:** Set `CLAIMORA_ADMIN_PASSWORD` if accessing Claimora across a shared network or reverse proxy.
- **Master Key Separation:** For extra at-rest protection, pass `CLAIMORA_SECRET_KEY` via your container template instead of keeping `master.key` alongside `claimora.db` inside `/config`.
- **PID 1 & Signal Handling:** The container uses `tini` as PID 1 to reap child processes cleanly and forward shutdown signals.

## Local Development

```bash
npm install
npm run typecheck
npm run build
npm test
npm start
```

Set `CLAIMORA_ENABLE_MOCK_PROVIDER=true` to test scheduling, dry-run mode, DLC toggles, and idempotency safely without live store accounts.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Vault cryptography, claim engine lifecycle, deduplication tiers, and image proxy design.

## Legal & Safety Boundaries

- Claimora is built strictly for your own personal accounts.
- It does not facilitate credential sharing, account selling, or bypassing Steam Guard, CAPTCHAs, region locks, or store protections.
- Steam free-package claiming (`requestFreeLicense`) is best-effort and may change if Valve updates its client protocol.
- Epic Games web checkout protections are respected; when a CAPTCHA or interactive confirmation frame appears, Claimora stops cleanly and prompts you to finish inside **Remote Browser**.

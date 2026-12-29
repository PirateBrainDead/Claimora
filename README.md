# Claimora

**Claimora** is a self-hosted Docker application for **Unraid** that discovers free games and DLC across storefronts and community aggregators, manages multiple **Epic Games** and **Steam** accounts with encrypted session storage, runs idempotent scheduled claim jobs, and displays each account's owned library alphabetically with cached cover art.

> **Attribution:** Free game and giveaway discovery includes data from [GamerPower.com](https://www.gamerpower.com/) (free, no-authentication JSON API, credited per their terms).

## Key Features

- **Multi-Account Support**: Link multiple Epic Games and Steam accounts with isolated per-account session directories under `/config/sessions/`.
- **Encrypted Credential Vault**: Secrets and refresh tokens are sealed at rest with **AES-256-GCM** using per-account **HKDF-SHA256** derived keys. Plaintext passwords are never stored.
- **Epic Games & Steam Providers**:
  - **Epic**: Official OAuth device authorization and silent refresh-token renewal, live `freeGamesPromotions` feed, library sync, and optional noVNC fallback for interactive checkout/CAPTCHA.
  - **Steam**: Native CM client protocol via `steam-user` (SteamKit equivalent), Steam Guard email/TOTP challenge prompts, encrypted refresh token storage, best-effort `requestFreeLicense` claiming, and owned-apps sync.
- **Idempotent Claim Engine**:
  - Per-account job locks so duplicate runs never collide.
  - Global + per-provider concurrency semaphores and rate limiting.
  - Exponential backoff for transient failures + randomized delay between claims.
  - Dry-run mode enabled **by default** for every newly added account.
  - Separate full-game, DLC, beta, and loot toggles globally, per provider (Epic/Steam), and per account.
- **12-Source Free Game Discovery & Deduplication**:
  - Direct & Storefront Watchers: Epic Games Store, Steam, IndieGala, PlayStation Store, Xbox Store, Fanatical, Humble Bundle, Lenovo Gaming, Ubisoft Store, and optional **SteamDB** (disabled by default).
  - Community Aggregators: [GamerPower](https://www.gamerpower.com/) and r/FreeGameFindings.
  - 4-tier cross-source deduplication (exact store ID → exact normalized title+platform → strict DLC base+name → conservative fuzzy match flagged for manual review).
  - Canonical cards display the primary claim URL plus interactive `+` pills revealing every other source and alternate URL.
- **Owned Games Library**: Alphabetical A–Z default sort, grid/list toggle, search, store/content-type filters, "All Accounts" filter chips, lazy-loaded cached cover art proxy with deterministic fallback tiles, and manual **Refresh Library**.
- **Unraid-Ready**: Runs as a single container, persists all state under `/config`, respects `PUID`/`PGID` and `TZ`, ships with a Docker healthcheck and an Unraid Community Applications template (`unraid/claimora.xml`).

## Quick Start (Docker Compose)

```bash
docker compose up -d --build
```

Open `http://<host>:8080`.

### Optional noVNC Browser-Auth Fallback

Set `NOVNC_ENABLED=true` and expose port `6080` to enable the embedded `Xvfb + x11vnc + noVNC + Chromium` session inside the container for interactive store logins, Steam Guard prompts, or CAPTCHA confirmation.

## Unraid Installation

### Option 1: Unraid Community Applications / User Template (Recommended)

Once GitHub Actions builds and publishes `ghcr.io/piratebraindead/claimora:latest`:

> **Note:** If you keep the repository private, either make the GHCR package public (GitHub → Repo → **Packages** → `claimora` → **Package settings** → Change visibility to Public) or log into GHCR once on Unraid via `docker login ghcr.io`.

1. On Unraid Web Terminal, download the template:
   ```bash
   mkdir -p /boot/config/plugins/dockerMan/templates-user
   curl -fsSL https://raw.githubusercontent.com/PirateBrainDead/Claimora/main/unraid/claimora.xml \
     -o /boot/config/plugins/dockerMan/templates-user/my-claimora.xml
   ```
2. In the Unraid WebUI, go to **Docker** → **Add Container** → choose **Claimora** under **User Templates**.
3. Verify settings:
   - **WebUI Port**: `8080`
   - **noVNC Port**: `6080` (only needed if `NOVNC_ENABLED=true`)
   - **Config Path**: `/mnt/user/appdata/claimora` → `/config`
   - **PUID / PGID**: `99` / `100`
   - **TZ**: your IANA timezone (e.g. `America/New_York`, `Europe/London`)
4. Click **Apply** and open `http://<UNRAID-IP>:8080`.

### Option 2: Build Directly on Unraid (Compose Manager or CLI)

```bash
git clone https://github.com/PirateBrainDead/Claimora.git /mnt/user/appdata/claimora-src
cd /mnt/user/appdata/claimora-src
docker compose up -d --build
```

## Local Development

```bash
npm install
npm run build
npm test
npm start
```

Set `CLAIMORA_ENABLE_MOCK_PROVIDER=true` when testing the scheduler, dry-run flow, DLC toggles, and idempotent claiming without connecting live accounts.

## Legal & Safety Boundaries

- Claimora is built strictly for your own personal accounts.
- It does not store plaintext passwords, share credentials, or bypass Steam Guard, CAPTCHAs, region locks, or store protections.
- Steam free-package claiming (`requestFreeLicense`) is best-effort and may change if Valve updates its protocol.
- Epic Games web checkout protections are respected; when interactive verification is required, Claimora surfaces the official claim URL and optional noVNC browser session.

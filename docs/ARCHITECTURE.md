# Claimora Architecture

## Runtime Stack
- **Backend**: Node.js 22 + TypeScript + Express + built-in `node:sqlite` (`DatabaseSync`, WAL mode, foreign keys enforced) + `croner` + `steam-user` + `zod`.
- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS v4 + Lucide Icons (served as static SPA from `/app/web/dist`).
- **Optional Browser Auth Stack**: `Xvfb` + `fluxbox` + `x11vnc` + `noVNC`/`websockify` + `chromium` toggled via `NOVNC_ENABLED=true`.

## Security & Secret Vault
- On first boot, `SecretVault` loads `CLAIMORA_SECRET_KEY` (64 hex chars or passphrase derived via `scrypt`) or generates a 32-byte random key stored at `/config/master.key` with mode `0600`.
- Each account's secret payload (OAuth refresh/access tokens or Steam refresh token) is encrypted with **AES-256-GCM** using a unique context key derived via `HKDF-SHA256(masterKey, "account:<id>")` and bound via AAD, preventing ciphertext swapping across accounts.
- Structured logs automatically redact sensitive keys (`password`, `token`, `secret`, `authorization`, `cookie`, `device_code`, `session`, `refresh`).

## Claim Engine Idempotency & Locking
1. Acquire per-account in-memory lock (`accountLocks`); duplicate triggers skip safely.
2. Acquire global semaphore and per-provider semaphore.
3. Validate session (refreshing Epic OAuth silently when near expiry).
4. Fetch currently claimable offers.
5. Check `claimed_entitlements` ledger + `owned_games` library so an offer is never redeemed twice.
6. Evaluate content filters: global AND provider AND per-account preferences (most restrictive wins), plus store exclusions, region notes, and minimum remaining time.
7. Respect dry-run mode (default `true` for newly added accounts).
8. Apply sliding-window global + per-account rate limiting, randomized pacing delay, and exponential backoff on transient failures.
9. Persist results in `claim_jobs` + `claim_results` and refresh the owned-games library.

## Cross-Source Deduplication
Matching runs in 4 strict tiers:
1. **Exact Store ID**: `epicOfferId`, `epicSlug`, `steamAppId`, `fanaticalSlug`, `indiegalaSlug`, `gamerpowerId`.
2. **Exact Normalized Title + Platform**: non-DLC offers matching stripped, normalized titles on the same platform.
3. **DLC Guardrail**: DLC offers merge only when both `baseGameTitle` and `normalizedTitle` match.
4. **Conservative Fuzzy Match**: Dice bigram similarity `>= 0.84` creates a `dedup_reviews` record for manual Merge / Keep Separate decisions instead of blindly merging.

Primary source selection ranks authoritative direct storefronts ahead of community aggregators while preserving every alternate listing in `offer_sources` for the UI's `+` pills.

## Image Cache Proxy
- `/api/images/proxy?url=...` validates `http`/`https` schemes, blocks loopback/private/link-local IPs (SSRF protection), checks `image/*` content type, caps files at 8 MB, and caches assets under `/config/cache/images` keyed by SHA-256 with a 14-day TTL.

import SteamUser from 'steam-user';
import { classifyContentType, normalizeTitle } from '../discovery/normalize.js';
import { logger } from '../logger.js';
import type { AccountService } from '../services/accountService.js';
import type { AccountRecord } from '../types.js';
import type { ClaimAttemptResult, ClaimProvider, ClaimableOffer, SessionValidationResult } from './types.js';

export interface SteamSecretSession {
  accountName: string;
  refreshToken: string;
  steamId?: string;
  displayName?: string;
  machineName?: string;
  savedAt: string;
}

export interface SteamGuardChallengeState {
  accountId: string;
  type: 'email' | 'totp' | 'confirmation';
  domain?: string;
  message: string;
  createdAt: string;
}

const STEAM_SEARCH_FREE_URL =
  'https://store.steampowered.com/search/results/?query&maxprice=free&specials=1&infinite=1&cc=us&l=en';

export async function fetchSteamFreePromotions(userAgent: string): Promise<ClaimableOffer[]> {
  const offers: ClaimableOffer[] = [];
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(STEAM_SEARCH_FREE_URL, {
      signal: controller.signal,
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Steam search specials returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as { results_html?: string };
    const html = json.results_html ?? '';

    // Parse data-ds-appid / title / href from Steam search JSON HTML snippet
    const rowRegex = /<a[^>]+href="(https:\/\/store\.steampowered\.com\/(app|sub|bundle)\/(\d+)[^"]*)"[^>]*data-ds-appid="([\d,]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    const seen = new Set<string>();
    let match: RegExpExecArray | null;
    while ((match = rowRegex.exec(html)) !== null) {
      const url = match[1].split('?')[0];
      const appId = match[4].split(',')[0];
      const block = match[5];
      if (seen.has(appId)) continue;
      seen.add(appId);

      const titleMatch = /<span class="title">([^<]+)<\/span>/i.exec(block);
      const title = titleMatch ? titleMatch[1].replace(/&amp;/g, '&').trim() : `Steam App ${appId}`;
      const is100 = /100%|-100%|Free/i.test(block);
      if (!is100) continue;

      offers.push({
        offerId: `steam:${appId}`,
        title,
        normalizedTitle: normalizeTitle(title),
        contentType: classifyContentType(title),
        store: 'Steam',
        platform: 'pc',
        claimUrl: url,
        endsAt: null,
        regionRestrictions: null,
        coverUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`,
        externalIds: { steamAppId: appId },
      });
    }
  } finally {
    clearTimeout(timeout);
  }
  return offers;
}

export class SteamProvider implements ClaimProvider {
  public readonly id = 'steam' as const;
  public readonly displayName = 'Steam';

  private readonly activeClients = new Map<string, SteamUser>();
  private readonly pendingChallenges = new Map<string, { state: SteamGuardChallengeState; respond: (code: string) => void }>();

  constructor(
    private readonly accounts: AccountService,
    private readonly userAgent: string
  ) {}

  getPendingChallenge(accountId: string): SteamGuardChallengeState | null {
    return this.pendingChallenges.get(accountId)?.state ?? null;
  }

  submitSteamGuardCode(accountId: string, code: string): boolean {
    const pending = this.pendingChallenges.get(accountId);
    if (!pending) return false;
    pending.respond(code.trim());
    this.pendingChallenges.delete(accountId);
    return true;
  }

  /**
   * Starts interactive Steam CM login using accountName + password (never persisted!)
   * and captures the issued refreshToken encrypted at rest.
   */
  async loginWithCredentials(
    accountId: string,
    accountName: string,
    password: string,
    authCode?: string
  ): Promise<{ status: 'connected' | 'steam_guard_required' | 'error'; message: string; challenge?: SteamGuardChallengeState }> {
    // Tear down existing client if any
    this.disconnect(accountId);

    const client = new SteamUser({
      enablePicsCache: false,
      autoRelogin: false,
    });
    this.activeClients.set(accountId, client);

    return new Promise((resolve) => {
      let settled = false;
      const finish = (result: { status: 'connected' | 'steam_guard_required' | 'error'; message: string; challenge?: SteamGuardChallengeState }) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      const timeout = setTimeout(() => {
        finish({ status: 'error', message: 'Steam login timed out waiting for response.' });
      }, 45_000);

      client.on('refreshToken', (token: string) => {
        const existing = this.accounts.loadSecret<SteamSecretSession>(accountId);
        const secret: SteamSecretSession = {
          accountName,
          refreshToken: token,
          steamId: client.steamID?.getSteamID64() ?? existing?.steamId,
          displayName: client.accountInfo?.name ?? existing?.displayName ?? accountName,
          machineName: 'Claimora',
          savedAt: new Date().toISOString(),
        };
        // Persist refresh token encrypted at rest; password is NEVER stored
        this.accounts.saveSecret(accountId, secret);
        logger.info('steam', `Saved encrypted Steam refresh token for "${accountName}"`, { accountId });
      });

      client.on('steamGuard', (domain: string | null, callback: (code: string) => void) => {
        if (authCode && authCode.trim().length > 0) {
          callback(authCode.trim());
          authCode = undefined;
          return;
        }
        const challenge: SteamGuardChallengeState = {
          accountId,
          type: domain ? 'email' : 'totp',
          domain: domain ?? undefined,
          message: domain
            ? `Steam Guard email code sent to address at ${domain}`
            : 'Steam Guard Mobile Authenticator code required',
          createdAt: new Date().toISOString(),
        };
        this.pendingChallenges.set(accountId, { state: challenge, respond: callback });
        this.accounts.setAuthState(accountId, 'reauth_required', challenge.message, { identity: accountName });
        clearTimeout(timeout);
        finish({ status: 'steam_guard_required', message: challenge.message, challenge });
      });

      client.on('loggedOn', () => {
        clearTimeout(timeout);
        const steamId = client.steamID?.getSteamID64();
        const displayName = client.accountInfo?.name || accountName;
        this.accounts.setAuthState(accountId, 'connected', 'Connected via Steam CM protocol', {
          identity: steamId || accountName,
          displayName,
          markLogin: true,
        });
        logger.info('steam', `Steam logged in as "${displayName}" (${steamId ?? 'unknown'})`, { accountId });
        finish({ status: 'connected', message: `Connected as ${displayName}` });
      });

      client.on('error', (err: Error & { eresult?: number }) => {
        clearTimeout(timeout);
        const message = err.message || 'Steam authentication failed';
        this.accounts.setAuthState(accountId, 'error', message);
        this.pendingChallenges.delete(accountId);
        logger.error('steam', `Steam login error: ${message}`, { accountId });
        finish({ status: 'error', message });
      });

      client.logOn({
        accountName: accountName.trim(),
        password,
        authCode: authCode?.trim() || undefined,
        machineName: 'Claimora',
      });
    });
  }

  /**
   * Imports an already-issued Steam refresh token (e.g., obtained via noVNC or Steam mobile session).
   */
  importRefreshToken(accountId: string, accountName: string, refreshToken: string): void {
    const secret: SteamSecretSession = {
      accountName: accountName.trim(),
      refreshToken: refreshToken.trim(),
      machineName: 'Claimora',
      savedAt: new Date().toISOString(),
    };
    this.accounts.saveSecret(accountId, secret);
    this.accounts.setAuthState(accountId, 'connected', 'Refresh token stored securely (encrypted)', {
      identity: accountName.trim(),
      markLogin: true,
    });
  }

  disconnect(accountId: string): void {
    const existing = this.activeClients.get(accountId);
    if (existing) {
      try {
        existing.logOff();
      } catch {
        // Ignore teardown errors
      }
      this.activeClients.delete(accountId);
    }
    this.pendingChallenges.delete(accountId);
  }

  private async ensureClient(account: AccountRecord): Promise<SteamUser | null> {
    const existing = this.activeClients.get(account.id);
    if (existing && existing.steamID) return existing;

    const secret = this.accounts.loadSecret<SteamSecretSession>(account.id);
    if (!secret?.refreshToken) return null;

    const client = new SteamUser({ enablePicsCache: false, autoRelogin: false });
    this.activeClients.set(account.id, client);

    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.activeClients.delete(account.id);
        resolve(null);
      }, 25_000);
      client.once('loggedOn', () => {
        clearTimeout(timeout);
        resolve(client);
      });
      client.on('disconnected', () => {
        if (this.activeClients.get(account.id) === client) {
          this.activeClients.delete(account.id);
        }
      });
      client.once('refreshToken', (token: string) => {
        this.accounts.saveSecret(account.id, { ...secret, refreshToken: token, savedAt: new Date().toISOString() });
      });
      client.once('error', () => {
        clearTimeout(timeout);
        if (this.activeClients.get(account.id) === client) {
          this.activeClients.delete(account.id);
        }
        resolve(null);
      });
      client.logOn({
        refreshToken: secret.refreshToken,
        machineName: secret.machineName || 'Claimora',
      });
    });
  }

  async validateSession(account: AccountRecord): Promise<SessionValidationResult> {
    const challenge = this.getPendingChallenge(account.id);
    if (challenge) {
      return { valid: false, status: 'reauth_required', message: challenge.message };
    }
    const secret = this.accounts.loadSecret<SteamSecretSession>(account.id);
    if (!secret?.refreshToken) {
      return {
        valid: false,
        status: 'reauth_required',
        message: 'No Steam refresh token saved. Authenticate with Steam Guard or noVNC.',
      };
    }
    return {
      valid: true,
      status: 'connected',
      message: 'Encrypted Steam refresh token available',
      identity: secret.steamId || secret.accountName,
      displayName: secret.displayName || secret.accountName,
    };
  }

  async fetchFreeOffers(_account: AccountRecord): Promise<ClaimableOffer[]> {
    return fetchSteamFreePromotions(this.userAgent);
  }

  async claimOffer(account: AccountRecord, offer: ClaimableOffer): Promise<ClaimAttemptResult> {
    const appIdRaw = offer.externalIds?.steamAppId || offer.offerId.replace(/^steam:/, '');
    const appId = Number(appIdRaw);
    if (!Number.isInteger(appId) || appId <= 0) {
      return {
        outcome: 'skipped',
        reason: `No valid Steam AppID found for "${offer.title}"`,
        errorCode: 'UNAVAILABLE',
      };
    }

    const client = await this.ensureClient(account);
    if (!client) {
      return {
        outcome: 'failed',
        reason: 'Could not establish Steam CM session from saved refresh token. Reconnect with Steam Guard.',
        errorCode: 'SESSION_EXPIRED',
      };
    }

    try {
      // Best-effort native Steam free-package claiming via requestFreeLicense (with deadline)
      const granted = await new Promise<{ packages: number[]; apps: number[] }>((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            reject(new Error(`Steam requestFreeLicense timed out after 30s for appId ${appId}`));
          }
        }, 30_000);
        client.requestFreeLicense([appId], (err: Error | null, grantedPackageIds?: number[], grantedAppIds?: number[]) => {
          clearTimeout(timer);
          if (settled) return;
          settled = true;
          if (err) reject(err);
          else resolve({ packages: grantedPackageIds ?? [], apps: grantedAppIds ?? [] });
        });
      });
      if (granted.packages.length === 0 && granted.apps.length === 0) {
        return {
          outcome: 'skipped',
          reason: `Steam did not grant a new license for appId ${appId} (may already be owned, region-locked, or require store checkout).`,
          errorCode: 'UNAVAILABLE',
        };
      }
      return {
        outcome: 'claimed',
        reason: `Granted Steam license for appId ${appId} (packages: ${granted.packages.join(', ') || 'none'})`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/rate|limit|429/i.test(msg)) {
        return { outcome: 'failed', reason: msg, errorCode: 'RATE_LIMITED', retryable: true };
      }
      if (/region|country/i.test(msg)) {
        return { outcome: 'skipped', reason: `Region restricted: ${msg}`, errorCode: 'REGION_RESTRICTED' };
      }
      return {
        outcome: 'failed',
        reason: `Best-effort Steam free license request failed: ${msg}`,
        errorCode: 'PROVIDER_CHANGED',
        retryable: false,
      };
    }
  }

  async fetchLibrary(account: AccountRecord) {
    const client = await this.ensureClient(account);
    if (!client) {
      throw new Error('Could not establish Steam session from saved refresh token. Reconnect with Steam Guard.');
    }

    const owned = await client.getUserOwnedApps(client.steamID!, {
      includePlayedFreeGames: true,
      includeFreeSub: false,
    });
    return (owned.apps ?? []).map((app) => ({
      externalId: String(app.appid),
      title: app.name || `Steam App ${app.appid}`,
      normalizedTitle: normalizeTitle(app.name || `Steam App ${app.appid}`),
      store: 'Steam',
      platform: 'pc',
      contentType: 'game' as const,
      coverUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${app.appid}/header.jpg`,
      storeUrl: `https://store.steampowered.com/app/${app.appid}`,
      acquiredAt: null,
      metadata: { playtimeForever: app.playtime_forever ?? 0 },
    }));
  }
}

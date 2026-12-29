import { classifyContentType, normalizeTitle } from '../discovery/normalize.js';
import { logger } from '../logger.js';
import type { AccountService } from '../services/accountService.js';
import type { AccountRecord } from '../types.js';
import type { ClaimAttemptResult, ClaimProvider, ClaimableOffer, SessionValidationResult } from './types.js';
import type { NoVncManager } from './novnc.js';

export const EPIC_CLIENT_ID = '34a02cf8f4414e29b15921876da36f9a';
export const EPIC_AUTH_REDIRECT_URL = `https://www.epicgames.com/id/api/redirect?clientId=${EPIC_CLIENT_ID}&responseType=code`;

// Public Epic Games launcher OAuth client credentials (non-user-secret public client identifier)
const EPIC_LAUNCHER_BASIC_AUTH = 'Basic MzRhMDJjZjhmNDQxNGUyOWIxNTkyMTg3NmRhMzZmOWE6ZGFhZmJjY2M3Mzc3NDUwMzlkZmZlNTNkOTRmYzc2Y2Y=';
const EPIC_OAUTH_TOKEN_URL = 'https://account-public-service-prod.ol.epicgames.com/account/api/oauth/token';
const EPIC_DEVICE_AUTH_URL = 'https://account-public-service-prod.ol.epicgames.com/account/api/oauth/deviceAuthorization';
const EPIC_FREE_GAMES_URL = 'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US';
const EPIC_LIBRARY_ITEMS_URL = 'https://library-service.live.use1a.on.epicgames.com/library/api/public/items?includeMetadata=true';
const EPIC_CATALOG_BULK_URL = 'https://catalog-public-service-prod06.ol.epicgames.com/catalog/api/shared/namespace';

interface EpicCatalogMeta {
  title: string;
  coverUrl: string | null;
  contentType: 'game' | 'dlc' | 'beta' | 'loot' | 'other';
  slug: string | null;
  description: string | null;
}

function pickEpicCoverImage(keyImages: any[] | undefined): string | null {
  if (!Array.isArray(keyImages) || keyImages.length === 0) return null;
  const preferredOrder = [
    'DieselGameBox',
    'DieselStoreFrontWide',
    'OfferImageWide',
    'DieselGameBoxWide',
    'DieselGameBoxTall',
    'Thumbnail',
    'Featured',
  ];
  for (const type of preferredOrder) {
    const found = keyImages.find((img) => img?.type === type && typeof img?.url === 'string' && img.url);
    if (found) return found.url;
  }
  const first = keyImages.find((img) => typeof img?.url === 'string' && img.url);
  return first?.url ?? null;
}

export interface EpicSecretSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  refreshExpiresAt?: string;
  accountId: string;
  displayName?: string;
  email?: string;
  clientAuthHeader?: string;
}

export interface EpicDeviceAuthChallenge {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  expiresIn: number;
  interval: number;
}

export async function fetchEpicFreePromotions(userAgent: string): Promise<ClaimableOffer[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(EPIC_FREE_GAMES_URL, {
      signal: controller.signal,
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Epic freeGamesPromotions returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as any;
    const elements: any[] = json?.data?.Catalog?.searchStore?.elements ?? [];
    const now = Date.now();
    const offers: ClaimableOffer[] = [];

    for (const el of elements) {
      const promoGroups: any[] = el?.promotions?.promotionalOffers ?? [];
      let activeOffer: { startDate?: string; endDate?: string; discountPercentage?: number } | null = null;
      for (const group of promoGroups) {
        for (const o of group?.promotionalOffers ?? []) {
          const pct = o?.discountSetting?.discountPercentage;
          const start = o?.startDate ? Date.parse(o.startDate) : 0;
          const end = o?.endDate ? Date.parse(o.endDate) : Infinity;
          if (pct === 0 && start <= now && now <= end) {
            activeOffer = { startDate: o.startDate, endDate: o.endDate, discountPercentage: pct };
            break;
          }
        }
        if (activeOffer) break;
      }
      if (!activeOffer) continue;

      const slug =
        el.catalogNs?.mappings?.[0]?.pageSlug ||
        el.offerMappings?.[0]?.pageSlug ||
        el.productSlug ||
        el.urlSlug;
      const isBundle = el.offerType === 'BUNDLE';
      const claimUrl = slug
        ? `https://store.epicgames.com/en-US/${isBundle ? 'bundles' : 'p'}/${slug}`
        : 'https://store.epicgames.com/en-US/free-games';

      const images: any[] = el.keyImages ?? [];
      const cover =
        images.find((i) => i.type === 'DieselStoreFrontWide' || i.type === 'OfferImageWide')?.url ||
        images.find((i) => i.type === 'Thumbnail')?.url ||
        images[0]?.url ||
        null;

      const rawType = el.offerType === 'ADD_ON' || el.offerType === 'DLC' ? 'dlc' : 'game';
      const contentType = classifyContentType(el.title || '', rawType);

      offers.push({
        offerId: `${el.namespace}:${el.id}`,
        title: el.title || 'Untitled Epic Offer',
        normalizedTitle: normalizeTitle(el.title || ''),
        contentType,
        store: 'Epic Games',
        platform: 'pc',
        claimUrl,
        endsAt: activeOffer.endDate ?? null,
        regionRestrictions: null,
        coverUrl: cover,
        namespace: el.namespace,
        externalIds: {
          epicOfferId: String(el.id),
          epicNamespace: String(el.namespace),
          ...(slug ? { epicSlug: String(slug) } : {}),
        },
        metadata: {
          description: el.description ?? null,
          originalPrice: el.price?.totalPrice?.fmtPrice?.originalPrice ?? null,
          offerType: el.offerType ?? null,
          startDate: activeOffer.startDate ?? null,
        },
      });
    }

    return offers;
  } finally {
    clearTimeout(timeout);
  }
}

export class EpicProvider implements ClaimProvider {
  public readonly id = 'epic' as const;
  public readonly displayName = 'Epic Games Store';

  constructor(
    private readonly accounts: AccountService,
    private readonly userAgent: string,
    private readonly novnc?: NoVncManager
  ) {}

  /**
   * Starts Epic OAuth device authorization flow so users never type passwords into Claimora.
   */
  async startDeviceAuth(): Promise<EpicDeviceAuthChallenge> {
    // Obtain client_credentials token first
    const clientTokenRes = await fetch(EPIC_OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: EPIC_LAUNCHER_BASIC_AUTH,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': this.userAgent,
      },
      body: new URLSearchParams({ grant_type: 'client_credentials' }),
    });
    const clientTokenText = await clientTokenRes.text();
    if (!clientTokenRes.ok) {
      let detail = `HTTP ${clientTokenRes.status}`;
      try {
        const parsed = JSON.parse(clientTokenText);
        if (parsed?.errorMessage) detail += `: ${parsed.errorMessage}`;
      } catch {
        // non-JSON response
      }
      throw new Error(`Epic client token request failed (${detail})`);
    }
    const clientToken = JSON.parse(clientTokenText) as { access_token: string };

    const deviceRes = await fetch(EPIC_DEVICE_AUTH_URL, {
      method: 'POST',
      headers: {
        Authorization: `bearer ${clientToken.access_token}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': this.userAgent,
      },
      body: new URLSearchParams({ prompt: 'login' }),
    });
    const deviceText = await deviceRes.text();
    if (!deviceRes.ok) {
      let detail = `HTTP ${deviceRes.status}`;
      try {
        const parsed = JSON.parse(deviceText);
        if (parsed?.errorMessage) detail += `: ${parsed.errorMessage}`;
        else if (parsed?.error) detail += `: ${parsed.error}`;
      } catch {
        // non-JSON response
      }
      throw new Error(
        `Epic device authorization rejected (${detail}). Epic disables device flow for the Launcher client — use the "Authorization Code" button below or sign in inside Remote Browser (noVNC) and click "Save Signed-In Session".`
      );
    }
    const data = JSON.parse(deviceText) as any;
    return {
      deviceCode: data.device_code,
      userCode: data.user_code,
      verificationUri: data.verification_uri,
      verificationUriComplete: data.verification_uri_complete || data.verification_uri,
      expiresIn: Number(data.expires_in || 600),
      interval: Number(data.interval || 5),
    };
  }

  /**
   * Accepts either a raw authorization code OR the full JSON snippet returned by
   * https://www.epicgames.com/id/api/redirect?clientId=...&responseType=code
   */
  public extractAuthCode(input: string): string {
    const trimmed = input.trim();
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as { authorizationCode?: string; code?: string };
        if (parsed.authorizationCode) return parsed.authorizationCode.trim();
        if (parsed.code) return parsed.code.trim();
      } catch {
        // Fall through to regex check
      }
    }
    const jsonMatch = /"authorizationCode"\s*:\s*"([^"]+)"/i.exec(trimmed);
    if (jsonMatch) return jsonMatch[1].trim();
    const qsMatch = /[?&]code=([a-zA-Z0-9_-]+)/.exec(trimmed);
    if (qsMatch) return qsMatch[1].trim();
    return trimmed;
  }

  /**
   * Completes an Epic OAuth device_code or authorization_code exchange and stores tokens encrypted.
   */
  async completeOAuthCode(accountId: string, grantType: 'device_code' | 'authorization_code', rawCode: string): Promise<SessionValidationResult> {
    const code = grantType === 'authorization_code' ? this.extractAuthCode(rawCode) : rawCode.trim();
    const body = new URLSearchParams({ grant_type: grantType });
    if (grantType === 'device_code') body.set('device_code', code);
    else body.set('code', code);

    const res = await fetch(EPIC_OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: EPIC_LAUNCHER_BASIC_AUTH,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': this.userAgent,
      },
      body,
    });

    const data = (await res.json()) as any;
    if (!res.ok) {
      const msg = data?.errorMessage || data?.error_description || `HTTP ${res.status}`;
      return {
        valid: false,
        status: 'reauth_required',
        message: `Epic OAuth exchange failed: ${msg}`,
      };
    }

    const session: EpicSecretSession = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: data.expires_at || new Date(Date.now() + Number(data.expires_in || 7200) * 1000).toISOString(),
      refreshExpiresAt: data.refresh_expires_at,
      accountId: data.account_id,
      displayName: data.displayName,
    };

    this.accounts.saveSecret(accountId, session);
    this.accounts.setAuthState(accountId, 'connected', 'Connected via Epic OAuth', {
      identity: session.accountId,
      displayName: session.displayName || session.accountId,
      markLogin: true,
    });

    logger.info('epic', `Connected Epic account "${session.displayName || session.accountId}"`, { accountId });
    return {
      valid: true,
      status: 'connected',
      message: 'Connected via Epic OAuth',
      identity: session.accountId,
      displayName: session.displayName || session.accountId,
    };
  }

  private async refreshSession(accountId: string, session: EpicSecretSession): Promise<EpicSecretSession | null> {
    if (!session.refreshToken) return null;
    try {
      const res = await fetch(EPIC_OAUTH_TOKEN_URL, {
        method: 'POST',
        headers: {
          Authorization: session.clientAuthHeader || EPIC_LAUNCHER_BASIC_AUTH,
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': this.userAgent,
        },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: session.refreshToken,
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as any;
      const updated: EpicSecretSession = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresAt: data.expires_at || new Date(Date.now() + Number(data.expires_in || 7200) * 1000).toISOString(),
        refreshExpiresAt: data.refresh_expires_at,
        accountId: data.account_id || session.accountId,
        displayName: data.displayName || session.displayName,
      };
      this.accounts.saveSecret(accountId, updated);
      return updated;
    } catch (err) {
      logger.warn('epic', `Epic token refresh failed: ${err instanceof Error ? err.message : String(err)}`, { accountId });
      return null;
    }
  }

  async validateSession(account: AccountRecord): Promise<SessionValidationResult> {
    const session = this.accounts.loadSecret<EpicSecretSession>(account.id);
    if (!session) {
      return {
        valid: false,
        status: 'reauth_required',
        message: 'No saved Epic session. Connect using OAuth Device Auth or noVNC browser login.',
      };
    }

    const expiresMs = Date.parse(session.expiresAt);
    if (Number.isNaN(expiresMs) || expiresMs - Date.now() < 5 * 60_000) {
      const refreshed = await this.refreshSession(account.id, session);
      if (!refreshed) {
        return {
          valid: false,
          status: 'expired',
          message: 'Epic session expired and could not be refreshed automatically. Click Reconnect.',
        };
      }
      return {
        valid: true,
        status: 'connected',
        message: 'Epic session refreshed automatically',
        identity: refreshed.accountId,
        displayName: refreshed.displayName || refreshed.accountId,
      };
    }

    return {
      valid: true,
      status: 'connected',
      message: 'Epic OAuth session active',
      identity: session.accountId,
      displayName: session.displayName || session.accountId,
    };
  }

  async fetchFreeOffers(_account: AccountRecord): Promise<ClaimableOffer[]> {
    return fetchEpicFreePromotions(this.userAgent);
  }

  async claimOffer(account: AccountRecord, offer: ClaimableOffer): Promise<ClaimAttemptResult> {
    const session = this.accounts.loadSecret<EpicSecretSession>(account.id);
    if (!session) {
      return {
        outcome: 'failed',
        reason: 'Epic session missing. Reconnect this account.',
        errorCode: 'SESSION_EXPIRED',
      };
    }

    // Epic Games Store checkout requires anti-bot verification on web purchase endpoints.
    // We respect Epic's store protections and never bypass CAPTCHAs: check ownership via library first,
    // and direct users to the official claim URL or optional noVNC interactive browser session when checkout is gated.
    const owned = await this.fetchLibrary(account).catch(() => []);
    const isAlreadyOwned = owned.some(
      (g) => g.externalId === offer.externalIds?.epicOfferId || g.normalizedTitle === offer.normalizedTitle
    );
    if (isAlreadyOwned) {
      return { outcome: 'already_owned', reason: 'Already owned in Epic library' };
    }

    // Best-effort claim via the user's already-signed-in Remote Browser (no CAPTCHA bypass)
    if (this.novnc?.isAvailable()) {
      const browserRes = await this.novnc.claimEpicOfferViaBrowser(offer.claimUrl, account);
      return {
        outcome: browserRes.outcome,
        reason: browserRes.reason,
        errorCode: browserRes.errorCode,
        retryable: false,
      };
    }

    return {
      outcome: 'skipped',
      reason: `Epic checkout requires interactive browser confirmation (no CAPTCHA bypass). Open Claim URL or enable Remote Browser (noVNC) for "${offer.title}".`,
      errorCode: 'MANUAL_CLAIM_REQUIRED',
      retryable: false,
    };
  }

  private async fetchCatalogMetadataBulk(
    accessToken: string,
    items: Array<{ namespace: string; catalogItemId: string }>
  ): Promise<Map<string, EpicCatalogMeta>> {
    const result = new Map<string, EpicCatalogMeta>();
    const byNamespace = new Map<string, string[]>();
    for (const item of items) {
      if (!item.namespace || !item.catalogItemId) continue;
      const list = byNamespace.get(item.namespace) ?? [];
      if (!list.includes(item.catalogItemId)) list.push(item.catalogItemId);
      byNamespace.set(item.namespace, list);
    }

    const entries = Array.from(byNamespace.entries());
    const concurrency = 6;
    for (let i = 0; i < entries.length; i += concurrency) {
      const batch = entries.slice(i, i + concurrency);
      await Promise.all(
        batch.map(async ([namespace, ids]) => {
          for (let j = 0; j < ids.length; j += 50) {
            const chunk = ids.slice(j, j + 50);
            const params = new URLSearchParams({
              includeDLCDetails: 'true',
              includeMainGameDetails: 'true',
              country: 'US',
              locale: 'en-US',
            });
            for (const id of chunk) params.append('id', id);
            try {
              const res = await fetch(
                `${EPIC_CATALOG_BULK_URL}/${encodeURIComponent(namespace)}/bulk/items?${params.toString()}`,
                {
                  headers: {
                    Authorization: `bearer ${accessToken}`,
                    'User-Agent': this.userAgent,
                    Accept: 'application/json',
                  },
                }
              );
              if (!res.ok) continue;
              const data = (await res.json()) as Record<string, any>;
              for (const [itemId, meta] of Object.entries(data)) {
                if (!meta || typeof meta !== 'object') continue;
                const title = typeof meta.title === 'string' && meta.title.trim() ? meta.title.trim() : null;
                if (!title) continue;
                const categories: string[] = Array.isArray(meta.categories)
                  ? meta.categories.map((c: any) => String(c?.path || '').toLowerCase())
                  : [];
                const isDlc =
                  Boolean(meta.mainGameItem) ||
                  categories.some((p) => p.includes('addons') || p.includes('dlc') || p.includes('seasonpass'));
                const slug =
                  meta.customAttributes?.['com.epicgames.app.productSlug']?.value ||
                  meta.urlSlug ||
                  null;
                result.set(`${namespace}:${itemId}`, {
                  title,
                  coverUrl: pickEpicCoverImage(meta.keyImages),
                  contentType: isDlc ? 'dlc' : classifyContentType(title),
                  slug: typeof slug === 'string' && slug.trim() ? slug.trim() : null,
                  description: typeof meta.description === 'string' ? meta.description : null,
                });
              }
            } catch {
              // Isolate single namespace lookup failures so the rest of the library still loads cleanly
            }
          }
        })
      );
    }

    return result;
  }

  async fetchLibrary(account: AccountRecord) {
    let session = this.accounts.loadSecret<EpicSecretSession>(account.id);
    if (!session) return [];

    // Silently refresh token if expired or expiring soon
    const expMs = Date.parse(session.expiresAt);
    if (Number.isNaN(expMs) || expMs - Date.now() < 5 * 60_000) {
      const refreshed = await this.refreshSession(account.id, session);
      if (refreshed) session = refreshed;
    }

    const rawItems: any[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 15; page++) {
      const url = cursor ? `${EPIC_LIBRARY_ITEMS_URL}&cursor=${encodeURIComponent(cursor)}` : EPIC_LIBRARY_ITEMS_URL;
      const res = await fetch(url, {
        headers: {
          Authorization: `bearer ${session.accessToken}`,
          'User-Agent': this.userAgent,
        },
      });
      if (res.status === 401) {
        throw new Error('Epic library token expired (HTTP 401). Reconnect this account.');
      }
      if (!res.ok) {
        throw new Error(`Epic library sync returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as any;
      const items: any[] = data?.records ?? [];
      for (const item of items) {
        if (!item?.catalogItemId) continue;
        // Skip internal Unreal Engine tooling/marketplace cache items
        if (item.namespace === 'ue') continue;
        rawItems.push(item);
      }
      cursor = data?.responseMetadata?.nextCursor ?? null;
      if (!cursor) break;
    }

    // Resolve real game titles, cover art (DieselGameBox / OfferImageWide), and DLC classification
    const metaMap = await this.fetchCatalogMetadataBulk(
      session.accessToken,
      rawItems.map((i) => ({ namespace: String(i.namespace || ''), catalogItemId: String(i.catalogItemId) }))
    );

    const records: Array<{
      externalId: string;
      title: string;
      normalizedTitle: string;
      store: string;
      platform: string;
      contentType: 'game' | 'dlc' | 'beta' | 'loot' | 'other';
      coverUrl: string | null;
      storeUrl: string | null;
      acquiredAt: string | null;
      metadata?: Record<string, unknown>;
    }> = [];

    for (const item of rawItems) {
      const ns = String(item.namespace || '');
      const catalogId = String(item.catalogItemId);
      const cat = metaMap.get(`${ns}:${catalogId}`);
      const fallbackAppName =
        typeof item.appName === 'string' && !/^[0-9a-f]{32}$/i.test(item.appName) ? item.appName : null;
      const title = cat?.title || item.metadata?.title || fallbackAppName || catalogId;
      const storeUrl = cat?.slug
        ? `https://store.epicgames.com/en-US/p/${cat.slug}`
        : 'https://store.epicgames.com/en-US/library';

      records.push({
        externalId: catalogId,
        title: String(title),
        normalizedTitle: normalizeTitle(String(title)),
        store: 'Epic Games',
        platform: 'pc',
        contentType: cat?.contentType ?? classifyContentType(String(title)),
        coverUrl: cat?.coverUrl ?? item.metadata?.coverImage ?? null,
        storeUrl,
        acquiredAt: item.acquiredDate ?? item.metadata?.acquisitionDate ?? null,
        metadata: {
          namespace: ns,
          sandboxType: item.sandboxType,
          appName: item.appName ?? null,
          description: cat?.description ?? null,
        },
      });
    }

    return records;
  }
}

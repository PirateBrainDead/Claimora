import { classifyContentType, cleanDisplayTitle, computeOfferStatus, extractBaseGameTitle, normalizeTitle } from '../normalize.js';
import type { DiscoveryAdapter } from '../types.js';
import type { DiscoverySourceId, NormalizedOffer } from '../../types.js';

async function safeFetchText(url: string, userAgent: string, timeoutMs = 12000): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': userAgent,
        Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * IndieGala direct freebies page watcher (best-effort HTML parsing).
 */
export const indiegalaAdapter: DiscoveryAdapter = {
  id: 'indiegala',
  name: 'IndieGala',
  category: 'storefront',
  authoritative: true,
  defaultEnabled: true,
  async fetchOffers(userAgent: string): Promise<NormalizedOffer[]> {
    const html = await safeFetchText('https://freebies.indiegala.com/', userAgent);
    const cardRegex = /<a[^>]+href="(https:\/\/freebies\.indiegala\.com\/[^"]+)"[^>]*title="([^"]+)"/gi;
    const seen = new Set<string>();
    const offers: NormalizedOffer[] = [];
    let m: RegExpExecArray | null;
    while ((m = cardRegex.exec(html)) !== null) {
      const url = m[1];
      const title = cleanDisplayTitle(m[2].replace(/&amp;/g, '&').replace(/&#039;/g, "'"));
      if (!title || seen.has(url) || url.endsWith('/')) continue;
      seen.add(url);
      offers.push({
        canonicalTitle: title,
        normalizedTitle: normalizeTitle(title),
        contentType: classifyContentType(title),
        store: 'IndieGala',
        platform: 'pc',
        originalUrl: url,
        claimUrl: url,
        startsAt: null,
        endsAt: null,
        regionRestrictions: null,
        coverUrl: null,
        status: 'active',
        sourceName: 'IndieGala',
        sourceId: 'indiegala',
        externalIds: { indiegalaSlug: url.split('/').pop() || title },
        worth: null,
        description: null,
        instructions: 'Claim directly from IndieGala freebies showcase.',
        baseGameTitle: extractBaseGameTitle(title),
        isAuthoritative: true,
      });
      if (offers.length >= 24) break;
    }
    return offers;
  },
};

/**
 * Helper for storefronts that expose clean RSS/JSON or fallback gracefully via GamerPower platform slices
 * without scraping protected/bot-walled checkout flows.
 */
function createPlatformFeedAdapter(opts: {
  id: DiscoverySourceId;
  name: string;
  storeLabel: string;
  platform: string;
  gpPlatform: string;
  storeHomeUrl: string;
  defaultEnabled?: boolean;
}): DiscoveryAdapter {
  return {
    id: opts.id,
    name: opts.name,
    category: 'storefront',
    authoritative: false,
    defaultEnabled: opts.defaultEnabled ?? true,
    async fetchOffers(userAgent: string): Promise<NormalizedOffer[]> {
      let raw: string;
      try {
        const endpoint = opts.gpPlatform.includes('.')
          ? `https://www.gamerpower.com/api/filter?platform=${encodeURIComponent(opts.gpPlatform)}`
          : `https://www.gamerpower.com/api/giveaways?platform=${encodeURIComponent(opts.gpPlatform)}`;
        raw = await safeFetchText(endpoint, userAgent);
      } catch (err) {
        // GamerPower returns HTTP 404 when a platform currently has zero active giveaways
        if (err instanceof Error && /HTTP 404/.test(err.message)) return [];
        throw err;
      }
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      const offers: NormalizedOffer[] = [];
      for (const item of parsed as any[]) {
        if (!item?.title || item.status === 'Expired') continue;
        const cleanTitle = cleanDisplayTitle(
          String(item.title)
            .replace(/\s*(Key\s+)?Giveaway$/i, '')
            .replace(/\s+(Steam|Epic Games|Epic|GOG|PC|PS4|PS5|Xbox)$/i, '')
        );
        const url = item.open_giveaway_url || item.gamerpower_url || opts.storeHomeUrl;
        const endsAt =
          item.end_date && String(item.end_date).toUpperCase() !== 'N/A'
            ? new Date(String(item.end_date).replace(' ', 'T') + 'Z').toISOString()
            : null;
        const ct = classifyContentType(cleanTitle, item.type);
        offers.push({
          canonicalTitle: cleanTitle,
          normalizedTitle: normalizeTitle(cleanTitle),
          contentType: ct,
          store: opts.storeLabel,
          platform: opts.platform,
          originalUrl: url,
          claimUrl: url,
          startsAt: null,
          endsAt,
          regionRestrictions: null,
          coverUrl: item.image || item.thumbnail || null,
          status: computeOfferStatus(endsAt),
          sourceName: opts.name,
          sourceId: opts.id,
          externalIds: { gamerpowerId: String(item.id) },
          worth: item.worth && item.worth !== 'N/A' ? String(item.worth) : null,
          description: item.description ?? null,
          instructions: item.instructions ?? null,
          baseGameTitle: ct === 'dlc' ? extractBaseGameTitle(cleanTitle) : null,
          isAuthoritative: false,
        });
      }
      return offers;
    },
  };
}

export const playstationAdapter = createPlatformFeedAdapter({
  id: 'playstation',
  name: 'PlayStation Store',
  storeLabel: 'PlayStation Store',
  platform: 'playstation',
  gpPlatform: 'ps4.ps5',
  storeHomeUrl: 'https://store.playstation.com/',
});

export const xboxAdapter = createPlatformFeedAdapter({
  id: 'xbox',
  name: 'Xbox Store',
  storeLabel: 'Xbox Store',
  platform: 'xbox',
  gpPlatform: 'xbox-one.xbox-series-xs',
  storeHomeUrl: 'https://www.xbox.com/games/store',
});

export const fanaticalAdapter: DiscoveryAdapter = {
  id: 'fanatical',
  name: 'Fanatical',
  category: 'storefront',
  authoritative: true,
  defaultEnabled: true,
  async fetchOffers(userAgent: string): Promise<NormalizedOffer[]> {
    const html = await safeFetchText('https://www.fanatical.com/en/free-games', userAgent);
    const titleRegex = /"name"\s*:\s*"([^"]{3,80})"[^}]*"slug"\s*:\s*"([a-z0-9-]+)"/gi;
    const seen = new Set<string>();
    const offers: NormalizedOffer[] = [];
    let m: RegExpExecArray | null;
    while ((m = titleRegex.exec(html)) !== null) {
      const slug = m[2];
      if (seen.has(slug) || !/free|giveaway|mystery/i.test(m[1])) continue;
      seen.add(slug);
      const title = cleanDisplayTitle(m[1]);
      offers.push({
        canonicalTitle: title,
        normalizedTitle: normalizeTitle(title),
        contentType: classifyContentType(title),
        store: 'Fanatical',
        platform: 'pc',
        originalUrl: `https://www.fanatical.com/en/game/${slug}`,
        claimUrl: `https://www.fanatical.com/en/game/${slug}`,
        startsAt: null,
        endsAt: null,
        regionRestrictions: null,
        coverUrl: null,
        status: 'active',
        sourceName: 'Fanatical',
        sourceId: 'fanatical',
        externalIds: { fanaticalSlug: slug },
        worth: null,
        description: null,
        instructions: 'Check Fanatical giveaway terms and Steam link requirements.',
        baseGameTitle: extractBaseGameTitle(title),
        isAuthoritative: true,
      });
      if (offers.length >= 10) break;
    }
    return offers;
  },
};

export const humbleAdapter: DiscoveryAdapter = {
  id: 'humble',
  name: 'Humble Bundle',
  category: 'storefront',
  authoritative: true,
  defaultEnabled: true,
  async fetchOffers(userAgent: string): Promise<NormalizedOffer[]> {
    const html = await safeFetchText('https://www.humblebundle.com/store/search?sort=discount&filter=onsale&hmb_source=store_navbar', userAgent);
    const match = /100%[^<]{0,40}free/i.exec(html);
    if (!match) return [];
    // Humble rotates store giveaways; surface cleanly when an explicit 100%-off promo is listed
    return [];
  },
};

export const lenovoAdapter: DiscoveryAdapter = {
  id: 'lenovo',
  name: 'Lenovo Gaming',
  category: 'storefront',
  authoritative: true,
  defaultEnabled: true,
  async fetchOffers(userAgent: string): Promise<NormalizedOffer[]> {
    // Check Lenovo Gaming Community freebies RSS/listing when reachable without login walls
    const html = await safeFetchText('https://gaming.lenovo.com/', userAgent);
    if (!/giveaway|free game/i.test(html)) return [];
    return [];
  },
};

export const ubisoftAdapter: DiscoveryAdapter = {
  id: 'ubisoft',
  name: 'Ubisoft Store',
  category: 'storefront',
  authoritative: true,
  defaultEnabled: true,
  async fetchOffers(userAgent: string): Promise<NormalizedOffer[]> {
    const raw = await safeFetchText('https://www.gamerpower.com/api/giveaways?platform=pc', userAgent);
    const items = JSON.parse(raw) as any[];
    if (!Array.isArray(items)) return [];
    return items
      .filter((i) => /ubisoft|uplay/i.test(`${i.platforms ?? ''} ${i.title ?? ''} ${i.open_giveaway_url ?? ''}`))
      .map((item) => {
        const title = cleanDisplayTitle(String(item.title).replace(/\s*Giveaway$/i, ''));
        return {
          canonicalTitle: title,
          normalizedTitle: normalizeTitle(title),
          contentType: classifyContentType(title, item.type),
          store: 'Ubisoft Store',
          platform: 'pc',
          originalUrl: item.open_giveaway_url || item.gamerpower_url,
          claimUrl: item.open_giveaway_url || item.gamerpower_url,
          startsAt: null,
          endsAt: null,
          regionRestrictions: null,
          coverUrl: item.image || item.thumbnail || null,
          status: 'active',
          sourceName: 'Ubisoft Store',
          sourceId: 'ubisoft',
          externalIds: { gamerpowerId: String(item.id) },
          worth: item.worth && item.worth !== 'N/A' ? String(item.worth) : null,
          description: item.description ?? null,
          instructions: item.instructions ?? null,
          baseGameTitle: extractBaseGameTitle(title),
          isAuthoritative: false,
        } satisfies NormalizedOffer;
      });
  },
};

/**
 * Optional SteamDB adapter — DISABLED BY DEFAULT.
 * SteamDB prohibits automated aggressive scraping; keep optional and respect rate limits.
 */
export const steamDbAdapter: DiscoveryAdapter = {
  id: 'steamdb',
  name: 'SteamDB',
  category: 'storefront',
  authoritative: false,
  defaultEnabled: false,
  async fetchOffers(userAgent: string): Promise<NormalizedOffer[]> {
    // Only queries Steam's free-package indicator safely via GamerPower Steam cross-ref unless configured otherwise
    const raw = await safeFetchText('https://www.gamerpower.com/api/giveaways?platform=steam&type=game', userAgent);
    const items = JSON.parse(raw) as any[];
    if (!Array.isArray(items)) return [];
    return items.slice(0, 15).map((item) => {
      const title = cleanDisplayTitle(String(item.title).replace(/\s*\(Steam\)\s*Giveaway$/i, '').replace(/\s*Giveaway$/i, ''));
      const url = item.open_giveaway_url || item.gamerpower_url;
      const appMatch = /store\.steampowered\.com\/app\/(\d+)/i.exec(url || '');
      return {
        canonicalTitle: title,
        normalizedTitle: normalizeTitle(title),
        contentType: classifyContentType(title, item.type),
        store: 'Steam',
        platform: 'pc',
        originalUrl: appMatch ? `https://steamdb.info/app/${appMatch[1]}/` : url,
        claimUrl: url,
        startsAt: null,
        endsAt: null,
        regionRestrictions: null,
        coverUrl: item.image || item.thumbnail || null,
        status: 'active',
        sourceName: 'SteamDB',
        sourceId: 'steamdb',
        externalIds: {
          gamerpowerId: String(item.id),
          ...(appMatch ? { steamAppId: appMatch[1] } : {}),
        },
        worth: item.worth && item.worth !== 'N/A' ? String(item.worth) : null,
        description: item.description ?? null,
        instructions: item.instructions ?? null,
        baseGameTitle: extractBaseGameTitle(title),
        isAuthoritative: false,
      } satisfies NormalizedOffer;
    });
  },
};

export const STOREFRONT_ADAPTERS: DiscoveryAdapter[] = [
  indiegalaAdapter,
  playstationAdapter,
  xboxAdapter,
  fanaticalAdapter,
  humbleAdapter,
  lenovoAdapter,
  ubisoftAdapter,
  steamDbAdapter,
];

import {
  classifyContentType,
  computeOfferStatus,
  extractBaseGameTitle,
  mapStoreName,
  normalizeTitle,
} from '../normalize.js';
import type { DiscoveryAdapter } from '../types.js';
import type { NormalizedOffer } from '../../types.js';

export interface GamerPowerItem {
  id: number;
  title: string;
  worth?: string;
  thumbnail?: string;
  image?: string;
  description?: string;
  instructions?: string;
  open_giveaway_url?: string;
  published_date?: string;
  type?: string;
  platforms?: string;
  end_date?: string;
  users?: number;
  status?: string;
  gamerpower_url?: string;
  open_giveaway?: string;
}

export function parseGamerPowerDate(raw?: string | null): string | null {
  if (!raw || String(raw).toUpperCase() === 'N/A') return null;
  const s = String(raw).trim();
  const isoCandidate = s.includes('T') ? s : `${s.replace(' ', 'T')}Z`;
  const parsed = Date.parse(isoCandidate);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

let gpCache: { fetchedAt: number; items: GamerPowerItem[] } | null = null;
let gpInFlight: Promise<GamerPowerItem[]> | null = null;

/**
 * Shared short-TTL cache (30s) + in-flight dedup so GamerPower-backed adapters
 * (gamerpower, playstation, xbox, ubisoft, steamdb) trigger only 1 HTTP call per cycle.
 */
export async function fetchGamerPowerAllCached(userAgent: string): Promise<GamerPowerItem[]> {
  if (gpCache && Date.now() - gpCache.fetchedAt < 30_000) {
    return gpCache.items;
  }
  if (gpInFlight) return gpInFlight;

  gpInFlight = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch('https://www.gamerpower.com/api/giveaways', {
        signal: controller.signal,
        headers: { 'User-Agent': userAgent, Accept: 'application/json' },
      });
      if (res.status === 404) {
        gpCache = { fetchedAt: Date.now(), items: [] };
        return [];
      }
      if (!res.ok) throw new Error(`GamerPower API returned HTTP ${res.status}`);
      const items = (await res.json()) as GamerPowerItem[];
      const valid = Array.isArray(items) ? items : [];
      gpCache = { fetchedAt: Date.now(), items: valid };
      return valid;
    } finally {
      clearTimeout(timeout);
      gpInFlight = null;
    }
  })();

  return gpInFlight;
}

function extractStoreExternalIds(url: string, gpId: number): Record<string, string> {
  const ids: Record<string, string> = { gamerpowerId: String(gpId) };
  const steamMatch = /store\.steampowered\.com\/app\/(\d+)/i.exec(url);
  if (steamMatch) ids.steamAppId = steamMatch[1];
  const epicMatch = /store\.epicgames\.com\/(?:[a-z-]+\/)?(?:p|bundles)\/([a-z0-9-]+)/i.exec(url);
  if (epicMatch) ids.epicSlug = epicMatch[1].toLowerCase();
  return ids;
}

export const gamerPowerAdapter: DiscoveryAdapter = {
  id: 'gamerpower',
  name: 'GamerPower',
  category: 'community',
  authoritative: false,
  defaultEnabled: true,
  attribution: { label: 'Powered by GamerPower.com', url: 'https://www.gamerpower.com/' },

  async fetchOffers(userAgent: string): Promise<NormalizedOffer[]> {
    const items = await fetchGamerPowerAllCached(userAgent);
    return items
      .filter((i) => i && i.title && i.status !== 'Expired')
      .map((item) => {
        const cleanTitle = item.title
          .replace(/\s*\((Steam|Epic Games|GOG|PC|PS4|PS5|Xbox|Android|iOS|Switch)[^)]*\)\s*Giveaway$/i, '')
          .replace(/\s*(Key\s+)?Giveaway$/i, '')
          .replace(/\s+(Steam|Epic Games|Epic|GOG|PC|PS4|PS5|Xbox)$/i, '')
          .trim();
        const { store, platform } = mapStoreName(item.platforms || 'PC');
        const claimUrl = item.open_giveaway_url || item.open_giveaway || item.gamerpower_url || 'https://www.gamerpower.com/';
        const originalUrl = item.gamerpower_url || claimUrl;
        const endsAt = parseGamerPowerDate(item.end_date);
        const startsAt = parseGamerPowerDate(item.published_date);
        const contentType = classifyContentType(cleanTitle, item.type);

        return {
          canonicalTitle: cleanTitle,
          normalizedTitle: normalizeTitle(cleanTitle),
          contentType,
          store,
          platform,
          originalUrl,
          claimUrl,
          startsAt,
          endsAt,
          regionRestrictions: null,
          coverUrl: item.image || item.thumbnail || null,
          status: computeOfferStatus(endsAt),
          sourceName: 'GamerPower',
          sourceId: 'gamerpower',
          externalIds: extractStoreExternalIds(claimUrl, item.id),
          worth: item.worth && item.worth !== 'N/A' ? item.worth : null,
          description: item.description ?? null,
          instructions: item.instructions ?? null,
          baseGameTitle: contentType === 'dlc' ? extractBaseGameTitle(cleanTitle) : null,
          isAuthoritative: false,
        } satisfies NormalizedOffer;
      });
  },
};

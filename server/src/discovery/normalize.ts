export function normalizeTitle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\u2122|\u00ae|\u00a9/g, '') // ™ ® ©
    .replace(/\b(free|giveaway|steam key|epic games|pc|mac|linux|dlc|key|code)\b/gi, (m, _g, offset, full) => {
      // Only strip promo boilerplate inside brackets/parens or trailing tags; handled below
      return m;
    })
    .replace(/\[[^\]]*(steam|epic|gog|ps4|ps5|xbox|pc|key|free|dlc|giveaway|indiegala|humble|ubisoft|beta)[^\]]*\]/gi, ' ')
    .replace(/\((game|steam|epic|gog|ps4|ps5|xbox|pc|key|free|dlc|beta|loot|other|giveaway|standard edition|base game|complete)\)/gi, ' ')
    .replace(/['’`]/g, '')
    .replace(/[:\-–—_\/|]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\b(the|a|an)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanDisplayTitle(raw: string): string {
  return raw
    .replace(/^\[(steam|epic|egs|gog|itch\.io|indiegala|ps4|ps5|psn|xbox|ubisoft|humble|fanatical|pc|other|multi|microsoft)[^\]]*\]\s*/i, '')
    .replace(/^\((game|dlc|other|beta|loot|alpha|demo|membership|credit)\)\s*/i, '')
    .replace(/\s*\((steam|epic|pc|giveaway|key)\)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractBaseGameTitle(title: string): string | null {
  // Common DLC patterns: "Game Name - DLC Name" or "Game Name: DLC Pack"
  const dashSplit = title.split(/\s+[-–—:]\s+/);
  if (dashSplit.length >= 2) {
    const candidate = dashSplit[0].trim();
    if (candidate.length >= 3 && /(dlc|pack|expansion|bundle|skin|cosmetic|soundtrack|pass|upgrade|starter|edition)/i.test(dashSplit.slice(1).join(' '))) {
      return normalizeTitle(candidate);
    }
  }
  return null;
}

export function classifyContentType(rawTitle: string, rawType?: string | null): 'game' | 'dlc' | 'beta' | 'loot' | 'other' {
  const combined = `${rawType ?? ''} ${rawTitle}`.toLowerCase();
  if (/\b(beta|playtest|alpha|early access key|closed test)\b/.test(combined)) {
    return 'beta';
  }
  if (/\b(dlc|expansion|season pass|soundtrack|ost|add-on|addon|bundle pack|starter pack)\b/.test(combined)) {
    return 'dlc';
  }
  if (/\b(loot|in-game|skin|cosmetic|currency|bundle code|gems|coins|pack code|avatar|border|crate|item)\b/.test(combined)) {
    return 'loot';
  }
  if (rawType) {
    const t = rawType.toLowerCase();
    if (t.includes('game') || t === 'full_game') return 'game';
    if (t.includes('dlc')) return 'dlc';
    if (t.includes('beta')) return 'beta';
    if (t.includes('loot')) return 'loot';
  }
  return 'game';
}

export function computeOfferStatus(endsAt: string | null | undefined, now = Date.now()): 'active' | 'ending_soon' | 'expired' {
  if (!endsAt) return 'active';
  const endMs = Date.parse(endsAt);
  if (Number.isNaN(endMs)) return 'active';
  if (endMs <= now) return 'expired';
  // Ending soon = less than 48 hours remaining
  if (endMs - now <= 48 * 60 * 60 * 1000) return 'ending_soon';
  return 'active';
}

export function mapStoreName(rawPlatform: string): { store: string; platform: string } {
  const low = rawPlatform.toLowerCase();
  if (low.includes('epic')) return { store: 'Epic Games', platform: 'pc' };
  if (low.includes('steam')) return { store: 'Steam', platform: 'pc' };
  if (low.includes('gog')) return { store: 'GOG', platform: 'pc' };
  if (low.includes('indiegala')) return { store: 'IndieGala', platform: 'pc' };
  if (low.includes('humble')) return { store: 'Humble Bundle', platform: 'pc' };
  if (low.includes('fanatical')) return { store: 'Fanatical', platform: 'pc' };
  if (low.includes('ubisoft') || low.includes('uplay')) return { store: 'Ubisoft Store', platform: 'pc' };
  if (low.includes('lenovo')) return { store: 'Lenovo Gaming', platform: 'pc' };
  if (low.includes('ps5') || low.includes('ps4') || low.includes('playstation') || low.includes('psn')) {
    return { store: 'PlayStation Store', platform: 'playstation' };
  }
  if (low.includes('xbox') || low.includes('microsoft')) return { store: 'Xbox Store', platform: 'xbox' };
  if (low.includes('switch') || low.includes('nintendo')) return { store: 'Nintendo eShop', platform: 'switch' };
  if (low.includes('android')) return { store: 'Google Play', platform: 'android' };
  if (low.includes('ios')) return { store: 'App Store', platform: 'ios' };
  if (low.includes('itch')) return { store: 'itch.io', platform: 'pc' };
  if (low.includes('drm-free')) return { store: 'DRM-Free', platform: 'pc' };
  return { store: 'PC', platform: 'pc' };
}

/**
 * Bigram Dice coefficient similarity for conservative fuzzy matching.
 */
export function diceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bigramsA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) ?? 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const count = bigramsA.get(bg) ?? 0;
    if (count > 0) {
      intersection++;
      bigramsA.set(bg, count - 1);
    }
  }
  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

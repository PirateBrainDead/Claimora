import { fetchSteamFreePromotions } from '../../providers/steam.js';
import { computeOfferStatus, extractBaseGameTitle } from '../normalize.js';
import type { DiscoveryAdapter } from '../types.js';
import type { NormalizedOffer } from '../../types.js';

export const steamStoreAdapter: DiscoveryAdapter = {
  id: 'steam',
  name: 'Steam',
  category: 'direct',
  authoritative: true,
  defaultEnabled: true,

  async fetchOffers(userAgent: string): Promise<NormalizedOffer[]> {
    const items = await fetchSteamFreePromotions(userAgent);
    return items.map((o) => ({
      canonicalTitle: o.title,
      normalizedTitle: o.normalizedTitle,
      contentType: o.contentType,
      store: 'Steam',
      platform: 'pc',
      originalUrl: o.claimUrl,
      claimUrl: o.claimUrl,
      startsAt: null,
      endsAt: o.endsAt,
      regionRestrictions: o.regionRestrictions,
      coverUrl: o.coverUrl,
      status: computeOfferStatus(o.endsAt),
      sourceName: 'Steam',
      sourceId: 'steam',
      externalIds: o.externalIds ?? {},
      worth: null,
      description: null,
      instructions: 'Add to Steam library via store link or connected Steam account.',
      baseGameTitle: o.contentType === 'dlc' ? extractBaseGameTitle(o.title) : null,
      isAuthoritative: true,
    }));
  },
};

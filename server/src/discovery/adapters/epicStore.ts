import { fetchEpicFreePromotions } from '../../providers/epic.js';
import { computeOfferStatus, extractBaseGameTitle } from '../normalize.js';
import type { DiscoveryAdapter } from '../types.js';
import type { NormalizedOffer } from '../../types.js';

export const epicStoreAdapter: DiscoveryAdapter = {
  id: 'epic',
  name: 'Epic Games Store',
  category: 'direct',
  authoritative: true,
  defaultEnabled: true,

  async fetchOffers(userAgent: string): Promise<NormalizedOffer[]> {
    const items = await fetchEpicFreePromotions(userAgent);
    return items.map((o) => ({
      canonicalTitle: o.title,
      normalizedTitle: o.normalizedTitle,
      contentType: o.contentType,
      store: 'Epic Games',
      platform: 'pc',
      originalUrl: o.claimUrl,
      claimUrl: o.claimUrl,
      startsAt: (o.metadata?.startDate as string) ?? null,
      endsAt: o.endsAt,
      regionRestrictions: o.regionRestrictions,
      coverUrl: o.coverUrl,
      status: computeOfferStatus(o.endsAt),
      sourceName: 'Epic Games Store',
      sourceId: 'epic',
      externalIds: o.externalIds ?? {},
      worth: (o.metadata?.originalPrice as string) ?? null,
      description: (o.metadata?.description as string) ?? null,
      instructions: 'Claim directly via Epic Games Store or connected Epic account.',
      baseGameTitle: o.contentType === 'dlc' ? extractBaseGameTitle(o.title) : null,
      isAuthoritative: true,
    }));
  },
};

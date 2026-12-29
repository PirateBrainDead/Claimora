import type { DiscoverySourceId, NormalizedOffer } from '../types.js';

export interface DiscoveryAdapter {
  readonly id: DiscoverySourceId;
  readonly name: string;
  readonly category: 'direct' | 'community' | 'storefront';
  readonly authoritative: boolean;
  readonly defaultEnabled: boolean;
  readonly attribution?: { label: string; url: string };
  fetchOffers(userAgent: string): Promise<NormalizedOffer[]>;
}

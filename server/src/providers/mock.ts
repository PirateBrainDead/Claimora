import { normalizeTitle } from '../discovery/normalize.js';
import type { AccountRecord } from '../types.js';
import type { ClaimAttemptResult, ClaimProvider, ClaimableOffer, SessionValidationResult } from './types.js';

const MOCK_OFFERS: ClaimableOffer[] = [
  {
    offerId: 'mock-celeste-2026',
    title: 'Starbound Drift',
    normalizedTitle: normalizeTitle('Starbound Drift'),
    contentType: 'game',
    store: 'Mock Store',
    platform: 'pc',
    claimUrl: 'https://example.com/claim/starbound-drift',
    endsAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
    regionRestrictions: null,
    coverUrl: null,
  },
  {
    offerId: 'mock-synthwave-dlc',
    title: 'Starbound Drift - Synthwave Soundtrack DLC',
    normalizedTitle: normalizeTitle('Starbound Drift - Synthwave Soundtrack DLC'),
    contentType: 'dlc',
    store: 'Mock Store',
    platform: 'pc',
    claimUrl: 'https://example.com/claim/starbound-dlc',
    endsAt: new Date(Date.now() + 36 * 3600 * 1000).toISOString(),
    regionRestrictions: null,
    coverUrl: null,
  },
  {
    offerId: 'mock-orbital-beta',
    title: 'Orbital Vanguard Closed Beta',
    normalizedTitle: normalizeTitle('Orbital Vanguard Closed Beta'),
    contentType: 'beta',
    store: 'Mock Store',
    platform: 'pc',
    claimUrl: 'https://example.com/claim/orbital-beta',
    endsAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    regionRestrictions: null,
    coverUrl: null,
  },
];

export class MockProvider implements ClaimProvider {
  public readonly id = 'mock' as const;
  public readonly displayName = 'Mock Provider (Test Sandbox)';
  private readonly ownedByAccount = new Map<string, Set<string>>();

  async validateSession(_account: AccountRecord): Promise<SessionValidationResult> {
    return {
      valid: true,
      status: 'connected',
      message: 'Mock session valid',
      identity: 'mock-user@claimora.local',
      displayName: 'Claimora Tester',
    };
  }

  async fetchFreeOffers(_account: AccountRecord): Promise<ClaimableOffer[]> {
    return MOCK_OFFERS;
  }

  async claimOffer(account: AccountRecord, offer: ClaimableOffer): Promise<ClaimAttemptResult> {
    const owned = this.ownedByAccount.get(account.id) ?? new Set<string>();
    if (owned.has(offer.offerId)) {
      return { outcome: 'already_owned', reason: 'Already owned in mock vault' };
    }
    owned.add(offer.offerId);
    this.ownedByAccount.set(account.id, owned);
    return { outcome: 'claimed', reason: 'Claimed via mock provider' };
  }

  async fetchLibrary(account: AccountRecord) {
    const owned = this.ownedByAccount.get(account.id) ?? new Set<string>();
    return MOCK_OFFERS.filter((o) => owned.has(o.offerId)).map((o) => ({
      externalId: o.offerId,
      title: o.title,
      normalizedTitle: o.normalizedTitle,
      store: o.store,
      platform: o.platform,
      contentType: o.contentType,
      coverUrl: o.coverUrl,
      storeUrl: o.claimUrl,
      acquiredAt: new Date().toISOString(),
    }));
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { deduplicateOffers } from '../discovery/dedup.js';
import { normalizeTitle, extractBaseGameTitle } from '../discovery/normalize.js';
import type { NormalizedOffer } from '../types.js';

function makeOffer(overrides: Partial<NormalizedOffer>): NormalizedOffer {
  const title = overrides.canonicalTitle ?? 'Hades';
  return {
    canonicalTitle: title,
    normalizedTitle: overrides.normalizedTitle ?? normalizeTitle(title),
    contentType: overrides.contentType ?? 'game',
    store: overrides.store ?? 'Epic Games',
    platform: overrides.platform ?? 'pc',
    originalUrl: overrides.originalUrl ?? 'https://store.epicgames.com/p/hades',
    claimUrl: overrides.claimUrl ?? 'https://store.epicgames.com/p/hades',
    startsAt: null,
    endsAt: null,
    regionRestrictions: null,
    coverUrl: overrides.coverUrl ?? null,
    status: 'active',
    sourceName: overrides.sourceName ?? 'Epic Games Store',
    sourceId: overrides.sourceId ?? 'epic',
    externalIds: overrides.externalIds ?? {},
    worth: null,
    description: null,
    instructions: null,
    baseGameTitle: overrides.baseGameTitle ?? null,
    isAuthoritative: overrides.isAuthoritative ?? true,
  };
}

test('Deduplicates same game across direct storefront and community aggregators, keeping authoritative primary', () => {
  const { groups } = deduplicateOffers([
    makeOffer({
      canonicalTitle: 'Control',
      sourceId: 'gamerpower',
      sourceName: 'GamerPower',
      isAuthoritative: false,
      originalUrl: 'https://www.gamerpower.com/control',
      claimUrl: 'https://www.gamerpower.com/open/control',
      externalIds: { gamerpowerId: '99', epicSlug: 'control' },
    }),
    makeOffer({
      canonicalTitle: 'Control',
      sourceId: 'epic',
      sourceName: 'Epic Games Store',
      isAuthoritative: true,
      originalUrl: 'https://store.epicgames.com/en-US/p/control',
      claimUrl: 'https://store.epicgames.com/en-US/p/control',
      externalIds: { epicSlug: 'control', epicOfferId: 'offer-1' },
      coverUrl: 'https://cdn.example.com/control.jpg',
    }),
    makeOffer({
      canonicalTitle: 'Control',
      sourceId: 'freegamefindings',
      sourceName: 'r/FreeGameFindings',
      isAuthoritative: false,
      originalUrl: 'https://reddit.com/r/FreeGameFindings/comments/abc',
      claimUrl: 'https://store.epicgames.com/en-US/p/control',
    }),
  ]);

  assert.equal(groups.length, 1);
  assert.equal(groups[0].canonical.sourceId, 'epic');
  assert.equal(groups[0].sources.length, 3);
  assert.equal(groups[0].canonical.coverUrl, 'https://cdn.example.com/control.jpg');
});

test('Does not blindly merge fuzzy titles; flags them for manual review instead', () => {
  const { groups, reviewProposals } = deduplicateOffers([
    makeOffer({ canonicalTitle: 'Shadowrun Returns Deluxe', sourceId: 'epic', originalUrl: 'https://a.test/1' }),
    makeOffer({ canonicalTitle: 'Shadowrun Return Deluxe', sourceId: 'gamerpower', isAuthoritative: false, originalUrl: 'https://b.test/2' }),
  ]);

  assert.equal(groups.length, 2);
  assert.equal(reviewProposals.length, 1);
  assert.ok(reviewProposals[0].similarityScore >= 0.84);
});

test('DLC entries only merge when base game and DLC name match clearly', () => {
  const dlcA = makeOffer({
    canonicalTitle: 'Stellaris - Horizon Pack DLC',
    contentType: 'dlc',
    baseGameTitle: extractBaseGameTitle('Stellaris - Horizon Pack DLC'),
    sourceId: 'steam',
    originalUrl: 'https://store.steampowered.com/app/111',
  });
  const dlcB = makeOffer({
    canonicalTitle: 'Stellaris - Nebula Pack DLC',
    contentType: 'dlc',
    baseGameTitle: extractBaseGameTitle('Stellaris - Nebula Pack DLC'),
    sourceId: 'gamerpower',
    isAuthoritative: false,
    originalUrl: 'https://gamerpower.com/222',
  });

  const { groups } = deduplicateOffers([dlcA, dlcB]);
  assert.equal(groups.length, 2);
});

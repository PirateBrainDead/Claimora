import crypto from 'node:crypto';
import { diceSimilarity } from './normalize.js';
import type { NormalizedOffer } from '../types.js';

export interface DedupCandidateGroup {
  canonicalId: string;
  canonical: NormalizedOffer;
  mergedExternalIds: Record<string, string>;
  sources: Array<{
    sourceId: NormalizedOffer['sourceId'];
    sourceName: string;
    originalUrl: string;
    claimUrl: string;
    externalIds: Record<string, string>;
    isPrimary: boolean;
    isAuthoritative: boolean;
  }>;
  needsReview: boolean;
}

export interface FuzzyReviewProposal {
  leftCanonicalId: string;
  rightCanonicalId: string;
  similarityScore: number;
  reason: string;
}

const SOURCE_PRIORITY: Record<string, number> = {
  epic: 100,
  steam: 98,
  playstation: 95,
  xbox: 95,
  ubisoft: 92,
  indiegala: 90,
  humble: 88,
  fanatical: 86,
  lenovo: 84,
  steamdb: 75,
  gamerpower: 60,
  freegamefindings: 50,
};

function getMatchableStoreIds(ids: Record<string, string>): string[] {
  const keys = ['epicOfferId', 'epicSlug', 'steamAppId', 'fanaticalSlug', 'indiegalaSlug', 'gamerpowerId'];
  const out: string[] = [];
  for (const k of keys) {
    if (ids[k]) out.push(`${k}:${ids[k].toLowerCase()}`);
  }
  return out;
}

function deterministicOfferId(offer: NormalizedOffer): string {
  const storeIds = getMatchableStoreIds(offer.externalIds);
  const seed = storeIds[0]
    ? `id|${offer.contentType}|${storeIds[0]}`
    : `title|${offer.platform}|${offer.contentType}|${offer.normalizedTitle}`;
  return `off_${crypto.createHash('sha1').update(seed).digest('hex').slice(0, 16)}`;
}

function scorePrimary(o: NormalizedOffer): number {
  return (SOURCE_PRIORITY[o.sourceId] ?? 10) + (o.isAuthoritative ? 10 : 0) + (o.coverUrl ? 2 : 0);
}

/**
 * 4-tier Cross-Source Deduplication:
 *  1. Exact store ID match (epicOfferId, epicSlug, steamAppId, etc.)
 *  2. Exact normalized title + platform match (for non-DLC)
 *  3. DLC entries merge ONLY when base game AND DLC name clearly match
 *  4. Conservative fuzzy match (Dice >= 0.84) creates a manual review proposal instead of auto-merging
 */
export function deduplicateOffers(rawOffers: NormalizedOffer[]): {
  groups: DedupCandidateGroup[];
  reviewProposals: FuzzyReviewProposal[];
} {
  const groups: DedupCandidateGroup[] = [];
  const reviewProposals: FuzzyReviewProposal[] = [];

  for (const offer of rawOffers) {
    if (!offer.canonicalTitle || !offer.normalizedTitle) continue;

    const offerStoreIds = new Set(getMatchableStoreIds(offer.externalIds));
    let matchedGroup: DedupCandidateGroup | null = null;

    // Tier 1: Exact store ID match
    if (offerStoreIds.size > 0) {
      for (const g of groups) {
        if (g.canonical.contentType !== offer.contentType) continue;
        const gIds = getMatchableStoreIds(g.mergedExternalIds);
        if (gIds.some((id) => offerStoreIds.has(id))) {
          matchedGroup = g;
          break;
        }
      }
    }

    // Tier 2 & 3: Exact normalized title + platform (with strict DLC base+name rule)
    if (!matchedGroup) {
      for (const g of groups) {
        if (g.canonical.platform !== offer.platform) continue;
        if (g.canonical.contentType !== offer.contentType) continue;

        if (offer.contentType === 'dlc') {
          // Only merge DLC entries when base game AND DLC name clearly match
          if (
            offer.baseGameTitle &&
            g.canonical.baseGameTitle &&
            offer.baseGameTitle === g.canonical.baseGameTitle &&
            offer.normalizedTitle === g.canonical.normalizedTitle
          ) {
            matchedGroup = g;
            break;
          }
          continue;
        }

        if (g.canonical.normalizedTitle === offer.normalizedTitle) {
          matchedGroup = g;
          break;
        }
      }
    }

    if (matchedGroup) {
      // Merge metadata & source link
      const existingSource = matchedGroup.sources.find(
        (s) => s.sourceId === offer.sourceId && s.originalUrl === offer.originalUrl
      );
      if (!existingSource) {
        const shouldPromotePrimary = scorePrimary(offer) > scorePrimary(matchedGroup.canonical);
        if (shouldPromotePrimary) {
          for (const s of matchedGroup.sources) s.isPrimary = false;
          matchedGroup.canonical = {
            ...matchedGroup.canonical,
            canonicalTitle: offer.canonicalTitle,
            claimUrl: offer.claimUrl,
            originalUrl: offer.originalUrl,
            sourceId: offer.sourceId,
            sourceName: offer.sourceName,
            coverUrl: offer.coverUrl || matchedGroup.canonical.coverUrl,
            endsAt: offer.endsAt || matchedGroup.canonical.endsAt,
            worth: offer.worth || matchedGroup.canonical.worth,
            description: offer.description || matchedGroup.canonical.description,
            instructions: offer.instructions || matchedGroup.canonical.instructions,
            regionRestrictions: offer.regionRestrictions || matchedGroup.canonical.regionRestrictions,
            isAuthoritative: offer.isAuthoritative,
          };
        } else {
          // Still backfill missing cover art / expiry / worth from secondary sources
          if (!matchedGroup.canonical.coverUrl && offer.coverUrl) {
            matchedGroup.canonical.coverUrl = offer.coverUrl;
          }
          if (!matchedGroup.canonical.endsAt && offer.endsAt) {
            matchedGroup.canonical.endsAt = offer.endsAt;
          }
          if (!matchedGroup.canonical.worth && offer.worth) {
            matchedGroup.canonical.worth = offer.worth;
          }
          if (!matchedGroup.canonical.description && offer.description) {
            matchedGroup.canonical.description = offer.description;
          }
        }

        matchedGroup.mergedExternalIds = { ...matchedGroup.mergedExternalIds, ...offer.externalIds };
        matchedGroup.sources.push({
          sourceId: offer.sourceId,
          sourceName: offer.sourceName,
          originalUrl: offer.originalUrl,
          claimUrl: offer.claimUrl,
          externalIds: offer.externalIds,
          isPrimary: shouldPromotePrimary,
          isAuthoritative: offer.isAuthoritative,
        });
      }
      continue;
    }

    // Create new canonical group
    const canonicalId = deterministicOfferId(offer);
    const newGroup: DedupCandidateGroup = {
      canonicalId,
      canonical: { ...offer },
      mergedExternalIds: { ...offer.externalIds },
      sources: [
        {
          sourceId: offer.sourceId,
          sourceName: offer.sourceName,
          originalUrl: offer.originalUrl,
          claimUrl: offer.claimUrl,
          externalIds: offer.externalIds,
          isPrimary: true,
          isAuthoritative: offer.isAuthoritative,
        },
      ],
      needsReview: false,
    };

    // Tier 4: Conservative fuzzy match flagged for manual review (never auto-merged blindly)
    if (offer.normalizedTitle.length >= 6) {
      for (const existing of groups) {
        if (existing.canonical.platform !== offer.platform) continue;
        if (existing.canonical.contentType !== offer.contentType) continue;
        const sim = diceSimilarity(existing.canonical.normalizedTitle, offer.normalizedTitle);
        if (sim >= 0.84 && sim < 1.0) {
          existing.needsReview = true;
          newGroup.needsReview = true;
          reviewProposals.push({
            leftCanonicalId: existing.canonicalId,
            rightCanonicalId: newGroup.canonicalId,
            similarityScore: Number(sim.toFixed(3)),
            reason: `Similar ${offer.platform} ${offer.contentType} titles (${Math.round(sim * 100)}% match)`,
          });
          break;
        }
      }
    }

    groups.push(newGroup);
  }

  return { groups, reviewProposals };
}

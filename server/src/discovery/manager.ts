import crypto from 'node:crypto';
import type { ClaimoraDatabase } from '../db/index.js';
import { logger } from '../logger.js';
import type { ImageCacheService } from '../services/imageCache.js';
import type { LibraryService } from '../services/libraryService.js';
import type { SettingsService } from '../services/settingsService.js';
import type {
  CanonicalOfferRecord,
  DedupReviewRecord,
  DiscoverySourceId,
  NormalizedOffer,
  OfferSourceLink,
  ProviderId,
  SourceHealthRecord,
} from '../types.js';
import type { DiscoveryAdapter } from './types.js';
import { deduplicateOffers } from './dedup.js';
import { computeOfferStatus } from './normalize.js';
import { epicStoreAdapter } from './adapters/epicStore.js';
import { steamStoreAdapter } from './adapters/steamStore.js';
import { gamerPowerAdapter } from './adapters/gamerpower.js';
import { freeGameFindingsAdapter } from './adapters/freegamefindings.js';
import { STOREFRONT_ADAPTERS } from './adapters/storefronts.js';

export class DiscoveryManager {
  private readonly adapters: DiscoveryAdapter[];
  private refreshing = false;
  private lastRefreshAt: string | null = null;

  constructor(
    private readonly db: ClaimoraDatabase,
    private readonly settings: SettingsService,
    private readonly library: LibraryService,
    private readonly imageCache: ImageCacheService,
    private readonly userAgent: string
  ) {
    this.adapters = [
      epicStoreAdapter,
      steamStoreAdapter,
      gamerPowerAdapter,
      freeGameFindingsAdapter,
      ...STOREFRONT_ADAPTERS,
    ];
    this.seedSourceHealth();
  }

  private seedSourceHealth(): void {
    const stmt = this.db.raw.prepare(`
      INSERT INTO source_health (source_id, source_name, enabled, last_status)
      VALUES (?, ?, ?, 'never')
      ON CONFLICT(source_id) DO NOTHING
    `);
    for (const a of this.adapters) {
      stmt.run(a.id, a.name, a.defaultEnabled ? 1 : 0);
    }
  }

  getAdapterMeta() {
    return this.adapters.map((a) => ({
      id: a.id,
      name: a.name,
      category: a.category,
      authoritative: a.authoritative,
      defaultEnabled: a.defaultEnabled,
      attribution: a.attribution ?? null,
    }));
  }

  isRefreshing(): boolean {
    return this.refreshing;
  }

  getLastRefreshAt(): string | null {
    return this.lastRefreshAt;
  }

  async refreshAll(): Promise<{ sourcesRun: number; rawOffers: number; canonicalOffers: number; errors: string[] }> {
    if (this.refreshing) {
      return { sourcesRun: 0, rawOffers: 0, canonicalOffers: this.countOffers(), errors: ['Refresh already in progress'] };
    }
    this.refreshing = true;
    const cfg = this.settings.get();
    const collected: NormalizedOffer[] = [];
    const errors: string[] = [];
    let sourcesRun = 0;

    try {
      await Promise.all(
        this.adapters.map(async (adapter) => {
          const isEnabled = cfg.discovery.enabledSources[adapter.id] ?? adapter.defaultEnabled;
          const isExcluded = cfg.filters.excludedSources.some((s) => s.toLowerCase() === adapter.id.toLowerCase());

          if (!isEnabled || isExcluded) {
            this.db.raw
              .prepare(`UPDATE source_health SET enabled = ?, last_status = 'disabled' WHERE source_id = ?`)
              .run(isEnabled ? 1 : 0, adapter.id);
            return;
          }

          sourcesRun++;
          const start = Date.now();
          try {
            const offers = await adapter.fetchOffers(this.userAgent);
            const latency = Date.now() - start;
            collected.push(...offers);
            const now = new Date().toISOString();
            this.db.raw
              .prepare(
                `UPDATE source_health SET
                  enabled = 1, last_run_at = ?, last_success_at = ?, last_status = 'ok',
                  last_error = NULL, offers_found = ?, latency_ms = ?
                 WHERE source_id = ?`
              )
              .run(now, now, offers.length, latency, adapter.id);
            logger.info('discovery', `Adapter "${adapter.name}" returned ${offers.length} offer(s) in ${latency}ms`);
          } catch (err) {
            const latency = Date.now() - start;
            const msg = err instanceof Error ? err.message : String(err);
            errors.push(`${adapter.name}: ${msg}`);
            this.db.raw
              .prepare(
                `UPDATE source_health SET
                  enabled = 1, last_run_at = ?, last_status = 'error', last_error = ?, latency_ms = ?
                 WHERE source_id = ?`
              )
              .run(new Date().toISOString(), msg, latency, adapter.id);
            // Isolate failing storefronts so one failure never breaks the rest of Claimora
            logger.warn('discovery', `Adapter "${adapter.name}" failed (isolated): ${msg}`);
          }
        })
      );

      const { groups, reviewProposals } = deduplicateOffers(collected);
      const now = new Date().toISOString();

      this.db.transaction(() => {
        const upsertCanonical = this.db.raw.prepare(`
          INSERT INTO canonical_offers (
            id, canonical_title, normalized_title, content_type, store, platform,
            primary_source_id, primary_source_name, primary_claim_url, primary_original_url,
            starts_at, ends_at, region_restrictions, cover_url, status, worth, description,
            instructions, external_ids_json, needs_review, base_game_title, first_seen_at, last_seen_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            canonical_title = excluded.canonical_title,
            primary_source_id = excluded.primary_source_id,
            primary_source_name = excluded.primary_source_name,
            primary_claim_url = excluded.primary_claim_url,
            primary_original_url = excluded.primary_original_url,
            ends_at = COALESCE(excluded.ends_at, canonical_offers.ends_at),
            region_restrictions = COALESCE(excluded.region_restrictions, canonical_offers.region_restrictions),
            cover_url = COALESCE(excluded.cover_url, canonical_offers.cover_url),
            status = excluded.status,
            worth = COALESCE(excluded.worth, canonical_offers.worth),
            description = COALESCE(excluded.description, canonical_offers.description),
            instructions = COALESCE(excluded.instructions, canonical_offers.instructions),
            external_ids_json = excluded.external_ids_json,
            needs_review = MAX(canonical_offers.needs_review, excluded.needs_review),
            last_seen_at = excluded.last_seen_at
        `);

        const upsertSource = this.db.raw.prepare(`
          INSERT INTO offer_sources (
            id, canonical_offer_id, source_id, source_name, original_url, claim_url,
            external_ids_json, is_primary, is_authoritative, discovered_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(canonical_offer_id, source_id, original_url) DO UPDATE SET
            claim_url = excluded.claim_url,
            is_primary = excluded.is_primary,
            is_authoritative = excluded.is_authoritative
        `);

        for (const g of groups) {
          const status = computeOfferStatus(g.canonical.endsAt);
          upsertCanonical.run(
            g.canonicalId,
            g.canonical.canonicalTitle,
            g.canonical.normalizedTitle,
            g.canonical.contentType,
            g.canonical.store,
            g.canonical.platform,
            g.canonical.sourceId,
            g.canonical.sourceName,
            g.canonical.claimUrl,
            g.canonical.originalUrl,
            g.canonical.startsAt,
            g.canonical.endsAt,
            g.canonical.regionRestrictions,
            g.canonical.coverUrl,
            status,
            g.canonical.worth,
            g.canonical.description,
            g.canonical.instructions,
            JSON.stringify(g.mergedExternalIds),
            g.needsReview ? 1 : 0,
            g.canonical.baseGameTitle,
            now,
            now
          );

          for (const s of g.sources) {
            const sid = crypto
              .createHash('sha1')
              .update(`${g.canonicalId}|${s.sourceId}|${s.originalUrl}`)
              .digest('hex')
              .slice(0, 20);
            upsertSource.run(
              sid,
              g.canonicalId,
              s.sourceId,
              s.sourceName,
              s.originalUrl,
              s.claimUrl,
              JSON.stringify(s.externalIds),
              s.isPrimary ? 1 : 0,
              s.isAuthoritative ? 1 : 0,
              now
            );
          }
        }

        const insertReview = this.db.raw.prepare(`
          INSERT INTO dedup_reviews (
            id, left_offer_id, right_offer_id, similarity_score, reason, status, created_at
          ) VALUES (?, ?, ?, ?, ?, 'pending', ?)
          ON CONFLICT(left_offer_id, right_offer_id) DO NOTHING
        `);
        for (const p of reviewProposals) {
          const [left, right] = [p.leftCanonicalId, p.rightCanonicalId].sort();
          insertReview.run(`rev_${crypto.createHash('sha1').update(`${left}|${right}`).digest('hex').slice(0, 12)}`, left, right, p.similarityScore, p.reason, now);
        }

        // Expire stale open-ended offers that disappeared from all upstream feeds for >48h
        if (groups.length > 0) {
          const staleCutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
          this.db.raw
            .prepare(`UPDATE canonical_offers SET status = 'expired' WHERE ends_at IS NULL AND last_seen_at < ? AND status != 'expired'`)
            .run(staleCutoff);
        }
      });

      this.lastRefreshAt = now;
      logger.info('discovery', `Discovery refresh complete: ${collected.length} raw -> ${groups.length} canonical offer(s), ${reviewProposals.length} review(s)`);
      return { sourcesRun, rawOffers: collected.length, canonicalOffers: groups.length, errors };
    } finally {
      this.refreshing = false;
    }
  }

  countOffers(): number {
    const r = this.db.raw.prepare('SELECT COUNT(*) as cnt FROM canonical_offers').get() as { cnt: number };
    return Number(r?.cnt ?? 0);
  }

  listOffers(filter?: {
    search?: string;
    store?: string;
    sourceId?: string;
    contentType?: string;
    status?: string;
    includeExpired?: boolean;
  }): CanonicalOfferRecord[] {
    const clauses: string[] = [];
    const params: any[] = [];

    if (!filter?.includeExpired && filter?.status !== 'expired') {
      clauses.push(`o.status != 'expired'`);
    }
    if (filter?.status && filter.status !== 'all') {
      clauses.push('o.status = ?');
      params.push(filter.status);
    }
    if (filter?.store && filter.store !== 'all') {
      clauses.push('LOWER(o.store) = LOWER(?)');
      params.push(filter.store);
    }
    if (filter?.contentType && filter.contentType !== 'all') {
      clauses.push('o.content_type = ?');
      params.push(filter.contentType);
    }
    if (filter?.search && filter.search.trim().length > 0) {
      clauses.push('LOWER(o.canonical_title) LIKE LOWER(?)');
      params.push(`%${filter.search.trim()}%`);
    }
    if (filter?.sourceId && filter.sourceId !== 'all') {
      clauses.push(`EXISTS (SELECT 1 FROM offer_sources os WHERE os.canonical_offer_id = o.id AND os.source_id = ?)`);
      params.push(filter.sourceId);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db.raw
      .prepare(
        `SELECT o.* FROM canonical_offers o
         ${where}
         ORDER BY
           CASE o.status WHEN 'ending_soon' THEN 0 WHEN 'active' THEN 1 ELSE 2 END,
           CASE WHEN o.ends_at IS NULL THEN 1 ELSE 0 END,
           o.ends_at ASC,
           o.last_seen_at DESC`
      )
      .all(...params) as any[];

    const sourceRows = this.db.raw.prepare('SELECT * FROM offer_sources ORDER BY is_primary DESC, source_name ASC').all() as any[];
    const sourcesByOffer = new Map<string, OfferSourceLink[]>();
    for (const s of sourceRows) {
      const list = sourcesByOffer.get(s.canonical_offer_id) ?? [];
      list.push({
        id: s.id,
        canonicalOfferId: s.canonical_offer_id,
        sourceId: s.source_id as DiscoverySourceId,
        sourceName: s.source_name,
        originalUrl: s.original_url,
        claimUrl: s.claim_url,
        externalIds: JSON.parse(s.external_ids_json || '{}'),
        isPrimary: Boolean(s.is_primary),
        isAuthoritative: Boolean(s.is_authoritative),
        discoveredAt: s.discovered_at,
      });
      sourcesByOffer.set(s.canonical_offer_id, list);
    }

    const ownedIndex = this.library.getOwnedIndex();
    const ledgerRows = this.db.raw
      .prepare(
        `SELECT c.offer_title, c.account_id, a.label, a.provider
         FROM claimed_entitlements c
         INNER JOIN accounts a ON a.id = c.account_id
         WHERE c.status = 'claimed'`
      )
      .all() as Array<{ offer_title: string; account_id: string; label: string; provider: ProviderId }>;

    const claimedByTitle = new Map<string, Array<{ accountId: string; label: string; provider: ProviderId; status: 'claimed' | 'owned' }>>();
    for (const l of ledgerRows) {
      const key = l.offer_title.toLowerCase();
      const arr = claimedByTitle.get(key) ?? [];
      arr.push({ accountId: l.account_id, label: l.label, provider: l.provider, status: 'claimed' });
      claimedByTitle.set(key, arr);
    }

    return rows.map((r) => {
      const owned = ownedIndex.get(r.normalized_title) ?? [];
      const claimed = claimedByTitle.get(String(r.canonical_title).toLowerCase()) ?? [];
      const mergedMap = new Map<string, { accountId: string; label: string; provider: ProviderId; status: 'claimed' | 'owned' }>();
      for (const x of owned) mergedMap.set(x.accountId, { ...x, status: 'owned' });
      for (const x of claimed) mergedMap.set(x.accountId, x);

      return {
        id: r.id,
        canonicalTitle: r.canonical_title,
        normalizedTitle: r.normalized_title,
        contentType: r.content_type,
        store: r.store,
        platform: r.platform,
        primarySourceId: r.primary_source_id,
        primarySourceName: r.primary_source_name,
        primaryClaimUrl: r.primary_claim_url,
        primaryOriginalUrl: r.primary_original_url,
        startsAt: r.starts_at ?? null,
        endsAt: r.ends_at ?? null,
        regionRestrictions: r.region_restrictions ?? null,
        coverUrl: r.cover_url ?? null,
        cachedCoverUrl: this.imageCache.toProxyUrl(r.cover_url),
        status: computeOfferStatus(r.ends_at),
        worth: r.worth ?? null,
        description: r.description ?? null,
        instructions: r.instructions ?? null,
        externalIds: JSON.parse(r.external_ids_json || '{}'),
        needsReview: Boolean(r.needs_review),
        baseGameTitle: r.base_game_title ?? null,
        sources: sourcesByOffer.get(r.id) ?? [],
        claimedOn: Array.from(mergedMap.values()),
        firstSeenAt: r.first_seen_at,
        lastSeenAt: r.last_seen_at,
      } satisfies CanonicalOfferRecord;
    });
  }

  getSourceHealth(): SourceHealthRecord[] {
    const rows = this.db.raw.prepare('SELECT * FROM source_health ORDER BY source_name ASC').all() as any[];
    return rows.map((r) => ({
      sourceId: r.source_id as DiscoverySourceId,
      sourceName: r.source_name,
      enabled: Boolean(r.enabled),
      lastRunAt: r.last_run_at ?? null,
      lastSuccessAt: r.last_success_at ?? null,
      lastStatus: r.last_status,
      lastError: r.last_error ?? null,
      offersFound: Number(r.offers_found ?? 0),
      latencyMs: r.latency_ms ?? null,
    }));
  }

  listPendingReviews(): DedupReviewRecord[] {
    const rows = this.db.raw
      .prepare(
        `SELECT r.*, l.canonical_title as left_title, l.store as left_store, l.primary_source_name as left_source,
                rg.canonical_title as right_title, rg.store as right_store, rg.primary_source_name as right_source
         FROM dedup_reviews r
         INNER JOIN canonical_offers l ON l.id = r.left_offer_id
         INNER JOIN canonical_offers rg ON rg.id = r.right_offer_id
         WHERE r.status = 'pending'
         ORDER BY r.similarity_score DESC`
      )
      .all() as any[];
    return rows.map((r) => ({
      id: r.id,
      leftOfferId: r.left_offer_id,
      leftTitle: r.left_title,
      leftStore: r.left_store,
      leftSource: r.left_source,
      rightOfferId: r.right_offer_id,
      rightTitle: r.right_title,
      rightStore: r.right_store,
      rightSource: r.right_source,
      similarityScore: Number(r.similarity_score),
      reason: r.reason,
      status: r.status,
      createdAt: r.created_at,
    }));
  }

  resolveReview(reviewId: string, action: 'merge' | 'dismiss'): boolean {
    const row = this.db.raw.prepare('SELECT * FROM dedup_reviews WHERE id = ?').get(reviewId) as any;
    if (!row) return false;
    this.db.transaction(() => {
      if (action === 'merge') {
        // Move all source links from right offer onto left offer, then delete right offer
        this.db.raw
          .prepare('UPDATE OR IGNORE offer_sources SET canonical_offer_id = ?, is_primary = 0 WHERE canonical_offer_id = ?')
          .run(row.left_offer_id, row.right_offer_id);
        this.db.raw.prepare('DELETE FROM canonical_offers WHERE id = ?').run(row.right_offer_id);
        this.db.raw.prepare('UPDATE canonical_offers SET needs_review = 0 WHERE id = ?').run(row.left_offer_id);
        this.db.raw.prepare(`UPDATE dedup_reviews SET status = 'merged' WHERE id = ?`).run(reviewId);
      } else {
        this.db.raw.prepare(`UPDATE dedup_reviews SET status = 'dismissed' WHERE id = ?`).run(reviewId);
        this.db.raw.prepare('UPDATE canonical_offers SET needs_review = 0 WHERE id IN (?, ?)').run(row.left_offer_id, row.right_offer_id);
      }
    });
    return true;
  }
}

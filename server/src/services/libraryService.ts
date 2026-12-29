import crypto from 'node:crypto';
import type { ClaimoraDatabase } from '../db/index.js';
import type { ContentType, OwnedGameRecord, ProviderId } from '../types.js';
import type { ImageCacheService } from './imageCache.js';

export interface UpsertOwnedGameInput {
  accountId: string;
  provider: ProviderId;
  store: string;
  platform: string;
  externalId: string;
  title: string;
  normalizedTitle: string;
  contentType: ContentType;
  coverUrl?: string | null;
  storeUrl?: string | null;
  acquiredAt?: string | null;
  metadata?: Record<string, unknown> | null;
}

export class LibraryService {
  constructor(
    private readonly db: ClaimoraDatabase,
    private readonly imageCache: ImageCacheService
  ) {}

  upsertGames(accountId: string, items: UpsertOwnedGameInput[]): number {
    const now = new Date().toISOString();
    let count = 0;
    const stmt = this.db.raw.prepare(`
      INSERT INTO owned_games (
        id, account_id, provider, store, platform, external_id, title, normalized_title,
        content_type, cover_url, store_url, acquired_at, metadata_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(account_id, store, external_id) DO UPDATE SET
        title = excluded.title,
        normalized_title = excluded.normalized_title,
        content_type = excluded.content_type,
        cover_url = COALESCE(excluded.cover_url, owned_games.cover_url),
        store_url = COALESCE(excluded.store_url, owned_games.store_url),
        acquired_at = COALESCE(owned_games.acquired_at, excluded.acquired_at),
        metadata_json = COALESCE(excluded.metadata_json, owned_games.metadata_json),
        updated_at = excluded.updated_at
    `);

    this.db.transaction(() => {
      for (const item of items) {
        const id = crypto
          .createHash('sha1')
          .update(`${accountId}|${item.store}|${item.externalId}`)
          .digest('hex')
          .slice(0, 20);
        stmt.run(
          id,
          accountId,
          item.provider,
          item.store,
          item.platform,
          item.externalId,
          item.title,
          item.normalizedTitle,
          item.contentType,
          item.coverUrl ?? null,
          item.storeUrl ?? null,
          item.acquiredAt ?? now,
          item.metadata ? JSON.stringify(item.metadata) : null,
          now
        );
        count++;
      }
    });
    return count;
  }

  query(opts: {
    accountId?: string;
    accountIds?: string[];
    store?: string;
    contentType?: string;
    search?: string;
    sort?: 'alpha_asc' | 'alpha_desc' | 'recent';
  }): { games: OwnedGameRecord[]; total: number; stores: string[] } {
    const clauses: string[] = [];
    const params: any[] = [];

    if (opts.accountId) {
      clauses.push('g.account_id = ?');
      params.push(opts.accountId);
    } else if (opts.accountIds && opts.accountIds.length > 0) {
      clauses.push(`g.account_id IN (${opts.accountIds.map(() => '?').join(',')})`);
      params.push(...opts.accountIds);
    }
    if (opts.store && opts.store !== 'all') {
      clauses.push('LOWER(g.store) = LOWER(?)');
      params.push(opts.store);
    }
    if (opts.contentType && opts.contentType !== 'all') {
      clauses.push('g.content_type = ?');
      params.push(opts.contentType);
    }
    if (opts.search && opts.search.trim().length > 0) {
      clauses.push('LOWER(g.title) LIKE LOWER(?)');
      params.push(`%${opts.search.trim()}%`);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const orderBy =
      opts.sort === 'alpha_desc'
        ? 'ORDER BY g.title COLLATE NOCASE DESC'
        : opts.sort === 'recent'
          ? 'ORDER BY COALESCE(g.acquired_at, g.updated_at) DESC, g.title COLLATE NOCASE ASC'
          : 'ORDER BY g.title COLLATE NOCASE ASC';

    const rows = this.db.raw
      .prepare(
        `SELECT g.*, a.label as account_label
         FROM owned_games g
         LEFT JOIN accounts a ON a.id = g.account_id
         ${where}
         ${orderBy}`
      )
      .all(...params) as any[];

    const storeRows = this.db.raw
      .prepare(`SELECT DISTINCT store FROM owned_games ORDER BY store COLLATE NOCASE ASC`)
      .all() as Array<{ store: string }>;

    const games: OwnedGameRecord[] = rows.map((r) => ({
      id: r.id,
      accountId: r.account_id,
      accountLabel: r.account_label ?? undefined,
      provider: r.provider as ProviderId,
      store: r.store,
      platform: r.platform,
      externalId: r.external_id,
      title: r.title,
      normalizedTitle: r.normalized_title,
      contentType: r.content_type as ContentType,
      coverUrl: r.cover_url ?? null,
      cachedCoverUrl: this.imageCache.toProxyUrl(r.cover_url),
      storeUrl: r.store_url ?? null,
      acquiredAt: r.acquired_at ?? null,
      metadataJson: r.metadata_json ?? null,
      updatedAt: r.updated_at,
    }));

    return {
      games,
      total: games.length,
      stores: storeRows.map((s) => s.store),
    };
  }

  getOwnedIndex(): Map<string, Array<{ accountId: string; label: string; provider: ProviderId }>> {
    const rows = this.db.raw
      .prepare(
        `SELECT g.normalized_title, g.store, g.account_id, a.label, a.provider
         FROM owned_games g
         INNER JOIN accounts a ON a.id = g.account_id`
      )
      .all() as Array<{ normalized_title: string; store: string; account_id: string; label: string; provider: ProviderId }>;

    const map = new Map<string, Array<{ accountId: string; label: string; provider: ProviderId }>>();
    for (const r of rows) {
      const key = `${r.normalized_title}`;
      const list = map.get(key) ?? [];
      if (!list.some((x) => x.accountId === r.account_id)) {
        list.push({ accountId: r.account_id, label: r.label, provider: r.provider });
      }
      map.set(key, list);
    }
    return map;
  }

  getTotalCount(): number {
    const row = this.db.raw.prepare('SELECT COUNT(*) as cnt FROM owned_games').get() as { cnt: number };
    return Number(row?.cnt ?? 0);
  }
}

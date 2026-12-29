import { useState, useEffect, useCallback, useMemo } from 'react';
import { RefreshCw, Search, ExternalLink, AlertTriangle, Sparkles, GitMerge, ChevronDown, ChevronUp } from 'lucide-react';
import { api } from '../api';
import type { CanonicalOfferRecord, DedupReviewRecord, SourceHealthRecord } from '../types';
import { GameCard } from '../components/GameCard';
import { EmptyState, SkeletonCard } from '../components/ui';

export function FreeGamesPage() {
  const [offers, setOffers] = useState<CanonicalOfferRecord[]>([]);
  const [stores, setStores] = useState<string[]>([]);
  const [sources, setSources] = useState<SourceHealthRecord[]>([]);
  const [reviews, setReviews] = useState<DedupReviewRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const [store, setStore] = useState('all');
  const [source, setSource] = useState('all');
  const [contentType, setContentType] = useState('all');
  const [status, setStatus] = useState('all');
  const [sortBy, setSortBy] = useState<'ending_soon' | 'newest' | 'alpha'>('ending_soon');
  const [showReviews, setShowReviews] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [offerRes, reviewRes] = await Promise.all([
        api.getOffers({ search, store, source, type: contentType, status }),
        api.getReviews(),
      ]);
      setOffers(offerRes.offers);
      setStores(offerRes.stores);
      setSources(offerRes.sources);
      setReviews(reviewRes.reviews);
    } finally {
      setLoading(false);
    }
  }, [search, store, source, contentType, status]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 160);
    return () => clearTimeout(t);
  }, [load]);

  const sortedOffers = useMemo(() => {
    const copy = [...offers];
    if (sortBy === 'alpha') {
      copy.sort((a, b) => a.canonicalTitle.localeCompare(b.canonicalTitle));
    } else if (sortBy === 'newest') {
      copy.sort((a, b) => b.firstSeenAt.localeCompare(a.firstSeenAt));
    } else {
      copy.sort((a, b) => {
        if (!a.endsAt && !b.endsAt) return 0;
        if (!a.endsAt) return 1;
        if (!b.endsAt) return -1;
        return Date.parse(a.endsAt) - Date.parse(b.endsAt);
      });
    }
    return copy;
  }, [offers, sortBy]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await api.refreshDiscovery();
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  const handleReview = async (id: string, action: 'merge' | 'dismiss') => {
    await api.resolveReview(id, action);
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Discover
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            <span className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>{sortedOffers.length}</span> deduplicated offers · primary claim link + interactive <code className="font-mono" style={{ color: 'var(--accent)' }}>+</code> source pills.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="vault-btn-primary inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh Feeds
        </button>
      </div>

      {/* Collapsible Fuzzy Review Queue */}
      {reviews.length > 0 && (
        <div
          className="overflow-hidden rounded-2xl"
          style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-border)' }}
        >
          <button
            type="button"
            onClick={() => setShowReviews((s) => !s)}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold"
            style={{ color: 'var(--accent)' }}
          >
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              {reviews.length} uncertain match{reviews.length > 1 ? 'es' : ''} waiting for manual review
            </span>
            {showReviews ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {showReviews && (
            <div className="space-y-2 border-t px-4 py-3" style={{ borderColor: 'var(--accent-border)' }}>
              {reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-xs"
                  style={{ background: 'var(--bg-surface-solid)', border: '1px solid var(--border-hairline)' }}
                >
                  <div>
                    <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      “{rev.leftTitle}”
                    </span>{' '}
                    <span style={{ color: 'var(--text-muted)' }}>({rev.leftSource})</span> ↔{' '}
                    <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      “{rev.rightTitle}”
                    </span>{' '}
                    <span style={{ color: 'var(--text-muted)' }}>({rev.rightSource})</span>
                    <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>{rev.reason}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleReview(rev.id, 'merge')}
                      className="vault-btn-accent inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold"
                    >
                      <GitMerge className="h-3 w-3" /> Merge
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReview(rev.id, 'dismiss')}
                      className="vault-btn-ghost rounded-full px-3 py-1 text-[11px]"
                    >
                      Keep Separate
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Sticky Glass Filter Toolbar */}
      <div className="vault-glass sticky top-[72px] z-30 space-y-3 rounded-2xl p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search free games, DLC, loot..."
              className="vault-input w-full rounded-full py-2 pl-10 pr-4 text-sm"
            />
          </div>

          <select value={store} onChange={(e) => setStore(e.target.value)} className="vault-input rounded-full px-3.5 py-2 text-xs">
            <option value="all">All Stores</option>
            {stores.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>

          <select value={contentType} onChange={(e) => setContentType(e.target.value)} className="vault-input rounded-full px-3.5 py-2 text-xs">
            <option value="all">All Types</option>
            <option value="game">Full Games</option>
            <option value="dlc">DLC</option>
            <option value="beta">Beta</option>
            <option value="loot">Loot</option>
          </select>

          <select value={status} onChange={(e) => setStatus(e.target.value)} className="vault-input rounded-full px-3.5 py-2 text-xs">
            <option value="all">Active</option>
            <option value="ending_soon">Ending Soon</option>
            <option value="expired">Expired</option>
          </select>

          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="vault-input rounded-full px-3.5 py-2 text-xs">
            <option value="ending_soon">Sort: Ending Soon</option>
            <option value="newest">Sort: Newest</option>
            <option value="alpha">Sort: A → Z</option>
          </select>
        </div>

        {/* Source Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSource('all')}
            className="rounded-full px-3 py-1 text-[11px] font-medium transition"
            style={{
              background: source === 'all' ? 'var(--btn-primary-bg)' : 'transparent',
              color: source === 'all' ? 'var(--btn-primary-fg)' : 'var(--text-secondary)',
              border: `1px solid ${source === 'all' ? 'transparent' : 'var(--border-hairline)'}`,
            }}
          >
            All Sources
          </button>
          {sources
            .filter((s) => s.enabled)
            .map((s) => {
              const active = source === s.sourceId;
              return (
                <button
                  key={s.sourceId}
                  type="button"
                  onClick={() => setSource(active ? 'all' : s.sourceId)}
                  className="rounded-full px-2.5 py-1 text-[11px] font-medium transition"
                  style={{
                    background: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    border: `1px solid ${active ? 'var(--accent-border)' : 'var(--border-hairline)'}`,
                  }}
                >
                  {s.sourceName}
                  <span className="ml-1.5 font-mono text-[10px] tabular-nums opacity-65">{s.offersFound}</span>
                </button>
              );
            })}
        </div>
      </div>

      {/* Storefront Gallery */}
      {loading ? (
        <div className="vault-grid-discover">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => <SkeletonCard key={i} />)}
        </div>
      ) : sortedOffers.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="No matching free offers"
          description="Try adjusting your filters or refresh feeds to fetch the latest deals from all connected storefronts."
          action={
            <button type="button" onClick={handleRefresh} className="vault-btn-primary rounded-full px-5 py-2.5 text-xs font-semibold">
              Refresh Feeds
            </button>
          }
        />
      ) : (
        <div className="vault-grid-discover">
          {sortedOffers.map((offer) => <GameCard key={offer.id} offer={offer} />)}
        </div>
      )}

      {/* Attribution */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 pt-4 text-xs"
        style={{ borderTop: '1px solid var(--border-hairline)', color: 'var(--text-muted)' }}
      >
        <span>Discovery includes community giveaway data from GamerPower.com (attributed per terms).</span>
        <a
          href="https://www.gamerpower.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 transition hover:opacity-80"
          style={{ color: 'var(--text-secondary)' }}
        >
          GamerPower.com <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </div>
  );
}

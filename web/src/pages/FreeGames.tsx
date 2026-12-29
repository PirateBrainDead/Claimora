import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Search, ExternalLink, AlertTriangle, Sparkles, GitMerge, X } from 'lucide-react';
import { api } from '../api';
import type { CanonicalOfferRecord, DedupReviewRecord, SourceHealthRecord } from '../types';
import { GameCard } from '../components/GameCard';
import { EmptyState } from '../components/ui';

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
    const t = setTimeout(() => void load(), 180);
    return () => clearTimeout(t);
  }, [load]);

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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Free Games & DLC Discovery</h2>
          <p className="text-sm text-slate-400">
            Cross-source deduplicated offers showing one canonical card with the primary claim URL and <code className="font-mono text-cyan-300">+</code> pills for every alternate source.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {reviews.length > 0 && (
            <button
              type="button"
              onClick={() => setShowReviews((s) => !s)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {reviews.length} Match Review{reviews.length > 1 ? 's' : ''}
            </button>
          )}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh Sources
          </button>
        </div>
      </div>

      {/* Fuzzy Match Manual Review Queue */}
      {showReviews && reviews.length > 0 && (
        <div className="space-y-2.5 rounded-2xl border border-amber-500/30 bg-[#121824] p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-amber-200">Uncertain Fuzzy Matches (Manual Review)</h3>
            <button type="button" onClick={() => setShowReviews(false)} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          {reviews.map((rev) => (
            <div key={rev.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#080b12]/80 p-3 text-xs">
              <div>
                <div className="font-medium text-slate-100">
                  “{rev.leftTitle}” <span className="text-slate-500">({rev.leftSource})</span> ↔ “{rev.rightTitle}”{' '}
                  <span className="text-slate-500">({rev.rightSource})</span>
                </div>
                <div className="mt-0.5 text-slate-400">{rev.reason}</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleReview(rev.id, 'merge')}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-500"
                >
                  <GitMerge className="h-3 w-3" /> Merge
                </button>
                <button
                  type="button"
                  onClick={() => handleReview(rev.id, 'dismiss')}
                  className="rounded-lg border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800"
                >
                  Keep Separate
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-800/90 bg-[#0f1522] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search free games, DLC, loot..."
              className="w-full rounded-xl border border-slate-700 bg-[#080b12] py-2 pl-9 pr-3 text-sm text-slate-100 outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={store}
            onChange={(e) => setStore(e.target.value)}
            className="rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500"
          >
            <option value="all">All Stores</option>
            {stores.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={contentType}
            onChange={(e) => setContentType(e.target.value)}
            className="rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500"
          >
            <option value="all">All Types</option>
            <option value="game">Full Games</option>
            <option value="dlc">DLC & Add-ons</option>
            <option value="beta">Betas / Playtests</option>
            <option value="loot">In-Game Loot</option>
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500"
          >
            <option value="all">Active & Ending Soon</option>
            <option value="ending_soon">Ending Soon (&lt;48h)</option>
            <option value="expired">Expired</option>
          </select>
        </div>

        {/* Source Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSource('all')}
            className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
              source === 'all' ? 'bg-indigo-500 text-white' : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
            }`}
          >
            All Sources ({offers.length})
          </button>
          {sources
            .filter((s) => s.enabled)
            .map((s) => (
              <button
                key={s.sourceId}
                type="button"
                onClick={() => setSource(source === s.sourceId ? 'all' : s.sourceId)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  source === s.sourceId
                    ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700/80 bg-[#080b12]/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                }`}
              >
                {s.sourceName}
                <span className="ml-1.5 font-mono text-[10px] opacity-70">{s.offersFound}</span>
              </button>
            ))}
        </div>
      </div>

      {/* Results Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div key={i} className="h-80 animate-pulse rounded-2xl border border-slate-800 bg-[#0f1522]" />
          ))}
        </div>
      ) : offers.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="No matching free offers found"
          description="Try clearing filters or click Refresh Sources to fetch the latest deals from Epic, Steam, GamerPower, r/FreeGameFindings, and storefront watchers."
          action={
            <button
              type="button"
              onClick={handleRefresh}
              className="rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400"
            >
              Refresh Sources
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {offers.map((offer) => (
            <GameCard key={offer.id} offer={offer} />
          ))}
        </div>
      )}

      {/* Required GamerPower Attribution */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-[#0f1522]/60 px-4 py-2.5 text-xs text-slate-400">
        <span>Community giveaway aggregation includes data from GamerPower.com (no API key required, attributed per terms).</span>
        <a
          href="https://www.gamerpower.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-indigo-300 hover:underline"
        >
          Visit GamerPower.com <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </div>
  );
}

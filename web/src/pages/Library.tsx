import { useState, useEffect, useCallback } from 'react';
import { Grid, List, Search, RefreshCw, Library as LibraryIcon, ExternalLink } from 'lucide-react';
import { api } from '../api';
import type { AccountRecord, OwnedGameRecord } from '../types';
import { CoverArt } from '../components/CoverArt';
import { ContentTypeBadge, EmptyState, StoreBadge } from '../components/ui';

export function LibraryPage({
  accounts,
  selectedAccountId,
  onSelectAccount,
  onRefreshAccount,
}: {
  accounts: AccountRecord[];
  selectedAccountId: string; // 'all' or specific account id
  onSelectAccount: (accountId: string) => void;
  onRefreshAccount: (account: AccountRecord) => Promise<void>;
}) {
  const [games, setGames] = useState<OwnedGameRecord[]>([]);
  const [stores, setStores] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [store, setStore] = useState('all');
  const [contentType, setContentType] = useState('all');
  const [sort, setSort] = useState<'alpha_asc' | 'alpha_desc' | 'recent'>('alpha_asc');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getLibrary({
        accountId: selectedAccountId,
        store,
        type: contentType,
        search,
        sort,
      });
      setGames(res.games);
      setStores(res.stores);
    } finally {
      setLoading(false);
    }
  }, [selectedAccountId, store, contentType, search, sort]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 150);
    return () => clearTimeout(t);
  }, [load]);

  const handleRefresh = async () => {
    setSyncing(true);
    try {
      if (selectedAccountId === 'all') {
        for (const a of accounts) {
          if (a.authStatus === 'connected') {
            await onRefreshAccount(a);
          }
        }
      } else {
        const acc = accounts.find((a) => a.id === selectedAccountId);
        if (acc) await onRefreshAccount(acc);
      }
      await load();
    } finally {
      setSyncing(false);
    }
  };

  const activeAccount = accounts.find((a) => a.id === selectedAccountId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">
            {activeAccount ? `${activeAccount.label} Library` : 'All Accounts Library'}
          </h2>
          <p className="text-sm text-slate-400">
            <span className="font-mono font-semibold text-indigo-300">{games.length}</span> owned item{games.length === 1 ? '' : 's'} · sorted alphabetically A–Z by default with cached cover art.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-slate-700 bg-[#0f1522] p-0.5">
            <button
              type="button"
              onClick={() => setView('grid')}
              aria-label="Grid view"
              className={`rounded-lg p-1.5 transition ${view === 'grid' ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-slate-200'}`}
            >
              <Grid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setView('list')}
              aria-label="List view"
              className={`rounded-lg p-1.5 transition ${view === 'list' ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-slate-200'}`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={syncing || accounts.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Refresh Library
          </button>
        </div>
      </div>

      {/* Account Filter Chips */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onSelectAccount('all')}
          className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
            selectedAccountId === 'all'
              ? 'bg-indigo-500 text-white shadow'
              : 'border border-slate-700 bg-[#0f1522] text-slate-300 hover:border-slate-500'
          }`}
        >
          All Accounts
        </button>
        {accounts.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => onSelectAccount(a.id)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              selectedAccountId === a.id
                ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                : 'border-slate-700 bg-[#0f1522] text-slate-300 hover:border-slate-500'
            }`}
          >
            <span>{a.label}</span>
            <span className="font-mono text-[10px] opacity-75">{a.gameCount}</span>
          </button>
        ))}
      </div>

      {/* Search & Filter Row */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-800/90 bg-[#0f1522] p-3.5">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search library by title..."
            className="w-full rounded-xl border border-slate-700 bg-[#080b12] py-2 pl-9 pr-3 text-sm text-slate-100 outline-none focus:border-indigo-500"
          />
        </div>
        <select
          value={store}
          onChange={(e) => setStore(e.target.value)}
          className="rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 text-xs text-slate-200"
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
          className="rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 text-xs text-slate-200"
        >
          <option value="all">All Types</option>
          <option value="game">Full Games</option>
          <option value="dlc">DLC</option>
          <option value="beta">Betas</option>
          <option value="loot">Loot</option>
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as any)}
          className="rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 text-xs text-slate-200"
        >
          <option value="alpha_asc">Sort: A → Z</option>
          <option value="alpha_desc">Sort: Z → A</option>
          <option value="recent">Sort: Recently Acquired</option>
        </select>
      </div>

      {/* Content */}
      {loading ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-56 animate-pulse rounded-2xl border border-slate-800 bg-[#0f1522]" />
          ))}
        </div>
      ) : games.length === 0 ? (
        <EmptyState
          icon={<LibraryIcon className="h-6 w-6" />}
          title="No owned games synced yet"
          description="Connect an Epic Games or Steam account and click Refresh Library to populate your alphabetical vault with cover art."
        />
      ) : view === 'grid' ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {games.map((g) => (
            <div
              key={g.id}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0f1522] transition hover:border-indigo-500/40"
            >
              <CoverArt title={g.title} src={g.cachedCoverUrl} fallbackSrc={g.coverUrl} />
              <div className="flex flex-1 flex-col p-3">
                <h3 className="line-clamp-2 text-sm font-semibold text-slate-100" title={g.title}>
                  {g.title}
                </h3>
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  <StoreBadge store={g.store} />
                  {g.contentType !== 'game' && <ContentTypeBadge type={g.contentType} />}
                </div>
                <div className="mt-auto flex items-center justify-between pt-2.5 text-[11px] text-slate-500">
                  <span className="truncate">{g.accountLabel || g.platform}</span>
                  <span>{g.acquiredAt ? new Date(g.acquiredAt).toLocaleDateString() : '—'}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-800/90 bg-[#0f1522]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Game</th>
                <th className="px-4 py-3">Store</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Acquired</th>
                <th className="px-4 py-3 text-right">Link</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {games.map((g) => (
                <tr key={g.id} className="hover:bg-slate-800/30">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-16 shrink-0 overflow-hidden rounded-md">
                        <CoverArt title={g.title} src={g.cachedCoverUrl} fallbackSrc={g.coverUrl} />
                      </div>
                      <span className="font-medium text-slate-100">{g.title}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5"><StoreBadge store={g.store} /></td>
                  <td className="px-4 py-2.5"><ContentTypeBadge type={g.contentType} /></td>
                  <td className="px-4 py-2.5 text-slate-300">{g.accountLabel || g.provider}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-400">
                    {g.acquiredAt ? new Date(g.acquiredAt).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {g.storeUrl ? (
                      <a href={g.storeUrl} target="_blank" rel="noopener noreferrer" className="inline-flex text-indigo-300 hover:text-indigo-200">
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

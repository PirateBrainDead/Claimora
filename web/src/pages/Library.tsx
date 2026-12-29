import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Grid,
  List,
  Search,
  RefreshCw,
  Library as LibraryIcon,
  ExternalLink,
  ArrowLeft,
  ChevronRight,
  Users,
  Layers,
} from 'lucide-react';
import { api } from '../api';
import type { AccountRecord, OwnedGameRecord } from '../types';
import { CoverArt } from '../components/CoverArt';
import { ContentTypeBadge, EmptyState, StatusBadge, StoreBadge } from '../components/ui';

interface DeduplicatedGame {
  key: string;
  primary: OwnedGameRecord;
  owners: Array<{ accountId: string; label: string }>;
}

export function LibraryPage({
  accounts,
  selectedAccountId,
  onSelectAccount,
  onRefreshAccount,
}: {
  accounts: AccountRecord[];
  selectedAccountId: string; // 'overview' | 'all' | specific account id
  onSelectAccount: (accountId: string) => void;
  onRefreshAccount: (account: AccountRecord) => Promise<void>;
}) {
  const [games, setGames] = useState<OwnedGameRecord[]>([]);
  const [stores, setStores] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState<string | null>(null);

  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [store, setStore] = useState('all');
  const [contentType, setContentType] = useState('all');
  const [sort, setSort] = useState<'alpha_asc' | 'alpha_desc' | 'recent'>('alpha_asc');

  const isOverview = !selectedAccountId || selectedAccountId === 'overview';
  const isAllUnique = selectedAccountId === 'all';
  const activeAccount = accounts.find((a) => a.id === selectedAccountId) ?? null;

  const epicAccounts = useMemo(() => accounts.filter((a) => a.provider === 'epic'), [accounts]);
  const steamAccounts = useMemo(() => accounts.filter((a) => a.provider === 'steam'), [accounts]);
  const otherAccounts = useMemo(() => accounts.filter((a) => a.provider !== 'epic' && a.provider !== 'steam'), [accounts]);

  const load = useCallback(async () => {
    if (isOverview) return;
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
  }, [isOverview, selectedAccountId, store, contentType, search, sort]);

  useEffect(() => {
    if (isOverview) return;
    const t = setTimeout(() => void load(), 120);
    return () => clearTimeout(t);
  }, [isOverview, load]);

  // Deduplicate games when viewing "All Unique Games" so the same title never renders twice
  const displayItems = useMemo<DeduplicatedGame[]>(() => {
    if (!isAllUnique) {
      return games.map((g) => ({
        key: g.id,
        primary: g,
        owners: g.accountLabel ? [{ accountId: g.accountId, label: g.accountLabel }] : [],
      }));
    }
    const map = new Map<string, DeduplicatedGame>();
    for (const g of games) {
      const k = `${g.store.toLowerCase()}|${g.normalizedTitle}|${g.contentType}`;
      const existing = map.get(k);
      const ownerLabel = g.accountLabel || g.accountId;
      if (existing) {
        if (!existing.owners.some((o) => o.accountId === g.accountId)) {
          existing.owners.push({ accountId: g.accountId, label: ownerLabel });
        }
        if (!existing.primary.coverUrl && g.coverUrl) existing.primary = g;
      } else {
        map.set(k, {
          key: k,
          primary: g,
          owners: [{ accountId: g.accountId, label: ownerLabel }],
        });
      }
    }
    return Array.from(map.values());
  }, [games, isAllUnique]);

  const handleRefreshOne = async (acc: AccountRecord) => {
    setSyncing(acc.id);
    try {
      await onRefreshAccount(acc);
      if (!isOverview) await load();
    } finally {
      setSyncing(null);
    }
  };

  const handleRefreshAll = async () => {
    setSyncing('all');
    try {
      for (const a of accounts) {
        if (a.authStatus === 'connected') {
          await onRefreshAccount(a);
        }
      }
      if (!isOverview) await load();
    } finally {
      setSyncing(null);
    }
  };

  // ---- OVERVIEW: Split Side-by-Side Epic Games / Steam Account Picker ----
  if (isOverview) {
    const renderProviderColumn = (
      title: string,
      subtitle: string,
      accentClass: string,
      badgeBg: string,
      badgeLabel: string,
      list: AccountRecord[]
    ) => (
      <section className={`flex flex-col rounded-2xl border bg-[#0f1522] p-5 ${accentClass}`}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`flex h-10 w-10 items-center justify-center rounded-xl text-xs font-bold tracking-wider ${badgeBg}`}>
              {badgeLabel}
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">{title}</h3>
              <p className="text-xs text-slate-400">
                {list.length} account{list.length === 1 ? '' : 's'} ·{' '}
                <span className="font-mono text-slate-200">{list.reduce((sum, a) => sum + a.gameCount, 0)}</span> games · {subtitle}
              </p>
            </div>
          </div>
        </div>

        {list.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-[#080b12]/50 px-4 py-10 text-center">
            <Users className="h-6 w-6 text-slate-600" />
            <div className="mt-2 text-xs font-medium text-slate-400">No {title} accounts linked yet</div>
            <div className="mt-0.5 text-[11px] text-slate-500">Add one from the Accounts tab to browse its library.</div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {list.map((acc) => (
              <div
                key={acc.id}
                className="group flex items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-[#080b12]/80 p-3.5 transition hover:border-indigo-400/50 hover:bg-[#121a2b]"
              >
                <button
                  type="button"
                  onClick={() => onSelectAccount(acc.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-slate-100 group-hover:text-white">
                        {acc.label}
                      </span>
                      <StatusBadge status={acc.authStatus} />
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                      <span className="font-mono text-indigo-300">{acc.gameCount} games</span>
                      <span>
                        Synced: {acc.lastLibrarySyncAt ? new Date(acc.lastLibrarySyncAt).toLocaleDateString() : 'Never'}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-indigo-300" />
                </button>

                <button
                  type="button"
                  onClick={() => void handleRefreshOne(acc)}
                  disabled={syncing === acc.id}
                  title={`Refresh ${acc.label} library`}
                  className="rounded-lg border border-slate-700/80 bg-slate-900 p-2 text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing === acc.id ? 'animate-spin' : ''}`} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    );

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">Owned Libraries</h2>
            <p className="text-sm text-slate-400">
              Split by storefront — click any account to view its full alphabetical game library without duplicates.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {accounts.length > 0 && (
              <button
                type="button"
                onClick={() => onSelectAccount('all')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0f1522] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-indigo-400/50"
              >
                <Layers className="h-3.5 w-3.5 text-indigo-300" />
                All Unique Games
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleRefreshAll()}
              disabled={syncing !== null || accounts.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing === 'all' ? 'animate-spin' : ''}`} />
              Refresh All
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {renderProviderColumn(
            'Epic Games Store',
            'Click account to browse',
            'border-indigo-500/25',
            'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-500/35',
            'EG',
            epicAccounts
          )}
          {renderProviderColumn(
            'Steam',
            'Click account to browse',
            'border-sky-500/25',
            'bg-sky-500/20 text-sky-200 ring-1 ring-sky-500/35',
            'ST',
            steamAccounts
          )}
        </div>

        {otherAccounts.length > 0 &&
          renderProviderColumn(
            'Other / Sandbox Accounts',
            'Mock or testing accounts',
            'border-emerald-500/25',
            'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/35',
            'MK',
            otherAccounts
          )}
      </div>
    );
  }

  // ---- ACCOUNT DETAIL OR DEDUPLICATED ALL UNIQUE VIEW ----
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => onSelectAccount('overview')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-300 transition hover:text-indigo-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Epic &amp; Steam Accounts
          </button>
          <h2 className="text-xl font-bold text-white">
            {activeAccount ? `${activeAccount.label}` : 'All Unique Games'}
          </h2>
          <p className="text-sm text-slate-400">
            <span className="font-mono font-semibold text-indigo-300">{displayItems.length}</span>{' '}
            {isAllUnique ? 'unique' : 'owned'} item{displayItems.length === 1 ? '' : 's'}
            {activeAccount ? ` · ${activeAccount.provider === 'epic' ? 'Epic Games Store' : activeAccount.provider === 'steam' ? 'Steam' : activeAccount.provider}` : ' · deduplicated across all accounts'}
            {' '}· sorted A–Z with cached cover art.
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
            onClick={() => (activeAccount ? void handleRefreshOne(activeAccount) : void handleRefreshAll())}
            disabled={syncing !== null}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Refresh Library
          </button>
        </div>
      </div>

      {/* Quick Account Switcher Chips */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onSelectAccount('all')}
          className={`rounded-full px-3 py-1 text-xs font-medium transition ${
            isAllUnique
              ? 'bg-indigo-500 text-white shadow'
              : 'border border-slate-700 bg-[#0f1522] text-slate-300 hover:border-slate-500'
          }`}
        >
          All Unique
        </button>
        {accounts.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => onSelectAccount(a.id)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
              selectedAccountId === a.id
                ? a.provider === 'steam'
                  ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                  : 'border-indigo-400/50 bg-indigo-500/20 text-indigo-200'
                : 'border-slate-700 bg-[#0f1522] text-slate-300 hover:border-slate-500'
            }`}
          >
            <span className="text-[10px] font-bold uppercase opacity-70">{a.provider === 'epic' ? 'EG' : a.provider === 'steam' ? 'ST' : 'MK'}</span>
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
      ) : displayItems.length === 0 ? (
        <EmptyState
          icon={<LibraryIcon className="h-6 w-6" />}
          title="No owned games found"
          description="Try clearing search/filters or click Refresh Library to sync this account."
        />
      ) : view === 'grid' ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {displayItems.map(({ key, primary: g, owners }) => (
            <div
              key={key}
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
                {isAllUnique && owners.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {owners.map((o) => (
                      <span
                        key={o.accountId}
                        className="max-w-full truncate rounded-md border border-slate-700/80 bg-[#080b12] px-1.5 py-0.5 text-[10px] text-slate-300"
                      >
                        {o.label}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="mt-auto flex items-center justify-between pt-2.5 text-[11px] text-slate-500">
                    <span className="truncate">{g.platform}</span>
                    <span>{g.acquiredAt ? new Date(g.acquiredAt).toLocaleDateString() : '—'}</span>
                  </div>
                )}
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
                <th className="px-4 py-3">{isAllUnique ? 'Owned On' : 'Acquired'}</th>
                <th className="px-4 py-3 text-right">Link</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {displayItems.map(({ key, primary: g, owners }) => (
                <tr key={key} className="hover:bg-slate-800/30">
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
                  <td className="px-4 py-2.5 text-slate-300">
                    {isAllUnique ? owners.map((o) => o.label).join(', ') : g.acquiredAt ? new Date(g.acquiredAt).toLocaleDateString() : '—'}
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

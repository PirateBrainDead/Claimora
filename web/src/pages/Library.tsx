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
import { ContentTypeBadge, EmptyState, SkeletonCard, StatusBadge, StoreBadge } from '../components/ui';

interface DeduplicatedGame {
  key: string;
  primary: OwnedGameRecord;
  owners: Array<{ accountId: string; label: string }>;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function LibraryPage({
  accounts,
  selectedAccountId,
  onSelectAccount,
  onRefreshAccount,
}: {
  accounts: AccountRecord[];
  selectedAccountId: string;
  onSelectAccount: (accountId: string) => void;
  onRefreshAccount: (account: AccountRecord) => Promise<void>;
}) {
  const [games, setGames] = useState<OwnedGameRecord[]>([]);
  const [stores, setStores] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState<string | null>(null);

  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [letter, setLetter] = useState<string>('ALL');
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
      const res = await api.getLibrary({ accountId: selectedAccountId, store, type: contentType, search, sort });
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

  useEffect(() => {
    setLetter('ALL');
  }, [selectedAccountId]);

  const displayItems = useMemo<DeduplicatedGame[]>(() => {
    let base: DeduplicatedGame[];
    if (!isAllUnique) {
      base = games.map((g) => ({
        key: g.id,
        primary: g,
        owners: g.accountLabel ? [{ accountId: g.accountId, label: g.accountLabel }] : [],
      }));
    } else {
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
          map.set(k, { key: k, primary: g, owners: [{ accountId: g.accountId, label: ownerLabel }] });
        }
      }
      base = Array.from(map.values());
    }

    if (letter === 'ALL') return base;
    if (letter === '#') return base.filter((item) => !/^[a-z]/i.test(item.primary.title.trim()));
    return base.filter((item) => item.primary.title.trim().toUpperCase().startsWith(letter));
  }, [games, isAllUnique, letter]);

  const availableLetters = useMemo(() => {
    const set = new Set<string>();
    for (const g of games) {
      const ch = g.title.trim()[0]?.toUpperCase() ?? '';
      if (/[A-Z]/.test(ch)) set.add(ch);
      else if (ch) set.add('#');
    }
    return set;
  }, [games]);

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
        if (a.authStatus === 'connected') await onRefreshAccount(a);
      }
      if (!isOverview) await load();
    } finally {
      setSyncing(null);
    }
  };

  // ---- OVERVIEW: Split Side-by-Side Epic Games / Steam ----
  if (isOverview) {
    const renderColumn = (title: string, dotColor: string, wash: string, list: AccountRecord[]) => (
      <section className="vault-glass relative overflow-hidden rounded-3xl p-6">
        <div className="pointer-events-none absolute inset-0" style={{ background: wash }} />
        <div className="relative z-10 mb-5 flex items-center justify-between pb-3" style={{ borderBottom: '1px solid var(--border-hairline)' }}>
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: dotColor }} />
            <h3 className="font-display text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</h3>
          </div>
          <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {list.length} account{list.length === 1 ? '' : 's'} · {list.reduce((s, a) => s + a.gameCount, 0)} games
          </span>
        </div>

        {list.length === 0 ? (
          <div className="relative z-10 flex flex-col items-center justify-center rounded-2xl py-12 text-center" style={{ background: 'var(--bg-input)', border: '1px dashed var(--border-hairline)' }}>
            <Users className="h-6 w-6" style={{ color: 'var(--text-muted)' }} />
            <div className="mt-2 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>No {title} accounts linked</div>
          </div>
        ) : (
          <div className="relative z-10 space-y-2.5">
            {list.map((acc) => (
              <div
                key={acc.id}
                className="vault-card-interactive group flex items-center justify-between gap-3 rounded-2xl p-4"
                style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}
              >
                <button
                  type="button"
                  onClick={() => onSelectAccount(acc.id)}
                  className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                >
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-display text-sm font-bold"
                    style={{ background: 'var(--bg-elevated)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)' }}
                  >
                    {acc.label.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-display text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {acc.label}
                      </span>
                      <StatusBadge status={acc.authStatus} />
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      <span style={{ color: 'var(--accent)' }}>{acc.gameCount} games</span>
                      <span>Synced {acc.lastLibrarySyncAt ? new Date(acc.lastLibrarySyncAt).toLocaleDateString() : 'never'}</span>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 transition group-hover:translate-x-1" style={{ color: 'var(--text-muted)' }} />
                </button>
                <button
                  type="button"
                  onClick={() => void handleRefreshOne(acc)}
                  disabled={syncing === acc.id}
                  title={`Refresh ${acc.label}`}
                  className="vault-btn-ghost flex h-9 w-9 items-center justify-center rounded-full disabled:opacity-50"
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
      <div className="space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Library
            </h2>
            <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
              Click any account to explore its shelf alphabetically with cached cover art.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {accounts.length > 0 && (
              <button
                type="button"
                onClick={() => onSelectAccount('all')}
                className="vault-btn-ghost inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium"
              >
                <Layers className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                All Unique Games
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleRefreshAll()}
              disabled={syncing !== null || accounts.length === 0}
              className="vault-btn-primary inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing === 'all' ? 'animate-spin' : ''}`} />
              Refresh All
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {renderColumn('Epic Games', '#e4e4e7', 'linear-gradient(135deg, var(--epic-tint) 0%, transparent 50%)', epicAccounts)}
          {renderColumn('Steam', '#38bdf8', 'linear-gradient(135deg, var(--steam-tint) 0%, transparent 50%)', steamAccounts)}
        </div>

        {otherAccounts.length > 0 &&
          renderColumn('Other / Sandbox', '#10b981', 'linear-gradient(135deg, rgba(16,185,129,0.08) 0%, transparent 50%)', otherAccounts)}
      </div>
    );
  }

  // ---- SHELF DETAIL VIEW ----
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => onSelectAccount('overview')}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium transition hover:opacity-80"
            style={{ color: 'var(--accent)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Libraries
          </button>
          <h2 className="font-display text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {activeAccount ? activeAccount.label : 'All Unique Games'}
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {displayItems.length}
            </span>{' '}
            {isAllUnique ? 'unique titles deduplicated across accounts' : 'owned titles'} · A–Z sorted.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-full p-0.5" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}>
            <button
              type="button"
              onClick={() => setView('grid')}
              aria-label="Grid view"
              className="rounded-full p-2 transition"
              style={view === 'grid' ? { background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)' } : { color: 'var(--text-muted)' }}
            >
              <Grid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setView('list')}
              aria-label="List view"
              className="rounded-full p-2 transition"
              style={view === 'list' ? { background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)' } : { color: 'var(--text-muted)' }}
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => (activeAccount ? void handleRefreshOne(activeAccount) : void handleRefreshAll())}
            disabled={syncing !== null}
            className="vault-btn-primary inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Sticky Toolbar + A-Z Jump Bar */}
      <div className="vault-glass sticky top-[72px] z-30 space-y-3 rounded-2xl p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search titles..."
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
            <option value="beta">Betas</option>
            <option value="loot">Loot</option>
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as any)} className="vault-input rounded-full px-3.5 py-2 text-xs">
            <option value="alpha_asc">A → Z</option>
            <option value="alpha_desc">Z → A</option>
            <option value="recent">Recent</option>
          </select>
        </div>

        {/* A–Z Jump Strip */}
        <div className="flex flex-wrap items-center gap-1">
          {['ALL', '#', ...ALPHABET].map((ch) => {
            const active = letter === ch;
            const has = ch === 'ALL' || availableLetters.has(ch);
            return (
              <button
                key={ch}
                type="button"
                disabled={!has}
                onClick={() => setLetter(ch)}
                className="h-6 min-w-[24px] rounded-md px-1.5 font-mono text-[10px] font-medium transition disabled:opacity-25"
                style={{
                  background: active ? 'var(--accent)' : 'transparent',
                  color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                }}
              >
                {ch}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="vault-grid-library">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => <SkeletonCard key={i} />)}
        </div>
      ) : displayItems.length === 0 ? (
        <EmptyState
          icon={<LibraryIcon className="h-6 w-6" />}
          title="No games match this view"
          description="Try clearing your search or letter filter."
        />
      ) : view === 'grid' ? (
        <div className="vault-grid-library">
          {displayItems.map(({ key, primary: g, owners }) => (
            <div key={key} className="vault-glass vault-card-interactive group flex flex-col overflow-hidden rounded-2xl">
              <div className="relative overflow-hidden">
                <CoverArt
                  title={g.title}
                  src={g.cachedCoverUrl}
                  fallbackSrc={g.coverUrl}
                  className="transition duration-500 group-hover:scale-[1.05]"
                />
                <div className="pointer-events-none absolute inset-0" style={{ background: 'linear-gradient(180deg, transparent 55%, rgba(9,9,11,0.72) 100%)' }} />
              </div>
              <div className="flex flex-1 flex-col p-3.5">
                <h3 className="line-clamp-2 font-display text-sm font-semibold leading-snug" style={{ color: 'var(--text-primary)' }} title={g.title}>
                  {g.title}
                </h3>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <StoreBadge store={g.store} />
                  {g.contentType !== 'game' && <ContentTypeBadge type={g.contentType} />}
                </div>
                {isAllUnique && owners.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {owners.map((o) => (
                      <span
                        key={o.accountId}
                        className="max-w-full truncate rounded-full px-2 py-0.5 text-[10px]"
                        style={{ background: 'var(--bg-input)', color: 'var(--text-muted)', border: '1px solid var(--border-hairline)' }}
                      >
                        {o.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="vault-glass overflow-x-auto rounded-2xl">
          <table className="w-full text-left text-xs">
            <thead className="font-mono text-[10px] uppercase tracking-widest" style={{ borderBottom: '1px solid var(--border-hairline)', color: 'var(--text-muted)' }}>
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Store</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">{isAllUnique ? 'Owned On' : 'Synced'}</th>
                <th className="px-4 py-3 text-right">Store</th>
              </tr>
            </thead>
            <tbody>
              {displayItems.map(({ key, primary: g, owners }) => (
                <tr key={key} className="transition hover:bg-white/[0.03]" style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-16 shrink-0 overflow-hidden rounded-lg">
                        <CoverArt title={g.title} src={g.cachedCoverUrl} fallbackSrc={g.coverUrl} />
                      </div>
                      <span className="font-display text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{g.title}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5"><StoreBadge store={g.store} /></td>
                  <td className="px-4 py-2.5"><ContentTypeBadge type={g.contentType} /></td>
                  <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                    {isAllUnique ? owners.map((o) => o.label).join(', ') : g.acquiredAt ? new Date(g.acquiredAt).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {g.storeUrl ? (
                      <a href={g.storeUrl} target="_blank" rel="noopener noreferrer" className="inline-flex transition hover:opacity-75" style={{ color: 'var(--accent)' }}>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : '—'}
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

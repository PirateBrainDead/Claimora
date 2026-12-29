import {
  Play,
  RefreshCw,
  ShieldAlert,
  ExternalLink,
  CheckCircle2,
  ArrowUpRight,
} from 'lucide-react';
import type { DashboardPayload, ProviderId } from '../types';
import { SpotlightHero } from '../components/SpotlightHero';
import { GameCard } from '../components/GameCard';
import { SkeletonCard, StatusBadge } from '../components/ui';

export function DashboardPage({
  data,
  loading,
  onRunJob,
  onRefreshDiscovery,
  onNavigate,
  onReconnectAccount,
}: {
  data: DashboardPayload | null;
  loading: boolean;
  onRunJob: (scope: 'all' | 'provider', provider?: ProviderId, dryRun?: boolean) => void;
  onRefreshDiscovery: () => void;
  onNavigate: (page: string, opts?: { accountId?: string }) => void;
  onReconnectAccount: (accountId: string) => void;
}) {
  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="cover-shimmer h-[360px] w-full rounded-[2rem]" />
        <div className="cover-shimmer h-20 w-full rounded-2xl" />
        <div className="vault-grid-discover">
          {[1, 2, 3, 4].map((i) => <SkeletonCard key={i} />)}
        </div>
      </div>
    );
  }
  if (!data) return null;

  const { metrics } = data;
  const featuredOffer = data.endingSoon[0] ?? null;
  const secondaryOffers = data.endingSoon.slice(1, 5);
  const nextRunText = data.nextScheduledRunAt
    ? new Date(data.nextScheduledRunAt).toLocaleString(undefined, {
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Manual only';

  return (
    <div className="space-y-8">
      {/* Cinematic Spotlight Hero */}
      {featuredOffer ? (
        <SpotlightHero offer={featuredOffer} onExploreAll={() => onNavigate('freegames')} />
      ) : (
        <section className="vault-glass flex flex-col justify-between gap-6 rounded-[2rem] p-8 sm:flex-row sm:items-center lg:p-10">
          <div>
            <div
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em]"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              Claimora Vault
            </div>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl" style={{ color: 'var(--text-primary)' }}>
              Your Free Game Vault
            </h2>
            <p className="mt-2 max-w-xl text-sm" style={{ color: 'var(--text-secondary)' }}>
              Discover deduplicated free games across 12 sources, claim once per account, and browse your owned shelves alphabetically.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('freegames')}
            className="vault-btn-primary shrink-0 rounded-full px-6 py-3 text-sm font-semibold"
          >
            Explore Free Games
          </button>
        </section>
      )}

      {/* Slim Horizontal Glass KPI Strip + Action Pills */}
      <div className="vault-glass flex flex-col justify-between gap-4 rounded-2xl p-4 lg:flex-row lg:items-center lg:px-6">
        <div
          className="grid grid-cols-2 gap-4 sm:flex sm:flex-wrap sm:items-center sm:gap-0 sm:divide-x"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="sm:pr-7">
            <div className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Active Offers
            </div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {metrics.activeFreeOffers}
              </span>
              {metrics.endingSoonCount > 0 && (
                <span className="font-mono text-[11px]" style={{ color: 'var(--accent)' }}>
                  {metrics.endingSoonCount} urgent
                </span>
              )}
            </div>
          </div>

          <div className="sm:px-7">
            <div className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Connected
            </div>
            <div className="mt-0.5 font-mono text-2xl font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {metrics.connectedAccounts}
              <span className="text-base" style={{ color: 'var(--text-muted)' }}>/{metrics.totalAccounts}</span>
            </div>
          </div>

          <div className="sm:px-7">
            <div className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Total Vault
            </div>
            <div className="mt-0.5 font-mono text-2xl font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {metrics.totalOwnedGames}
            </div>
          </div>

          <div className="sm:pl-7">
            <div className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Next Run
            </div>
            <div className="mt-1 font-mono text-sm font-medium tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {nextRunText}
            </div>
          </div>
        </div>

        {/* Inline Action Quick Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onRunJob('all', undefined, false)}
            className="vault-btn-accent inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
          >
            <Play className="h-3.5 w-3.5" />
            Run All
          </button>
          <button
            type="button"
            onClick={() => onRunJob('provider', 'epic', false)}
            className="vault-btn-ghost rounded-full px-3.5 py-2 text-xs font-medium"
          >
            Run Epic
          </button>
          <button
            type="button"
            onClick={() => onRunJob('provider', 'steam', false)}
            className="vault-btn-ghost rounded-full px-3.5 py-2 text-xs font-medium"
          >
            Run Steam
          </button>
          <button
            type="button"
            onClick={() => onRefreshDiscovery()}
            disabled={data.discoveryRefreshing}
            className="vault-btn-ghost inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${data.discoveryRefreshing ? 'animate-spin' : ''}`} />
            Sync Feeds
          </button>
        </div>
      </div>

      {/* Attention Required Strip */}
      {data.needsAttention.length > 0 && (
        <section
          className="rounded-2xl p-4"
          style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-border)' }}
        >
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
            <ShieldAlert className="h-4 w-4" />
            Needs Reconnection ({data.needsAttention.length})
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {data.needsAttention.map((acc) => (
              <div
                key={acc.id}
                className="flex items-center justify-between gap-3 rounded-xl px-4 py-3"
                style={{ background: 'var(--bg-surface-solid)', border: '1px solid var(--border-hairline)' }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {acc.label}
                    </span>
                    <StatusBadge status={acc.authStatus} />
                  </div>
                  <p className="mt-0.5 truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                    {acc.authMessage || 'Authentication required'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onReconnectAccount(acc.id)}
                  className="vault-btn-accent shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                >
                  Reconnect
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Asymmetric Bento Section */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Ending Soon Grid (8 cols) */}
        <section className="space-y-4 xl:col-span-8">
          <div className="flex items-end justify-between">
            <div>
              <h3 className="font-display text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                Ending Soon
              </h3>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Time-sensitive free offers curated across all active storefronts
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('freegames')}
              className="inline-flex items-center gap-1 text-xs font-medium transition hover:opacity-80"
              style={{ color: 'var(--accent)' }}
            >
              View all {metrics.activeFreeOffers} <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {secondaryOffers.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {secondaryOffers.map((offer) => (
                <GameCard key={offer.id} offer={offer} />
              ))}
            </div>
          ) : (
            <div className="vault-glass rounded-2xl p-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              Visit <strong>Discover</strong> to browse all {metrics.activeFreeOffers} active free offers.
            </div>
          )}
        </section>

        {/* Right: Activity Timeline + Source Health (4 cols) */}
        <aside className="space-y-6 xl:col-span-4">
          <section className="vault-glass rounded-2xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Recent Activity
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('activity')}
                className="text-xs font-medium transition hover:opacity-80"
                style={{ color: 'var(--accent)' }}
              >
                Full log
              </button>
            </div>
            {data.recentJobs.length === 0 ? (
              <div className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                No claim runs yet.
              </div>
            ) : (
              <div className="space-y-3">
                {data.recentJobs.slice(0, 5).map((job) => (
                  <div
                    key={job.id}
                    className="flex items-start justify-between gap-3 pb-3 last:pb-0"
                    style={{ borderBottom: '1px solid var(--border-hairline)' }}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <CheckCircle2
                        className={`mt-0.5 h-4 w-4 shrink-0 ${job.status === 'running' ? 'animate-pulse' : ''}`}
                        style={{
                          color:
                            job.status === 'failed'
                              ? '#f43f5e'
                              : job.status === 'completed_with_errors'
                                ? '#f59e0b'
                                : job.status === 'running'
                                  ? 'var(--accent)'
                                  : '#10b981',
                        }}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold capitalize" style={{ color: 'var(--text-primary)' }}>
                          {job.trigger.replace(/_/g, ' ')} {job.scopeProvider ? `· ${job.scopeProvider}` : ''}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {new Date(job.startedAt).toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {job.claimedCount}c / {job.alreadyOwnedCount}o
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="vault-glass rounded-2xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Discovery Sources
              </h3>
              <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {metrics.healthySources}/{metrics.enabledSources}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {data.sourceHealth.map((s) => (
                <div key={s.sourceId} className="flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{
                        background:
                          s.lastStatus === 'ok'
                            ? '#10b981'
                            : s.lastStatus === 'error'
                              ? '#f43f5e'
                              : '#52525b',
                      }}
                    />
                    <span className="truncate" style={{ color: s.enabled ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                      {s.sourceName}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {s.lastStatus === 'disabled' ? 'off' : s.lastStatus === 'error' ? 'err' : s.offersFound}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>

      {/* Subtle Attribution Footer */}
      <footer
        className="flex flex-wrap items-center justify-between gap-2 pt-4 text-xs"
        style={{ borderTop: '1px solid var(--border-hairline)', color: 'var(--text-muted)' }}
      >
        <span className="font-mono">Claimora v{data.version} · {data.vault.algorithm}</span>
        <a
          href={data.attribution.gamerpower.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 transition hover:opacity-80"
          style={{ color: 'var(--text-secondary)' }}
        >
          {data.attribution.gamerpower.label}
          <ExternalLink className="h-3 w-3" />
        </a>
      </footer>
    </div>
  );
}

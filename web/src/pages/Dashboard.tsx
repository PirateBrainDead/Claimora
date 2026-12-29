import {
  Play,
  RefreshCw,
  ShieldAlert,
  Clock,
  Sparkles,
  Library,
  Users,
  CheckCircle2,
  ExternalLink,
  Lock,
} from 'lucide-react';
import type { DashboardPayload, ProviderId } from '../types';
import { GameCard } from '../components/GameCard';
import { StatusBadge } from '../components/ui';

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
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl border border-slate-800 bg-[#0f1522]" />
        ))}
      </div>
    );
  }
  if (!data) return null;

  const { metrics } = data;
  const nextRunText = data.nextScheduledRunAt
    ? new Date(data.nextScheduledRunAt).toLocaleString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Manual only';

  return (
    <div className="space-y-6">
      {/* Top Action Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800/90 bg-gradient-to-br from-[#101829] via-[#0f1522] to-[#0c1220] p-5 lg:flex-row lg:items-center">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-300">
            <Lock className="h-3 w-3" />
            {data.vault.algorithm} · Key {data.vault.keyFingerprint}
          </div>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-white">Welcome to Claimora</h2>
          <p className="mt-1 text-sm text-slate-400">
            Multi-account free game discovery, idempotent claiming, and unified library vault ({data.timezone}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onRunJob('all', undefined, false)}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-950/50 transition hover:bg-indigo-400"
          >
            <Play className="h-3.5 w-3.5" />
            Run All Accounts
          </button>
          <button
            type="button"
            onClick={() => onRunJob('provider', 'epic', false)}
            className="rounded-xl border border-slate-700 bg-slate-900/70 px-3 py-2.5 text-xs font-medium text-slate-200 transition hover:border-indigo-400/40"
          >
            Run Epic
          </button>
          <button
            type="button"
            onClick={() => onRunJob('provider', 'steam', false)}
            className="rounded-xl border border-slate-700 bg-slate-900/70 px-3 py-2.5 text-xs font-medium text-slate-200 transition hover:border-sky-400/40"
          >
            Run Steam
          </button>
          <button
            type="button"
            onClick={() => onRefreshDiscovery()}
            disabled={data.discoveryRefreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/70 px-3 py-2.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/40 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${data.discoveryRefreshing ? 'animate-spin' : ''}`} />
            Sync Feeds
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-800/90 bg-[#0f1522] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Active Free Offers</span>
            <Sparkles className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-white">{metrics.activeFreeOffers}</span>
            {metrics.endingSoonCount > 0 && (
              <span className="text-xs font-medium text-amber-300">{metrics.endingSoonCount} ending soon</span>
            )}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {metrics.healthySources}/{metrics.enabledSources} sources healthy
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-[#0f1522] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Connected Accounts</span>
            <Users className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-white">
              {metrics.connectedAccounts}
              <span className="text-lg text-slate-500">/{metrics.totalAccounts}</span>
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {metrics.needsAttentionCount > 0
              ? `${metrics.needsAttentionCount} need reconnection`
              : 'All linked sessions healthy'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-[#0f1522] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Owned Vault</span>
            <Library className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 font-mono text-3xl font-bold text-white">{metrics.totalOwnedGames}</div>
          <div className="mt-2 text-xs text-slate-500">
            {metrics.claimedToday} claimed today · {metrics.claimedAllTime} all time
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-[#0f1522] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Next Scheduled Run</span>
            <Clock className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="mt-2 text-lg font-semibold text-white">{nextRunText}</div>
          <div className="mt-2 text-xs text-slate-500">
            Last run: {data.lastJob?.summary || 'No runs recorded yet'}
          </div>
        </div>
      </div>

      {/* Attention Required */}
      {data.needsAttention.length > 0 && (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-amber-200">
            <ShieldAlert className="h-4 w-4" />
            Accounts Requiring Attention
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {data.needsAttention.map((acc) => (
              <div
                key={acc.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/20 bg-[#0f1522]/90 p-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-100">{acc.label}</span>
                    <StatusBadge status={acc.authStatus} />
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-400">{acc.authMessage || 'Authentication required'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onReconnectAccount(acc.id)}
                  className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  Reconnect
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Last Run & Source Health Split */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-800/90 bg-[#0f1522] p-4 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">Recent Claim Jobs</h3>
            <button
              type="button"
              onClick={() => onNavigate('activity')}
              className="text-xs font-medium text-indigo-300 hover:text-indigo-200"
            >
              View full activity
            </button>
          </div>
          {data.recentJobs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 px-4 py-8 text-center text-xs text-slate-400">
              No claim jobs have run yet. Add an account and click <strong>Run All Accounts</strong> to start.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {data.recentJobs.slice(0, 5).map((job) => (
                <div key={job.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2
                      className={`h-4 w-4 ${
                        job.status === 'failed'
                          ? 'text-rose-400'
                          : job.status === 'completed_with_errors'
                            ? 'text-amber-400'
                            : job.status === 'running'
                              ? 'animate-pulse text-cyan-400'
                              : 'text-emerald-400'
                      }`}
                    />
                    <div>
                      <div className="font-medium text-slate-200">
                        {job.trigger.replace('_', ' ')} {job.scopeProvider ? `(${job.scopeProvider})` : ''}
                        {job.dryRun && <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-amber-300">DRY RUN</span>}
                      </div>
                      <div className="text-slate-500">{new Date(job.startedAt).toLocaleString()}</div>
                    </div>
                  </div>
                  <div className="font-mono text-slate-300">{job.summary || job.status}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-800/90 bg-[#0f1522] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">Discovery Sources</h3>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="text-xs font-medium text-indigo-300 hover:text-indigo-200"
            >
              Configure
            </button>
          </div>
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {data.sourceHealth.map((s) => (
              <div key={s.sourceId} className="flex items-center justify-between rounded-lg bg-[#080b12]/70 px-3 py-1.5 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      s.lastStatus === 'ok'
                        ? 'bg-emerald-400'
                        : s.lastStatus === 'error'
                          ? 'bg-rose-400'
                          : s.lastStatus === 'disabled'
                            ? 'bg-slate-600'
                            : 'bg-slate-500'
                    }`}
                  />
                  <span className="truncate text-slate-200">{s.sourceName}</span>
                </div>
                <span className="font-mono text-[11px] text-slate-400">
                  {s.lastStatus === 'disabled' ? 'off' : s.lastStatus === 'error' ? 'err' : `${s.offersFound}`}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Ending Soon Highlight */}
      {data.endingSoon.length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-100">Ending Soon</h3>
            <button
              type="button"
              onClick={() => onNavigate('freegames')}
              className="text-xs font-medium text-indigo-300 hover:text-indigo-200"
            >
              Browse all {metrics.activeFreeOffers} offers
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.endingSoon.slice(0, 3).map((offer) => (
              <GameCard key={offer.id} offer={offer} />
            ))}
          </div>
        </section>
      )}

      {/* Attribution */}
      <footer className="flex items-center justify-between border-t border-slate-800/80 pt-4 text-xs text-slate-500">
        <span>Claimora v{data.version} · Self-hosted Free Game Vault</span>
        <a
          href={data.attribution.gamerpower.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-slate-400 hover:text-indigo-300"
        >
          {data.attribution.gamerpower.label}
          <ExternalLink className="h-3 w-3" />
        </a>
      </footer>
    </div>
  );
}

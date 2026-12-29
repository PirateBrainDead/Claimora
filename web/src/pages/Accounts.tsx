import { useMemo } from 'react';
import {
  Plus,
  Play,
  RefreshCw,
  KeyRound,
  Settings2,
  Trash2,
  Library,
  ShieldAlert,
  Monitor,
  Users,
} from 'lucide-react';
import type { AccountRecord } from '../types';
import { EmptyState, StatusBadge, Toggle } from '../components/ui';

export function AccountsPage({
  accounts,
  onAdd,
  onEdit,
  onAuth,
  onDelete,
  onToggleEnabled,
  onRunAccount,
  onRefreshLibrary,
  onOpenLibrary,
  onOpenBrowser,
}: {
  accounts: AccountRecord[];
  onAdd: () => void;
  onEdit: (acc: AccountRecord) => void;
  onAuth: (acc: AccountRecord) => void;
  onDelete: (acc: AccountRecord) => void;
  onToggleEnabled: (acc: AccountRecord, next: boolean) => void;
  onRunAccount: (acc: AccountRecord) => void;
  onRefreshLibrary: (acc: AccountRecord) => void;
  onOpenLibrary: (accountId: string) => void;
  onOpenBrowser: (accountId: string) => void;
}) {
  const epicAccounts = useMemo(() => accounts.filter((a) => a.provider === 'epic'), [accounts]);
  const steamAccounts = useMemo(() => accounts.filter((a) => a.provider === 'steam'), [accounts]);
  const otherAccounts = useMemo(() => accounts.filter((a) => a.provider !== 'epic' && a.provider !== 'steam'), [accounts]);

  const renderCard = (acc: AccountRecord) => {
    const isEpic = acc.provider === 'epic';
    const isSteam = acc.provider === 'steam';
    const accentWash = isEpic
      ? 'linear-gradient(135deg, rgba(255,255,255,0.06) 0%, transparent 45%)'
      : isSteam
        ? 'linear-gradient(135deg, rgba(56,189,248,0.12) 0%, transparent 45%)'
        : 'linear-gradient(135deg, rgba(16,185,129,0.1) 0%, transparent 45%)';
    const isNeedsAuth =
      acc.authStatus === 'expired' ||
      acc.authStatus === 'reauth_required' ||
      acc.authStatus === 'error' ||
      acc.authStatus === 'pending';

    return (
      <div
        key={acc.id}
        className="vault-glass vault-card-interactive relative flex flex-col overflow-hidden rounded-2xl p-5"
      >
        {/* Subtle brand gradient edge wash */}
        <div className="pointer-events-none absolute inset-0" style={{ background: accentWash }} />
        <div
          className="absolute inset-y-4 left-0 w-[3px] rounded-r-full"
          style={{
            background: isEpic ? '#e4e4e7' : isSteam ? '#38bdf8' : '#10b981',
          }}
        />

        <div className="relative z-10 flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => onOpenLibrary(acc.id)}
            className="group flex min-w-0 flex-1 items-center gap-3 text-left"
          >
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl font-display text-sm font-bold"
              style={{
                background: isEpic ? 'rgba(255,255,255,0.1)' : isSteam ? 'rgba(56,189,248,0.16)' : 'rgba(16,185,129,0.16)',
                color: isEpic ? 'var(--text-primary)' : isSteam ? '#38bdf8' : '#10b981',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {acc.label.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="truncate font-display text-base font-semibold transition group-hover:opacity-80" style={{ color: 'var(--text-primary)' }}>
                {acc.label}
              </div>
              <div className="truncate font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {acc.displayName || acc.identity || `${acc.provider} session`}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-2.5">
            <StatusBadge status={acc.authStatus} />
            <Toggle checked={acc.enabled} onChange={(next) => onToggleEnabled(acc, next)} />
          </div>
        </div>

        {acc.steamGuardChallenge && (
          <div
            className="relative z-10 mt-3 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
            style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-border)', color: 'var(--accent)' }}
          >
            <span className="flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              {acc.steamGuardChallenge.message}
            </span>
            <button
              type="button"
              onClick={() => onAuth(acc)}
              className="vault-btn-accent rounded-full px-3 py-1 text-[11px] font-semibold"
            >
              Enter Code
            </button>
          </div>
        )}

        {/* Metrics & Prefs Row */}
        <div
          className="relative z-10 mt-5 grid grid-cols-3 gap-3 rounded-xl px-3.5 py-3"
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}
        >
          <div>
            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Games</div>
            <div className="mt-0.5 font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {acc.gameCount}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Last Claim</div>
            <div className="mt-1 font-mono text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              {acc.lastClaimRunAt ? new Date(acc.lastClaimRunAt).toLocaleDateString() : 'Never'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Last Sync</div>
            <div className="mt-1 font-mono text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              {acc.lastLibrarySyncAt ? new Date(acc.lastLibrarySyncAt).toLocaleDateString() : 'Never'}
            </div>
          </div>
        </div>

        {/* Status Meta Tags */}
        <div className="relative z-10 mt-3 flex flex-wrap items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider">
          {acc.dryRun && (
            <span className="rounded-full px-2 py-0.5" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
              Dry-Run
            </span>
          )}
          <span className="rounded-full px-2 py-0.5" style={{ background: 'rgba(161,161,170,0.12)', color: 'var(--text-secondary)' }}>
            Games {acc.claimSettings.includeFullGames ? 'ON' : 'OFF'}
          </span>
          <span className="rounded-full px-2 py-0.5" style={{ background: 'rgba(161,161,170,0.12)', color: acc.claimSettings.includeDlc ? 'var(--text-primary)' : 'var(--text-muted)' }}>
            DLC {acc.claimSettings.includeDlc ? 'ON' : 'OFF'}
          </span>
          {acc.hasSavedCredentials && (
            <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-emerald-400">
              Vault Creds
            </span>
          )}
        </div>

        {/* Actions */}
        <div className="relative z-10 mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenLibrary(acc.id)}
            className="vault-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
          >
            <Library className="h-3.5 w-3.5" />
            Open Library
          </button>
          <button
            type="button"
            onClick={() => onRunAccount(acc)}
            disabled={acc.locked}
            className="vault-btn-accent inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {acc.locked ? 'Running' : 'Run Now'}
          </button>

          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={() => onRefreshLibrary(acc)}
              title="Sync Library"
              className="vault-btn-ghost flex h-8 w-8 items-center justify-center rounded-full"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onAuth(acc)}
              title={isNeedsAuth ? 'Reconnect' : 'Authentication'}
              className="flex h-8 w-8 items-center justify-center rounded-full transition"
              style={
                isNeedsAuth
                  ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                  : { background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)', color: 'var(--text-primary)' }
              }
            >
              <KeyRound className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenBrowser(acc.id)}
              title="Open Remote Browser (noVNC)"
              className="vault-btn-ghost flex h-8 w-8 items-center justify-center rounded-full"
            >
              <Monitor className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onEdit(acc)}
              title="Account Settings"
              className="vault-btn-ghost flex h-8 w-8 items-center justify-center rounded-full"
            >
              <Settings2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(acc)}
              title="Delete Account"
              className="flex h-8 w-8 items-center justify-center rounded-full text-rose-400/70 transition hover:bg-rose-500/15 hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Accounts
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Isolated encrypted sessions split cleanly by <strong>Epic Games</strong> and <strong>Steam</strong>.
          </p>
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="vault-btn-primary inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold"
        >
          <Plus className="h-4 w-4" />
          Add Account
        </button>
      </div>

      {accounts.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No store accounts linked"
          description="Add your Epic Games or Steam accounts to track owned games alphabetically and claim freebies safely (dry-run ON by default)."
          action={
            <button type="button" onClick={onAdd} className="vault-btn-primary inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold">
              <Plus className="h-4 w-4" /> Add First Account
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          {/* Epic Games Column */}
          <section className="space-y-4">
            <div className="flex items-center justify-between pb-2" style={{ borderBottom: '1px solid var(--border-hairline)' }}>
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-zinc-100" />
                <h3 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Epic Games
                </h3>
                <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {epicAccounts.length}
                </span>
              </div>
              <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {epicAccounts.reduce((s, a) => s + a.gameCount, 0)} games
              </span>
            </div>
            {epicAccounts.length === 0 ? (
              <div className="vault-glass rounded-2xl p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                No Epic Games accounts linked yet.
              </div>
            ) : (
              <div className="space-y-4">{epicAccounts.map(renderCard)}</div>
            )}
          </section>

          {/* Steam Column */}
          <section className="space-y-4">
            <div className="flex items-center justify-between pb-2" style={{ borderBottom: '1px solid var(--border-hairline)' }}>
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
                <h3 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Steam
                </h3>
                <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {steamAccounts.length}
                </span>
              </div>
              <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {steamAccounts.reduce((s, a) => s + a.gameCount, 0)} games
              </span>
            </div>
            {steamAccounts.length === 0 ? (
              <div className="vault-glass rounded-2xl p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                No Steam accounts linked yet. Click <strong>Add Account</strong> to connect via Steam Guard.
              </div>
            ) : (
              <div className="space-y-4">{steamAccounts.map(renderCard)}</div>
            )}
          </section>

          {otherAccounts.length > 0 && (
            <section className="space-y-4 lg:col-span-2">
              <div className="flex items-center gap-2.5 pb-2" style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <h3 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Sandbox / Other
                </h3>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{otherAccounts.map(renderCard)}</div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

import { Plus, Play, RefreshCw, KeyRound, Settings2, Trash2, Library, ShieldAlert, Monitor, Users } from 'lucide-react';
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
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Accounts</h2>
          <p className="text-sm text-slate-400">
            Manage multiple Epic Games and Steam accounts with isolated encrypted sessions. Click any account to browse its library.
          </p>
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-400"
        >
          <Plus className="h-4 w-4" />
          Add Account
        </button>
      </div>

      {accounts.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No store accounts linked yet"
          description="Add your Epic Games or Steam accounts to track owned games alphabetically, sync claim history, and run automated free-game checks. New accounts start in safe dry-run mode."
          action={
            <button
              type="button"
              onClick={onAdd}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400"
            >
              <Plus className="h-4 w-4" />
              Add First Account
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {accounts.map((acc) => {
            const isNeedsAuth =
              acc.authStatus === 'expired' || acc.authStatus === 'reauth_required' || acc.authStatus === 'error' || acc.authStatus === 'pending';
            return (
              <div
                key={acc.id}
                className="flex flex-col rounded-2xl border border-slate-800/90 bg-[#0f1522] p-5 transition hover:border-indigo-500/35"
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenLibrary(acc.id)}
                    className="group min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-bold uppercase ${
                          acc.provider === 'epic'
                            ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-500/30'
                            : acc.provider === 'steam'
                              ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-500/30'
                              : 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/30'
                        }`}
                      >
                        {acc.provider === 'epic' ? 'EG' : acc.provider === 'steam' ? 'ST' : 'MK'}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-base font-semibold text-white group-hover:text-indigo-300">
                          {acc.label}
                        </div>
                        <div className="truncate font-mono text-[11px] text-slate-400">
                          {acc.displayName || acc.identity || `${acc.provider} account`}
                        </div>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2">
                    <StatusBadge status={acc.authStatus} />
                    <Toggle checked={acc.enabled} onChange={(next) => onToggleEnabled(acc, next)} />
                  </div>
                </div>

                {acc.steamGuardChallenge && (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    <span className="flex items-center gap-1.5">
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      {acc.steamGuardChallenge.message}
                    </span>
                    <button
                      type="button"
                      onClick={() => onAuth(acc)}
                      className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950"
                    >
                      Enter Code
                    </button>
                  </div>
                )}

                {acc.authMessage && !acc.steamGuardChallenge && (
                  <p className="mt-3 text-xs text-slate-400">{acc.authMessage}</p>
                )}

                {/* Preference Chips */}
                <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                  {acc.dryRun && (
                    <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-medium text-amber-300">
                      Dry-Run
                    </span>
                  )}
                  <span className="rounded-md border border-slate-700 bg-slate-800/70 px-2 py-0.5 text-slate-300">
                    Games: {acc.claimSettings.includeFullGames ? 'ON' : 'OFF'}
                  </span>
                  <span
                    className={`rounded-md border px-2 py-0.5 ${
                      acc.claimSettings.includeDlc
                        ? 'border-fuchsia-500/30 bg-fuchsia-500/10 text-fuchsia-300'
                        : 'border-slate-700 bg-slate-900 text-slate-500'
                    }`}
                  >
                    DLC: {acc.claimSettings.includeDlc ? 'ON' : 'OFF'}
                  </span>
                  {acc.scheduleOverride?.enabled && (
                    <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-cyan-300">
                      @{acc.scheduleOverride.dailyTime}
                    </span>
                  )}
                  {acc.locked && (
                    <span className="rounded-md border border-indigo-400/40 bg-indigo-500/20 px-2 py-0.5 text-indigo-200 animate-pulse">
                      Running...
                    </span>
                  )}
                </div>

                {/* Timestamps */}
                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#080b12]/70 p-3 text-[11px]">
                  <div>
                    <div className="text-slate-500">Owned Games</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-white">{acc.gameCount}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Last Claim Run</div>
                    <div className="mt-0.5 text-slate-300">
                      {acc.lastClaimRunAt ? new Date(acc.lastClaimRunAt).toLocaleDateString() : 'Never'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Library Sync</div>
                    <div className="mt-0.5 text-slate-300">
                      {acc.lastLibrarySyncAt ? new Date(acc.lastLibrarySyncAt).toLocaleDateString() : 'Never'}
                    </div>
                  </div>
                </div>

                {/* Action Bar */}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenLibrary(acc.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
                  >
                    <Library className="h-3.5 w-3.5 text-emerald-400" />
                    Library
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunAccount(acc)}
                    disabled={acc.locked}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500/20 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-500/30 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Run Now
                  </button>
                  <button
                    type="button"
                    onClick={() => onRefreshLibrary(acc)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-500"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Sync
                  </button>
                  <button
                    type="button"
                    onClick={() => onAuth(acc)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                      isNeedsAuth
                        ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                        : 'border border-slate-700 text-slate-300 hover:border-indigo-400/50'
                    }`}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {isNeedsAuth ? 'Reconnect' : 'Auth'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenBrowser(acc.id)}
                    title="Open isolated noVNC remote browser"
                    className="inline-flex items-center justify-center rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:border-cyan-400/50 hover:text-cyan-300"
                  >
                    <Monitor className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onEdit(acc)}
                    title="Configure account"
                    className="inline-flex items-center justify-center rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:border-slate-500"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(acc)}
                    title="Delete account"
                    className="ml-auto inline-flex items-center justify-center rounded-lg border border-slate-800 p-1.5 text-slate-500 hover:border-rose-500/40 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

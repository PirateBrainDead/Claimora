import { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  Users,
  Sparkles,
  Library,
  Activity,
  Monitor,
  Settings,
  Vault,
  CheckCircle2,
  AlertCircle,
  X,
  Menu,
} from 'lucide-react';
import { api } from './api';
import type { AccountRecord, DashboardPayload, LogEntry, ProviderId } from './types';
import { DashboardPage } from './pages/Dashboard';
import { AccountsPage } from './pages/Accounts';
import { FreeGamesPage } from './pages/FreeGames';
import { LibraryPage } from './pages/Library';
import { ActivityPage } from './pages/Activity';
import { RemoteBrowserPage } from './pages/RemoteBrowser';
import { SettingsPage } from './pages/Settings';
import { AccountModal } from './components/AccountModal';

type PageId = 'dashboard' | 'accounts' | 'freegames' | 'library' | 'activity' | 'browser' | 'settings';

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'freegames', label: 'Free Games', icon: Sparkles },
  { id: 'accounts', label: 'Accounts', icon: Users },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'browser', label: 'Remote Browser', icon: Monitor },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [page, setPage] = useState<PageId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [liveLogs, setLiveLogs] = useState<LogEntry[]>([]);

  const [selectedLibraryAccountId, setSelectedLibraryAccountId] = useState<string>('overview');
  const [browserAccountId, setBrowserAccountId] = useState<string | null>(null);
  const [modal, setModal] = useState<{ mode: 'create' | 'edit' | 'auth'; account?: AccountRecord | null } | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [dash, accs] = await Promise.all([api.getDashboard(), api.getAccounts()]);
      setDashboard(dash);
      setAccounts(accs.accounts);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to load Claimora status');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void refreshAll();
    const timer = setInterval(() => void refreshAll(), 20_000);
    return () => clearInterval(timer);
  }, [refreshAll]);

  // Live SSE log stream
  useEffect(() => {
    const es = new EventSource('/api/events');
    es.addEventListener('log', (evt) => {
      try {
        const entry = JSON.parse((evt as MessageEvent).data) as LogEntry;
        setLiveLogs((prev) => [entry, ...prev].slice(0, 200));
      } catch {
        // Ignore malformed SSE payload
      }
    });
    return () => es.close();
  }, []);

  const navigate = (nextPage: string, opts?: { accountId?: string }) => {
    setPage(nextPage as PageId);
    setMobileMenuOpen(false);
    if (nextPage === 'library') {
      setSelectedLibraryAccountId(opts?.accountId ?? 'overview');
    } else if (opts?.accountId && nextPage === 'browser') {
      setBrowserAccountId(opts.accountId);
    }
  };

  const handleRunJob = async (scope: 'all' | 'provider' | 'account', provider?: ProviderId, accountId?: string, dryRun?: boolean) => {
    try {
      await api.runJob({ scope, provider, accountId, dryRun });
      showToast('ok', `Started claim job (${scope === 'all' ? 'all accounts' : provider || 'selected account'})`);
      setTimeout(() => void refreshAll(), 1200);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to trigger job');
    }
  };

  const handleRefreshDiscovery = async () => {
    try {
      const res = await api.refreshDiscovery();
      showToast('ok', `Discovery synced: ${res.summary.canonicalOffers} unique offer(s) across ${res.summary.sourcesRun} sources`);
      void refreshAll();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Discovery refresh failed');
    }
  };

  const handleRefreshLibrary = async (acc: AccountRecord) => {
    try {
      const res = await api.refreshAccountLibrary(acc.id);
      showToast('ok', `Synced ${res.synced} item(s) for ${acc.label}`);
      void refreshAll();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Library sync failed');
    }
  };

  const handleDeleteAccount = async (acc: AccountRecord) => {
    if (!window.confirm(`Remove "${acc.label}" and its encrypted session from Claimora?`)) return;
    try {
      await api.deleteAccount(acc.id);
      showToast('ok', `Deleted account "${acc.label}"`);
      void refreshAll();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const needsAuthCount = dashboard?.metrics.needsAttentionCount ?? 0;

  return (
    <div className="claimora-bg flex h-screen w-full overflow-hidden text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={() => setMobileMenuOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-60 shrink-0 flex-col border-r border-slate-800/80 bg-[#0b0f1a]/95 backdrop-blur-xl transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800/70 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white shadow-lg shadow-indigo-950/60">
              <Vault className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-bold tracking-tight text-white">Claimora</div>
              <div className="text-[10px] font-medium uppercase tracking-widest text-indigo-300/80">Game Vault</div>
            </div>
          </div>
          <button type="button" onClick={() => setMobileMenuOpen(false)} className="text-slate-400 lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = page === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-indigo-500/15 text-indigo-100 ring-1 ring-indigo-500/30'
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className={`h-4 w-4 ${active ? 'text-indigo-400' : 'text-slate-500'}`} />
                  {label}
                </span>
                {id === 'accounts' && needsAuthCount > 0 && (
                  <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                    {needsAuthCount}
                  </span>
                )}
                {id === 'freegames' && (dashboard?.metrics.activeFreeOffers ?? 0) > 0 && (
                  <span className="rounded-full bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    {dashboard?.metrics.activeFreeOffers}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800/70 p-4 text-[11px] text-slate-500">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${dashboard?.runningJobs ? 'bg-cyan-400 animate-pulse' : 'bg-emerald-400'}`} />
              {dashboard?.runningJobs ? `${dashboard.runningJobs} job running` : 'Vault Ready'}
            </span>
            <span className="font-mono">v{dashboard?.version ?? '1.0.0'}</span>
          </div>
          <div className="mt-1.5 truncate font-mono text-[10px] text-slate-600">
            TZ: {dashboard?.timezone ?? 'UTC'}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-slate-800/70 bg-[#080b12]/80 px-4 backdrop-blur-md lg:px-7">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-slate-700 p-1.5 text-slate-300 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="text-sm font-semibold capitalize text-slate-200">
              {NAV_ITEMS.find((n) => n.id === page)?.label}
            </h1>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-400">
            {dashboard?.metrics.totalOwnedGames !== undefined && (
              <span className="hidden rounded-full border border-slate-800 bg-[#0f1522] px-3 py-1 font-mono sm:inline-flex">
                {dashboard.metrics.totalOwnedGames} owned
              </span>
            )}
            <a
              href="https://www.gamerpower.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden text-[11px] text-slate-500 hover:text-indigo-300 md:inline"
            >
              via GamerPower.com
            </a>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-4 py-6 lg:px-8">
          <div className="mx-auto max-w-[1440px]">
            {page === 'dashboard' && (
              <DashboardPage
                data={dashboard}
                loading={loading}
                onRunJob={(scope, provider, dryRun) => void handleRunJob(scope, provider, undefined, dryRun)}
                onRefreshDiscovery={() => void handleRefreshDiscovery()}
                onNavigate={navigate}
                onReconnectAccount={(accountId) => {
                  const acc = accounts.find((a) => a.id === accountId);
                  if (acc) setModal({ mode: 'auth', account: acc });
                }}
              />
            )}

            {page === 'accounts' && (
              <AccountsPage
                accounts={accounts}
                onAdd={() => setModal({ mode: 'create' })}
                onEdit={(acc) => setModal({ mode: 'edit', account: acc })}
                onAuth={(acc) => setModal({ mode: 'auth', account: acc })}
                onDelete={(acc) => void handleDeleteAccount(acc)}
                onToggleEnabled={async (acc, next) => {
                  await api.updateAccount(acc.id, { enabled: next });
                  void refreshAll();
                }}
                onRunAccount={(acc) => void handleRunJob('account', acc.provider, acc.id)}
                onRefreshLibrary={(acc) => void handleRefreshLibrary(acc)}
                onOpenLibrary={(accountId) => navigate('library', { accountId })}
                onOpenBrowser={(accountId) => navigate('browser', { accountId })}
              />
            )}

            {page === 'freegames' && <FreeGamesPage />}

            {page === 'library' && (
              <LibraryPage
                accounts={accounts}
                selectedAccountId={selectedLibraryAccountId}
                onSelectAccount={setSelectedLibraryAccountId}
                onRefreshAccount={handleRefreshLibrary}
              />
            )}

            {page === 'activity' && <ActivityPage liveLogs={liveLogs} />}

            {page === 'browser' && (
              <RemoteBrowserPage
                accounts={accounts}
                initialAccountId={browserAccountId}
                onAccountLinked={() => void refreshAll()}
              />
            )}

            {page === 'settings' && <SettingsPage onSaved={() => void refreshAll()} />}
          </div>
        </main>
      </div>

      {/* Account Add/Edit/Auth Modal */}
      {modal && (
        <AccountModal
          mode={modal.mode}
          account={modal.account}
          onClose={() => setModal(null)}
          onSaved={() => void refreshAll()}
          onOpenBrowser={(accountId) => navigate('browser', { accountId })}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-2xl ${
            toast.kind === 'ok'
              ? 'border-emerald-500/40 bg-[#0d1f1a] text-emerald-200'
              : 'border-rose-500/40 bg-[#231015] text-rose-200'
          }`}
        >
          {toast.kind === 'ok' ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <AlertCircle className="h-4 w-4 text-rose-400" />}
          {toast.text}
        </div>
      )}
    </div>
  );
}

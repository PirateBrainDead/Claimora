import { useState, useEffect, useCallback } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from './api';
import type { AccountRecord, DashboardPayload, LogEntry, ProviderId } from './types';
import { TopNav, type NavPageId } from './components/TopNav';
import { CommandPalette } from './components/CommandPalette';
import { DashboardPage } from './pages/Dashboard';
import { AccountsPage } from './pages/Accounts';
import { FreeGamesPage } from './pages/FreeGames';
import { LibraryPage } from './pages/Library';
import { ActivityPage } from './pages/Activity';
import { RemoteBrowserPage } from './pages/RemoteBrowser';
import { SettingsPage } from './pages/Settings';
import { AccountModal } from './components/AccountModal';

export default function App() {
  const [page, setPage] = useState<NavPageId>('dashboard');
  const [paletteOpen, setPaletteOpen] = useState(false);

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

  // Global Ctrl+K / Cmd+K Command Palette shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Live SSE log stream
  useEffect(() => {
    const es = new EventSource('/api/events');
    es.addEventListener('log', (evt) => {
      try {
        const entry = JSON.parse((evt as MessageEvent).data) as LogEntry;
        setLiveLogs((prev) => [entry, ...prev].slice(0, 200));
      } catch {
        // ignore malformed SSE payload
      }
    });
    return () => es.close();
  }, []);

  const navigate = useCallback((nextPage: string, opts?: { accountId?: string }) => {
    setPage(nextPage as NavPageId);
    if (nextPage === 'library') {
      setSelectedLibraryAccountId(opts?.accountId ?? 'overview');
    } else if (opts?.accountId && nextPage === 'browser') {
      setBrowserAccountId(opts.accountId);
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const handleRunJob = useCallback(
    async (scope: 'all' | 'provider' | 'account', provider?: ProviderId, accountId?: string, dryRun?: boolean) => {
      try {
        await api.runJob({ scope, provider, accountId, dryRun });
        showToast('ok', `Started claim job (${scope === 'all' ? 'all accounts' : provider || 'selected account'})`);
        setTimeout(() => void refreshAll(), 1200);
      } catch (err) {
        showToast('err', err instanceof Error ? err.message : 'Failed to trigger job');
      }
    },
    [refreshAll, showToast]
  );

  const handleRefreshDiscovery = useCallback(async () => {
    try {
      const res = await api.refreshDiscovery();
      showToast('ok', `Synced ${res.summary.canonicalOffers} unique offer(s) across ${res.summary.sourcesRun} sources`);
      void refreshAll();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Discovery refresh failed');
    }
  }, [refreshAll, showToast]);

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

  return (
    <div className="relative min-h-screen w-full overflow-x-clip">
      {/* Subtle Ambient Accent Atmosphere */}
      <div
        className="ambient-glow pointer-events-none fixed left-1/2 top-[-220px] z-0 h-[440px] w-[960px] -translate-x-1/2 rounded-full blur-[130px]"
        style={{ background: 'var(--accent-glow)' }}
      />

      <TopNav
        page={page}
        onNavigate={(next) => navigate(next)}
        onOpenPalette={() => setPaletteOpen(true)}
        needsAuthCount={dashboard?.metrics.needsAttentionCount ?? 0}
        activeOffersCount={dashboard?.metrics.activeFreeOffers ?? 0}
        runningJobs={dashboard?.runningJobs ?? 0}
      />

      <main className="relative z-10 mx-auto max-w-[1600px] px-5 py-7 lg:px-10 lg:py-9">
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
      </main>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        accounts={accounts}
        onNavigate={navigate}
        onRunJob={(scope, provider) => void handleRunJob(scope, provider)}
        onSyncFeeds={() => void handleRefreshDiscovery()}
      />

      {modal && (
        <AccountModal
          mode={modal.mode}
          account={modal.account}
          onClose={() => setModal(null)}
          onSaved={() => void refreshAll()}
          onOpenBrowser={(accountId) => navigate('browser', { accountId })}
        />
      )}

      {toast && (
        <div
          className="vault-elevated fixed bottom-6 right-6 z-50 flex items-center gap-2.5 rounded-full px-5 py-3 text-xs font-medium shadow-2xl"
          style={{
            borderColor: toast.kind === 'ok' ? 'rgba(16,185,129,0.4)' : 'rgba(244,63,94,0.4)',
            color: 'var(--text-primary)',
          }}
        >
          {toast.kind === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-400" />
          )}
          {toast.text}
        </div>
      )}
    </div>
  );
}

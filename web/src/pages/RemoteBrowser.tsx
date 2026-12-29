import { useState, useEffect } from 'react';
import {
  Monitor,
  Play,
  Square,
  ExternalLink,
  Info,
  ClipboardCopy,
  ClipboardPaste,
  Keyboard,
  Save,
  KeyRound,
  CheckCircle2,
  Loader2,
  Globe,
  RotateCcw,
  AlertTriangle,
  Wand2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { api } from '../api';
import type { AccountRecord, NoVncSessionRecord } from '../types';

const EPIC_REDIRECT_URL = 'https://www.epicgames.com/id/api/redirect?clientId=34a02cf8f4414e29b15921876da36f9a&responseType=code';

export function RemoteBrowserPage({
  accounts,
  initialAccountId,
  onAccountLinked,
}: {
  accounts: AccountRecord[];
  initialAccountId?: string | null;
  onAccountLinked?: () => void;
}) {
  const [selectedId, setSelectedId] = useState(initialAccountId || accounts[0]?.id || '');
  const [novncEnabled, setNovncEnabled] = useState(false);
  const [session, setSession] = useState<NoVncSessionRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [clipText, setClipText] = useState('');
  const [clipMasked, setClipMasked] = useState(false);
  const [busyClip, setBusyClip] = useState(false);

  const [savingSession, setSavingSession] = useState(false);
  const [relaunching, setRelaunching] = useState(false);
  const [autoFilling, setAutoFilling] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [activeProfileAccountId, setActiveProfileAccountId] = useState<string | null>(null);
  const [browserHealth, setBrowserHealth] = useState<{ running: boolean; logTail: string | null } | null>(null);

  const selectedAccount = accounts.find((a) => a.id === selectedId) ?? null;
  const activeProfileAccount = accounts.find((a) => a.id === activeProfileAccountId) ?? null;

  const refreshStatus = async () => {
    const st = await api.getNoVncStatus();
    setNovncEnabled(st.enabled);
    setActiveProfileAccountId(st.activeAccountId ?? null);
    if (st.browser) setBrowserHealth({ running: st.browser.running, logTail: st.browser.logTail });
    if (st.activeSessions.length > 0 && !session) setSession(st.activeSessions[0]);
  };

  useEffect(() => {
    void refreshStatus();
    const timer = setInterval(() => {
      if (!document.hidden) void refreshStatus();
    }, 10_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (initialAccountId) setSelectedId(initialAccountId);
  }, [initialAccountId]);

  const handleRelaunch = async (overrideAccountId?: string) => {
    const targetAccId = overrideAccountId || selectedId;
    const targetAcc = accounts.find((a) => a.id === targetAccId) ?? null;
    setRelaunching(true);
    setError(null);
    setNotice(null);
    try {
      const target =
        targetAcc?.provider === 'steam'
          ? 'https://store.steampowered.com/login/'
          : 'https://store.epicgames.com/en-US/login';
      const res = await api.relaunchNoVncBrowser(target, targetAccId || undefined);
      setActiveProfileAccountId(res.activeAccountId ?? targetAccId ?? null);
      setNotice(res.message);
      await refreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      await refreshStatus();
    } finally {
      setRelaunching(false);
    }
  };

  const handleSwitchAccount = async (nextAccountId: string) => {
    setSelectedId(nextAccountId);
    if (!nextAccountId || !novncEnabled) return;
    // Automatically switch Chromium to this account's isolated profile!
    if (session?.status === 'active' || activeProfileAccountId !== nextAccountId) {
      const res = await api.startNoVncSession(nextAccountId).catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
        return null;
      });
      if (res?.session) {
        setSession(res.session);
        setActiveProfileAccountId(nextAccountId);
        const accLabel = accounts.find((a) => a.id === nextAccountId)?.label ?? nextAccountId;
        setNotice(`Switched isolated browser profile to "${accLabel}".`);
      }
    }
  };

  const handleLaunch = async () => {
    if (!selectedId) return;
    setError(null);
    setNotice(null);
    try {
      const res = await api.startNoVncSession(selectedId);
      setSession(res.session);
      setActiveProfileAccountId(selectedId);
      setNotice(res.session.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleStop = async () => {
    if (!session) return;
    await api.stopNoVncSession(session.id);
    setSession(null);
  };

  const handleSendClipboard = async (mode: 'clipboard' | 'paste' | 'type') => {
    if (!clipText) return;
    setBusyClip(true);
    setError(null);
    try {
      if (mode === 'clipboard') {
        await api.setNoVncClipboard(clipText);
        setNotice('Copied text to remote browser clipboard.');
      } else if (mode === 'paste') {
        await api.typeInNoVnc(clipText, 'paste');
        setNotice('Pasted into remote browser.');
      } else {
        await api.typeInNoVnc(clipText, 'type');
        setNotice('Typed text directly into focused field.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyClip(false);
    }
  };

  const handlePullClipboard = async () => {
    setBusyClip(true);
    setError(null);
    try {
      const res = await api.getNoVncClipboard();
      setClipText(res.text);
      if (res.text && navigator.clipboard) await navigator.clipboard.writeText(res.text).catch(() => {});
      setNotice(res.text ? 'Pulled text from remote browser clipboard.' : 'Remote clipboard is empty.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyClip(false);
    }
  };

  const handleNavigate = async (url: string, label: string) => {
    setError(null);
    try {
      await api.navigateNoVnc(url);
      setNotice(`Navigated remote browser to ${label}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAutoFill = async () => {
    if (!selectedId) return;
    setAutoFilling(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.autoFillNoVncLogin(selectedId);
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAutoFilling(false);
    }
  };

  const handleSaveSession = async () => {
    if (!selectedId) return;
    setSavingSession(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.captureNoVncSession(selectedId);
      if (res.saved) {
        setNotice(res.result.message || 'Account signed-in session saved!');
        onAccountLinked?.();
      } else {
        setError(res.result.message || 'Could not save session yet.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingSession(false);
    }
  };

  const handleLinkManualCode = async () => {
    if (!selectedAccount || !manualCode.trim()) return;
    setSavingSession(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.completeEpicOAuth(selectedAccount.id, 'authorization_code', manualCode.trim());
      if (res.result.valid) {
        setManualCode('');
        setNotice(`Connected ${selectedAccount.label}!`);
        onAccountLinked?.();
      } else {
        setError(res.result.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingSession(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Remote Browser
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Interactive sandboxed noVNC desktop with clipboard bar, auto-fill, and one-click session capture.
          </p>
        </div>
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] font-medium"
          style={{
            background: novncEnabled ? 'rgba(16,185,129,0.14)' : 'rgba(113,113,122,0.14)',
            color: novncEnabled ? '#34d399' : 'var(--text-muted)',
          }}
        >
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: novncEnabled ? '#10b981' : '#71717a' }} />
          {novncEnabled ? 'noVNC Ready' : 'noVNC Disabled'}
        </span>
      </div>

      {/* Floating Glass Control Bar */}
      <div className="vault-glass space-y-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedId}
            onChange={(e) => void handleSwitchAccount(e.target.value)}
            className="vault-input min-w-[200px] rounded-full px-4 py-2 text-xs"
          >
            <option value="">Select account...</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label} ({a.provider})
              </option>
            ))}
          </select>

          {activeProfileAccount && (
            <span
              className="hidden rounded-full px-2.5 py-1 font-mono text-[10px] sm:inline-flex"
              style={{ background: 'rgba(16,185,129,0.12)', color: '#34d399' }}
              title="Active isolated Chromium profile directory"
            >
              Profile: {activeProfileAccount.label}
            </span>
          )}

          <button
            type="button"
            disabled={!selectedId}
            onClick={handleLaunch}
            className="vault-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            Connect Browser
          </button>

          <button
            type="button"
            disabled={!selectedId || !novncEnabled || autoFilling || !selectedAccount?.hasSavedCredentials}
            onClick={() => void handleAutoFill()}
            title={
              selectedAccount?.hasSavedCredentials
                ? `Auto-fill (${selectedAccount.savedCredentialEmail ?? ''})`
                : 'Save encrypted credentials in Accounts → Edit first'
            }
            className="vault-btn-ghost inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium disabled:opacity-45"
          >
            {autoFilling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />}
            Auto-Fill &amp; Sign In
          </button>

          <button
            type="button"
            disabled={!selectedId || !novncEnabled || savingSession}
            onClick={() => void handleSaveSession()}
            className="vault-btn-accent inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            {savingSession ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Signed-In Session
          </button>

          <button
            type="button"
            disabled={!selectedId || !novncEnabled || relaunching}
            onClick={() => void handleRelaunch()}
            className="vault-btn-ghost inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs disabled:opacity-50"
          >
            <RotateCcw className={`h-3.5 w-3.5 ${relaunching ? 'animate-spin' : ''}`} />
            Relaunch
          </button>

          {session?.status === 'active' && (
            <button
              type="button"
              onClick={handleStop}
              className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-400"
            >
              <Square className="h-3.5 w-3.5" />
              Disconnect
            </button>
          )}
        </div>

        {novncEnabled && (
          <>
            <div className="flex flex-wrap items-center gap-2 pt-2" style={{ borderTop: '1px solid var(--border-hairline)' }}>
              <span className="inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                <Globe className="h-3.5 w-3.5" /> Quick Go:
              </span>
              <button
                type="button"
                onClick={() => void handleNavigate('https://store.epicgames.com/en-US/login', 'Epic Login')}
                className="vault-btn-ghost rounded-full px-3 py-1 text-[11px]"
              >
                Epic Login
              </button>
              <button
                type="button"
                onClick={() => void handleNavigate(EPIC_REDIRECT_URL, 'Epic Auth Code')}
                className="rounded-full px-3 py-1 text-[11px] font-medium transition hover:opacity-85"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent-border)' }}
              >
                Open Epic Auth Code
              </button>
              <button
                type="button"
                onClick={() => void handleNavigate('https://store.steampowered.com/login/', 'Steam Login')}
                className="vault-btn-ghost rounded-full px-3 py-1 text-[11px]"
              >
                Steam Login
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[240px] flex-1">
                <input
                  type={clipMasked ? 'password' : 'text'}
                  value={clipText}
                  onChange={(e) => setClipText(e.target.value)}
                  placeholder="Paste password, email, 2FA code, or URL to send into VNC..."
                  className="vault-input w-full rounded-full py-2 pl-4 pr-10 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setClipMasked((m) => !m)}
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--text-muted)' }}
                  title={clipMasked ? 'Show text' : 'Mask password'}
                >
                  {clipMasked ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>
              </div>
              <button
                type="button"
                disabled={busyClip || !clipText}
                onClick={() => void handleSendClipboard('clipboard')}
                className="vault-btn-ghost inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs disabled:opacity-45"
              >
                <ClipboardCopy className="h-3.5 w-3.5" /> To Clipboard
              </button>
              <button
                type="button"
                disabled={busyClip || !clipText}
                onClick={() => void handleSendClipboard('type')}
                className="vault-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-45"
              >
                <Keyboard className="h-3.5 w-3.5" /> Type into Browser
              </button>
              <button
                type="button"
                disabled={busyClip}
                onClick={() => void handlePullClipboard()}
                className="vault-btn-ghost inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs disabled:opacity-45"
              >
                <ClipboardPaste className="h-3.5 w-3.5" /> Copy from Browser
              </button>
            </div>
          </>
        )}
      </div>

      {novncEnabled && browserHealth && !browserHealth.running && (
        <div
          className="space-y-2 rounded-2xl p-4 text-xs"
          style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-border)', color: 'var(--text-primary)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 font-semibold" style={{ color: 'var(--accent)' }}>
            <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4" /> Chromium is not running inside noVNC</span>
            <button type="button" onClick={() => void handleRelaunch()} disabled={relaunching} className="vault-btn-accent rounded-full px-3 py-1 text-[11px] font-semibold">
              {relaunching ? 'Relaunching...' : 'Relaunch Chromium'}
            </button>
          </div>
          {browserHealth.logTail && (
            <pre className="max-h-28 overflow-auto rounded-xl bg-black/50 p-2.5 font-mono text-[10px] text-zinc-300">{browserHealth.logTail}</pre>
          )}
        </div>
      )}

      {error && <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">{error}</div>}
      {notice && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {notice}
        </div>
      )}

      {!novncEnabled && (
        <div className="vault-glass flex items-start gap-3 rounded-2xl p-4 text-xs" style={{ color: 'var(--text-secondary)' }}>
          <Info className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <span>
            Set <code className="font-mono">NOVNC_ENABLED=true</code> in your Unraid template or Docker environment to enable the sandboxed browser on port <code className="font-mono">3721</code>.
          </span>
        </div>
      )}

      {session?.status === 'active' && session.url ? (
        <div className="vault-glass overflow-hidden rounded-3xl">
          <div className="flex items-center justify-between px-5 py-2.5 text-xs" style={{ borderBottom: '1px solid var(--border-hairline)', color: 'var(--text-secondary)' }}>
            <span className="truncate">{session.message}</span>
            <a href={session.url} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 font-medium hover:underline" style={{ color: 'var(--accent)' }}>
              Fullscreen <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <iframe src={session.url} title="Claimora noVNC" className="h-[640px] w-full border-0 bg-black" />
        </div>
      ) : (
        <div className="vault-glass flex h-64 flex-col items-center justify-center rounded-3xl text-center">
          <Monitor className="h-9 w-9" style={{ color: 'var(--text-muted)' }} />
          <p className="mt-3 text-sm font-medium" style={{ color: 'var(--text-primary)' }}>No active remote browser view</p>
          <p className="mt-1 max-w-md text-xs" style={{ color: 'var(--text-muted)' }}>
            Select an account and click <strong>Connect Browser</strong>.
          </p>
        </div>
      )}

      {selectedAccount?.provider === 'epic' && (
        <div className="vault-glass rounded-2xl p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            <KeyRound className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            Manual Fallback: Paste Epic Authorization Code or Full JSON
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder='Paste code or {"authorizationCode":"..."}'
              className="vault-input min-w-[240px] flex-1 rounded-full px-4 py-2 font-mono text-xs"
            />
            <button
              type="button"
              disabled={savingSession || !manualCode.trim()}
              onClick={() => void handleLinkManualCode()}
              className="vault-btn-primary rounded-full px-5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              Link &amp; Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

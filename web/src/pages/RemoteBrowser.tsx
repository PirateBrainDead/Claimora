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

  // Copy/Paste Clipboard Bar state
  const [clipText, setClipText] = useState('');
  const [clipMasked, setClipMasked] = useState(false);
  const [busyClip, setBusyClip] = useState(false);

  // Save Session / Manual Auth Code / Browser Health state
  const [savingSession, setSavingSession] = useState(false);
  const [relaunching, setRelaunching] = useState(false);
  const [autoFilling, setAutoFilling] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [browserHealth, setBrowserHealth] = useState<{ running: boolean; logTail: string | null } | null>(null);

  const selectedAccount = accounts.find((a) => a.id === selectedId) ?? null;

  const refreshStatus = async () => {
    const st = await api.getNoVncStatus();
    setNovncEnabled(st.enabled);
    if (st.browser) setBrowserHealth({ running: st.browser.running, logTail: st.browser.logTail });
    if (st.activeSessions.length > 0 && !session) {
      setSession(st.activeSessions[0]);
    }
  };

  useEffect(() => {
    void refreshStatus();
    const timer = setInterval(() => void refreshStatus(), 10_000);
    return () => clearInterval(timer);
  }, []);

  const handleRelaunch = async () => {
    setRelaunching(true);
    setError(null);
    setNotice(null);
    try {
      const target =
        selectedAccount?.provider === 'steam'
          ? 'https://store.steampowered.com/login/'
          : 'https://store.epicgames.com/en-US/login';
      const res = await api.relaunchNoVncBrowser(target);
      setNotice(res.message);
      await refreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      await refreshStatus();
    } finally {
      setRelaunching(false);
    }
  };

  useEffect(() => {
    if (initialAccountId) setSelectedId(initialAccountId);
  }, [initialAccountId]);

  const handleLaunch = async () => {
    if (!selectedId) return;
    setError(null);
    setNotice(null);
    try {
      const res = await api.startNoVncSession(selectedId);
      setSession(res.session);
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
        setNotice('Copied text to remote browser clipboard. Click an input in noVNC and press Ctrl+V.');
      } else if (mode === 'paste') {
        await api.typeInNoVnc(clipText, 'paste');
        setNotice('Sent text and pressed Ctrl+V in remote browser.');
      } else {
        await api.typeInNoVnc(clipText, 'type');
        setNotice('Typed text directly into focused field in remote browser.');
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
      if (res.text && navigator.clipboard) {
        await navigator.clipboard.writeText(res.text).catch(() => {});
      }
      setNotice(res.text ? 'Pulled text from remote browser clipboard!' : 'Remote browser clipboard is currently empty.');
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
        setNotice(res.result.message || 'Account signed-in session saved and encrypted in vault!');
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
        setNotice(`Connected ${selectedAccount.label}! Tokens encrypted and stored in vault.`);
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-white">Remote Browser (noVNC Fallback)</h2>
          <p className="text-sm text-slate-400">
            Sign in interactively inside the sandboxed non-root Chromium session, then click <strong>Save Signed-In Session</strong> to store encrypted tokens.
          </p>
        </div>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
            novncEnabled
              ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
              : 'border-slate-700 bg-slate-800 text-slate-400'
          }`}
        >
          {novncEnabled ? 'noVNC Ready' : 'noVNC Disabled'}
        </span>
      </div>

      {/* Top Account & Action Controls */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-800/90 bg-[#0f1522] p-3.5">
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="min-w-[200px] rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 text-xs text-slate-100"
        >
          <option value="">Select an account...</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label} ({a.provider})
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={!selectedId}
          onClick={handleLaunch}
          className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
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
              ? `Auto-fill login using saved encrypted credentials (${selectedAccount.savedCredentialEmail ?? ''})`
              : 'Save optional email & password under Accounts → Edit first'
          }
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-45"
        >
          {autoFilling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
          Auto-Fill &amp; Sign In
        </button>

        <button
          type="button"
          disabled={!selectedId || !novncEnabled || savingSession}
          onClick={() => void handleSaveSession()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 shadow-lg shadow-emerald-950/40 hover:bg-emerald-400 disabled:opacity-50"
        >
          {savingSession ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save Signed-In Session
        </button>

        <button
          type="button"
          disabled={!selectedId || !novncEnabled || relaunching}
          onClick={() => void handleRelaunch()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-400/50 disabled:opacity-50"
        >
          <RotateCcw className={`h-3.5 w-3.5 ${relaunching ? 'animate-spin' : ''}`} />
          Relaunch Browser
        </button>

        {session?.status === 'active' && (
          <button
            type="button"
            onClick={handleStop}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300"
          >
            <Square className="h-3.5 w-3.5" />
            Disconnect
          </button>
        )}
      </div>

      {/* Quick Navigation + Copy/Paste Clipboard Bar */}
      {novncEnabled && (
        <div className="space-y-3 rounded-2xl border border-slate-800/90 bg-[#0f1522] p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
              <Globe className="h-3.5 w-3.5" /> Quick Go:
            </span>
            <button
              type="button"
              onClick={() => void handleNavigate('https://store.epicgames.com/en-US/login', 'Epic Login')}
              className="rounded-lg border border-slate-700 bg-[#080b12] px-2.5 py-1 text-[11px] text-slate-200 hover:border-indigo-400/50"
            >
              Epic Login
            </button>
            <button
              type="button"
              onClick={() => void handleNavigate(EPIC_REDIRECT_URL, 'Epic Auth Code')}
              className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-[11px] text-indigo-200 hover:bg-indigo-500/20"
            >
              Open Epic Auth Code
            </button>
            <button
              type="button"
              onClick={() => void handleNavigate('https://store.steampowered.com/login/', 'Steam Login')}
              className="rounded-lg border border-slate-700 bg-[#080b12] px-2.5 py-1 text-[11px] text-slate-200 hover:border-sky-400/50"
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
                placeholder="Paste password, email, 2FA code, or URL here to send into VNC..."
                className="w-full rounded-xl border border-slate-700 bg-[#080b12] py-2 pl-3 pr-9 font-mono text-xs text-slate-100 outline-none focus:border-cyan-500"
              />
              <button
                type="button"
                onClick={() => setClipMasked((m) => !m)}
                title={clipMasked ? 'Show text' : 'Hide text (password mode)'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-100"
              >
                {clipMasked ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              </button>
            </div>
            <button
              type="button"
              disabled={busyClip || !clipText}
              onClick={() => void handleSendClipboard('clipboard')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50"
            >
              <ClipboardCopy className="h-3.5 w-3.5" />
              To Clipboard
            </button>
            <button
              type="button"
              disabled={busyClip || !clipText}
              onClick={() => void handleSendClipboard('type')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
            >
              <Keyboard className="h-3.5 w-3.5" />
              Type into Browser
            </button>
            <button
              type="button"
              disabled={busyClip}
              onClick={() => void handlePullClipboard()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-50"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Copy from Browser
            </button>
          </div>
        </div>
      )}

      {/* Browser Sandbox Health Warning */}
      {novncEnabled && browserHealth && !browserHealth.running && (
        <div className="space-y-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-100">
          <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-amber-200">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              Chromium is not currently running inside noVNC
            </span>
            <button
              type="button"
              onClick={() => void handleRelaunch()}
              disabled={relaunching}
              className="rounded-lg bg-amber-500 px-3 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {relaunching ? 'Relaunching...' : 'Relaunch Chromium'}
            </button>
          </div>
          <p className="text-amber-100/90">
            To run Chromium <strong>sandboxed (without <code className="font-mono">--no-sandbox</code>)</strong> inside Docker on Unraid, add{' '}
            <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-amber-200">--security-opt seccomp=unconfined</code> to your container&apos;s <strong>Extra Parameters</strong> and restart it.
          </p>
          {browserHealth.logTail && (
            <pre className="max-h-28 overflow-auto rounded-lg bg-black/50 p-2 font-mono text-[10px] text-amber-200/80">
              {browserHealth.logTail}
            </pre>
          )}
        </div>
      )}

      {/* Feedback Banners */}
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">{error}</div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          {notice}
        </div>
      )}

      {!novncEnabled && (
        <div className="flex items-start gap-3 rounded-2xl border border-indigo-500/25 bg-indigo-500/10 p-4 text-xs text-indigo-100">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300" />
          <div className="space-y-1">
            <div className="font-semibold">Optional Interactive Browser Mode</div>
            <p className="text-indigo-200/85">
              Set <code className="rounded bg-black/30 px-1 font-mono">NOVNC_ENABLED=true</code> in your Unraid template or Docker environment to enable the sandboxed Xvfb + x11vnc + noVNC + Chromium desktop on port <code className="font-mono">3721</code>.
            </p>
          </div>
        </div>
      )}

      {/* noVNC Viewport */}
      {session?.status === 'active' && session.url ? (
        <div className="overflow-hidden rounded-2xl border border-slate-700 bg-black">
          <div className="flex items-center justify-between border-b border-slate-800 bg-[#0f1522] px-4 py-2 text-xs">
            <span className="truncate text-slate-300">{session.message}</span>
            <a
              href={session.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-cyan-300 hover:underline"
            >
              Open fullscreen <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <iframe src={session.url} title="Claimora noVNC" className="h-[600px] w-full border-0" />
        </div>
      ) : (
        <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-[#0f1522]/40 text-center">
          <Monitor className="h-9 w-9 text-slate-600" />
          <p className="mt-3 text-sm font-medium text-slate-300">No active remote browser view</p>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            Select an account and click <strong>Connect Browser</strong>. Once signed in, press <strong>Save Signed-In Session</strong> to store encrypted tokens.
          </p>
        </div>
      )}

      {/* Manual Fallback for Epic Auth Code / Full JSON */}
      {selectedAccount?.provider === 'epic' && (
        <div className="rounded-2xl border border-slate-800/90 bg-[#0f1522] p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-200">
            <KeyRound className="h-3.5 w-3.5 text-indigo-400" />
            Manual Fallback: Paste Epic Authorization Code or Full JSON
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder='Paste code or {"authorizationCode":"..."}'
              className="min-w-[240px] flex-1 rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 font-mono text-xs text-slate-100"
            />
            <button
              type="button"
              disabled={savingSession || !manualCode.trim()}
              onClick={() => void handleLinkManualCode()}
              className="rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
            >
              Link & Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

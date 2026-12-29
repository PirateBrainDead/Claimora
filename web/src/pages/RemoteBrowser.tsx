import { useState, useEffect } from 'react';
import { Monitor, Play, Square, ExternalLink, Info } from 'lucide-react';
import { api } from '../api';
import type { AccountRecord, NoVncSessionRecord } from '../types';

export function RemoteBrowserPage({
  accounts,
  initialAccountId,
}: {
  accounts: AccountRecord[];
  initialAccountId?: string | null;
}) {
  const [selectedId, setSelectedId] = useState(initialAccountId || accounts[0]?.id || '');
  const [novncEnabled, setNovncEnabled] = useState(false);
  const [session, setSession] = useState<NoVncSessionRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api.getNoVncStatus().then((st) => {
      setNovncEnabled(st.enabled);
      if (st.activeSessions.length > 0 && !session) {
        setSession(st.activeSessions[0]);
      }
    });
  }, []);

  useEffect(() => {
    if (initialAccountId) setSelectedId(initialAccountId);
  }, [initialAccountId]);

  const handleLaunch = async () => {
    if (!selectedId) return;
    setError(null);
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

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-white">Remote Browser (noVNC Fallback)</h2>
        <p className="text-sm text-slate-400">
          Use an isolated per-account Chromium session for interactive Epic Games or Steam login, Steam Guard, or CAPTCHA challenges.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-800/90 bg-[#0f1522] p-4">
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="min-w-[220px] rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 text-xs text-slate-100"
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
          className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          Launch Isolated Session
        </button>

        {session?.status === 'active' && (
          <button
            type="button"
            onClick={handleStop}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300"
          >
            <Square className="h-3.5 w-3.5" />
            Stop Session
          </button>
        )}

        <span
          className={`ml-auto rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
            novncEnabled
              ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
              : 'border-slate-700 bg-slate-800 text-slate-400'
          }`}
        >
          {novncEnabled ? 'noVNC Ready' : 'noVNC Disabled'}
        </span>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">{error}</div>
      )}

      {!novncEnabled && (
        <div className="flex items-start gap-3 rounded-2xl border border-indigo-500/25 bg-indigo-500/10 p-4 text-xs text-indigo-100">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300" />
          <div className="space-y-1">
            <div className="font-semibold">Optional Interactive Browser Mode</div>
            <p className="text-indigo-200/85">
              Set <code className="rounded bg-black/30 px-1 font-mono">NOVNC_ENABLED=true</code> in your Unraid Community Applications template or Docker environment to enable embedded Xvfb + x11vnc + noVNC + Chromium on port <code className="font-mono">6080</code>.
            </p>
            <p className="text-indigo-200/75">
              Each account gets its own isolated browser profile directory under <code className="font-mono">/config/sessions/&lt;provider&gt;/&lt;accountId&gt;</code>.
            </p>
          </div>
        </div>
      )}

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
          <iframe src={session.url} title="Claimora noVNC" className="h-[620px] w-full border-0" />
        </div>
      ) : (
        <div className="flex h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-[#0f1522]/40 text-center">
          <Monitor className="h-9 w-9 text-slate-600" />
          <p className="mt-3 text-sm font-medium text-slate-300">No active remote browser session</p>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            {session?.message || 'Select an account and launch a session to handle interactive store logins, Steam Guard challenges, or checkout confirmation manually.'}
          </p>
        </div>
      )}
    </div>
  );
}

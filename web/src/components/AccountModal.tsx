import { useState } from 'react';
import { X, ShieldCheck, KeyRound, Monitor, ExternalLink, Loader2 } from 'lucide-react';
import { api } from '../api';
import type { AccountRecord, ProviderId } from '../types';
import { Toggle } from './ui';

export function AccountModal({
  mode,
  account,
  onClose,
  onSaved,
  onOpenBrowser,
}: {
  mode: 'create' | 'edit' | 'auth';
  account?: AccountRecord | null;
  onClose: () => void;
  onSaved: () => void;
  onOpenBrowser: (accountId: string) => void;
}) {
  const [provider, setProvider] = useState<ProviderId>(account?.provider ?? 'epic');
  const [label, setLabel] = useState(account?.label ?? '');
  const [identity, setIdentity] = useState(account?.identity ?? '');
  const [enabled, setEnabled] = useState(account?.enabled ?? true);
  // Safety default: dry-run ON for newly added accounts
  const [dryRun, setDryRun] = useState(account ? account.dryRun : true);
  const [includeFullGames, setIncludeFullGames] = useState(account?.claimSettings.includeFullGames ?? true);
  const [includeDlc, setIncludeDlc] = useState(account?.claimSettings.includeDlc ?? true);
  const [includeBeta, setIncludeBeta] = useState(account?.claimSettings.includeBeta ?? false);
  const [includeLoot, setIncludeLoot] = useState(account?.claimSettings.includeLoot ?? false);

  // Schedule override
  const [overrideEnabled, setOverrideEnabled] = useState(account?.scheduleOverride?.enabled ?? false);
  const [overrideTime, setOverrideTime] = useState(account?.scheduleOverride?.dailyTime ?? '10:00');

  // Optional encrypted auto-fill credentials (stored separately in AES-256-GCM vault)
  const [credEmail, setCredEmail] = useState(account?.savedCredentialEmail ?? '');
  const [credPassword, setCredPassword] = useState('');
  const [hasSavedCreds, setHasSavedCreds] = useState(Boolean(account?.hasSavedCredentials));

  // Auth flows
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Epic device auth state
  const [epicChallenge, setEpicChallenge] = useState<{
    deviceCode: string;
    userCode: string;
    verificationUriComplete: string;
  } | null>(null);
  const [epicAuthCode, setEpicAuthCode] = useState('');

  // Steam auth state
  const [steamUser, setSteamUser] = useState(account?.identity ?? '');
  const [steamPassword, setSteamPassword] = useState('');
  const [steamGuardCode, setSteamGuardCode] = useState('');
  const [steamGuardPrompt, setSteamGuardPrompt] = useState(false);
  const [steamRefreshToken, setSteamRefreshToken] = useState('');

  const handleSave = async () => {
    setError(null);
    if (!label.trim()) {
      setError('Please enter a label such as "Main Epic" or "Alt Steam".');
      return;
    }
    setBusy(true);
    try {
      const claimSettings = { includeFullGames, includeDlc, includeBeta, includeLoot };
      const scheduleOverride = overrideEnabled
        ? { enabled: true, mode: 'daily' as const, dailyTime: overrideTime, cronExpression: '' }
        : null;

      if (mode === 'create') {
        const res = await api.createAccount({
          provider,
          label: label.trim(),
          identity: identity.trim() || null,
          enabled,
          dryRun,
          claimSettings,
        });
        if (credEmail.trim() && credPassword) {
          await api.saveAccountCredentials(res.account.id, credEmail.trim(), credPassword);
        }
      } else if (account) {
        await api.updateAccount(account.id, {
          label: label.trim(),
          identity: identity.trim() || null,
          enabled,
          dryRun,
          claimSettings,
          scheduleOverride,
        });
        if (credEmail.trim() && credPassword) {
          await api.saveAccountCredentials(account.id, credEmail.trim(), credPassword);
        }
      }
      setCredPassword('');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const startEpicDeviceAuth = async () => {
    if (!account) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.startEpicDeviceAuth(account.id);
      setEpicChallenge(res.challenge);
      setMessage(`Authorize in your browser using code ${res.challenge.userCode}, then click "Complete Connection".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const completeEpic = async (grantType: 'device_code' | 'authorization_code', code: string) => {
    if (!account) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.completeEpicOAuth(account.id, grantType, code);
      if (res.result.valid) {
        setMessage(res.result.message);
        onSaved();
      } else {
        setError(res.result.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSteamLogin = async () => {
    if (!account) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.steamLogin(account.id, steamUser, steamPassword, steamGuardCode || undefined);
      setSteamPassword(''); // Never retain password in React state
      if (res.result.status === 'steam_guard_required') {
        setSteamGuardPrompt(true);
        setMessage(res.result.message);
      } else if (res.result.status === 'connected') {
        setMessage(res.result.message);
        onSaved();
      } else {
        setError(res.result.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitGuard = async () => {
    if (!account) return;
    setBusy(true);
    setError(null);
    try {
      await api.steamSubmitGuard(account.id, steamGuardCode);
      setMessage('Steam Guard code submitted! Checking session...');
      setSteamGuardPrompt(false);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleImportSteamToken = async () => {
    if (!account) return;
    setBusy(true);
    setError(null);
    try {
      await api.steamImportToken(account.id, steamUser || account.label, steamRefreshToken);
      setSteamRefreshToken('');
      setMessage('Refresh token encrypted and saved to vault.');
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-[#0f1522] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-100">
            {mode === 'create'
              ? 'Add Store Account'
              : mode === 'auth'
                ? `Connect ${account?.label}`
                : `Configure ${account?.label}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-4 overflow-y-auto px-5 py-4">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</div>
          )}
          {message && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              {message}
            </div>
          )}

          {mode !== 'auth' ? (
            <>
              {mode === 'create' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-400">Provider</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['epic', 'steam'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setProvider(p)}
                        className={`rounded-xl border px-3 py-2.5 text-sm font-medium capitalize transition ${
                          provider === p
                            ? 'border-indigo-400/60 bg-indigo-500/20 text-indigo-100'
                            : 'border-slate-700 bg-slate-900/60 text-slate-400 hover:border-slate-600'
                        }`}
                      >
                        {p === 'epic' ? 'Epic Games Store' : 'Steam'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-400">Account Label</label>
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={provider === 'epic' ? 'Main Epic' : 'Alt Steam'}
                  className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-400">Display Name / Login Identity (optional)</label>
                <input
                  value={identity}
                  onChange={(e) => setIdentity(e.target.value)}
                  placeholder="Optional reference only — never enter passwords here"
                  className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
                />
              </div>

              <div className="space-y-3 rounded-xl border border-slate-800 bg-[#080b12]/70 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  Claim Preferences
                </div>
                <Toggle checked={enabled} onChange={setEnabled} label="Account enabled" description="Include in scheduled & manual runs" />
                <Toggle
                  checked={dryRun}
                  onChange={setDryRun}
                  label="Dry-run mode"
                  description="Recommended for new accounts — logs what would be claimed without redeeming"
                />
                <div className="border-t border-slate-800/80 pt-3 space-y-2.5">
                  <Toggle checked={includeFullGames} onChange={setIncludeFullGames} label="Claim full games" />
                  <Toggle checked={includeDlc} onChange={setIncludeDlc} label="Claim DLC & add-ons" />
                  <Toggle checked={includeBeta} onChange={setIncludeBeta} label="Include beta / playtests" />
                  <Toggle checked={includeLoot} onChange={setIncludeLoot} label="Include in-game loot" />
                </div>
              </div>

              <div className="space-y-2.5 rounded-xl border border-indigo-500/20 bg-[#080b12]/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-indigo-200">Optional: Encrypted Auto-Sign-In Credentials</div>
                  {hasSavedCreds && account && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.clearAccountCredentials(account.id);
                        setHasSavedCreds(false);
                        setCredEmail('');
                        onSaved();
                      }}
                      className="text-[11px] font-medium text-rose-300 hover:underline"
                    >
                      Remove saved
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Optional. Stored encrypted with AES-256-GCM + HKDF for one-click <strong>Auto-Fill &amp; Sign In</strong> inside Remote Browser (noVNC). Leave blank to only use OAuth tokens.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    value={credEmail}
                    onChange={(e) => setCredEmail(e.target.value)}
                    placeholder="Login email / username"
                    autoComplete="off"
                    className="w-full rounded-lg border border-slate-700 bg-[#0f1522] px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-500"
                  />
                  <input
                    type="password"
                    value={credPassword}
                    onChange={(e) => setCredPassword(e.target.value)}
                    placeholder={hasSavedCreds ? '•••••••• (saved — enter to replace)' : 'Password (encrypted)'}
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-slate-700 bg-[#0f1522] px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {mode === 'edit' && (
                <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#080b12]/70 p-3.5">
                  <Toggle
                    checked={overrideEnabled}
                    onChange={setOverrideEnabled}
                    label="Per-account daily schedule override"
                    description="Run this account at its own time instead of the global schedule"
                  />
                  {overrideEnabled && (
                    <input
                      type="time"
                      value={overrideTime}
                      onChange={(e) => setOverrideTime(e.target.value)}
                      className="rounded-lg border border-slate-700 bg-[#0f1522] px-3 py-1.5 font-mono text-xs text-slate-100"
                    />
                  )}
                </div>
              )}
            </>
          ) : account?.provider === 'epic' ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3.5 text-xs text-indigo-100">
                Sign in with your own browser (or the Remote Browser noVNC tab) and paste either the <code className="font-mono">authorizationCode</code> or the entire JSON response. Claimora encrypts the resulting tokens with AES-256-GCM and never stores passwords.
              </div>

              <div className="space-y-2.5 rounded-xl border border-slate-700/80 bg-[#080b12]/80 p-3.5">
                <div className="text-xs font-semibold text-slate-100">Recommended: Authorization Code Flow</div>
                <ol className="list-decimal space-y-1 pl-4 text-[11px] text-slate-400">
                  <li>
                    <a
                      href="https://www.epicgames.com/id/api/redirect?clientId=34a02cf8f4414e29b15921876da36f9a&responseType=code"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-indigo-300 hover:underline"
                    >
                      Open Epic Authorization Page <ExternalLink className="h-3 w-3" />
                    </a>{' '}
                    (sign in if prompted).
                  </li>
                  <li>Copy the entire JSON output (or just the <code className="font-mono">authorizationCode</code> value).</li>
                  <li>Paste it below and click <strong>Connect & Save</strong>.</li>
                </ol>
                <div className="flex gap-2 pt-1">
                  <input
                    value={epicAuthCode}
                    onChange={(e) => setEpicAuthCode(e.target.value)}
                    placeholder='Paste code or {"authorizationCode":"..."}'
                    className="flex-1 rounded-lg border border-slate-700 bg-[#0f1522] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    disabled={busy || !epicAuthCode.trim()}
                    onClick={() => completeEpic('authorization_code', epicAuthCode)}
                    className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    Connect & Save
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBrowser(account.id);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-400"
              >
                <Monitor className="h-4 w-4" />
                One-Click Sign In via Remote Browser (noVNC)
              </button>

              <div className="border-t border-slate-800 pt-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={startEpicDeviceAuth}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-slate-500 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
                  Try Legacy Device Authorization Flow
                </button>
              </div>

              {epicChallenge && (
                <div className="space-y-3 rounded-xl border border-slate-700 bg-[#080b12] p-3.5">
                  <div className="text-xs text-slate-400">User verification code:</div>
                  <div className="font-mono text-xl font-bold tracking-widest text-cyan-300">{epicChallenge.userCode}</div>
                  <a
                    href={epicChallenge.verificationUriComplete}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-300 hover:underline"
                  >
                    Open Epic authorization page <ExternalLink className="h-3 w-3" />
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => completeEpic('device_code', epicChallenge.deviceCode)}
                    className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    Complete Connection
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-3.5 text-xs text-sky-100">
                Steam authentication uses the native Steam CM client protocol (`steam-user`). Your password is sent once to request a refresh token and is <strong>never stored</strong>.
              </div>

              <div className="space-y-2.5">
                <input
                  value={steamUser}
                  onChange={(e) => setSteamUser(e.target.value)}
                  placeholder="Steam username"
                  className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 text-sm text-slate-100"
                />
                <input
                  type="password"
                  value={steamPassword}
                  onChange={(e) => setSteamPassword(e.target.value)}
                  placeholder="Password (used once, never saved)"
                  className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 text-sm text-slate-100"
                />
                <input
                  value={steamGuardCode}
                  onChange={(e) => setSteamGuardCode(e.target.value)}
                  placeholder="Steam Guard email or authenticator code (optional)"
                  className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 font-mono text-sm text-slate-100"
                />

                {steamGuardPrompt ? (
                  <button
                    type="button"
                    disabled={busy || !steamGuardCode.trim()}
                    onClick={handleSubmitGuard}
                    className="w-full rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    Submit Steam Guard Code
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy || !steamUser.trim() || !steamPassword}
                    onClick={handleSteamLogin}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    Connect Steam Account
                  </button>
                )}
              </div>

              <div className="space-y-2 border-t border-slate-800 pt-3">
                <label className="block text-xs font-medium text-slate-400">Or import an existing Steam refresh token</label>
                <input
                  value={steamRefreshToken}
                  onChange={(e) => setSteamRefreshToken(e.target.value)}
                  placeholder="eyAidHlwIjogIkpXVCIsICJhbGciOiAiRWREU0EiIH0..."
                  className="w-full rounded-lg border border-slate-700 bg-[#080b12] px-3 py-2 font-mono text-xs text-slate-100"
                />
                <button
                  type="button"
                  disabled={busy || !steamRefreshToken.trim()}
                  onClick={handleImportSteamToken}
                  className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-600 disabled:opacity-50"
                >
                  Encrypt & Save Refresh Token
                </button>
              </div>

              {account && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBrowser(account.id);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500/40"
                >
                  <Monitor className="h-3.5 w-3.5 text-cyan-300" />
                  Fallback: Open Isolated Remote Browser (noVNC)
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-800 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            {mode === 'auth' ? 'Close' : 'Cancel'}
          </button>
          {mode !== 'auth' && (
            <button
              type="button"
              disabled={busy}
              onClick={handleSave}
              className="rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
            >
              {busy ? 'Saving...' : mode === 'create' ? 'Create Account' : 'Save Changes'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

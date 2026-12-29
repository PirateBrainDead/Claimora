import { useState, useEffect } from 'react';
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
  const [dryRun, setDryRun] = useState(account ? account.dryRun : true);
  const [includeFullGames, setIncludeFullGames] = useState(account?.claimSettings.includeFullGames ?? true);
  const [includeDlc, setIncludeDlc] = useState(account?.claimSettings.includeDlc ?? true);
  const [includeBeta, setIncludeBeta] = useState(account?.claimSettings.includeBeta ?? false);
  const [includeLoot, setIncludeLoot] = useState(account?.claimSettings.includeLoot ?? false);

  const [overrideEnabled, setOverrideEnabled] = useState(account?.scheduleOverride?.enabled ?? false);
  const [overrideTime, setOverrideTime] = useState(account?.scheduleOverride?.dailyTime ?? '10:00');

  const [credEmail, setCredEmail] = useState(account?.savedCredentialEmail ?? '');
  const [credPassword, setCredPassword] = useState('');
  const [hasSavedCreds, setHasSavedCreds] = useState(Boolean(account?.hasSavedCredentials));

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [epicChallenge, setEpicChallenge] = useState<{
    deviceCode: string;
    userCode: string;
    verificationUriComplete: string;
  } | null>(null);
  const [epicAuthCode, setEpicAuthCode] = useState('');

  const [steamUser, setSteamUser] = useState(account?.identity ?? '');
  const [steamPassword, setSteamPassword] = useState('');
  const [steamGuardCode, setSteamGuardCode] = useState('');
  const [steamGuardPrompt, setSteamGuardPrompt] = useState(false);
  const [steamRefreshToken, setSteamRefreshToken] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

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
      setSteamPassword('');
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="vault-elevated w-full max-w-lg overflow-hidden rounded-3xl shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: '1px solid var(--border-hairline)' }}>
          <h2 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            {mode === 'create'
              ? 'Add Store Account'
              : mode === 'auth'
                ? `Connect ${account?.label}`
                : `Configure ${account?.label}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 transition hover:bg-white/10"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-4 overflow-y-auto px-6 py-5">
          {error && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">{error}</div>
          )}
          {message && (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
              {message}
            </div>
          )}

          {mode !== 'auth' ? (
            <>
              {mode === 'create' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Provider</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['epic', 'steam'] as const).map((p) => {
                      const active = provider === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setProvider(p)}
                          className="rounded-2xl px-3 py-3 text-sm font-semibold transition"
                          style={{
                            background: active ? 'var(--accent-soft)' : 'var(--bg-input)',
                            color: active ? 'var(--accent)' : 'var(--text-secondary)',
                            border: `1px solid ${active ? 'var(--accent-border)' : 'var(--border-hairline)'}`,
                          }}
                        >
                          {p === 'epic' ? 'Epic Games Store' : 'Steam'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Account Label</label>
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={provider === 'epic' ? 'Main Epic' : 'Alt Steam'}
                  className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Display Name / Identity (optional)</label>
                <input
                  value={identity}
                  onChange={(e) => setIdentity(e.target.value)}
                  placeholder="Optional reference label"
                  className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-3 rounded-2xl p-4" style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}>
                <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  Claim Preferences
                </div>
                <Toggle checked={enabled} onChange={setEnabled} label="Account enabled" description="Include in scheduled & manual runs" />
                <Toggle checked={dryRun} onChange={setDryRun} label="Dry-run mode" description="Recommended for new accounts — logs without claiming" />
                <div className="space-y-2.5 pt-3" style={{ borderTop: '1px solid var(--border-hairline)' }}>
                  <Toggle checked={includeFullGames} onChange={setIncludeFullGames} label="Claim full games" />
                  <Toggle checked={includeDlc} onChange={setIncludeDlc} label="Claim DLC & add-ons" />
                  <Toggle checked={includeBeta} onChange={setIncludeBeta} label="Include beta / playtests" />
                  <Toggle checked={includeLoot} onChange={setIncludeLoot} label="Include in-game loot" />
                </div>
              </div>

              <div className="space-y-2.5 rounded-2xl p-4" style={{ background: 'var(--bg-input)', border: '1px solid var(--accent-border)' }}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>Optional: Encrypted Auto-Sign-In</div>
                  {hasSavedCreds && account && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.clearAccountCredentials(account.id);
                        setHasSavedCreds(false);
                        setCredEmail('');
                        onSaved();
                      }}
                      className="text-[11px] font-medium text-rose-400 hover:underline"
                    >
                      Remove saved
                    </button>
                  )}
                </div>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Sealed with AES-256-GCM + HKDF for one-click <strong>Auto-Fill &amp; Sign In</strong> in Remote Browser.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    value={credEmail}
                    onChange={(e) => setCredEmail(e.target.value)}
                    placeholder="Login email / username"
                    autoComplete="off"
                    className="vault-input w-full rounded-xl px-3 py-2 text-xs"
                  />
                  <input
                    type="password"
                    value={credPassword}
                    onChange={(e) => setCredPassword(e.target.value)}
                    placeholder={hasSavedCreds ? '•••••••• (saved)' : 'Password (encrypted)'}
                    autoComplete="new-password"
                    className="vault-input w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {mode === 'edit' && (
                <div className="space-y-2.5 rounded-2xl p-4" style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}>
                  <Toggle
                    checked={overrideEnabled}
                    onChange={setOverrideEnabled}
                    label="Per-account daily schedule override"
                    description="Run this account at its own time"
                  />
                  {overrideEnabled && (
                    <input
                      type="time"
                      value={overrideTime}
                      onChange={(e) => setOverrideTime(e.target.value)}
                      className="vault-input rounded-xl px-3 py-1.5 font-mono text-xs"
                    />
                  )}
                </div>
              )}
            </>
          ) : account?.provider === 'epic' ? (
            <div className="space-y-4">
              <div className="space-y-2.5 rounded-2xl p-4" style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}>
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>Recommended: Authorization Code Flow</div>
                <ol className="list-decimal space-y-1 pl-4 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  <li>
                    <a
                      href="https://www.epicgames.com/id/api/redirect?clientId=34a02cf8f4414e29b15921876da36f9a&responseType=code"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium hover:underline"
                      style={{ color: 'var(--accent)' }}
                    >
                      Open Epic Authorization Page <ExternalLink className="h-3 w-3" />
                    </a>
                  </li>
                  <li>Copy the JSON output (or just <code className="font-mono">authorizationCode</code>).</li>
                  <li>Paste below and click <strong>Connect &amp; Save</strong>.</li>
                </ol>
                <div className="flex gap-2 pt-1">
                  <input
                    value={epicAuthCode}
                    onChange={(e) => setEpicAuthCode(e.target.value)}
                    placeholder='Paste code or {"authorizationCode":"..."}'
                    className="vault-input flex-1 rounded-xl px-3 py-2 font-mono text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy || !epicAuthCode.trim()}
                    onClick={() => completeEpic('authorization_code', epicAuthCode)}
                    className="vault-btn-accent rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    Connect
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBrowser(account.id);
                }}
                className="vault-btn-primary flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold"
              >
                <Monitor className="h-4 w-4" />
                One-Click Sign In via Remote Browser
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={startEpicDeviceAuth}
                className="vault-btn-ghost flex w-full items-center justify-center gap-2 rounded-full px-3 py-2 text-xs disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
                Try Legacy Device Authorization Flow
              </button>

              {epicChallenge && (
                <div className="space-y-3 rounded-2xl p-4" style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}>
                  <div className="font-mono text-2xl font-bold tracking-widest" style={{ color: 'var(--accent)' }}>{epicChallenge.userCode}</div>
                  <a
                    href={epicChallenge.verificationUriComplete}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs hover:underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    Open Epic authorization page <ExternalLink className="h-3 w-3" />
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => completeEpic('device_code', epicChallenge.deviceCode)}
                    className="vault-btn-accent w-full rounded-full py-2 text-xs font-semibold"
                  >
                    Complete Connection
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl p-3.5 text-xs" style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)', color: 'var(--text-secondary)' }}>
                Uses Steam&apos;s native CM client protocol. Your password is used once to issue a refresh token and is <strong>never stored</strong> unless you opt in to encrypted auto-fill.
              </div>
              <div className="space-y-2.5">
                <input
                  value={steamUser}
                  onChange={(e) => setSteamUser(e.target.value)}
                  placeholder="Steam username"
                  className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
                <input
                  type="password"
                  value={steamPassword}
                  onChange={(e) => setSteamPassword(e.target.value)}
                  placeholder="Password"
                  className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
                <input
                  value={steamGuardCode}
                  onChange={(e) => setSteamGuardCode(e.target.value)}
                  placeholder="Steam Guard email / TOTP code (optional)"
                  className="vault-input w-full rounded-xl px-3.5 py-2.5 font-mono text-sm"
                />
                {steamGuardPrompt ? (
                  <button
                    type="button"
                    disabled={busy || !steamGuardCode.trim()}
                    onClick={handleSubmitGuard}
                    className="vault-btn-accent w-full rounded-full py-2.5 text-xs font-semibold"
                  >
                    Submit Steam Guard Code
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy || !steamUser.trim() || !steamPassword}
                    onClick={handleSteamLogin}
                    className="vault-btn-primary flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-xs font-semibold disabled:opacity-50"
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    Connect Steam Account
                  </button>
                )}
              </div>

              <div className="space-y-2 pt-3" style={{ borderTop: '1px solid var(--border-hairline)' }}>
                <label className="block text-xs" style={{ color: 'var(--text-muted)' }}>Or import an existing Steam refresh token</label>
                <input
                  value={steamRefreshToken}
                  onChange={(e) => setSteamRefreshToken(e.target.value)}
                  placeholder="eyAidHlwIjogIkpXVCIs..."
                  className="vault-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                />
                <button
                  type="button"
                  disabled={busy || !steamRefreshToken.trim()}
                  onClick={handleImportSteamToken}
                  className="vault-btn-ghost rounded-full px-4 py-1.5 text-xs font-medium disabled:opacity-50"
                >
                  Encrypt &amp; Save Token
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4" style={{ borderTop: '1px solid var(--border-hairline)' }}>
          <button type="button" onClick={onClose} className="vault-btn-ghost rounded-full px-4 py-2 text-xs font-medium">
            {mode === 'auth' ? 'Close' : 'Cancel'}
          </button>
          {mode !== 'auth' && (
            <button
              type="button"
              disabled={busy}
              onClick={handleSave}
              className="vault-btn-primary rounded-full px-5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              {busy ? 'Saving...' : mode === 'create' ? 'Create Account' : 'Save Changes'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

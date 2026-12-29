import { useState, useEffect } from 'react';
import { Save, Shield, Clock, Filter, Radar, Cpu, Check } from 'lucide-react';
import { api } from '../api';
import type { AppSettings } from '../types';
import { Toggle } from '../components/ui';

export function SettingsPage({ onSaved }: { onSaved: () => void }) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [sources, setSources] = useState<Array<{ id: string; name: string; category: string; authoritative: boolean }>>([]);
  const [vault, setVault] = useState<{ algorithm: string; keySource: string; keyFingerprint: string } | null>(null);
  const [envTz, setEnvTz] = useState('UTC');
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    void api.getSettings().then((res) => {
      setSettings(res.settings);
      setSources(res.sources);
      setVault(res.vault);
      setEnvTz(res.envTimezone);
    });
  }, []);

  if (!settings) {
    return <div className="h-64 animate-pulse rounded-2xl border border-slate-800 bg-[#0f1522]" />;
  }

  const update = <K extends keyof AppSettings>(section: K, patch: Partial<AppSettings[K]>) => {
    setSettings((prev) => (prev ? { ...prev, [section]: { ...prev[section], ...patch } } : prev));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.saveSettings(settings);
      setSavedBanner(true);
      onSaved();
      setTimeout(() => setSavedBanner(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Settings</h2>
          <p className="text-sm text-slate-400">Configure schedule, claim engine safety limits, DLC preferences, and discovery sources.</p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
        >
          {savedBanner ? <Check className="h-4 w-4 text-emerald-200" /> : <Save className="h-4 w-4" />}
          {saving ? 'Saving...' : savedBanner ? 'Saved' : 'Save Settings'}
        </button>
      </div>

      {/* Scheduling */}
      <section className="space-y-4 rounded-2xl border border-slate-800/90 bg-[#0f1522] p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <Clock className="h-4 w-4 text-cyan-400" /> Scheduling & Timezone
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Toggle
            checked={settings.schedule.runOnStart}
            onChange={(v) => update('schedule', { runOnStart: v })}
            label="Run on container start"
            description="Automatically trigger enabled accounts after startup delay"
          />
          <div>
            <label className="mb-1 block text-xs text-slate-400">Startup delay (seconds)</label>
            <input
              type="number"
              min={0}
              max={600}
              value={settings.schedule.startDelaySeconds}
              onChange={(e) => update('schedule', { startDelaySeconds: Number(e.target.value) })}
              className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 font-mono text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Schedule Mode</label>
            <select
              value={settings.schedule.mode}
              onChange={(e) => update('schedule', { mode: e.target.value as any })}
              className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 text-xs text-slate-100"
            >
              <option value="daily">Daily at selected time</option>
              <option value="cron">Custom cron expression</option>
              <option value="disabled">Manual only (disabled)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Timezone (TZ env default: {envTz})</label>
            <input
              value={settings.schedule.timezone}
              onChange={(e) => update('schedule', { timezone: e.target.value })}
              placeholder="America/New_York"
              className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 font-mono text-xs text-slate-100"
            />
          </div>
          {settings.schedule.mode === 'daily' && (
            <div>
              <label className="mb-1 block text-xs text-slate-400">Daily Run Time</label>
              <input
                type="time"
                value={settings.schedule.dailyTime}
                onChange={(e) => update('schedule', { dailyTime: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>
          )}
          {settings.schedule.mode === 'cron' && (
            <div>
              <label className="mb-1 block text-xs text-slate-400">Cron Expression</label>
              <input
                value={settings.schedule.cronExpression}
                onChange={(e) => update('schedule', { cronExpression: e.target.value })}
                placeholder="0 9 * * *"
                className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>
          )}
        </div>
      </section>

      {/* DLC & Content Filters */}
      <section className="space-y-4 rounded-2xl border border-slate-800/90 bg-[#0f1522] p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <Filter className="h-4 w-4 text-fuchsia-400" /> Global & Per-Provider DLC / Content Filters
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="space-y-3 rounded-xl border border-slate-800 bg-[#080b12]/70 p-4">
            <div className="text-xs font-semibold text-slate-200">Global Defaults</div>
            <Toggle checked={settings.filters.includeFullGames} onChange={(v) => update('filters', { includeFullGames: v })} label="Full games" />
            <Toggle checked={settings.filters.includeDlc} onChange={(v) => update('filters', { includeDlc: v })} label="DLC & Add-ons" />
            <Toggle checked={settings.filters.includeBeta} onChange={(v) => update('filters', { includeBeta: v })} label="Beta / Playtest" />
            <Toggle checked={settings.filters.includeLoot} onChange={(v) => update('filters', { includeLoot: v })} label="In-game loot" />
          </div>

          <div className="space-y-3 rounded-xl border border-indigo-500/20 bg-[#080b12]/70 p-4">
            <div className="text-xs font-semibold text-indigo-200">Epic Games Overrides</div>
            <Toggle
              checked={settings.providerFilters.epic.includeFullGames}
              onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, epic: { ...settings.providerFilters.epic, includeFullGames: v } } })}
              label="Full games"
            />
            <Toggle
              checked={settings.providerFilters.epic.includeDlc}
              onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, epic: { ...settings.providerFilters.epic, includeDlc: v } } })}
              label="DLC & Add-ons"
            />
            <Toggle
              checked={settings.providerFilters.epic.includeBeta}
              onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, epic: { ...settings.providerFilters.epic, includeBeta: v } } })}
              label="Beta / Playtest"
            />
            <Toggle
              checked={settings.providerFilters.epic.includeLoot}
              onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, epic: { ...settings.providerFilters.epic, includeLoot: v } } })}
              label="In-game loot"
            />
          </div>

          <div className="space-y-3 rounded-xl border border-sky-500/20 bg-[#080b12]/70 p-4">
            <div className="text-xs font-semibold text-sky-200">Steam Overrides</div>
            <Toggle
              checked={settings.providerFilters.steam.includeFullGames}
              onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, steam: { ...settings.providerFilters.steam, includeFullGames: v } } })}
              label="Full games"
            />
            <Toggle
              checked={settings.providerFilters.steam.includeDlc}
              onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, steam: { ...settings.providerFilters.steam, includeDlc: v } } })}
              label="DLC & Add-ons"
            />
            <Toggle
              checked={settings.providerFilters.steam.includeBeta}
              onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, steam: { ...settings.providerFilters.steam, includeBeta: v } } })}
              label="Beta / Playtest"
            />
            <Toggle
              checked={settings.providerFilters.steam.includeLoot}
              onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, steam: { ...settings.providerFilters.steam, includeLoot: v } } })}
              label="In-game loot"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 pt-1">
          <div>
            <label className="mb-1 block text-xs text-slate-400">Minimum remaining minutes before ignoring</label>
            <input
              type="number"
              min={0}
              value={settings.filters.minRemainingMinutes}
              onChange={(e) => update('filters', { minRemainingMinutes: Number(e.target.value) })}
              className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 font-mono text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Region Filter (e.g. US, EU)</label>
            <input
              value={settings.filters.regionFilter}
              onChange={(e) => update('filters', { regionFilter: e.target.value })}
              placeholder="Any region"
              className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 font-mono text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Excluded Stores (comma-separated)</label>
            <input
              value={settings.filters.excludedStores.join(', ')}
              onChange={(e) =>
                update('filters', {
                  excludedStores: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              placeholder="e.g. itch.io"
              className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 text-xs text-slate-100"
            />
          </div>
        </div>
      </section>

      {/* Discovery Source Adapters */}
      <section className="space-y-4 rounded-2xl border border-slate-800/90 bg-[#0f1522] p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Radar className="h-4 w-4 text-emerald-400" /> Free Game Discovery Sources
          </div>
          <span className="text-[11px] text-slate-500">SteamDB is optional and disabled by default</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sources.map((src) => (
            <div key={src.id} className="rounded-xl border border-slate-800 bg-[#080b12]/70 px-3.5 py-2.5">
              <Toggle
                checked={Boolean(settings.discovery.enabledSources[src.id])}
                onChange={(v) =>
                  setSettings({
                    ...settings,
                    discovery: {
                      ...settings.discovery,
                      enabledSources: { ...settings.discovery.enabledSources, [src.id]: v },
                    },
                  })
                }
                label={src.name}
                description={src.id === 'steamdb' ? 'Optional · disabled by default' : `${src.category} adapter`}
              />
            </div>
          ))}
        </div>
      </section>

      {/* Claim Engine Safety & Concurrency */}
      <section className="space-y-4 rounded-2xl border border-slate-800/90 bg-[#0f1522] p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <Cpu className="h-4 w-4 text-indigo-400" /> Claim Engine Safety & Rate Limits
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-slate-400">Global Concurrency</label>
            <input
              type="number"
              min={1}
              max={10}
              value={settings.claimEngine.globalConcurrency}
              onChange={(e) => update('claimEngine', { globalConcurrency: Number(e.target.value) })}
              className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 font-mono text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Max Retries (exponential backoff)</label>
            <input
              type="number"
              min={0}
              max={10}
              value={settings.claimEngine.maxRetries}
              onChange={(e) => update('claimEngine', { maxRetries: Number(e.target.value) })}
              className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 font-mono text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Per-Account Rate Limit (req/min)</label>
            <input
              type="number"
              min={1}
              max={60}
              value={settings.claimEngine.perAccountRateLimitPerMinute}
              onChange={(e) => update('claimEngine', { perAccountRateLimitPerMinute: Number(e.target.value) })}
              className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 font-mono text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Min Randomized Delay (ms)</label>
            <input
              type="number"
              min={0}
              value={settings.claimEngine.minDelayMs}
              onChange={(e) => update('claimEngine', { minDelayMs: Number(e.target.value) })}
              className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 font-mono text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Max Randomized Delay (ms)</label>
            <input
              type="number"
              min={0}
              value={settings.claimEngine.maxDelayMs}
              onChange={(e) => update('claimEngine', { maxDelayMs: Number(e.target.value) })}
              className="w-full rounded-xl border border-slate-700 bg-[#080b12] px-3 py-2 font-mono text-xs text-slate-100"
            />
          </div>
          <div className="flex items-end pb-1">
            <Toggle
              checked={settings.claimEngine.defaultDryRunForNewAccounts}
              onChange={(v) => update('claimEngine', { defaultDryRunForNewAccounts: v })}
              label="Dry-run default for new accounts"
            />
          </div>
        </div>
      </section>

      {/* Vault Security Summary */}
      {vault && (
        <section className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-200">
            <Shield className="h-4 w-4" /> Encrypted Credential Vault
          </div>
          <div className="mt-2 grid grid-cols-1 gap-2 text-xs text-slate-300 sm:grid-cols-3">
            <div>Cipher: <span className="font-mono text-emerald-300">{vault.algorithm}</span></div>
            <div>Key Source: <span className="font-mono text-emerald-300">{vault.keySource}</span></div>
            <div>Fingerprint: <span className="font-mono text-emerald-300">{vault.keyFingerprint}</span></div>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Plaintext passwords are never stored. Account secrets are sealed with per-account HKDF-derived keys inside SQLite under <code className="font-mono">/config/claimora.db</code>.
          </p>
        </section>
      )}
    </div>
  );
}

import { useState, useEffect } from 'react';
import { Save, Shield, Clock, Filter, Radar, Cpu, Check, Palette } from 'lucide-react';
import { api } from '../api';
import type { AppSettings } from '../types';
import { Toggle } from '../components/ui';
import { ThemeSettings } from '../components/ThemeSettings';

type SectionId = 'appearance' | 'schedule' | 'filters' | 'sources' | 'security';

const SECTIONS: Array<{ id: SectionId; label: string; icon: typeof Palette }> = [
  { id: 'appearance', label: 'Appearance & Themes', icon: Palette },
  { id: 'schedule', label: 'General & Schedule', icon: Clock },
  { id: 'filters', label: 'Claim Filters & DLC', icon: Filter },
  { id: 'sources', label: 'Discovery Sources', icon: Radar },
  { id: 'security', label: 'Engine & Vault', icon: Shield },
];

export function SettingsPage({ onSaved }: { onSaved: () => void }) {
  const [section, setSection] = useState<SectionId>('appearance');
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
    return <div className="cover-shimmer h-80 w-full rounded-3xl" />;
  }

  const update = <K extends keyof AppSettings>(key: K, patch: Partial<AppSettings[K]>) => {
    setSettings((prev) => (prev ? { ...prev, [key]: { ...prev[key], ...patch } } : prev));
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Settings
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Personalize your vault theme, schedule, DLC rules, and discovery sources.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="vault-btn-primary inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold disabled:opacity-50"
        >
          {savedBanner ? <Check className="h-4 w-4 text-emerald-500" /> : <Save className="h-4 w-4" />}
          {saving ? 'Saving...' : savedBanner ? 'Saved' : 'Save Backend Settings'}
        </button>
      </div>

      {/* Clean Two-Column Anchored Settings Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <aside className="lg:col-span-3">
          <nav className="vault-glass sticky top-[80px] space-y-1 rounded-2xl p-2">
            {SECTIONS.map(({ id, label, icon: Icon }) => {
              const active = section === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSection(id)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-medium transition"
                  style={{
                    background: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {label}
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="vault-glass rounded-3xl p-6 lg:col-span-9">
          {section === 'appearance' && <ThemeSettings />}

          {section === 'schedule' && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>General &amp; Schedule</h3>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Control automatic daily claim runs and container startup behavior.</p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-2xl p-4" style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}>
                  <Toggle
                    checked={settings.schedule.runOnStart}
                    onChange={(v) => update('schedule', { runOnStart: v })}
                    label="Run on container start"
                    description="Trigger enabled accounts after delay"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>Startup Delay (seconds)</label>
                  <input
                    type="number"
                    min={0}
                    max={600}
                    value={settings.schedule.startDelaySeconds}
                    onChange={(e) => update('schedule', { startDelaySeconds: Number(e.target.value) })}
                    className="vault-input w-full rounded-xl px-3.5 py-2.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>Schedule Mode</label>
                  <select
                    value={settings.schedule.mode}
                    onChange={(e) => update('schedule', { mode: e.target.value as any })}
                    className="vault-input w-full rounded-xl px-3.5 py-2.5 text-xs"
                  >
                    <option value="daily">Daily at selected time</option>
                    <option value="cron">Custom cron expression</option>
                    <option value="disabled">Manual only</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>Timezone (TZ env: {envTz})</label>
                  <input
                    value={settings.schedule.timezone}
                    onChange={(e) => update('schedule', { timezone: e.target.value })}
                    className="vault-input w-full rounded-xl px-3.5 py-2.5 font-mono text-xs"
                  />
                </div>
                {settings.schedule.mode === 'daily' && (
                  <div>
                    <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>Daily Run Time</label>
                    <input
                      type="time"
                      value={settings.schedule.dailyTime}
                      onChange={(e) => update('schedule', { dailyTime: e.target.value })}
                      className="vault-input w-full rounded-xl px-3.5 py-2.5 font-mono text-xs"
                    />
                  </div>
                )}
                {settings.schedule.mode === 'cron' && (
                  <div>
                    <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>Cron Expression</label>
                    <input
                      value={settings.schedule.cronExpression}
                      onChange={(e) => update('schedule', { cronExpression: e.target.value })}
                      className="vault-input w-full rounded-xl px-3.5 py-2.5 font-mono text-xs"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {section === 'filters' && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>Claim Filters &amp; DLC</h3>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Disable DLC claiming for Epic, Steam, or both without affecting full games.</p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="space-y-3 rounded-2xl p-4" style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}>
                  <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>Global</div>
                  <Toggle checked={settings.filters.includeFullGames} onChange={(v) => update('filters', { includeFullGames: v })} label="Full games" />
                  <Toggle checked={settings.filters.includeDlc} onChange={(v) => update('filters', { includeDlc: v })} label="DLC & Add-ons" />
                  <Toggle checked={settings.filters.includeBeta} onChange={(v) => update('filters', { includeBeta: v })} label="Beta / Playtest" />
                  <Toggle checked={settings.filters.includeLoot} onChange={(v) => update('filters', { includeLoot: v })} label="In-game loot" />
                </div>
                <div className="space-y-3 rounded-2xl p-4" style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}>
                  <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>Epic Games</div>
                  <Toggle checked={settings.providerFilters.epic.includeFullGames} onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, epic: { ...settings.providerFilters.epic, includeFullGames: v } } })} label="Full games" />
                  <Toggle checked={settings.providerFilters.epic.includeDlc} onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, epic: { ...settings.providerFilters.epic, includeDlc: v } } })} label="DLC & Add-ons" />
                  <Toggle checked={settings.providerFilters.epic.includeBeta} onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, epic: { ...settings.providerFilters.epic, includeBeta: v } } })} label="Beta / Playtest" />
                  <Toggle checked={settings.providerFilters.epic.includeLoot} onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, epic: { ...settings.providerFilters.epic, includeLoot: v } } })} label="In-game loot" />
                </div>
                <div className="space-y-3 rounded-2xl p-4" style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}>
                  <div className="text-xs font-semibold text-sky-400">Steam</div>
                  <Toggle checked={settings.providerFilters.steam.includeFullGames} onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, steam: { ...settings.providerFilters.steam, includeFullGames: v } } })} label="Full games" />
                  <Toggle checked={settings.providerFilters.steam.includeDlc} onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, steam: { ...settings.providerFilters.steam, includeDlc: v } } })} label="DLC & Add-ons" />
                  <Toggle checked={settings.providerFilters.steam.includeBeta} onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, steam: { ...settings.providerFilters.steam, includeBeta: v } } })} label="Beta / Playtest" />
                  <Toggle checked={settings.providerFilters.steam.includeLoot} onChange={(v) => setSettings({ ...settings, providerFilters: { ...settings.providerFilters, steam: { ...settings.providerFilters.steam, includeLoot: v } } })} label="In-game loot" />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>Min Remaining Minutes</label>
                  <input type="number" min={0} value={settings.filters.minRemainingMinutes} onChange={(e) => update('filters', { minRemainingMinutes: Number(e.target.value) })} className="vault-input w-full rounded-xl px-3.5 py-2 font-mono text-xs" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>Region Filter</label>
                  <input value={settings.filters.regionFilter} onChange={(e) => update('filters', { regionFilter: e.target.value })} placeholder="Any region" className="vault-input w-full rounded-xl px-3.5 py-2 font-mono text-xs" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>Excluded Stores</label>
                  <input value={settings.filters.excludedStores.join(', ')} onChange={(e) => update('filters', { excludedStores: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} placeholder="e.g. itch.io" className="vault-input w-full rounded-xl px-3.5 py-2 text-xs" />
                </div>
              </div>
            </div>
          )}

          {section === 'sources' && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>Discovery Sources</h3>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>SteamDB is optional and disabled by default.</p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {sources.map((src) => (
                  <div key={src.id} className="rounded-2xl p-3.5" style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}>
                    <Toggle
                      checked={Boolean(settings.discovery.enabledSources[src.id])}
                      onChange={(v) =>
                        setSettings({
                          ...settings,
                          discovery: { ...settings.discovery, enabledSources: { ...settings.discovery.enabledSources, [src.id]: v } },
                        })
                      }
                      label={src.name}
                      description={src.id === 'steamdb' ? 'Optional · off by default' : `${src.category} adapter`}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'security' && (
            <div className="space-y-6">
              <div>
                <h3 className="flex items-center gap-2 font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                  <Cpu className="h-4 w-4" style={{ color: 'var(--accent)' }} /> Claim Engine Safety Limits
                </h3>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Concurrency, rate limiting, exponential backoff, and dry-run defaults.</p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>Global Concurrency</label>
                  <input type="number" min={1} max={10} value={settings.claimEngine.globalConcurrency} onChange={(e) => update('claimEngine', { globalConcurrency: Number(e.target.value) })} className="vault-input w-full rounded-xl px-3.5 py-2 font-mono text-xs" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>Max Retries</label>
                  <input type="number" min={0} max={10} value={settings.claimEngine.maxRetries} onChange={(e) => update('claimEngine', { maxRetries: Number(e.target.value) })} className="vault-input w-full rounded-xl px-3.5 py-2 font-mono text-xs" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>Per-Account Rate/min</label>
                  <input type="number" min={1} max={60} value={settings.claimEngine.perAccountRateLimitPerMinute} onChange={(e) => update('claimEngine', { perAccountRateLimitPerMinute: Number(e.target.value) })} className="vault-input w-full rounded-xl px-3.5 py-2 font-mono text-xs" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>Min Delay (ms)</label>
                  <input type="number" min={0} value={settings.claimEngine.minDelayMs} onChange={(e) => update('claimEngine', { minDelayMs: Number(e.target.value) })} className="vault-input w-full rounded-xl px-3.5 py-2 font-mono text-xs" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>Max Delay (ms)</label>
                  <input type="number" min={0} value={settings.claimEngine.maxDelayMs} onChange={(e) => update('claimEngine', { maxDelayMs: Number(e.target.value) })} className="vault-input w-full rounded-xl px-3.5 py-2 font-mono text-xs" />
                </div>
                <div className="flex items-end pb-1">
                  <Toggle checked={settings.claimEngine.defaultDryRunForNewAccounts} onChange={(v) => update('claimEngine', { defaultDryRunForNewAccounts: v })} label="Dry-run default" />
                </div>
              </div>

              {vault && (
                <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
                    <Shield className="h-4 w-4" /> Encrypted Credential Vault
                  </div>
                  <div className="mt-2 grid grid-cols-1 gap-2 font-mono text-xs sm:grid-cols-3" style={{ color: 'var(--text-secondary)' }}>
                    <div>Cipher: <span className="text-emerald-400">{vault.algorithm}</span></div>
                    <div>Source: <span className="text-emerald-400">{vault.keySource}</span></div>
                    <div>Key ID: <span className="text-emerald-400">{vault.keyFingerprint}</span></div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

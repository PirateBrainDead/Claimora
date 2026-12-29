import { Check, RotateCcw, Sparkles } from 'lucide-react';
import { ACCENT_PRESETS, THEME_OPTIONS, useTheme } from '../theme';
import { Toggle } from './ui';

export function ThemeSettings() {
  const { prefs, updatePrefs, resetPrefs } = useTheme();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
            Appearance &amp; Themes
          </h3>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Switches live with zero reload and persists automatically across sessions.
          </p>
        </div>
        <button
          type="button"
          onClick={resetPrefs}
          className="vault-btn-ghost inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs"
        >
          <RotateCcw className="h-3 w-3" /> Reset Default
        </button>
      </div>

      {/* Live Mini Preview Card */}
      <div
        className="relative overflow-hidden rounded-3xl p-5"
        style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}
      >
        <div
          className="ambient-glow pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full blur-[60px]"
          style={{ background: 'var(--accent-glow)' }}
        />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className="flex h-12 w-12 items-center justify-center rounded-2xl"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Live Theme Preview
              </div>
              <div className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {THEME_OPTIONS.find((t) => t.id === prefs.theme)?.name} · {prefs.accent.toUpperCase()} · {prefs.density}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="vault-btn-primary rounded-full px-4 py-1.5 text-xs font-semibold">Primary</span>
            <span className="vault-btn-accent rounded-full px-4 py-1.5 text-xs font-semibold">Accent</span>
            <span className="vault-btn-ghost rounded-full px-4 py-1.5 text-xs font-medium">Ghost</span>
          </div>
        </div>
      </div>

      {/* Theme Swatches */}
      <div>
        <div className="mb-2.5 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
          Curated Themes
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {THEME_OPTIONS.map((t) => {
            const active = prefs.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => updatePrefs({ theme: t.id })}
                className="flex items-center justify-between gap-3 rounded-2xl p-3.5 text-left transition"
                style={{
                  background: t.surface,
                  border: `1.5px solid ${active ? 'var(--accent)' : t.border}`,
                  boxShadow: active ? '0 0 0 3px var(--accent-soft)' : undefined,
                }}
              >
                <div className="flex items-center gap-3">
                  <span
                    className="h-9 w-9 shrink-0 rounded-xl"
                    style={{ background: `linear-gradient(135deg, ${t.bg} 45%, ${t.surface} 100%)`, border: `1px solid ${t.border}` }}
                  />
                  <div>
                    <div className="text-xs font-semibold" style={{ color: t.fg }}>{t.name}</div>
                    <div className="text-[10px]" style={{ color: t.id === 'daylight' ? '#52525b' : '#a1a1aa' }}>
                      {t.description}
                    </div>
                  </div>
                </div>
                {active && <Check className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Accent Picker */}
      <div>
        <div className="mb-2.5 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
          Accent Color
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {ACCENT_PRESETS.map((a) => {
            const selected = prefs.accent.toLowerCase() === a.hex.toLowerCase();
            return (
              <button
                key={a.hex}
                type="button"
                onClick={() => updatePrefs({ accent: a.hex })}
                className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium transition"
                style={{
                  background: selected ? 'var(--accent-soft)' : 'var(--bg-input)',
                  color: selected ? 'var(--text-primary)' : 'var(--text-secondary)',
                  border: `1px solid ${selected ? 'var(--accent-border)' : 'var(--border-hairline)'}`,
                }}
              >
                <span className="h-3.5 w-3.5 rounded-full" style={{ background: a.hex, border: '1px solid rgba(255,255,255,0.2)' }} />
                {a.name}
              </button>
            );
          })}

          <label
            className="inline-flex cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)', color: 'var(--text-secondary)' }}
          >
            <input
              type="color"
              value={prefs.accent}
              onChange={(e) => updatePrefs({ accent: e.target.value })}
              className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
            />
            Custom
          </label>
        </div>
      </div>

      {/* Extra Visual Controls */}
      <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2" style={{ borderTop: '1px solid var(--border-hairline)' }}>
        <div className="rounded-2xl p-4" style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}>
          <Toggle
            checked={prefs.ambientGlow}
            onChange={(v) => updatePrefs({ ambientGlow: v })}
            label="Ambient Artwork Glow"
            description="Soft atmospheric glow behind hero and previews"
          />
        </div>
        <div className="rounded-2xl p-4" style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}>
          <Toggle
            checked={prefs.reducedGlass}
            onChange={(v) => updatePrefs({ reducedGlass: v })}
            label="Reduced Glass / Solid Surfaces"
            description="Prefer crisp opaque panels over blur"
          />
        </div>
        <div className="sm:col-span-2">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Grid Card Density
          </div>
          <div className="inline-flex rounded-full p-1" style={{ background: 'var(--bg-input)', border: '1px solid var(--border-hairline)' }}>
            {(['comfortable', 'compact'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => updatePrefs({ density: d })}
                className="rounded-full px-5 py-1.5 text-xs font-medium capitalize transition"
                style={
                  prefs.density === d
                    ? { background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                {d}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

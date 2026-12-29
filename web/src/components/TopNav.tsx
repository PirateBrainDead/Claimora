import { useState, useRef, useEffect } from 'react';
import {
  Search,
  Settings,
  Palette,
  Vault,
  Menu,
  X,
  Check,
} from 'lucide-react';
import { ACCENT_PRESETS, THEME_OPTIONS, useTheme } from '../theme';

export type NavPageId = 'dashboard' | 'freegames' | 'library' | 'accounts' | 'activity' | 'browser' | 'settings';

const PRIMARY_NAV: Array<{ id: NavPageId; label: string }> = [
  { id: 'dashboard', label: 'Overview' },
  { id: 'freegames', label: 'Discover' },
  { id: 'library', label: 'Library' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'activity', label: 'Activity' },
  { id: 'browser', label: 'Remote' },
];

export function TopNav({
  page,
  onNavigate,
  onOpenPalette,
  needsAuthCount,
  activeOffersCount,
  runningJobs,
}: {
  page: NavPageId;
  onNavigate: (page: NavPageId) => void;
  onOpenPalette: () => void;
  needsAuthCount: number;
  activeOffersCount: number;
  runningJobs: number;
}) {
  const { prefs, updatePrefs } = useTheme();
  const [themeOpen, setThemeOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setThemeOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  return (
    <header className="vault-nav sticky top-0 z-40">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-4 px-5 lg:px-10">
        {/* Left: Brand Emblem + Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="flex shrink-0 items-center gap-2.5 text-left transition hover:opacity-90"
        >
          <span
            className="flex h-9 w-9 items-center justify-center rounded-xl"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Vault className="h-4.5 w-4.5" strokeWidth={2.2} />
          </span>
          <span className="hidden font-display text-lg font-bold tracking-tight sm:inline" style={{ color: 'var(--text-primary)' }}>
            Claimora
          </span>
        </button>

        {/* Center: Floating Segmented Pill Nav */}
        <nav
          className="hidden items-center gap-0.5 rounded-full p-1 lg:flex"
          style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}
        >
          {PRIMARY_NAV.map((item) => {
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className="relative flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium transition-all duration-200"
                style={{
                  background: active ? 'var(--btn-primary-bg)' : 'transparent',
                  color: active ? 'var(--btn-primary-fg)' : 'var(--text-secondary)',
                }}
              >
                {item.label}
                {item.id === 'accounts' && needsAuthCount > 0 && (
                  <span
                    className="h-1.5 w-1.5 rounded-full animate-pulse"
                    style={{ background: active ? '#d97706' : '#f59e0b' }}
                    title={`${needsAuthCount} account(s) need attention`}
                  />
                )}
                {item.id === 'freegames' && activeOffersCount > 0 && !active && (
                  <span className="font-mono text-[10px] tabular-nums opacity-60">{activeOffersCount}</span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Command Palette, Quick Theme, Settings, Live Status */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenPalette}
            className="vault-btn-ghost flex items-center gap-2 rounded-full px-3 py-1.5 text-xs"
            style={{ color: 'var(--text-secondary)' }}
            title="Quick Command Palette (Ctrl+K)"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Search</span>
            <kbd
              className="hidden rounded px-1.5 py-0.5 font-mono text-[10px] md:inline"
              style={{ background: 'rgba(161,161,170,0.12)', color: 'var(--text-muted)' }}
            >
              ⌘K
            </kbd>
          </button>

          {/* Quick Theme Popover */}
          <div ref={popRef} className="relative">
            <button
              type="button"
              onClick={() => setThemeOpen((o) => !o)}
              className="vault-btn-ghost flex h-9 w-9 items-center justify-center rounded-full"
              title="Switch Theme & Accent"
            >
              <Palette className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            </button>

            {themeOpen && (
              <div className="vault-elevated absolute right-0 top-full mt-2 w-64 rounded-2xl p-4 shadow-2xl">
                <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Theme
                </div>
                <div className="mt-2 space-y-1">
                  {THEME_OPTIONS.map((t) => {
                    const selected = prefs.theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => updatePrefs({ theme: t.id })}
                        className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition hover:bg-white/5"
                        style={{ color: selected ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                      >
                        <span className="flex items-center gap-2.5">
                          <span
                            className="h-4 w-4 rounded-full"
                            style={{ background: t.bg, border: `1.5px solid ${t.border}` }}
                          />
                          {t.name}
                        </span>
                        {selected && <Check className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--border-hairline)' }}>
                  <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    Accent
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {ACCENT_PRESETS.map((a) => (
                      <button
                        key={a.hex}
                        type="button"
                        onClick={() => updatePrefs({ accent: a.hex })}
                        title={a.name}
                        className="h-6 w-6 rounded-full transition hover:scale-110"
                        style={{
                          background: a.hex,
                          boxShadow:
                            prefs.accent.toLowerCase() === a.hex.toLowerCase()
                              ? '0 0 0 2px var(--bg-canvas), 0 0 0 4px var(--text-primary)'
                              : 'inset 0 0 0 1px rgba(255,255,255,0.2)',
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="vault-btn-ghost flex h-9 w-9 items-center justify-center rounded-full"
            style={
              page === 'settings'
                ? { background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)' }
                : undefined
            }
            title="Settings"
          >
            <Settings className="h-4 w-4" />
          </button>

          <div
            className="hidden items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-medium xl:flex"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)', color: 'var(--text-secondary)' }}
          >
            <span
              className={`h-2 w-2 rounded-full ${runningJobs > 0 ? 'animate-pulse' : ''}`}
              style={{ background: runningJobs > 0 ? 'var(--accent)' : '#10b981' }}
            />
            {runningJobs > 0 ? 'Running' : 'Ready'}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            className="vault-btn-ghost flex h-9 w-9 items-center justify-center rounded-full lg:hidden"
            aria-label="Menu"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Nav */}
      {mobileOpen && (
        <div
          className="border-t px-4 py-3 lg:hidden"
          style={{ borderColor: 'var(--border-hairline)', background: 'var(--bg-elevated-solid)' }}
        >
          <div className="grid grid-cols-2 gap-1.5">
            {[...PRIMARY_NAV, { id: 'settings' as NavPageId, label: 'Settings' }].map((item) => {
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.id);
                    setMobileOpen(false);
                  }}
                  className="rounded-xl px-3 py-2 text-left text-sm font-medium"
                  style={{
                    background: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}

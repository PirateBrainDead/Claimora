import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search,
  LayoutDashboard,
  Sparkles,
  Library,
  Users,
  Activity,
  Monitor,
  Settings,
  Play,
  RefreshCw,
  Palette,
  ArrowRight,
} from 'lucide-react';
import type { AccountRecord, ProviderId } from '../types';
import type { NavPageId } from './TopNav';
import { THEME_OPTIONS, useTheme } from '../theme';

interface CommandItem {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  icon: React.ReactNode;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  accounts,
  onNavigate,
  onRunJob,
  onSyncFeeds,
}: {
  open: boolean;
  onClose: () => void;
  accounts: AccountRecord[];
  onNavigate: (page: NavPageId, opts?: { accountId?: string }) => void;
  onRunJob: (scope: 'all' | 'provider', provider?: ProviderId) => void;
  onSyncFeeds: () => void;
}) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const { updatePrefs } = useTheme();

  useEffect(() => {
    if (open) {
      setQuery('');
      setCursor(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [
      { id: 'act-run-all', group: 'Actions', label: 'Run All Accounts', subtitle: 'Start claiming free offers', icon: <Play className="h-4 w-4" />, run: () => onRunJob('all') },
      { id: 'act-run-epic', group: 'Actions', label: 'Run Epic Accounts', icon: <Play className="h-4 w-4" />, run: () => onRunJob('provider', 'epic') },
      { id: 'act-run-steam', group: 'Actions', label: 'Run Steam Accounts', icon: <Play className="h-4 w-4" />, run: () => onRunJob('provider', 'steam') },
      { id: 'act-sync', group: 'Actions', label: 'Sync Discovery Feeds', subtitle: 'Refresh all enabled sources', icon: <RefreshCw className="h-4 w-4" />, run: onSyncFeeds },

      { id: 'nav-overview', group: 'Navigate', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" />, run: () => onNavigate('dashboard') },
      { id: 'nav-discover', group: 'Navigate', label: 'Discover Free Games', icon: <Sparkles className="h-4 w-4" />, run: () => onNavigate('freegames') },
      { id: 'nav-library', group: 'Navigate', label: 'Owned Libraries', icon: <Library className="h-4 w-4" />, run: () => onNavigate('library') },
      { id: 'nav-accounts', group: 'Navigate', label: 'Accounts', icon: <Users className="h-4 w-4" />, run: () => onNavigate('accounts') },
      { id: 'nav-activity', group: 'Navigate', label: 'Activity & Live Logs', icon: <Activity className="h-4 w-4" />, run: () => onNavigate('activity') },
      { id: 'nav-remote', group: 'Navigate', label: 'Remote Browser (noVNC)', icon: <Monitor className="h-4 w-4" />, run: () => onNavigate('browser') },
      { id: 'nav-settings', group: 'Navigate', label: 'Settings & Themes', icon: <Settings className="h-4 w-4" />, run: () => onNavigate('settings') },
    ];

    for (const acc of accounts) {
      list.push({
        id: `acc-${acc.id}`,
        group: 'Account Libraries',
        label: acc.label,
        subtitle: `${acc.provider.toUpperCase()} · ${acc.gameCount} games`,
        icon: <Library className="h-4 w-4" />,
        run: () => onNavigate('library', { accountId: acc.id }),
      });
    }

    for (const t of THEME_OPTIONS) {
      list.push({
        id: `theme-${t.id}`,
        group: 'Themes',
        label: `Switch theme: ${t.name}`,
        subtitle: t.description,
        icon: <Palette className="h-4 w-4" />,
        run: () => updatePrefs({ theme: t.id }),
      });
    }

    return list;
  }, [accounts, onNavigate, onRunJob, onSyncFeeds, updatePrefs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || (i.subtitle ?? '').toLowerCase().includes(q) || i.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCursor((c) => Math.min(filtered.length - 1, c + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCursor((c) => Math.max(0, c - 1));
      } else if (e.key === 'Enter' && filtered[cursor]) {
        e.preventDefault();
        filtered[cursor].run();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, cursor, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-[12vh] backdrop-blur-md"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="vault-elevated w-full max-w-xl overflow-hidden rounded-3xl shadow-2xl">
        <div className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: '1px solid var(--border-hairline)' }}>
          <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page, account, theme, or action..."
            className="w-full bg-transparent text-sm outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <kbd
            className="rounded-md px-1.5 py-0.5 font-mono text-[10px]"
            style={{ background: 'rgba(161,161,170,0.14)', color: 'var(--text-muted)' }}
          >
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              No matching commands
            </div>
          ) : (
            filtered.map((item, idx) => {
              const active = idx === cursor;
              const prevGroup = idx > 0 ? filtered[idx - 1].group : null;
              return (
                <div key={item.id}>
                  {item.group !== prevGroup && (
                    <div
                      className="px-3 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-widest"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setCursor(idx)}
                    onClick={() => {
                      item.run();
                      onClose();
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition"
                    style={{
                      background: active ? 'var(--accent-soft)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}>{item.icon}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{item.label}</span>
                        {item.subtitle && (
                          <span className="block truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {item.subtitle}
                          </span>
                        )}
                      </span>
                    </span>
                    {active && <ArrowRight className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

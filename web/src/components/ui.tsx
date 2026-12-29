import React from 'react';
import type { AccountAuthStatus, ContentType } from '../types';

export function StatusBadge({ status }: { status: AccountAuthStatus }) {
  const map: Record<AccountAuthStatus, { label: string; dot: string; text: string; bg: string }> = {
    connected: { label: 'Connected', dot: '#10b981', text: '#34d399', bg: 'rgba(16,185,129,0.12)' },
    expired: { label: 'Expired', dot: '#f59e0b', text: '#fbbf24', bg: 'rgba(245,158,11,0.12)' },
    reauth_required: { label: 'Reauth Required', dot: '#f59e0b', text: '#fcd34d', bg: 'rgba(245,158,11,0.14)' },
    error: { label: 'Error', dot: '#f43f5e', text: '#fb7185', bg: 'rgba(244,63,94,0.12)' },
    pending: { label: 'Not Linked', dot: '#71717a', text: 'var(--text-secondary)', bg: 'rgba(113,113,122,0.14)' },
  };
  const cfg = map[status];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
      style={{ background: cfg.bg, color: cfg.text }}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${status === 'reauth_required' ? 'animate-pulse' : ''}`}
        style={{ background: cfg.dot }}
      />
      {cfg.label}
    </span>
  );
}

export function StoreBadge({ store, solid = false }: { store: string; solid?: boolean }) {
  const low = store.toLowerCase();
  let accent = '#a1a1aa';
  if (low.includes('epic')) accent = '#fafafa';
  else if (low.includes('steam')) accent = '#38bdf8';
  else if (low.includes('playstation')) accent = '#60a5fa';
  else if (low.includes('xbox')) accent = '#4ade80';
  else if (low.includes('ubisoft')) accent = '#93c5fd';
  else if (low.includes('indiegala')) accent = '#fb7185';
  else if (low.includes('humble')) accent = '#f87171';
  else if (low.includes('fanatical')) accent = '#fb923c';
  else if (low.includes('gog')) accent = '#c084fc';
  else if (low.includes('lenovo')) accent = '#22d3ee';

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium tracking-tight"
      style={
        solid
          ? {
              background: 'rgba(9, 9, 11, 0.72)',
              color: '#fafafa',
              border: '1px solid rgba(255,255,255,0.14)',
              backdropFilter: 'blur(12px)',
            }
          : {
              background: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-hairline)',
            }
      }
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: accent }} />
      {store}
    </span>
  );
}

export function ContentTypeBadge({ type }: { type: ContentType }) {
  const labels: Record<ContentType, string> = {
    game: 'Full Game',
    dlc: 'DLC',
    beta: 'Beta',
    loot: 'Loot',
    other: 'Other',
  };
  return (
    <span
      className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
      style={{
        background: type === 'dlc' ? 'var(--accent-soft)' : 'rgba(161,161,170,0.12)',
        color: type === 'dlc' ? 'var(--accent)' : 'var(--text-secondary)',
        border: `1px solid ${type === 'dlc' ? 'var(--accent-border)' : 'var(--border-hairline)'}`,
      }}
    >
      {labels[type]}
    </span>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center justify-between gap-4 text-left ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
    >
      {(label || description) && (
        <div className="min-w-0">
          {label && (
            <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              {label}
            </div>
          )}
          {description && (
            <div className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              {description}
            </div>
          )}
        </div>
      )}
      <span
        className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
        style={{
          background: checked ? 'var(--accent)' : 'rgba(113,113,122,0.28)',
          border: `1px solid ${checked ? 'var(--accent)' : 'var(--border-hairline)'}`,
        }}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full shadow-sm transition-transform duration-200 ${
            checked ? 'translate-x-4' : 'translate-x-0.5'
          }`}
          style={{ background: checked ? 'var(--accent-fg)' : '#fafafa' }}
        />
      </span>
    </button>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      className="vault-glass flex flex-col items-center justify-center rounded-3xl px-6 py-16 text-center"
      style={{ borderStyle: 'dashed' }}
    >
      <div
        className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl"
        style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
      >
        {icon}
      </div>
      <h3 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
        {title}
      </h3>
      <p className="mt-1.5 max-w-md text-sm" style={{ color: 'var(--text-secondary)' }}>
        {description}
      </p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function SkeletonCard({ aspectClass = 'aspect-[16/9]' }: { aspectClass?: string }) {
  return (
    <div className="vault-glass overflow-hidden rounded-2xl">
      <div className={`cover-shimmer w-full ${aspectClass}`} />
      <div className="space-y-2.5 p-4">
        <div className="cover-shimmer h-4 w-3/4 rounded-md" />
        <div className="cover-shimmer h-3 w-1/2 rounded-md" />
      </div>
    </div>
  );
}

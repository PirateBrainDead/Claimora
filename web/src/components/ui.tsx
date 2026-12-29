import React from 'react';
import type { AccountAuthStatus, ContentType } from '../types';

export function StatusBadge({ status }: { status: AccountAuthStatus }) {
  const styles: Record<AccountAuthStatus, string> = {
    connected: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    expired: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    reauth_required: 'bg-amber-500/15 text-amber-200 border-amber-400/40',
    error: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    pending: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  };
  const labels: Record<AccountAuthStatus, string> = {
    connected: 'Connected',
    expired: 'Expired',
    reauth_required: 'Reauth Required',
    error: 'Error',
    pending: 'Not Linked',
  };
  const dots: Record<AccountAuthStatus, string> = {
    connected: 'bg-emerald-400',
    expired: 'bg-amber-400',
    reauth_required: 'bg-amber-300 animate-pulse',
    error: 'bg-rose-400',
    pending: 'bg-slate-400',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles[status]}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dots[status]}`} />
      {labels[status]}
    </span>
  );
}

export function StoreBadge({ store }: { store: string }) {
  const low = store.toLowerCase();
  let cls = 'bg-slate-700/50 text-slate-200 border-slate-600/40';
  if (low.includes('epic')) cls = 'bg-indigo-500/15 text-indigo-200 border-indigo-400/30';
  else if (low.includes('steam')) cls = 'bg-sky-500/15 text-sky-200 border-sky-400/30';
  else if (low.includes('playstation')) cls = 'bg-blue-600/20 text-blue-200 border-blue-400/30';
  else if (low.includes('xbox')) cls = 'bg-emerald-600/20 text-emerald-200 border-emerald-400/30';
  else if (low.includes('ubisoft')) cls = 'bg-violet-500/20 text-violet-200 border-violet-400/30';
  else if (low.includes('indiegala')) cls = 'bg-rose-500/15 text-rose-200 border-rose-400/30';
  else if (low.includes('humble')) cls = 'bg-red-500/15 text-red-200 border-red-400/30';
  else if (low.includes('fanatical')) cls = 'bg-orange-500/15 text-orange-200 border-orange-400/30';
  else if (low.includes('gog')) cls = 'bg-purple-500/15 text-purple-200 border-purple-400/30';
  else if (low.includes('lenovo')) cls = 'bg-cyan-500/15 text-cyan-200 border-cyan-400/30';

  return <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${cls}`}>{store}</span>;
}

export function ContentTypeBadge({ type }: { type: ContentType }) {
  const styles: Record<ContentType, string> = {
    game: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25',
    dlc: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/25',
    beta: 'bg-amber-500/15 text-amber-300 border-amber-500/25',
    loot: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/25',
    other: 'bg-slate-500/15 text-slate-300 border-slate-500/25',
  };
  const labels: Record<ContentType, string> = {
    game: 'Full Game',
    dlc: 'DLC',
    beta: 'Beta',
    loot: 'Loot',
    other: 'Other',
  };
  return <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${styles[type]}`}>{labels[type]}</span>;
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
      className={`group flex w-full items-center justify-between gap-4 text-left ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
    >
      {(label || description) && (
        <div className="min-w-0">
          {label && <div className="text-sm font-medium text-slate-100">{label}</div>}
          {description && <div className="text-xs text-slate-400">{description}</div>}
        </div>
      )}
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
          checked ? 'border-indigo-400/50 bg-indigo-500' : 'border-slate-600 bg-slate-800'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0.5'
          }`}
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
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700/70 bg-[#0f1522]/60 px-6 py-14 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/10 text-indigo-300 ring-1 ring-indigo-500/20">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-slate-100">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-slate-400">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

import { Clock } from 'lucide-react';

export function formatRemaining(endsAt: string | null): { text: string; urgent: boolean; expired: boolean } {
  if (!endsAt) return { text: 'Ongoing', urgent: false, expired: false };
  const diff = Date.parse(endsAt) - Date.now();
  if (Number.isNaN(diff)) return { text: 'Active', urgent: false, expired: false };
  if (diff <= 0) return { text: 'Ended', urgent: false, expired: true };

  const minutes = Math.floor(diff / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days >= 2) return { text: `${days}d left`, urgent: false, expired: false };
  if (hours >= 1) return { text: `${hours}h ${minutes % 60}m`, urgent: hours < 48, expired: false };
  return { text: `${Math.max(1, minutes)}m left`, urgent: true, expired: false };
}

export function Countdown({ endsAt, overlay = false }: { endsAt: string | null; overlay?: boolean }) {
  const { text, urgent, expired } = formatRemaining(endsAt);
  if (expired) {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
        <Clock className="h-3 w-3" /> Ended
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums"
      style={
        overlay
          ? {
              background: urgent ? 'rgba(245, 158, 11, 0.9)' : 'rgba(9, 9, 11, 0.72)',
              color: urgent ? '#09090B' : '#FAFAFA',
              backdropFilter: 'blur(10px)',
            }
          : {
              background: urgent ? 'var(--accent-soft)' : 'transparent',
              color: urgent ? 'var(--accent)' : 'var(--text-muted)',
              paddingLeft: urgent ? '0.5rem' : '0',
              paddingRight: urgent ? '0.5rem' : '0',
            }
      }
      title={endsAt ? new Date(endsAt).toLocaleString() : 'No fixed expiration announced'}
    >
      <Clock className="h-3 w-3" />
      {text}
    </span>
  );
}

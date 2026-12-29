import { Clock } from 'lucide-react';

export function formatRemaining(endsAt: string | null): { text: string; urgent: boolean; expired: boolean } {
  if (!endsAt) return { text: 'No end date', urgent: false, expired: false };
  const diff = Date.parse(endsAt) - Date.now();
  if (Number.isNaN(diff)) return { text: 'Active', urgent: false, expired: false };
  if (diff <= 0) return { text: 'Expired', urgent: false, expired: true };

  const minutes = Math.floor(diff / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days >= 2) return { text: `${days}d left`, urgent: false, expired: false };
  if (hours >= 1) return { text: `${hours}h ${minutes % 60}m left`, urgent: hours < 48, expired: false };
  return { text: `${Math.max(1, minutes)}m left`, urgent: true, expired: false };
}

export function Countdown({ endsAt }: { endsAt: string | null }) {
  const { text, urgent, expired } = formatRemaining(endsAt);
  if (expired) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
        <Clock className="h-3 w-3" />
        Ended
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-medium ${
        urgent ? 'text-amber-300' : 'text-slate-400'
      }`}
      title={endsAt ? new Date(endsAt).toLocaleString() : 'No fixed expiration announced'}
    >
      <Clock className="h-3 w-3" />
      {text}
    </span>
  );
}

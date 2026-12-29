import { ExternalLink, CheckCircle2, Sparkles } from 'lucide-react';
import type { CanonicalOfferRecord } from '../types';
import { StoreBadge, ContentTypeBadge } from './ui';
import { Countdown } from './Countdown';
import { SourcePills } from './SourcePills';

export function SpotlightHero({
  offer,
  onExploreAll,
}: {
  offer: CanonicalOfferRecord;
  onExploreAll: () => void;
}) {
  const artwork = offer.cachedCoverUrl || offer.coverUrl;

  return (
    <section
      className="relative overflow-hidden rounded-[2rem]"
      style={{
        border: '1px solid var(--border-hairline)',
        background: '#0b0c10',
        minHeight: '360px',
      }}
    >
      {/* Full-bleed background artwork */}
      {artwork && (
        <>
          <img
            src={artwork}
            alt={offer.canonicalTitle}
            className="absolute inset-0 h-full w-full scale-[1.03] object-cover opacity-80 transition duration-700"
          />
          <div
            className="ambient-glow pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full blur-[120px]"
            style={{ background: 'var(--accent-glow)' }}
          />
        </>
      )}

      {/* Cinematic left & bottom gradient scrims */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(9,9,11,0.96) 0%, rgba(9,9,11,0.82) 45%, rgba(9,9,11,0.22) 100%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: 'linear-gradient(180deg, transparent 40%, rgba(9,9,11,0.94) 100%)',
        }}
      />

      {/* Content */}
      <div className="relative z-10 flex min-h-[360px] flex-col justify-end p-7 sm:p-10 lg:p-12">
        <div className="max-w-2xl space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em]"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Sparkles className="h-3 w-3" />
              Featured Free Drop
            </span>
            <StoreBadge store={offer.store} solid />
            <ContentTypeBadge type={offer.contentType} />
            <Countdown endsAt={offer.endsAt} overlay />
          </div>

          <h2 className="font-display text-3xl font-bold leading-[1.05] tracking-tight text-white sm:text-5xl">
            {offer.canonicalTitle}
          </h2>

          {offer.description && (
            <p className="line-clamp-2 max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-[15px]">
              {offer.description}
            </p>
          )}

          {offer.claimedOn.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {offer.claimedOn.map((c) => (
                <span
                  key={c.accountId}
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 backdrop-blur-md"
                >
                  <CheckCircle2 className="h-3 w-3" />
                  {c.status === 'owned' ? 'Owned' : 'Claimed'}: {c.label}
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href={offer.primaryClaimUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-zinc-950 shadow-lg transition hover:bg-zinc-200 active:scale-[0.98]"
            >
              Claim Now
              <ExternalLink className="h-4 w-4" />
            </a>
            <button
              type="button"
              onClick={onExploreAll}
              className="rounded-full border border-white/20 bg-white/10 px-5 py-3 text-sm font-medium text-white backdrop-blur-md transition hover:bg-white/20"
            >
              Browse All Freebies
            </button>
          </div>

          <div className="pt-2">
            <SourcePills
              sources={offer.sources}
              primarySourceName={offer.primarySourceName}
              primaryClaimUrl={offer.primaryClaimUrl}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

import { CheckCircle2, ExternalLink, AlertTriangle } from 'lucide-react';
import type { CanonicalOfferRecord } from '../types';
import { CoverArt } from './CoverArt';
import { ContentTypeBadge, StoreBadge } from './ui';
import { Countdown } from './Countdown';
import { SourcePills } from './SourcePills';

export function GameCard({ offer }: { offer: CanonicalOfferRecord }) {
  return (
    <article className="vault-glass vault-card-interactive group flex flex-col overflow-hidden rounded-2xl">
      <div className="relative overflow-hidden">
        <CoverArt
          title={offer.canonicalTitle}
          src={offer.cachedCoverUrl}
          fallbackSrc={offer.coverUrl}
          className="transition duration-500 group-hover:scale-[1.05]"
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: 'linear-gradient(180deg, rgba(9,9,11,0.18) 0%, transparent 45%, rgba(9,9,11,0.68) 100%)' }}
        />

        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
          <StoreBadge store={offer.store} solid />
        </div>

        <div className="absolute right-3 top-3 flex items-center gap-1.5">
          {offer.worth && (
            <span className="rounded-full bg-zinc-950/75 px-2.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-emerald-300 backdrop-blur-md">
              {offer.worth}
            </span>
          )}
        </div>

        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
          <Countdown endsAt={offer.endsAt} overlay />
          {offer.contentType !== 'game' && <ContentTypeBadge type={offer.contentType} />}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <h3
            className="line-clamp-2 font-display text-[15px] font-semibold leading-snug"
            style={{ color: 'var(--text-primary)' }}
            title={offer.canonicalTitle}
          >
            {offer.canonicalTitle}
          </h3>
          {offer.needsReview && (
            <span title="Flagged for fuzzy dedup manual review" style={{ color: 'var(--accent)' }}>
              <AlertTriangle className="h-4 w-4 shrink-0" />
            </span>
          )}
        </div>

        {offer.claimedOn.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {offer.claimedOn.map((c) => (
              <span
                key={c.accountId}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-medium text-emerald-400"
              >
                <CheckCircle2 className="h-3 w-3" />
                {c.status === 'owned' ? 'Owned' : 'Claimed'} · {c.label}
              </span>
            ))}
          </div>
        )}

        <div className="mt-auto pt-4">
          <div className="mb-3">
            <SourcePills
              sources={offer.sources}
              primarySourceName={offer.primarySourceName}
              primaryClaimUrl={offer.primaryClaimUrl}
            />
          </div>

          <a
            href={offer.primaryClaimUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="vault-btn-primary flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
          >
            Claim Offer
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </article>
  );
}

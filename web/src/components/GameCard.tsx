import { CheckCircle2, ExternalLink, AlertTriangle } from 'lucide-react';
import type { CanonicalOfferRecord } from '../types';
import { CoverArt } from './CoverArt';
import { ContentTypeBadge, StoreBadge } from './ui';
import { Countdown } from './Countdown';
import { SourcePills } from './SourcePills';

export function GameCard({ offer }: { offer: CanonicalOfferRecord }) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0f1522] transition duration-200 hover:-translate-y-0.5 hover:border-indigo-500/40 hover:shadow-xl hover:shadow-indigo-950/30">
      <div className="relative overflow-hidden">
        <CoverArt
          title={offer.canonicalTitle}
          src={offer.cachedCoverUrl}
          fallbackSrc={offer.coverUrl}
          className="transition duration-300 group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0f1522] via-transparent to-transparent opacity-90" />

        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
          <StoreBadge store={offer.store} />
          <ContentTypeBadge type={offer.contentType} />
        </div>

        {offer.worth && (
          <div className="absolute right-3 top-3 rounded-md border border-slate-700/70 bg-[#080b12]/80 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-300 backdrop-blur-sm">
            {offer.worth}
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-slate-100" title={offer.canonicalTitle}>
            {offer.canonicalTitle}
          </h3>
          {offer.needsReview && (
            <span
              className="shrink-0 text-amber-300"
              title="Flagged for fuzzy deduplication manual review"
            >
              <AlertTriangle className="h-4 w-4" />
            </span>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <Countdown endsAt={offer.endsAt} />
          {offer.regionRestrictions && (
            <span className="truncate text-[10px] font-medium text-amber-300/90" title={offer.regionRestrictions}>
              Region note
            </span>
          )}
        </div>

        {offer.claimedOn.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {offer.claimedOn.map((c) => (
              <span
                key={c.accountId}
                className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300"
              >
                <CheckCircle2 className="h-3 w-3" />
                {c.status === 'owned' ? 'Owned' : 'Claimed'}: {c.label}
              </span>
            ))}
          </div>
        )}

        <div className="mt-auto pt-4">
          <div className="mb-3">
            <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">Sources</div>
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
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400"
          >
            Claim Offer
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </article>
  );
}

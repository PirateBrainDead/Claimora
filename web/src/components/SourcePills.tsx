import { useState, useRef, useEffect } from 'react';
import { ExternalLink, Plus } from 'lucide-react';
import type { OfferSourceLink } from '../types';

export function SourcePills({
  sources,
  primarySourceName,
  primaryClaimUrl,
}: {
  sources: OfferSourceLink[];
  primarySourceName: string;
  primaryClaimUrl: string;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenId(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const secondary = sources.filter((s) => !s.isPrimary && s.originalUrl !== primaryClaimUrl);

  return (
    <div ref={containerRef} className="relative flex flex-wrap items-center gap-1.5">
      <a
        href={primaryClaimUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 rounded-md border border-indigo-400/30 bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-200 transition hover:bg-indigo-500/25"
        title={`Primary source: ${primarySourceName}`}
      >
        {primarySourceName}
        <ExternalLink className="h-2.5 w-2.5" />
      </a>

      {secondary.map((s) => {
        const isOpen = openId === s.id;
        return (
          <div
            key={s.id}
            className="relative"
            onMouseEnter={() => setOpenId(s.id)}
            onMouseLeave={() => setOpenId((cur) => (cur === s.id ? null : cur))}
          >
            <button
              type="button"
              onClick={() => setOpenId((cur) => (cur === s.id ? null : s.id))}
              aria-label={`Also found on ${s.sourceName}`}
              className="inline-flex h-5 items-center gap-0.5 rounded-full border border-slate-600/70 bg-slate-800/80 px-1.5 text-[10px] font-medium text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200"
            >
              <Plus className="h-2.5 w-2.5" />
              <span className="max-w-[78px] truncate">{s.sourceName.replace(' Store', '').replace(' Games', '')}</span>
            </button>

            {isOpen && (
              <div className="absolute bottom-full left-0 z-30 mb-1.5 w-56 rounded-xl border border-slate-700 bg-[#121928] p-2.5 shadow-2xl">
                <div className="text-[11px] font-semibold text-slate-100">{s.sourceName}</div>
                <div className="mt-0.5 text-[10px] text-slate-400">Alternate listing for this offer</div>
                <div className="mt-2 flex flex-col gap-1">
                  <a
                    href={s.claimUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-between rounded-md bg-slate-800/90 px-2 py-1 text-[11px] text-cyan-300 transition hover:bg-slate-700"
                  >
                    <span>Open claim link</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  {s.originalUrl !== s.claimUrl && (
                    <a
                      href={s.originalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-between rounded-md px-2 py-1 text-[11px] text-slate-300 transition hover:bg-slate-800"
                    >
                      <span>View source post</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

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
        className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition hover:opacity-85"
        style={{
          background: 'var(--bg-elevated)',
          color: 'var(--text-primary)',
          border: '1px solid var(--border-hairline)',
        }}
        title={`Primary source: ${primarySourceName}`}
      >
        {primarySourceName}
        <ExternalLink className="h-2.5 w-2.5 opacity-60" />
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
              className="inline-flex h-5 items-center gap-0.5 rounded-full px-2 text-[10px] font-medium transition"
              style={{
                background: isOpen ? 'var(--accent-soft)' : 'transparent',
                color: isOpen ? 'var(--accent)' : 'var(--text-secondary)',
                border: `1px solid ${isOpen ? 'var(--accent-border)' : 'var(--border-hairline)'}`,
              }}
            >
              <Plus className="h-2.5 w-2.5" />
              <span className="max-w-[78px] truncate">{s.sourceName.replace(' Store', '').replace(' Games', '')}</span>
            </button>

            {isOpen && (
              <div className="vault-elevated absolute bottom-full left-0 z-40 mb-2 w-56 rounded-2xl p-3 shadow-2xl">
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {s.sourceName}
                </div>
                <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Alternate source listing
                </div>
                <div className="mt-2.5 flex flex-col gap-1">
                  <a
                    href={s.claimUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition hover:opacity-85"
                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <span>Open claim link</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  {s.originalUrl !== s.claimUrl && (
                    <a
                      href={s.originalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between rounded-xl px-2.5 py-1.5 text-[11px] transition hover:bg-white/5"
                      style={{ color: 'var(--text-secondary)' }}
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

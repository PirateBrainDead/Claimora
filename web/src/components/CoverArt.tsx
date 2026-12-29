import { useState, useEffect } from 'react';

function hashToHue(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) % 360;
  }
  return hash;
}

export function CoverArt({
  title,
  src,
  fallbackSrc,
  aspectClass = 'aspect-[16/9]',
  className = '',
}: {
  title: string;
  src: string | null;
  fallbackSrc?: string | null;
  aspectClass?: string;
  className?: string;
}) {
  const [loaded, setLoaded] = useState(false);
  const [activeSrc, setActiveSrc] = useState<string | null>(src || fallbackSrc || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveSrc(src || fallbackSrc || null);
    setFailed(false);
    setLoaded(false);
  }, [src, fallbackSrc]);

  const hue = hashToHue(title);
  const hue2 = (hue + 38) % 360;
  const words = title.split(/\s+/).filter(Boolean);
  const initials = words
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  const handleError = () => {
    if (activeSrc && fallbackSrc && activeSrc !== fallbackSrc) {
      setActiveSrc(fallbackSrc);
      return;
    }
    setFailed(true);
  };

  return (
    <div
      className={`relative w-full overflow-hidden ${aspectClass} ${className}`}
      style={{ background: 'var(--bg-canvas-2)' }}
    >
      {!failed && activeSrc ? (
        <>
          {!loaded && <div className="cover-shimmer absolute inset-0" />}
          <img
            src={activeSrc}
            alt={title}
            loading="lazy"
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={handleError}
            className={`h-full w-full object-cover transition-opacity duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`}
          />
        </>
      ) : (
        <div
          className="flex h-full w-full flex-col justify-between p-4"
          style={{
            background: `linear-gradient(135deg, hsl(${hue}, 24%, 14%) 0%, hsl(${hue2}, 28%, 8%) 100%)`,
          }}
        >
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/40">Vault Item</span>
          <div className="flex items-end justify-between gap-2">
            <span className="line-clamp-2 font-display text-sm font-semibold leading-tight text-white/85">
              {title}
            </span>
            <span className="font-display text-2xl font-bold leading-none text-white/20">{initials}</span>
          </div>
        </div>
      )}
    </div>
  );
}

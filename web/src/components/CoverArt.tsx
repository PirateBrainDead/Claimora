import { useState } from 'react';
import { Gamepad2 } from 'lucide-react';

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

  const hue = hashToHue(title);
  const hue2 = (hue + 48) % 360;
  const initials = title
    .split(/\s+/)
    .filter(Boolean)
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
    <div className={`relative w-full overflow-hidden bg-[#0c111d] ${aspectClass} ${className}`}>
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
            className={`h-full w-full object-cover transition-all duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`}
          />
        </>
      ) : (
        <div
          className="flex h-full w-full flex-col items-center justify-center gap-1.5 p-3 text-center"
          style={{
            background: `linear-gradient(135deg, hsl(${hue}, 38%, 16%) 0%, hsl(${hue2}, 42%, 11%) 100%)`,
          }}
        >
          <Gamepad2 className="h-6 w-6 text-slate-300/70" />
          <span className="font-mono text-xs font-medium tracking-wider text-slate-200/80">{initials || 'FG'}</span>
        </div>
      )}
    </div>
  );
}

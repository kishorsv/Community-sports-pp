import { useState } from 'react';
import { FALLBACK_SPORTS_SVG, optimizeImageUrl } from '../lib/images';

interface SmartImageProps {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
  width?: number;
}

export default function SmartImage({
  src,
  alt,
  className = '',
  priority = false,
  width = 1000,
}: SmartImageProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  const resolvedSrc = failed ? FALLBACK_SPORTS_SVG : optimizeImageUrl(src, width);

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-200/70">
      {!loaded && (
        <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-[#49A7D9]/25 via-slate-200 to-[#8BCF65]/25" />
      )}
      <img
        src={resolvedSrc}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding={priority ? 'sync' : 'async'}
        // @ts-expect-error fetchPriority is valid in modern browsers
        fetchpriority={priority ? 'high' : 'auto'}
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (!failed) {
            setFailed(true);
            setLoaded(true);
          }
        }}
        className={`transition-opacity duration-500 ${loaded ? 'opacity-100' : 'opacity-0'} ${className}`}
      />
    </div>
  );
}

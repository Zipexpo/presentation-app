'use client';

import { useMemo, useState } from 'react';
import { Code2, ExternalLink, FolderOpen, Globe, Loader2, PlayCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FRAME_SANDBOX, describeMaterial, fullAttempts, tileAttempts } from '@/components/gallery/media';

// Other sites see this site's address at most, never the gallery link with its token. YouTube's
// player refuses to play with no referrer at all.
const FRAME_REFERRER = 'strict-origin-when-cross-origin';

/**
 * One material of a group in the gallery. `variant="tile"` fills a grid tile and takes no input
 * (the tile itself opens the large view); `variant="full"` fills the large view. Give it a `key`
 * per link: it remembers which way of showing the link has failed.
 */
export function MaterialView({ item, variant, title }) {
  const media = useMemo(() => describeMaterial(item), [item]);
  const attempts = useMemo(() => (variant === 'tile' ? tileAttempts(media) : fullAttempts(media)), [media, variant]);
  const [index, setIndex] = useState(0);
  const attempt = attempts[Math.min(index, attempts.length - 1)];
  const next = () => setIndex((i) => i + 1);
  const tile = variant === 'tile';
  const playMark = tile && media?.video && <PlayMark />;

  if (attempt.type === 'img') {
    return (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={attempt.src}
          src={attempt.src}
          alt={title}
          loading={tile ? 'lazy' : 'eager'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={next}
          className={cn('h-full w-full', media?.cover ? 'object-cover' : 'object-contain', !tile && 'absolute inset-0')}
        />
        {playMark}
      </>
    );
  }

  if (attempt.type === 'video') {
    return tile ? (
      <>
        {/* A still from the first second, muted; the large view plays it. */}
        <video src={`${attempt.src}#t=0.5`} preload="metadata" muted playsInline onError={next} className="h-full w-full bg-black object-contain" />
        {playMark}
      </>
    ) : (
      <video src={attempt.src} controls playsInline preload="metadata" onError={next} className="absolute inset-0 h-full w-full bg-black object-contain" />
    );
  }

  if (attempt.type === 'frame') {
    const sandbox = media.trusted ? undefined : FRAME_SANDBOX;
    if (tile) {
      // Drawn at twice the size and scaled down, so the tile shows the page as the large view does,
      // only smaller. `inert` keeps it away from the mouse, the keyboard and screen readers.
      return (
        <div className="absolute inset-0 overflow-hidden bg-white" inert="">
          <iframe
            src={attempt.src}
            title={title}
            loading="lazy"
            tabIndex={-1}
            referrerPolicy={FRAME_REFERRER}
            sandbox={sandbox}
            className="pointer-events-none absolute left-0 top-0 h-[200%] w-[200%] origin-top-left scale-50 border-0"
          />
        </div>
      );
    }
    return (
      <>
        <Loader2 className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 animate-spin text-slate-500" aria-hidden="true" />
        <iframe
          src={attempt.src}
          title={title}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy={FRAME_REFERRER}
          sandbox={sandbox}
          className="absolute inset-0 h-full w-full border-0"
        />
      </>
    );
  }

  return <LinkCard media={media} url={item?.url} tile={tile} />;
}

/** A link the gallery cannot show inline: where it goes, and in the large view a button to open it. */
function LinkCard({ media, url, tile }) {
  const Icon = media?.kind === 'code' ? Code2 : media?.folder ? FolderOpen : Globe;
  return (
    <div className={cn('flex h-full w-full flex-col items-center justify-center p-5 text-center', tile ? 'gap-2' : 'absolute inset-0 gap-3 text-white')}>
      <span className={cn('flex items-center justify-center rounded-2xl', tile ? 'h-12 w-12 bg-white text-blue-600 shadow-sm ring-1 ring-slate-200' : 'h-16 w-16 bg-white/10 text-blue-200 ring-1 ring-white/15')}>
        <Icon className={tile ? 'h-6 w-6' : 'h-8 w-8'} />
      </span>
      <p className={cn('font-semibold', tile ? 'text-sm text-slate-700' : 'text-lg')}>{media ? media.site : 'Liên kết không đọc được'}</p>
      {media?.path && <p className={cn('max-w-full break-all', tile ? 'line-clamp-2 text-xs text-slate-500' : 'max-w-xl text-sm text-slate-300')}>{media.path}</p>}
      {!tile && media && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-900 shadow transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <ExternalLink className="h-4 w-4" /> Mở liên kết
        </a>
      )}
    </div>
  );
}

function PlayMark() {
  return (
    <span className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
      <PlayCircle className="h-12 w-12 text-white drop-shadow-[0_2px_6px_rgb(0_0_0/0.5)]" />
    </span>
  );
}

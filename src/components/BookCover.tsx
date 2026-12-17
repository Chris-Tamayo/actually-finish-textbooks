import { useState } from 'react'
import { bookCoverUrl } from '../lib/isbn'
import { shortName } from '../lib/today'

/**
 * A book's cover: the Open Library image when the book has a cover id or an ISBN and a cover exists,
 * otherwise a generated tile with the title's initials. The tile is always drawn first,
 * so a slow or missing image never leaves a gap. Always the large image: covers are
 * up to 160 CSS px wide, so the medium one (about 180 px) blurs on 2x screens. Decorative: the title is always nearby.
 */
export function BookCover({ title, isbn, coverId, size = 'sm' }: { title: string; isbn?: string; coverId?: number; size?: 'sm' | 'lg' }) {
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading')
  const src = bookCoverUrl({ isbn, coverId }, size === 'lg' ? 'L' : 'M')
  const showImage = src && state !== 'failed'
  return (
    <span className={`cover ${size === 'lg' ? 'cover-lg' : ''} ${state === 'ok' ? 'has-image' : ''}`} aria-hidden="true">
      {state !== 'ok' && shortName(title)}
      {showImage && (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={(e) => setState(e.currentTarget.naturalWidth > 1 ? 'ok' : 'failed')}
          onError={() => setState('failed')}
        />
      )}
    </span>
  )
}

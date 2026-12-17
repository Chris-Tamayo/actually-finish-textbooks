import { useState } from 'react'
import { coverUrl } from '../lib/isbn'
import { shortName } from '../lib/today'

/**
 * A book's cover: the Open Library image when the book has an ISBN and a cover exists,
 * otherwise a generated tile with the title's initials. The tile is always drawn first,
 * so a slow or missing image never leaves a gap. Decorative: the title is always nearby.
 */
export function BookCover({ title, isbn, size = 'sm' }: { title: string; isbn?: string; size?: 'sm' | 'lg' }) {
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading')
  const showImage = isbn && state !== 'failed'
  return (
    <span className={`cover ${size === 'lg' ? 'cover-lg' : ''} ${state === 'ok' ? 'has-image' : ''}`} aria-hidden="true">
      {state !== 'ok' && shortName(title)}
      {showImage && (
        <img
          src={coverUrl(isbn, size === 'lg' ? 'L' : 'M')}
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

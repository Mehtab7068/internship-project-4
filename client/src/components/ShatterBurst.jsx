import { SHATTER_SHARDS } from '../utils/effects.js';
import { onFallbackImage } from '../utils/format.js';

// Renders 16 falling triangular glass shards and crack lines over an image container
export function ShatterBurst({ src, objectFit = 'cover' }) {
  return (
    <div className="shatter-burst" aria-hidden="true">
      {SHATTER_SHARDS.map((shard) => (
        <div
          key={shard.id}
          className="shatter-shard"
          style={{
            clipPath: shard.clipPath,
            '--tx': `${shard.tx}px`,
            '--ty': `${shard.ty}px`,
            '--rot': `${shard.rot}deg`,
            '--delay': `${shard.delay}ms`
          }}
        >
          <img src={src} alt="" style={{ objectFit }} onError={onFallbackImage} />
        </div>
      ))}
      <svg className="shatter-cracks" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path d="M48 46 L28 26 L0 0 M48 46 L72 24 L100 0 M48 46 L74 72 L100 100 M48 46 L26 74 L0 100 M28 26 L52 0 L72 24 M72 24 L100 48 L74 72 M74 72 L48 100 L26 74 M26 74 L0 52 L28 26" />
      </svg>
    </div>
  );
}

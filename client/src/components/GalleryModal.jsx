import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { X } from 'lucide-react';
import { useEffects } from '../hooks/useEffects.js';
import { SHATTER_DURATION_MS } from '../utils/effects.js';
import { FALLBACK_IMAGE, onFallbackImage } from '../utils/format.js';
import { ShatterBurst } from './ShatterBurst.jsx';

// Fullscreen keyboard-friendly photo viewer with Glass Shatter slide transitions
export function GalleryModal({ images = [], title = 'Property', initialIndex = 0, onClose }) {
  const { mode } = useEffects();
  const safeImages = useMemo(() => (images.length ? images : [{ url: FALLBACK_IMAGE }]), [images]);
  const [index, setIndex] = useState(Math.min(Math.max(0, initialIndex), safeImages.length - 1));
  const [slideShatter, setSlideShatter] = useState(null);
  const closeRef = useRef(null);
  const timerRef = useRef(null);
  const idRef = useRef(0);

  const goTo = useCallback(
    (nextIndex) => {
      const clamped = Math.min(safeImages.length - 1, Math.max(0, nextIndex));
      if (clamped === index) return;

      if (mode === 'liquid') {
        clearTimeout(timerRef.current);
        idRef.current += 1;
        setSlideShatter({ id: idRef.current, src: safeImages[index]?.url || FALLBACK_IMAGE });
        timerRef.current = setTimeout(() => setSlideShatter(null), SHATTER_DURATION_MS);
      }
      setIndex(clamped);
    },
    [index, mode, safeImages]
  );

  useEffect(() => () => clearTimeout(timerRef.current), []);

  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') goTo(index + 1);
      if (e.key === 'ArrowLeft') goTo(index - 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goTo, index, onClose]);

  const currentUrl = safeImages[index]?.url || FALLBACK_IMAGE;

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Property gallery"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="gallery-modal">
        <button ref={closeRef} type="button" className="btn btn-outline" aria-label="Close gallery" onClick={onClose}>
          <X size={18} />
        </button>
        <div
          className="gallery-modal-stage"
          onClick={() => {
            if (safeImages.length > 1) goTo(index < safeImages.length - 1 ? index + 1 : 0);
          }}
        >
          <img src={currentUrl} alt={`${title}, image ${index + 1}`} onError={onFallbackImage} />
          {slideShatter && <ShatterBurst key={slideShatter.id} src={slideShatter.src} objectFit="contain" />}
        </div>
        <div className="gallery-modal-nav">
          <button type="button" className="btn btn-outline" disabled={index <= 0} onClick={() => goTo(index - 1)}>
            Previous
          </button>
          <span>
            {index + 1} / {safeImages.length}
          </span>
          <button type="button" className="btn btn-outline" disabled={index >= safeImages.length - 1} onClick={() => goTo(index + 1)}>
            Next
          </button>
        </div>
      </div>
    </div>
  );
}

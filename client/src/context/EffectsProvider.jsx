import { useState, useEffect, useCallback, useRef } from 'react';
import { EffectsContext } from './contexts.js';
import { detectGlassMode, SHATTER_DURATION_MS } from '../utils/effects.js';
import { ShatterBurst } from '../components/ShatterBurst.jsx';

// Provides Liquid Glass capability detection and renders fullscreen card Shatter transitions
export function EffectsProvider({ children }) {
  const [mode, setMode] = useState(() => detectGlassMode());
  const [cardShatter, setCardShatter] = useState(null);
  const timerRef = useRef(null);
  const idRef = useRef(0);

  useEffect(() => {
    document.documentElement.dataset.glass = mode;
  }, [mode]);

  useEffect(() => {
    const motionMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const mobileMq = window.matchMedia?.('(max-width: 767px)');
    const syncMode = () => setMode(detectGlassMode());

    motionMq?.addEventListener?.('change', syncMode);
    mobileMq?.addEventListener?.('change', syncMode);
    return () => {
      motionMq?.removeEventListener?.('change', syncMode);
      mobileMq?.removeEventListener?.('change', syncMode);
    };
  }, []);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const triggerShatter = useCallback(
    ({ rect, src }) => {
      if (mode !== 'liquid' || !rect || !rect.width || !rect.height || !src) return;
      clearTimeout(timerRef.current);
      idRef.current += 1;
      setCardShatter({
        id: idRef.current,
        src,
        rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
      });
      timerRef.current = setTimeout(() => setCardShatter(null), SHATTER_DURATION_MS);
    },
    [mode]
  );

  return (
    <EffectsContext.Provider value={{ mode, triggerShatter }}>
      {children}
      {cardShatter && (
        <div key={cardShatter.id} className="shatter-portal" aria-hidden="true">
          <div className="shatter-portal-veil" />
          <div
            className="shatter-portal-frame"
            style={{
              left: cardShatter.rect.left,
              top: cardShatter.rect.top,
              width: cardShatter.rect.width,
              height: cardShatter.rect.height
            }}
          >
            <ShatterBurst src={cardShatter.src} objectFit="cover" />
          </div>
        </div>
      )}
    </EffectsContext.Provider>
  );
}

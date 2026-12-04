// Visual effect helpers for the Liquid Glass menu and Glass Shatter image transitions

export const SHATTER_DURATION_MS = 1200;

// SVG displacement map used by Chrome/Edge backdrop-filter to bend scrolling content under the navbar
export const LIQUID_GLASS_MAP_URI =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 72" preserveAspectRatio="none">' +
      '<defs>' +
        '<linearGradient id="v" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="rgb(128,255,0)"/>' +
          '<stop offset="16%" stop-color="rgb(128,198,0)"/>' +
          '<stop offset="50%" stop-color="rgb(128,128,0)"/>' +
          '<stop offset="84%" stop-color="rgb(128,58,0)"/>' +
          '<stop offset="100%" stop-color="rgb(128,0,0)"/>' +
        '</linearGradient>' +
        '<linearGradient id="h" x1="0" y1="0" x2="1" y2="0">' +
          '<stop offset="0%" stop-color="rgb(240,128,0)" stop-opacity="0.72"/>' +
          '<stop offset="18%" stop-color="rgb(168,128,0)" stop-opacity="0.48"/>' +
          '<stop offset="50%" stop-color="rgb(128,128,0)" stop-opacity="0"/>' +
          '<stop offset="82%" stop-color="rgb(88,128,0)" stop-opacity="0.48"/>' +
          '<stop offset="100%" stop-color="rgb(16,128,0)" stop-opacity="0.72"/>' +
        '</linearGradient>' +
        '<radialGradient id="drop" cx="50%" cy="50%" r="54%">' +
          '<stop offset="0%" stop-color="rgb(162,162,0)" stop-opacity="0.34"/>' +
          '<stop offset="62%" stop-color="rgb(98,98,0)" stop-opacity="0.24"/>' +
          '<stop offset="100%" stop-color="rgb(128,128,0)" stop-opacity="0"/>' +
        '</radialGradient>' +
      '</defs>' +
      '<rect width="1200" height="72" fill="url(#v)"/>' +
      '<rect width="1200" height="72" fill="url(#h)"/>' +
      '<rect width="1200" height="72" fill="url(#drop)"/>' +
    '</svg>'
  );

// Disables heavy animations on slow phones, low-memory devices, Data Saver, or reduced-motion settings
export function detectGlassMode() {
  if (typeof window === 'undefined') return 'static';
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 'static';

  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (conn?.saveData || ['slow-2g', '2g'].includes(conn?.effectiveType)) return 'static';
  if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 2) return 'static';
  if (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 2) return 'static';
  if (window.matchMedia?.('(max-width: 767px)').matches && window.matchMedia?.('(pointer: coarse)').matches) {
    return 'static';
  }
  return 'liquid';
}

// 16 non-overlapping triangular shards covering 100% of an image container
const SHATTER_POINTS = {
  C: [48, 46],
  A: [28, 26],
  B: [72, 24],
  D: [74, 72],
  E: [26, 74],
  TL: [0, 0],
  TM: [52, 0],
  TR: [100, 0],
  RM: [100, 48],
  BR: [100, 100],
  BM: [48, 100],
  BL: [0, 100],
  LM: [0, 52]
};

const SHATTER_TRIANGLES = [
  ['C', 'A', 'B'],
  ['C', 'B', 'D'],
  ['C', 'D', 'E'],
  ['C', 'E', 'A'],
  ['TL', 'TM', 'A'],
  ['TM', 'B', 'A'],
  ['TM', 'TR', 'B'],
  ['TR', 'RM', 'B'],
  ['RM', 'D', 'B'],
  ['RM', 'BR', 'D'],
  ['BR', 'BM', 'D'],
  ['BM', 'E', 'D'],
  ['BM', 'BL', 'E'],
  ['BL', 'LM', 'E'],
  ['LM', 'A', 'E'],
  ['LM', 'TL', 'A']
];

export const SHATTER_SHARDS = SHATTER_TRIANGLES.map((keys, id) => {
  const pts = keys.map((k) => SHATTER_POINTS[k]);
  const cx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3;
  const cy = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
  const dx = cx - 48;
  const dy = cy - 46;
  const dist = Math.hypot(dx, dy) || 1;

  return {
    id,
    clipPath: `polygon(${pts.map(([x, y]) => `${x}% ${y}%`).join(', ')})`,
    tx: Math.round((dx / dist) * (62 + (id % 4) * 20) + dx * 1.15),
    ty: Math.round((dy / dist) * (42 + (id % 3) * 18) + 96 + (id % 5) * 18),
    rot: Math.round((dx >= 0 ? 1 : -1) * (14 + (id % 5) * 7)),
    delay: (id % 4) * 35
  };
});

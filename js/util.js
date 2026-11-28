// OERSOEP — wiskunde & hulpfuncties

export const TAU = Math.PI * 2;

// Renderresolutie gemaximeerd: boven 1.5× DPR is het verschil onzichtbaar maar 2-4× zo duur
export const DPR = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 1.5);

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
export function rand(lo = 0, hi = 1) { return lo + Math.random() * (hi - lo); }
export function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

// Pointy-top axiale hexcoördinaten → pixels
export function hexToPixel(q, r, size) {
  return {
    x: size * (Math.sqrt(3) * q + Math.sqrt(3) / 2 * r),
    y: size * (1.5 * r),
  };
}

export function pixelToHex(x, y, size) {
  const q = (Math.sqrt(3) / 3 * x - 1 / 3 * y) / size;
  const r = (2 / 3 * y) / size;
  return hexRound(q, r);
}

function hexRound(q, r) {
  const s = -q - r;
  let rq = Math.round(q), rr = Math.round(r), rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return { q: rq, r: rr };
}

export function hexCorners(cx, cy, size) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = TAU * (i + 0.5) / 6;
    pts.push([cx + size * Math.cos(a), cy + size * Math.sin(a)]);
  }
  return pts;
}

// Glad 1D-ruisveld (sinussommen) — genoeg voor membraanwiebel en stroming
export function wobble(seed, t) {
  return (
    Math.sin(t * 1.7 + seed * 12.9) * 0.5 +
    Math.sin(t * 2.9 + seed * 78.2) * 0.3 +
    Math.sin(t * 4.3 + seed * 37.7) * 0.2
  );
}

// Deterministisch pseudotoeval voor per-entiteit variatie
export function hash01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// Gesloten vloeiende curve door punten (catmull-rom → bezier)
export function drawBlob(ctx, pts) {
  const n = pts.length;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p2[0], p2[1]);
  }
  ctx.closePath();
}

export function hexAlpha(hex, a) {
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${a})`;
}

export function formatNum(v, dec = 1) {
  return v.toFixed(dec);
}

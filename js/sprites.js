// PRIMORDIAL SOUP — sprite-atlas ("McNugget-principe")
// Alles wat gloeit of zweeft wordt één keer gebakken op een offscreen canvas
// en daarna eindeloos gestempeld met drawImage — geen gradients of shadowBlur
// per frame meer.

import { TAU, hexAlpha, drawBlob } from './util.js';

// ─── celgloed: vervangt shadowBlur ───
const glowCache = new Map();

export function glowSprite(kleur, sterk) {
  const key = `${kleur}|${sterk ? 1 : 0}`;
  let spr = glowCache.get(key);
  if (spr) return spr;
  const S = 160;
  spr = document.createElement('canvas');
  spr.width = S; spr.height = S;
  const ctx = spr.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.12, S / 2, S / 2, S * 0.5);
  g.addColorStop(0, hexAlpha(kleur, sterk ? 0.40 : 0.22));
  g.addColorStop(0.55, hexAlpha(kleur, sterk ? 0.13 : 0.07));
  g.addColorStop(1, hexAlpha(kleur, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  glowCache.set(key, spr);
  return spr;
}

// ─── stofwolken: 4 gebakken vormvarianten per stof, vlak en vol van kleur ───
const cloudCache = new Map();

export function cloudSprites(kleur) {
  let set = cloudCache.get(kleur);
  if (set) return set;
  set = [];
  for (let v = 0; v < 4; v++) {
    const S = 256;
    const cv = document.createElement('canvas');
    cv.width = S; cv.height = S;
    const ctx = cv.getContext('2d');
    // onregelmatige blobvorm, per variant anders
    const N = 10;
    const radii = [];
    for (let i = 0; i < N; i++) radii.push(1 + (Math.random() - 0.5) * 0.34);
    // drie gestapelde lagen: zachte rand, vol middenvlak, felle kern
    const lagen = [
      { schaal: 1.0, alpha: 0.20 },
      { schaal: 0.74, alpha: 0.34 },
      { schaal: 0.46, alpha: 0.50 },
    ];
    for (const laag of lagen) {
      const pts = [];
      for (let i = 0; i < N; i++) {
        const a = TAU * i / N;
        const r = S * 0.46 * radii[i] * laag.schaal;
        pts.push([S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r]);
      }
      drawBlob(ctx, pts);
      ctx.fillStyle = hexAlpha(kleur, laag.alpha);
      ctx.fill();
    }
    // paar gebakken korrels voor textuur
    ctx.fillStyle = hexAlpha(kleur, 0.65);
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * TAU;
      const d = Math.random() * S * 0.26;
      ctx.beginPath();
      ctx.arc(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 2.4, 0, TAU);
      ctx.fill();
    }
    set.push(cv);
  }
  cloudCache.set(kleur, set);
  return set;
}

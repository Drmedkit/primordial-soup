// OERSOEP — celmodel: stofwisseling, beweging en organische weergave

import { ORGANELLES, PROCESSES, MEMBRANES, CONSTANTS, COMPOUNDS, TOLERANCE } from './data.js';
import { TAU, clamp, lerp, wobble, hash01, drawBlob, hexAlpha, hexToPixel } from './util.js';
import { glowSprite } from './sprites.js';
import { glowAan } from './perf.js';

// Actieve moeilijkheids-upkeep (door main.js gezet bij keuze/laden); werkt door
// in zowel de simulatie als de editor-voorspelling omdat beide buildStats() gebruiken.
let activeUpkeep = 1;
export function setUpkeepMul(v) { activeUpkeep = v; }

// Onderhoudsstraf als de patch buiten je tolerantie ligt (0 = perfect aangepast).
function axisPen(diff, window, range) {
  return clamp((Math.abs(diff) - window) / range, 0, 1);
}
export function tolerancePenalty(patch, tol) {
  if (!tol || !patch || patch.temp === undefined) return 0;
  const t = axisPen(patch.temp - tol.temp, TOLERANCE.tempWindow, TOLERANCE.tempRange);
  const p = axisPen(patch.pressure - tol.pressure, TOLERANCE.pressureWindow, TOLERANCE.pressureRange);
  return (t + p) * TOLERANCE.maxPenPerAxis;
}

// Afgeleide eigenschappen van een bouwplan (gedeeld door simulatie én editor)
// colonySize > 1: kolonie van K cellen — meer opslag/kracht/grootte/onderhoud.
// tolerance {temp,pressure}: buiten je comfortzone stijgt het onderhoud.
export function buildStats(build, membraneId, patch, colonySize = 1, tolerance = null) {
  const mem = MEMBRANES[membraneId];
  const tolPen = tolerancePenalty(patch, tolerance);
  let hexCount = 0, storage = 0, flagella = 0, pili = 0, cilia = 0, lysosomes = 0, heeftKern = false;
  for (const [id, count] of Object.entries(build)) {
    const org = ORGANELLES[id];
    if (!org || !count) continue;
    hexCount += org.hexes.length * count;
    storage += (org.storage || 0) * count;
    if (id === 'flagellum') flagella = count;
    if (id === 'pilus') pili = count;
    if (id === 'cilia') cilia = count;
    if (id === 'lysosome') lysosomes = count;
    if (org.eukaryoot) heeftKern = true;
  }
  const osmo = hexCount * CONSTANTS.OSMO_COST_PER_HEX * mem.osmo * activeUpkeep * (1 + tolPen);
  const massa = 1 + hexCount * 0.18;
  const kracht = (CONSTANTS.BASE_FORCE + flagella * CONSTANTS.FLAGELLUM_FORCE) * mem.beweging * CONSTANTS.FORCE_SCALE;
  const snelheid = kracht / massa;
  const zwemkosten = CONSTANTS.BASE_MOVEMENT_COST + flagella * CONSTANTS.FLAGELLUM_COST;

  // ATP-balans in deze patch (voorspelling voor de editor + werkelijke run-rate)
  let atpIn = 0, atpUit = osmo;
  let glucoseIn = 0, glucoseUit = 0, ammoniaIn = 0;
  for (const [id, count] of Object.entries(build)) {
    const org = ORGANELLES[id];
    if (!org || !count) continue;
    for (const [procId, procRate] of Object.entries(org.processes)) {
      const proc = PROCESSES[procId];
      let factor = procRate * count;
      for (const [c, amount] of Object.entries(proc.in)) {
        if (COMPOUNDS[c].ambient) factor *= clamp((patch ? patch.ambient[c] || 0 : 1) / Math.max(amount, 0.001), 0, 1);
      }
      atpIn += (proc.out.atp || 0) * factor;
      atpUit += (proc.in.atp || 0) * factor;
      glucoseIn += (proc.out.glucose || 0) * factor;
      glucoseUit += (proc.in.glucose || 0) * factor;
      ammoniaIn += (proc.out.ammonia || 0) * factor;
    }
  }
  // Reproductiekosten: organellen dupliceren (InitialComposition)
  let reproAmmonia = 0, reproFosfaat = 0;
  for (const [id, count] of Object.entries(build)) {
    const org = ORGANELLES[id];
    if (!org || !count) continue;
    reproAmmonia += org.comp.ammonia * count;
    reproFosfaat += org.comp.phosphates * count;
  }
  // kolonieschaling: K cellen samen. Snelheid blijft gelijk (kracht én massa ×K);
  // opslag, onderhoud, doorvoer en grootte schalen mee. Delingskosten niet.
  const k = colonySize;
  return {
    hexCount: hexCount * k, hexPerCel: hexCount, colonySize: k,
    storage: Math.max(storage, 0.5) * k, flagella, pili, cilia, lysosomes, heeftKern,
    osmo: osmo * k, snelheid, kracht: kracht * k, massa: massa * k, zwemkosten,
    maxHp: mem.hp * k, absorptie: mem.absorptie, mem,
    atpIn: atpIn * k, atpUit: atpUit * k, glucoseIn: glucoseIn * k, glucoseUit: glucoseUit * k, ammoniaIn: ammoniaIn * k,
    reproAmmonia, reproFosfaat, tolPen,
    radius: (16 + Math.sqrt(hexCount) * 7.5) * (k > 1 ? 0.7 + 0.3 * Math.sqrt(k) : 1),
  };
}

// Clusterposities voor de cellen van een kolonie (binnen straal r)
export function colonyOffsets(k, r) {
  if (k <= 1) return [[0, 0]];
  const offs = [[0, 0]];
  const ring = r * 0.5;
  for (let i = 0; i < k - 1; i++) {
    const a = TAU * i / (k - 1) - Math.PI / 2;
    offs.push([Math.cos(a) * ring, Math.sin(a) * ring]);
  }
  return offs;
}

let nextCellId = 1;

export class Cell {
  constructor(build, membraneId, x, y, opts = {}) {
    this.id = nextCellId++;
    this.build = { ...build };
    this.membraneId = membraneId;
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.angle = Math.random() * TAU;
    this.seed = hash01(this.id * 7.13);
    this.isPlayer = !!opts.isPlayer;
    this.species = opts.species || null;
    this.kleur = opts.kleur || '#7fd4c0';
    this.gedrag = opts.gedrag || 'grazer';
    this.dood = false;
    this.engulfedBy = null;
    this.engulfProgress = 0;
    this.engulfing = false; // actief opslokken (speler: toets/knop; AI: automatisch in world)
    this.colonySize = opts.colonySize || 1;
    this.tolerance = opts.tolerance || null;
    this.toxinCooldown = 0;
    this.digesting = []; // opgeslokte prooien die langzaam verteerd worden
    this.wanderT = Math.random() * 100;
    this.damageFlash = 0;
    this.atpTimer = 0;

    this.refreshStats(opts.patch || null);
    this.hp = this.stats.maxHp;
    this.comp = { atp: this.stats.storage * 0.8, glucose: this.stats.storage * 0.7, ammonia: 0.3, phosphates: 0.3, iron: 0 };
    this.reproProgress = 0; // 0..1

    // organelposities voor weergave (hex-lay-out → lokale coördinaten)
    this.layoutOrganelles(opts.layout || null);
  }

  refreshStats(patch) {
    this.stats = buildStats(this.build, this.membraneId, patch, this.colonySize, this.tolerance);
  }

  layoutOrganelles(layout) {
    // layout: array van {id, q, r} uit de editor; anders automatisch spiraalsgewijs
    this.organelleDraw = [];
    const scale = 9;
    if (layout) {
      for (const o of layout) {
        const p = hexToPixel(o.q, o.r, scale);
        this.organelleDraw.push({ id: o.id, x: p.x, y: p.y });
      }
    } else {
      const entries = [];
      for (const [id, count] of Object.entries(this.build)) {
        for (let i = 0; i < count; i++) entries.push(id);
      }
      const spiral = [[0,0],[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1],[2,-1],[2,0],[1,1],[0,2],[-1,2],[-2,2],[-2,1],[-2,0],[-1,-1],[0,-2],[1,-2],[2,-2]];
      entries.forEach((id, i) => {
        const [q, r] = spiral[i % spiral.length];
        const p = hexToPixel(q, r, scale);
        this.organelleDraw.push({ id, x: p.x, y: p.y });
      });
    }
    // zwaartepunt centreren
    if (this.organelleDraw.length) {
      const mx = this.organelleDraw.reduce((s, o) => s + o.x, 0) / this.organelleDraw.length;
      const my = this.organelleDraw.reduce((s, o) => s + o.y, 0) / this.organelleDraw.length;
      for (const o of this.organelleDraw) { o.x -= mx; o.y -= my; }
    }
  }

  // Stofwisseling: processen draaien, osmoregulatie betalen, reproductie vorderen
  metabolize(dt, patch, moving) {
    const st = this.stats;
    const cap = st.storage;

    for (const [id, count] of Object.entries(this.build)) {
      const org = ORGANELLES[id];
      if (!org || !count) continue;
      for (const [procId, procRate] of Object.entries(org.processes)) {
        const proc = PROCESSES[procId];
        let factor = procRate * count * this.colonySize; // K cellen = K× doorvoer
        // omgevingsfactoren (zonlicht, zuurstof, zwavel, stikstof, CO₂)
        for (const [c, amount] of Object.entries(proc.in)) {
          if (COMPOUNDS[c].ambient) factor *= clamp((patch.ambient[c] || 0) / Math.max(amount, 0.001), 0, 1);
        }
        if (factor <= 0) continue;
        // beperken door voorraad van opgeslagen inputs
        let scale = 1;
        for (const [c, amount] of Object.entries(proc.in)) {
          if (!COMPOUNDS[c].ambient) {
            const nodig = amount * factor * dt;
            if (nodig > 0) scale = Math.min(scale, (this.comp[c] || 0) / nodig);
          }
        }
        scale = clamp(scale, 0, 1);
        if (scale <= 0) continue;
        // output niet verspillen als de buffer vol is (ATP of gif)
        if (proc.out.atp && this.comp.atp >= cap) continue;
        if (proc.out.toxin && (this.comp.toxin || 0) >= cap) continue;
        for (const [c, amount] of Object.entries(proc.in)) {
          if (!COMPOUNDS[c].ambient) this.comp[c] = Math.max(0, (this.comp[c] || 0) - amount * factor * scale * dt);
        }
        for (const [c, amount] of Object.entries(proc.out)) {
          if (COMPOUNDS[c].stored) this.comp[c] = Math.min(cap, (this.comp[c] || 0) + amount * factor * scale * dt);
        }
      }
    }

    // osmoregulatie + zwemkosten + actief opslokken
    let verbruik = st.osmo;
    if (moving) verbruik += st.zwemkosten * st.mem.beweging;
    if (this.engulfing) verbruik += CONSTANTS.ENGULF_COST;
    this.comp.atp = Math.max(0, this.comp.atp - verbruik * dt);

    // zonder ATP: schade (4% van max-hp per 0,9 s — Thrive-constante)
    if (this.comp.atp <= 0.01) {
      this.atpTimer += dt;
      while (this.atpTimer >= CONSTANTS.ATP_DAMAGE_INTERVAL) {
        this.atpTimer -= CONSTANTS.ATP_DAMAGE_INTERVAL;
        this.takeDamage(st.maxHp * CONSTANTS.NO_ATP_DAMAGE_FRACTION, 'honger');
      }
    } else {
      this.atpTimer = 0;
      // langzaam herstel als er energie genoeg is
      if (this.comp.atp > cap * 0.5 && this.hp < st.maxHp) {
        this.hp = Math.min(st.maxHp, this.hp + 1.2 * dt);
      }
    }

    // vertering: opgeslokte prooien geven langzaam stoffen af; taaie celwanden
    // verteren trager; lysosomen versnellen het flink.
    if (this.digesting.length) {
      const tempo = CONSTANTS.DIGEST_BASE + st.lysosomes * CONSTANTS.DIGEST_PER_LYSOSOME;
      for (const d of this.digesting) {
        const frac = clamp((tempo / d.toughness) * dt, 0, 1);
        for (const c of ['glucose', 'ammonia', 'phosphates']) {
          const amt = d[c] * frac;
          d[c] -= amt;
          this.comp[c] = Math.min(cap, (this.comp[c] || 0) + amt);
        }
      }
      this.digesting = this.digesting.filter(d => d.glucose + d.ammonia + d.phosphates > 0.02);
    }

    // reproductie: ammoniak + fosfaat worden omgezet in delingsvoortgang
    const benodigd = st.reproAmmonia + st.reproFosfaat;
    if (benodigd > 0 && this.reproProgress < 1) {
      const rate = CONSTANTS.REPRO_DRAIN_RATE;
      const wilA = Math.min(this.comp.ammonia, rate * dt);
      const wilF = Math.min(this.comp.phosphates, rate * dt);
      this.comp.ammonia -= wilA;
      this.comp.phosphates -= wilF;
      this.reproProgress = clamp(this.reproProgress + (wilA + wilF) / benodigd, 0, 1);
    }
  }

  takeDamage(amount, bron) {
    this.hp -= amount * (bron === 'pilus' ? 1 / this.stats.mem.fysiek : 1);
    this.damageFlash = 1;
    if (this.hp <= 0 && !this.dood) {
      this.dood = true;
      this.doodsoorzaak = bron;
    }
  }

  steer(dirX, dirY, dt) {
    const st = this.stats;
    const len = Math.hypot(dirX, dirY);
    if (len > 0.01 && this.comp.atp > 0.02) {
      const traag = this.engulfing ? CONSTANTS.ENGULF_SLOWDOWN : 1;
      const ax = (dirX / len) * st.kracht / st.massa * traag;
      const ay = (dirY / len) * st.kracht / st.massa * traag;
      this.vx += ax * dt;
      this.vy += ay * dt;
      const doel = Math.atan2(dirY, dirX);
      let d = doel - this.angle;
      while (d > Math.PI) d -= TAU;
      while (d < -Math.PI) d += TAU;
      const draaisnelheid = 3.5 + this.stats.cilia * 2.5;
      this.angle += clamp(d, -draaisnelheid * dt, draaisnelheid * dt);
      this.moving = true;
    } else {
      this.moving = false;
    }
  }

  physics(dt, current) {
    this.vx += current.x * dt;
    this.vy += current.y * dt;
    const drag = Math.pow(0.18, dt); // waterweerstand
    this.vx *= drag;
    this.vy *= drag;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.5);
  }

  // ——— weergave ———
  draw(ctx, t) {
    const st = this.stats;
    const r = st.radius;
    const wig = st.mem.wiggle * (this.moving ? 1.25 : 1);
    const N = 16;
    const pts = [];
    for (let i = 0; i < N; i++) {
      const a = TAU * i / N;
      const w = wobble(this.seed * 50 + i * 3.1, t * 1.4) * 0.09 * wig;
      const stretch = 1 + 0.10 * Math.cos(a - this.angle) * Math.min(1, Math.hypot(this.vx, this.vy) / 40);
      const rad = r * (1 + w) * stretch;
      pts.push([this.x + Math.cos(a) * rad, this.y + Math.sin(a) * rad]);
    }

    // flagellen: golvende staarten aan de achterkant
    for (let f = 0; f < st.flagella; f++) {
      const spread = (f - (st.flagella - 1) / 2) * 0.55;
      const baseA = this.angle + Math.PI + spread;
      const bx = this.x + Math.cos(baseA) * r * 0.95;
      const by = this.y + Math.sin(baseA) * r * 0.95;
      ctx.strokeStyle = hexAlpha('#9fd8ff', 0.55);
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      const lengte = r * 1.7;
      for (let s = 1; s <= 8; s++) {
        const frac = s / 8;
        const sway = Math.sin(t * (this.moving ? 14 : 5) + frac * 5 + f * 2) * r * 0.28 * frac;
        const px = bx + Math.cos(baseA) * lengte * frac + Math.cos(baseA + Math.PI / 2) * sway;
        const py = by + Math.sin(baseA) * lengte * frac + Math.sin(baseA + Math.PI / 2) * sway;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // pili: stekels aan de voorkant
    for (let p = 0; p < st.pili; p++) {
      const spread = (p - (st.pili - 1) / 2) * 0.5;
      const a = this.angle + spread;
      const bx = this.x + Math.cos(a) * r * 0.9;
      const by = this.y + Math.sin(a) * r * 0.9;
      ctx.strokeStyle = hexAlpha('#ff7f9e', 0.9);
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a) * r * 0.75, by + Math.sin(a) * r * 0.75);
      ctx.stroke();
    }

    // trilharen: korte franje rondom
    if (st.cilia > 0) {
      ctx.strokeStyle = hexAlpha('#b4e0d4', 0.4);
      ctx.lineWidth = 1.4;
      for (let i = 0; i < N * 2; i++) {
        const a = TAU * i / (N * 2);
        const sway = Math.sin(t * 9 + i) * 0.18;
        const x1 = this.x + Math.cos(a) * r * 1.0;
        const y1 = this.y + Math.sin(a) * r * 1.0;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 + Math.cos(a + sway) * r * 0.18, y1 + Math.sin(a + sway) * r * 0.18);
        ctx.stroke();
      }
    }

    // cellichaam: gebakken gloedsprite + vlakke vulling (geen shadowBlur, geen gradient per frame)
    const kleur = this.damageFlash > 0 ? '#ff5e7a' : this.kleur;
    // gloed alleen op hogere kwaliteit; speler houdt altijd gloed voor zichtbaarheid
    if (glowAan() || this.isPlayer) {
      const gloed = glowSprite(kleur, this.isPlayer);
      const gr = r * 2.0;
      ctx.drawImage(gloed, this.x - gr, this.y - gr, gr * 2, gr * 2);
    }

    drawBlob(ctx, pts);
    ctx.fillStyle = hexAlpha(kleur, this.isPlayer ? 0.20 : 0.12);
    ctx.fill();

    // membraanrand: celwanden strakker en feller
    ctx.lineWidth = st.mem.fysiek > 1.05 ? 3.2 : 1.8;
    ctx.strokeStyle = hexAlpha(kleur, this.isPlayer ? 0.95 : 0.62);
    ctx.stroke();

    // kolonie: cellen zichtbaar als cluster binnen het membraan
    if (this.colonySize > 1) {
      const offs = colonyOffsets(this.colonySize, r);
      for (const [ox, oy] of offs) {
        const cx = this.x + ox, cy = this.y + oy;
        ctx.strokeStyle = hexAlpha(kleur, 0.55);
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(cx, cy, r * 0.32, 0, TAU); ctx.stroke();
        ctx.fillStyle = hexAlpha(kleur, 0.28);
        ctx.beginPath(); ctx.arc(cx, cy, r * 0.12, 0, TAU); ctx.fill();
      }
    }

    // organellen
    for (const o of this.organelleDraw) {
      const cos = Math.cos(this.angle - Math.PI / 2), sin = Math.sin(this.angle - Math.PI / 2);
      const ox = this.x + (o.x * cos - o.y * sin) * (r / 34);
      const oy = this.y + (o.x * sin + o.y * cos) * (r / 34);
      drawOrganelleGlyph(ctx, ORGANELLES[o.id], ox, oy, r, t, this.seed);
    }

    // reproductiegloed als deling nadert
    if (this.isPlayer && this.reproProgress > 0.85) {
      ctx.strokeStyle = hexAlpha('#45ffc7', 0.35 + 0.3 * Math.sin(t * 5));
      ctx.lineWidth = 5;
      drawBlob(ctx, pts);
      ctx.stroke();
    }

    // opslok-cue: pulserende "open mond" aan de voorkant
    if (this.engulfing) {
      const puls = 0.5 + 0.5 * Math.sin(t * 9);
      ctx.strokeStyle = hexAlpha('#ff9d5c', 0.4 + 0.4 * puls);
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.arc(this.x, this.y, r * (1.15 + 0.12 * puls), this.angle - 0.9, this.angle + 0.9);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}

function drawOrganelleGlyph(ctx, org, x, y, cellR, t, seed) {
  const s = Math.min(cellR * 0.22, 9);
  ctx.save();
  ctx.translate(x, y);
  switch (org.glyph) {
    case 'cytoplasm':
      ctx.fillStyle = hexAlpha(org.kleur, 0.22);
      ctx.beginPath(); ctx.arc(0, 0, s * 0.8, 0, TAU); ctx.fill();
      break;
    case 'metabolosome':
      ctx.fillStyle = hexAlpha(org.kleur, 0.85);
      for (let i = 0; i < 3; i++) {
        const a = TAU * i / 3 + seed * 6;
        ctx.beginPath(); ctx.arc(Math.cos(a) * s * 0.4, Math.sin(a) * s * 0.4, s * 0.3, 0, TAU); ctx.fill();
      }
      break;
    case 'chemo':
      ctx.fillStyle = hexAlpha(org.kleur, 0.8);
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.7); ctx.lineTo(s * 0.6, s * 0.45); ctx.lineTo(-s * 0.6, s * 0.45);
      ctx.closePath(); ctx.fill();
      break;
    case 'chromatophore':
      ctx.fillStyle = hexAlpha(org.kleur, 0.7);
      ctx.beginPath(); ctx.arc(0, 0, s * 0.55, 0, TAU); ctx.fill();
      ctx.strokeStyle = hexAlpha(org.kleur, 0.9);
      ctx.beginPath(); ctx.arc(0, 0, s * 0.85, 0, TAU); ctx.stroke();
      break;
    case 'rusticyanin':
      ctx.fillStyle = hexAlpha(org.kleur, 0.85);
      ctx.fillRect(-s * 0.5, -s * 0.5, s, s);
      break;
    case 'nitrogenase':
      ctx.strokeStyle = hexAlpha(org.kleur, 0.9);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.6, 0, TAU); ctx.stroke();
      break;
    case 'nucleus': {
      const puls = 1 + 0.04 * Math.sin(t * 2 + seed * 9);
      ctx.fillStyle = hexAlpha(org.kleur, 0.25);
      ctx.beginPath(); ctx.arc(0, 0, s * 1.9 * puls, 0, TAU); ctx.fill();
      ctx.strokeStyle = hexAlpha(org.kleur, 0.8);
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(0, 0, s * 1.9 * puls, 0, TAU); ctx.stroke();
      ctx.fillStyle = hexAlpha(org.kleur, 0.6);
      ctx.beginPath(); ctx.arc(0, 0, s * 0.8, 0, TAU); ctx.fill();
      break;
    }
    case 'mitochondrion':
      ctx.fillStyle = hexAlpha(org.kleur, 0.7);
      ctx.beginPath(); ctx.ellipse(0, 0, s * 1.1, s * 0.6, seed * 6, 0, TAU); ctx.fill();
      ctx.strokeStyle = hexAlpha('#ffffff', 0.45);
      ctx.lineWidth = 1;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * s * 0.4, -s * 0.35); ctx.lineTo(i * s * 0.4, s * 0.35);
        ctx.stroke();
      }
      break;
    case 'chloroplast':
      ctx.fillStyle = hexAlpha(org.kleur, 0.7);
      ctx.beginPath(); ctx.ellipse(0, 0, s * 1.2, s * 0.7, -seed * 4, 0, TAU); ctx.fill();
      ctx.fillStyle = hexAlpha('#2d7a3a', 0.8);
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath(); ctx.arc(i * s * 0.5, 0, s * 0.18, 0, TAU); ctx.fill();
      }
      break;
    case 'chemoplast':
      ctx.fillStyle = hexAlpha(org.kleur, 0.75);
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.quadraticCurveTo(s * 0.9, 0, 0, s * 0.8);
      ctx.quadraticCurveTo(-s * 0.9, 0, 0, -s);
      ctx.fill();
      break;
    case 'vacuole':
      ctx.fillStyle = hexAlpha(org.kleur, 0.18);
      ctx.beginPath(); ctx.arc(0, 0, s * 1.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = hexAlpha(org.kleur, 0.55);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      break;
    case 'binding':
      ctx.strokeStyle = hexAlpha(org.kleur, 0.9);
      ctx.lineWidth = 1.8;
      for (let i = 0; i < 3; i++) {
        const a = TAU * i / 3 + seed;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * s * 0.42, Math.sin(a) * s * 0.42, s * 0.4, 0, TAU);
        ctx.stroke();
      }
      break;
    case 'toxin':
      ctx.fillStyle = hexAlpha(org.kleur, 0.8);
      ctx.beginPath(); ctx.arc(0, 0, s * 0.7, 0, TAU); ctx.fill();
      ctx.fillStyle = hexAlpha('#1a2a08', 0.85);
      for (let i = 0; i < 5; i++) {
        const a = TAU * i / 5 + seed * 3;
        ctx.beginPath(); ctx.arc(Math.cos(a) * s * 0.34, Math.sin(a) * s * 0.34, s * 0.13, 0, TAU); ctx.fill();
      }
      break;
    case 'lysosome':
      ctx.fillStyle = hexAlpha(org.kleur, 0.4);
      ctx.beginPath(); ctx.arc(0, 0, s * 0.85, 0, TAU); ctx.fill();
      ctx.strokeStyle = hexAlpha(org.kleur, 0.85);
      ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = hexAlpha('#ffffff', 0.6);
      for (let i = 0; i < 4; i++) {
        const a = TAU * i / 4 + seed * 5;
        ctx.beginPath(); ctx.arc(Math.cos(a) * s * 0.4, Math.sin(a) * s * 0.4, s * 0.1, 0, TAU); ctx.fill();
      }
      break;
    // flagellum/pilus/cilia worden op het membraan getekend, niet als glyph
  }
  ctx.restore();
}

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

// ─────────────────────────────────────────────────────────────────────────
// Statistieken. Eén organisme is een lijst "eenheden": { build, n, mult }
//   n    = aantal cellen met dit bouwplan
//   mult = totale opbrengstfactor van die cellen (kolonie: n; lichaam: Σ(1+bonus))
// Een losse cel is één eenheid met n = mult = 1. Simulatie en editor gebruiken
// allebei deze som, dus de voorspelling klopt altijd met het zwemmen.
// ─────────────────────────────────────────────────────────────────────────
function hexenVan(build) {
  let h = 0;
  for (const [id, count] of Object.entries(build)) h += (ORGANELLES[id]?.hexes.length || 0) * count;
  return h;
}

export function reproKosten(build) {
  let a = 0, f = 0;
  for (const [id, count] of Object.entries(build)) {
    const org = ORGANELLES[id];
    if (!org || !count) continue;
    a += org.comp.ammonia * count;
    f += org.comp.phosphates * count;
  }
  return { ammonia: a, fosfaat: f };
}

// In welke volgorde draait de stofwisseling? Eerst wat voedsel máákt, dan de ATP-makers van
// zuinig naar verkwistend (een cel gebruikt zijn beste route eerst: ijzer, dan mitochondriën,
// dan pas glycolyse), en als laatste wat ATP kost.
function procesVolgorde(units) {
  const lijst = [];
  for (const u of units) {
    if (!u.mult) continue;
    for (const [id, count] of Object.entries(u.build)) {
      const org = ORGANELLES[id];
      if (!org || !count) continue;
      for (const [procId, procRate] of Object.entries(org.processes)) {
        const proc = PROCESSES[procId];
        let rang;
        if (proc.out.atp) rang = 1000 - Math.min(999, proc.in.glucose ? proc.out.atp / proc.in.glucose / 10 : 999);
        else if (proc.in.atp) rang = 2000;
        else rang = 0;
        lijst.push({ proc, basis: procRate * count * u.mult, rang });
      }
    }
  }
  return lijst.sort((a, b) => a.rang - b.rang);
}

// Wat een deling in het spel kost. De startcel betaalt de volle Thrive-prijs; daarboven
// vlakt het af, anders duurt één generatie van een grote cel minuten en valt het spel stil.
export function delingsKosten(build) {
  const k = reproKosten(build);
  const totaal = k.ammonia + k.fosfaat;
  if (totaal <= CONSTANTS.REPRO_BASE) return k;
  const schaal = Math.pow(CONSTANTS.REPRO_BASE / totaal, 1 - CONSTANTS.REPRO_CURVE);
  return { ammonia: k.ammonia * schaal, fosfaat: k.fosfaat * schaal };
}

function somStats(units, membraneId, patch, tolerance) {
  const mem = MEMBRANES[membraneId];
  const tolPen = tolerancePenalty(patch, tolerance);
  let hexCount = 0, storage = 0, flagella = 0, pili = 0, cilia = 0, lysosomes = 0, neuzen = 0, heeftKern = false;
  let cellen = 0, massa = 0, flagelKracht = 0, hexPerCel = 0;
  let atpIn = 0, atpProc = 0, glucoseIn = 0, glucoseUit = 0, ammoniaIn = 0;

  for (const u of units) {
    const hexen = hexenVan(u.build);
    cellen += u.n;
    hexCount += hexen * u.n;
    hexPerCel = Math.max(hexPerCel, hexen);
    massa += (1 + hexen * 0.18) * u.n;
    for (const [id, count] of Object.entries(u.build)) {
      const org = ORGANELLES[id];
      if (!org || !count) continue;
      storage += (org.storage || 0) * count * u.n;
      if (id === 'flagellum') { flagella += count * u.n; flagelKracht += count * u.mult; }
      if (id === 'pilus') pili += count * u.n;
      if (id === 'cilia') cilia += count * u.n;
      if (id === 'lysosome') lysosomes += count * u.n;
      if (id === 'chemoreceptor') neuzen += count * u.n;
      if (org.eukaryoot) heeftKern = true;
      for (const [procId, procRate] of Object.entries(org.processes)) {
        const proc = PROCESSES[procId];
        let factor = procRate * count * u.mult;
        for (const [c, amount] of Object.entries(proc.in)) {
          if (COMPOUNDS[c].ambient) factor *= clamp((patch ? patch.ambient[c] || 0 : 1) / Math.max(amount, 0.001), 0, 1);
        }
        atpIn += (proc.out.atp || 0) * factor;
        atpProc += (proc.in.atp || 0) * factor;
        glucoseIn += (proc.out.glucose || 0) * factor;
        glucoseUit += (proc.in.glucose || 0) * factor;
        ammoniaIn += (proc.out.ammonia || 0) * factor;
      }
    }
  }
  const osmo = hexCount * CONSTANTS.OSMO_COST_PER_HEX * mem.osmo * activeUpkeep * (1 + tolPen);
  const procLijst = procesVolgorde(units);
  // glucoseverbruik in rust: de zuinigste routes dekken het onderhoud eerst
  let glucoseRust = 0, nogNodig = osmo + atpProc;
  for (const p of procLijst) {
    if (!p.proc.out.atp || nogNodig <= 0) continue;
    let factor = p.basis;
    for (const [c, amount] of Object.entries(p.proc.in)) {
      if (COMPOUNDS[c].ambient) factor *= clamp((patch ? patch.ambient[c] || 0 : 1) / Math.max(amount, 0.001), 0, 1);
    }
    const kan = p.proc.out.atp * factor;
    const neemt = Math.min(kan, nogNodig);
    if (kan > 0) glucoseRust += (p.proc.in.glucose || 0) * factor * (neemt / kan);
    nogNodig -= neemt;
  }
  const kracht = (CONSTANTS.BASE_FORCE * cellen + flagelKracht * CONSTANTS.FLAGELLUM_FORCE) * mem.beweging * CONSTANTS.FORCE_SCALE;
  const zwemkosten = CONSTANTS.BASE_MOVEMENT_COST + flagella * CONSTANTS.FLAGELLUM_COST;
  const repro = delingsKosten(units[0].build);
  return {
    units, procLijst, glucoseRust, hexCount, hexPerCel, colonySize: cellen,
    storage: Math.max(storage, 0.5 * cellen), flagella, pili, cilia, lysosomes, neuzen, heeftKern,
    osmo, snelheid: kracht / massa, kracht, massa, zwemkosten,
    maxHp: mem.hp * cellen, absorptie: mem.absorptie, mem,
    atpIn, atpUit: osmo + atpProc, glucoseIn, glucoseUit, ammoniaIn,
    reproAmmonia: repro.ammonia, reproFosfaat: repro.fosfaat, tolPen,
    radius: (16 + Math.sqrt(hexPerCel) * 7.5) * (cellen > 1 ? 0.7 + 0.3 * Math.sqrt(cellen) : 1),
  };
}

// Afgeleide eigenschappen van een bouwplan (gedeeld door simulatie én editor)
// colonySize > 1: kolonie van K gelijke cellen — meer opslag/kracht/grootte/onderhoud.
// tolerance {temp,pressure}: buiten je comfortzone stijgt het onderhoud.
export function buildStats(build, membraneId, patch, colonySize = 1, tolerance = null) {
  return somStats([{ build, n: colonySize, mult: colonySize }], membraneId, patch, tolerance);
}

// ─── meercellig: celtypes, specialisatie en lichaamsplan ───
// multi = { types: [{ naam, kleur, layout: [{id,q,r}] }], plan: [{ t, q, r }] }

export function buildVan(layout) {
  const b = {};
  for (const o of layout) b[o.id] = (b[o.id] || 0) + 1;
  return b;
}

// Hoe gespecialiseerd is een celtype? 0 = manusje-van-alles, 1 = één taak, goed bemand.
// Net als in Thrive een diversiteitsmaat (Simpson) over de werk-organellen.
const GEEN_TAAK = ['cytoplasm', 'nucleus', 'bindingAgent'];
export function specialisatie(build) {
  let n = 0, kwadraat = 0;
  const tel = Object.entries(build).filter(([id, c]) => c > 0 && !GEEN_TAAK.includes(id));
  for (const [, c] of tel) n += c;
  if (n === 0) return 0;
  for (const [, c] of tel) kwadraat += (c / n) * (c / n);
  return kwadraat * Math.min(1, n / CONSTANTS.CELL_SPECIALIZATION_FULL_AT);
}

const BUREN = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];

// Per cel van het plan (de eerste `grown`): opbrengstbonus door specialisatie + buren van hetzelfde type.
export function lichaamBonussen(multi, grown = multi.plan.length) {
  const cellen = multi.plan.slice(0, grown);
  const specs = multi.types.map(t => specialisatie(buildVan(t.layout)));
  return cellen.map(c => {
    let zelfde = 0;
    for (const [dq, dr] of BUREN) {
      if (cellen.some(o => o.q === c.q + dq && o.r === c.r + dr && o.t === c.t)) zelfde++;
    }
    return {
      spec: specs[c.t], zelfde,
      bonus: CONSTANTS.CELL_SPECIALIZATION_STRENGTH * specs[c.t] + CONSTANTS.CELL_ADJACENCY_SPECIALIZATION_BONUS * zelfde,
    };
  });
}

export function lichaamInfo(multi) {
  const bon = lichaamBonussen(multi);
  const inGebruik = new Set(multi.plan.map(c => c.t));
  const gemSpec = bon.reduce((s, b) => s + b.spec, 0) / Math.max(1, bon.length);
  const gemBuren = bon.reduce((s, b) => s + b.zelfde, 0) / Math.max(1, bon.length);
  const macro = multi.plan.length >= CONSTANTS.COLONY_SIZE_REQUIRED_FOR_MACROSCOPIC
    && inGebruik.size >= CONSTANTS.CELL_TYPES_REQUIRED_FOR_MACROSCOPIC
    && gemSpec >= CONSTANTS.SPECIALIZATION_REQUIRED_FOR_MACROSCOPIC;
  return { cellen: multi.plan.length, typesInGebruik: inGebruik.size, gemSpec, gemBuren, macro };
}

export function bodyStats(multi, membraneId, patch, tolerance = null, grown = multi.plan.length) {
  const bon = lichaamBonussen(multi, grown);
  const units = multi.types.map(t => ({ build: buildVan(t.layout), n: 0, mult: 0 }));
  multi.plan.slice(0, grown).forEach((c, i) => { units[c.t].n++; units[c.t].mult += 1 + bon[i].bonus; });
  const actief = units.filter(u => u.n > 0);
  // de eerste cel van het plan bepaalt wat een nieuwe generatie kost
  const eerste = units[multi.plan[0].t];
  const st = somStats([eerste, ...actief.filter(u => u !== eerste)], membraneId, patch, tolerance);
  // een lichaam is compacter dan losse cellen: straal uit het aantal cellen
  st.celStraal = 15 + Math.sqrt(st.hexPerCel) * 4;
  st.radius = st.celStraal * (1 + 0.85 * (Math.sqrt(grown) - 1));
  st.lichaam = true;
  return st;
}

// Totaal bouwplan van (het gegroeide deel van) een lichaam — voor alles dat "heb ik dit organel?" vraagt.
export function lichaamBuild(multi, grown = multi.plan.length) {
  const b = {};
  for (const c of multi.plan.slice(0, grown)) {
    for (const o of multi.types[c.t].layout) b[o.id] = (b[o.id] || 0) + 1;
  }
  return b;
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
    this.gedrag = opts.gedrag || { agressie: 0.1, angst: 0.4, activiteit: 0.5 }; // eigenschappen van de soort (autoevo.js)
    this.dood = false;
    this.engulfedBy = null;
    this.engulfProgress = 0;
    this.engulfing = false; // actief opslokken (speler: toets/knop; AI: automatisch in world)
    this.colonySize = opts.colonySize || 1;
    this.tolerance = opts.tolerance || null;
    this.multi = opts.multi || null;   // meercellig lichaam (alleen de speler)
    this.grown = opts.multi ? 1 : 0;   // aantal al gegroeide cellen van het lichaamsplan
    this.toxinCooldown = 0;
    this.digesting = []; // opgeslokte prooien die langzaam verteerd worden
    this.wanderT = Math.random() * 100;
    this.damageFlash = 0;
    this.atpTimer = 0;

    this.refreshStats(opts.patch || null);
    this.hp = this.stats.maxHp;
    // een dochtercel krijgt de helft van de voorraad mee: je moet meteen op zoek naar eten
    this.comp = { atp: this.stats.storage * 0.8, glucose: this.stats.storage * (this.isPlayer ? 0.45 : 0.7), ammonia: 0.3, phosphates: 0.3, iron: 0 };
    this.reproProgress = 0; // 0..1

    // organelposities voor weergave (hex-lay-out → lokale coördinaten)
    this.layoutOrganelles(opts.layout || null);
  }

  refreshStats(patch) {
    if (this.multi) {
      this.stats = bodyStats(this.multi, this.membraneId, patch, this.tolerance, this.grown);
      this.build = lichaamBuild(this.multi, this.grown);
      this.maakLichaamTekening();
    } else {
      this.stats = buildStats(this.build, this.membraneId, patch, this.colonySize, this.tolerance);
    }
  }

  // Wat kost de volgende stap? Een lichaam groeit cel voor cel; daarna pas voortplanten.
  groeiKosten() {
    if (!this.multi) return this.stats.reproAmmonia + this.stats.reproFosfaat;
    const volgende = this.multi.plan[this.grown];
    if (!volgende) return this.stats.reproAmmonia + this.stats.reproFosfaat;
    const k = delingsKosten(buildVan(this.multi.types[volgende.t].layout));
    return (k.ammonia + k.fosfaat) * CONSTANTS.BODY_GROWTH_COST;
  }

  lichaamVol() { return !this.multi || this.grown >= this.multi.plan.length; }

  // posities van de lichaamscellen t.o.v. het zwaartepunt van het gegroeide deel
  maakLichaamTekening() {
    const r = this.stats.celStraal;
    const stap = r * 0.98; // hexmaat: buren overlappen net
    const cellen = this.multi.plan.map((c, i) => {
      const p = hexToPixel(c.q, c.r, stap);
      const type = this.multi.types[c.t];
      return {
        t: c.t, x: p.x, y: p.y, kleur: type.kleur,
        organellen: type.layout.map(o => { const q = hexToPixel(o.q, o.r, 9); return { id: o.id, x: q.x, y: q.y }; }),
        gegroeid: i < this.grown,
      };
    });
    for (const c of cellen) {
      if (!c.organellen.length) continue;
      const mx = c.organellen.reduce((s, o) => s + o.x, 0) / c.organellen.length;
      const my = c.organellen.reduce((s, o) => s + o.y, 0) / c.organellen.length;
      for (const o of c.organellen) { o.x -= mx; o.y -= my; }
    }
    const g = cellen.filter(c => c.gegroeid);
    const mx = g.reduce((s, c) => s + c.x, 0) / g.length, my = g.reduce((s, c) => s + c.y, 0) / g.length;
    let ver = 0;
    for (const c of cellen) {
      c.x -= mx; c.y -= my;
      if (c.gegroeid) ver = Math.max(ver, Math.hypot(c.x, c.y));
    }
    this.lichaamDraw = cellen;
    this.stats.radius = ver + r; // echte omtrek voor botsen en opnemen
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

    for (const stap of st.procLijst) {
      {
        const proc = stap.proc;
        let factor = stap.basis; // organellen × cellen × bonus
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
        // Nooit meer maken dan er ruimte voor is. Zo draait een organel alleen zo hard als nodig
        // en verbrandt een cel precies de glucose die hij gebruikt — niet alles wat hij kán verbranden.
        for (const [c, amount] of Object.entries(proc.out)) {
          if (!COMPOUNDS[c].stored) continue;
          const ruimte = Math.max(0, cap - (this.comp[c] || 0));
          const maakt = amount * factor * scale * dt;
          if (maakt > ruimte) scale *= ruimte / maakt;
        }
        if (scale <= 0) continue;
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
    const benodigd = this.groeiKosten();
    // Een levende cel groeit ook vanzelf, langzaam; bouwstof verzamelen maakt het veel sneller.
    if (this.isPlayer && this.reproProgress < 1 && this.comp.atp > 0.01) {
      const passief = !this.multi ? CONSTANTS.PASSIVE_DIVISION_SECONDS
        : this.lichaamVol() ? CONSTANTS.BODY_PASSIVE_DIVISION_SECONDS : CONSTANTS.BODY_PASSIVE_SECONDS;
      this.reproProgress = Math.min(1, this.reproProgress + dt / passief);
    }
    if (benodigd > 0 && this.reproProgress < 1) {
      // tempo zó dat een volle balk met genoeg voorraad een vaste tijd duurt, hoe groot je ook bent
      const duur = this.multi && !this.lichaamVol() ? CONSTANTS.BODY_CELL_SECONDS : CONSTANTS.DIVISION_SECONDS;
      const rate = benodigd / (2 * duur);
      const wilA = Math.min(this.comp.ammonia, rate * dt);
      const wilF = Math.min(this.comp.phosphates, rate * dt);
      this.comp.ammonia -= wilA;
      this.comp.phosphates -= wilF;
      this.reproProgress = clamp(this.reproProgress + (wilA + wilF) / benodigd, 0, 1);
    }
    // meercellig: een volle balk laat eerst de volgende cel van het lichaam aangroeien
    if (this.multi && this.reproProgress >= 1 && !this.lichaamVol()) {
      const oudHp = this.stats.maxHp;
      this.grown++;
      this.reproProgress = 0;
      this.refreshStats(patch);
      this.hp += this.stats.maxHp - oudHp;
      this.netGegroeid = true; // main.js pakt dit op voor geluid en uitleg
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
    if (this.multi) return this.drawLichaam(ctx, t);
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

// ——— weergave van een meercellig lichaam: elke cel een eigen blaasje, samen één dier ———
Cell.prototype.drawLichaam = function (ctx, t) {
  const st = this.stats;
  const r = st.celStraal;
  const R = st.radius;
  const cos = Math.cos(this.angle - Math.PI / 2), sin = Math.sin(this.angle - Math.PI / 2);
  const plek = c => [this.x + c.x * cos - c.y * sin, this.y + c.x * sin + c.y * cos];
  const flits = this.damageFlash > 0;

  // staarten en stekels zitten aan het hele lichaam
  const nFlag = Math.min(st.flagella, 7);
  for (let f = 0; f < nFlag; f++) {
    const spread = (f - (nFlag - 1) / 2) * 0.36;
    const baseA = this.angle + Math.PI + spread;
    const bx = this.x + Math.cos(baseA) * R * 0.92, by = this.y + Math.sin(baseA) * R * 0.92;
    ctx.strokeStyle = hexAlpha('#9fd8ff', 0.55);
    ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(bx, by);
    const lengte = r * 2.2;
    for (let s = 1; s <= 8; s++) {
      const frac = s / 8;
      const sway = Math.sin(t * (this.moving ? 14 : 5) + frac * 5 + f * 2) * r * 0.3 * frac;
      ctx.lineTo(bx + Math.cos(baseA) * lengte * frac + Math.cos(baseA + Math.PI / 2) * sway,
        by + Math.sin(baseA) * lengte * frac + Math.sin(baseA + Math.PI / 2) * sway);
    }
    ctx.stroke();
  }
  const nPil = Math.min(st.pili, 7);
  for (let p = 0; p < nPil; p++) {
    const a = this.angle + (p - (nPil - 1) / 2) * 0.34;
    const bx = this.x + Math.cos(a) * R * 0.9, by = this.y + Math.sin(a) * R * 0.9;
    ctx.strokeStyle = hexAlpha('#ff7f9e', 0.9); ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(a) * r * 0.9, by + Math.sin(a) * r * 0.9); ctx.stroke();
  }

  // gloed onder het geheel
  const gloed = glowSprite(flits ? '#ff5e7a' : this.kleur, true);
  const gr = R * 1.7;
  ctx.drawImage(gloed, this.x - gr, this.y - gr, gr * 2, gr * 2);

  // de volgende cel die aangroeit: stippelrand met voortgang
  const volgende = this.lichaamDraw.find(c => !c.gegroeid);
  if (volgende) {
    const [nx, ny] = plek(volgende);
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = hexAlpha(volgende.kleur, 0.35);
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(nx, ny, r * 0.86, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    if (this.reproProgress > 0.02) {
      ctx.strokeStyle = hexAlpha(volgende.kleur, 0.8);
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(nx, ny, r * 0.86, -Math.PI / 2, -Math.PI / 2 + TAU * this.reproProgress); ctx.stroke();
      ctx.fillStyle = hexAlpha(volgende.kleur, 0.10 * this.reproProgress);
      ctx.beginPath(); ctx.arc(nx, ny, r * 0.86 * this.reproProgress, 0, TAU); ctx.fill();
    }
  }

  const N = 12;
  this.lichaamDraw.forEach((c, i) => {
    if (!c.gegroeid) return;
    const [cx, cy] = plek(c);
    const kleur = flits ? '#ff5e7a' : c.kleur;
    const pts = [];
    for (let k = 0; k < N; k++) {
      const a = TAU * k / N;
      const w = wobble(this.seed * 50 + i * 7.7 + k * 3.1, t * 1.4) * 0.07 * st.mem.wiggle;
      pts.push([cx + Math.cos(a) * r * (1 + w), cy + Math.sin(a) * r * (1 + w)]);
    }
    drawBlob(ctx, pts);
    ctx.fillStyle = hexAlpha(kleur, 0.22);
    ctx.fill();
    ctx.lineWidth = st.mem.fysiek > 1.05 ? 2.8 : 1.7;
    ctx.strokeStyle = hexAlpha(kleur, 0.92);
    ctx.stroke();
    for (const o of c.organellen) {
      const ox = cx + (o.x * cos - o.y * sin) * (r / 40);
      const oy = cy + (o.x * sin + o.y * cos) * (r / 40);
      drawOrganelleGlyph(ctx, ORGANELLES[o.id], ox, oy, r * 0.8, t, this.seed + i);
    }
  });

  // klaar om voort te planten: het hele lichaam pulseert
  if (this.lichaamVol() && this.reproProgress > 0.85) {
    ctx.strokeStyle = hexAlpha('#45ffc7', 0.3 + 0.3 * Math.sin(t * 5));
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(this.x, this.y, R * 1.06, 0, TAU); ctx.stroke();
  }
  if (this.engulfing) {
    const puls = 0.5 + 0.5 * Math.sin(t * 9);
    ctx.strokeStyle = hexAlpha('#ff9d5c', 0.4 + 0.4 * puls);
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 6]);
    ctx.beginPath(); ctx.arc(this.x, this.y, R * (1.12 + 0.1 * puls), this.angle - 0.9, this.angle + 0.9); ctx.stroke();
    ctx.setLineDash([]);
  }
};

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
    case 'chemoreceptor':
      ctx.strokeStyle = hexAlpha(org.kleur, 0.9);
      ctx.lineWidth = 1.4;
      for (let i = 1; i <= 2; i++) { ctx.beginPath(); ctx.arc(0, 0, s * 0.35 * i, -0.9, 0.9); ctx.stroke(); }
      ctx.fillStyle = hexAlpha(org.kleur, 0.9);
      ctx.beginPath(); ctx.arc(-s * 0.1, 0, s * 0.16, 0, TAU); ctx.fill();
      break;
    // flagellum/pilus/cilia worden op het membraan getekend, niet als glyph
  }
  ctx.restore();
}

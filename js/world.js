// PRIMORDIAL SOUP — streaming wereld: een oneindige zee rond de speler
// Alles leeft in een "bubbel" rond de speler: nieuwe wolken en cellen
// verschijnen in de ring vóór je (net buiten beeld), wat achterblijft
// wordt opgeruimd. Dichtheid is per scherm, niet per wereld.

import { COMPOUNDS, CONSTANTS, DIFFICULTY, STARTER_DIFFICULTY } from './data.js';
import { rivalen, lichaamVan } from './autoevo.js';
import { Cell } from './cell.js';
import { cloudSprites } from './sprites.js';
import { TAU, clamp, rand, dist, hexAlpha, wobble } from './util.js';
import { snowFactor } from './perf.js';
import { tikDag, dayFactor } from './daynight.js';

const LIVE_R = 1500;        // straal van de levende bubbel (css-px)
const DESPAWN_R = 1900;     // daarbuiten wordt opgeruimd
const SPAWN_MIN = 1000;     // nieuwe spawns net buiten beeld
const CLOUD_MIN_DIST = 240; // minimale afstand tussen wolken van dezelfde stof
const SNOW_TILE = 2600;     // herhaaltegel voor marine snow
const MAX_AI = 34;          // zoveel rivalen tegelijk in de bubbel, hoeveel soorten er ook zijn
const MAX_LIJFCELLEN = 70;  // en zoveel cellen van rivalen met een lichaam (tekenwerk en botsingen)

export class World {
  constructor(patchId, patch, speciesState, player, diffId = STARTER_DIFFICULTY) {
    this.patchId = patchId;
    this.patch = patch;
    // levende kopie: het zonlicht wordt per frame gemoduleerd door de dag/nacht-cyclus
    this.patchLive = { ...patch, ambient: { ...patch.ambient } };
    this.zonPiek = patch.ambient.sunlight; // daglicht-piek (0 voor diepe patches)
    this.player = player;
    this.speciesState = speciesState;
    this.diff = DIFFICULTY[diffId] || DIFFICULTY[STARTER_DIFFICULTY];
    this.cells = [player];
    this.clouds = [];
    this.toxins = []; // gifwolken: {x,y,r,strength,owner,kleur}
    this.chunks = []; // ijzerbrokken: vaste klompen die je leegmijnt
    this.t = 0;
    this.absorbPulse = 0;
    this.spelerOpname = 0;   // totaal door speler opgenomen (voor efficiëntie)
    this.spelerEngulfs = 0;  // door speler opgeslokte cellen
    this.spelerBouwstof = 0; // opgenomen ammoniak + fosfaat (voor de uitleg)
    this.spelerIjzer = 0;    // door speler opgenomen ijzer (voor het vrijspelen van rusticyanine)
    this.spelerProoien = []; // net opgeslokt: [{ species, build }] — main.js leest dit uit
    this.zeeDoden = {};      // wie er in het water doodging en door wie: { soort: { speler, ander } } — telt mee in de populatie
    this.spelerDoden = 0;    // door de speler gedode cellen (stekel, gif, opslokken)
    this.spelerHappen = 0;   // cellen die de speler van een ander lichaam afbeet
    this.spelerVerloren = []; // net verloren cellen van het eigen lichaam: [bron] — main.js leest dit uit
    this.bereik = 1;         // hoeveel zee er in beeld is (1 / zoom): een groot lichaam ziet meer, de bubbel groeit mee
    // een zee op lichaamsschaal: voor een lichaam zijn de wolken voller
    this.rijk = player.multi ? 1 + 0.12 * (player.multi.plan.length - 1) : 1;
    this.mergeTimer = 0;
    this.topupTimer = 0;
    this.aiSpawnTimer = 0;

    // marine snow in twee parallaxlagen: ver (traag, klein) en dichtbij (snel, groot)
    this.snowVer = [];
    this.snowDichtbij = [];
    for (let i = 0; i < 70; i++) {
      this.snowVer.push({ x: rand(0, SNOW_TILE), y: rand(0, SNOW_TILE), r: rand(0.6, 1.3), v: rand(2, 5) });
    }
    for (let i = 0; i < 40; i++) {
      this.snowDichtbij.push({ x: rand(0, SNOW_TILE), y: rand(0, SNOW_TILE), r: rand(1.6, 3.0), v: rand(6, 13) });
    }

    // beginvulling rond de speler
    for (const [comp, rijkdom] of Object.entries(patch.clouds)) {
      const n = Math.round(rijkdom * this.diff.cloudDensity);
      for (let i = 0; i < n; i++) this.spawnCloud(comp, true);
    }
    for (const sp of rivalen(this.speciesState)) {
      const n = this.doelAantal(sp);
      // wie jaagt begint ver weg: een nieuw leven start niet met een stekel in je rug
      const dichtbij = sp.st.gedrag.agressie > 0.35 ? 850 : lichaamVan(sp.st) ? 600 : 420;
      for (let i = 0; i < n; i++) this.spawnAI(sp, rand(dichtbij, LIVE_R * 0.95));
    }
    // ijzerbrokken in ijzerrijke patches (vooral bron/diepzee — voedsel in het donker)
    this.chunkDoel = Math.round((patch.clouds.iron || 0) * 9);
    for (let i = 0; i < this.chunkDoel; i++) this.spawnChunk(true);
  }

  spawnChunk(overal = false) {
    const p = this.player;
    const a = rand(0, TAU);
    const d = (overal ? Math.sqrt(rand(0, 1)) * LIVE_R : rand(SPAWN_MIN, LIVE_R)) * this.bereik;
    const amount = CONSTANTS.CHUNK_AMOUNT * rand(0.7, 1.2);
    const r = rand(22, 34);
    this.chunks.push({
      x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d,
      amount, startAmount: amount,
      r, startR: r, seed: Math.random() * 10,
      // gekartelde vaste vorm (één keer bepaald)
      vorm: Array.from({ length: 9 }, () => 0.7 + Math.random() * 0.5),
    });
  }

  // Hoeveel cellen van deze soort zwemmen er rond? Naar populatie, met een plafond voor het geheel.
  // Een soort met een lichaam telt in cellen (biomassa): er zwemmen dus minder individuen rond.
  doelAantal(sp) {
    const wil = s => {
      const pop = s.st.populaties[this.patchId] || 0;
      const lijf = lichaamVan(s.st);
      if (!lijf) return clamp(Math.round((pop / 30) * this.diff.predators), 0, 9);
      return pop > 0 ? clamp(Math.round(pop / (30 * Math.max(1, lijf.plan.length / 3)) * this.diff.predators), 1, 3) : 0;
    };
    let totaal = 0, lijfcellen = 0;
    for (const s of rivalen(this.speciesState)) {
      const lijf = lichaamVan(s.st);
      if (lijf) lijfcellen += wil(s) * lijf.plan.length; else totaal += wil(s);
    }
    const n = wil(sp);
    const lijf = lichaamVan(sp.st);
    if (lijf) return lijfcellen > MAX_LIJFCELLEN ? Math.max(n > 0 ? 1 : 0, Math.floor(n * MAX_LIJFCELLEN / lijfcellen)) : n;
    return totaal > MAX_AI ? Math.max(n > 0 ? 1 : 0, Math.round(n * MAX_AI / totaal)) : n;
  }

  spawnCloud(comp, overal = false) {
    const p = this.player;
    for (let poging = 0; poging < 8; poging++) {
      const a = rand(0, TAU);
      const d = (overal ? Math.sqrt(rand(0, 1)) * LIVE_R : rand(SPAWN_MIN, LIVE_R)) * this.bereik;
      const x = p.x + Math.cos(a) * d;
      const y = p.y + Math.sin(a) * d;
      const teDicht = this.clouds.some(c =>
        dist(c.x, c.y, x, y) < (c.comp === comp ? CLOUD_MIN_DIST : 130));
      if (teDicht) continue;
      this.clouds.push({
        comp, x, y,
        amount: rand(this.diff.cloudMin, this.diff.cloudMax) * (comp === 'glucose' ? CONSTANTS.GLUCOSE_CLOUD_SCALE : 1) * this.rijk,
        r: rand(85, 150) * Math.sqrt(Math.min(2, this.rijk)),
        seed: Math.random() * 10,
        variant: (Math.random() * 4) | 0,
      });
      return;
    }
  }

  spawnAI(sp, afstand = null) {
    const st = sp.st;
    const a = rand(0, TAU);
    const d = afstand ?? rand(SPAWN_MIN, LIVE_R * 0.95) * this.bereik;
    const lijf = lichaamVan(st);
    const cell = new Cell(st.build, st.membraan,
      this.player.x + Math.cos(a) * d, this.player.y + Math.sin(a) * d, {
        species: sp.id, kleur: st.kleur, gedrag: st.gedrag, patch: this.patch, tolerance: st.tolerance,
        colonySize: lijf ? 1 : 1 + Math.min(3, st.build.bindingAgent || 0),
        // een lichaam zwemt in alle groeistadia rond: de helft is volgroeid, de rest onderweg
        multi: lijf, stadium: lijf ? (Math.random() < 0.5 ? lijf.plan.length : 1 + Math.floor(Math.random() * lijf.plan.length)) : 1,
      });
    cell.comp.atp = cell.stats.storage;
    cell.comp.glucose = cell.stats.storage;
    this.cells.push(cell);
  }

  current(x, y) {
    const s = 7 + 5 * wobble(0.3, this.t * 0.1);
    return {
      x: Math.sin(y * 0.0011 + this.t * 0.13) * s,
      y: Math.cos(x * 0.0013 - this.t * 0.11) * s * 0.7,
    };
  }

  update(dt) {
    this.t += dt;
    this.absorbPulse = Math.max(0, this.absorbPulse - dt * 3);
    // dag/nacht: zonlicht in deze patch volgt de klok (diepe patch blijft 0)
    tikDag(dt);
    this.patchLive.ambient.sunlight = this.zonPiek * dayFactor();
    const p = this.player;

    // ── wolken: drijven, restjes vervagen, ver weg opruimen ──
    for (const c of this.clouds) {
      const cur = this.current(c.x, c.y);
      c.x += cur.x * 0.35 * dt;
      c.y += cur.y * 0.35 * dt;
      if (c.amount < 0.3) c.amount -= dt * 0.07; // bijna-lege husks lossen op
    }
    this.clouds = this.clouds.filter(c => c.amount > 0.05 && dist(c.x, c.y, p.x, p.y) < DESPAWN_R * this.bereik);

    // bijvullen in de ring buiten beeld
    this.topupTimer += dt;
    if (this.topupTimer > 0.6) {
      this.topupTimer = 0;
      for (const [comp, rijkdom] of Object.entries(this.patch.clouds)) {
        const doel = Math.round(rijkdom * this.diff.cloudDensity * Math.pow(this.bereik, 1.5));
        const nu = this.clouds.filter(c => c.comp === comp && !c.karkas).length;
        for (let i = nu; i < doel; i++) this.spawnCloud(comp);
      }
    }

    // overlappende wolken van dezelfde stof samenvoegen
    this.mergeTimer += dt;
    if (this.mergeTimer > 0.5) {
      this.mergeTimer = 0;
      for (let i = 0; i < this.clouds.length; i++) {
        for (let j = i + 1; j < this.clouds.length; j++) {
          const a = this.clouds[i], b = this.clouds[j];
          if (a.comp !== b.comp || a.amount <= 0 || b.amount <= 0) continue;
          if (dist(a.x, a.y, b.x, b.y) < (a.r + b.r) * 0.45) {
            const tot = a.amount + b.amount;
            a.x = (a.x * a.amount + b.x * b.amount) / tot;
            a.y = (a.y * a.amount + b.y * b.amount) / tot;
            // een karkas is een berg voedsel: die mag groter worden dan een gewone wolk
            const karkas = a.karkas || b.karkas;
            const top = (karkas ? 14 : 3.2 * this.rijk) * (a.comp === 'glucose' ? CONSTANTS.GLUCOSE_CLOUD_SCALE : 1);
            a.amount = Math.min(tot, top);
            a.r = Math.min(Math.sqrt(a.r * a.r + b.r * b.r), karkas ? 260 : 200 * Math.sqrt(Math.min(2, this.rijk)));
            if (karkas) a.karkas = true;
            b.amount = 0;
          }
        }
      }
      this.clouds = this.clouds.filter(c => c.amount > 0.05);
    }

    // ── cellen ──
    for (const cell of this.cells) {
      if (cell.dood) continue;
      if (cell.toxinCooldown > 0) cell.toxinCooldown -= dt;
      if (!cell.isPlayer) this.aiSteer(cell, dt);
      cell.physics(dt, this.current(cell.x, cell.y));
      cell.metabolize(dt, this.patchLive, cell.moving);

      // wolken opnemen
      for (const c of this.clouds) {
        if (!COMPOUNDS[c.comp].stored) continue;
        const dd = dist(cell.x, cell.y, c.x, c.y);
        if (dd < c.r + cell.stats.radius * 0.7) {
          // meer cellen = meer membraan om mee op te nemen; een uitgespreid lichaam nog wat meer
          const rate = this.diff.absorb * cell.stats.absorptie * cell.stats.oppervlak * dt;
          const opname = Math.min(c.amount, rate);
          const ruimte = cell.stats.storage - (cell.comp[c.comp] || 0);
          const echt = clamp(opname, 0, Math.max(0, ruimte));
          c.amount -= echt;
          cell.comp[c.comp] = (cell.comp[c.comp] || 0) + echt;
          if (cell.isPlayer && echt > 0.001) {
            this.absorbPulse = Math.min(1, this.absorbPulse + echt * 2);
            this.spelerOpname += echt;
            if (c.comp === 'iron') this.spelerIjzer += echt;
            if (c.comp === 'ammonia' || c.comp === 'phosphates') this.spelerBouwstof += echt;
          }
        }
      }

      // ijzerbrokken leegmijnen op contact
      for (const k of this.chunks) {
        if (k.amount <= 0) continue;
        if (dist(cell.x, cell.y, k.x, k.y) < k.r + cell.stats.radius * 0.7) {
          const ruimte = cell.stats.storage - (cell.comp.iron || 0);
          const echt = clamp(CONSTANTS.CHUNK_MINE_RATE * dt, 0, Math.min(k.amount, Math.max(0, ruimte)));
          k.amount -= echt;
          k.r = Math.max(8, (k.startR || 34) * (k.amount / (k.startAmount || CONSTANTS.CHUNK_AMOUNT))); // krimpt terwijl je mijnt
          cell.comp.iron = (cell.comp.iron || 0) + echt;
          if (cell.isPlayer && echt > 0.001) { this.absorbPulse = Math.min(1, this.absorbPulse + echt); this.spelerOpname += echt; this.spelerIjzer += echt; }
        }
      }
    }

    // ijzerbrokken: lege opruimen, ver weg opruimen, bijvullen in de ring
    this.chunks = this.chunks.filter(k => k.amount > 0.05 && dist(k.x, k.y, p.x, p.y) < DESPAWN_R * this.bereik);
    if (this.chunkDoel > 0 && this.chunks.length < this.chunkDoel && Math.random() < dt * 0.4) this.spawnChunk();

    // ── gifwolken: diffunderen, vervagen, schade toebrengen ──
    for (const p of this.toxins) {
      p.r = Math.min(CONSTANTS.TOXIN_PUFF_MAXR, p.r + 55 * dt);
      p.strength = Math.max(0, p.strength - dt / CONSTANTS.TOXIN_PUFF_LIFE);
    }
    for (const p of this.toxins) {
      if (p.strength <= 0) continue;
      for (const cell of this.cells) {
        if (cell.dood) continue;
        // immuniteit voor eigen gif (zoals bacteriën hun eigen bacteriocines)
        const eigen = cell.isPlayer ? 'player' : cell.species;
        if (eigen && eigen === p.owner) continue;
        if (dist(cell.x, cell.y, p.x, p.y) > p.r + cell.stats.radius * (cell.multi ? 1 : 0.5)) continue;
        const dmg = CONSTANTS.TOXIN_DAMAGE * p.strength * dt / (cell.stats.mem.toxine || 1);
        if (!cell.multi) { cell.dader = p.owner; cell.takeDamage(dmg, 'toxine'); continue; }
        // een lichaam: alleen de cellen die in de wolk liggen
        for (const q of cell.celPlekken()) {
          if (cell.dood) break;
          if (!cell.levend[q.i] || dist(q.x, q.y, p.x, p.y) > p.r + cell.stats.celStraal * 0.5) continue;
          cell.dader = p.owner;
          cell.takeDamage(dmg, 'toxine', q.i);
        }
      }
    }
    this.toxins = this.toxins.filter(p => p.strength > 0.04 && dist(p.x, p.y, this.player.x, this.player.y) < DESPAWN_R * this.bereik);
    if (this.toxins.length > 40) this.toxins.splice(0, this.toxins.length - 40); // veiligheidscap

    // botsingen: pilusschade, opslokken en happen. Een lichaam botst per cel: wat je raakt is
    // de cel die er zit, en alleen een cel met een stekel steekt.
    const levend = this.cells.filter(c => !c.dood);
    for (const c of levend) { c._engulfHit = false; c._hapHit = null; }
    for (let i = 0; i < levend.length; i++) {
      for (let j = i + 1; j < levend.length; j++) {
        const a = levend[i], b = levend[j];
        if (a.dood || b.dood) continue;
        if (a.species && a.species === b.species) continue;
        const r = this.raak(a, b);
        if (!r) continue;
        a.x -= r.nx * r.overlap * 0.3; a.y -= r.ny * r.overlap * 0.3;
        b.x += r.nx * r.overlap * 0.3; b.y += r.ny * r.overlap * 0.3;
        const pa = a.multi ? a.celPili(r.ia) : a.stats.pili;
        const pb = b.multi ? b.celPili(r.ib) : b.stats.pili;
        if (pa > 0) { b.dader = a.isPlayer ? 'player' : a.species; b.takeDamage(11 * pa * dt, 'pilus', r.ib); }
        if (pb > 0 && !b.dood) { a.dader = b.isPlayer ? 'player' : b.species; a.takeDamage(11 * pb * dt, 'pilus', r.ia); }
        this.tryEngulf(a, b, dt, r.ib);
        this.tryEngulf(b, a, dt, r.ia);
      }
    }
    // ontsnapt? opslok- en bijtvoortgang zakken langzaam weer terug naar nul
    for (const c of levend) {
      if (!c._engulfHit && c.engulfProgress > 0) c.engulfProgress = Math.max(0, c.engulfProgress - dt * 0.6);
      if (c.hapT) {
        for (const k of Object.keys(c.hapT)) {
          if (c._hapHit && c._hapHit.has(Number(k))) continue;
          c.hapT[k] -= dt * 0.6;
          if (c.hapT[k] <= 0) delete c.hapT[k];
        }
      }
    }

    // verloren lichaamscellen: wat gedood is (niet opgegeten of verhongerd) blijft als karkas liggen
    for (const cell of this.cells) {
      if (!cell.multi || !cell.verlorenNu.length) continue;
      for (const v of cell.verlorenNu) {
        if (v.bron !== 'hap' && v.bron !== 'opgeslokt' && v.bron !== 'honger') {
          const basis = { x: v.x, y: v.y, seed: Math.random() * 10, karkas: true };
          this.clouds.push({ comp: 'glucose', ...basis, amount: v.hexen * CONSTANTS.CARCASS_GLUCOSE_PER_HEX, r: 80, variant: (Math.random() * 4) | 0 });
          this.clouds.push({ comp: 'ammonia', ...basis, x: v.x + 22, amount: v.hexen * CONSTANTS.CARCASS_BUILDING_PER_HEX, r: 60, variant: (Math.random() * 4) | 0 });
          this.clouds.push({ comp: 'phosphates', ...basis, x: v.x - 22, amount: v.hexen * CONSTANTS.CARCASS_BUILDING_PER_HEX, r: 60, variant: (Math.random() * 4) | 0 });
        }
        if (cell.isPlayer) this.spelerVerloren.push(v.bron);
      }
      cell.verlorenNu.length = 0;
    }

    // dode cellen worden voedselwolken
    for (const cell of this.cells) {
      if (cell.dood && !cell.opgeruimd && !cell.isPlayer) {
        cell.opgeruimd = true;
        // gedood door een andere cel (niet verhongerd): dat gaat van de populatie af
        if (cell.species && cell.dader && cell.doodsoorzaak !== 'honger') {
          const z = this.zeeDoden[cell.species] || (this.zeeDoden[cell.species] = { speler: 0, ander: 0 });
          const telt = cell.multi ? Math.max(1, Math.round(cell.multi.plan.length / 3)) : 1; // een heel lichaam is meer dan één cel
          if (cell.dader === 'player') { z.speler += telt; this.spelerDoden++; } else z.ander += telt;
        }
        if (cell.multi || cell.doodsoorzaak === 'opgeslokt' || cell.doodsoorzaak === 'honger') continue; // opgegeten of verhongerd: geen los karkas erachteraan
        const basis = { x: cell.x, y: cell.y, seed: Math.random() * 10 };
        this.clouds.push({ comp: 'glucose', ...basis, amount: 0.8, r: 70, variant: (Math.random() * 4) | 0 });
        this.clouds.push({ comp: 'ammonia', ...basis, x: cell.x + 26, amount: 0.6, r: 60, variant: (Math.random() * 4) | 0 });
        this.clouds.push({ comp: 'phosphates', ...basis, x: cell.x - 26, amount: 0.6, r: 60, variant: (Math.random() * 4) | 0 });
      }
    }

    // opruimen: dood en opgeruimd, of te ver achtergebleven
    this.cells = this.cells.filter(c =>
      c.isPlayer || (!(c.dood && c.opgeruimd) && dist(c.x, c.y, p.x, p.y) < DESPAWN_R * this.bereik));

    // AI-soorten op sterkte houden (max één spawn per 1,2 s)
    this.aiSpawnTimer += dt;
    if (this.aiSpawnTimer > 1.2) {
      for (const sp of rivalen(this.speciesState)) {
        const nu = this.cells.filter(c => c.species === sp.id && !c.dood).length;
        if (nu < this.doelAantal(sp)) {
          this.spawnAI(sp);
          this.aiSpawnTimer = 0;
          break;
        }
      }
    }
  }

  heeftGif(cell) { return !!(cell.build.toxisome || cell.build.toxinVacuole); }

  // gif uitstoten: een diffunderende wolk vóór de cel (geen sci-fi projectiel)
  releaseToxin(cell) {
    if (cell.toxinCooldown > 0) return false;
    if ((cell.comp.toxin || 0) < CONSTANTS.TOXIN_RELEASE_COST) return false;
    cell.comp.toxin -= CONSTANTS.TOXIN_RELEASE_COST;
    cell.toxinCooldown = CONSTANTS.TOXIN_COOLDOWN;
    const vx = Math.cos(cell.angle), vy = Math.sin(cell.angle);
    this.toxins.push({
      x: cell.x + vx * cell.stats.radius, y: cell.y + vy * cell.stats.radius,
      r: cell.stats.radius * 0.7, strength: 1,
      owner: cell.isPlayer ? 'player' : cell.species,
    });
    return true;
  }

  // Raken a en b elkaar? Geeft de diepste overlap, de richting van a naar b en — bij een
  // lichaam — welke cel het is (ia, ib; -1 voor een losse cel).
  raak(a, b) {
    const dd = dist(a.x, a.y, b.x, b.y);
    if (dd > a.stats.radius + b.stats.radius) return null;
    if (!a.multi && !b.multi) {
      return { overlap: a.stats.radius + b.stats.radius - dd, nx: (b.x - a.x) / (dd || 1), ny: (b.y - a.y) / (dd || 1), ia: -1, ib: -1 };
    }
    const A = a.multi ? a.celPlekken() : [{ i: -1, x: a.x, y: a.y }];
    const B = b.multi ? b.celPlekken() : [{ i: -1, x: b.x, y: b.y }];
    const ra = a.multi ? a.stats.celStraal : a.stats.radius, rb = b.multi ? b.stats.celStraal : b.stats.radius;
    let beste = null, diepst = 0;
    for (const p of A) {
      for (const q of B) {
        const d = dist(p.x, p.y, q.x, q.y);
        if (ra + rb - d > diepst) {
          diepst = ra + rb - d;
          beste = { overlap: diepst, nx: (q.x - p.x) / (d || 1), ny: (q.y - p.y) / (d || 1), ia: p.i, ib: q.i };
        }
      }
    }
    return beste;
  }

  // ik = de cel van `klein` waar `groot` tegenaan zit (bij een lichaam)
  tryEngulf(groot, klein, dt, ik = -1) {
    if (groot.dood || klein.dood) return;
    if (groot.stats.mem.fysiek > 1.05) return; // celwanden kunnen niet opslokken
    if (groot.isPlayer && !groot.engulfing) return; // speler moet actief opslokken (AI blijft automatisch)
    const lijf = klein.multi && klein.grown >= 2;
    if (lijf) {
      // Een lichaam slik je niet heel in: je bijt de cel af waar je bek op zit. Het lichaam leeft door.
      if (ik < 0 || !klein.levend[ik]) return;
      if (groot.stats.hexCount < klein.celHexen(ik) * CONSTANTS.ENGULF_SIZE_RATIO) return;
      if (!groot.isPlayer && (groot.gedrag.agressie <= 0.35 || groot.kauwt > 0)) return;
      if (klein.isPlayer && groot.moe > 0) return; // wie net gebeten heeft of moe is laat je even met rust
      if (!klein.hapT) klein.hapT = {};
      klein.hapT[ik] = (klein.hapT[ik] || 0) + dt;
      (klein._hapHit || (klein._hapHit = new Set())).add(ik);
      klein.celFlits[ik] = Math.max(klein.celFlits[ik], 0.5);
      if (klein.hapT[ik] < CONSTANTS.BITE_SECONDS) return;
      klein.hapT[ik] = 0;
      const hexen = klein.celHexen(ik);
      klein.dader = groot.isPlayer ? 'player' : groot.species;
      klein.verliesCel(ik, 'hap');
      groot.digesting.push({
        glucose: hexen * CONSTANTS.BITE_GLUCOSE_PER_HEX,
        ammonia: hexen * CONSTANTS.PREY_BUILDING_PER_HEX, phosphates: hexen * CONSTANTS.PREY_BUILDING_PER_HEX,
        toughness: klein.stats.mem.fysiek,
      });
      if (groot.isPlayer) { this.spelerEngulfs++; this.spelerHappen++; }
      else {
        // eerst kauwen, en daarbij afstand nemen: wie gebeten is krijgt tijd om weg te komen
        groot.kauwt = 3.5;
        groot.kauwVan = { x: klein.x, y: klein.y };
        if (klein.isPlayer) groot.moe = Math.max(groot.moe || 0, this.diff.hapRust || 28); // een jager die gegeten heeft laat je een tijd met rust
      }
      return;
    }
    if (groot.stats.hexCount < klein.stats.hexCount * CONSTANTS.ENGULF_SIZE_RATIO) return;
    // een lichaam van een rivaal slokt alleen als het een jager is; een drijvende mat doet niets
    if (!groot.isPlayer && groot.multi && groot.gedrag.agressie <= 0.35) return;
    // en een jager die net van jou gegeten heeft slokt je laatste cel er niet achteraan
    if (klein.isPlayer && groot.multi && groot.moe > 0) return;
    klein.engulfProgress = (klein.engulfProgress || 0) + dt;
    klein._engulfHit = true;
    if (klein.engulfProgress > 1.6) {
      klein.dader = groot.isPlayer ? 'player' : groot.species;
      klein.takeDamage(9999, 'opgeslokt');
      if (groot.isPlayer) {
        this.spelerEngulfs++;
        this.spelerProoien.push({ species: klein.species, build: { ...klein.build } });
      }
      // prooi wordt niet meteen voedsel: ze komt in de maag en wordt langzaam verteerd
      const buit = klein.stats.hexCount;
      groot.digesting.push({
        glucose: buit * CONSTANTS.PREY_GLUCOSE_PER_HEX,
        ammonia: buit * CONSTANTS.PREY_BUILDING_PER_HEX, phosphates: buit * CONSTANTS.PREY_BUILDING_PER_HEX,
        toughness: klein.stats.mem.fysiek, // celwanden (cellulose/chitin/silica) verteren trager
      });
    }
  }

  // Heel inslikken kan alleen bij een losse cel (of een lichaam dat nog maar één cel is).
  kanSlokken(groot, klein) {
    if (klein.multi && klein.grown >= 2) return false;
    return groot.stats.mem.fysiek <= 1.05 && groot.stats.hexCount >= klein.stats.hexCount * CONSTANTS.ENGULF_SIZE_RATIO;
  }

  // Een cel van een lichaam afbijten.
  kanHappen(a, b) {
    if (!b.multi || b.grown < 2 || a.stats.mem.fysiek > 1.05) return false;
    let minHex = Infinity;
    for (let i = 0; i < b.levend.length; i++) if (b.levend[i]) minHex = Math.min(minHex, b.celHexen(i));
    return a.stats.hexCount >= minHex * CONSTANTS.ENGULF_SIZE_RATIO;
  }

  // Kan a deze b kwaad doen? Daar vlucht b voor.
  bedreigt(a, b) {
    if (this.kanSlokken(a, b)) return !a.multi || a.isPlayer || a.gedrag.agressie > 0.35;
    if (this.kanHappen(a, b) && (a.isPlayer || a.gedrag.agressie > 0.35)) return true;
    if (a.stats.pili > 0 && a.stats.hexCount >= (b.multi ? b.stats.hexPerCel : b.stats.hexCount) * 0.8) return true;
    return !a.isPlayer && this.heeftGif(a) && a.gedrag.agressie > 0.5;
  }

  // Kan a deze b aan? Daar jaagt a op.
  kanAan(a, b) {
    if (this.kanSlokken(a, b) || this.kanHappen(a, b)) return true;
    // een stekel: op een losse cel van ongeveer zijn maat, of op de cellen van een lichaam (knabbelen aan de rand)
    const maat = b.multi ? b.stats.hexPerCel <= a.stats.hexCount * 2 : b.stats.hexCount <= a.stats.hexCount * 1.3;
    if (a.stats.pili > 0 && maat && !(b.stats.pili > a.stats.pili)) return true;
    return this.heeftGif(a) && (a.comp.toxin || 0) >= CONSTANTS.TOXIN_RELEASE_COST && (b.multi ? b.stats.hexPerCel : b.stats.hexCount) <= a.stats.hexCount * 2;
  }

  // Mag deze cel nu achter de speler aan? Jagers jagen op alles, maar niet met z'n allen op jou:
  // hooguit een paar tegelijk (per moeilijkheid), niet in de eerste seconden van een leven, en
  // wie je een tijd heeft opgejaagd zonder je te krijgen geeft het even op.
  magOpSpeler(cell) {
    if (this.t < 8) return false;
    if (cell.moe > 0) return false;
    if (cell.opSpeler) return true;
    let n = 0;
    for (const c of this.cells) if (c.opSpeler && !c.dood) n++;
    return n < (this.diff.jagers || 2);
  }

  // Het gedrag van een soort is een eigenschap die mee-evolueert (autoevo.js):
  //   agressie   — gaat hij achter andere cellen aan, en van hoe ver?
  //   angst      — van hoe ver vlucht hij voor wat hem kan doden?
  //   activiteit — zwerft hij rond of drijft hij en spaart hij energie?
  aiSteer(cell, dt) {
    cell.wanderT += dt;
    const g = cell.gedrag;
    let tx = 0, ty = 0, bezig = false;
    if (cell.moe > 0) cell.moe -= dt;
    if (cell.kauwt > 0) cell.kauwt -= dt;
    let jaagtOpSpeler = false;

    // 1 · gevaar: weg van de dichtstbijzijnde cel die hem kan doden
    const vluchtR = 110 + 170 * g.angst;
    let gevaar = null, gd = vluchtR;
    for (const ander of this.cells) {
      if (ander === cell || ander.dood || ander.species === cell.species) continue;
      const d = dist(cell.x, cell.y, ander.x, ander.y) - ander.stats.radius;
      if (d < gd && this.bedreigt(ander, cell)) { gd = d; gevaar = ander; }
    }
    // een lichaam dat drijft (een mat) kan niet vluchten: het blijft liggen en wordt afgegraasd
    if (gevaar && g.angst >= g.agressie * 0.6 && !(cell.multi && g.activiteit < 0.25)) {
      tx = cell.x - gevaar.x; ty = cell.y - gevaar.y; bezig = true;
    }

    // 1b · net een hap genomen: wegzwemmen van het lichaam waar hij uit beet
    if (!bezig && cell.kauwt > 0 && cell.kauwVan) {
      tx = cell.x - cell.kauwVan.x; ty = cell.y - cell.kauwVan.y; bezig = true;
    }

    // 2 · jacht: naar de dichtstbijzijnde cel die hij aankan. Een lichaam merkt prooi van verder op.
    if (!bezig && g.agressie > 0.35) {
      const bereik = 240 + 330 * g.agressie + (cell.multi ? cell.stats.radius * 2.5 : 0);
      let doel = null, beste = bereik;
      for (const ander of this.cells) {
        if (ander === cell || ander.dood || ander.species === cell.species) continue;
        if (ander.isPlayer && !this.magOpSpeler(cell)) continue;
        const d = dist(cell.x, cell.y, ander.x, ander.y);
        if (d < beste && this.kanAan(cell, ander)) { beste = d; doel = ander; }
      }
      if (doel) {
        tx = doel.x - cell.x; ty = doel.y - cell.y; bezig = true;
        if (doel.isPlayer) {
          jaagtOpSpeler = true;
          cell.jaagT = (cell.jaagT || 0) + dt;
          if (cell.jaagT > 7) { cell.moe = 10; cell.jaagT = 0; } // opgejaagd en niet gekregen: even genoeg
        }
      }
    }
    cell.opSpeler = jaagtOpSpeler;
    if (!jaagtOpSpeler && cell.jaagT > 0) cell.jaagT = Math.max(0, cell.jaagT - dt * 0.5);

    // 2b · Een lichaam dat jaagt ruikt andere lichamen van ver en trekt erheen (nog geen jacht: die
    // begint pas dichtbij). Suikerwolken voeden hem niet. Is hij moe of net gevoed, dan laat hij jou
    // links liggen.
    if (!bezig && cell.multi && g.agressie > 0.5) {
      let spoor = null, sd = 1e9;
      for (const ander of this.cells) {
        if (ander === cell || ander.dood || ander.species === cell.species || !this.kanHappen(cell, ander)) continue;
        if (ander.isPlayer && (cell.moe > 0 || this.t < 8)) continue;
        const d = dist(cell.x, cell.y, ander.x, ander.y);
        if (d < sd) { sd = d; spoor = ander; }
      }
      if (spoor) { tx = spoor.x - cell.x; ty = spoor.y - cell.y; bezig = true; }
    }

    // 3 · honger: naar voedsel dat hij kan gebruiken
    if (!bezig && cell.comp.glucose < cell.stats.storage * (0.25 + 0.3 * g.activiteit)) {
      const eetIjzer = !!cell.build.rusticyanin;
      let doel = null, beste = 500 + 400 * g.activiteit;
      for (const c of this.clouds) {
        if (c.comp !== 'glucose' && !(eetIjzer && c.comp === 'iron')) continue;
        const d = dist(cell.x, cell.y, c.x, c.y);
        if (d < beste) { beste = d; doel = c; }
      }
      if (doel) { tx = doel.x - cell.x; ty = doel.y - cell.y; bezig = true; }
    }

    // 4 · niets te doen: zwerven, of drijven als de soort daar de aard naar heeft
    if (!bezig) {
      const zin = 0.5 + 0.5 * Math.sin(cell.wanderT * 0.23 + cell.seed * 40);
      if (zin < g.activiteit * 1.25) {
        tx = Math.cos(cell.wanderT * 0.35 + cell.seed * 9);
        ty = Math.sin(cell.wanderT * 0.28 + cell.seed * 7);
      }
    }

    cell.steer(tx, ty, dt);

    // gif uitstoten naar een vijand in de buurt
    if (this.heeftGif(cell) && cell.toxinCooldown <= 0 && (cell.comp.toxin || 0) >= CONSTANTS.TOXIN_RELEASE_COST) {
      for (const ander of this.cells) {
        if (ander === cell || ander.dood || ander.species === cell.species) continue;
        if (dist(cell.x, cell.y, ander.x, ander.y) < 175) {
          // een jager spuit op wat hij aankan; de rest alleen op wat hem bedreigt
          const jaagt = g.agressie > 0.4 && this.kanAan(cell, ander) && !(ander.isPlayer && !this.magOpSpeler(cell));
          if (!jaagt && !this.bedreigt(ander, cell)) continue;
          // richten op het doel en uitstoten
          cell.angle = Math.atan2(ander.y - cell.y, ander.x - cell.x);
          this.releaseToxin(cell);
          break;
        }
      }
    }
  }

  // ——— weergave (alles in css-px; transform staat al klaar) ———
  draw(ctx, cam, w, h) {
    const t = this.t;

    // verre sneeuwlaag: beweegt nauwelijks mee → de wereld voelt diep
    this.tekenSneeuw(ctx, this.snowVer, 0.3, 0.10, cam, w, h, t);

    // wolken: gebakken sprites, additief gestempeld
    ctx.globalCompositeOperation = 'lighter';
    for (const c of this.clouds) {
      const sx = c.x - cam.x + w / 2, sy = c.y - cam.y + h / 2;
      const vol = Math.min(1, c.amount / (c.comp === 'glucose' ? CONSTANTS.GLUCOSE_CLOUD_SCALE : 1));
      const s = c.r * (0.45 + 0.55 * vol) * (1 + 0.05 * wobble(c.seed, t));
      if (sx < -s || sy < -s || sx > w + s || sy > h + s) continue;
      const spr = cloudSprites(COMPOUNDS[c.comp].kleur)[c.variant];
      ctx.globalAlpha = Math.min(1, 0.4 + vol * 0.6);
      ctx.drawImage(spr, sx - s, sy - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // ijzerbrokken: vaste, gekartelde klompen
    for (const k of this.chunks) {
      const sx = k.x - cam.x + w / 2, sy = k.y - cam.y + h / 2;
      if (sx < -50 || sy < -50 || sx > w + 50 || sy > h + 50) continue;
      const n = k.vorm.length;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const a = TAU * i / n;
        const rr = k.r * k.vorm[i];
        const x = sx + Math.cos(a) * rr, y = sy + Math.sin(a) * rr;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
      const g = ctx.createRadialGradient(sx - k.r * 0.3, sy - k.r * 0.3, k.r * 0.2, sx, sy, k.r);
      g.addColorStop(0, '#c98a52');
      g.addColorStop(1, '#5e3b22');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = hexAlpha('#ff9d5c', 0.6);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // glinsterende ijzeraders
      ctx.strokeStyle = hexAlpha('#ffd0a0', 0.5);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx - k.r * 0.4, sy); ctx.lineTo(sx + k.r * 0.3, sy - k.r * 0.3);
      ctx.stroke();
    }

    // cellen (speler als laatste, bovenop)
    ctx.save();
    ctx.translate(w / 2 - cam.x, h / 2 - cam.y);
    for (const cell of this.cells) {
      if (cell.dood || cell.isPlayer) continue;
      const sx = cell.x - cam.x + w / 2, sy = cell.y - cam.y + h / 2;
      const rand = 200 + (cell.multi ? cell.stats.radius : 0); // een lang lichaam steekt verder uit dan één cel
      if (sx < -rand || sy < -rand || sx > w + rand || sy > h + rand) continue;
      cell.draw(ctx, t);
    }
    if (!this.player.dood) this.player.draw(ctx, t);
    ctx.restore();

    // gifwolken: groenige nevel over alles heen
    for (const p of this.toxins) {
      const sx = p.x - cam.x + w / 2, sy = p.y - cam.y + h / 2;
      if (sx < -p.r || sy < -p.r || sx > w + p.r || sy > h + p.r) continue;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, p.r);
      g.addColorStop(0, hexAlpha(COMPOUNDS.toxin.kleur, 0.30 * p.strength));
      g.addColorStop(0.7, hexAlpha(COMPOUNDS.toxin.kleur, 0.12 * p.strength));
      g.addColorStop(1, hexAlpha(COMPOUNDS.toxin.kleur, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy, p.r, 0, TAU); ctx.fill();
    }

    // nabije sneeuwlaag: schiet langs je heen → jij voelt snel
    this.tekenSneeuw(ctx, this.snowDichtbij, 1.25, 0.22, cam, w, h, t);
  }

  // Dichtstbijzijnde wolk van een stof (of null)
  naaste(comp, max = 1700) {
    const p = this.player;
    let beste = null, bd = max;
    for (const c of this.clouds) {
      if (c.comp !== comp || c.amount < 0.15) continue;
      const d = dist(p.x, p.y, c.x, c.y);
      if (d < bd) { bd = d; beste = c; }
    }
    if (comp === 'iron') {
      for (const k of this.chunks) {
        const d = dist(p.x, p.y, k.x, k.y);
        if (d < bd) { bd = d; beste = k; }
      }
    }
    return beste ? { x: beste.x, y: beste.y, d: bd } : null;
  }

  // Reukzin: pijltjes rond de speler naar de dichtstbijzijnde wolk per stof.
  // `stoffen` komt van main.js: alles met een chemoreceptor, alleen glucose bij honger.
  tekenReuk(ctx, cam, w, h, stoffen) {
    const p = this.player;
    const px = p.x - cam.x + w / 2, py = p.y - cam.y + h / 2;
    const ring = p.stats.radius + 30;
    for (const comp of stoffen) {
      const n = this.naaste(comp);
      if (!n || n.d < p.stats.radius + 70) continue; // je zit er al bijna in
      const a = Math.atan2(n.y - p.y, n.x - p.x);
      const sterkte = clamp(1.15 - n.d / 1700, 0.3, 1);
      const x = px + Math.cos(a) * ring, y = py + Math.sin(a) * ring;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.fillStyle = hexAlpha(COMPOUNDS[comp].kleur, 0.35 + 0.55 * sterkte);
      ctx.beginPath();
      ctx.moveTo(11, 0); ctx.lineTo(-5, -6.5); ctx.lineTo(-1.5, 0); ctx.lineTo(-5, 6.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Wat is er vlakbij de speler? Voor de uitleg die op gebeurtenissen reageert.
  omgeving() {
    const p = this.player;
    const uit = { prooi: false, jager: false, groter: false, ijzer: false, lijf: false, hap: false };
    for (const c of this.cells) {
      if (c === p || c.dood) continue;
      const d = dist(p.x, p.y, c.x, c.y);
      if (d > (c.multi ? 520 : 320)) continue;
      if (this.kanSlokken(p, c)) uit.prooi = true;
      if (c.gedrag.agressie > 0.35 && (c.stats.pili > 0 || this.heeftGif(c) || this.kanHappen(c, p))) uit.jager = true;
      if (this.kanSlokken(c, p) && (!c.multi || c.gedrag.agressie > 0.35)) uit.groter = true;
      if (c.multi && c.grown >= 2 && d < 520) uit.lijf = true;
      if (this.kanHappen(p, c)) uit.hap = true;
    }
    for (const k of this.chunks) if (dist(p.x, p.y, k.x, k.y) < 380) uit.ijzer = true;
    return uit;
  }

  tekenSneeuw(ctx, laag, factor, alpha, cam, w, h, t) {
    ctx.fillStyle = `rgba(220,240,245,${alpha})`;
    ctx.beginPath();
    const limiet = Math.ceil(laag.length * snowFactor()); // minder deeltjes op lage kwaliteit
    for (let i = 0; i < limiet; i++) {
      const s = laag[i];
      const sx = (((s.x - cam.x * factor) % SNOW_TILE) + SNOW_TILE) % SNOW_TILE;
      const sy = (((s.y - cam.y * factor + t * s.v) % SNOW_TILE) + SNOW_TILE) % SNOW_TILE;
      if (sx > w || sy > h) continue;
      ctx.moveTo(sx + s.r, sy);
      ctx.arc(sx, sy, s.r, 0, TAU);
    }
    ctx.fill();
  }
}

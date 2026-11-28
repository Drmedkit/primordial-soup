// PRIMORDIAL SOUP — streaming wereld: een oneindige zee rond de speler
// Alles leeft in een "bubbel" rond de speler: nieuwe wolken en cellen
// verschijnen in de ring vóór je (net buiten beeld), wat achterblijft
// wordt opgeruimd. Dichtheid is per scherm, niet per wereld.

import { COMPOUNDS, CONSTANTS, DIFFICULTY, STARTER_DIFFICULTY } from './data.js';
import { rivalen } from './autoevo.js';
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
      const dichtbij = sp.st.gedrag.agressie > 0.35 ? 850 : 420;
      for (let i = 0; i < n; i++) this.spawnAI(sp, rand(dichtbij, LIVE_R * 0.95));
    }
    // ijzerbrokken in ijzerrijke patches (vooral bron/diepzee — voedsel in het donker)
    this.chunkDoel = Math.round((patch.clouds.iron || 0) * 9);
    for (let i = 0; i < this.chunkDoel; i++) this.spawnChunk(true);
  }

  spawnChunk(overal = false) {
    const p = this.player;
    const a = rand(0, TAU);
    const d = overal ? Math.sqrt(rand(0, 1)) * LIVE_R : rand(SPAWN_MIN, LIVE_R);
    this.chunks.push({
      x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d,
      amount: CONSTANTS.CHUNK_AMOUNT * rand(0.7, 1.2),
      r: rand(22, 34), seed: Math.random() * 10,
      // gekartelde vaste vorm (één keer bepaald)
      vorm: Array.from({ length: 9 }, () => 0.7 + Math.random() * 0.5),
    });
  }

  // Hoeveel cellen van deze soort zwemmen er rond? Naar populatie, met een plafond voor het geheel.
  doelAantal(sp) {
    const wil = s => clamp(Math.round(((s.st.populaties[this.patchId] || 0) / 30) * this.diff.predators), 0, 9);
    let totaal = 0;
    for (const s of rivalen(this.speciesState)) totaal += wil(s);
    const n = wil(sp);
    return totaal > MAX_AI ? Math.max(n > 0 ? 1 : 0, Math.round(n * MAX_AI / totaal)) : n;
  }

  spawnCloud(comp, overal = false) {
    const p = this.player;
    for (let poging = 0; poging < 8; poging++) {
      const a = rand(0, TAU);
      const d = overal ? Math.sqrt(rand(0, 1)) * LIVE_R : rand(SPAWN_MIN, LIVE_R);
      const x = p.x + Math.cos(a) * d;
      const y = p.y + Math.sin(a) * d;
      const teDicht = this.clouds.some(c =>
        dist(c.x, c.y, x, y) < (c.comp === comp ? CLOUD_MIN_DIST : 130));
      if (teDicht) continue;
      this.clouds.push({
        comp, x, y,
        amount: rand(this.diff.cloudMin, this.diff.cloudMax) * (comp === 'glucose' ? CONSTANTS.GLUCOSE_CLOUD_SCALE : 1),
        r: rand(85, 150),
        seed: Math.random() * 10,
        variant: (Math.random() * 4) | 0,
      });
      return;
    }
  }

  spawnAI(sp, afstand = null) {
    const st = sp.st;
    const a = rand(0, TAU);
    const d = afstand ?? rand(SPAWN_MIN, LIVE_R * 0.95);
    const cell = new Cell(st.build, st.membraan,
      this.player.x + Math.cos(a) * d, this.player.y + Math.sin(a) * d, {
        species: sp.id, kleur: st.kleur, gedrag: st.gedrag, patch: this.patch, tolerance: st.tolerance,
        colonySize: 1 + Math.min(3, st.build.bindingAgent || 0),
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
    this.clouds = this.clouds.filter(c => c.amount > 0.05 && dist(c.x, c.y, p.x, p.y) < DESPAWN_R);

    // bijvullen in de ring buiten beeld
    this.topupTimer += dt;
    if (this.topupTimer > 0.6) {
      this.topupTimer = 0;
      for (const [comp, rijkdom] of Object.entries(this.patch.clouds)) {
        const doel = Math.round(rijkdom * this.diff.cloudDensity);
        const nu = this.clouds.filter(c => c.comp === comp).length;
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
            a.amount = Math.min(tot, a.comp === 'glucose' ? 3.2 * CONSTANTS.GLUCOSE_CLOUD_SCALE : 3.2);
            a.r = Math.min(Math.sqrt(a.r * a.r + b.r * b.r), 200);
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
          // meer cellen = meer membraan om mee op te nemen
          const oppervlak = 1 + 0.4 * ((cell.multi ? cell.grown : cell.colonySize) - 1);
          const rate = this.diff.absorb * cell.stats.absorptie * oppervlak * dt;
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
          k.r = Math.max(8, 34 * (k.amount / CONSTANTS.CHUNK_AMOUNT)); // krimpt terwijl je mijnt
          cell.comp.iron = (cell.comp.iron || 0) + echt;
          if (cell.isPlayer && echt > 0.001) { this.absorbPulse = Math.min(1, this.absorbPulse + echt); this.spelerOpname += echt; this.spelerIjzer += echt; }
        }
      }
    }

    // ijzerbrokken: lege opruimen, ver weg opruimen, bijvullen in de ring
    this.chunks = this.chunks.filter(k => k.amount > 0.05 && dist(k.x, k.y, p.x, p.y) < DESPAWN_R);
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
        if (dist(cell.x, cell.y, p.x, p.y) > p.r + cell.stats.radius * 0.5) continue;
        const dmg = CONSTANTS.TOXIN_DAMAGE * p.strength * dt / (cell.stats.mem.toxine || 1);
        cell.dader = p.owner;
        cell.takeDamage(dmg, 'toxine');
      }
    }
    this.toxins = this.toxins.filter(p => p.strength > 0.04 && dist(p.x, p.y, this.player.x, this.player.y) < DESPAWN_R);
    if (this.toxins.length > 40) this.toxins.splice(0, this.toxins.length - 40); // veiligheidscap

    // botsingen: pilusschade en opslokken
    const levend = this.cells.filter(c => !c.dood);
    for (let i = 0; i < levend.length; i++) {
      for (let j = i + 1; j < levend.length; j++) {
        const a = levend[i], b = levend[j];
        if (a.species && a.species === b.species) continue;
        const dd = dist(a.x, a.y, b.x, b.y);
        const overlap = a.stats.radius + b.stats.radius - dd;
        if (overlap > 0) {
          const nx = (b.x - a.x) / (dd || 1), ny = (b.y - a.y) / (dd || 1);
          a.x -= nx * overlap * 0.3; a.y -= ny * overlap * 0.3;
          b.x += nx * overlap * 0.3; b.y += ny * overlap * 0.3;
          if (a.stats.pili > 0) { b.dader = a.isPlayer ? 'player' : a.species; b.takeDamage(11 * a.stats.pili * dt, 'pilus'); }
          if (b.stats.pili > 0) { a.dader = b.isPlayer ? 'player' : b.species; a.takeDamage(11 * b.stats.pili * dt, 'pilus'); }
          this.tryEngulf(a, b, dt);
          this.tryEngulf(b, a, dt);
        }
      }
    }

    // dode cellen worden voedselwolken
    for (const cell of this.cells) {
      if (cell.dood && !cell.opgeruimd && !cell.isPlayer) {
        cell.opgeruimd = true;
        // gedood door een andere cel (niet verhongerd): dat gaat van de populatie af
        if (cell.species && cell.dader && cell.doodsoorzaak !== 'honger') {
          const z = this.zeeDoden[cell.species] || (this.zeeDoden[cell.species] = { speler: 0, ander: 0 });
          if (cell.dader === 'player') { z.speler++; this.spelerDoden++; } else z.ander++;
        }
        const basis = { x: cell.x, y: cell.y, seed: Math.random() * 10 };
        this.clouds.push({ comp: 'glucose', ...basis, amount: 0.8, r: 70, variant: (Math.random() * 4) | 0 });
        this.clouds.push({ comp: 'ammonia', ...basis, x: cell.x + 26, amount: 0.6, r: 60, variant: (Math.random() * 4) | 0 });
        this.clouds.push({ comp: 'phosphates', ...basis, x: cell.x - 26, amount: 0.6, r: 60, variant: (Math.random() * 4) | 0 });
      }
    }

    // opruimen: dood en opgeruimd, of te ver achtergebleven
    this.cells = this.cells.filter(c =>
      c.isPlayer || (!(c.dood && c.opgeruimd) && dist(c.x, c.y, p.x, p.y) < DESPAWN_R));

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

  tryEngulf(groot, klein, dt) {
    if (groot.stats.hexCount < klein.stats.hexCount * CONSTANTS.ENGULF_SIZE_RATIO) return;
    if (groot.stats.mem.fysiek > 1.05) return; // celwanden kunnen niet opslokken
    if (groot.isPlayer && !groot.engulfing) return; // speler moet actief opslokken (AI blijft automatisch)
    klein.engulfProgress = (klein.engulfProgress || 0) + dt;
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

  kanSlokken(groot, klein) {
    return groot.stats.mem.fysiek <= 1.05 && groot.stats.hexCount >= klein.stats.hexCount * CONSTANTS.ENGULF_SIZE_RATIO;
  }

  // Kan a deze b kwaad doen? Daar vlucht b voor.
  bedreigt(a, b) {
    if (this.kanSlokken(a, b)) return true;
    if (a.stats.pili > 0 && a.stats.hexCount >= b.stats.hexCount * 0.8) return true;
    return !a.isPlayer && this.heeftGif(a) && a.gedrag.agressie > 0.5;
  }

  // Kan a deze b aan? Daar jaagt a op.
  kanAan(a, b) {
    if (this.kanSlokken(a, b)) return true;
    if (a.stats.pili > 0 && b.stats.hexCount <= a.stats.hexCount * 1.3 && !(b.stats.pili > a.stats.pili)) return true;
    return this.heeftGif(a) && (a.comp.toxin || 0) >= CONSTANTS.TOXIN_RELEASE_COST && b.stats.hexCount <= a.stats.hexCount * 2;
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
    let jaagtOpSpeler = false;

    // 1 · gevaar: weg van de dichtstbijzijnde cel die hem kan doden
    const vluchtR = 110 + 170 * g.angst;
    let gevaar = null, gd = vluchtR;
    for (const ander of this.cells) {
      if (ander === cell || ander.dood || ander.species === cell.species) continue;
      const d = dist(cell.x, cell.y, ander.x, ander.y) - ander.stats.radius;
      if (d < gd && this.bedreigt(ander, cell)) { gd = d; gevaar = ander; }
    }
    if (gevaar && g.angst >= g.agressie * 0.6) {
      tx = cell.x - gevaar.x; ty = cell.y - gevaar.y; bezig = true;
    }

    // 2 · jacht: naar de dichtstbijzijnde cel die hij aankan
    if (!bezig && g.agressie > 0.35) {
      const bereik = 240 + 330 * g.agressie;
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
      if (sx < -200 || sy < -200 || sx > w + 200 || sy > h + 200) continue;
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
    const uit = { prooi: false, jager: false, groter: false, ijzer: false };
    for (const c of this.cells) {
      if (c === p || c.dood) continue;
      const d = dist(p.x, p.y, c.x, c.y);
      if (d > 320) continue;
      if (p.stats.hexCount >= c.stats.hexCount * CONSTANTS.ENGULF_SIZE_RATIO && p.stats.mem.fysiek <= 1.05) uit.prooi = true;
      if (c.gedrag.agressie > 0.35 && (c.stats.pili > 0 || this.heeftGif(c))) uit.jager = true;
      if (c.stats.hexCount >= p.stats.hexCount * CONSTANTS.ENGULF_SIZE_RATIO && c.stats.mem.fysiek <= 1.05) uit.groter = true;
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

// PRIMORDIAL SOUP — vereenvoudigde auto-evo: populatiemodel per patch + mutaties
// Geïnspireerd op Thrive's Miche-algoritme (doc/auto_evo.md): soorten scoren
// per energiebron in een patch; de best passende soorten groeien.
//
// Drie dingen maken er echte selectie van:
//   · rivalen proberen elke generatie een paar mutaties (erbij, eraf, wisselen)
//     en houden alleen wat hen in hun eigen zee beter laat passen;
//   · de spelersoort doet in hetzelfde model mee: je ontwerp bepaalt hoeveel
//     van een patch je kunt vasthouden, je zwemwerk hoe snel je daar komt;
//   · de zee zelf verandert (planeet.js), dus "best passend" schuift mee.

import { PATCHES, RIVAL_SPECIES, ORGANELLES, PROCESSES, SYLLABLES, CONSTANTS } from './data.js';
import { patchNu } from './planeet.js';
import { clamp, pick } from './util.js';

const STARTER_PATCH = 'getijdenpoel';
const MAX_RIVAAL_HEXEN = 22;

export function initSpeciesState() {
  const state = {};
  for (const sp of RIVAL_SPECIES) {
    const populaties = {};
    for (const pid of Object.keys(PATCHES)) populaties[pid] = 0;
    state[sp.id] = { naam: sp.naam, kleur: sp.kleur, build: { ...sp.build }, membraan: sp.membraan, populaties, generatie: 0 };
  }
  // beginverdeling: elke soort begint in zijn niche
  state.glucivorus.populaties.getijdenpoel = 140;
  state.glucivorus.populaties.kustwater = 110;
  state.fotofiel.populaties.kustwater = 130;
  state.fotofiel.populaties.getijdenpoel = 90;
  state.sulfurix.populaties.bron = 160;
  state.sulfurix.populaties.diepzee = 60;
  state.ferrugo.populaties.bron = 110;
  state.ferrugo.populaties.diepzee = 90;
  state.predax.populaties.schemerzone = 120;
  state.predax.populaties.kustwater = 60;

  // de spelersoort doet als per-patch-soort mee in dezelfde competitie
  const pPop = {};
  for (const pid of Object.keys(PATCHES)) pPop[pid] = 0;
  pPop[STARTER_PATCH] = 100;
  state.player = {
    isPlayer: true, naam: 'Your species', kleur: '#45ffc7',
    build: { cytoplasm: 3 }, membraan: 'single', populaties: pPop, generatie: 0,
  };
  return state;
}

// Oude saves kennen nog geen naam/kleur per rivaal.
export function herstelSpecies(state) {
  for (const sp of RIVAL_SPECIES) {
    const st = state[sp.id];
    if (!st) continue;
    if (!st.naam) st.naam = sp.naam;
    if (!st.kleur) st.kleur = sp.kleur;
  }
  return state;
}

// draagkracht (carrying capacity) van een patch — gedeeld door groei en competitie
function draagkrachtVan(patch) {
  return 420 * (0.5 + (patch.clouds.glucose || 0) * 0.3 + (patch.clouds.ammonia || 0) * 0.2);
}

function hexenVan(build) {
  let hexes = 0;
  for (const [orgId, count] of Object.entries(build)) hexes += (ORGANELLES[orgId]?.hexes.length || 1) * count;
  return hexes;
}

// Fitness van een bouwplan in een patch: welke energiebronnen benut het?
export function fitness(build, patch) {
  let score = 4; // basisscore: glucosewolken grazen
  score += (patch.clouds.glucose || 0) * 5;
  for (const [orgId, count] of Object.entries(build)) {
    const org = ORGANELLES[orgId];
    if (!org || !count) continue;
    for (const procId of Object.keys(org.processes)) {
      const proc = PROCESSES[procId];
      let bron = 1;
      for (const [c, amount] of Object.entries(proc.in)) {
        if (c === 'sunlight') bron *= patch.ambient.sunlight;
        if (c === 'hydrogensulfide') bron *= clamp(patch.ambient.hydrogensulfide / amount, 0, 1);
        if (c === 'oxygen') bron *= patch.ambient.oxygen;
        if (c === 'iron') bron *= clamp((patch.clouds.iron || 0) * 2.2, 0, 1);
      }
      score += (proc.out.atp || 0) * 0.12 * bron * count + (proc.out.glucose || 0) * 28 * bron * count;
    }
  }
  // jagers profiteren van drukte, betalen voor uitrusting
  if (build.pilus) score += 2; // één stekel helpt; een cel vol stekels levert niets extra op
  if (build.flagellum) score += 1.5 * build.flagellum;
  // onderhoud: elke hex kost
  score -= hexenVan(build) * 0.55;
  return Math.max(0.5, score);
}

// Welk deel van een patch kan de spelersoort met dit ontwerp vasthouden?
function spelerAandeel(state, patchId, patch) {
  let totaal = 0;
  for (const sp of RIVAL_SPECIES) if (state[sp.id].populaties[patchId] > 0) totaal += fitness(state[sp.id].build, patch);
  const eigen = fitness(state.player.build, patch);
  return clamp(eigen / (totaal + eigen) * 1.7, 0.2, 0.9);
}

// Spelerpopulatie laten groeien op basis van efficiëntie (0–2) na een geslaagde deling.
// Het plafond hangt af van hoe goed je ontwerp bij deze zee past.
export function applyPlayerGrowth(state, patchId, eff, redenen, planeet) {
  const p = state.player;
  const patch = patchNu(patchId, planeet);
  const before = p.populaties[patchId];
  const cap = draagkrachtVan(patch) * spelerAandeel(state, patchId, patch);
  const groei = 0.8 + 0.6 * eff;                 // eff 2 → ×2,0 · eff 1 → ×1,4 · eff 0 → ×0,8
  let after = Math.round(before * groei + eff * 12);
  const begrensd = after > cap;
  after = clamp(after, 0, Math.max(8, Math.round(cap)));
  p.populaties[patchId] = after;
  return { before, after, eff, begrensd, cap: Math.round(cap), redenen };
}

// Speler sterft: in deze patch −20, daarna nog twee derde over (Thrive's waarden).
// Bepaalt waar je heen "springt".
export function applyPlayerDeath(state, patchId) {
  const p = state.player;
  const before = p.populaties[patchId];
  let after = Math.max(0, Math.round((before - CONSTANTS.DEATH_POP_LOSS) * CONSTANTS.DEATH_POP_FACTOR));
  if (after < 8) after = 0; // te weinig om een populatie te zijn
  p.populaties[patchId] = after;
  const patchExtinct = after <= 0;
  // sprongpatch: deze patch als die nog leeft, anders de patch met de meeste resterende cellen
  let jumpPatch = after > 0 ? patchId : null;
  let beste = 0;
  for (const [pid, pop] of Object.entries(p.populaties)) {
    if (pop > beste) { beste = pop; if (after <= 0) jumpPatch = pid; }
  }
  const totaalOver = Object.values(p.populaties).reduce((s, v) => s + v, 0);
  return { before, after, patchExtinct, jumpPatch, allExtinct: totaalOver <= 0 };
}

// Op het nippertje: een handvol cellen overleefde. Het spel gaat door, de soort begint klein.
export function redSoort(state, patchId) {
  state.player.populaties[patchId] = CONSTANTS.RESCUE_POPULATION;
}

// Verhuizen: een deel van je soort trekt mee naar de nieuwe patch.
export function migreerSpeler(state, van, naar) {
  const p = state.player;
  if (van === naar) return 0;
  const mee = Math.max(Math.min(p.populaties[van], 20), Math.round(p.populaties[van] * 0.35));
  p.populaties[van] -= mee;
  p.populaties[naar] = (p.populaties[naar] || 0) + mee;
  return mee;
}

// Trendbasis vastleggen aan het begin van een generatie, vóór groei/tick, zodat
// het ecosysteem-overzicht ↑↓ kan tonen t.o.v. de vorige generatie.
export function snapshotPopulaties(state) {
  for (const id of Object.keys(state)) state[id]._vorige = { ...state[id].populaties };
}

// ── mutaties met selectie ──
const PROKARYOOT = ['cytoplasm', 'flagellum', 'metabolosome', 'chromatophore', 'chemoSynthesizingProteins', 'rusticyanin', 'pilus', 'toxisome'];
const EUKARYOOT = ['mitochondrion', 'chloroplast', 'chemoplast', 'vacuole', 'bindingAgent'];

function kandidaat(build, generatie) {
  const b = { ...build };
  const aanwezig = Object.keys(b).filter(id => b[id] > 0);
  const worp = Math.random();
  const erbij = () => {
    let opties = [...PROKARYOOT];
    if (b.nucleus) opties = opties.concat(EUKARYOOT);
    else if (generatie >= 6 && hexenVan(b) >= 5) opties.push('nucleus');
    const id = pick(opties);
    b[id] = (b[id] || 0) + 1;
    if (id === 'nucleus') {
      // de grote sprong komt niet alleen: een kern loont pas mét de partner die hem betaalt
      const partner = b.chromatophore ? 'chloroplast' : b.chemoSynthesizingProteins ? 'chemoplast' : 'mitochondrion';
      b[partner] = (b[partner] || 0) + 1;
    }
    return { type: 'erbij', id };
  };
  const eraf = () => {
    const kan = aanwezig.filter(id => !(id === 'nucleus' && EUKARYOOT.some(e => b[e] > 0)) && !(id === 'cytoplasm' && b.cytoplasm <= 1));
    if (!kan.length) return null;
    const id = pick(kan);
    b[id]--;
    if (!b[id]) delete b[id];
    return { type: 'eraf', id };
  };
  let wat;
  if (worp < 0.55) wat = erbij();
  else if (worp < 0.8) wat = eraf();
  else { const a = eraf(); const e = erbij(); wat = a ? { type: 'wissel', id: e.id, weg: a.id } : e; }
  if (!wat || hexenVan(b) > MAX_RIVAAL_HEXEN || hexenVan(b) < 2) return null;
  return { build: b, wat };
}

// Hoe goed past een bouwplan bij de zeeën waar deze soort nu leeft?
function passend(build, st, planeet) {
  let som = 0, pop = 0;
  for (const [pid, n] of Object.entries(st.populaties)) {
    if (n <= 0) continue;
    som += fitness(build, patchNu(pid, planeet)) * n;
    pop += n;
  }
  return pop > 0 ? som / pop : 0;
}

function muteer(state, sp, planeet, rapport) {
  const st = state[sp.id];
  const nu = passend(st.build, st, planeet);
  let beste = null, besteScore = nu * 1.01;
  for (let i = 0; i < 3; i++) {
    const k = kandidaat(st.build, st.generatie);
    if (!k) continue;
    const score = passend(k.build, st, planeet);
    if (score > besteScore) { besteScore = score; beste = k; }
  }
  if (!beste) return;
  st.build = beste.build;
  st.generatie++;
  const n = id => ORGANELLES[id].naam.toLowerCase();
  const tekst = beste.wat.type === 'erbij' ? `gained a ${n(beste.wat.id)}`
    : beste.wat.type === 'eraf' ? `lost a ${n(beste.wat.id)} it no longer needed`
      : `swapped a ${n(beste.wat.weg)} for a ${n(beste.wat.id)}`;
  rapport.mutaties.push(`${st.naam} ${tekst}${beste.wat.id === 'nucleus' && beste.wat.type !== 'eraf' ? ' — it is now a eukaryote, like you can be' : ''}.`);
}

function nieuweNaam() {
  const lg = () => pick(SYLLABLES);
  const n = lg() + lg() + lg();
  return n.charAt(0).toUpperCase() + n.slice(1) + ' ' + lg() + lg() + 'a';
}

// Een uitgestorven soort maakt plaats: een tak splitst zich af van de sterkste soort.
function soortvorming(state, sp, planeet, rapport) {
  const st = state[sp.id];
  let ouder = null, meeste = 0;
  for (const r of RIVAL_SPECIES) {
    if (r.id === sp.id) continue;
    const tot = Object.values(state[r.id].populaties).reduce((s, v) => s + v, 0);
    if (tot > meeste) { meeste = tot; ouder = r; }
  }
  if (!ouder || meeste < 120) return;
  const ost = state[ouder.id];
  let build = { ...ost.build };
  for (let i = 0; i < 4; i++) { const k = kandidaat(build, 8); if (k) build = k.build; }
  // de nieuwe tak begint waar de oudersoort het talrijkst is
  const pid = Object.entries(ost.populaties).sort((a, b) => b[1] - a[1])[0][0];
  const oud = st.naam;
  st.naam = nieuweNaam();
  st.build = build;
  st.membraan = ost.membraan;
  st.generatie = 0;
  st.populaties[pid] = 30;
  rapport.mutaties.push(`A new species, ${st.naam}, split off from ${ost.naam} in ${PATCHES[pid].naam}. It fills the gap ${oud} left behind.`);
}

// Eén generatie doorrekenen. playerInfo: { patchId, build }
export function stepGeneration(state, playerInfo, planeet) {
  const rapport = { mutaties: [], verschuivingen: [], speler: '', wereld: [] };

  for (const pid of Object.keys(PATCHES)) {
    const patch = patchNu(pid, planeet);
    const draagkracht = draagkrachtVan(patch);
    const scores = {};
    let totaal = 0;
    for (const sp of RIVAL_SPECIES) {
      const s = fitness(state[sp.id].build, patch);
      scores[sp.id] = s;
      if (state[sp.id].populaties[pid] > 0) totaal += s;
    }
    // de speler bezet óók draagkracht: dilueert het aandeel van rivalen
    const spelerHier = state.player.populaties[pid] > 0;
    const spelerScore = spelerHier ? fitness(state.player.build, patch) : 0;
    totaal += spelerScore;

    for (const sp of RIVAL_SPECIES) {
      const st = state[sp.id];
      const huidig = st.populaties[pid];
      if (huidig <= 0) {
        // kleine kans op migratie vanuit buurpatch
        const buurPop = patch.buren.some(b => st.populaties[b] > 80);
        if (buurPop && Math.random() < 0.3) {
          st.populaties[pid] = 20;
          rapport.verschuivingen.push(`${st.naam} migrated to ${patch.naam}.`);
        }
        continue;
      }
      const aandeel = totaal > 0 ? scores[sp.id] / totaal : 0;
      const doel = draagkracht * aandeel;
      let nieuw = Math.round(huidig + (doel - huidig) * 0.35 + (Math.random() - 0.5) * 14);
      // predatiedruk van de speler als die hier jaagt
      if (playerInfo && playerInfo.patchId === pid && playerInfo.build.pilus) nieuw -= 12;
      nieuw = clamp(nieuw, 0, 600);
      if (nieuw < 8) {
        nieuw = 0;
        rapport.verschuivingen.push(`${st.naam} went extinct in ${patch.naam}.`);
      }
      const delta = nieuw - huidig;
      if (Math.abs(delta) > 45) {
        rapport.verschuivingen.push(`${st.naam} is ${delta > 0 ? 'booming' : 'shrinking'} in ${patch.naam} (${delta > 0 ? '+' : ''}${delta}).`);
      }
      st.populaties[pid] = nieuw;
    }

    // de spelersoort in patches waar je nú niet zwemt: die drijft mee op hoe goed je ontwerp er past
    if (spelerHier && (!playerInfo || playerInfo.patchId !== pid)) {
      const p = state.player;
      const huidig = p.populaties[pid];
      const doel = draagkracht * (spelerScore / totaal);
      let nieuw = Math.round(huidig + (doel - huidig) * 0.25);
      if (nieuw < 8) {
        nieuw = 0;
        rapport.verschuivingen.push(`Your species died out in ${patch.naam}: this design does not fit there.`);
      }
      p.populaties[pid] = nieuw;
    }
  }

  // mutaties: elke levende soort probeert er een paar, selectie houdt alleen wat past
  for (const sp of RIVAL_SPECIES) {
    const tot = Object.values(state[sp.id].populaties).reduce((s, v) => s + v, 0);
    if (tot <= 0) soortvorming(state, sp, planeet, rapport);
    else if (Math.random() < 0.5) muteer(state, sp, planeet, rapport);
  }

  return rapport;
}

// Een klap van buiten (meteoriet): alles in die patch krijgt een tik.
export function klapOpPatch(state, pid, factor) {
  for (const st of Object.values(state)) {
    if (!st.populaties || st.populaties[pid] <= 0) continue;
    st.populaties[pid] = Math.max(st.isPlayer ? 10 : 0, Math.round(st.populaties[pid] * factor));
  }
}

export function patchPopulaties(state, pid) {
  const lijst = [];
  for (const sp of RIVAL_SPECIES) {
    const st = state[sp.id];
    const pop = st.populaties[pid];
    if (pop > 0) lijst.push({ id: sp.id, naam: st.naam || sp.naam, kleur: st.kleur || sp.kleur, pop, gedrag: sp.gedrag, build: st.build });
  }
  return lijst.sort((a, b) => b.pop - a.pop);
}

// Volledig overzicht voor het ecosysteem-tabblad: elke soort × elke patch,
// met totalen en trend (delta sinds de vorige generatie).
export function ecosysteemData(state) {
  const patchIds = Object.keys(PATCHES);
  const soorten = [
    { id: 'player', isPlayer: true },
    ...RIVAL_SPECIES.map(s => ({ id: s.id, basis: s })),
  ].map(({ id, isPlayer, basis }) => {
    const st = state[id];
    const vorige = st._vorige || st.populaties;
    const cellen = patchIds.map(pid => ({
      pid,
      pop: st.populaties[pid] || 0,
      delta: (st.populaties[pid] || 0) - (vorige[pid] || 0),
    }));
    const totaal = cellen.reduce((s, c) => s + c.pop, 0);
    return {
      id, isPlayer: !!isPlayer,
      naam: st.naam || basis?.naam || id,
      kleur: st.kleur || basis?.kleur || '#9fb8d4',
      build: st.build,
      cellen, totaal,
      dood: totaal <= 0,
    };
  });
  // heerser per patch (meeste cellen)
  const heersers = {};
  for (const pid of patchIds) {
    let beste = null;
    for (const sp of soorten) {
      const c = sp.cellen.find(x => x.pid === pid);
      if (c.pop > 0 && (!beste || c.pop > beste.pop)) beste = { id: sp.id, pop: c.pop };
    }
    heersers[pid] = beste?.id || null;
  }
  soorten.sort((a, b) => b.totaal - a.totaal);
  return { patchIds, soorten, heersers };
}

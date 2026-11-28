// OERSOEP — vereenvoudigde auto-evo: populatiemodel per patch + mutaties
// Geïnspireerd op Thrive's Miche-algoritme (doc/auto_evo.md): soorten scoren
// per energiebron in een patch; de best passende soorten groeien.

import { PATCHES, RIVAL_SPECIES, ORGANELLES, PROCESSES } from './data.js';
import { clamp, pick } from './util.js';

const STARTER_PATCH = 'getijdenpoel';

export function initSpeciesState() {
  const state = {};
  for (const sp of RIVAL_SPECIES) {
    const populaties = {};
    for (const pid of Object.keys(PATCHES)) populaties[pid] = 0;
    state[sp.id] = { build: { ...sp.build }, membraan: sp.membraan, populaties, generatie: 0 };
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

// draagkracht (carrying capacity) van een patch — gedeeld door groei en competitie
function draagkrachtVan(patch) {
  return 420 * (0.5 + (patch.clouds.glucose || 0) * 0.3 + (patch.clouds.ammonia || 0) * 0.2);
}

// Spelerpopulatie laten groeien op basis van efficiëntie (0–2) na een geslaagde deling.
// Geeft het verhaal terug voor het rapport.
export function applyPlayerGrowth(state, patchId, eff, redenen) {
  const p = state.player;
  const patch = PATCHES[patchId];
  const before = p.populaties[patchId];
  const cap = draagkrachtVan(patch) * 0.9;
  const groei = 0.8 + 0.6 * eff;                 // eff 2 → ×2,0 · eff 1 → ×1,4 · eff 0 → ×0,8
  let after = Math.round(before * groei + eff * 12);
  const begrensd = after > cap;
  after = clamp(after, 0, Math.round(cap));
  p.populaties[patchId] = after;
  return { before, after, eff, begrensd, redenen };
}

// Speler sterft: in deze patch −50, daarna gehalveerd. Bepaalt waar je heen "springt".
export function applyPlayerDeath(state, patchId) {
  const p = state.player;
  const before = p.populaties[patchId];
  const after = Math.max(0, Math.round((before - 50) * 0.5));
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

// Fitness van een bouwplan in een patch: welke energiebronnen benut het?
function fitness(build, patch) {
  let score = 4; // basisscore: glucosewolken grazen
  score += (patch.clouds.glucose || 0) * 5;
  for (const [orgId, count] of Object.entries(build)) {
    const org = ORGANELLES[orgId];
    if (!org || !count) continue;
    for (const procId of Object.keys(org.processes)) {
      const proc = PROCESSES[procId];
      let bron = 1;
      for (const c of Object.keys(proc.in)) {
        if (c === 'sunlight') bron *= patch.ambient.sunlight;
        if (c === 'hydrogensulfide') bron *= clamp(patch.ambient.hydrogensulfide * 8, 0, 1);
        if (c === 'oxygen') bron *= patch.ambient.oxygen;
        if (c === 'iron') bron *= clamp((patch.clouds.iron || 0) * 2.2, 0, 1);
      }
      score += (proc.out.atp || 0) * 0.12 * bron * count + (proc.out.glucose || 0) * 28 * bron * count;
    }
  }
  // jagers profiteren van drukte, betalen voor uitrusting
  if (build.pilus) score += 5 * build.pilus;
  if (build.flagellum) score += 1.5 * build.flagellum;
  // onderhoud: elke hex kost
  let hexes = 0;
  for (const [orgId, count] of Object.entries(build)) hexes += (ORGANELLES[orgId]?.hexes.length || 1) * count;
  score -= hexes * 0.55;
  return Math.max(0.5, score);
}

// Trendbasis vastleggen aan het begin van een generatie, vóór groei/tick, zodat
// het ecosysteem-overzicht ↑↓ kan tonen t.o.v. de vorige generatie.
export function snapshotPopulaties(state) {
  for (const id of Object.keys(state)) state[id]._vorige = { ...state[id].populaties };
}

// Eén generatie doorrekenen. playerInfo: {patchId, build, overleefd, gestorven}
export function stepGeneration(state, playerInfo) {
  const rapport = { mutaties: [], verschuivingen: [], speler: '' };

  for (const [pid, patch] of Object.entries(PATCHES)) {
    // totale draagkracht per patch
    const draagkracht = draagkrachtVan(patch);
    const scores = {};
    let totaal = 0;
    for (const sp of RIVAL_SPECIES) {
      const s = fitness(state[sp.id].build, patch);
      scores[sp.id] = s;
      if (state[sp.id].populaties[pid] > 0) totaal += s;
    }
    // de speler bezet óók draagkracht: dilueert het aandeel van rivalen
    if (state.player.populaties[pid] > 0) totaal += fitness(state.player.build, patch);
    // populaties verschuiven richting hun fitness-aandeel
    for (const sp of RIVAL_SPECIES) {
      const st = state[sp.id];
      const huidig = st.populaties[pid];
      if (huidig <= 0) {
        // kleine kans op migratie vanuit buurpatch
        const buurPop = patch.buren.some(b => st.populaties[b] > 80);
        if (buurPop && Math.random() < 0.3) {
          st.populaties[pid] = 20;
          rapport.verschuivingen.push(`${naamVan(sp.id)} migrated to ${patch.naam}.`);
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
        rapport.verschuivingen.push(`${naamVan(sp.id)} went extinct in ${patch.naam}.`);
      }
      const delta = nieuw - huidig;
      if (Math.abs(delta) > 45) {
        rapport.verschuivingen.push(`${naamVan(sp.id)} is ${delta > 0 ? 'booming' : 'shrinking'} in ${patch.naam} (${delta > 0 ? '+' : ''}${delta}).`);
      }
      st.populaties[pid] = nieuw;
    }
  }

  // één willekeurige soort muteert per generatie
  const sp = pick(RIVAL_SPECIES);
  const st = state[sp.id];
  const opties = ['cytoplasm', 'flagellum', 'metabolosome', 'chromatophore', 'chemoSynthesizingProteins', 'pilus'];
  const keuze = pick(opties);
  st.build[keuze] = (st.build[keuze] || 0) + 1;
  st.generatie++;
  rapport.mutaties.push(`${naamVan(sp.id)} evolved: +1 ${ORGANELLES[keuze].naam.toLowerCase()}.`);

  return rapport;
}

function naamVan(id) {
  return RIVAL_SPECIES.find(s => s.id === id)?.naam || id;
}

export function patchPopulaties(state, pid) {
  const lijst = [];
  for (const sp of RIVAL_SPECIES) {
    const pop = state[sp.id].populaties[pid];
    if (pop > 0) lijst.push({ id: sp.id, naam: sp.naam, kleur: sp.kleur, pop, gedrag: sp.gedrag });
  }
  return lijst.sort((a, b) => b.pop - a.pop);
}

// Volledig overzicht voor het ecosysteem-tabblad: elke soort × elke patch,
// met totalen en trend (delta sinds de vorige generatie).
export function ecosysteemData(state) {
  const patchIds = Object.keys(PATCHES);
  const soorten = [
    { id: 'player', isPlayer: true },
    ...RIVAL_SPECIES.map(s => ({ id: s.id })),
  ].map(({ id, isPlayer }) => {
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
      naam: st.naam || id,
      kleur: st.kleur || '#9fb8d4',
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

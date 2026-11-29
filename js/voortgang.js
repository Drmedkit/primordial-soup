// PRIMORDIAL SOUP — voortgang: vrijspelen, endosymbiose en de reis
// Naar het voorbeeld van Thrive's organelle unlock conditions: je koopt een
// organel niet zomaar, je verdient het door te leven op de manier die erbij past.

import { ORGANELLES, CONSTANTS } from './data.js';

export function nieuweVoortgang() {
  return {
    unlocked: ['cytoplasm', 'chemoreceptor'],
    rij: {},            // generaties op rij gedeeld met genoeg van een organel
    kernGens: 0,        // keren gedeeld met een kern
    engulfs: 0,
    perSoort: {},       // opgeslokt per soort (voor endosymbiose)
    doden: 0,
    bezocht: ['getijdenpoel'],
    ijzer: 0,
    mijlpalen: [],
    endo: [],           // organellen verkregen door endosymbiose
    tips: [],           // al getoonde uitleg
    gewonnen: false,
    sandbox: false,
  };
}

// Oude saves (van vóór dit systeem) houden wat ze al gebouwd hadden.
export function voortgangUitOudeSave(layout, generatie) {
  const v = nieuweVoortgang();
  for (const o of layout || []) if (!v.unlocked.includes(o.id)) v.unlocked.push(o.id);
  if ((layout || []).some(o => o.id === 'nucleus')) v.kernGens = 2;
  if (generatie > 1) v.mijlpalen.push('deel1');
  return v;
}

const DIEP = ['schemerzone', 'diepzee', 'bron'];
const n1 = v => (Math.round(v * 10) / 10).toFixed(1);

// test(c) → [gehaald, voortgangstekst]. c = { v, generatie, stats, patch }
export const UNLOCKS = {
  metabolosome: {
    hoe: 'Live in water that has oxygen in it.',
    test: c => [c.patch.ambient.oxygen > 0.05, ''],
  },
  chromatophore: {
    hoe: 'Live in a patch the sun reaches.',
    test: c => [c.patch.ambient.sunlight >= 0.1 || c.v.bezocht.some(p => !DIEP.includes(p)), ''],
  },
  flagellum: {
    hoe: 'Be slow (speed under 16), or keep 5 ATP/s to spare.',
    test: c => [c.stats.snelheid / 10 < 16 || c.stats.atpIn - c.stats.atpUit >= 5, ''],
  },
  rusticyanin: {
    hoe: 'Soak up iron: touch the orange clouds and rocks.',
    test: c => [c.v.ijzer >= 1.5, `${n1(Math.min(c.v.ijzer, 1.5))} / 1.5 iron`],
  },
  chemoSynthesizingProteins: {
    hoe: 'Reach the Twilight Zone or deeper, where sulfide seeps up.',
    test: c => [c.v.bezocht.some(p => DIEP.includes(p)), ''],
  },
  nitrogenase: {
    hoe: 'Reach generation 4.',
    test: c => [c.generatie >= 4, `generation ${Math.min(c.generatie, 4)} / 4`],
  },
  pilus: {
    hoe: 'Engulf 2 cells — or die twice and learn to fight back.',
    test: c => [c.v.engulfs >= 2 || c.v.doden >= 2, `${Math.min(c.v.engulfs, 2)} / 2 engulfed · ${Math.min(c.v.doden, 2)} / 2 deaths`],
  },
  toxisome: {
    hoe: 'Engulf 3 cells — or die 3 times.',
    test: c => [c.v.engulfs >= 3 || c.v.doden >= 3, `${Math.min(c.v.engulfs, 3)} / 3 engulfed · ${Math.min(c.v.doden, 3)} / 3 deaths`],
  },
  nucleus: {
    hoe: 'Make 20 ATP/s. A nucleus is a heavy thing to feed — build your power first.',
    test: c => [c.stats.atpIn >= 20, `${n1(Math.min(c.stats.atpIn, 20))} / 20 ATP/s`],
  },
  mitochondrion: {
    hoe: 'Divide 2 generations in a row with 2 metabolosomes — or, with a nucleus, engulf 3 breathing cells and keep one alive inside you.',
    test: c => [(c.v.rij.metabolosome || 0) >= 2 || c.v.endo.includes('mitochondrion'), `${Math.min(c.v.rij.metabolosome || 0, 2)} / 2 generations`],
  },
  chloroplast: {
    hoe: 'Divide 2 generations in a row with 2 chromatophores — or, with a nucleus, engulf 3 green cells and keep one alive inside you.',
    test: c => [(c.v.rij.chromatophore || 0) >= 2 || c.v.endo.includes('chloroplast'), `${Math.min(c.v.rij.chromatophore || 0, 2)} / 2 generations`],
  },
  chemoplast: {
    hoe: 'Divide 2 generations in a row with 2 chemo proteins — or, with a nucleus, engulf 3 sulfur cells and keep one alive inside you.',
    test: c => [(c.v.rij.chemoSynthesizingProteins || 0) >= 2 || c.v.endo.includes('chemoplast'), `${Math.min(c.v.rij.chemoSynthesizingProteins || 0, 2)} / 2 generations`],
  },
  vacuole: {
    hoe: 'Divide once with a nucleus.',
    test: c => [c.v.kernGens >= 1, ''],
  },
  cilia: {
    hoe: 'Divide once with a nucleus.',
    test: c => [c.v.kernGens >= 1, ''],
  },
  lysosome: {
    hoe: 'Divide once with a nucleus and engulf 3 cells.',
    test: c => [c.v.kernGens >= 1 && c.v.engulfs >= 3, `${Math.min(c.v.engulfs, 3)} / 3 engulfed`],
  },
  toxinVacuole: {
    hoe: 'Divide 2 generations in a row with a toxisome.',
    test: c => [(c.v.rij.toxisome || 0) >= 2, `${Math.min(c.v.rij.toxisome || 0, 2)} / 2 generations`],
  },
  bindingAgent: {
    hoe: 'Divide twice with a nucleus, and keep 8 ATP/s to spare at rest.',
    test: c => [c.v.kernGens >= 2 && c.stats.atpIn - c.stats.atpUit >= 8,
      `${Math.min(c.v.kernGens, 2)} / 2 divisions with a nucleus · ${n1(Math.max(0, Math.min(c.stats.atpIn - c.stats.atpUit, 8)))} / 8 spare ATP/s`],
  },
};

export function isUnlocked(v, id) {
  return v.sandbox || v.unlocked.includes(id) || !UNLOCKS[id];
}

// Wat is er sinds de vorige keer vrijgekomen? Geeft de nieuwe organel-id's terug.
export function checkUnlocks(c) {
  const nieuw = [];
  for (const [id, u] of Object.entries(UNLOCKS)) {
    if (c.v.unlocked.includes(id)) continue;
    if (u.test(c)[0]) { c.v.unlocked.push(id); nieuw.push(id); }
  }
  return nieuw;
}

export function slotTekst(c, id) {
  const u = UNLOCKS[id];
  if (!u) return null;
  const [, voortgang] = u.test(c);
  return { hoe: u.hoe, voortgang };
}

// Na elke deling: tel de reeksen door met het ontwerp waarmee je net geleefd hebt.
const REEKS = { metabolosome: 2, chromatophore: 2, chemoSynthesizingProteins: 2, toxisome: 1 };
export function telDeling(v, build) {
  for (const [id, nodig] of Object.entries(REEKS)) {
    v.rij[id] = (build[id] || 0) >= nodig ? (v.rij[id] || 0) + 1 : 0;
  }
  if (build.nucleus) v.kernGens++;
}

// ── endosymbiose: slok drie keer dezelfde soort op en één overleeft in jou ──
const ENDO_VAN = { chromatophore: 'chloroplast', metabolosome: 'mitochondrion', chemoSynthesizingProteins: 'chemoplast' };
export const ENDO_NODIG = 3;

// Geeft het organel terug dat je net door endosymbiose kreeg, of null.
export function telEngulf(v, soortId, prooiBuild, heeftKern) {
  v.engulfs++;
  if (!soortId) return null;
  v.perSoort[soortId] = (v.perSoort[soortId] || 0) + 1;
  if (!heeftKern || v.perSoort[soortId] < ENDO_NODIG) return null;
  for (const [van, naar] of Object.entries(ENDO_VAN)) {
    if ((prooiBuild[van] || 0) > 0 && !v.endo.includes(naar) && !v.unlocked.includes(naar)) {
      v.endo.push(naar);
      v.unlocked.push(naar);
      return naar;
    }
  }
  return null;
}

// ── de reis: van één cel naar een lichaam ──
export const REIS = [
  { id: 'deel1', naam: 'Divide', doel: 'Gather ammonia and phosphate and divide for the first time.' },
  { id: 'energie', naam: 'Make your own food', doel: 'Divide with an organelle that makes energy without free glucose: sunlight, sulfide or iron.' },
  { id: 'kern', naam: 'Grow a nucleus', doel: 'Become a eukaryote: build a nucleus.' },
  { id: 'endo', naam: 'Take a partner', doel: 'Gain a mitochondrion, chloroplast or chemoplast — by evolving it or by endosymbiosis.' },
  { id: 'kolonie', naam: 'Stay together', doel: `Build a binding agent and grow a colony of ${CONSTANTS.COLONY_SIZE_REQUIRED_FOR_MULTICELLULAR} cells.` },
  { id: 'meercellig', naam: 'Become multicellular', doel: 'Bind your colony into one body for good.' },
  { id: 'specialist', naam: 'Divide the work', doel: `Give your body ${CONSTANTS.CELL_TYPES_REQUIRED_FOR_MACROSCOPIC} cell types, each with its own job.` },
  { id: 'macro', naam: 'Outgrow the microscope', doel: `Grow a body of ${CONSTANTS.COLONY_SIZE_REQUIRED_FOR_MACROSCOPIC} cells and reproduce.` },
  // ── de meercellige zee: een lichaam tussen andere lichamen ──
  { id: 'herstel', naam: 'Lose a piece, live on', doel: 'Lose a cell of your body — to a hunter, or to hunger — and grow back to full size in the same life.' },
  { id: 'plek', naam: 'Find your place', doel: 'Reproduce while your body holds at least a quarter of one food source in its sea. The Patch Map shows who lives on what.' },
  { id: 'verspreid', naam: 'Spread', doel: 'Reproduce while your body species lives in three seas at once. Migrate on the Patch Map: about a third of your kind comes along.' },
];
export const REIS_EENCELLIG = 8; // zoveel stappen tot en met "Outgrow the microscope"

const ZELFVOEDEND = ['chromatophore', 'chloroplast', 'chemoSynthesizingProteins', 'chemoplast', 'rusticyanin'];
const PARTNERS = ['mitochondrion', 'chloroplast', 'chemoplast'];

// s = { build, colonySize, multi, typesInGebruik, gedeeld (net gedeeld?), lichaamVol, macroKlaar,
//       hersteld (stuk kwijt en weer aangegroeid), eigenPlek (minstens een kwart van een niche), zeeen (aantal zeeën met jouw soort) }
export function checkMijlpalen(v, s) {
  const nieuw = [];
  const haal = id => { if (!v.mijlpalen.includes(id)) { v.mijlpalen.push(id); nieuw.push(id); } };
  if (s.gedeeld) haal('deel1');
  if (s.gedeeld && ZELFVOEDEND.some(id => s.build[id])) haal('energie');
  if (s.build.nucleus) haal('kern');
  if (PARTNERS.some(id => s.build[id])) haal('endo');
  if (s.colonySize >= CONSTANTS.COLONY_SIZE_REQUIRED_FOR_MULTICELLULAR || s.multi) haal('kolonie');
  if (s.multi) haal('meercellig');
  if (s.multi && s.typesInGebruik >= CONSTANTS.CELL_TYPES_REQUIRED_FOR_MACROSCOPIC) haal('specialist');
  if (s.multi && s.gedeeld && s.macroKlaar) haal('macro');
  if (s.multi && s.hersteld) haal('herstel');
  if (s.multi && s.gedeeld && s.eigenPlek) haal('plek');
  if (s.multi && s.gedeeld && s.zeeen >= 3) haal('verspreid');
  return nieuw;
}

export function volgendeStap(v) {
  return REIS.find(m => !v.mijlpalen.includes(m.id)) || null;
}

export function organelNaam(id) { return ORGANELLES[id]?.naam || id; }

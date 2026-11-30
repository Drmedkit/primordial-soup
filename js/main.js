// OERSOEP — hoofdlus: spelstatus, invoer, HUD, overlays

import { PATCHES, COMPOUNDS, CONSTANTS, STARTER_BUILD, STARTER_PATCH, SYLLABLES, DIFFICULTY, STARTER_DIFFICULTY, MAX_COLONY, ORGANELLES } from './data.js';
import { Cell, setUpkeepMul, buildStats, bodyStats, buildVan, lichaamBuild, lichaamInfo } from './cell.js';
import { World } from './world.js';
import { Editor } from './editor.js';
import { initSpeciesState, herstelSpecies, stepGeneration, applyPlayerGrowth, applyPlayerDeath, redSoort, snapshotPopulaties, migreerSpeler, klapOpPatch, spelerAandeel } from './autoevo.js';
import { nieuwePlaneet, patchNu, stapPlaneet, planeetStatus } from './planeet.js';
import { nieuweVoortgang, voortgangUitOudeSave, checkUnlocks, isUnlocked, telDeling, telEngulf, checkMijlpalen, volgendeStap, REIS, REIS_EENCELLIG } from './voortgang.js';
import { Gids } from './gids.js';
import { clamp, lerp, hexAlpha, formatNum, pick, rand, DPR } from './util.js';
import { meetFrame } from './perf.js';
import { dayFactor, dagFase } from './daynight.js';
import { openWiki, sluitWiki, setUnlocked, lessonNaam } from './wiki.js';
import { startAmbience, stopAmbience, toggleSound, sfx } from './audio.js';

const SAVE_KEY = 'oersoep-save-v1';
const DEBUG = new URLSearchParams(location.search).has('debug');
const TYPE_KLEUREN = ['#45ffc7', '#ffd970', '#ff8f7a', '#9fd46a', '#8fa8ff'];

const canvas = document.getElementById('spel-canvas');
const ctx = canvas.getContext('2d');

const spel = {
  status: 'titel', // titel | zwemmen | editor | dood | moment
  generatie: 1,
  soortnaam: '',
  difficulty: STARTER_DIFFICULTY,
  colonySize: 1,
  tolerance: { temp: PATCHES[STARTER_PATCH].temp, pressure: PATCHES[STARTER_PATCH].pressure },
  layout: [{ id: 'cytoplasm', q: 0, r: 0 }, { id: 'cytoplasm', q: 1, r: 0 }, { id: 'cytoplasm', q: 0, r: 1 }],
  membraan: 'single',
  multi: null,          // meercellig: { types: [{ kleur, layout }], plan: [{ t, q, r }] }
  patchId: STARTER_PATCH,
  species: initSpeciesState(),
  planeet: nieuwePlaneet(),
  voortgang: nieuweVoortgang(),
  world: null,
  player: null,
  cam: { x: 0, y: 0 },
  zoom: 1,
  toetsen: {},
  rapport: null,
  eff: null, // efficiëntie-tracker van de huidige generatie
  unlocked: ['entropy'], // ontgrendelde Codex-lessen
  nieuwePatch: false,
  unlockCtx: null,
};

const gids = new Gids(document.getElementById('hint'));

// ——— afgeleide toestand ———
function patchHier() { return patchNu(spel.patchId, spel.planeet); }
function huidigBuild() { return spel.multi ? lichaamBuild(spel.multi) : buildVan(spel.layout); }
function ontwerpStats() {
  const patch = patchHier();
  return spel.multi
    ? bodyStats(spel.multi, spel.membraan, patch, spel.tolerance)
    : buildStats(buildVan(spel.layout), spel.membraan, patch, 1, spel.tolerance);
}
// De spelersoort in het populatiemodel gelijk zetten met je ontwerp van nu. Een lichaam doet
// daar als heel lichaam mee: het model rekent met je plan, je celtypes en hun arbeidsdeling.
function syncSoort() {
  const p = spel.species.player;
  p.build = huidigBuild();
  p.multi = spel.multi || null;
  p.membraan = spel.membraan;
  p.naam = spel.soortnaam;
  p.tolerance = { ...spel.tolerance };
}
// Voorwaarden voor het vrijspelen gaan over het ontwerp waarmee je nu léft, niet over wat je in de editor neerzet.
function maakUnlockCtx() {
  return { v: spel.voortgang, generatie: spel.generatie, stats: ontwerpStats(), patch: patchHier() };
}

// ontgrendelvoorwaarden per les (op gameplay-mijlpalen)
const LESSON_UNLOCK = {
  entropy: () => true,
  selectie: s => s.generatie >= 3,
  grootte: s => s.hexen >= 8,
  endosymbiose: s => s.engulfs >= 1,
  fotosynthese: s => s.fotosynth,
  zuurstof: s => s.mitochondrion || s.laagO2,
  arbeidsdeling: s => s.kolonie >= 2 || s.multi,
  groot: s => s.multi && (s.celKwijt || s.macro),
};

function checkLessen() {
  const b = huidigBuild();
  const s = {
    generatie: spel.generatie,
    hexen: spel.player ? spel.player.stats.hexPerCel : 0,
    engulfs: spel.voortgang.engulfs,
    fotosynth: !!(b.chromatophore || b.chloroplast),
    mitochondrion: !!b.mitochondrion,
    laagO2: PATCHES[spel.patchId].ambient.oxygen < 0.5,
    kolonie: spel.colonySize,
    multi: !!spel.multi,
    celKwijt: !!(spel.player && spel.player.verloren > 0),
    macro: spel.voortgang.mijlpalen.includes('macro'),
  };
  let nieuw = false;
  for (const [id, test] of Object.entries(LESSON_UNLOCK)) {
    if (!spel.unlocked.includes(id) && test(s)) {
      spel.unlocked.push(id);
      if (id !== 'entropy') toonToast('📖 New Codex lesson unlocked', lessonNaam(id));
      nieuw = true;
    }
  }
  if (nieuw) { setUnlocked(spel.unlocked); bewaar(); }
}

// ——— toasts: één tegelijk, de rest wacht in de rij ———
const toastRij = [];
let toastBezig = false;
function toonToast(kop, naam, soort = '') {
  toastRij.push({ kop, naam, soort });
  if (!toastBezig) volgendeToast();
}
function volgendeToast() {
  const t = toastRij.shift();
  const el = document.getElementById('lesson-toast');
  if (!t) { toastBezig = false; return; }
  toastBezig = true;
  el.className = t.soort;
  el.innerHTML = `${t.kop}<br><strong>${t.naam}</strong>`;
  el.classList.add('zichtbaar');
  sfx.deel();
  setTimeout(() => { el.classList.remove('zichtbaar'); setTimeout(volgendeToast, 450); }, 4200);
}

// vrijspelen + mijlpalen nalopen; `gedeeld` = net een generatie afgerond
function checkVoortgang(gedeeld = false, stil = false) {
  const v = spel.voortgang;
  const nieuwOrg = checkUnlocks(maakUnlockCtx());
  if (!stil) for (const id of nieuwOrg) toonToast('🔓 New organelle unlocked', ORGANELLES[id].naam, 'unlock');
  const info = spel.multi ? lichaamInfo(spel.multi) : null;
  const nieuwReis = checkMijlpalen(v, {
    build: huidigBuild(), colonySize: spel.colonySize, multi: !!spel.multi,
    typesInGebruik: info ? info.typesInGebruik : 1, gedeeld,
    macroKlaar: !!(info && info.macro && spel.player && spel.player.lichaamVol()),
    hersteld: !!(spel.player && spel.player.hersteld),
    // je plek en je verspreiding tellen op het moment dat je je voortplant, in de zee zoals de kaart hem liet zien
    eigenPlek: !!(gedeeld && spel.multi && spelerAandeel(spel.species, spel.patchId, spel.planeet).some(a => a.deel >= 0.25)),
    zeeen: Object.values(spel.species.player.populaties).filter(n => n > 0).length,
  });
  for (const id of nieuwReis) {
    const m = REIS.find(r => r.id === id);
    toonToast('★ Journey', m.naam, 'reis');
  }
  if (nieuwOrg.length || nieuwReis.length) { zetReisHud(); bewaar(); }
  return { nieuwOrg, nieuwReis };
}

function zetReisHud() {
  const el = document.getElementById('reis-hud');
  const stap = volgendeStap(spel.voortgang);
  if (!stap) {
    el.innerHTML = '<b>★ Journey complete</b><span>Your kind holds its place among the other bodies, in three seas. Keep evolving as long as you like.</span>';
    return;
  }
  const nr = REIS.indexOf(stap) + 1;
  el.innerHTML = `<b>Next · ${stap.naam}</b> <small>${nr}/${REIS.length}</small><span>${stap.doel}</span>`;
}

// huidige spelerpopulatie in de patch waar je nu zwemt
function patchPop() { return spel.species.player.populaties[spel.patchId] || 0; }
function totalePop() { return Object.values(spel.species.player.populaties).reduce((s, v) => s + v, 0); }

const editor = new Editor(onEditorBevestigd);

// ——— canvasformaat (gerenderd op gemaximeerde DPR, getekend in css-px) ———
function resize() {
  canvas.width = innerWidth * DPR;
  canvas.height = innerHeight * DPR;
  canvas.style.width = innerWidth + 'px';
  canvas.style.height = innerHeight + 'px';
  if (spel.status === 'editor') editor.resizeCanvas();
}
addEventListener('resize', resize);
resize();

// ——— invoer ———
addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  spel.toetsen[k] = true;
  if (e.key === '?' || k === 'h') document.getElementById('help').classList.toggle('open');
  if (k === 'm') {
    const aan = toggleSound();
    document.getElementById('btn-geluid').textContent = aan ? '♪ on' : '♪ off';
  }
  if (e.key === 'Escape') {
    if (document.getElementById('wiki').classList.contains('open')) sluitWiki();
    else if (document.getElementById('help').classList.contains('open')) document.getElementById('help').classList.remove('open');
    else if (document.getElementById('over').classList.contains('open')) document.getElementById('over').classList.remove('open');
    else if (document.getElementById('moeilijkheid').classList.contains('open')) {
      document.getElementById('moeilijkheid').classList.remove('open');
      if (spel.status === 'dood') document.getElementById('dood').classList.add('open');
    }
  }
});
addEventListener('keyup', e => { spel.toetsen[e.key.toLowerCase()] = false; });
addEventListener('blur', () => { spel.toetsen = {}; });

function stuurRichting() {
  let x = 0, y = 0;
  if (spel.toetsen['w'] || spel.toetsen['arrowup']) y -= 1;
  if (spel.toetsen['s'] || spel.toetsen['arrowdown']) y += 1;
  if (spel.toetsen['a'] || spel.toetsen['arrowleft']) x -= 1;
  if (spel.toetsen['d'] || spel.toetsen['arrowright']) x += 1;
  if (joy.active) { x += joy.vx; y += joy.vy; }
  return { x, y };
}

// ——— touch: zwevende virtuele joystick ———
const isTouchApparaat = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
if (isTouchApparaat) document.body.classList.add('touch');

const joy = { active: false, id: null, baseX: 0, baseY: 0, vx: 0, vy: 0 };
const JOY_R = 56;
const joyBase = document.getElementById('joy-base');
const joyThumb = document.getElementById('joy-thumb');

function joyThumbZet(x, y) {
  let dx = x - joy.baseX, dy = y - joy.baseY;
  const len = Math.hypot(dx, dy);
  if (len > JOY_R) { dx = dx / len * JOY_R; dy = dy / len * JOY_R; }
  joy.vx = dx / JOY_R; joy.vy = dy / JOY_R;
  joyThumb.style.left = (joy.baseX + dx) + 'px';
  joyThumb.style.top = (joy.baseY + dy) + 'px';
}

addEventListener('pointerdown', e => {
  if (spel.status !== 'zwemmen' || e.pointerType !== 'touch') return;
  if (e.target.closest('button, .paneel, #reis-hud')) return; // laat HUD-knoppen werken
  e.preventDefault();
  joy.active = true; joy.id = e.pointerId;
  joy.baseX = e.clientX; joy.baseY = e.clientY;
  joyBase.style.left = e.clientX + 'px';
  joyBase.style.top = e.clientY + 'px';
  joyBase.classList.add('zichtbaar');
  joyThumbZet(e.clientX, e.clientY);
}, { passive: false });

addEventListener('pointermove', e => {
  if (joy.active && e.pointerId === joy.id) joyThumbZet(e.clientX, e.clientY);
}, { passive: false });

function joyEinde(e) {
  if (!joy.active || e.pointerId !== joy.id) return;
  joy.active = false; joy.vx = 0; joy.vy = 0;
  joyBase.classList.remove('zichtbaar');
}
addEventListener('pointerup', joyEinde);
addEventListener('pointercancel', joyEinde);

// ——— opslok-knop (vasthouden) ———
let engulfHeld = false;
const btnEngulf = document.getElementById('btn-engulf');
const engulfAan = e => { e.preventDefault(); engulfHeld = true; btnEngulf.classList.add('actief'); };
const engulfUit = () => { engulfHeld = false; btnEngulf.classList.remove('actief'); };
btnEngulf.addEventListener('pointerdown', engulfAan);
btnEngulf.addEventListener('pointerup', engulfUit);
btnEngulf.addEventListener('pointercancel', engulfUit);
btnEngulf.addEventListener('pointerleave', engulfUit);

// ——— toxine-knop (vasthouden) ———
let toxineHeld = false;
const btnToxine = document.getElementById('btn-toxine');
const toxineAan = e => { e.preventDefault(); toxineHeld = true; btnToxine.classList.add('actief'); };
const toxineUit = () => { toxineHeld = false; btnToxine.classList.remove('actief'); };
btnToxine.addEventListener('pointerdown', toxineAan);
btnToxine.addEventListener('pointerup', toxineUit);
btnToxine.addEventListener('pointercancel', toxineUit);
btnToxine.addEventListener('pointerleave', toxineUit);

// ——— soortnaam ———
function genereerNaam() {
  const lg = () => pick(SYLLABLES);
  const naam = (lg() + lg() + lg());
  return naam.charAt(0).toUpperCase() + naam.slice(1) + ' ' + lg() + lg() + 'us';
}

// ——— spel starten ———
function nieuwSpel(difficulty = STARTER_DIFFICULTY, opties = {}) {
  spel.generatie = 1;
  spel.difficulty = difficulty;
  spel.colonySize = 1;
  spel.tolerance = { temp: PATCHES[STARTER_PATCH].temp, pressure: PATCHES[STARTER_PATCH].pressure };
  spel.soortnaam = genereerNaam();
  spel.layout = Object.entries(STARTER_BUILD).flatMap(([id, n]) => {
    const posities = [[0, 0], [1, 0], [0, 1]];
    return Array.from({ length: n }, (_, i) => ({ id, q: posities[i][0], r: posities[i][1] }));
  });
  spel.membraan = 'single';
  spel.multi = null;
  spel.patchId = STARTER_PATCH;
  spel.planeet = nieuwePlaneet();
  spel.species = initSpeciesState(spel.planeet);
  spel.species.player.naam = spel.soortnaam;
  spel.zee = {};
  spel.voortgang = nieuweVoortgang();
  if (opties.sandbox) spel.voortgang.sandbox = true;
  spel.rapport = null;
  spel.unlocked = ['entropy'];
  setUnlocked(spel.unlocked);
  setUpkeepMul(DIFFICULTY[spel.difficulty].upkeep);
  bewaar();
  startGeneratie();
}

function laadSpel() {
  try {
    const data = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (!data) return false;
    Object.assign(spel, {
      generatie: data.generatie, soortnaam: data.soortnaam,
      difficulty: data.difficulty || STARTER_DIFFICULTY,
      colonySize: data.colonySize || 1,
      tolerance: data.tolerance || { temp: PATCHES[STARTER_PATCH].temp, pressure: PATCHES[STARTER_PATCH].pressure },
      unlocked: data.unlocked && data.unlocked.length ? data.unlocked : ['entropy'],
      layout: data.layout, membraan: data.membraan, patchId: data.patchId,
      species: herstelSpecies(data.species, data.planeet || null), rapport: null,
      multi: data.multi || null,
      // saves van vóór de uitbreiding: de zee begint vers, je houdt wat je al gebouwd had
      planeet: data.planeet || nieuwePlaneet(),
      voortgang: data.voortgang || voortgangUitOudeSave(data.layout, data.generatie),
    });
    setUnlocked(spel.unlocked);
    setUpkeepMul(DIFFICULTY[spel.difficulty].upkeep);
    return true;
  } catch { return false; }
}

function bewaar() {
  localStorage.setItem(SAVE_KEY, JSON.stringify({
    versie: 3,
    generatie: spel.generatie, soortnaam: spel.soortnaam, difficulty: spel.difficulty,
    colonySize: spel.colonySize, tolerance: spel.tolerance, unlocked: spel.unlocked,
    layout: spel.layout, membraan: spel.membraan, patchId: spel.patchId, species: spel.species,
    multi: spel.multi, planeet: spel.planeet, voortgang: spel.voortgang,
  }));
}

function startGeneratie() {
  const patch = patchHier();
  const build = spel.multi ? buildVan(spel.multi.types[spel.multi.plan[0].t].layout) : buildVan(spel.layout);
  // zonder binding-agent geen kolonie meer
  if (!build.bindingAgent || spel.multi) spel.colonySize = 1;
  syncSoort();
  bewaarZee(); // wat er vóór een dood in het water gebeurde telt nog mee voor deze generatie
  spel.player = new Cell(build, spel.membraan, rand(-200, 200), rand(-200, 200), {
    isPlayer: true, kleur: '#45ffc7', patch, layout: spel.layout, colonySize: spel.colonySize,
    tolerance: spel.tolerance, multi: spel.multi,
  });
  spel.world = new World(spel.patchId, patch, spel.species, spel.player, spel.difficulty);
  spel.cam.x = spel.player.x;
  spel.cam.y = spel.player.y;
  // efficiëntie-tracker van deze generatie resetten
  spel.eff = { tijd: 0, atpSom: 0, atpN: 0, opname: 0, engulfs: 0 };
  spel.ijzerGeteld = 0;
  spel.verloor = null;
  spel.status = 'zwemmen';
  if (!spel.voortgang.bezocht.includes(spel.patchId)) spel.voortgang.bezocht.push(spel.patchId);
  gids.zetGezien(spel.voortgang.tips);
  gids.wis();
  document.getElementById('titel').classList.remove('open');
  document.getElementById('dood').classList.remove('open');
  document.getElementById('hud').classList.add('zichtbaar');
  zetPatchLabel(patch);
  zetAchtergrond(patch);
  zetReisHud();
  startAmbience();
  checkLessen();
  // wat je vanaf het begin al kunt bouwen hoeft niet met trompetten aangekondigd te worden
  checkVoortgang(false, spel.generatie === 1);
}

function zetPatchLabel(patch) {
  document.getElementById('patch-label').textContent = patch.naam.toUpperCase();
  document.getElementById('patch-diepte').textContent = patch.diepte;
  document.getElementById('gen-label').textContent = `GEN ${spel.generatie}`;
  document.getElementById('soort-label').textContent = spel.soortnaam;
  const status = planeetStatus(spel.planeet, patch);
  const el = document.getElementById('wereld-label');
  el.textContent = status;
  el.style.display = status ? '' : 'none';
}

// ——— editorflow ———
function openEditor() {
  spel.status = 'editor';
  document.getElementById('achtergrond').style.filter = 'brightness(1)'; // nacht-filter weg in editor
  stopAmbience();
  gids.wis();
  document.getElementById('hud').classList.remove('zichtbaar');
  spel.unlockCtx = maakUnlockCtx();
  editor.open(spel, spel.rapport);
}

function onEditorBevestigd({ layout, membraan, patchId, tolerance, multi }) {
  spel.membraan = membraan;
  spel.multi = multi || null;
  spel.layout = multi ? multi.types[multi.plan[0].t].layout.map(o => ({ ...o })) : layout;
  spel.nieuwePatch = patchId !== spel.patchId;
  if (spel.nieuwePatch) migreerSpeler(spel.species, spel.patchId, patchId);
  spel.patchId = patchId;
  if (tolerance) spel.tolerance = tolerance;
  if (!spel.naDood) spel.generatie++;
  spel.naDood = false;
  bewaar();
  startGeneratie();
}

// Wat er in het water aan rivalen doodging onthouden tot de generatie wordt doorgerekend.
function bewaarZee() {
  if (!spel.zee) spel.zee = {};
  const w = spel.world;
  if (!w || !w.zeeDoden) return;
  for (const [id, z] of Object.entries(w.zeeDoden)) {
    const t = spel.zee[id] || (spel.zee[id] = { speler: 0, ander: 0 });
    t.speler += z.speler; t.ander += z.ander;
  }
  w.zeeDoden = {};
  spel.happen = (spel.happen || 0) + (w.spelerHappen || 0);
  w.spelerHappen = 0;
}

// ——— efficiëntie van de afgelopen generatie (0–2) ———
function berekenEfficientie() {
  const e = spel.eff;
  const atpFrac = e.atpN > 0 ? e.atpSom / e.atpN : 0;          // gemiddelde ATP-buffer (0–1)
  const energie = clamp(atpFrac, 0, 1);                        // tot 1,0: liep je een overschot?
  const foerageren = clamp(e.opname / 8, 0, 0.5);              // tot 0,5: hoeveel verzameld
  const predatie = clamp(e.engulfs * 0.25, 0, 0.5);           // tot 0,5: opgeslokte cellen
  const eff = clamp(energie + foerageren + predatie, 0, 2);

  const redenen = [];
  if (atpFrac > 0.6) redenen.push('strong energy surplus');
  else if (atpFrac < 0.3) redenen.push('energy ran tight');
  if (e.opname > 5) redenen.push('gathered lots of compounds');
  if (e.engulfs > 0) redenen.push(`engulfed ${e.engulfs} cell${e.engulfs > 1 ? 's' : ''}`);
  if (redenen.length === 0) redenen.push('a steady generation');
  return { eff, redenen };
}

// ——— delen & dood ———
function celDeelt() {
  sfx.deel();
  spel.naDood = false;
  const v = spel.voortgang;
  const hadMacro = v.mijlpalen.includes('macro');
  const build = huidigBuild();
  // soort meteen gelijkzetten (o.a. na wordMeercellig), vóór mijlpalen, planeet en populatiegroei
  syncSoort();
  telDeling(v, build);
  const { nieuwOrg, nieuwReis } = checkVoortgang(true);

  snapshotPopulaties(spel.species); // trendbasis vóór groei + ecosysteem-tick
  const { eff, redenen } = berekenEfficientie();
  // eerst de planeet een generatie verder, dan rekent het ecosysteem met de nieuwe zee
  const { regels, klap } = stapPlaneet(spel.planeet, spel.species, spel.difficulty, spel.generatie);
  if (klap) klapOpPatch(spel.species, klap.pid, klap.factor);
  const groei = applyPlayerGrowth(spel.species, spel.patchId, eff, redenen, spel.planeet);
  bewaarZee();
  let doden = 0;
  for (const z of Object.values(spel.zee)) doden += z.speler;
  doden += spel.happen || 0; // wie cellen van andere lichamen afbijt, jaagt ook
  spel.happen = 0;
  spel.rapport = stepGeneration(spel.species, { patchId: spel.patchId, build, zee: spel.zee, doden, multi: !!spel.multi }, spel.planeet);
  spel.zee = {};

  const naam = PATCHES[spel.patchId].naam;
  const sterren = '★'.repeat(Math.round(eff)) + '☆'.repeat(2 - Math.round(eff));
  spel.rapport.speler =
    `${spel.soortnaam} ${spel.multi ? 'reproduced' : 'divided'} in ${naam}. Efficiency ${sterren} — ${redenen.join(', ')}. ` +
    `Population ${groei.before} → ${groei.after}` +
    (groei.begrensd ? ` (this design can hold about ${groei.cap} cells here — a better fit to this sea raises that).` : '.');
  // waar leeft je soort hier van, en hoeveel daarvan is van jou?
  const aandeel = spelerAandeel(spel.species, spel.patchId, spel.planeet)[0];
  if (aandeel && aandeel.deel >= 0.05) {
    spel.rapport.speler += ` Your ${spel.multi ? 'body' : 'cell'} holds ${Math.round(aandeel.deel * 100)}% of the ${aandeel.naam} in ${naam}`
      + (aandeel.eerste ? ' — more than any other species.' : '.');
  }
  spel.rapport.wereld = regels;
  spel.rapport.nieuwOrg = nieuwOrg;
  spel.rapport.nieuwReis = nieuwReis;
  bewaar();

  // het slot komt bij de eerste voortplanting waarna alle stappen gehaald zijn (ook die je onderweg haalde)
  const nuAlles = REIS.every(m => v.mijlpalen.includes(m.id));
  const einde = nuAlles && !v.reisKlaar ? () => toonEinde() : () => openEditor();
  if (!hadMacro && v.mijlpalen.includes('macro')) { toonGewonnen(einde); return; }
  einde();
}

// Kolonie laten groeien (+1 cel) i.p.v. delen — sterker maar meer onderhoud
function groeiKolonie() {
  if (spel.colonySize >= MAX_COLONY) { sfx.fout(); return; }
  spel.colonySize++;
  sfx.deel();
  const p = spel.player;
  p.colonySize = spel.colonySize;
  p.refreshStats(patchHier());
  p.reproProgress = CONSTANTS.COLONY_JOIN_HEADSTART;
  // de nieuwe cel komt met wat reserves mee
  p.comp.atp = Math.min(p.stats.storage, p.comp.atp + p.stats.storage * 0.15);
  checkLessen();
  checkVoortgang();
  bewaar();
}

// De grote stap: de kolonie wordt één lichaam. Voorgoed.
function wordMeercellig() {
  if (spel.multi || spel.colonySize < CONSTANTS.COLONY_SIZE_REQUIRED_FOR_MULTICELLULAR) return;
  const cel = spel.layout.map(({ id, q, r }) => ({ id, q, r }));
  spel.multi = {
    types: [{ kleur: TYPE_KLEUREN[0], layout: cel }],
    plan: [[0, 0], [1, 0], [0, 1], [-1, 1], [-1, 0]].map(([q, r]) => ({ t: 0, q, r })),
  };
  spel.colonySize = 1;
  checkLessen();
  toonMoment({
    kop: '· A NEW KIND OF LIFE ·',
    titel: 'You are multicellular',
    tekst: 'Your five cells will never part again. From now on they are one body — and a body can do something no single cell can: give different cells different jobs.',
    lijst: [
      'Every life starts as one cell and grows the rest of the body, cell by cell.',
      'In the editor you now design the body plan and the cell types.',
      'A cell with a single job does it better. That is the whole secret of bodies like yours.',
    ],
    knop: 'Design my body',
    na: () => celDeelt(),
  });
}

function toonGewonnen(na = () => openEditor()) {
  const v = spel.voortgang;
  v.gewonnen = true;
  bewaar();
  const info = lichaamInfo(spel.multi);
  toonMoment({
    kop: `· GENERATION ${spel.generatie} ·`,
    titel: 'Too big for the microscope',
    tekst: `${spel.soortnaam} began as three hexes of cytoplasm in a tide pool. It is now a body of ${info.cellen} cells with ${info.typesInGebruik} kinds of cell, each doing its own work. From here on, life is visible to the naked eye — and you are not the only body in the sea.`,
    lijst: REIS.slice(0, REIS_EENCELLIG).map(m => `★ ${m.naam}`)
      .concat(REIS.slice(REIS_EENCELLIG).filter(m => !v.mijlpalen.includes(m.id)).map(m => `☆ Next: ${m.naam}`)),
    knop: 'Keep evolving',
    na,
    groot: true,
  });
}

// Het einde van de reis (voor nu): een lichaam dat zijn plek heeft tussen andere lichamen.
function toonEinde() {
  const v = spel.voortgang;
  v.reisKlaar = true;
  bewaar();
  const info = lichaamInfo(spel.multi);
  const zeeen = Object.entries(spel.species.player.populaties).filter(([, n]) => n > 0).map(([pid]) => PATCHES[pid].naam);
  toonMoment({
    kop: `· GENERATION ${spel.generatie} ·`,
    titel: 'A place in the living sea',
    tekst: `${spel.soortnaam} is a body of ${info.cellen} cells that lost pieces and grew them back, took its share of the living its sea offers, and now swims in ${zeeen.length} seas: ${zeeen.join(', ')}. The sea is full of bodies now, and yours is one of the ones that lasts. What comes after the microscope is a story for another day.`,
    lijst: REIS.map(m => `★ ${m.naam}`),
    knop: 'Keep evolving',
    na: () => openEditor(),
    groot: true,
  });
}

// ——— één overlay voor de grote momenten ———
let momentNa = null;
function toonMoment({ kop, titel, tekst, lijst, knop, na, groot }) {
  spel.status = 'moment';
  stopAmbience();
  gids.wis();
  document.getElementById('hud').classList.remove('zichtbaar');
  document.getElementById('moment-kop').textContent = kop;
  document.getElementById('moment-titel').textContent = titel;
  document.getElementById('moment-tekst').textContent = tekst;
  document.getElementById('moment-lijst').innerHTML = (lijst || []).map(l => `<li>${l}</li>`).join('');
  document.getElementById('btn-moment').textContent = knop;
  document.getElementById('moment').classList.toggle('groot', !!groot);
  document.getElementById('moment').classList.add('open');
  momentNa = na;
  sfx.deel();
}
document.getElementById('btn-moment').addEventListener('click', () => {
  sfx.klik();
  document.getElementById('moment').classList.remove('open');
  const na = momentNa; momentNa = null;
  if (na) na();
});

function spelerDood() {
  spel.status = 'dood';
  sfx.dood();
  stopAmbience();
  gids.wis();
  spel.voortgang.doden++;
  const res = applyPlayerDeath(spel.species, spel.patchId);
  document.getElementById('hud').classList.remove('zichtbaar');
  const oorzaak = spel.player.doodsoorzaak === 'pilus' ? 'Punctured by a predator cell.'
    : spel.player.doodsoorzaak === 'opgeslokt' ? 'Engulfed by a bigger cell.'
    : spel.player.doodsoorzaak === 'toxine' ? 'Poisoned by a cytotoxin cloud.'
    : spel.player.doodsoorzaak === 'hap' ? 'Eaten, bite by bite: a hunter took your last cell.'
    : spel.player.doodsoorzaak === 'los' ? 'Torn apart: nothing of your body held together.'
    : 'Starved: you ran out of ATP.';
  const stierfPatch = PATCHES[spel.patchId].naam;

  // Bijna uitgestorven? Op Explorer en Scientist overleeft een handvol cellen: je werk is niet weg.
  const gered = res.allExtinct && DIFFICULTY[spel.difficulty].redding;
  if (gered) redSoort(spel.species, spel.patchId);
  const uitgestorven = res.allExtinct && !gered;
  document.getElementById('dood-pop').textContent = totalePop();
  document.getElementById('dood-titel').textContent = uitgestorven ? 'EXTINCT' : gered ? 'NEARLY EXTINCT' : (spel.multi ? 'YOUR BODY DIED' : 'YOUR CELL DIED');

  // verhaal: wat het je soort kostte, en waar je heen springt
  let verhaal = `${oorzaak} In ${stierfPatch} your population fell ${res.before} → ${res.after}.`;
  if (gered) {
    verhaal = `${oorzaak} That was the last of your kind in the open water — but ${CONSTANTS.RESCUE_POPULATION} cells survived in a sheltered crack in ${stierfPatch}. Your species starts again from them. This design is not working here: change it.`;
  } else if (uitgestorven) {
    verhaal += ' Your species is gone from every patch. This lineage ends here.';
  } else if (res.patchExtinct && res.jumpPatch) {
    verhaal += ` ${stierfPatch} is now empty — you jump to a surviving cell in ${PATCHES[res.jumpPatch].naam}.`;
    spel.patchId = res.jumpPatch;
  } else {
    verhaal += ' You jump to another cell of your species and swim on.';
  }
  // verhongerd met een ontwerp dat meer glucose verbrandt dan het maakt? zeg dat erbij
  if (!spel.player.doodsoorzaak || spel.player.doodsoorzaak === 'honger') {
    const st = ontwerpStats();
    const tekort = st.glucoseRust - st.glucoseIn;
    if (tekort > 0.001) {
      verhaal += ` Fully grown, this design burns a full glucose store in about ${Math.round(st.storage / tekort)} seconds.`
        + (spel.multi ? ' A body needs cells that make food, or it has to keep swallowing other cells.' : ' Make it smaller, or give it a way to make its own food.');
    }
  }
  document.getElementById('dood-oorzaak').textContent = verhaal;

  document.getElementById('btn-opnieuw').style.display = uitgestorven ? 'none' : '';
  document.getElementById('btn-editor-na-dood').style.display = uitgestorven ? 'none' : '';
  document.getElementById('btn-helemaal-opnieuw').style.display = uitgestorven ? '' : 'none';
  document.getElementById('dood').classList.add('open');
  if (!uitgestorven) { checkVoortgang(); bewaar(); }
  else localStorage.removeItem(SAVE_KEY);
}

// ——— HUD ———
function updateHUD() {
  const p = spel.player;
  const cap = p.stats.storage;
  const zet = (id, frac, tekst) => {
    document.getElementById(id + '-balk').style.width = `${clamp(frac, 0, 1) * 100}%`;
    document.getElementById(id + '-tekst').textContent = tekst;
  };
  zet('atp', p.comp.atp / cap, formatNum(p.comp.atp));
  zet('glucose', p.comp.glucose / cap, formatNum(p.comp.glucose));
  zet('ammonia', p.comp.ammonia / cap, formatNum(p.comp.ammonia));
  zet('fosfaat', p.comp.phosphates / cap, formatNum(p.comp.phosphates));
  zet('hp', p.hp / p.stats.maxHp, Math.ceil(p.hp));
  zet('deling', p.balk(), `${Math.round(p.balk() * 100)}%`);

  // gif: bar + knop alleen tonen met een toxine-organel
  const heeftGif = !!(p.build.toxisome || p.build.toxinVacuole);
  document.getElementById('tox-rij').style.display = heeftGif ? '' : 'none';
  document.getElementById('btn-toxine').style.display = heeftGif ? '' : 'none';
  if (heeftGif) zet('toxine', (p.comp.toxin || 0) / cap, formatNum(p.comp.toxin || 0));

  document.getElementById('atp-rij').classList.toggle('kritiek', p.comp.atp < cap * 0.15);
  document.getElementById('glucose-rij').classList.toggle('laag', p.comp.glucose < cap * 0.25 && p.stats.glucoseIn < 0.001);
  document.getElementById('pop-label').textContent = `POP ${patchPop()}`;
  const kolLabel = document.getElementById('kolonie-label');
  if (spel.multi) {
    kolLabel.style.display = '';
    kolLabel.textContent = `⬡ ${p.grown}/${spel.multi.plan.length}`;
    kolLabel.classList.toggle('gewond', p.kwijt.size > 0); // je bent cellen kwijt
  } else if (spel.colonySize > 1) {
    kolLabel.style.display = '';
    kolLabel.textContent = `⬡×${spel.colonySize}`;
  } else {
    kolLabel.style.display = 'none';
  }
  // de balk heet anders zolang een lichaam nog groeit
  const groeit = spel.multi && !p.lichaamVol();
  document.getElementById('deling-label').textContent = groeit ? 'GROW' : spel.multi ? 'BREED' : 'DIVIDE';

  const delingKlaar = p.reproProgress >= 1 && p.lichaamVol();
  document.getElementById('deling-klaar').classList.toggle('zichtbaar', delingKlaar);
  // kolonie-optie alleen met binding-agent en onder de maximale grootte
  const kanKolonie = !spel.multi && !!p.build.bindingAgent && spel.colonySize < MAX_COLONY;
  const kanMulti = !spel.multi && spel.colonySize >= CONSTANTS.COLONY_SIZE_REQUIRED_FOR_MULTICELLULAR;
  document.getElementById('btn-kolonie').style.display = (delingKlaar && kanKolonie) ? '' : 'none';
  document.getElementById('btn-multi').style.display = (delingKlaar && kanMulti) ? '' : 'none';
  document.getElementById('btn-deel').textContent = spel.multi ? '⬡ Reproduce & evolve' : '⬡ Divide & evolve';

  // opslokken kan pas als je geen stijve wand hebt
  btnEngulf.style.display = p.stats.mem.fysiek > 1.05 ? 'none' : '';
}

// één keer per ~0,1 s: tellers bijwerken die de simulatie aanlevert
function verwerkWereld(dt) {
  const w = spel.world, p = spel.player, v = spel.voortgang;
  // opgeslokte prooien → endosymbiose
  while (w.spelerProoien.length) {
    const prooi = w.spelerProoien.shift();
    const gekregen = telEngulf(v, prooi.species, prooi.build, p.stats.heeftKern);
    if (gekregen) {
      const soort = spel.species[prooi.species]?.naam || 'cell';
      toonToast(`🧬 Endosymbiosis! One ${soort} survived inside you`, `${ORGANELLES[gekregen].naam} unlocked`, 'unlock');
      bewaar();
    }
  }
  if (w.spelerIjzer > spel.ijzerGeteld) {
    v.ijzer += w.spelerIjzer - spel.ijzerGeteld;
    spel.ijzerGeteld = w.spelerIjzer;
  }
  if (p.netGegroeid) {
    p.netGegroeid = false;
    sfx.plaats();
    checkVoortgang();
  }
  // een cel van je lichaam verloren: laten horen, en de uitleg mag erop reageren
  if (w.spelerVerloren.length) {
    const bronnen = w.spelerVerloren.splice(0);
    spel.verloor = { bron: bronnen.find(b => b !== 'los') || 'los', los: bronnen.includes('los'), t: 20 }; // lang genoeg om na een lopende tip nog uitgelegd te worden
    sfx.schade();
  }
  if (spel.verloor && (spel.verloor.t -= dt) <= 0) spel.verloor = null;
}

// ——— dag/nacht-visuals: stralen en waterhelderheid volgen de klok ———
function zetDagNacht() {
  const f = dayFactor();
  const piek = spel.world.zonPiek; // 0 voor diepe patches
  // god-stralen branden alleen overdag en alleen waar licht kan komen
  document.getElementById('stralen').style.opacity = (piek * f).toFixed(3);
  // water donkerder 's nachts — alleen in patches die überhaupt licht krijgen
  const helder = piek > 0.05 ? (0.62 + 0.38 * f).toFixed(3) : 1;
  document.getElementById('achtergrond').style.filter = `brightness(${helder})`;
  const fase = dagFase();
  const lbl = document.getElementById('dag-label');
  lbl.textContent = piek > 0.05 ? `${fase.sym} ${fase.naam}` : '🌙 Eternal night';
}

// ——— achtergrond: statische CSS-lagen, ver weg en bijna stil ———
function zetAchtergrond(patch) {
  const ach = document.getElementById('achtergrond');
  ach.style.filter = 'brightness(1)'; // nacht-verduistering resetten
  // ijstijd: het water wordt bleker en blauwer
  const water = patch.eventHier === 'ijstijd' ? ['#1c4a58', '#0c2c38']
    : patch.eventHier === 'uitbarsting' ? ['#2a1410', '#0a0403']
      : patch.water;
  ach.style.background = `linear-gradient(180deg, ${water[0]}, ${water[1]})`;
  const stralen = document.getElementById('stralen');
  stralen.style.setProperty('--straal-k', hexAlpha(patch.licht, 0.07));
  stralen.style.opacity = patch.ambient.sunlight;
  document.getElementById('gloed').style.opacity =
    patch.ambient.hydrogensulfide > 0.4 ? '1' : '0';
}

// ——— titelscherm-achtergrond: dobberende cellen ———
const titelCellen = [];
function maakTitelCellen() {
  titelCellen.length = 0;
  const builds = [
    { cytoplasm: 3 }, { cytoplasm: 2, chromatophore: 2 }, { cytoplasm: 2, flagellum: 1 },
    { cytoplasm: 3, metabolosome: 2, flagellum: 2 }, { cytoplasm: 2, rusticyanin: 2 },
  ];
  for (let i = 0; i < 8; i++) {
    // niet in het midden beginnen: daar staan de titel en de knoppen
    const hoek = rand(0, Math.PI * 2);
    const afstand = rand(0.32, 0.5);
    const c = new Cell(pick(builds), 'single',
      Math.cos(hoek) * innerWidth * afstand,
      Math.sin(hoek) * innerHeight * afstand,
      { kleur: pick(['#6bbfa8', '#8fd46a', '#cfe05a', '#e0935c', '#7fa8ff', '#45ffc7']) });
    c.vx = rand(-9, 9); c.vy = rand(-9, 9);
    titelCellen.push(c);
  }
}
maakTitelCellen();

// ——— hoofdlus ———
let vorige = performance.now();
let hudTimer = 0;
let traagTimer = 0;
let omgeving = { prooi: false, jager: false, groter: false, ijzer: false, lijf: false, hap: false };

function lus(nu) {
  requestAnimationFrame(lus);
  const dt = Math.min((nu - vorige) / 1000, 0.05);
  vorige = nu;
  const t = nu / 1000;
  const w = innerWidth, h = innerHeight;

  if (spel.status === 'titel') {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.globalAlpha = 0.55; // achter de titel, niet ervoor
    for (const c of titelCellen) {
      c.physics(dt, { x: Math.sin(t * 0.1 + c.seed * 9) * 4, y: Math.cos(t * 0.13 + c.seed * 5) * 3 });
      if (Math.abs(c.x) > w / 2 + 100) c.vx *= -1;
      if (Math.abs(c.y) > h / 2 + 100) c.vy *= -1;
      c.draw(ctx, t);
    }
    ctx.restore();
    return;
  }

  if (spel.status === 'zwemmen') {
    meetFrame(dt); // automatische kwaliteit bijregelen
    const pl = spel.player;
    // actief opslokken: spatie (toetsenbord) of de vasthoud-knop (touch)
    pl.engulfing = (spel.toetsen[' '] || engulfHeld) && !pl.dood && pl.stats.mem.fysiek <= 1.05;
    // gif uitstoten: F of de toxine-knop (cooldown in world.releaseToxin)
    if ((spel.toetsen['f'] || toxineHeld) && !pl.dood) spel.world.releaseToxin(pl);
    const richting = stuurRichting();
    // ?debug: window.__turbo = N laat de zee N keer zo snel lopen (voor geautomatiseerde tests)
    const stappen = DEBUG ? Math.max(1, window.__turbo | 0) : 1;
    for (let i = 0; i < stappen && !pl.dood; i++) {
      pl.steer(richting.x, richting.y, dt);
      spel.world.update(dt);
    }

    // efficiëntie van deze generatie meten
    const e = spel.eff;
    e.tijd += dt * stappen;
    e.atpSom += clamp(pl.comp.atp / pl.stats.storage, 0, 1);
    e.atpN++;
    e.opname = spel.world.spelerOpname;
    e.engulfs = spel.world.spelerEngulfs;

    // camera volgt soepel; een groot lichaam krijgt meer zee in beeld
    spel.cam.x = lerp(spel.cam.x, pl.x, 1 - Math.pow(0.02, dt));
    spel.cam.y = lerp(spel.cam.y, pl.y, 1 - Math.pow(0.02, dt));
    const doelZoom = clamp(1.26 - pl.stats.radius / 190, 0.62, 1);
    spel.zoom = lerp(spel.zoom, doelZoom, 1 - Math.pow(0.25, dt));
    const z = spel.zoom;
    spel.world.bereik = 1 / z; // wie meer zee ziet krijgt ook meer zee: wolken en cellen verschijnen verder weg

    ctx.setTransform(DPR * z, 0, 0, DPR * z, 0, 0);
    ctx.clearRect(0, 0, w / z, h / z);
    spel.world.draw(ctx, spel.cam, w / z, h / z);

    // reukzin: met een chemoreceptor alles, anders alleen glucose als je honger hebt
    const honger = pl.comp.atp < pl.stats.storage * 0.3 || pl.comp.glucose < pl.stats.storage * 0.3;
    const stoffen = pl.stats.neuzen > 0
      ? ['glucose', 'ammonia', 'phosphates', ...(pl.build.rusticyanin ? ['iron'] : [])]
      : honger ? ['glucose'] : [];
    if (stoffen.length && !pl.dood) spel.world.tekenReuk(ctx, spel.cam, w / z, h / z, stoffen);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    // HUD op ~10 Hz in plaats van elke frame
    hudTimer += dt;
    if (hudTimer > 0.1) {
      verwerkWereld(hudTimer);
      updateHUD();
      zetDagNacht();
      const b = pl.build;
      const tipId = gids.update(hudTimer, {
        gen: spel.generatie, p: pl, b, w: spel.world, om: omgeving,
        nacht: spel.world.zonPiek > 0.05 && dayFactor() < 0.08, zonPiek: spel.world.zonPiek,
        patch: spel.world.patch, patchId: spel.patchId, planeet: spel.planeet,
        kanDelen: pl.reproProgress >= 1 && pl.lichaamVol(), colonySize: spel.colonySize, multi: !!spel.multi,
        nieuwePatch: spel.nieuwePatch, tijd: e.tijd, verloor: spel.verloor,
      });
      if (tipId) spel.voortgang.tips = gids.gezien;
      hudTimer = 0;
    }
    // zwaardere controles op ~1 Hz
    traagTimer += dt;
    if (traagTimer > 1) {
      traagTimer = 0;
      omgeving = spel.world.omgeving();
      checkVoortgang();
      checkLessen();
    }

    // opname-flits aan de rand
    if (spel.world.absorbPulse > 0.02) {
      ctx.strokeStyle = hexAlpha('#45ffc7', spel.world.absorbPulse * 0.10);
      ctx.lineWidth = 26;
      ctx.strokeRect(0, 0, w, h);
    }

    if (pl.reproProgress >= 1 && pl.lichaamVol() && (spel.toetsen['e'] || spel.toetsen['enter'])) {
      spel.toetsen['e'] = spel.toetsen['enter'] = false;
      celDeelt();
    }
    if (pl.dood && spel.status === 'zwemmen') spelerDood();
    return;
  }

  // editor/dood/moment: bevroren laatste frame achter de panelen — geen tekenwerk
}
requestAnimationFrame(lus);

// ——— knoppen ———
document.getElementById('btn-start').addEventListener('click', () => {
  sfx.klik();
  document.getElementById('moeilijkheid').classList.add('open');
});
document.querySelectorAll('.diff-kaart').forEach(btn => {
  btn.addEventListener('click', () => {
    sfx.klik();
    document.getElementById('moeilijkheid').classList.remove('open');
    nieuwSpel(btn.dataset.diff);
  });
});
document.getElementById('btn-diff-terug').addEventListener('click', () => {
  document.getElementById('moeilijkheid').classList.remove('open');
  if (spel.status === 'dood') document.getElementById('dood').classList.add('open');
});
const heeftSave = !!localStorage.getItem(SAVE_KEY);
// vrijgespeelde lessen al op het titelscherm tonen als je daar de Codex opent
try {
  const opgeslagen = JSON.parse(localStorage.getItem(SAVE_KEY));
  if (opgeslagen && Array.isArray(opgeslagen.unlocked) && opgeslagen.unlocked.length) {
    spel.unlocked = opgeslagen.unlocked;
    setUnlocked(spel.unlocked);
  }
} catch {}
const btnVerder = document.getElementById('btn-verder');
btnVerder.style.display = heeftSave ? '' : 'none';
btnVerder.addEventListener('click', () => {
  sfx.klik();
  if (laadSpel()) startGeneratie();
});
document.getElementById('btn-over').addEventListener('click', () => {
  sfx.klik();
  document.getElementById('over').classList.add('open');
});
document.getElementById('btn-codex').addEventListener('click', () => { sfx.klik(); setUnlocked(spel.unlocked); openWiki(); });
document.getElementById('btn-codex-editor').addEventListener('click', () => { sfx.klik(); setUnlocked(spel.unlocked); openWiki(); });
document.getElementById('wiki-sluit').addEventListener('click', () => { sfx.klik(); sluitWiki(); });
document.getElementById('btn-over-sluit').addEventListener('click', () => {
  document.getElementById('over').classList.remove('open');
});
document.getElementById('btn-opnieuw').addEventListener('click', () => { sfx.klik(); startGeneratie(); });
document.getElementById('btn-editor-na-dood').addEventListener('click', () => {
  sfx.klik();
  document.getElementById('dood').classList.remove('open');
  spel.naDood = true;
  spel.rapport = {
    mutaties: [], verschuivingen: [], wereld: [],
    speler: `${spel.soortnaam} lives on in ${PATCHES[spel.patchId].naam} (population ${patchPop()}). Adjust your design and try again!`,
  };
  openEditor();
});
document.getElementById('btn-helemaal-opnieuw').addEventListener('click', () => {
  sfx.klik();
  document.getElementById('dood').classList.remove('open');
  document.getElementById('moeilijkheid').classList.add('open');
});
document.getElementById('btn-geluid').addEventListener('click', () => {
  const aan = toggleSound();
  document.getElementById('btn-geluid').textContent = aan ? '♪ on' : '♪ off';
});
// ——— HUD in/uitklappen: automatisch compact op kleine schermen, tik om te wisselen ———
const HUD_KEY = 'oersoep-hud-compact';
const hudPaneel = document.getElementById('hud-paneel');
function zetHudCompact(compact) {
  hudPaneel.classList.toggle('compact', compact);
}
(function initHud() {
  const opgeslagen = localStorage.getItem(HUD_KEY);
  const compact = opgeslagen !== null ? opgeslagen === '1' : innerWidth < 560; // auto op telefoon
  zetHudCompact(compact);
})();
hudPaneel.addEventListener('click', () => {
  const nu = !hudPaneel.classList.contains('compact');
  zetHudCompact(nu);
  localStorage.setItem(HUD_KEY, nu ? '1' : '0');
  sfx.klik();
});

const kanNuDelen = () => spel.status === 'zwemmen' && spel.player?.reproProgress >= 1 && spel.player.lichaamVol();
document.getElementById('btn-deel').addEventListener('click', () => { if (kanNuDelen()) celDeelt(); });
document.getElementById('btn-kolonie').addEventListener('click', () => { if (kanNuDelen()) groeiKolonie(); });
document.getElementById('btn-multi').addEventListener('click', () => { if (kanNuDelen()) wordMeercellig(); });
document.getElementById('help-sluit').addEventListener('click', () => document.getElementById('help').classList.remove('open'));

zetAchtergrond(PATCHES[STARTER_PATCH]);

// snelstart voor les of ontwikkeling: index.html#start of index.html#editor
// #sandbox: alles vrijgespeeld (voor een les waarin je meteen wilt bouwen)
// ?debug: spelstatus op window.__spel, voor geautomatiseerde tests
const hash = location.hash;
if (DEBUG) {
  window.__spel = spel;
  window.__oersoep = { celDeelt, wordMeercellig, groeiKolonie, checkVoortgang, startGeneratie, bewaar, editor, patchHier, ORGANELLES, CONSTANTS, isUnlocked, REIS, PATCHES };
}
if (hash === '#start') {
  nieuwSpel();
} else if (hash === '#sandbox') {
  nieuwSpel(STARTER_DIFFICULTY, { sandbox: true });
  spel.player.reproProgress = 1;
  celDeelt();
} else if (hash === '#editor') {
  nieuwSpel();
  spel.player.reproProgress = 1;
  celDeelt();
} else if (hash === '#bouw' || hash === '#kaart' || hash === '#eco') {
  nieuwSpel();
  openEditor();
  if (hash === '#kaart') editor.toonTab('kaart');
  if (hash === '#eco') editor.toonTab('ecosysteem');
} else {
  document.getElementById('titel').classList.add('open');
}

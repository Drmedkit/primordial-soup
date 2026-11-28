// OERSOEP — hoofdlus: spelstatus, invoer, HUD, overlays

import { PATCHES, COMPOUNDS, STARTER_BUILD, STARTER_PATCH, RIVAL_SPECIES, SYLLABLES, DIFFICULTY, STARTER_DIFFICULTY, MAX_COLONY } from './data.js';
import { Cell, setUpkeepMul } from './cell.js';
import { World } from './world.js';
import { Editor } from './editor.js';
import { initSpeciesState, stepGeneration, applyPlayerGrowth, applyPlayerDeath, snapshotPopulaties } from './autoevo.js';
import { clamp, lerp, hexAlpha, formatNum, pick, TAU, rand, DPR } from './util.js';
import { meetFrame } from './perf.js';
import { dayFactor, dagFase } from './daynight.js';
import { openWiki, sluitWiki, setUnlocked, lessonNaam } from './wiki.js';
import { startAmbience, stopAmbience, toggleSound, soundOn, sfx } from './audio.js';

const SAVE_KEY = 'oersoep-save-v1';

const canvas = document.getElementById('spel-canvas');
const ctx = canvas.getContext('2d');

const spel = {
  status: 'titel', // titel | zwemmen | editor | dood
  generatie: 1,
  soortnaam: '',
  difficulty: STARTER_DIFFICULTY,
  colonySize: 1,
  tolerance: { temp: PATCHES[STARTER_PATCH].temp, pressure: PATCHES[STARTER_PATCH].pressure },
  layout: [{ id: 'cytoplasm', q: 0, r: 0 }, { id: 'cytoplasm', q: 1, r: 0 }, { id: 'cytoplasm', q: 0, r: 1 }],
  membraan: 'single',
  patchId: STARTER_PATCH,
  species: initSpeciesState(),
  world: null,
  player: null,
  cam: { x: 0, y: 0 },
  toetsen: {},
  hintIndex: 0,
  hintTimer: 0,
  rapport: null,
  eff: null, // efficiëntie-tracker van de huidige generatie
  unlocked: ['entropy'], // ontgrendelde Codex-lessen
};

// ontgrendelvoorwaarden per les (op gameplay-mijlpalen)
const LESSON_UNLOCK = {
  entropy: () => true,
  selectie: s => s.generatie >= 3,
  grootte: s => s.hexen >= 8,
  endosymbiose: s => s.engulfs >= 1,
  fotosynthese: s => s.fotosynth,
  zuurstof: s => s.mitochondrion || s.laagO2,
};

function checkUnlocks() {
  const s = {
    generatie: spel.generatie,
    hexen: spel.player ? spel.player.stats.hexPerCel : 0,
    engulfs: spel.world ? spel.world.spelerEngulfs : 0,
    fotosynth: spel.layout.some(o => o.id === 'chromatophore' || o.id === 'chloroplast'),
    mitochondrion: spel.layout.some(o => o.id === 'mitochondrion'),
    laagO2: PATCHES[spel.patchId].ambient.oxygen < 0.5,
  };
  let nieuw = false;
  for (const [id, test] of Object.entries(LESSON_UNLOCK)) {
    if (!spel.unlocked.includes(id) && test(s)) {
      spel.unlocked.push(id);
      if (id !== 'entropy') toonLesToast(lessonNaam(id));
      nieuw = true;
    }
  }
  if (nieuw) { setUnlocked(spel.unlocked); bewaar(); }
}

let lesToastTimer = null;
function toonLesToast(naam) {
  const el = document.getElementById('lesson-toast');
  el.innerHTML = `📖 New Codex lesson unlocked<br><strong>${naam}</strong>`;
  el.classList.add('zichtbaar');
  sfx.deel();
  clearTimeout(lesToastTimer);
  lesToastTimer = setTimeout(() => el.classList.remove('zichtbaar'), 5000);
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
  spel.toetsen[e.key.toLowerCase()] = true;
  if (e.key === '?' || e.key === 'h') document.getElementById('help').classList.toggle('open');
  if (e.key === 'm') {
    const aan = toggleSound();
    document.getElementById('btn-geluid').textContent = aan ? '♪ on' : '♪ off';
  }
});
addEventListener('keyup', e => { spel.toetsen[e.key.toLowerCase()] = false; });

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
  if (e.target.closest('button, .paneel')) return; // laat HUD-knoppen werken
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
function nieuwSpel(difficulty = STARTER_DIFFICULTY) {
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
  spel.patchId = STARTER_PATCH;
  spel.species = initSpeciesState();
  spel.species.player.naam = spel.soortnaam;
  spel.rapport = null;
  spel.hintIndex = 0;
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
      species: data.species, rapport: null, hintIndex: 99,
    });
    setUnlocked(spel.unlocked);
    setUpkeepMul(DIFFICULTY[spel.difficulty].upkeep);
    return true;
  } catch { return false; }
}

function bewaar() {
  localStorage.setItem(SAVE_KEY, JSON.stringify({
    generatie: spel.generatie, soortnaam: spel.soortnaam, difficulty: spel.difficulty,
    colonySize: spel.colonySize, tolerance: spel.tolerance, unlocked: spel.unlocked,
    layout: spel.layout, membraan: spel.membraan, patchId: spel.patchId, species: spel.species,
  }));
}

function startGeneratie() {
  const patch = PATCHES[spel.patchId];
  const build = {};
  for (const o of spel.layout) build[o.id] = (build[o.id] || 0) + 1;
  // zonder binding-agent geen kolonie meer
  if (!build.bindingAgent) spel.colonySize = 1;
  // spelersoort in het populatiemodel synchroniseren met je huidige ontwerp
  spel.species.player.build = build;
  spel.species.player.membraan = spel.membraan;
  spel.species.player.naam = spel.soortnaam;
  spel.player = new Cell(build, spel.membraan, rand(-200, 200), rand(-200, 200), {
    isPlayer: true, kleur: '#45ffc7', patch, layout: spel.layout, colonySize: spel.colonySize,
    tolerance: spel.tolerance,
  });
  spel.world = new World(spel.patchId, patch, spel.species, spel.player, spel.difficulty);
  spel.cam.x = spel.player.x;
  spel.cam.y = spel.player.y;
  // efficiëntie-tracker van deze generatie resetten
  spel.eff = { tijd: 0, atpSom: 0, atpN: 0, opname: 0, engulfs: 0 };
  spel.status = 'zwemmen';
  document.getElementById('titel').classList.remove('open');
  document.getElementById('dood').classList.remove('open');
  document.getElementById('hud').classList.add('zichtbaar');
  zetPatchLabel(patch);
  zetAchtergrond(patch);
  startAmbience();
  checkUnlocks(); // grootte / fotosynthese / generatie
}

function zetPatchLabel(patch) {
  document.getElementById('patch-label').textContent = patch.naam.toUpperCase();
  document.getElementById('patch-diepte').textContent = patch.diepte;
  document.getElementById('gen-label').textContent = `GEN ${spel.generatie}`;
  document.getElementById('soort-label').textContent = spel.soortnaam;
}

// ——— editorflow ———
function openEditor() {
  spel.status = 'editor';
  document.getElementById('achtergrond').style.filter = 'brightness(1)'; // nacht-filter weg in editor
  stopAmbience();
  document.getElementById('hud').classList.remove('zichtbaar');
  editor.open(spel, spel.rapport);
}

function onEditorBevestigd({ layout, membraan, patchId, tolerance }) {
  spel.layout = layout;
  spel.membraan = membraan;
  spel.patchId = patchId;
  if (tolerance) spel.tolerance = tolerance;
  spel.generatie++;
  bewaar();
  startGeneratie();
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
  snapshotPopulaties(spel.species); // trendbasis vóór groei + ecosysteem-tick
  const { eff, redenen } = berekenEfficientie();
  const groei = applyPlayerGrowth(spel.species, spel.patchId, eff, redenen);
  const build = { ...spel.species.player.build };
  spel.rapport = stepGeneration(spel.species, { patchId: spel.patchId, build });

  const naam = PATCHES[spel.patchId].naam;
  const sterren = '★'.repeat(Math.round(eff)) + '☆'.repeat(2 - Math.round(eff));
  spel.rapport.speler =
    `${spel.soortnaam} divided in ${naam}. Efficiency ${sterren} — ${redenen.join(', ')}. ` +
    `Population ${groei.before} → ${groei.after}` +
    (groei.begrensd ? ' (capped by the patch’s carrying capacity).' : '.');
  bewaar();
  openEditor();
}

// Kolonie laten groeien (+1 cel) i.p.v. delen — sterker maar meer onderhoud
function groeiKolonie() {
  if (spel.colonySize >= MAX_COLONY) { sfx.fout(); return; }
  spel.colonySize++;
  sfx.deel();
  const p = spel.player;
  p.colonySize = spel.colonySize;
  p.refreshStats(PATCHES[spel.patchId]);
  p.reproProgress = 0;
  // de nieuwe cel komt met wat reserves mee
  p.comp.atp = Math.min(p.stats.storage, p.comp.atp + p.stats.storage * 0.15);
  bewaar();
}

function spelerDood() {
  spel.status = 'dood';
  sfx.dood();
  stopAmbience();
  const res = applyPlayerDeath(spel.species, spel.patchId);
  document.getElementById('hud').classList.remove('zichtbaar');
  const oorzaak = spel.player.doodsoorzaak === 'pilus' ? 'Punctured by a predator cell.'
    : spel.player.doodsoorzaak === 'opgeslokt' ? 'Engulfed by a bigger cell.'
    : spel.player.doodsoorzaak === 'toxine' ? 'Poisoned by a cytotoxin cloud.'
    : 'Starved: you ran out of ATP.';
  const stierfPatch = PATCHES[spel.patchId].naam;

  document.getElementById('dood-pop').textContent = totalePop();
  const uitgestorven = res.allExtinct;
  document.getElementById('dood-titel').textContent = uitgestorven ? 'EXTINCT' : 'YOUR CELL DIED';

  // verhaal: −50 daarna gehalveerd, en waar je heen springt
  let verhaal = `${oorzaak} In ${stierfPatch} your population fell ${res.before} → ${res.after} (−50, then halved).`;
  if (uitgestorven) {
    verhaal += ' Your species is gone from every patch. This lineage ends here.';
  } else if (res.patchExtinct && res.jumpPatch) {
    verhaal += ` ${stierfPatch} is now empty — you jump to a surviving cell in ${PATCHES[res.jumpPatch].naam}.`;
    spel.patchId = res.jumpPatch;
  } else {
    verhaal += ' You jump to another cell of your species and swim on.';
  }
  document.getElementById('dood-oorzaak').textContent = verhaal;

  document.getElementById('btn-opnieuw').style.display = uitgestorven ? 'none' : '';
  document.getElementById('btn-editor-na-dood').style.display = uitgestorven ? 'none' : '';
  document.getElementById('btn-helemaal-opnieuw').style.display = uitgestorven ? '' : 'none';
  document.getElementById('dood').classList.add('open');
  if (!uitgestorven) bewaar();
  else localStorage.removeItem(SAVE_KEY);
}

// ——— hints (eerste generatie) ———
const HINTS = [
  (isTouchApparaat
    ? 'Drag anywhere to swim — a joystick appears under your finger. Look for the yellow glucose clouds: that is your fuel.'
    : 'Swim with WASD or the arrow keys. Look for the yellow glucose clouds — that is your fuel.'),
  'Watch your ATP bar: if it hits zero, your cell takes damage.',
  'Collect purple ammonia and blue phosphate to make your cell divide.',
  (isTouchApparaat
    ? 'Bigger than a nearby cell? Hold the Engulf button to swallow it — it slows you and costs ATP.'
    : 'Bigger than a nearby cell? Hold SPACE to engulf it — it slows you and costs ATP, but it is free food.'),
  (isTouchApparaat
    ? 'With a toxin organelle you can tap Toxin to poison nearby cells — a tougher membrane resists it.'
    : 'With a toxin organelle, press F to release a cytotoxin cloud — a tougher membrane resists it.'),
  'Division bar full? Then you get to rebuild your cell in the editor!',
];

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
  zet('deling', p.reproProgress, `${Math.round(p.reproProgress * 100)}%`);

  // gif: bar + knop alleen tonen met een toxine-organel
  const heeftGif = !!(p.build.toxisome || p.build.toxinVacuole);
  document.getElementById('tox-rij').style.display = heeftGif ? '' : 'none';
  document.getElementById('btn-toxine').style.display = heeftGif ? '' : 'none';
  if (heeftGif) zet('toxine', (p.comp.toxin || 0) / cap, formatNum(p.comp.toxin || 0));

  document.getElementById('atp-rij').classList.toggle('kritiek', p.comp.atp < cap * 0.15);
  document.getElementById('pop-label').textContent = `POP ${patchPop()}`;
  const kolLabel = document.getElementById('kolonie-label');
  if (spel.colonySize > 1) {
    kolLabel.style.display = '';
    kolLabel.textContent = `⬡×${spel.colonySize}`;
  } else {
    kolLabel.style.display = 'none';
  }

  const delingKlaar = p.reproProgress >= 1;
  document.getElementById('deling-klaar').classList.toggle('zichtbaar', delingKlaar);
  // kolonie-optie alleen met binding-agent en onder de maximale grootte
  const kanKolonie = !!p.build.bindingAgent && spel.colonySize < MAX_COLONY;
  document.getElementById('btn-kolonie').style.display = (delingKlaar && kanKolonie) ? '' : 'none';

  // hints
  if (spel.generatie === 1 && spel.hintIndex < HINTS.length) {
    const el = document.getElementById('hint');
    el.textContent = HINTS[spel.hintIndex];
    el.classList.add('zichtbaar');
  } else {
    document.getElementById('hint').classList.remove('zichtbaar');
  }
}

// ——— dag/nacht-visuals: stralen en waterhelderheid volgen de klok ———
function zetDagNacht() {
  const f = dayFactor();
  const piek = PATCHES[spel.patchId].ambient.sunlight; // 0 voor diepe patches
  // god-stralen branden alleen overdag en alleen waar licht kan komen
  document.getElementById('stralen').style.opacity = (piek * f).toFixed(3);
  // water donkerder 's nachts — alleen in patches die überhaupt licht krijgen
  const helder = piek > 0.05 ? (0.5 + 0.5 * f).toFixed(3) : 1;
  document.getElementById('achtergrond').style.filter = `brightness(${helder})`;
  const fase = dagFase();
  const lbl = document.getElementById('dag-label');
  lbl.textContent = piek > 0.05 ? `${fase.sym} ${fase.naam}` : '🌙 Eternal night';
}

// ——— achtergrond: statische CSS-lagen, ver weg en bijna stil ———
function zetAchtergrond(patch) {
  const ach = document.getElementById('achtergrond');
  ach.style.filter = 'brightness(1)'; // nacht-verduistering resetten
  ach.style.background =
    `linear-gradient(180deg, ${patch.water[0]}, ${patch.water[1]})`;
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
    const c = new Cell(pick(builds), 'single',
      rand(-innerWidth / 2, innerWidth / 2),
      rand(-innerHeight / 2, innerHeight / 2),
      { kleur: pick(['#6bbfa8', '#8fd46a', '#cfe05a', '#e0935c', '#7fa8ff', '#45ffc7']) });
    c.vx = rand(-9, 9); c.vy = rand(-9, 9);
    titelCellen.push(c);
  }
}
maakTitelCellen();

// ——— hoofdlus ———
let vorige = performance.now();
let hintWissel = 0;
let hudTimer = 0;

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
    // actief opslokken: spatie (toetsenbord) of de vasthoud-knop (touch)
    spel.player.engulfing = (spel.toetsen[' '] || engulfHeld) && !spel.player.dood;
    // gif uitstoten: F of de toxine-knop (cooldown in world.releaseToxin)
    if ((spel.toetsen['f'] || toxineHeld) && !spel.player.dood) spel.world.releaseToxin(spel.player);
    const richting = stuurRichting();
    spel.player.steer(richting.x, richting.y, dt);
    spel.world.update(dt);

    // efficiëntie van deze generatie meten
    const e = spel.eff, pl = spel.player;
    e.tijd += dt;
    e.atpSom += clamp(pl.comp.atp / pl.stats.storage, 0, 1);
    e.atpN++;
    e.opname = spel.world.spelerOpname;
    e.engulfs = spel.world.spelerEngulfs;

    // camera volgt soepel
    spel.cam.x = lerp(spel.cam.x, spel.player.x, 1 - Math.pow(0.02, dt));
    spel.cam.y = lerp(spel.cam.y, spel.player.y, 1 - Math.pow(0.02, dt));

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, w, h);
    spel.world.draw(ctx, spel.cam, w, h);

    // HUD op ~10 Hz in plaats van elke frame
    hudTimer += dt;
    if (hudTimer > 0.1) {
      hudTimer = 0;
      updateHUD();
      zetDagNacht();
      if (spel.world.spelerEngulfs > 0 && !spel.unlocked.includes('endosymbiose')) checkUnlocks();
    }

    // hintrotatie
    hintWissel += dt;
    if (hintWissel > 9 && spel.hintIndex < HINTS.length) {
      hintWissel = 0;
      spel.hintIndex++;
    }

    // opname-flits aan de rand
    if (spel.world.absorbPulse > 0.02) {
      ctx.strokeStyle = hexAlpha('#45ffc7', spel.world.absorbPulse * 0.10);
      ctx.lineWidth = 26;
      ctx.strokeRect(0, 0, w, h);
    }

    if (spel.player.reproProgress >= 1 && (spel.toetsen['e'] || spel.toetsen['enter'])) {
      celDeelt();
    }
    if (spel.player.dood) spelerDood();
    return;
  }

  // editor/dood: bevroren laatste frame achter de panelen — geen tekenwerk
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
});
const heeftSave = !!localStorage.getItem(SAVE_KEY);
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
  spel.rapport = {
    mutaties: [], verschuivingen: [],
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

document.getElementById('btn-deel').addEventListener('click', () => { if (spel.player?.reproProgress >= 1) celDeelt(); });
document.getElementById('btn-kolonie').addEventListener('click', () => { if (spel.player?.reproProgress >= 1) groeiKolonie(); });
document.getElementById('help-sluit').addEventListener('click', () => document.getElementById('help').classList.remove('open'));

zetAchtergrond(PATCHES[STARTER_PATCH]);

// snelstart voor les of ontwikkeling: index.html#start of index.html#editor
if (location.hash === '#start') {
  nieuwSpel();
} else if (location.hash === '#editor') {
  nieuwSpel();
  spel.player.reproProgress = 1;
  celDeelt();
} else if (location.hash === '#bouw' || location.hash === '#kaart' || location.hash === '#eco') {
  nieuwSpel();
  openEditor();
  if (location.hash === '#kaart') editor.toonTab('kaart');
  if (location.hash === '#eco') editor.toonTab('ecosysteem');
} else {
  document.getElementById('titel').classList.add('open');
}

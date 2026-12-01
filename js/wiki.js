// PRIMORDIAL SOUP — Codex (in-game encyclopedie)
// Organellen/membranen/stoffen/patches komen rechtstreeks uit de speldata (zo
// lopen ze nooit uit de pas met de echte getallen). Elke entry krijgt een korte
// "real biology"-notitie — alleen realistische (LAWK) microbiologie.

import { ORGANELLES, MEMBRANES, COMPOUNDS, PROCESSES, PATCHES, CONSTANTS } from './data.js';
import { formatNum, hexAlpha, TAU, clamp } from './util.js';
import { tekenMiniGlyph } from './editor.js';
import { UNLOCKS } from './voortgang.js';

// ── echte-biologie notities ──
const BIO_ORG = {
  cytoplasm: 'The cell’s fluid interior. Glycolysis — splitting glucose for a little ATP without oxygen — really happens here. It is the oldest energy pathway, shared by almost all life.',
  metabolosome: 'A bacterial micro-compartment that packs enzymes together. Stands in for early aerobic respiration before mitochondria existed.',
  chemoSynthesizingProteins: 'Chemosynthesis: building sugar from hydrogen sulfide instead of light. Real chemolithotrophs at deep-sea vents live this way.',
  chromatophore: 'Pigment-bearing photosynthetic membranes, as in photosynthetic bacteria — simple, early light harvesting.',
  rusticyanin: 'A real copper protein in iron-oxidising bacteria (Acidithiobacillus) that pulls energy straight from iron — literally eating rust.',
  nitrogenase: 'The real enzyme that fixes inert N₂ gas into usable ammonia. In nature it is hugely energy-costly and oxygen-sensitive; here we model its heavy ATP cost.',
  flagellum: 'A whip-like motor for swimming, spun by ion gradients across the membrane. Fast, but it burns energy.',
  pilus: 'Real pili are hair-like surface appendages; some attach, some attack. Here it is an offensive spike.',
  nucleus: 'The defining step to eukaryotes: DNA wrapped in its own membrane. Large and costly, it unlocks complex organelles — mirroring real cell evolution.',
  mitochondrion: 'Once a free-living bacterium, engulfed and kept (endosymbiosis). Aerobic respiration yields far more ATP than glycolysis — hence the huge output.',
  chloroplast: 'Also a captured bacterium (a cyanobacterium). Full photosynthesis: light + CO₂ → sugar + oxygen.',
  chemoplast: 'An organelle-scale chemosynthesis upgrade: concentrated sulfur metabolism for life without light.',
  vacuole: 'A storage sac. Real vacuoles hold nutrients, water and waste — here, a big buffer for scarce times.',
  cilia: 'Many short beating hairs for fine steering. Real ciliates like Paramecium swim and turn with them.',
  bindingAgent: 'Cell-adhesion molecules let cells stick together after dividing — the real first step toward multicellular life.',
  toxisome: 'Microbes wage chemical war. Bacteria make pore-forming toxins (bacteriocins) to kill rivals; producing them costs real energy.',
  toxinVacuole: 'A larger store of pore-forming cytotoxin. Same real chemical warfare, scaled up — and even more ATP-hungry.',
  chemoreceptor: 'Real microbes smell their way to food. Receptor proteins in the membrane sense a chemical getting stronger or weaker, and the cell steers up the gradient — chemotaxis. E. coli does it with a run-and-tumble swim.',
  lysosome: 'A sac of digestive enzymes that breaks down engulfed material. That is its exact job in your own cells.',
};

const BIO_COMP = {
  atp: 'Adenosine triphosphate — the universal energy currency of all life.',
  glucose: 'A sugar; the main fuel cells break down for ATP.',
  ammonia: 'A nitrogen source needed to build proteins and DNA.',
  phosphates: 'Phosphorus for DNA, membranes and ATP itself.',
  iron: 'A metal some microbes oxidise for energy; also a nutrient. Plentiful near vents.',
  hydrogensulfide: 'H₂S — poisonous to us, but food for chemosynthetic life at vents.',
  sunlight: 'The energy source for photosynthesis. Fades with depth and at night.',
  oxygen: 'Made by photosynthesis, used in respiration for far more energy. To the earliest anaerobic life it was a poison.',
  carbondioxide: 'The carbon source that photosynthesis and chemosynthesis build sugar from.',
  nitrogen: 'Inert N₂ gas; only nitrogen-fixers can use it directly.',
  toxin: 'A secreted cytotoxin that tears holes in other cells’ membranes.',
};

const MECHANICS = [
  { t: 'Energy & ATP', b: 'Everything your cell does costs ATP. Organelles make it from glucose, sunlight, sulfide or iron. If ATP hits zero, your cell starts taking damage — so your production must beat your costs.' },
  { t: 'Osmoregulation (upkeep)', b: 'Every hex of your body costs about 1 ATP per second just to stay alive (keeping water and salts balanced). Bigger cells make more energy but also pay more upkeep — a real trade-off.' },
  { t: 'Division & evolution', b: 'A living cell grows toward division on its own, slowly. Ammonia and phosphate are the building material that makes it fast: gather them and the bar fills several times quicker. Dividing opens the editor, where you spend mutation points (MP) to redesign your cell. How well you did feeds your population.' },
  { t: 'Glucose and the best route first', b: 'Your organelles only run as hard as your cell needs, and the thriftiest one runs first: iron, then mitochondria, and only then the wasteful glycolysis of plain cytoplasm. So the GLU bar is your fuel gauge. The editor shows how fast a design burns glucose at rest and how long a full store lasts.' },
  { t: 'Engulfing & digestion', b: 'If you are at least 1.5× bigger than a cell (and have no rigid wall), hold to engulf it. It is then digested over time — tough cell walls resist, and a lysosome speeds it up. AI hunters can engulf you too.' },
  { t: 'Toxins', b: 'A toxin organelle builds cytotoxin from ATP. Release it as a spreading cloud that damages cells caught inside. A tougher (toxin-resistant) membrane shrugs it off; you are immune to your own toxin.' },
  { t: 'Earning organelles', b: 'You do not simply buy an organelle: you earn it by living the life that leads to it. Soak up iron and you learn to eat it; make enough ATP and you can afford a nucleus; live two generations with two chromatophores and one becomes a chloroplast. Every locked card in the editor tells you what to do, and how far along you are.' },
  { t: 'Your journey', b: 'The line under your bars shows the next step of your lineage: divide, make your own food, grow a nucleus, take a partner organelle, stay together as a colony, become multicellular, divide the work, and grow a body too big for a microscope. Then three more steps as a body among other bodies: lose a piece and grow it back, hold at least a quarter of one food source in your sea, and spread to three seas. The full list is on the Report tab.' },
  { t: 'Endosymbiosis in play', b: 'Once you have a nucleus, engulfing the same kind of cell three times gives one of them a chance to survive inside you. Green cells become a chloroplast, breathing cells a mitochondrion, sulfur cells a chemoplast — unlocked for free. It is the fast road to the organelles that power big cells.' },
  { t: 'Colonies', b: 'With a binding agent you can stay joined after dividing, forming a colony of identical cells. Each extra cell adds storage, power, size and hit points — but also upkeep. Reach five cells and you can take the real step: becoming multicellular.' },
  { t: 'Becoming multicellular', b: 'A colony of five can bind itself into one body, for good. From then on every life starts as a single cell and grows the rest of the body cell by cell: each time the bar fills, the next cell of your plan grows on. When the body is complete, fill the bar once more to reproduce.' },
  { t: 'Body plan & cell types', b: 'A multicellular species is designed on two tabs. Cell Types holds the kinds of cell you have: copy one and change it, and every cell of that type changes with it. Body Plan decides where each cell sits and in what order it grows. Cell 1 is special: it is the cell you start life as, so it has to survive alone.' },
  { t: 'Division of labour', b: 'A cell that does one job does it better: a specialised cell works up to 50% harder, and cells sitting next to their own kind gain another 5% per neighbour. A cell that tries to do everything gets nothing. This is why bodies are made of tissues — and why a cell type may be unable to live alone, as long as the body as a whole balances.' },
  { t: 'A body is made of separate cells', b: 'Each cell of your body has its own place and its own hit points. Damage lands on the cell that is hit: a spike on the cell it touches, poison on the cells inside the cloud, a bite on the cell under the mouth. A cell that dies is gone, with its work and its share of your reserves — but the body lives on as long as one cell is left. A piece that is no longer attached to the rest breaks off too. Missing cells grow back in the order of your body plan, and the Breed bar waits until you are whole again. Whether a bite kills you depends on what it took: lose your food makers and you may starve, lose a swimmer and you are only slower.' },
  { t: 'Where a cell sits', b: 'The top of the body plan is your front. A cell with a spike hurts only what that cell touches, so put spikes where the enemy comes from. Hunters reach your outer cells first, so keep what you cannot miss on the inside. A spread-out body — a chain, a flat mat — has more cells at the water and soaks up clouds up to 60% faster; a compact clump has fewer cells a hunter can get at, and more neighbours of the same kind to work with.' },
  { t: 'Biting', b: 'A body is too big to swallow whole. With a soft membrane you can bite one cell off it instead: hold Engulf and press yourself against it for a moment. One cell is a whole meal, and the other body lives on. Hunters with a mouth do the same to you, then pause to chew, which is your moment to get away. A young body that is still a single cell can be swallowed whole like any other cell.' },
  { t: 'Starving as a body', b: 'A single cell that runs out of ATP takes damage until it dies. A body gives up cells instead, the last grown first, until what is left can feed itself. Then it grows back when there is food again. Rivals with a body are not shown starving in the water; the model counts their food for them.' },
  { t: 'Other bodies', b: 'From about generation 8, once the sea holds enough oxygen, a rival can make the same leap you did: nucleus, binding agent, body. It appears as a new species, and never more than three kinds of body at once. Their bodies come in four shapes. A mat lies flat in the light. A clump sits on sulfide or iron. A chain sweeps through the clouds. A mouth has swallowing cells in front and swimmers behind, and hunts. You meet them at every age: half are full grown, the rest are still growing from a single cell. Their recipe evolves like any species: a cell more or less, a cell type stripped down to one job, another shape.' },
  { t: 'A sea at the scale of a body', b: 'When you are a body you see more of the sea, and its clouds are fuller. Clouds alone still cannot feed a big body. The food at your scale is other bodies: bite cells off a drifting mat, or off a rival. A body that is killed leaves a carcass, a large cloud of food that many cells feed on. Populations are counted in cells, so a species of bodies has fewer individuals than its number suggests.' },
  { t: 'A sense of smell', b: 'A chemoreceptor puts arrows around your cell that point to the nearest glucose, ammonia and phosphate. Without one you only get a single arrow to glucose, and only when you are running out of energy.' },
  { t: 'The sea changes: glucose', b: 'The young sea is full of free glucose, but life eats it faster than it forms. Every generation there is a little less. Grazing on sugar clouds works at first and then slowly stops working: sooner or later a lineage has to make its own food from sunlight, sulfide or iron — or eat those that do.' },
  { t: 'The sea changes: oxygen', b: 'There is little oxygen at first. Every photosynthesising cell in the sea — yours included — makes it as waste, and it builds up generation by generation. The more oxygen, the more ATP a metabolosome or mitochondrion gets out of its glucose.' },
  { t: 'Ice ages, meteorites, eruptions', b: 'Now and then the planet throws something at you. An ice age halves the sunlight and chills every sea for a few generations; the first one follows the rise of oxygen and is announced a generation ahead. A meteorite kills many cells in one patch but leaves iron and phosphate behind. An eruption floods the deep with sulfide. The Report and the Patch Map show what is going on.' },
  { t: 'Environmental tolerance', b: 'Each patch has a temperature and pressure. Outside your comfort zone, upkeep rises sharply. Spend MP in the editor to adapt your tolerance toward a patch before you migrate there.' },
  { t: 'Day & night', b: 'Sunlight rises and falls over a cycle, so photosynthesis is strong at midday and useless at night. The deep sea is permanent night — only chemosynthesis and scavenging work there.' },
  { t: 'Patches & migration', b: 'The world is a map of six patches from sunlit tide pool to the volcanic vent. Each favours different strategies. Migrate between neighbours via the patch map when you divide: about a third of your population there travels with you, and the rest lives on where it was.' },
  { t: 'Niches: who lives on what', b: 'Every sea offers a few ways to make a living: grazing free glucose, living on sunlight, on sulfide, on iron, or on other cells. Each of those is a niche, and each can feed only so many cells. The sea decides how big they are — glucose runs out, an ice age halves the light, an eruption fills the deep with sulfide. Species that do the same job share that niche, and the one that does it best takes most of it. The Map shows, for every sea, who holds which niche and how much of it is still unused. An unused niche is an opening — for a rival, or for you.' },
  { t: 'How the other species evolve', b: 'Each generation a rival species gets 100 mutation points, like you. It tries what it could do with them — grow an organelle, lose one, trade one, change its skin, change how it behaves — and keeps only the change that lets more of its cells live in the seas where it is. So they follow the sea: when glucose runs out grazers turn to sunlight or to hunting; under the ice light-eaters shrink; where hunters swim, prey grows armour, speed or poison. A mutant that finds a living its parent does not use becomes a new species. A species with no living left anywhere goes extinct, and stays in the Ecosystem tab as a fossil.' },
  { t: 'Behaviour evolves too', b: 'How a species acts is inherited, like its organelles. Three traits: boldness (does it go after other cells?), wariness (how early does it flee from something that can kill it?) and restlessness (does it roam or drift?). A sun-eater in a shell can afford to drift; a hunter has to swim. Watch a species for a while and you can read its traits from how it moves.' },
  { t: 'The water counts', b: 'A population is not just a number. Every rival you kill in the water — with a spike, with poison, or by swallowing it — is taken from that species in this sea, and the report says so. Hunt one kind hard enough and you can drive it out of your sea. Hunt at all and prey species start adapting to you.' },
  { t: 'Your own population', b: 'Your species is in the same model: your design sets how much of each niche in a sea you can hold, your swimming how fast you get there. A body is counted as a whole body: division of labour raises what it earns, its size keeps it from being swallowed, but it grazes poorly, because it has little outside for all those cells. The report tells you which share of which food source is yours. If the report says this design can hold about so many cells here, the way up is a design that fits one of this sea\u2019s niches better — or a sea with an opening.' },
];

const CATS = ['Organelles', 'Membranes', 'Compounds', 'Mechanics', 'Patches', 'Lessons'];

// ── lessen: ontgrendelbaar via gameplay ──
const LESSONS = [
  { id: 'entropy', naam: 'Entropy & Life', kleur: '#45ffc7', teaser: 'Why staying alive costs energy — order against the tide.', hint: 'Available from the start', content: true },
  { id: 'selectie', naam: 'Natural Selection', kleur: '#8fd46a', teaser: 'How species change, generation after generation.', hint: 'Reach generation 3', content: true },
  { id: 'grootte', naam: 'Size & Energy', kleur: '#6db4ff', teaser: 'Why a bigger cell wastes less — surface vs volume.', hint: 'Grow your cell to 8 hexes', content: true },
  { id: 'endosymbiose', naam: 'Endosymbiosis', kleur: '#ff8f7a', teaser: 'How a cell swallowed a bacterium and kept it forever.', hint: 'Engulf another cell', content: true },
  { id: 'fotosynthese', naam: 'Photosynthesis', kleur: '#ffd970', teaser: 'Sunlight + water + CO₂ → food and the air we breathe.', hint: 'Build a chromatophore or chloroplast', content: true },
  { id: 'arbeidsdeling', naam: 'Division of Labour', kleur: '#ff8f7a', teaser: 'Why a body of specialists beats a crowd of all-rounders.', hint: 'Grow a colony of two cells', content: true },
  { id: 'zuurstof', naam: 'The Oxygen Revolution', kleur: '#bfe9ff', teaser: 'How the gas that poisoned life became its greatest fuel.', hint: 'Dive to a low-oxygen patch, or build a mitochondrion', content: true },
  { id: 'groot', naam: 'The Price of Being Big', kleur: '#ffd970', teaser: 'What a body wins, what it pays, and why the sea is still full of single cells.', hint: 'Lose a cell of your body, or outgrow the microscope', content: true },
];
// ── videolessen: een korte film bovenaan de les. De bestanden staan in /video/ en horen niet bij de
// broncode (zie README); ontbreekt een film, dan verdwijnt het vak en blijft de les zoals hij was.
// les: de hele lespagina (langere film met stops, simulaties, vragen); die staat ook alleen op de site.
const LES_VIDEO = {
  entropy: { bestand: 'lesson-01', titel: 'A pocket of order', duur: '3 min', les: 'lesson/1/' },
};
// De hele lespagina's bij de Codex-lessen (film met stops, een proef, vragen). Ze staan alleen op de site, onder /lesson/N/.
const LES_PAGINA = { selectie: 3, fotosynthese: 4, zuurstof: 5, grootte: 6, endosymbiose: 7, arbeidsdeling: 9, groot: 10 };
function paginaLink(id) {
  return LES_PAGINA[id] ? `<p class="les-pagina"><a href="lesson/${LES_PAGINA[id]}/">Do the whole lesson: a film that stops for things to try, and a simulation →</a></p>` : '';
}
function videoBlok(id) {
  const v = LES_VIDEO[id];
  if (!v) return '';
  return `<figure class="les-video" id="les-video">
    <video controls preload="metadata" playsinline poster="video/${v.bestand}.jpg">
      <source src="video/${v.bestand}.mp4" type="video/mp4">
      <track kind="subtitles" srclang="en" label="English" src="video/${v.bestand}.en.vtt" default>
    </video>
    <figcaption>Film · ${v.titel} · ${v.duur}${v.les ? ` · <a href="${v.les}">Do the whole lesson: a longer film that stops for things to try</a>` : ''}</figcaption>
  </figure>`;
}
function stopVideo() { for (const v of document.querySelectorAll('#wiki-inhoud video')) v.pause(); }
let unlockedIds = new Set(['entropy']);
let huidigeLes = null; // null = hub-overzicht, anders les-id

export function setUnlocked(arr) { unlockedIds = new Set(arr && arr.length ? arr : ['entropy']); }
export function lessonNaam(id) { return (LESSONS.find(l => l.id === id) || {}).naam || id; }

let huidigeCat = 'Organelles';

export function openWiki(cat) {
  if (cat && CATS.includes(cat)) huidigeCat = cat;
  document.getElementById('wiki').classList.add('open');
  bouwCats();
  toonCat(huidigeCat);
}
export function sluitWiki() {
  stopSims();
  stopVideo();
  document.getElementById('wiki').classList.remove('open');
}

function bouwCats() {
  const nav = document.getElementById('wiki-cats');
  nav.innerHTML = CATS.map(c =>
    `<button class="wiki-cat ${c === huidigeCat ? 'actief' : ''}" data-cat="${c}">${c}</button>`).join('');
  nav.querySelectorAll('.wiki-cat').forEach(b =>
    b.addEventListener('click', () => toonCat(b.dataset.cat)));
}

function toonCat(cat) {
  huidigeCat = cat;
  if (cat !== 'Lessons') huidigeLes = null;
  stopSims(); // lopende mini-simulaties stoppen voordat de inhoud verandert
  document.querySelectorAll('.wiki-cat').forEach(b => b.classList.toggle('actief', b.dataset.cat === cat));
  const el = document.getElementById('wiki-inhoud');
  const artikel = cat === 'Lessons' && huidigeLes;
  el.classList.toggle('wiki-artikel', !!artikel);
  if (cat === 'Organelles') el.innerHTML = organelLijst();
  else if (cat === 'Membranes') el.innerHTML = membraanLijst();
  else if (cat === 'Compounds') el.innerHTML = stofLijst();
  else if (cat === 'Mechanics') el.innerHTML = mechaniekLijst();
  else if (cat === 'Patches') el.innerHTML = patchLijst();
  else if (cat === 'Lessons') el.innerHTML = artikel ? lesArtikel(huidigeLes) : lessenHub();
  tekenGlyphs();
  if (artikel) { bindLesKnoppen(); startSims(); }
  else if (cat === 'Lessons') {
    el.querySelectorAll('.les-kaart[data-les]').forEach(k =>
      k.addEventListener('click', () => { huidigeLes = k.dataset.les; toonCat('Lessons'); }));
  }
  el.scrollTop = 0;
}

// ── lessen-hub: rooster van ( on)vergrendelde lescaarten ──
function lessenHub() {
  const kaarten = LESSONS.map(l => {
    const open = unlockedIds.has(l.id);
    if (!open) {
      return `<article class="wiki-kaart les-kaart vergrendeld">
        <div class="les-slot">🔒</div>
        <h4>${l.naam}</h4>
        <p class="les-hint">Locked — ${l.hint}</p>
      </article>`;
    }
    const klaar = l.content;
    return `<article class="wiki-kaart les-kaart ${klaar ? 'ontgrendeld' : 'binnenkort'}" ${klaar ? `data-les="${l.id}"` : ''}>
      <div class="les-slot" style="--glow:${l.kleur};color:${l.kleur}">📖</div>
      <h4>${l.naam}</h4>
      <p class="les-teaser">${l.teaser}${LES_VIDEO[l.id] ? ` With a ${LES_VIDEO[l.id].duur} film.` : ''}</p>
      <p class="les-actie">${klaar ? 'Open lesson →' : 'Unlocked — content coming soon'}</p>
    </article>`;
  }).join('');
  return `<p class="les-intro">Lessons unlock as you play — each idea arrives once you’ve lived it in the game. <a href="lesson/">All ten lessons with films →</a></p>
    <div class="les-grid">${kaarten}</div>`;
}

function lesArtikel(id) {
  const terug = `<button class="les-terug" id="les-terug">← All lessons</button>` + videoBlok(id) + paginaLink(id);
  if (id === 'entropy') return terug + entropiePagina();
  if (id === 'selectie') return terug + selectiePagina();
  if (id === 'endosymbiose') return terug + endosymbiosePagina();
  if (id === 'fotosynthese') return terug + fotosynthesePagina();
  if (id === 'grootte') return terug + groottePagina();
  if (id === 'zuurstof') return terug + zuurstofPagina();
  if (id === 'arbeidsdeling') return terug + arbeidsdelingPagina();
  if (id === 'groot') return terug + grootPagina();
  return terug + '<div class="ent-wrap"><p class="ent-lead">This lesson is coming soon.</p></div>';
}

function bindLesKnoppen() {
  const t = document.getElementById('les-terug');
  if (t) t.addEventListener('click', () => { huidigeLes = null; toonCat('Lessons'); });
  // geen film op deze server? Dan het vak weghalen in plaats van een kapotte speler te tonen
  const fig = document.getElementById('les-video');
  if (fig) {
    const weg = () => fig.remove();
    fig.querySelector('source').addEventListener('error', weg);
    fig.querySelector('video').addEventListener('error', weg);
  }
}

function procesTekst(org) {
  const delen = [];
  for (const [pid, rate] of Object.entries(org.processes)) {
    const p = PROCESSES[pid];
    const kant = (o) => Object.entries(o).map(([c, n]) =>
      `<b style="color:${COMPOUNDS[c].kleur}">${formatNum(n * rate, 3)} ${COMPOUNDS[c].naam}</b>`).join(' + ');
    delen.push(`${kant(p.in)} → ${kant(p.out)}`);
  }
  return delen.join(' · ') || '<span class="wiki-dim">no metabolic process</span>';
}

function organelLijst() {
  return Object.entries(ORGANELLES).map(([id, o]) => `
    <article class="wiki-kaart wiki-org">
      <canvas class="wiki-glyph" width="96" height="96" data-org="${id}" style="--glow:${o.kleur}"></canvas>
      <h4>${o.naam}</h4>
      <p class="wiki-tag">${o.mp} MP · ${o.hexes.length} hex${o.hexes.length > 1 ? 'es' : ''}${o.vereistKern ? ' · 🔒 nucleus' : ''}</p>
      <p class="wiki-proc">${procesTekst(o)}</p>
      <details class="wiki-meer">
        <summary>What it does</summary>
        <p>${o.uitleg}</p>
        ${UNLOCKS[id] ? `<p class="wiki-bio"><span>How to earn it</span> ${UNLOCKS[id].hoe}</p>` : ''}
        <p class="wiki-bio"><span>Real biology</span> ${BIO_ORG[id] || ''}</p>
      </details>
    </article>`).join('');
}

// alle kaart-visuals tekenen nadat de HTML in de DOM staat
function tekenGlyphs() {
  document.querySelectorAll('#wiki-inhoud .wiki-glyph').forEach(cv => {
    if (cv.dataset.org) tekenMiniGlyph(cv, ORGANELLES[cv.dataset.org]);
    else if (cv.dataset.comp) tekenStofGlyph(cv, COMPOUNDS[cv.dataset.comp]);
    else if (cv.dataset.mem) tekenMembraanGlyph(cv, MEMBRANES[cv.dataset.mem]);
    else if (cv.dataset.patch) tekenPatchThumb(cv, PATCHES[cv.dataset.patch]);
  });
}

// stof: een klein molecuul-cluster in de stofkleur
function tekenStofGlyph(cv, comp) {
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height;
  ctx.clearRect(0, 0, w, h);
  ctx.save(); ctx.translate(w / 2, h / 2);
  const k = comp.kleur;
  const atomen = comp.ambient ? [[0, 0], [-14, -9], [14, -9]] : [[0, -3], [-13, 8], [13, 8], [0, 16]];
  ctx.strokeStyle = hexAlpha(k, 0.5); ctx.lineWidth = 3;
  for (let i = 1; i < atomen.length; i++) {
    ctx.beginPath(); ctx.moveTo(atomen[0][0], atomen[0][1]); ctx.lineTo(atomen[i][0], atomen[i][1]); ctx.stroke();
  }
  for (const [x, y] of atomen) {
    const g = ctx.createRadialGradient(x, y, 1, x, y, 9);
    g.addColorStop(0, k); g.addColorStop(1, hexAlpha(k, 0.55));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// membraan: een celdoorsnede die het wandtype laat zien
function tekenMembraanGlyph(cv, m) {
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height, cx = w / 2, cy = h / 2;
  ctx.clearRect(0, 0, w, h);
  const R = 34;
  // celinhoud
  ctx.fillStyle = 'rgba(127,212,192,0.12)';
  ctx.beginPath(); ctx.arc(cx, cy, R - 4, 0, TAU); ctx.fill();
  const wand = m.fysiek > 1.05; // cellulose/chitine/kalk/silica = stevige wand
  const kleur = wand ? '#9fe0c4' : '#7fd4ff';
  if (m.toxine >= 2 || !wand) {
    // dubbel membraan / soepel: twee dunne ringen
    ctx.strokeStyle = hexAlpha(kleur, 0.9); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
    if (m.toxine >= 2) { ctx.beginPath(); ctx.arc(cx, cy, R - 4, 0, TAU); ctx.stroke(); }
  }
  if (wand) {
    // dikke wand met radiale streepjes (rigide)
    ctx.strokeStyle = hexAlpha(kleur, 0.95); ctx.lineWidth = Math.min(7, m.hp / 22);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 16; i++) {
      const a = TAU * i / 16;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (R - 3), cy + Math.sin(a) * (R - 3));
      ctx.lineTo(cx + Math.cos(a) * (R + 3), cy + Math.sin(a) * (R + 3));
      ctx.stroke();
    }
  }
}

// patch: een mini-biome (waterkleur, licht/diepte/ventgloed)
function tekenPatchThumb(cv, p) {
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height;
  ctx.clearRect(0, 0, w, h);
  const r = 14;
  ctx.beginPath();
  ctx.moveTo(r, 0); ctx.arcTo(w, 0, w, h, r); ctx.arcTo(w, h, 0, h, r);
  ctx.arcTo(0, h, 0, 0, r); ctx.arcTo(0, 0, w, 0, r); ctx.closePath();
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, p.water[0]); g.addColorStop(1, p.water[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // zonlicht van boven
  if (p.ambient.sunlight > 0.05) {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const x = w * (0.25 + i * 0.28);
      const gr = ctx.createLinearGradient(x, 0, x + 8, h);
      gr.addColorStop(0, hexAlpha(p.licht, 0.25 * p.ambient.sunlight)); gr.addColorStop(1, hexAlpha(p.licht, 0));
      ctx.fillStyle = gr; ctx.fillRect(x - 9, 0, 18, h);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  // ventgloed van onder
  if (p.ambient.hydrogensulfide > 0.5) {
    const gr = ctx.createRadialGradient(w / 2, h, 4, w / 2, h, h);
    gr.addColorStop(0, 'rgba(255,94,46,0.5)'); gr.addColorStop(1, 'rgba(255,94,46,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
  }
  // randje in de patch-accentkleur
  ctx.strokeStyle = hexAlpha(p.accent, 0.6); ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);
}

function membraanLijst() {
  return Object.entries(MEMBRANES).map(([id, m]) => `
    <article class="wiki-kaart wiki-org">
      <canvas class="wiki-glyph" width="96" height="96" data-mem="${id}" style="--glow:${m.fysiek > 1.05 ? '#9fe0c4' : '#7fd4ff'}"></canvas>
      <h4>${m.naam}</h4>
      <p class="wiki-tag">${id === 'single' ? 'free' : m.mp + ' MP'}</p>
      <p class="wiki-proc">♥ ${m.hp} · spd ×${formatNum(m.beweging)} · tox ×${formatNum(m.toxine)}</p>
      <details class="wiki-meer">
        <summary>What it does</summary>
        <p>${m.uitleg}</p>
        <p class="wiki-bio"><span>Stats</span> absorb ×${formatNum(m.absorptie)} · upkeep ×${formatNum(m.osmo)} · physical ×${formatNum(m.fysiek)}${m.fysiek > 1.05 ? ' · a rigid wall: cannot engulf prey' : ''}</p>
      </details>
    </article>`).join('');
}

function stofLijst() {
  return Object.entries(COMPOUNDS).map(([id, c]) => `
    <article class="wiki-kaart wiki-org">
      <canvas class="wiki-glyph" width="96" height="96" data-comp="${id}" style="--glow:${c.kleur}"></canvas>
      <h4>${c.naam}</h4>
      <p class="wiki-tag">${c.ambient ? 'from the environment' : c.cloud ? 'found in clouds' : 'stored / made'}</p>
      <details class="wiki-meer">
        <summary>Real biology</summary>
        <p>${BIO_COMP[id] || ''}</p>
      </details>
    </article>`).join('');
}

function mechaniekLijst() {
  return `<div class="wiki-mech">` + MECHANICS.map(m => `
    <details class="wiki-mech-item">
      <summary>${m.t}</summary>
      <p>${m.b}</p>
    </details>`).join('') + `</div>`;
}

function patchLijst() {
  return Object.entries(PATCHES).map(([id, p]) => {
    const dagnacht = p.ambient.sunlight > 0.05
      ? (p.ambient.sunlight >= 0.8 ? 'strong day/night' : p.ambient.sunlight >= 0.4 ? 'moderate day/night' : 'dim — weak day/night')
      : 'eternal night';
    return `
    <article class="wiki-kaart wiki-org">
      <canvas class="wiki-glyph wiki-thumb" width="150" height="96" data-patch="${id}" style="--glow:${p.accent}"></canvas>
      <h4 style="color:${p.accent}">${p.naam}</h4>
      <p class="wiki-tag">${p.diepte} · ${p.temp}°C · pressure ${p.pressure}</p>
      <p class="wiki-proc">${dagnacht}</p>
      <details class="wiki-meer">
        <summary>About this patch</summary>
        <p>${p.info}</p>
        <p class="wiki-bio"><span>Resources</span> Glucose ${pct(p.clouds.glucose)} · Sulfide ${pct(p.ambient.hydrogensulfide)} · Iron ${pct(p.clouds.iron)} · Oxygen ${pct(p.ambient.oxygen)}</p>
      </details>
    </article>`;
  }).join('');
}

function pct(v) { return Math.round((v || 0) * 100) + '%'; }

// ─────────────────────────────────────────────────────────────
//  ENTROPIE — uitlegpagina met levende mini-simulaties
// ─────────────────────────────────────────────────────────────
function entropiePagina() {
  return `
  <div class="ent-wrap">
    <h1 class="ent-titel">Entropy &amp; the single cell</h1>
    <p class="ent-lead">The universe’s great rule — the <b>Second Law of Thermodynamics</b> — says that
    disorder (entropy) always increases. Drop ink in water and it spreads; it never gathers back up.
    So how can a living cell be so <em>orderly</em>: tidy membranes, sorted compounds, neat gradients?
    That tension is what life is really about.</p>

    <section class="ent-sec">
      <h3>1 · Everything spreads out</h3>
      <p>Left alone, particles drift randomly and even out. There are simply far more “mixed” arrangements
      than “sorted” ones, so mixing is overwhelmingly likely. Watch a clump dissolve into an even haze —
      and the entropy meter climb. This costs nothing; it just happens.</p>
      <div class="ent-sim"><canvas data-sim="diffusion" width="560" height="190"></canvas></div>
      <p class="ent-cap">No energy needed. Disorder is the natural drift.</p>
    </section>

    <section class="ent-sec">
      <h3>2 · Life swims upstream</h3>
      <p>A cell keeps itself <em>un-mixed</em> — more of some compound inside than out, ions sorted across its
      membrane. But it can only fight diffusion by spending energy. Feed the cell glucose and its pumps hold
      the order. Let the energy run out, and the Second Law takes back over: everything evens out again.</p>
      <div class="ent-sim">
        <canvas data-sim="pump" width="560" height="190"></canvas>
        <div class="ent-knoppen">
          <button id="ent-feed" class="knop primair">Feed glucose ⚡</button>
          <span id="ent-readout" class="ent-readout"></span>
        </div>
      </div>
      <p class="ent-cap">Order is not free — it has to be paid for, continuously, in energy.</p>
    </section>

    <section class="ent-sec">
      <h3>3 · Why staying alive costs ATP</h3>
      <p>This is exactly the <b>osmoregulation</b> cost in the game: every hex of your body burns ATP each second
      just to hold its order against the constant pull toward equilibrium. Bigger, more complex cells make more
      energy — but they also have more order to defend, so they pay more upkeep. When your ATP hits zero, the
      pumps stop, structure breaks down, and the cell takes damage. <b>Death is the moment entropy wins.</b></p>
    </section>

    <section class="ent-sec">
      <h3>4 · Feeding on order</h3>
      <p>A cell doesn’t break the Second Law — it borrows. It takes in concentrated energy (glucose, sunlight,
      sulfide) and dumps disorder back out as heat and waste, so the <em>total</em> entropy of cell + surroundings
      still rises. The physicist Erwin Schrödinger called this “feeding on negative entropy”: life is a local,
      temporary eddy of order, paid for by making the wider world a little more chaotic. Every cell you evolve
      here is one of those eddies — holding back the tide for as long as it can find energy.</p>
    </section>
  </div>`;
}

// ── simulatie-motor ──
let simIds = [];
let simEpoch = 0;
function stopSims() { simEpoch++; simIds.forEach(id => cancelAnimationFrame(id)); simIds = []; }
function runSim(fn) {
  const epoch = simEpoch;
  const idx = simIds.length;
  const tick = () => {
    if (epoch !== simEpoch) return;
    fn();
    if (epoch === simEpoch) simIds[idx] = requestAnimationFrame(tick);
  };
  simIds.push(requestAnimationFrame(tick));
}

function startSims() {
  const diff = document.querySelector('#wiki-inhoud canvas[data-sim="diffusion"]');
  const pump = document.querySelector('#wiki-inhoud canvas[data-sim="pump"]');
  const sel = document.querySelector('#wiki-inhoud canvas[data-sim="selectie"]');
  const endo = document.querySelector('#wiki-inhoud canvas[data-sim="endo"]');
  const reactie = document.querySelector('#wiki-inhoud canvas[data-sim="fotoreactie"]');
  const cyclus = document.querySelector('#wiki-inhoud canvas[data-sim="fotocyclus"]');
  const grootte = document.querySelector('#wiki-inhoud canvas[data-sim="grootte"]');
  const zuurstof = document.querySelector('#wiki-inhoud canvas[data-sim="zuurstof"]');
  const arbeid = document.querySelector('#wiki-inhoud canvas[data-sim="arbeid"]');
  if (arbeid) simArbeid(arbeid);
  const hap = document.querySelector('#wiki-inhoud canvas[data-sim="hap"]');
  if (hap) simHap(hap);
  if (diff) simDiffusion(diff);
  if (pump) simPump(pump);
  if (sel) simSelectie(sel);
  if (endo) simEndo(endo);
  if (reactie) simFotoReactie(reactie);
  if (cyclus) simFotoCyclus(cyclus);
  if (grootte) simGrootte(grootte);
  if (zuurstof) simZuurstof(zuurstof);
}

function simDiffusion(cv) {
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height, N = 90;
  let ps, fase, wacht;
  const reset = () => { ps = Array.from({ length: N }, () => ({ x: w / 2 + (Math.random() - 0.5) * 18, y: h / 2 + (Math.random() - 0.5) * 18 })); fase = 'spread'; wacht = 0; };
  reset();
  const stap = () => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(3,20,26,0.5)'; ctx.fillRect(0, 0, w, h);
    let sx = 0, sy = 0;
    for (const p of ps) { sx += p.x; sy += p.y; }
    sx /= N; sy /= N;
    let varr = 0;
    for (const p of ps) {
      if (fase === 'spread') { p.x += (Math.random() - 0.5) * 5; p.y += (Math.random() - 0.5) * 5; }
      p.x = Math.max(4, Math.min(w - 4, p.x)); p.y = Math.max(4, Math.min(h - 4, p.y));
      varr += (p.x - sx) ** 2 + (p.y - sy) ** 2;
      ctx.fillStyle = '#ffd970';
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.6, 0, TAU); ctx.fill();
    }
    const spreid = Math.min(1, Math.sqrt(varr / N) / (w * 0.28));
    // entropie-balk
    ctx.fillStyle = 'rgba(216,242,232,0.15)'; ctx.fillRect(12, h - 16, w - 24, 6);
    ctx.fillStyle = '#45ffc7'; ctx.fillRect(12, h - 16, (w - 24) * spreid, 6);
    ctx.fillStyle = 'rgba(216,242,232,0.7)'; ctx.font = '11px "IBM Plex Mono"';
    ctx.fillText('Entropy ' + '▲'.repeat(1) + ' ' + Math.round(spreid * 100) + '%', 12, h - 22);
    if (fase === 'spread' && spreid > 0.92) { fase = 'hold'; wacht = 0; }
    if (fase === 'hold') { wacht++; if (wacht > 90) reset(); }
  };
  runSim(stap);
}

function simPump(cv) {
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height, N = 80, mid = w / 2;
  const ps = Array.from({ length: N }, () => ({ x: Math.random() * w * 0.4 + 6, y: Math.random() * (h - 30) + 6 }));
  let atp = 1;
  const feed = document.getElementById('ent-feed');
  if (feed) feed.onclick = () => { atp = 1; };
  const stap = () => {
    atp = Math.max(0, atp - 0.0035); // langzaam opraken
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(3,20,26,0.5)'; ctx.fillRect(0, 0, w, h);
    // celhelft (geordende kant) licht getint
    ctx.fillStyle = 'rgba(69,255,199,0.06)'; ctx.fillRect(0, 0, mid, h - 22);
    ctx.strokeStyle = 'rgba(216,242,232,0.25)'; ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.moveTo(mid, 0); ctx.lineTo(mid, h - 22); ctx.stroke(); ctx.setLineDash([]);
    let links = 0;
    for (const p of ps) {
      p.x += (Math.random() - 0.5) * 4.5; p.y += (Math.random() - 0.5) * 4.5;
      // pomp: zolang er ATP is, duw deeltjes naar de linkerhelft (orde handhaven)
      if (atp > 0 && p.x > mid && Math.random() < 0.10) p.x -= (p.x - mid) + Math.random() * 30;
      p.x = Math.max(4, Math.min(w - 4, p.x)); p.y = Math.max(4, Math.min(h - 26, p.y));
      if (p.x < mid) links++;
      ctx.fillStyle = p.x < mid ? '#45ffc7' : '#ff9d5c';
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.6, 0, TAU); ctx.fill();
    }
    const orde = links / N; // 1 = perfect gesorteerd, 0.5 = volledig gemengd
    // ATP-balk
    ctx.fillStyle = 'rgba(216,242,232,0.15)'; ctx.fillRect(12, h - 16, w - 24, 6);
    ctx.fillStyle = atp > 0.2 ? '#ffc14d' : '#ff4d7e'; ctx.fillRect(12, h - 16, (w - 24) * atp, 6);
    const ro = document.getElementById('ent-readout');
    if (ro) ro.textContent = `ATP ${Math.round(atp * 100)}%  ·  order ${Math.round(orde * 100)}%` + (atp <= 0 ? '  ·  entropy winning' : '');
  };
  runSim(stap);
}

// ─────────────────────────────────────────────────────────────
//  NATURAL SELECTION — uitleg + evoluerende populatie-simulatie
// ─────────────────────────────────────────────────────────────
function selectiePagina() {
  return `
  <div class="ent-wrap">
    <h1 class="ent-titel">Natural selection</h1>
    <p class="ent-lead">Evolution needs only three things: <b>variation</b> (individuals differ),
    <b>inheritance</b> (offspring resemble parents), and <b>selection</b> (some survive and reproduce
    more than others). Repeat over generations and a population <em>changes</em> — it adapts to its world.</p>

    <section class="ent-sec">
      <h3>1 · A trait that varies</h3>
      <p>Below is a population of cells that differ in one trait — call it <b>speed</b>. The bars show how
      many cells have each value. Right now it’s a spread, with most cells near the middle.</p>
    </section>

    <section class="ent-sec">
      <h3>2 · Let the environment choose</h3>
      <p>Pick a pressure and watch the distribution shift, generation by generation. With predators, fast
      cells survive and the curve slides right. When food is scarce, lean efficient cells win and it slides
      left. In calm seas there’s no push — the trait just drifts. Nobody designs this; the environment simply
      lets some reproduce more.</p>
      <div class="ent-sim">
        <canvas data-sim="selectie" width="560" height="200"></canvas>
        <div class="ent-knoppen">
          <button class="knop sel-knop" data-druk="predators">🦈 Predators</button>
          <button class="knop sel-knop" data-druk="scarcity">🍽 Food scarce</button>
          <button class="knop sel-knop" data-druk="calm">🌊 Calm</button>
          <span id="sel-readout" class="ent-readout"></span>
        </div>
      </div>
      <p class="ent-cap">Variation + selection + inheritance, repeated. That is all evolution is.</p>
    </section>

    <section class="ent-sec">
      <h3>3 · You’ve been watching this all along</h3>
      <p>This <em>is</em> the game. Every generation each rival species tries a few changes and keeps the one
      that lets more of its cells live in its sea — exactly the bars above, but with whole species. When the sea
      changes, what "fits" changes with it, and you can watch them follow. Your own choices in the editor are
      the variation; surviving and dividing is the selection. The <b>Ecosystem</b> tab is this same graph for
      the living world, and the <b>Map</b> shows which niche each species lives on.</p>
    </section>
  </div>`;
}

function simSelectie(cv) {
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height, N = 150, BINS = 14;
  let pop = Array.from({ length: N }, () => clamp01(0.5 + gauss() * 0.16));
  let pressure = 'predators', gen = 0, genTimer = 0;
  let hoogte = new Array(BINS).fill(0); // gladde balkhoogtes
  const knoppen = document.querySelectorAll('#wiki-inhoud .sel-knop');
  const zetDruk = (d) => { pressure = d; knoppen.forEach(b => b.classList.toggle('actief', b.dataset.druk === d)); };
  knoppen.forEach(b => b.addEventListener('click', () => zetDruk(b.dataset.druk)));
  zetDruk('predators');

  const fitness = (t) => pressure === 'predators' ? 0.15 + t
    : pressure === 'scarcity' ? 1.15 - t : 1;

  const nieuweGeneratie = () => {
    const w8 = pop.map(fitness);
    const tot = w8.reduce((s, x) => s + x, 0);
    const volgende = [];
    for (let i = 0; i < N; i++) {
      let r = Math.random() * tot, k = 0;
      while (r > w8[k]) { r -= w8[k]; k++; }
      volgende.push(clamp01(pop[k] + gauss() * 0.05)); // erfelijkheid + mutatie
    }
    pop = volgende; gen++;
  };

  const stap = (dt) => {
    genTimer += 1 / 60;
    if (genTimer > 1.1) { genTimer = 0; nieuweGeneratie(); }
    // histogram
    const telling = new Array(BINS).fill(0);
    let som = 0;
    for (const t of pop) { telling[Math.min(BINS - 1, Math.floor(t * BINS))]++; som += t; }
    const top = Math.max(...telling, 1);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(3,20,26,0.5)'; ctx.fillRect(0, 0, w, h);
    const bw = (w - 24) / BINS, bodem = h - 24;
    for (let i = 0; i < BINS; i++) {
      const doel = (telling[i] / top) * (bodem - 14);
      hoogte[i] += (doel - hoogte[i]) * 0.15; // glad animeren
      const x = 12 + i * bw, frac = i / (BINS - 1);
      // kleur langs de as: traag(rood) → snel(groen)
      const kl = `hsl(${Math.round(20 + frac * 110)}, 70%, 55%)`;
      ctx.fillStyle = kl;
      ctx.fillRect(x + 1, bodem - hoogte[i], bw - 2, hoogte[i]);
    }
    // as + gemiddelde
    ctx.fillStyle = 'rgba(216,242,232,0.5)'; ctx.font = '10px "IBM Plex Mono"';
    ctx.fillText('slow', 12, h - 9); ctx.textAlign = 'right'; ctx.fillText('fast', w - 12, h - 9); ctx.textAlign = 'left';
    const gemX = 12 + (som / N) * (w - 24);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(gemX, 8); ctx.lineTo(gemX, bodem); ctx.stroke();
    const ro = document.getElementById('sel-readout');
    if (ro) ro.textContent = `generation ${gen}  ·  mean ${Math.round((som / N) * 100)}%`;
  };
  runSim(stap);
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
// benadering van een normale verdeling (som van uniforms)
function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; }

// ─────────────────────────────────────────────────────────────
//  PHOTOSYNTHESIS — de reactie + de fotosynthese/ademhaling-cyclus
// ─────────────────────────────────────────────────────────────
function fotosynthesePagina() {
  return `
  <div class="ent-wrap">
    <h1 class="ent-titel">Photosynthesis</h1>
    <p class="ent-lead">A green cell catches sunlight and uses its energy to turn <b>carbon dioxide</b> and
    <b>water</b> into <b>glucose</b> — its food — releasing <b>oxygen</b> as a by-product. Almost every breath
    you take is oxygen that a cell like this made. It is how the sun’s energy enters life.</p>

    <section class="ent-sec">
      <h3>1 · The reaction</h3>
      <p>Watch the ingredients flow into a chloroplast and the products flow out. Toggle day and night: with no
      sunlight, the reaction simply stops — which is why the deep, dark sea has no photosynthesis at all.</p>
      <div class="ent-sim">
        <canvas data-sim="fotoreactie" width="560" height="210"></canvas>
        <div class="ent-knoppen">
          <button id="foto-dag-r" class="knop">☀ / 🌙 Toggle day</button>
          <span id="foto-eq" class="ent-readout"></span>
        </div>
      </div>
      <p class="ent-cap">6 CO₂ + 6 H₂O + light → glucose + 6 O₂. Light energy, stored in sugar.</p>
    </section>

    <section class="ent-sec">
      <h3>2 · Splitting water makes the air</h3>
      <p>To get the building blocks, the cell splits water molecules apart — and the leftover oxygen is set
      free. Over billions of years this filled Earth’s atmosphere with the oxygen that animals (and your
      respiring organelles) now depend on. To the first life, used to no oxygen, it was actually a poison.</p>
    </section>

    <section class="ent-sec">
      <h3>3 · The grand cycle</h3>
      <p>Photosynthesis and respiration are two halves of one loop. A green cell makes glucose and oxygen by
      day; a respiring cell breathes that oxygen and burns the glucose, returning CO₂ and water — which the
      green cell uses again. Toggle night and watch the oxygen stop rising: the loop runs on sunlight.</p>
      <div class="ent-sim">
        <canvas data-sim="fotocyclus" width="560" height="210"></canvas>
        <div class="ent-knoppen">
          <button id="foto-dag-c" class="knop">☀ / 🌙 Toggle day</button>
          <span id="cyclus-readout" class="ent-readout"></span>
        </div>
      </div>
      <p class="ent-cap">Plants and animals breathe each other’s waste. One loop, powered by the sun.</p>
    </section>

    <section class="ent-sec">
      <h3>4 · In the game</h3>
      <p>The <b>chromatophore</b> and <b>chloroplast</b> run this reaction — but only where there’s light. Each
      patch has its own sunlight, and the <b>day/night cycle</b> dims it; the abyss and vents are eternal night,
      so phototrophs starve there. Photosynthesis also feeds <b>oxygen</b> into the water, which respiration
      organelles like the mitochondrion need for their huge ATP yield.</p>
    </section>
  </div>`;
}

function molecuul(ctx, x, y, kleur, atomen) {
  ctx.fillStyle = kleur;
  for (const [dx, dy] of atomen) { ctx.beginPath(); ctx.arc(x + dx, y + dy, 3.2, 0, TAU); ctx.fill(); }
}

function simFotoReactie(cv) {
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height;
  const cx = w / 2, cy = 92, links = 30, rechts = w - 30;
  let dag = true, flow = 0;
  const btn = document.getElementById('foto-dag-r');
  if (btn) btn.onclick = () => { dag = !dag; btn.classList.toggle('actief', !dag); };
  const eq = document.getElementById('foto-eq');

  const K = 4;
  const stroom = (x0, x1, y, kleur, atomen, fase) => {
    for (let i = 0; i < K; i++) {
      const f = ((flow + i / K + fase) % 1);
      const x = x0 + (x1 - x0) * f;
      molecuul(ctx, x, y, kleur, atomen);
    }
  };

  const stap = () => {
    if (dag) flow += 0.004;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(3,20,26,0.5)'; ctx.fillRect(0, 0, w, h);
    // zonnestralen van boven (alleen overdag)
    if (dag) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const x = cx - 30 + i * 30;
        const g = ctx.createLinearGradient(x, 0, x, cy);
        g.addColorStop(0, 'rgba(255,243,180,0.22)'); g.addColorStop(1, 'rgba(255,243,180,0)');
        ctx.fillStyle = g; ctx.fillRect(x - 7, 0, 14, cy);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    // inputs links → chloroplast
    stroom(links, cx - 30, cy - 16, '#9fb8b4', [[-4, 0], [4, 0], [0, -5]], 0);   // CO₂
    stroom(links, cx - 30, cy + 16, '#6db4ff', [[0, -4], [-4, 3], [4, 3]], 0.5);  // H₂O
    // chloroplast
    const puls = dag ? 1 + 0.08 * Math.sin(flow * 30) : 1;
    ctx.fillStyle = 'rgba(111,220,127,0.85)';
    ctx.beginPath(); ctx.ellipse(cx, cy, 26 * puls, 16 * puls, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2d7a3a';
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(cx + i * 11, cy, 3, 0, TAU); ctx.fill(); }
    // outputs chloroplast → rechts (alleen overdag)
    if (dag) {
      stroom(cx + 30, rechts, cy - 16, '#ffd970', [[0, 0], [-4, -4], [4, -4], [-4, 4], [4, 4]], 0.25); // glucose
      stroom(cx + 30, rechts, cy + 16, '#bfe9ff', [[-4, 0], [4, 0]], 0.75);                              // O₂
    }
    // labels
    ctx.fillStyle = 'rgba(216,242,232,0.55)'; ctx.font = '10px "IBM Plex Mono"';
    ctx.fillText('CO₂  H₂O', links - 6, cy - 30); ctx.fillText('glucose  O₂', rechts - 70, cy - 30);
    if (eq) eq.textContent = dag ? '☀ light driving the reaction' : '🌙 night — reaction stopped';
  };
  runSim(stap);
}

// ─────────────────────────────────────────────────────────────
//  SIZE & ENERGY — oppervlak vs volume (interactieve schuif)
// ─────────────────────────────────────────────────────────────
function groottePagina() {
  return `
  <div class="ent-wrap">
    <h1 class="ent-titel">Size &amp; energy</h1>
    <p class="ent-lead">When a cell grows, its <b>volume</b> (its useful insides) grows with the cube of its
    radius — but its <b>surface</b> (the membrane, where it leaks heat and ions to the world) grows only with
    the square. So a bigger cell has far more inside for every bit of leaky edge. Up to a point, <em>bigger is
    more efficient</em>.</p>

    <section class="ent-sec">
      <h3>1 · Volume outruns surface</h3>
      <p>Drag the slider to grow the cell. Watch the volume bar shoot past the surface bar, the surface-to-volume
      ratio drop, and the efficiency climb — because the costly “edge” shrinks relative to the useful “inside”.</p>
      <div class="ent-sim">
        <canvas data-sim="grootte" width="560" height="210"></canvas>
        <div class="ent-knoppen">
          <input type="range" id="grootte-slider" min="1" max="5" step="0.04" value="1.8" class="ent-slider">
          <span id="grootte-readout" class="ent-readout"></span>
        </div>
      </div>
      <p class="ent-cap">Surface ∝ r²,  volume ∝ r³.  The inside wins as you grow.</p>
    </section>

    <section class="ent-sec">
      <h3>2 · …but there is a hard limit</h3>
      <p>That same shrinking ratio is also a trap. A cell takes food and oxygen <em>in</em> through its surface —
      and a giant cell can’t pull enough across its (relatively tiny) membrane to feed its huge interior. Grow
      too big and the middle starves. Real cells beat this by folding their membranes, splitting work among
      <b>organelles</b>, and — the big one — teaming up into <b>many cells</b>.</p>
    </section>

    <section class="ent-sec">
      <h3>3 · In the game</h3>
      <p>This is why a single cell can’t just grow forever. The expensive <b>nucleus</b> and packed organelles
      are how you cram more capability into a workable size, and the <b>binding agent</b> lets you go
      multicellular when one cell isn’t enough. (The game simplifies upkeep to “per hex”, but the real driver is
      this surface-versus-volume balance.)</p>
    </section>
  </div>`;
}

function simGrootte(cv) {
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height;
  const slider = document.getElementById('grootte-slider');
  const ro = document.getElementById('grootte-readout');
  let t = 0;
  const stap = () => {
    t += 1 / 60;
    const r = slider ? parseFloat(slider.value) : 2; // relatieve straal 1..5
    const opp = r * r, vol = r * r * r;
    const sav = 3 / r;            // oppervlak/volume van een bol
    const effic = clamp01((r - 1) / 4); // hoe minder relatief oppervlak, hoe efficiënter
    const teGroot = r > 4;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(3,20,26,0.5)'; ctx.fillRect(0, 0, w, h);

    // ── links: de groeiende cel ──
    const ccx = 120, ccy = h / 2, R = 14 + r * 13;
    ctx.fillStyle = teGroot ? 'rgba(255,77,126,0.10)' : 'rgba(109,180,255,0.12)';
    ctx.beginPath(); ctx.arc(ccx, ccy, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = teGroot ? 'rgba(255,77,126,0.7)' : 'rgba(109,180,255,0.8)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(ccx, ccy, R, 0, TAU); ctx.stroke();
    // hongerige kern als te groot
    if (teGroot) {
      ctx.fillStyle = `rgba(255,77,126,${0.25 + 0.15 * Math.sin(t * 5)})`;
      ctx.beginPath(); ctx.arc(ccx, ccy, R * 0.45, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(216,242,232,0.6)'; ctx.font = '10px "IBM Plex Mono"'; ctx.textAlign = 'center';
    ctx.fillText('radius ×' + r.toFixed(1), ccx, ccy + R + 18); ctx.textAlign = 'left';

    // ── rechts: balken oppervlak vs volume ──
    const bx = 250, bw = 60, maxH = 120, basis = 150;
    const balk = (x, frac, kleur, label, sub) => {
      const bh = maxH * clamp01(frac);
      ctx.fillStyle = hexAlpha(kleur, 0.25); ctx.fillRect(x, basis - maxH, bw, maxH);
      ctx.fillStyle = kleur; ctx.fillRect(x, basis - bh, bw, bh);
      ctx.fillStyle = 'rgba(216,242,232,0.7)'; ctx.font = '11px "IBM Plex Mono"'; ctx.textAlign = 'center';
      ctx.fillText(label, x + bw / 2, basis + 16);
      ctx.fillStyle = 'rgba(216,242,232,0.45)'; ctx.font = '9px "IBM Plex Mono"';
      ctx.fillText(sub, x + bw / 2, basis + 28); ctx.textAlign = 'left';
    };
    balk(bx, opp / 125, '#ff9d5c', 'surface', 'r² = ' + opp.toFixed(0));
    balk(bx + 90, vol / 125, '#45ffc7', 'volume', 'r³ = ' + vol.toFixed(0));

    // efficiëntiemeter
    const ex = bx + 200, ew = 110;
    ctx.fillStyle = 'rgba(216,242,232,0.6)'; ctx.font = '10px "IBM Plex Mono"';
    ctx.fillText('efficiency (inside per edge)', ex, basis - maxH - 6);
    ctx.fillStyle = 'rgba(216,242,232,0.15)'; ctx.fillRect(ex, basis - 90, ew, 10);
    ctx.fillStyle = teGroot ? '#ff4d7e' : '#6db4ff'; ctx.fillRect(ex, basis - 90, ew * effic, 10);
    ctx.fillStyle = 'rgba(216,242,232,0.7)'; ctx.font = '11px "IBM Plex Mono"';
    ctx.fillText('SA : V  =  ' + sav.toFixed(2), ex, basis - 56);

    if (ro) ro.textContent = teGroot
      ? '⚠ too big — the interior is starving. Time for organelles or many cells.'
      : `bigger = more inside per leaky edge → more efficient`;
  };
  runSim(stap);
}

function simFotoCyclus(cv) {
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height;
  const plantX = 110, dierX = w - 110, cy = 92;
  let dag = true, flowTop = 0, flowBot = 0, o2 = 0.5;
  const btn = document.getElementById('foto-dag-c');
  if (btn) btn.onclick = () => { dag = !dag; btn.classList.toggle('actief', !dag); };
  const ro = document.getElementById('cyclus-readout');
  const K = 5;

  const cel = (x, kleur, label) => {
    ctx.fillStyle = hexAlpha(kleur, 0.14);
    ctx.beginPath(); ctx.arc(x, cy, 34, 0, TAU); ctx.fill();
    ctx.strokeStyle = hexAlpha(kleur, 0.6); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, cy, 34, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(216,242,232,0.7)'; ctx.font = '10px "IBM Plex Mono"'; ctx.textAlign = 'center';
    ctx.fillText(label, x, cy + 50); ctx.textAlign = 'left';
  };
  const langs = (x0, x1, y, flow, kleur, atomen) => {
    for (let i = 0; i < K; i++) {
      const f = (flow + i / K) % 1;
      molecuul(ctx, x0 + (x1 - x0) * f, y, kleur, atomen);
    }
  };

  const stap = () => {
    if (dag) flowTop += 0.004;     // fotosynthese-output stroomt alleen overdag
    flowBot += 0.004;              // ademhaling gaat dag én nacht door
    o2 = clamp01(o2 + (dag ? 0.0016 : -0.0016));
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(3,20,26,0.5)'; ctx.fillRect(0, 0, w, h);
    // bovenste baan: plant → dier (O₂ + glucose), alleen overdag zichtbaar
    if (dag) {
      langs(plantX + 34, dierX - 34, cy - 30, flowTop, '#bfe9ff', [[-4, 0], [4, 0]]);
      langs(plantX + 34, dierX - 34, cy - 44, (flowTop + 0.5) % 1, '#ffd970', [[0, 0], [-3, -3], [3, 3]]);
    }
    // onderste baan: dier → plant (CO₂ + H₂O), altijd
    langs(dierX - 34, plantX + 34, cy + 30, flowBot, '#9fb8b4', [[-4, 0], [4, 0], [0, -5]]);
    langs(dierX - 34, plantX + 34, cy + 44, (flowBot + 0.5) % 1, '#6db4ff', [[0, -4], [-4, 3], [4, 3]]);
    cel(plantX, '#6fdc7f', 'plant cell'); cel(dierX, '#45ffc7', 'animal cell');
    // O₂-balk
    ctx.fillStyle = 'rgba(216,242,232,0.15)'; ctx.fillRect(12, h - 16, w - 24, 6);
    ctx.fillStyle = '#bfe9ff'; ctx.fillRect(12, h - 16, (w - 24) * o2, 6);
    if (ro) ro.textContent = `${dag ? '☀ day' : '🌙 night'}  ·  atmospheric O₂ ${Math.round(o2 * 100)}%` + (dag ? ' ▲' : ' ▼');
  };
  runSim(stap);
}

// ─────────────────────────────────────────────────────────────
//  ENDOSYMBIOSIS — uitleg + "verteren of houden"-keuzesimulatie
// ─────────────────────────────────────────────────────────────
function endosymbiosePagina() {
  return `
  <div class="ent-wrap">
    <h1 class="ent-titel">Endosymbiosis</h1>
    <p class="ent-lead">About two billion years ago a cell swallowed a smaller bacterium — and, instead of
    digesting it, <em>kept it alive</em>. The bacterium was brilliant at making energy with oxygen. The host
    fed and sheltered it; the guest paid rent in ATP. That partnership became the <b>mitochondrion</b> in
    nearly every complex cell alive today — including yours.</p>

    <section class="ent-sec">
      <h3>1 · A guest worth keeping</h3>
      <p>A big, clumsy host cell engulfs a small aerobic bacterium that turns food into ATP far more
      efficiently than the host ever could. Normally a swallowed cell is broken down for parts. But what if
      you didn’t?</p>
    </section>

    <section class="ent-sec">
      <h3>2 · Digest it, or keep it?</h3>
      <p>You’ve just engulfed it. Choose its fate and watch the energy you’ll have gained over the
      generations that follow.</p>
      <div class="ent-sim">
        <canvas data-sim="endo" width="560" height="210"></canvas>
        <div class="ent-knoppen">
          <button class="knop endo-knop" data-keuze="digest">🍽 Digest it</button>
          <button class="knop endo-knop" data-keuze="keep">🤝 Keep it</button>
          <span id="endo-readout" class="ent-readout"></span>
        </div>
      </div>
      <p class="ent-cap">A meal is eaten once. A partner pays you back every generation, forever.</p>
    </section>

    <section class="ent-sec">
      <h3>3 · The deal that stuck</h3>
      <p>Generation after generation, host and guest became inseparable — the guest even handed most of its
      genes to the host for safekeeping. The same thing happened a second time when a cell kept a
      photosynthetic <b>cyanobacterium</b>: that became the <b>chloroplast</b>. Two of life’s greatest
      upgrades came not from competition, but from cooperation.</p>
    </section>

    <section class="ent-sec">
      <h3>4 · How we know it really happened</h3>
      <p>Mitochondria and chloroplasts still carry their <b>own DNA</b>, are wrapped in a <b>double membrane</b>
      (the inner one was the bacterium’s), and <b>divide on their own</b>, like the free-living bacteria they
      once were. The evidence is hiding inside every one of your cells.</p>
    </section>

    <section class="ent-sec">
      <h3>5 · In the game</h3>
      <p>This is exactly your <b>engulf</b> and <b>digestion</b> mechanic. Swallowing a cell and digesting it is
      a one-off meal. The <b>mitochondrion</b> and <b>chloroplast</b> organelles are the partnership kept — a
      permanent jump in energy. With a <b>nucleus</b> you can earn them the way it really happened: engulf the
      same kind of cell three times and one survives inside you, as a chloroplast, mitochondrion or chemoplast.
      (You can also evolve them the slow way, by living two generations with their simpler forerunner.)</p>
    </section>
  </div>`;
}

function simEndo(cv) {
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height;
  const gx = 180, gw = w - gx - 18, gy = 14, gh = h - 54;
  const T = 30;
  const digest = t => Math.min(t, 2) / 2 * 30;   // eenmalige piek, daarna vlak
  const keep = t => 2 + t * 4.5;                  // klein begin, blijft stijgen
  const maxY = keep(T);
  let keuze = null, cursor = 0, tijd = 0;
  const knoppen = document.querySelectorAll('#wiki-inhoud .endo-knop');
  const kies = (k) => { keuze = k; cursor = 0; knoppen.forEach(b => b.classList.toggle('actief', b.dataset.keuze === k)); };
  knoppen.forEach(b => b.addEventListener('click', () => kies(b.dataset.keuze)));

  const px = t => gx + (t / T) * gw;
  const py = v => gy + gh - (v / maxY) * gh;

  const stap = () => {
    tijd += 1 / 60;
    if (keuze) cursor = Math.min(T, cursor + (T / 6) / 60);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(3,20,26,0.5)'; ctx.fillRect(0, 0, w, h);

    // ── links: gastheer met opgeslokte bacterie ──
    const hcx = 88, hcy = h / 2, hr = 46;
    ctx.fillStyle = 'rgba(127,212,192,0.10)';
    ctx.beginPath(); ctx.arc(hcx, hcy, hr, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(127,212,192,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(hcx, hcy, hr, 0, TAU); ctx.stroke();
    if (keuze !== 'digest' || cursor < 2) {
      // de bacterie (verdwijnt bij verteren)
      const puls = 1 + 0.12 * Math.sin(tijd * 4);
      const bg = keuze === 'digest' ? Math.max(0, 1 - cursor / 2) : 1;
      ctx.fillStyle = hexAlpha('#ff8f7a', 0.85 * bg);
      ctx.beginPath(); ctx.ellipse(hcx + 10, hcy - 4, 13 * puls, 8 * puls, 0.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = hexAlpha('#fff', 0.4 * bg); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(hcx + 4, hcy - 8); ctx.lineTo(hcx + 4, hcy); ctx.stroke();
    }
    // ATP-vonkjes bij "keep"
    if (keuze === 'keep') {
      ctx.fillStyle = '#ffc14d';
      for (let i = 0; i < 4; i++) {
        const ph = (tijd * 0.8 + i / 4) % 1;
        ctx.globalAlpha = 1 - ph;
        ctx.beginPath(); ctx.arc(hcx + 10, hcy - 4 - ph * 34, 2.4, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = 'rgba(216,242,232,0.6)'; ctx.font = '10px "IBM Plex Mono"'; ctx.textAlign = 'center';
    ctx.fillText('your cell', hcx, hcy + hr + 16); ctx.textAlign = 'left';

    // ── rechts: cumulatieve ATP over generaties ──
    ctx.strokeStyle = 'rgba(216,242,232,0.18)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx, gy + gh); ctx.lineTo(gx + gw, gy + gh); ctx.stroke();
    ctx.fillStyle = 'rgba(216,242,232,0.45)'; ctx.font = '10px "IBM Plex Mono"';
    ctx.fillText('total ATP', gx + 2, gy + 8); ctx.fillText('generations →', gx + gw - 80, gy + gh + 14);

    const lijn = (fn, kleur, sterk) => {
      ctx.strokeStyle = sterk ? kleur : hexAlpha(kleur, 0.28);
      ctx.lineWidth = sterk ? 2.6 : 1.5;
      ctx.beginPath();
      const eind = keuze ? cursor : T;
      for (let t = 0; t <= eind; t += 0.5) { const x = px(t), y = py(fn(t)); t === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
      ctx.stroke();
    };
    lijn(digest, '#ff9d5c', keuze === 'digest');
    lijn(keep, '#45ffc7', keuze === 'keep');
    // labels aan de lijnuiteinden
    ctx.font = '10px "IBM Plex Mono"';
    ctx.fillStyle = hexAlpha('#ff9d5c', keuze === 'digest' ? 1 : 0.4); ctx.fillText('digest', px(T) - 36, py(digest(T)) - 4);
    ctx.fillStyle = hexAlpha('#45ffc7', keuze === 'keep' ? 1 : 0.4); ctx.fillText('keep', px(T) - 28, py(keep(T)) + 12);

    const ro = document.getElementById('endo-readout');
    if (ro) ro.textContent = !keuze ? 'Engulfed! Now choose its fate.'
      : keuze === 'digest' ? 'One good meal — then it’s gone.'
      : 'A partnership: ATP every generation, overtaking a single meal and never stopping.';
  };
  runSim(stap);
}

// ─────────────────────────────────────────────────────────────
//  THE OXYGEN REVOLUTION — stijgende O₂ doet anaëroben uitsterven
// ─────────────────────────────────────────────────────────────
function arbeidsdelingPagina() {
  return `
  <div class="ent-wrap">
    <h1 class="ent-titel">Division of labour</h1>
    <p class="ent-lead">A single cell has to do everything itself: find food, turn it into energy, move, defend
    itself, copy itself. A body does not. In a body, <b>different cells do different jobs</b> — and a cell
    that only has one job can become very, very good at it.</p>

    <section class="ent-sec">
      <h3>1 · Twelve cells, two ways to organise them</h3>
      <p>Below are twelve cells stuck together. Drag the slider. On the left every cell is an all-rounder:
      half its insides make food, half push the body forward. On the right the same twelve cells have split
      into two teams — food makers and swimmers — each packed with a single kind of machinery.</p>
      <div class="ent-sim">
        <canvas data-sim="arbeid" width="560" height="230"></canvas>
        <div class="ent-knoppen">
          <input type="range" id="arbeid-slider" min="0" max="1" step="0.01" value="0.1" class="ent-slider">
          <span id="arbeid-readout" class="ent-readout"></span>
        </div>
      </div>
      <p class="ent-cap">Same cells, same total machinery. The specialised body simply gets more out of it.</p>
    </section>

    <section class="ent-sec">
      <h3>2 · Why specialists win</h3>
      <p>A cell that does two things has to keep two sets of machinery running, in each other’s way, and can
      never be shaped quite right for either. A muscle cell is almost nothing but pulling fibres. A red blood
      cell throws away its own nucleus to make room for more oxygen-carrying protein. A leaf cell is stuffed
      with chloroplasts. None of them could survive alone for a day — and together they outperform any single
      cell by a huge margin.</p>
      <p>Cells of one kind also work best <b>side by side</b>. That is what a tissue is: muscle next to muscle,
      so the pull adds up; gut lining next to gut lining, so nothing leaks through.</p>
    </section>

    <section class="ent-sec">
      <h3>3 · The price</h3>
      <p>Specialists depend on each other. Take the swimmers away and the food makers drift; take the food
      makers away and the swimmers starve. And there is a deeper catch: every body, however complicated, has to
      get through a moment when it is <b>one cell</b> again. You started as a single fertilised egg. That one
      cell had to carry the plan for all the others — and stay alive on its own while it began to build them.</p>
      <p>All your cells have the same DNA. What makes a nerve cell different from a skin cell is which genes are
      switched on. Real life found this trick many times: in animals, in plants, in fungi, in seaweeds. The
      green alga <i>Volvox</i> is the simplest version — a ball of a few thousand swimmer cells with a handful
      of big reproductive cells inside, and nothing else.</p>
    </section>

    <section class="ent-sec">
      <h3>4 · In the game</h3>
      <p>With a <b>binding agent</b> your cells stay together as a colony of identical cells. At five cells you
      can become <b>multicellular</b>, and the editor gains two tabs. On <b>Cell Types</b> you copy a cell and
      strip it down to one task: the fewer different organelles it carries, the higher its specialisation and
      the harder it works (up to +50%). On <b>Body Plan</b> you decide where each cell goes; cells next to
      their own kind gain a little more.</p>
      <p>Cell 1 of your plan is the cell you start every life as. It has to survive alone and gather enough to
      grow cell 2 — so do not make it a helpless specialist. That is the same problem every egg has solved.</p>
    </section>
  </div>`;
}

function simArbeid(cv) {
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height;
  const slider = document.getElementById('arbeid-slider');
  const ro = document.getElementById('arbeid-readout');
  // twaalf cellen in een hexcluster; links de voedselmakers, rechts de zwemmers
  const plekken = [];
  for (let q = -2; q <= 2; q++) for (let r = -1; r <= 1; r++) {
    if (Math.abs(q + r * 0.5) > 1.8) continue;
    plekken.push({ x: (q + r * 0.5) * 44, y: r * 38 });
  }
  plekken.sort((a, b) => a.x - b.x);
  const cellen = plekken.slice(0, 12).map((p, i, alle) => ({ ...p, team: i < alle.length / 2 ? 0 : 1, fase: i * 1.7 }));
  const GROEN = [143, 212, 106], BLAUW = [127, 196, 255], GRIJS = [150, 190, 180];
  const meng = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
  let t = 0;
  const stap = () => {
    t += 1 / 60;
    const s = slider ? parseFloat(slider.value) : 0.1;
    const bonus = 0.5 * s + 0.1 * s; // specialisatie + buren van hetzelfde soort
    ctx.clearRect(0, 0, w, h);
    const cx = 175, cy = h / 2 - 4;
    // zwemmers duwen het lichaam: meer specialisatie = meer golf
    for (const c of cellen) {
      const kleur = meng(GRIJS, c.team === 0 ? GROEN : BLAUW, s);
      const x = cx + c.x + Math.sin(t * (1 + bonus * 2)) * 2 * (1 + s * 3), y = cy + c.y;
      if (c.team === 1) {
        ctx.strokeStyle = meng(GRIJS, BLAUW, s);
        ctx.globalAlpha = 0.25 + 0.6 * s;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 16, y);
        for (let k = 1; k <= 6; k++) ctx.lineTo(x + 16 + k * 5, y + Math.sin(t * 9 + k + c.fase) * (2 + 5 * s) * (k / 6));
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.beginPath(); ctx.arc(x, y, 19, 0, TAU);
      ctx.fillStyle = kleur; ctx.globalAlpha = 0.22; ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = kleur; ctx.lineWidth = 1.8; ctx.stroke();
      // inhoud: twee soorten gereedschap die langzaam één soort worden
      for (let k = 0; k < 4; k++) {
        const a = TAU * k / 4 + c.fase;
        const groenDeel = c.team === 0 ? (k < 2 + 2 * s) : (k < 2 - 2 * s);
        ctx.fillStyle = groenDeel ? `rgb(${GROEN.join(',')})` : `rgb(${BLAUW.join(',')})`;
        ctx.beginPath(); ctx.arc(x + Math.cos(a) * 8, y + Math.sin(a) * 8, 3.4, 0, TAU); ctx.fill();
      }
    }
    // balken: opbrengst van hetzelfde aantal cellen
    const bx = 372, breed = 150;
    const balk = (y, label, kleur) => {
      ctx.fillStyle = 'rgba(216,242,232,0.6)';
      ctx.font = '12px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(label, bx, y - 8);
      ctx.fillStyle = 'rgba(216,242,232,0.1)';
      ctx.fillRect(bx, y, breed, 12);
      ctx.fillStyle = kleur;
      ctx.fillRect(bx, y, breed * (1 + bonus) / 1.6, 12);
      ctx.strokeStyle = 'rgba(216,242,232,0.35)';
      ctx.beginPath(); ctx.moveTo(bx + breed / 1.6, y - 3); ctx.lineTo(bx + breed / 1.6, y + 15); ctx.stroke();
    };
    balk(70, 'Food made', `rgb(${GROEN.join(',')})`);
    balk(130, 'Thrust', `rgb(${BLAUW.join(',')})`);
    ctx.fillStyle = 'rgba(216,242,232,0.4)';
    ctx.font = '10px "IBM Plex Mono", monospace';
    ctx.fillText('| = twelve all-rounders', bx, 172);
    if (ro) ro.textContent = s < 0.15 ? 'twelve all-rounders' : s > 0.85 ? `two teams of specialists · +${Math.round(bonus * 100)}%` : `+${Math.round(bonus * 100)}% from the same cells`;
  };
  runSim(stap);
}

// ─────────────────────────────────────────────────────────────
//  THE PRICE OF BEING BIG — wat een lichaam wint en wat het kost
// ─────────────────────────────────────────────────────────────
function grootPagina() {
  return `
  <div class="ent-wrap">
    <h1 class="ent-titel">The price of being big</h1>
    <p class="ent-lead">Bodies appeared on Earth more than a billion years after the first cells, and they did
    not replace them. Count the living things in a drop of seawater today and almost all of them are still
    single cells. Being a body is <b>one way to live, with its own gains and its own bill</b>.</p>

    <section class="ent-sec">
      <h3>1 · A bite is not the end</h3>
      <p>Press the button to send a hunter at both of them. The single cell on the left is one bite. The body
      on the right loses the cell the hunter reaches, and the rest swims on and grows it back.</p>
      <div class="ent-sim">
        <canvas data-sim="hap" width="560" height="220"></canvas>
        <div class="ent-knoppen">
          <button id="hap-knop" class="knop">Send a hunter</button>
          <span id="hap-readout" class="ent-readout"></span>
        </div>
      </div>
      <p class="ent-cap">A starfish regrows an arm, a lizard a tail, a sponge pushed through a sieve pulls
      itself back together. A body can afford to lose a part.</p>
    </section>

    <section class="ent-sec">
      <h3>2 · What a body wins</h3>
      <p><b>It is too big to swallow.</b> Most hunting in the sea of single cells is swallowing: whatever is
      one and a half times your size can take you whole. A body is out of that game. <b>It can swallow almost
      anything itself.</b> And <b>its cells can specialise</b>: food makers that only make food, swimmers that
      only swim, each better at its one job than an all-rounder could be.</p>
    </section>

    <section class="ent-sec">
      <h3>3 · What it pays</h3>
      <p><b>It has to eat a lot.</b> Fifteen cells burn fifteen cells' worth of food, and a compact body has
      little outside to take food in with. That is the same surface-against-volume problem a big cell has,
      one level up. It is why big animals have guts, gills and lungs: folded-up surface on the inside.</p>
      <p><b>It starts every life as one cell.</b> An egg, a seed, a spore. For that first stretch a body has
      none of its advantages, and most young never make it.</p>
      <p><b>It reproduces slowly.</b> A bacterium can divide every twenty minutes. A body first has to grow.
      When the sea changes fast, the small and quick adapt first.</p>
      <p>So the sea stays full of single cells, living next to the bodies, eating what bodies cannot reach
      and being eaten by them.</p>
    </section>

    <section class="ent-sec">
      <h3>4 · Shape is a way of life</h3>
      <p>Once there are bodies, their shape says how they live. A flat sheet puts every cell in the light:
      that is a leaf, and a seaweed. A long thread sweeps a lot of water for food. A tight ball keeps its
      inside safe. And a body with a front, a mouth at that front and something to swim with behind is a
      hunter, the plan of every worm, fish and fly.</p>
    </section>

    <section class="ent-sec">
      <h3>5 · In the game</h3>
      <p>Your body is made of separate cells. A hunter's bite or spike takes <b>the cell it reaches</b>, a
      piece that is cut off from the rest is lost, and missing cells grow back in the order of your
      <b>Body Plan</b>. Whether a wound is deadly depends on what it took: the cells that feed you, or ones
      you can miss. So it matters where each cell sits. The top of the plan is your front.</p>
      <p>From about generation 8 rival species become bodies too: mats, clumps, chains and mouths. With a soft
      membrane you can bite cells off them. And your population is counted the way theirs is: the report
      shows what share of each food source in your sea is yours.</p>
    </section>
  </div>`;
}

function simHap(cv) {
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height;
  const knop = document.getElementById('hap-knop');
  const ro = document.getElementById('hap-readout');
  const maat = 21;
  const hex = [[0, 0], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1], [2, -1], [1, 1], [-1, 2], [-2, 1], [-1, -1]];
  const lijf = hex.map(([q, r], i) => ({ x: 395 + maat * 1.73 * (q + r / 2), y: 105 + maat * 1.5 * r, leeft: true, groei: 1, i }));
  let los = { leeft: true, groei: 1 };
  let jager = null, t = 0, wacht = 0;
  const start = () => { if (!jager) { jager = { x: -30, fase: 'komt' }; } };
  if (knop) knop.onclick = start;
  const cirkel = (x, y, r, kleur, vul) => {
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = kleur; ctx.globalAlpha = vul; ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = kleur; ctx.lineWidth = 1.8; ctx.stroke();
  };
  const stap = () => {
    t += 1 / 60;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(216,242,232,0.5)';
    ctx.font = '12px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('a single cell', 130, 204);
    ctx.fillText('a body of twelve', 395, 204);
    // de losse cel
    if (los.leeft) cirkel(130, 105 + Math.sin(t * 1.3) * 3, 20 * los.groei, '#45ffc7', 0.22);
    // het lichaam
    for (const c of lijf) {
      if (!c.leeft) {
        ctx.setLineDash([3, 5]); ctx.strokeStyle = 'rgba(69,255,199,0.3)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(c.x, c.y, maat * 0.86, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        continue;
      }
      cirkel(c.x + Math.sin(t * 1.1 + c.i) * 1.2, c.y, maat * 0.88 * c.groei, c.i % 3 === 0 ? '#ffd970' : '#45ffc7', 0.22);
      if (c.groei < 1) c.groei = Math.min(1, c.groei + 0.012);
    }
    // de jager: eerst langs de losse cel, dan naar het lichaam
    if (jager) {
      if (jager.fase === 'komt') {
        jager.x += 2.6;
        if (los.leeft && jager.x > 100) { los.leeft = false; }
        if (jager.x > 322) { jager.fase = 'bijt'; wacht = 0; }
      } else if (jager.fase === 'bijt') {
        wacht += 1 / 60;
        if (wacht > 0.5) {
          const doel = lijf.filter(c => c.leeft).sort((a, b) => a.x - b.x)[0];
          if (doel) { doel.leeft = false; doel.groei = 0.2; doel.terug = t + 2.2; }
          jager.fase = 'weg';
        }
      } else {
        jager.x -= 2.2;
        if (jager.x < -40) { jager = null; }
      }
      if (jager) {
        cirkel(jager.x, 105, 24, '#ff7f9e', 0.25);
        ctx.strokeStyle = '#ff7f9e'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(jager.x, 105, 27, -0.8, 0.8); ctx.stroke();
      }
    }
    // aangroeien
    for (const c of lijf) if (!c.leeft && c.terug && t > c.terug) { c.leeft = true; c.terug = 0; }
    if (!los.leeft && !jager) { los.dood = (los.dood || 0) + 1 / 60; if (los.dood > 3.5) { los = { leeft: true, groei: 1 }; } }
    const n = lijf.filter(c => c.leeft).length;
    if (ro) ro.textContent = !los.leeft ? `single cell: eaten  ·  body: ${n} of 12 cells${n < 12 ? ', growing back' : ', whole again'}` : `single cell: alive  ·  body: ${n} of 12 cells`;
  };
  runSim(stap);
}

function zuurstofPagina() {
  return `
  <div class="ent-wrap">
    <h1 class="ent-titel">The Oxygen Revolution</h1>
    <p class="ent-lead">For life’s first billion years there was almost no free oxygen, and the cells of the
    time were <b>anaerobes</b> — to them, oxygen was a <em>poison</em>. Then photosynthesis flooded the seas
    and sky with it. Most of that early life died in the <b>Great Oxidation Event</b>. But a few learned to
    <em>use</em> oxygen — and unlocked far more energy than ever before.</p>

    <section class="ent-sec">
      <h3>1 · A world turning toxic</h3>
      <p>Watch oxygen rise. While the world is anoxic, anaerobes (purple) thrive. As oxygen climbs past what
      they can stand, they die off — while the oxygen-users (blue) multiply to fill the world. Nobody chose
      this; the environment changed, and life that fit the new world won.</p>
      <div class="ent-sim">
        <canvas data-sim="zuurstof" width="560" height="210"></canvas>
        <div class="ent-knoppen">
          <button id="o2-replay" class="knop">↻ Replay</button>
          <span id="o2-readout" class="ent-readout"></span>
        </div>
      </div>
      <p class="ent-cap">The same oxygen that was poison became the fuel for complex life.</p>
    </section>

    <section class="ent-sec">
      <h3>2 · Why oxygen is worth the risk</h3>
      <p>Burning food <em>with</em> oxygen (aerobic respiration) releases far more energy than fermenting it
      without — roughly fifteen times as much ATP per sugar. That energy windfall paid for everything that
      came after: bigger cells, mitochondria, and eventually animals like us.</p>
    </section>

    <section class="ent-sec">
      <h3>3 · In the game</h3>
      <p>The sea you start in holds only about a third of the oxygen it will end with. Every photosynthesising
      cell — the green rivals, and you, if you build chromatophores or chloroplasts — adds to it, and the
      Report shows the level climbing generation by generation. That is why your <b>metabolosome</b> and
      <b>mitochondrion</b> keep getting stronger as the game goes on. The deep sea and the vents stay
      oxygen-poor refuges where chemosynthesis still rules. And just as on the real Earth, the oxygen wave is
      followed by an <b>ice age</b>.</p>
    </section>
  </div>`;
}

function simZuurstof(cv) {
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height, N = 64;
  const box = { x: 12, y: 12, w: w - 24, hh: h - 54 };
  let cellen, o2, fase;
  const reset = () => {
    o2 = 0; fase = 'rising';
    cellen = Array.from({ length: N }, () => ({
      x: box.x + Math.random() * box.w, y: box.y + Math.random() * box.hh,
      vx: (Math.random() - 0.5) * 20, vy: (Math.random() - 0.5) * 20,
      aer: Math.random() < 0.4, // 40% kan al zuurstof aan
    }));
  };
  reset();
  const btn = document.getElementById('o2-replay');
  if (btn) btn.onclick = reset;
  let holdT = 0;

  const stap = () => {
    const dt = 1 / 60;
    if (fase === 'rising') { o2 = Math.min(1, o2 + dt * 0.07); if (o2 >= 1) { fase = 'hold'; holdT = 0; } }
    else if (fase === 'hold') { holdT += dt; if (holdT > 2.5) reset(); }

    let levend = cellen.filter(c => c.alive !== false);
    for (const c of cellen) {
      if (c.alive === false) continue;
      c.x += c.vx * dt; c.y += c.vy * dt;
      if (c.x < box.x || c.x > box.x + box.w) c.vx *= -1;
      if (c.y < box.y || c.y > box.y + box.hh) c.vy *= -1;
      c.x = clamp(c.x, box.x, box.x + box.w); c.y = clamp(c.y, box.y, box.y + box.hh);
      // anaëroben sterven naarmate O₂ hun grens overschrijdt
      if (!c.aer && o2 > 0.4 && Math.random() < (o2 - 0.4) * 0.9 * dt) c.alive = false;
    }
    // aëroben planten zich voort en vullen de lege ruimte (alleen met genoeg O₂)
    const tel = cellen.filter(c => c.alive !== false);
    if (o2 > 0.35 && tel.length < N && Math.random() < dt * 6) {
      const ouders = tel.filter(c => c.aer);
      if (ouders.length) {
        const p = ouders[(Math.random() * ouders.length) | 0];
        cellen.push({ x: p.x + (Math.random() - 0.5) * 20, y: p.y + (Math.random() - 0.5) * 20, vx: (Math.random() - 0.5) * 20, vy: (Math.random() - 0.5) * 20, aer: true });
      }
    }

    ctx.clearRect(0, 0, w, h);
    // achtergrond verkleurt van bruin-anoxisch naar blauwig-zuurstofrijk
    ctx.fillStyle = `rgb(${Math.round(20 + o2 * 6)}, ${Math.round(26 + o2 * 20)}, ${Math.round(30 + o2 * 30)})`;
    ctx.fillRect(0, 0, w, h);
    let na = 0, naer = 0;
    for (const c of cellen) {
      if (c.alive === false) continue;
      c.aer ? naer++ : na++;
      ctx.fillStyle = c.aer ? '#6db4ff' : '#c79bff';
      ctx.beginPath(); ctx.arc(c.x, c.y, 4, 0, TAU); ctx.fill();
    }
    // O₂-balk
    ctx.fillStyle = 'rgba(216,242,232,0.15)'; ctx.fillRect(12, h - 16, w - 24, 6);
    ctx.fillStyle = '#bfe9ff'; ctx.fillRect(12, h - 16, (w - 24) * o2, 6);
    const ro = document.getElementById('o2-readout');
    const wereld = o2 < 0.25 ? 'anoxic world' : o2 < 0.6 ? 'oxygen rising' : 'aerobic world';
    if (ro) ro.textContent = `O₂ ${Math.round(o2 * 100)}%  ·  ${wereld}  ·  anaerobes ${na} / aerobes ${naer}`;
  };
  runSim(stap);
}

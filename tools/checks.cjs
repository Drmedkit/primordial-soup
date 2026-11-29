// Losse regels die de speelbot niet betrouwbaar raakt — endosymbiose, de planeet, de rivalen
// (niches, gerichte mutaties, nieuwe soorten, uitsterven, gedrag in het water, wat je doodt telt mee),
// verhuizen, redding bij uitsterven, een oude save, de sandbox-link, dat de voorspelling klopt met het zwemmen,
// en de meercellige zee: een lichaam van losse cellen (hap, losraken, honger, teruggroeien), rivalen met een
// lichaam (recepten, de sprong, bijten en gebeten worden) en de laatste stappen van de reis.
// Needs Playwright (npm i playwright) and the game served locally:
//   node tools/serve.cjs            → http://127.0.0.1:5480
// Chrome is started muted and headless. Set OERSOEP_URL to test another address.
//   node tools/checks.cjs
const { chromium } = require('playwright');
const BASE = (process.env.OERSOEP_URL || 'http://127.0.0.1:5480/').replace(/\/?$/, '/');
const uit = [];
const ok = (naam, cond, extra = '') => uit.push(`${cond ? 'OK  ' : 'FOUT'} ${naam}${extra ? ' — ' + extra : ''}`);

(async () => {
  // Playwright's own Chromium if it is installed, otherwise the Chrome on this machine
  const browser = await chromium.launch({ args: ['--mute-audio'] })
    .catch(() => chromium.launch({ args: ['--mute-audio'], channel: 'chrome' }));
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message + ' @ ' + (e.stack || '').split('\n')[1]));
  await page.goto(BASE + '?debug#start', { waitUntil: 'load' });
  await page.waitForTimeout(1000);

  // ── endosymbiose: drie keer dezelfde groene soort opslokken, mét kern ──
  let r = await page.evaluate(async () => {
    const s = window.__spel, w = s.world;
    s.layout = [{ id: 'nucleus', q: 0, r: 0 }, { id: 'cytoplasm', q: 2, r: -1 }, { id: 'metabolosome', q: 2, r: 0 }, { id: 'metabolosome', q: -2, r: 1 }];
    window.__oersoep.startGeneratie();
    const voor = s.voortgang.unlocked.includes('chloroplast');
    for (let i = 0; i < 3; i++) s.world.spelerProoien.push({ species: 'fotofiel', build: { cytoplasm: 2, chromatophore: 2 } });
    await new Promise(res => setTimeout(res, 400));
    return { voor, na: s.voortgang.unlocked.includes('chloroplast'), endo: s.voortgang.endo, engulfs: s.voortgang.engulfs, toast: document.getElementById('lesson-toast').innerText };
  });
  ok('endosymbiose geeft chloroplast', !r.voor && r.na && r.endo.includes('chloroplast') && r.engulfs === 3, JSON.stringify(r));

  // zonder kern gebeurt er niets
  r = await page.evaluate(async () => {
    const s = window.__spel;
    s.voortgang.perSoort = {}; s.voortgang.endo = []; s.voortgang.unlocked = s.voortgang.unlocked.filter(x => x !== 'mitochondrion');
    s.layout = [{ id: 'cytoplasm', q: 0, r: 0 }, { id: 'cytoplasm', q: 1, r: 0 }];
    window.__oersoep.startGeneratie();
    for (let i = 0; i < 3; i++) s.world.spelerProoien.push({ species: 'predax', build: { cytoplasm: 3, metabolosome: 1 } });
    await new Promise(res => setTimeout(res, 400));
    return s.voortgang.unlocked.includes('mitochondrion');
  });
  ok('zonder kern geen endosymbiose', r === false);

  // ── voorspelling = werkelijkheid: glucoseverbruik in rust ──
  r = await page.evaluate(async () => {
    const s = window.__spel;
    s.layout = [{ id: 'cytoplasm', q: 0, r: 0 }, { id: 'cytoplasm', q: 1, r: 0 }, { id: 'cytoplasm', q: 0, r: 1 }, { id: 'metabolosome', q: -1, r: 0 }, { id: 'metabolosome', q: 1, r: -1 }];
    window.__oersoep.startGeneratie();
    const p = s.player;
    // lege zee: geen wolk om in te drijven en geen buur die bijt, anders meet je iets anders
    s.world.clouds = []; s.world.cells = [p];
    p.comp.glucose = p.stats.storage; p.comp.atp = p.stats.storage;
    const g0 = p.comp.glucose, t0 = s.eff.tijd;
    await new Promise(res => setTimeout(res, 6000));
    const dt = s.eff.tijd - t0;
    return { voorspeld: +p.stats.glucoseRust.toFixed(4), gemeten: +((g0 - p.comp.glucose) / dt).toFixed(4), maximaal: +p.stats.glucoseUit.toFixed(4), atp: +(p.comp.atp / p.stats.storage).toFixed(2) };
  });
  ok('glucoseverbruik in rust klopt met de voorspelling', Math.abs(r.gemeten - r.voorspeld) < r.voorspeld * 0.2 && r.gemeten < r.maximaal * 0.6, JSON.stringify(r));

  // ── planeet: glucose daalt, zuurstof stijgt, ijstijd wordt aangekondigd en komt ──
  r = await page.evaluate(async () => {
    const pl = await import('./js/planeet.js');
    const ae = await import('./js/autoevo.js');
    const planeet = pl.nieuwePlaneet();
    const species = ae.initSpeciesState(planeet);
    const log = [];
    let heel = true, minS = 99, maxS = 0;
    for (let g = 1; g <= 22; g++) {
      const { regels } = pl.stapPlaneet(planeet, species, 'scientist', g);
      const rap = ae.stepGeneration(species, { patchId: 'getijdenpoel', build: { cytoplasm: 3 } }, planeet);
      log.push({ g, glu: +planeet.glucose.toFixed(2), o2: +planeet.zuurstof.toFixed(2), ev: planeet.event ? planeet.event.type : planeet.aangekondigd ? '(' + planeet.aangekondigd + ')' : '', n: regels.length, mut: rap.mutaties.length });
      const riv = ae.rivalen(species);
      minS = Math.min(minS, riv.length); maxS = Math.max(maxS, riv.length);
      for (const { st } of riv) {
        if (!st.build.cytoplasm || Object.values(st.populaties).some(v => !Number.isFinite(v) || v < 0)) heel = false;
        if (Object.values(st.gedrag).some(v => !(v >= 0 && v <= 1))) heel = false;
      }
    }
    const tide = pl.patchNu('getijdenpoel', { ...planeet, event: { type: 'ijstijd', over: 2 } });
    const namen = ae.rivalen(species).map(({ st }) => st.naam + ' (' + st.rol + '):' + Object.entries(st.build).map(([k, v]) => v + k.slice(0, 5)).join('+'));
    return { log, ijsZon: tide.ambient.sunlight, ijsTemp: tide.temp, namen, heel, minS, maxS, kern: ae.rivalen(species).filter(({ st }) => st.build.nucleus).length };
  });
  const L = r.log;
  ok('glucose daalt tot de bodem', L[0].glu < 1 && L[21].glu >= 0.3 && L[21].glu < 0.5, `gen1 ${L[0].glu} → gen22 ${L[21].glu}`);
  ok('zuurstof stijgt', L[21].o2 > L[0].o2 + 0.3, `gen1 ${L[0].o2} → gen22 ${L[21].o2}`);
  ok('ijstijd aangekondigd en gekomen', L.some(x => x.ev === '(ijstijd)') && L.some(x => x.ev === 'ijstijd'), L.filter(x => x.ev).map(x => `${x.g}:${x.ev}`).join(' '));
  ok('ijstijd halveert zon en koelt af', r.ijsZon === 0.5 && r.ijsTemp === 14, `zon ${r.ijsZon} temp ${r.ijsTemp}`);
  ok('rivalen muteren, blijven heel en met 4 tot 8 soorten', L.reduce((s, x) => s + x.mut, 0) >= 8 && r.heel && r.minS >= 4 && r.maxS <= 8,
    `${L.reduce((s, x) => s + x.mut, 0)} regels in 22 generaties · soorten ${r.minS}–${r.maxS} · eukaryoten: ${r.kern} · ${r.namen.join(' | ').slice(0, 330)}`);

  // ── niches volgen de zee ──
  r = await page.evaluate(async () => {
    const pl = await import('./js/planeet.js');
    const ae = await import('./js/autoevo.js');
    const planeet = pl.nieuwePlaneet();
    const species = ae.initSpeciesState(planeet);
    const cap = (pid, p, n) => (ae.nicheOverzicht(species, pid, p).find(x => x.id === n) || { cap: 0 }).cap;
    return {
      licht: cap('getijdenpoel', planeet, 'licht'), lichtIjs: cap('getijdenpoel', { ...planeet, event: { type: 'ijstijd', over: 2 } }, 'licht'),
      glu: cap('getijdenpoel', planeet, 'glucose'), gluLaat: cap('getijdenpoel', { ...planeet, glucose: 0.3 }, 'glucose'),
      sulf: cap('schemerzone', planeet, 'sulfide'), sulfUit: cap('schemerzone', { ...planeet, event: { type: 'uitbarsting', over: 2 } }, 'sulfide'),
      ijzer: cap('kustwater', planeet, 'ijzer'), ijzerMet: cap('kustwater', { ...planeet, event: { type: 'meteoor', pid: 'kustwater', over: 2 } }, 'ijzer'),
      houders: ae.nicheOverzicht(species, 'getijdenpoel', planeet).map(n => n.id + ':' + n.houders.map(h => h.naam.split(' ')[0]).join('/')).join(' '),
    };
  });
  ok('niches volgen de zee: ijstijd, glucose, uitbarsting, meteoriet',
    r.lichtIjs === r.licht / 2 && r.gluLaat < r.glu * 0.35 && r.sulfUit > r.sulf * 2 && r.ijzerMet > r.ijzer * 3, JSON.stringify(r));

  // ── gericht: als de glucose opraakt gaan grazers van iets anders leven ──
  r = await page.evaluate(async () => {
    const pl = await import('./js/planeet.js');
    const ae = await import('./js/autoevo.js');
    let om = 0; const wat = [];
    for (let run = 0; run < 6; run++) {
      const planeet = pl.nieuwePlaneet();
      const species = ae.initSpeciesState(planeet);
      planeet.glucose = 0.25; planeet.zuurstof = 0.9;
      for (let g = 1; g <= 10; g++) ae.stepGeneration(species, { patchId: 'getijdenpoel', build: { cytoplasm: 3 } }, planeet);
      const st = species.glucivorus;
      if (!st || st.rol !== 'glucose') om++;
      wat.push(st ? st.rol + ':' + Object.keys(st.build).join('+') : 'extinct');
    }
    return { om, wat };
  });
  ok('grazers passen zich aan als de glucose op is', r.om >= 4, `${r.om}/6 · ${r.wat.join(' | ').slice(0, 260)}`);

  // ── uitsterven → fossiel, en te weinig soorten → een nieuwe tak ──
  r = await page.evaluate(async () => {
    const pl = await import('./js/planeet.js');
    const ae = await import('./js/autoevo.js');
    const planeet = pl.nieuwePlaneet();
    const species = ae.initSpeciesState(planeet);
    for (const k of Object.keys(species.ferrugo.populaties)) species.ferrugo.populaties[k] = 0;
    delete species.sulfurix;
    const regels = [];
    let nieuw = null;
    for (let g = 1; g <= 4; g++) {
      const rap = ae.stepGeneration(species, { patchId: 'getijdenpoel', build: { cytoplasm: 3 } }, planeet);
      regels.push(...rap.verschuivingen, ...rap.mutaties);
      nieuw = nieuw || rap.mutaties.find(m => /new species/.test(m));
    }
    return { weg: !species.ferrugo, fossiel: species._meta.fossielen.map(f => f.naam), uit: regels.find(m => /Ferrugo vorax is extinct/.test(m)), nieuw, aantal: ae.rivalen(species).length };
  });
  ok('uitgestorven soort wordt fossiel, een nieuwe tak vult het gat', r.weg && r.fossiel.includes('Ferrugo vorax') && !!r.uit && !!r.nieuw && r.aantal >= 4, `${r.aantal} soorten · ${r.nieuw}`);

  // ── wat je in het water doodt gaat van de populatie af ──
  r = await page.evaluate(async () => {
    const pl = await import('./js/planeet.js');
    const ae = await import('./js/autoevo.js');
    const planeet = pl.nieuwePlaneet();
    const basis = ae.initSpeciesState(planeet);
    let som = 0, regel = '';
    for (let i = 0; i < 8; i++) {
      const a = JSON.parse(JSON.stringify(basis)), b = JSON.parse(JSON.stringify(basis));
      ae.stepGeneration(a, { patchId: 'getijdenpoel', build: { cytoplasm: 3 }, zee: {}, doden: 0 }, planeet);
      const rap = ae.stepGeneration(b, { patchId: 'getijdenpoel', build: { cytoplasm: 3 }, zee: { fotofiel: { speler: 5, ander: 0 } }, doden: 5 }, planeet);
      som += a.fotofiel.populaties.getijdenpoel - b.fotofiel.populaties.getijdenpoel;
      regel = rap.verschuivingen.find(m => /You killed 5/.test(m)) || regel;
    }
    return { gemiddeld: som / 8, regel };
  });
  ok('doden in het water tellen mee', r.gemiddeld > 22 && r.gemiddeld < 38 && !!r.regel, `gemiddeld −${r.gemiddeld.toFixed(1)} · ${r.regel}`);

  // ── gedrag in het water: een jager gaat op zijn prooi af, een bange prooi vlucht, een drijver drijft ──
  r = await page.evaluate(async () => {
    const { Cell } = await import('./js/cell.js');
    const w = window.__spel.world;
    const patch = w.patch;
    const p = w.player;
    const maak = (build, x, y, soort, gedrag) => {
      const c = new Cell(build, 'single', p.x + x, p.y + y, { species: soort, gedrag, patch });
      c.comp.atp = c.stats.storage; c.comp.glucose = c.stats.storage; c.vx = c.vy = 0;
      return c;
    };
    const oud = w.cells;
    const jager = maak({ cytoplasm: 4, pilus: 1, flagellum: 1 }, 3000, 0, 'tA', { agressie: 0.9, angst: 0.1, activiteit: 0.8 });
    const prooi = maak({ cytoplasm: 3 }, 3200, 0, 'tB', { agressie: 0, angst: 0.8, activiteit: 0.5 });
    const drijver = maak({ cytoplasm: 2, chromatophore: 2 }, 6000, 0, 'tD', { agressie: 0, angst: 0.5, activiteit: 0 });
    w.cells = [p, jager, prooi, drijver];
    for (let i = 0; i < 30; i++) for (const c of [jager, prooi, drijver]) w.aiSteer(c, 0.016);
    w.cells = oud;
    return { jager: +jager.vx.toFixed(1), prooi: +prooi.vx.toFixed(1), drijver: +Math.hypot(drijver.vx, drijver.vy).toFixed(2) };
  });
  ok('gedrag: jager jaagt, bange prooi vlucht, drijver drijft', r.jager > 5 && r.prooi > 5 && r.drijver < 0.5, JSON.stringify(r));

  // ── verhuizen neemt een derde van de populatie mee ──
  r = await page.evaluate(async () => {
    const ae = await import('./js/autoevo.js');
    const species = ae.initSpeciesState();
    species.player.populaties.getijdenpoel = 200;
    const mee = ae.migreerSpeler(species, 'getijdenpoel', 'kustwater');
    return { mee, van: species.player.populaties.getijdenpoel, naar: species.player.populaties.kustwater };
  });
  ok('verhuizen: derde gaat mee', r.mee === 70 && r.van === 130 && r.naar === 70, JSON.stringify(r));

  // ── redding bij uitsterven (Scientist) en echte uitsterving (Survivor) ──
  r = await page.evaluate(async () => {
    const s = window.__spel;
    for (const k of Object.keys(s.species.player.populaties)) s.species.player.populaties[k] = 0;
    s.species.player.populaties[s.patchId] = 25;
    s.player.takeDamage(99999, 'honger');
    await new Promise(res => setTimeout(res, 500));
    return { titel: document.getElementById('dood-titel').textContent, pop: s.species.player.populaties[s.patchId], save: !!localStorage.getItem('oersoep-save-v1'), opnieuw: document.getElementById('btn-opnieuw').style.display !== 'none', tekst: document.getElementById('dood-oorzaak').textContent.slice(0, 160) };
  });
  ok('Scientist: bijna uitgestorven, spel blijft', r.titel === 'NEARLY EXTINCT' && r.pop === 40 && r.save && r.opnieuw, JSON.stringify(r));
  await page.click('#btn-opnieuw'); await page.waitForTimeout(500);
  r = await page.evaluate(async () => {
    const s = window.__spel;
    s.difficulty = 'survivor';
    for (const k of Object.keys(s.species.player.populaties)) s.species.player.populaties[k] = 0;
    s.species.player.populaties[s.patchId] = 25;
    s.player.takeDamage(99999, 'honger');
    await new Promise(res => setTimeout(res, 500));
    return { titel: document.getElementById('dood-titel').textContent, save: !!localStorage.getItem('oersoep-save-v1') };
  });
  ok('Survivor: echt uitgestorven', r.titel === 'EXTINCT' && !r.save, JSON.stringify(r));

  // ── een save van vóór de niches (versie 2) laadt nog: soorten krijgen gedrag, tolerantie en een rol ──
  await page.goto(BASE + '?debug#start', { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    window.__oersoep.bewaar();
    const d = JSON.parse(localStorage.getItem('oersoep-save-v1'));
    d.versie = 2; d.generatie = 6;
    delete d.species._meta;
    for (const st of Object.values(d.species)) { delete st.gedrag; delete st.tolerance; delete st.rol; delete st.ink; delete st.mp; delete st.sinds; delete st.pas; }
    localStorage.setItem('oersoep-save-v1', JSON.stringify(d));
  });
  await page.goto(BASE + '?debug', { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.evaluate(() => document.getElementById('btn-verder').click());
  await page.waitForTimeout(1500);
  r = await page.evaluate(async () => {
    const s = window.__spel;
    const ae = await import('./js/autoevo.js');
    const riv = ae.rivalen(s.species);
    window.__oersoep.celDeelt();
    await new Promise(res => setTimeout(res, 600));
    return { gen: s.generatie, status: s.status, aantal: riv.length, goed: riv.every(({ st }) => st.gedrag && st.tolerance && st.rol), cellen: s.world.cells.length, rapport: (s.rapport.mutaties.length + s.rapport.verschuivingen.length) >= 0 };
  });
  ok('oude save laadt en speelt door', r.gen === 6 && r.aantal === 5 && r.goed && r.cellen > 3 && r.rapport && r.status === 'editor', JSON.stringify(r));

  // ── sandbox-link: alles vrij ──
  await page.goto(BASE + '?debug#sandbox', { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' }); // alleen de hash veranderde: echt opnieuw laden
  await page.waitForTimeout(1200);
  r = await page.evaluate(() => ({ slot: document.querySelectorAll('.organel-kaart.slot').length, kaarten: document.querySelectorAll('.organel-kaart').length, editor: document.getElementById('editor').classList.contains('open') }));
  ok('sandbox: geen vergrendelde organellen', r.editor && r.slot === 0 && r.kaarten === 19, JSON.stringify(r));

  // ═══════════ de meercellige zee ═══════════
  const LIJF = `
    const cel = extra => [{ id: 'nucleus', q: 0, r: 0 }, { id: 'cytoplasm', q: 2, r: -1 }, { id: 'bindingAgent', q: -2, r: 1 }, ...extra];
    const wacht = ms => new Promise(res => setTimeout(res, ms));
    const groeiVol = async p => { for (let i = 0; i < 25 && !p.lichaamVol(); i++) { p.groeiProgress = 1; p.comp.atp = p.stats.storage; await wacht(50); } };
    const K = { nucleus: 1, bindingAgent: 1 };
    const BEK = { vorm: 'bek', types: [
      { build: { ...K, cytoplasm: 2, lysosome: 1 }, n: 3, plek: 'voor' },
      { build: { ...K, cytoplasm: 1, mitochondrion: 2 }, n: 3, plek: 'midden' },
      { build: { ...K, cytoplasm: 1, flagellum: 2 }, n: 2, plek: 'achter' }] };
    const MAT = { vorm: 'mat', types: [
      { build: { ...K, cytoplasm: 1, chloroplast: 2 }, n: 5, plek: 'midden' },
      { build: { ...K, cytoplasm: 1, mitochondrion: 1 }, n: 2, plek: 'achter' }] };
    const SPIRAAL = [[0, 0], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1], [2, -1], [2, 0], [1, 1], [0, 2], [-1, 2], [-2, 2], [-2, 1], [-2, 0]];
    const groenLijf = n => ({
      types: [
        { kleur: '#45ffc7', layout: cel([{ id: 'chloroplast', q: 2, r: 0 }, { id: 'chloroplast', q: -2, r: 0 }, { id: 'chloroplast', q: 1, r: 1 }]) },
        { kleur: '#ffd970', layout: cel([{ id: 'mitochondrion', q: 2, r: 0 }, { id: 'mitochondrion', q: -2, r: 0 }]) },
        { kleur: '#ff8f7a', layout: cel([{ id: 'flagellum', q: 2, r: 0 }, { id: 'flagellum', q: -2, r: 0 }]) },
      ],
      plan: SPIRAAL.slice(0, n).map(([q, r], i) => ({ t: i % 5 === 4 ? 2 : i % 2, q, r })),
    });`;
  const lijf = code => page.evaluate(`(async () => { ${LIJF}\n${code} })()`);

  await page.goto(BASE + '?debug#start', { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(900);

  // ── een lichaam van losse cellen: hap, reserves, losraken, teruggroeien ──
  r = await lijf(`
    const s = window.__spel, O = window.__oersoep;
    const { bodyStats } = await import('./js/cell.js');
    s.multi = {
      types: [
        { kleur: '#45ffc7', layout: cel([{ id: 'chloroplast', q: 2, r: 0 }, { id: 'mitochondrion', q: -2, r: 0 }]) },
        { kleur: '#ffd970', layout: cel([{ id: 'mitochondrion', q: 2, r: 0 }, { id: 'mitochondrion', q: -2, r: 0 }]) },
        { kleur: '#ff8f7a', layout: cel([{ id: 'pilus', q: 2, r: 0 }]) },
      ],
      // een T: een rij van vijf en een steel van drie; de nek (cel 6) weg = de steel valt mee af
      plan: [[0, 0], [1, 0], [-1, 0], [2, 0], [-2, 0], [0, 1], [-1, 2], [-1, 3]].map(([q, r], i) => ({ t: i >= 6 ? 2 : i % 2, q, r })),
    };
    s.planeet.zuurstof = 1;
    O.startGeneratie();
    const p = s.player, w = s.world;
    w.cells = [p]; w.clouds = [];
    const start = p.grown;
    await groeiVol(p);
    const vol = p.grown;
    p.comp.atp = p.stats.storage; p.comp.glucose = p.stats.storage;
    const capVoor = p.stats.storage, gluVoor = p.comp.glucose, hpVoor = p.hp;
    const plekVoor = p.celPlekken().find(c => c.i === 0);
    p.verliesCel(4, 'hap');
    const plekNa = p.celPlekken().find(c => c.i === 0);
    await wacht(250);
    const hap = { grown: p.grown, cap: p.stats.storage / capVoor, glu: p.comp.glucose / gluVoor, hp: hpVoor - p.hp, verschoof: Math.hypot(plekNa.x - plekVoor.x, plekNa.y - plekVoor.y), tag: document.getElementById('kolonie-label').textContent, rood: document.getElementById('kolonie-label').classList.contains('gewond'), balk: document.getElementById('deling-label').textContent };
    // de cijfers zijn die van de levende cellen
    const zelf = bodyStats(s.multi, s.membraan, w.patchLive, s.tolerance, p.levend);
    const klopt = Math.abs(zelf.atpIn - p.stats.atpIn) < 1e-6 && zelf.hexCount === p.stats.hexCount && p.stats.maxHp === 50 * p.grown;
    p.verliesCel(5, 'pilus');
    await wacht(250);
    const nek = { grown: p.grown, levend: p.levend.map(x => (x ? 1 : 0)).join(''), karkas: w.clouds.filter(c => c.karkas).length, dood: p.dood };
    await groeiVol(p);
    await wacht(1300);
    return { start, vol, hap, klopt, nek, terug: { grown: p.grown, hersteld: p.hersteld, mijlpaal: s.voortgang.mijlpalen.includes('herstel'), les: s.unlocked.includes('groot') } };
  `);
  ok('lichaam: een hap kost één cel en zijn deel van de reserves, het lichaam blijft liggen',
    r.start === 1 && r.vol === 8 && r.hap.grown === 7 && Math.abs(r.hap.cap - r.hap.glu) < 0.01 && r.hap.cap < 0.95 && r.hap.hp === 50 && r.hap.verschoof < 0.5 && r.hap.tag === '⬡ 7/8' && r.hap.rood && r.hap.balk === 'GROW' && r.klopt, JSON.stringify(r.hap));
  ok('lichaam: wat losraakt valt af en blijft als karkas liggen', r.nek.grown === 4 && r.nek.levend === '11110000' && r.nek.karkas === 9 && !r.nek.dood, JSON.stringify(r.nek));
  ok('lichaam: groeit terug in de volgorde van het plan → reisstap en Codex-les', r.terug.grown === 8 && r.terug.hersteld && r.terug.mijlpaal && r.terug.les, JSON.stringify(r.terug));

  // ── honger: zonder ATP geeft een lichaam cellen op, de laatste eerst, en sterft pas bij de laatste ──
  r = await lijf(`
    const s = window.__spel, p = s.player, w = s.world;
    w.zonPiek = 0; w.clouds = []; w.cells = [p];
    p.comp.atp = 0; p.comp.glucose = 0; p.digesting = [];
    const t0 = s.eff.tijd;
    window.__turbo = 4;
    const stappen = [];
    for (let i = 0; i < 70 && s.status === 'zwemmen'; i++) { await wacht(300); w.clouds = []; stappen.push(p.levend.map(x => (x ? 1 : 0)).join('')); }
    window.__turbo = 1;
    const uniek = stappen.filter((x, i) => i === 0 || x !== stappen[i - 1]);
    return { sec: +(s.eff.tijd - t0).toFixed(0), uniek, status: s.status, oorzaak: document.getElementById('dood-oorzaak').textContent.slice(0, 40), titel: document.getElementById('dood-titel').textContent };
  `);
  const krimpt = r.uniek.every((x, i) => i === 0 || (x.replace(/0+$/, '').indexOf('0') === -1 && x.split('1').length < r.uniek[i - 1].split('1').length));
  ok('lichaam: honger laat het krimpen, laatste cel eerst; dood bij de laatste cel', krimpt && r.uniek.length >= 6 && r.status === 'dood' && /Starved/.test(r.oorzaak) && r.sec > 40, `${r.sec} s · ${r.uniek.slice(0, 9).join(' ')} · ${r.titel}`);
  await page.click('#btn-opnieuw'); await page.waitForTimeout(500);

  // ── recepten: elke vorm geeft een plan dat aan elkaar hangt, in elke groeistap ──
  r = await lijf(`
    const ae = await import('./js/autoevo.js');
    const { lichaamStukken, bodyStats } = await import('./js/cell.js');
    const fout = [];
    const info = {};
    for (const [vorm, def] of Object.entries(ae.VORMEN)) {
      for (let n = 1; n <= Math.min(12, def.plekken.length); n++) {
        const plan = def.plekken.slice(0, n).map(([q, r]) => ({ t: 0, q, r }));
        if (lichaamStukken({ plan }, plan.map((_, i) => i)).length !== 1) fout.push(vorm + ' los bij ' + n);
        if (new Set(plan.map(c => c.q + ',' + c.r)).size !== n) fout.push(vorm + ' dubbel bij ' + n);
      }
    }
    for (const L of [BEK, MAT]) {
      const st = { kleur: '#ff8866', lichaam: L };
      const m = ae.lichaamVan(st);
      const stats = bodyStats(m, 'single', window.__spel.world.patch, null);
      const voor = m.plan.filter(c => L.types[c.t].plek === 'voor').map(c => c.r), achter = m.plan.filter(c => L.types[c.t].plek === 'achter').map(c => c.r);
      info[L.vorm] = { cellen: m.plan.length, types: new Set(m.plan.map(c => c.t)).size, voorVoor: !voor.length || Math.max(...voor) <= Math.min(...achter), spreiding: +stats.spreiding.toFixed(2), zelfde: ae.lichaamVan(st) === m };
    }
    return { fout, info };
  `);
  ok('recepten: vier vormen, elk plan hangt aan elkaar; bek vooraan, zwemmers achteraan', r.fout.length === 0 && r.info.bek.cellen === 8 && r.info.bek.types === 3 && r.info.bek.voorVoor && r.info.mat.cellen === 7 && r.info.mat.zelfde, JSON.stringify(r));

  // ── in het water: een bek bijt een cel van je af en laat je dan even met rust; een mat doet niets ──
  r = await lijf(`
    const s = window.__spel, O = window.__oersoep;
    const { Cell } = await import('./js/cell.js');
    const ae = await import('./js/autoevo.js');
    s.multi = groenLijf(12); s.planeet.zuurstof = 1;
    O.startGeneratie();
    const p = s.player, w = s.world;
    await groeiVol(p);
    const maak = (L, soort, gedrag, membraan, dx) => {
      const c = new Cell({}, membraan, p.x + dx, p.y, { species: soort, kleur: '#ff8866', gedrag, patch: w.patch, multi: ae.lichaamVan({ kleur: '#ff8866', lichaam: L }), stadium: 99 });
      c.comp.atp = c.stats.storage; c.comp.glucose = c.stats.storage;
      return c;
    };
    const bek = maak(BEK, 'tBek', { agressie: 1, angst: 0.1, activiteit: 0.8 }, 'single', 330);
    const mat = maak(MAT, 'tMat', { agressie: 0, angst: 0.3, activiteit: 0.1 }, 'cellulose', -150);
    w.cells = [p, bek, mat]; w.clouds = []; w.t = 20;
    window.__turbo = 3;
    let eersteHap = 0, rust = 0;
    const t0 = s.eff.tijd;
    for (let i = 0; i < 60 && s.eff.tijd - t0 < 20; i++) {
      await wacht(100);
      if (!eersteHap && p.verloren > 0) { eersteHap = s.eff.tijd - t0; rust = bek.moe; }
    }
    window.__turbo = 1;
    const verloren = p.verloren;
    // de uitleg komt zodra de lopende tip klaar is
    w.cells = [p];
    for (let i = 0; i < 40 && !s.voortgang.tips.includes('gebeten'); i++) await wacht(400);
    return { eersteHap: +eersteHap.toFixed(1), rust: +(rust || 0).toFixed(0), verloren, leeft: !p.dood, matBeet: mat.digesting.length, tip: s.voortgang.tips.includes('gebeten'), bekGrown: bek.grown };
  `);
  ok('water: een bek bijt een cel af, kauwt, en laat je dan even met rust; een mat bijt niet',
    r.eersteHap > 1 && r.eersteHap < 14 && r.rust >= 20 && r.verloren >= 1 && r.verloren <= 2 && r.leeft && r.matBeet === 0 && r.tip, JSON.stringify(r));

  // ── en jij bijt terug: opslokken vasthouden tegen een lichaam kost het een cel en voedt jou ──
  r = await lijf(`
    const s = window.__spel, O = window.__oersoep;
    const { Cell } = await import('./js/cell.js');
    const ae = await import('./js/autoevo.js');
    const p = s.player, w = s.world;
    await groeiVol(p);
    const mat = new Cell({}, 'cellulose', p.x, p.y - p.stats.radius - 40, { species: 'tMat', kleur: '#8fe06a', gedrag: { agressie: 0, angst: 0.3, activiteit: 0.1 }, patch: w.patch, multi: ae.lichaamVan({ kleur: '#8fe06a', lichaam: MAT }), stadium: 99 });
    w.cells = [p, mat]; w.clouds = []; w.toxins = [];
    const voor = mat.grown;
    s.toetsen = { ' ': true, w: true };
    window.__turbo = 3;
    for (let i = 0; i < 80 && mat.grown === voor; i++) await wacht(100);
    window.__turbo = 1;
    s.toetsen = {};
    // hoe lang leeft dit lichaam van één afgebeten cel? (zonder eigen voedsel: alles wat het in rust verbrandt)
    const hap = mat.celHexen(0) * O.CONSTANTS.BITE_GLUCOSE_PER_HEX;
    return { voor, na: mat.grown, maag: p.digesting.length, happen: w.spelerHappen + (s.happen || 0), leeft: !mat.dood, kanHappen: w.kanHappen(p, mat), heel: w.kanSlokken(p, mat), hapVoedtSec: Math.round(hap / p.stats.glucoseRust), past: hap <= p.stats.storage };
  `);
  ok('water: jij bijt een cel van een ander lichaam af (het leeft door, jij verteert; één hap voedt je een halve minuut)', r.na === r.voor - 1 && r.maag >= 1 && r.happen >= 1 && r.leeft && r.kanHappen && !r.heel && r.hapVoedtSec >= 30 && r.past, JSON.stringify(r));

  // ── het model: ben jij een lichaam, dan komt er in jouw zee een rivaal met een lichaam bij, en die blijft ──
  r = await lijf(`
    const pl = await import('./js/planeet.js');
    const ae = await import('./js/autoevo.js');
    const totaal = b => { const t = {}; for (const c of b.plan) for (const o of b.types[c.t].layout) t[o.id] = (t[o.id] || 0) + 1; return t; };
    const uit = [];
    let voorAcht = 0, heel = true;
    for (let run = 0; run < 3; run++) {
      const planeet = pl.nieuwePlaneet();
      const species = ae.initSpeciesState(planeet);
      let eerste = 0, hier = 0, na = 0, regel = '', nicheMet = 0;
      for (let g = 1; g <= 22; g++) {
        const p = species.player;
        const multi = g >= 9 ? groenLijf(Math.min(15, 5 + (g - 9) * 2)) : null;
        if (multi) { p.multi = multi; p.build = totaal(multi); }
        pl.stapPlaneet(planeet, species, 'scientist', g);
        ae.applyPlayerGrowth(species, 'getijdenpoel', 1.3, [], planeet);
        const rap = ae.stepGeneration(species, { patchId: 'getijdenpoel', build: p.build, zee: {}, doden: 0, multi: !!multi }, planeet);
        const lijven = ae.rivalen(species).filter(({ st }) => st.lichaam);
        if (lijven.length && g < 8) voorAcht++;
        if (lijven.length && !eerste) { eerste = g; regel = rap.mutaties.find(m => /it is a body/.test(m)) || ''; }
        if (g >= 14) { na++; if (lijven.some(({ st }) => st.populaties.getijdenpoel > 0)) hier++; }
        for (const { st } of lijven) {
          const N = st.lichaam.types.reduce((t, ty) => t + ty.n, 0);
          if (N < 4 || N > 12 || !ae.lichaamVan(st) || ae.lichaamVan(st).plan.length !== N || Object.values(st.populaties).some(v => !Number.isFinite(v) || v < 0)) heel = false;
        }
        if (g === 22) nicheMet = (ae.nicheOverzicht(species, 'getijdenpoel', planeet).find(n => n.id === 'lijven') || { cap: 0 }).cap;
      }
      const aandeel = ae.spelerAandeel(species, 'getijdenpoel', planeet)[0];
      uit.push({ eerste, hier: hier + '/' + na, niche: nicheMet, aandeel: aandeel ? aandeel.id + ' ' + Math.round(aandeel.deel * 100) + '%' : '-', regel: regel.slice(0, 150) });
    }
    return { uit, voorAcht, heel };
  `);
  ok('model: rivalen worden lichamen (niet voor generatie 8), ook in jouw zee, en ze blijven',
    r.voorAcht === 0 && r.heel && r.uit.every(u => u.eerste >= 8 && u.eerste <= 14) && r.uit.filter(u => parseInt(u.hier) >= 7).length >= 2 && r.uit.every(u => u.niche > 20),
    r.uit.map(u => `gen ${u.eerste} · in jouw zee ${u.hier} · niche bodies ${u.niche} · jij ${u.aandeel}`).join(' | ') + ' · ' + r.uit[0].regel);

  // ── het model ziet je lichaam: het hele plan telt, niet de gemiddelde cel ──
  r = await lijf(`
    const pl = await import('./js/planeet.js');
    const ae = await import('./js/autoevo.js');
    const totaal = b => { const t = {}; for (const c of b.plan) for (const o of b.types[c.t].layout) t[o.id] = (t[o.id] || 0) + 1; return t; };
    const planeet = pl.nieuwePlaneet(); planeet.zuurstof = 1;
    const meet = multi => {
      const species = ae.initSpeciesState(planeet);
      species.player.multi = multi; species.player.build = totaal(multi);
      const a = ae.spelerAandeel(species, 'getijdenpoel', planeet).find(x => x.id === 'licht');
      return a ? a.deel : 0;
    };
    // hetzelfde aantal groene cellen: als allrounders, of als specialisten naast elkaar
    const groen = cel([{ id: 'chloroplast', q: 2, r: 0 }, { id: 'chloroplast', q: -2, r: 0 }, { id: 'chloroplast', q: 1, r: 1 }]);
    const alles = cel([{ id: 'chloroplast', q: 2, r: 0 }, { id: 'mitochondrion', q: -2, r: 0 }, { id: 'flagellum', q: 1, r: 1 }, { id: 'pilus', q: -1, r: -1 }]);
    const plan = SPIRAAL.slice(0, 9);
    const spec = meet({ types: [{ kleur: '#45ffc7', layout: groen }, { kleur: '#ffd970', layout: cel([{ id: 'mitochondrion', q: 2, r: 0 }, { id: 'mitochondrion', q: -2, r: 0 }]) }], plan: plan.map(([q, r], i) => ({ t: i < 6 ? 0 : 1, q, r })) });
    const allround = meet({ types: [{ kleur: '#45ffc7', layout: alles }], plan: plan.map(([q, r]) => ({ t: 0, q, r })) });
    return { spec: +spec.toFixed(3), allround: +allround.toFixed(3) };
  `);
  ok('model: een lichaam van specialisten houdt meer van het licht dan een lichaam van allrounders', r.spec > r.allround + 0.05 && r.spec > 0.2, JSON.stringify(r));

  // ── de reis: je plek (een kwart van een voedselbron), drie zeeën, en dan het slot ──
  r = await lijf(`
    const s = window.__spel, O = window.__oersoep;
    s.multi = groenLijf(15); s.planeet.zuurstof = 1; s.patchId = 'getijdenpoel';
    s.voortgang.mijlpalen = O.REIS.map(m => m.id).filter(id => id !== 'plek' && id !== 'verspreid');
    s.voortgang.reisKlaar = false;
    O.startGeneratie();
    const p = s.player;
    await groeiVol(p);
    const ae = await import('./js/autoevo.js');
    const aandeel = ae.spelerAandeel(s.species, s.patchId, s.planeet)[0];
    const hud0 = document.getElementById('reis-hud').textContent.slice(0, 40);
    // eerst alleen in één zee: 'plek' wel, 'verspreid' niet
    p.reproProgress = 1;
    O.celDeelt();
    await wacht(500);
    const na1 = { plek: s.voortgang.mijlpalen.includes('plek'), verspreid: s.voortgang.mijlpalen.includes('verspreid'), status: s.status, rapport: (s.rapport.speler.match(/Your body holds [^.]+/) || [''])[0] };
    document.getElementById('btn-bevestig').click();
    await wacht(500);
    s.species.player.populaties.kustwater = 60; s.species.player.populaties.ijsplaat = 40;
    await groeiVol(s.player);
    s.player.reproProgress = 1;
    O.celDeelt();
    await wacht(500);
    return { aandeel: aandeel ? aandeel.id + ' ' + aandeel.deel.toFixed(2) : '-', hud0, na1, status: s.status, titel: document.getElementById('moment-titel').textContent, tekst: document.getElementById('moment-tekst').textContent.slice(0, 120), klaar: !!s.voortgang.reisKlaar, alle: s.voortgang.mijlpalen.length };
  `);
  ok('reis: je plek (een kwart van een voedselbron) en drie zeeën → het slot', r.na1.plek && !r.na1.verspreid && r.na1.status === 'editor' && /holds \d+% of the/.test(r.na1.rapport) && r.status === 'moment' && /living sea/.test(r.titel) && r.klaar && r.alle === 11, JSON.stringify(r).slice(0, 420));
  await page.click('#btn-moment'); await page.waitForTimeout(400);

  // ── een save met een lichaam van vóór de meercellige zee laadt en speelt door ──
  await page.evaluate(() => {
    window.__oersoep.bewaar();
    const d = JSON.parse(localStorage.getItem('oersoep-save-v1'));
    const n = d.multi.plan.length;
    delete d.species.player.multi;
    for (const k of Object.keys(d.species.player.build)) d.species.player.build[k] /= n; // toen telde een lichaam als zijn gemiddelde cel
    d.voortgang.mijlpalen = d.voortgang.mijlpalen.filter(id => !['herstel', 'plek', 'verspreid'].includes(id));
    delete d.voortgang.reisKlaar;
    for (const [id, st] of Object.entries(d.species)) if (st && st.lichaam) delete d.species[id];
    localStorage.setItem('oersoep-save-v1', JSON.stringify(d));
  });
  await page.goto(BASE + '?debug', { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.evaluate(() => document.getElementById('btn-verder').click());
  await page.waitForTimeout(1200);
  r = await page.evaluate(async () => {
    const s = window.__spel, p = s.player;
    return { status: s.status, multi: !!s.multi, grown: p.grown, levend: Array.isArray(p.levend), model: !!s.species.player.multi, hud: document.getElementById('reis-hud').textContent.slice(0, 34), mijl: s.voortgang.mijlpalen.length };
  });
  ok('oude save met een lichaam laadt: het leven begint weer als één cel, de reis gaat verder bij stap 9', r.status === 'zwemmen' && r.multi && r.grown === 1 && r.levend && r.model && /Lose a piece/.test(r.hud) && r.mijl === 8, JSON.stringify(r));

  // ── titelscherm: geen cellen over de knoppen ──
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: require('path').join(__dirname, 'shots', 'title.png') });

  console.log(uit.join('\n'));
  console.log('FOUTEN:', errors.length ? errors.join('\n') : 'geen');
  await browser.close();
})().catch(e => { console.log(uit.join('\n')); console.error('MISLUKT', String(e.stack || e).slice(0, 900)); process.exit(1); });

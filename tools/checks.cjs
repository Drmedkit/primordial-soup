// Losse regels die de speelbot niet betrouwbaar raakt — endosymbiose, de planeet, de rivalen
// (niches, gerichte mutaties, nieuwe soorten, uitsterven, gedrag in het water, wat je doodt telt mee),
// verhuizen, redding bij uitsterven, een oude save, de sandbox-link, en dat de voorspelling klopt met het zwemmen.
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

  // ── titelscherm: geen cellen over de knoppen ──
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: require('path').join(__dirname, 'shots', 'title.png') });

  console.log(uit.join('\n'));
  console.log('FOUTEN:', errors.length ? errors.join('\n') : 'geen');
  await browser.close();
})().catch(e => { console.log(uit.join('\n')); console.error('MISLUKT', String(e.stack || e).slice(0, 900)); process.exit(1); });

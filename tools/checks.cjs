// Test 5: losse regels die de speelbot niet raakt — endosymbiose, gebeurtenissen, soortvorming,
// verhuizen, redding bij uitsterven, sandbox-link, en dat de voorspelling klopt met het zwemmen.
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
    const species = ae.initSpeciesState();
    const log = [];
    for (let g = 1; g <= 22; g++) {
      const { regels } = pl.stapPlaneet(planeet, species, 'scientist', g);
      const rap = ae.stepGeneration(species, { patchId: 'getijdenpoel', build: { cytoplasm: 3 } }, planeet);
      log.push({ g, glu: +planeet.glucose.toFixed(2), o2: +planeet.zuurstof.toFixed(2), ev: planeet.event ? planeet.event.type : planeet.aangekondigd ? '(' + planeet.aangekondigd + ')' : '', n: regels.length, mut: rap.mutaties.length });
    }
    const tide = pl.patchNu('getijdenpoel', { ...planeet, event: { type: 'ijstijd', over: 2 } });
    const namen = Object.values(species).map(s => s.naam + ':' + Object.keys(s.build).join('+'));
    return { log, ijsZon: tide.ambient.sunlight, ijsTemp: tide.temp, namen, kern: Object.values(species).filter(s => s.build.nucleus).length };
  });
  const L = r.log;
  ok('glucose daalt tot de bodem', L[0].glu < 1 && L[21].glu >= 0.3 && L[21].glu < 0.5, `gen1 ${L[0].glu} → gen22 ${L[21].glu}`);
  ok('zuurstof stijgt', L[21].o2 > L[0].o2 + 0.3, `gen1 ${L[0].o2} → gen22 ${L[21].o2}`);
  ok('ijstijd aangekondigd en gekomen', L.some(x => x.ev === '(ijstijd)') && L.some(x => x.ev === 'ijstijd'), L.filter(x => x.ev).map(x => `${x.g}:${x.ev}`).join(' '));
  ok('ijstijd halveert zon en koelt af', r.ijsZon === 0.5 && r.ijsTemp === 14, `zon ${r.ijsZon} temp ${r.ijsTemp}`);
  ok('rivalen muteren met selectie', L.reduce((s, x) => s + x.mut, 0) >= 3, `${L.reduce((s, x) => s + x.mut, 0)} mutaties in 22 generaties · eukaryoten: ${r.kern} · ${r.namen.join(' | ').slice(0, 260)}`);

  // ── soortvorming na uitsterven ──
  r = await page.evaluate(async () => {
    const pl = await import('./js/planeet.js');
    const ae = await import('./js/autoevo.js');
    const species = ae.initSpeciesState();
    for (const k of Object.keys(species.ferrugo.populaties)) species.ferrugo.populaties[k] = 0;
    const rap = ae.stepGeneration(species, { patchId: 'getijdenpoel', build: { cytoplasm: 3 } }, pl.nieuwePlaneet());
    return { naam: species.ferrugo.naam, tot: Object.values(species.ferrugo.populaties).reduce((a, b) => a + b, 0), regel: rap.mutaties.find(m => /split off/.test(m)) };
  });
  ok('uitgestorven soort maakt plaats voor een nieuwe', r.naam !== 'Ferrugo vorax' && r.tot === 30 && !!r.regel, r.regel);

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

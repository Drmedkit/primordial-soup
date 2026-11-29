// Test 3: een bot speelt het hele spel eerlijk uit — van startcel tot een lichaam dat zijn plek heeft
// tussen andere lichamen ("A place in the living sea", stap 11 van de reis).
// Geen valsspelen: organellen alleen als ze vrijgespeeld zijn, alles betaald met MP, zwemmen met toetsen.
// Alleen de klok loopt sneller (window.__turbo), zodat de test geen half uur duurt.
// Needs Playwright (npm i playwright) and the game served locally:
//   node tools/serve.cjs            → http://127.0.0.1:5480
// Chrome is started muted and headless. Set OERSOEP_URL to test another address.
//   node tools/playthrough.cjs [explorer|scientist|survivor] [speed 1-6] [max generations]
const { chromium } = require('playwright');
const path = require('path');
const BASE = (process.env.OERSOEP_URL || 'http://127.0.0.1:5480/').replace(/\/?$/, '/');
const OUT = path.join(__dirname, 'shots');
require('fs').mkdirSync(OUT, { recursive: true });
const DIFF = process.argv[2] || 'scientist';
const TURBO = Number(process.argv[3] || 3);
const MAX_GEN = Number(process.argv[4] || 70);

// ── loopt in de pagina: de ontwerpkeuzes van de bot ──
function installeerBot() {
  const O = () => window.__oersoep, ed = () => window.__oersoep.editor;
  const tel = (layout, id) => layout.filter(o => o.id === id).length;
  const ring = [];
  for (let d = 0; d <= 4; d++) for (let q = -d; q <= d; q++) for (let r = -d; r <= d; r++) {
    if (Math.max(Math.abs(q), Math.abs(r), Math.abs(-q - r)) === d) ring.push([q, r]);
  }
  const B = {
    log: [],
    plaats(id) {
      const e = ed(), org = O().ORGANELLES[id], v = window.__spel.voortgang;
      if (!O().isUnlocked(v, id)) return 'slot';
      if (org.vereistKern && !e.heeftKern()) return 'kern';
      if (org.mp > e.mp) return 'mp';
      for (const [q, r] of ring) {
        if (org.hexes.every(([hq, hr]) => e.binnenRooster(q + hq, r + hr) && !e.bezet(q + hq, r + hr))) {
          // moet aan de cel vastzitten (behalve bij een lege cel)
          const raakt = e.layout.length === 0 || org.hexes.some(([hq, hr]) =>
            [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]].some(([dq, dr]) => e.bezet(q + hq + dq, r + hr + dr)));
          if (!raakt) continue;
          e.layout.push({ id, q, r, nieuw: true });
          e.mp -= org.mp;
          e.updateAlles();
          B.log.push('+' + id);
          return 'ok';
        }
      }
      return 'vol';
    },
    verwijder(id) {
      const e = ed();
      const o = e.layout.find(x => x.id === id);
      if (!o) return 'geen';
      const kosten = o.nieuw || o.vers ? 0 : O().CONSTANTS.REMOVE_ORGANELLE_MP;
      if (e.mp < kosten) return 'mp';
      e.layout = e.layout.filter(x => x !== o);
      e.mp += (o.nieuw ? O().ORGANELLES[id].mp : 0) - kosten;
      e.updateAlles();
      B.log.push('-' + id);
      return 'ok';
    },
    cel(t) {
      const e = ed(), C = O().CONSTANTS;
      if (e.mp < C.BODY_CELL_MP || e.multi.plan.length >= C.MAX_BODY_CELLS) return 'mp';
      // dichtst bij het midden, het liefst naast een cel van hetzelfde type
      let beste = null, bs = -1e9;
      for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++) {
        if (!e.binnenRooster(q, r, 3) || e.planCel(q, r)) continue;
        const buren = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]].map(([dq, dr]) => e.planCel(q + dq, r + dr)).filter(Boolean);
        if (!buren.length) continue;
        const score = buren.filter(b => b.t === t).length * 2 - Math.max(Math.abs(q), Math.abs(r), Math.abs(-q - r));
        if (score > bs) { bs = score; beste = [q, r]; }
      }
      if (!beste) return 'vol';
      e.multi.plan.push({ t, q: beste[0], r: beste[1], nieuw: true });
      e.mp -= C.BODY_CELL_MP;
      e.updateAlles();
      B.log.push('cel' + t);
      return 'ok';
    },
    ontwerp() {
      const e = ed(), s = window.__spel;
      B.log = [];
      if (!e.multi) {
        const wil = () => {
          const L = e.layout, kern = e.heeftKern();
          const lijst = [];
          if (tel(L, 'metabolosome') < 2) lijst.push('metabolosome');
          if (tel(L, 'chromatophore') < 2) lijst.push('chromatophore');
          if (!kern) lijst.push('nucleus');
          if (kern && tel(L, 'mitochondrion') < 2) lijst.push('mitochondrion');
          if (kern && tel(L, 'bindingAgent') < 1) lijst.push('bindingAgent');
          if (kern && tel(L, 'chloroplast') < 1) lijst.push('chloroplast');
          if (tel(L, 'flagellum') < 1) lijst.push('flagellum');
          if (tel(L, 'chemoreceptor') < 1) lijst.push('chemoreceptor');
          return lijst;
        };
        for (let i = 0; i < 6; i++) {
          let gedaan = false;
          for (const id of wil()) if (B.plaats(id) === 'ok') { gedaan = true; break; }
          if (!gedaan) break;
        }
      } else {
        const C = O().CONSTANTS, m = e.multi;
        // type 1: krachtcel (alleen mitochondriën), type 2: zwemmer (alleen flagellen)
        const maakSpecialist = (idx, houd) => {
          e.typeIdx = idx;
          for (const o of [...e.layout]) {
            if (['cytoplasm', 'nucleus', houd].includes(o.id)) continue;
            if (B.verwijder(o.id) !== 'ok') return false;
          }
          return true;
        };
        // Een verse kopie uitkleden is gratis: dus meteen na het kopiëren specialiseren.
        // type 1 = groene cel (maakt het voedsel), type 2 = krachtcel, type 3 = zwemmer. Eén nieuw type per generatie.
        if (m.types.length === 1 && e.mp >= C.NEW_CELL_TYPE_MP) { e.planType = 0; e.nieuwType(); B.log.push('groen'); maakSpecialist(1, 'chloroplast'); }
        else if (m.types.length === 2 && e.mp >= C.NEW_CELL_TYPE_MP) { e.planType = 0; e.nieuwType(); B.log.push('kracht'); maakSpecialist(2, 'mitochondrion'); }
        else if (m.types.length === 3 && e.mp >= C.NEW_CELL_TYPE_MP) { e.planType = 0; e.nieuwType(); B.log.push('zwemmer'); maakSpecialist(3, 'flagellum'); }
        // de groene cel eerst op sterkte: zonder voedsel geen lichaam
        e.typeIdx = 1; while (tel(e.layout, 'chloroplast') < 3 && B.plaats('chloroplast') === 'ok');
        // cellen erbij: het type dat het verst onder zijn aandeel zit (groen 40%, kracht 40%, zwemmer 20%)
        const doelAandeel = [0, 0.4, 0.4, 0.2];
        for (let i = 0; i < 20; i++) {
          if (m.plan.length >= C.COLONY_SIZE_REQUIRED_FOR_MACROSCOPIC) break;
          let t = 1, tekort = -1e9;
          for (let k = 1; k < m.types.length; k++) {
            const d = doelAandeel[k] - m.plan.filter(c => c.t === k).length / m.plan.length;
            if (d > tekort) { tekort = d; t = k; }
          }
          if (B.cel(t) !== 'ok') break;
        }
        // overgebleven punten: zwemmer een tweede staart, krachtcel een derde mitochondrion
        if (m.types.length >= 4) { e.typeIdx = 3; while (tel(e.layout, 'flagellum') < 2 && B.plaats('flagellum') === 'ok'); }
        if (m.types.length >= 3) { e.typeIdx = 2; while (tel(e.layout, 'mitochondrion') < 3 && B.plaats('mitochondrion') === 'ok'); }
        e.typeIdx = 0;
      }
      return B.log.join(' ');
    },
    // Na de microscoop: het lichaam moet in drie zeeën leven. De bot verhuist naar een buurzee
    // waar zijn soort nog niet woont (de zonnige zeeën: daar leeft dit groene lichaam van) en
    // went aan het klimaat daar.
    verhuis() {
      const e = ed(), s = window.__spel, v = s.voortgang;
      if (!e.multi || !v.mijlpalen.includes('macro') || v.mijlpalen.includes('verspreid')) return '';
      const pops = s.species.player.populaties;
      if (Object.values(pops).filter(n => n > 0).length >= 3) return '';
      if (pops[s.patchId] < 90) return ''; // eerst genoeg van ons hier, dan pas een derde missen
      if ((s.planeet.event && s.planeet.event.type === 'ijstijd') || s.planeet.aangekondigd === 'ijstijd') return ''; // niet verhuizen terwijl het licht gehalveerd is of wordt
      const doel = O().PATCHES[s.patchId].buren.find(p => !(pops[p] > 0) && ['getijdenpoel', 'kustwater', 'ijsplaat'].includes(p));
      if (!doel) return '';
      e.patchKeuze = doel;
      for (let i = 0; i < 3 && e.mp >= 5; i++) e.adaptToward();
      return ' → verhuist naar ' + doel;
    },
  };
  window.__bot = B;
}

(async () => {
  // Playwright's own Chromium if it is installed, otherwise the Chrome on this machine
  const browser = await chromium.launch({ args: ['--mute-audio'] })
    .catch(() => chromium.launch({ args: ['--mute-audio'], channel: 'chrome' }));
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n')));
  await page.goto(BASE + '?debug', { waitUntil: 'load' });
  await page.evaluate(installeerBot);
  await page.evaluate(t => { window.__turbo = t; }, TURBO);
  await page.click('#btn-start');
  await page.click(`.diff-kaart[data-diff="${DIFF}"]`);
  await page.waitForTimeout(600);

  let held = new Set();
  const setKeys = async want => {
    for (const k of held) if (!want.has(k)) await page.keyboard.up(k);
    for (const k of want) if (!held.has(k)) await page.keyboard.down(k);
    held = want;
  };
  const start = Date.now();
  let speltijd = 0, doden = 0, laatsteGen = 0, genStart = 0, shots = 0;
  // meteen wegschrijven, zodat een afgebroken run zijn logboek houdt
  const regels = { push(x) { console.log(x); }, join() { return ''; } };
  const gezien = new Set();

  for (let ronde = 0; ronde < 40000; ronde++) {
    const s = await page.evaluate(() => {
      const sp = window.__spel, p = sp.player, w = sp.world;
      const uit = { status: sp.status, gen: sp.generatie, mijl: sp.voortgang.mijlpalen.length, kolonie: sp.colonySize, multi: !!sp.multi, tijd: sp.eff ? sp.eff.tijd : 0 };
      if (sp.status !== 'zwemmen') return uit;
      const stoffen = {};
      for (const c of w.clouds) (stoffen[c.comp] = stoffen[c.comp] || []).push([c.x, c.y]);
      return Object.assign(uit, {
        x: p.x, y: p.y, atp: p.comp.atp, glu: p.comp.glucose, nh3: p.comp.ammonia, po4: p.comp.phosphates, cap: p.stats.storage,
        repro: p.reproProgress, vol: p.lichaamVol(), grown: p.grown, plan: sp.multi ? sp.multi.plan.length : 0,
        bind: !!p.build.bindingAgent, hexen: p.stats.hexCount, stoffen,
        prooi: w.cells.filter(c => !c.dood && c !== p && p.stats.hexCount >= c.stats.hexCount * 1.5 && Math.hypot(c.x - p.x, c.y - p.y) < 260).map(c => [c.x, c.y])[0] || null,
        zelfvoedend: p.stats.glucoseIn > p.stats.glucoseUit * 0.9,
      });
    });

    if (s.gen !== laatsteGen && s.status === 'zwemmen') { laatsteGen = s.gen; genStart = s.tijd; }

    if (s.status === 'zwemmen') {
      const klaar = s.repro >= 1 && s.vol;
      if (klaar) {
        await setKeys(new Set());
        speltijd += s.tijd;
        const kanMulti = !s.multi && s.kolonie >= 5;
        const kanKolonie = !s.multi && s.bind && s.kolonie < 5;
        if (kanMulti) {
          await page.screenshot({ path: path.join(OUT, `m-voor-meercellig.png`) });
          await page.waitForSelector('#btn-multi', { state: 'visible', timeout: 5000 });
          await page.evaluate(() => document.getElementById('btn-multi').click());
          await page.waitForTimeout(400);
          await page.click('#btn-moment');
          regels.push(`  ↳ gen ${s.gen}: MEERCELLIG na ${Math.round(speltijd / 60 * 10) / 10} min speltijd`);
        } else if (kanKolonie) {
          await page.waitForSelector('#btn-kolonie', { state: 'visible', timeout: 5000 });
          await page.evaluate(() => document.getElementById('btn-kolonie').click());
          regels.push(`  ↳ gen ${s.gen}: kolonie → ${s.kolonie + 1} (${Math.round(s.tijd)} s in deze generatie)`);
          speltijd -= s.tijd; // dezelfde generatie loopt door; tijd telt aan het eind
          await page.waitForTimeout(200);
          continue;
        } else {
          if (s.multi && (shots++ % 2 === 0)) await page.screenshot({ path: path.join(OUT, `lichaam-gen${s.gen}.png`) });
          await page.keyboard.down('e'); await page.waitForTimeout(120); await page.keyboard.up('e');
        }
        await page.waitForTimeout(500);
        continue;
      }
      // zwemmen: eerst energie, dan bouwstof; opslokken als het kan
      const dichtst = lijst => (lijst || []).map(([x, y]) => ({ x, y, d: Math.hypot(x - s.x, y - s.y) })).sort((a, b) => a.d - b.d)[0];
      const honger = s.atp < s.cap * 0.35 || (s.glu < s.cap * 0.3 && !s.zelfvoedend);
      let doel = honger ? dichtst(s.stoffen.glucose) : null;
      if (!doel) doel = s.nh3 <= s.po4 ? (dichtst(s.stoffen.ammonia) || dichtst(s.stoffen.phosphates)) : (dichtst(s.stoffen.phosphates) || dichtst(s.stoffen.ammonia));
      const want = new Set();
      if (s.prooi && !honger && Math.hypot(s.prooi[0] - s.x, s.prooi[1] - s.y) < (doel ? doel.d : 1e9)) { doel = { x: s.prooi[0], y: s.prooi[1] }; want.add(' '); }
      if (doel) {
        const dx = doel.x - s.x, dy = doel.y - s.y;
        if (Math.abs(dx) > 14) want.add(dx > 0 ? 'd' : 'a');
        if (Math.abs(dy) > 14) want.add(dy > 0 ? 's' : 'w');
      }
      await setKeys(want);
      await page.waitForTimeout(90);
      if (s.tijd - genStart > 900) { regels.push(`  !! gen ${s.gen}: 15 minuten zonder deling — vastgelopen`); break; }
      continue;
    }

    await setKeys(new Set());
    if (s.status === 'dood') {
      doden++;
      const oorzaak = await page.locator('#dood-oorzaak').innerText();
      regels.push(`  ✝ gen ${s.gen}: ${oorzaak.split('.')[0]}`);
      if (await page.locator('#btn-opnieuw').isVisible()) await page.click('#btn-opnieuw');
      else { regels.push('  !! UITGESTORVEN'); break; }
      await page.waitForTimeout(400);
      continue;
    }
    if (s.status === 'moment') {
      const titel = await page.locator('#moment-titel').innerText();
      await page.screenshot({ path: path.join(OUT, `moment-${titel.replace(/\W+/g, '-').slice(0, 30)}.png`) });
      regels.push(`  ★ ${titel} — ${Math.round(speltijd / 60 * 10) / 10} min speltijd, generatie ${s.gen}`);
      await page.click('#btn-moment');
      await page.waitForTimeout(500);
      if (/living sea/i.test(titel)) { regels.push('KLAAR: reis voltooid'); break; }
      continue;
    }
    if (s.status === 'editor') {
      const info = await page.evaluate(() => {
        const sp = window.__spel, v = sp.voortgang, ed = window.__oersoep.editor;
        const acties = window.__bot.ontwerp() + window.__bot.verhuis();
        const st = sp.unlockCtx.stats;
        return {
          acties, mp: ed.mp, unlocked: v.unlocked.length, mijl: v.mijlpalen[v.mijlpalen.length - 1] || '-',
          atp: `${st.atpIn.toFixed(0)}/${st.atpUit.toFixed(0)}`, pop: sp.species.player.populaties[sp.patchId],
          glucose: sp.planeet.glucose.toFixed(2), o2: sp.planeet.zuurstof.toFixed(2), event: sp.planeet.event ? sp.planeet.event.type : (sp.planeet.aangekondigd ? '(' + sp.planeet.aangekondigd + ')' : ''),
          plan: ed.multi ? ed.multi.plan.length + 'c/' + ed.multi.types.length + 't' : '',
          nieuw: (sp.rapport && sp.rapport.nieuwOrg || []).join(','),
          zeeen: Object.entries(sp.species.player.populaties).filter(([, n]) => n > 0).map(([k, n]) => k.slice(0, 5) + ':' + n).join(' '),
          aandeel: (sp.rapport && sp.rapport.speler.match(/holds ([0-9]+% of the [a-z ]+)/) || [])[1] || '',
          lijven: Object.values(sp.species).filter(st => st && st.lichaam && st.populaties[sp.patchId] > 0).map(st => st.lichaam.vorm + ':' + st.populaties[sp.patchId]).join(' '),
          verloren: sp.player ? sp.player.verloren : 0,
        };
      });
      const k = `${s.gen}`;
      if (!gezien.has(k)) {
        gezien.add(k);
        regels.push(`gen ${String(s.gen).padStart(2)} klaar · ${String(Math.round((s.tijd) || 0)).padStart(3)} s · totaal ${(speltijd / 60).toFixed(1)} min · reis ${s.mijl}/11 (${info.mijl}) · ATP ${info.atp} · pop ${info.pop} · glu ${info.glucose} O₂ ${info.o2} ${info.event} ${info.plan}${info.nieuw ? ' · vrij: ' + info.nieuw : ''}`);
        regels.push(`      bouwt: ${info.acties || '—'} (rest ${info.mp} MP)`);
        if (info.plan) regels.push(`      zeeën ${info.zeeen} · ${info.aandeel || 'geen aandeel'} · lichamen hier: ${info.lijven || 'geen'} · cellen kwijt dit leven: ${info.verloren}`);
        if (s.gen <= 2 || s.multi) await page.screenshot({ path: path.join(OUT, `editor-gen${s.gen}.png`) });
      }
      await page.click('#btn-bevestig');
      await page.waitForTimeout(500);
      if (s.gen >= MAX_GEN) { regels.push(`gestopt bij generatie ${s.gen}`); break; }
      continue;
    }
    await page.waitForTimeout(200);
  }
  await setKeys(new Set());
  global.__klaar = true;
  console.log(regels.join('\n'));
  console.log(`\nmoeilijkheid ${DIFF} · speltijd ${(speltijd / 60).toFixed(1)} min · ${doden}× dood · echte tijd ${Math.round((Date.now() - start) / 1000)} s`);
  console.log('FOUTEN:', errors.length ? errors.slice(0, 6).join('\n') : 'geen');
  await browser.close();
})().catch(e => { console.error('MISLUKT', String(e.stack || e).slice(0, 1200)); process.exit(1); });

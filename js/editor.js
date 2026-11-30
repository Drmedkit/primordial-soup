// OERSOEP — de editor: cel bouwen, lichaamsplan, celtypes, patchkaart, rapport

import { ORGANELLES, MEMBRANES, PATCHES, CONSTANTS, COMPOUNDS, PROCESSES, TOLERANCE } from './data.js';
import { buildStats, bodyStats, tolerancePenalty, buildVan, specialisatie, lichaamBonussen, lichaamInfo, delingsKosten } from './cell.js';
import { patchPopulaties, ecosysteemData, nicheOverzicht, NICHES } from './autoevo.js';
import { patchNu, EVENTS } from './planeet.js';
import { isUnlocked, slotTekst, REIS } from './voortgang.js';
import { editorTip } from './gids.js';
import { hexToPixel, pixelToHex, hexCorners, hexAlpha, formatNum, clamp, TAU, DPR } from './util.js';
import { sfx } from './audio.js';

const GRID_R = 4; // hexrooster van één cel, straal 4
const PLAN_R = 3; // hexrooster van het lichaam: elke hex is één cel
const TYPE_KLEUREN = ['#45ffc7', '#ffd970', '#ff8f7a', '#9fd46a', '#8fa8ff'];
const BUREN = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];

// Een celtype krijgt zijn naam van wat het vooral doet.
const ROLLEN = [
  [['pilus', 'toxisome', 'toxinVacuole'], 'Stinger cell', 'pilus'],
  [['flagellum', 'cilia'], 'Swimmer cell', 'flagellum'],
  [['chloroplast', 'chromatophore'], 'Green cell', 'chloroplast'],
  [['mitochondrion', 'metabolosome'], 'Power cell', 'mitochondrion'],
  [['chemoplast', 'chemoSynthesizingProteins'], 'Sulfur cell', 'chemoplast'],
  [['rusticyanin'], 'Iron cell', 'rusticyanin'],
  [['vacuole'], 'Storage cell', 'vacuole'],
  [['lysosome'], 'Gut cell', 'lysosome'],
  [['nitrogenase'], 'Nitrogen cell', 'nitrogenase'],
  [['chemoreceptor'], 'Sense cell', 'chemoreceptor'],
];
export function typeRol(build) {
  let beste = null, meeste = 0;
  for (const [ids, naam, glyph] of ROLLEN) {
    const n = ids.reduce((s, id) => s + (build[id] || 0), 0);
    if (n > meeste) { meeste = n; beste = { naam, glyph }; }
  }
  if (!beste) return { naam: 'Plain cell', glyph: 'cytoplasm' };
  if (specialisatie(build) < 0.3) return { naam: 'All-round cell', glyph: beste.glyph };
  return beste;
}

export class Editor {
  constructor(onConfirm) {
    this.onConfirm = onConfirm;
    this.canvas = document.getElementById('editor-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.mapCanvas = document.getElementById('map-canvas');
    this.mapCtx = this.mapCanvas.getContext('2d');
    this.planCanvas = document.getElementById('plan-canvas');
    this.planCtx = this.planCanvas.getContext('2d');
    this.geselecteerd = null;
    this.hover = null;
    this.planHover = null;
    this.actief = false;
    this.verwijderModus = false;
    this.planVerwijder = false;
    this.multi = null;
    this._layout = [];
    this.typeIdx = 0;
    this.planType = 0;
    this.tipId = null;

    this.canvas.addEventListener('mousemove', e => this.onMove(e));
    this.canvas.addEventListener('mouseleave', () => { this.hover = null; this.tekenRooster(); });
    this.canvas.addEventListener('click', e => this.onClick(e, false));
    this.canvas.addEventListener('contextmenu', e => { e.preventDefault(); this.onClick(e, true); });
    this.planCanvas.addEventListener('mousemove', e => { this.planHover = this.planNaarHex(e); this.tekenPlan(); this.toonPlanInfo(); });
    this.planCanvas.addEventListener('mouseleave', () => { this.planHover = null; this.tekenPlan(); this.toonPlanInfo(); });
    this.planCanvas.addEventListener('click', e => this.onPlanClick(e, false));
    this.planCanvas.addEventListener('contextmenu', e => { e.preventDefault(); this.onPlanClick(e, true); });
    this.mapCanvas.addEventListener('click', e => this.onMapClick(e));
    this.mapCanvas.addEventListener('mousemove', e => this.onMapMove(e));
    // klimaat-aanpassen via gedelegeerde klik (patch-info wordt steeds opnieuw opgebouwd)
    document.getElementById('patch-info').addEventListener('click', e => {
      if (e.target.closest('.tol-knop')) this.adaptToward();
    });

    document.querySelectorAll('.editor-tab').forEach(tab => {
      if (!tab.dataset.tab) return;
      tab.addEventListener('click', () => {
        sfx.klik();
        this.toonTab(tab.dataset.tab);
      });
    });
    document.getElementById('btn-bevestig').addEventListener('click', () => this.bevestig());
    document.getElementById('btn-verwijder-modus').addEventListener('click', () => {
      this.verwijderModus = !this.verwijderModus;
      sfx.klik();
      this.updateVerwijderKnop();
    });
    document.getElementById('btn-plan-verwijder').addEventListener('click', () => {
      this.planVerwijder = !this.planVerwijder;
      sfx.klik();
      this.updateVerwijderKnop();
    });
    document.getElementById('editor-tip-ok').addEventListener('click', () => {
      sfx.klik();
      if (this.tipId && !this.spel.voortgang.tips.includes(this.tipId)) this.spel.voortgang.tips.push(this.tipId);
      this.tipId = null;
      this.toonTip();
    });
  }

  // De lay-out waar het organellenrooster nu aan werkt: de ene cel, of het gekozen celtype.
  get layout() { return this.multi ? this.multi.types[this.typeIdx].layout : this._layout; }
  set layout(v) { if (this.multi) this.multi.types[this.typeIdx].layout = v; else this._layout = v; }

  updateVerwijderKnop() {
    const btn = document.getElementById('btn-verwijder-modus');
    btn.classList.toggle('actief', this.verwijderModus);
    this.canvas.parentElement.classList.toggle('verwijder-modus', this.verwijderModus);
    const btn2 = document.getElementById('btn-plan-verwijder');
    btn2.classList.toggle('actief', this.planVerwijder);
    this.planCanvas.parentElement.classList.toggle('verwijder-modus', this.planVerwijder);
  }

  // Editor openen met huidige staat van het spel
  open(spel, rapport) {
    this.actief = true;
    this.spel = spel;
    this.mp = CONSTANTS.MUTATION_POINTS;
    // levende kopieën: pas bij bevestigen gaat het terug naar het spel
    this._layout = spel.layout.map(o => ({ ...o }));
    this.multi = spel.multi ? {
      types: spel.multi.types.map(t => ({ kleur: t.kleur, layout: t.layout.map(o => ({ ...o })) })),
      plan: spel.multi.plan.map(c => ({ ...c })),
    } : null;
    this.typeIdx = 0;
    this.planType = 0;
    this.membraan = spel.membraan;
    this.startMembraan = spel.membraan;
    this.patchKeuze = spel.patchId;
    this.rapport = rapport;
    this.tolerance = { ...spel.tolerance }; // werkkopie; aanpassen kost MP
    this.verwijderModus = false;
    this.planVerwijder = false;
    this.geselecteerd = null;
    this.infoId = null;
    this.planMelding = null; // een melding van de vorige generatie hoort hier niet meer
    this.nieuwOrg = (rapport && rapport.nieuwOrg) || [];
    this.updateVerwijderKnop();

    document.getElementById('editor').classList.add('open');
    document.querySelector('.editor-raam').classList.toggle('meercellig', !!this.multi);
    document.getElementById('tab-cel').textContent = this.multi ? 'Cell Types' : 'Build Cell';
    document.getElementById('gen-nummer').textContent = spel.generatie;
    this.bouwMembranen();
    this.vulRapport();
    this.toonTab(rapport ? 'rapport' : this.multi ? 'lichaam' : 'cel');
    this.updateAlles();
    this.tipId = null;
    this.toonTip();
  }

  sluit() {
    this.actief = false;
    document.getElementById('editor').classList.remove('open');
  }

  toonTab(naam) {
    document.querySelectorAll('.editor-tab').forEach(t => t.classList.toggle('actief', t.dataset.tab === naam));
    document.querySelectorAll('.editor-paneel').forEach(p => p.classList.toggle('zichtbaar', p.dataset.paneel === naam));
    this.tab = naam;
    if (naam === 'kaart') this.tekenKaart();
    if (naam === 'cel') this.resizeCanvas();
    if (naam === 'lichaam') { this.resizeCanvas(); this.bouwPlanTypes(); this.updatePlanStats(); this.toonPlanInfo(); }
    if (naam === 'ecosysteem') this.vulEcosysteem();
  }

  patch() { return patchNu(this.patchKeuze, this.spel.planeet); }

  // ——— uitleg-regel bovenin: één tip tegelijk, weg na "Got it" ———
  toonTip() {
    const el = document.getElementById('editor-tip');
    if (!this.spel) return;
    const v = this.spel.voortgang;
    if (!this.tipId) {
      const st = this.multi
        ? bodyStats(this.multi, this.membraan, this.patch(), this.tolerance)
        : buildStats(buildVan(this._layout), this.membraan, this.patch(), 1, this.tolerance);
      const vergrendeld = Object.keys(ORGANELLES).filter(id => !isUnlocked(v, id)).length;
      const tip = editorTip(v.tips, {
        gen: this.spel.generatie, netto: st.atpIn - st.atpUit, hexen: st.hexCount, heeftKern: st.heeftKern,
        multi: !!this.multi, vergrendeld, gemSpec: this.multi ? lichaamInfo(this.multi).gemSpec : 1,
        cellen: this.multi ? this.multi.plan.length : 1,
        partners: this._layout.filter(o => ['mitochondrion', 'chloroplast', 'chemoplast'].includes(o.id)).length,
      });
      if (tip) { this.tipId = tip.id; document.getElementById('editor-tip-tekst').textContent = tip.tekst; }
    }
    el.classList.toggle('zichtbaar', !!this.tipId);
  }

  // ——— ecosysteem-overzicht: soorten × patches met trend en heersers ———
  vulEcosysteem() {
    const { patchIds, soorten, heersers, fossielen } = ecosysteemData(this.spel.species);
    const pijl = (d) => d > 4 ? `<span class="eco-up">▲${d}</span>`
      : d < -4 ? `<span class="eco-down">▼${Math.abs(d)}</span>`
      : '<span class="eco-flat">·</span>';

    const koppen = patchIds.map(pid =>
      `<th>${PATCHES[pid].naam}<small>${PATCHES[pid].diepte}</small></th>`).join('');

    const rijen = soorten.map(sp => {
      const cellen = sp.cellen.map(c => {
        const heerst = heersers[c.pid] === sp.id && c.pop > 0;
        const leeg = c.pop <= 0;
        return `<td class="${heerst ? 'eco-heerser' : ''} ${leeg ? 'eco-leeg' : ''}">
          ${leeg ? '<span class="eco-streep">—</span>'
            : `<b>${c.pop}</b> ${pijl(c.delta)}${heerst ? '<span class="eco-kroon" title="rules this patch">★</span>' : ''}`}
        </td>`;
      }).join('');
      return `<tr class="${sp.isPlayer ? 'eco-speler' : ''} ${sp.dood ? 'eco-uitgestorven' : ''}">
        <th class="eco-soort">
          <i style="background:${sp.kleur}"></i>
          <span>${sp.naam}${sp.isPlayer ? ' <em>(you)</em>' : ''}${sp.nieuw ? ' <em class="eco-nieuw">new</em>' : ''}</span>
          <small class="eco-rol">${sp.rol}${sp.lijf ? ` · <b class="eco-lijf">${sp.isPlayer ? 'body' : sp.lijf.vorm} of ${sp.lijf.cellen} cells</b>` : ''}${sp.ouder ? ` · from ${sp.ouder}` : ''}</small>
        </th>
        ${cellen}
        <td class="eco-totaal"><b>${sp.totaal}</b></td>
      </tr>`;
    }).join('');

    document.getElementById('eco-inhoud').innerHTML = `
      <h3>The living sea</h3>
      <p class="klein">Every species across every patch, and what each one lives on. Numbers are populations, counted in cells: a species of bodies has fewer individuals than its number suggests. ▲▼ show the change since last generation. ★ marks who rules each patch. Species change with the sea: new ones split off where there is room, and one that finds no living anywhere dies out.</p>
      <div class="eco-tabel-wrap">
        <table class="eco-tabel">
          <thead><tr><th class="eco-hoek">Species ╲ Patch</th>${koppen}<th>Total</th></tr></thead>
          <tbody>${rijen}</tbody>
        </table>
      </div>
      ${fossielen.length ? `<div class="fossielen"><h4>Extinct</h4>${fossielen.map(f =>
        `<span class="fossiel"><i style="background:${f.kleur}"></i>${f.naam} <small>${NICHES[f.rol] ? NICHES[f.rol].rol + ' · ' : ''}generation ${Math.max(1, f.van)}–${f.tot}</small></span>`).join('')}</div>` : ''}`;
  }

  // ——— bouwplan & statistieken ———
  buildVanLayout() { return buildVan(this.layout); }

  heeftKern() { return this.layout.some(o => o.id === 'nucleus'); }

  updateAlles() {
    document.getElementById('mp-waarde').textContent = this.mp;
    document.getElementById('mp-balk').style.width = `${this.mp}%`;
    this.bouwPalet();
    this.updateStats();
    this.tekenRooster();
    if (this.multi) {
      this.bouwTypeRij();
      this.bouwPlanTypes();
      this.updatePlanStats();
      this.tekenPlan();
    }
    this.toonTip();
  }

  updateStats() {
    const build = this.buildVanLayout();
    const patch = this.patch();
    const st = buildStats(build, this.membraan, patch, 1, this.tolerance);
    const el = document.getElementById('stats-lijst');
    const netto = st.atpIn - st.atpUit;
    const zwemNetto = netto - st.zwemkosten * st.mem.beweging;
    // organellen draaien alleen zo hard als nodig: in rust verbrand je glucose naar verbruik, niet naar vermogen
    const glucoseNetto = st.glucoseIn - glucoseRust(st);

    const rij = (label, waarde, kleur) =>
      `<div class="stat-rij"><span>${label}</span><strong style="color:${kleur || 'var(--inkt)'}">${waarde}</strong></div>`;

    const spec = specialisatie(build);
    const atpProc = st.atpUit - st.osmo;
    el.innerHTML = [
      `<div class="stat-kop">ATP balance in ${patch.naam}${this.multi ? ' · one cell' : ''}</div>`,
      rij('Production', `+${formatNum(st.atpIn)} /s`, 'var(--bio)'),
      rij('Osmoregulation', `−${formatNum(st.osmo)} /s`, 'var(--warm)'),
      atpProc > 0.001 ? rij('Processes', `−${formatNum(atpProc)} /s`, 'var(--warm)') : '',
      st.tolPen > 0.001 ? rij('· incl. climate strain', `+${Math.round(st.tolPen * 100)}%`, 'var(--gevaar)') : '',
      rij('Resting', `${zin(netto)} /s`, netto >= 0 ? 'var(--bio)' : 'var(--gevaar)'),
      rij('Swimming', `${zin(zwemNetto)} /s`, zwemNetto >= 0 ? 'var(--bio)' : 'var(--warm)'),
      `<div class="stat-kop">Glucose</div>`,
      rij('Made', `+${formatNum(st.glucoseIn, 3)} /s`, st.glucoseIn > 0.0005 ? 'var(--bio)' : 'var(--inkt-zacht)'),
      rij('Burned at rest', `−${formatNum(glucoseRust(st), 3)} /s`, 'var(--warm)'),
      rij('Balance', `${zin(glucoseNetto, 3)} /s`, glucoseNetto >= 0 ? 'var(--bio)' : 'var(--inkt-zacht)'),
      glucoseNetto < 0 ? rij('A full store lasts', `${Math.round(st.storage / -glucoseNetto)} s`) : rij('Feeds itself', 'yes', 'var(--bio)'),
      `<div class="stat-kop">Body</div>`,
      rij('Size', `${st.hexCount} hexes`),
      rij('Speed', `${formatNum(st.snelheid / 10)}`),
      rij('Storage', `${formatNum(st.storage)}`),
      rij('Hit points', `${st.maxHp}`),
      rij(this.multi ? 'Full division cost' : 'Division cost', `${kort(st.reproAmmonia)} ammonia + ${kort(st.reproFosfaat)} phosphate`),
      this.multi ? `<div class="stat-kop">Division of labour</div>` : '',
      this.multi ? rij('Specialisation', `${Math.round(spec * 100)}%`, spec >= 0.4 ? 'var(--bio)' : 'var(--warm)') : '',
      this.multi ? rij('Output bonus', `+${Math.round(spec * CONSTANTS.CELL_SPECIALIZATION_STRENGTH * 100)}%`, 'var(--bio)') : '',
    ].join('');

    const tip = document.getElementById('stats-advies');
    if (this.multi) {
      const eerste = this.multi.plan[0].t === this.typeIdx;
      if (netto < 0 && eerste) {
        tip.textContent = '⚠ This is your first cell: every life starts as this one cell, alone. It burns more ATP than it makes — it will not survive long enough to grow the rest.';
        tip.className = 'advies slecht';
      } else if (netto < 0) {
        tip.textContent = 'This cell type cannot feed itself. That is fine inside a body whose other cells make the power — it is how specialists work.';
        tip.className = 'advies matig';
      } else {
        tip.textContent = spec >= 0.4
          ? '✓ A real specialist: one job, done well.'
          : 'A jack of all trades. Strip it down to one task and the cell does that task up to 50% better.';
        tip.className = spec >= 0.4 ? 'advies goed' : 'advies matig';
      }
      return;
    }
    if (netto < 0) {
      tip.textContent = '⚠ At rest you burn more ATP than you make. This will go wrong: add energy organelles or make your cell smaller.';
      tip.className = 'advies slecht';
    } else if (zwemNetto < 0) {
      tip.textContent = 'While swimming you eat into your reserves — swim in bursts or increase production.';
      tip.className = 'advies matig';
    } else if (glucoseNetto < 0 && st.storage / -glucoseNetto < 45) {
      tip.textContent = `Enough ATP — but this cell burns a full glucose store in ${Math.round(st.storage / -glucoseNetto)} seconds. You will have to eat often, or give it a way to make its own food.`;
      tip.className = 'advies matig';
    } else {
      tip.textContent = '✓ Healthy energy balance. This cell can survive here.';
      tip.className = 'advies goed';
    }
  }

  // ——— palet: eerst wat je hebt vrijgespeeld, dan wat je nog kunt verdienen ———
  bouwPalet() {
    const el = document.getElementById('organel-palet');
    const v = this.spel.voortgang;
    const kern = this.heeftKern();
    el.innerHTML = '';
    const alle = Object.entries(ORGANELLES);
    const vrij = alle.filter(([id]) => isUnlocked(v, id));
    const slot = alle.filter(([id]) => !isUnlocked(v, id));

    const kaartVoor = (id, org, opSlot) => {
      const mistKern = org.vereistKern && !kern;
      const alKern = id === 'nucleus' && kern;
      const teDuur = org.mp > this.mp;
      const kaart = document.createElement('button');
      const nieuw = this.nieuwOrg.includes(id);
      kaart.className = 'organel-kaart'
        + (this.geselecteerd === id ? ' geselecteerd' : '')
        + (opSlot ? ' slot' : (mistKern || alKern || teDuur ? ' uit' : ''))
        + (nieuw ? ' nieuw' : '');
      kaart.innerHTML = `
        <canvas width="44" height="44"></canvas>
        <span class="ok-naam">${org.naam}</span>
        <span class="ok-mp">${org.mp} MP</span>
        ${opSlot ? '<span class="ok-slot">🔒 locked</span>' : mistKern ? '<span class="ok-slot">needs nucleus</span>' : alKern ? '<span class="ok-slot">placed</span>' : ''}
        ${nieuw ? '<span class="ok-nieuw">NEW</span>' : ''}
      `;
      kaart.addEventListener('click', () => {
        if (opSlot || mistKern || alKern) {
          // niet te plaatsen, maar wel te bekijken: zo zie je wat je ervoor moet doen
          sfx.fout();
          this.infoId = id;
          this.toonInfo(id);
          return;
        }
        this.geselecteerd = this.geselecteerd === id ? null : id;
        this.infoId = this.geselecteerd;
        sfx.klik();
        this.bouwPalet();
        this.tekenRooster();
      });
      // zweven over een kaart toont de economie van dat organel
      kaart.addEventListener('mouseenter', () => this.toonInfo(id));
      kaart.addEventListener('mouseleave', () => this.toonInfo(this.infoId));
      el.appendChild(kaart);
      tekenMiniGlyph(kaart.querySelector('canvas'), org);
    };

    for (const [id, org] of vrij) kaartVoor(id, org, false);
    if (slot.length) {
      const kop = document.createElement('p');
      kop.className = 'palet-kop';
      kop.textContent = 'Locked — earn them in the sea';
      el.appendChild(kop);
      for (const [id, org] of slot) kaartVoor(id, org, true);
    }
    this.toonInfo(this.infoId);
  }

  // ——— infokaart: wat doet dit organel in de economie van je cel? ———
  toonInfo(id) {
    const el = document.getElementById('organel-info');
    if (!id) {
      const touch = document.body.classList.contains('touch');
      const verwijderTekst = touch
        ? 'Tap a card to see what it does, then tap the grid to place it. Use “Remove” to take parts off (10 MP).'
        : 'Pick an organelle to see what it does — hover over the cards. Click the grid to place it, right-click (or “Remove”) takes it off (10 MP).';
      el.innerHTML = `<p class="oi-leeg">${verwijderTekst}</p>`;
      return;
    }
    const org = ORGANELLES[id];
    const chips = [];

    // processen: inputs → outputs per seconde, in stofkleuren
    for (const [procId, rate] of Object.entries(org.processes)) {
      const proc = PROCESSES[procId];
      const deel = (obj) => Object.entries(obj).map(([c, n]) => {
        const comp = COMPOUNDS[c];
        const omg = comp.ambient ? '◦' : '';
        return `<b style="color:${comp.kleur}">${fmtRate(n * rate)} ${comp.naam}${omg}</b>`;
      }).join(' <span class="oi-plus">+</span> ');
      chips.push(`<span class="oi-chip proces">${deel(proc.in)} <span class="oi-pijl">→</span> ${deel(proc.out)} <em>/s</em></span>`);
    }

    // vaste economie-effecten
    chips.push(`<span class="oi-chip kost">upkeep <b style="color:var(--warm)">−${org.hexes.length} ATP</b>/s (osmoregulation)</span>`);
    if (org.storage) chips.push(`<span class="oi-chip">storage <b style="color:var(--bio)">+${org.storage}</b></span>`);
    if (id === 'flagellum') chips.push(`<span class="oi-chip">speed <b style="color:var(--bio)">++</b> · while swimming <b style="color:var(--warm)">−${CONSTANTS.FLAGELLUM_COST} ATP</b>/s</span>`);
    if (id === 'cilia') chips.push(`<span class="oi-chip">turn speed <b style="color:var(--bio)">++</b></span>`);
    if (org.wapen) chips.push(`<span class="oi-chip">weapon: <b style="color:var(--gevaar)">damages cells</b> on contact</span>`);
    if (org.toxine) chips.push(`<span class="oi-chip">weapon: <b style="color:#a6e22e">release a toxin cloud</b> (F / button)</span>`);
    if (org.lysosoom) chips.push(`<span class="oi-chip">digests engulfed prey <b style="color:var(--bio)">much faster</b> + cracks tough walls</span>`);
    if (org.neus) chips.push(`<span class="oi-chip">shows <b style="color:var(--bio)">arrows to the nearest food</b> and building material</span>`);
    if (org.eukaryoot) chips.push(`<span class="oi-chip">unlocks <b style="color:var(--bio)">advanced organelles</b></span>`);
    chips.push(`<span class="oi-chip">division cost <b style="color:${COMPOUNDS.ammonia.kleur}">+${org.comp.ammonia} ammonia</b> <b style="color:${COMPOUNDS.phosphates.kleur}">+${org.comp.phosphates} phosphate</b></span>`);

    // vergrendeld? vertel precies hoe je het verdient, met de stand van nu
    let slotBlok = '';
    if (!isUnlocked(this.spel.voortgang, id)) {
      const s = slotTekst(this.spel.unlockCtx, id);
      slotBlok = `<div class="oi-slot"><b>🔒 How to unlock</b><br>${s.hoe}${s.voortgang ? `<em>So far: ${s.voortgang}</em>` : ''}</div>`;
    } else if (org.vereistKern && !this.heeftKern()) {
      slotBlok = `<div class="oi-slot"><b>Needs a nucleus</b><br>You have earned this organelle, but ${this.multi ? 'this cell type' : 'your cell'} needs a nucleus before it can hold one.</div>`;
    }

    const heeftOmgeving = Object.keys(org.processes).some(p => Object.keys(PROCESSES[p].in).some(c => COMPOUNDS[c].ambient));
    el.innerHTML = `
      <div class="oi-kop">
        <canvas width="52" height="52"></canvas>
        <div>
          <strong>${org.naam}</strong>
          <span class="oi-meta">${org.mp} MP · ${org.hexes.length} hex${org.hexes.length > 1 ? 'es' : ''}${org.vereistKern ? ' · needs nucleus' : ''}</span>
        </div>
      </div>
      <p class="oi-uitleg">${org.uitleg}</p>
      ${slotBlok}
      <div class="oi-chips">${chips.join('')}</div>
      ${heeftOmgeving ? '<p class="oi-voetnoot">◦ = taken from the environment — check the patch map to see where it is plentiful.</p>' : ''}
    `;
    tekenMiniGlyph(el.querySelector('canvas'), org);
  }

  bouwMembranen() {
    const el = document.getElementById('membraan-lijst');
    el.innerHTML = '';
    for (const [id, mem] of Object.entries(MEMBRANES)) {
      const actief = this.membraan === id;
      const kost = id === this.startMembraan ? 0 : CONSTANTS.MEMBRANE_CHANGE_MP;
      const kaart = document.createElement('button');
      kaart.className = 'membraan-kaart' + (actief ? ' geselecteerd' : '');
      kaart.innerHTML = `
        <strong>${mem.naam}</strong>
        <span class="mk-stats">♥ ${mem.hp} · speed ×${formatNum(mem.beweging)} · absorb ×${formatNum(mem.absorptie)} · upkeep ×${formatNum(mem.osmo)} · toxin-res ×${formatNum(mem.toxine)}</span>
        <span class="mk-uitleg">${mem.uitleg}</span>
        ${kost > 0 && !actief ? `<span class="ok-mp">${kost} MP</span>` : ''}
      `;
      kaart.addEventListener('click', () => {
        if (actief) return;
        const terug = this.membraan !== this.startMembraan; // terugwisselen geeft MP terug
        const kosten = id === this.startMembraan ? 0 : CONSTANTS.MEMBRANE_CHANGE_MP;
        const restitutie = terug ? CONSTANTS.MEMBRANE_CHANGE_MP : 0;
        if (this.mp + restitutie < kosten) { sfx.fout(); return; }
        this.mp = this.mp + restitutie - kosten;
        this.membraan = id;
        sfx.plaats();
        this.bouwMembranen();
        this.updateAlles();
      });
      el.appendChild(kaart);
    }
  }

  // ——— hexrooster ———
  resizeCanvas() {
    for (const cv of [this.canvas, this.planCanvas]) {
      const rect = cv.parentElement.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue; // tab niet zichtbaar
      cv.width = rect.width * DPR;
      cv.height = rect.height * DPR;
      cv.style.width = rect.width + 'px';
      cv.style.height = rect.height + 'px';
    }
    this.tekenRooster();
    if (this.multi) this.tekenPlan();
  }

  hexMaat() { return Math.min(this.canvas.width, this.canvas.height) / (GRID_R * 4 + 2); }

  canvasNaarHex(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * DPR - this.canvas.width / 2;
    const y = (e.clientY - rect.top) * DPR - this.canvas.height / 2;
    return pixelToHex(x, y, this.hexMaat());
  }

  binnenRooster(q, r, straal = GRID_R) {
    const s = -q - r;
    return Math.max(Math.abs(q), Math.abs(r), Math.abs(s)) <= straal;
  }

  bezet(q, r) {
    return this.layout.find(o => {
      const org = ORGANELLES[o.id];
      return org.hexes.some(([hq, hr]) => o.q + hq === q && o.r + hr === r);
    });
  }

  onMove(e) {
    this.hover = this.canvasNaarHex(e);
    this.tekenRooster();
  }

  onClick(e, rechts) {
    const h = this.canvasNaarHex(e);
    if (!this.binnenRooster(h.q, h.r)) return;

    // rechtsklik (muis) óf de remove-modus (touch) verwijdert
    if (rechts || this.verwijderModus) {
      const o = this.bezet(h.q, h.r);
      if (!o) return;
      if (this.layout.length <= 1) { sfx.fout(); return; } // minstens één organel
      const geplaatstNu = o.nieuw === true;
      const kosten = geplaatstNu || o.vers ? 0 : CONSTANTS.REMOVE_ORGANELLE_MP;
      const restitutie = geplaatstNu ? ORGANELLES[o.id].mp : 0;
      if (this.mp < kosten) { sfx.fout(); return; }
      // laatste kern verwijderen terwijl er kern-organellen zijn? niet toegestaan
      if (o.id === 'nucleus' && this.layout.filter(x => x.id === 'nucleus').length <= 1 && this.layout.some(x => ORGANELLES[x.id].vereistKern)) { sfx.fout(); return; }
      this.layout = this.layout.filter(x => x !== o);
      this.mp = clamp(this.mp + restitutie - kosten, 0, CONSTANTS.MUTATION_POINTS);
      sfx.klik();
      this.updateAlles();
      return;
    }

    if (!this.geselecteerd) return;
    const org = ORGANELLES[this.geselecteerd];
    if (!isUnlocked(this.spel.voortgang, this.geselecteerd)) { sfx.fout(); return; }
    if (org.vereistKern && !this.heeftKern()) { sfx.fout(); return; }
    if (this.geselecteerd === 'nucleus' && this.heeftKern()) { sfx.fout(); return; }
    if (org.mp > this.mp) { sfx.fout(); return; }
    // passen alle hexen?
    for (const [hq, hr] of org.hexes) {
      const q = h.q + hq, r = h.r + hr;
      if (!this.binnenRooster(q, r) || this.bezet(q, r)) { sfx.fout(); return; }
    }
    this.layout.push({ id: this.geselecteerd, q: h.q, r: h.r, nieuw: true });
    if (this.geselecteerd === 'nucleus') this.geselecteerd = null;
    this.mp -= org.mp;
    sfx.plaats();
    this.updateAlles();
  }

  tekenRooster() {
    const ctx = this.ctx;
    const w = this.canvas.width, h = this.canvas.height;
    const maat = this.hexMaat();
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);

    // lege hexen (blauwdrukstijl)
    for (let q = -GRID_R; q <= GRID_R; q++) {
      for (let r = -GRID_R; r <= GRID_R; r++) {
        if (!this.binnenRooster(q, r)) continue;
        const p = hexToPixel(q, r, maat);
        hexPad(ctx, p.x, p.y, maat * 0.94);
        ctx.strokeStyle = 'rgba(94,255,200,0.10)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // hover-voorbeeld
    if (this.hover && this.geselecteerd && this.binnenRooster(this.hover.q, this.hover.r)) {
      const org = ORGANELLES[this.geselecteerd];
      let past = org.mp <= this.mp && !(this.geselecteerd === 'nucleus' && this.heeftKern());
      for (const [hq, hr] of org.hexes) {
        const q = this.hover.q + hq, r = this.hover.r + hr;
        if (!this.binnenRooster(q, r) || this.bezet(q, r)) past = false;
      }
      for (const [hq, hr] of org.hexes) {
        const p = hexToPixel(this.hover.q + hq, this.hover.r + hr, maat);
        hexPad(ctx, p.x, p.y, maat * 0.94);
        ctx.fillStyle = past ? hexAlpha(org.kleur, 0.25) : 'rgba(255,77,126,0.25)';
        ctx.fill();
      }
    }

    // geplaatste organellen
    for (const o of this.layout) {
      const org = ORGANELLES[o.id];
      for (const [hq, hr] of org.hexes) {
        const p = hexToPixel(o.q + hq, o.r + hr, maat);
        hexPad(ctx, p.x, p.y, maat * 0.94);
        ctx.fillStyle = hexAlpha(org.kleur, o.nieuw ? 0.34 : 0.22);
        ctx.fill();
        ctx.strokeStyle = hexAlpha(org.kleur, 0.7);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      const c = hexToPixel(o.q, o.r, maat);
      tekenGlyphOpCtx(ctx, org, c.x, c.y, maat * 0.55);
    }

    ctx.restore();
  }

  // ═══════════ meercellig: celtypes ═══════════
  typeInfo(i) {
    const build = buildVan(this.multi.types[i].layout);
    const rol = typeRol(build);
    // twee types met dezelfde rol? dan krijgt de latere een letter
    const eerder = this.multi.types.slice(0, i).filter(t => typeRol(buildVan(t.layout)).naam === rol.naam).length;
    return {
      build, naam: eerder ? `${rol.naam} ${'BCDE'[eerder - 1]}` : rol.naam, glyph: rol.glyph, kleur: this.multi.types[i].kleur,
      spec: specialisatie(build),
      aantal: this.multi.plan.filter(c => c.t === i).length,
      hexen: Object.entries(build).reduce((s, [id, n]) => s + ORGANELLES[id].hexes.length * n, 0),
    };
  }

  // chips boven het organellenrooster: welk celtype bewerk je?
  bouwTypeRij() {
    const el = document.getElementById('type-rij');
    el.innerHTML = '';
    this.multi.types.forEach((t, i) => {
      const info = this.typeInfo(i);
      const chip = document.createElement('button');
      chip.className = 'type-chip' + (i === this.typeIdx ? ' geselecteerd' : '');
      chip.innerHTML = `<i style="background:${info.kleur}"></i>${info.naam} <em>×${info.aantal}</em>`;
      chip.addEventListener('click', () => {
        this.typeIdx = i;
        this.planType = i;
        this.geselecteerd = null; this.infoId = null;
        sfx.klik();
        this.updateAlles();
      });
      el.appendChild(chip);
    });
    const tekst = document.createElement('span');
    tekst.className = 'type-rij-tekst';
    tekst.textContent = this.multi.types[this.typeIdx].nieuw
      ? 'A fresh copy: taking parts off is free this generation.'
      : 'Changes apply to every cell of this type.';
    el.appendChild(tekst);
  }

  bouwPlanTypes() {
    if (!this.multi) return;
    const el = document.getElementById('plan-types');
    el.innerHTML = '';
    this.multi.types.forEach((t, i) => {
      const info = this.typeInfo(i);
      const delen = Object.entries(info.build)
        .filter(([id]) => id !== 'cytoplasm')
        .map(([id, n]) => `${n}× ${ORGANELLES[id].naam.toLowerCase()}`).join(', ') || 'cytoplasm only';
      const kaart = document.createElement('button');
      kaart.className = 'type-kaart' + (i === this.planType ? ' geselecteerd' : '');
      kaart.innerHTML = `
        <i style="background:${info.kleur}"></i>
        <strong>${info.naam}</strong>
        <span class="tk-n">×${info.aantal}</span>
        <span class="tk-meta">${delen}<br>${info.hexen} hexes · ${Math.round(info.spec * 100)}% specialised</span>`;
      kaart.addEventListener('click', () => {
        this.planType = i;
        sfx.klik();
        this.bouwPlanTypes();
        this.tekenPlan();
      });
      el.appendChild(kaart);
      if (i === this.planType) {
        const knoppen = document.createElement('div');
        knoppen.className = 'tk-knoppen';
        const bewerk = document.createElement('button');
        bewerk.className = 'knop mini';
        bewerk.textContent = 'Edit this cell type';
        bewerk.addEventListener('click', () => { this.typeIdx = i; sfx.klik(); this.toonTab('cel'); this.updateAlles(); });
        knoppen.appendChild(bewerk);
        if (this.multi.types.length > 1 && info.aantal === 0) {
          const weg = document.createElement('button');
          weg.className = 'knop mini';
          weg.textContent = 'Delete';
          weg.addEventListener('click', () => this.verwijderType(i));
          knoppen.appendChild(weg);
        }
        el.appendChild(knoppen);
      }
    });
    const vol = this.multi.types.length >= CONSTANTS.MAX_CELL_TYPES;
    const nieuw = document.createElement('button');
    nieuw.className = 'knop mini plan-nieuw';
    nieuw.disabled = vol || this.mp < CONSTANTS.NEW_CELL_TYPE_MP;
    nieuw.textContent = vol ? `${CONSTANTS.MAX_CELL_TYPES} cell types is the most a body can have`
      : `＋ New cell type: copy the selected one (${CONSTANTS.NEW_CELL_TYPE_MP} MP)`;
    nieuw.title = 'You can strip parts off the copy for free this generation.';
    nieuw.addEventListener('click', () => this.nieuwType());
    el.appendChild(nieuw);
  }

  nieuwType() {
    if (this.mp < CONSTANTS.NEW_CELL_TYPE_MP || this.multi.types.length >= CONSTANTS.MAX_CELL_TYPES) { sfx.fout(); return; }
    const bron = this.multi.types[this.planType];
    const gebruikt = this.multi.types.map(t => t.kleur);
    const kleur = TYPE_KLEUREN.find(k => !gebruikt.includes(k)) || TYPE_KLEUREN[this.multi.types.length % TYPE_KLEUREN.length];
    // een verse kopie mag je gratis uitkleden: zo maak je in één generatie een specialist
    this.multi.types.push({ kleur, layout: bron.layout.map(({ id, q, r }) => ({ id, q, r, vers: true })), nieuw: true });
    this.mp -= CONSTANTS.NEW_CELL_TYPE_MP;
    this.planType = this.multi.types.length - 1;
    this.typeIdx = this.planType;
    sfx.plaats();
    this.updateAlles();
  }

  verwijderType(i) {
    if (this.multi.types.length <= 1 || this.multi.plan.some(c => c.t === i)) { sfx.fout(); return; }
    if (this.multi.types[i].nieuw) {
      let restitutie = CONSTANTS.NEW_CELL_TYPE_MP;
      for (const o of this.multi.types[i].layout) if (o.nieuw) restitutie += ORGANELLES[o.id].mp;
      this.mp = clamp(this.mp + restitutie, 0, CONSTANTS.MUTATION_POINTS);
    }
    this.multi.types.splice(i, 1);
    for (const c of this.multi.plan) if (c.t > i) c.t--;
    this.planType = Math.min(this.planType, this.multi.types.length - 1);
    this.typeIdx = Math.min(this.typeIdx, this.multi.types.length - 1);
    sfx.klik();
    this.updateAlles();
  }

  // ═══════════ meercellig: lichaamsplan ═══════════
  planMaat() { return Math.min(this.planCanvas.width, this.planCanvas.height) / (PLAN_R * 4 + 2.6); }

  planNaarHex(e) {
    const rect = this.planCanvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * DPR - this.planCanvas.width / 2;
    const y = (e.clientY - rect.top) * DPR - this.planCanvas.height / 2;
    return pixelToHex(x, y, this.planMaat());
  }

  planCel(q, r) { return this.multi.plan.find(c => c.q === q && c.r === r); }

  planVerbonden(cellen) {
    if (!cellen.length) return false;
    const gezien = new Set([`${cellen[0].q},${cellen[0].r}`]);
    const rij = [cellen[0]];
    while (rij.length) {
      const c = rij.pop();
      for (const [dq, dr] of BUREN) {
        const sleutel = `${c.q + dq},${c.r + dr}`;
        if (gezien.has(sleutel)) continue;
        const buur = cellen.find(o => o.q === c.q + dq && o.r === c.r + dr);
        if (buur) { gezien.add(sleutel); rij.push(buur); }
      }
    }
    return gezien.size === cellen.length;
  }

  onPlanClick(e, rechts) {
    const h = this.planNaarHex(e);
    if (!this.binnenRooster(h.q, h.r, PLAN_R)) return;
    const plan = this.multi.plan;
    const cel = this.planCel(h.q, h.r);

    if (rechts || this.planVerwijder) {
      if (!cel) return;
      if (cel === plan[0]) { sfx.fout(); this.planMelding = 'That is your first cell: every life starts there. You can change its type, but not remove it.'; this.toonPlanInfo(); return; }
      const rest = plan.filter(c => c !== cel);
      if (!this.planVerbonden(rest)) { sfx.fout(); this.planMelding = 'Removing that cell would split your body in two.'; this.toonPlanInfo(); return; }
      if (!cel.nieuw && this.mp < CONSTANTS.BODY_CELL_REMOVE_MP) { sfx.fout(); return; }
      this.mp = clamp(this.mp + (cel.nieuw ? CONSTANTS.BODY_CELL_MP : -CONSTANTS.BODY_CELL_REMOVE_MP), 0, CONSTANTS.MUTATION_POINTS);
      this.multi.plan = rest;
      sfx.klik();
      this.planMelding = null;
      this.updateAlles();
      return;
    }

    if (cel) {
      // bestaande cel een ander type geven
      if (cel.t === this.planType) return;
      const kosten = cel.nieuw ? 0 : CONSTANTS.BODY_CELL_REMOVE_MP;
      if (this.mp < kosten) { sfx.fout(); return; }
      this.mp -= kosten;
      cel.t = this.planType;
      sfx.plaats();
      this.planMelding = null;
      this.updateAlles();
      return;
    }

    if (plan.length >= CONSTANTS.MAX_BODY_CELLS) { sfx.fout(); this.planMelding = `A body can have at most ${CONSTANTS.MAX_BODY_CELLS} cells.`; this.toonPlanInfo(); return; }
    if (!BUREN.some(([dq, dr]) => this.planCel(h.q + dq, h.r + dr))) { sfx.fout(); this.planMelding = 'A new cell has to touch the body.'; this.toonPlanInfo(); return; }
    if (this.mp < CONSTANTS.BODY_CELL_MP) { sfx.fout(); this.planMelding = `Adding a cell costs ${CONSTANTS.BODY_CELL_MP} MP. You are out of mutation points for this generation.`; this.toonPlanInfo(); return; }
    plan.push({ t: this.planType, q: h.q, r: h.r, nieuw: true });
    this.mp -= CONSTANTS.BODY_CELL_MP;
    sfx.plaats();
    this.planMelding = null;
    this.updateAlles();
  }

  tekenPlan() {
    if (!this.multi) return;
    const ctx = this.planCtx;
    const w = this.planCanvas.width, h = this.planCanvas.height;
    const maat = this.planMaat();
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);

    for (let q = -PLAN_R; q <= PLAN_R; q++) {
      for (let r = -PLAN_R; r <= PLAN_R; r++) {
        if (!this.binnenRooster(q, r, PLAN_R)) continue;
        const p = hexToPixel(q, r, maat);
        hexPad(ctx, p.x, p.y, maat * 0.95);
        ctx.strokeStyle = 'rgba(94,255,200,0.09)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // hover: waar zou een cel komen?
    const hv = this.planHover;
    if (hv && this.binnenRooster(hv.q, hv.r, PLAN_R) && !this.planCel(hv.q, hv.r) && !this.planVerwijder) {
      const kan = BUREN.some(([dq, dr]) => this.planCel(hv.q + dq, hv.r + dr))
        && this.mp >= CONSTANTS.BODY_CELL_MP && this.multi.plan.length < CONSTANTS.MAX_BODY_CELLS;
      const p = hexToPixel(hv.q, hv.r, maat);
      hexPad(ctx, p.x, p.y, maat * 0.95);
      ctx.fillStyle = kan ? hexAlpha(this.multi.types[this.planType].kleur, 0.22) : 'rgba(255,77,126,0.18)';
      ctx.fill();
    }

    const infos = this.multi.types.map((t, i) => this.typeInfo(i));
    this.multi.plan.forEach((c, i) => {
      const info = infos[c.t];
      const p = hexToPixel(c.q, c.r, maat);
      // een cel is rond: een bolletje in zijn hex
      ctx.beginPath(); ctx.arc(p.x, p.y, maat * 0.82, 0, TAU);
      ctx.fillStyle = hexAlpha(info.kleur, c.nieuw ? 0.36 : 0.22);
      ctx.fill();
      ctx.strokeStyle = hexAlpha(info.kleur, hv && hv.q === c.q && hv.r === c.r ? 1 : 0.8);
      ctx.lineWidth = (c.t === this.planType ? 2.6 : 1.5) * DPR;
      ctx.stroke();
      tekenGlyphOpCtx(ctx, { glyph: info.glyph, kleur: info.kleur }, p.x, p.y - maat * 0.08, maat * 0.42);
      // groeivolgorde
      ctx.fillStyle = 'rgba(232,246,240,0.7)';
      ctx.font = `${Math.round(maat * 0.26)}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), p.x, p.y + maat * 0.62);
      if (i === 0) {
        // de eerste cel: hier begint elk leven
        ctx.beginPath(); ctx.arc(p.x, p.y, maat * 0.95, 0, TAU);
        ctx.setLineDash([4 * DPR, 5 * DPR]);
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 1.3 * DPR;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });
    ctx.restore();
    // boven is voor: zo zwemt het lichaam
    ctx.fillStyle = 'rgba(232,246,240,0.5)';
    ctx.font = `${10 * DPR}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText('▲ FRONT', w / 2, 14 * DPR);
    ctx.fillStyle = 'rgba(232,246,240,0.3)';
    ctx.fillText('BACK', w / 2, h - 6 * DPR);
  }

  toonPlanInfo() {
    if (!this.multi) return;
    const el = document.getElementById('plan-info');
    if (this.planMelding) { el.innerHTML = `<b>${this.planMelding}</b>`; return; }
    const hv = this.planHover;
    const cel = hv ? this.planCel(hv.q, hv.r) : null;
    if (cel) {
      const i = this.multi.plan.indexOf(cel);
      const b = lichaamBonussen(this.multi)[i];
      const info = this.typeInfo(cel.t);
      el.innerHTML = `<b>Cell ${i + 1} · ${info.naam}</b>${i === 0 ? ' — your first cell: every life starts here' : ''}<br>
        Works <b>+${Math.round(b.bonus * 100)}%</b> better: +${Math.round(b.spec * CONSTANTS.CELL_SPECIALIZATION_STRENGTH * 100)}% from specialisation,
        +${Math.round(b.zelfde * CONSTANTS.CELL_ADJACENCY_SPECIALIZATION_BONUS * 100)}% from ${b.zelfde} neighbour${b.zelfde === 1 ? '' : 's'} of its own kind.`;
      return;
    }
    const touch = document.body.classList.contains('touch');
    el.innerHTML = touch
      ? `Pick a cell type on the left, then tap an empty spot next to your body to add a cell (${CONSTANTS.BODY_CELL_MP} MP). Tap a cell to give it the selected type. The numbers are the order in which your body grows — and grows back when a cell is lost.`
      : `Pick a cell type on the left, then click an empty spot next to your body to add a cell (${CONSTANTS.BODY_CELL_MP} MP). Click a cell to give it the selected type; right-click removes it. The numbers are the order in which your body grows — and grows back when a cell is lost.`;
  }

  updatePlanStats() {
    if (!this.multi) return;
    const patch = this.patch();
    const vol = bodyStats(this.multi, this.membraan, patch, this.tolerance);
    const een = bodyStats(this.multi, this.membraan, patch, this.tolerance, 1);
    const info = lichaamInfo(this.multi);
    const netto = vol.atpIn - vol.atpUit;
    const zwem = netto - vol.zwemkosten * vol.mem.beweging;
    const eenNetto = een.atpIn - een.atpUit;
    const glucose = vol.glucoseIn - glucoseRust(vol);
    let groei = 0;
    for (const c of this.multi.plan.slice(1)) {
      const k = delingsKosten(buildVan(this.multi.types[c.t].layout));
      groei += (k.ammonia + k.fosfaat) * CONSTANTS.BODY_GROWTH_COST;
    }
    const rij = (label, waarde, kleur) =>
      `<div class="stat-rij"><span>${label}</span><strong style="color:${kleur || 'var(--inkt)'}">${waarde}</strong></div>`;
    const eis = (ok, label, waarde) =>
      `<div class="eis ${ok ? 'ok' : ''}"><i>${ok ? '✓' : '○'}</i><span>${label}</span><b>${waarde}</b></div>`;
    const C = CONSTANTS;

    document.getElementById('plan-stats').innerHTML = [
      `<div class="stat-kop">Fully grown · ${info.cellen} cells in ${patch.naam}</div>`,
      rij('Production', `+${formatNum(vol.atpIn)} /s`, 'var(--bio)'),
      rij('Upkeep', `−${formatNum(vol.atpUit)} /s`, 'var(--warm)'),
      rij('Resting', `${zin(netto)} /s`, netto >= 0 ? 'var(--bio)' : 'var(--gevaar)'),
      rij('Swimming', `${zin(zwem)} /s`, zwem >= 0 ? 'var(--bio)' : 'var(--warm)'),
      rij('Glucose made', `+${formatNum(vol.glucoseIn, 3)} /s`, vol.glucoseIn > 0.0005 ? 'var(--bio)' : 'var(--inkt-zacht)'),
      rij('Glucose burned', `−${formatNum(vol.glucoseRust, 3)} /s`, 'var(--warm)'),
      glucose < 0
        ? rij('A full store lasts', `${Math.round(vol.storage / -glucose)} s`, vol.storage / -glucose < 90 ? 'var(--gevaar)' : 'var(--inkt)')
        : rij('Feeds itself', vol.units.some(u => u.build.chromatophore || u.build.chloroplast) && patch.ambient.sunlight > 0 ? 'yes, in daylight' : 'yes', 'var(--bio)'),
      rij('Speed', `${formatNum(vol.snelheid / 10)}`),
      rij('Storage', `${formatNum(vol.storage)}`),
      rij('Hit points', `${vol.mem.hp} per cell`),
      rij('Soaks up clouds', `×${formatNum(vol.oppervlak)}${vol.spreiding > 0.25 ? ' · spread out' : vol.spreiding < 0.08 ? ' · compact' : ''}`),
      `<div class="stat-kop">As a single first cell</div>`,
      rij('Resting', `${zin(eenNetto)} /s`, eenNetto >= 0 ? 'var(--bio)' : 'var(--gevaar)'),
      rij('To grow the rest', `${formatNum(groei)} building material`),
      `<div class="stat-kop">To outgrow the microscope</div>`,
      eis(info.cellen >= C.COLONY_SIZE_REQUIRED_FOR_MACROSCOPIC, 'Cells', `${info.cellen} / ${C.COLONY_SIZE_REQUIRED_FOR_MACROSCOPIC}`),
      eis(info.typesInGebruik >= C.CELL_TYPES_REQUIRED_FOR_MACROSCOPIC, 'Cell types in use', `${info.typesInGebruik} / ${C.CELL_TYPES_REQUIRED_FOR_MACROSCOPIC}`),
      eis(info.gemSpec >= C.SPECIALIZATION_REQUIRED_FOR_MACROSCOPIC, 'Average specialisation', `${Math.round(info.gemSpec * 100)}% / ${Math.round(C.SPECIALIZATION_REQUIRED_FOR_MACROSCOPIC * 100)}%`),
    ].join('');

    const tip = document.getElementById('plan-advies');
    if (eenNetto < 0) {
      tip.textContent = '⚠ Your first cell cannot keep itself alive. Every life starts as that one cell, alone — give it a way to make energy, or pick another type for cell 1.';
      tip.className = 'advies slecht';
    } else if (netto < 0) {
      tip.textContent = '⚠ Fully grown, this body burns more ATP than it makes. Add power cells or drop a few hungry ones.';
      tip.className = 'advies slecht';
    } else if (glucose < 0 && vol.storage / -glucose < 90) {
      tip.textContent = `⚠ Fully grown, this body burns a full glucose store in ${Math.round(vol.storage / -glucose)} seconds. No sea has that many sugar clouds. Give it green cells that make food — or it must live by swallowing other cells.`;
      tip.className = 'advies slecht';
    } else if (info.macro) {
      tip.textContent = '✓ This body is ready. Grow it to its full size out in the sea, reproduce, and you have outgrown the microscope.';
      tip.className = 'advies goed';
    } else if (zwem < 0) {
      tip.textContent = 'This body lives, but swimming eats into its reserves. More power cells, or fewer flagella.';
      tip.className = 'advies matig';
    } else {
      tip.textContent = '✓ A body that can live. Now make it bigger and give its cells different jobs.';
      tip.className = 'advies goed';
    }
  }

  // ——— patchkaart ———
  onMapMove(e) {
    const p = this.mapPatchOnder(e);
    this.mapCanvas.style.cursor = p ? 'pointer' : 'default';
  }

  mapPatchOnder(e) {
    const rect = this.mapCanvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    for (const [pid, patch] of Object.entries(PATCHES)) {
      if (Math.hypot(x - patch.pos[0], y - patch.pos[1]) < 0.075) return pid;
    }
    return null;
  }

  onMapClick(e) {
    const pid = this.mapPatchOnder(e);
    if (!pid) return;
    const huidig = this.spel.patchId;
    const magNaartoe = pid === huidig || PATCHES[huidig].buren.includes(pid);
    if (!magNaartoe) { sfx.fout(); return; }
    this.patchKeuze = pid;
    sfx.klik();
    this.tekenKaart();
    this.updateStats();
    if (this.multi) this.updatePlanStats();
  }

  tekenKaart() {
    const cv = this.mapCanvas;
    const rect = cv.parentElement.getBoundingClientRect();
    cv.width = rect.width * DPR;
    cv.height = Math.max(rect.height, 200) * DPR;
    cv.style.width = rect.width + 'px';
    cv.style.height = Math.max(rect.height, 200) + 'px';
    const ctx = this.mapCtx;
    const w = cv.width, h = cv.height;
    const planeet = this.spel.planeet;

    // dieptegradiënt
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0b3540');
    g.addColorStop(0.5, '#06202c');
    g.addColorStop(1, '#040608');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // verbindingen
    ctx.lineWidth = 2 * DPR;
    for (const patch of Object.values(PATCHES)) {
      for (const buur of patch.buren) {
        const b = PATCHES[buur];
        ctx.strokeStyle = 'rgba(94,255,200,0.16)';
        ctx.beginPath();
        ctx.moveTo(patch.pos[0] * w, patch.pos[1] * h);
        ctx.lineTo(b.pos[0] * w, b.pos[1] * h);
        ctx.stroke();
      }
    }

    const huidig = this.spel.patchId;
    for (const [pid, patch] of Object.entries(PATCHES)) {
      const x = patch.pos[0] * w, y = patch.pos[1] * h;
      const R = 0.052 * Math.min(w, h * 1.4);
      const bereikbaar = pid === huidig || PATCHES[huidig].buren.includes(pid);
      const gekozen = pid === this.patchKeuze;
      const nu = patchNu(pid, planeet);

      ctx.beginPath(); ctx.arc(x, y, R, 0, TAU);
      ctx.fillStyle = hexAlpha(patch.accent, gekozen ? 0.4 : bereikbaar ? 0.18 : 0.07);
      ctx.fill();
      ctx.lineWidth = (gekozen ? 3 : 1.5) * DPR;
      ctx.strokeStyle = hexAlpha(patch.accent, gekozen ? 1 : bereikbaar ? 0.6 : 0.2);
      ctx.stroke();
      if (pid === huidig) {
        ctx.beginPath(); ctx.arc(x, y, R * 1.35, 0, TAU);
        ctx.setLineDash([4 * DPR, 6 * DPR]);
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 1.2 * DPR;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // gebeurtenis in deze patch
      if (nu.eventHier) {
        ctx.font = `${Math.round(R * 0.9)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(EVENTS[nu.eventHier].sym, x, y + R * 0.32);
      }

      ctx.fillStyle = bereikbaar ? '#e8f6f0' : 'rgba(232,246,240,0.35)';
      ctx.font = `${11 * DPR}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(patch.naam.toUpperCase(), x, y + R + 14 * DPR);
      ctx.fillStyle = 'rgba(232,246,240,0.45)';
      ctx.font = `${9 * DPR}px "IBM Plex Mono", monospace`;
      ctx.fillText(patch.diepte, x, y + R + 26 * DPR);
    }

    // infopaneel van gekozen patch — de waarden van nú, niet die van het begin
    const patch = this.patch();
    const el = document.getElementById('patch-info');
    const balk = (label, v, kleur) => `
      <div class="omg-rij"><span>${label}</span>
        <span class="omg-balk"><i style="width:${Math.round(clamp(v, 0, 1) * 100)}%;background:${kleur}"></i></span>
      </div>`;
    const bewoners = patchPopulaties(this.spel.species, this.patchKeuze);
    const niches = nicheOverzicht(this.spel.species, this.patchKeuze, this.spel.planeet);
    el.innerHTML = `
      <h3 style="color:${patch.accent}">${patch.naam} <small>· ${patch.diepte}</small></h3>
      <p>${patch.info}</p>
      ${patch.eventHier ? `<span class="event-chip">${EVENTS[patch.eventHier].sym} ${EVENTS[patch.eventHier].naam}: ${EVENTS[patch.eventHier].kort}</span>` : ''}
      ${balk('Sunlight', patch.ambient.sunlight, COMPOUNDS.sunlight.kleur)}
      ${balk('Oxygen', patch.ambient.oxygen, COMPOUNDS.oxygen.kleur)}
      ${balk('Sulfide (H₂S)', patch.ambient.hydrogensulfide, COMPOUNDS.hydrogensulfide.kleur)}
      ${balk('Glucose', patch.clouds.glucose, COMPOUNDS.glucose.kleur)}
      ${balk('Ammonia', patch.clouds.ammonia, COMPOUNDS.ammonia.kleur)}
      ${balk('Phosphate', patch.clouds.phosphates, COMPOUNDS.phosphates.kleur)}
      ${balk('Iron', patch.clouds.iron, COMPOUNDS.iron.kleur)}
      <h4>Climate &amp; your tolerance</h4>
      <div class="klimaat-rij"><span>Temperature</span><b>${patch.temp}°C</b><em>you: ${Math.round(this.tolerance.temp)}°C</em></div>
      <div class="klimaat-rij"><span>Pressure</span><b>${patch.pressure}</b><em>you: ${Math.round(this.tolerance.pressure)}</em></div>
      ${(() => {
        const pen = tolerancePenalty(patch, this.tolerance);
        if (pen <= 0.01) return '<p class="klimaat-straf goed">✓ Well adapted to this climate.</p>';
        return `<p class="klimaat-straf slecht">⚠ Climate strain: +${Math.round(pen * 100)}% osmoregulation upkeep here.</p>
          <button class="knop mini tol-knop" ${this.mp < TOLERANCE.stepMP ? 'disabled' : ''}>Adapt toward this patch (−${TOLERANCE.stepMP} MP)</button>`;
      })()}
      <h4>Inhabitants</h4>
      ${bewoners.length === 0 ? '<p class="leeg">Uninhabited.</p>' : bewoners.map(b =>
        `<div class="bewoner"><i style="background:${b.kleur}"></i><em>${b.naam}</em><span>${NICHES[b.rol].rol}${b.rol === 'prooi' || b.rol === 'lijven' ? ' ⚔' : ''}${b.lijf ? ` · ${b.lijf.vorm} of ${b.lijf.cellen}` : ''} · ${b.pop}</span></div>`
      ).join('')}
      <h4>Who lives on what</h4>
      ${niches.map(n => `
        <div class="niche-rij">
          <span class="niche-naam">${n.naam}</span>
          <span class="niche-balk">${n.houders.map(h => `<i title="${h.naam}" style="width:${(h.deel * 100).toFixed(1)}%;background:${h.kleur}"></i>`).join('')}</span>
          <small>${n.houders.length ? n.houders.slice(0, 2).map(h => `${h.naam} ${Math.round(h.deel * 100)}%`).join(' · ') : 'nobody yet'}${n.vrij > 0.3 ? ` · <b>${Math.round(n.vrij * 100)}% unused</b>` : ''}</small>
        </div>`).join('')}
      ${this.patchKeuze !== this.spel.patchId ? `<p class="migratie">→ When you confirm, about a third of your species here migrates to ${patch.naam} — and you swim with them.</p>` : ''}
    `;
  }

  // ——— generatierapport ———
  vulRapport() {
    const el = document.getElementById('rapport-inhoud');
    const r = this.rapport;
    const v = this.spel.voortgang;
    const planeet = this.spel.planeet;
    const volgende = REIS.find(m => !v.mijlpalen.includes(m.id));

    const reis = `
      <div class="rapport-blok">
        <h4>Your journey</h4>
        <ul class="reis-lijst">
          ${REIS.map(m => {
            const klaar = v.mijlpalen.includes(m.id);
            const nu = volgende && volgende.id === m.id;
            return `<li class="${klaar ? 'klaar' : nu ? 'nu' : ''}"><b>${m.naam}</b>${nu ? `<span>${m.doel}</span>` : ''}</li>`;
          }).join('')}
        </ul>
      </div>`;

    const meter = (label, v01, kleur) => `
      <div class="meter-rij"><span>${label}</span>
        <span class="omg-balk"><i style="width:${Math.round(clamp(v01, 0, 1) * 100)}%;background:${kleur}"></i></span>
        <b>${Math.round(v01 * 100)}%</b></div>`;
    const ev = planeet.event;
    const zee = `
      <div class="rapport-blok">
        <h4>The changing sea</h4>
        ${ev ? `<span class="event-chip">${EVENTS[ev.type].sym} ${EVENTS[ev.type].naam}${ev.pid ? ` in ${PATCHES[ev.pid].naam}` : ''} · ${ev.over} more generation${ev.over === 1 ? '' : 's'}</span>` : ''}
        ${meter('Free glucose', planeet.glucose, COMPOUNDS.glucose.kleur)}
        ${meter('Oxygen', planeet.zuurstof, COMPOUNDS.oxygen.kleur)}
        ${(r && r.wereld && r.wereld.length) ? r.wereld.map(m => `<p>· ${m}</p>`).join('') : ''}
      </div>`;

    if (!r) {
      el.innerHTML = `<div class="rapport-twee"><div>
        <div class="rapport-blok"><h4>Your species</h4><p>No report yet — this is your first generation.</p></div>
        ${zee}</div><div>${reis}</div></div>`;
      return;
    }

    const nieuw = [];
    for (const id of r.nieuwOrg || []) nieuw.push(`🔓 You unlocked the <b>${ORGANELLES[id].naam.toLowerCase()}</b>. It is waiting in the ${this.multi ? 'Cell Types' : 'Build Cell'} tab.`);
    for (const id of r.nieuwReis || []) nieuw.push(`★ Journey step reached: <b>${REIS.find(m => m.id === id).naam}</b>.`);

    el.innerHTML = `
      <div class="rapport-twee"><div>
        <div class="rapport-blok">
          <h4>Your species</h4>
          <p>${r.speler}</p>
        </div>
        ${nieuw.length ? `<div class="rapport-blok nieuw"><h4>New this generation</h4>${nieuw.map(m => `<p>${m}</p>`).join('')}</div>` : ''}
        ${zee}
        <div class="rapport-blok">
          <h4>Mutations in other species</h4>
          ${r.mutaties.map(m => `<p>· ${m}</p>`).join('') || '<p class="leeg">None that stuck: nothing they tried fitted their sea better.</p>'}
        </div>
        <div class="rapport-blok">
          <h4>Population shifts</h4>
          ${r.verschuivingen.slice(0, 7).map(m => `<p>· ${m}</p>`).join('') || '<p class="leeg">The sea stayed quiet.</p>'}
        </div>
      </div><div>${reis}</div></div>
    `;
  }

  bevestig() {
    sfx.deel();
    const v = this.spel.voortgang;
    if (this.tipId && !v.tips.includes(this.tipId)) v.tips.push(this.tipId);
    let multi = null;
    if (this.multi) {
      // ook een celtype dat nog nergens in het lichaam zit blijft bewaard: je werk raakt nooit weg
      multi = {
        types: this.multi.types.map(t => ({ kleur: t.kleur, layout: t.layout.map(({ id, q, r }) => ({ id, q, r })) })),
        plan: this.multi.plan.map(c => ({ t: c.t, q: c.q, r: c.r })),
      };
    }
    const layout = this._layout.map(({ id, q, r }) => ({ id, q, r }));
    this.sluit();
    this.onConfirm({
      layout,
      membraan: this.membraan,
      patchId: this.patchKeuze,
      tolerance: this.tolerance,
      multi,
    });
  }

  // tolerantie naar de gekozen patch toe schuiven (kost MP)
  adaptToward() {
    if (this.mp < TOLERANCE.stepMP) { sfx.fout(); return; }
    const patch = this.patch();
    const naar = (huidig, doel, stap) => {
      const d = doel - huidig;
      return huidig + Math.sign(d) * Math.min(Math.abs(d), stap);
    };
    this.tolerance.temp = naar(this.tolerance.temp, patch.temp, TOLERANCE.stepTemp);
    this.tolerance.pressure = naar(this.tolerance.pressure, patch.pressure, TOLERANCE.stepPressure);
    this.mp -= TOLERANCE.stepMP;
    sfx.plaats();
    this.updateAlles();
    this.tekenKaart();
  }
}

// Glucoseverbruik in rust: de ATP-makers draaien maar zo hard als het onderhoud vraagt,
// de zuinigste eerst (cell.js rekent dat uit).
function glucoseRust(st) { return st.glucoseRust; }

// 3 → "3", 6.54 → "6.5"
function kort(v) { return Number.isInteger(v) ? String(v) : v.toFixed(1); }

function hexPad(ctx, x, y, maat) {
  const pts = hexCorners(x, y, maat);
  ctx.beginPath();
  pts.forEach(([px, py], i) => i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py));
  ctx.closePath();
}

function zin(v, dec = 1) {
  return (v >= 0 ? '+' : '−') + formatNum(Math.abs(v), dec);
}

// procesgetallen compact tonen: 0.007, 0.1, 2.4, 70
function fmtRate(n) {
  return String(parseFloat(n.toFixed(3)));
}

export function tekenMiniGlyph(canvas, org) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  tekenGlyphOpCtx(ctx, org, w / 2, h / 2, w * 0.3);
}

// compacte glyphs voor palet & rooster (statisch, los van cell.js-animaties)
function tekenGlyphOpCtx(ctx, org, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  const k = org.kleur;
  switch (org.glyph) {
    case 'cytoplasm':
      ctx.fillStyle = hexAlpha(k, 0.3);
      ctx.beginPath(); ctx.arc(0, 0, s * 0.7, 0, TAU); ctx.fill();
      ctx.strokeStyle = hexAlpha(k, 0.7); ctx.stroke();
      break;
    case 'metabolosome':
      ctx.fillStyle = hexAlpha(k, 0.85);
      [[0, -0.35], [0.35, 0.25], [-0.35, 0.25]].forEach(([dx, dy]) => {
        ctx.beginPath(); ctx.arc(dx * s, dy * s, s * 0.28, 0, TAU); ctx.fill();
      });
      break;
    case 'chemo':
      ctx.fillStyle = hexAlpha(k, 0.85);
      ctx.beginPath(); ctx.moveTo(0, -s * 0.7); ctx.lineTo(s * 0.6, s * 0.45); ctx.lineTo(-s * 0.6, s * 0.45);
      ctx.closePath(); ctx.fill();
      break;
    case 'chromatophore':
      ctx.fillStyle = hexAlpha(k, 0.7);
      ctx.beginPath(); ctx.arc(0, 0, s * 0.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = hexAlpha(k, 0.9);
      ctx.beginPath(); ctx.arc(0, 0, s * 0.8, 0, TAU); ctx.stroke();
      break;
    case 'rusticyanin':
      ctx.fillStyle = hexAlpha(k, 0.85);
      ctx.fillRect(-s * 0.5, -s * 0.5, s, s);
      break;
    case 'nitrogenase':
      ctx.strokeStyle = hexAlpha(k, 0.95); ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.55, 0, TAU); ctx.stroke();
      break;
    case 'flagellum':
      ctx.strokeStyle = hexAlpha(k, 0.95); ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-s * 0.6, -s * 0.5);
      ctx.quadraticCurveTo(s * 0.3, -s * 0.2, -s * 0.2, s * 0.2);
      ctx.quadraticCurveTo(-s * 0.7, s * 0.55, s * 0.6, s * 0.6);
      ctx.stroke();
      break;
    case 'pilus':
      ctx.strokeStyle = hexAlpha(k, 0.95); ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-s * 0.5, s * 0.5); ctx.lineTo(s * 0.5, -s * 0.5); ctx.stroke();
      ctx.fillStyle = hexAlpha(k, 0.95);
      ctx.beginPath(); ctx.arc(-s * 0.5, s * 0.5, s * 0.22, 0, TAU); ctx.fill();
      break;
    case 'nucleus':
      ctx.strokeStyle = hexAlpha(k, 0.8); ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.85, 0, TAU); ctx.stroke();
      ctx.fillStyle = hexAlpha(k, 0.55);
      ctx.beginPath(); ctx.arc(0, 0, s * 0.4, 0, TAU); ctx.fill();
      break;
    case 'mitochondrion':
      ctx.fillStyle = hexAlpha(k, 0.75);
      ctx.beginPath(); ctx.ellipse(0, 0, s * 0.85, s * 0.5, 0.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-s * 0.2, -s * 0.3); ctx.lineTo(-s * 0.2, s * 0.3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * 0.2, -s * 0.3); ctx.lineTo(s * 0.2, s * 0.3); ctx.stroke();
      break;
    case 'chloroplast':
      ctx.fillStyle = hexAlpha(k, 0.75);
      ctx.beginPath(); ctx.ellipse(0, 0, s * 0.9, s * 0.55, -0.4, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(45,122,58,0.9)';
      [-0.4, 0, 0.4].forEach(dx => { ctx.beginPath(); ctx.arc(dx * s, 0, s * 0.14, 0, TAU); ctx.fill(); });
      break;
    case 'chemoplast':
      ctx.fillStyle = hexAlpha(k, 0.8);
      ctx.beginPath(); ctx.moveTo(0, -s * 0.8);
      ctx.quadraticCurveTo(s * 0.7, 0, 0, s * 0.65);
      ctx.quadraticCurveTo(-s * 0.7, 0, 0, -s * 0.8);
      ctx.fill();
      break;
    case 'vacuole':
      ctx.fillStyle = hexAlpha(k, 0.2);
      ctx.beginPath(); ctx.arc(0, 0, s * 0.8, 0, TAU); ctx.fill();
      ctx.strokeStyle = hexAlpha(k, 0.6); ctx.lineWidth = 1.4; ctx.stroke();
      break;
    case 'cilia':
      ctx.strokeStyle = hexAlpha(k, 0.8); ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const a = TAU * i / 6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * s * 0.4, Math.sin(a) * s * 0.4);
        ctx.lineTo(Math.cos(a) * s * 0.8, Math.sin(a) * s * 0.8);
        ctx.stroke();
      }
      break;
    case 'binding':
      ctx.strokeStyle = hexAlpha(k, 0.9); ctx.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        const a = TAU * i / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * s * 0.4, Math.sin(a) * s * 0.4, s * 0.4, 0, TAU);
        ctx.stroke();
      }
      break;
    case 'toxin':
      ctx.fillStyle = hexAlpha(k, 0.8);
      ctx.beginPath(); ctx.arc(0, 0, s * 0.7, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(26,42,8,0.85)';
      for (let i = 0; i < 5; i++) {
        const a = TAU * i / 5;
        ctx.beginPath(); ctx.arc(Math.cos(a) * s * 0.34, Math.sin(a) * s * 0.34, s * 0.13, 0, TAU); ctx.fill();
      }
      break;
    case 'chemoreceptor':
      ctx.strokeStyle = hexAlpha(k, 0.9); ctx.lineWidth = 1.8; ctx.lineCap = 'round';
      for (let i = 1; i <= 2; i++) { ctx.beginPath(); ctx.arc(-s * 0.3, 0, s * 0.42 * i, -0.85, 0.85); ctx.stroke(); }
      ctx.fillStyle = hexAlpha(k, 0.95);
      ctx.beginPath(); ctx.arc(-s * 0.3, 0, s * 0.17, 0, TAU); ctx.fill();
      break;
    case 'lysosome':
      ctx.fillStyle = hexAlpha(k, 0.4);
      ctx.beginPath(); ctx.arc(0, 0, s * 0.8, 0, TAU); ctx.fill();
      ctx.strokeStyle = hexAlpha(k, 0.85); ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      for (let i = 0; i < 4; i++) {
        const a = TAU * i / 4;
        ctx.beginPath(); ctx.arc(Math.cos(a) * s * 0.4, Math.sin(a) * s * 0.4, s * 0.1, 0, TAU); ctx.fill();
      }
      break;
  }
  ctx.restore();
}

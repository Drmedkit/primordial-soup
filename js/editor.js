// OERSOEP — de cel-editor: hexrooster, organellenpalet, membranen, patchkaart, rapport

import { ORGANELLES, MEMBRANES, PATCHES, CONSTANTS, COMPOUNDS, PROCESSES, TOLERANCE } from './data.js';
import { buildStats, tolerancePenalty } from './cell.js';
import { patchPopulaties, ecosysteemData } from './autoevo.js';
import { hexToPixel, pixelToHex, hexCorners, hexAlpha, formatNum, clamp, TAU, DPR } from './util.js';
import { sfx } from './audio.js';

const GRID_R = 4; // hexrooster met straal 4

export class Editor {
  constructor(onConfirm) {
    this.onConfirm = onConfirm;
    this.canvas = document.getElementById('editor-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.mapCanvas = document.getElementById('map-canvas');
    this.mapCtx = this.mapCanvas.getContext('2d');
    this.geselecteerd = null;
    this.hover = null;
    this.actief = false;
    this.verwijderModus = false;
    this.t = 0;

    this.canvas.addEventListener('mousemove', e => this.onMove(e));
    this.canvas.addEventListener('mouseleave', () => { this.hover = null; });
    this.canvas.addEventListener('click', e => this.onClick(e, false));
    this.canvas.addEventListener('contextmenu', e => { e.preventDefault(); this.onClick(e, true); });
    this.mapCanvas.addEventListener('click', e => this.onMapClick(e));
    this.mapCanvas.addEventListener('mousemove', e => this.onMapMove(e));
    // klimaat-aanpassen via gedelegeerde klik (patch-info wordt steeds opnieuw opgebouwd)
    document.getElementById('patch-info').addEventListener('click', e => {
      if (e.target.closest('.tol-knop')) this.adaptToward();
    });

    document.querySelectorAll('.editor-tab').forEach(tab => {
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
  }

  updateVerwijderKnop() {
    const btn = document.getElementById('btn-verwijder-modus');
    btn.classList.toggle('actief', this.verwijderModus);
    this.canvas.parentElement.classList.toggle('verwijder-modus', this.verwijderModus);
  }

  // Editor openen met huidige staat van het spel
  open(spel, rapport) {
    this.actief = true;
    this.spel = spel;
    this.mp = CONSTANTS.MUTATION_POINTS;
    // layout: levende kopie van de huidige cellay-out [{id,q,r}]
    this.layout = spel.layout.map(o => ({ ...o }));
    this.membraan = spel.membraan;
    this.startMembraan = spel.membraan;
    this.patchKeuze = spel.patchId;
    this.rapport = rapport;
    this.tolerance = { ...spel.tolerance }; // werkkopie; aanpassen kost MP
    this.verwijderModus = false;
    this.updateVerwijderKnop();

    document.getElementById('editor').classList.add('open');
    document.getElementById('gen-nummer').textContent = spel.generatie;
    this.bouwPalet();
    this.bouwMembranen();
    this.vulRapport();
    this.toonTab(rapport ? 'rapport' : 'cel');
    this.updateAlles();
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
    if (naam === 'ecosysteem') this.vulEcosysteem();
  }

  // ——— ecosysteem-overzicht: soorten × patches met trend en heersers ———
  vulEcosysteem() {
    const { patchIds, soorten, heersers } = ecosysteemData(this.spel.species);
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
          <span>${sp.naam}${sp.isPlayer ? ' <em>(you)</em>' : ''}</span>
        </th>
        ${cellen}
        <td class="eco-totaal"><b>${sp.totaal}</b></td>
      </tr>`;
    }).join('');

    document.getElementById('eco-inhoud').innerHTML = `
      <h3>The living sea</h3>
      <p class="klein">Every species across every patch. Numbers are populations; ▲▼ show the change since last generation. ★ marks who rules each patch. Your species is highlighted — watch how your choices ripple through the ecosystem.</p>
      <div class="eco-tabel-wrap">
        <table class="eco-tabel">
          <thead><tr><th class="eco-hoek">Species ╲ Patch</th>${koppen}<th>Total</th></tr></thead>
          <tbody>${rijen}</tbody>
        </table>
      </div>`;
  }

  // ——— bouwplan & statistieken ———
  buildVanLayout() {
    const b = {};
    for (const o of this.layout) b[o.id] = (b[o.id] || 0) + 1;
    return b;
  }

  heeftKern() { return this.layout.some(o => o.id === 'nucleus'); }

  updateAlles() {
    document.getElementById('mp-waarde').textContent = this.mp;
    document.getElementById('mp-balk').style.width = `${this.mp}%`;
    this.bouwPalet();
    this.updateStats();
    this.tekenRooster();
  }

  updateStats() {
    const build = this.buildVanLayout();
    const patch = PATCHES[this.patchKeuze];
    const st = buildStats(build, this.membraan, patch, 1, this.tolerance);
    const el = document.getElementById('stats-lijst');
    const netto = st.atpIn - st.atpUit;
    const zwemNetto = netto - st.zwemkosten * st.mem.beweging;
    const glucoseNetto = st.glucoseIn - st.glucoseUit;

    const rij = (label, waarde, kleur) =>
      `<div class="stat-rij"><span>${label}</span><strong style="color:${kleur || 'var(--inkt)'}">${waarde}</strong></div>`;

    el.innerHTML = [
      `<div class="stat-kop">ATP balance in ${patch.naam}</div>`,
      rij('Production', `+${formatNum(st.atpIn)} /s`, 'var(--bio)'),
      rij('Osmoregulation', `−${formatNum(st.osmo)} /s`, 'var(--warm)'),
      st.tolPen > 0.001 ? rij('· incl. climate strain', `+${Math.round(st.tolPen * 100)}%`, 'var(--gevaar)') : '',
      rij('Resting', `${zin(netto)} /s`, netto >= 0 ? 'var(--bio)' : 'var(--gevaar)'),
      rij('Swimming', `${zin(zwemNetto)} /s`, zwemNetto >= 0 ? 'var(--bio)' : 'var(--warm)'),
      `<div class="stat-kop">Glucose</div>`,
      rij('Own production', `${zin(glucoseNetto, 3)} /s`, glucoseNetto > 0.0005 ? 'var(--bio)' : 'var(--inkt-zacht)'),
      `<div class="stat-kop">Body</div>`,
      rij('Size', `${st.hexCount} hexes`),
      rij('Speed', `${formatNum(st.snelheid / 10)}`),
      rij('Storage', `${formatNum(st.storage)}`),
      rij('Hit points', `${st.maxHp}`),
      rij('Division cost', `${st.reproAmmonia} ammonia + ${st.reproFosfaat} phosphate`),
    ].join('');

    const tip = document.getElementById('stats-advies');
    if (netto < 0) {
      tip.textContent = '⚠ At rest you burn more ATP than you make. This will go wrong: add energy organelles or make your cell smaller.';
      tip.className = 'advies slecht';
    } else if (zwemNetto < 0) {
      tip.textContent = 'While swimming you eat into your reserves — swim in bursts or increase production.';
      tip.className = 'advies matig';
    } else {
      tip.textContent = '✓ Healthy energy balance. This cell can survive here.';
      tip.className = 'advies goed';
    }
  }

  // ——— palet ———
  bouwPalet() {
    const el = document.getElementById('organel-palet');
    const kern = this.heeftKern();
    el.innerHTML = '';
    for (const [id, org] of Object.entries(ORGANELLES)) {
      const vergrendeld = org.vereistKern && !kern;
      const teDuur = org.mp > this.mp;
      const kaart = document.createElement('button');
      kaart.className = 'organel-kaart' + (this.geselecteerd === id ? ' geselecteerd' : '') + (vergrendeld || teDuur ? ' uit' : '');
      kaart.innerHTML = `
        <canvas width="44" height="44"></canvas>
        <span class="ok-naam">${org.naam}</span>
        <span class="ok-mp">${org.mp} MP</span>
        ${vergrendeld ? '<span class="ok-slot">🔒 needs nucleus</span>' : ''}
      `;
      kaart.addEventListener('click', () => {
        if (vergrendeld) { sfx.fout(); return; }
        this.geselecteerd = this.geselecteerd === id ? null : id;
        sfx.klik();
        this.bouwPalet();
        this.tekenRooster();
      });
      // zweven over een kaart toont de economie van dat organel
      kaart.addEventListener('mouseenter', () => this.toonInfo(id));
      kaart.addEventListener('mouseleave', () => this.toonInfo(this.geselecteerd));
      el.appendChild(kaart);
      tekenMiniGlyph(kaart.querySelector('canvas'), org);
    }
    this.toonInfo(this.geselecteerd);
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
    if (org.eukaryoot) chips.push(`<span class="oi-chip">unlocks <b style="color:var(--bio)">advanced organelles</b></span>`);
    chips.push(`<span class="oi-chip">division cost <b style="color:${COMPOUNDS.ammonia.kleur}">+${org.comp.ammonia} ammonia</b> <b style="color:${COMPOUNDS.phosphates.kleur}">+${org.comp.phosphates} phosphate</b></span>`);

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
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.canvas.width = rect.width * DPR;
    this.canvas.height = rect.height * DPR;
    this.canvas.style.width = rect.width + 'px';
    this.canvas.style.height = rect.height + 'px';
    this.tekenRooster();
  }

  hexMaat() { return Math.min(this.canvas.width, this.canvas.height) / (GRID_R * 4 + 2); }

  canvasNaarHex(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * DPR - this.canvas.width / 2;
    const y = (e.clientY - rect.top) * DPR - this.canvas.height / 2;
    return pixelToHex(x, y, this.hexMaat());
  }

  binnenRooster(q, r) {
    const s = -q - r;
    return Math.max(Math.abs(q), Math.abs(r), Math.abs(s)) <= GRID_R;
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
      // verwijderen
      const o = this.bezet(h.q, h.r);
      if (!o) return;
      if (this.layout.length <= 1) { sfx.fout(); return; } // minstens één organel
      const geplaatstNu = o.nieuw === true;
      const kosten = geplaatstNu ? 0 : CONSTANTS.REMOVE_ORGANELLE_MP;
      const restitutie = geplaatstNu ? ORGANELLES[o.id].mp : 0;
      if (!geplaatstNu && this.mp < kosten) { sfx.fout(); return; }
      // kern verwijderen terwijl er kern-organellen zijn? niet toegestaan
      if (o.id === 'nucleus' && this.layout.some(x => ORGANELLES[x.id].vereistKern)) { sfx.fout(); return; }
      this.layout = this.layout.filter(x => x !== o);
      this.mp = clamp(this.mp + restitutie - kosten, 0, CONSTANTS.MUTATION_POINTS);
      sfx.klik();
      this.updateAlles();
      return;
    }

    if (!this.geselecteerd) return;
    const org = ORGANELLES[this.geselecteerd];
    if (org.mp > this.mp) { sfx.fout(); return; }
    // passen alle hexen?
    for (const [hq, hr] of org.hexes) {
      const q = h.q + hq, r = h.r + hr;
      if (!this.binnenRooster(q, r) || this.bezet(q, r)) { sfx.fout(); return; }
    }
    this.layout.push({ id: this.geselecteerd, q: h.q, r: h.r, nieuw: true });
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
        const pts = hexCorners(p.x, p.y, maat * 0.94);
        ctx.beginPath();
        pts.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
        ctx.closePath();
        ctx.strokeStyle = 'rgba(94,255,200,0.10)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // hover-voorbeeld
    if (this.hover && this.geselecteerd && this.binnenRooster(this.hover.q, this.hover.r)) {
      const org = ORGANELLES[this.geselecteerd];
      let past = org.mp <= this.mp;
      for (const [hq, hr] of org.hexes) {
        const q = this.hover.q + hq, r = this.hover.r + hr;
        if (!this.binnenRooster(q, r) || this.bezet(q, r)) past = false;
      }
      for (const [hq, hr] of org.hexes) {
        const p = hexToPixel(this.hover.q + hq, this.hover.r + hr, maat);
        const pts = hexCorners(p.x, p.y, maat * 0.94);
        ctx.beginPath();
        pts.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
        ctx.closePath();
        ctx.fillStyle = past ? hexAlpha(org.kleur, 0.25) : 'rgba(255,77,126,0.25)';
        ctx.fill();
      }
    }

    // geplaatste organellen
    for (const o of this.layout) {
      const org = ORGANELLES[o.id];
      for (const [hq, hr] of org.hexes) {
        const p = hexToPixel(o.q + hq, o.r + hr, maat);
        const pts = hexCorners(p.x, p.y, maat * 0.94);
        ctx.beginPath();
        pts.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
        ctx.closePath();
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

    // dieptegradiënt
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0b3540');
    g.addColorStop(0.5, '#06202c');
    g.addColorStop(1, '#040608');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // verbindingen
    ctx.lineWidth = 2 * DPR;
    for (const [pid, patch] of Object.entries(PATCHES)) {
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

      ctx.fillStyle = bereikbaar ? '#e8f6f0' : 'rgba(232,246,240,0.35)';
      ctx.font = `${11 * DPR}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(patch.naam.toUpperCase(), x, y + R + 14 * DPR);
      ctx.fillStyle = 'rgba(232,246,240,0.45)';
      ctx.font = `${9 * DPR}px "IBM Plex Mono", monospace`;
      ctx.fillText(patch.diepte, x, y + R + 26 * DPR);
    }

    // infopaneel van gekozen patch
    const patch = PATCHES[this.patchKeuze];
    const el = document.getElementById('patch-info');
    const balk = (label, v, kleur) => `
      <div class="omg-rij"><span>${label}</span>
        <span class="omg-balk"><i style="width:${Math.round(v * 100)}%;background:${kleur}"></i></span>
      </div>`;
    const bewoners = patchPopulaties(this.spel.species, this.patchKeuze);
    el.innerHTML = `
      <h3 style="color:${patch.accent}">${patch.naam} <small>· ${patch.diepte}</small></h3>
      <p>${patch.info}</p>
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
        `<div class="bewoner"><i style="background:${b.kleur}"></i><em>${b.naam}</em><span>${b.pop} ${b.gedrag === 'jager' ? '· hunter ⚔' : ''}</span></div>`
      ).join('')}
      ${this.patchKeuze !== this.spel.patchId ? `<p class="migratie">→ After dividing, your species migrates to ${patch.naam}.</p>` : ''}
    `;
  }

  // ——— generatierapport ———
  vulRapport() {
    const el = document.getElementById('rapport-inhoud');
    if (!this.rapport) {
      el.innerHTML = '<p class="leeg">No report yet — this is your first generation.</p>';
      return;
    }
    const r = this.rapport;
    el.innerHTML = `
      <div class="rapport-blok">
        <h4>Your species</h4>
        <p>${r.speler}</p>
      </div>
      <div class="rapport-blok">
        <h4>Mutations in other species</h4>
        ${r.mutaties.map(m => `<p>· ${m}</p>`).join('') || '<p class="leeg">None.</p>'}
      </div>
      <div class="rapport-blok">
        <h4>Population shifts</h4>
        ${r.verschuivingen.slice(0, 7).map(m => `<p>· ${m}</p>`).join('') || '<p class="leeg">The sea stayed quiet.</p>'}
      </div>
    `;
  }

  bevestig() {
    sfx.deel();
    const layout = this.layout.map(({ id, q, r }) => ({ id, q, r }));
    this.sluit();
    this.onConfirm({
      layout,
      membraan: this.membraan,
      patchId: this.patchKeuze,
      tolerance: this.tolerance,
    });
  }

  // tolerantie naar de gekozen patch toe schuiven (kost MP)
  adaptToward() {
    if (this.mp < TOLERANCE.stepMP) { sfx.fout(); return; }
    const patch = PATCHES[this.patchKeuze];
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

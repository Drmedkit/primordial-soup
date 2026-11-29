// PRIMORDIAL SOUP — de gids: uitleg die reageert op wat er gebeurt
// Geen hints op een klok meer. Elke tip heeft een voorwaarde en verschijnt één
// keer, op het moment dat hij ergens over gaat — en nooit over iets dat je nog
// niet kunt. (Naar Thrive's tutorials, die ook aan spelmomenten hangen.)

import { CONSTANTS, PATCHES, MAX_COLONY } from './data.js';

const TOUCH = typeof window !== 'undefined' && (('ontouchstart' in window) || navigator.maxTouchPoints > 0);
const groen = b => !!(b.chromatophore || b.chloroplast);

// c = { gen, p (speler), b (bouwplan), om (omgeving), nacht, zonPiek, patch, planeet,
//       kanDelen, colonySize, multi, nieuwePatch, tijd (s in deze generatie),
//       verloor ({ bron, los } vlak nadat je lichaam een cel kwijtraakte) }
export const ZWEMTIPS = [
  { id: 'zwem', als: c => c.gen === 1,
    tekst: TOUCH
      ? 'Drag anywhere to swim — a joystick appears under your finger. The yellow clouds are glucose: your fuel.'
      : 'Swim with WASD or the arrow keys. The yellow clouds are glucose: your fuel.' },
  { id: 'schade', nu: true, als: c => c.p.comp.atp <= 0.02,
    tekst: 'No ATP left — your cell is taking damage. Get into a yellow glucose cloud now. The yellow arrow points to the nearest one.' },
  // een cel van je lichaam kwijt: dat leggen we uit zodra het gebeurt, vóór al het andere
  { id: 'gebeten', nu: true, als: c => c.multi && c.verloor && c.verloor.bron === 'hap',
    tekst: 'A hunter bit a cell off your body! You are still alive. Swim away from it: the missing cell grows back, in the order of your body plan.' },
  { id: 'celKwijt', nu: true, als: c => c.multi && c.verloor && (c.verloor.bron === 'pilus' || c.verloor.bron === 'toxine'),
    tekst: 'You lost a cell. A body dies only when its last cell does — but a lost cell takes its work and its share of your reserves with it. Get away and let it grow back.' },
  { id: 'krimp', nu: true, als: c => c.multi && c.verloor && c.verloor.bron === 'honger',
    tekst: 'No ATP left: your body gave up a cell to save the rest. It keeps shrinking until what is left can feed itself. Find glucose, or prey.' },
  { id: 'stukLos', nu: true, als: c => c.multi && c.verloor && c.verloor.los,
    tekst: 'A whole piece broke off: those cells were no longer attached to the rest of you. A body with a thin neck is easy to cut in two.' },
  { id: 'atpLaag', als: c => c.p.comp.glucose < c.p.stats.storage * 0.25 && c.p.stats.glucoseIn < 0.001,
    tekst: 'Your glucose (GLU) is running low. Your cell burns it to make ATP, and without ATP it dies. Follow the yellow arrow to a glucose cloud.' },
  { id: 'deelKlaar', als: c => c.kanDelen && !c.multi && c.colonySize === 1,
    tekst: TOUCH
      ? 'The Divide bar is full! Tap “Divide & evolve” — then you get to redesign your cell.'
      : 'The Divide bar is full! Press E to divide — then you get to redesign your cell.' },
  { id: 'bouwstof', als: c => c.w.spelerBouwstof > 0.05,
    tekst: 'Purple clouds are ammonia, blue ones are phosphate. They are building material: together they fill the Divide bar.' },
  { id: 'prooi', als: c => c.om.prooi,
    tekst: TOUCH
      ? 'You are big enough to swallow that cell. Hold the Engulf button and swim into it — it slows you and costs ATP, but it is a whole meal.'
      : 'You are big enough to swallow that cell. Hold SPACE and swim into it — it slows you and costs ATP, but it is a whole meal.' },
  { id: 'jager', als: c => c.om.jager,
    tekst: 'That cell is a hunter: it goes after other cells with a spike or with poison. Swim away from it — a hunter that cannot catch you gives up after a while.' },
  { id: 'groter', als: c => c.om.groter && !c.om.jager,
    tekst: 'That cell is big enough to swallow you whole. Stay away from anything much bigger than you.' },
  { id: 'ijzer', als: c => c.om.ijzer && !c.b.rusticyanin,
    tekst: 'That orange rock is iron. Touch it to soak some up — the first step toward a cell that eats rust.' },
  { id: 'gif', als: c => (c.p.comp.toxin || 0) >= CONSTANTS.TOXIN_RELEASE_COST,
    tekst: TOUCH
      ? 'Your toxin is ready. Tap the Toxin button to release a poison cloud in front of you.'
      : 'Your toxin is ready. Press F to release a poison cloud in front of you.' },
  { id: 'reuk', als: c => c.p.stats.neuzen > 0,
    tekst: 'Your chemoreceptor is working: the arrows around you point to the nearest glucose (yellow), ammonia (purple) and phosphate (blue).' },
  { id: 'nacht', als: c => c.nacht && groen(c.b),
    tekst: 'Night has fallen. Your green organelles make nothing without sunlight — live off your reserves until dawn.' },
  { id: 'kolonie', als: c => c.kanDelen && !!c.b.bindingAgent && !c.multi && c.colonySize < MAX_COLONY,
    tekst: 'Your binding agent gives you a choice: divide and evolve, or stay joined and grow your colony by one cell.' },
  { id: 'kolonieGroeit', als: c => c.colonySize >= 2 && !c.multi,
    tekst: `You are a colony now: more storage and more power, but more upkeep too. Reach ${CONSTANTS.COLONY_SIZE_REQUIRED_FOR_MULTICELLULAR} cells and you can become truly multicellular.` },
  { id: 'multiKan', als: c => c.colonySize >= CONSTANTS.COLONY_SIZE_REQUIRED_FOR_MULTICELLULAR && !c.multi,
    tekst: 'Five cells together. Fill the bar once more and you can become multicellular: one body, for good.' },
  { id: 'lichaamStart', als: c => c.multi && c.p.grown === 1,
    tekst: 'Every life starts as a single cell. Each time the bar fills, the next cell of your body plan grows on.' },
  { id: 'lichaamGroei', als: c => c.multi && c.p.grown >= 2,
    tekst: 'A new cell! It does the job you designed it for, and the whole body shares the energy.' },
  { id: 'lichaamVol', als: c => c.multi && c.p.grown > 1 && c.p.lichaamVol(),
    tekst: 'Your body is fully grown. Fill the bar once more to reproduce.' },
  { id: 'lichaamHonger', als: c => c.multi && c.p.grown >= 3 && c.p.comp.glucose < c.p.stats.storage * 0.3 && c.p.stats.glucoseRust > c.p.stats.glucoseIn,
    tekst: 'A body this size burns glucose faster than the clouds can supply it. It needs cells that make food — or it must swallow other cells whole.' },
  // ── een lichaam tussen andere lichamen ──
  { id: 'hersteld', als: c => c.multi && c.p.hersteld,
    tekst: 'Whole again. Losing a piece is not the end for a body — that is one of the things a body is good for.' },
  { id: 'lijfRivaal', als: c => c.om.lijf,
    tekst: 'That is another body: many cells living as one, like yours. Its shape tells you how it lives. A flat mat drifts in the light, a clump sits on what the seabed gives, a chain sweeps the clouds — and a mouth hunts.' },
  { id: 'hapKan', als: c => c.multi && c.om.hap && c.p.stats.mem.fysiek <= 1.05,
    tekst: TOUCH
      ? 'You can bite a cell off that body: hold the Engulf button and press yourself against it. One cell is a whole meal, and the other body lives on.'
      : 'You can bite a cell off that body: hold SPACE and press yourself against it. One cell is a whole meal, and the other body lives on.' },
  { id: 'klimaat', als: c => c.p.stats.tolPen > 0.1,
    tekst: 'This water strains you: the wrong temperature or pressure makes staying alive cost more ATP. Adapt on the Patch Map when you next divide.' },
  { id: 'nieuwePatch', als: c => c.nieuwePatch && c.tijd > 3,
    tekst: c => `You have arrived in ${c.patch.naam}. ${PATCHES[c.patchId].info}` },
  { id: 'ijstijd', als: c => c.patch.eventHier === 'ijstijd' && c.zonPiek > 0,
    tekst: 'Ice age: the light is dim and the water cold. Photosynthesis gives half of what it did.' },
  { id: 'meteoor', als: c => c.patch.eventHier === 'meteoor',
    tekst: 'A meteorite fell in this sea. For a while the water is rich in iron and phosphate.' },
  { id: 'uitbarsting', als: c => c.patch.eventHier === 'uitbarsting',
    tekst: 'The vents are erupting: the water is thick with sulfide. Cells that live on it are feasting.' },
  { id: 'glucoseOp', als: c => c.planeet.glucose < 0.72 && c.tijd > 8,
    tekst: 'Fewer yellow clouds than before? Free glucose is running out all over the sea. Sooner or later you must make your own food.' },
];

// e = { gen, netto, hexen, heeftKern, multi, vergrendeld (aantal), tab, gemSpec }
export const EDITORTIPS = [
  { id: 'ed1', als: e => !e.multi,
    tekst: 'Each division gives you 100 mutation points (MP). Pick an organelle, then click the grid to place it — and check the prediction before you confirm.' },
  { id: 'edNegatief', als: e => e.netto < 0,
    tekst: 'The prediction is red: this design burns more ATP than it makes, even at rest. Take something off or add power.' },
  { id: 'edSlot', als: e => e.vergrendeld > 0 && e.gen >= 2,
    tekst: 'Greyed-out organelles are locked. Each one tells you what to do out in the sea to earn it.' },
  { id: 'edKern', als: e => e.heeftKern && !e.multi && e.partners === 0,
    tekst: 'A nucleus is ten hexes of upkeep and makes no energy itself. Check “A full store lasts” in the prediction: this generation you will have to eat often. A mitochondrion or chloroplast is what pays for it.' },
  { id: 'edKlein', als: e => e.hexen >= 8 && !e.heeftKern,
    tekst: 'Bigger is not automatically better: every hex costs ATP every second. A small cell with the right parts beats a big one with the wrong ones.' },
  { id: 'edKaart', als: e => e.gen >= 3 && !e.multi,
    tekst: 'Look at the Patch Map now and then: other seas reward other designs, and you can migrate to a neighbour when you confirm.' },
  { id: 'edLichaam', als: e => e.multi,
    tekst: 'Two new tabs. Body Plan decides where each cell of your body sits. Cell Types decides what each kind of cell is good at.' },
  { id: 'edVorm', als: e => e.multi && e.cellen >= 6,
    tekst: 'Where a cell sits matters. The top of the plan is the front of your body. A spike hurts only what that cell touches, a hunter bites off the cells it reaches first, and a piece that gets cut off from the rest is lost. A spread-out body soaks up clouds faster; a compact one is harder to bite into.' },
  { id: 'edSpec', als: e => e.multi && e.gemSpec < 0.4,
    tekst: 'A cell with one job does it better — up to +50%. Copy a cell type (stripping the fresh copy is free), bring it down to a single task, and put those cells side by side.' },
];

export class Gids {
  constructor(el) {
    this.el = el;
    this.gezien = [];
    this.actief = null;
    this.tijd = 0;
  }

  zetGezien(lijst) { this.gezien = lijst; }

  wis() {
    this.actief = null;
    this.el.classList.remove('zichtbaar');
  }

  // ~10 keer per seconde vanuit de hoofdlus
  update(dt, c) {
    if (this.actief) {
      this.tijd += dt;
      const nogWaar = this.actief.als(c);
      // Iets dat nú gebeurt (je verliest een cel, je ATP is op) wacht niet tot de lopende tip uit is:
      // die maakt na een paar seconden plaats, en komt later terug als hij te kort heeft gestaan.
      const dringend = !this.actief.nu && this.tijd >= 2.5
        && ZWEMTIPS.some(t => t.nu && !this.gezien.includes(t.id) && t.als(c));
      // minstens 7 s laten staan; zolang het nog speelt maximaal 14 s
      if (!dringend && (this.tijd < 7 || (nogWaar && this.tijd < 14))) return;
      if (dringend && this.tijd < 5) {
        const i = this.gezien.indexOf(this.actief.id);
        if (i >= 0) this.gezien.splice(i, 1);
      }
      this.wis();
    }
    for (const tip of ZWEMTIPS) {
      if (this.gezien.includes(tip.id) || !tip.als(c)) continue;
      this.gezien.push(tip.id);
      this.actief = tip;
      this.tijd = 0;
      this.el.textContent = typeof tip.tekst === 'function' ? tip.tekst(c) : tip.tekst;
      this.el.classList.add('zichtbaar');
      return tip.id;
    }
    return null;
  }
}

// De eerste nog niet getoonde editor-tip die nu van toepassing is.
export function editorTip(gezien, e) {
  for (const tip of EDITORTIPS) {
    if (gezien.includes(tip.id) || !tip.als(e)) continue;
    return tip;
  }
  return null;
}

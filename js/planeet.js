// PRIMORDIAL SOUP — de planeet: een zee die verandert terwijl jij evolueert
// Drie langzame krachten, naar het voorbeeld van Thrive:
//   1. vrije glucose raakt op (GlucoseDecay)  → je moet je eigen energie leren maken
//   2. zuurstof hoopt zich op door fotosynthese → ademhaling wordt steeds sterker
//   3. gebeurtenissen: ijstijd, meteoriet, vulkaanuitbarsting
// De rest van het spel vraagt nooit PATCHES[...] rechtstreeks op voor de
// leefomgeving, maar patchNu(pid, planeet): de patch zoals hij nú is.

import { PATCHES, DIFFICULTY, STARTER_DIFFICULTY } from './data.js';
import { clamp, pick } from './util.js';

export const ZUURSTOF_START = 0.35;

export function nieuwePlaneet() {
  return { glucose: 1, zuurstof: ZUURSTOF_START, event: null, aangekondigd: null, ijstijdGehad: false };
}

export const EVENTS = {
  ijstijd: {
    naam: 'Ice age', sym: '❄',
    kort: 'Sunlight halved, every sea colder.',
    start: 'An ice age grips the planet. Ice covers the sea: sunlight is halved and the water is colder everywhere. Light-eaters will struggle; the deep barely notices.',
    einde: 'The ice retreats. Sunlight returns to the surface.',
  },
  meteoor: {
    naam: 'Meteorite', sym: '☄',
    kort: 'Iron and phosphate rain down here.',
    start: (patch) => `A meteorite struck ${patch}! Many cells there died in the blast — but the rock left the water full of iron and phosphate.`,
    einde: (patch) => `The meteorite dust in ${patch} has settled.`,
  },
  uitbarsting: {
    naam: 'Eruption', sym: '🌋',
    kort: 'The deep is hot and thick with sulfide.',
    start: 'The volcanic vents erupt. The deep sea is flooded with sulfide and iron, and sulfide drifts all the way up to the Twilight Zone.',
    einde: 'The vents calm down again.',
  },
};

const OPPERVLAK = ['getijdenpoel', 'kustwater', 'ijsplaat', 'schemerzone'];

// De patch zoals hij op dit moment is: basiswaarden × de toestand van de planeet.
export function patchNu(pid, planeet) {
  const basis = PATCHES[pid];
  if (!planeet) return basis;
  const ambient = { ...basis.ambient };
  const clouds = { ...basis.clouds };
  let temp = basis.temp;
  let eventHier = null;

  clouds.glucose = (clouds.glucose || 0) * planeet.glucose;
  ambient.oxygen = basis.ambient.oxygen * clamp(planeet.zuurstof, 0, 1);

  const ev = planeet.event;
  if (ev) {
    if (ev.type === 'ijstijd') {
      ambient.sunlight *= 0.5;
      if (pid !== 'bron') temp -= 10;
      eventHier = 'ijstijd';
    } else if (ev.type === 'meteoor' && ev.pid === pid) {
      clouds.iron = (clouds.iron || 0) + 0.5;
      clouds.phosphates = Math.min(1.3, (clouds.phosphates || 0) * 1.7);
      eventHier = 'meteoor';
    } else if (ev.type === 'uitbarsting') {
      if (pid === 'bron' || pid === 'diepzee') {
        ambient.hydrogensulfide = clamp(ambient.hydrogensulfide * 2.5, 0, 1);
        clouds.iron = (clouds.iron || 0) + 0.3;
        if (pid === 'bron') temp += 15;
        eventHier = 'uitbarsting';
      } else if (pid === 'schemerzone') {
        ambient.hydrogensulfide = 0.045;
        eventHier = 'uitbarsting';
      }
    }
  }
  return { ...basis, ambient, clouds, temp, eventHier };
}

// Hoeveel zuurstof de levende wereld per generatie maakt: elke fotosynthetiserende cel telt.
export function fotoPopulatie(species) {
  let som = 0;
  for (const st of Object.values(species)) {
    if (!st || !st.build) continue;
    const groen = (st.build.chromatophore || 0) + 3 * (st.build.chloroplast || 0);
    if (!groen) continue;
    const pop = Object.values(st.populaties || {}).reduce((s, v) => s + v, 0);
    // een lichaam telt per cel: populaties zijn cellen, het bouwplan is dat van het hele lichaam
    const cellen = st.multi ? st.multi.plan.length : st.lichaam ? st.lichaam.types.reduce((t, ty) => t + ty.n, 0) : 1;
    som += pop * groen / cellen;
  }
  return som;
}

// Eén generatie verder. Geeft regels voor het rapport en eventuele klappen terug:
// { regels: [...], klap: { pid, factor } | null }
export function stapPlaneet(planeet, species, diffId, generatie) {
  const diff = DIFFICULTY[diffId] || DIFFICULTY[STARTER_DIFFICULTY];
  const regels = [];
  let klap = null;

  // 1 · glucose raakt op
  const voorG = planeet.glucose;
  planeet.glucose = Math.max(diff.glucoseFloor, planeet.glucose * diff.glucoseDecay);
  const pct = v => Math.round(v * 100);
  if (pct(planeet.glucose) < pct(voorG)) {
    const drempel = [0.8, 0.6, 0.4].find(d => voorG > d && planeet.glucose <= d);
    if (drempel) {
      regels.push(drempel >= 0.8
        ? `Free glucose is thinning out: ${pct(planeet.glucose)}% of what the young sea held. Life is eating it faster than it forms.`
        : `Free glucose is down to ${pct(planeet.glucose)}%. Grazing on sugar clouds alone will soon stop working — cells that make their own food take over.`);
    }
  }

  // 2 · zuurstof hoopt zich op
  const voorO = planeet.zuurstof;
  // hooguit +0,10 per generatie: ook een zee vol groene lichamen vult de lucht niet in één klap
  planeet.zuurstof = Math.min(1, planeet.zuurstof + Math.min(0.10, 0.012 + fotoPopulatie(species) * 0.00006));
  for (const d of [0.5, 0.75, 1]) {
    if (voorO < d && planeet.zuurstof >= d) {
      regels.push(d === 0.5
        ? 'Oxygen is building up in the sea. Photosynthesis makes it as waste — and respiration (metabolosome, mitochondrion) gets stronger with every breath of it.'
        : d === 0.75
          ? 'The sea is now three-quarters as oxygen-rich as it will ever be. Breathing cells are thriving.'
          : 'The Great Oxidation is complete: the sea is full of oxygen. Respiration now runs at full power.');
    }
  }

  // 3 · gebeurtenissen
  if (planeet.event) {
    planeet.event.over--;
    if (planeet.event.over <= 0) {
      const def = EVENTS[planeet.event.type];
      const naam = planeet.event.pid ? PATCHES[planeet.event.pid].naam : '';
      regels.push(typeof def.einde === 'function' ? def.einde(naam) : def.einde);
      planeet.event = null;
    }
  } else if (planeet.aangekondigd) {
    planeet.event = { type: planeet.aangekondigd, over: 2 + Math.floor(Math.random() * 3) };
    planeet.aangekondigd = null;
    planeet.ijstijdGehad = true;
    regels.push(EVENTS[planeet.event.type].start);
  } else if (generatie >= 4) {
    const kans = diff.events;
    if (!planeet.ijstijdGehad && planeet.zuurstof >= 0.6) {
      // de eerste ijstijd volgt op de zuurstofgolf, zoals op de echte aarde
      planeet.aangekondigd = 'ijstijd';
      regels.push('The sea is cooling. All that new oxygen is stripping the warming gases from the air — an ice age will begin next generation. Prepare: sunlight will halve.');
    } else {
      const worp = Math.random();
      if (worp < 0.07 * kans) {
        const pid = pick(OPPERVLAK);
        planeet.event = { type: 'meteoor', pid, over: 2 };
        klap = { pid, factor: 0.65 };
        regels.push(EVENTS.meteoor.start(PATCHES[pid].naam));
      } else if (worp < 0.14 * kans) {
        planeet.event = { type: 'uitbarsting', over: 2 };
        regels.push(EVENTS.uitbarsting.start);
      } else if (planeet.ijstijdGehad && worp < 0.18 * kans) {
        planeet.aangekondigd = 'ijstijd';
        regels.push('The sea is cooling again. Another ice age will begin next generation.');
      }
    }
  }
  return { regels, klap };
}

// Korte status voor HUD en kaart
export function planeetStatus(planeet, patch) {
  const delen = [];
  if (patch && patch.eventHier) {
    // alleen wat je in déze zee merkt
    const def = EVENTS[patch.eventHier];
    delen.push(`${def.sym} ${def.naam}`);
  } else if (planeet.aangekondigd) {
    delen.push(`${EVENTS[planeet.aangekondigd].sym} ${EVENTS[planeet.aangekondigd].naam} coming`);
  }
  return delen.join(' · ');
}

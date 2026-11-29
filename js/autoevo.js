// PRIMORDIAL SOUP — auto-evo met niches
// Naar Thrive's Miche-algoritme (doc/auto_evo.md): niet een vaste lijst soorten die
// willekeurig muteert, maar een zee die plekken aanbiedt.
//
//   · Elke zee heeft niches, één per energiebron die er nú is: vrije glucose, zonlicht,
//     sulfide, ijzer en andere cellen (prooi). De planeet (planeet.js) maakt ze groter of
//     kleiner: glucose raakt op, een ijstijd halveert het licht, een uitbarsting vult de diepte
//     met sulfide.
//   · Een soort krijgt per niche een score: hoe goed kan dit bouwplan, met dit membraan en dit
//     gedrag, van die bron leven? Dat rekenen we met dezelfde celfysica als de speler
//     (buildStats). Een niche wordt verdeeld naar score in het kwadraat: de specialist wint.
//   · Mutaties zijn gericht. Elke generatie heeft een soort 100 MP (net als jij) en probeert
//     organellen erbij, eraf of gewisseld, een ander membraan, ander gedrag. Alleen wat hem in
//     zijn eigen zeeën meer cellen oplevert blijft. Verandert de zee, dan verandert het antwoord.
//   · Een mutant die een plek vindt naast zijn ouder wordt een nieuwe soort. Een soort die
//     nergens meer een plek heeft sterft uit. Het aantal soorten staat dus niet vast.
//   · Wat in het water gebeurt telt mee: cellen die jij of een jager doodt gaan van de populatie af.
//   · Lichamen doen in dezelfde competitie mee. Een soort met een lichaam (de jouwe, of een rivaal
//     met een recept) wordt gescoord op het hele lichaam: arbeidsdeling telt, het is te groot om
//     heel te slikken en het kan zelf happen nemen — maar het graast slecht (weinig buitenkant per
//     cel) en heeft lang nodig om uit één cel op te groeien. Populaties blijven cellen tellen
//     (biomassa): een soort van lichamen heeft dus minder individuen.

import { PATCHES, RIVAL_SPECIES, ORGANELLES, PROCESSES, MEMBRANES, COMPOUNDS, SYLLABLES, CONSTANTS, TOLERANCE } from './data.js';
import { patchNu } from './planeet.js';
import { buildStats, bodyStats } from './cell.js';
import { clamp, pick } from './util.js';

const STARTER_PATCH = 'getijdenpoel';
const DAG = 0.6;              // deel van de tijd dat er licht is
const VERZADIGING = 2.5;      // een score is "hoeveel keer zijn eigen onderhoud verdient hij hier". Meer verdienen
                              // helpt steeds minder (je kunt niet sneller delen dan je kunt bouwen), maar nooit niets:
                              // zo blijft elk organel dat niets oplevert ballast.
const MACHT = 4;              // een niche wordt verdeeld naar score tot deze macht: de beste krijgt veruit het meeste
const UITSTERF = 15;          // onder dit aantal vinden cellen elkaar niet meer
const REF_SNELHEID = 150;     // zwemsnelheid van de startcel
const K_GRAAS = 0.0143;       // glucose/s die een startcel bij elkaar graast (geeft hem score ~1,6)
const MAX_SOORTEN = 8;        // rivalen tegelijk: genoeg voor een voedselweb, weinig genoeg om te volgen
const MIN_SOORTEN = 4;
const MAX_ORGANELLEN = 12;
const MAX_HEXEN = 30;
const MAX_HEXEN_ZONDER_KERN = 8;  // een cel zonder kern kan geen groot lichaam besturen: wie groot wil worden
                                  // (om grote prooi te slikken, of om zelf niet geslikt te worden) heeft een kern nodig
const MP_PER_GENERATIE = 100;
const KILL_SPELER = 6;        // één cel in het water staat voor een stuk van de populatie
const KILL_ANDER = 3;
const GEDRAG0 = { agressie: 0.1, angst: 0.4, activiteit: 0.5 };
const LIJF_KOST = 0.03;       // per cel: zoveel trager plant een lichaam zich voort dan een losse cel
const LIJF_MIN_CELLEN = 4;

export const NICHES = {
  glucose: { naam: 'free glucose', kort: 'glucose', rol: 'grazer', kleur: COMPOUNDS.glucose.kleur, tint: 165 },
  licht: { naam: 'sunlight', kort: 'sunlight', rol: 'sun-eater', kleur: COMPOUNDS.sunlight.kleur, tint: 100 },
  sulfide: { naam: 'sulfide', kort: 'sulfide', rol: 'sulfide-eater', kleur: COMPOUNDS.hydrogensulfide.kleur, tint: 62 },
  ijzer: { naam: 'iron', kort: 'iron', rol: 'iron-eater', kleur: COMPOUNDS.iron.kleur, tint: 25 },
  prooi: { naam: 'other cells', kort: 'prey', rol: 'hunter', kleur: '#ff7f9e', tint: 340 },
  // voedsel op lichaamsschaal: cellen die je van een ander lichaam afbijt. Bestaat pas waar lichamen leven.
  lijven: { naam: 'the cells of other bodies', kort: 'bodies', rol: 'body-eater', kleur: '#ff9d5c', tint: 12 },
};
const NICHE_IDS = Object.keys(NICHES);

// ── de soortenlijst ──
export function rivalen(state) {
  const uit = [];
  for (const [id, st] of Object.entries(state)) if (st && st.build && !st.isPlayer) uit.push({ id, st });
  return uit;
}
function alle(state) {
  const uit = rivalen(state);
  if (state.player) uit.push({ id: 'player', st: state.player });
  return uit;
}
const totaalVan = st => Object.values(st.populaties).reduce((s, v) => s + v, 0);

function legePopulaties() {
  const p = {};
  for (const pid of Object.keys(PATCHES)) p[pid] = 0;
  return p;
}

// ─────────────────────────────────────────────────────────────────────────
// Lichamen van rivalen
// Een rivaal tekent zijn lichaam niet hex voor hex, zoals jij. Hij heeft een recept:
//   st.lichaam = { vorm, types: [{ build, n, plek }] }
// vorm = hoe de cellen liggen, n = hoeveel cellen van dit type, plek = voor, midden of achter.
// Uit het recept maken we hetzelfde soort plan als het jouwe ({ types, plan }), zodat tekenen,
// botsen en rekenen voor jou en voor hen over dezelfde code gaan.
// ─────────────────────────────────────────────────────────────────────────
const SPIRAAL = [[0, 0], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1], [2, -1], [2, 0], [1, 1], [0, 2], [-1, 2], [-2, 2], [-2, 1], [-2, 0], [-1, -1], [0, -2], [1, -2], [2, -2]];
const RING2 = [[2, -1], [-2, 1], [1, 1], [-1, -1], [-1, 2], [1, -2], [2, 0], [-2, 0], [0, 2], [0, -2], [2, -2], [-2, 2]];
// De plekken staan in groeivolgorde: elk begin van de lijst hangt aan elkaar. Boven (r < 0) is voor.
export const VORMEN = {
  kluit: { naam: 'clump', plekken: SPIRAAL, waarom: 'packed tight, with few cells on the outside' },
  mat: { naam: 'mat', plekken: [[0, 0], [0, 1], [-1, 1], [1, 0], [-1, 0], [1, 1], [-2, 1], [2, 0], [-2, 0], [2, 1], [-3, 1], [3, 0]], waarom: 'spread flat, with every cell at the water' },
  bek: { naam: 'mouth', plekken: [[0, 0], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [0, -2], [2, -2], [-1, 2], [-1, -1], [2, -1]], waarom: 'jaws in front, swimmers behind' },
  sliert: { naam: 'chain', plekken: [[0, 0], [1, -1], [0, 1], [1, -2], [-1, 2], [2, -3], [-1, 3], [2, -4], [-2, 4], [3, -5], [-2, 5], [3, -6]], waarom: 'strung out to sweep through the clouds' },
};

const lijfCellen = L => L.types.reduce((t, ty) => t + ty.n, 0);

function bouwTotaal(L) {
  const b = {};
  for (const ty of L.types) for (const [id, n] of Object.entries(ty.build)) b[id] = (b[id] || 0) + n * ty.n;
  return b;
}

function mengKleur(a, b, f) {
  const k = i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - f) + parseInt(b.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0');
  return `#${k(1)}${k(3)}${k(5)}`;
}

function autoLayout(build) {
  const uit = [];
  if (build.nucleus) uit.push({ id: 'nucleus', q: 0, r: 0 });
  const ring = build.nucleus ? RING2 : SPIRAAL;
  let i = 0;
  for (const [id, n] of Object.entries(build)) {
    if (id === 'nucleus') continue;
    for (let k = 0; k < n; k++, i++) uit.push({ id, q: ring[i % ring.length][0], r: ring[i % ring.length][1] });
  }
  return uit;
}

function maakLichaam(L, kleur) {
  const plekken = VORMEN[L.vorm].plekken.slice(0, lijfCellen(L));
  const N = plekken.length;
  // van voor naar achter langs het lichaam
  const volg = plekken.map((_, i) => i).sort((a, b) => plekken[a][1] - plekken[b][1]
    || Math.abs(plekken[a][0] + plekken[a][1] / 2) - Math.abs(plekken[b][0] + plekken[b][1] / 2));
  const t = new Array(N).fill(0);
  let voor = 0, achter = N - 1;
  const midden = [];
  L.types.forEach((ty, ti) => {
    for (let k = 0; k < ty.n; k++) {
      if (ty.plek === 'voor' && voor <= achter) t[volg[voor++]] = ti;
      else if (ty.plek === 'achter' && voor <= achter) t[volg[achter--]] = ti;
      else if (ty.plek !== 'voor' && ty.plek !== 'achter') midden.push(ti);
    }
  });
  for (let k = voor; k <= achter && midden.length; k++) t[volg[k]] = midden.shift();
  let nMidden = 0;
  return {
    types: L.types.map(ty => ({
      kleur: ty.plek === 'voor' ? mengKleur(kleur, '#ff7f9e', 0.55) : ty.plek === 'achter' ? mengKleur(kleur, '#9fd8ff', 0.5) : mengKleur(kleur, '#ffffff', 0.22 * nMidden++),
      layout: autoLayout(ty.build),
    })),
    plan: plekken.map(([q, r], i) => ({ t: t[i], q, r })),
  };
}

// Het lichaamsplan van een soort: dat van de speler zelf, of gemaakt uit het recept van een rivaal.
const lijfCache = new Map();
export function lichaamVan(st) {
  if (!st) return null;
  if (st.multi) return st.multi;
  if (!st.lichaam) return null;
  const sleutel = st.kleur + JSON.stringify(st.lichaam);
  let m = lijfCache.get(sleutel);
  if (!m) {
    if (lijfCache.size > 600) lijfCache.clear();
    m = maakLichaam(st.lichaam, st.kleur);
    lijfCache.set(sleutel, m);
  }
  return m;
}

function nieuweRivaal(sp) {
  const thuis = PATCHES[sp.thuis || STARTER_PATCH];
  return {
    naam: sp.naam, kleur: sp.kleur, build: { ...sp.build }, membraan: sp.membraan,
    gedrag: { ...GEDRAG0, ...(sp.gedrag || {}) }, tolerance: { temp: thuis.temp, pressure: thuis.pressure },
    populaties: legePopulaties(), generatie: 0, sinds: 0, ouder: null, mp: 0, rol: 'glucose',
  };
}

export function initSpeciesState(planeet = null) {
  const state = {};
  for (const sp of RIVAL_SPECIES) state[sp.id] = nieuweRivaal(sp);
  // waar elke soort begint; de aantallen volgen hieronder uit wat de zee kan dragen
  state.glucivorus.populaties.getijdenpoel = 1;
  state.glucivorus.populaties.kustwater = 1;
  state.fotofiel.populaties.kustwater = 1;
  state.fotofiel.populaties.getijdenpoel = 1;
  state.sulfurix.populaties.bron = 1;
  state.ferrugo.populaties.diepzee = 1;
  state.ferrugo.populaties.schemerzone = 1;
  state.predax.populaties.schemerzone = 1;
  state.predax.populaties.kustwater = 1;

  // de spelersoort doet in dezelfde competitie mee
  state.player = {
    isPlayer: true, naam: 'Your species', kleur: '#45ffc7',
    build: { cytoplasm: 3 }, membraan: 'single', gedrag: { agressie: 0, angst: 0.3, activiteit: 0.6 },
    tolerance: { temp: PATCHES[STARTER_PATCH].temp, pressure: PATCHES[STARTER_PATCH].pressure },
    populaties: legePopulaties(), generatie: 0,
  };
  state.player.populaties[STARTER_PATCH] = 100;
  state._meta = { gen: 0, volgnr: 1, fossielen: [], caps: null };

  // twee rondes: de prooiniche hangt af van hoeveel er leeft
  for (let ronde = 0; ronde < 2; ronde++) {
    const ctx = maakContext(state, planeet);
    for (const pid of Object.keys(PATCHES)) {
      const d = verdeel(ctx, pid);
      for (const { id, st } of rivalen(state)) {
        if (st.populaties[pid] > 0) st.populaties[pid] = Math.max(20, Math.round(d.doel[id] || 0));
      }
    }
  }
  legVast(state, maakContext(state, planeet));
  return state;
}

// Saves van vóór de niches: vijf vaste soorten zonder gedrag, tolerantie of boekhouding.
export function herstelSpecies(state, planeet = null) {
  if (!state._meta) state._meta = { gen: 0, volgnr: 1, fossielen: [], caps: null };
  for (const sp of RIVAL_SPECIES) {
    const st = state[sp.id];
    if (!st) continue;
    if (!st.naam) st.naam = sp.naam;
    if (!st.kleur) st.kleur = sp.kleur;
    if (!st.gedrag || typeof st.gedrag !== 'object') st.gedrag = { ...GEDRAG0, ...sp.gedrag };
    if (!st.tolerance) {
      // gewend aan de zee waar de meeste van zijn cellen nu leven
      const pid = Object.entries(st.populaties).sort((a, b) => b[1] - a[1])[0][0];
      st.tolerance = { temp: PATCHES[pid].temp, pressure: PATCHES[pid].pressure };
    }
  }
  for (const { id, st } of rivalen(state)) {
    if (st.mp === undefined) st.mp = 0;
    if (st.sinds === undefined) st.sinds = 0;
    if (totaalVan(st) <= 0) delete state[id];
  }
  const p = state.player;
  if (!p.gedrag) p.gedrag = { agressie: 0, angst: 0.3, activiteit: 0.6 };
  if (!p.tolerance) p.tolerance = { temp: PATCHES[STARTER_PATCH].temp, pressure: PATCHES[STARTER_PATCH].pressure };
  legVast(state, maakContext(state, planeet));
  return state;
}

// ─────────────────────────────────────────────────────────────────────────
// Wat kan een soort in een zee? Zelfde fysica als de cel van de speler.
// ─────────────────────────────────────────────────────────────────────────
function kunnen(st, patch) {
  const lijf = lichaamVan(st);
  const s = lijf ? bodyStats(lijf, st.membraan, patch, st.tolerance) : buildStats(st.build, st.membraan, patch, 1, st.tolerance);
  const g = st.gedrag || GEDRAG0;
  let licht = 0, sulfide = 0, ijzerPot = 0;
  const routes = []; // glucose → ATP
  // per celtype, met de bonus van arbeidsdeling erin (een losse cel is één type zonder bonus)
  for (const u of s.units) {
    if (!u.mult) continue;
    for (const [id, count] of Object.entries(u.build)) {
      const org = ORGANELLES[id];
      if (!org || !count) continue;
      for (const [procId, rate] of Object.entries(org.processes)) {
        const proc = PROCESSES[procId];
        let f = rate * count * u.mult;
        for (const [c, amount] of Object.entries(proc.in)) {
          if (COMPOUNDS[c].ambient) f *= clamp((patch.ambient[c] || 0) / Math.max(amount, 0.001), 0, 1);
        }
        if (proc.in.sunlight) licht += (proc.out.glucose || 0) * f;
        else if (proc.in.hydrogensulfide) sulfide += (proc.out.glucose || 0) * f;
        else if (proc.in.iron) ijzerPot += (proc.out.atp || 0) * f;
        else if (proc.out.atp && proc.in.glucose && f > 0) routes.push({ atp: proc.out.atp * f, glu: proc.in.glucose * f });
      }
    }
  }
  routes.sort((a, b) => b.atp / b.glu - a.atp / a.glu);
  // ijzer moet je vinden: hoe rijker de zee en hoe beter je membraan opneemt, hoe meer je ervan hebt
  const ijzer = ijzerPot * clamp((patch.clouds.iron || 0) * 2.2, 0, 1) * clamp(s.mem.absorptie, 0.3, 1.1);
  const cap = routes.reduce((t, r) => t + r.atp, 0);
  const rust = s.osmo + 0.3 * (s.atpUit - s.osmo);   // gifmakers e.d. draaien maar een deel van de tijd
  const zwem = s.zwemkosten * s.mem.beweging;
  // een cel zwemt zoveel als zijn gedrag wil én zijn energie toelaat
  const actief = clamp((cap + ijzer - rust) / zwem, 0, Math.max(g.activiteit, g.agressie * 0.8)); // wie jaagt, zwemt
  const U = rust + actief * zwem;
  const levensvatbaar = clamp((cap + ijzer) / rust, 0, 1);
  let nog = Math.max(0, U - ijzer), gNodig = 0;
  for (const r of routes) {
    if (nog <= 0) break;
    const neemt = Math.min(r.atp, nog);
    gNodig += r.glu * neemt / r.atp;
    nog -= neemt;
  }
  const atpPerGlu = routes.length ? routes[0].atp / routes[0].glu : 333;
  const zelf = licht * DAG + sulfide;
  const kolonie = lijf ? 1 : 1 + Math.min(3, st.build.bindingAgent || 0);
  const cellen = lijf ? lijf.plan.length : 1;
  const hexen = s.hexCount * kolonie;
  return {
    s, U, actief, levensvatbaar, atpPerGlu, kolonie, cellen, lijf: !!lijf,
    licht: licht * DAG, sulfide, ijzer, gNodig, N: Math.max(0, gNodig - zelf),
    snelheid: s.snelheid, hexen,
    hexenCel: s.hexPerCel,                                          // één cel: de hap die een bek ervan af kan bijten
    hexenProoi: lijf ? Math.sqrt(s.hexPerCel * s.hexCount) : hexen, // hoe groot voor wie hem heel wil slikken: een lichaam begint elk leven klein
    oppervlak: lijf ? s.oppervlak : 1 + 0.2 * (kolonie - 1),        // membraan aan het water, voor grazen
    tempo: s.snelheid * (g.angst > 0.3 ? 0.9 : 0.3 + 0.7 * actief),   // hoe snel hij wegkomt: wie bang is vlucht voluit
  };
}

// Waarmee kan een soort van andere cellen leven? Opslokken is de echte maaltijd (de hele prooi
// komt binnen); een stekel of gif doodt alleen, en van de resten eet iedereen mee.
function wapenVan(k, st, info, id) {
  const b = st.build;
  let slok = 0;
  if (k.s.mem.fysiek <= 1.05) {
    let kan = 0, tot = 0;
    for (const p of info.prooi) {
      if (p.id === id) continue;
      tot += p.pop;
      if (p.hexen * CONSTANTS.ENGULF_SIZE_RATIO <= k.hexen) kan += p.pop;
    }
    slok = tot ? kan / tot : 0;
  }
  const maat = clamp(k.hexen / info.prooiHexen, 0.5, 1.2);          // een dwerg met een stekel is geen jager
  // een stekel komt slecht door een pantser; gif werkt juist goed tegen een kalkschaal
  const stekels = b.pilus ? (0.6 + 0.25 * Math.min(2, b.pilus - 1)) * maat * info.prooiZacht : 0;
  const gif = b.toxinVacuole ? 0.7 : b.toxisome ? 0.4 : 0;
  return stekels + gif * info.prooiGifgevoelig + 1.4 * slok;
}

// Hoe goed haalt hij zijn prooi in? Trage drijvers zijn makkelijk; snelle zwemmers niet.
function inhalen(k, info, heeftGif) {
  const jaag = clamp((k.snelheid / info.prooiTempo - 0.7) * 2.2, 0, 1.6) * clamp(k.actief * 1.6, 0, 1);
  return Math.max(jaag, heeftGif ? 0.3 : 0);   // gif werkt ook vanuit een hinderlaag
}

function jachtkracht(k, st, info, id) {
  const g = st.gedrag || GEDRAG0;
  if (k.levensvatbaar < 0.6) return 0;
  return wapenVan(k, st, info, id) * inhalen(k, info, !!(st.build.toxisome || st.build.toxinVacuole)) * (0.25 + 1.25 * g.agressie);
}

// Hoeveel van zijn voedsel houdt een soort over als er jagers rondzwemmen? 1 = ongestoord.
function ontsnapping(k, st, info, id) {
  let kracht = 0, snel = 0, slikt = 0;
  for (const j of info.jagers) {
    if (j.id === id) continue;
    kracht += j.kracht; snel += j.kracht * j.snelheid;
    if (j.zacht && j.hexen >= k.hexenProoi * CONSTANTS.ENGULF_SIZE_RATIO) slikt += j.kracht;
    else if (k.lijf && j.zacht && j.hexen >= k.hexenCel * CONSTANTS.ENGULF_SIZE_RATIO) slikt += j.kracht * 0.5; // een hap kost een cel, niet het leven
  }
  if (kracht <= 0) return 1;
  const druk = clamp(kracht / 400, 0, 0.55);
  snel /= kracht;
  const b = st.build, g = st.gedrag || GEDRAG0;
  let kw = clamp(1.45 - 0.6 * k.snelheid / snel, 0.5, 1.15);       // sneller dan de jager
  kw *= Math.sqrt(50 / k.s.mem.hp) / k.s.mem.fysiek;                // pantser
  kw *= 0.7 + 0.7 * slikt / kracht;                                 // te groot om te slikken?
  if (b.toxisome || b.toxinVacuole) kw *= 0.75;                     // giftig
  if (b.pilus) kw *= 0.8;                                           // stekelig
  kw *= 1 - 0.3 * g.angst;                                          // vlucht op tijd
  if (k.lijf) kw *= 0.6;                                            // een lichaam verliest een cel, niet meteen zijn leven
  return clamp(1 - druk * clamp(kw, 0.1, 1.3), 0.2, 1);
}

const verzadig = x => VERZADIGING * (1 - Math.exp(-x / VERZADIGING));

// Score per niche. 0 = kan er niet van leven; 1 = precies genoeg; meer = groeit.
function nicheScores(k, st, info, id) {
  const sc = { glucose: 0, licht: 0, sulfide: 0, ijzer: 0, prooi: 0, lijven: 0, veilig: 1 };
  if (k.levensvatbaar < 0.6) return sc;
  const g = st.gedrag || GEDRAG0;
  const lv = k.levensvatbaar ** 3;
  const veilig = ontsnapping(k, st, info, id);
  // een grote cel heeft meer te bouwen voor hij deelt (de speler niet: die deelt echt, in het water)
  // en een lichaam moet eerst uit één cel opgroeien voor het zich voortplant
  const bouw = st.isPlayer ? 1 : Math.pow(4 / Math.max(4, k.hexen / (k.kolonie * k.cellen)), 0.3) / (k.lijf ? 1 + LIJF_KOST * k.cellen : 1);
  const eten = lv * veilig * (1 - 0.12 * g.angst) * bouw;             // wie steeds vlucht eet minder
  sc.veilig = veilig;
  sc.licht = verzadig(k.licht * k.atpPerGlu / k.U) * eten;
  sc.sulfide = verzadig(k.sulfide * k.atpPerGlu / k.U) * eten;
  sc.ijzer = verzadig(k.ijzer / k.U) * eten;
  if (k.N > 1e-5) {
    const beweeg = clamp(k.snelheid * (0.25 + k.actief) / REF_SNELHEID, 0.2, 2.5);
    const opname = K_GRAAS * k.s.mem.absorptie * Math.sqrt(beweeg)
      * (st.build.chemoreceptor ? 1.3 : 1) * k.oppervlak
      * Math.sqrt(clamp(k.s.storage / 1.5, 0.6, 1.3));
    // telt alleen voor het deel van zijn energie dat hij echt bij elkaar moet grazen
    sc.glucose = verzadig(opname / k.N) * Math.min(1, k.N * k.atpPerGlu / k.U) * eten;
  }
  const wapen = wapenVan(k, st, info, id);
  if (wapen > 0) {
    sc.prooi = verzadig(wapen * inhalen(k, info, !!(st.build.toxisome || st.build.toxinVacuole))
      * (0.25 + 1.25 * g.agressie) * (st.build.lysosome ? 1.25 : 1)
      * 1.5 / Math.sqrt(Math.max(1, k.U / k.cellen / 5))) * lv * bouw;
  }
  // Cellen van een ander lichaam afbijten: daar is een zachte bek voor nodig die groot genoeg is voor
  // één cel, en je moet het lichaam kunnen bijhouden. Je eigen soort eet je niet.
  if (info.lijfPop > 0 && k.s.mem.fysiek <= 1.05 && k.hexen >= info.lijfHap * CONSTANTS.ENGULF_SIZE_RATIO) {
    const eigen = k.lijf ? (info.prooi.find(p => p.id === id) || { pop: 0 }).pop : 0;
    const ander = clamp((info.lijfPop - eigen) / info.lijfPop, 0, 1);
    const bijhouden = clamp((k.snelheid / info.lijfTempo - 0.5) * 1.6, 0, 1.4) * clamp(k.actief * 1.6, 0, 1);
    sc.lijven = verzadig(1.6 * bijhouden * (0.25 + 1.25 * g.agressie) * (st.build.lysosome ? 1.25 : 1)
      * 1.5 / Math.sqrt(Math.max(1, k.U / k.cellen / 5))) * lv * bouw * ander;
  }
  return sc;
}

// Hoeveel cellen kan elke niche van deze zee voeden?
function nicheCaps(patch, levend, lijven = 0) {
  const h = patch.ambient.hydrogensulfide || 0;
  const caps = {
    glucose: 260 * (patch.clouds.glucose || 0) + 0.12 * lijven,   // waar lichamen sterven blijven karkassen liggen: voedsel voor grazers
    licht: 240 * (patch.ambient.sunlight || 0),
    sulfide: 240 * clamp(h / 0.04, 0, 1) * (0.5 + 0.5 * h),
    ijzer: 300 * Math.min(1.2, patch.clouds.iron || 0),
    // de getijdenpoel is een kraamkamer, de diepte een jachtveld. Van een lichaam is alleen de jonge,
    // nog losse cel gewone prooi; de rest van die biomassa is er voor wie kan bijten.
    prooi: 0.3 * (levend - 0.75 * lijven) * 1.6 * (patch.predatie ?? 0.5),
    lijven: 0.7 * lijven * (0.6 + 0.8 * (patch.predatie ?? 0.5)),
  };
  for (const n of NICHE_IDS) caps[n] = caps[n] < 20 ? 0 : Math.round(caps[n]);
  return caps;
}

// Alles wat per zee nodig is om soorten te scoren, uitgerekend op de populaties van nu.
function patchContext(state, pid, planeet) {
  const patch = patchNu(pid, planeet);
  const aanwezig = alle(state).filter(({ st }) => st.populaties[pid] > 0);
  const k = {};
  const info = { prooi: [], prooiTempo: REF_SNELHEID * 0.7, prooiHexen: 4, prooiZacht: 1, prooiGifgevoelig: 1, jagers: [], lijfPop: 0, lijfHap: 12, lijfTempo: REF_SNELHEID * 0.5 };
  let levend = 0, tempo = 0, hexen = 0, zacht = 0, gifg = 0, lijven = 0, lijfHap = 0, lijfTempo = 0;
  for (const { id, st } of aanwezig) {
    k[id] = kunnen(st, patch);
    const pop = st.populaties[pid], mem = k[id].s.mem;
    levend += pop; tempo += pop * k[id].tempo;
    hexen += pop * (k[id].lijf ? k[id].hexenCel : k[id].hexen);   // van een lichaam is één cel de prooi
    zacht += pop * Math.min(1, Math.sqrt(50 / mem.hp) / mem.fysiek);
    gifg += pop / (mem.toxine || 1);
    if (k[id].lijf) { lijven += pop; lijfHap += pop * k[id].hexenCel; lijfTempo += pop * k[id].tempo; }
    info.prooi.push({ id, hexen: k[id].hexenProoi, hap: k[id].lijf ? k[id].hexenCel : 0, pop });
  }
  if (levend > 0) {
    info.prooiTempo = tempo / levend; info.prooiHexen = hexen / levend;
    info.prooiZacht = zacht / levend; info.prooiGifgevoelig = gifg / levend;
  }
  if (lijven > 0) { info.lijfPop = lijven; info.lijfHap = lijfHap / lijven; info.lijfTempo = Math.max(20, lijfTempo / lijven); }
  for (const { id, st } of aanwezig) {
    const kr = jachtkracht(k[id], st, info, id);
    if (kr > 0.05) info.jagers.push({ id, kracht: kr * st.populaties[pid], snelheid: k[id].snelheid, hexen: k[id].hexen, zacht: k[id].s.mem.fysiek <= 1.05 });
  }
  const scores = {};
  for (const { id, st } of aanwezig) scores[id] = nicheScores(k[id], st, info, id);
  return { pid, patch, info, k, scores, caps: nicheCaps(patch, levend, lijven), aanwezig: aanwezig.map(a => a.id) };
}

function maakContext(state, planeet) {
  const ctx = {};
  for (const pid of Object.keys(PATCHES)) ctx[pid] = patchContext(state, pid, planeet);
  return ctx;
}

// Verdeel elke niche van één zee over wie er leeft. extra = { id, scores } telt mee als was hij er.
function verdeel(ctx, pid, extra = null) {
  const pc = ctx[pid];
  const scores = extra ? { ...pc.scores, [extra.id]: extra.scores } : pc.scores;
  const doel = {}, inkomen = {}, som = {};
  for (const id of Object.keys(scores)) { doel[id] = 0; inkomen[id] = {}; }
  for (const n of NICHE_IDS) {
    const cap = pc.caps[n];
    if (!cap) continue;
    let s = 0, top = 0;
    for (const id of Object.keys(scores)) { s += scores[id][n] ** MACHT; top = Math.max(top, scores[id][n]); }
    som[n] = s;
    if (s <= 0) continue;
    const benut = Math.min(1, top) ** 2; // een niche die niemand goed benut blijft deels leeg
    for (const id of Object.keys(scores)) {
      const deel = cap * benut * scores[id][n] ** MACHT / s;
      if (deel > 0.5) { inkomen[id][n] = deel; doel[id] += deel; }
    }
  }
  return { doel, inkomen, som };
}

// Onthoud per soort waar hij van leeft (rol) en wat elke niche opleverde, voor het rapport van straks.
function legVast(state, ctx) {
  const caps = {};
  for (const pid of Object.keys(PATCHES)) caps[pid] = { ...ctx[pid].caps };
  state._meta.caps = caps;
  const perSoort = {};
  for (const pid of Object.keys(PATCHES)) {
    const d = verdeel(ctx, pid);
    for (const id of Object.keys(d.inkomen)) {
      (perSoort[id] = perSoort[id] || {})[pid] = d.inkomen[id];
    }
  }
  for (const { id, st } of alle(state)) {
    st.ink = perSoort[id] || {};
    const tot = {};
    for (const ink of Object.values(st.ink)) for (const [n, v] of Object.entries(ink)) tot[n] = (tot[n] || 0) + v;
    const beste = Object.entries(tot).sort((a, b) => b[1] - a[1])[0];
    if (beste) st.rol = beste[0];
    else if (!st.rol) st.rol = 'glucose';
  }
}

// ─────────────────────────────────────────────────────────────────────────
// De spelersoort
// ─────────────────────────────────────────────────────────────────────────
// Hoeveel cellen kan de spelersoort in deze zee aan? Zelfde niches en scores als de rivalen, maar
// zachter verdeeld (kwadraat in plaats van de vierde macht): jouw cel is zelden de beste specialist
// van een zee, en toch moet elk organel dat je erbij bouwt in je populatie te zien zijn.
function spelerDoel(pc) {
  const eigen = pc.scores.player;
  if (!eigen) return 0;
  let tot = 0;
  for (const n of NICHE_IDS) {
    const cap = pc.caps[n];
    if (!cap || eigen[n] <= 0) continue;
    let s = 0;
    for (const id of Object.keys(pc.scores)) s += pc.scores[id][n] ** 2;
    tot += cap * Math.min(1, eigen[n]) * eigen[n] ** 2 / s;
  }
  return 60 + tot;
}

// Spelerpopulatie laten groeien op basis van efficiëntie (0–2) na een geslaagde deling.
// Het plafond is wat jouw ontwerp in deze zee uit de niches weet te halen.
export function applyPlayerGrowth(state, patchId, eff, redenen, planeet) {
  const p = state.player;
  const before = p.populaties[patchId];
  const cap = spelerDoel(patchContext(state, patchId, planeet));
  const groei = 0.8 + 0.6 * eff;                 // eff 2 → ×2,0 · eff 1 → ×1,4 · eff 0 → ×0,8
  let after = Math.round(before * groei + eff * 12);
  const begrensd = after > cap;
  after = clamp(after, 0, Math.max(8, Math.round(cap)));
  p.populaties[patchId] = after;
  return { before, after, eff, begrensd, cap: Math.round(cap), redenen };
}

// Speler sterft: in deze patch −20, daarna nog twee derde over (Thrive's waarden).
// Bepaalt waar je heen "springt".
export function applyPlayerDeath(state, patchId) {
  const p = state.player;
  const before = p.populaties[patchId];
  let after = Math.max(0, Math.round((before - CONSTANTS.DEATH_POP_LOSS) * CONSTANTS.DEATH_POP_FACTOR));
  if (after < 8) after = 0; // te weinig om een populatie te zijn
  p.populaties[patchId] = after;
  const patchExtinct = after <= 0;
  // sprongpatch: deze patch als die nog leeft, anders de patch met de meeste resterende cellen
  let jumpPatch = after > 0 ? patchId : null;
  let beste = 0;
  for (const [pid, pop] of Object.entries(p.populaties)) {
    if (pop > beste) { beste = pop; if (after <= 0) jumpPatch = pid; }
  }
  const totaalOver = Object.values(p.populaties).reduce((s, v) => s + v, 0);
  return { before, after, patchExtinct, jumpPatch, allExtinct: totaalOver <= 0 };
}

// Op het nippertje: een handvol cellen overleefde. Het spel gaat door, de soort begint klein.
export function redSoort(state, patchId) {
  state.player.populaties[patchId] = CONSTANTS.RESCUE_POPULATION;
}

// Verhuizen: een deel van je soort trekt mee naar de nieuwe patch.
export function migreerSpeler(state, van, naar) {
  const p = state.player;
  if (van === naar) return 0;
  const mee = Math.max(Math.min(p.populaties[van], 20), Math.round(p.populaties[van] * 0.35));
  p.populaties[van] -= mee;
  p.populaties[naar] = (p.populaties[naar] || 0) + mee;
  return mee;
}

// Trendbasis vastleggen aan het begin van een generatie, vóór groei/tick, zodat
// het ecosysteem-overzicht ↑↓ kan tonen t.o.v. de vorige generatie.
export function snapshotPopulaties(state) {
  for (const { st } of alle(state)) st._vorige = { ...st.populaties };
}

// ─────────────────────────────────────────────────────────────────────────
// Gerichte mutaties
// ─────────────────────────────────────────────────────────────────────────
const PROK = ['cytoplasm', 'metabolosome', 'chromatophore', 'chemoSynthesizingProteins', 'rusticyanin', 'flagellum', 'pilus', 'toxisome', 'chemoreceptor'];
const EUK = ['mitochondrion', 'chloroplast', 'chemoplast', 'cilia', 'lysosome', 'toxinVacuole', 'bindingAgent'];
const WAPENS = ['pilus', 'toxisome', 'toxinVacuole', 'lysosome'];
const HOOGSTENS = { flagellum: 4, pilus: 3, chemoreceptor: 1, bindingAgent: 3, lysosome: 2, cilia: 2, toxisome: 2, toxinVacuole: 2 };
const PARTNERS = { mitochondrion: 'metabolosome', chloroplast: 'chromatophore', chemoplast: 'chemoSynthesizingProteins' };

function hexenVan(build) {
  let hexes = 0;
  for (const [orgId, count] of Object.entries(build)) hexes += (ORGANELLES[orgId]?.hexes.length || 1) * count;
  return hexes;
}

function geldig(b) {
  const hexen = hexenVan(b);
  const aantal = Object.values(b).reduce((s, v) => s + v, 0);
  if (hexen < 3 || hexen > (b.nucleus ? MAX_HEXEN : MAX_HEXEN_ZONDER_KERN) || aantal > MAX_ORGANELLEN || !b.cytoplasm) return false;
  if ((b.nucleus || 0) > 1) return false;
  if (!b.nucleus && EUK.some(e => b[e])) return false;
  for (const [id, max] of Object.entries(HOOGSTENS)) if ((b[id] || 0) > max) return false;
  return true;
}

const kloon = st => ({
  ...st, build: { ...st.build }, gedrag: { ...st.gedrag }, tolerance: { ...st.tolerance },
  lichaam: st.lichaam ? { vorm: st.lichaam.vorm, types: st.lichaam.types.map(ty => ({ ...ty, build: { ...ty.build } })) } : undefined,
});

function erbij(k, id) {
  k.build[id] = (k.build[id] || 0) + 1;
  if (WAPENS.includes(id)) k.gedrag.agressie = Math.max(k.gedrag.agressie, 0.6); // een wapen heeft pas zin als je het gebruikt
  if (id === 'flagellum') k.gedrag.activiteit = Math.min(1, k.gedrag.activiteit + 0.15);
}
function eraf(k, id) {
  k.build[id]--;
  if (!k.build[id]) delete k.build[id];
  if (WAPENS.includes(id) && !WAPENS.some(w => k.build[w])) k.gedrag.agressie = Math.min(k.gedrag.agressie, 0.3);
}

// Alles wat een soort deze generatie voor zijn MP zou kunnen proberen.
function kandidaten(st, budget, gen) {
  const uit = [];
  const b = st.build;
  const kanErbij = (b.nucleus ? PROK.concat(EUK) : PROK).filter(id => gen >= 3 || !WAPENS.includes(id));
  const magWeg = Object.keys(b).filter(id => b[id] > 0 && !(id === 'nucleus' && EUK.some(e => b[e])));
  const mp = id => ORGANELLES[id].mp;
  const voeg = (k, kost, wat) => { if (kost <= budget && geldig(k.build)) uit.push({ st: k, kost, wat }); };

  for (const id of kanErbij) {
    let k = kloon(st); erbij(k, id);
    voeg(k, mp(id), { type: 'erbij', id });
    k = kloon(st); erbij(k, id); erbij(k, id);
    voeg(k, 2 * mp(id), { type: 'erbij2', id });
  }
  for (const weg of magWeg) {
    let k = kloon(st); eraf(k, weg);
    voeg(k, CONSTANTS.REMOVE_ORGANELLE_MP, { type: 'eraf', id: weg });
    for (const id of kanErbij) {
      if (id === weg) continue;
      k = kloon(st); eraf(k, weg); erbij(k, id);
      voeg(k, CONSTANTS.REMOVE_ORGANELLE_MP + mp(id), { type: 'wissel', id, weg });
    }
  }
  for (const m of Object.keys(MEMBRANES)) {
    if (m === st.membraan) continue;
    const k = kloon(st); k.membraan = m;
    voeg(k, CONSTANTS.MEMBRANE_CHANGE_MP, { type: 'membraan', id: m });
  }
  for (const trek of ['agressie', 'angst', 'activiteit']) {
    for (const d of [-0.3, 0.3]) {
      const k = kloon(st);
      k.gedrag[trek] = clamp(st.gedrag[trek] + d, 0, 1);
      if (trek === 'agressie' && d > 0 && !WAPENS.some(w => b[w]) && st.membraan !== 'single' && st.membraan !== 'double') continue;
      if (Math.abs(k.gedrag[trek] - st.gedrag[trek]) > 0.05) voeg(k, 0, { type: 'gedrag', trek, d });
    }
  }
  // de grote sprong: een kern mét de partner die hem betaalt. Kost meer dan één generatie MP,
  // dus alleen een soort die een generatie niets veranderde heeft er genoeg voor gespaard.
  if (!b.nucleus && gen >= 5) {
    for (const [partner, oud] of Object.entries(PARTNERS)) {
      const k = kloon(st);
      k.build.nucleus = 1;
      erbij(k, partner);
      let kost = mp('nucleus') + mp(partner);
      for (let i = 0; i < 2 && (k.build[oud] || 0) > 0; i++) { eraf(k, oud); kost += CONSTANTS.REMOVE_ORGANELLE_MP; }
      voeg(k, kost, { type: 'kern', id: partner });
    }
  }
  return uit;
}

// ── lichamen: wat een recept kan proberen ──
const LIJF_ORGANELLEN = ['cytoplasm', 'mitochondrion', 'chloroplast', 'chemoplast', 'rusticyanin', 'flagellum', 'pilus', 'lysosome', 'toxinVacuole', 'cilia', 'chemoreceptor'];
const LIJF_HOOGSTENS = { flagellum: 3, pilus: 2, chemoreceptor: 1, lysosome: 2, cilia: 1, toxinVacuole: 1 };
const PLEK_NAAM = { voor: 'front', midden: 'inner', achter: 'tail' };

function lijfGeldig(L) {
  const N = lijfCellen(L);
  if (N < LIJF_MIN_CELLEN || N > Math.min(CONSTANTS.RIVAL_BODY_CELLS_MAX, VORMEN[L.vorm].plekken.length)) return false;
  for (const ty of L.types) {
    if (ty.n < 1 || !ty.build.nucleus || !ty.build.bindingAgent) return false;
    if (hexenVan(ty.build) > 20 || Object.values(ty.build).reduce((t, v) => t + v, 0) > 8) return false;
    for (const [id, max] of Object.entries(LIJF_HOOGSTENS)) if ((ty.build[id] || 0) > max) return false;
  }
  return true;
}

function lijfKandidaten(st, budget, gen) {
  const uit = [];
  const L = st.lichaam;
  const voeg = (k, kost, wat) => {
    if (kost > budget || !lijfGeldig(k.lichaam)) return;
    k.build = bouwTotaal(k.lichaam);
    uit.push({ st: k, kost, wat });
  };
  L.types.forEach((ty, ti) => {
    for (const id of LIJF_ORGANELLEN) {
      const k = kloon(st);
      k.lichaam.types[ti].build[id] = (k.lichaam.types[ti].build[id] || 0) + 1;
      if (WAPENS.includes(id)) k.gedrag.agressie = Math.max(k.gedrag.agressie, 0.6);
      voeg(k, ORGANELLES[id].mp, { type: 'lijfErbij', id, ti });
    }
    for (const id of Object.keys(ty.build)) {
      if (id === 'nucleus' || id === 'bindingAgent') continue;
      const k = kloon(st);
      const b = k.lichaam.types[ti].build;
      if (--b[id] <= 0) delete b[id];
      voeg(k, CONSTANTS.REMOVE_ORGANELLE_MP, { type: 'lijfEraf', id, ti });
    }
    let k = kloon(st);
    k.lichaam.types[ti].n++;
    voeg(k, 20, { type: 'celErbij', ti });
    if (ty.n > 1) {
      k = kloon(st);
      k.lichaam.types[ti].n--;
      voeg(k, 10, { type: 'celEraf', ti });
      L.types.forEach((_, ui) => {
        if (ui === ti) return;
        const v = kloon(st);
        v.lichaam.types[ti].n--; v.lichaam.types[ui].n++;
        voeg(v, 10, { type: 'verschuif', ti, ui });
      });
    }
  });
  for (const vorm of Object.keys(VORMEN)) {
    if (vorm === L.vorm) continue;
    const k = kloon(st);
    k.lichaam.vorm = vorm;
    voeg(k, 30, { type: 'vorm', id: vorm });
  }
  for (const m of Object.keys(MEMBRANES)) {
    if (m === st.membraan) continue;
    const k = kloon(st); k.membraan = m;
    voeg(k, CONSTANTS.MEMBRANE_CHANGE_MP, { type: 'membraan', id: m });
  }
  for (const trek of ['agressie', 'angst', 'activiteit']) {
    for (const d of [-0.3, 0.3]) {
      const k = kloon(st);
      k.gedrag[trek] = clamp(st.gedrag[trek] + d, 0, 1);
      if (trek === 'agressie' && d > 0 && !WAPENS.some(w => st.build[w]) && st.membraan !== 'single' && st.membraan !== 'double') continue;
      if (Math.abs(k.gedrag[trek] - st.gedrag[trek]) > 0.05) voeg(k, 0, { type: 'gedrag', trek, d });
    }
  }
  return uit;
}

// De sprong naar een lichaam: kern, bindmiddel en een eerste taakverdeling in één keer. Net als
// de eerste eukaryoten gebeurt dat alleen als een nieuwe tak, die meteen moet kunnen bestaan.
function lijfKits(st) {
  const K = { nucleus: 1, bindingAgent: 1 };
  const kit = (vorm, types, gedrag, membraan) => {
    const k = kloon(st);
    k.lichaam = { vorm, types };
    k.build = bouwTotaal(k.lichaam);
    k.gedrag = gedrag;
    if (membraan) k.membraan = membraan;
    return { st: k, kost: 0, wat: { type: 'lijf', id: vorm } };
  };
  const zacht = st.membraan === 'single' || st.membraan === 'double' ? st.membraan : 'double';
  return [
    // de mat: groene cellen aan het licht, een paar krachtcellen ertussen. Drijft.
    kit('mat', [
      { build: { ...K, cytoplasm: 1, chloroplast: 2 }, n: 5, plek: 'midden' },
      { build: { ...K, cytoplasm: 1, mitochondrion: 1 }, n: 2, plek: 'achter' },
    ], { agressie: 0, angst: 0.3, activiteit: 0.1 }),
    // de kluit: leeft van wat uit de bodem komt
    kit('kluit', [
      { build: { ...K, cytoplasm: 1, chemoplast: 2 }, n: 5, plek: 'midden' },
      { build: { ...K, cytoplasm: 1, mitochondrion: 1 }, n: 2, plek: 'achter' },
    ], { agressie: 0, angst: 0.3, activiteit: 0.15 }),
    kit('kluit', [
      { build: { ...K, cytoplasm: 1, rusticyanin: 3 }, n: 6, plek: 'midden' },
    ], { agressie: 0.1, angst: 0.3, activiteit: 0.4 }),
    // de bek: slokcellen vooraan, kracht in het midden, zwemmers achteraan. Jaagt.
    kit('bek', [
      { build: { ...K, cytoplasm: 2, lysosome: 1 }, n: 3, plek: 'voor' },
      { build: { ...K, cytoplasm: 1, mitochondrion: 2 }, n: 3, plek: 'midden' },
      { build: { ...K, cytoplasm: 1, flagellum: 2 }, n: 2, plek: 'achter' },
    ], { agressie: 0.85, angst: 0.1, activiteit: 0.8 }, zacht),
    // de sliert: trekt door de wolken en graast
    kit('sliert', [
      { build: { ...K, cytoplasm: 1, chemoreceptor: 1 }, n: 1, plek: 'voor' },
      { build: { ...K, cytoplasm: 2, mitochondrion: 1 }, n: 5, plek: 'midden' },
      { build: { ...K, cytoplasm: 1, flagellum: 2 }, n: 1, plek: 'achter' },
    ], { agressie: 0.1, angst: 0.4, activiteit: 0.7 }),
  ].filter(x => lijfGeldig(x.st.lichaam));
}

// Wat levert een (gemuteerde) soort op in de zeeën waar hij leeft, tegen de soorten van nu?
function waarde(kand, id, ctx, pids) {
  let tot = 0;
  const ink = {}, veilig = [];
  for (const pid of pids) {
    const pc = ctx[pid];
    const k = kunnen(kand, pc.patch);
    const scores = nicheScores(k, kand, pc.info, id);
    const d = verdeel(ctx, pid, { id, scores });
    tot += d.doel[id];
    for (const [n, v] of Object.entries(d.inkomen[id])) ink[n] = (ink[n] || 0) + v;
    veilig.push(scores.veilig);
  }
  return { tot, ink, veilig: veilig.length ? veilig.reduce((a, b) => a + b, 0) / veilig.length : 1 };
}

const naamVan = id => ORGANELLES[id].naam.toLowerCase();
const EEN = { chemoSynthesizingProteins: 'a set of chemo proteins', cilia: 'a patch of cilia' };
const TWEE = {
  chemoSynthesizingProteins: 'two sets of chemo proteins', cilia: 'two patches of cilia', pilus: 'two pili',
  flagellum: 'two flagella', mitochondrion: 'two mitochondria', cytoplasm: 'two blobs of cytoplasm',
};
const een = id => EEN[id] || (id === 'cytoplasm' ? 'a blob of cytoplasm' : `a ${naamVan(id)}`);
const twee = id => TWEE[id] || `two ${naamVan(id)}s`;

// Waarom hielp deze mutatie? Eerst kijken waar het organel voor dient, anders wat er het meest op vooruit ging.
const DIENT = {
  chromatophore: 'licht', chloroplast: 'licht', chemoSynthesizingProteins: 'sulfide', chemoplast: 'sulfide',
  rusticyanin: 'ijzer', chemoreceptor: 'glucose', metabolosome: 'energie', mitochondrion: 'energie',
  lysosome: 'prooi', bindingAgent: 'samen',
};
function waarom(nu, straks, wat) {
  const veiliger = straks.veilig > nu.veilig + 0.04;
  if (wat && (wat.type === 'erbij' || wat.type === 'erbij2' || wat.type === 'wissel' || wat.type === 'lijfErbij')) {
    if (DIENT[wat.id]) return DIENT[wat.id];
    const jaagtMeer = (straks.ink.prooi || 0) > (nu.ink.prooi || 0) + 3;
    if (wat.id === 'pilus' || wat.id === 'toxisome' || wat.id === 'toxinVacuole') return jaagtMeer ? 'prooi' : 'afweer';
    if (wat.id === 'flagellum' || wat.id === 'cilia') return jaagtMeer ? 'prooi' : veiliger ? 'veilig' : 'glucose';
    if (wat.id === 'cytoplasm' && veiliger) return 'groot';
  }
  if (veiliger) return 'veilig';
  let beste = null, winst = 0;
  for (const n of NICHE_IDS) {
    const d = (straks.ink[n] || 0) - (nu.ink[n] || 0);
    if (d > winst) { winst = d; beste = n; }
  }
  return beste || 'zuinig';
}
const WAAROM = {
  glucose: 'to find more of the glucose that is left', licht: 'to live on sunlight', sulfide: 'to live on sulfide',
  ijzer: 'to eat iron', prooi: 'to hunt other cells', veilig: 'to get away from hunters', zuinig: 'to save energy',
  energie: 'to get more energy out of its food', afweer: 'to keep hunters off', groot: 'to be too big to swallow',
  samen: 'so its cells stay together', lijven: 'to bite cells off other bodies',
};

function mutatieTekst(st, wat, reden, oud) {
  const n = st.naam;
  if (st.lichaam) {
    const cel = ti => PLEK_NAAM[st.lichaam.types[ti] ? st.lichaam.types[ti].plek : 'midden'] || 'inner';
    const N = lijfCellen(st.lichaam);
    if (wat.type === 'lijfErbij') return `${n} gave its ${cel(wat.ti)} cells ${een(wat.id)} ${WAAROM[reden]}.`;
    if (wat.type === 'lijfEraf') return `${n} stripped ${een(wat.id)} from its ${cel(wat.ti)} cells: a cell with one job does it better.`;
    if (wat.type === 'celErbij') return `${n} grew its body by one ${cel(wat.ti)} cell (${N} cells now) ${WAAROM[reden]}.`;
    if (wat.type === 'celEraf') return `${n} shrank its body to ${N} cells: fewer cells to feed.`;
    if (wat.type === 'verschuif') return `${n} turned one of its ${cel(wat.ti)} cells into ${cel(wat.ui) === 'inner' ? 'an' : 'a'} ${cel(wat.ui)} cell ${WAAROM[reden]}.`;
    if (wat.type === 'vorm') return `${n} changed shape. Its body is now a ${VORMEN[wat.id].naam}: ${VORMEN[wat.id].waarom}.`;
  }
  if (wat.type === 'erbij') return `${n} grew ${een(wat.id)} ${WAAROM[reden]}.`;
  if (wat.type === 'erbij2') return `${n} grew ${twee(wat.id)} ${WAAROM[reden]}.`;
  if (wat.type === 'eraf') return `${n} lost ${een(wat.id)}: in this sea it cost more than it gave.`;
  if (wat.type === 'wissel') return `${n} traded ${een(wat.weg)} for ${een(wat.id)} ${WAAROM[reden]}.`;
  if (wat.type === 'membraan') return `${n} changed its skin to a ${MEMBRANES[wat.id].naam.toLowerCase()} ${reden === 'veilig' ? 'against hunters' : reden === 'zuinig' ? 'that is cheaper to keep up' : WAAROM[reden]}.`;
  if (wat.type === 'kern') return `${n} grew a nucleus and took in ${een(wat.id)}. It is a eukaryote now — the same leap you can make.`;
  if (wat.type === 'gedrag') {
    // alleen melden als het gedrag echt omslaat, niet bij elk stapje
    const was = oud[wat.trek], nu = st.gedrag[wat.trek];
    const over = grens => (was < grens) !== (nu < grens);
    if (wat.trek === 'agressie' && over(0.4)) return nu > was ? `${n} turned bold: it now goes after other cells.` : `${n} gave up hunting.`;
    if (wat.trek === 'angst' && over(0.3)) return nu > was ? `${n} grew wary: it flees from hunters.` : `${n} stopped fleeing: it feeds on while hunters pass.`;
    if (wat.trek === 'activiteit' && over(0.35)) return nu > was ? `${n} became restless: it roams for food.` : `${n} settled down: it drifts and saves its energy.`;
  }
  return '';
}

// Wennen aan temperatuur en druk van de zee waar de meeste cellen leven (5 MP per stap, zoals bij jou).
function wenAanKlimaat(st, ctx, mp, rapport) {
  const pids = Object.keys(st.populaties).filter(pid => st.populaties[pid] > 0);
  if (!pids.length) return mp;
  let temp = 0, druk = 0, pop = 0;
  for (const pid of pids) {
    const n = st.populaties[pid];
    temp += ctx[pid].patch.temp * n; druk += ctx[pid].patch.pressure * n; pop += n;
  }
  temp /= pop; druk /= pop;
  const begin = { ...st.tolerance };
  let stappen = 0;
  while (mp >= TOLERANCE.stepMP && stappen < 4) {
    const dt = temp - st.tolerance.temp, dp = druk - st.tolerance.pressure;
    if (Math.abs(dt) <= TOLERANCE.tempWindow * 0.5 && Math.abs(dp) <= TOLERANCE.pressureWindow * 0.5) break;
    st.tolerance.temp += Math.sign(dt) * Math.min(Math.abs(dt), TOLERANCE.stepTemp);
    st.tolerance.pressure += Math.sign(dp) * Math.min(Math.abs(dp), TOLERANCE.stepPressure);
    mp -= TOLERANCE.stepMP;
    stappen++;
  }
  if (stappen >= 3) {
    const dT = st.tolerance.temp - begin.temp, dP = st.tolerance.pressure - begin.pressure;
    const wat = Math.abs(dP) / TOLERANCE.pressureRange > Math.abs(dT) / TOLERANCE.tempRange
      ? (dP > 0 ? 'the pressure of deeper water' : 'shallower water')
      : (dT > 0 ? 'warmer water' : 'the cold');
    rapport.mutaties.push(`${st.naam} is getting used to ${wat}.`);
  }
  return mp;
}

function muteer(state, id, ctx, rapport, gen) {
  const st = state[id];
  const pids = Object.keys(st.populaties).filter(pid => st.populaties[pid] > 0);
  let budget = MP_PER_GENERATIE + (st.mp || 0);
  budget = wenAanKlimaat(st, ctx, budget, rapport);
  const nu = waarde(st, id, ctx, pids);
  let beste = null, besteW = null, besteScore = nu.tot * 1.05 + 3;
  const pas = (st.pas || []).filter(m => gen - m.gen <= 5);
  // niet meteen terugdraaien wat hij net veranderde: anders wipt een soort eindeloos heen en weer
  const draaitTerug = wat => pas.some(m =>
    ((wat.type === 'eraf' || wat.type === 'wissel') && (m.type === 'erbij' || m.type === 'erbij2' || m.type === 'wissel') && m.id === (wat.weg || wat.id))
    || ((wat.type === 'erbij' || wat.type === 'erbij2' || wat.type === 'wissel') && (m.type === 'eraf' || m.type === 'wissel') && (m.weg || m.id) === wat.id && m.type !== 'erbij')
    || (wat.type === 'membraan' && m.type === 'membraan')
    || (wat.type === 'gedrag' && m.type === 'gedrag' && m.trek === wat.trek && m.d !== wat.d)
    || (wat.type === 'lijfEraf' && m.type === 'lijfErbij' && m.id === wat.id && m.ti === wat.ti)
    || (wat.type === 'lijfErbij' && m.type === 'lijfEraf' && m.id === wat.id && m.ti === wat.ti)
    || (wat.type === 'celEraf' && (m.type === 'celErbij' && m.ti === wat.ti || m.type === 'verschuif' && m.ui === wat.ti))
    || (wat.type === 'celErbij' && (m.type === 'celEraf' && m.ti === wat.ti || m.type === 'verschuif' && m.ti === wat.ti))
    || (wat.type === 'verschuif' && (m.type === 'verschuif' || m.type === 'celErbij' && m.ti === wat.ti || m.type === 'celEraf' && m.ti === wat.ui))
    || (wat.type === 'vorm' && (m.type === 'vorm' || m.type === 'lijf')));
  for (const k of (st.lichaam ? lijfKandidaten(st, budget, gen) : kandidaten(st, budget, gen))) {
    if (draaitTerug(k.wat)) continue;
    const w = waarde(k.st, id, ctx, pids);
    if (w.tot > besteScore) { besteScore = w.tot; beste = k; besteW = w; }
  }
  if (!beste) { st.mp = Math.min(MP_PER_GENERATIE, budget); return; }
  const oud = st.gedrag;
  st.build = beste.st.build;
  if (beste.st.lichaam) st.lichaam = beste.st.lichaam;
  st.membraan = beste.st.membraan;
  st.gedrag = beste.st.gedrag;
  st.mp = Math.min(MP_PER_GENERATIE, budget - beste.kost);
  st.generatie++;
  st.pas = pas.concat([{ ...beste.wat, gen }]).slice(-4);
  const tekst = mutatieTekst(st, beste.wat, waarom(nu, besteW, beste.wat), oud);
  if (tekst) rapport.mutaties.push(tekst);
}

function nieuweNaam(state) {
  const lg = () => pick(SYLLABLES);
  const namen = new Set(alle(state).map(({ st }) => st.naam).concat((state._meta.fossielen || []).map(f => f.naam)));
  for (let i = 0; i < 20; i++) {
    const n = lg() + lg() + lg();
    const naam = n.charAt(0).toUpperCase() + n.slice(1) + ' ' + lg() + lg() + 'a';
    if (!namen.has(naam)) return naam;
  }
  return 'Novum ' + lg() + lg() + 'a';
}

// Kleur naar wat een soort eet: groen voor licht, geel voor sulfide, oranje voor ijzer, roze voor jagers.
function kleurVoor(rol) {
  const h = ((NICHES[rol]?.tint ?? 165) + (Math.random() * 28 - 14) + 360) % 360;
  const s = 0.58 + Math.random() * 0.12, l = 0.6 + Math.random() * 0.08;
  const a = s * Math.min(l, 1 - l);
  const f = n => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

// De grote sprong ineens: kern, partner en wat een groot lichaam nodig heeft om te leven.
// Te duur voor één generatie MP en onderweg slechter dan de ouder, dus het gebeurt alleen
// als een zeldzame tak die meteen als nieuwe soort moet kunnen bestaan.
function eukaryootKits(st) {
  const uit = [];
  if (st.build.nucleus) return uit;
  const basis = () => { const k = kloon(st); k.build.nucleus = 1; return k; };
  // de slokker: groot, snel genoeg, eet cellen heel op
  let k = basis();
  k.build.mitochondrion = 1; k.build.flagellum = Math.max(2, k.build.flagellum || 0); k.build.lysosome = 1;
  delete k.build.metabolosome; delete k.build.pilus;
  if (k.membraan !== 'single' && k.membraan !== 'double') k.membraan = 'double';
  k.gedrag = { agressie: 0.85, angst: 0.1, activiteit: 0.8 };
  uit.push({ st: k, kost: 0, wat: { type: 'kern', id: 'mitochondrion' } });
  // de grote zonne-eter
  k = basis();
  k.build.chloroplast = 2; delete k.build.chromatophore;
  uit.push({ st: k, kost: 0, wat: { type: 'kern', id: 'chloroplast' } });
  // de grote sulfide-eter
  k = basis();
  k.build.chemoplast = 2; delete k.build.chemoSynthesizingProteins;
  uit.push({ st: k, kost: 0, wat: { type: 'kern', id: 'chemoplast' } });
  return uit.filter(x => geldig(x.st.build));
}

// Een mutant die een eigen plek vindt naast zijn ouder wordt een nieuwe soort.
// gedwongen = er zijn te weinig soorten over: neem de beste mutant, ook als de plek klein is.
// lijf: 'nee' = geen lichamen · 'mag' = ook de sprong naar een lichaam · 'alleen' = alleen die sprong
// alleenPid = alleen in deze zee (waar de speler zwemt): daar mag de ouder ook klein zijn of uit een buurzee komen
function soortvorming(state, ctx, rapport, gen, gedwongen = false, lijf = 'nee', spelerLijf = false, alleenPid = null) {
  const ouders = rivalen(state).filter(({ st }) => totaalVan(st) >= (gedwongen ? 30 : 120));
  if (!ouders.length) return false;
  let beste = null;
  for (const { id, st } of ouders) {
    let lijst;
    if (st.lichaam) lijst = lijf === 'mag' ? lijfKandidaten(st, 2 * MP_PER_GENERATIE, gen).filter(k => k.wat.type === 'vorm' || k.wat.type === 'lijfErbij') : [];
    else if (lijf === 'alleen') lijst = lijfKits(st);
    else lijst = kandidaten(st, 2 * MP_PER_GENERATIE, gen).concat(gen >= 6 ? eukaryootKits(st) : []).concat(lijf === 'mag' ? lijfKits(st) : []);
    if (!lijst.length) continue;
    for (const pid of Object.keys(st.populaties)) {
      if (alleenPid && pid !== alleenPid) continue;
      // in een zee waar de ouder talrijk is, of in een buurzee waar hij nog niet leeft
      const hier = st.populaties[pid] >= (gedwongen ? 20 : 60);
      const buur = st.populaties[pid] <= 0 && PATCHES[pid].buren.some(b => st.populaties[b] >= (alleenPid ? 40 : 100));
      if (!hier && !buur) continue;
      const som = d0 => Object.values(d0.doel).reduce((t, v) => t + v, 0);
      const zonder = som(verdeel(ctx, pid));
      // welke vormen van lichamen leven hier al? Een tweede van dezelfde vorm komt er niet bij.
      const vormenHier = new Set(rivalen(state).filter(r => r.st.lichaam && r.st.populaties[pid] > 0).map(r => r.st.lichaam.vorm));
      for (const k of lijst) {
        if (k.wat.type === 'gedrag' || k.wat.type === 'eraf') continue;
        if (k.wat.type === 'lijf' && vormenHier.has(k.st.lichaam.vorm)) continue;
        const kk = kunnen(k.st, ctx[pid].patch);
        const scores = nicheScores(kk, k.st, ctx[pid].info, '_nieuw');
        const d = verdeel(ctx, pid, { id: '_nieuw', scores });
        // de nieuwkomer moet zelf kunnen leven én iets benutten wat nu onbenut blijft:
        // een kopie die alleen de plek van zijn ouder deelt is geen nieuwe soort
        const winst = som(d) - zonder;
        // een lichaam ontstaat het makkelijkst uit een soort die al een kern heeft
        const sc = (k.wat.type === 'lijf' ? d.doel._nieuw * (st.build.nucleus ? 1.5 : 1) : winst) * (0.9 + Math.random() * 0.2);
        // een lichaam dat er niet van kan leven sterft meteen weer uit: daar beginnen we niet aan
        // en een tweede bek naast een bek die de boel al opeet evenmin: het moet iets toevoegen
        const isLijf = k.wat.type === 'lijf';
        const genoeg = isLijf ? 42 : gedwongen ? 20 : 45;
        const voegtToe = isLijf ? winst >= 20 : gedwongen || winst >= 30;
        if (d.doel._nieuw >= genoeg && voegtToe && (!beste || sc > beste.sc)) {
          const rol = Object.entries(d.inkomen._nieuw).sort((a, b) => b[1] - a[1])[0];
          beste = { sc, k, pid, ouderId: id, rol: rol ? rol[0] : 'glucose', kern: !st.build.nucleus && !!k.st.build.nucleus };
        }
      }
    }
  }
  if (!beste) return false;
  const ouder = state[beste.ouderId];
  const nid = 's' + (state._meta.volgnr++);
  const kind = {
    naam: nieuweNaam(state), kleur: kleurVoor(beste.rol),
    build: beste.k.st.build, membraan: beste.k.st.membraan, gedrag: beste.k.st.gedrag,
    tolerance: { ...ouder.tolerance }, populaties: legePopulaties(), generatie: 0,
    sinds: gen, ouder: ouder.naam, mp: 0, rol: beste.rol,
  };
  if (beste.k.st.lichaam) {
    kind.lichaam = beste.k.st.lichaam;
    kind.pas = [{ type: 'lijf', gen }];
  }
  kind.populaties[beste.pid] = kind.lichaam ? 45 : 30;
  state[nid] = kind;
  const eersteLijf = kind.lichaam && !ouder.lichaam;
  const anders = eersteLijf
    ? `Its cells stay together and share the work: it is a body, a ${VORMEN[kind.lichaam.vorm].naam} of ${lijfCellen(kind.lichaam)} cells that ${beste.rol === 'lijven' ? 'bites cells off other bodies — yours too' : beste.rol === 'prooi' ? 'swallows single cells whole' : 'lives on ' + NICHES[beste.rol].naam}.${spelerLijf ? ' You are no longer the only giant in the sea.' : ''}`
    : beste.kern
      ? `It has a nucleus: the first of its line to make the leap to a big, complex cell${beste.rol === 'prooi' ? ' — and it swallows other cells whole' : ''}.`
      : beste.rol !== ouder.rol
        ? `It lives on ${NICHES[beste.rol].naam} where its parent lives on ${NICHES[ouder.rol].naam}.`
        : `It does the same job with a different body.`;
  rapport.mutaties.unshift(`A new species, ${kind.naam}, split off from ${ouder.naam} in ${PATCHES[beste.pid].naam}. ${anders}`);
  return true;
}

// ─────────────────────────────────────────────────────────────────────────
// Eén generatie
// ─────────────────────────────────────────────────────────────────────────
const VONDST = {
  glucose: 'glucose to graze', licht: 'sunlight to live on', sulfide: 'sulfide to live on', ijzer: 'iron to eat', prooi: 'cells to hunt',
  lijven: 'bodies to bite pieces off',
};
const OORZAAK_KRIMP = {
  glucose: 'the free glucose it grazes is running out',
  licht: 'there is less sunlight',
  sulfide: 'the sulfide thinned out',
  ijzer: 'the iron settled out of the water',
  prooi: 'its prey became scarce',
  lijven: 'there are fewer bodies to feed on',
};
const OORZAAK_GROEI = {
  glucose: 'more glucose to graze', licht: 'the sunlight is back', sulfide: 'the water is thick with sulfide',
  ijzer: 'fresh iron in the water', prooi: 'plenty of prey', lijven: 'more bodies to feed on',
};

// Waarom ging het met deze soort in deze zee op of neer?
function oorzaak(state, id, pid, d, vorigCaps, caps, planeet, op) {
  const st = state[id];
  const was = (st.ink && st.ink[pid]) || {}, nu = d.inkomen[id] || {};
  let niche = null, grootst = 0;
  for (const n of NICHE_IDS) {
    const delta = (nu[n] || 0) - (was[n] || 0);
    if (op ? delta > grootst : delta < grootst) { grootst = delta; niche = n; }
  }
  if (!niche) return '';
  const capWas = (vorigCaps && vorigCaps[niche]) || 0, capNu = caps[niche] || 0;
  if (!op && capNu < capWas * 0.9) {
    if (niche === 'licht' && planeet && planeet.event && planeet.event.type === 'ijstijd') return 'the ice took its sunlight';
    return OORZAAK_KRIMP[niche];
  }
  if (op && capNu > capWas * 1.1) return OORZAAK_GROEI[niche];
  // dezelfde niche, een andere verdeling: wie won of verloor er het meest?
  let ander = null, verschil = 0;
  for (const oid of Object.keys(d.inkomen)) {
    if (oid === id) continue;
    const o = state[oid];
    const delta = ((d.inkomen[oid] || {})[niche] || 0) - (((o && o.ink && o.ink[pid]) || {})[niche] || 0);
    if (op ? delta < verschil : delta > verschil) { verschil = delta; ander = oid; }
  }
  if (!ander) return '';
  const wie = ander === 'player' ? 'your species' : state[ander].naam;
  return op ? `it took ${NICHES[niche].naam} from ${wie}` : `${wie} is better at living on ${NICHES[niche].naam}`;
}

// Eén generatie doorrekenen.
// playerInfo: { patchId, build, zee: { [soortId]: { speler, ander } }, doden, multi } — wat er in het water gebeurde,
//             en of de speler zelf een lichaam is (dan blijft hij niet de enige)
export function stepGeneration(state, playerInfo, planeet) {
  const rapport = { mutaties: [], verschuivingen: [], speler: '', wereld: [] };
  const meta = state._meta || (state._meta = { gen: 0, volgnr: 1, fossielen: [], caps: null });
  meta.gen++;
  const gen = meta.gen;
  const belangrijk = [], gewoon = [];

  // jaagt de speler? Dan passen prooidieren zich aan jou aan.
  if (playerInfo && state.player.gedrag) {
    const gedood = playerInfo.doden || 0;
    state.player.gedrag.agressie = clamp(state.player.gedrag.agressie * 0.5 + Math.min(1, gedood / 5) * 0.5, 0, 1);
  }

  const ctx = maakContext(state, planeet);
  const vorigCaps = meta.caps || {};

  for (const pid of Object.keys(PATCHES)) {
    const pc = ctx[pid];
    const d = verdeel(ctx, pid);
    for (const { id, st } of rivalen(state)) {
      const huidig = st.populaties[pid];
      if (huidig <= 0) continue;
      // een plek die te klein is om een populatie te dragen is geen plek: daar dooft een soort uit
      const doel = (d.doel[id] || 0) < 35 ? 0 : d.doel[id];
      let nieuw = Math.round(huidig + (doel - huidig) * 0.35 + (Math.random() - 0.5) * 10);
      // wat er in het water gebeurde
      const zee = playerInfo && playerInfo.patchId === pid && playerInfo.zee && playerInfo.zee[id];
      if (zee) {
        const af = zee.speler * KILL_SPELER + zee.ander * KILL_ANDER;
        nieuw -= af;
        if (zee.speler > 0) gewoon.push(`You killed ${zee.speler} ${st.naam} in the water: ${zee.speler * KILL_SPELER} fewer of them in ${pc.patch.naam}.`);
      }
      nieuw = clamp(nieuw, 0, 700);
      const delta = nieuw - huidig;
      if (nieuw < UITSTERF) {
        nieuw = 0;
        const w = oorzaak(state, id, pid, d, vorigCaps[pid], pc.caps, planeet, false);
        belangrijk.push(`${st.naam} died out in ${pc.patch.naam}${w ? ': ' + w : ''}.`);
      } else if (Math.abs(delta) > 40) {
        const w = oorzaak(state, id, pid, d, vorigCaps[pid], pc.caps, planeet, delta > 0);
        gewoon.push(`${st.naam} is ${delta > 0 ? 'booming' : 'shrinking'} in ${pc.patch.naam} (${delta > 0 ? '+' : ''}${delta})${w ? ': ' + w : ''}.`);
      }
      st.populaties[pid] = nieuw;
    }

    // de spelersoort in zeeën waar je nú niet zwemt drijft mee op hoe goed je ontwerp er past
    const p = state.player;
    if (p.populaties[pid] > 0 && (!playerInfo || playerInfo.patchId !== pid)) {
      const huidig = p.populaties[pid];
      const doelP = spelerDoel(pc);
      let nieuw = Math.round(huidig + ((doelP < 75 ? 0 : doelP) - huidig) * 0.25); // alleen het vangnet van 60: dit ontwerp leeft hier nergens van
      if (nieuw < 8) {
        nieuw = 0;
        belangrijk.push(`Your species died out in ${pc.patch.naam}: this design finds no living there.`);
      }
      p.populaties[pid] = nieuw;
    }
  }

  // verspreiden: naar een buurzee waar voor deze soort echt iets te halen valt
  for (const { id, st } of rivalen(state)) {
    for (const pid of Object.keys(PATCHES)) {
      if (st.populaties[pid] > 0) continue;
      if (!PATCHES[pid].buren.some(b => st.populaties[b] > 100)) continue;
      const pc = ctx[pid];
      const scores = nicheScores(kunnen(st, pc.patch), st, pc.info, id);
      const d = verdeel(ctx, pid, { id, scores });
      if (d.doel[id] < 40 || Math.random() > 0.25) continue;
      st.populaties[pid] = 20;
      const niche = Object.entries(d.inkomen[id]).sort((a, b) => b[1] - a[1])[0][0];
      gewoon.push(`${st.naam} spread to ${pc.patch.naam}: it found ${VONDST[niche]} there.`);
    }
  }

  // uitgestorven soorten gaan het fossielenboek in
  for (const { id, st } of rivalen(state)) {
    if (totaalVan(st) > 0) continue;
    meta.fossielen.push({ naam: st.naam, kleur: st.kleur, van: st.sinds || 0, tot: gen, ouder: st.ouder || null, rol: st.rol });
    if (meta.fossielen.length > 40) meta.fossielen.shift();
    belangrijk.unshift(`${st.naam} is extinct. Nothing of it is left in any sea.`);
    delete state[id];
  }

  // mutaties: elke levende soort zoekt met zijn MP iets dat hem in zijn zeeën beter laat leven
  const ctx2 = maakContext(state, planeet);
  for (const { id } of rivalen(state)) {
    if (Math.random() < 0.65) muteer(state, id, ctx2, rapport, gen);
    else state[id].mp = Math.min(MP_PER_GENERATIE, (state[id].mp || 0) + MP_PER_GENERATIE);
  }

  // nieuwe soorten: af en toe, en zeker als er te weinig over zijn
  const aantal = rivalen(state).length;
  if (aantal === 0) {
    // een lege zee blijft niet leeg: er spoelt altijd wel weer iets aan
    const sp = pick(RIVAL_SPECIES);
    const st = nieuweRivaal(sp);
    st.naam = nieuweNaam(state); st.sinds = gen;
    st.populaties[sp.thuis] = 60;
    state['s' + (meta.volgnr++)] = st;
    rapport.mutaties.unshift(`A new species, ${st.naam}, drifted into ${PATCHES[sp.thuis].naam} from beyond the map.`);
  } else {
    // lichamen: niet in de jonge zee, pas als er zuurstof genoeg is, en nooit meer dan een paar soorten tegelijk
    const lijven = rivalen(state).filter(({ st }) => st.lichaam).length;
    const lijfMag = gen >= CONSTANTS.RIVAL_BODY_FROM_GEN && (!planeet || planeet.zuurstof >= 0.5) && lijven < CONSTANTS.RIVAL_BODY_SPECIES_MAX;
    const spelerLijf = !!(playerInfo && playerInfo.multi);
    const lijfOk = gen >= CONSTANTS.RIVAL_BODY_FROM_GEN && (!planeet || planeet.zuurstof >= 0.5);
    const pidSpeler = playerInfo ? playerInfo.patchId : null;
    const lijfHier = !!pidSpeler && rivalen(state).filter(({ st }) => st.lichaam && st.populaties[pidSpeler] > 0).length >= 2;
    if (aantal < MIN_SOORTEN) soortvorming(state, ctx2, rapport, gen, true, lijfMag ? 'mag' : 'nee', spelerLijf);
    // Ben jij een lichaam, dan blijf je niet de enige: eerst ergens in de zee, en daarna ook in de zee
    // waar jij zwemt (daar mag er één meer zijn dan het gewone plafond). Dezelfde sprong die jij maakte.
    else if (lijfOk && spelerLijf && !lijfHier && lijven <= CONSTANTS.RIVAL_BODY_SPECIES_MAX && (lijven === 0 || Math.random() < 0.5)) {
      if (!soortvorming(state, ctx2, rapport, gen, true, 'alleen', true, pidSpeler) && lijven === 0) soortvorming(state, ctx2, rapport, gen, true, 'alleen', true);
    }
    else if (lijfMag && aantal < MAX_SOORTEN && Math.random() < 0.15) soortvorming(state, ctx2, rapport, gen, false, 'alleen', spelerLijf);
    else if (aantal < MAX_SOORTEN && gen >= 3 && Math.random() < 0.3) soortvorming(state, ctx2, rapport, gen, false, lijfMag ? 'mag' : 'nee', spelerLijf);
  }

  legVast(state, maakContext(state, planeet));
  rapport.verschuivingen = belangrijk.concat(gewoon);
  return rapport;
}

// Een klap van buiten (meteoriet): alles in die patch krijgt een tik.
export function klapOpPatch(state, pid, factor) {
  for (const { st } of alle(state)) {
    if (st.populaties[pid] <= 0) continue;
    st.populaties[pid] = Math.max(st.isPlayer ? 10 : 0, Math.round(st.populaties[pid] * factor));
  }
}

// ─────────────────────────────────────────────────────────────────────────
// Overzichten voor de schermen
// ─────────────────────────────────────────────────────────────────────────
export function rolNaam(st) { return NICHES[st.rol]?.rol || 'grazer'; }

// Is deze soort een lichaam, en wat voor een? Voor de schermen.
export function lijfInfo(st) {
  if (st.lichaam) return { cellen: lijfCellen(st.lichaam), vorm: VORMEN[st.lichaam.vorm].naam };
  if (st.multi) return { cellen: st.multi.plan.length, vorm: 'body' };
  return null;
}

// Welk deel van welke voedselbron houdt de spelersoort in deze zee? Het grootste aandeel eerst.
// eerste = niemand heeft er meer van dan jij.
export function spelerAandeel(state, pid, planeet) {
  const uit = [];
  for (const n of nicheOverzicht(state, pid, planeet)) {
    const ik = n.houders.find(h => h.id === 'player');
    if (ik) uit.push({ id: n.id, naam: NICHES[n.id].naam, deel: ik.deel, eerste: n.houders[0].id === 'player' });
  }
  return uit.sort((a, b) => b.deel - a.deel);
}

export function patchPopulaties(state, pid) {
  const lijst = [];
  for (const { id, st } of rivalen(state)) {
    const pop = st.populaties[pid];
    if (pop > 0) lijst.push({ id, naam: st.naam, kleur: st.kleur, pop, rol: st.rol, build: st.build, lijf: lijfInfo(st) });
  }
  return lijst.sort((a, b) => b.pop - a.pop);
}

// Wie leeft waarvan in deze zee? Per niche: hoeveel cellen hij voedt en wie welk deel heeft.
export function nicheOverzicht(state, pid, planeet) {
  const pc = patchContext(state, pid, planeet);
  const d = verdeel({ [pid]: pc }, pid);
  const uit = [];
  for (const n of NICHE_IDS) {
    const cap = pc.caps[n];
    if (!cap) continue;
    const houders = [];
    for (const id of Object.keys(d.inkomen)) {
      const v = d.inkomen[id][n] || 0;
      if (v >= cap * 0.04) houders.push({ id, naam: id === 'player' ? 'you' : state[id].naam, kleur: state[id].kleur, deel: v / cap });
    }
    houders.sort((a, b) => b.deel - a.deel);
    uit.push({ id: n, naam: NICHES[n].kort, kleur: NICHES[n].kleur, cap, houders, vrij: Math.max(0, 1 - houders.reduce((s, h) => s + h.deel, 0)) });
  }
  return uit;
}

// Volledig overzicht voor het ecosysteem-tabblad: elke soort × elke patch,
// met totalen en trend (delta sinds de vorige generatie).
export function ecosysteemData(state) {
  const patchIds = Object.keys(PATCHES);
  const soorten = alle(state).map(({ id, st }) => {
    const vorige = st._vorige || st.populaties;
    const cellen = patchIds.map(pid => ({
      pid,
      pop: st.populaties[pid] || 0,
      delta: (st.populaties[pid] || 0) - (vorige[pid] || 0),
    }));
    const totaal = cellen.reduce((s, c) => s + c.pop, 0);
    return {
      id, isPlayer: !!st.isPlayer, naam: st.naam || id, kleur: st.kleur || '#9fb8d4', build: st.build,
      rol: rolNaam(st), nieuw: !st.isPlayer && st.sinds > 0 && (state._meta.gen - st.sinds) <= 2, ouder: st.ouder || null,
      lijf: lijfInfo(st),
      cellen, totaal, dood: totaal <= 0,
    };
  });
  // heerser per patch (meeste cellen)
  const heersers = {};
  for (const pid of patchIds) {
    let beste = null;
    for (const sp of soorten) {
      const c = sp.cellen.find(x => x.pid === pid);
      if (c.pop > 0 && (!beste || c.pop > beste.pop)) beste = { id: sp.id, pop: c.pop };
    }
    heersers[pid] = beste?.id || null;
  }
  soorten.sort((a, b) => b.totaal - a.totaal);
  const fossielen = ((state._meta && state._meta.fossielen) || []).slice(-6).reverse();
  return { patchIds, soorten, heersers, fossielen };
}

// Voor de testgereedschappen in tools/: het binnenwerk van het model.
export const _binnenwerk = { kunnen, nicheScores, patchContext, verdeel, lijfKits, lijfKandidaten, maakLichaam };

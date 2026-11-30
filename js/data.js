// PRIMORDIAL SOUP — game data
// Balance values taken from Thrive (Revolutionary Games Studio, GPL-3.0)
// simulation_parameters/microbe_stage/*.json + Constants.cs

export const CONSTANTS = {
  MUTATION_POINTS: 100,          // BASE_MUTATION_POINTS
  OSMO_COST_PER_HEX: 1.0,        // ATP_COST_FOR_OSMOREGULATION (per second)
  BASE_MOVEMENT_COST: 1.0,       // BASE_MOVEMENT_ATP_COST
  FLAGELLUM_COST: 6.0,           // FLAGELLA_ENERGY_COST (per second, while swimming)
  FLAGELLUM_FORCE: 20.0,         // FLAGELLA_BASE_FORCE
  ENGULF_SIZE_RATIO: 1.5,        // ENGULF_SIZE_RATIO_REQ
  ENGULF_COST: 1.5,              // ENGULFING_ATP_COST_PER_SECOND
  ENGULF_SLOWDOWN: 0.6,          // bewegingsfactor tijdens opslokken (~ENGULFING_MOVEMENT_MULTIPLIER)
  TOXIN_DAMAGE: 14,              // CYTOTOXIN_DAMAGE (per seconde op volle sterkte, single membraan)
  TOXIN_RELEASE_COST: 0.6,       // opgeslagen gif per uitstoot
  TOXIN_PUFF_LIFE: 2.2,          // levensduur gifwolk (s)
  TOXIN_PUFF_MAXR: 130,          // eindstraal gifwolk
  TOXIN_COOLDOWN: 0.7,           // tijd tussen uitstoten
  DIGEST_BASE: 0.3,              // basis-verteringsfractie/s van een opgeslokte prooi
  DIGEST_PER_LYSOSOME: 0.35,     // versnelling per lysosoom
  CHUNK_MINE_RATE: 0.5,          // ijzer/s dat je uit een brok haalt
  CHUNK_AMOUNT: 6,               // ijzer in een verse brok
  NO_ATP_DAMAGE_FRACTION: 0.04,  // damage per 0.9s without ATP
  ATP_DAMAGE_INTERVAL: 0.9,
  REMOVE_ORGANELLE_MP: 10,
  MEMBRANE_CHANGE_MP: 50,
  REPRO_DRAIN_RATE: 0.055,       // ammonia/phosphate → division progress per s
  BASE_FORCE: 26,
  FORCE_SCALE: 8,                // converts Thrive force units to our water drag
  CLOUD_ABSORB_RATE: 0.65,
  // ── meercellig (waarden naar Thrive's Constants.cs) ──
  COLONY_SIZE_REQUIRED_FOR_MULTICELLULAR: 5,
  COLONY_SIZE_REQUIRED_FOR_MACROSCOPIC: 15,
  CELL_TYPES_REQUIRED_FOR_MACROSCOPIC: 3,
  SPECIALIZATION_REQUIRED_FOR_MACROSCOPIC: 0.4,
  CELL_ADJACENCY_SPECIALIZATION_BONUS: 0.05, // per buurcel van hetzelfde type
  CELL_SPECIALIZATION_STRENGTH: 0.5,         // volledig gespecialiseerde cel: +50% opbrengst
  CELL_SPECIALIZATION_FULL_AT: 4,            // zoveel werk-organellen = volle sterkte (Thrive: 10, onze cellen zijn kleiner)
  BODY_CELL_MP: 6,                           // een cel aan het lichaamsplan toevoegen
  BODY_CELL_REMOVE_MP: 3,
  NEW_CELL_TYPE_MP: 10,
  BODY_GROWTH_COST: 0.25,                    // een lichaamscel aangroeien kost dit deel van een volle deling
  DIVISION_SECONDS: 45,                      // zo lang duurt een volle delingsbalk minstens (met volle voorraad)
  BODY_CELL_SECONDS: 7,                      // en zo lang één lichaamscel aangroeien
  REPRO_BASE: 6,                             // tot deze prijs (de startcel) betaal je de volle prijs; daarboven vlakt het af
  REPRO_CURVE: 0.5,                          // grote cellen delen niet evenredig trager: prijs ~ wortel van de grootte
  PASSIVE_DIVISION_SECONDS: 150,             // ook zonder iets te verzamelen groeit een levende cel in deze tijd naar deling
                                             // (Thrive: MICROBE_REPRODUCTION_FREE_COMPOUNDS, "passive reproduction")
  BODY_PASSIVE_SECONDS: 16,                  // idem voor één lichaamscel
  BODY_PASSIVE_DIVISION_SECONDS: 100,        // een volgroeid lichaam plant zich wat vlotter voort dan een losse cel deelt
  PREY_GLUCOSE_PER_HEX: 1.0,                 // een opgeslokte cel is een hele maaltijd
  PREY_BUILDING_PER_HEX: 0.35,               // ammoniak en fosfaat per hex prooi
  DEATH_POP_LOSS: 20,                        // PLAYER_DEATH_POPULATION_LOSS_CONSTANT
  DEATH_POP_FACTOR: 1 / 1.5,                 // PLAYER_DEATH_POPULATION_LOSS_COEFFICIENT
  RESCUE_POPULATION: 40,                     // wat er overblijft als je soort op het nippertje overleeft
  GLUCOSE_CLOUD_SCALE: 1.6,                  // glucosewolken zijn rijker dan de bouwstofwolken
  COLONY_JOIN_HEADSTART: 0.4,                // een aangegroeide koloniecel brengt reserves mee: de balk begint hier
  MAX_BODY_CELLS: 19,
  // ── een lichaam van losse cellen ──
  BODY_HUNGER_DAMAGE: 0.25,                  // zonder ATP verliest een lichaam elke 0,9 s dit deel van één cel
  BODY_SURFACE_BONUS: 0.6,                   // een uitgespreid lichaam (sliert, mat) neemt tot zoveel sneller op dan een kluit
  BITE_SECONDS: 1.2,                         // zo lang moet een bek op een cel zitten om hem af te bijten
  BITE_GLUCOSE_PER_HEX: 1.0,                 // een afgebeten cel is een hele maaltijd
  CARCASS_GLUCOSE_PER_HEX: 0.22,             // wat een gedode lichaamscel als wolk achterlaat
  CARCASS_BUILDING_PER_HEX: 0.07,
  RIVAL_BODY_CELLS_MAX: 12,                  // zo groot wordt het lichaam van een rivaal hoogstens
  RIVAL_BODY_SPECIES_MAX: 3,                 // zoveel soorten met een lichaam tegelijk
  RIVAL_BODY_FROM_GEN: 8,                    // eerder ontstaan er geen lichamen
  MAX_CELL_TYPES: 5,
};

export const COMPOUNDS = {
  atp:        { naam: 'ATP',       kleur: '#ffc14d', stored: true },
  glucose:    { naam: 'Glucose',   kleur: '#ffd970', stored: true, cloud: true },
  ammonia:    { naam: 'Ammonia',   kleur: '#c79bff', stored: true, cloud: true },
  phosphates: { naam: 'Phosphate', kleur: '#6db4ff', stored: true, cloud: true },
  iron:       { naam: 'Iron',      kleur: '#ff9d5c', stored: true, cloud: true },
  hydrogensulfide: { naam: 'Sulfide (H₂S)', kleur: '#c9e44a', ambient: true },
  sunlight:   { naam: 'Sunlight',  kleur: '#fff3c4', ambient: true },
  oxygen:     { naam: 'Oxygen',    kleur: '#bfe9ff', ambient: true },
  carbondioxide: { naam: 'CO₂',    kleur: '#9fb8b4', ambient: true },
  nitrogen:   { naam: 'Nitrogen',  kleur: '#a8c4d4', ambient: true },
  toxin:      { naam: 'Cytotoxin', kleur: '#a6e22e', stored: true }, // gif: opgeslagen, niet uit wolken
};

// Processes: exact input/output per second from bio_processes.json
export const PROCESSES = {
  glycolysis_cytoplasm: { in: { glucose: 0.007 }, out: { atp: 2.4 } },
  glycolysis:           { in: { glucose: 0.006 }, out: { atp: 2 } },
  protein_respiration:  { in: { oxygen: 1, glucose: 0.09 }, out: { atp: 30 } },
  respiration:          { in: { oxygen: 1, glucose: 0.1 }, out: { atp: 70 } },
  photosynthesis:       { in: { sunlight: 1, carbondioxide: 0.15 }, out: { glucose: 0.1 } },
  chromatophore_photosynthesis: { in: { sunlight: 1, carbondioxide: 0.081 }, out: { glucose: 0.015 } },
  chemoSynthesis:       { in: { hydrogensulfide: 0.08, carbondioxide: 0.09 }, out: { glucose: 0.1 } },
  bacterial_ChemoSynthesis: { in: { hydrogensulfide: 0.04, carbondioxide: 0.09 }, out: { glucose: 0.04 } },
  iron_chemolithoautotrophy: { in: { iron: 0.055 }, out: { atp: 5.5 } },
  nitrogenaseReaction:  { in: { nitrogen: 1, atp: 2.5 }, out: { ammonia: 0.08 } },
  // gifsynthese: kost veel ATP (toxineproductie is duur in de natuur)
  cytotoxinSynthesis:          { in: { atp: 8 }, out: { toxin: 1.2 } },
  bacterial_cytotoxinSynthesis:{ in: { atp: 3 }, out: { toxin: 0.18 } },
};

// Organelles: MP costs, composition, hex shapes and processes from organelles.json
export const ORGANELLES = {
  cytoplasm: {
    naam: 'Cytoplasm', mp: 22, comp: { ammonia: 1, phosphates: 1 },
    hexes: [[0, 0]], processes: { glycolysis_cytoplasm: 1 }, storage: 0.5,
    glyph: 'cytoplasm', kleur: '#7fd4c0',
    uitleg: 'Basic cell filling. Slowly turns glucose into ATP (glycolysis).',
  },
  metabolosome: {
    naam: 'Metabolosome', mp: 45, comp: { ammonia: 1, phosphates: 1 },
    hexes: [[0, 0]], processes: { protein_respiration: 1 }, storage: 0.25,
    glyph: 'metabolosome', kleur: '#ffae6b',
    uitleg: 'Protein respiration: lots of ATP from glucose, but needs oxygen.',
  },
  chemoSynthesizingProteins: {
    naam: 'Chemo proteins', mp: 45, comp: { ammonia: 1, phosphates: 1 },
    hexes: [[0, 0]], processes: { glycolysis: 1, bacterial_ChemoSynthesis: 1 }, storage: 0.25,
    glyph: 'chemo', kleur: '#c9e44a',
    uitleg: 'Makes glucose from sulfide (H₂S). Strong near volcanic vents.',
  },
  chromatophore: {
    naam: 'Chromatophore', mp: 50, comp: { ammonia: 1, phosphates: 1 },
    hexes: [[0, 0]], processes: { glycolysis: 1, chromatophore_photosynthesis: 1 }, storage: 0.25,
    glyph: 'chromatophore', kleur: '#8fe06a',
    uitleg: 'Simple photosynthesis: makes glucose from sunlight. Only works in the light.',
  },
  rusticyanin: {
    naam: 'Rusticyanin', mp: 45, comp: { ammonia: 1, phosphates: 1 },
    hexes: [[0, 0]], processes: { iron_chemolithoautotrophy: 1 }, storage: 0.25,
    glyph: 'rusticyanin', kleur: '#ff9d5c',
    uitleg: 'Gets ATP straight from iron. It eats rust!',
  },
  nitrogenase: {
    naam: 'Nitrogenase', mp: 55, comp: { ammonia: 1, phosphates: 1 },
    hexes: [[0, 0]], processes: { glycolysis: 1, nitrogenaseReaction: 1 }, storage: 0.25,
    glyph: 'nitrogenase', kleur: '#c79bff',
    uitleg: 'Makes its own ammonia from nitrogen — costs ATP, but you need to forage less.',
  },
  flagellum: {
    naam: 'Flagellum', mp: 55, comp: { ammonia: 1, phosphates: 1 },
    hexes: [[0, 0]], processes: {}, movement: 50, extern: true,
    glyph: 'flagellum', kleur: '#7fc4ff',
    uitleg: 'Whip-like tail: swim much faster, but costs 6 ATP/s while swimming.',
  },
  pilus: {
    naam: 'Pilus', mp: 30, comp: { ammonia: 1, phosphates: 1 },
    hexes: [[0, 0]], processes: {}, extern: true, wapen: true,
    glyph: 'pilus', kleur: '#ff7f9e',
    uitleg: 'Attack spike: puncture other cells. Turns you into a hunter.',
  },
  nucleus: {
    naam: 'Nucleus', mp: 70, comp: { ammonia: 2, phosphates: 2 },
    hexes: [[0,0],[1,0],[0,1],[0,-1],[1,-1],[-1,1],[-1,0],[1,1],[0,2],[-1,2]],
    processes: {}, storage: 2, eukaryoot: true,
    glyph: 'nucleus', kleur: '#e8b4ff',
    uitleg: 'The big leap: unlocks advanced organelles. Large and expensive (10 hexes!).',
  },
  mitochondrion: {
    naam: 'Mitochondrion', mp: 45, comp: { ammonia: 2, phosphates: 2 },
    hexes: [[0,0],[0,-1]], processes: { respiration: 1 }, storage: 0.5, vereistKern: true,
    glyph: 'mitochondrion', kleur: '#ff8f7a',
    uitleg: 'The powerhouse: 70 ATP/s from glucose + oxygen. Top of the line.',
  },
  chloroplast: {
    naam: 'Chloroplast', mp: 50, comp: { ammonia: 2, phosphates: 2 },
    hexes: [[0,0],[0,-1],[1,-1]], processes: { photosynthesis: 1 }, storage: 0.5, vereistKern: true,
    glyph: 'chloroplast', kleur: '#6fdc7f',
    uitleg: 'True photosynthesis: 6× more glucose from sunlight than a chromatophore.',
  },
  chemoplast: {
    naam: 'Chemoplast', mp: 45, comp: { ammonia: 2, phosphates: 2 },
    hexes: [[0,0],[0,-1]], processes: { chemoSynthesis: 1 }, storage: 0.25, vereistKern: true,
    glyph: 'chemoplast', kleur: '#d4e86a',
    uitleg: 'Powerful chemosynthesis: 2.5× more glucose from sulfide.',
  },
  vacuole: {
    naam: 'Vacuole', mp: 50, comp: { ammonia: 1, phosphates: 1 },
    hexes: [[0,0]], processes: {}, storage: 5, vereistKern: true,
    glyph: 'vacuole', kleur: '#9fd8e8',
    uitleg: 'Huge storage bubble: 10× the storage of cytoplasm. Survive scarcity.',
  },
  cilia: {
    naam: 'Cilia', mp: 40, comp: { ammonia: 1, phosphates: 1 },
    hexes: [[0,0]], processes: {}, extern: true, draai: true, vereistKern: true,
    glyph: 'cilia', kleur: '#b4e0d4',
    uitleg: 'Turn faster and swim with more agility.',
  },
  bindingAgent: {
    naam: 'Binding agent', mp: 45, comp: { ammonia: 1, phosphates: 1 },
    hexes: [[0,0]], processes: {}, bindt: true,
    glyph: 'binding', kleur: '#ffd970',
    uitleg: 'The leap to many cells: after dividing you can stay joined and grow a colony — more storage, power and size, but more upkeep too.',
  },
  toxisome: {
    naam: 'Toxisome', mp: 55, comp: { ammonia: 1, phosphates: 1 },
    hexes: [[0,0]], processes: { glycolysis: 1, bacterial_cytotoxinSynthesis: 1 }, storage: 0.25, toxine: true,
    glyph: 'toxin', kleur: '#a6e22e',
    uitleg: 'Builds cytotoxin from ATP (slowly). Release it to poison nearby cells — real chemical warfare, like a bacterium’s toxins.',
  },
  toxinVacuole: {
    naam: 'Toxin vacuole', mp: 55, comp: { ammonia: 2, phosphates: 2 },
    hexes: [[0,0]], processes: { cytotoxinSynthesis: 1 }, storage: 0.5, vereistKern: true, toxine: true,
    glyph: 'toxin', kleur: '#7fe04a',
    uitleg: 'A potent toxin store: makes far more cytotoxin per second than a toxisome, but it is ATP-hungry. Hold to release a poison cloud.',
  },
  chemoreceptor: {
    naam: 'Chemoreceptor', mp: 45, comp: { ammonia: 1, phosphates: 1 },
    hexes: [[0,0]], processes: {}, extern: true, neus: true,
    glyph: 'chemoreceptor', kleur: '#ffb3e6',
    uitleg: 'A sense of smell. Arrows around your cell point to the nearest glucose, ammonia and phosphate — no more swimming blind.',
  },
  lysosome: {
    naam: 'Lysosome', mp: 45, comp: { ammonia: 1, phosphates: 1 },
    hexes: [[0,0]], processes: {}, vereistKern: true, lysosoom: true,
    glyph: 'lysosome', kleur: '#ff8f7a',
    uitleg: 'A sac of digestive enzymes. Digests engulfed cells far faster — and cracks tough cell walls that would otherwise resist.',
  },
};

export const MAX_COLONY = 6; // grootste kolonie (aantal cellen)

// ─── omgevingstolerantie (temperatuur & druk) ───
// Buiten je comfortzone kost overleven meer ATP. Je past je aan in de editor.
export const TOLERANCE = {
  tempWindow: 8, tempRange: 42,          // °C: vrije marge en hoe snel de straf oploopt
  pressureWindow: 12, pressureRange: 140, // relatieve druk
  maxPenPerAxis: 0.6,                     // max +60% onderhoud per as (samen +120%)
  stepTemp: 6, stepPressure: 22, stepMP: 5, // aanpassen in de editor: stap + MP-kosten
};

// Membranes: exact values from membranes.json
export const MEMBRANES = {
  single: {
    naam: 'Single membrane', hp: 50, beweging: 1.1, absorptie: 1.3, osmo: 1.0,
    fysiek: 1.0, toxine: 1.0, wiggle: 1.0, mp: 0,
    uitleg: 'Flexible and fast, absorbs compounds well — but fragile.',
  },
  double: {
    naam: 'Double membrane', hp: 70, beweging: 1.0, absorptie: 1.0, osmo: 1.0,
    fysiek: 1.0, toxine: 2.0, wiggle: 0.9, mp: 50,
    uitleg: 'Sturdier all-rounder: more hit points and twice the toxin resistance.',
  },
  cellulose: {
    naam: 'Cellulose wall', hp: 100, beweging: 0.5, absorptie: 0.8, osmo: 0.6,
    fysiek: 1.4, toxine: 0.7, wiggle: 0.5, mp: 50,
    uitleg: 'Plant-style armour: cheap upkeep and tough, but slow and poor against toxins.',
  },
  chitin: {
    naam: 'Chitin wall', hp: 120, beweging: 0.9, absorptie: 1.0, osmo: 0.8,
    fysiek: 1.15, toxine: 1.6, wiggle: 0.6, mp: 50,
    uitleg: 'Strong, mobile and toxin-resistant — the best of several worlds.',
  },
  calciumCarbonate: {
    naam: 'Calcium shell', hp: 140, beweging: 0.4, absorptie: 0.3, osmo: 0.4,
    fysiek: 1.3, toxine: 0.6, wiggle: 0.3, mp: 50,
    uitleg: 'A shell of chalk. Nearly impenetrable physically, but weak to toxins.',
  },
  silica: {
    naam: 'Silica shield', hp: 200, beweging: 0.2, absorptie: 0.6, osmo: 0.5,
    fysiek: 1.6, toxine: 1.0, wiggle: 0.25, mp: 50,
    uitleg: 'A glass fortress with the most hit points of all.',
  },
};

// Patches: environment values 0–1, inspired by biomes.json
export const PATCHES = {
  getijdenpoel: {
    naam: 'Tide Pool', diepte: '0 m', temp: 24, pressure: 1,
    ambient: { sunlight: 1.0, oxygen: 0.9, carbondioxide: 0.5, hydrogensulfide: 0.002, nitrogen: 0.7 },
    clouds: { glucose: 1.0, ammonia: 0.5, phosphates: 0.5, iron: 0.12 },
    predatie: 0.3, buren: ['kustwater'],
    water: ['#0b3b40', '#062227'], licht: '#fff3c4', accent: '#45ffc7',
    info: 'Shallow, sunny and rich in glucose. The perfect nursery.',
    pos: [0.18, 0.10],
  },
  kustwater: {
    naam: 'Coastal Waters', diepte: '30 m', temp: 18, pressure: 4,
    ambient: { sunlight: 0.85, oxygen: 0.8, carbondioxide: 0.6, hydrogensulfide: 0.002, nitrogen: 0.8 },
    clouds: { glucose: 0.75, ammonia: 0.6, phosphates: 0.6, iron: 0.1 },
    predatie: 0.5, buren: ['getijdenpoel', 'ijsplaat', 'schemerzone'],
    water: ['#073540', '#04181f'], licht: '#e8f4d4', accent: '#3ef0c5',
    info: 'Light enough for photosynthesis, busy enough for competition.',
    pos: [0.42, 0.26],
  },
  ijsplaat: {
    naam: 'Ice Shelf', diepte: '10 m', temp: 2, pressure: 2,
    ambient: { sunlight: 0.5, oxygen: 0.95, carbondioxide: 0.6, hydrogensulfide: 0.0, nitrogen: 0.8 },
    clouds: { glucose: 0.45, ammonia: 0.6, phosphates: 0.6, iron: 0.14 },
    predatie: 0.35, buren: ['kustwater', 'schemerzone'],
    water: ['#16454f', '#0a2a33'], licht: '#d4f0ff', accent: '#9fe0ff',
    info: 'Cold, oxygen-rich water beneath the ice. Little light, few enemies.',
    pos: [0.72, 0.14],
  },
  schemerzone: {
    naam: 'Twilight Zone', diepte: '200 m', temp: 12, pressure: 20,
    ambient: { sunlight: 0.22, oxygen: 0.6, carbondioxide: 0.7, hydrogensulfide: 0.012, nitrogen: 0.8 },
    clouds: { glucose: 0.5, ammonia: 0.7, phosphates: 0.7, iron: 0.2 },
    predatie: 0.6, buren: ['kustwater', 'ijsplaat', 'diepzee'],
    water: ['#0a2535', '#030f17'], licht: '#9fb8d4', accent: '#7fa8ff',
    info: 'The last scraps of light. Hunters lurk in the half-dark.',
    pos: [0.50, 0.50],
  },
  diepzee: {
    naam: 'Abyssal Plain', diepte: '1,000 m', temp: 4, pressure: 100,
    ambient: { sunlight: 0.0, oxygen: 0.4, carbondioxide: 0.8, hydrogensulfide: 0.04, nitrogen: 0.8 },
    clouds: { glucose: 0.3, ammonia: 0.8, phosphates: 0.85, iron: 0.4 },
    predatie: 0.7, buren: ['schemerzone', 'bron'],
    water: ['#071220', '#01060c'], licht: '#5a7a9a', accent: '#b48fff',
    info: 'Pitch black. No photosynthesis — only specialists survive down here.',
    pos: [0.30, 0.72],
  },
  bron: {
    naam: 'Volcanic Vent', diepte: '2,500 m', temp: 90, pressure: 250,
    ambient: { sunlight: 0.0, oxygen: 0.25, carbondioxide: 1.0, hydrogensulfide: 1.0, nitrogen: 0.9 },
    clouds: { glucose: 0.35, ammonia: 0.9, phosphates: 1.0, iron: 0.8 },
    predatie: 0.5, buren: ['diepzee'],
    water: ['#1c1014', '#070304'], licht: '#ff8a5c', accent: '#ffb454',
    info: 'Boiling chimneys full of sulfide and iron. Perhaps life began here.',
    pos: [0.62, 0.88],
  },
};

// Rival species — the five that live in the young sea. Auto-evo (autoevo.js) lets them
// change, split and die out; later species get their own entries in the species state.
//   gedrag: agressie (jaagt het?), angst (hoe vroeg vlucht het?), activiteit (zwerven of drijven), elk 0–1
//   thuis:  de zee waar het aan temperatuur en druk gewend is
export const RIVAL_SPECIES = [
  {
    id: 'glucivorus', naam: 'Glucivorus simplex', kleur: '#6bbfa8',
    build: { cytoplasm: 4 }, membraan: 'single', thuis: 'getijdenpoel',
    gedrag: { agressie: 0.1, angst: 0.5, activiteit: 0.6 },
  },
  {
    id: 'fotofiel', naam: 'Photophila tenera', kleur: '#8fd46a',
    build: { cytoplasm: 2, chromatophore: 2 }, membraan: 'single', thuis: 'kustwater',
    gedrag: { agressie: 0, angst: 0.6, activiteit: 0.15 },
  },
  {
    id: 'sulfurix', naam: 'Sulfurix ardens', kleur: '#cfe05a',
    build: { cytoplasm: 2, chemoSynthesizingProteins: 2 }, membraan: 'double', thuis: 'bron',
    gedrag: { agressie: 0.1, angst: 0.4, activiteit: 0.3 },
  },
  {
    id: 'ferrugo', naam: 'Ferrugo vorax', kleur: '#e0935c',
    build: { cytoplasm: 2, rusticyanin: 2 }, membraan: 'chitin', thuis: 'diepzee',
    gedrag: { agressie: 0.15, angst: 0.3, activiteit: 0.5 },
  },
  {
    id: 'predax', naam: 'Predax velox', kleur: '#e06a8a',
    build: { cytoplasm: 3, flagellum: 2, pilus: 1, metabolosome: 2 }, membraan: 'double', thuis: 'kustwater',
    gedrag: { agressie: 0.85, angst: 0.1, activiteit: 0.9 },
  },
];

export const SYLLABLES = ['mi', 'cro', 'vi', 'ta', 'lu', 'mo', 'cel', 'pri', 'ge', 'ne', 'bio', 'flu', 'os', 'an', 'der', 'plas', 'zoa', 'fy', 'ra', 'um'];

export const STARTER_BUILD = { cytoplasm: 3 };
export const STARTER_PATCH = 'getijdenpoel';

// ─── moeilijkheidsgraden ───
// Schalen de schaarste (wolken) en het verbruik (osmoregulatie). "Alles blijft
// vindbaar" — een lagere dichtheid betekent mínder, nooit niets.
export const DIFFICULTY = {
  explorer: {
    naam: 'Explorer', tagline: 'Plenty of food, gentle upkeep. Relaxed exploring.',
    cloudDensity: 10, cloudMin: 1.0, cloudMax: 1.8, upkeep: 0.8, absorb: 0.65, predators: 0.7, redding: true, jagers: 1, hapRust: 45,
    glucoseDecay: 0.95, glucoseFloor: 0.45, events: 0.6,
  },
  scientist: {
    naam: 'Scientist', tagline: 'A balanced sea. Your choices in the editor matter.',
    cloudDensity: 7, cloudMin: 0.7, cloudMax: 1.3, upkeep: 1.0, absorb: 0.5, predators: 1.0, redding: true, jagers: 2, hapRust: 28,
    glucoseDecay: 0.91, glucoseFloor: 0.3, events: 1.0,
  },
  survivor: {
    naam: 'Survivor', tagline: 'Scarce resources, heavy upkeep, more predators.',
    cloudDensity: 4, cloudMin: 0.5, cloudMax: 1.0, upkeep: 1.35, absorb: 0.4, predators: 1.4, redding: false, jagers: 3, hapRust: 16,
    glucoseDecay: 0.87, glucoseFloor: 0.2, events: 1.3,
  },
};
export const STARTER_DIFFICULTY = 'scientist';

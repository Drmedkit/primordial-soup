# Primordial Soup

A browser evolution game for the classroom, inspired by (and balanced with the real data of) **Thrive** by Revolutionary Games Studio.

You start as three hexes of cytoplasm in a tide pool. Collect glucose for energy (ATP), gather ammonia and phosphate to divide, and rebuild your cell in the editor after every division. Organelles are earned by how you live, the sea changes as the generations pass, and the journey leads from a single cell to a body of many cells that share the work.

**Play:** https://evolve.tobiasbuilds.com

## The journey

The game has a goal, shown under your bars while you swim:

1. **Divide** for the first time.
2. **Make your own food** — sunlight, sulfide or iron instead of free glucose.
3. **Grow a nucleus** and become a eukaryote.
4. **Take a partner** — a mitochondrion, chloroplast or chemoplast, evolved or captured by endosymbiosis.
5. **Stay together** — a colony of five cells.
6. **Become multicellular** — one body, for good.
7. **Divide the work** — three cell types, each with its own job.
8. **Outgrow the microscope** — a body of fifteen cells that reproduces.

Then three more steps, as a body among other bodies:

9. **Lose a piece, live on** — lose a cell of your body and grow it back.
10. **Find your place** — hold at least a quarter of one food source in your sea.
11. **Spread** — have your body species live in three seas at once.

After that the game goes on for as long as you like.

## What makes it tick

- **Energy balance.** Every hex costs ATP every second (osmoregulation); swimming costs extra. The editor predicts the balance for the patch you are in — hypothesis up front, result in the sea.
- **Earning organelles.** Locked organelles say what to do to unlock them: soak up iron to learn to eat it, make 20 ATP/s before you can afford a nucleus, live two generations with two chromatophores before one becomes a chloroplast. With a nucleus, engulfing the same kind of cell three times captures one as an organelle.
- **A sea that changes.** Free glucose slowly runs out, so grazing stops working. Oxygen builds up from photosynthesis, so respiration keeps getting stronger. Now and then there is an ice age, a meteorite or a volcanic eruption.
- **Niches and real selection.** Every sea offers a few ways to make a living — free glucose, sunlight, sulfide, iron, other cells — and each can feed only so many. Rival species get 100 mutation points a generation, like you, and keep only the change that lets more of their cells live where they are. So they follow the sea: grazers turn to sunlight or to hunting when glucose runs out, prey grows armour where hunters swim. A mutant that finds an unused living becomes a new species; one with no living left goes extinct. Their behaviour (boldness, wariness, restlessness) evolves too, and what you kill in the water comes off their population.
- **Bodies.** A multicellular species has cell types and a body plan. A cell with one job works up to 50% harder, and cells next to their own kind gain a little more. Every life starts as a single cell and grows the rest.
- **A body is made of separate cells.** Each cell has its own place and hit points. A spike hurts the cell it touches, a bite takes the cell under the mouth, a piece that is cut off from the rest is lost, and a starving body gives up cells one by one instead of dying at once. Missing cells grow back in the order of the plan. Whether a wound is deadly depends on what it took, so it matters where each cell sits.
- **Rivals become bodies too.** From about generation 8, once there is enough oxygen, a rival species can make the same leap: a recipe of cell types in one of four shapes (a mat, a clump, a chain, a mouth). The model scores every body as a whole body, counts populations in cells, and adds a sixth niche: the cells of other bodies. Once you are a body yourself, a mouth that lives on bodies turns up in your sea.
- **A Codex** with every organelle, membrane, compound, patch and mechanic, plus eight interactive lessons (entropy, natural selection, size and energy, endosymbiosis, photosynthesis, division of labour, the oxygen revolution) that unlock as you play.

## Video lessons

A Codex lesson can open with a short film. The first one, *A pocket of order* (3 min, with subtitles), sits at the top of "Entropy & Life". The films are not in this repository: the game looks for `video/lesson-NN.mp4`, `.jpg` (poster) and `.en.vtt` (subtitles) next to `index.html`, and leaves the player out when they are not there. The list of films is `LES_VIDEO` in `js/wiki.js`. Under the film is a link to the whole lesson (`lesson/1/` on the site): a longer film with real microscope footage that stops five times for something to try, a cell to keep alive, and questions. That page is not in this repository either.

## Run it

Static site, no build step, no dependencies. Any web server works:

```bash
python3 -m http.server 8765
# → http://localhost:8765
```

Or in Docker:

```bash
docker run -d --name oersoep -p 8888:80 -v "$PWD":/usr/share/nginx/html:ro nginx:alpine
```

**Controls:** WASD/arrows = swim · E/Enter = divide (when the bar is full) · hold Space = engulf · F = release toxin · M = sound · H = help. On touch screens a joystick appears under your finger.

**Links for class**

| Link | What it does |
|---|---|
| `index.html#start` | Straight into the water, no menu |
| `index.html#editor` | Straight into the editor |
| `index.html#sandbox` | Editor with every organelle unlocked |

Progress is saved per browser in localStorage ("Continue evolving" on the title screen). Saves from before the expansion still load: the sea starts fresh and you keep what you had built.

## Code map

Plain ES modules in `js/`. Comments are in Dutch.

| File | Role |
|---|---|
| `data.js` | All numbers: organelles, processes, membranes, patches, difficulty |
| `cell.js` | Cell and body model: stats, metabolism, growth, a body of separate cells (damage per cell, pieces breaking off, regrowth), drawing |
| `world.js` | The sea around the player: clouds, rival cells and bodies, collisions per cell, engulfing and biting, toxins, carcasses |
| `planeet.js` | The planet: glucose decline, oxygen rise, events |
| `autoevo.js` | Niches, populations, directed mutations, new species and extinction (after Thrive's auto-evo); body recipes and shapes for rivals |
| `voortgang.js` | Unlock conditions, endosymbiosis, the journey |
| `gids.js` | Tutorial tips that react to what happens |
| `editor.js` | Cell editor, cell types, body plan, patch map, report |
| `wiki.js` | Codex and lessons |
| `main.js` | Main loop, input, HUD, save |

Add `?debug` to the URL to get the game state on `window.__spel` and a fast-forward switch (`window.__turbo = 4`) for automated tests.

## Tests

Two scripts in `tools/` drive the game in a muted headless Chrome. They need Playwright (`npm i playwright`) and a local server:

```bash
node tools/serve.cjs                     # serves this folder on http://127.0.0.1:5480
node tools/checks.cjs                    # rule checks
node tools/playthrough.cjs scientist 4   # a bot plays the whole journey at 4× speed
```

- `checks.cjs` tests the rules a playthrough does not reliably hit: endosymbiosis, glucose and oxygen over 22 generations, the ice age, the rival model (niches follow the sea, grazers adapt when glucose runs out, extinction and new species, kills in the water, hunting and fleeing), migration, what happens at extinction per difficulty, saves from older versions, the sandbox link, that the editor's glucose prediction matches what the cell really burns, and the multicellular sea: a bite costs one cell and its share of the reserves, cut-off pieces fall away, hunger shrinks a body cell by cell, regrowth follows the plan, a mouth bites and then rests, the player bites back, rivals become bodies (not before generation 8) and stay, and the last journey steps.
- `playthrough.cjs` plays honestly: only unlocked organelles, everything paid for in mutation points, steering with the keyboard. Only the clock runs faster. On Scientist it reaches step 8 (a body of fifteen cells) in 8 generations and about 22 minutes of game time, and the end of the journey (step 11) in 12 generations and about 35 minutes, without dying; on Explorer in about 31 minutes. On Survivor the same greedy strategy starves when it builds a nucleus too early — that difficulty needs a food supply first.

## Where the model simplifies

The game is a teaching model, and it says so in its Codex. The main simplifications:

- Upkeep per hex is a stand-in for the surface-to-volume limit of real cells.
- Mutations look chosen because you make them in an editor; in reality mutation is undirected and selection does the choosing.
- Hydrogen sulfide is a background level per patch, not a cloud as in Thrive.
- Division cost grows more slowly than cell size, so a generation of a large cell stays playable.
- A body's cells each have their own place and hit points, but they share one metabolism and one store: energy is not moved from cell to cell.
- Rival bodies come from a recipe in one of four fixed shapes and arise in a single step. They do not starve in the water; whether their species finds enough food is settled by the population model.
- Populations are counted in cells, so a body species and a single-cell species can share one niche model.
- Geometry is 2D hexes; real cells and bodies are 3D.

## Origin & licence

The game rules and balance values — organelle costs in mutation points, the metabolic processes (for example respiration: 1 O₂ + 0.1 glucose → 70 ATP), membrane statistics, core constants and the thresholds for multicellular life — are taken from the Thrive source code:
`simulation_parameters/microbe_stage/*.json` and `simulation_parameters/Constants.cs` of
[github.com/Revolutionary-Games/Thrive](https://github.com/Revolutionary-Games/Thrive) (GPL-3.0). Several ideas follow Thrive's design too: organelle unlock conditions, glucose decline, endosymbiosis, tutorials tied to game moments, cell specialisation, the body plan editor, and auto-evo built on niches with selection pressures and directed mutations (`doc/auto_evo.md`).

Primordial Soup is an independent, simplified 2D game. No code and no assets were taken from Thrive: all graphics are procedural (canvas) and all audio is synthetic (WebAudio).

This program is free software: you can redistribute it and/or modify it under the terms of the **GNU General Public License, version 3**, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but without any warranty. See [LICENSE](LICENSE) for the full text.

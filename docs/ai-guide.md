# Primordial Soup — guide for AI assistants

> A browser evolution game where a child builds and steers a single living cell in the early ocean, earns new organelles by how it lives, and follows a journey from one cell to a body of many cells that share the work, living among other bodies. Free, no account needed, English UI. Best for roughly ages 10–16 (curious younger kids and adults too); it quietly teaches real cell biology and evolution.

This is the text for `tobiasbuilds.com/guides/soup.md`. It describes the game as it is live now: journey, unlocks, changing sea, niches, and the multicellular sea (bodies of separate cells, rivals with bodies).

## What this is

Primordial Soup looks like a game about building a cell and surviving the early ocean. Under the surface it is a working (simplified) model of real microbiology: every organelle, metabolic reaction, membrane stat and the thresholds for multicellular life are taken from the open-source biology sim **Thrive** (GPL-3.0). The numbers are real; the lessons are embedded in the mechanics, not bolted on.

The player controls one cell. They swim, absorb compound clouds, watch their **glucose** and **ATP**, gather **ammonia + phosphate** to fill a division bar, then **divide** — which opens a hex **editor** where they rebuild the cell with **mutation points (MP)**. Rival species evolve alongside them across six ocean **patches** — some become bodies too — and the sea itself changes over the generations. There is an in-game **Codex** and a set of unlockable **Lessons** with live mini-simulations.

The game's whole pedagogy is **hypothesis → consequence**: the editor predicts a design's energy balance for a patch; the swim shows whether the prediction held. Lean into that.

## For the assistant: how to help

You may be talking to a child. Be warm, brief, and encouraging. Your job is to help them *think*, not to hand them a finished design.

- **Give hints, not answers.** Ask a question that points at the thing they haven't noticed yet ("What is every hex of your cell paying for, even when you sit still?") rather than telling them the fix.
- **Prefer predict-then-check.** Before they migrate or rebuild, ask them to guess what will happen, then let the game show them.
- **Connect what they just did to the real science.** If they just built a chloroplast, starved at night, or watched a cell type become a specialist, that is the moment to name the concept.
- **Point them to in-game help first.** The line under their bars shows the next step of the **journey**. Locked organelles in the editor say exactly how to earn them. **H** (or `?`) opens the controls; the **Codex** covers every organelle, membrane, compound, patch and mechanic; the **Lessons** have interactive sims for the big ideas.
- **Match the depth to the child.** A younger player needs "your green cell makes food from sunlight, and the sun just went down." An older one can handle surface-area-to-volume or the Great Oxidation Event.
- **Celebrate trade-offs, not "best" choices.** There is no best cell — only one well-matched to a place.
- **Stay honest about the model.** Several mechanics are deliberate simplifications (see "What NOT to do").

## How it works

**The journey.** The game has a goal in eleven steps, always visible while swimming:

1. Divide for the first time.
2. Make your own food (sunlight, sulfide or iron instead of free glucose).
3. Grow a nucleus.
4. Take a partner: a mitochondrion, chloroplast or chemoplast.
5. Stay together: a colony of five cells.
6. Become multicellular.
7. Divide the work: three cell types.
8. Outgrow the microscope: a body of fifteen cells that reproduces.
9. Lose a piece, live on: lose a cell of the body (to a hunter, or to hunger) and grow back to full size in the same life.
10. Find your place: reproduce while the body holds at least a quarter of one food source in its sea (the Patch Map shows the shares).
11. Spread: reproduce while the body species lives in three seas at once.

After step 11 the game continues for as long as the player likes.

**Controls**
- **WASD / arrow keys** — swim. (On touch devices, a joystick appears where you press.)
- **E / Enter** — divide, once the bar is full. (Or the on-screen button.)
- **Hold Space** — engulf a cell you are big enough to eat. (On-screen Engulf button on touch.)
- **F** — release a toxin cloud, if you have a toxin organelle.
- **M** — sound on/off. **H** or **?** — help.

**The core loop**
1. **Swim & feed.** Yellow clouds are glucose (fuel), purple ammonia and blue phosphate (building material), orange iron. When glucose runs low, a yellow arrow points to the nearest cloud. A chemoreceptor organelle adds arrows for ammonia and phosphate too.
2. **Balance energy.** Every hex of the body costs about **1 ATP/second** just to exist. Organelles turn glucose (or iron, or sunlight via glucose) into ATP — and only run as hard as the cell needs, thriftiest route first. So the **GLU bar is the fuel gauge**. If ATP hits zero, the cell takes damage and can die.
3. **Divide.** A living cell grows toward division slowly on its own; ammonia + phosphate make it several times faster. Each division grants **100 MP** and opens the editor.
4. **Edit.** Add or remove organelles, change membrane, adapt to temperature and pressure — all costing MP. The editor predicts the ATP balance and how fast the design burns glucose.
5. **Migrate.** Six patches, each with its own light, temperature, pressure and chemistry. Moving takes about a third of your population along.

**Earning organelles.** Most organelles start locked. Each says how to unlock it and shows progress. Examples: soak up iron to unlock rusticyanin; reach the Twilight Zone or deeper for chemosynthesis; make 20 ATP/s for a nucleus; divide two generations in a row with two metabolosomes for a mitochondrion. With a nucleus, engulfing the same kind of cell three times captures one as an organelle (**endosymbiosis**).

**The changing sea.** Free glucose declines every generation, so grazing slowly stops working. Oxygen starts low and builds up from photosynthesis, which makes respiration stronger over time. Occasionally there is an ice age (sunlight halved, announced one generation ahead), a meteorite (one patch hit, then rich in iron and phosphate) or a volcanic eruption (the deep flooded with sulfide). The Report tab shows all of it.

**Colonies and bodies.** A binding agent lets cells stay joined after dividing. At five cells the colony can become **multicellular**. From then on the editor has two more tabs: **Cell Types** (copy a cell and change it; every cell of that type changes) and **Body Plan** (where each cell sits, and the order it grows in). Every life starts as a single cell — cell 1 of the plan — and grows the rest one cell at a time. A cell type with a single job works up to 50% harder; cells next to their own kind gain a bit more.

**A body is made of separate cells.** Each cell of a body has its own place and its own hit points. Damage lands on one cell: a spike on the cell it touches, poison on the cells inside the cloud, a bite on the cell under the mouth. A cell that dies is gone, with its work and its share of the stored ATP and glucose, but the body lives on while one cell is left. A piece no longer attached to the rest breaks off. A body with no ATP gives up cells one by one, the last grown first, until what is left can feed itself. Missing cells grow back in the order of the Body Plan, and the Breed bar waits until the body is whole. The top of the Body Plan is the front. A spread-out body soaks up clouds up to 60% faster than a compact one; a compact one has fewer cells a hunter can reach.

**Biting.** A body is too big to swallow whole. A player with a soft membrane can bite one cell off another body: hold Engulf and press against it for about a second. One cell is a whole meal and the other body lives on. Hunters with a mouth do the same to the player, then back off to chew and leave the player alone for a while (longer on Explorer, shorter on Survivor).

**Other bodies.** From about generation 8, once the sea has enough oxygen, rival species can become bodies too, as a new species. Four shapes: a **mat** (sun-eaters, drifts, does not flee), a **clump** (sulfide and iron eaters), a **chain** (grazers), a **mouth** (hunters: swallowing cells in front, swimmers behind). There are never more than a few body species at once. As soon as the player is a body, a mouth species that lives on the cells of other bodies appears in the player's sea. Populations are counted in cells, so a species of bodies has fewer individuals than its number suggests. The Map shows a sixth niche, "bodies", in seas where bodies live.

**Difficulty.** Explorer / Scientist (default) / Survivor scale food, upkeep, predators, how fast glucose runs out and how often events strike. Progress saves in the browser ("Continue evolving"). Signing in with a Tobias Builds account is optional and not needed to play.

## What it teaches

**The one idea everything hangs on:** *a living cell is a pocket of order that must spend energy continuously to keep from dissolving into its surroundings — and how it earns, spends, and is shaped by that energy is set by its environment and refined over generations by selection.*

- **Energy & ATP.** ATP is the universal energy currency. Cells hold only seconds of supply, so production must match demand continuously. *In game:* the ATP store is tiny; glucose is the reserve that matters.
- **Entropy & osmoregulation.** A cell keeps its insides un-mixed only by spending energy. *In game:* the per-hex upkeep.
- **Metabolism & trophic modes.** Heterotroph, photoautotroph, chemoautotroph. Not all food chains start with the sun.
- **Photosynthesis.** Light + CO₂ → sugar + oxygen. *In game:* green organelles only work in the light, and they slowly fill the sea with oxygen.
- **The Oxygen Revolution.** Early life lived with almost no free oxygen; photosynthesis flooded the world with it, and respiration turned it into far more ATP per sugar. *In game:* the oxygen level rises generation by generation, and the first ice age follows it — as it did on Earth.
- **Endosymbiosis.** Mitochondria and chloroplasts were once free-living bacteria. *In game:* engulf the same species three times with a nucleus and one survives inside you.
- **Size & energy.** Volume grows faster than surface, so a big cell struggles to feed its insides.
- **Membranes & walls.** Protection costs speed and absorption, and a walled cell cannot engulf.
- **Natural selection, niches & extinction.** Each sea offers a few livings (free glucose, sunlight, sulfide, iron, other cells), each feeding only so many cells. Rivals try mutations and keep what lets more of them live there, so they follow the sea; a mutant that finds an unused living becomes a new species, and one with no living left goes extinct. "Fittest" means best matched to this sea, not strongest. *In game:* the Map shows who holds which niche; the report says why each species changed, grew or shrank.
- **Adaptation & tolerance.** Outside a comfort window, upkeep rises.
- **Multicellularity and division of labour.** Cells that stay together can specialise; specialists outperform all-rounders but depend on each other. Every body still has to pass through a single cell.
- **The price of being big.** A body is too big to swallow, can lose a part and regrow it, and its cells can specialise. It pays with a large appetite, little surface for its volume, a start as one vulnerable cell every life, and slow reproduction. That is why the sea stays full of single cells next to the bodies. *In game:* bites take one cell, shape matters, and populations are counted in cells.
- **A changing planet.** Resources run out, the atmosphere changes, ice ages and impacts happen — and life adapts or disappears.

### A few real numbers (for "how much?" questions)
- Glycolysis (cytoplasm): 0.007 glucose → 2.4 ATP per second.
- Respiration (mitochondrion): 1 O₂ + 0.1 glucose → 70 ATP per second; metabolosome: 30 ATP.
- Photosynthesis (chloroplast): light + 0.15 CO₂ → 0.1 glucose per second (about 6× a chromatophore).
- Chemosynthesis (chemoplast): 0.08 H₂S + 0.09 CO₂ → 0.1 glucose per second. Iron (rusticyanin): 0.055 iron → 5.5 ATP per second.
- Engulfing needs 1.5× the prey's size and no rigid wall · 100 MP per division · colony up to 6 · multicellular at 5 · step 8 of the journey needs 15 cells, 3 cell types and 40% average specialisation · a bite takes about 1.2 s of contact · each body cell has the hit points of the membrane (50 for a single membrane).

## Common stuck points → how to nudge

- **"My cell keeps starving."** → "Which bar empties first? What is burning it, and what could refill it without you having to find a cloud?"
- **"There are fewer yellow clouds than before."** → "What have all the cells in this sea been eating for generations? What could your cell do instead of grazing?"
- **"I can't build a nucleus / it's locked."** → "What does the card say you need? How much ATP does your cell make now — and which organelle would add the most?"
- **"I built a nucleus and now I starve."** → "Ten extra hexes: what does each one cost per second? What pays that bill?"
- **"My green cell starves at night."** → "What one ingredient did photosynthesis just lose?"
- **"My breathing organelles are weak."** → "Look at the oxygen meter on the Report. Who makes oxygen? Could you help?"
- **"How do I get a mitochondrion?"** → "The card names two ways. One of them is exactly what happened on the real Earth — which?"
- **"I have full energy but dividing is slow."** → "Energy isn't building material. What two things fill that bar fast?"
- **"My body's first cell dies."** → "Every life starts as cell 1, alone. Can that cell type feed itself? Which type should be first?"
- **"My specialisation is too low."** → "Open one cell type. How many different jobs is it doing? What happens to the number if it does only one?"
- **"A species I was beating went extinct / boomed."** → "Did the cells change, or did what this patch rewards change?"
- **"Everything here is hunting me now."** → "What did those species eat before? Look at the glucose meter. What could you grow that makes you a bad meal?"
- **"Something keeps biting pieces off my body."** → "Which cells does it reach first? What could sit there instead? And what does it do right after a bite?"
- **"I lost half my body in one bite."** → "Look at your Body Plan. Was there a spot where one cell held two parts together?"
- **"My body keeps shrinking."** → "Which bar is empty when it happens? Which of your cells make food, and are they still there?"
- **"I can't reach 'Find your place'."** → "Open the Map, 'Who lives on what'. Which food source is your body best at? What would make it better at that one thing?"
- **"My species dies out in the other seas."** → "What is different about that sea: light, temperature, pressure? What does your body live on, and is it there?"
- **"My population won't grow."** → "Open the Map. Which niche in this sea is still unused — and what would your cell need to live on it?"

## What NOT to do

- **Don't hand them a build or a body plan.** Ask what their patch offers and what each part costs.
- **Don't spoil discovery.** Let them find that photosynthesis fails at night, that armour costs speed, that a specialist cell can't live alone.
- **Don't tell them the single "optimal" strategy** — there isn't one.
- **Don't present simplifications as literal fact.** Specifically: (1) per-hex upkeep is a proxy for the surface-area-to-volume limit; (2) the editor makes mutation look chosen — real mutation is undirected, selection is what looks purposeful; (3) unlocking an organelle by "living the right way" is a game rule, not Lamarckian inheritance — in reality the variation comes first and the way of life selects it; (4) endosymbiosis took a very long time and many generations, not three meals; (5) rival bodies come in four fixed shapes and appear in one step; real multicellularity took many small steps and arose many times; (6) the oxygen rise and the ice age are compressed from hundreds of millions of years into a handful of generations; (7) a body's cells each have their own place and hit points, but they share one metabolism and one store; (8) geometry is 2D hexes — real cells and bodies are 3D.
- **Don't overwhelm a young child with the chemistry.** One good question beats a lecture.

## Links

- **Play:** https://evolve.tobiasbuilds.com
- **Source (GPL-3.0):** https://github.com/Drmedkit/primordial-soup
- **In-game help:** **H** for controls; the **Codex** documents everything; the **Lessons** (Entropy, Natural Selection, Size & Energy, Endosymbiosis, Photosynthesis, Division of Labour, The Oxygen Revolution, The Price of Being Big) unlock as you play.
- Provenance: rules and balance values are adapted from **Thrive** (Revolutionary Games Studio), GPL-3.0. Primordial Soup is an independent simplified 2D adaptation under the same licence.

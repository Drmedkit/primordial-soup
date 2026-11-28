# Primordial Soup

A browser evolution game for the classroom, inspired by (and balanced with the real data of) **Thrive** by Revolutionary Games Studio.

You control a single cell in the early ocean: collect glucose for energy (ATP), keep your energy balance in check, and gather ammonia and phosphate to divide — rebuilding your cell in the editor with every division. Rival species evolve alongside you through a simplified auto-evo population model.

## Play

Static site, no build step, no dependencies. Any web server works:

```bash
cd ~/oersoep
python3 -m http.server 8765
# → http://localhost:8765
```

Or in Docker (for the Pi):

```bash
docker run -d --name oersoep -p 8888:80 -v ~/oersoep:/usr/share/nginx/html:ro nginx:alpine
```

**Controls:** WASD/arrows = swim · E/Enter = divide (when the bar is full) · M = sound · H = help

**Quick-start links for class:** `index.html#start` (straight into the water, no menu) · `index.html#editor` (straight into the editor).

Progress is saved per browser in localStorage ("Continue evolving" on the title screen).

## Pedagogical core

- **Energy balance**: every organelle costs 1 ATP/s upkeep per hex (osmoregulation); swimming costs extra. The editor predicts the balance per patch — hypothesis up front, result in the game.
- **Trade-offs**: membranes (speed vs. armour), flagella (speed vs. 6 ATP/s), a big cell (more production vs. more upkeep and a more expensive division).
- **Niches**: six patches each with their own energy sources — photosynthesis at the surface, sulfide and iron metabolism at the volcanic vent.
- **Selection**: the generation report shows which species grow, shrink, migrate and mutate.

## Origin & license

The game rules and balance values — organelle costs in mutation points, all metabolic processes (e.g. respiration: 1 O₂ + 0.1 glucose → 70 ATP), membrane statistics and core constants — are taken directly from the Thrive source code:
`simulation_parameters/microbe_stage/*.json` and `Constants.cs` of
[github.com/Revolutionary-Games/Thrive](https://github.com/Revolutionary-Games/Thrive) (GPL-3.0).

This adaptation is an independent, simplified 2D game and is shared under the same terms (GPL-3.0). All graphics are procedural (canvas), all audio is synthetic (WebAudio) — no assets were taken from Thrive.

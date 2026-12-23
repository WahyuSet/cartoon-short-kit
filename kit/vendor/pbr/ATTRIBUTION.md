# PBR Starter Pack Attribution

All textures in `kit/vendor/pbr/` are sourced from [Poly Haven](https://polyhaven.com/textures) and released under the **CC0 1.0 Universal (Public Domain)** license — free for commercial and non-commercial use without attribution requirements.

These packs are served **zero-copy** by `render.mjs` on `/pbr/*` (never duplicated into individual short folders). Project-specific extra packs can be downloaded into `<project>/web/pbr/` using `fetch_pbr.py`.

## Included 1K Starter Packs (14 packs, 42 JPGs, ~21.86 MB total)

### City, Bright, Modern & Architectural
| Local Pack | Poly Haven Slug | Approx. Size | Primary Uses |
|---|---|---|---|
| `wood_white` | `white_planks_clean` | 1.35 MB | Bright city shops, white painted panels, fences, modern interiors, pastel tinting |
| `wood_light` | `hinoki_planks` | 1.09 MB | Natural pale wood floors, cafes, ship decks, clean furniture, warm tinting |
| `plaster` | `white_plaster_02` | 1.41 MB | City/townhouse walls, offices, indoor rooms (neutral grey-white, tints cleanly to any colour) |
| `concrete` | `concrete_floor_02` | 1.23 MB | Sidewalks, plazas, modern facades, bunkers, parking decks |
| `asphalt` | `asphalt_01` | 2.21 MB | Modern city streets, highways, urban alleys |
| `marble` | `marble_01` | 0.48 MB | Luxury floors, banks, museums, palaces, Roman/Greek temples |
| `roof` | `clay_roof_tiles_02` | 2.13 MB | Terracotta barrel roof tiles for cottages, villages, historical roofs |
| `metal_clean` | `metal_plate` | 2.13 MB | Clean steel panels, modern machinery, vehicles, trims |

### Rustic, Historical & Nature
| Local Pack | Poly Haven Slug | Approx. Size | Primary Uses |
|---|---|---|---|
| `brick` | `red_brick` | 1.90 MB | Historical red brick walls, castles, industrial alleys |
| `cobble` | `cobblestone_floor_01` | 1.50 MB | Historical European stone streets, courtyards, village squares |
| `dirt` | `brown_mud_dry` | 2.72 MB | Dirt trails, caves, excavation pits, rural earth |
| `metal` | `rusty_metal_02` | 1.05 MB | Weathered iron, old ships, rusting girders, ruins |
| `rock` | `rock_face` | 2.00 MB | Cliffs, canyons, cave walls, boulders |
| `wood` | `weathered_brown_planks` | 0.65 MB | Rustic dark timber cabins, mines, old crates, piers, bridges |

## Fetching Additional Packs On Demand

Use the built-in Python stdlib CLI (zero extra pip packages required):

```bash
python fetch_pbr.py --list
python fetch_pbr.py grass                  # uses built-in verified Poly Haven preset
python fetch_pbr.py <name> <slug> [--out web/pbr] [--res 1k]
```

Keep `kit/vendor/pbr/` at or below **30 MB** (1K JPGs only).

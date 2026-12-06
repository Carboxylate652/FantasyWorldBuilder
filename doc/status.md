# Status: what is implemented and what is not

Measured against the roadmap in the proposal (`Fantasy World Maker — Proposal.md`). Last updated after 0.4.0 (climate model 18 on `master-3sczxa`).

## Roadmap milestones

| Milestone | State | Notes |
| --- | --- | --- |
| **M0 Foundations** | Done | Sphere grid, globe and flat viewer (texture-driven WebGL2, level 8 without vertex buffers), project file, headless CLI with `validate`/`overrides`/`edit`/`sweep`, override layers with bundles and an unapplied-edit report, update checks. `worldgen check` passes determinism and save/load identity |
| **M1 Sketch and tectonics** | Done | Sketch and scatter brushes, plates, boundary relief, hotspots, pins and arrows |
| **M2 Climate, hydrology, biomes** | Implemented | The acceptance check ("Earth's real elevation in, Köppen map broadly matches") is the Earth check (`core/examples/earth_check.rs`; the heightmap is built, not shipped, see `development.md`): on NOAA ETOPO terrain 78% of 133 places in the right Köppen group; land shares A 14 / B 27 / C 20 / D 24 / E 15 against Earth's 19 / 30 / 14 / 24 / 13 |
| **M3 States, provinces, export/import** | Implemented | Habitability and barriers, states/regions/continents, provinces with wasteland, lakes and sea zones, the neutral CK3/Vic3-style package, re-import with validation (round trip tested) |
| **M4 Culture simulation** | Implemented, one item open | Cultures, groups, family tree, names, springs, site pins, resources and trade goods, era-gated caravan/mining/irrigation towns; 5,000 bands × 400 generations in ~10 s; desert towns on seeds 1–3. Open: saving the band state so Stage 4 continues the same agents |
| **M5 Nations and history** | Done | Formation, expansion, war, colonies, exclaves, breakups, assimilation, per-nation technology, institutions (chosen or random birthplaces, spread over land, roads, railways, ports and airports) gating eras to the air age, reforms, treasuries, roads, railway lines with junctions, ports, airports, fertilizer, tags, feudal empires, cities rising and falling, city pins, time steps shortening toward the present; step-by-step runs with directives and the AI guide; exact replay (tested). "Re-running Stage 4 never changes a locked culture" holds (tested: a locked culture's share of every province is unchanged by history) |
| **M6 World editor and polish** | Started | Map editor (merge provinces/states, province → state, grow, rename, goods paint), fertility, founding-band and attraction paint, stage buttons, undo/redo, and the culture editor (merge, paint, split by line, loop or contacts, re-parent, rename, new name, lock, family tree). See below for what is missing |

## Not implemented

### World editor (proposal § World editor)
- **Provinces:** split by a line; mark as wasteland / lake / sea zone.
- **States and regions:** split, regroup states into regions and continents, recolour.
- **Cultures:** split by picking provinces (paint into the culture instead, or split by a loop); merge as siblings under one group (a merge joins one culture into another).
- **Nations:** paint ownership, merge, release a nation, recolour, lock. (Founding, unions, treaties, renames, capital moves, feudal empires and tags exist as directives in a live run.)
- **Railways:** add/move/delete stations, draw/reroute/delete lines, set opening years, lock lines. (A `railway` directive builds a line in a live run.) Roads and airports have no editor either (directives only).
- **Continue sim** from an edited state, and an inspector panel for the hovered province.

### Simulation
- Stage 3 band state is not carried into Stage 4; nations work on province populations and culture shares.
- **Religions** (suggested addition) are not modelled.
- **Resources and trade goods barely affect Stage 4** — coal, iron and oil only favour institutions' birthplaces; the economy uses people, integration, technology and port trade, and there are no trade routes between nations.
- **Diplomacy** is minimal: no alliances, personal unions or trade agreements (feudal vassals exist only inside feudal empires); wars are per-province attempts weighted by strength. There are no explicit world wars, revolutions or decolonisation, although the default start date is 1949.
- **Institutions are one per era** (no printing press, enlightenment or other institutions without an era), are born as soon as their earliest year comes (no random delay), and spread by contact only (no events).
- **Isolated landmasses can stay before gunpowder until 1949.** Institutions cross the sea only by coastal sailing (shores within 900 km) and between ports, and only nations in the ocean-shipping era open ports, so a landmass beyond 900 km of every shore where an idea has arrived gets it only through colonies (which take only much weaker nations). An idea can also be born on such a landmass and never leave it; this is repaired only when the next institution finds no birthplace for 30 years. With the model 17 climate, seeds 5 and 11 at grid level 5 ended with 90 and 108 nations before gunpowder (the largest among them): on seed 11 all six institutions were born on an eight-province island and the world had no port.
- Technology is a single number per nation (no separate military, industrial or agricultural tracks). Government type is only by size (city-state, kingdom, empire).
- Transport is per province: a road, station or port "in a province" is not a place inside it; ports have no levels or capacity, there are no canals, tunnels, trams or metro.
- **Feudal empires** are made only by directive, and their titles below dukes (counties, baronies) are names only; vassals cannot change liege, rebel or be inherited.
- No migration between nations (refugees, colonists of other cultures).
- A time-stepped plate-drift mode (supercontinent break-up) is not implemented; the tectonic model is static.

### Export
- Game-specific writers (CK3 `default.map`, Victoria 3 `state_regions`, history files with owners) are not written; only the neutral profile exists.
- `adjacencies.csv` lists sea crossings only; other borders are in `province_adjacency.csv`.
- No GeoJSON/Azgaar-style export of province polygons (rivers have GeoJSON).

## Known limitations

- **Climate** is plausible, not exact. On NOAA ETOPO terrain: January off by 3.1 °C and July by 3.1 °C on average, annual rain by a typical factor of 1.7. Delhi, the Chaco and the Horn of Africa are wrong (winds are turned along ranges but do not converge, so there are no real low-level jets; the Chaco core gets about a sixth of its rain), Central Asia gets about two thirds of its rain, tropical highlands such as Mexico City are too wet, Arabian summers too cool; most humid subtropical places still come out with dry winters (Wuhan, Sydney, Brisbane, Dallas); New York and Tashkent winters too cold, Seoul and Kazakh winters too mild, southern summer coasts such as Melbourne too warm.
- **Plates** move randomly unless pinned with arrows, so some seeds have few collision ranges.
- **Grid level 7** gives fertile provinces only a few cells; use level 8 (default) or 9 for province maps.
- **Export** takes about 28 s and ~800 MB peak at 8192 × 4096 with the province clean-up; a handful of island provinces stay in several pieces (cut by a channel in the heightmap).
- **Stage 4 takes ~5 s** on the default world (about 1,000 steps with the finer steps after 1400 and 1800, and institutions spreading); one step in a live run is a few milliseconds.
- **Stage 4 economy and technology constants are judgement calls** (see [nations.md](nations.md#tuning-notes)), tuned on one world (seed 3, level 6); other worlds may need different *Tax share*, cost or technology settings.
- **Changing the Stage 4 model changes histories:** the same seed gives a different history after this update.

## Not verified

- The AI guide has only been tested against a mock provider; live calls to the Claude API, the Vercel AI Gateway, OpenAI, OpenRouter or local servers were not exercised in automated tests.
- Releases are Windows-only and not code-signed; macOS and Linux builds from source are not part of CI beyond compiling on Ubuntu.
- UI flows are checked by hand and with ad-hoc Playwright scripts, not by tests in CI.

## Releases

The Stage 4 work (`6a48fc2`, `47d346d`, `a63f795`) and this documentation were merged into `main` by PR #6 and released as 0.2.0-beta.1; 0.2.0-beta.2 added core performance and persistence work. 0.3.0-beta.1 (PR #9) added institutions, ports, tags, feudal empires, the month clock with its step schedule, the transport display and old mountains; 0.3.0-beta.2 added info tags for the status line and a compact, foldable legend; 0.3.0-beta.3 added nations at the start and nation seeds; 0.3.0-beta.4 made fresh results win over stale ones and added clearing of stale or later results (all three merged into `main` by PR #12). 0.3.0 is the same code as 0.3.0-beta.4, released as the first non-beta 0.3 version. 0.3.1 (PR #14) added Foehn warming, mountains blocking sea air, and orographic rain and snow carried as cloud water and placed on windward slopes at full map detail. 0.4.0 (PRs #15, #19 and #20) added the culture editor and locks, rivers along cell edges, continents grown from a drawing, latitude lines, a climate reworked against Earth's real terrain (see `climate-sanity-check.md`), and the audit hardening of the updater, server and app.

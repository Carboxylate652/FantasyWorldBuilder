# Changelog

## Unreleased

**New interface**

- **Less at once:** the three rows of controls are one header. The steps sit in four stage tabs, long lists of settings are grouped (the 46 of Nations in six groups), and map controls are next to the map.
- **Settings:** a changed setting is marked and can be reset to its default, explanations open in place, and sliders no longer lose your grip while you drag.
- **Search** (`Ctrl+K`) finds settings, map layers, steps, tools, states and nations.
- **Place details:** click the map to pin everything known about a place. They and the status line follow a live run (the status line kept old values before).
- **Step by step** moved from over the map into the side panel, and *Pick* fills in provinces, states, nations and cultures from a click on the map.
- **Tools** have icons and show their shortcuts; panels over the map no longer cover each other. Progress shows over the map.
- **Dialogs** of the app's own replace the browser's prompts, and *Open* asks before it discards unsaved changes.
- **Light theme** (Settings: dark, light or as the system), keyboard shortcuts for the view, layers and side panel, and a list of them under `?`.

**Climate**

- **Winds along high ranges:** in the tropics and subtropics, low-level wind no longer comes down from a high range upwind; it turns to run along the range toward lower pressure (the low-level jet east of the Andes) under *Mountain blocking*. The western Amazon foothills get about twice the rain they had (Porto Velho 1830 → 2264 mm, real 2200), and Santa Cruz in Bolivia 118 → 408 mm (real 1300).
- **Winter continentality reworked:** a cold dome grows as winter air crosses a continent from the open ocean (the Siberian and Canadian highs), carried by the wind onto east coasts, with a shallow inversion only in deep polar interiors. It replaces a cooling term that also warmed mid-latitude oceans and west coasts. Only broad, high ranges (the Rockies, the rim of Tibet) keep ocean air from moderating the winter; Europe's lower ranges do not. On Earth's terrain the January error falls from 4.3 to 2.9 °C (Harbin, Vladivostok, Ulaanbaatar, Astana, Chicago and Montreal much closer; Moscow -16 → -9 °C, real -6.5). Polar land with a deeply frozen year now carries an ice sheet (coastal Antarctica; on some generated worlds the cold rim of a polar continent becomes ice cap).
- **Cooler continental summers:** up to about a fifth of the winter cold dome stays in summer, from about 30° poleward (snowmelt, wet soil and summer cloud), and over sun-heated summer land the wind carries air's temperature 700 km instead of 950. Winnipeg's July 27.3 → 20.5 °C (real 19.5), Ulaanbaatar 22.7 → 19.1 (18.0), Chicago 26.4 → 24.6 (24.0); Phoenix and Lisbon are warmer again in summer. Winters do not change.
- **Drier interiors get their rain back:** frozen ground no longer loses the rain recycled into it, and snow held over winter comes back in the thawed months, so continental interiors keep their moisture (Omsk 257 → 458 mm, real 390; Moscow 454 → 740, real 690; Winnipeg 269 → 451, real 503). Mountains add less rain (Mexico City 2638 → 1989 mm, real 834), and trade winds that meet a high range turn poleward along it, which brings some rain back to the Chaco (Asunción 77 → 180 mm, real 1100–1400).
- **Winter rain on humid subtropical coasts:** in winter, fronts break through the poleward side of the subtropical belt of sinking air, except over high ground, whose cold air keeps its own dry winter. Houston, Atlanta and São Paulo get their winter rain and come out humid subtropical (Cfa) instead of dry-winter (Cwa). High places such as Kabul and Lhasa are left out. Asunción, Sydney, Brisbane and Wuhan are still too dry in winter.
- **Winter wind in the Chaco:** wind turned along a high range no longer follows a pressure difference too weak to drive a flow (as in the middle of the winter high over South America); it runs the way the belt wind leads. Asunción's June and July wind now comes from the north instead of the south, and its July is 1.5 °C warmer (11.0 → 12.5 °C, real 18). The southern subtropics are still 4–6 °C too cold in winter.
- **Layered rain and snow** start at 40% relative humidity and reach full rate at 90% (was 55–100%).
- On Earth's terrain at the default levels: places in the right Köppen group 70% → 78%, exact class 37% → 46%; January error 4.3 → 3.1 °C, July 3.1 °C as before; rain off by a typical factor of 1.9 → 1.7. Southern summer coasts such as Melbourne and Adelaide are too warm. Still wrong: the Chaco core (Asunción about 190 mm) and Central Asia (about two thirds of its real rain); tropical highlands such as Mexico City and the coast of Angola are too wet; New York is too cold and Seoul too warm in winter. See `doc/climate-sanity-check.md`, sections 8 to 15.
- Climate and everything after it change for the same seed.

## 0.4.0

Hardening (from the audit pass merged with the climate refinements).

- **Safer updates and server:** downloads only from this project's GitHub releases, with size and SHA-256 checks and a byte cap; release pages are validated before opening. The local CLI server, the AI guide and the desktop shell were hardened, and CLI flags no longer swallow the argument after them.
- **Fixes:** simulation, validation and export bugs in the core; state races and layer bugs in the app; faster WebGL rendering. CI now runs clippy with warnings as errors, the CLI tests and a smoke test.

A more realistic climate, tuned on Earth's real terrain.

- **Earth check:** the climate step now has a yardstick. `core/examples/earth_check.rs` runs it on Earth's terrain and scores the result against climate normals of 133 places, observed zonal means and Earth's Köppen shares (`doc/development.md`, *Tuning the climate*; the heightmap is built from public NASA images, not shipped). Against 0.3.1 on Earth: January error 5.4 → 3.9 °C, July 6.3 → 2.9 °C, annual rain off by a typical factor of 2.8 → 2.1, places in the right Köppen group 47% → 63%, and land shares from A 11 / B 46 / C 13 / D 7 / E 24 to A 19 / B 26 / C 22 / D 20 / E 12 (Earth: about 19 / 30 / 14 / 24 / 13).
- **Temperature:** warmer, more even tropics and a steeper drop across the mid-latitudes. The sea freezes (pack ice makes winters continental), while ice sheets last only on land whose summer stays below freezing, so a polar continent grows an ice cap that builds its own height, and a polar ocean does not. Broad plateaus are warmer than lone peaks of the same height (*Plateau lapse rate*), high-latitude interiors are colder over the year (*Continental cooling*), deserts have hotter summers and colder winters (*Dry-ground heat ×*), and maritime air is followed for each half of the year, so a coast with offshore winter wind has a cold winter and a mild summer.
- **Monsoons:** the tropical rain belt follows the heat in each longitude sector: far poleward over hot summer land, near the equator over open ocean (*Monsoon ×*). Trade winds that cross the equator to reach it turn into wet westerlies and bring a summer rainy season. Westerlies shift with the seasons, and cold winter highs are weaker.
- **Rain:** far fewer deserts. Humidity is carried along the wind as flows between cells, which conserves water and removes the grid pattern from the rain. Land returns a share of its rain to the air, so rain reaches deep into wet continents but deserts stay dry. Rain comes from relative humidity (showers in warm rising air, steady rain from saturated air), storms in the westerlies spread moisture widely, and the subtropical highs keep west coasts dry and leave east coasts wetter.
- **Orographic rain** is gentler: a windward slope now gets about 1.3× the rain of flat ground (1.5–1.9× in 0.3.1) and about 1.5× the rain of the lee slope. Raise *Orographic rain ×* for stronger contrasts.
- Four new settings in the Climate card: *Plateau lapse rate*, *Continental cooling*, *Dry-ground heat ×*, *Monsoon ×*.
- The climate step takes about 5 s at climate level 7 (about 35 s at level 8; Hydrology solves it once more for lakes). Climate and everything after it change for the same seed.
- **Refined against NOAA ETOPO 2022 terrain** (real land and sea floor):
  - **Ocean currents from the wind and the basins:** cold water only where the wind drives surface water off an open coast (upwelling: Peru, Benguela, California, the Canaries, and monsoon coasts in season), warm currents along the west side of each basin and across the subpolar ocean, a cold current down subpolar west coasts. Monsoon seas are no longer cold: Mumbai, Hanoi and the Bay of Bengal get their monsoon rain back, and the North Atlantic is mild again.
  - **Seasons:** land and sea lag the sun by about a month and two months; deep high-latitude interiors form winter inversions (Yakutsk in January is now about right); sea ice is set month by month.
  - **Subtropics:** oceanic highs make west coasts dry and east coasts wet; air sinking over cold upwelled water dries coastal deserts; continental air beyond a monsoon trough sinks; deserts have hotter summers and colder winters.
  - **Moisture:** vapour and cloud are carried as mixing ratios; large-scale convergence comes from the winds before mountain blocking (no speckle on hill slopes).
  - **Mediterranean and Arabia:** seas joined to the ocean only through narrow straits (the Mediterranean, Black Sea, Red Sea, Persian Gulf, Baltic, Caspian, Hudson Bay) moisten the air much less; land showers are a warm-season process (no winter convection in a mild 16 °C winter); cloud under a subsidence inversion hardly rains; air beyond a monsoon trough sinks and forms no cloud, unless moist monsoon air streams on poleward (the Meiyu front). Evaporation demand climbs steeply in heat, so a hot month with a little rain is still dry ground. Rome 1417 → 958 mm, Athens 1094 → 709, Algiers 839 → 588, Riyadh 351 → 142 (its July error −12 → −8 °C).
  - **Culture locks:** a locked province that nobody lives in after a re-run still belongs to the locked culture.
  - **Same climate at every grid level:** moisture used to reach inland a fixed number of *cells*, so the *Solve on grid level* setting changed the climate itself (Moscow 883, 466 or 246 mm at levels 6, 7 or 8). Rain, evaporation, cloud, storms and eddies now run per kilometre travelled, and the pressure is smoothed at the same scale on every level: Moscow 576, 504 or 378 mm, rain bias ×1.02, ×1.01 or ×1.03. Interiors get somewhat more rain at the default level (Astana 118 → 157 mm, Novosibirsk 132 → 167, Berlin 349 → 416, Córdoba 559 → 622), and tropical highlands somewhat more too (Mexico City 1319 → 1852). *Moisture passes* now counts passes at 85 km cells (default 60).
  - Earth check on ETOPO at level 7: Köppen group 70% of 133 places (exact class 37%), annual rain off by a typical factor of 1.9 (bias ×1.02), January error 4.3 °C and July 3.1 °C, land shares A 15 / B 32 / C 21 / D 19 / E 13. `doc/climate-sanity-check.md` records the diagnosis and the per-station results.
- Still off on Earth: Delhi and the Ganges plain, the Chaco and the Horn of Africa (the model has no low-level jets along the Andes or East Africa), Central Asia (half its real rain), tropical highlands (too wet), Riyadh's summer (8 °C too cool) and the Sahel's rainy season, and the interiors of North America and Kazakhstan in winter (too mild: the westerlies that keep Europe mild reach them too).

- **Latitude lines:** the globe and the flat map mark the equator (solid) and 30° and 60° north and south (dashed) for reference, under rivers, borders and the other overlays. The *Latitudes* toggle in the overlay row turns them off (remembered).

Continents from your drawing, in one step.

- **Start from: My drawing (procedural)** in the Continent sketch card, beside *Generated continents* (from the seed) and *Empty ocean* (exact paint). Land and sea strokes become a rough layout that the continent generator follows: the drawn coasts are softened by distance, seeded noise adds peninsulas, gulfs, bays and offshore islands, and each drawn landmass keeps its drawn area. No more trying seed after seed for continents in the right places: draw them, and another seed gives other coasts on the same layout.
- **Freedom from the drawing (km)** (default 500) sets how far coasts may stray from the drawn ones; 0 gives the drawing exactly, as on an empty ocean. *Coast roughness* and *Coast feature size* shape the small bays and islets, as on generated continents.
- The sketch layer outlines your drawing in yellow over the result, and the outline follows the brush while you paint; the card shows how much of the drawn land became land (about 75–85% at the default freedom).
- `set_sketch_base` (`generated`, `drawing` or `ocean`) in the API, `worldgen sketch-base <dir> generated|drawing|ocean [--freedom KM] [--run]` on the command line. Other worlds keep their results: the new setting only enters the cache key of worlds that start from a drawing.

Rivers run between cells, like Civilization V's.

- **Rivers along cell edges:** water still flows from cell to cell, but each river's line now runs along the boundaries between cells, from corner to corner. A river is the line between the two cells on its banks, both of which count as riverside (water, floodplains, harbours).
- **Rivers as borders:** a border river's crossing cost sits on the edge it runs along, so where a state or province border follows a river, it is the river itself, no longer a line beside it that switches banks from cell to cell. Border rivers divide provinces and states at least as often as before (on seeds 1 and 5: 76–78% of their length divides provinces, 49–63% states). Province borders along a river are typed `river` from the river edges themselves.
- **Barriers layer:** border and backbone rivers are drawn on their edges; *Remove barrier* turns off the border role of the rivers along the erased cells.
- **Export:** `rivers.png` and `rivers.geojson` follow the cell edges, and `provinces.png` borders are not warped next to rivers, so borders along rivers line up with the river pixels.
- Hydrology, habitability, states and provinces change for the same seed; projects store four more per-corner river fields (about 17 MB at grid level 8).

Culture editor and locks (M6).

- **Edit cultures by hand** (Cultures card and *Edit map*): *Merge cultures* (drag one onto the culture that absorbs it), *Paint culture* (provinces under the brush join the culture where the stroke starts), *Split by line* (the smaller side of a line across a culture becomes a daughter; a loop makes the part inside a daughter), *Split by contacts* (into 2–5 daughters along the lines where its people are least in touch), *Re-parent* (drag a culture onto its new, older parent), *Rename culture* and *New name* (from its own language).
- **Locks:** *Lock / unlock* records a culture's provinces and name. Whenever Stage 3 re-runs, even with other settings, the culture keeps exactly those provinces and its name; other edits leave it alone; and Stage 4 history never changes it (no assimilation into or out of it, no settlers replacing or spreading it). This closes the last open check of milestone M5.
- Edits pick cultures by place, since culture ids change on every run, and apply at the end of the run, so groups, names and tables follow. Edits that no longer apply are listed in the Overrides panel and by `worldgen overrides`; `worldgen edit` takes the new tools too.
- **Family tree** in the Cultures card: every living culture under its ancestors, ended ones greyed; 🔒 marks locked cultures, and events made by edits say so.
- Province names are now drawn one province at a time, so an edit only renames the provinces it changes; names differ from before for the same seed.

## 0.3.1

Mountains now shape temperature as well as rain.

- **Foehn:** air that rains out climbing a range comes down the far side warmer. The lee of high, wet ranges is up to about 4 °C warmer in a month (most in the wet season), fading over a few hundred km; windward slopes and crests are unchanged, and so is rain. New *Foehn warming* layer, `foehn` field and *Foehn ×* setting (0–3, default 1); the status line shows the warming.
- **Mountains block sea air:** mild maritime air stays on the windward side of a range, so the land behind it has hotter summers and colder winters (larger annual range) than the coast before it; windward slopes and summits stay maritime. *Mountains block sea air* setting (0–3, default 1: half the maritime influence lost per 2 km of descent).
- **More rain and snow on windward mountains:** wet air forced up a slope now turns vapour into cloud that rains out over the whole windward slope and crest instead of a thin line at the foot, and sinking air on the far side dries what is left. Rain is also placed on slopes facing the wind at full map detail, not just on the coarser climate grid. Windward mountains get about 1.5–1.9× the rain they would without orographic rain (1.3× before), lee slopes stay dry, and no month exceeds ~2,500 mm (the wettest places reached 18,000–27,000 mm a year before, about 15,000 now). *Orographic rain ×* scales it.
- Climates, and everything after them, change slightly for the same seed.

## 0.3.0

The 0.3.0 line out of beta: everything from 0.3.0-beta.1 to 0.3.0-beta.4, with no changes since 0.3.0-beta.4. For those updating from 0.2.0-beta.2:

- **Stage 4 history:** EU4-style institutions that open each era and spread over roads, railways, ports and airports; ports; tags on the world, nations and states; feudal empires; nations that already exist in the first year, with nation seeds to place them.
- **Finer time:** the Stage 4 clock counts whole months, with steps of 24, 12 and 6 months as the present nears (adjustable).
- **Stage 1 relief:** old, worn mountain clusters from noise, with brushes to add or flatten them.
- **Maps and editing:** a transport map with railway stripes and icons; info tags that choose what the status line shows; a two-column, foldable legend; fresh results no longer hidden by stale ones, and *Clear stale* / *Clear from here* to drop old results.

See the beta entries below for details.

## 0.3.0-beta.4

Edits to early steps show at once: stale results no longer hide fresh ones, and old results can be cleared.

- **Old results no longer hide new ones:** after changing the sketch, plates or seed and re-running only the early steps, the map showed the old eroded elevation (and lakes, rivers) of the stale Hydrology step, so edits seemed to have no effect. Map layers and the status line now read from the newest step that is up to date.
- **Clearing results:** *Clear stale (N)* in the top bar removes every result whose inputs changed; *Clear from here* in a step card removes that step's result and every later one. Edits and parameters stay; the next run rebuilds them. API: `clear_results`.

## 0.3.0-beta.3

Nations that already exist in the first year, and nation seeds to choose them.

- **Nations at the start:** some polities already exist in the first year. Place **nation seeds** (Nations card, *Nation seed*, X) with a name and a size in provinces to choose where they are; *Nations at the start* (12) more are placed by chance in the most populous provinces, spaced apart, each of *Their size* (6) provinces. Seeds are a new override layer, `nation_seeds`, that feeds Stage 4 only.

## 0.3.0-beta.2

A tidier status line and legend.

- **Info tags in the status line:** choose which kinds of cell information are shown (relief, climate, water, land, province, culture, nation, transport), or let *Auto* pick what fits the current map layer; hover the status line for everything. The line no longer runs off the screen.
- **Legend:** long lists use two columns and are no longer cut off after 24 entries; click the title to fold the legend away.

## 0.3.0-beta.1

Institutions, ports, feudal empires and finer time steps for Stage 4; old mountains in Stage 1.

- **Old mountains:** besides the high, sharp ranges of plate boundaries, noise now raises worn, rounded mountain clusters away from them (share of land, height and cluster size are parameters). *Old mountains*, *Scatter old mountains* and *Flatten old mountains* brushes in the relief card add or remove them without touching plate relief; new *Old mountains* layer and `old_relief` field.
- **Institutions** (EU4 style, with a touch of westernization): each era opens with an institution — gunpowder, navigation, industrialisation, synthetic fertilizer, motorisation, aviation — born in one province and spreading over land, roads, railways, ports, airports and from capitals. A nation enters the era once most of its provinces have embraced it; rich, developed nations take new ideas up first. Choose each birthplace among highlighted candidates in the step-by-step panel, or let chance decide. Nations far behind a neighbour may reform on its model. New *Institutions* layer, `institutions.csv`, directives *institution birth* and *reform*.
- **Ports:** coastal provinces with a good harbour (calm winds, deep water, shelter, a river mouth, no winter ice) and enough people around become ports once their owner sails the oceans. Sea lanes, colonies, trade income and institutions cross the sea through ports. `ports.csv`, *port* directive.
- **Tags and feudal empires:** tag the world, states or nations (isolationist, expansionist, merchant republic, eternal, holy land, free state, institution cradle, no overseas colonies, slow or fast institutions, frequent wars, stable realms). A *feudal empire* enfeoffs kings over regions and dukes over states, with counties and baronies; its members never fight each other or break apart, and it lasts in every era until you dissolve it — the largest member is elected if the emperor falls; land outside the imperial territory stays outside. New *Realms & empires* layer and `titles.csv`.
- **Finer time steps toward the present:** the Stage 4 clock counts whole months; by default steps are 24 months until 1400, 12 until 1800 and 6 after (adjustable: `months_per_step`, `months_per_step_1`, `months_per_step_2`). Directives carry a year and an optional month (`--month` in `worldgen directive`); `sim_step` takes `months` as well as `years`.
- **Transport map:** roads fill each province by quality, railways show as stripes over them, and stations, junctions, ports and airports are icons over the map.

## 0.2.0-beta.2

Core performance and project reliability improvements.

- **Safer saves and loading:** project files are replaced atomically one file at a time; corrupt edit JSON is reported rather than silently discarded. Cached field paths and lengths are validated.
- **Lower generation overhead:** reuse graph edge geometry, climate grids and culture-search scratch storage; avoid copying large political tables for status updates and allocating per-cell climate transport weights.
- **Lighter undo/redo:** history stores the affected edit component rather than copying every layer for each action.
- **Build compatibility:** replace the approximate polar constant that caused current Clippy to fail.
- **Regression coverage:** add reproducible CLI tests for generation, determinism, save/load, editing, imports, exports and seed sweeps, plus a climate-cache regression test.
- **Windows release packaging:** the installer uses this release's version; releases remain drafts until both the installer and portable ZIP have been uploaded. Release notes include the matching changelog entry.

## 0.2.0-beta.1

Stage 4: nations and history, and history you can steer.

- **Nations and history** (Stage 4): polities form where people are many and grow over the culture map up to a start date (1949 by default: late in the second great war's era, early in the cold war's): they settle empty land, fight over borders, colonise overseas, break apart along culture lines and assimilate their provinces. Borders can cut through states; colonies and exclaves are allowed. Railways link the largest cities in the industrial era, with stations that grow railway towns. New *Nations* and *Railways* layers, a Nations card, and `nations.png`, `railways.png`, `nations.csv`, `nation_events.csv`, `railways.csv` and `province_nations.csv` in the export.
- **Technology and eras per nation** (Stage 4): each nation's technology follows its wealth per head and its size, and spreads from its neighbours, so rich and large nations reach each era first: gunpowder, ocean shipping, industry, synthetic fertilizer (farmland feeds more people, 1909 in our world), the motor age (highways) and the air age (airports). New *Eras* layer.
- **Economy and transport** (Stage 4): nations tax their people into a treasury that pays the army and builds and keeps roads (track, paved road, highway), railway lines and airports; better roads cost more to build and keep, and building costs follow wages. Roads, railways (with a time penalty for changing lines at junctions), sea lanes and flights bind a nation's provinces to its capital: well-connected provinces pay more, assimilate faster, draw migrants, and extend the nation's reach. Nations deep in debt go bankrupt and close lines. New directives *build road*, *airport*, *subsidy* and *tech*; *railway* now costs money. New *Roads, rail & air* layer, `transport.png`, `roads.csv`, `stations.csv` and `airports.csv`, and era, treasury, income, integration and infrastructure columns in `nations.csv`.
- **Step by step** (Stages 3 and 4): a panel on the map runs the simulation a generation or a few years at a time, to the next era or to the end, or plays it while the map updates. *Finish and keep* keeps the history.
- **Directives:** steer a live run (a fertile age, isolation, a schism, a plague, a migration wave; aggression, war, peace, stability, a split, a founding, a union, a treaty, a rename, a railway). They are saved with the world and replay exactly.
- **AI guide:** describe the history you want; an LLM steers the live run turn by turn with the same directives and writes a chronicle. Works with the Claude API, the Vercel AI Gateway, OpenAI, OpenRouter, local servers and other OpenAI- or Anthropic-compatible gateways. Keys stay on your computer, never in a world.
- **Cities rise and fall** (Stage 4): capitals grow into metropolises over decades, conquered cities are sacked and devastated (a city fought over again and again empties), stations draw people, and people migrate toward attractive cities. *City pins* (a map tool in a live run, a directive, and a tool of the AI guide) make boom towns, metropolises or abandoned cities anywhere, and can be moved, removed or expire; capitals can be moved. New *City growth* layer, `cities.csv` and `ruins.csv`, and metropolis and ruin events in the chronicle.
- **CLI:** `worldgen guide` (a guided history without the app), `worldgen guide-setup`, `worldgen directive`; `worldgen validate` checks Stage 4 too.

## 0.1.0-beta.3

Groundwork before Stage 4.

- **Updates from GitHub**: the app checks for a newer release at startup and offers *Install and restart* (download checked against GitHub's SHA-256 digest), *What's new* or *Skip this version*. The version button in the top bar checks on demand and holds the settings (check at startup, include betas). `worldgen check-update` does the same on the command line.
- **Overrides panel** (top bar): every override layer with its edits and the step it feeds; clear a layer; see and remove the state and province edits that no longer apply after a seed or sketch change; export layers to an override bundle and import them into another world or seed.
- **Resources and trade goods for the 1910s**: cash crops by climate (cotton, sugar, coffee, tea, tobacco, rubber, silk) and oil in sedimentary and salt basins, in the goods editor too. `trade_goods.csv` in the export summarises every good.
- **Headless CLI for testing**: `worldgen validate` (consistency checks, exit code 1 on errors), `worldgen overrides` (list, clear, remove, prune, export, import), `worldgen edit` (add a stroke), `worldgen sweep` writes `sweep.csv`, `info --json`, `version`. A CI workflow runs the tests and a CLI smoke test on every push.

## 0.1.0-beta.2

Shaping the world by hand.

- **Map editor** (*Edit map* in the top bar): merge provinces or states by dragging one onto another (islands across straits included), move a province to another state, grow provinces and states, rename provinces and states, and paint trade goods or add/remove deposits.
- **Fertility paint** (States card): fertile or barren land, added to habitability; states, provinces and people follow it.
- **Founding-band pins** (Cultures card): choose where the first peoples start and how many bands each has, for major and minor origins. Drag to move, erase to remove, or pin the random founders to adjust them.
- **Attraction paint** (Cultures card): metropolises and ghost towns in the culture simulation, without changing states or provinces.
- **Stage buttons**: *Next: Stage N*, *Stage 1/2/3* and *Generate all* (which now runs through Stage 3).

## 0.1.0-beta.1

First Windows build: Stage 1 (planet: sketch, plates, relief, climate, rivers, biomes), Stage 2 (states and provinces, with a clean Paradox-style export and re-import), and Stage 3 (cultures, culture groups and their family tree; springs, desert towns, resources and trade goods).

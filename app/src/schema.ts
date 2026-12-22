// UI description of the pipeline steps (seven for Stage 1, three for Stage 2,
// one each for Stages 3 and 4):
// parameters, default layer and tools.

import type { LayerId } from './layers';

export type Param = {
  group: string; // key in WorldParams
  key: string;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  options?: [number, string][];
  hint?: string;
};

export type ToolId =
  | 'navigate' | 'land' | 'sea' | 'mountain' | 'erase_hint' | 'scatter_land' | 'scatter_sea' | 'scatter_mountain' | 'pin' | 'arrow' | 'plate_paint'
  | 'raise' | 'lower' | 'smooth' | 'flatten' | 'old_mountain' | 'scatter_old_mountain' | 'old_mountain_erase' | 'biome_paint' | 'biome_erase'
  | 'barrier_paint' | 'barrier_erase' | 'site_pin' | 'state_paint' | 'province_paint'
  | 'fertility_paint' | 'fertility_erase' | 'band_pin' | 'band_erase' | 'nation_seed' | 'nation_seed_erase'
  | 'attraction' | 'attraction_erase'
  | 'goods_paint' | 'province_merge' | 'state_merge' | 'province_to_state' | 'rename_province' | 'rename_state'
  | 'city_pin' | 'city_unpin'
  | 'culture_merge' | 'culture_paint' | 'culture_split' | 'culture_split_traits' | 'culture_reparent' | 'rename_culture' | 'culture_new_name' | 'culture_lock';

export type ToolDef = {
  id: ToolId;
  label: string;
  key?: string; // keyboard shortcut
  step: string; // step the edit belongs to (auto-run target)
  rust?: string; // core Tool name when it differs from the id
  scatter?: boolean; // noisy natural edge (scatter brush)
  value?: 'metres' | 'plate' | 'terrain' | 'pin' | 'speed' | 'barrier' | 'people' | 'fertility' | 'bands' | 'goods' | 'attraction' | 'provinces' | 'parts';
  /** Click (or drag from a start to an end point) instead of painting with a brush. */
  gesture?: 'point' | 'link';
  /** Asks for a name when used. */
  rename?: boolean;
  defaultValue?: number;
  hint: string;
};

export const TOOLS: ToolDef[] = [
  { id: 'navigate', label: 'Navigate', key: 'v', step: '', hint: 'Drag to rotate or pan, scroll to zoom. Right-drag navigates with any tool.' },
  { id: 'land', label: 'Land', key: 'l', step: 'sketch', hint: 'Paint land with a soft brush.' },
  { id: 'sea', label: 'Sea', key: 's', step: 'sketch', hint: 'Paint sea.' },
  { id: 'mountain', label: 'Mountains here', key: 'm', step: 'sketch', hint: '“Mountains here” hint strokes raise ridged relief.' },
  { id: 'erase_hint', label: 'Erase hint', step: 'sketch', hint: 'Remove mountain hints.' },
  { id: 'scatter_land', label: 'Scatter land', key: 'n', step: 'sketch', rust: 'land', scatter: true, hint: 'Land with a fractal edge: ragged coasts, bays and offshore islands beyond the rim.' },
  { id: 'scatter_sea', label: 'Scatter sea', step: 'sketch', rust: 'sea', scatter: true, hint: 'Sea with a fractal edge: fjords, inlets, lakes and leftover islets.' },
  { id: 'scatter_mountain', label: 'Scatter mountains', step: 'sketch', rust: 'mountain', scatter: true, hint: 'Broken, patchy mountain hints instead of a smooth ridge.' },
  { id: 'pin', label: 'Plate pin', key: 'p', step: 'plates', value: 'pin', hint: 'Click to force a plate seed here.' },
  { id: 'arrow', label: 'Motion arrow', key: 'a', step: 'plates', value: 'speed', defaultValue: 50, hint: 'Drag in the direction the plate under the start point should move.' },
  { id: 'plate_paint', label: 'Plate paint', step: 'plates', value: 'plate', defaultValue: 0, hint: 'Reassign cells to a plate (override layer).' },
  { id: 'raise', label: 'Raise', key: 'r', step: 'relief', value: 'metres', defaultValue: 600, hint: 'Raise elevation (override layer).' },
  { id: 'lower', label: 'Lower', step: 'relief', value: 'metres', defaultValue: 600, hint: 'Lower elevation (override layer).' },
  { id: 'smooth', label: 'Smooth', step: 'relief', hint: 'Smooth elevation (override layer).' },
  { id: 'flatten', label: 'Flatten', step: 'relief', value: 'metres', defaultValue: 200, hint: 'Flatten toward a target elevation (override layer).' },
  { id: 'old_mountain', label: 'Old mountains', key: 'w', step: 'relief', defaultValue: 1, hint: 'Add worn, rounded mountains from noise (not from plates): hills and old ranges like the Appalachians or the Urals. Strength sets how much.' },
  { id: 'scatter_old_mountain', label: 'Scatter old mountains', step: 'relief', rust: 'old_mountain', scatter: true, defaultValue: 1, hint: 'Old mountains in broken, patchy clusters.' },
  { id: 'old_mountain_erase', label: 'Flatten old mountains', step: 'relief', hint: 'Remove the old (noise) mountains under the brush. Ranges raised by plates stay.' },
  { id: 'biome_paint', label: 'Biome paint', key: 'b', step: 'biomes', value: 'terrain', defaultValue: 5, hint: 'Force a game terrain (override layer).' },
  { id: 'biome_erase', label: 'Biome erase', step: 'biomes', hint: 'Remove biome paint.' },
  { id: 'barrier_paint', label: 'Add barrier', key: 'k', step: 'habitability', value: 'barrier', defaultValue: 6, hint: 'Make land costly to cross, so state and province borders follow your stroke.' },
  { id: 'barrier_erase', label: 'Remove barrier', step: 'habitability', hint: 'Remove barriers under the brush, including border rivers.' },
  { id: 'site_pin', label: 'Site pin', key: 't', step: 'habitability', value: 'people', defaultValue: 50000, hint: 'Click to place a town no model explains (a gambling city, an oil port). It becomes habitable land and, in the last culture era, holds this many people.' },
  { id: 'fertility_paint', label: 'Fertile land', key: 'i', step: 'habitability', value: 'fertility', defaultValue: 0.5, hint: 'Paint fertile (+) or barren (−) land. It adds to habitability, so states and provinces form, and people settle, where you paint. Without paint, habitability alone is used.' },
  { id: 'fertility_erase', label: 'Erase fertility', step: 'habitability', hint: 'Remove fertility paint under the brush.' },
  { id: 'band_pin', label: 'Founding band', key: 'j', step: 'cultures', gesture: 'link', value: 'bands', defaultValue: 3, hint: 'Click to place a founding people with this many bands (all one culture): more bands give a bigger head start. Drag from a pin to move it. Pins replace the random founders.' },
  { id: 'band_erase', label: 'Remove founder', step: 'cultures', gesture: 'point', hint: 'Click near a founding-band pin to remove it.' },
  { id: 'attraction', label: 'Attraction', key: 'h', step: 'cultures', value: 'attraction', defaultValue: 0.8, hint: 'Paint where people are drawn (+, up to 5× as many: a metropolis) or driven away (−, down to none: a ghost town) during the culture simulation. States and provinces stay as they are.' },
  { id: 'attraction_erase', label: 'Erase attraction', step: 'cultures', hint: 'Remove attraction paint under the brush.' },
  { id: 'nation_seed', label: 'Nation seed', key: 'x', step: 'nations', gesture: 'link', value: 'provinces', defaultValue: 0, hint: 'Click a province to found a nation there at the start year, with the name you give (empty: its capital\'s name) and this many provinces around its capital (0: the default size). Drag from a seed to move it. Seeds come before the initial nations placed by chance.' },
  { id: 'nation_seed_erase', label: 'Remove seed', step: 'nations', gesture: 'point', hint: 'Click near a nation seed to remove it.' },
  { id: 'city_pin', label: 'City pin', key: 'y', step: 'nations', gesture: 'link', value: 'attraction', defaultValue: 0.8, hint: 'In a live Stage 4 run: click a province to make it draw people (+, a boom town or metropolis) or lose them (−, an abandoned city) from now on. Drag from a pin to move it.' },
  { id: 'city_unpin', label: 'Remove city pin', step: 'nations', gesture: 'point', hint: 'In a live Stage 4 run: click near a city pin to remove it.' },
  { id: 'goods_paint', label: 'Paint goods', key: 'q', step: 'provinces', value: 'goods', defaultValue: 1, hint: 'Provinces under the brush get this trade good, or gain or lose a deposit.' },
  { id: 'province_merge', label: 'Merge provinces', key: 'u', step: 'provinces', gesture: 'link', hint: 'Drag from a province (an island, a sliver) onto the province that should absorb it.' },
  { id: 'state_merge', label: 'Merge states', step: 'states', gesture: 'link', hint: 'Drag from a state onto the state that should absorb it.' },
  { id: 'province_to_state', label: 'Province → state', step: 'provinces', gesture: 'link', hint: 'Drag from a province into the state it should belong to.' },
  { id: 'rename_province', label: 'Rename province', step: 'provinces', gesture: 'point', rename: true, hint: 'Click a province and type its new name. Culture names will not replace it.' },
  { id: 'rename_state', label: 'Rename state', step: 'states', gesture: 'point', rename: true, hint: 'Click a state and type its new name. Culture names will not replace it.' },
  { id: 'state_paint', label: 'Grow state', key: 'e', step: 'states', hint: 'Start the stroke inside a state, then paint: every land cell you cover joins that state.' },
  { id: 'province_paint', label: 'Grow province', key: 'o', step: 'provinces', hint: 'Start inside a province, then paint over its neighbours in the same state.' },
  // Culture editor: cultures are picked by place, since their ids change when Stage 3 re-runs.
  { id: 'culture_merge', label: 'Merge cultures', step: 'cultures', gesture: 'link', hint: 'Drag from a culture onto the culture that should absorb it.' },
  { id: 'culture_paint', label: 'Paint culture', key: 'c', step: 'cultures', hint: 'Start the stroke inside a culture, then paint: provinces mostly under the brush join it.' },
  { id: 'culture_split', label: 'Split by line', step: 'cultures', hint: 'Draw a line across a culture: the smaller side becomes a daughter culture. Draw a loop around part of a culture to make the provinces inside a daughter culture.' },
  { id: 'culture_split_traits', label: 'Split by contacts', step: 'cultures', gesture: 'point', value: 'parts', defaultValue: 2, hint: 'Click a culture to split it into this many daughter cultures along the lines where its people are least in touch.' },
  { id: 'culture_reparent', label: 'Re-parent', step: 'cultures', gesture: 'link', hint: 'Drag from a culture onto its new parent in the family tree (the parent must be older).' },
  { id: 'rename_culture', label: 'Rename culture', step: 'cultures', gesture: 'point', rename: true, hint: 'Click a culture and type its new name.' },
  { id: 'culture_new_name', label: 'New name', step: 'cultures', gesture: 'point', hint: 'Click a culture to give it another name from its own language.' },
  { id: 'culture_lock', label: 'Lock / unlock', step: 'cultures', gesture: 'point', hint: 'Click a culture to lock it as it is now: re-running Stage 3 keeps its provinces and name, other edits leave it alone, and Stage 4 history never changes it. Click a locked culture to unlock it.' },
];

/** Map editor (top bar): province, state and goods tools, available whatever step is open. */
export const EDITOR_TOOLS: ToolId[] = ['province_merge', 'state_merge', 'province_to_state', 'province_paint', 'state_paint', 'rename_province', 'rename_state', 'goods_paint', 'culture_merge', 'culture_paint', 'culture_split', 'rename_culture', 'culture_lock'];

/** Last step of each stage (the stage buttons run up to it). */
export const STAGE_ENDS = [{ stage: 1, step: 'biomes' }, { stage: 2, step: 'provinces' }, { stage: 3, step: 'cultures' }, { stage: 4, step: 'nations' }];

/** Index of the first Stage 2 step. */
export const STAGE2_START = 7;

/** The four stages: tab name, heading and the range of steps (from, to) in STEPS. */
export const STAGES = [
  { stage: 1, name: 'Planet', title: 'Make the planet', from: 0, to: 7 },
  { stage: 2, name: 'States', title: 'States and provinces', from: 7, to: 10 },
  { stage: 3, name: 'Cultures', title: 'Cultures', from: 10, to: 11 },
  { stage: 4, name: 'Nations', title: 'Nations and history', from: 11, to: 12 },
];

/** Icon of each tool (icons.ts). */
export const TOOL_ICONS: Record<ToolId, string> = {
  navigate: 'hand', land: 'land', sea: 'sea', mountain: 'mountain', erase_hint: 'eraser', scatter_land: 'scatter', scatter_sea: 'scatter', scatter_mountain: 'scatter',
  pin: 'pin', arrow: 'arrow', plate_paint: 'brush', raise: 'up', lower: 'down', smooth: 'smooth', flatten: 'flatten', old_mountain: 'oldmountain',
  scatter_old_mountain: 'scatter', old_mountain_erase: 'eraser', biome_paint: 'brush', biome_erase: 'eraser', barrier_paint: 'wall', barrier_erase: 'eraser',
  site_pin: 'pin', state_paint: 'grow', province_paint: 'grow', fertility_paint: 'leaf', fertility_erase: 'eraser', band_pin: 'people', band_erase: 'unpin',
  nation_seed: 'flag', nation_seed_erase: 'unflag', attraction: 'magnet', attraction_erase: 'eraser', goods_paint: 'grain', province_merge: 'merge',
  state_merge: 'merge', province_to_state: 'into', rename_province: 'pen', rename_state: 'pen', city_pin: 'city', city_unpin: 'unpin',
  culture_merge: 'merge', culture_paint: 'brush', culture_split: 'line', culture_split_traits: 'split', culture_reparent: 'tree', rename_culture: 'pen',
  culture_new_name: 'spark', culture_lock: 'lock',
};
/** Steps that can run step by step (live simulation, directives, AI guide). */
export const LIVE_STEPS = ['cultures', 'nations'];

export type StepUI = {
  key: string;
  title: string;
  layer: LayerId | null;
  tools: ToolId[];
  params: Param[];
  blurb: string;
  /** Longer background, folded away until asked for. */
  more?: string;
};

const p = (group: string, key: string, label: string, min: number, max: number, step: number, hint?: string): Param => ({ group, key, label, min, max, step, hint });

export const STEPS: StepUI[] = [
  {
    key: 'planet', title: 'Planet parameters', layer: null, tools: [],
    blurb: 'Size, orbit and atmosphere. The seed makes every later step reproducible.',
    params: [
      p('planet', 'seed', 'Seed', 0, 4294967295, 1),
      { group: 'planet', key: 'grid_level', label: 'Grid resolution', options: [[6, '6 · 40,962 cells (preview)'], [7, '7 · 163,842 cells'], [8, '8 · 655,362 cells (default)'], [9, '9 · 2,621,442 cells (slow)']] },
      p('planet', 'radius_km', 'Radius (km)', 1000, 20000, 1),
      p('planet', 'axial_tilt_deg', 'Axial tilt (°)', 0, 90, 0.1),
      p('planet', 'day_length_h', 'Day length (h)', 4, 240, 0.5, 'Faster rotation narrows the wind cells and the poleward heat transport.'),
      p('planet', 'year_length_days', 'Year length (days)', 30, 3000, 1),
      p('planet', 'eccentricity', 'Eccentricity', 0, 0.5, 0.001),
      p('planet', 'perihelion_deg', 'Perihelion longitude (°)', 0, 360, 1),
      p('planet', 'solar_constant', 'Solar constant (W/m²)', 600, 2500, 1),
      p('planet', 'greenhouse', 'Greenhouse strength', 0.1, 8, 0.05, '1 = Earth. Each doubling adds about 30 W/m² of forcing.'),
      p('planet', 'ocean_fraction', 'Target ocean fraction', 0.05, 0.95, 0.01, 'Used when continents are generated from the seed. Grown from a drawing, they keep the drawn land area.'),
    ],
  },
  {
    key: 'sketch', title: 'Continent sketch', layer: 'sketch', tools: ['land', 'sea', 'scatter_land', 'scatter_sea', 'mountain', 'scatter_mountain', 'erase_hint'],
    blurb: 'Paint where the land is, over generated continents, on an empty ocean, or as a rough drawing the generator turns into continents.',
    params: [
      p('sketch', 'auto_continents', 'Generated continents', 0, 12, 1, 'Only used when starting from generated continents.'),
      p('sketch', 'drawing_freedom_km', 'Freedom from the drawing (km)', 0, 2000, 10, 'Only used when starting from your drawing: how far generated coasts may stray from the drawn ones. 0 = the drawing exactly.'),
      p('sketch', 'coast_roughness', 'Coast roughness', 0, 1.5, 0.05),
      p('sketch', 'coast_scale_km', 'Coast feature size (km)', 100, 3000, 10),
    ],
  },
  {
    key: 'plates', title: 'Plates', layer: 'plates', tools: ['pin', 'arrow', 'plate_paint'],
    blurb: 'Continental plates are seeded inside landmasses; oceanic plates fill the rest and all grow by weighted flood fill.',
    params: [
      p('plates', 'major_plates', 'Major plates', 2, 40, 1),
      p('plates', 'minor_plates', 'Minor plates', 0, 80, 1),
      p('plates', 'continental_plate_area_mkm2', 'Land per continental plate (M km²)', 2, 120, 1),
      p('plates', 'shelf_width_km', 'Continental shelf (km)', 0, 600, 10),
      p('plates', 'speed_scale', 'Plate speed ×', 0.1, 4, 0.05),
      p('plates', 'edge_roughness', 'Edge roughness', 0, 1.5, 0.05),
    ],
  },
  {
    key: 'relief', title: 'Tectonic relief', layer: 'elevation', tools: ['raise', 'lower', 'smooth', 'flatten', 'old_mountain', 'scatter_old_mountain', 'old_mountain_erase'],
    blurb: 'Boundaries are classified by relative plate motion; each type adds its cross-section profile: high, sharp ranges where plates collide. Old mountains from noise add worn, rounded clusters away from the boundaries; paint or flatten them with their own brushes.',
    params: [
      p('tectonics', 'sketch_fidelity', 'Sketch fidelity', 0, 1, 0.01, '0 = pure tectonics, 1 = the sketched coastline always wins.'),
      p('tectonics', 'mountain_scale', 'Mountain height ×', 0.1, 3, 0.05),
      p('tectonics', 'detail_scale', 'Detail noise ×', 0, 3, 0.05),
      p('tectonics', 'hotspots', 'Hotspots', 0, 40, 1),
      p('tectonics', 'hint_height_m', 'Mountain hint height (m)', 0, 8000, 50),
      p('tectonics', 'max_influence_km', 'Boundary influence (km)', 300, 4000, 50),
      p('tectonics', 'old_mountains', 'Old mountains (share of land)', 0, 0.5, 0.01, 'Worn, rounded mountain clusters from noise, away from plate boundaries.'),
      p('tectonics', 'old_mountain_height_m', 'Old mountain height (m)', 0, 4000, 50),
      p('tectonics', 'old_mountain_size_km', 'Old mountain cluster size (km)', 100, 3000, 10),
    ],
  },
  {
    key: 'climate', title: 'Climate', layer: 'temperature', tools: [],
    blurb: 'Seasonal energy balance by latitude with sea ice and ice sheets, wind belts that follow the heat (monsoons), maritime air held back by mountains, coastal currents, humidity carried by the wind, and Foehn.',
    params: [
      { group: 'climate', key: 'climate_level', label: 'Solve on grid level', options: [[5, '5 (fast)'], [6, '6'], [7, '7 (default)'], [8, '8 (slow)']] },
      p('climate', 'lapse_rate_c_per_km', 'Lapse rate (°C/km)', 0, 12, 0.1, 'Temperature drop per km of height on peaks and slopes that stand in the free air.'),
      p('climate', 'plateau_lapse_c_per_km', 'Plateau lapse rate (°C/km)', 0, 12, 0.1, 'Temperature drop per km of height on broad highlands and plateaus, which warm the air above them. Lower than the lapse rate, so a plateau is warmer than a lone peak of the same height.'),
      p('climate', 'heat_diffusion', 'Poleward heat transport', 0.1, 2, 0.01),
      p('climate', 'global_precip_mm', 'Global precipitation (mm/yr)', 100, 3000, 10),
      p('climate', 'ocean_current_c', 'Ocean currents (°C)', 0, 15, 0.5, 'Warm currents along the west side of each ocean basin and across the subpolar ocean, a cold current down subpolar west coasts, and cold water where the wind pushes surface water away from an open coast (upwelling: the cold coasts of the subtropics, and of monsoon coasts in season). 0 = no currents.'),
      p('climate', 'maritime_reach_km', 'Maritime reach (km)', 100, 5000, 50),
      p('climate', 'continental_cooling', 'Continental cooling (°C)', 0, 25, 0.5, 'Winter cold of continental interiors far downwind of open ocean: at 12, about 16 °C colder in midwinter from about 46° poleward (none at 24°), carried on to east coasts; deep polar interiors up to 20 °C more; in summer interiors stay up to 3.5 °C cooler.'),
      p('climate', 'dry_heat', 'Dry-ground heat ×', 0, 3, 0.05, 'Dry ground swings further with the seasons than moist ground: at 1 a desert summer is about 9 °C hotter and its winter 4 °C colder, and wet land is a little cooler than the sea at its latitude. 0 = dryness does not change temperature.'),
      p('climate', 'orographic', 'Orographic rain ×', 0, 4, 0.05, 'Wet air forced up a slope turns vapour into cloud that rains or snows out over the slope and the crest; sinking air beyond dries what is left (rain shadow). Also shifts rain onto slopes facing the wind at full map detail. 0 = mountains add no rain.'),
      p('climate', 'moisture_passes', 'Moisture passes', 20, 300, 5, 'How long moisture is carried before the rain is read off, counted for 85 km cells (finer climate grids run proportionally more passes, so the result does not depend on the grid level). 60 is enough for the rain to settle; more costs time.'),
      p('climate', 'thermal_wind', 'Thermal winds ×', 0, 3, 0.05, 'Winds driven by temperature-made pressure systems: monsoons, winter highs over continents, summer heat lows, plateau lows. 0 = zonal belts only.'),
      p('climate', 'monsoon', 'Monsoon ×', 0, 1, 0.05, 'How far the tropical rain belt follows the summer heat of the continents. 1 = fully: the belt moves far poleward over hot land, the trade winds that cross the equator turn into wet westerlies, and the land below gets a summer rainy season. 0 = the belt sits at the same latitude all round the planet.'),
      p('climate', 'mountain_blocking', 'Mountain blocking', 0, 1, 0.05, 'Share of upslope wind turned along steep terrain: air flows around ranges and through gaps instead of over them. In the tropics, low-level wind also runs along high ranges instead of coming down from them (full at 0.7).'),
      p('climate', 'sea_air_blocking', 'Mountains block sea air', 0, 3, 0.05, 'Mild sea air stays on the windward side of ranges: air coming down the lee side loses about half its maritime influence per 2 km of descent (at 1), so the land behind a range has hotter summers and colder winters. 0 = mountains do not hold it back.'),
      p('climate', 'foehn', 'Foehn ×', 0, 3, 0.05, 'Air that rains out climbing a range comes down the far side warmer: 1.5 °C per km of wet climb at 1, approaching 4 °C in a month behind the highest, wettest ranges, fading over a few hundred km. Shown by the Foehn warming layer.'),
    ],
  },
  {
    key: 'hydrology', title: 'Hydrology & erosion', layer: 'discharge', tools: [],
    blurb: 'Priority-flood lakes, flow accumulation from runoff, rivers by discharge, stream-power and thermal erosion.',
    params: [
      p('hydrology', 'river_threshold_m3s', 'River threshold (m³/s)', 5, 5000, 5),
      p('hydrology', 'width_coeff', 'River width coefficient', 0.5, 30, 0.1, 'Bankfull width w = a·Q^b in metres (Q in m³/s). a = 5, b = 0.5 gives ~110 m for a Seine-sized river (500 m³/s) and ~900 m for the Yangtze (30,000 m³/s).'),
      p('hydrology', 'width_exponent', 'River width exponent', 0.3, 0.7, 0.01, 'b in w = a·Q^b. Observed rivers fall around 0.4–0.6.'),
      p('hydrology', 'min_river_length_km', 'Minimum river length (km)', 0, 1000, 10, 'River systems shorter than this from source to mouth are not counted as rivers (hides one-cell coastal stubs).'),
      p('hydrology', 'channel_loss', 'Channel loss per 100 km', 0, 0.2, 0.005, 'Share of flow lost per 100 km of fully arid land (evaporation and seepage). Desert rivers like the Nile narrow downstream.'),
      p('hydrology', 'erosion_passes', 'Erosion passes', 0, 20, 1),
      p('hydrology', 'erosion_strength', 'Erosion strength', 0, 5, 0.05),
      p('hydrology', 'thermal_passes', 'Thermal passes per pass', 0, 10, 1),
      p('hydrology', 'talus_m_per_km', 'Talus slope (m/km)', 5, 300, 1),
      p('hydrology', 'lake_min_depth_m', 'Minimum lake depth (m)', 1, 500, 1, 'Basins shallower than this after outlet incision hold no lake.'),
      p('hydrology', 'breach_depth_m', 'Outlet incision (m)', 0, 1000, 10, 'How far rivers cut into basin rims. Larger values drain more basins and leave smaller, deeper lakes.'),
      p('hydrology', 'open_water_evap', 'Open-water evaporation ×', 0.5, 2.5, 0.05, 'Lake evaporation relative to land potential evapotranspiration. Higher values shrink terminal lakes.'),
      p('hydrology', 'inland_sea_max_mkm2', 'Inland sea limit (M km²)', 0, 20, 0.1, 'Isolated below-sea-level water bodies smaller than this become basins whose level follows their water balance.'),
      { group: 'hydrology', key: 'lake_climate_feedback', label: 'Lake–climate feedback', options: [[0, 'Off'], [1, '1 pass (default)'], [2, '2 passes']], hint: 'Re-solve the climate with lakes as open water: evaporation, lake-effect rain, milder shores.' },
    ],
  },
  {
    key: 'biomes', title: 'Biomes', layer: 'koppen', tools: ['biome_paint', 'biome_erase'],
    blurb: 'Köppen–Geiger classes from monthly temperature and precipitation, mapped to game terrains.',
    params: [
      { group: 'biomes', key: 'cd_threshold_c', label: 'C/D boundary', options: [[0, '0 °C (Köppen–Geiger)'], [-3, '−3 °C (original Köppen)']] },
      p('biomes', 'mountain_elev_m', 'Mountain elevation (m)', 300, 6000, 50),
      p('biomes', 'mountain_relief_m', 'Mountain relief (m)', 100, 4000, 25),
      p('biomes', 'hill_relief_m', 'Hill relief (m)', 50, 2000, 10),
      p('biomes', 'forest_precip_mm', 'Forest precipitation (mm/yr)', 100, 3000, 10),
    ],
  },
  {
    key: 'habitability', title: 'Habitability & barriers', layer: 'habitability', tools: ['barrier_paint', 'barrier_erase', 'site_pin'],
    blurb: 'How well each cell supports people (growing season, water, slope, terrain, rivers, coast), and how costly it is to cross: ridges, border rivers, desert, ice and marsh. Groundwater from the uplands surfaces as springs at mountain feet and basin floors: oases in dry land. Site pins place towns no model explains.',
    params: [
      p('habitability', 'river_reach_km', 'River reach (km)', 5, 300, 5, 'Distance over which a river still waters the land and gives transport.'),
      p('habitability', 'coast_reach_km', 'Coast reach (km)', 5, 500, 5),
      p('habitability', 'barrier_ridge', 'Ridge crest barrier', 0, 20, 0.1),
      p('habitability', 'barrier_mountain', 'High ground barrier', 0, 20, 0.1),
      p('habitability', 'barrier_river', 'Border river barrier', 0, 20, 0.1),
      p('habitability', 'barrier_desert', 'Desert barrier', 0, 20, 0.1),
      p('habitability', 'barrier_ice', 'Ice barrier', 0, 30, 0.5),
      p('habitability', 'barrier_marsh', 'Marsh barrier', 0, 20, 0.1),
      p('habitability', 'river_border_width_m', 'Border river width (m)', 20, 3000, 10, 'Rivers at least this wide can be borders.'),
      p('habitability', 'river_border_habitability', 'Border river habitability', 0, 1, 0.01, 'A wide river divides land at least this habitable (Rhine).'),
      p('habitability', 'backbone_max_precip_mm', 'Backbone river rainfall (mm/yr)', 0, 1500, 10, 'A river through land drier than this holds its valley together instead (Nile): states grow along it.'),
      p('habitability', 'groundwater_recharge', 'Groundwater recharge', 0, 1, 0.01, 'Share of rain above 150 mm/yr that soaks in.'),
      p('habitability', 'groundwater_reach_km', 'Groundwater reach (km)', 20, 3000, 10, 'How far groundwater flows underground before most of it is lost.'),
      p('habitability', 'spring_flux_m3s', 'Spring flow for a full oasis (m³/s)', 0.05, 50, 0.05),
      p('habitability', 'spring_max_precip_mm', 'Springs matter below (mm/yr)', 0, 1500, 10, 'Only land drier than this gets oases.'),
      p('habitability', 'spring_habitability', 'Oasis habitability', 0, 1, 0.01),
    ],
  },
  {
    key: 'states', title: 'States', layer: 'states', tools: ['fertility_paint', 'fertility_erase', 'state_paint'],
    blurb: 'Seeds weighted by habitability grow together; borders settle on barriers, and small islands join the state across the shortest strait. States form regions and continents. Paint fertile or barren land to steer where states, provinces and people go.',
    params: [
      p('states', 'state_area_km2', 'Mean state area (km²)', 10000, 2000000, 1000),
      p('states', 'min_state_area_km2', 'Minimum state area (km²)', 0, 500000, 1000),
      p('states', 'habitability_density', 'Smaller states on fertile land', 0, 1, 0.05, '0 = equal sizes. 1 = states in river valleys are much smaller than in steppe or tundra.'),
      p('states', 'size_variation', 'Size variation', 0, 2, 0.05, 'Random head start of each seed.'),
      p('states', 'barrier_weight', 'Barrier weight', 0, 5, 0.05),
      p('states', 'sea_crossing', 'Sea crossing cost', 1, 50, 0.5, 'Cost per km of water relative to open land. Lower values let states span straits.'),
      p('states', 'island_state_km2', 'Own state from island size (km²)', 0, 1000000, 1000),
      p('states', 'states_per_region', 'States per region', 1, 30, 0.5),
      p('states', 'continent_min_mkm2', 'Continent size (M km²)', 0.1, 50, 0.1),
    ],
  },
  {
    key: 'provinces', title: 'Provinces', layer: 'provinces', tools: ['province_paint'],
    blurb: 'Each state is cut into provinces, smaller where more people can live. Peaks, ice and deep desert become wasteland; the sea is split into coastal, shelf and open-ocean zones.',
    params: [
      p('provinces', 'province_area_km2', 'Province area, fertile (km²)', 1000, 200000, 500),
      p('provinces', 'sparse_province_area_km2', 'Province area, barren (km²)', 1000, 1000000, 1000),
      p('provinces', 'min_province_area_km2', 'Minimum province area (km²)', 0, 100000, 500),
      p('provinces', 'barrier_weight', 'Barrier weight', 0, 5, 0.05),
      p('provinces', 'lloyd_passes', 'Relaxation passes', 0, 8, 1),
      p('provinces', 'wasteland_habitability', 'Wasteland below habitability', 0, 0.5, 0.01),
      p('provinces', 'wasteland_elev_m', 'Wasteland above (m)', 500, 9000, 50),
      p('provinces', 'wasteland_area_km2', 'Wasteland province area (km²)', 5000, 2000000, 5000),
      p('provinces', 'coastal_band_km', 'Coastal sea band (km)', 20, 1000, 10),
      p('provinces', 'shelf_depth_m', 'Shelf depth (m)', 50, 6000, 50),
      p('provinces', 'coastal_sea_km2', 'Coastal sea zone (km²)', 2000, 1000000, 1000),
      p('provinces', 'shelf_sea_km2', 'Shelf sea zone (km²)', 5000, 3000000, 5000),
      p('provinces', 'open_sea_km2', 'Open ocean zone (km²)', 20000, 10000000, 10000),
      p('provinces', 'lake_province_km2', 'Lake province from (km²)', 100, 500000, 100),
      p('provinces', 'max_strait_km', 'Longest strait crossing (km)', 0, 1000, 5),
    ],
  },
  {
    key: 'cultures', title: 'Cultures', layer: 'cultures', tools: ['band_pin', 'band_erase', 'attraction', 'attraction_erase', 'culture_merge', 'culture_paint', 'culture_split', 'culture_split_traits', 'culture_reparent', 'rename_culture', 'culture_new_name', 'culture_lock'],
    blurb: 'Bands of people spread over the provinces, grow, split and meet. Contact makes them alike, isolation and drift make them differ; where contact stays rare, cultures split. Groups are cultures that stay in touch.',
    params: [
      p('cultures', 'ticks', 'Generations', 20, 2000, 10, 'One generation is a tick of the simulation.'),
      p('cultures', 'years_per_tick', 'Years per generation', 10, 50, 1),
      p('cultures', 'initial_bands', 'Founding bands', 1, 1000, 1, 'Bands placed at the start. Few founders give a family tree of splits; many give unrelated cultures that merge.'),
      p('cultures', 'max_bands', 'Band limit', 100, 20000, 100, 'Never below the number of habitable provinces (about one band each); more bands are slower.'),
      p('cultures', 'density_per_km2', 'People per km² (fertile land)', 0.1, 100, 0.1),
      p('cultures', 'contact_scale_km', 'Contact distance (km)', 20, 2000, 10, 'Most contact is within about this distance.'),
      p('cultures', 'homophily', 'Like seeks like', 0, 10, 0.1, 'Higher values make unlike bands avoid each other, so cultures form sharper borders.'),
      p('cultures', 'conformity', 'Conformity', 0, 1, 0.05, 'Chance per generation that a band takes the trait most of its contacts share.'),
      p('cultures', 'drift', 'Drift per trait', 0, 0.02, 0.0001, 'Chance per trait and generation of a random change.'),
      p('cultures', 'barrier_weight', 'Barrier weight', 0, 5, 0.05),
      p('cultures', 'sea_cost', 'Sea travel cost', 0.1, 5, 0.05, 'Cost per km at sea once sailing is possible (era 3 coastal, era 4 open sea).'),
      p('cultures', 'culture_resolution', 'Culture detail', 0.5, 20, 0.5, 'Higher values find more, smaller cultures.'),
      p('cultures', 'group_resolution', 'Group detail', 0.005, 2, 0.005, 'Lower values make fewer, larger culture groups.'),
      p('cultures', 'persistence', 'Checks before a change counts', 1, 10, 1, 'A split, merge or change of culture must hold this many checks in a row.'),
      p('cultures', 'caravan_people', 'Caravan stop size (people)', 0, 500000, 1000, 'From era 2: people a watered stop on the busiest route across dry land can hold.'),
      p('cultures', 'mining_people', 'Mining town size (people)', 0, 200000, 500, 'From era 3: people each metal deposit draws.'),
      p('cultures', 'irrigation_share', 'Irrigated share of dry river land', 0, 1, 0.05, 'From era 4: share of a dry province with a river that becomes farmland.'),
    ],
  },
  {
    key: 'nations', title: 'Nations & history', layer: 'nations', tools: ['nation_seed', 'nation_seed_erase', 'city_pin', 'city_unpin'],
    blurb: 'Polities form where people are many, grow over the culture map, fight, colonise and break apart. Run it in one go, or step by step with your own directives or an AI guide.',
    more: 'Nations settle empty land, fight over borders, colonise overseas and break apart along culture lines. Borders can cut through states, and colonies and exclaves are allowed. Each era opens with an institution (gunpowder, navigation, industrialisation, synthetic fertilizer, motorisation, aviation) born in a province you choose or chance picks, spreading over land, roads, railways, ports and airports; nations enter the era as most of their provinces embrace it, the rich first. Good harbours become ports in the shipping era. Tags and feudal empires shape the story. Nations tax their people to pay for armies, roads (track, paved, highway), railway lines with junctions, and airports, which bind their land together.',
    params: [
      p('nations', 'start_year', 'First polities (year)', -5000, 1800, 10),
      p('nations', 'start_date', 'Start date (year)', 1800, 2000, 1, 'The year the map shows: 1949 (default) for late in the second great war\'s era, 1910–1920 for an early-20th-century start.'),
      p('nations', 'initial_nations', 'Nations at the start', 0, 100, 1, 'Polities that already exist in the first year, besides your nation seeds: in the most populous free provinces, spaced apart.'),
      p('nations', 'initial_size', 'Their size (provinces)', 1, 50, 1),
      p('nations', 'months_per_step', 'Months per step (at first)', 1, 300, 1, 'Time is counted in whole months. Steps get shorter toward the present: finer detail where history is denser.'),
      p('nations', 'step_year_1', 'Shorter steps from (year)', -5000, 2100, 10),
      p('nations', 'months_per_step_1', 'Months per step from then', 1, 300, 1),
      p('nations', 'step_year_2', 'Shortest steps from (year)', -5000, 2100, 10),
      p('nations', 'months_per_step_2', 'Months per step at the end', 1, 300, 1),
      p('nations', 'found_population', 'People to found a polity', 1000, 1000000, 1000),
      p('nations', 'found_rate', 'Founding chance per step', 0, 0.05, 0.0005),
      p('nations', 'expansion_rate', 'Expansion', 0, 5, 0.05, 'Expansion attempts per nation and step.'),
      p('nations', 'culture_weight', 'Culture border weight', 0, 10, 0.1, 'Extra cost of taking land of another culture (half within the culture group): higher values make borders follow cultures.'),
      p('nations', 'barrier_weight', 'Barrier weight', 0, 5, 0.05),
      p('nations', 'reach_km', 'Reach from the capital (km)', 100, 5000, 50, 'Expansion costs twice as much this far from the capital.'),
      p('nations', 'collapse_rate', 'Breakups', 0, 0.2, 0.002, 'Chance of a breakup at instability 1 (mixed cultures, size, spread).'),
      p('nations', 'assimilation', 'Assimilation per year', 0, 0.02, 0.0005, 'Share of a province\'s other cultures that takes its ruler\'s culture each year.'),
      p('nations', 'gunpowder_year', 'Gunpowder (earliest birth)', 0, 2000, 10, 'Each era opens with an institution born in one province (you choose, or chance does) once the calendar reaches this year; it spreads over land, roads, railways, ports and airports, and a nation enters the era once most of its provinces have embraced it.'),
      p('nations', 'shipping_year', 'Navigation (earliest birth)', 0, 2000, 10, 'Ocean shipping: ports, colonies across the sea.'),
      p('nations', 'industrial_year', 'Industrialisation (earliest birth)', 0, 2000, 10, 'Railways and faster growth.'),
      p('nations', 'fertilizer_year', 'Synthetic fertilizer (earliest birth)', 0, 2100, 1, 'Farmland holds more people, phased in over 20 years (1909 in our world).'),
      p('nations', 'motor_year', 'Motorisation (earliest birth)', 0, 2100, 1, 'Cars and highways.'),
      p('nations', 'air_year', 'Aviation (earliest birth)', 0, 2100, 1, 'Airports and air routes.'),
      p('nations', 'institution_spread', 'Institution spread', 0, 5, 0.05, 'How fast institutions spread from province to province (per year, at full contact).'),
      p('nations', 'institution_share', 'Share of provinces for an era', 0.05, 1, 0.05, 'Share of a nation\'s provinces that must embrace an institution before it enters the era.'),
      p('nations', 'institution_candidates', 'Birthplace candidates', 1, 30, 1),
      p('nations', 'port_quality', 'Harbour needed for a port', 0, 1, 0.01, 'Harbour quality (calm winds, deep water, shelter, a river mouth, no winter ice) a coastal province needs to become a port.'),
      p('nations', 'port_people', 'People for a port', 0, 2000000, 5000, 'People in the province and around it before trade makes it a port.'),
      p('nations', 'fertilizer_boost', 'Fertilizer boost', 1, 4, 0.05, 'How many times more people farmland holds with synthetic fertilizer.'),
      p('nations', 'tech_lead_years', 'Technology lead (years)', 0, 100, 1, 'How far ahead of the calendar the most advanced nation can get.'),
      p('nations', 'tech_spread', 'Technology catch-up', 0, 0.2, 0.005, 'Extra progress per year of gap to the level a nation\'s wealth, size and neighbours allow.'),
      p('nations', 'tax', 'Tax share', 0, 0.5, 0.01, 'Share of output taxed: pays the army (30% of taxes), roads, railways and airports.'),
      p('nations', 'road_cost', 'Road cost', 0, 10, 0.1, 'Multiplier on building and keeping roads.'),
      p('nations', 'rail_cost', 'Railway and airport cost', 0, 10, 0.1, 'Multiplier on building and keeping railways and airports.'),
      p('nations', 'road_every_years', 'Years between road projects', 1, 100, 1),
      p('nations', 'railway_every_years', 'Years between railway projects', 1, 100, 1),
      p('nations', 'transfer_km', 'Line change penalty (km)', 0, 2000, 10, 'Time lost changing trains at a junction, as km of travel on foot (a train covers about 8 km for each km on foot).'),
      p('nations', 'overseas_km', 'Colony range (km)', 500, 20000, 100),
      p('nations', 'railway_cities', 'Cities linked by rail per nation', 2, 40, 1),
      p('nations', 'station_people', 'People per railway station', 0, 200000, 1000, 'Railway towns, also in the desert.'),
      p('nations', 'capital_pull', 'Capital pull', 0, 1, 0.05, 'Attraction a capital grows into: people move there and it holds more (up to 5× at 1).'),
      p('nations', 'capital_years', 'Years to grow a capital', 1, 300, 1),
      p('nations', 'war_sack', 'Sack (share of people lost)', 0, 0.5, 0.01, 'When a province is conquered; four times as much for a capital.'),
      p('nations', 'war_devastation', 'War devastation', 0, 1, 0.05, 'Conquest stops growth and drives people away until it heals: cities fought over again and again empty.'),
      p('nations', 'recovery', 'Recovery per year', 0, 0.2, 0.005),
      p('nations', 'migration', 'Migration to cities per year', 0, 0.05, 0.0005, 'Share of a nation\'s people that moves each year toward its capitals, stations and city pins.'),
    ],
  },
];

/** Parameters of the longer steps in named groups; steps not listed show one plain list. */
export const SECTIONS: Record<string, [string, string[]][]> = {
  planet: [
    ['World', ['seed', 'grid_level', 'radius_km', 'ocean_fraction']],
    ['Orbit and rotation', ['axial_tilt_deg', 'day_length_h', 'year_length_days', 'eccentricity', 'perihelion_deg']],
    ['Sunlight and air', ['solar_constant', 'greenhouse']],
  ],
  relief: [
    ['Mountains and coast', ['sketch_fidelity', 'mountain_scale', 'detail_scale', 'hotspots', 'hint_height_m', 'max_influence_km']],
    ['Old mountains', ['old_mountains', 'old_mountain_height_m', 'old_mountain_size_km']],
  ],
  climate: [
    ['Rain and wind', ['global_precip_mm', 'orographic', 'monsoon', 'thermal_wind', 'mountain_blocking', 'foehn']],
    ['Temperature', ['lapse_rate_c_per_km', 'plateau_lapse_c_per_km', 'heat_diffusion', 'continental_cooling', 'dry_heat']],
    ['Sea influence', ['ocean_current_c', 'maritime_reach_km', 'sea_air_blocking']],
    ['Solver', ['climate_level', 'moisture_passes']],
  ],
  hydrology: [
    ['Rivers', ['river_threshold_m3s', 'width_coeff', 'width_exponent', 'min_river_length_km', 'channel_loss']],
    ['Erosion', ['erosion_passes', 'erosion_strength', 'thermal_passes', 'talus_m_per_km']],
    ['Lakes and basins', ['lake_min_depth_m', 'breach_depth_m', 'open_water_evap', 'inland_sea_max_mkm2', 'lake_climate_feedback']],
  ],
  habitability: [
    ['Reach of water', ['river_reach_km', 'coast_reach_km']],
    ['Barriers', ['barrier_ridge', 'barrier_mountain', 'barrier_river', 'barrier_desert', 'barrier_ice', 'barrier_marsh']],
    ['Border and backbone rivers', ['river_border_width_m', 'river_border_habitability', 'backbone_max_precip_mm']],
    ['Springs and oases', ['groundwater_recharge', 'groundwater_reach_km', 'spring_flux_m3s', 'spring_max_precip_mm', 'spring_habitability']],
  ],
  states: [
    ['Size', ['state_area_km2', 'min_state_area_km2', 'habitability_density', 'size_variation']],
    ['Borders and seas', ['barrier_weight', 'sea_crossing', 'island_state_km2']],
    ['Regions and continents', ['states_per_region', 'continent_min_mkm2']],
  ],
  provinces: [
    ['Land provinces', ['province_area_km2', 'sparse_province_area_km2', 'min_province_area_km2', 'barrier_weight', 'lloyd_passes']],
    ['Wasteland', ['wasteland_habitability', 'wasteland_elev_m', 'wasteland_area_km2']],
    ['Seas and lakes', ['coastal_band_km', 'shelf_depth_m', 'coastal_sea_km2', 'shelf_sea_km2', 'open_sea_km2', 'lake_province_km2', 'max_strait_km']],
  ],
  cultures: [
    ['Time and people', ['ticks', 'years_per_tick', 'initial_bands', 'max_bands', 'density_per_km2']],
    ['Contact and change', ['contact_scale_km', 'homophily', 'conformity', 'drift', 'barrier_weight', 'sea_cost']],
    ['Telling cultures apart', ['culture_resolution', 'group_resolution', 'persistence']],
    ['Towns in dry land', ['caravan_people', 'mining_people', 'irrigation_share']],
  ],
  nations: [
    ['Start and end', ['start_year', 'start_date', 'initial_nations', 'initial_size']],
    ['Time steps', ['months_per_step', 'step_year_1', 'months_per_step_1', 'step_year_2', 'months_per_step_2']],
    ['Growth and breakup', ['found_population', 'found_rate', 'expansion_rate', 'culture_weight', 'barrier_weight', 'reach_km', 'overseas_km', 'collapse_rate', 'assimilation']],
    ['Eras and institutions', ['gunpowder_year', 'shipping_year', 'industrial_year', 'fertilizer_year', 'motor_year', 'air_year', 'institution_spread', 'institution_share', 'institution_candidates', 'fertilizer_boost', 'tech_lead_years', 'tech_spread']],
    ['Money and transport', ['tax', 'road_cost', 'rail_cost', 'road_every_years', 'railway_every_years', 'transfer_km', 'railway_cities', 'port_quality', 'port_people']],
    ['Cities and war', ['capital_pull', 'capital_years', 'station_people', 'migration', 'war_sack', 'war_devastation', 'recovery']],
  ],
};

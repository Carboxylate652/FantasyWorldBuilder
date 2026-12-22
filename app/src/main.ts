import './style.css';
import * as api from './api';
import { Grid, angle, eastNorth, fromLatLon, toLatLon, type Vec3 } from './grid';
import { BOUNDARY, DEPOSITS, ERA_NAMES, INSTITUTION_NAMES, KOPPEN, LAYERS, MONTHS, TERRAIN, TRADE_GOODS, colorize, cultureColor, groupColor, hillshade, nationColor, plateColor, sketchColor, stateColor, type LayerId, type Legend } from './layers';
import { Renderer, type LineSet, type RibbonSet } from './render';
import { Noise, SCATTER_STREAM, scatterOctaves, scatterWeight } from './noise';
import { EDITOR_TOOLS, LIVE_STEPS, SECTIONS, STAGE2_START, STAGES, STAGE_ENDS, STEPS, TOOLS, TOOL_ICONS, type Param, type StepUI, type ToolId } from './schema';
import { icon } from './icons';
import { $, askConfirm, askText, closePopover, dialogOpen, h, iconButton, keepFocus, menu, openDialog, popoverOpen, toast, togglePopover, type Child, type MenuItem } from './ui';

// ------------------------------------------------------------------ state

/** States, regions, continents, provinces and straits of the latest run, plus
 *  cultures when they are up to date, indexed by id. */
type Political = {
  states: any[]; regions: any[]; continents: any[]; provinces: any[]; adjacencies: any[];
  cultures: any[]; groups: any[]; events: any[];
  nations: any[]; nationEvents: any[]; railways: any[]; cityPins: any[];
  byState: Map<number, any>; byRegion: Map<number, any>; byProv: Map<number, any>; byCont: Map<number, any>;
  byCulture: Map<number, any>; byGroup: Map<number, any>; byNation: Map<number, any>;
};

type StepStatus = { key: string; title: string; state: 'done' | 'stale' | 'empty'; millis: number; meta: any };
type Status = {
  steps: StepStatus[];
  params: any;
  /** Default parameters, for the marks and resets of changed settings. */
  defaults?: any;
  edits: {
    elevation_import: any | null; province_import: any | null; auto_base: boolean; sketch_base: 'generated' | 'ocean' | 'drawing'; sketch_strokes: number; pins: any[]; arrows: any[];
    plate_strokes: number; elevation_strokes: number; biome_strokes: number; barrier_strokes: number; state_strokes: number; province_strokes: number;
    site_pins: number; sites: { lat: number; lon: number; population: number }[];
    fertility_strokes: number; attraction_strokes: number; band_pins: { lat: number; lon: number; bands: number }[];
    culture_edits?: number;
    nation_seeds?: { lat: number; lon: number; size: number; name: string }[];
  };
  grid: { level: number; cells: number; spacing_km: number };
  path: string | null;
  can_undo: boolean;
  can_redo: boolean;
  dirty: boolean;
  override_edits: number;
  /** A Stage 3 or 4 simulation running step by step. */
  live: { stage: string; position: number; month?: number | null; end: number; unit: string; done: boolean } | null;
};

type Asset = { name: string; url: string; size: number; sha256: string | null };
type Release = { tag: string; version: string; name: string; url: string; prerelease: boolean; published_at: string; notes: string; installer: Asset | null; portable: Asset | null };
type UpdateCheck = { current: string; include_prereleases: boolean; latest: Release | null; update_available: boolean; installed: boolean };

const S = {
  status: null as Status | null,
  grid: null as Grid | null,
  layer: 'sketch' as LayerId,
  month: null as number | null,
  tool: 'navigate' as ToolId,
  brush: { radius_km: 400, strength: 1, hardness: 0.5, scatter: 0.7, grain_km: 250 },
  toolValue: {} as Record<string, number>,
  pinKind: 'auto',
  openStep: 'sketch',
  /** Stage shown in the side panel, and the step last open in each. */
  stage: 1,
  lastStep: { 1: 'sketch', 2: 'states' } as Record<number, string>,
  /** Foldable groups and explanations the user opened or closed. */
  sections: new Map<string, boolean>(),
  sideHidden: false,
  introHidden: false,
  /** A directive field waiting for a click on the map. */
  pick: null as { key: string; kind: string; many: boolean } | null,
  /** Map editor toolbar shown (province, state and goods tools). */
  editor: false,
  /** Version of this build and the last update check. */
  version: '',
  update: null as UpdateCheck | null,
  overlays: {
    rivers: true, wind: false, motion: false, edits: true, borders: false,
    /** Reference latitudes (remembered between sessions). */
    latitudes: (() => { try { return localStorage.getItem('fwm.latitudes') !== '0'; } catch { return true; } })(),
  },
  political: null as Political | null,
  exag: 0,
  autoRun: true,
  busy: false,
  cache: new Map<string, api.FieldData | null>(),
  shade: null as Float32Array | null,
  colors: null as Uint8Array | null,
  legend: null as Legend | null,
};

let R: Renderer;

// ------------------------------------------------------------------ boot

async function boot() {
  document.body.innerHTML = '';
  applyTheme();
  document.body.append(
    h('header', { id: 'topbar' }),
    h('div', { id: 'body' },
      h('aside', { id: 'side', 'aria-label': 'Stages and steps' },
        h('div', { id: 'stages', role: 'tablist', 'aria-label': 'Stages' }),
        h('div', { id: 'steps' }),
        h('div', { id: 'simpanel', hidden: true })),
      h('main', { id: 'viewport' },
        h('canvas', { id: 'canvas', 'aria-label': 'Map of the world' }),
        h('div', { id: 'hud' },
          h('div', { class: 'hud-left' }, h('div', { id: 'toolbar', role: 'toolbar', 'aria-label': 'Tools', hidden: true }), h('div', { id: 'brushbar', hidden: true })),
          h('div', { class: 'hud-mid' }, h('div', { id: 'pickbar' }), h('div', { id: 'progress', role: 'status' }), h('div', { id: 'toast', role: 'status' })),
          h('div', { class: 'hud-right' },
            h('div', { class: 'mapcard' }, h('div', { id: 'viewbar' }), h('div', { id: 'legend' })),
            h('div', { id: 'inspector' }),
            h('div', { id: 'zoom' }, iconButton('minus', 'Zoom out', () => zoomBy(1.35), {}, '−'), iconButton('home', 'Reset the view', resetView, {}, '0'), iconButton('plus', 'Zoom in', () => zoomBy(1 / 1.35), {}, '+')))),
      ),
    ),
    h('footer', { id: 'statusbar' }, h('span', { id: 'infotags', role: 'group', 'aria-label': 'Details to show' }), h('span', { id: 'hover' }, HOVER_HINT)),
  );
  try {
    R = new Renderer($('#canvas') as HTMLCanvasElement);
  } catch (e) {
    toast(`The map needs WebGL 2, which is not available here. ${e}`, true);
    return;
  }
  HOME.dist = R.dist;
  bindCanvas();
  bindKeys();
  renderInfoTags();
  // Handle for debugging from the devtools console.
  (window as any).fwm = { R, S };
  try {
    await refreshStatus();
  } catch (e) {
    $('#steps').append(h('div', { class: 'error' },
      h('b', {}, 'Cannot reach the world engine. '),
      api.isTauri ? String(e) : h('span', {}, 'Start it with ', h('code', {}, 'worldgen serve --static app/dist'), '.')));
    return;
  }
  loadGuidePrefs();
  void startupUpdateCheck();
  // A fresh session: generate the sketch so there is something to look at.
  if (S.status!.steps[1].state === 'empty') await run('sketch');
}

/** Colours of the interface: dark (default), light or as the system. */
type Theme = 'dark' | 'light' | 'system';
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
function theme(): Theme {
  try { const t = localStorage.getItem('fwm.theme'); return t === 'light' || t === 'system' ? t : 'dark'; } catch { return 'dark'; }
}
function applyTheme() {
  const t = theme();
  document.documentElement.dataset.theme = t === 'system' ? (systemDark.matches ? 'dark' : 'light') : t;
  if (R) { R.updateTheme(); R.requestDraw(); }
}
systemDark.addEventListener('change', applyTheme);

const HOVER_HINT = 'Point at the map for details; click a place to pin them.';

// ------------------------------------------------------------------ status & data

let cacheGen = 0;
let layerGen = 0;
let overlayGen = 0;
let reliefUploadedGen = -1;

function isBusy(): boolean {
  return S.busy || SIM.busy || SIM.guide.running;
}

function resetHover() {
  clearTimeout(hoverTimer);
  hoverCell = -1;
  lastProbe = null;
  pinned = null;
  renderInspector();
  const el = document.querySelector('#hover');
  if (el) {
    el.textContent = HOVER_HINT;
    el.removeAttribute('title');
  }
}

async function ensureReliefUploaded() {
  if (S.exag <= 0 || reliefUploadedGen === cacheGen || !S.status) return;
  const gen = cacheGen;
  const elev = await getField('elevation');
  if (!elev || gen !== cacheGen) return;
  const R0 = S.status.params.planet.radius_km * 1000;
  R.setRelief(Float32Array.from(elev.values as Float32Array, (e) => e / R0));
  reliefUploadedGen = gen;
}

async function updateReliefExag(withOverlays: boolean) {
  R.setExag(S.exag);
  if (S.exag > 0) await ensureReliefUploaded();
  if (withOverlays) await refreshOverlays();
}

async function refreshStatus(st?: Status) {
  S.status = st ?? (await api.json<Status>('status'));
  if (!S.grid || S.grid.n !== S.status.grid.cells) {
    S.grid = new Grid(await api.bin('grid'));
    R.setGrid(S.grid);
    S.cache.clear();
    cacheGen++;
    reliefUploadedGen = -1;
    resetHover();
  }
  renderTopbar();
  renderSteps();
  renderToolbar();
  renderSim();
  await refreshLayer();
  refreshPlaces();
}

function invalidate() {
  cacheGen++;
  reliefUploadedGen = -1;
  S.cache.clear();
  S.shade = null;
  S.political = null;
}

async function political(): Promise<Political | null> {
  if (S.political) return S.political;
  const st = S.status?.steps;
  if (!st || (st[STAGE2_START + 1]?.state === 'empty' && st[STAGE2_START + 2]?.state === 'empty')) return null;
  const gen = cacheGen;
  try {
    const t = await api.json('political');
    if (!t) return null;
    const idx = (a: any[] | undefined) => new Map<number, any>((a ?? []).map((x) => [x.id, x]));
    const pol: Political = {
      states: t.states ?? [], regions: t.regions ?? [], continents: t.continents ?? [], provinces: t.provinces ?? [], adjacencies: t.adjacencies ?? [],
      cultures: t.cultures ?? [], groups: t.culture_groups ?? [], events: t.culture_events ?? [],
      nations: t.nations ?? [], nationEvents: t.nation_events ?? [], railways: t.railways ?? [], cityPins: t.city_pins ?? [],
      byState: idx(t.states), byRegion: idx(t.regions), byProv: idx(t.provinces), byCont: idx(t.continents),
      byCulture: idx(t.cultures), byGroup: idx(t.culture_groups), byNation: idx(t.nations),
    };
    if (gen === cacheGen) S.political = pol;
    return pol;
  } catch {
    return null;
  }
}

async function getField(name: string, month: number | null = null): Promise<api.FieldData | null> {
  const key = `${name}|${month}`;
  if (S.cache.has(key)) return S.cache.get(key)!;
  const gen = cacheGen;
  const data = await api.field(name, month ?? undefined);
  if (gen === cacheGen) S.cache.set(key, data);
  return data;
}

async function refreshLayer() {
  const g = S.grid;
  if (!g || !S.status) return;
  const gen = ++layerGen;
  const layer = S.layer;
  const month = S.month;
  const def = LAYERS.find((l) => l.id === layer)!;
  const f: Record<string, ArrayLike<number>> = {};
  let stale = false;
  let missing = false;
  for (const name of def.fields) {
    // The drawing outline belongs to worlds grown from a drawing only.
    if (name === 'drawing' && S.status.edits.sketch_base !== 'drawing') continue;
    const d = await getField(name, def.monthly && ['temp', 'precip', 'wind_u', 'wind_v'].includes(name) ? month : null);
    if (gen !== layerGen || S.grid !== g) return;
    if (d) {
      f[name] = d.values;
      stale ||= d.stale;
    } else if (name === def.fields[0]) missing = true;
  }
  if (!S.shade && f['elevation']) S.shade = hillshade(g, f['elevation'], S.status.params.planet.radius_km);
  let colors: Uint8Array;
  let legend: Legend;
  if (missing) {
    // Fall back to whatever relief exists so the globe is never blank.
    const e = await getField('elevation');
    const sk = e ? null : await getField('sketch');
    if (gen !== layerGen || S.grid !== g) return;
    const fb = e ? colorize('elevation', g, { elevation: e.values }, S.shade, null) : colorize('sketch', g, { sketch: sk?.values }, null, null);
    colors = fb.rgba;
    legend = { title: def.label };
  } else {
    const r = colorize(layer, g, f, S.shade, month);
    colors = r.rgba;
    legend = r.legend;
  }
  S.colors = colors;
  S.legend = legend;
  R.smooth = def.smooth;
  R.setColors(S.colors);
  await ensureReliefUploaded();
  if (gen !== layerGen || S.grid !== g) return;
  R.setExag(S.exag);
  renderLegend(stale);
  await refreshOverlays();
}

function stepOfLayer(id: LayerId): string {
  const m: Record<string, string> = {
    sketch: 'Continent sketch', plates: 'Plates', crust: 'Plates', boundaries: 'Tectonic relief', elevation: 'Tectonic relief',
    stress: 'Tectonic relief', old_relief: 'Tectonic relief', ocean_age: 'Tectonic relief', temperature: 'Climate', precipitation: 'Climate', wind: 'Climate', continentality: 'Climate',
    currents: 'Climate', foehn: 'Climate', discharge: 'Hydrology & erosion', erosion: 'Hydrology & erosion', koppen: 'Biomes', terrain: 'Biomes',
    habitability: 'Habitability & barriers', barrier: 'Habitability & barriers', springs: 'Habitability & barriers', states: 'States', regions: 'States', provinces: 'Provinces',
    resources: 'Provinces',
    cultures: 'Cultures', culture_groups: 'Cultures', population: 'Cultures', attraction: 'Cultures',
    nations: 'Nations & history', railways: 'Nations & history', transport: 'Nations & history', eras: 'Nations & history',
    institutions: 'Nations & history', realms: 'Nations & history', city_growth: 'Nations & history',
  };
  return m[id] ?? id;
}

// ------------------------------------------------------------------ overlays

function surface(p: Vec3, lift = 0.002): number[] {
  const k = 1 + lift;
  return [p[0] * k, p[1] * k, p[2] * k];
}

class Lines {
  g: number[] = [];
  f: number[] = [];
  c: number[] = [];
  seg(a: Vec3, b: Vec3, col: [number, number, number, number], lift = 0.002, la = 0, lb = 0) {
    this.g.push(...surface(a, lift + la), ...surface(b, lift + lb));
    const [lat1, lon1] = toLatLon(a);
    let [lat2, lon2] = toLatLon(b);
    if (lon2 - lon1 > Math.PI) lon2 -= 2 * Math.PI;
    if (lon2 - lon1 < -Math.PI) lon2 += 2 * Math.PI;
    this.f.push(lon1, lat1, 0, lon2, lat2, 0);
    this.c.push(...col, ...col);
  }
  sets(): [LineSet, LineSet] {
    const count = this.g.length / 3;
    const color = new Float32Array(this.c);
    return [{ pos: new Float32Array(this.g), color, count }, { pos: new Float32Array(this.f), color, count }];
  }
}

function offset(p: Vec3, e: Vec3, n: Vec3, de: number, dn: number): Vec3 {
  const q: Vec3 = [p[0] + e[0] * de + n[0] * dn, p[1] + e[1] * de + n[1] * dn, p[2] + e[2] * de + n[2] * dn];
  const l = Math.hypot(...q);
  return [q[0] / l, q[1] / l, q[2] / l];
}

function arrow(L: Lines, p: Vec3, de: number, dn: number, col: [number, number, number, number]) {
  const [e, n] = eastNorth(p);
  const q = offset(p, e, n, de, dn);
  L.seg(p, q, col);
  const len = Math.hypot(de, dn);
  if (len < 1e-6) return;
  const ue = de / len, un = dn / len;
  const hl = len * 0.35;
  for (const s of [1, -1]) {
    const be = -ue * 0.8 + s * -un * 0.5, bn = -un * 0.8 + s * ue * 0.5;
    L.seg(q, offset(q, e, n, be * hl, bn * hl), col);
  }
}

/** Reference latitudes: the equator (solid) and 30° and 60° north and south (dashed). */
const LATITUDES_DEG = [0, 30, -30, 60, -60];

function drawLatitudes(elev: ArrayLike<number> | undefined) {
  if (!S.overlays.latitudes || !S.grid) {
    R.setGraticule(null, null);
    return;
  }
  const g = S.grid;
  const R0 = S.status!.params.planet.radius_km * 1000;
  let hint: number | undefined;
  // With relief exaggeration on the globe, keep the line above the raised land around it.
  const lift = (p: Vec3) => {
    if (!elev || S.exag <= 0) return 0;
    const c = g.nearest(p, hint);
    hint = c;
    let m = Math.max(0, elev[c]);
    for (const j of g.neighbors(c)) m = Math.max(m, elev[j]);
    return (S.exag * m) / R0;
  };
  const L = new Lines();
  const step = 0.5; // degrees of longitude per segment
  for (const lat of LATITUDES_DEG) {
    const equator = lat === 0;
    const col: [number, number, number, number] = equator ? [1, 1, 1, 0.6] : [1, 1, 1, 0.42];
    for (let lon = -180; lon < 180; lon += step) {
      // Dashes of 3° with 2° gaps, except on the equator.
      if (!equator && (lon + 180) % 5 >= 3) continue;
      const a = fromLatLon((lat * Math.PI) / 180, (lon * Math.PI) / 180);
      const b = fromLatLon((lat * Math.PI) / 180, ((lon + step) * Math.PI) / 180);
      L.seg(a, b, col, 0.0018, lift(a), lift(b));
    }
  }
  const [gl3, fl] = L.sets();
  R.setGraticule(gl3, fl);
}

async function refreshOverlays() {
  const g = S.grid;
  if (!g || !S.status) return;
  const gen = ++overlayGen;
  const stale = () => gen !== overlayGen || S.grid !== g;
  const exagLift = (i: number, elev: ArrayLike<number> | undefined) =>
    elev && S.exag > 0 ? (S.exag * Math.max(0, elev[i])) / (S.status!.params.planet.radius_km * 1000) : 0;

  const latElev = S.overlays.latitudes && S.exag > 0 ? (await getField('elevation'))?.values : undefined;
  if (stale()) return;
  drawLatitudes(latElev);

  // Rivers run along cell edges, from cell corner to cell corner (where the
  // borders are drawn), as ribbons whose on-screen width follows the real
  // bankfull width (log scale: ~0.8 px for a 60 m stream, ~5 px for a 2 km great river).
  const width = S.overlays.rivers ? await getField('river_seg_width') : null;
  if (stale()) return;
  const to = width ? await getField('river_to') : null;
  if (stale()) return;
  const elevF = width || S.layer === 'barrier' ? (await getField('elevation'))?.values : undefined;
  if (stale()) return;
  if (width && to && !width.stale) {
    const wv = width.values, tv = to.values;
    const segs: number[] = [];
    for (let t = 0; t < g.t; t++) if (wv[t] > 0 && tv[t] >= 0) segs.push(t);
    const [gl3, fl] = cornerRibbons(g, segs, tv, elevF, (t) => {
      const k = Math.min(1, Math.max(0, Math.log(wv[t] / 60) / Math.log(2000 / 60)));
      return [0.8 + 4.2 * k, [0.32 - 0.22 * k, 0.58 - 0.3 * k, 0.95 - 0.15 * k, 0.85 + 0.15 * k]];
    });
    R.setRibbons('rivers', gl3, fl);
  } else R.setRibbons('rivers', null, null);

  // On the barrier layer: border rivers (red) and backbone rivers (green) on their edges.
  const roles = S.layer === 'barrier' ? await getField('river_seg_role') : null;
  if (stale()) return;
  const rto = roles ? await getField('river_to') : null;
  if (stale()) return;
  if (roles && rto && !roles.stale) {
    const rv = roles.values, tv = rto.values;
    const segs: number[] = [];
    for (let t = 0; t < g.t; t++) if (rv[t] > 0 && tv[t] >= 0) segs.push(t);
    const [gl3, fl] = cornerRibbons(g, segs, tv, elevF, (t) => [7, rv[t] === 1 ? [0.92, 0.24, 0.2, 1] : [0.24, 0.82, 0.47, 1]]);
    R.setRibbons('river_roles', gl3, fl);
  } else R.setRibbons('river_roles', null, null);

  // Winds (sampled on the first 2,562 cells = the level-4 sub-grid)
  if (S.overlays.wind) {
    try {
      const limit = Math.min(g.n, 2562);
      const w = new Float32Array(await api.bin('wind', { month: S.month ?? 0, limit }));
      if (stale()) return;
      const L = new Lines();
      const m = Math.min(limit, Math.floor(w.length / 2));
      // Winds arrive in m/s; ~8 m/s draws about as long as a grid-4 cell spacing.
      for (let i = 0; i < m; i++) arrow(L, g.p(i), w[i * 2] * 0.0045, w[i * 2 + 1] * 0.0045, [1, 1, 1, 0.75]);
      const [a, b] = L.sets();
      R.setOverlay('wind', a, b);
    } catch {
      if (stale()) return;
      R.setOverlay('wind', null, null);
    }
  } else R.setOverlay('wind', null, null);

  // Plate motion
  const ve = S.overlays.motion ? await getField('vel_e') : null;
  if (stale()) return;
  const vn = ve ? await getField('vel_n') : null;
  if (stale()) return;
  if (ve && vn) {
    const L = new Lines();
    const m = Math.min(g.n, 2562);
    for (let i = 0; i < m; i++) arrow(L, g.p(i), ve.values[i] * 0.0006, vn.values[i] * 0.0006, [1, 0.95, 0.5, 0.9]);
    const [a, b] = L.sets();
    R.setOverlay('motion', a, b);
  } else R.setOverlay('motion', null, null);

  // Political borders, drawn along cell edges: province hairlines in the
  // state and province layers, state (or region) borders as 2 px ribbons, and
  // state borders over any other layer with the Borders overlay.
  const lay = S.layer;
  const political = lay === 'states' || lay === 'provinces' || lay === 'regions';
  const cultural = lay === 'cultures' || lay === 'culture_groups';
  const national = lay === 'nations' || lay === 'railways' || lay === 'transport' || lay === 'eras' || lay === 'institutions';
  const stf = lay === 'realms' ? await getField('realm') : national ? await getField('owner') : cultural ? await getField('culture_group') : political || S.overlays.borders ? await getField('state') : null;
  if (stale()) return;
  if (stf && !stf.stale) {
    const L = new Lines();
    // Culture layers: culture borders as hairlines, group borders as ribbons.
    if (lay === 'cultures') {
      const cu = await getField('culture');
      if (stale()) return;
      if (cu) for (const [a, b] of cellEdges(g, cu.values, (x, y) => x > 0 && y > 0)) L.seg(a, b, [0.05, 0.05, 0.05, 0.45], 0.0024);
    }
    if (lay === 'states' || lay === 'provinces') {
      const pv = await getField('province'), pk = await getField('province_kind');
      if (stale()) return;
      if (pv && pk) {
        for (const [a, b, i, j] of cellEdges(g, pv.values, () => true)) {
          const sea = pk.values[i] >= 2 && pk.values[j] >= 2;
          L.seg(a, b, sea ? [0.65, 0.8, 1, 0.3] : [0.05, 0.05, 0.05, lay === 'provinces' ? 0.55 : 0.3], 0.0024);
        }
      }
    }
    const main = lay === 'regions' ? await getField('region') : stf;
    if (stale()) return;
    if (lay === 'regions') for (const [a, b] of cellEdges(g, stf.values, (x, y) => x > 0 && y > 0)) L.seg(a, b, [0.05, 0.05, 0.05, 0.35], 0.0024);
    const [la, lb] = L.sets();
    R.setOverlay('borders', la, lb);
    const segs = main ? cellEdges(g, main.values, (x, y) => x > 0 && y > 0) : [];
    const elev = (await getField('elevation'))?.values;
    if (stale()) return;
    const mk = (): RibbonSet => ({ a: new Float32Array(segs.length * 3), b: new Float32Array(segs.length * 3), width: new Float32Array(segs.length).fill(1.7), color: new Float32Array(segs.length * 4), count: segs.length });
    const gl3 = mk(), fl = mk();
    segs.forEach(([a, b, i, j], k) => {
      const lift = 0.0026 + Math.max(exagLift(i, elev), exagLift(j, elev));
      gl3.a.set(surface(a, lift), k * 3); gl3.b.set(surface(b, lift), k * 3);
      const [la1, lo1] = toLatLon(a);
      let [la2, lo2] = toLatLon(b);
      if (lo2 - lo1 > Math.PI) lo2 -= 2 * Math.PI;
      if (lo2 - lo1 < -Math.PI) lo2 += 2 * Math.PI;
      fl.a.set([lo1, la1, 0], k * 3); fl.b.set([lo2, la2, 0], k * 3);
      gl3.color.set([0.06, 0.06, 0.06, 0.92], k * 4); fl.color.set([0.06, 0.06, 0.06, 0.92], k * 4);
    });
    R.setRibbons('borders', gl3, fl);
  } else {
    R.setOverlay('borders', null, null);
    R.setRibbons('borders', null, null);
  }

  drawEditMarkers();
  await drawTransportIcons(gen);
}

/** Icons over the map in the Transport and Railways layers (stations,
 *  junctions, ports, airports at their province's centre), and the candidate
 *  birthplaces of an institution waiting for the user's choice (gold stars). */
async function drawTransportIcons(gen: number) {
  const lay = S.layer;
  const P = S.political;
  const L = new Lines();
  let any = false;
  type C4 = [number, number, number, number];
  const icon = (c: Vec3, kind: number, slot: number, count: number) => {
    const [e, n] = eastNorth(c);
    const r = 0.0065;
    const dx = (slot - (count - 1) / 2) * 2.6 * r;
    const at = (x: number, y: number) => offset(c, e, n, dx + x, y);
    const line = (x1: number, y1: number, x2: number, y2: number, col: C4, w = 0.0035) => L.seg(at(x1, y1), at(x2, y2), col, w);
    if (kind === 0) {
      // Station: a filled red square.
      for (let k = -2; k <= 2; k++) line(-r * 0.7, (k * r) / 3, r * 0.7, (k * r) / 3, [0.8, 0.12, 0.12, 1]);
    } else if (kind === 1) {
      // Junction: a blue diamond, filled.
      for (let k = -3; k <= 3; k++) { const y = (k * r) / 3; const w = r * (1 - Math.abs(k) / 3); line(-w, y, w, y, [0.12, 0.35, 0.86, 1]); }
    } else if (kind === 2) {
      // Port: an anchor (ring, shank, stock, flukes).
      const col: C4 = [0.08, 0.35, 0.67, 1];
      for (let k = 0; k < 8; k++) { const a1 = (k / 8) * 2 * Math.PI, a2 = ((k + 1) / 8) * 2 * Math.PI; line(Math.cos(a1) * r * 0.25, r * 0.75 + Math.sin(a1) * r * 0.25, Math.cos(a2) * r * 0.25, r * 0.75 + Math.sin(a2) * r * 0.25, col, 0.0025); }
      line(0, r * 0.5, 0, -r, col); line(-r * 0.45, r * 0.25, r * 0.45, r * 0.25, col);
      line(0, -r, -r * 0.7, -r * 0.4, col); line(0, -r, r * 0.7, -r * 0.4, col);
    } else {
      // Airport: a plane (fuselage, wings, tail).
      const col: C4 = [0.55, 0.16, 0.67, 1];
      line(0, -r, 0, r, col); line(-r, r * 0.1, r, r * 0.1, col); line(-r * 0.45, -r * 0.8, r * 0.45, -r * 0.8, col);
    }
  };
  if ((lay === 'transport' || lay === 'railways') && P) {
    const [pf, rw, pt, ap] = await Promise.all(['province', 'railway', 'port', 'airport'].map((x) => getField(x)));
    if (gen !== overlayGen) return;
    if (pf && !pf.stale) {
      const flags = new Map<number, number>();
      for (let i = 0; i < pf.values.length; i++) {
        const id = pf.values[i];
        if (!id) continue;
        let b = 0;
        const r = rw ? rw.values[i] : 0;
        if (r === 2) b |= 1;
        if (r === 3) b |= 2;
        if (lay === 'transport' && pt && pt.values[i] === 2) b |= 4;
        if (lay === 'transport' && ap && ap.values[i] === 1) b |= 8;
        if (b) flags.set(id, (flags.get(id) ?? 0) | b);
      }
      for (const [id, b] of flags) {
        const p = P.byProv.get(id);
        if (!p?.center) continue;
        const c = fromLatLon((p.center[0] * Math.PI) / 180, (p.center[1] * Math.PI) / 180);
        const kinds = [b & 2 ? 1 : b & 1 ? 0 : -1, b & 4 ? 2 : -1, b & 8 ? 3 : -1].filter((k) => k >= 0);
        kinds.forEach((k, slot) => icon(c, k, slot, kinds.length));
        any = true;
      }
    }
  }
  for (const cand of SIM.state?.pending_institution?.candidates ?? []) {
    if (!cand.at) continue;
    const c = fromLatLon((cand.at[0] * Math.PI) / 180, (cand.at[1] * Math.PI) / 180);
    const [e, n] = eastNorth(c);
    const col: C4 = [1, 0.82, 0.1, 1];
    for (let k = 0; k < 5; k++) {
      const a1 = (k / 5) * 2 * Math.PI + Math.PI / 2, a2 = (((k + 2) % 5) / 5) * 2 * Math.PI + Math.PI / 2;
      L.seg(offset(c, e, n, Math.cos(a1) * 0.018, Math.sin(a1) * 0.018), offset(c, e, n, Math.cos(a2) * 0.018, Math.sin(a2) * 0.018), col, 0.004);
    }
    any = true;
  }
  if (gen !== overlayGen) return;
  if (any) {
    const [a, b] = L.sets();
    R.setOverlay('transport', a, b);
  } else R.setOverlay('transport', null, null);
}

/** Position of cell corner t (the centroid of its triangle, as the renderer draws it). */
function cornerPos(g: Grid, t: number): Vec3 {
  const [p, q, r] = [g.p(g.tris[t * 3]), g.p(g.tris[t * 3 + 1]), g.p(g.tris[t * 3 + 2])];
  const s: Vec3 = [p[0] + q[0] + r[0], p[1] + q[1] + r[1], p[2] + q[2] + r[2]];
  const l = Math.hypot(...s);
  return [s[0] / l, s[1] / l, s[2] / l];
}

/** Globe and flat ribbons for river segments from corner t to corner to[t];
 *  `style` gives each segment's width (px) and colour. */
function cornerRibbons(g: Grid, segs: number[], to: ArrayLike<number>, elev: ArrayLike<number> | undefined, style: (t: number) => [number, number[]]): [RibbonSet, RibbonSet] {
  const mk = (): RibbonSet => ({ a: new Float32Array(segs.length * 3), b: new Float32Array(segs.length * 3), width: new Float32Array(segs.length), color: new Float32Array(segs.length * 4), count: segs.length });
  const gl3 = mk(), fl = mk();
  const R0 = S.status!.params.planet.radius_km * 1000;
  const lift = (t: number) => {
    if (!elev || S.exag <= 0) return 0.0025;
    const e = (Math.max(0, elev[g.tris[t * 3]]) + Math.max(0, elev[g.tris[t * 3 + 1]]) + Math.max(0, elev[g.tris[t * 3 + 2]])) / 3;
    return 0.0025 + (S.exag * e) / R0;
  };
  segs.forEach((t, k) => {
    const u = to[t];
    const [px, col] = style(t);
    const ca = cornerPos(g, t), cb = cornerPos(g, u);
    gl3.a.set(surface(ca, lift(t)), k * 3); gl3.b.set(surface(cb, lift(u)), k * 3);
    const [la, loa] = toLatLon(ca);
    let [lb, lob] = toLatLon(cb);
    if (lob - loa > Math.PI) lob -= 2 * Math.PI;
    if (lob - loa < -Math.PI) lob += 2 * Math.PI;
    fl.a.set([loa, la, 0], k * 3); fl.b.set([lob, lb, 0], k * 3);
    gl3.width[k] = fl.width[k] = px;
    gl3.color.set(col, k * 4); fl.color.set(col, k * 4);
  });
  return [gl3, fl];
}

/** Cell-edge segments between neighbouring cells whose values differ (and pass `keep`):
 *  [start, end, cell i, cell j], each edge running between the two triangle centres. */
function cellEdges(g: Grid, v: ArrayLike<number>, keep: (a: number, b: number) => boolean): [Vec3, Vec3, number, number][] {
  const out: [Vec3, Vec3, number, number][] = [];
  const isNb = (a: number, b: number) => { for (let k = g.off[a]; k < g.off[a + 1]; k++) if (g.nbr[k] === b) return true; return false; };
  const mid = (a: number, b: number, c: number): Vec3 => {
    const [p, q, r] = [g.p(a), g.p(b), g.p(c)];
    const s: Vec3 = [p[0] + q[0] + r[0], p[1] + q[1] + r[1], p[2] + q[2] + r[2]];
    const l = Math.hypot(...s);
    return [s[0] / l, s[1] / l, s[2] / l];
  };
  for (let i = 0; i < g.n; i++) {
    for (let k = g.off[i]; k < g.off[i + 1]; k++) {
      const j = g.nbr[k];
      if (j < i || v[j] === v[i] || !keep(v[i], v[j])) continue;
      let c1 = -1, c2 = -1;
      for (let kk = g.off[i]; kk < g.off[i + 1]; kk++) {
        const c = g.nbr[kk];
        if (c !== j && isNb(j, c)) { if (c1 < 0) c1 = c; else c2 = c; }
      }
      if (c2 >= 0) out.push([mid(i, j, c1), mid(i, j, c2), i, j]);
    }
  }
  return out;
}

function drawEditMarkers() {
  const st = S.status!;
  if (!S.overlays.edits) {
    R.setOverlay('edits', null, null);
    return;
  }
  const L = new Lines();
  for (const pin of st.edits.pins) {
    const p = fromLatLon((pin.lat * Math.PI) / 180, (pin.lon * Math.PI) / 180);
    const [e, n] = eastNorth(p);
    const r = 0.02;
    const col: [number, number, number, number] = pin.kind === 'oceanic' ? [0.4, 0.8, 1, 1] : pin.kind === 'continental' ? [1, 0.7, 0.3, 1] : [1, 1, 1, 1];
    for (let k = 0; k < 12; k++) {
      const a1 = (k / 12) * 2 * Math.PI, a2 = ((k + 1) / 12) * 2 * Math.PI;
      L.seg(offset(p, e, n, Math.cos(a1) * r, Math.sin(a1) * r), offset(p, e, n, Math.cos(a2) * r, Math.sin(a2) * r), col, 0.004);
    }
    L.seg(offset(p, e, n, -r * 0.5, 0), offset(p, e, n, r * 0.5, 0), col, 0.004);
    L.seg(offset(p, e, n, 0, -r * 0.5), offset(p, e, n, 0, r * 0.5), col, 0.004);
  }
  for (const s of st.edits.sites ?? []) {
    const p = fromLatLon((s.lat * Math.PI) / 180, (s.lon * Math.PI) / 180);
    const [e, n] = eastNorth(p);
    const r = 0.018;
    const col: [number, number, number, number] = [1, 0.25, 0.8, 1];
    const pts = [[0, r], [r, 0], [0, -r], [-r, 0], [0, r]];
    for (let k = 0; k < 4; k++) L.seg(offset(p, e, n, pts[k][0], pts[k][1]), offset(p, e, n, pts[k + 1][0], pts[k + 1][1]), col, 0.004);
  }
  // Founding-band pins (filled, size by bands) and, without pins, where the
  // random founders started (hollow).
  const ring = (p: Vec3, r: number, col: [number, number, number, number], fill: boolean) => {
    const [e, n] = eastNorth(p);
    for (let k = 0; k < 16; k++) {
      const a1 = (k / 16) * 2 * Math.PI, a2 = ((k + 1) / 16) * 2 * Math.PI;
      L.seg(offset(p, e, n, Math.cos(a1) * r, Math.sin(a1) * r), offset(p, e, n, Math.cos(a2) * r, Math.sin(a2) * r), col, 0.004);
      if (fill) L.seg(p, offset(p, e, n, Math.cos(a1) * r, Math.sin(a1) * r), col, 0.004);
    }
  };
  // Nation seeds: red discs with a white rim, larger for larger realms.
  for (const sd of st.edits.nation_seeds ?? []) {
    const p = fromLatLon((sd.lat * Math.PI) / 180, (sd.lon * Math.PI) / 180);
    const r = 0.012 + 0.003 * Math.sqrt(sd.size || 6);
    ring(p, r * 1.25, [1, 1, 1, 1], false);
    ring(p, r, [0.85, 0.15, 0.2, 1], true);
  }
  for (const b of st.edits.band_pins ?? []) ring(fromLatLon((b.lat * Math.PI) / 180, (b.lon * Math.PI) / 180), 0.01 + 0.004 * Math.sqrt(b.bands), [1, 0.85, 0.2, 1], true);
  if (!(st.edits.band_pins ?? []).length) {
    const founders = st.steps.find((s) => s.key === 'cultures')?.meta?.founders ?? [];
    for (const f of founders) ring(fromLatLon((f.lat * Math.PI) / 180, (f.lon * Math.PI) / 180), 0.012, [1, 0.85, 0.2, 0.7], false);
  }
  // City pins of the live Stage 4 run (or of the kept run): orange draws people, red-brown loses them.
  for (const pin of (SIM.state?.stage === 'nations' ? SIM.state.pins : S.political?.cityPins) ?? []) {
    if (!pin.at) continue;
    const p = fromLatLon((pin.at[0] * Math.PI) / 180, (pin.at[1] * Math.PI) / 180);
    const [e, n] = eastNorth(p);
    const r = 0.012 + 0.01 * Math.abs(pin.value);
    const col: [number, number, number, number] = pin.value >= 0 ? [1, 0.6, 0.1, 1] : [0.75, 0.2, 0.2, 1];
    ring(p, r, col, false);
    if (pin.value >= 0) {
      L.seg(offset(p, e, n, -r * 0.6, 0), offset(p, e, n, r * 0.6, 0), col, 0.004);
      L.seg(offset(p, e, n, 0, -r * 0.6), offset(p, e, n, 0, r * 0.6), col, 0.004);
    } else {
      L.seg(offset(p, e, n, -r * 0.5, -r * 0.5), offset(p, e, n, r * 0.5, r * 0.5), col, 0.004);
      L.seg(offset(p, e, n, -r * 0.5, r * 0.5), offset(p, e, n, r * 0.5, -r * 0.5), col, 0.004);
    }
  }
  for (const a of st.edits.arrows) {
    const p = fromLatLon((a.lat * Math.PI) / 180, (a.lon * Math.PI) / 180);
    const b = (a.bearing_deg * Math.PI) / 180;
    const len = 0.05 + 0.0008 * a.speed_mm_yr;
    arrow(L, p, Math.sin(b) * len, Math.cos(b) * len, [1, 0.35, 0.3, 1]);
  }
  const [x, y] = L.sets();
  R.setOverlay('edits', x, y);
}

function drawBrush(p: Vec3 | null, trail: Vec3[] = []) {
  const tool = TOOLS.find((t) => t.id === S.tool)!;
  if (!p || S.tool === 'navigate' || tool.value === 'pin' || S.tool === 'arrow') {
    R.setOverlay('brush', null, null);
    return;
  }
  const L = new Lines();
  const r = S.brush.radius_km / S.status!.params.planet.radius_km;
  const [e, n] = eastNorth(p);
  const col: [number, number, number, number] = [1, 1, 1, 0.9];
  const pts: Vec3[] = [];
  for (let k = 0; k <= 48; k++) {
    const a = (k / 48) * 2 * Math.PI;
    const q: Vec3 = [
      p[0] * Math.cos(r) + (e[0] * Math.cos(a) + n[0] * Math.sin(a)) * Math.sin(r),
      p[1] * Math.cos(r) + (e[1] * Math.cos(a) + n[1] * Math.sin(a)) * Math.sin(r),
      p[2] * Math.cos(r) + (e[2] * Math.cos(a) + n[2] * Math.sin(a)) * Math.sin(r),
    ];
    pts.push(q);
  }
  for (let k = 0; k < 48; k++) L.seg(pts[k], pts[k + 1], col, 0.006);
  if (tool.scatter) {
    const rr = r * (1 + S.brush.scatter);
    const ring = (a: number): Vec3 => [
      p[0] * Math.cos(rr) + (e[0] * Math.cos(a) + n[0] * Math.sin(a)) * Math.sin(rr),
      p[1] * Math.cos(rr) + (e[1] * Math.cos(a) + n[1] * Math.sin(a)) * Math.sin(rr),
      p[2] * Math.cos(rr) + (e[2] * Math.cos(a) + n[2] * Math.sin(a)) * Math.sin(rr),
    ];
    for (let k = 0; k < 48; k += 2) L.seg(ring((k / 48) * 2 * Math.PI), ring(((k + 1) / 48) * 2 * Math.PI), [1, 1, 1, 0.4], 0.006);
  }
  for (let k = 1; k < trail.length; k++) L.seg(trail[k - 1], trail[k], [1, 0.85, 0.3, 0.9], 0.006);
  const [a, b] = L.sets();
  R.setOverlay('brush', a, b);
}

// ------------------------------------------------------------------ running

async function run(to: string): Promise<boolean> {
  if (isBusy()) return false;
  S.busy = true;
  renderTopbar();
  renderSteps();
  const stop = pollProgress();
  try {
    const st = await api.json<Status & { ran: string[] }>('run', { to });
    invalidate();
    S.busy = false;
    const total = st.steps.filter((s) => st.ran.includes(s.key)).reduce((a, s) => a + s.millis, 0);
    if (st.ran.length) toast(`Ran ${st.ran.length} step${st.ran.length > 1 ? 's' : ''} in ${(total / 1000).toFixed(1)} s`);
    await refreshStatus(st);
    return true;
  } catch (e) {
    toast(String(e), true);
    return false;
  } finally {
    stop();
    S.busy = false;
    renderTopbar();
    renderSteps();
    renderSim();
    refreshPlaces();
  }
}

async function mutate(cmd: string, args: any, autoStep?: string): Promise<boolean> {
  if (isBusy()) return false;
  S.busy = true;
  try {
    const st = await api.json<Status>(cmd, args);
    S.status = st;
    S.busy = false;
    if (autoStep && S.autoRun) {
      await run(autoStep);
    } else {
      invalidate();
      await refreshStatus(st);
    }
    return true;
  } catch (e) {
    S.busy = false;
    toast(String(e), true);
    return false;
  }
}

async function undoRedo(cmd: 'undo' | 'redo') {
  if (isBusy()) return;
  S.busy = true;
  try {
    const st = await api.json<Status>(cmd, {});
    S.status = st;
    S.busy = false;
    const target = undoTarget(st);
    if (target && S.autoRun) {
      await run(target);
    } else {
      invalidate();
      await refreshStatus(st);
    }
  } catch (e) {
    S.busy = false;
    toast(String(e), true);
  }
}

let paramTimer: number | undefined;
let paramSeq = 0;
function setParam(group: string, key: string, value: number) {
  if (!Number.isFinite(value) || !S.status) return;
  const params = structuredClone(S.status.params);
  params[group][key] = value;
  S.status.params = params;
  clearTimeout(paramTimer);
  const seq = ++paramSeq;
  paramTimer = window.setTimeout(async () => {
    try {
      const st = await api.json<Status>('set_params', { params });
      if (seq !== paramSeq) return;
      const levelChanged = S.grid && st.grid.cells !== S.grid.n;
      if (levelChanged) invalidate();
      await refreshStatus(st);
    } catch (e) {
      if (seq === paramSeq) toast(String(e), true);
    }
  }, 250);
}

// ------------------------------------------------------------------ header and map controls

function renderTopbar() {
  renderHeader();
  renderViewbar();
}

const worldName = (st: Status) => (st.path ? st.path.split(/[\\/]/).filter(Boolean).pop()! : 'Untitled world');

/** The application header: the world and its file actions, search, editors, and what to generate next. */
function renderHeader() {
  const st = S.status!;
  const busy = isBusy();
  const bar = $('#topbar');
  document.title = `${worldName(st)}${st.dirty ? ' •' : ''} – Fantasy World Maker`;
  keepFocus(bar, () => {
    bar.innerHTML = '';
    const worldMenu = () => togglePopover('world', menu([
      { label: 'New world', icon: 'newfile', disabled: isBusy(), run: onNew },
      { label: 'Open…', icon: 'folder', key: 'Ctrl O', disabled: isBusy(), run: onOpen },
      '-',
      { label: 'Save', icon: 'save', key: 'Ctrl S', run: () => onSave() },
      { label: 'Save as…', key: 'Ctrl ⇧ S', run: () => onSave(true) },
      '-',
      { label: 'Export map package…', icon: 'export', note: 'PNG layers and tables for games', disabled: isBusy(), run: onExport },
    ]));
    const pop = (key: string, label: Child[], onclick: () => void, attrs: Record<string, any> = {}) =>
      h('button', { 'data-pop': key, 'data-f': key, 'aria-haspopup': 'true', 'aria-expanded': popoverOpen(key), onclick, ...attrs }, ...label);
    bar.append(
      iconButton('sidebar', S.sideHidden ? 'Show the side panel' : 'Hide the side panel', toggleSide, { 'data-f': 'side', 'aria-pressed': !S.sideHidden }, '\\'),
      pop('world', [h('span', { class: 'logo' }), h('span', { class: 'proj' }, worldName(st)), st.dirty ? h('span', { class: 'dirty', title: 'Unsaved changes' }) : null, icon('chevron')], worldMenu, { class: 'world-btn', title: st.path ?? 'Not saved yet: New, Open, Save, Export' }),
      iconButton('save', st.dirty ? 'Save (unsaved changes)' : 'Save', () => onSave(), { 'data-f': 'save' }, 'Ctrl+S'),
      iconButton('undo', 'Undo', () => undoRedo('undo'), { disabled: !st.can_undo || busy, 'data-f': 'undo' }, 'Ctrl+Z'),
      iconButton('redo', 'Redo', () => undoRedo('redo'), { disabled: !st.can_redo || busy, 'data-f': 'redo' }, 'Ctrl+Y'),
      h('div', { class: 'spacer' }),
      h('button', { class: 'search-btn', 'data-f': 'search', 'aria-label': 'Search', title: 'Find a setting, map layer, tool, state or nation (Ctrl+K)', onclick: openPalette }, icon('search'), h('span', {}, 'Search settings, layers, places'), h('kbd', {}, 'Ctrl K')),
      h('div', { class: 'spacer' }),
      h('button', { class: `with-icon ${S.editor ? 'on' : ''}`, 'aria-pressed': S.editor, 'aria-label': 'Edit map', 'data-f': 'editor', title: 'Map editor: merge, move and rename provinces, states and cultures, paint trade goods', onclick: () => setEditor(!S.editor) }, icon('pen'), h('span', { class: 'lbl' }, 'Edit map')),
      h('button', { class: 'with-icon', 'data-f': 'overrides', 'aria-label': 'Overrides', title: 'Override layers: every hand edit, by layer; export them to reuse in another world', onclick: onOverrides }, icon('layers'), h('span', { class: 'lbl' }, 'Overrides'), st.override_edits ? h('span', { class: 'count' }, String(st.override_edits)) : null),
      generateButton(st),
      iconButton('help', 'Shortcuts and help', openHelp, { 'data-f': 'help' }, '?'),
      iconButton('gear', S.update?.update_available ? `Settings: version ${S.update.latest!.version} is available` : 'Settings and updates', onSettings, { class: S.update?.update_available ? 'has-dot' : '', 'data-f': 'settings' }),
    );
  });
}

function setEditor(on: boolean) {
  S.editor = on;
  if (!on && EDITOR_TOOLS.includes(S.tool)) S.tool = 'navigate';
  renderHeader();
  renderToolbar();
}

function toggleSide() {
  S.sideHidden = !S.sideHidden;
  document.body.classList.toggle('no-side', S.sideHidden);
  renderHeader();
}

/** Run up to the end of a stage and show it. */
async function generateStage(stage: number) {
  if (isBusy()) return;
  goStage(stage, STAGE_ENDS[stage - 1].step, false);
  if (!(await run(STAGE_ENDS[stage - 1].step))) await refreshLayer();
}

/** One button for the next thing to generate; its menu has every stage and the clean-up. */
function generateButton(st: Status): HTMLElement {
  const busy = isBusy();
  const done = (step: string) => st.steps.find((s) => s.key === step)?.state === 'done';
  const next = STAGE_ENDS.find((s) => !done(s.step));
  const stale = st.steps.filter((s) => s.state === 'stale').length;
  const name = (n: number) => STAGES[n - 1].name;
  return h('div', { class: 'split' },
    h('button', { class: next ? 'primary' : '', disabled: busy || !next, 'data-f': 'generate', title: next ? `Run every step up to the end of Stage ${next.stage}` : 'Every step matches your sketch, edits and settings', onclick: () => next && generateStage(next.stage) },
      busy ? 'Working…' : next ? `Generate ${name(next.stage).toLowerCase()}` : 'Up to date'),
    h('button', { class: next ? 'primary' : '', disabled: busy, 'data-pop': 'generate', 'data-f': 'generate-menu', 'aria-label': 'More ways to generate', 'aria-haspopup': 'true', 'aria-expanded': popoverOpen('generate'), onclick: () => togglePopover('generate', menu([
      ...STAGE_ENDS.map((s): MenuItem => ({ label: `Up to Stage ${s.stage}: ${name(s.stage)}`, icon: done(s.step) ? 'check' : undefined, note: done(s.step) ? 'Up to date' : undefined, run: () => generateStage(s.stage) })),
      '-',
      { label: 'Generate everything', icon: 'play', run: () => generateStage(4) },
      { label: stale ? `Clear ${stale} stale result${stale > 1 ? 's' : ''}…` : 'No stale results', icon: 'trash', note: stale ? 'Results whose inputs changed; your edits stay' : undefined, disabled: !stale, run: () => clearResults(null, stale) },
    ]), 'right') }, icon('chevron')));
}

const OVERLAYS: [keyof typeof S.overlays, string, string][] = [
  ['rivers', 'Rivers', 'Width follows the size of the river'],
  ['borders', 'Borders', 'State borders over any layer'],
  ['wind', 'Wind', 'Arrows for the chosen month'],
  ['motion', 'Plate motion', 'Direction and speed of the plates'],
  ['edits', 'Pins', 'Your pins, seeds and arrows'],
  ['latitudes', 'Latitudes', 'The equator, and 30° and 60° north and south'],
];

/** State of the step a layer comes from. */
function layerState(id: LayerId): StepStatus['state'] {
  const title = stepOfLayer(id);
  return S.status?.steps[STEPS.findIndex((s) => s.title === title)]?.state ?? 'empty';
}

/** Map controls (top right): the layer, globe or flat, what is drawn over it, and the month. */
function renderViewbar() {
  const box = $('#viewbar');
  const def = LAYERS.find((l) => l.id === S.layer)!;
  keepFocus(box, () => {
    box.innerHTML = '';
    const nOn = OVERLAYS.filter(([k]) => S.overlays[k]).length;
    box.append(
      h('button', { class: 'layer-btn', 'data-pop': 'layers', 'data-f': 'layers', 'aria-haspopup': 'true', 'aria-expanded': popoverOpen('layers'), title: 'Choose the map layer (, and . step through them)', onclick: openLayers },
        icon('layers'), h('span', {}, h('small', {}, def.group), h('b', {}, def.label)), icon('chevron')),
      h('div', { class: 'row' },
        h('div', { class: 'seg', role: 'group', 'aria-label': 'View' },
          h('button', { class: R.mode === 0 ? 'on' : '', 'aria-pressed': R.mode === 0, 'data-f': 'globe', title: 'Globe (G)', onclick: () => setView(0) }, icon('globe'), 'Globe'),
          h('button', { class: R.mode === 1 ? 'on' : '', 'aria-pressed': R.mode === 1, 'data-f': 'flat', title: 'Flat map (F)', onclick: () => setView(1) }, icon('map'), 'Flat')),
        h('button', { class: 'with-icon', 'data-pop': 'overlays', 'data-f': 'overlays', 'aria-haspopup': 'true', 'aria-expanded': popoverOpen('overlays'), title: 'Rivers, borders, wind, pins and relief', onclick: openOverlays }, icon('eye'), 'Show', h('span', { class: 'count' }, String(nOn)))),
    );
    if (def.monthly || S.overlays.wind) {
      const pick = (m: number | null) => { S.month = m; renderViewbar(); void refreshLayer(); refreshPlaces(); };
      box.append(h('div', { class: 'months', role: 'group', 'aria-label': 'Month' },
        h('button', { class: S.month === null ? 'on' : '', 'aria-pressed': S.month === null, 'data-f': 'm-year', title: 'Whole year', onclick: () => pick(null) }, 'Year'),
        ...MONTHS.map((m, i) => h('button', { class: S.month === i ? 'on' : '', 'aria-pressed': S.month === i, 'aria-label': m, title: m, 'data-f': `m-${i}`, onclick: () => pick(i) }, m[0]))));
    }
  });
}

function openLayers() {
  const groups = [...new Set(LAYERS.map((l) => l.group))];
  togglePopover('layers', h('div', { class: 'layer-pop' }, ...groups.map((g) => h('section', {}, h('h3', {}, g), ...LAYERS.filter((l) => l.group === g).map((l) => {
    const state = layerState(l.id);
    return h('button', { class: `${l.id === S.layer ? 'on' : ''} ${state}`, 'aria-current': l.id === S.layer ? 'true' : null, 'data-autofocus': l.id === S.layer, title: state === 'empty' ? `Not generated yet: run “${stepOfLayer(l.id)}”` : state === 'stale' ? 'Its inputs changed since it ran' : '', onclick: () => { closePopover(true); setLayer(l.id); } }, l.label);
  })))), 'right');
}

function openOverlays() {
  const box = h('div', { class: 'overlay-pop' });
  for (const [key, label, note] of OVERLAYS) {
    box.append(h('label', { class: 'switch' }, h('span', {}, label, h('small', {}, note)), h('input', { type: 'checkbox', role: 'switch', checked: S.overlays[key], onchange: (e: Event) => {
      S.overlays[key] = (e.target as HTMLInputElement).checked;
      if (key === 'latitudes') try { localStorage.setItem('fwm.latitudes', S.overlays.latitudes ? '1' : '0'); } catch { /* ignore */ }
      renderViewbar();
      void refreshOverlays();
    } })));
  }
  const out = h('b', {}, S.exag ? `×${S.exag}` : 'off');
  const slide = (done: boolean) => (e: Event) => {
    S.exag = Number((e.target as HTMLInputElement).value);
    out.textContent = S.exag ? `×${S.exag}` : 'off';
    void updateReliefExag(done);
  };
  box.append(h('label', { class: 'relief' }, h('span', {}, 'Raised relief', h('small', {}, 'Exaggerates mountains on the globe')), out,
    h('input', { type: 'range', min: 0, max: 40, step: 1, value: S.exag, oninput: slide(false), onchange: slide(true) })));
  togglePopover('overlays', box, 'right');
}

/** Remove results from a step on (or every stale result); edits stay, the next run rebuilds them. */
async function clearResults(from: string | null, count: number) {
  if (isBusy()) return;
  const what = from ? `The results of “${stepTitle(from)}” and every later step (${count}) are removed.` : `${count} result${count > 1 ? 's' : ''} whose inputs changed since they ran ${count > 1 ? 'are' : 'is'} removed.`;
  if (!(await askConfirm(from ? 'Clear results from here?' : 'Clear stale results?', `${what} Your sketch, edits and settings stay; run again to rebuild.`, 'Clear results')) || isBusy()) return;
  S.busy = true;
  try {
    const st = await api.json<Status & { cleared: number }>('clear_results', from ? { from } : {});
    invalidate();
    if (!st.live) resetSimState();
    S.busy = false;
    toast(`Removed ${st.cleared} result${st.cleared === 1 ? '' : 's'}`);
    await refreshStatus(st);
  } catch (e) {
    S.busy = false;
    toast(String(e), true);
  }
}

function undoTarget(st: Status): string | undefined {
  // Re-run the earliest stale step that is cheap to refresh.
  const firstStale = st.steps.find((s) => s.state !== 'done');
  return firstStale && firstStale.key === 'sketch' ? 'sketch' : undefined;
}

function setView(m: 0 | 1) {
  R.mode = m;
  R.requestDraw();
  renderViewbar();
}

function zoomBy(k: number) {
  if (R.mode === 0) R.dist = Math.max(1.08, Math.min(8, 1 + (R.dist - 1) * k));
  else R.zoom = Math.max(0.5, Math.min(60, R.zoom / k));
  R.requestDraw();
}

const HOME = { dist: 0, zoom: 1 };
function resetView() {
  R.dist = HOME.dist;
  R.zoom = HOME.zoom;
  R.pitch = R.cx = R.cy = 0;
  R.requestDraw();
}

function setLayer(id: LayerId) {
  S.layer = id;
  renderTopbar();
  void refreshLayer();
}

/** Open a stage in the side panel, with one of its steps (or the one last open there). */
function goStage(stage: number, step?: string, refresh = true) {
  const def = STAGES[stage - 1];
  S.stage = stage;
  const single = def.to - def.from === 1;
  const key = step ?? (single ? STEPS[def.from].key : S.lastStep[stage] ?? STEPS[def.from].key);
  if (single) SIM.view = S.status?.live?.stage === key ? 'live' : 'setup';
  openStep(key, refresh);
}

/** Open a step card (empty: none), its map layer and its tools. */
function openStep(key: string, refresh = true) {
  S.openStep = key;
  S.lastStep[S.stage] = key;
  const ui = STEPS.find((s) => s.key === key);
  if (ui?.layer) {
    S.layer = ui.layer;
    if (key === 'hydrology') S.overlays.rivers = true;
  }
  if (!S.editor && S.tool !== 'navigate' && !ui?.tools.includes(S.tool)) S.tool = 'navigate';
  renderSteps();
  renderToolbar();
  renderSim();
  renderTopbar();
  if (ui?.layer && refresh) void refreshLayer();
}

// ------------------------------------------------------------------ search (Ctrl+K)

type Found = { group: string; label: string; note?: string; /** More text to match, not shown. */ also?: string; icon: string; run: () => void };

function openPalette() {
  if (dialogOpen()) return;
  closePopover();
  const go = (stage: number, step: string) => { if (S.sideHidden) toggleSide(); goStage(stage, step); };
  const stageOf = (i: number) => STAGES.find((s) => i >= s.from && i < s.to)!.stage;
  const all: Found[] = [
    { group: 'Do', label: 'Generate everything', icon: 'play', run: () => void generateStage(4) },
    { group: 'Do', label: 'Save', icon: 'save', run: () => void onSave() },
    { group: 'Do', label: 'Open a world', icon: 'folder', run: () => void onOpen() },
    { group: 'Do', label: 'New world', icon: 'newfile', run: () => void onNew() },
    { group: 'Do', label: 'Export map package', icon: 'export', run: onExport },
    { group: 'Do', label: 'Override layers', icon: 'layers', run: () => void onOverrides() },
    { group: 'Do', label: 'Edit map', note: 'Merge, move, rename', icon: 'pen', run: () => setEditor(true) },
    { group: 'Do', label: 'Settings, theme and updates', icon: 'gear', run: onSettings },
    { group: 'Do', label: 'Keyboard shortcuts', icon: 'help', run: openHelp },
    ...LAYERS.map((l): Found => ({ group: 'Map layer', label: l.label, note: layerState(l.id) === 'empty' ? 'not generated yet' : l.group, icon: 'layers', run: () => setLayer(l.id) })),
    ...STEPS.map((s, i): Found => ({ group: 'Step', label: s.title, note: `Stage ${stageOf(i)}`, icon: 'step', run: () => go(stageOf(i), s.key) })),
    ...STEPS.flatMap((s, i) => s.params.map((p): Found => ({ group: 'Setting', label: p.label, note: s.title, also: `${p.key.replace(/_/g, ' ')} ${p.hint ?? ''}`, icon: 'gear', run: () => {
      const sec = SECTIONS[s.key]?.find(([, keys]) => keys.includes(p.key))?.[0];
      if (sec) S.sections.set(`${s.key}/${sec}`, true);
      go(stageOf(i), s.key);
      if (S.stage > 2) { SIM.view = 'setup'; renderSteps(); renderSim(); }
      const row = document.querySelector(`#steps [data-param="${p.group}.${p.key}"]`) as HTMLElement | null;
      row?.scrollIntoView({ block: 'center' });
      row?.classList.add('flash');
      (row?.querySelector('input, select') as HTMLElement | null)?.focus({ preventScroll: true });
    } }))),
    ...STEPS.flatMap((s, i) => s.tools.map((id): Found => {
      const t = TOOLS.find((x) => x.id === id)!;
      return { group: 'Tool', label: t.label, note: s.title, icon: TOOL_ICONS[id], run: () => { S.editor = false; go(stageOf(i), s.key); setTool(id); } };
    })),
  ];
  const input = h('input', { type: 'text', placeholder: 'Find a setting, layer, tool, state or nation', 'aria-label': 'Search', autocomplete: 'off', spellcheck: 'false', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'found' }) as HTMLInputElement;
  const list = h('div', { class: 'found', id: 'found', role: 'listbox' });
  let hits: Found[] = [];
  let at = 0;
  const pick = (i: number) => { const f = hits[i]; if (!f) return; d.close(); f.run(); };
  const mark = () => [...list.querySelectorAll('[role=option]')].forEach((el, i) => {
    el.setAttribute('aria-selected', String(i === at));
    if (i === at) { el.scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', el.id); }
  });
  const search = () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    const score = (f: Found) => {
      const l = f.label.toLowerCase(), rest = `${f.note ?? ''} ${f.group} ${f.also ?? ''}`.toLowerCase();
      let sum = 0;
      for (const w of words) {
        if (l.startsWith(w)) sum += 4;
        else if (l.includes(` ${w}`)) sum += 3;
        else if (l.includes(w)) sum += 2;
        else if (rest.includes(w)) sum += 1;
        else return 0;
      }
      return sum;
    };
    hits = words.length ? all.map((f) => [score(f), f] as const).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0]).slice(0, 40).map(([, f]) => f) : all.filter((f) => f.group === 'Do');
    at = 0;
    list.innerHTML = '';
    hits.forEach((f, i) => list.append(h('div', { role: 'option', id: `found-${i}`, onclick: () => pick(i), onpointermove: () => { if (at !== i) { at = i; mark(); } } }, icon(f.icon), h('span', {}, f.label, f.note ? h('small', {}, f.note) : null), h('em', {}, f.group))));
    if (!hits.length) list.append(h('p', { class: 'muted' }, `Nothing matches “${input.value}”.`));
    mark();
  };
  input.addEventListener('input', search);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) at = (at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; mark(); }
    if (e.key === 'Enter') { e.preventDefault(); pick(at); }
  });
  const d = openDialog('Search', [input, list], { class: 'palette' });
  input.focus();
  search();
  // Places come from the political tables once Stage 2 has run.
  void political().then((P) => {
    if (!P || !d.el.isConnected) return;
    const see = (lat: number, lon: number, layer: LayerId) => { setLayer(layer); R.lookAt(fromLatLon((lat * Math.PI) / 180, (lon * Math.PI) / 180)); void inspectAt(lat, lon); };
    for (const s of P.states) if (s.capital) all.push({ group: 'State', label: s.name, note: P.byRegion.get(s.region)?.name, icon: 'pin', run: () => see(s.capital[0], s.capital[1], 'states') });
    for (const n of P.nations) {
      const c = n.ended === null ? P.byProv.get(n.capital)?.center : null;
      if (c) all.push({ group: 'Nation', label: n.name, note: n.government, icon: 'flag', run: () => see(c[0], c[1], 'nations') });
    }
    if (input.value) search();
  });
}

function openHelp() {
  if (dialogOpen()) return;
  const keys = (rows: [string, string][]) => h('dl', { class: 'keys-list' }, ...rows.flatMap(([k, t]) => [h('dt', {}, ...k.split(' ').map((x) => h('kbd', {}, x))), h('dd', {}, t)]));
  openDialog('Shortcuts and help', [
    h('p', {}, 'Work through the four stages on the left: planet, states, cultures, nations. Each step has settings, tools on the map and results. Change something early and the later steps turn stale; generate again to bring them up to date. Your edits always stay.'),
    h('div', { class: 'two' },
      h('section', {}, h('h3', {}, 'Map'), keys([['drag', 'Rotate the globe or pan the map'], ['wheel', 'Zoom (also + and −)'], ['click', 'Pin the details of a place'], ['right-drag', 'Move the map while a tool is active'], ['G F', 'Globe, flat map'], [', .', 'Previous, next map layer'], ['0', 'Reset the view']])),
      h('section', {}, h('h3', {}, 'Editing'), keys([['V Esc', 'Back to Navigate'], ['[ ]', 'Smaller, larger brush'], ['Ctrl Z', 'Undo'], ['Ctrl Y', 'Redo'], ['A–Z', 'Tools: the letter beside each one']]),
        h('h3', {}, 'Application'), keys([['Ctrl K', 'Search settings, layers, tools and places'], ['Ctrl S', 'Save'], ['Ctrl O', 'Open a world'], ['\\', 'Show or hide the side panel'], ['?', 'This help']]))),
  ], { wide: true });
}

// ------------------------------------------------------------------ place details

/** The pinned place: its cell, position and last answer from the engine. */
let pinned: { lat: number; lon: number; data: any } | null = null;

async function inspectAt(lat: number, lon: number) {
  pinned = { lat, lon, data: null };
  await refreshInspector();
}

/** Ask again for the pinned place (after a run, an edit or a change of month). */
async function refreshInspector() {
  const pin = pinned;
  if (!pin || !S.grid) { renderInspector(); return; }
  if (isBusy()) return;
  try {
    const d = await api.json('probe', { cell: S.grid.nearest(fromLatLon((pin.lat * Math.PI) / 180, (pin.lon * Math.PI) / 180)), month: S.month });
    if (d.state !== undefined) await political();
    if (pin !== pinned) return;
    pin.data = d;
  } catch { /* keep the last answer */ }
  renderInspector();
}

function renderInspector() {
  const box = $('#inspector');
  box.innerHTML = '';
  const d = pinned?.data;
  if (!pinned || !d) {
    R.setOverlay('picked', null, null);
    return;
  }
  const L = new Lines();
  const p = fromLatLon((pinned.lat * Math.PI) / 180, (pinned.lon * Math.PI) / 180);
  const [e, n] = eastNorth(p);
  for (const [r, col] of [[0.016, [0, 0, 0, 0.8]], [0.0145, [1, 1, 1, 1]]] as [number, [number, number, number, number]][]) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * 2 * Math.PI, b = ((k + 1) / 24) * 2 * Math.PI;
      L.seg(offset(p, e, n, Math.cos(a) * r, Math.sin(a) * r), offset(p, e, n, Math.cos(b) * r, Math.sin(b) * r), col, 0.006);
    }
  }
  R.setOverlay('picked', ...L.sets());
  const parts = describe(d);
  const prov = S.political?.byProv.get(d.province);
  const title = prov?.name ?? (d.terrain >= 0 ? TERRAIN[d.terrain]?.[0] : undefined) ?? 'Place';
  box.append(h('header', {}, h('div', {}, h('b', {}, title), h('small', {}, parts[0]?.[1] ?? '')), iconButton('close', 'Close the details', () => { pinned = null; renderInspector(); })),
    h('dl', {}, ...INFO_TAGS.flatMap(([id, label]) => {
      const v = parts.filter(([t]) => t === id).map((x) => x[1]);
      return v.length ? [h('dt', {}, label), h('dd', {}, ...v.map((x) => h('div', {}, x)))] : [];
    })));
}

function resetSimState() {
  guideGen++;
  SIM.state = null;
  SIM.playing = false;
  SIM.guide.running = false;
  SIM.nations.clear();
  SIM.cultures.clear();
  SIM.guide.log = [];
  SIM.guide.tokens = [0, 0];
}

async function onNew() {
  if (isBusy()) return;
  if (S.status?.dirty && !(await askConfirm('Start a new world?', `“${worldName(S.status)}” has unsaved changes, and they will be lost.`, 'Discard and start new')) || isBusy()) return;
  S.busy = true;
  renderTopbar();
  try {
    const st = await api.json<Status>('new', {});
    resetSimState();
    resetHover();
    invalidate();
    S.grid = null;
    S.busy = false;
    goStage(1, 'sketch', false);
    await refreshStatus(st);
    await run('sketch');
  } catch (e) {
    S.busy = false;
    renderTopbar();
    toast(String(e), true);
  }
}

async function onOpen() {
  if (isBusy()) return;
  if (S.status?.dirty && !(await askConfirm('Open another world?', `“${worldName(S.status)}” has unsaved changes, and they will be lost.`, 'Discard and open'))) return;
  const path = await api.pickFolder('Open a world', false);
  if (!path || isBusy()) return;
  S.busy = true;
  renderTopbar();
  try {
    const st = await api.json<Status>('open', { path });
    resetSimState();
    resetHover();
    invalidate();
    S.grid = null;
    S.busy = false;
    await refreshStatus(st);
    toast(`Opened ${path}`);
  } catch (e) {
    S.busy = false;
    renderTopbar();
    toast(String(e), true);
  }
}

async function onSave(as = false) {
  let path: string | null = null;
  if (as || !S.status!.path) {
    path = await api.pickFolder('Save the world as a folder', true);
    if (!path) return;
  }
  try {
    const st = await api.json<Status>('save', { path });
    S.status = st;
    renderTopbar();
    toast(`Saved to ${st.path}`);
  } catch (e) {
    toast(String(e), true);
  }
}

function onExport() {
  if (isBusy()) return;
  const st = S.status!;
  const o = { width: 8192, height: 4096, lat_min: -90, lat_max: 90, sea_level_value: 20, max_elevation_m: 6500, max_depth_m: 6000, detail_noise: true };
  const num = (k: keyof typeof o, label: string, step = 1) =>
    h('label', {}, h('span', {}, label), h('input', { type: 'number', value: o[k] as number, step, onchange: (e: Event) => {
      const el = e.target as HTMLInputElement;
      const v = Number(el.value);
      if (Number.isFinite(v)) (o as any)[k] = v;
      else el.value = String(o[k]);
    } }));
  const dirInput = h('input', { type: 'text', value: st.path ? `${st.path}${st.path.includes('\\') ? '\\' : '/'}export` : '', placeholder: 'Export folder' }) as HTMLInputElement;
  const result = h('div', { class: 'result' });
  const dlg = openDialog('Export map package', [
      h('p', { class: 'muted' }, 'Equirectangular PNG layers following CK3 / Victoria 3 conventions: heightmap, terrain, rivers, biomes and climate, plus provinces.png, definition.csv and the state, region and strait tables. Detail noise is added at this step only.'),
      h('div', { class: 'form' },
        num('width', 'Width (px)'), num('height', 'Height (px)'), num('lat_min', 'South edge (°)', 0.5), num('lat_max', 'North edge (°)', 0.5),
        num('sea_level_value', 'Heightmap sea level value'), num('max_elevation_m', 'Height mapped to 255 (m)', 100),
        h('label', {}, h('span', {}, 'Detail noise'), h('input', { type: 'checkbox', checked: true, onchange: (e: Event) => (o.detail_noise = (e.target as HTMLInputElement).checked) })),
        h('label', { class: 'wide' }, h('span', {}, 'Folder'), h('div', { class: 'row' }, dirInput,
          h('button', { onclick: async () => { const p = await api.pickFolder('Export folder', false); if (p) dirInput.value = p; } }, 'Browse…'))),
      ),
      result,
      h('div', { class: 'actions' },
        h('button', { onclick: () => dlg.close() }, 'Close'),
        h('button', { class: 'primary', onclick: async (e: Event) => {
          if (isBusy()) return;
          const b = e.target as HTMLButtonElement;
          b.disabled = true;
          result.textContent = 'Generating missing steps…';
          try {
            if (!(await run('provinces'))) {
              result.textContent = 'Export aborted: generating steps failed or was busy.';
              b.disabled = false;
              return;
            }
            result.textContent = 'Rasterising…';
            S.busy = true;
            renderTopbar();
            try {
              const r = await api.json('export', { path: dirInput.value || null, options: o });
              result.innerHTML = '';
              result.append(h('b', {}, `Exported ${r.files.length} files (${r.width}×${r.height}) in ${(r.millis / 1000).toFixed(1)} s`), h('div', { class: 'muted' }, r.dir), h('div', { class: 'files' }, r.files.join(' · ')));
            } finally {
              S.busy = false;
              renderTopbar();
            }
          } catch (err) {
            result.textContent = String(err);
          }
          b.disabled = false;
        } }, 'Export'),
      ),
  ]);
}

// ------------------------------------------------------------------ override layers

function stepTitle(key: string): string {
  return STEPS.find((s) => s.key === key)?.title ?? key;
}

async function onOverrides() {
  const dlg = openDialog('Override layers', [], { wide: true });
  const box = dlg.body;
  let replace = false;
  const render = async () => {
    let r: any;
    try {
      r = await api.json('overrides');
    } catch (e) {
      toast(String(e), true);
      dlg.close();
      return;
    }
    const sel = new Set<string>(r.layers.filter((l: any) => l.edits > 0).map((l: any) => l.layer));
    const after = async (cmd: string, args: any) => {
      await mutate(cmd, args);
      await render();
    };
    const stale = ['states', 'provinces', 'cultures'].some((k) => S.status!.steps.find((s) => s.key === k)?.state !== 'done');
    const byLayer = new Map<string, any[]>();
    for (const u of r.unapplied) byLayer.set(u.layer, [...(byLayer.get(u.layer) ?? []), u]);
    box.innerHTML = '';
    box.append(
      h('p', { class: 'muted' }, 'Every hand edit lives here, apart from the generated map, and is replayed whenever a stage runs again, so regenerating never wipes it. Edits are stored by latitude and longitude: they survive a new seed or grid size, and can be exported to start another world from them.'),
      h('table', { class: 'ovr' },
        h('tr', {}, h('th', { title: 'Include in export' }, 'Export'), h('th', {}, 'Layer'), h('th', { class: 'num' }, 'Edits'), h('th', {}, 'Feeds step'), h('th', {}, '')),
        ...r.layers.map((l: any) => h('tr', { class: l.edits ? '' : 'muted' },
          h('td', {}, h('input', { type: 'checkbox', checked: sel.has(l.layer), disabled: !l.edits, onchange: (e: Event) => ((e.target as HTMLInputElement).checked ? sel.add(l.layer) : sel.delete(l.layer)) })),
          h('td', {}, l.title), h('td', { class: 'num' }, String(l.edits)), h('td', {}, stepTitle(l.step)),
          h('td', {}, h('button', { disabled: !l.edits, onclick: async () => { if (await askConfirm(`Clear “${l.title}”?`, `${l.edits} edit${l.edits === 1 ? ' is' : 's are'} removed. Undo brings them back.`, 'Clear edits')) void after('clear_layer', { layer: l.layer }); } }, 'Clear'))))),
      r.unapplied.length
        ? h('div', { class: 'unapplied' },
          h('b', {}, `${r.unapplied.length} edit${r.unapplied.length > 1 ? 's' : ''} no longer appl${r.unapplied.length > 1 ? 'y' : 'ies'}`),
          h('span', { class: 'muted' }, ' — their target is gone after a seed, sketch or upstream change.'),
          h('ul', {}, ...r.unapplied.slice(0, 12).map((u: any) => h('li', {}, `${u.tool.replace(/_/g, ' ')} at ${u.at ? `${u.at[0].toFixed(1)}°, ${u.at[1].toFixed(1)}°` : '?'}: ${u.reason}`))),
          r.unapplied.length > 12 ? h('div', { class: 'muted' }, `and ${r.unapplied.length - 12} more`) : null,
          h('button', { onclick: async () => {
            for (const [layer, list] of byLayer) await mutate('remove_edits', { layer, indices: list.map((u) => u.index) });
            await render();
          } }, 'Remove them'))
        : h('p', { class: 'muted' }, stale ? 'Generate Stages 2 and 3 to check that every state, province and culture edit still applies.' : 'Every state, province and culture edit applies to the current map.'),
      h('div', { class: 'actions' },
        h('button', { disabled: !r.total, onclick: () => exportOverrides([...sel]) }, 'Export…'),
        h('button', { onclick: async () => { if (await importOverrides(replace)) await render(); } }, 'Import…'),
        h('label', { class: 'check', title: 'Imported layers replace the edits of the same layers instead of adding to them' },
          h('input', { type: 'checkbox', checked: replace, onchange: (e: Event) => (replace = (e.target as HTMLInputElement).checked) }), 'Replace on import'),
        h('span', { class: 'spacer' }),
        h('button', { onclick: () => dlg.close() }, 'Close')),
    );
  };
  await render();
}

async function exportOverrides(layers: string[]) {
  if (!layers.length) return toast('Tick at least one layer to export', true);
  const path = await api.pickSaveFile('Export override layers', 'Override bundle', ['json'], 'my-edits.fwm-overrides.json');
  if (!path) return;
  try {
    const r = await api.json('export_overrides', { path, layers });
    toast(`Exported ${r.layers.map((l: any) => `${l.layer} (${l.edits})`).join(', ')}`);
  } catch (e) {
    toast(String(e), true);
  }
}

async function importOverrides(replace: boolean): Promise<boolean> {
  const path = await api.pickFile('Import override layers', 'Override bundle', ['json']);
  if (!path) return false;
  try {
    const st = await api.json<Status & { imported: { layer: string; edits: number }[] }>('import_overrides', { path, replace });
    invalidate();
    await refreshStatus(st);
    toast(`${replace ? 'Replaced' : 'Added'} ${st.imported.map((l) => `${l.layer} (${l.edits})`).join(', ')}. Generate again to apply them.`);
    return true;
  } catch (e) {
    toast(String(e), true);
    return false;
  }
}

// ------------------------------------------------------------------ updates

type UpdatePrefs = { auto: boolean; betas: boolean | null; skip: string | null };

function updatePrefs(): UpdatePrefs {
  const d: UpdatePrefs = { auto: true, betas: null, skip: null };
  try {
    return { ...d, ...JSON.parse(localStorage.getItem('fwm.update') ?? '{}') };
  } catch {
    return d;
  }
}

function saveUpdatePrefs(p: UpdatePrefs) {
  try {
    localStorage.setItem('fwm.update', JSON.stringify(p));
  } catch { /* private mode: settings last for this session only */ }
}

/** At startup: learn this build's version and, unless turned off, ask GitHub for a newer release. */
async function startupUpdateCheck() {
  try {
    S.version = (await api.json('app_version')).version;
  } catch {
    return;
  }
  renderTopbar();
  const p = updatePrefs();
  if (!p.auto) return;
  try {
    S.update = await api.json<UpdateCheck>('update_check', { include_prereleases: p.betas });
  } catch {
    return; // offline or rate-limited: stay quiet, the About dialog can retry
  }
  renderTopbar();
  if (S.update.update_available && S.update.latest!.version !== p.skip) showUpdateBanner(S.update);
}

function showUpdateBanner(c: UpdateCheck) {
  document.querySelector('#update-banner')?.remove();
  const rel = c.latest!;
  const bar = h('div', { id: 'update-banner' },
    h('span', {}, h('b', {}, `Fantasy World Maker ${rel.version} is available`), ` (you have ${c.current}).`),
    h('button', { class: 'primary', onclick: () => installUpdate(c) }, c.installed ? 'Install and restart' : 'Download'),
    h('button', { onclick: () => openRelease(rel.url) }, 'What’s new'),
    h('button', { onclick: () => {
      saveUpdatePrefs({ ...updatePrefs(), skip: rel.version });
      bar.remove();
    } }, 'Skip this version'),
    iconButton('close', 'Remind me next time', () => bar.remove()));
  $('#topbar').after(bar);
}

async function openRelease(url: string) {
  if (!api.isTauri) {
    window.open(url, '_blank', 'noopener');
    return;
  }
  try {
    await api.json('update_open', { url });
  } catch (e) {
    toast(String(e), true);
  }
}

async function installUpdate(c: UpdateCheck) {
  const rel = c.latest!;
  if (!api.isTauri || !c.installed || !rel.installer) {
    // Portable copy or browser UI: the new zip comes from the release page.
    await openRelease(rel.url);
    return;
  }
  if (S.status?.dirty && !(await askConfirm(`Install ${rel.version} now?`, 'The app closes to install it, and unsaved changes to this world will be lost. Cancel to save first.', 'Install without saving'))) return;
  const stop = pollProgress();
  try {
    await api.json('update_install', { include_prereleases: c.include_prereleases });
    toast(`Installing ${rel.version}: the app closes and the installer opens. Your worlds are kept.`);
  } catch (e) {
    toast(`Update failed: ${e}`, true);
  } finally {
    stop();
  }
}

function onSettings() {
  if (dialogOpen()) return;
  const p = updatePrefs();
  const result = h('div', { class: 'result' });
  const show = (c: UpdateCheck) => {
    result.innerHTML = '';
    const rel = c.latest;
    if (!rel) {
      result.append(h('div', {}, `No ${c.include_prereleases ? '' : 'stable '}release on GitHub yet.`));
      return;
    }
    result.append(...[
      h('div', {}, c.update_available ? h('b', {}, `${rel.version} is available`) : `You have the newest ${c.include_prereleases ? '' : 'stable '}release.`,
        h('span', { class: 'muted' }, ` · ${rel.name}${rel.published_at ? `, ${rel.published_at.slice(0, 10)}` : ''}`)),
      rel.notes ? h('pre', { class: 'notes' }, rel.notes.slice(0, 1500)) : null,
      h('div', { class: 'row' },
        c.update_available ? h('button', { class: 'primary', onclick: () => installUpdate(c) }, api.isTauri && c.installed ? 'Install and restart' : 'Download') : null,
        h('button', { onclick: () => openRelease(rel.url) }, 'Release page')),
      api.isTauri && !c.installed ? h('div', { class: 'muted' }, 'This is the portable copy: download the new zip and unzip it over this folder, or use the installer.') : null,
    ].filter((x): x is HTMLElement => x !== null));
  };
  const check = async () => {
    result.textContent = 'Asking GitHub…';
    try {
      S.update = await api.json<UpdateCheck>('update_check', { include_prereleases: updatePrefs().betas });
      show(S.update);
      renderTopbar();
    } catch (e) {
      result.textContent = String(e);
    }
  };
  const isBeta = /-/.test(S.version);
  const dlg = openDialog('Settings', [
    h('h3', {}, 'Appearance'),
    h('label', { class: 'field' }, h('span', {}, 'Theme'), h('select', { onchange: (e: Event) => {
      try { localStorage.setItem('fwm.theme', (e.target as HTMLSelectElement).value); } catch { /* private mode: lasts for this session only */ }
      applyTheme();
    } }, ...([['dark', 'Dark'], ['light', 'Light'], ['system', 'Same as the system']] as const).map(([v, l]) => h('option', { value: v, selected: theme() === v }, l)))),
    h('h3', {}, 'Version and updates'),
    h('p', {}, `Fantasy World Maker ${S.version || '(unknown version)'}`, h('small', { class: 'muted block' }, 'Releases come from GitHub (Carboxylate652/FantasyWorldBuilder).')),
    h('label', { class: 'switch' }, h('span', {}, 'Check for updates at startup'), h('input', { type: 'checkbox', role: 'switch', checked: p.auto, onchange: (e: Event) => saveUpdatePrefs({ ...updatePrefs(), auto: (e.target as HTMLInputElement).checked }) })),
    h('label', { class: 'switch' }, h('span', {}, 'Include betas', h('small', {}, 'On by default while you run a beta')),
      h('input', { type: 'checkbox', role: 'switch', checked: p.betas ?? isBeta, onchange: (e: Event) => { saveUpdatePrefs({ ...updatePrefs(), betas: (e.target as HTMLInputElement).checked }); void check(); } })),
    result,
    h('div', { class: 'actions' }, h('button', { onclick: check }, 'Check for updates'), h('button', { class: 'primary', onclick: () => dlg.close() }, 'Done')),
  ]);
  if (S.update) show(S.update);
}

// ------------------------------------------------------------------ live simulation (Stages 3 and 4)

type GuideLog = { position: number; narration: string; actions: { action: string; args: any; ok: boolean; error?: string | null }[] };

let guideGen = 0;

const SIM = {
  /** Summary of the live run (sim_* replies). */
  state: null as any | null,
  tab: 'world' as 'world' | 'steer' | 'guide',
  /** Side panel of Stages 3 and 4: settings and results, or the live run. */
  view: 'setup' as 'setup' | 'live',
  playing: false,
  busy: false,
  actions: new Map<string, any[]>(),
  action: '',
  form: {} as Record<string, string>,
  note: '',
  advance: { cultures: 250, nations: 25 } as Record<string, number>,
  /** Stage 4: stop before an institution is born to choose its birthplace. */
  askBirth: true,
  /** Names of living nations and cultures of the live run, for hover text. */
  nations: new Map<number, any>(),
  cultures: new Map<number, any>(),
  guide: {
    running: false, goal: '', years: { cultures: 500, nations: 50 } as Record<string, number>, maxActions: 4,
    log: [] as GuideLog[], tokens: [0, 0], settings: null as any | null,
    settingsDraft: null as { provider: string; base_url: string; model: string; effort: string } | null,
    presets: [] as any[], showSettings: false, keyDraft: '',
  },
};

function loadGuidePrefs() {
  try {
    const g = JSON.parse(localStorage.getItem('fwm.guide') ?? '{}');
    if (typeof g.goal === 'string') SIM.guide.goal = g.goal;
    if (g.years && typeof g.years === 'object') {
      for (const k of ['cultures', 'nations']) {
        const v = Number(g.years[k]);
        if (Number.isFinite(v) && v >= 5) SIM.guide.years[k] = Math.round(v);
      }
    }
    const ma = Number(g.maxActions);
    if (Number.isFinite(ma) && ma >= 1) SIM.guide.maxActions = Math.max(1, Math.min(12, Math.round(ma)));
  } catch { /* ignore */ }
}

function saveGuidePrefs() {
  try {
    localStorage.setItem('fwm.guide', JSON.stringify({ goal: SIM.guide.goal, years: SIM.guide.years, maxActions: SIM.guide.maxActions }));
  } catch { /* ignore */ }
}

/** Show what the engine is doing over the map, and mark the running step, until the returned function is called. */
function pollProgress(): () => void {
  const prog = $('#progress');
  let stopped = false;
  const bar = h('progress', { max: 1 }) as HTMLProgressElement;
  const name = h('b', {}), what = h('span', {}), pct = h('em', {});
  const t = setInterval(async () => {
    if (stopped) return;
    try {
      const p = await api.json('progress');
      if (stopped || !p.running) return;
      const i = STEPS.findIndex((s) => s.key === p.step);
      name.textContent = p.task === 'update' ? 'Update' : p.task === 'export' ? 'Export' : i >= 0 ? STEPS[i].title : 'Working';
      what.textContent = p.msg || '';
      if (p.frac > 0) { bar.value = p.frac; pct.textContent = `${Math.round(p.frac * 100)}%`; } else { bar.removeAttribute('value'); pct.textContent = ''; }
      if (!prog.firstChild) prog.append(h('div', {}, name, what, pct), bar);
      document.querySelectorAll('#steps .card').forEach((c) => c.classList.toggle('running', p.task === 'run' && (c as HTMLElement).dataset.step === p.step));
    } catch { /* ignore */ }
  }, 150);
  return () => {
    stopped = true;
    clearInterval(t);
    prog.innerHTML = '';
  };
}

/** Take a reply that carries the session status and the live summary. */
async function applySim(r: any) {
  const { sim, ...status } = r;
  S.status = status as Status;
  SIM.state = sim ?? null;
  SIM.nations = new Map((sim?.nations ?? []).map((n: any) => [n.id, n]));
  SIM.cultures = new Map((sim?.cultures ?? []).map((c: any) => [c.id, c]));
  invalidate();
  renderTopbar();
  renderSteps();
  renderSim();
  await refreshLayer();
  refreshPlaces();
}

async function simCall(cmd: string, args: any = {}): Promise<any | null> {
  if (S.busy || SIM.busy) {
    toast('The engine is busy; try again in a moment.', true);
    return null;
  }
  SIM.busy = true;
  renderTopbar();
  renderSim();
  const stop = pollProgress();
  try {
    const r = await api.json(cmd, args);
    await applySim(r);
    return r;
  } catch (e) {
    toast(String(e), true);
    SIM.playing = false;
    return null;
  } finally {
    stop();
    SIM.busy = false;
    renderTopbar();
    renderSteps();
    renderSim();
    refreshPlaces();
  }
}

/** Step the live run; Stage 4 stops before an institution's birth when the user chooses birthplaces. */
function simStep(args: Record<string, unknown>) {
  const nations = S.status?.live?.stage === 'nations';
  return simCall('sim_step', { ...args, stop_at_choice: nations && SIM.askBirth });
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A year, with its month (1–12) when it is not January. */
function fmtYear(y: number, month?: number): string {
  return month && month > 1 ? `${MONTH_NAMES[month - 1] ?? ''} ${y}` : String(y);
}

/** A step length in months, as years when it is a whole number of them. */
function fmtStep(m: number): string {
  return m % 12 === 0 ? `${m / 12} yr steps` : `${m} month steps`;
}

async function simStart(stage: string) {
  if (isBusy()) return;
  guideGen++;
  SIM.view = 'live';
  goStage(stage === 'cultures' ? 3 : 4, stage, false);
  SIM.view = 'live';
  SIM.guide.log = [];
  SIM.guide.tokens = [0, 0];
  await simCall('sim_start', { stage });
  renderSteps();
  renderSim();
}

async function simPlay() {
  SIM.playing = !SIM.playing;
  renderSim();
  while (SIM.playing && S.status?.live && !S.status.live.done) {
    const r = await simStep({ steps: 1 });
    if (!r || SIM.state?.pending_institution) break;
  }
  SIM.playing = false;
  renderSim();
}

async function simCommit() {
  SIM.playing = false;
  SIM.guide.running = false;
  guideGen++;
  if (S.busy || SIM.busy) return;
  SIM.busy = true;
  renderTopbar();
  renderSim();
  const stop = pollProgress();
  try {
    const st = await api.json<Status & { committed: string; replayed: boolean }>('sim_commit', {});
    SIM.state = null;
    SIM.nations.clear();
    SIM.cultures.clear();
    SIM.view = 'setup';
    invalidate();
    await refreshStatus(st);
    toast(`Kept the ${st.committed === 'nations' ? 'Stage 4' : 'Stage 3'} run${st.replayed ? ' (re-run, since its inputs changed)' : ''}. Its directives are saved with the world.`);
  } catch (e) {
    toast(String(e), true);
  } finally {
    stop();
    SIM.busy = false;
    renderTopbar();
    renderSteps();
    renderSim();
    refreshPlaces();
  }
}

async function simCancel() {
  if (S.busy || SIM.busy) return;
  if (!(await askConfirm('Stop the live run?', 'The step keeps its previous result. The directives given so far stay with the world, in the override layers.', 'Stop the run'))) return;
  if (S.busy || SIM.busy) return;
  guideGen++;
  SIM.playing = false;
  SIM.guide.running = false;
  SIM.busy = true;
  renderTopbar();
  renderSim();
  try {
    const st = await api.json<Status>('sim_cancel', {});
    SIM.state = null;
    SIM.nations.clear();
    SIM.cultures.clear();
    SIM.view = 'setup';
    invalidate();
    SIM.busy = false;
    await refreshStatus(st);
  } catch (e) {
    SIM.busy = false;
    renderTopbar();
    renderSim();
    toast(String(e), true);
  }
}

async function simActions(stage: string): Promise<any[]> {
  if (!SIM.actions.has(stage)) SIM.actions.set(stage, await api.json('sim_actions', { stage }));
  return SIM.actions.get(stage)!;
}

/** Arguments from the directive form, by the action's schema. */
function formArgs(schema: any): any {
  const out: any = {};
  for (const [k, sp] of Object.entries<any>(schema.properties ?? {})) {
    const raw = (SIM.form[k] ?? '').trim();
    const types: string[] = Array.isArray(sp.type) ? sp.type : [sp.type];
    if (!raw) { out[k] = types.includes('null') ? null : types.includes('array') ? [] : undefined; continue; }
    if (types.includes('array')) out[k] = raw.split(/[\s,;]+/).filter(Boolean).map(Number);
    else if (types.includes('boolean')) out[k] = raw === 'true';
    else if (types.includes('integer')) out[k] = Math.round(Number(raw));
    else if (types.includes('number')) out[k] = Number(raw);
    else out[k] = raw;
  }
  return out;
}

async function guideSettingsLoad() {
  try {
    SIM.guide.settings = await api.json('guide_config_get', {});
    SIM.guide.settingsDraft = null;
    if (!SIM.guide.presets.length) SIM.guide.presets = await api.json('guide_presets', {});
  } catch (e) {
    SIM.guide.settings = { error: String(e) };
  }
  renderSim();
}

async function guideRun() {
  const g = SIM.guide;
  const live = S.status?.live;
  if (!live || isBusy()) return;
  if (!g.goal.trim()) return toast('Describe the history you want to see first', true);
  saveGuidePrefs();
  const myGen = ++guideGen;
  g.running = true;
  SIM.playing = false;
  renderTopbar();
  renderSim();
  const atStart = SIM.state && (SIM.state.stage === 'cultures' ? SIM.state.tick === 0 : SIM.state.year === SIM.state.start_year);
  const configuredYears = Number.isFinite(g.years[live.stage]) ? Math.max(5, Math.round(g.years[live.stage])) : 50;
  let years = atStart && !g.log.length ? 0 : configuredYears;
  try {
    while (g.running && myGen === guideGen) {
      const stop = pollProgress();
      let r: any;
      try {
        r = await api.json('guide_turn', { goal: g.goal, years, max_actions: g.maxActions });
      } catch (e) {
        toast(`Guide: ${e}`, true);
        stop();
        break;
      }
      stop();
      if (myGen !== guideGen || !S.status?.live) break;
      g.tokens[0] += r.input_tokens ?? 0;
      g.tokens[1] += r.output_tokens ?? 0;
      if (r.status) await applySim(r.status);
      if (myGen !== guideGen || !S.status?.live) break;
      if (r.done) break;
      g.log.push({ position: r.position, narration: r.narration, actions: r.actions ?? [] });
      const nextRaw = typeof r.next_years === 'number' && Number.isFinite(r.next_years) ? r.next_years : g.years[live.stage];
      years = Math.max(5, Math.round(Number.isFinite(nextRaw) ? nextRaw : 50));
      renderSim();
    }
  } finally {
    if (myGen === guideGen) g.running = false;
    renderTopbar();
    renderSim();
  }
}

/** City pins on the map in a live Stage 4 run: click to add, drag a pin to move it, or remove. */
async function cityPinGesture(tool: ToolId, start: Vec3, end: Vec3, moved: boolean) {
  const live = S.status?.live;
  if (!live || live.stage !== 'nations') return toast('Start Stage 4 step by step first: city pins steer a live run.', true);
  if (live.done) return toast('The run has reached its end; restart it to place pins.', true);
  const prov = await getField('province');
  if (!prov) return;
  const kind = await getField('province_kind');
  const provAt = (p: Vec3) => prov.values[S.grid!.nearest(p)];
  const onLand = (p: Vec3) => !kind || kind.values[S.grid!.nearest(p)] < 2;
  const pins: any[] = SIM.state?.pins ?? [];
  const near = (p: Vec3) => {
    let best: any = null, bd = 0.04;
    for (const pin of pins) {
      const d = angle(p, fromLatLon((pin.at[0] * Math.PI) / 180, (pin.at[1] * Math.PI) / 180));
      if (d < bd) { bd = d; best = pin; }
    }
    return best;
  };
  if (tool === 'city_unpin') {
    const pin = near(start);
    if (!pin) return toast('Click near a city pin to remove it.', true);
    await simCall('sim_directive', { action: 'pin_remove', args: { pin: pin.id }, note: `pin at ${pin.province_name} removed` });
    return;
  }
  const from = moved ? near(start) : null;
  if (from) {
    if (!onLand(end)) return toast('City pins go on land.', true);
    await simCall('sim_directive', { action: 'pin_move', args: { pin: from.id, province: provAt(end) } });
    return;
  }
  if (!onLand(moved ? end : start)) return toast('City pins go on land.', true);
  const value = S.toolValue['city_pin'] ?? 0.8;
  const label = await askText('New city pin', { label: 'What makes this city rise or fall?', value: value >= 0 ? 'boom town' : 'abandoned city', hint: 'Shown in the chronicle. You can leave it empty.' }, 'Place pin');
  if (label === null) return;
  await simCall('sim_directive', { action: 'pin_add', args: { province: provAt(moved ? end : start), value, years: null, label: label.trim() || null } });
}

/** Directive arguments that name a place, nation or culture, and what a click on the map gives for them. */
const PICKS: Record<string, string> = {
  province: 'province', provinces: 'province', from: 'province', to: 'province', state: 'state', states: 'state', region: 'region', regions: 'region',
  nation: 'nation', target: 'nation', culture: 'culture', culture_a: 'culture', culture_b: 'culture',
};
/** What a picked id is called on the map, for the line under the field. */
function idName(kind: string, id: number): string {
  const P = S.political;
  const x = kind === 'province' ? P?.byProv.get(id) : kind === 'state' ? P?.byState.get(id) : kind === 'region' ? P?.byRegion.get(id)
    : kind === 'nation' ? SIM.nations.get(id) ?? P?.byNation.get(id) : SIM.cultures.get(id) ?? P?.byCulture.get(id);
  return x?.name ?? '';
}

function startPick(key: string, kind: string, many: boolean) {
  S.pick = { key, kind, many };
  $('#pickbar').replaceChildren(h('span', {}, `Click a ${kind} on the map${many ? ' (click more to add them)' : ''}`), h('button', { class: 'small', onclick: stopPick }, many ? 'Done' : 'Cancel'));
  renderToolbar();
}

function stopPick() {
  S.pick = null;
  $('#pickbar').replaceChildren();
  renderToolbar();
}

/** Fill the waiting directive field from the clicked cell. */
async function pickAt(p: Vec3) {
  const pick = S.pick;
  if (!pick || !S.grid) return;
  let d: any;
  try {
    d = await api.json('probe', { cell: S.grid.nearest(p), month: null });
    await political();
  } catch (e) { return toast(String(e), true); }
  if (pick !== S.pick) return;
  const id = pick.kind === 'province' ? d.province : pick.kind === 'state' ? d.state : pick.kind === 'region' ? S.political?.byState.get(d.state)?.region : pick.kind === 'nation' ? d.owner : d.culture;
  if (!id) return toast(`There is no ${pick.kind} here.`, true);
  if (pick.many) {
    const ids = (SIM.form[pick.key] ?? '').split(/[\s,;]+/).filter(Boolean);
    if (!ids.includes(String(id))) ids.push(String(id));
    SIM.form[pick.key] = ids.join(', ');
  } else {
    SIM.form[pick.key] = String(id);
    stopPick();
  }
  renderSim();
}

/** Arguments of a directive as readable text. */
function argText(args: any): string {
  return Object.entries(args ?? {}).filter(([, v]) => v !== null && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => {
      const names = PICKS[k] ? (Array.isArray(v) ? v : [v]).map((x) => idName(PICKS[k], Number(x)) || `#${x}`).join(', ') : String(v).replace(/_/g, ' ');
      return `${k.replace(/_/g, ' ')} ${names}`;
    }).join(', ');
}

const words = (s: string) => { const t = s.replace(/_/g, ' '); return t[0].toUpperCase() + t.slice(1); };

/** The live simulation, in the side panel of Stages 3 and 4. */
function renderSim() {
  const box = document.querySelector('#simpanel') as HTMLElement | null;
  if (!box || !S.status) return;
  const stage = STEPS[STAGES[S.stage - 1].from].key;
  box.hidden = !LIVE_STEPS.includes(stage) || SIM.view !== 'live';
  if (box.hidden) { box.innerHTML = ''; return; }
  keepFocus(box, () => { box.innerHTML = ''; fillSim(box, stage); });
}

function fillSim(box: HTMLElement, stage: string) {
  const live = S.status!.live;
  const n = stage === 'cultures' ? 3 : 4;
  if (!live || live.stage !== stage) {
    const ready = S.status!.steps[STAGES[n - 1].from - 1]?.state === 'done';
    box.append(h('div', { class: 'sim-start' },
      h('h3', {}, stage === 'cultures' ? 'Watch the cultures spread' : 'Watch history unfold'),
      h('p', { class: 'muted' }, 'Run the simulation a step at a time, watch it on the map, and steer it with directives or with an AI guide that aims for the history you describe.'),
      h('p', { class: 'muted' }, 'Directives are saved with the world, so running the stage again replays the same history.'),
      live ? h('p', { class: 'muted' }, 'Another live run is open. Finish or stop it first.')
        : h('button', { class: 'primary', disabled: isBusy(), 'data-f': 'start', onclick: () => simStart(stage) }, ready ? 'Start step by step' : 'Generate earlier stages and start')));
    return;
  }
  const st = SIM.state;
  const nations = live.unit === 'year';
  const frac = nations && st ? (live.position + ((live.month ?? 1) - 1) / 12 - st.start_year) / Math.max(1, live.end - st.start_year) : live.position / Math.max(1, live.end);
  const busy = isBusy();
  const adv = SIM.advance[stage];
  const advBtn = h('button', { disabled: busy || live.done, 'data-f': 'adv', onclick: () => simStep({ years: SIM.advance[stage] }) }, `Advance ${adv}`);
  box.append(
    h('div', { class: 'clock' },
      h('b', {}, nations ? fmtYear(live.position, live.month ?? undefined) : `Generation ${live.position}`),
      h('span', { class: 'muted' }, nations ? `to ${live.end}` : `of ${live.end}`),
      h('small', {}, [st?.era ? `${nations ? st.era : `Era ${st.era}`}${nations ? ' era' : ''}` : '', !nations && st ? `year ${Math.round(st.year).toLocaleString()}` : '', st?.step_months ? fmtStep(st.step_months) : '', live.done ? 'finished' : ''].filter(Boolean).join(' · '))),
    h('progress', { class: 'sim-prog', max: 1, value: Math.min(1, Math.max(0, frac)), 'aria-label': 'Progress of the run' }),
    h('div', { class: 'row transport' },
      h('button', { class: `with-icon ${SIM.playing ? 'on' : 'primary'}`, disabled: S.busy || (SIM.busy && !SIM.playing) || SIM.guide.running || live.done, 'data-f': 'play', onclick: simPlay }, icon(SIM.playing ? 'pause' : 'play'), SIM.playing ? 'Pause' : 'Play'),
      iconButton('step', nations ? 'One step' : 'One generation', () => simStep({ steps: 1 }), { disabled: busy || live.done, 'data-f': 'one' }),
      h('button', { disabled: busy || live.done, 'data-f': 'era', title: 'Run until the next era begins', onclick: () => simStep({ to: 'era' }) }, 'Next era'),
      iconButton('end', 'Run to the end', () => simStep({ to: 'end' }), { disabled: busy || live.done, 'data-f': 'end' })),
    h('div', { class: 'row' }, advBtn,
      h('input', { type: 'number', class: 'years', min: 1, step: 1, value: adv, 'data-f': 'adv-n', 'aria-label': 'Years to advance', onchange: (e: Event) => {
        const el = e.target as HTMLInputElement;
        const v = Number(el.value);
        SIM.advance[stage] = Number.isFinite(v) && v >= 1 ? Math.round(v) : SIM.advance[stage];
        el.value = String(SIM.advance[stage]);
        advBtn.textContent = `Advance ${SIM.advance[stage]}`;
      } }), h('span', { class: 'muted' }, 'years')),
    h('div', { class: 'seg wide', role: 'group', 'aria-label': 'Live run' },
      ...(['world', 'steer', 'guide'] as const).map((t) => h('button', { class: SIM.tab === t ? 'on' : '', 'aria-pressed': SIM.tab === t, 'data-f': `tab-${t}`, onclick: () => { SIM.tab = t; if (S.pick) stopPick(); if (t === 'guide' && !SIM.guide.settings) guideSettingsLoad(); renderSim(); } }, t === 'world' ? 'World' : t === 'steer' ? 'Steer' : 'AI guide'))),
  );
  const body = h('div', { class: 'sim-body' });
  box.append(body, h('div', { class: 'actions sticky' },
    h('button', { disabled: S.busy || SIM.busy, 'data-f': 'stop', title: 'Leave the run; the step keeps its previous result', onclick: simCancel }, 'Stop'),
    h('button', { disabled: busy, 'data-f': 'restart', title: 'Start again from the beginning (directives so far are replayed)', onclick: () => simStart(stage) }, 'Restart'),
    h('button', { class: 'primary', disabled: busy, 'data-f': 'keep', title: 'Run to the end and keep this history as the stage result', onclick: simCommit }, live.done ? 'Keep this history' : 'Finish and keep')));
  if (!st) return;
  if (stage === 'nations') {
    const pend = st.pending_institution;
    if (pend && SIM.tab !== 'world') {
      body.append(h('button', { class: 'live-note', 'data-f': 'pend', onclick: () => { SIM.tab = 'world'; if (S.pick) stopPick(); renderSim(); } }, h('span', {}, `${words(pend.name)} is ready to be born`), 'Choose where'));
    } else if (pend) {
      const choose = async (province: number | null) => {
        const r = await simCall('sim_directive', { action: 'institution_birth', args: { institution: pend.index, province }, note: province === null ? 'left to chance' : '' });
        if (r) toast(`${words(pend.name)} will be born ${province === null ? 'where chance takes it' : 'in ' + (pend.candidates.find((c: any) => c.province === province)?.name ?? '#' + province)}. Step on.`);
      };
      body.append(h('div', { class: 'callout' },
        h('b', {}, `${words(pend.name)} is ready to be born`),
        h('p', { class: 'muted' }, 'Choose its birthplace among the gold stars on the map, or let chance pick one, weighted by their scores.'),
        ...pend.candidates.map((c: any) => h('div', { class: 'item' },
          h('button', { class: 'link', title: 'Show on the map', onclick: () => R.lookAt(fromLatLon((c.at[0] * Math.PI) / 180, (c.at[1] * Math.PI) / 180)) }, c.name, h('small', {}, `${c.owner_name} · score ${c.score}`)),
          h('button', { class: 'small', disabled: busy, onclick: () => choose(c.province) }, 'Choose'))),
        h('button', { disabled: busy, onclick: () => choose(null) }, 'Let chance decide')));
    }
  }
  const fmtM = (x: number) => (x >= 1e6 ? `${(x / 1e6).toFixed(1)} M` : `${Math.round(x / 1000)}k`);
  const line = (text: string) => h('p', { class: 'muted' }, text);
  const swatch = (c: number[]) => h('i', { class: 'swatch', style: `background: rgb(${c.map(Math.round).join(',')})` });
  if (SIM.tab === 'world') {
    if (stage === 'cultures') {
      body.append(h('div', { class: 'summary' }, stat('Cultures', `${st.cultures.length} in ${st.groups} groups`), stat('People', fmtM(st.population)), stat('Settled', `${st.settled_provinces} of ${st.land_provinces} provinces`)));
      body.append(h('h4', {}, 'Largest cultures'), h('div', { class: 'list' }, ...st.cultures.slice(0, 10).map((c: any) => h('div', { class: 'item' }, h('span', {}, swatch(cultureColor(c.id, c.group)), c.name),
        h('span', { class: 'muted' }, `${fmtM(c.population)} · ${c.provinces} prov.${c.regions?.[0]?.name ? ' · ' + c.regions[0].name : ''}`)))));
      const ev = (st.events ?? []).slice(-8).reverse();
      if (ev.length) body.append(h('h4', {}, 'Recent events'), ...ev.map((e: any) => line(`${Math.round(e.year)}: ${e.event} ${SIM.cultures.get(e.culture)?.name ?? '#' + e.culture}${e.other ? ' / ' + (SIM.cultures.get(e.other)?.name ?? '#' + e.other) : ''}`)));
    } else {
      body.append(h('div', { class: 'summary' }, stat('Nations', String(st.nations.length)), stat('People', fmtM(st.population)), stat('Land ruled', `${st.ruled_provinces} of ${st.land_provinces} provinces`), stat('Railway lines', String(st.railways))));
      if (st.leader) body.append(line(`Most advanced: ${st.leader.name} (${st.leader.era}, technology ${Math.round(st.leader.tech)}). ${Object.entries(st.eras ?? {}).map(([k, v]) => `${v} ${k}`).join(', ')}.`));
      body.append(h('h4', {}, 'Largest nations'), h('div', { class: 'list' }, ...st.nations.slice(0, 12).map((n: any) => h('button', { class: 'item link', title: `Show the capital. ${n.rank ? n.rank + ', ' : ''}treasury ${fmtM(n.treasury)}`, onclick: () => {
        const p = S.political?.byProv.get(n.capital);
        if (p?.center) R.lookAt(fromLatLon((p.center[0] * Math.PI) / 180, (p.center[1] * Math.PI) / 180));
      } }, h('span', {}, swatch(nationColor(n.id)), n.name),
        h('span', { class: 'muted' }, `${n.era} · ${n.provinces} prov.${n.overseas_provinces ? ` (${n.overseas_provinces} overseas)` : ''} · ${fmtM(n.population)}${n.bankrupt ? ' · bankrupt' : ''}${n.reforming ? ' · reforming' : ''}`)))));
      const ev = (st.events ?? []).slice(-10).reverse();
      if (ev.length) body.append(h('h4', {}, 'Recent events'), ...ev.map((e: any) => line(`${e.year}: ${e.text}`)));
      if (st.cities?.length) body.append(h('h4', {}, 'Largest cities'), h('div', { class: 'list' }, ...st.cities.slice(0, 8).map((c: any) => h('div', { class: 'item' },
        h('span', {}, `${c.name}${c.capital ? ' ★' : ''}`),
        h('span', { class: 'muted' }, `${fmtM(c.population)}${[c.station ? 'station' : '', c.airport ? 'airport' : ''].filter(Boolean).map((x) => ' · ' + x).join('')}${c.attraction ? ' · pull ' + (c.attraction > 0 ? '+' : '') + c.attraction : ''}${SIM.nations.get(c.owner) ? ' · ' + SIM.nations.get(c.owner).name : ''}`)))));
      if (st.pins?.length) {
        body.append(h('h4', {}, `City pins (${st.ruins ?? 0} cities in ruins)`), h('div', { class: 'list' }, ...st.pins.map((p: any) => h('div', { class: 'item' },
          h('span', {}, `${p.province_name}${p.label ? ', ' + p.label : ''}`), h('span', { class: 'muted' }, `#${p.id} · ${p.value > 0 ? '+' : ''}${p.value}${p.by === 'guide' ? ' · guide' : ''}`),
          iconButton('close', 'Remove this pin', () => simCall('sim_directive', { action: 'pin_remove', args: { pin: p.id } }), { disabled: busy || live.done })))));
      } else if (st.ruins) body.append(line(`${st.ruins} cities in ruins. City pins (Y) can revive or empty a city.`));
      const born = (st.institutions ?? []).filter((x: any) => x.born !== null);
      if (born.length || st.next_institution) body.append(h('h4', {}, 'Institutions'),
        ...born.map((x: any) => line(`${x.name}: ${x.born}, ${x.province_name}; ${x.nations_in_era} nations in its era`)),
        ...(st.next_institution ? [line(`Next: ${st.next_institution.name}, from ${st.next_institution.earliest}${st.next_institution.chosen ? ' (birthplace chosen)' : ''}`)] : []));
      const tr = st.transport;
      const km = (x: number) => Math.round(x).toLocaleString();
      if (tr) body.append(h('h4', {}, 'Transport'), line(`Roads: ${km(tr.road_km.track)} km track, ${km(tr.road_km.paved)} km paved, ${km(tr.road_km.highway)} km highway. Rail: ${km(tr.rail_km)} km, ${tr.junctions} junctions. ${tr.ports ?? 0} ports, ${tr.airports} airports.`));
      for (const e of (st.empires ?? []).filter((x: any) => x.dissolved === null)) body.append(line(`${e.name}: emperor #${e.emperor}, ${e.kings} kings, ${e.dukes} dukes, ${e.territory_provinces} provinces of imperial territory`));
      if (st.tags?.length) body.append(line(`Tags: ${st.tags.map((t: any) => `${t.tag}${t.scope === 'world' ? '' : ' (' + t.scope + ' #' + t.id + ')'}`).join(', ')}`));
      if (st.effects?.length) body.append(h('h4', {}, 'In effect'), ...st.effects.map((e: any) => line(`${e.effect}, ${idName('nation', e.nation) || 'nation #' + e.nation}${e.target ? ' → ' + (idName('nation', e.target) || '#' + e.target) : ''}${e.factor !== undefined ? ' ×' + e.factor : ''} until ${e.until}`)));
      body.append(h('label', { class: 'switch' }, h('span', {}, 'Ask me where institutions are born', h('small', {}, 'Stops the run before each birth')), h('input', { type: 'checkbox', role: 'switch', 'data-f': 'ask', checked: SIM.askBirth, onchange: (e: Event) => { SIM.askBirth = (e.target as HTMLInputElement).checked; } })));
    }
  }
  if (SIM.tab === 'steer') {
    const acts = SIM.actions.get(stage);
    if (!acts) {
      body.append(line('Loading directives…'));
      simActions(stage).then(renderSim).catch((e) => toast(`Failed to load directives: ${e}`, true));
    } else {
      if (!acts.some((a) => a.name === SIM.action)) SIM.action = acts[0]?.name ?? '';
      const a = acts.find((x) => x.name === SIM.action);
      body.append(h('label', { class: 'field' }, h('span', {}, 'Directive'), h('select', { 'data-f': 'action', onchange: (e: Event) => { SIM.action = (e.target as HTMLSelectElement).value; SIM.form = {}; if (S.pick) stopPick(); renderSim(); } },
        ...acts.map((x) => h('option', { value: x.name, selected: x.name === SIM.action }, words(x.name))))));
      if (a) {
        body.append(line(a.description));
        const form = h('div', { class: 'sim-form' });
        for (const [k, sp] of Object.entries<any>(a.schema.properties ?? {})) {
          const types: string[] = Array.isArray(sp.type) ? sp.type : [sp.type];
          const many = types.includes('array');
          const kind = PICKS[k] ?? (a.name === 'tag' && k === 'id' && (SIM.form.scope ?? 'world') !== 'world' ? SIM.form.scope : undefined);
          const optional = types.includes('null');
          const range = sp.minimum !== undefined ? `${sp.minimum} to ${sp.maximum}` : '';
          const choices: string[] | null = sp.enum ?? (types.includes('boolean') ? ['true', 'false'] : null);
          if (choices && SIM.form[k] === undefined) SIM.form[k] = choices[0];
          const id = `d-${k}`;
          const names = kind ? (SIM.form[k] ?? '').split(/[\s,;]+/).filter(Boolean).map((x) => idName(kind, Number(x))).filter(Boolean).join(', ') : '';
          form.append(h('div', { class: `field ${kind ? 'wide' : ''}` }, h('label', { for: id, title: sp.description ?? '' }, words(k), optional ? h('small', {}, ' optional') : null),
            h('div', { class: 'row' }, choices
              ? h('select', { id, 'data-f': id, onchange: (e: Event) => { SIM.form[k] = (e.target as HTMLSelectElement).value; renderSim(); } }, ...choices.map((c) => h('option', { value: c, selected: SIM.form[k] === c }, types.includes('boolean') ? (c === 'true' ? 'Yes' : 'No') : words(c))))
              : h('input', { id, 'data-f': id, type: types.includes('number') || types.includes('integer') ? 'number' : 'text', placeholder: many ? 'ids, e.g. 12, 40' : kind ? 'id' : range, value: SIM.form[k] ?? '', step: 'any', oninput: (e: Event) => (SIM.form[k] = (e.target as HTMLInputElement).value) }),
              kind ? h('button', { class: `with-icon ${S.pick?.key === k ? 'on' : ''}`, 'data-f': `${id}-pick`, onclick: () => (S.pick?.key === k ? (stopPick(), renderSim()) : (startPick(k, kind, many), renderSim())) }, icon('target'), 'Pick') : null),
            names ? h('small', { class: 'muted' }, names) : null));
        }
        form.append(h('label', { class: 'field wide' }, h('span', {}, 'Note for the chronicle', h('small', {}, ' optional')), h('input', { type: 'text', 'data-f': 'note', placeholder: 'Why it happens', value: SIM.note, oninput: (e: Event) => (SIM.note = (e.target as HTMLInputElement).value) })));
        body.append(form, h('button', { class: 'primary', disabled: busy || live.done, 'data-f': 'apply', onclick: async () => {
          if (S.pick) stopPick();
          const r = await simCall('sim_directive', { action: a.name, args: formArgs(a.schema), note: SIM.note });
          if (r) { SIM.note = ''; renderSim(); toast(`${words(a.name)} applies from the next step`); }
        } }, 'Apply from the next step'));
      }
      const applied = [...(st.queued ?? []).map((d: any) => ({ ...d, queued: true })), ...(st.directives ?? []).slice(-14).reverse()];
      if (applied.length) body.append(h('h4', {}, 'Directives so far'), ...applied.map((d: any) => {
        const when = d.year !== undefined ? fmtYear(d.year, d.month) : d.tick;
        const what = d.action === 'note' ? `“${d.args?.text ?? ''}”` : `${words(d.action)}: ${argText(d.args)}`;
        return line(`${when}: ${what}${d.note ? '. ' + d.note : ''}${d.by === 'guide' ? ' (guide)' : ''}${d.queued ? ' (from the next step)' : d.applied === false ? ' (no effect)' : ''}`);
      }));
    }
  }
  if (SIM.tab === 'guide') fillGuide(body, stage, live);
}

/** The AI guide tab: provider settings, the goal and the log of its turns. */
function fillGuide(body: HTMLElement, stage: string, live: NonNullable<Status['live']>) {
  const g = SIM.guide;
  const cfg = g.settings;
  const ready = cfg && !cfg.error && cfg.model && (cfg.has_key || (cfg.base_url ?? '').includes('localhost') || (cfg.base_url ?? '').includes('127.0.0.1'));
  body.append(
    h('div', { class: 'row' },
      h('span', { class: 'muted' }, cfg?.error ? cfg.error : cfg ? `${cfg.provider === 'anthropic' ? 'Anthropic' : 'OpenAI-compatible'} · ${cfg.model || 'no model'} · ${cfg.has_key ? 'key ' + (cfg.key_source === 'settings' ? cfg.key_hint : 'from ' + cfg.key_source) : 'no key'}` : 'Loading settings…'),
      h('button', { class: 'small', 'data-f': 'g-set', 'aria-expanded': g.showSettings, onclick: () => {
        g.showSettings = !g.showSettings;
        if (g.showSettings && cfg && !cfg.error) {
          g.settingsDraft = { provider: cfg.provider, base_url: cfg.base_url, model: cfg.model, effort: cfg.effort };
        } else {
          g.settingsDraft = null;
          g.keyDraft = '';
        }
        renderSim();
      } }, g.showSettings ? 'Hide' : ready ? 'Provider' : 'Set up')),
  );
  if (g.showSettings && cfg && !cfg.error) {
    const draft = g.settingsDraft ?? (g.settingsDraft = { provider: cfg.provider, base_url: cfg.base_url, model: cfg.model, effort: cfg.effort });
    const preset = h('select', { 'data-f': 'g-preset', onchange: (e: Event) => {
      const pr = g.presets.find((x) => x.id === (e.target as HTMLSelectElement).value);
      if (pr) { Object.assign(draft, { provider: pr.provider, base_url: pr.base_url, model: pr.model }); renderSim(); }
    } }, h('option', { value: '' }, 'Choose a provider…'), ...g.presets.map((pr) => h('option', { value: pr.id, selected: !!pr.base_url && pr.base_url === draft.base_url && pr.provider === draft.provider }, pr.label)));
    const hint = g.presets.find((pr) => pr.base_url && pr.base_url === draft.base_url)?.hint ?? '';
    const inp = (k: keyof typeof draft, label: string, ph = '') => h('label', { class: 'field wide' }, h('span', {}, label), h('input', { type: 'text', 'data-f': `g-${k}`, value: draft[k] ?? '', placeholder: ph, oninput: (e: Event) => (draft[k] = (e.target as HTMLInputElement).value) }));
    body.append(h('div', { class: 'box' }, h('div', { class: 'sim-form' },
      h('label', { class: 'field wide' }, h('span', {}, 'Provider'), preset),
      h('label', { class: 'field' }, h('span', {}, 'Format'), h('select', { 'data-f': 'g-format', onchange: (e: Event) => { draft.provider = (e.target as HTMLSelectElement).value; renderSim(); } },
        h('option', { value: 'anthropic', selected: draft.provider === 'anthropic' }, 'Anthropic Messages API'), h('option', { value: 'openai', selected: draft.provider === 'openai' }, 'OpenAI-compatible'))),
      draft.provider === 'anthropic' ? h('label', { class: 'field' }, h('span', {}, 'Effort'), h('select', { 'data-f': 'g-effort', onchange: (e: Event) => (draft.effort = (e.target as HTMLSelectElement).value) },
        ...['low', 'medium', 'high'].map((x) => h('option', { value: x, selected: draft.effort === x }, x)))) : null,
      inp('base_url', 'Base URL', 'https://…'), inp('model', 'Model', 'model id'),
      h('label', { class: 'field wide' }, h('span', {}, 'API key'), h('input', { type: 'password', 'data-f': 'g-key', autocomplete: 'off', value: g.keyDraft, placeholder: cfg.has_key ? (cfg.key_source === 'settings' ? `saved (${cfg.key_hint}); type to replace` : `using ${cfg.key_source}`) : 'Paste your key', oninput: (e: Event) => (g.keyDraft = (e.target as HTMLInputElement).value) })),
    ), hint ? h('p', { class: 'muted' }, hint) : null,
    h('p', { class: 'muted' }, `Saved on this computer only (${cfg.path}), never in a world.`),
    h('div', { class: 'row' },
      h('button', { class: 'primary', 'data-f': 'g-save', onclick: async () => {
        try {
          const args: any = { provider: draft.provider, base_url: draft.base_url, model: draft.model, effort: draft.effort };
          if (g.keyDraft) args.api_key = g.keyDraft;
          g.settings = await api.json('guide_config_set', args);
          g.settingsDraft = { provider: g.settings.provider, base_url: g.settings.base_url, model: g.settings.model, effort: g.settings.effort };
          g.keyDraft = '';
          toast('Guide settings saved');
        } catch (e) { toast(String(e), true); }
        renderSim();
      } }, 'Save'),
      h('button', { 'data-f': 'g-test', onclick: async () => {
        const stop = pollProgress();
        try { const r = await api.json('guide_test', {}); toast(`${r.model}: ${r.text}`); } catch (e) { toast(String(e), true); }
        stop();
      } }, 'Test'),
      cfg.key_source === 'settings' ? h('button', { onclick: async () => {
        try {
          g.settings = await api.json('guide_config_set', { api_key: '' });
          g.settingsDraft = { provider: g.settings.provider, base_url: g.settings.base_url, model: g.settings.model, effort: g.settings.effort };
          toast('Saved API key removed');
        } catch (e) { toast(String(e), true); }
        renderSim();
      } }, 'Forget key') : null)));
  }
  body.append(
    h('label', { class: 'field' }, h('span', {}, 'The history you want to see'),
      h('textarea', { rows: 5, 'data-f': 'goal', placeholder: stage === 'cultures' ? 'Two great peoples: one on the western continent, one spread over the islands. The steppe people should split into many tribes.' : 'A sea empire grows in the south and colonises the east; by 1800 it breaks into three kingdoms. The northern city-states stay independent.', oninput: (e: Event) => { g.goal = (e.target as HTMLTextAreaElement).value; } }, g.goal)),
    h('div', { class: 'sim-form' },
      h('label', { class: 'field' }, h('span', {}, 'Years per turn'), h('input', { type: 'number', 'data-f': 'g-years', min: 5, value: g.years[stage], onchange: (e: Event) => {
        const el = e.target as HTMLInputElement;
        const v = Number(el.value);
        g.years[stage] = Number.isFinite(v) && v >= 5 ? Math.round(v) : g.years[stage];
        el.value = String(g.years[stage]);
      } })),
      h('label', { class: 'field' }, h('span', {}, 'Directives per turn, at most'), h('input', { type: 'number', 'data-f': 'g-max', min: 1, max: 12, value: g.maxActions, onchange: (e: Event) => {
        const el = e.target as HTMLInputElement;
        const v = Number(el.value);
        g.maxActions = Number.isFinite(v) ? Math.max(1, Math.min(12, Math.round(v))) : g.maxActions;
        el.value = String(g.maxActions);
      } }))),
    h('div', { class: 'row' },
      g.running
        ? h('button', { class: 'on', 'data-f': 'g-run', onclick: () => { g.running = false; renderSim(); } }, 'Pause after this turn')
        : h('button', { class: 'primary', 'data-f': 'g-run', disabled: S.busy || SIM.busy || live.done || !ready, title: ready ? '' : 'Set up a provider, model and key first', onclick: guideRun }, g.log.length ? 'Continue guiding' : 'Start guiding'),
      h('span', { class: 'muted' }, g.tokens[0] ? `${g.tokens[0].toLocaleString()} tokens in, ${g.tokens[1].toLocaleString()} out` : ready ? '' : 'Set up a provider first.')),
    h('p', { class: 'muted' }, 'Each turn the simulation advances, the model reads a summary of the world and your goal, then issues directives and writes a line for the chronicle. The directives are saved, so running the stage again needs no model.'),
  );
  for (const t of [...g.log].reverse().slice(0, 30)) {
    body.append(h('div', { class: 'guide-turn' }, h('b', {}, String(Math.round(t.position))), ' ', t.narration || h('span', { class: 'muted' }, '(no note)'),
      ...t.actions.map((a) => h('div', { class: a.ok ? 'muted' : 'err' }, `${a.ok ? '✓' : '✗'} ${words(a.action)} ${a.ok ? argText(a.args) : a.error ?? ''}`))));
  }
}

// ------------------------------------------------------------------ side panel: stages and step cards

/** The four stage tabs, with how far each stage is generated. */
function renderStages() {
  const st = S.status!;
  const box = $('#stages');
  keepFocus(box, () => {
    box.innerHTML = '';
    for (const s of STAGES) {
      const states = st.steps.slice(s.from, s.to).map((x) => x.state);
      const state = states.every((x) => x === 'done') ? 'done' : states.some((x) => x === 'stale') ? 'stale' : states.some((x) => x === 'done') ? 'part' : 'empty';
      const live = st.live && STEPS[s.from].key === st.live.stage;
      const say = live ? 'live run' : { done: 'up to date', stale: 'stale', part: 'partly generated', empty: 'not generated' }[state];
      box.append(h('button', {
        role: 'tab', 'aria-selected': S.stage === s.stage, tabindex: S.stage === s.stage ? 0 : -1, 'data-f': `stage-${s.stage}`, class: `${state} ${live ? 'live' : ''}`,
        title: `Stage ${s.stage}: ${s.title} (${say})`, 'aria-label': `Stage ${s.stage}, ${s.name}, ${say}`,
        onclick: () => goStage(s.stage),
        onkeydown: (e: KeyboardEvent) => {
          const to = e.key === 'ArrowRight' ? s.stage + 1 : e.key === 'ArrowLeft' ? s.stage - 1 : 0;
          if (to < 1 || to > 4) return;
          e.preventDefault();
          goStage(to);
          ($('#stages').children[to - 1] as HTMLElement).focus();
        },
      }, h('span', { class: 'mark' }, state === 'done' ? icon('check') : String(s.stage)), h('span', {}, s.name)));
    }
  });
}

function renderSteps() {
  const st = S.status;
  if (!st) return;
  renderStages();
  const box = $('#steps');
  const def = STAGES[S.stage - 1];
  const single = def.to - def.from === 1;
  const liveHere = LIVE_STEPS.includes(STEPS[def.from].key);
  keepFocus(box, () => {
    box.innerHTML = '';
    box.append(h('div', { class: 'steps-head' }, h('h2', {}, def.title),
      h('label', { class: 'switch small', title: 'Re-run the edited step automatically after each brush stroke' }, h('span', {}, 'Auto-update'),
        h('input', { type: 'checkbox', role: 'switch', 'data-f': 'auto', checked: S.autoRun, onchange: (e: Event) => (S.autoRun = (e.target as HTMLInputElement).checked) }))));
    if (S.stage === 1 && !introSeen()) {
      const tip = h('div', { class: 'tip' }, iconButton('close', 'Hide this tip', () => { try { localStorage.setItem('fwm.intro', '1'); } catch { /* ignore */ } S.introHidden = true; tip.remove(); }),
        h('b', {}, 'Start here'), h('p', {}, 'Paint land with the tools on the map, or keep the generated continents. Then press “Generate planet” at the top. Every step below can be opened, tuned and run again.'));
      box.append(tip);
    }
    if (st.live && !(liveHere && STEPS[def.from].key === st.live.stage)) {
      const n = STAGES.find((x) => STEPS[x.from].key === st.live!.stage)!;
      box.append(h('button', { class: 'live-note', 'data-f': 'live-note', onclick: () => goStage(n.stage) }, h('i', {}), h('span', {}, `Live run of Stage ${n.stage}`, h('small', {}, st.live.unit === 'year' ? `Year ${st.live.position} of ${st.live.end}` : `Generation ${st.live.position} of ${st.live.end}`)), 'Show'));
    }
    if (liveHere) box.append(viewSwitch());
    if (liveHere && SIM.view === 'live') return;
    for (let i = def.from; i < def.to; i++) box.append(stepCard(STEPS[i], i, st.steps[i], single));
  });
  box.classList.toggle('head-only', liveHere && SIM.view === 'live');
}

function introSeen(): boolean {
  if (S.introHidden) return true;
  try { return localStorage.getItem('fwm.intro') === '1'; } catch { return true; }
}

/** Stages 3 and 4: settings, or the simulation step by step. */
function viewSwitch(): HTMLElement {
  const set = (v: 'setup' | 'live') => { SIM.view = v; renderSteps(); renderSim(); };
  return h('div', { class: 'seg wide', role: 'group', 'aria-label': 'Panel' },
    h('button', { class: SIM.view === 'setup' ? 'on' : '', 'aria-pressed': SIM.view === 'setup', 'data-f': 'v-setup', onclick: () => set('setup') }, 'Settings and results'),
    h('button', { class: SIM.view === 'live' ? 'on' : '', 'aria-pressed': SIM.view === 'live', 'data-f': 'v-live', onclick: () => set('live') }, S.status!.live && S.status!.live.stage === S.openStep ? 'Live run' : 'Step by step'));
}

const isDefault = (p: Param) => {
  const d = S.status!.defaults?.[p.group]?.[p.key];
  // The seed is an identity, not a setting that is on or off its default.
  return d === undefined || p.key === 'seed' || d === S.status!.params[p.group][p.key];
};

/** A labelled line with the number of edits of a layer and a button that clears them. */
function editsRow(n: number, one: string, many: string, clear: () => void, extra = ''): HTMLElement {
  return h('div', { class: 'row edits' }, h('span', { class: 'muted' }, `${n} ${n === 1 ? one : many}${extra}`), n ? h('button', { class: 'small', onclick: clear }, 'Clear') : null);
}

function stepCard(ui: StepUI, idx: number, ss: StepStatus, single: boolean): HTMLElement {
  const open = single || S.openStep === ui.key;
  const say = ss.state === 'done' ? 'Up to date' : ss.state === 'stale' ? 'Stale' : 'Not run';
  const time = ss.millis ? (ss.millis < 1000 ? `${ss.millis} ms` : `${(ss.millis / 1000).toFixed(1)} s`) : '';
  const inner = [h('span', { class: 'num' }, ss.state === 'done' ? icon('check') : String(idx + 1)), h('span', { class: 'title' }, ui.title),
    h('span', { class: `state ${ss.state}`, title: time ? `Last run took ${time}` : '' }, ss.state === 'done' && time ? time : say)];
  const head = single ? h('div', { class: 'card-head' }, ...inner)
    : h('button', { class: 'card-head', 'aria-expanded': open, 'data-f': `step-${ui.key}`, onclick: () => openStep(open ? '' : ui.key) }, ...inner, icon('chevron'));
  const card = h('section', { class: `card ${open ? 'open' : ''} ${ss.state}`, 'data-step': ui.key }, head);
  if (!open) return card;

  const body = h('div', { class: 'card-body' }, h('p', { class: 'muted' }, ui.blurb));
  if (ui.more) body.append(fold(`${ui.key}/more`, 'How it works', false, [h('p', { class: 'muted' }, ui.more)]));
  // Sketch parameters that only one base uses are shown with that base.
  const base = S.status!.edits.sketch_base;
  const unused = (p: Param) => (p.key === 'auto_continents' && base !== 'generated') || (p.key === 'drawing_freedom_km' && base !== 'drawing');
  const params = ui.params.filter((p) => !unused(p));
  const sections = SECTIONS[ui.key];
  if (!sections) {
    const form = h('div', { class: 'params' });
    if (ui.key === 'sketch') form.append(h('div', { class: 'param' }, h('div', { class: 'p-row' }, h('label', { for: 'p-sketch-base' }, 'Start from'),
      h('select', { id: 'p-sketch-base', 'data-f': 'sketch-base', onchange: (ev: Event) => mutate('set_sketch_base', { value: (ev.target as HTMLSelectElement).value }, 'sketch') },
        ...([['generated', 'Generated continents'], ['drawing', 'My rough drawing'], ['ocean', 'Empty ocean']] as const).map(([v, label]) => h('option', { value: v, selected: base === v }, label))))));
    for (const p of params) form.append(paramInput(p));
    body.append(form);
  } else {
    // A parameter without a group still shows, at the end.
    const other = params.map((p) => p.key).filter((key) => !sections.some(([, keys]) => keys.includes(key)));
    [...sections, ...(other.length ? [['Other', other] as [string, string[]]] : [])].forEach(([title, keys], k) => {
      const list = keys.map((key) => params.find((p) => p.key === key)).filter((p): p is Param => !!p);
      const changed = list.filter((p) => !isDefault(p)).length;
      body.append(fold(`${ui.key}/${title}`, title, k === 0, [h('div', { class: 'params' }, ...list.map(paramInput))], changed ? `${changed} changed` : ''));
    });
  }

  // Step-specific extras.
  const e = S.status!.edits;
  const clear = (layer: string, rerun?: string) => () => void mutate('clear_layer', { layer }, rerun);
  const file = (path: string, reload: () => void, remove: () => void) => h('div', { class: 'row' }, h('span', { class: 'muted file', title: path }, path.split(/[\\/]/).pop()),
    h('button', { class: 'small', onclick: reload }, 'Reload'), h('button', { class: 'small', onclick: remove }, 'Remove'));
  if (ui.key === 'sketch') {
    const sm = ss.state === 'done' ? ss.meta : null;
    body.append(
      h('p', { class: 'muted' }, e.sketch_base === 'drawing'
        ? 'Draw a rough layout with the land and sea brushes. The generator gives it natural coasts, peninsulas, gulfs and islands, and keeps each landmass’s size; another seed gives other details. “Freedom from the drawing” sets how far coasts may stray.'
        : e.sketch_base === 'generated' ? 'Strokes paint over the continents generated from the seed.' : 'Strokes paint land exactly; coast noise only decides soft brush edges.'),
      h('div', { class: 'row edits' }, h('span', { class: 'muted' }, `${e.sketch_strokes} stroke${e.sketch_strokes === 1 ? '' : 's'}`
        + (sm?.drawing_kept !== undefined && e.sketch_base === 'drawing' ? ` · ${Math.round(sm.drawing_kept * 100)}% of the drawn land is land` : '')),
        e.sketch_strokes || e.pins.length || e.arrows.length ? h('button', { class: 'small', onclick: async () => {
          if (await askConfirm('Clear the sketch?', 'Every sketch stroke, plate pin and motion arrow is removed. Undo brings them back.', 'Clear sketch')) await mutate('clear_layer', { layer: 'sketch' }, 'sketch');
        } }, 'Clear') : null));
  }
  if (ui.key === 'plates') {
    const list = h('div', { class: 'list' });
    e.pins.forEach((p, i) => list.append(h('div', { class: 'item' }, h('span', {}, `Pin, ${p.kind}`), h('span', { class: 'muted' }, `${p.lat.toFixed(1)}°, ${p.lon.toFixed(1)}°`), iconButton('close', 'Remove this pin', () => mutate('remove_pin', { index: i })))));
    e.arrows.forEach((a, i) => list.append(h('div', { class: 'item' }, h('span', {}, `Arrow, ${Math.round(a.bearing_deg)}°`), h('span', { class: 'muted' }, `${a.speed_mm_yr} mm/yr`), iconButton('close', 'Remove this arrow', () => mutate('remove_arrow', { index: i })))));
    if (e.pins.length || e.arrows.length) body.append(h('h4', {}, 'Pins and arrows'), list);
    body.append(editsRow(e.plate_strokes, 'plate paint stroke', 'plate paint strokes', clear('plates')));
  }
  if (ui.key === 'relief') {
    const imp = e.elevation_import;
    body.append(h('h4', {}, 'Heightmap'),
      imp ? file(imp.path, () => importHeightmap(imp.path, imp.encoding), () => mutate('import_heightmap', { path: null }, 'relief'))
        : h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Replace the generated relief with an equirectangular PNG, for example an exported heightmap you edited.'), h('button', { class: 'small', onclick: () => importHeightmap() }, 'Import…')),
      editsRow(e.elevation_strokes, 'elevation edit', 'elevation edits', clear('elevation')));
  }
  if (ui.key === 'biomes') body.append(editsRow(e.biome_strokes, 'biome paint stroke', 'biome paint strokes', clear('biomes')));
  if (ui.key === 'habitability') body.append(editsRow(e.barrier_strokes, 'barrier stroke', 'barrier strokes', clear('barriers')), editsRow(e.site_pins, 'site pin', 'site pins', clear('sites')));
  if (ui.key === 'states') body.append(editsRow(e.state_strokes, 'state paint stroke', 'state paint strokes', clear('states')), editsRow(e.fertility_strokes, 'fertility stroke', 'fertility strokes', clear('fertility', 'habitability')));
  if (ui.key === 'cultures') {
    const pins = e.band_pins ?? [];
    const founders = ss.meta?.founders ?? [];
    const ce = e.culture_edits ?? 0;
    const locked = ss.meta?.locked_cultures ?? 0;
    body.append(h('h4', {}, 'Founding peoples'),
      h('div', { class: 'row edits' }, h('span', { class: 'muted' }, pins.length
        ? `${pins.length} founding-band pins (${pins.reduce((a, b) => a + b.bands, 0)} bands) replace the random founders.`
        : 'Random founders, hollow circles on the map. Pin them to move or resize them.'),
        !pins.length && founders.length ? h('button', { class: 'small', onclick: () => pinFounders(founders) }, 'Pin these') : null,
        pins.length ? h('button', { class: 'small', onclick: clear('bands', 'cultures') }, 'Clear') : null),
      editsRow(e.attraction_strokes, 'attraction stroke', 'attraction strokes', clear('attraction', 'cultures')),
      h('h4', {}, 'Culture editor'),
      h('p', { class: 'muted' }, 'Merge, split, paint, re-parent, rename and lock cultures with the tools on the map. Edits apply at the end of the run and come back whenever Stage 3 re-runs.'),
      editsRow(ce, 'culture edit', 'culture edits', async () => {
        if (await askConfirm('Clear the culture edits?', 'Every culture edit is removed, locks included. Undo brings them back.', 'Clear edits')) await mutate('clear_layer', { layer: 'cultures' }, 'cultures');
      }, locked ? `, ${locked} locked` : ''));
  }
  if (ui.key === 'nations') {
    const seeds = e.nation_seeds ?? [];
    const n0 = S.status!.params.nations.initial_nations ?? 0;
    body.append(h('h4', {}, 'Nations at the start'),
      h('div', { class: 'row edits' }, h('span', { class: 'muted' }, seeds.length
        ? `${seeds.length} nation seed${seeds.length > 1 ? 's' : ''} (${seeds.map((x) => x.name || 'unnamed').join(', ')}), then ${n0} more by chance.`
        : `${n0} nations by chance. Place nation seeds (X) to choose where they are.`),
        seeds.length ? h('button', { class: 'small', onclick: clear('nation_seeds', 'nations') }, 'Clear') : null));
  }
  if (ui.key === 'provinces') {
    const imp = e.province_import;
    body.append(h('h4', {}, 'Province map'),
      imp ? file(imp.png, () => importProvinces(imp.png, imp.csv), () => mutate('import_provinces', { png: null }, 'provinces'))
        : h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Replace the generated provinces with an edited provinces.png and definition.csv. The files are checked first.'), h('button', { class: 'small', onclick: () => importProvinces() }, 'Import…')),
      editsRow(e.province_strokes, 'province paint stroke', 'province paint strokes', clear('provinces')));
  }

  if (ss.meta && ss.state !== 'empty') body.append(fold(`${ui.key}/results`, 'Results', true, [summary(ui.key, ss.meta)], ss.state === 'stale' ? 'stale' : ''));

  const later = S.status!.steps.slice(idx).filter((x) => x.state !== 'empty').length;
  const busy = isBusy();
  card.append(body, h('div', { class: 'actions sticky' },
    idx > 0 && later ? h('button', { disabled: busy, 'data-f': 'clear-from', title: `Remove the results of this step and the ${later > 1 ? 'later ones' : 'next'} (your edits stay); run again to rebuild them`, onclick: () => clearResults(ui.key, later) }, 'Clear from here') : null,
    h('button', { class: ss.state === 'done' ? '' : 'primary', disabled: busy || ss.state === 'done', 'data-f': 'run', onclick: () => run(ui.key) },
      busy ? 'Working…' : ss.state === 'done' ? 'Up to date' : idx === 0 ? 'Build grid' : idx > 0 && S.status!.steps[idx - 1].state === 'done' ? 'Run this step' : `Run steps up to ${idx + 1}`)));
  return card;
}

/** A foldable group whose state is remembered while the app is open. */
function fold(id: string, title: string, openAtFirst: boolean, kids: HTMLElement[], note = ''): HTMLElement {
  return h('details', { class: 'fold', open: S.sections.get(id) ?? openAtFirst, ontoggle: (e: Event) => S.sections.set(id, (e.target as HTMLDetailsElement).open) },
    h('summary', { 'data-f': `fold-${id}` }, icon('chevron'), h('span', {}, title), note ? h('em', { class: note === 'stale' ? 'stale' : '' }, note) : null), ...kids);
}

/** Choose how the grey values of a heightmap mean heights. */
function askEncoding(): Promise<any | null> {
  return new Promise((resolve) => {
    let out: any = null;
    const lo = h('input', { type: 'number', value: -11000, step: 100, 'aria-label': 'Black, in metres' }) as HTMLInputElement;
    const hi = h('input', { type: 'number', value: 9000, step: 100, 'aria-label': 'White, in metres' }) as HTMLInputElement;
    const err = h('p', { class: 'field-err', role: 'alert' });
    const opt = (value: string, title: string, note: string, checked = false, extra?: HTMLElement) =>
      h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'enc', value, checked }), h('span', {}, h('b', {}, title), h('small', {}, note), extra));
    const form = h('form', { onsubmit: (e: Event) => {
      e.preventDefault();
      const kind = (form.querySelector('input[name=enc]:checked') as HTMLInputElement).value;
      if (kind === 'linear') {
        const a = lo.valueAsNumber, b = hi.valueAsNumber;
        if (!Number.isFinite(a) || !Number.isFinite(b) || a >= b) { err.textContent = 'White must be higher than black, for example −11000 and 9000.'; return; }
        out = { kind, min_m: a, max_m: b };
      } else out = kind === 'paradox8' ? { kind, sea_level_value: 20, max_elevation_m: 6500, max_depth_m: 6000 } : { kind };
      d.close();
    } },
      opt('heightmap16', 'Exported by this app, 16-bit', 'heightmap16.png from Export', true),
      opt('paradox8', 'Exported for CK3 or Victoria 3, 8-bit', 'Sea level at grey value 20'),
      opt('linear', 'Another heightmap', 'Grey values rise evenly between two heights', false, h('div', { class: 'row' }, 'Black', lo, 'm, white', hi, 'm')), err,
      h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => d.close() }, 'Cancel'), h('button', { type: 'submit', class: 'primary' }, 'Import')));
    for (const i of [lo, hi]) i.addEventListener('focus', () => { (form.querySelector('input[value=linear]') as HTMLInputElement).checked = true; });
    const d = openDialog('What do the grey values mean?', [form], { onClose: () => resolve(out) });
    (form.querySelector('input') as HTMLElement).focus();
  });
}

async function importHeightmap(path?: string, encoding?: any) {
  if (isBusy()) return;
  const p = path ?? (await api.pickPng('Import heightmap (equirectangular PNG)'));
  if (!p) return;
  const enc = encoding ?? (await askEncoding());
  if (!enc) return;
  await mutate('import_heightmap', { path: p, encoding: enc }, 'relief');
}

async function importProvinces(png?: string, csv?: string | null) {
  if (isBusy()) return;
  const p = png ?? (await api.pickPng('Import provinces.png (one colour per province)'));
  if (!p || isBusy()) return;
  const c = png ? csv ?? null : await api.pickFile('Its definition.csv (cancel to number the colours automatically)', 'definition.csv', ['csv']);
  if (isBusy()) return;
  S.busy = true;
  try {
    const st = await api.json<Status & { report?: any }>('import_provinces', { png: p, csv: c });
    const w: string[] = st.report?.warnings ?? [];
    toast(w.length ? `Imported ${st.report.provinces} provinces with ${w.length} warning(s): ${w[0]}` : `Imported ${st.report?.provinces ?? ''} provinces`);
    S.status = st;
    S.busy = false;
    if (S.autoRun) await run('provinces');
    else {
      invalidate();
      await refreshStatus(st);
    }
  } catch (err) {
    S.busy = false;
    toast(String(err), true);
  }
}

/** One setting: its name, an explanation on demand, a slider or number, and a reset once it differs from the default. */
function paramInput(p: Param): HTMLElement {
  const v = S.status!.params[p.group][p.key];
  const id = `p-${p.group}-${p.key}`;
  const changed = !isDefault(p);
  const def = S.status!.defaults?.[p.group]?.[p.key];
  const shown = (x: number) => p.options?.find(([o]) => o === x)?.[1] ?? Number(x).toLocaleString(undefined, { maximumFractionDigits: 5 });
  const hintKey = `hint/${p.group}.${p.key}`;
  const row = h('div', { class: `param ${changed ? 'changed' : ''}`, 'data-param': `${p.group}.${p.key}` });
  const hint = p.hint ? h('p', { class: 'hint', id: `${id}-hint`, hidden: !S.sections.get(hintKey) }, p.hint) : null;
  const label = h('span', { class: 'p-label' }, h('label', { for: id }, p.label),
    hint ? h('button', { class: 'info', 'aria-label': `About ${p.label}`, 'aria-expanded': !hint.hidden, 'data-f': `${id}-info`, title: p.hint, onclick: (e: Event) => {
      hint.hidden = !hint.hidden;
      S.sections.set(hintKey, !hint.hidden);
      (e.currentTarget as HTMLElement).setAttribute('aria-expanded', String(!hint.hidden));
    } }, '?') : null);
  const reset = changed ? iconButton('reset', `Reset to ${shown(def)}`, () => setParam(p.group, p.key, def), { class: 'tiny', 'data-f': `${id}-reset` }) : null;
  if (p.options) {
    row.append(h('div', { class: 'p-row' }, label, reset, h('select', { id, 'data-f': id, onchange: (e: Event) => setParam(p.group, p.key, Number((e.target as HTMLSelectElement).value)) },
      ...p.options.map(([val, l]) => h('option', { value: val, selected: val === v }, l)))));
    if (hint) row.append(hint);
    return row;
  }
  const num = h('input', { id, 'data-f': id, type: 'number', min: p.min, max: p.max, step: p.step, value: v, 'aria-describedby': hint ? `${id}-hint` : null }) as HTMLInputElement;
  const slider = p.max! - p.min! <= 100 && p.key !== 'seed'
    ? (h('input', { type: 'range', 'data-f': `${id}-range`, 'aria-label': p.label, min: p.min, max: p.max, step: p.step, value: v }) as HTMLInputElement) : null;
  num.addEventListener('change', () => {
    const nv = num.value.trim() === '' ? NaN : Number(num.value);
    if (!Number.isFinite(nv)) {
      num.value = String(S.status!.params[p.group][p.key]);
      return;
    }
    if (slider) slider.value = num.value;
    setParam(p.group, p.key, nv);
  });
  // The setting is sent when the slider is let go: sending while it moves would rebuild the panel under the pointer.
  slider?.addEventListener('input', () => { num.value = slider.value; });
  slider?.addEventListener('change', () => setParam(p.group, p.key, Number(slider.value)));
  const dice = p.key === 'seed' ? iconButton('dice', 'Random seed', () => {
    const s = Math.floor(Math.random() * 1e9);
    num.value = String(s);
    setParam('planet', 'seed', s);
  }, { 'data-f': 'dice' }) : null;
  row.append(h('div', { class: 'p-row' }, label, reset, num, dice));
  if (slider) row.append(slider);
  if (hint) row.append(hint);
  return row;
}

/** Turn the random founders of the last run into pins (one band each), so they can be moved, resized or removed. */
async function pinFounders(founders: { lat: number; lon: number; bands: number }[]) {
  if (isBusy()) return;
  S.busy = true;
  try {
    for (const f of founders) {
      await api.json('add_stroke', { stroke: { tool: 'band_pin', value: f.bands, radius_km: 100, points: [[f.lat, f.lon]] } });
    }
    const st = await api.json<Status>('status', {});
    S.status = st;
    S.busy = false;
    invalidate();
    await refreshStatus(st);
    toast(`Pinned ${founders.length} founders`);
  } catch (err) {
    S.busy = false;
    toast(String(err), true);
  }
}

function stat(k: string, v: string) {
  return h('div', { class: 'stat' }, h('span', {}, k), h('b', {}, v));
}

function summary(key: string, m: any): HTMLElement {
  const box = h('div', { class: 'summary' });
  const fmt = (x: number, d = 0) => x.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });
  switch (key) {
    case 'planet':
      box.append(stat('Cells', fmt(m.cells)), stat('Spacing', `${fmt(m.spacing_km)} km`), stat('Cell area', `${fmt(m.cell_area_km2)} km²`), stat('Surface', `${fmt(m.surface_mkm2)} M km²`));
      break;
    case 'sketch':
      box.append(stat('Land', `${fmt(m.land_fraction * 100, 1)} %`), stat('Land area', `${fmt(m.land_area_mkm2)} M km²`), stat('Strokes', String(m.strokes)));
      break;
    case 'plates': {
      box.append(stat('Plates', String(m.plate_count)), stat('Continental', String(m.continental_plates)), stat('Landmasses', String(m.landmasses)));
      const list = h('div', { class: 'plates' });
      for (const p of (m.plates ?? []).slice().sort((a: any, b: any) => b.area_mkm2 - a.area_mkm2).slice(0, 14)) {
        const c = plateColor(p.id).map(Math.round);
        list.append(h('div', { class: 'plate', title: 'Plate id for plate paint' },
          h('i', { style: `background: rgb(${c.join(',')})` }), `#${p.id}`, h('span', {}, `${fmt(p.area_mkm2, 1)} M km²`),
          h('span', {}, `${fmt(p.omega_deg_myr * 111 * S.status!.params.planet.radius_km / 6371)} mm/yr`), h('span', {}, p.continental_fraction > 0.5 ? 'cont.' : 'ocean')));
      }
      box.append(list);
      break;
    }
    case 'relief': {
      box.append(stat('Highest', `${fmt(m.max_elevation_m)} m`), stat('Deepest', `${fmt(m.min_elevation_m)} m`), stat('Hotspots', String((m.hotspots ?? []).length)));
      const b = m.boundary_km ?? {};
      const names: [string, number][] = [['continent_continent', 1], ['ocean_continent', 2], ['ocean_ocean', 3], ['ocean_rift', 4], ['continental_rift', 5], ['transform', 6]];
      const total = names.reduce((a, [k]) => a + (b[k] ?? 0), 0) || 1;
      box.append(h('div', { class: 'bars' }, ...names.map(([k, i]) => {
        const entry = BOUNDARY[i] ?? [k, [128, 128, 128]];
        return bar(entry[0], (b[k] ?? 0) / total, entry[1], `${fmt((b[k] ?? 0) / 1000)}k km`);
      })));
      break;
    }
    case 'climate':
      box.append(stat('Global mean', `${fmt(m.global_mean_temp_c, 1)} °C`), stat('Precipitation', `${fmt(m.global_precip_mm)} mm/yr`),
        stat('Hadley edge', `${fmt(m.hadley_edge_deg)}°`), stat('Ferrel edge', `${fmt(m.ferrel_edge_deg)}°`));
      if (m.zonal) box.append(zonalChart(m.zonal));
      break;
    case 'hydrology': {
      if (m.channel_loss_m3s !== undefined) box.append(stat('Lost in dry channels', `${fmt(m.channel_loss_m3s)} m³/s`));
      box.append(stat('Rivers', `${fmt(m.river_km ?? 0)} km`), stat('Lakes', `${m.lakes} (${m.endorheic_lakes} endorheic)`), stat('Eroded', `${fmt(m.eroded_km3 / 1000)}k km³`));
      const list = h('div', { class: 'list' });
      (m.major_rivers ?? []).forEach((r: any, i: number) => list.append(h('div', { class: 'item link', onclick: () => R.lookAt(fromLatLon((r.lat * Math.PI) / 180, (r.lon * Math.PI) / 180)) },
        `${i + 1}. ${fmt(r.discharge_m3s)} m³/s · ${fmt(r.width_m ?? 0)} m wide · ${fmt(r.length_km)} km · basin ${fmt(r.basin_mkm2, 2)} M km²`)));
      box.append(h('h4', {}, 'Largest rivers (click to view)'), list);
      if (m.largest_lakes?.length) {
        const ll = h('div', { class: 'list' });
        for (const l of m.largest_lakes) {
          ll.append(h('div', { class: 'item link', title: `Inflow ${fmt(l.inflow_m3s)} m³/s (rivers and runoff, plus rain on the lake), evaporation ${fmt(l.evaporation_m3s)} m³/s, outflow ${fmt(l.outflow_m3s)} m³/s`,
            onclick: () => R.lookAt(fromLatLon((l.lat * Math.PI) / 180, (l.lon * Math.PI) / 180)) },
            h('span', {}, `${l.class} · ${fmt(l.area_km2)} km² · ${fmt(l.level_m)} m`),
            h('span', { class: 'muted' }, `in ${fmt(l.inflow_m3s)} / evap ${fmt(l.evaporation_m3s)} / out ${fmt(l.outflow_m3s)}`)));
        }
        box.append(h('h4', {}, 'Largest lakes · water balance in m³/s (click to view)'), ll);
      }
      if (m.climate_feedback) box.append(stat('Climate with lakes', `${fmt(m.climate_feedback.global_mean_temp_c, 1)} °C, ${fmt(m.climate_feedback.global_precip_mm)} mm/yr`));
      box.append(stat('Lake area', `${fmt(m.lake_area_km2 ?? 0)} km²`), stat('Inland basins', String(m.inland_seas ?? 0)));
      break;
    }
    case 'biomes': {
      const ks = Object.entries(m.koppen_share ?? {}).sort((a: any, b: any) => b[1] - a[1]).slice(0, 10) as [string, number][];
      box.append(h('h4', {}, 'Köppen share of land'), h('div', { class: 'bars' }, ...ks.map(([k, v]) => {
        const e = KOPPEN.find((x) => x[0] === k);
        return bar(e ? `${k} ${e[2]}` : k, v, e ? e[1] : [128, 128, 128], `${fmt(v * 100, 1)} %`);
      })));
      const ts = Object.entries(m.terrain_share ?? {}).sort((a: any, b: any) => b[1] - a[1]).slice(0, 8) as [string, number][];
      box.append(h('h4', {}, 'Terrain'), h('div', { class: 'bars' }, ...ts.map(([k, v]) => {
        const te = TERRAIN.find((x) => x[0] === k);
        return bar(k, v, te ? te[1] : [128, 128, 128], `${fmt(v * 100, 1)} %`);
      })));
      break;
    }
    case 'habitability':
      box.append(stat('Mean habitability', fmt(m.mean_habitability, 2)), stat('Habitable land (≥ 0.4)', `${fmt(m.habitable_share * 100)} %`),
        stat('Border rivers', `${fmt(m.border_river_km)} km`), stat('Backbone rivers', `${fmt(m.backbone_river_km)} km`));
      if (m.springs !== undefined) box.append(stat('Springs in dry land', fmt(m.springs)));
      if (m.painted_cells) box.append(stat('Painted cells', fmt(m.painted_cells)));
      break;
    case 'states': {
      box.append(stat('States', `${fmt(m.states)} (target ${fmt(m.target_states)})`), stat('Regions', fmt(m.regions)), stat('Continents', fmt(m.continents)),
        stat('Mean area', `${fmt(m.mean_area_km2 / 1000)}k km²`), stat('Range', `${fmt(m.smallest_km2 / 1000)}k – ${fmt(m.largest_km2 / 1000)}k km²`),
        stat('Islands joined across water', fmt(m.attached_islands)));
      const list = h('div', { class: 'list' });
      box.append(h('h4', {}, 'Continents · most populous states (click to view)'), list);
      political().then((P) => {
        if (!P) return;
        for (const c of P.continents) list.append(h('div', { class: 'item' }, h('b', {}, c.name), h('span', { class: 'muted' }, `${c.states} states · ${c.regions} regions · ${fmt(c.area_km2 / 1e6, 1)} M km²`)));
        const top = [...P.states].sort((a, b) => b.capacity_km2 - a.capacity_km2).slice(0, 10);
        for (const s of top) {
          const c = stateColor(s.id).map(Math.round);
          const r = P.byRegion.get(s.region);
          list.append(h('div', { class: 'item link', onclick: () => R.lookAt(fromLatLon((s.capital[0] * Math.PI) / 180, (s.capital[1] * Math.PI) / 180)) },
            h('span', {}, h('i', { class: 'swatch', style: `background: rgb(${c.join(',')})` }), `${s.name}`),
            h('span', { class: 'muted' }, `${r ? r.name + ' · ' : ''}${fmt(s.area_km2 / 1000)}k km² · habitability ${fmt(s.habitability, 2)}`)));
        }
      });
      break;
    }
    case 'nations': {
      box.append(stat('Nations', `${fmt(m.nations)} in ${m.start_date} (${fmt(m.nations_ever)} ever since ${m.start_year})`),
        stat('Land ruled', `${fmt((m.ruled_share ?? 0) * 100)}%`), stat('Population', `${fmt((m.population ?? 0) / 1e6, 1)} M`),
        stat('History', `${fmt(m.conquests)} capitals taken, ${fmt(m.independences)} independences, ${fmt(m.colonies)} colonies`),
        stat('Eras', `${m.leader ? m.leader.name + ' leads (' + m.leader.era + ')' : '—'}${m.eras ? ' · ' + Object.entries(m.eras).map(([k, v]) => `${v} ${k}`).join(', ') : ''}`),
        stat('Railways', `${fmt(m.railways)} lines over ${fmt(m.railway_provinces)} provinces${m.transport ? ', ' + fmt(m.transport.rail_km) + ' km, ' + m.transport.junctions + ' junctions' : ''}`),
        ...(m.transport ? [stat('Roads & air', `${fmt(m.transport.road_km.track)} km track, ${fmt(m.transport.road_km.paved)} km paved, ${fmt(m.transport.road_km.highway)} km highway · ${m.transport.airports} airports`)] : []),
        ...(m.bankruptcies ? [stat('Bankruptcies', fmt(m.bankruptcies))] : []),
        stat('Cities', `${fmt(m.metropolises ?? 0)} passed a million · ${fmt(m.ruins ?? 0)} lie in ruins`));
      if (m.directives?.length) box.append(stat('Directives', `${m.directives.filter((d: any) => d.action !== 'note').length} applied, ${m.directives.filter((d: any) => d.by === 'guide').length} by the guide`));
      const list = h('div', { class: 'list' });
      box.append(list);
      political().then((P) => {
        if (!P || !P.nations.length) return;
        const living = P.nations.filter((n) => n.ended === null).sort((a, b) => b.population - a.population);
        for (const n of living.slice(0, 14)) {
          const nc = nationColor(n.id).map(Math.round);
          const cap = P.byProv.get(n.capital);
          list.append(h('div', { class: 'item link', onclick: () => cap?.center && R.lookAt(fromLatLon((cap.center[0] * Math.PI) / 180, (cap.center[1] * Math.PI) / 180)) },
            h('span', {}, h('i', { class: 'swatch', style: `background: rgb(${nc.join(',')})` }), n.name),
            h('span', { class: 'muted' }, `${n.government} · ${n.culture_name} · ${n.era ?? ''} · ${n.provinces} prov. · ${fmt(n.population / 1e6, 1)} M${n.overseas_provinces ? ' · ' + n.overseas_provinces + ' overseas' : ''}`)));
        }
        const ev = P.nationEvents.filter((e) => e.event !== 'railway').slice(-12).reverse();
        if (ev.length) list.append(h('h4', {}, 'Chronicle (latest)'), ...ev.map((e) => h('div', { class: 'muted small' }, `${e.year}: ${e.text}`)));
      });
      break;
    }
    case 'cultures': {
      box.append(stat('Cultures', `${fmt(m.cultures)} in ${fmt(m.groups)} groups`), stat('Population', `${fmt(m.population / 1e6, 1)} M of ${fmt(m.capacity / 1e6, 1)} M possible`),
        stat('History', `${fmt(m.years)} years: ${fmt(m.splits)} splits, ${fmt(m.merged)} merges, ${fmt(m.extinct)} died out`), stat('Bands', fmt(m.bands)));
      if (m.desert_towns !== undefined) {
        const by = Object.entries(m.desert_towns_by_cause ?? {}).map(([k, v]) => `${v} ${k}`).join(', ');
        box.append(stat('Desert towns (dry, no river, ≥ 10,000 people)', `${fmt(m.desert_towns)}${by ? ' — ' + by : ''}`));
      }
      const list = h('div', { class: 'list' });
      box.append(list);
      political().then((P) => {
        if (!P || !P.cultures.length) return;
        const yr = (y: number) => `year ${fmt(y)}`;
        for (const g of P.groups.slice(0, 12)) {
          const gc = groupColor(g.id).map(Math.round);
          list.append(h('div', { class: 'item' }, h('b', {}, h('i', { class: 'swatch', style: `background: rgb(${gc.join(',')})` }), g.name),
            h('span', { class: 'muted' }, `${fmt(g.population / 1e6, 1)} M people`)));
          const members = (g.cultures as number[]).map((c) => P.byCulture.get(c)).filter(Boolean).sort((a, b) => b.population - a.population);
          for (const c of members) {
            const cc = cultureColor(c.id, c.group).map(Math.round);
            const parent = c.parent ? P.byCulture.get(c.parent) : null;
            const origin = parent ? `Split from ${parent.name} in ${yr(c.founded_year)}` : `Emerged in ${yr(c.founded_year)}`;
            list.append(h('div', { class: 'item', title: origin + (c.locked ? '. Locked: re-running keeps it as it is.' : '') },
              h('span', {}, '\u00a0\u00a0', h('i', { class: 'swatch', style: `background: rgb(${cc.join(',')})` }), c.name, c.locked ? ' 🔒' : ''),
              h('span', { class: 'muted' }, `${fmt(c.population / 1e6, 2)} M · ${c.provinces} prov.${parent ? ' · from ' + parent.name : ''}`)));
          }
        }
        // Family tree: every living culture under its ancestors (ended ones greyed).
        const kids = new Map<number, any[]>();
        const keep = new Set<number>();
        for (const c of P.cultures) if (c.alive) for (let x: any = c; x && !keep.has(x.id); x = x.parent ? P.byCulture.get(x.parent) : null) keep.add(x.id);
        for (const c of P.cultures) if (keep.has(c.id)) { const k = c.parent && keep.has(c.parent) ? c.parent : 0; if (!kids.has(k)) kids.set(k, []); kids.get(k)!.push(c); }
        const tree = h('div', { class: 'list' });
        const walk = (pid: number, depth: number) => {
          for (const c of (kids.get(pid) ?? []).sort((a, b) => a.founded_year - b.founded_year || a.id - b.id)) {
            const cc = cultureColor(c.id, c.group).map(Math.round);
            const fate = c.alive ? `${fmt(c.population / 1e6, 2)} M` : `${c.fate === 'merged' ? 'merged into ' + (P.byCulture.get(c.fate_other)?.name ?? '?') : 'died out'} in ${yr(c.ended_year)}`;
            tree.append(h('div', { class: 'item', style: c.alive ? '' : 'opacity:0.55' },
              h('span', { class: 'tree-name', style: `padding-left:${4 + Math.min(depth, 8) * 10}px` }, depth ? '└ ' : '', h('i', { class: 'swatch', style: `background: rgb(${cc.join(',')})` }), c.name, c.locked ? ' 🔒' : ''),
              h('span', { class: 'muted' }, `${yr(c.founded_year)} · ${fate}`)));
            walk(c.id, depth + 1);
          }
        };
        walk(0, 0);
        box.append(h('details', {}, h('summary', {}, `Family tree (${keep.size} cultures)`), tree));
        const recent = P.events.filter((e) => e.kind !== 'emerged').slice(-8).reverse();
        if (recent.length) list.append(h('div', { class: 'item' }, h('b', {}, 'Latest events')));
        for (const e of recent) {
          const a = P.byCulture.get(e.culture)?.name ?? `#${e.culture}`, b = P.byCulture.get(e.other)?.name ?? '';
          const text = (e.kind === 'split' ? `${a} split from ${b}` : e.kind === 'merged' ? `${a} merged into ${b}` : `${a} died out`) + (e.edit ? ' (edit)' : '');
          list.append(h('div', { class: 'item' }, h('span', {}, text), h('span', { class: 'muted' }, yr(e.year))));
        }
      });
      break;
    }
    case 'provinces': {
      box.append(stat('Provinces', fmt(m.provinces)), stat('Land', fmt(m.land)), stat('Wasteland', fmt(m.wasteland)), stat('Lakes', fmt(m.lakes)),
        stat('Sea zones', fmt(m.sea)), stat('Median land province', `${fmt(m.median_land_km2 / 1000, 1)}k km²`), stat('Strait crossings', fmt(m.straits)));
      if (m.borders) {
        const b = m.borders;
        box.append(stat('Land borders', `${fmt(b.land ?? 0)} open · ${fmt(b.river ?? 0)} river · ${fmt(b.impassable ?? 0)} impassable`),
          stat('Coast and sea borders', `${fmt(b.coast ?? 0)} coast · ${fmt(b.sea ?? 0)} sea · ${fmt(b.lake ?? 0)} lake`));
      }
      if (m.import?.error) box.append(h('div', { class: 'error' }, `Import failed, generated provinces shown: ${m.import.error}`));
      else if (m.import) {
        box.append(stat('Imported from', String(m.import.png).split(/[\\/]/).pop() ?? ''));
        if (m.import.changed_since_import) box.append(h('div', { class: 'error' }, 'The file changed since it was imported; press Reload to check it again.'));
        for (const w of m.import.warnings ?? []) box.append(h('div', { class: 'muted warn' }, `⚠ ${w}`));
      }
      break;
    }
  }
  return box;
}

function bar(label: string, frac: number, color: number[], value: string) {
  return h('div', { class: 'bar' }, h('span', { class: 'bl' }, label),
    h('span', { class: 'bt' }, h('i', { style: `width:${Math.max(1, frac * 100)}%; background: rgb(${color.map(Math.round).join(',')})` })), h('span', { class: 'bv' }, value));
}

function zonalChart(z: any[]): HTMLElement {
  const W = 300, H = 150, pl = 30, pb = 18;
  const x = (lat: number) => pl + ((lat + 90) / 180) * (W - pl - 6);
  const y = (t: number) => 6 + (1 - (t + 50) / 90) * (H - pb - 6);
  const path = (k: string) => z.map((d, i) => `${i ? 'L' : 'M'}${x(d.lat).toFixed(1)},${y(d[k]).toFixed(1)}`).join('');
  const svg = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Zonal temperature">
    ${[-40, -20, 0, 20, 40].map((t) => `<line x1="${pl}" x2="${W - 6}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${pl - 4}" y="${y(t) + 3}" text-anchor="end">${t}</text>`).join('')}
    ${[-90, -45, 0, 45, 90].map((l) => `<text x="${x(l)}" y="${H - 4}" text-anchor="middle">${l}°</text>`).join('')}
    <path d="${path('t_land_jan')}" class="l jan"/><path d="${path('t_land_jul')}" class="l jul"/>
    <path d="${path('t_annual')}" class="l ann"/>
  </svg>`;
  const d = h('div', { class: 'chartbox' });
  d.innerHTML = svg;
  d.append(h('div', { class: 'keys' }, h('span', { class: 'k ann' }, 'Annual (zonal)'), h('span', { class: 'k jan' }, 'Land, January'), h('span', { class: 'k jul' }, 'Land, July')));
  return d;
}

// ------------------------------------------------------------------ tools & legend

function setTool(id: ToolId) {
  S.tool = id;
  drawBrush(null);
  renderToolbar();
}

/** Tools offered now: those of the map editor or of the open step. */
function currentTools(): ToolId[] {
  return S.editor ? EDITOR_TOOLS : STEPS.find((s) => s.key === S.openStep)?.tools ?? [];
}

function renderToolbar() {
  const tb = $('#toolbar');
  const tools = currentTools();
  tb.hidden = !tools.length;
  $('#viewport').classList.toggle('editing', S.tool !== 'navigate' || !!S.pick);
  keepFocus(tb, () => {
    tb.innerHTML = '';
    if (S.editor) tb.append(h('div', { class: 'tb-head' }, h('b', {}, 'Map editor'), iconButton('close', 'Leave the map editor', () => setEditor(false))));
    for (const id of ['navigate' as ToolId, ...tools]) {
      const t = TOOLS.find((x) => x.id === id)!;
      tb.append(h('button', { class: S.tool === id ? 'on' : '', 'aria-pressed': S.tool === id, 'data-f': `t-${id}`, title: t.hint, onclick: () => setTool(id) },
        icon(TOOL_ICONS[id]), h('span', {}, t.label), t.key ? h('kbd', {}, t.key.toUpperCase()) : null));
    }
  });
  renderBrushbar();
}

/** Settings of the chosen tool, under the tools. */
function renderBrushbar() {
  const bb = $('#brushbar');
  const t = TOOLS.find((x) => x.id === S.tool)!;
  bb.hidden = S.tool === 'navigate';
  if (bb.hidden) { bb.innerHTML = ''; return; }
  const val = S.toolValue[t.id] ?? t.defaultValue ?? 0;
  const setVal = (v: number) => (S.toolValue[t.id] = v);
  const slide = (label: string, v: number, min: number, max: number, step: number, fmt: (v: number) => string, set: (v: number) => void) => {
    const out = h('b', {}, fmt(v));
    return h('label', { class: 'slide' }, h('span', {}, label), out, h('input', { type: 'range', 'data-f': `b-${label}`, min, max, step, value: v, oninput: (e: Event) => {
      const x = Number((e.target as HTMLInputElement).value);
      set(x);
      out.textContent = fmt(x);
    } }));
  };
  const brush = (label: string, key: keyof typeof S.brush, min: number, max: number, step: number, fmt: (v: number) => string) => slide(label, S.brush[key], min, max, step, fmt, (v) => (S.brush[key] = v));
  const number = (label: string, attrs: Record<string, any>, fix = (v: number) => v) => h('label', { class: 'line' }, h('span', {}, label), h('input', { type: 'number', 'data-f': 'b-value', value: val, ...attrs, onchange: (e: Event) => {
    const el = e.target as HTMLInputElement;
    const v = el.value.trim() === '' ? NaN : Number(el.value);
    if (Number.isFinite(v)) setVal(fix(v));
    el.value = String(S.toolValue[t.id] ?? t.defaultValue ?? 0);
  } }));
  const choose = (label: string, set: (v: string) => void, ...options: HTMLElement[]) => h('label', { class: 'line' }, h('span', {}, label), h('select', { 'data-f': 'b-value', onchange: (e: Event) => set((e.target as HTMLSelectElement).value) }, ...options));
  const opt = (v: number | string, label: string) => h('option', { value: v, selected: v === val }, label);
  const signed = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  keepFocus(bb, () => {
    bb.innerHTML = '';
    bb.append(h('p', { class: 'hint' }, t.hint));
    if (t.value === 'metres') bb.append(number(S.tool === 'flatten' ? 'Target (m)' : 'Amount (m)', { step: 50 }));
    if (t.value === 'fertility') bb.append(slide('Barren to fertile', val, -1, 1, 0.05, signed, setVal));
    if (t.value === 'attraction') bb.append(slide('Ghost town to metropolis', val, -1, 1, 0.05, signed, setVal));
    if (t.value === 'provinces') bb.append(number('Provinces (0: default)', { step: 1, min: 0, max: 200 }));
    if (t.value === 'parts') bb.append(number('Daughter cultures', { step: 1, min: 2, max: 5 }, (v) => Math.max(2, Math.min(5, Math.round(v)))));
    if (t.value === 'bands') bb.append(number('Bands', { step: 1, min: 1, max: 200 }));
    if (t.value === 'goods') {
      const goods = TRADE_GOODS.map(([g], i) => [g, i + 1] as const).filter(([g]) => g !== 'none');
      const crops = new Set(['cotton', 'sugar', 'coffee', 'tea', 'tobacco', 'rubber', 'silk', 'spices', 'dates', 'wine']);
      bb.append(choose('Paint', (v) => setVal(Number(v)),
        h('optgroup', { label: 'Trade good' }, ...goods.filter(([g]) => !crops.has(g)).map(([g, v]) => opt(v, g))),
        h('optgroup', { label: 'Cash crop' }, ...goods.filter(([g]) => crops.has(g)).map(([g, v]) => opt(v, g))),
        h('optgroup', { label: 'Add deposit' }, ...DEPOSITS.map((d, i) => opt(101 + i, `+ ${d}`))),
        h('optgroup', { label: 'Remove deposit' }, ...DEPOSITS.map((d, i) => opt(201 + i, `− ${d}`)))));
    }
    if (t.value === 'people') bb.append(number('Population', { step: 1000, min: 0 }));
    if (t.value === 'barrier') bb.append(number('Barrier strength', { step: 1, min: 0, max: 50 }));
    if (t.value === 'speed') bb.append(number('Speed (mm/yr)', { step: 5, min: 1, max: 300 }));
    if (t.value === 'plate') {
      const plates = S.status!.steps[2].meta?.plates ?? [];
      bb.append(choose('Plate', (v) => setVal(Number(v)), ...plates.map((p: any) => opt(p.id, `#${p.id} ${p.continental_fraction > 0.5 ? 'continental' : 'oceanic'}, ${p.area_mkm2.toFixed(1)} M km²`))),
        h('p', { class: 'hint' }, 'Point at the map to see the plate id in the status bar.'));
    }
    if (t.value === 'terrain') bb.append(choose('Terrain', (v) => setVal(Number(v)), ...TERRAIN.slice(2).map(([n], i) => opt(i + 2, n))));
    if (t.value === 'pin') bb.append(choose('Plate kind', (v) => (S.pinKind = v), ...['auto', 'continental', 'oceanic'].map((k) => h('option', { value: k, selected: k === S.pinKind }, k))));
    if (t.value !== 'pin' && S.tool !== 'arrow' && !t.gesture) {
      bb.append(brush('Radius', 'radius_km', 30, 3000, 10, (v) => `${v} km`), brush('Strength', 'strength', 0.05, 1, 0.05, pct), brush('Hardness', 'hardness', 0, 0.95, 0.05, pct));
      if (t.scatter) bb.append(brush('Scatter', 'scatter', 0.05, 1, 0.05, pct), brush('Grain', 'grain_km', 40, 1500, 10, (v) => `${v} km`));
    }
  });
}

let legendCollapsed = (() => { try { return localStorage.getItem('fwm.legend.collapsed') === '1'; } catch { return false; } })();

function renderLegend(stale: boolean) {
  const lg = $('#legend');
  const L = S.legend;
  if (!L) { lg.innerHTML = ''; return; }
  const n = L.items?.length ?? 0;
  const missing = layerState(S.layer) === 'empty' || (!L.items && !L.gradient);
  keepFocus(lg, () => {
    lg.innerHTML = '';
    if (missing) {
      const step = STEPS.find((s) => s.title === stepOfLayer(S.layer));
      lg.append(h('p', { class: 'muted' }, `Not generated yet. This layer comes from “${stepOfLayer(S.layer)}”.`),
        step ? h('button', { class: 'primary small', disabled: isBusy(), 'data-f': 'run-layer', onclick: () => run(step.key) }, 'Generate it') : '');
      return;
    }
    if (stale) lg.append(h('p', { class: 'stale-note' }, icon('warn'), 'Stale: its inputs changed since it ran.'));
    lg.append(h('button', { class: 'lg-title', 'data-f': 'legend', 'aria-expanded': !legendCollapsed, title: legendCollapsed ? 'Show the legend' : 'Hide the legend', onclick: () => {
      legendCollapsed = !legendCollapsed;
      try { localStorage.setItem('fwm.legend.collapsed', legendCollapsed ? '1' : '0'); } catch { /* ignore */ }
      renderLegend(stale);
    } }, h('span', {}, L.title), icon('chevron')));
    if (legendCollapsed) return;
    if (L.gradient) {
      const st = L.gradient.stops;
      const lo = st[0][0], hi = st[st.length - 1][0];
      const css = st.map(([v, c]) => `rgb(${c.map(Math.round).join(',')}) ${(((v - lo) / (hi - lo)) * 100).toFixed(1)}%`).join(',');
      lg.append(h('div', { class: 'grad', style: `background: linear-gradient(90deg, ${css})` }),
        h('div', { class: 'grad-l' }, h('span', {}, `${lo.toLocaleString()} ${L.gradient.unit}`), h('span', {}, `${hi.toLocaleString()} ${L.gradient.unit}`)));
    }
    if (L.items) lg.append(h('div', { class: `items ${n > 14 && L.items.every((it) => it.label.length < 15) ? 'dense' : ''}` }, ...L.items.map((it) => h('div', { title: it.label }, h('i', { style: `background: rgb(${it.color.map(Math.round).join(',')})` }), it.label))));
  });
  renderHover();
}

// ------------------------------------------------------------------ canvas interaction

type Drag =
  | { kind: 'nav'; x: number; y: number; moved: boolean; click: boolean }
  | { kind: 'link'; start: Vec3; end: Vec3 }
  | { kind: 'stroke'; points: Vec3[]; base: Map<number, number>; target: Float32Array | null; dmin: Map<number, number>; noise: Map<number, number>; seed: number; gen: Noise | null }
  | { kind: 'arrow'; start: Vec3 };

function bindCanvas() {
  const cv = $('#canvas') as HTMLCanvasElement;
  let drag: Drag | null = null;
  let space = false;
  window.addEventListener('keydown', (e) => { if (e.code === 'Space' && e.target === document.body) { space = true; e.preventDefault(); } });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') space = false; });
  window.addEventListener('blur', () => { space = false; });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());

  const pos = (e: PointerEvent | WheelEvent) => {
    const r = cv.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };

  cv.addEventListener('pointerdown', (e) => {
    if (!S.grid || !S.status) return;
    cv.setPointerCapture(e.pointerId);
    const [x, y] = pos(e);
    const p = R.pick(x, y);
    if (e.button !== 0 || S.tool === 'navigate' || S.pick || space || !p || isBusy()) {
      drag = { kind: 'nav', x: e.clientX, y: e.clientY, moved: false, click: e.button === 0 && !space && (S.tool === 'navigate' || !!S.pick) };
      return;
    }
    if (S.tool === 'pin') {
      const [lat, lon] = toLatLon(p);
      mutate('add_pin', { pin: { lat: (lat * 180) / Math.PI, lon: (lon * 180) / Math.PI, kind: S.pinKind } }, S.autoRun ? 'plates' : undefined);
      return;
    }
    if (S.tool === 'arrow') {
      drag = { kind: 'arrow', start: p };
      return;
    }
    const tdef = TOOLS.find((x) => x.id === S.tool)!;
    if (tdef.gesture) {
      drag = { kind: 'link', start: p, end: p };
      return;
    }
    const seed = Math.floor(Math.random() * 2 ** 32);
    drag = { kind: 'stroke', points: [p], base: new Map(), target: null, dmin: new Map(), noise: new Map(), seed, gen: tdef.scatter ? new Noise(seed, SCATTER_STREAM) : null };
    paintPreview(drag, p);
  });

  cv.addEventListener('pointermove', (e) => {
    const [x, y] = pos(e);
    if (drag?.kind === 'nav') {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      // A few pixels of wobble still count as a click.
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      cv.style.cursor = 'grabbing';
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (R.mode === 0) {
        const k = 0.004 * (R.dist - 1) / 2.2;
        R.yaw -= dx * k;
        R.pitch = Math.max(-1.55, Math.min(1.55, R.pitch + dy * k));
      } else {
        const fl = R.flatXform();
        const dpr = window.devicePixelRatio || 1;
        R.cx -= ((2 * dx * dpr) / cv.width) / fl[0];
        R.cy += ((2 * dy * dpr) / cv.height) / fl[1];
        R.cy = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, R.cy));
      }
      R.requestDraw();
      return;
    }
    const p = R.pick(x, y);
    if (drag?.kind === 'stroke' && p) {
      const last = drag.points[drag.points.length - 1];
      const r = S.brush.radius_km / S.status!.params.planet.radius_km;
      const d = Math.acos(Math.max(-1, Math.min(1, last[0] * p[0] + last[1] * p[1] + last[2] * p[2])));
      if (d > r * 0.2) {
        drag.points.push(p);
        paintPreview(drag, p);
      }
      drawBrush(p, drag.points);
      return;
    }
    if (drag?.kind === 'link' && p) {
      drag.end = p;
      const L = new Lines();
      L.seg(drag.start, p, [1, 0.85, 0.2, 1], 0.006);
      const [a, b] = L.sets();
      R.setOverlay('brush', a, b);
      return;
    }
    if (drag?.kind === 'arrow' && p) {
      const L = new Lines();
      L.seg(drag.start, p, [1, 0.35, 0.3, 1], 0.006);
      const [a, b] = L.sets();
      R.setOverlay('brush', a, b);
      return;
    }
    drawBrush(p);
    hover(p);
  });

  const end = async (e: PointerEvent) => {
    const d = drag;
    drag = null;
    cv.style.cursor = '';
    if (!d) return;
    if (d.kind === 'nav') {
      const p = d.moved || !d.click ? null : R.pick(...pos(e));
      if (p && S.pick) await pickAt(p);
      else if (p) { const [lat, lon] = toLatLon(p); await inspectAt((lat * 180) / Math.PI, (lon * 180) / Math.PI); }
    } else if (d.kind === 'stroke') {
      const t = TOOLS.find((x) => x.id === S.tool)!;
      const stroke = {
        tool: t.rust ?? S.tool,
        scatter: t.scatter ? S.brush.scatter : 0,
        scatter_scale_km: S.brush.grain_km,
        seed: d.seed,
        radius_km: S.brush.radius_km,
        strength: S.brush.strength,
        hardness: S.brush.hardness,
        value: S.toolValue[t.id] ?? t.defaultValue ?? 0,
        points: d.points.map((p) => toLatLon(p).map((v) => +((v * 180) / Math.PI).toFixed(4))),
      };
      drawBrush(null);
      const ok = await mutate('add_stroke', { stroke }, t.step);
      if (!ok) restoreStrokePreview(d);
    } else if (d.kind === 'link') {
      R.setOverlay('brush', null, null);
      const t = TOOLS.find((x) => x.id === S.tool)!;
      const deg = (p: Vec3) => toLatLon(p).map((v) => +((v * 180) / Math.PI).toFixed(4));
      const moved = Math.acos(Math.max(-1, Math.min(1, d.start[0] * d.end[0] + d.start[1] * d.end[1] + d.start[2] * d.end[2]))) > 0.004;
      if (t.id === 'city_pin' || t.id === 'city_unpin') {
        await cityPinGesture(t.id, d.start, d.end, moved);
        return;
      }
      if (t.gesture === 'link' && !moved && t.id !== 'band_pin' && t.id !== 'nation_seed') {
        toast('Drag from the first place to the second.');
        return;
      }
      let name = '';
      if (t.rename) {
        const kind = t.id === 'rename_state' ? 'state' : t.id === 'rename_culture' ? 'culture' : 'province';
        const old = await nameAt(kind, d.start);
        if (!old) return toast(`There is no ${kind} here.`, true);
        name = (await askText(`Rename ${old}`, { label: `New name of this ${kind}`, value: old }, 'Rename'))?.trim() ?? '';
        if (!name) return;
      }
      if (t.id === 'nation_seed' && !moved) {
        const v = await askText('New nation', { label: 'Name', placeholder: 'Its capital’s name', hint: 'Leave it empty to name the nation after its capital.' }, 'Found nation');
        if (v === null) return;
        name = v.trim();
      }
      const stroke = {
        tool: t.rust ?? S.tool,
        radius_km: S.brush.radius_km,
        value: S.toolValue[t.id] ?? t.defaultValue ?? 0,
        points: (moved && t.gesture === 'link' ? [d.start, d.end] : [d.start]).map(deg),
        name,
      };
      await mutate('add_stroke', { stroke }, t.step);
    } else if (d.kind === 'arrow') {
      const [x, y] = pos(e);
      const p = R.pick(x, y);
      R.setOverlay('brush', null, null);
      if (!p) return;
      const s = d.start;
      const [ee, nn] = eastNorth(s);
      const v = [p[0] - s[0], p[1] - s[1], p[2] - s[2]];
      const de = v[0] * ee[0] + v[1] * ee[1] + v[2] * ee[2];
      const dn = v[0] * nn[0] + v[1] * nn[1] + v[2] * nn[2];
      if (Math.hypot(de, dn) < 1e-4) return;
      const [lat, lon] = toLatLon(s);
      const bearing = ((Math.atan2(de, dn) * 180) / Math.PI + 360) % 360;
      await mutate('add_arrow', { arrow: { lat: (lat * 180) / Math.PI, lon: (lon * 180) / Math.PI, bearing_deg: +bearing.toFixed(1), speed_mm_yr: S.toolValue['arrow'] ?? 50 } }, 'plates');
    }
  };
  const cancel = () => {
    const d = drag;
    drag = null;
    cv.style.cursor = '';
    if (!d) return;
    if (d.kind === 'stroke') {
      restoreStrokePreview(d);
      drawBrush(null);
    } else if (d.kind === 'link' || d.kind === 'arrow') {
      R.setOverlay('brush', null, null);
    }
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', cancel);
  cv.addEventListener('pointerleave', () => { if (!drag) drawBrush(null); });

  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomBy(Math.exp(e.deltaY * 0.0012));
  }, { passive: false });
}

/** Name of the province, state or culture at a point ('' where there is none). */
async function nameAt(kind: 'province' | 'state' | 'culture', p: Vec3): Promise<string> {
  const f = await getField(kind);
  const P = await political();
  const id = f?.values[S.grid!.nearest(p)];
  return (id && (kind === 'state' ? P?.byState : kind === 'culture' ? P?.byCulture : P?.byProv)?.get(id)?.name) || '';
}

/** Restore cached sketch values and colours modified by paintPreview() if a stroke is cancelled or fails. */
function restoreStrokePreview(d: Extract<Drag, { kind: 'stroke' }>) {
  if (!d.target || !d.base.size) return;
  for (const [c, v] of d.base) {
    if (c < d.target.length) d.target[c] = v;
  }
  const g = S.grid;
  if (!g || S.layer !== 'sketch' || !S.colors || !S.status) return;
  const sk = S.cache.get('sketch|null')?.values as Float32Array | undefined;
  const hint = S.cache.get('mountain_hint|null')?.values as Float32Array | undefined;
  const land = S.cache.get('land|null')?.values as Uint8Array | undefined;
  const drawing = S.status.edits.sketch_base === 'drawing' ? S.cache.get('drawing|null')?.values as Float32Array | undefined : undefined;
  const fields = { sketch: sk, land: drawing ? land : undefined, mountain_hint: hint, drawing };
  const touched = new Set<number>();
  for (const c of d.base.keys()) {
    touched.add(c);
    if (drawing) for (const j of g.neighbors(c)) touched.add(j);
  }
  for (const c of touched) {
    const col = sketchColor(g, fields, c);
    S.colors[c * 4] = Math.min(255, col[0]);
    S.colors[c * 4 + 1] = Math.min(255, col[1]);
    S.colors[c * 4 + 2] = Math.min(255, col[2]);
  }
  R.setColors(S.colors);
}

/** Instant local feedback while painting the sketch; the core recomputes on release.
 *  Uses the same falloff and, for scatter strokes, the same seeded noise as the core. */
function paintPreview(d: Extract<Drag, { kind: 'stroke' }>, p: Vec3) {
  const g = S.grid!;
  const tdef = TOOLS.find((x) => x.id === S.tool)!;
  const tool = tdef.rust ?? S.tool;
  if (!['land', 'sea', 'mountain', 'erase_hint'].includes(tool) || S.layer !== 'sketch' || !S.colors) return;
  const R0 = S.status!.params.planet.radius_km;
  const r = S.brush.radius_km / R0;
  const sk = S.cache.get('sketch|null')?.values as Float32Array | undefined;
  const hint = S.cache.get('mountain_hint|null')?.values as Float32Array | undefined;
  const land = S.cache.get('land|null')?.values as Uint8Array | undefined;
  // Grown from the drawing: land and sea strokes change the drawing (its
  // outline moves); the continents follow when the step runs.
  const drawing = S.status!.edits.sketch_base === 'drawing' ? S.cache.get('drawing|null')?.values as Float32Array | undefined : undefined;
  const target = tool === 'land' || tool === 'sea' ? drawing ?? sk : hint;
  if (!target) return;
  d.target = target;
  const fields = { sketch: sk, land: drawing ? land : undefined, mountain_hint: hint, drawing };
  const goal = tool === 'land' ? 1 : tool === 'sea' ? -1 : tool === 'mountain' ? 1 : 0;
  const inner = Math.min(0.98, S.brush.hardness);
  const reach = d.gen ? r * (1 + S.brush.scatter) : r;
  const freq = R0 / Math.max(10, S.brush.grain_km);
  const octaves = scatterOctaves(S.brush.grain_km, g.spacing * R0);
  const touched = new Set<number>();
  g.within(p, reach, (c, dist) => {
    const prev = d.dmin.get(c) ?? Infinity;
    if (dist >= prev) return;
    d.dmin.set(c, dist);
    let w: number;
    if (d.gen) {
      let nz = d.noise.get(c);
      if (nz === undefined) {
        nz = d.gen.fbm(g.p(c), freq, octaves);
        d.noise.set(c, nz);
      }
      w = scatterWeight(S.brush.scatter, S.brush.hardness, S.brush.strength, dist / r, nz);
    } else {
      if (dist > r) return;
      const t = dist / r;
      w = t <= inner ? 1 : (() => { const u = (t - inner) / (1 - inner); const s = 1 - u; return s * s * (3 - 2 * s); })();
      w *= S.brush.strength;
    }
    if (!d.base.has(c)) d.base.set(c, target[c]);
    const b = d.base.get(c)!;
    target[c] = b + (goal - b) * w;
    touched.add(c);
    // The outline also changes on the neighbours' side.
    if (drawing) for (const j of g.neighbors(c)) touched.add(j);
  });
  // Recolour the cells the way the sketch layer does.
  for (const c of touched) {
    const col = sketchColor(g, fields, c);
    S.colors![c * 4] = Math.min(255, col[0]);
    S.colors![c * 4 + 1] = Math.min(255, col[1]);
    S.colors![c * 4 + 2] = Math.min(255, col[2]);
  }
  R.setColors(S.colors);
}

let hoverTimer: number | undefined;
let hoverCell = -1;
function hover(p: Vec3 | null) {
  if (!p || !S.grid) return;
  if (hoverCell >= S.grid.n) hoverCell = -1;
  const c = S.grid.nearest(p, hoverCell >= 0 ? hoverCell : undefined);
  if (c === hoverCell) return;
  hoverCell = c;
  clearTimeout(hoverTimer);
  hoverTimer = window.setTimeout(() => probeHover(c), 60);
}

async function probeHover(c: number) {
  if (isBusy()) return;
  try {
    const d = await api.json('probe', { cell: c, month: S.month });
    if (d.state !== undefined) await political();
    if (c !== hoverCell) return;
    lastProbe = d;
    renderHover();
  } catch { /* ignore */ }
}

/** Ask again about the pinned place and the one under the pointer: the world or the month changed. */
function refreshPlaces() {
  void refreshInspector();
  if (hoverCell >= 0 && S.grid && hoverCell < S.grid.n) void probeHover(hoverCell);
}

function riverClass(w: number): string {
  return w >= 1000 ? 'great river' : w >= 400 ? 'major river' : w >= 150 ? 'river' : 'stream';
}

// ------------------------------------------------------------------ info tags (status bar)

/** Kinds of cell information in the status bar; the tags choose which are shown. */
const INFO_TAGS = [
  ['relief', 'Relief', 'Elevation, plate and boundary'],
  ['climate', 'Climate', 'Temperature, rain and Köppen class'],
  ['water', 'Water', 'Rivers and lakes'],
  ['land', 'Land', 'Terrain, habitability and springs'],
  ['province', 'Province', 'Province, goods, state, region and continent'],
  ['culture', 'Culture', 'Culture and population density'],
  ['nation', 'Nation', 'Owner, era, realm and institutions'],
  ['transport', 'Transport', 'Railways, roads, ports and airports'],
] as const;
type InfoTag = (typeof INFO_TAGS)[number][0];

/** The tags Auto shows for each layer group. */
const AUTO_TAGS: Record<string, InfoTag[]> = {
  Planet: ['relief'],
  Climate: ['climate', 'relief'],
  Water: ['water', 'relief'],
  Biomes: ['climate', 'land'],
  Political: ['land', 'province'],
  Cultures: ['culture', 'province'],
  Nations: ['nation', 'transport'],
};

const infoTags: { auto: boolean; on: InfoTag[] } = (() => {
  try {
    const v = JSON.parse(localStorage.getItem('fwm.infotags') ?? '');
    if (typeof v?.auto === 'boolean' && Array.isArray(v.on)) return { auto: v.auto, on: v.on.filter((t: string) => INFO_TAGS.some((x) => x[0] === t)) };
  } catch { /* ignore */ }
  return { auto: true, on: ['relief', 'climate', 'province', 'nation'] };
})();
let lastProbe: any = null;

function activeTags(): Set<InfoTag> {
  if (!infoTags.auto) return new Set(infoTags.on);
  const group = LAYERS.find((l) => l.id === S.layer)?.group ?? 'Planet';
  const tags = new Set<InfoTag>(AUTO_TAGS[group] ?? ['relief']);
  if (S.layer === 'transport' || S.layer === 'railways') tags.add('transport');
  return tags;
}

function renderInfoTags() {
  const box = $('#infotags');
  box.innerHTML = '';
  const active = activeTags();
  const save = () => {
    try { localStorage.setItem('fwm.infotags', JSON.stringify(infoTags)); } catch { /* ignore */ }
    renderInfoTags();
    renderHover();
  };
  box.append(h('button', { class: infoTags.auto ? 'tag on' : 'tag', 'aria-pressed': infoTags.auto, title: 'Show what fits the current map layer', onclick: () => {
    infoTags.auto = !infoTags.auto;
    if (!infoTags.auto) infoTags.on = [...active];
    save();
  } }, 'Auto'));
  for (const [id, label, tip] of INFO_TAGS) {
    box.append(h('button', { class: active.has(id) ? (infoTags.auto ? 'tag auto' : 'tag on') : 'tag', 'aria-pressed': active.has(id), title: tip, onclick: () => {
      const on = new Set(active);
      if (on.has(id)) on.delete(id); else on.add(id);
      infoTags.auto = false;
      infoTags.on = INFO_TAGS.map((t) => t[0]).filter((t) => on.has(t));
      save();
    } }, label));
  }
}

/** The status-bar text for the last probed cell, limited to the active tags; the tooltip holds everything. */
function renderHover() {
  const el = $('#hover');
  if (infoTags.auto) renderInfoTags();
  if (!lastProbe) return;
  const parts = describe(lastProbe);
  const active = activeTags();
  const shown = parts.filter(([tag]) => tag === 'place' || active.has(tag as InfoTag));
  el.textContent = shown.map((x) => x[1]).join('  ·  ');
  el.title = INFO_TAGS.map(([id, label]) => [label, parts.filter(([t]) => t === id).map((x) => x[1]).join(' · ')])
    .filter(([, v]) => v).map(([l, v]) => `${l}: ${v}`).join('\n');
}

function describe(d: any): [string, string][] {
  const out: [string, string][] = [];
  let tag = 'place';
  const parts = { push: (s: string) => out.push([tag, s]) };
  const ns = d.lat >= 0 ? 'N' : 'S', ew = d.lon >= 0 ? 'E' : 'W';
  parts.push(`${Math.abs(d.lat).toFixed(1)}°${ns} ${Math.abs(d.lon).toFixed(1)}°${ew}`);
  tag = 'relief';
  if (d.elevation !== undefined) parts.push(`${Math.round(d.elevation).toLocaleString()} m`);
  if (d.plate !== undefined) parts.push(`plate #${d.plate}${d.crust === 1 ? ' (continental)' : d.crust === 0 ? ' (oceanic)' : ''}`);
  if (d.boundary > 0 && d.boundary < BOUNDARY.length) parts.push(BOUNDARY[d.boundary][0]);
  tag = 'climate';
  const adj = d.temp_adjust ?? 0;
  if (Array.isArray(d.temp)) {
    const mean = d.temp.reduce((a: number, b: number) => a + b, 0) / 12 + adj;
    parts.push(`${mean.toFixed(1)} °C (${(Math.min(...d.temp) + adj).toFixed(0)} to ${(Math.max(...d.temp) + adj).toFixed(0)})`);
  } else if (typeof d.temp === 'number') parts.push(`${(d.temp + adj).toFixed(1)} °C in ${MONTHS[S.month ?? 0] ?? ''}`);
  if (d.foehn >= 0.1) parts.push(`Foehn +${d.foehn.toFixed(1)} °C`);
  if (d.p_ann !== undefined) parts.push(`${Math.round(d.p_ann).toLocaleString()} mm/yr`);
  if (d.koppen > 0 && d.koppen < KOPPEN.length) parts.push(`${KOPPEN[d.koppen][0]} ${KOPPEN[d.koppen][2]}`);
  tag = 'land';
  if (d.terrain !== undefined && d.terrain >= 0 && d.terrain < TERRAIN.length) parts.push(TERRAIN[d.terrain][0]);
  tag = 'water';
  if (d.river) parts.push(`beside a ${riverClass(d.river_width)} ${Math.round(d.river_width).toLocaleString()} m wide, order ${d.river}`);
  if (d.lake) {
    const lk = ['', 'fresh lake', 'salt lake', 'dry lake'][d.lake];
    if (lk) parts.push(lk);
  }
  tag = 'land';
  if (d.site_kind) parts.push(d.site_kind === 3 ? 'site pin' : `spring (${d.site_kind === 2 ? 'basin floor' : 'mountain foot'}, ${d.groundwater?.toFixed(1)} m³/s)`);
  if (d.habitability !== undefined && d.water === 0) parts.push(`habitability ${d.habitability.toFixed(2)}${d.river_role === 1 ? ', border river' : d.river_role === 2 ? ', backbone river' : ''}`);
  const P = S.political;
  tag = 'province';
  if (P && d.province) {
    const p = P.byProv.get(d.province);
    if (p) {
      parts.push(`${p.name} (province ${p.id}, ${p.kind}${p.band ? ' ' + p.band : ''}, ${Math.round(p.area_km2 / 1000)}k km²)`);
      const goods = [p.trade_good && p.trade_good !== 'none' ? p.trade_good : null, ...(p.resources ?? [])].filter(Boolean);
      if (goods.length) parts.push(goods.join(', '));
    }
  }
  if (P && d.state) {
    const s = P.byState.get(d.state);
    const r = s ? P.byRegion.get(s.region) : null;
    const ct = s ? P.byCont.get(s.continent) : null;
    if (s) parts.push(`state ${s.name} (#${s.id})${r ? ', ' + r.name + ' (region #' + r.id + ')' : ''}${ct ? ', ' + ct.name : ''}`);
  }
  tag = 'nation';
  if (d.owner) {
    const n = SIM.nations.get(d.owner) ?? P?.byNation.get(d.owner);
    parts.push(n ? `${n.name} (nation #${n.id}, ${n.government})` : `nation #${d.owner}`);
  } else if (d.owner === 0 && d.water === 0) parts.push('no ruler');
  tag = 'transport';
  if (d.railway) parts.push(d.railway === 3 ? 'railway junction' : d.railway === 2 ? 'railway station' : 'railway');
  if (d.road) parts.push(['', 'track', 'paved road', 'highway'][d.road] ?? 'road');
  if (d.airport) parts.push('airport');
  if (d.port === 2) parts.push('port');
  else if (d.port === 1) parts.push('good harbour');
  tag = 'nation';
  if (d.institutions) parts.push(`institutions: ${INSTITUTION_NAMES.filter((_, k) => (d.institutions >> k) & 1).join(', ')}`);
  if (d.realm && d.owner && d.realm !== d.owner) {
    const r = SIM.nations.get(d.realm) ?? S.political?.byNation.get(d.realm);
    parts.push(`realm of ${r ? r.name : '#' + d.realm}${d.imperial ? ' (imperial territory)' : ''}`);
  }
  if (d.nation_era >= 1 && d.nation_era <= ERA_NAMES.length) parts.push(`${ERA_NAMES[d.nation_era - 1]} era`);
  tag = 'culture';
  if (d.culture) {
    const c = SIM.cultures.get(d.culture) ?? P?.byCulture.get(d.culture), g = c && P ? P.byGroup.get(c.group) : null;
    if (c) parts.push(`${c.name} culture (#${c.id})${g ? ' (' + g.name + ')' : ''}${c.locked ? ', locked' : ''}`);
  }
  if (d.population) parts.push(`${d.population.toFixed(1)} people/km²`);
  return out;
}

function bindKeys() {
  window.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
    if (dialogOpen()) return;
    const el = e.target as HTMLElement;
    const typing = el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'range', 'radio'].includes((el as HTMLInputElement).type));
    if (mod) {
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); void onSave(e.shiftKey); }
      if (k === 'o') { e.preventDefault(); void onOpen(); }
      if (typing) return; // Ctrl+Z in a text field undoes typing
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); if (!isBusy() && S.status?.can_undo) void undoRedo('undo'); }
      if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); if (!isBusy() && S.status?.can_redo) void undoRedo('redo'); }
      return;
    }
    if (typing || e.altKey || !S.status) return;
    if (e.key === 'Escape') {
      if (S.pick) { stopPick(); renderSim(); } else if (S.tool !== 'navigate') setTool('navigate');
      else if (pinned) { pinned = null; renderInspector(); }
      return;
    }
    if (e.key === '[') { S.brush.radius_km = Math.max(30, Math.round(S.brush.radius_km / 1.25)); renderBrushbar(); }
    if (e.key === ']') { S.brush.radius_km = Math.min(3000, Math.round(S.brush.radius_km * 1.25)); renderBrushbar(); }
    if (e.key === '\\') toggleSide();
    if (e.key === '?') openHelp();
    if (e.key === '+' || e.key === '=') zoomBy(1 / 1.35);
    if (e.key === '-') zoomBy(1.35);
    if (e.key === '0') resetView();
    if (e.key === ',' || e.key === '.') {
      const i = LAYERS.findIndex((l) => l.id === S.layer);
      setLayer(LAYERS[(i + (e.key === '.' ? 1 : -1) + LAYERS.length) % LAYERS.length].id);
    }
    const key = e.key.toLowerCase();
    if (key === 'g') setView(0);
    if (key === 'f') setView(1);
    const t = TOOLS.find((x) => x.key === key && (x.id === 'navigate' || currentTools().includes(x.id)));
    if (t) setTool(t.id);
  });
}

boot();

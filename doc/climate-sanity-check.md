# Climate Sanity Check & Earth Diagnostic Report

**Snapshot:** commit `652e5d0` (`climate/earth-refine`, `MODEL_VERSION[Step::Climate] = 8`), compared against baseline `90c2429` (`origin/master-3sczxa`).
**Test input:** `core/examples/earth16.png` (kept on branch `climate/earth-refine`, not in the main line) — NOAA ETOPO 2022 (`ETOPO_2022_v1_60s_N90W180_surface.tif`) converted to `Heightmap16` (`-11000..9000 m`), received as `1024 × 512` 8-bit RGBA (`487 KB`, decoded by `HeightEncoding::Heightmap16` at ~78 m vertical quantization), evaluated with `core/examples/earth_check.rs`.

This document records the current climate state for sanity checking, diagnoses the remaining regional discrepancies against observed Earth normals, and outlines **general-physics** (planet-agnostic) design changes for the next tuning pass. No simulation code is modified here.

---

## 1. Current Earth Report Summary

### Aggregate Metrics (`earth_check`, 133 stations)

| Metric | Baseline `90c2429` (L7) | Current `652e5d0` (L7) | Current `652e5d0` (L8) | Observed Earth |
| :--- | ---: | ---: | ---: | ---: |
| Annual precip factor (bias) | `x2.12` (`x1.17`) | **`x1.95`** (`x0.94`) | **`x1.91`** (`x0.92`) | `x1.00` |
| Köppen group / exact match | `64%` / `20%` | **`68%` / `31%`** | **`67%` / `29%`** | — |
| January temp MAE (bias) | `4.0 °C` (`+0.8`) | `4.2 °C` (`+1.3`) | `4.1 °C` (`+1.3`) | — |
| July temp MAE (bias) | `3.0 °C` (`-1.7`) | `3.1 °C` (`-1.9`) | `3.0 °C` (`-2.0`) | — |
| Zonal P factor / T MAE | `x1.74` / `1.8 °C` | **`x1.67`** / `2.2 °C` | **`x1.67`** / `2.2 °C` | — |
| Köppen land shares `A/B/C/D/E` | `19/26/23/20/12` | `17/33/20/16/14` | `17/32/20/16/14` | `19/30/14/24/13` |
| Generated fantasy seed 1 (L7) | — | `A 19 / B 30 / C 17 / D 16 / E 18` | — | `19/30/14/24/13` |

### Zonal Means (Level 7, `652e5d0`)

| Lat band | T sim (°C) | T obs (°C) | T err | P sim (mm) | P obs (mm) | Land P (mm) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `-90..-80` | -44.1 | -37.0 | -7.1 | 3 | 80 | 3 |
| `-80..-70` | -33.0 | -20.0 | -13.0 | 52 | 200 | 43 |
| `-70..-60` | -10.8 | -8.5 | -2.3 | 259 | 600 | 123 |
| `-60..-50` | 1.9 | 1.2 | +0.7 | 724 | 1000 | 731 |
| `-50..-40` | 10.8 | 8.9 | +1.9 | 1149 | 1050 | 1067 |
| `-40..-30` | 17.9 | 15.2 | +2.7 | 832 | 850 | 565 |
| `-30..-20` | 22.2 | 20.6 | +1.6 | 529 | 700 | 657 |
| `-20..-10` | 24.0 | 24.1 | -0.1 | 1296 | 1150 | 1203 |
| `-10..0` | 25.5 | 25.8 | -0.3 | 2085 | 1500 | 1943 |
| `0..10` | 25.6 | 26.5 | -0.9 | 2073 | 2000 | 2065 |
| `10..20` | 24.4 | 26.0 | -1.6 | 1289 | 1100 | 1258 |
| `20..30` | 22.3 | 22.9 | -0.6 | 562 | 650 | 525 |
| `30..40` | 16.9 | 17.2 | -0.3 | 808 | 800 | 570 |
| `40..50` | 11.9 | 10.0 | +1.9 | 972 | 900 | 609 |
| `50..60` | 4.1 | 2.3 | +1.8 | 578 | 800 | 420 |
| `60..70` | -7.1 | -6.0 | -1.1 | 224 | 500 | 203 |
| `70..80` | -13.5 | -14.0 | +0.5 | 125 | 250 | 90 |
| `80..90` | -16.0 | -18.0 | +2.0 | 110 | 150 | 96 |

### What Improved Strongly vs `90c2429`

- **Humid subtropical east sides:** Wuhan `240 → 886 mm` (real `1300`), Dallas `86 → 997 mm` (`950`), Houston `397 → 1171 mm` (`1250`), Atlanta `1136 → 1243 mm` (`1270`), St Louis `404 → 650 mm` (`1040`).
- **West coasts & Mediterranean:** Madrid `1159 → 905 mm` (`420`), Rome `2135 → 1326 mm` (`800`), Algiers `1272 → 610 mm` (`600`, exact `Csa`), Casablanca `1393 → 594 mm` (`420`, exact `Csa`), Cape Town `1089 → 531 mm` (`515`, exact `Csb`), Vancouver `2726 → 1156 mm` (`1200`), San Francisco `1829 → 1089 mm` (`600`, exact `Csb`), Los Angeles `2000 → 1089 mm` (`380`).
- **Monsoon-adjacent deserts (partial fix):** Alice Springs `1257 → 297 mm` (`280`, exact `BWh`), Riyadh `982 → 416 mm` (`100`), Khartoum `774 → 468 mm` (`120`), Cairo `809 → 406 mm` (`25`), Baghdad `247 → 80 mm` (`150`, exact `BWh`).
- **Coldest continental winters:** Yakutsk Jan `-21.4 → -37.6 °C` (real `-38.6`), Verkhoyansk Jan `-17.9 → -32.0 °C` (`-45.0`), Utqiagvik `-15.7 → -25.8 °C` (`-25.0`), Vostok Jan `-28.4 → -33.8 °C` (`-32.0`), South Pole Jan `-23.7 → -28.9 °C` (`-28.0`).
- **Spatial coherence:** Eliminated the ~65-day EBM solstice lag (removing spurious `Dsa`/`Dsb` speckles across Eurasia and Canada) and hill-slope rain speckle (pre-blocking synoptic convergence + mixing-ratio moisture transport).

---

## 2. Urgent Problems & Root-Cause Diagnosis

Each diagnosis below is backed by monthly `FWM_PROBE` diagnostics at level 7 (`T` in °C, `P` in mm/month, `u/v` in m/s) and exact references to [climate.rs](../core/src/stages/climate.rs) and [wind.rs](../core/src/stages/wind.rs).

### Problem 1: Too Arid Middle of South America (Paraguay / Gran Chaco / Bolivia / N. Argentina)

#### Observed vs Simulated

| Station | Real Köppen / P (mm) | Sim Köppen / P (mm) | Jan T (real / sim) | Jul T (real / sim) |
| :--- | :--- | :--- | :--- | :--- |
| Asuncion (`25.3°S`) | `Cfa` / `1400` | **`BWh` / `115`** (`x0.09`) | `28.0` / `29.9` | `18.0` / `12.8` |
| Buenos Aires (`34.6°S`) | `Cfa` / `1200` | `BSk` / `547` (`x0.46`) | `25.0` / `25.9` | `11.0` / `7.8` |
| Cordoba AR (`31.4°S`) | `Cwa` / `800` | `Csa` / `675` (`x0.85`) | `24.0` / `26.8` | `11.0` / `10.3` |
| Sao Paulo (`23.6°S`) | `Cfa` / `1450` | `Cwa` / `3020` (`x2.07`) | `22.5` / `24.1` | `16.0` / `13.5` |

Monthly probe at **Asuncion** (`cont 0.74`):
```text
P  Jan..Dec:  31  37  26   2   0   0   0   0   0   1   5  13   (sum 115 mm)
u  Jan..Dec: -6.4 -6.7 -6.4 -4.2 -0.9 +1.6 +2.7 +1.9 -0.9 -4.6 -6.8 -6.7
v  Jan..Dec:  0.0 +1.3 +3.4 +3.7 +2.7 +1.2 +0.5 +1.0 +2.2 +2.3 +0.5 -0.3
```
Monthly probe at **Buenos Aires** (`cont 0.44`):
```text
P  Jan..Dec: 167  87  22   2   6   7   8   8   7   6  88 140   (sum 547 mm)
u  Jan..Dec: -6.1 -4.9 -1.4 +2.5 +6.0 +8.6 +9.4 +8.7 +6.2 +1.9 -1.8 -4.9
```

#### Root Causes in Code
1. **Pure easterlies are penalized almost as heavily as equatorward west-coast flow (`climate.rs:1197`, `1205`):**
   - At Asuncion (`25.3°S`), summer winds are strong onshore easterlies (`u = -6.7 m/s`) with slightly equatorward `v` (`+0.0..+3.4 m/s`, so `poleward = v * lat.signum() <= 0`).
   - Because `sub_wind = (0.80 - 3.2 * poleward).clamp(0.0, 1.0)` assigns **`sub_wind = 0.80..1.0`** whenever `poleward <= 0` and `u_east < 0`, both `subside` (`climate.rs:1199`) and `tsub` (`climate.rs:1205`) stay strongly active over subtropical eastern/central South America even in midsummer.
2. **No synoptic barrier-parallel low-level jet along the Andes (`wind.rs:241`):**
   - On real Earth, easterly trade winds impinging on the Andes deflect poleward (southward, `v < 0`) along the eastern foothills as the South American Low-Level Jet (SALLJ), channeling Amazon moisture straight into Bolivia, Paraguay, and northern Argentina.
   - In `wind.rs`, `mountain_blocking` only rotates winds *on* steep sloped cells; it does not build the mesoscale windward pressure ridge along a meridional cordillera that drives poleward flow across the adjacent lowland basin (`57°–64°W`).
3. **Excessive coastal rainout on the Brazilian Highlands + self-reinforcing dry-ground lock-in (`climate.rs:1221–1245`, `1380`):**
   - Sao Paulo receives `3020 mm` (`2.1×` real), wringing out Atlantic moisture on the Serra do Mar / Brazilian Highlands. Air descending westward into the Paraná basin hits `shadow` + `dissolve` + `tsub` + `subside` + `sub_dry`.
   - Once rainfall dips, `dry_v → 1.0` activates `parched = 1 - DRY_GROUND_CAP * dry_v` (`climate.rs:1232`), halves land recycling `back` (`climate.rs:1251`), and cuts `cond_eff` (`climate.rs:1243`), locking the interior basin into a permanent `BWh` desert.
4. **Winter Andean rain shadow starves Buenos Aires:**
   - May–Sep westerlies (`u = +6..+9.4 m/s`) descend the Andes into the Pampas (`6–8 mm/month`), while `STORM_SPREAD` (`climate.rs:1327`) does not bring enough South Atlantic cyclonic moisture onshore from the east during winter.

#### General-Physics Suggestions
- **Distinguish warm eastern-margin onshore easterlies from cold western-margin subsidence:** Gate the strong baseline subsidence penalty (`sub_wind`) toward **equatorward flow (`poleward < 0`) and cold-current / western-coast air**, rather than imposing `0.80` subsidence on pure onshore easterlies (`poleward ≈ 0`) arriving from a warm western-boundary ocean (`cur >= 0` or humid continental basin).
- **Synoptic barrier deflection for meridional cordilleras:** Add a smoothed upwind topographic pressure perturbation (or Coriolis-directed barrier jet term along the windward foothills of high ranges in [wind.rs](../core/src/stages/wind.rs)) so tropical easterlies blocked by a north–south range naturally channel poleward into the subtropical interior (fixing both the SALLJ in South America and strengthening the Great Plains LLJ in North America).
- **Temper coastal escarpment over-depletion and runaway `dry_v` lock-in:** Cap per-pass windward depletion on moderate coastal plateaus (`< 1500 m`) and soften the `dry_v` recycling cut so moist basins upwind (Amazon) can still sustain inland convection rather than collapsing to `0 mm/month`.

---

### Problem 2: Too Humid Horn of Africa (Somalia / Ogaden / East Kenya)

#### Observed vs Simulated

| Station | Real Köppen / P (mm) | Sim Köppen / P (mm) | Jan T (real / sim) | Jul T (real / sim) |
| :--- | :--- | :--- | :--- | :--- |
| Mogadishu (`2.1°N`) | `BSh` / `430` | **`Af` / `2767`** (`x6.19`) | `27.0` / `25.4` | `26.0` / `24.6` |
| Dar es Salaam (`6.8°S`) | `Aw` / `1100` | `Af` / `3376` (`x3.03`) | `28.0` / `27.0` | `24.0` / `23.6` |
| Nairobi (`1.3°S`) | `Cwb` / `900` | `Cfb` / `2100` (`x2.30`) | `19.5` / `17.7` | `16.5` / `14.4` |
| Addis Ababa (`9.0°N`) | `Cwb` / `1150` | `Cfb` / `1570` (`x1.36`) | `16.0` / `12.3` | `16.0` / `13.2` |

Monthly probe at **Mogadishu** (`cont 0.17`):
```text
P  Jan..Dec: 181 203 288 311 259 205 192 212 260 238 223 194   (sum 2767 mm)
u  Jan..Dec: -0.3 -1.8 -2.6 +0.1 +3.8 +5.6 +5.8 +4.8 +3.1 +1.3 +0.5 +0.3
v  Jan..Dec: -4.6 -3.7 -1.7 +0.3 +0.5 -0.1 -0.2 +0.5 +0.8 -0.6 -3.0 -4.4
```

#### Root Causes in Code
1. **No wind-driven coastal Ekman upwelling (`climate.rs:692`):**
   - `raw_current_c` computes cold currents purely from static east-vs-west basin geometry peaked at `±24°` (`gauss(a, 24.0, 16.0)`).
   - Near the equator (`2°N`) on the *western* side of the Indian Ocean (`s < 0`), Somalia receives a **warm** current (`cold_coast = 1.0`), missing the real cold **Somali Upwelling** driven by the Jun–Sep SW monsoon jet blowing offshore/parallel along the coast.
2. **Large-scale low-level divergence is far too weak as a rain suppressor (`climate.rs:1166–1167`):**
   - During both the NE monsoon (Dec–Feb, `v = -4.6 m/s`, coast-parallel dry Arabian air) and SW monsoon (Jun–Sep, `u = +5.8 m/s`, accelerating offshore toward the Indian heat low), low-level air over the Horn of Africa **diverges** (`conv[i] < 0`).
   - Currently, negative `conv` only multiplies `lm` by `1 + 0.6 * (-0.7) = 0.58` and does **not** feed into `subside`, `convect`, `cond_eff`, or `sub_dry`. In warm equatorial air (`showery = 1.0`, `convect = 2.2`, `v ≈ sat`), even `0.58×` still dumps `190–260 mm/month`.
3. **Westerly monsoon uncapping fires on offshore winds (`climate.rs:1192–1197`, `1205–1207`):**
   - In May–Sep at Mogadishu, `u = +3.8..+5.8 m/s` is **offshore** wind blowing *away* from the Ethiopian/Kenyan highlands out to sea — yet `u_east > 0` sets `monsoon_w = 1.0` and `monsoon_flow = 1.0`, stripping all trade-belt capping.
4. **Isotropic `EDDY_MIX` across land–sea edges re-humidifies offshore-wind coasts (`climate.rs:1098`):**
   - Even when wind blows dry air offshore (`u > 0` at Somalia, `v` coast-parallel at Lima/Namibia), symmetric eddy diffusion (`EDDY_MIX = 0.05`) diffuses saturated ocean air backward onto coastal land cells against the wind.
5. **Equatorial East Africa lacks rain-shadow drying downwind of the Ethiopian/Kenyan highlands:**
   - Nairobi (`2100 mm`) and the Congo-to-Somalia belt keep `w ≈ sat` year-round because the `u > 0` flow across Equatorial Africa loses too little moisture crossing the Rift/Ethiopian highlands.

#### General-Physics Suggestions
- **Dynamic wind-driven coastal Ekman upwelling (replaces/augments static `subtropical` cold current):**
  - On every ocean cell adjacent to land, compute the offshore coast normal $\hat{n}_{\text{off}}$ (from $\nabla(\text{sea\_frac})$).
  - Ekman transport is directed $90^\circ$ right of the wind in NH and $90^\circ$ left in SH ($\vec{E} \propto -\text{sign}(\text{lat})\, \hat{k} \times \vec{u}$), plus direct offshore wind-driven divergence ($\vec{u} \cdot \hat{n}_{\text{off}} > 0$).
  - Where $\vec{E} \cdot \hat{n}_{\text{off}} > 0$ (or strong offshore acceleration occurs), cool `current_c` seasonally and reduce `cold_coast`. On Earth this single physical rule simultaneously creates the **Somali Cold Current**, **Omani/Arabian upwelling**, **Peruvian/Humboldt**, **Benguela**, **Canary**, and **California** upwelling zones — and generalizes to any fantasy coastline orientation.
- **Couple synoptic low-level divergence (`conv < 0`) directly to subsidence:**
  - Treat large-scale low-level divergence `div = (-conv[i] / 3.0e-6).clamp(0.0, 1.0)` as genuine vertical subsidence (`w < 0`), adding it into the stability cap (`subside_eff = (subside + 0.65 * div).min(0.95)`) so accelerating monsoon outflows and coast-parallel divergent jets (Horn of Africa, Arabia, NE Brazil) suppress `convect`, `cond_eff`, and entrain dry air via `sub_dry`.
- **Gate `monsoon_w` / `monsoon_flow` to onshore or inland-converging flow, and damp upwind ocean-to-land eddy diffusion:**
  - Do not uncap `tsub`/`subside` when strong wind is blowing *offshore* out of a continent.
  - Scale `eddy` across land–sea edges down when wind blows from land to sea so offshore-wind coasts do not absorb ocean moisture upwind.

---

### Problem 3: Sahara & Arabian Peninsula — Still Partially `BSh` Instead of `BWh`/`BWk` (and Cool Summer Bias)

#### Observed vs Simulated

| Station | Real Köppen / P (mm) | Sim Köppen / P (mm) | Jul T (real / sim / err) | Main Wet Months (sim) |
| :--- | :--- | :--- | :--- | :--- |
| Riyadh (`24.7°N`) | `BWh` / `100` | **`BSh` / `416`** (`x3.64`) | `36.5` / `23.6` (**`-12.9 °C`**) | May–Sep (`59–81 mm/mo`) |
| Khartoum (`15.6°N`) | `BWh` / `120` | **`BSh` / `468`** (`x3.48`) | `32.5` / `23.9` (**`-8.6 °C`**) | May–Sep (`59–97 mm/mo`) |
| Timbuktu (`16.8°N`) | `BWh` / `200` | **`BSh` / `557`** (`x2.62`) | `32.5` / `24.5` (**`-8.0 °C`**) | May–Sep (`72–131 mm/mo`) |
| Cairo (`30.0°N`) | `BWh` / `25` | **`BSh` / `406`** (`x9.46`) | `28.5` / `25.2` (`-3.3 °C`) | Nov–Mar (`45–71 mm/mo`), Jul (`39`) |
| Tripoli (`32.9°N`) | `BSh` / `330` | `BSh` / `650` (`x1.91`) | `28.0` / `25.7` (`-2.3 °C`) | Winter Mediterranean |
| Baghdad (`33.3°N`) | `BWh` / `150` | `BWh` / `80` (`x0.59`) | `35.0` / `32.1` (`-2.9 °C`) | Dry all year |

Monthly probes show the **exact coupled failure mode**:
```text
Riyadh:   T  14.8 17.6 22.0 24.3 | 23.6 23.8 23.6 23.0 21.8 | 19.9 17.7 14.9
          P     2    2    7   21 |   59   78   73   81   61 |   23    8    1
          v  +0.1 -0.0  0.0 +1.2 | +1.5 +1.3 +0.9 -1.2 -2.6 | -2.5 -1.5 -0.4

Timbuktu: T  20.1 23.1 27.0 30.1 | 25.9 24.9 24.5 24.8 24.8 | 23.6 22.1 19.9
          P     0    0    1    6 |   83  107  131  122   72 |   31    3    0
          u  -4.8 -5.2 -4.7 -1.9 | +1.5 +4.1 +4.1 +2.5 -2.1 | -5.7 -6.5 -5.6
          v  -2.8 -3.8 -4.5 -2.5 | +1.7 +3.9 +3.9 +2.6 -0.3 | -2.6 -3.4 -3.0

Cairo:    P    67   71   52    5 |    8   25   39   24    6 |    4   45   60
```

#### Root Causes in Code
1. **Weak poleward wind (`v ≈ +1.2..+1.5 m/s`) disables subtropical subsidence over Arabia (`climate.rs:1197`):**
   - At Riyadh in Apr–Jul, light southerly inflow (`v = +1.2..+1.5 m/s`, `poleward ≈ 0.17`) from the Arabian Sea / Persian Gulf cuts `sub_wind = (0.80 - 3.2 * poleward)` from `0.80` down to **`0.25`**!
   - That removes the Hadley subsidence lid over central Arabia right in midsummer, letting `60–80 mm/month` fall from May to September (`352 mm` in 5 summer months).
2. **Sahel / West African monsoon reaches ~4–5° too far north (`climate.rs:479`, `1192–1209`):**
   - At Timbuktu (`16.8°N`) and Khartoum (`15.6°N`), `RAIN_BAND_FOLLOW = 0.45` plus `monsoon_w` / `monsoon_flow` uncap `15°–18°N` too aggressively. Notice how Timbuktu hits **`30.1 °C` in April** (when dry), then plunges to **`24.5 °C` in July** once `100–130 mm/month` of monsoon rain flips `dry_v` from `1.0 → 0.0`!
3. **Coupled rain → `dry_v` → cooling → lower Köppen `BWh` threshold feedback (`climate.rs:88–91`, `976`):**
   - As soon as summer rain exceeds ~40 mm/month, `dry_v` drops to `0`, flipping `heat` from `+5.5 °C` (`DRY_HEAT_MEAN_C + DRY_HEAT_SWING_C`) to `-1.2 °C` (`-WET_LAND_COOL_C`), a **`-6.7 °C` cooling cliff**.
   - Even when completely dry, `DRY_HEAT_MEAN_C = 1.5` + `DRY_HEAT_SWING_C = 4.0` underestimates cloud-free subtropical desert summer heating (real Sahara/Arabia sit `+8..+10 °C` above the zonal land mean because cloud fraction is ~5% vs ~50%).
   - Lower simulated `T_ann` directly lowers the Köppen aridity threshold (`20 * T_ann + ...`), turning borderline stations from `BWh` into `BSh` even faster.
4. **Excessive winter Mediterranean rain on North Africa (`Cairo`, `Tripoli`):**
   - Cairo receives `295 mm` in Nov–Mar (`45–71 mm/month`) because winter westerlies (`u = +7.3 m/s`) pick up too much moisture over the narrow eastern Mediterranean (`evap` floor `0.35 + 0.65 * open_sea` at `climate.rs:1249`) and the winter storm track (`storm_center = belts.ferrel - 13.0`, width `14°/20°`) extends too far south into `30°N`.

#### General-Physics Suggestions
- **Raise the poleward threshold for breaking subtropical subsidence (and gate by oceanic western-boundary warmth/humidity):**
  - Instead of `0.80 - 3.2 * poleward` (which lets a gentle `1.5 m/s` thermal-low breeze break the subsidence lid over Arabia), require a **stronger sustained poleward moisture flux** (e.g., `smoothstep(0.15, 0.55, poleward)` weighted by incoming air humidity / open-ocean maritime fraction, so dry desert breezes or narrow-gulf air do not break the subtropical high).
- **Strengthen desert subsidence drying (`sub_dry`) & narrow the tropical rain band poleward of `12°–15°` over dry interiors:**
  - Keep `local_itcz` / monsoon uncapping coupled to actual moisture supply (open-ocean fetch vs narrow gulfs like the Red Sea / Persian Gulf, where `open_sea ≈ 0` should reduce `evap` floor from `0.35` down to `~0.15–0.20`). That simultaneously cuts Cairo's winter rain, Riyadh's Persian Gulf / Red Sea moisture, and Khartoum's Red Sea moisture!
- **Increase cloud-free dry-ground summer heating & reduce the `dry_v` cliff:**
  - Raise `DRY_HEAT_SWING_C` (e.g., `4.0 → 6.5–7.5 °C`, `DRY_HEAT_MEAN_C` `1.5 → 2.5 °C`), scaled smoothly by low-cloud / subtropical insolation (`smoothstep(5.0, 35.0, abs_lat)` or clear-sky fraction `1 - rh`), so hyper-arid deserts reach realistic `34–38 °C` summer temperatures and accurate Köppen `BWh` thresholds.
- **Tighten winter Mediterranean storm-track skirt (`30°–33°N`):**
  - Lower the narrow-sea evaporation floor (`0.35 → 0.15–0.20`) and slightly narrow the equatorward tail of `STORM_RAIN` / `STORM_MIX` in winter so `30°N` desert coasts (Cairo, Libya) receive `< 100 mm/yr` while `38°–52°N` Europe stays well-watered.

---

## 3. Secondary Discrepancies Observed in Current Run

While less urgent than the three regions above, these discrepancies also stand out in the level-7/8 reports and share underlying physics with them:

### 4. Northern India / Ganges Plain Monsoon Gap

| Station | Real Köppen / P (mm) | Sim Köppen / P (mm) | Notes |
| :--- | :--- | :--- | :--- |
| Delhi (`28.6°N`) | `Cwa` / `800` | `BWh` / `80` (`x0.12`) | Strong Jun–Jul `u = +5.2 m/s`, yet only `14–25 mm/mo` |
| Kolkata (`22.6°N`) | `Aw` / `1750` | `BSh` / `413` (`x0.24`) | Strong onshore `u = +6.0, v = +4.3 m/s`, yet only `42–62 mm/mo` |
| Dhaka (`23.8°N`) | `Aw` / `2100` | `BSh` / `538` (`x0.26`) | Blocked in pre-monsoon dryness trap |
| Mumbai (`19.1°N`) | `Am` / `2200` | `BSh` / `704` (`x0.33`) | Peaks at `200 mm/mo` in Jul vs real `~800 mm/mo` |
| Chongqing (`29.6°N`) | `Cfa` / `1100` | `BWh` / `219` (`x0.21`) | Sichuan basin rain-shadowed & trapped in `dry_v` |
| Hanoi (`21.0°N`) | `Cwa` / `1700` | `BSh` / `453` (`x0.27`) | Too much subsidence/trade cap at `21°N` |

- **Root cause:** In `dryness()` (`climate.rs:1380`), `rain = 0.5*m + 0.3*(m-1) + 0.2*(m-2)` carries 2 months of **pre-monsoon dry-season memory** (April–May drought) into June–July. Combined with `parched` (`DRY_GROUND_CAP = 0.45`), `cond_eff` (`1 - 0.55 * dry_v`), and `moist_gate` (`1 - 0.85 * dry_v`), a strongly seasonal monsoon region that is bone-dry in March–May gets **self-suppressed** right as the June monsoon arrives!
- **Suggestion:** Decouple **atmospheric rain suppression (`parched`, `conv_eff`, `moist_gate`)** from multi-month soil dryness memory — use the *current month's* simulated moisture/convergence (or only suppress when *both* the ground is dry *and* incoming air is dry/continental), keeping multi-month memory solely for surface soil-water evaporation (`soil_water`). That cleanly separates **monsoon climates** (dry spring → wet summer onshore monsoon: India, South China, Indochina) from **perennial deserts** (dry air year-round: Sahara, Arabia).

### 5. Peruvian / Atacama Coast (`Lima`)

| Station | Real Köppen / P (mm) | Sim Köppen / P (mm) | Jan–Mar Sim P (mm/mo) |
| :--- | :--- | :--- | :--- |
| Lima (`12.1°S`, cell `1370 m`) | `BWh` / `10` | `Aw` / `794` (`x27.1`) | `158, 154, 103` |
| Antofagasta (`23.7°S`) | `BWk` / `2` | `BWh` / `121` (`x6.4`) | Dry overall, slight summer leak |

- **Root cause:** At `12°S` in January (`cz = -7.9°`), Lima lies only `4°` from the zonal ITCZ (`subside = 0`), while `FWM_PROBE` shows massive equatorward flow (`v = +10 m/s`, `u = -5..-9 m/s`). Two things cause the `794 mm`: (1) static cold currents (`gauss(a, 24, 16)`) are too weak at `12°S`, and (2) `eddy` (`(-dh / 1200.0).exp()`) leaks Amazon vapor westward across the narrow 4 km Andes crest onto Lima's `1370 m` coastal slope cell.
- **Suggestion:** The **wind-driven Ekman upwelling** fix from Problem 2 directly strengthens the cold Humboldt Current up to `5°S`, while tightening `eddy` terrain damping (`1200 m → 600 m`) and letting strong equatorward coastal jets (`poleward < -0.5`) suppress `lm`/`convect` even within `15°` of the equator will dry Lima to `< 50 mm`.

### 6. Subpolar North Atlantic Winter Cold Bias

| Station | Real Jan (°C) | Sim Jan (°C) | Err |
| :--- | ---: | ---: | ---: |
| Reykjavik (`64.1°N`) | `0.0` | `-19.2` | `-19.2 °C` |
| Nuuk (`64.2°N`) | `-8.0` | `-19.7` | `-11.7 °C` |
| Murmansk (`69.0°N`) | `-10.0` | `-23.6` | `-13.6 °C` |
| Svalbard (`78.2°N`) | `-12.0` | `-27.9` | `-15.9 °C` |

- **Root cause:** `raw_current_c` (`climate.rs:686`) sets sign `s = (dw2 - de2) / (dw2 + de2)` from local east/west coast distance. Because Greenland sits immediately west of Iceland (`dw` tiny, `de` large to Norway), `s < 0`, assigning **cold** current water right around Iceland and freezing the Irminger/Norwegian Sea margin in winter (producing `-5.9 m/s` northerly winds off the ice pack).
- **Suggestion:** Compute subpolar warm drift by advecting the mid-latitude western-boundary warm current poleward and eastward across the open ocean basin along the westerlies (using a basin-width scale or filtering out small islands/narrow straits in the `de/dw` march), so the warm drift doesn't flip sign immediately east of Greenland.

### 7. East Asian Winter Mild Bias

| Station | Real Jan (°C) | Sim Jan (°C) | Err |
| :--- | ---: | ---: | ---: |
| Vladivostok (`43.1°N`) | `-12.0` | `+3.0` | `+15.0 °C` |
| Harbin (`45.8°N`) | `-17.5` | `-3.3` | `+14.2 °C` |
| Seoul (`37.6°N`) | `-2.0` | `+11.7` | `+13.7 °C` |
| Wuhan (`30.6°N`) | `+4.0` | `+12.0` | `+8.0 °C` |

- **Root cause:** `FWM_PROBE` at Vladivostok shows winter winds blowing **southwesterly** (`u = +7.4, v = +0.4 m/s`) instead of **northwesterly** (`v < 0`) out of the Siberian High. In `wind.rs:42`, `COLD_HIGH = 0.5` halves continental winter high pressure, so the zonal westerly belt's poleward component (`v = +0.3 * w` in `belt_wind`, `climate.rs:470`) overpowers Siberian High outflow and pulls mild mid-latitude air into Manchuria/Korea.
- **Suggestion:** Slightly raise `COLD_HIGH` (`0.5 → 0.65–0.75`) or reduce the belt westerlies' built-in poleward tilt (`0.3 * w → 0.15 * w`) on winter continental interiors so high-latitude winter anticyclones drive realistic cold NW surges toward eastern continental coasts (Manchuria, Korea, Northeast US/Montreal).

### 8. Residual Mediterranean & West-Coast Winter Rain Excess

| Station | Real P (mm) | Sim P (mm) | Ratio |
| :--- | ---: | ---: | ---: |
| Madrid (`40.4°N`) | `420` | `905` | `x2.10` |
| Rome (`41.9°N`) | `800` | `1326` | `x1.64` |
| Athens (`38.0°N`) | `400` | `1041` | `x2.53` |
| Los Angeles (`34.1°N`) | `380` | `1089` | `x2.77` |
| Santiago (`33.5°S`) | `330` | `1362` | `x3.95` |

- **Root cause:** Lowering narrow-sea evaporation (`open_sea` floor `0.35 → 0.18`), narrowing the winter storm-track equatorward skirt, and adding wind-driven coastal upwelling (Problem 2) will also cut excess winter/spring rain on the Mediterranean, Southern California, and Central Chile without starving Pacific Northwest or Western Europe.

---

## 4. Recommended Implementation Order (Next Climate Pass)

To avoid regressions across coupled variables, tackle the fixes in four focused, independently testable steps (evaluating both `earth_check` at L7/L8 and fantasy seeds 1–3 after each step):

1. **Wind-driven coastal Ekman upwelling + synoptic divergence subsidence** (`climate.rs`):
   - Directly solves **Horn of Africa** (Problem 2) and **Lima / Peru** (Problem 5), and helps **California / Chile / Arabia**.
2. **Refine subtropical subsidence (`sub_wind`), narrow-sea `evap`, and desert `DRY_HEAT`** (`climate.rs`):
   - Require stronger humid poleward flow to break subsidence, lower narrow-sea evaporation floor (`0.35 → 0.18`), and strengthen clear-sky desert summer heating.
   - Directly solves **Sahara & Arabia `BWh` + summer temperatures** (Problem 3) and **Cairo / Mediterranean excess** (Problem 8).
3. **Decouple monsoon atmospheric gating from multi-month soil dryness + warm-margin easterly uncapping + cordillera barrier jet** (`climate.rs`, `wind.rs`):
   - Directly solves **Middle of South America** (Problem 1) and **Northern India / South China monsoon gap** (Problem 4).
4. **High-latitude winter refinements (`COLD_HIGH`, `belt_wind` poleward tilt, subpolar basin current)** (`wind.rs`, `climate.rs`):
   - Improves **East Asian winter cold** (Problem 7) and **North Atlantic subpolar winter warmth** (Problem 6).

---

## 5. Results of the Follow-up Pass (`master-3sczxa`)

**Snapshot:** commits `84d5ce1`, `ea94ad8`, `35a7024` and the commit adding this section (`MODEL_VERSION[Step::Climate] = 12`), compared against `652e5d0` (the snapshot above) on the same `earth16.png`. Every change was tested station by station against the previous run (`report.txt` of both runs), not only on the totals; generated seeds 1–3 were checked after each step.

### Aggregate Metrics

| Metric | `652e5d0` L7 | Now L7 | `652e5d0` L8 | Now L8 |
| :--- | ---: | ---: | ---: | ---: |
| Köppen group / exact match | `68%` / `31%` | `68%` / **`37%`** | `67%` / `29%` | **`68%`** / **`32%`** |
| Annual precip factor (bias) | `x1.95` (`x0.94`) | `x1.90` (`x0.94`) | `x1.91` (`x0.92`) | `x1.88` (`x0.94`) |
| January temp MAE (bias) | `4.2 °C` (`+1.3`) | `4.4 °C` (`+1.6`) | `4.1 °C` (`+1.3`) | `4.3 °C` (`+1.6`) |
| July temp MAE (bias) | `3.1 °C` (`-1.9`) | `3.2 °C` (`-1.2`) | `3.0 °C` (`-2.0`) | `3.1 °C` (`-1.3`) |
| Zonal T MAE / P factor | `2.2 °C` / `x1.67` | `2.3 °C` / `x1.59` | `2.2 °C` / `x1.67` | `2.3 °C` / `x1.59` |
| Köppen land shares `A/B/C/D/E` | `17/33/20/16/14` | `14/36/19/18/13` | `17/32/20/16/14` | `14/35/19/18/13` |

Rain improved by more than `x1.5` at 9 stations and got worse at 9 (level 8: 12 and 9). The totals move little; the gains are regional.

### Regional Results (Level 7; P in mm, T error January / July in °C)

| Station | Real P | `652e5d0` | Now | Note |
| :--- | ---: | :--- | :--- | :--- |
| Mumbai | 2200 | `BSh` 704, -4.9 / -5.8 | `Aw` 1271, -3.5 / -1.8 | monsoon regression fixed (cold currents) |
| Hanoi | 1700 | `BSh` 453, +1.6 / -4.2 | `Cwa` 1015, +1.4 / -2.8 | same |
| Dhaka | 2100 | `BSh` 538, -2.2 / -6.3 | `Cwa` 1256, -0.5 / -2.1 | cell is sea in the 8-bit map |
| Reykjavik | 850 | `ET` 293, -19.2 / -5.2 | `Dfc` 405, -11.1 / -1.0 | back to the `90c2429` level (-10.8) |
| Murmansk | 480 | 108, -13.6 / -1.8 | 142, -12.1 / -0.2 | still 7 °C colder than `90c2429` |
| Rome | 800 | 1326, +2.7 / -3.9 | 958, +2.0 / -5.0 | enclosed-sea evaporation, seasonal convection |
| Athens | 400 | 1041, +3.7 / -3.8 | 709, +3.5 / -1.6 | same |
| Cairo | 25 | `BSh` 406 | `BWh` 271 | cell is coastal: the Nile delta is sea in the 8-bit map (Alexandria: ~190) |
| Riyadh | 100 | `BSh` 416, +0.3 / -12.9 | `BWh` 142, -0.2 / -7.9 | rain fixed; July still too cool |
| Khartoum | 120 | `BSh` 468, -3.7 / -8.6 | `BWh` 338, -3.9 / -8.4 | rainy-season heat still missing |
| Timbuktu | 200 | `BSh` 557 | `BWh` 308 | |
| Lima | 10 | `Aw` 794 | `BSh` 546 | Peru upwelling, sinking over cold water |
| Los Angeles | 380 | 1089 | 808 | |
| Delhi | 800 | `BWh` 80 | `BWh` 67 | unchanged: summer air comes from the Thar |
| Asuncion | 1400 | `BWh` 115 | `BWh` 64 | worse: no low-level jet |
| Mogadishu | 430 | `Af` 2767 | `Af` 2090 | still far too wet |
| Chongqing | 1100 | `BWh` 219, July +0.4 | `BWh` 72, July +4.5 | worse |
| Winnipeg | 520 | January +10.2 | January +9.7 | trade-off kept (see below) |

### What Was Changed (General Physics)

1. **Ocean currents from wind and basin.** The cold side of the coastal currents came from the east/west geometry alone, so the Arabian Sea and Bay of Bengal got California-like cold water, and `652e5d0` carried it downwind. Cold water now comes only from **wind-driven upwelling**: offshore Ekman transport from each month's winds (right of the wind in the north, left in the south), on open-ocean coasts (share of sea within ~1500 km), below ~45°, damped under subtropical western-boundary currents. The warm side is **gyre-based**: western-boundary currents, a subpolar drift warmest toward the east of each basin, a narrow cold current down subpolar west coasts. **Sea ice** is computed from the final currents instead of the first zonal guess. Narrow-sea evaporation uses the 1500-km openness instead of 400-km smoothing (every coastal strip had been evaporating at ~40%).
2. **Sinking air.** Low-level divergence adds subsidence only over cold upwelled water and not for poleward or monsoon flow. Continental air beyond a monsoon trough sinks and forms no cloud (`FAR_CAP`), unless moist air streams on poleward (the Meiyu front). Cloud under a subsidence inversion rains at a fifth of the rate.
3. **Deserts.** Dry ground heats more (`DRY_HEAT_MEAN_C` 2.5, `DRY_HEAT_SWING_C` 6.5), and evaporation demand climbs steeply above 18 °C, so a hot month with 30–80 mm of rain no longer counts as wet ground.
4. **Mediterranean.** Seas joined to the ocean only through narrow straits (sea cells > 120 km from land form pieces; pieces under 2% of the planet) moisten the air at 0.15 of the open ocean's rate: at levels 7–8 the Mediterranean, Black, Red and Caspian Seas, the Persian Gulf, the Baltic and Hudson Bay, while the Gulf of Mexico, the Bay of Bengal and the Gulf of Tonkin stay open. Land showers follow the warm season (all year only in the hot tropics), so a 16 °C winter no longer convects.

### Which Diagnoses in Sections 2–3 Held

| Diagnosis | Result |
| :--- | :--- |
| Problem 4: soil-dryness memory chokes the monsoon | **Did not hold.** Separating it changed every station by a few mm; reverted. The cause was the cold currents (above). |
| Problem 2: weak divergence-subsidence at the Horn of Africa | **Did not hold.** The model has no strong divergence there; Mogadishu did not move. The Somali jet is missing (a barrier-jet problem). |
| Problems 2 and 5: wind-driven Ekman upwelling | **Held.** It is the core of the monsoon fix and helps Lima, California and Chile. |
| Problem 3: subsidence breaks too easily; desert heat too weak | **Partly.** Lid and heat changes dried Arabia and the Sahel; Riyadh is still 8 °C cool in July. Requiring maritime air for the poleward break was tried and dropped (Dallas and Wuhan collapsed). |
| Problem 1: cordillera barrier jet | **Not reached.** A synoptic barrier term in `wind.rs` did not change the winds at Asuncion or Mogadishu and cost 3 points of Köppen match; reverted. |
| Problem 6: subpolar current sign flip near Greenland | **Held.** Fixed by the gyre currents. |
| Problem 7: `COLD_HIGH` / westerly tilt | **Did not hold.** Neither moved the interiors; their mild winters come from the wider winter westerlies (`belt_coord`), a trade-off with Europe (narrower belts make Moscow 16 °C too cold). |
| Problem 8: narrow-sea evaporation, storm-track skirt | **Partly.** Narrowing the storm track's equatorward side did almost nothing; the enclosed-sea rule (by strait width, not by openness, which could not tell the Mediterranean from the Bay of Bengal) and seasonal convection fixed most of it. |

### Still Wrong

- **No low-level jets:** Delhi and the Ganges plain, the Chaco (Asuncion) and the Horn of Africa.
- **Desert heat:** Riyadh's July (-7.9 °C), the Sahel's rainy season (Khartoum, Timbuktu -8 °C). Even dry months in Arabia are 4–6 °C cool; more desert heat would overheat Alice Springs.
- **Interiors in winter:** North America, Kazakhstan and Manchuria 9–15 °C too mild (zonal belts cannot make continental east sides colder than west sides).
- **High latitudes:** Murmansk and Arkhangelsk colder than `90c2429`; McMurdo's cell is treated as bare land, not ice.
- **New regressions:** Chongqing and Asuncion drier, Antofagasta wetter.

### Data Notes

- The 8-bit `earth16.png` turns land below ~20 m into sea: the Nile delta (so "Cairo" is on the coast), the Ganges delta (Kolkata, Dhaka), the Red River delta (Hanoi), Shanghai, the Netherlands. These stations partly measure the data, not the model. A 16-bit file avoids this (`doc/development.md`, *Tuning the climate*).
- At level 6 the climate grid is too coarse to find the Mediterranean's strait.

---

## 6. Moisture Transport per Kilometre (`master-3sczxa`, climate model 13)

**Finding.** The "clearly wrong" regions of the section-5 Köppen map (desert across Kazakhstan, Mongolia and northern China; the Chaco; the Horn of Africa) were probed cell by cell. In Central Asia and the Chaco the air was ready to rain (convergence, no lid) but far too dry (15–50% of saturation). Two experiments ruled out the dry-ground lock-in as the main cause (removing the recycling penalty: +10–15%; ignoring the rough pass's dryness: +15–25%). The cause was structural: each pass moves air about 0.6 of a cell but rained out a fixed share of its vapour, so moisture reached inland a fixed number of *cells*, not kilometres. The *Solve on grid level* setting therefore changed the climate itself:

| Station (world level 8) | Climate level 6 | 7 | 8 | Real |
| :--- | ---: | ---: | ---: | ---: |
| Moscow | 883 | 466 | 246 | 700 |
| St Louis | 1582 | 608 | 290 | 1040 |
| Astana | 284 | 125 | 100 | 320 |
| Rain bias | `x1.33` | `x0.94` | `x0.73` | `x1.00` |

The thermal pressure was also smoothed on a grid three levels coarser, clamped at level 4, so level 6 smoothed over ~960 km and levels 7–8 over ~480 km.

**Change.**
- Rain readiness, evaporation (sea and land), cloud fallout, subsidence drying, storm evening and eddy mixing are scaled by the distance air moves in a pass against `MOISTURE_STEP_KM` (85 km), and finer grids run proportionally more passes (*Moisture passes* now counts passes at 85 km; default 60).
- When a cell would send more than `MAX_SENT` of its water in a pass, eddy mixing gives way first, so the wind carries water at the same speed on every grid.
- The storm-evening grid (`STORM_GRID_KM` ~240 km) and the thermal-pressure smoothing grid (`SYNOPTIC_KM` ~480 km) have a fixed spacing at every level.
- Subsidence drying `0.012 → 0.018` per pass (at 85 km) keeps the subtropical deserts dry with the longer reach.

**Reach.** The reference distance sets how far moisture gets. Scan at level 7 (world level 8), against the committed version:

| `MOISTURE_STEP_KM` | Köppen group / exact | `B` share | Stations x1.5 better / worse | Highlands |
| ---: | :--- | ---: | :--- | :--- |
| 60 (old level-7 behaviour) | 68% / 32% | 36% | 0 / 0 | unchanged |
| 85 (chosen) | 70% / 35% | 31% | 3 / 0 | Mexico City 1694 → 2387 |
| 100 | 69% / 32% | 29% | 8 / 3 | Mexico City 2770 |
| 120 | 70% / 32% | 27% | 15 / 7 | Mexico City 3208 |

Longer reaches fix more of the interiors but drown the tropical highlands: vapour that no longer rains out on the lowlands condenses on the plateaus (Mexico City, Bogota, Addis Ababa, Antananarivo). Cutting the vapour carried uphill (a 2.5 km scale height) was tried and dropped: applied per pass and per exchange it dried every elevated interior.

**Result (world level 7).** Köppen group 68% → 70%, exact 37% → 37%, rain bias `x0.94` → `x1.02`, January / July MAE 4.4 / 3.2 → 4.3 / 3.1 °C, land shares `15/32/21/19/13`; no station got more than `x1.5` worse. Astana 118 → 157 mm (real 320), Novosibirsk 132 → 167 (430), Tashkent 119 → 156 (440), Berlin 349 → 416 (570), Denver 284 → 327 (400), Cordoba AR 559 → 622 (800), Asuncion 64 → 94 (1400); Mexico City 1319 → 1852 (820), Phoenix 409 → 510 (200). Across climate levels 6 / 7 / 8: Köppen group 70% / 69% / 68%, rain bias `x1.02` / `x1.01` / `x1.03`, Moscow 576 / 504 / 378 mm, St Louis 667 / 627 / 525. Places that depend on resolved terrain (the Andes foothills, the Serra do Mar, the Tuwaiq escarpment) still change with the level. The climate step takes 1.2 s / 5.1 s / 34 s at levels 6 / 7 / 8 (before: 1.4 / 6.9 / 26.5 s).

**Still wrong.** Central Asia gets about half its real rain, the Chaco a fifteenth, and the Horn of Africa four to five times its rain; tropical highlands are too wet. Going further needs, in this order: orographic rain that removes the climbing air's lower layers once (not per pass), so the reach can be lengthened; monthly (not yearly) upwelling for the Somali coast; and a real low-level jet for the Chaco and the Horn, which the diagnostic wind model cannot make.

---

## 7. Tried for the Horn of Africa and Not Kept

**Monthly upwelling.** Upwelling followed each month's wind (60% from the month, 40% from the month before), with the year's strength kept and 60% of it seasonal (the rest stays all year as the cold current along the coast). The sea seasons came out as on Earth: the Somali coast at 5–9°N about 2.3 °C colder in July and slightly warm in winter, Ghana and the Canaries cold in summer, Peru cold all year. But the sea off Mogadishu (2°N) hardly upwells at any setting (also with the upwelling fade moved from 1–5° to 0–4° from the equator), and the winter-rain coasts lost their cold water in the rainy season:

| Station (level 7) | Real | Kept model | Monthly upwelling |
| :--- | ---: | ---: | ---: |
| Mogadishu | 430 | 2044 | 2162 |
| Jakarta | 1800 | 458 | 973–1143 |
| Lima | 10 | 616 | 485 |
| Casablanca | 420 | 783 | 891 |
| San Francisco | 600 | 858 | 965 |
| Cape Town | 515 | 447 | 578 |
| Köppen group / exact | — | 70% / 37% | 68% / 34% |

Applying the monthly strength with a monthly cap instead (no persistent part) was worse: the cap trimmed the summer peaks, so Benguela's yearly cold fell from -6.0 to -3.6 °C and every eastern-boundary coast got wetter. The code is kept as a comment beside `currents` in `climate.rs`.

**Onshore-only monsoon uncapping.** Lifting the trade-wind cap only for monsoon westerlies that blow in from the sea (not along a coast, as the Somali monsoon does) changed nothing: Mogadishu 2044 → 2042 mm. The cap does little there; the cell lies within a few degrees of the rain band all year, with humid sea air and year-round tropical convection.

**Conclusion.** Equatorial East Africa is dry on Earth because of the descending branch of the Walker circulation over the western Indian Ocean and the divergent Somali low-level jet. The diagnostic wind model has neither; a fix would have to add one of them as an explicit process rather than tune what exists.


---

## 8. Winds Along High Ranges (`master-3sczxa`, climate model 14)

**Diagnosis.** Near the equator the thermal wind blows toward the summer heat lows over the Altiplano and the Chaco, so the low-level air of the western Amazon arrived from the Andes. In the moisture solve that air "came down" from 4 km and brought no vapour, which left a dry strip along the eastern foot of the range (western Amazon at `x0.21` of its real rain). On Earth the shallow moist layer cannot come over the Andes: it turns along them as the South American low-level jet. The Chaco core is held dry by more than the wind: it is parched in the rough pass, so the full solve starts it dry, and it lies under Hadley subsidence. Central Asia is short of rain for two other reasons: its winters are too warm south of about 52°N, and the air reaching it has lost its vapour on the way.

**Change.**
- **Barrier turn** (`wind.rs`). For each climate cell between 35°S and 35°N, a table of 16 directions gives how strongly a range in that direction blocks low-level air. Each entry is the highest rise along that direction within 2,500 km, on terrain smoothed to 250 km and measured against the higher of the cell's own and smoothed height, so a coast cell under a steep slope does not count its own slope. The rise counts from nothing at 800 m to full at 2,000 m and fades with distance (e-folding 3,000 km). A wind blowing away from the ranges (away from their weighted direction, not from the single highest one) is turned to run along them, toward lower pressure. Where the pressure along the range is flat, it follows the belt wind's north–south direction. The turn fades out between 25° and 35° latitude and scales with *Mountain blocking* (full at the default 0.7). Winds along a coast are not turned onshore: tried that way first, they turned Lima and Antofagasta wet. The table costs about 0.5 s at climate level 7.
- **Layered rain** (`climate.rs`). Cold air (layered cloud, snow) starts raining at 40% relative humidity and rains at its full rate from 90% (was 55–100%).

**Result** (Köppen group / exact, rain factor):

| Run | 0.4.0 | Model 14 |
| :--- | ---: | ---: |
| World level 7, climate level 7 (default) | 70% / 37%, `x1.89` | 74% / 41%, `x1.90` |
| World level 8, climate level 7 | 69% / 35%, `x1.86` | 70% / 36%, `x1.90` |
| World level 7, climate level 6 | 69% / 34%, `x1.83` | 68% / 35%, `x1.86` |
| World level 8, climate level 8 | 68% / 34%, `x1.89` | 68% / 31%, `x1.93` |

At the default levels: rain bias `x1.01`, January / July MAE 4.3 / 3.2 °C, land shares unchanged at `15/32/21/19/13`. Region scores (geometric mean of model over real rain): western Amazon (7 places) `x0.21` → `x0.45` (Porto Velho 1830 → 2264 mm, real 2200), Chaco (15 places) `x0.17` → `x0.21` (Santa Cruz 118 → 408, real 1300), Central Asia (24 places) `x0.58` → `x0.57`.

Places that improved: Jakarta 458 → 640 mm (real 1800), Kolkata 374 → 503 (1750), Mumbai 1253 → 1610 (2200), Darwin 1210 → 1493 (1700), Chennai 1707 → 1339 (1400), Mogadishu 2044 → 1745 (430), Berlin 416 → 466 (570, back to Cfb). Places that got worse: Mexico City 1852 → 2491 (820), Luanda 1358 → 2013 (400), Lima 616 → 847 (10; its cell lies at 1,370 m on the Andes slope), Tashkent 156 → 121 (440), Almaty 154 → 129 (650). With the climate solved at level 8, Yakutsk, Fairbanks and Edmonton become summer-dry (Ds): the lower layered-rain threshold adds winter snow. That is most of the exact-class drop at that level. Generated worlds (seeds 1–3, level 7) change by at most 2 points in any Köppen land share (seed 1: A 14 → 16, B 29 → 27).

**Still wrong.** The Chaco core stays dry: Asunción 87 mm and Formosa 89 mm against 1,400. The turned wind brings moisture to Santa Cruz but not past the dry, sinking air over the Chaco. A turned wind cannot converge, so a real fix needs a mass-consistent wind solve (air flowing into the Chaco low and rising). Central Asia is unchanged; it needs colder winters south of 52°N (a continentality measure that reaches there; lowering the inversion's latitude gate over-cooled Moscow and Siberia) before more vapour can matter.
---

## 9. Winter Continentality & the Siberian High (`climate/winter-continentality`, merged into `master-3sczxa` as climate model 15)

**Diagnosis.** Probing the 27 mid- and high-latitude Northern Hemisphere stations on `v0.4.0` (`88618f2`, climate model 13) showed four linked causes behind the January errors (`Jan MAE 4.3 °C`, bias `+1.5 °C`):

1. **`cont_shift` heated mid-latitude oceans and west coasts.** `cooling * (0.45 + 0.85 * winter_w) * (cbar - cont)` had no `land` mask, so open oceans at `40°–60°N` (`cont = 0`, `cbar ≈ 0.65`) received `+5 to +7.5 °C` of artificial winter warming (`Vancouver +6.5`, `Seattle +5.8`, `Paris +4.6`, `London +3.1`, `Tokyo +8.3`, zonal `40..50 +2.0 °C` and `50..60 +2.4 °C`).
2. **No synoptic winter cold dome below `50°N`, while post-advection `inv` froze western Russia.** `inv` started at `50°N`, gated only on short-range `cont > 0.74` (which saturated within ~2,000 km of the Atlantic) and was added after `advect_temperature`. As a result, Manchuria, Mongolia, Kazakhstan, North China and southern Canada got no cold dome and no cold advection (`Vladivostok +15.3`, `Harbin +14.3`, `Seoul +12.9`, `Urumqi +10.8`, `Winnipeg +9.7`, `Astana +9.3`), while western Russia (`Arkhangelsk -16.0`, `Murmansk -12.1`, `Moscow -9.8`) took the full inversion.
3. **Marginal/enclosed seas and `open_sea` distorted coastal continentality.** `open_sea` (`smoothstep(0.45, 0.90, sea_smooth)`) suppressed coastal Atlantic ocean cells right off Europe, while `maritime()` gave enclosed/narrow marginal seas full open-ocean moderating strength with `MARITIME_ANY_SIDE = 0.30` bleeding sea warmth upwind onto offshore winter coasts.
4. **Coastal Antarctica (`McMurdo`) failed the ice-sheet test.** `sheet_c` checked only `warmest < +3 °C` on bare-soil `t0`, leaving McMurdo (`77.9°S`) as bare land (`Jan +11.9` vs `-3.0`, `Dsd`).

**Changes (`core/src/stages/climate.rs`; climate model 14 on its own branch, built on 0.4.0 without section 8).**
- **Downwind continental winter fetch (`DEEP_FETCH_KM = 4400 km`).** Computed inside `maritime()` alongside `mar` with mountain blocking (`0.65 * block_k`) and unfrozen-ocean reset (`open_sea` ramp `0.25..0.72`; enclosed and narrow marginal seas discounted; `MARITIME_ANY_SIDE` `0.30 → 0.18`). Winter air crossing flat plains from an open ocean stays mild for ~2,000 km (Western/Central Europe) and progressively cools into a continental air mass across Eurasia (`4,000–8,000 km`) or immediately behind major cordilleras (the Rockies).
- **Two-layer winter cooling replacing `cont_shift`.**
  1. A **synoptic winter cold dome** (`WINTER_DOME_C = 16.0`, scaled by `continental_cooling / 12`, `land_mass = 1 - sea_wide`, `smoothstep(24, 46, abs_lat)`, `smoothstep(0.45, 0.92, fetch_m)`, plus an `8%` high-latitude summer snow-thaw residual) enters `local` *before* `advect_temperature` and feeds into `wind.rs`, naturally strengthening the Siberian/Canadian winter thermal highs and advecting cold air onto eastern coasts (`CARRY_LAND_KM` `700 → 950`, `CARRY_SEA_KM` `300 → 320`).
  2. A **shallow polar radiative inversion** (`WINTER_INVERSION_C = 20.0`) is restricted post-advection to deep polar interiors (`58°–67°`, `land_mass 0.50..0.82`, `fetch_m 0.74..0.92`, `1 - coast_ocean`), capturing Yakutia without freezing western Russia.
- **Winter-only Ferrel tilt relaxation (`belt_wind`).** Relaxes the hardcoded Ferrel poleward wind component from `0.30 * w` to `0.20 * w` in peak midwinter only (leaving summer and equinoctial winds untouched so rainfall is preserved), allowing Siberian/Canadian High clockwise outflow (`v < 0`) to reach East Asia and eastern North America.
- **Smoothed subpolar warm drift (`gyre`).** `SUBPOLAR_WARM` `1.5 → 1.75` (`gauss(62°, 14°)`), `west_cold` `gauss(48°, 10°)`, smoothed across ocean cells (about 500 km at climate level 6, 330 km at 7 and 165 km at 8; made the same at every level on merge, below) so narrow subpolar islands do not flip the warm eastern-basin drift to cold water.
- **Polar glaciation check (`sheet_c`).** Uses `warmest.min(ann + 20.0)` so deeply frozen polar margins (`McMurdo`) glaciate as ice sheets while Arctic Siberia (`Yakutsk`, `Verkhoyansk`, `Tiksi`) remains ice-free in summer.

**Results (on `earth16.png`).**

| Metric | `v0.4.0` L7 | Now L7 | Now W8 / C6 | Now W8 / C7 | Now W8 / C8 |
| :--- | ---: | ---: | ---: | ---: | ---: |
| January temp MAE (bias) | `4.3 °C` (`+1.5`) | **`3.1 °C`** (`-0.3`) | `3.1 °C` (`+0.1`) | **`3.0 °C`** (`-0.1`) | **`3.0 °C`** (`-0.1`) |
| July temp MAE (bias) | `3.1 °C` (`-1.3`) | `3.3 °C` (`-1.4`) | `3.2 °C` (`-1.3`) | `3.3 °C` (`-1.5`) | `3.4 °C` (`-1.7`) |
| Annual precip factor (bias) | `x1.89` (`x1.02`) | **`x1.88`** (`x0.99`) | `x1.84` (`x0.99`) | `x1.86` (`x0.98`) | `x1.89` (`x0.99`) |
| Köppen group / exact match | `70%` / `37%` | **`73%`** / **`38%`** | `71%` / `34%` | `72%` / `35%` | **`74%`** / **`37%`** |
| Zonal T MAE / P factor | `2.2 °C` / `x1.59` | `2.3 °C` / **`x1.56`** | `2.3 °C` / `x1.54` | `2.3 °C` / `x1.55` | `2.3 °C` / `x1.57` |
| Köppen land shares `A/B/C/D/E` | `15/32/21/19/13` | `14/32/19/21/14` | `14/32/19/20/15` | `14/32/19/20/15` | `15/31/19/20/15` |

At level 7, **36 stations improved by ≥ 2 °C in January** against 10 that worsened by ≥ 2 °C (precipitation: 2 improved by ≥ ×1.5, 1 worsened). Key January shifts (observed / `v0.4.0` → now):

| Station | Real Jan | `v0.4.0` | Now | Note |
| :--- | ---: | ---: | ---: | :--- |
| Vladivostok | `-12.0` | `+3.3` (`+15.3`) | **`-10.1`** (`+1.9`) | +13.4 °C better |
| Arkhangelsk | `-12.5` | `-28.5` (`-16.0`) | **`-15.5`** (`-3.0`) | +13.0 °C better |
| McMurdo | `-3.0` | `+11.9` (`+14.9`) | **`-5.2`** (`-2.2`) | `Dsd → EF` |
| Harbin | `-17.5` | `-3.2` (`+14.3`) | **`-15.3`** (`+2.2`) | +12.1 °C better (`Dwa`) |
| Urumqi | `-12.5` | `-1.7` (`+10.8`) | **`-10.6`** (`+1.9`) | +8.9 °C better |
| Verkhoyansk | `-45.0` | `-35.3` (`+9.7`) | **`-44.0`** (`+1.0`) | +8.7 °C better |
| Ulaanbaatar | `-21.5` | `-12.7` (`+8.8`) | **`-22.6`** (`-1.1`) | +7.7 °C better |
| Astana | `-14.5` | `-5.2` (`+9.3`) | **`-12.0`** (`+2.5`) | +6.8 °C better |
| Wuhan | `+4.0` | `+11.0` (`+7.0`) | **`+4.6`** (`+0.6`) | +6.4 °C better |
| Montreal | `-10.0` | `-2.4` (`+7.6`) | **`-11.7`** (`-1.7`) | +5.9 °C better |
| Seoul | `-2.0` | `+10.9` (`+12.9`) | **`+5.1`** (`+7.1`) | +5.8 °C better |
| Churchill | `-26.0` | `-17.6` (`+8.4`) | **`-23.0`** (`+3.0`) | +5.4 °C better |
| Chicago | `-4.0` | `+1.2` (`+5.2`) | **`-4.5`** (`-0.5`) | `Cfa → Dfa` exact |
| London / Paris | `+5.5 / +4.9` | `+8.6 / +9.5` | **`+5.3 / +7.1`** | bogus ocean warming gone |
| Vancouver / Seattle | `+4.0 / +5.5` | `+10.5 / +11.3` | **`+7.7 / +9.0`** | ~3 °C better |
| Moscow / Kyiv | `-6.5 / -3.5` | `-16.3 / -5.9` | `-15.0 / -11.4` | still too cold (SW wind crosses enclosed seas/ranges) |
| Reykjavik / Svalbard | `0.0 / -12.0` | `-11.1 / -27.8` | `-13.8 / -28.5` | still in polar-easterly ice-cap outflow |

Generated fantasy worlds (seeds 1–3 at level 7) show coherent mild west coasts (`Cfb`/`Csa`), smooth east-side winter cold domes on large mid/high-latitude continents (`Dfb`/`Dwb`/`Dwa`/`Dfc`), and clean polar ice caps, with consistent metrics across climate levels 6, 7 and 8.

**Fixes on merge (`master-3sczxa`, climate model 15, with section 8).** Merged as it was, the branch gave Köppen 74% / 38% at level 7 (section 8 alone: 74% / 41%) and over-cooled places whose winter air comes in from the south-west:

| Station (Jan, °C) | Real | `v0.4.0` | Branch merged | After the fixes |
| :--- | ---: | ---: | ---: | ---: |
| Moscow | -6.5 | -16.3 | -15.0 | **-9.3** |
| Kyiv | -3.5 | -5.9 | -11.4 | **-5.9** |
| New York | 0.5 | 3.8 | -6.1 | -6.3 |
| Tashkent | 1.5 | 4.2 | -3.1 | -2.8 |
| Churchill | -26.0 | -17.6 | -23.0 | **-24.4** |
| Winnipeg | -16.5 | -6.8 | -10.8 | **-12.0** |
| Astana | -14.5 | -5.2 | -12.0 | -9.8 |

The cause was the deep fetch: it reached 0.77–0.88 in Moscow, Kyiv, Vienna and Budapest against 0.18 in Paris, because every uphill step on the coarse terrain (the Alps, the Carpathians, the hills between) stripped the deep air mass again. Fixes:
- **Only broad, high ranges hold the deep air mass back.** Its blocking uses the terrain smoothed over 250 km (`DEEP_BLOCK_SMOOTH_KM`) and counts only what rises above 800 m of it (`DEEP_BLOCK_FLOOR_M`), at 4.5× the strength of *Mountains block sea air* (`DEEP_BLOCK`; about 2 km of broad range removes 90%). The Rockies and the rim of Tibet still hold it back; the Alps and Carpathians barely do.
- **The current smoothing is the same at every level** (`GYRE_SMOOTH_KM = 325`, 30 passes at level 7 as before), not capped at 30 passes.

Tried and not kept: smoothing the blocking terrain without a height floor (Europe right, but Churchill +3 → +12 °C off and Winnipeg +6 → +13, because the Rockies flattened too); starting the cold dome at a longer fetch (the same trade: fetch alone cannot tell Moscow from Winnipeg, whose air has crossed similar distances of land); weakening the dome where the winter wind blows poleward (the model's winter winds have a southerly part nearly everywhere, Winnipeg 4.7 m/s against Kyiv 5.4); counting subtropical land as a source of mild air (it does not reach Tashkent across the Hindu Kush, and land at 30–42° warmed Wuhan by 5 °C).

**Results after the fixes:**

| Run | Branch merged | After the fixes |
| :--- | ---: | ---: |
| World 7, climate 7 (default): January MAE, Köppen | 3.06 °C, 74% / 38% | **2.92 °C, 75% / 39%** |
| World 7, climate 6 | 3.16 °C, 70% / 34% | 2.94 °C, 71% / 35% |
| World 8, climate 7 | 2.98 °C, 71% / 36% | 2.82 °C, 72% / 36% |
| World 8, climate 8 | 2.96 °C, 72% / 35% | 2.87 °C, 73% / 33% |

At the default levels: July MAE 3.3 °C, rain factor `x1.91` (bias `x0.98`), zonal temperature error 2.3 °C, land shares `14/32/20/20/14`. Against `v0.4.0`: January 4.3 → 2.9 °C, July 3.1 → 3.3 °C, Köppen 70% / 37% → 75% / 39%. Rain by region barely moves (Central Asia `x0.58`, Chaco `x0.20`): colder winters do not bring Central Asia its missing rain. Generated worlds change by at most 2 points in a land share, except seed 3, where the new ice-sheet test turns the cold rim of its polar continents from Dfd/ET into ice cap (D 23 → 15, E 16 → 22).

**Still wrong.** Tashkent stays about 4 °C too cold (its air crosses the Hindu Kush, and the cold dome reaches 41°N to give East Asia its cold), New York about 7 °C too cold (cold carried from the Canadian dome), Seoul 7 °C too warm, and Reykjavik and Svalbard sit in polar-easterly outflow from the Greenland ice cap. July is 0.2 °C worse than in `v0.4.0` on average: the old cooling term also warmed continental summers.

## 10. Summer Interiors (`master-3sczxa`, climate model 16)

**Diagnosis** (issue #23). After section 9, continental interiors were too hot in July: Winnipeg +7.8 °C, Ulaanbaatar +4.7, Irkutsk +5.1. Some Julys near cool coasts were too cool: Phoenix −6.4, Lisbon −1.9. There were two causes:
- **No summer cooling of interiors.** Section 9 dropped the summer half of `v0.4.0`'s continental term. The all-land energy balance (`anom_l`) has no snowmelt, soil moisture or summer cloud, so it puts land near 50°N at about +25 °C in July. The cold dome's summer residual (8%, from 42°) was too small to make up for it, and it also leaked into January at high latitudes.
- **The same carry over land in every season.** At 950 km, cool sea air reached far inland in summer (Phoenix's own temperature is 34.9 °C, carried down to 29.4). A sun-heated convective boundary layer resets incoming air much sooner than a stable winter air mass.

**Changes (`core/src/stages/climate.rs`).**
- **Summer residual of the cold dome:** `0.22 × smoothstep(30°, 54°) × summer_w`, where `summer_w = (al / sw)` clamped to 0–1. It uses the same land, land-mass and fetch gates as the winter dome, so oceans and west coasts are untouched. It is exactly 0 in winter: Northern Hemisphere Januaries stay within 0.1 °C.
- **Seasonal carry over land:** 950 km in winter (`CARRY_LAND_WINTER_KM`) and 700 km at the height of summer (`CARRY_LAND_SUMMER_KM`), blended by `summer_w`. The carry over sea stays at 320 km.

Tried and not kept:
- **A summer carry of 550 km.** It gave Phoenix −4.2 and Köppen 75% / 42%. But the Southern Hemisphere mid-latitude January error went from 3.56 to 4.43 °C, against 4.02 at 700 km: Santiago +5.6, Adelaide +6.6 and Melbourne +8.2 were already too warm.
- **Gating the summer cooling on `cont` instead of the fetch.** It scored much the same (76% / 42%), but Moscow's July came out 1.6 °C too cool.

| Station (Jul, °C) | Real | Model 15 | Model 16 |
| :--- | ---: | ---: | ---: |
| Winnipeg | 19.5 | 27.3 | **20.5** |
| Ulaanbaatar | 18.0 | 22.7 | **19.1** |
| Irkutsk | 18.3 | 23.4 | **20.9** |
| Novosibirsk | 19.5 | 21.9 | 18.7 |
| Astana | 20.8 | 22.8 | 19.4 |
| Chicago | 24.0 | 26.4 | **24.6** |
| Phoenix | 35.0 | 28.6 | 29.9 |
| Salt Lake City | 26.5 | 21.2 | 22.9 |
| Lisbon | 23.5 | 21.6 | **22.1** (Csa, right again) |
| Kyiv | 20.5 | 22.3 | 21.9 (Dfb, right again) |
| Yakutsk | 19.5 | 18.5 | 16.7 (Dwb → BSk) |
| Fairbanks | 17.0 | 19.1 | 20.4 |

**Results** (133 stations):

| World / climate level | Model 15: Jan / Jul MAE, Köppen | Model 16 |
| :--- | ---: | ---: |
| 7 / 7 (default) | 2.96 / 3.32 °C, 75% / 39% | 3.01 / **3.12 °C**, 74% / **41%** |
| 7 / 6 | 2.97 / 3.32 °C, 71% / 35% | 3.01 / **3.11 °C**, 70% / 35% |
| 8 / 7 | 2.88 / 3.30 °C, 72% / 36% | 2.93 / **3.10 °C**, 71% / 35% |
| 8 / 8 | 2.93 / 3.36 °C, 73% / 33% | 2.98 / **3.17 °C**, 72% / 33% |

- **July** gains about 0.2 °C at every level. At level 7/7, the 53 Northern Hemisphere mid-latitude stations (30–60°) go from 2.90 to 2.35 °C.
- **The cost** is about 0.05 °C in January, all of it in the Southern Hemisphere summer: its 10 mid-latitude stations go from 3.56 to 4.02 °C.
- **Köppen group** drops one point at every level, mostly from Yakutsk turning semi-arid (BSk). The exact class rises at level 7/7 only.
- **Rain and the zonal scores** are unchanged.
- **Generated worlds** (seeds 1–3) move by at most 1 point in a land share.

**Still wrong.**
- Phoenix and Salt Lake City are still 4–5 °C too cool in July.
- Lanzhou and Urumqi are still 5–7 °C too hot.
- The Southern Hemisphere summer coasts are too warm: Melbourne +7.7, Adelaide +6.0.
- New York is unchanged at −6.8 °C in January. It needs coastal mixing weighted by open-ocean warmth (issue #23), left for a follow-up.

## 11. Chaco and Central Asia Dryness (`master-3sczxa`, climate model 17)

**Diagnosis** (issue #24). Probing the moisture solve cell by cell showed five causes:
- **Frozen ground lost the rain recycled into it.** Half of the rain that land gives back comes from the soil store, and below about 10 °C that half was set to zero rather than returned to the air. In frozen interiors (Astana, Omsk, Novosibirsk, Irkutsk), only 0.225 of the rain came back per pass. Atlantic air was stripped to 41–45% relative humidity by the time it crossed Europe, just at the layered-rain threshold, so winter snow stopped (Novosibirsk January 0 mm).
- **The yearly soil store was deleted in the frozen months** instead of coming back as snowmelt, losing 25–30% of annual soil water in snowy interiors.
- **Orographic rain was counted three times.** An uphill step triggered the slope gain, the lifted cloud and full supersaturation together. Recycled water was added to air that was already saturated. Mountain rims came out 2–3.5× too wet (Mexico City 2638 mm, Antananarivo 4410), and the global rain calibration then scaled lowlands and interiors down.
- **Easterly trades hit the Andes head-on.** Section 8's turn only deflects wind blowing *away* from a range. Trade winds blowing *toward* the Andes kept their equatorward tilt and sank (Asunción's subsidence 0.94–0.97, even in humid months) instead of turning poleward as the low-level jet.
- **The first moisture pass locked the Chaco in as desert.** It runs before summer heat creates the Chaco low, found the ground parched all year, and that dryness then shut off rain in the full pass. The cap on sinking air beyond a monsoon trough was lifted only for maritime air.

**Changes (`core/src/stages/climate.rs`, `core/src/stages/wind.rs`).**
- **Recycling:** what frozen ground cannot store goes back to the air, and cold land gives back more (`0.55 + 0.40 × smoothstep(−10, 16 °C)`, was `0.45 + 0.50 × smoothstep(0, 16 °C)`). Recycled water no longer pushes air past saturation.
- **Soil store:** the yearly store is released over the thawed months only, so the year's total is kept.
- **Orographic rain:** gain 1.65 → 0.85, cloud climb 850 → 1,700 m, and condensation × `e^(−height / 2.5 km)` (part of the moist layer flows around high ground).
- **Trade-wind jet:** away from the equator (ramping in from 5° to 15°), an easterly blowing toward a high range to its west turns poleward along it. It uses the same barrier table as section 8, over a shorter reach.
- **Low-level jet unlock:** a strong poleward wind lifts up to 75% of the first pass's parched-ground penalty, and breaks the cap beyond a monsoon trough.

The test `culture_editor_and_locks` split culture A with a line through the midpoint of its two farthest provinces. On seed 9 that midpoint now lies in the ocean, so the line is centred on A's province nearest it; the test passes with both climates.

**Results** (133 stations; issue #24's numbers reproduced exactly at all four levels and on seeds 1–3):

| World / climate level | Model 16: Jan / Jul MAE, rain factor (bias), zonal rain, Köppen | Model 17 |
| :--- | ---: | ---: |
| 7 / 7 (default) | 3.01 / 3.12 °C, x1.91 (x0.98), x1.50, 74% / 41% | 3.05 / 3.09 °C, **x1.72** (x1.05), **x1.41**, **78% / 44%** |
| 7 / 6 | 3.01 / 3.11 °C, x1.86 (x0.98), x1.49, 70% / 35% | 3.05 / 3.06 °C, **x1.72** (x1.05), **x1.41**, **74% / 38%** |
| 8 / 7 | 2.93 / 3.10 °C, x1.90 (x0.96), x1.50, 71% / 35% | 2.98 / 3.07 °C, **x1.74** (x1.03), **x1.40**, **76% / 40%** |
| 8 / 8 | 2.98 / 3.17 °C, x1.94 (x0.98), x1.52, 72% / 33% | 3.01 / 3.13 °C, **x1.75** (x1.05), **x1.42**, **76% / 39%** |

| Station (annual rain, mm, level 7) | Real | Model 16 | Model 17 |
| :--- | ---: | ---: | ---: |
| Asunción | 1126 | 77 (BWh) | 180 (BWh) |
| Astana | 310 | 204 | 365 |
| Omsk | 390 | 257 (BSk) | **458 (Dfb)** |
| Novosibirsk | 401 | 165 | 274 |
| Tashkent | 395 | 122 (BWk) | 208 (BSk) |
| Moscow | 690 | 454 (Dwb) | **740 (Dfb)** |
| Winnipeg | 503 | 269 (BSk) | **451 (Dfb)** |
| Mexico City | 834 | 2638 | 1989 |
| São Paulo | 1460 | 2852 | 1789 |
| Lima | 29 | 821 | 568 |

- **Köppen at level 7:**
  - Seven places gain their group: Omsk, Winnipeg, Edmonton, Arkhangelsk, Yakutsk, Ulaanbaatar and Lima.
  - Two lose it: Jakarta (Am → BSh, 518 mm against 1763) and Denver (BSk → Csa, 495 mm against 395).
- **Land shares** at level 7 go from 14/32/20/20/14 to 14/27/20/24/15, closer to Earth's 19/30/14/24/13 for B and D.
- **Generated worlds** (seeds 1–3) move by at most 2 points in a land share.
- **The rain shadow is weaker but still clear.** On the orographic test world:
  - windward slopes get 1.30× the rain they would get without orographic rain (was 1.24×), and lee slopes 1.22× (was 1.06×);
  - windward slopes get 1.69× the rain of lee slopes (was 1.80×).
- **Without the orographic part,** the rest scores 77% / 43% at level 7 and 74% / 37% at 8/8, with a rain bias of x1.12. So that part is kept.

**Still wrong.**
- **The Chaco core** reaches only about a sixth of its real rain (Asunción 180 mm). January there is 6.4 °C too hot (was +3.8). The all-land energy balance has no forest evaporation, and turning Asunción's wind inland lowers its maritime share. Winter subsidence still gives it almost nothing from May to August, and the turned winds still do not converge.
- **Wetter lee and interior places:** Kyiv 602 → 937 mm (real 619), Salt Lake City 838 → 1183 (410), Harbin 858 → 1079 (528).
- **Drier places:** Jakarta 621 → 518 (1763), Windhoek 285 → 200 (355).
- **Still too dry:** Irkutsk (135 mm against 407) and Chongqing, with their own wind and monsoon-trough deficits.

## 12. Winter Rain on Humid Subtropical Coasts (`master-3sczxa`, climate model 18)

**Diagnosis** (the first item of #24's follow-up). The belt of sinking subtropical air follows the rain band, so in winter it reaches far into the winter hemisphere. Where the winter wind blows toward the equator, as it does on east coasts, the belt's full strength applies. Probed monthly at level 7:
- Asunción, May–August: sinking-air factor 0.88–0.94.
- São Paulo and Brisbane in their winter: 0.8–0.94.
- Wuhan, October–November: 0.93.
- Houston in winter: 0.6–0.8.

On Earth, winter fronts from the storm track break through this flank, so these coasts stay humid subtropical (Cfa). In the model, most came out with dry winters (Cwa) instead: of 13 Cfa places on land, only Tokyo and St Louis were right. #24 suggested keying the belt to the ocean-basin position. Neither of the two fields that could do that separates east from west sides: the current anomaly and the smoothed temperature gradient both overlap.

**Change (`core/src/stages/climate.rs`).** In the winter hemisphere, the sinking air on the belt's poleward flank is cut by up to 70% (`WINTER_FRONT_BREAK`).
- The cut ramps in across 8° equatorward of the belt to 2° poleward of it (22°–32° on Earth).
- It scales with the season, using the same winter weight as the belt winds.
- It fades out over high ground from 600 to 1,600 m, because cold plateau air builds its own winter high (dry winters on the Mexican and Tibetan plateaus, Kabul, the Highveld).

Variants tried and not kept:
- **Without the height gate:** Kabul, Lhasa and Antananarivo get worse.
- **Gated by parched ground as well:** no gain.
- **A 0.85 cut:** no gain over 0.7.

**Results** (133 stations; the clean build reproduces the tuned run exactly at all four levels):

| World / climate level | Model 17: Jan / Jul MAE, rain factor (bias), zonal rain, Köppen | Model 18 |
| :--- | ---: | ---: |
| 7 / 7 (default) | 3.05 / 3.09 °C, x1.72 (x1.05), x1.41, 78% / 44% | 3.05 / 3.06 °C, x1.71 (x1.05), x1.41, 78% / **46%** |
| 7 / 6 | 3.05 / 3.06 °C, x1.72 (x1.05), x1.41, 74% / 38% | 3.05 / 3.04 °C, x1.71 (x1.06), x1.40, **75% / 40%** |
| 8 / 7 | 2.98 / 3.07 °C, x1.74 (x1.03), x1.40, 76% / 40% | 2.98 / 3.04 °C, x1.73 (x1.04), x1.40, **77% / 41%** |
| 8 / 8 | 3.01 / 3.13 °C, x1.75 (x1.05), x1.42, 76% / 39% | 3.02 / 3.10 °C, x1.74 (x1.06), x1.42, 76% / **40%** |

| Station (annual rain, mm, level 7) | Real | Model 17 | Model 18 |
| :--- | ---: | ---: | ---: |
| Houston | 1252 | 1385 (Cwa) | 1408 (**Cfa**) |
| Atlanta | 1275 | 1724 (Cwa) | 1759 (**Cfa**) |
| São Paulo | 1454 | 1789 (Cwa) | 1954 (**Cfa**) |
| Asunción | 1278 | 180 (BWh) | 193 (BWh) |
| Brisbane | 1110 | 2198 (Cwa) | 2262 (Cwa) |
| Wuhan | 1292 | 922 (Cwa) | 933 (Cwa) |
| Cairo | 41 | 198 (BWh) | 234 (BSh) |
| Karachi | 213 | 620 (BSh) | 700 (BSh) |

- **Cfa places right at level 7:** 2 → 5 of 13 (Houston, Atlanta and São Paulo join Tokyo and St Louis).
- **Other changes by level:**
  - Havana becomes Aw (right) at 7/6, 8/7 and 8/8.
  - Mexico City turns Cwb → Cfb at 7/6 and 8/7, as it already was at 7/7 and 8/8.
  - Cairo turns BWh → BSh at 7/7, 8/7 and 8/8 (it was already far too wet; at 7/6 it was BSh before).
  - At 8/8, Karachi turns BSh → Aw (real BWh) and Chennai Aw → Am.
- **Land shares** at level 7 are unchanged (14/27/20/24/15).
- **Generated worlds** (seeds 1–3) move by at most 1 point in a land share.
- **The gain is modest:** one or two more exact classes per level, and rain overall about 1% higher.

Two history tests depended on details of the old seeds' histories, and their own steering or pins still work:
- **`transport_economy_and_eras`:** on seed 23 no gunpowder-era nation now holds a good harbour, so navigation is never born and the world stays before 1500. The largest nation's `+200 years` then no longer reaches the air age. The test now leaps 200 years, or past the air age if the nation lags further behind; the `tech` directive bears any unborn institutions in its capital.
- **`cities_rise_and_fall`:** on seed 29 the boom town peaks at 2.6 million with its pin (1.6 million without), but it is fought over around 1908 and devastated at the end. The 1.2× margin is now on its peak, and it must still end larger than without the pin.

Both tests pass with the model 17 and model 18 climates.

**Still wrong.**
- **Asunción** barely changes (180 → 193 mm). Its ground is parched (dryness 0.97), its air carries little moisture, and its winter wind comes from the south. Its summer gives only about 34 mm a month (real about 150) because it is overheated (34 °C).
- **Wuhan's January** is dry from the winter-monsoon divergence, not the subtropical belt (sinking air 0.17, 1 mm).
- **Sydney, Brisbane and Dallas** stay Cwa, Buenos Aires Csa, and Chongqing BWh.
- **East-coast places that were already too wet** get a little wetter: São Paulo, Brisbane, Atlanta.

## 13. Overheated Chaco Summer: Diagnosis, Nothing Kept (`master-3sczxa`, climate model 18)

**Question** (the second item of #24's follow-up). Asunción's January is 6.4 °C too hot and its July 7.0 °C too cold. #24 named two drivers:
- the rough pass's dryness heats `t1`, which lowers the humidity the moisture solve sees;
- the southern subtropics swing too far with the seasons.

**Breakdown at Asunción** (level 7, sea-level °C, from a debug build that prints each term):

| | Real | Without the dry-ground term | Model (dryness 0.98–1.0) |
| :--- | ---: | ---: | ---: |
| January | ≈28 | 30.0 | 34.8 (dry ground +7.1) |
| July | ≈18 | 13.0 | 11.4 (dry ground −3.3) |

- **The summer heat is almost all the dry-ground term.** The model gives Asunción 193 mm a year instead of about 1,280, so its ground is parched. With its real rain it would get the wet-ground −1.2 °C instead: about 28.8 °C at sea level, 28.3 °C at the station (real 28.0).
- **Chongqing shows the same.** Without the term its July is 28.8 °C (real 28.5). The term adds 7.1 °C because the model gives it 66 mm instead of 843.
- **So the overheated summer is a symptom of the missing rain** (#24's third item), not a fault of the temperature model.

**#24's first driver does not hold.** The moisture solve's saturation uses `0.25 × t_sl + 0.75 × t_air`, and `t_air` has no dry-ground term. The rough pass's +4.2 °C at Asunción therefore raises the saturation temperature by about 1 °C, about 7% more vapour, not 2.5× less humidity. Two runs confirm it:
- **Moisture solve without the rough-pass heat:** Asunción 193 → 215 mm, January error +6.4 → +6.2 °C.
- **No rough-pass heat at all** (`t1` as if all ground were wet): Asunción falls to 72 mm and +8.2 °C. Its heat low helps draw in the rain it has.

**#24's second driver is real, but most of it is beyond a zonal temperature profile.** At 20–40°, against all 133 places:

| Summer error | Wet in the model | Dry in the model |
| :--- | ---: | ---: |
| Northern places | −2.0 °C (19 places) | +0.6 °C (18) |
| Southern places | +2.1 °C (6) | +5.2 °C (10) |

- **The orbit:** the all-land seasonal profile swings 5.6–5.9 °C more in the south than in the north at 10–30° (at 25°: 15.6 against 10.0 °C). All of that comes from the January perihelion; with eccentricity 0 both hemispheres match. Kepler timing (faster motion near perihelion) moves single values of the profile by at most 0.3 °C and the swings by 0.1 °C.
- **But the orbit is not the main cause of the station errors** (level 7):

| Eccentricity | Southern 10–40° summer bias | Northern summer bias | January error | Köppen exact |
| :--- | ---: | ---: | ---: | ---: |
| as now | +3.1 °C | −1.5 °C | 3.05 °C | 61 |
| half | +2.6 | −0.9 | 3.16 | 57 |
| zero | +2.3 | 0.0 | 3.30 | 53 |

  Northern winters lose warmth they need, and the south stays too warm. Most of the asymmetry is geography: narrow, wet southern continents, which a zonal profile cannot see.
- **PR #22's summer damping, extended below 30°:** not tried. Its reasons (snowmelt, wet soil, cloud) do not apply to the model's dry Chaco, and it would cool Riyadh, Timbuktu and Khartoum, already 7–9 °C too cool in July.

**Other variants, not kept.**
- **The dry-ground term scaled by continentality** (×c, and ×c² for the numbers below):
  - Dry coasts cool: Adelaide +6.0 → +2.3 °C, Los Angeles +5.1 → +3.1, Santiago +6.7 → +4.2. The summer error falls 2.81 → 2.58 °C.
  - But exact Köppen classes fall 61 → 57 (58 with ×c). Atlanta and Yaoundé change through their rain, and Lisbon, already 1.2 °C too cool, turns Csb.
  - This is a question about dry coasts, not the Chaco.
- **The winter side of the dry-ground term:**
  - Places where it cools by 2.5 °C or more average −3.0 °C in winter (Asunción −7.0, Johannesburg −6.2, Darwin −5.1, Kunming −5.1, Mumbai −4.7), against −0.2 to −0.4 °C elsewhere.
  - But Wuhan, Guangzhou and Riyadh, with dry, cold winter-monsoon or desert air, need it. Not changed.

**Asunción's winter is also a wind error.** From May to August its model wind comes from the south (+1.4 to +2.1 m/s northward), carrying Argentine air. The real prevailing wind there is north-easterly for most of the year. Even with its real rain, its July would still be 6–7 °C too cold.

**Next.** The Chaco's summer heat should go once its rain is right (#24's third item: convergence into the Chaco low). Its winter needs the northerly flow to persist.

## 14. Moisture Convergence of the Low-Level Jet: Tested, Nothing Kept (`master-3sczxa`, climate model 18)

**Question** (the third item of #24's follow-up). The moisture solve carries vapour as a mixing ratio: each pass, what a cell receives is divided by its air mass. So the vapour that converging air piles up is deleted, not rained out. #24 proposed raining it out where a moist low-level jet converges (the Chaco low), gated so that dry desert heat lows stay dry.

**The jet in January** (level 7, from a debug build that prints each term of the budget per pass). Vapour is in the solve's units, where 1 is saturation at 0 °C (about 3.8 g/kg). Excess air is `mass − 1`: the share of a cell's air that arrives each pass beyond what leaves.

| Place | Vapour | Saturation | Humidity | Convergence (×10⁻⁶) | Excess air | January rain (about, mm) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Porto Velho | 3.31 | 6.20 | 0.53 | 4.2 | 1.2% | 345 |
| Santa Cruz | 2.63 | 7.15 | 0.37 | 0.05 | 0.4% | 57 |
| Chaco core (22.4° S, 60.0° W) | 2.68 | 7.87 | 0.34 | 10.5 | 4.1% | 78 |
| Asunción | 2.72 | 8.61 | 0.32 | 1.2 | 2.1% | 35 |
| Campo Grande | 2.78 | 6.54 | 0.43 | 9.3 | 7.2% | 158 |
| Córdoba | 2.94 | 5.88 | 0.50 | 10.0 | 5.2% | 82 |
| Alice Springs | 2.79 | 7.55 | 0.37 | 10.6 | 4.3% | 28 |

- **The jet's vapour arrives.** Asunción's air holds 82% of Porto Velho's vapour, and the jet's air changes little on the way (advection adds nothing to Asunción's budget: its upwind cells hold 2.70–2.74).
- **Its humidity goes to heat.** Saturation rises from 6.20 to 8.61 between Porto Velho and Asunción, because the air enters the overheated Chaco (section 13). Humidity falls from 0.53 to 0.32, and rain, which grows with the square of humidity, falls with it. Asunción's rain (0.035 a pass) is fed by recycling (0.015) and land evaporation (0.018), both small because its ground is dry.
- **Little vapour converges at Asunción.** Its convergence is 1.2 × 10⁻⁶ (#24 found 8.7 × 10⁻⁶ on an earlier model). The model's convergence peaks around it instead: in the Chaco core to the north-west, at Campo Grande to the north-east and at Córdoba to the south-west (and over central Australia). Raining out all the vapour that converging air brings to Asunción would add only about 57 mm in January.
- **Nothing in the air tells the Chaco from a desert heat low.** Asunción and Alice Springs carry the same vapour (2.72 and 2.79) at the same humidity and air temperature (30.0 and 30.4 °C before the dry-ground term). On Earth, Asunción's January air holds about twice the vapour of Alice Springs'. In July, Riyadh (2.31), the Thar at Jacobabad (2.45) and Delhi (2.48) are alike too. Only the sinking-air factor (0 at Asunción, 0.37 at Alice Springs) and the poleward jet separate them.
- **Most of the deficit is outside the summer.** The model gives Asunción 32–39 mm a month from November to February, 16 and 11 mm in March and April, and 2–7 mm from May to October; on Earth it rains all year. A summer convergence term cannot reach the dry season or the winter wind error (section 13).

**Variants tried** (level 7). All rain out `K × (mass − 1) × vapour` on land only, × (1 − sinking air)², × (1 − 0.55 × parched ground):

| Variant | Köppen group / exact | Rain factor (bias) | B land share | Asunción (mm) |
| :--- | ---: | ---: | ---: | ---: |
| Model 18 | 78% / 46% | x1.71 (x1.05) | 27 | 193 |
| K = 1 | 77% / 44% | x1.73 (x1.22) | 23 | 296 |
| K = 2 | 76% / 40% | x1.78 (x1.34) | 20 | 399 |
| K = 1, warm air only (15–25 °C), not over cold coasts | 77% / 44% | x1.70 (x1.10) | 24 | 270 |
| K = 1.5, as above, humid inflow only (0.30–0.50) | 77% / 44% | x1.71 (x1.11) | 25 | 243 |
| K = 3, as above, poleward jet only (0.2–0.45) | 78% / 44% | x1.72 (x1.08) | 26 | 296 |
| K = 3, as above with the jet, inland air only (maritime share 0.2–0.4) | 78% / 45% | x1.70 (x1.06) | 26 | 272 |
| A second full pass, with soil water, dryness and temperatures from the first | 76% / 46% | x1.75 (x1.01) | 29 | 135 |

- **Every convergence variant loses exact classes at level 7** and shrinks the dry (B) land share further from Earth's 30%.
- **At the jet's exit it does what it should** (warm-air variant, January): the Chaco core 78 → 177 mm, Campo Grande 158 → 221, Córdoba 82 → 127, Asunción only 35 → 62.
- **Better** (warm-air variant, annual): Alice Springs 94 → 202 mm (real 280), Delhi 122 → 200 (800), Chongqing 66 → 147 (1,100), Córdoba 585 → 722 (800), Kisangani 943 → 1,236 (1,700), Mumbai 1,349 → 1,731 (2,200).
- **Worse:** Luanda 1,846 → 2,706 mm (real 400), Brisbane 2,262 → 3,054 (1,100), Mogadishu 2,013 → 2,577 (430), Karachi 700 → 822 (200), Niamey 551 → 661 (550), Riyadh 97 → 122 (100). Kabul, Yaoundé and Atlanta lose their exact class.
- **Without the warmth and cold-coast gates,** air that slows at coasts and over rough ground "converges" too, without rising deep: Lima 565 → 1,488 mm (real 10), Phoenix 442 → 921 (200).
- **At 8/8** (model 18: 76% / 40%, x1.74, B 25, Asunción 304 mm): the warm-air variant scores 77% / 41% but rain bias x1.06 → x1.13, B 21, and Córdoba 909 → 1,723 mm (real 800); the jet-and-inland variant gives 76% / 40%, x1.72, B 24, and Asunción only 324 mm.
- **The second full pass** makes Asunción drier, not wetter, and doubles the climate step (22 → 44 s at level 7). The Chaco's dryness is the full solve's own balance, not left over from the rough pass.

**Conclusion.** In a single-layer solve, the Chaco low and a desert heat low have the same vapour, temperature and convergence, so rain from convergence cannot be added to one without the other. What keeps the Chaco dry is low humidity along the whole jet as it enters the hot interior, dry soil all year, and the southerly winter wind, not the deleted convergence. #24's two-layer option (a moist boundary layer under the free air, with deep convection only where the boundary layer's moist static energy beats the free air's) is the way to tell them apart. Within the current solve, the next lever is the winter northerly flow (section 13).

## 15. Asunción's Winter Wind (`master-3sczxa`, climate model 19)

**Diagnosis** (section 13: from May to August Asunción's wind blows from the south). A debug build printed each term of the wind solve at Asunción in July (level 7):
- The belt wind is a west-north-westerly (2.65 m/s east, 0.53 m/s south) coming off the Andes. The thermal wind adds 0.6 m/s northward.
- Section 8's turn runs wind that comes down from a high range along the range, toward lower pressure. Asunción lies in the middle of the model's winter high over the continent. Its July air in the wind solve is 9.5 °C below the zonal mean, so the pressure there is about 4 hPa above it and nearly level.
- Along the range, pressure falls northward by only about 0.15 hPa per 1,000 km. That was still more than a tenth of the (tiny) total gradient, so it counted, and the wind turned north: a southerly of 2.1 m/s, carrying Argentine air.
- With so weak a push, the turn should follow the belt wind's north–south direction, as section 8 intended for flat pressure. At Asunción in winter that direction is poleward: a northerly.

**Change (`core/src/stages/wind.rs`).** The pressure along a range now steers the turn only if it would drive at least 0.5 m/s of flow in the solver's own friction–Coriolis balance (`BARRIER_PUSH_MS`), besides being a tenth of the gradient as before. A weaker push counts as flat.
- **The speed form** sets the bar at about 0.15 hPa per 1,000 km near the equator, where even weak gradients drive the flow, and about 0.4 hPa at 25°. At level 7 it reverses the turn on about 2,100 strongly turned land cells and months, most in the Amazon, India and around Asunción. Even so, only Asunción and Houston change by 0.3 °C or more.
- **A fixed gradient bar** of 0.7 hPa per 1,000 km reversed the turn on 5,200 such cells and months.
- **0.75 and 1.0 m/s** also turn August northerly and help São Paulo's July (−4.1 → −2.8 °C at 1.0 m/s), but cost exact classes: Yaoundé (Aw → Am, on a 2% rain change), and São Paulo turns Cwa at 1.0 m/s.
- **Turning every westerly that comes off a range poleward** (a lee-trough rule) made Houston's January 7.9 °C too warm (Aw).

**Results** (133 stations; the clean build reproduces the tuned run exactly):

| World / climate level | Model 18: Jan / Jul MAE, rain factor (bias), zonal rain, Köppen | Model 19 |
| :--- | ---: | ---: |
| 7 / 7 (default) | 3.05 / 3.06 °C, x1.71 (x1.05), x1.41, 78% / 46% | 3.06 / 3.05 °C, x1.71 (x1.05), x1.40, 78% / 46% |
| 7 / 6 | 3.05 / 3.04 °C, x1.71 (x1.06), x1.40, 75% / 40% | 3.06 / 3.03 °C, x1.71 (x1.06), x1.40, 75% / **41%** |
| 8 / 7 | 2.98 / 3.04 °C, x1.73 (x1.04), x1.40, 77% / 41% | 2.98 / 3.03 °C, x1.73 (x1.03), x1.40, 77% / **42%** |
| 8 / 8 | 3.02 / 3.10 °C, x1.74 (x1.06), x1.42, 76% / 40% | 3.02 / 3.09 °C, x1.74 (x1.05), x1.42, 76% / 40% |

| Asunción, level 7 | May | June | July | August |
| :--- | ---: | ---: | ---: | ---: |
| Northward wind, model 18 (m/s) | +1.9 | +1.4 | +2.1 | +1.4 |
| Northward wind, model 19 (m/s) | +2.0 | **−1.1** | **−2.1** | +1.5 |
| Temperature, model 18 / 19 (°C; real ≈ 18 in July) | 17.2 / 17.3 | 12.1 / 13.2 | 11.0 / 12.5 | 13.7 / 14.5 |

- **Asunción's July error** shrinks at every level: −7.0 → −5.5 °C (7/7), −6.7 → −5.4 (7/6), −6.5 → −5.5 (8/7), −6.7 → −5.2 (8/8). Its rain rises a little: 193 → 204 mm at level 7 (July 4 → 12 mm).
- **Mexico City** becomes Cwb (right) at 7/6 and 8/7.
- **Other changes of 0.3 °C or more:** Houston's January +1.4 → +1.9 °C (+1.5 → +2.2 at 8/8). At 8/8 also Riyadh's July −11.1 → −11.8 and São Paulo's July −4.2 → −3.6.
- **Land shares** are unchanged at all four levels. **Generated worlds** (seeds 1–3) move by at most 1 point (seed 2: A 21 → 20).

**Still wrong.**
- **The northerly brings cold air too.** The model's southern subtropics are too cold in winter across the board (July errors at level 7: Brasília −6.4 °C, Johannesburg −6.2, Windhoek −6.0, Asunción −5.5, Buenos Aires −5.2, Darwin −5.1, São Paulo −4.0). At Asunción, the July local balance is the band's 23.6 °C, a continental anomaly of −7.5 (the all-land July anomaly of −8.4 at 25° S, at continentality 0.84), dry ground −2.9 (dryness 0.8), the sea-current offset −0.7 and a slight cold dome (−0.2). That gives 12.4 °C before the wind carries it. The continental anomaly is the winter side of section 13's southern swing.
- **May and August stay southerly.** In August the push along the range is above the bar (it turns at 0.75 m/s). That push comes from the model's cold winter high, so it should weaken once the cold is fixed.
- **Asunción's rain** is still about a seventh of its real total (204 mm).

**Next.** Asunción's winter now needs the southern subtropics' winter cold fixed. That is the temperature model's southern swing (section 13), not the wind.

//! Longitude-dependent surface winds for the climate step.
//!
//! The three-cell belts (climate::belt_wind, around the convergence line of
//! each longitude sector) are the base flow. On top:
//!
//! * Thermal pressure: a surface-pressure anomaly p′ = −α·(T − zonal mean T),
//!   so cold continents in winter become highs and hot ones in summer lows.
//!   Over land a cold anomaly counts half (COLD_HIGH): winter highs are shallow.
//!   T is the sea-level temperature, with the land anomaly amplified by height:
//!   an elevated surface heats or cools the air above it more than the free
//!   atmosphere at that height, which makes plateaus heat lows in summer.
//!   Raw surface pressure (P ~ −h) is deliberately *not* used: its slope-induced
//!   gradients are ~100× larger than real ones and would blow down every slope.
//!   Subtropical oceanic anticyclones sit near the Hadley edge (stronger in the
//!   summer hemisphere), steering moist poleward flow onto eastern coasts and
//!   dry equatorward flow onto western coasts.
//!   The anomaly is smoothed to synoptic scale (~1,000 km).
//! * Friction–Coriolis balance: r·v + f·k̂×v = G with G = −∇p′/ρ, solved in
//!   closed form. Near the equator (f → 0) air flows down the gradient into
//!   lows (monsoon inflow); at mid-latitudes it runs along the isobars.
//! * Mountain blocking: part of any upslope component is turned along the
//!   contours, so air flows around ranges and is channelled through gaps.
//!   Both the blocked surface wind and the pre-blocking synoptic wind are
//!   returned (the latter drives large-scale convergence without hill-slope noise).
//! * High ranges upwind (tropics and subtropics): shallow low-level air cannot
//!   have come down from a range much higher than the ground it reaches, so
//!   where the wind would blow away from such a range (within BARRIER_REACH_KM,
//!   fading with distance) it turns to run along it, toward lower pressure:
//!   the low-level jet east of the Andes instead of a rain shadow at their foot.
//!   Where the pressure along the range is too flat to steer it (as at the
//!   centre of a broad high), it follows the belt wind's north–south direction.
//!   This turn is part of the synoptic wind.
//!
//! Winds are in m/s internally; the moisture model uses them divided by W_REF.

use crate::grid::{Grid, GridTransfer};
use crate::params::WorldParams;
use crate::vec3::Vec3;
use rayon::prelude::*;

/// m/s represented by one unit of the zonal belt wind.
pub const W_REF: f64 = 8.0;
/// hPa of surface-pressure anomaly per °C of temperature anomaly.
const ALPHA_HPA_PER_C: f64 = 1.0;
/// Boundary-layer friction (1/s), about a one-day spin-down.
const FRICTION: f64 = 2.5e-5;
const RHO_AIR: f64 = 1.2;
const MAX_THERMAL_MS: f64 = 13.0;
/// Pressure effect of a cold anomaly relative to a warm one.
const COLD_HIGH: f64 = 0.5;
/// Spacing (km) of the grid the thermal pressure is smoothed on.
const SYNOPTIC_KM: f64 = 480.0;
/// High ranges upwind: the terrain is smoothed over about BARRIER_SMOOTH_KM
/// (broad ranges, not single peaks), looked for up to BARRIER_REACH_KM
/// upwind in BARRIER_STEP_KM steps in BARRIER_DIRS directions; a range turns
/// the wind fully once it stands BARRIER_RISE_M.1 above the ground (none
/// below BARRIER_RISE_M.0), less the farther it is (e-folding BARRIER_FADE_KM).
const BARRIER_SMOOTH_KM: f64 = 250.0;
const BARRIER_REACH_KM: f64 = 2500.0;
const BARRIER_STEP_KM: f64 = 150.0;
const BARRIER_DIRS: usize = 16;
const BARRIER_RISE_M: (f64, f64) = (800.0, 2000.0);
const BARRIER_FADE_KM: f64 = 3000.0;
/// Latitudes (°) over which the turn fades out: deep low-level flow in the
/// tropics and subtropics, mid-latitude storms cross ranges.
const BARRIER_LAT: (f64, f64) = (25.0, 35.0);
/// Cosine between the wind and the way away from the range above which the
/// wind counts fully as coming down from it.
const BARRIER_AWAY: f64 = 0.7;
/// A pressure difference along a range that would drive less than this flow
/// (m/s, in the friction–Coriolis balance) is too weak to choose the way a
/// turned wind runs along the range.
const BARRIER_PUSH_MS: f64 = 0.5;

fn smooth01(x: f64) -> f64 {
    let x = x.clamp(0.0, 1.0);
    x * x * (3.0 - 2.0 * x)
}

/// How strongly a high range keeps low-level air from coming from each of
/// BARRIER_DIRS compass directions (0 = open … 1 = walled off), per cell.
pub struct Barriers {
    b: Vec<f32>,
}

impl Barriers {
    /// For a wind blowing along unit vector `d` at cell `i`: how strongly the
    /// nearest high range keeps it from having come that way (0 … 1), and the
    /// direction from the cell toward that range. Counts only as far as the
    /// wind blows away from the range (a wind running along a range, as on
    /// the coast below the Andes, is not coming down from it).
    fn behind(&self, g: &Grid, i: usize, d: Vec3) -> (f64, Vec3) {
        let row = &self.b[i * BARRIER_DIRS..(i + 1) * BARRIER_DIRS];
        if row.iter().all(|&x| x <= 0.0) {
            return (0.0, Vec3::ZERO);
        }
        let (e, n) = g.pos[i].east_north();
        // The ranges' mean direction, weighted by how strongly each holds.
        let sum = row.iter().enumerate().fold(Vec3::ZERO, |acc, (k, &b)| {
            let az = std::f64::consts::TAU * k as f64 / BARRIER_DIRS as f64;
            acc + (e * az.cos() + n * az.sin()) * b as f64
        });
        if sum.len() < 1e-6 {
            return (0.0, Vec3::ZERO);
        }
        let range = sum.normalized();
        let away = (-d.dot(range)).max(0.0);
        // Upwind strength, interpolated between compass directions.
        let from = d * -1.0;
        let a = from.dot(n).atan2(from.dot(e)).rem_euclid(std::f64::consts::TAU);
        let f = a / std::f64::consts::TAU * BARRIER_DIRS as f64;
        let k0 = (f.floor() as usize) % BARRIER_DIRS;
        let t = f - f.floor();
        let up = row[k0] as f64 * (1.0 - t) + row[(k0 + 1) % BARRIER_DIRS] as f64 * t;
        (up * smooth01(away / BARRIER_AWAY), range)
    }

    /// For a wind blowing along unit vector `d` at cell `i`: how strongly a high
    /// range ahead of it blocks low-level flow blowing toward the range, and the
    /// weighted direction toward the ranges.
    fn ahead(&self, g: &Grid, i: usize, d: Vec3) -> (f64, Vec3) {
        let row = &self.b[i * BARRIER_DIRS..(i + 1) * BARRIER_DIRS];
        if row.iter().all(|&x| x <= 0.0) {
            return (0.0, Vec3::ZERO);
        }
        let (e, n) = g.pos[i].east_north();
        let sum = row.iter().enumerate().fold(Vec3::ZERO, |acc, (k, &b)| {
            let az = std::f64::consts::TAU * k as f64 / BARRIER_DIRS as f64;
            acc + (e * az.cos() + n * az.sin()) * b as f64
        });
        if sum.len() < 1e-6 {
            return (0.0, Vec3::ZERO);
        }
        let range = sum.normalized();
        let toward = d.dot(range).max(0.0);
        let a = d.dot(n).atan2(d.dot(e)).rem_euclid(std::f64::consts::TAU);
        let f = a / std::f64::consts::TAU * BARRIER_DIRS as f64;
        let k0 = (f.floor() as usize) % BARRIER_DIRS;
        let t = f - f.floor();
        let dn = row[k0] as f64 * (1.0 - t) + row[(k0 + 1) % BARRIER_DIRS] as f64 * t;
        (dn * smooth01(toward / BARRIER_AWAY), range)
    }
}

/// The ranges around every cell of the climate grid (independent of the
/// month, so computed once per climate solve). `h` is the cell height (m).
pub fn barriers(p: &WorldParams, g: &Grid, h: &[f64]) -> Barriers {
    let n = g.len();
    let r_km = p.planet.radius_km;
    let spacing_km = g.spacing * r_km;
    // Broad terrain: repeated neighbour averaging spreads over about
    // spacing·√passes.
    let passes = (BARRIER_SMOOTH_KM / spacing_km).powi(2).ceil().clamp(1.0, 400.0) as usize;
    let mut hs = h.to_vec();
    for _ in 0..passes {
        hs = (0..n)
            .into_par_iter()
            .map(|i| {
                let nb = g.neighbors(i);
                0.5 * hs[i] + 0.5 * nb.iter().map(|&j| hs[j as usize]).sum::<f64>() / nb.len() as f64
            })
            .collect();
    }
    let steps = (BARRIER_REACH_KM / BARRIER_STEP_KM).ceil() as usize;
    let b: Vec<f32> = (0..n)
        .into_par_iter()
        .flat_map_iter(|i| {
            let mut row = [0.0f32; BARRIER_DIRS];
            if g.lat[i].to_degrees().abs() < BARRIER_LAT.1 {
                let (e, nn) = g.pos[i].east_north();
                // (Against the broad height here too: a wind running along a
                // range, at its foot or on the coast below it, does not come
                // down from it.)
                let here = h[i].max(hs[i]).max(0.0);
                for (k, out) in row.iter_mut().enumerate() {
                    let az = std::f64::consts::TAU * k as f64 / BARRIER_DIRS as f64;
                    let dir = e * az.cos() + nn * az.sin();
                    let mut hint = i;
                    let mut best: f64 = 0.0;
                    for s in 1..=steps {
                        let km = BARRIER_STEP_KM * s as f64;
                        let fade = (-km / BARRIER_FADE_KM).exp();
                        if fade <= best {
                            break;
                        }
                        let q = (g.pos[i] + dir * (km / r_km).tan()).normalized();
                        let j = g.nearest(q, Some(hint));
                        hint = j;
                        let rise = h[j].max(hs[j]).max(0.0) - here;
                        best = best.max(smooth01((rise - BARRIER_RISE_M.0) / (BARRIER_RISE_M.1 - BARRIER_RISE_M.0)) * fade);
                    }
                    *out = best as f32;
                }
            }
            row.into_iter()
        })
        .collect();
    Barriers { b }
}

/// Least-squares gradients in each cell's local east/north frame.
pub struct Gradient {
    east: Vec<Vec3>,
    north: Vec<Vec3>,
    /// Per neighbour: (dx, dy) in metres, aligned with the grid's neighbour list.
    offsets: Vec<Vec<(f64, f64)>>,
    /// Inverse of the 2×2 normal matrix, per cell.
    inv: Vec<[f64; 4]>,
}

type GradientRow = (Vec3, Vec3, Vec<(f64, f64)>, [f64; 4]);

impl Gradient {
    pub fn new(g: &Grid, radius_m: f64) -> Gradient {
        let n = g.len();
        let rows: Vec<GradientRow> = (0..n)
            .into_par_iter()
            .map(|i| {
                let p = g.pos[i];
                let (e, nn) = p.east_north();
                let offs: Vec<(f64, f64)> = g
                    .neighbors(i)
                    .iter()
                    .map(|&j| {
                        let d = (g.pos[j as usize] - p).tangent_at(p);
                        (d.dot(e) * radius_m, d.dot(nn) * radius_m)
                    })
                    .collect();
                let (mut a, mut b, mut c) = (0.0, 0.0, 0.0);
                for &(dx, dy) in &offs {
                    a += dx * dx;
                    b += dx * dy;
                    c += dy * dy;
                }
                let det = a * c - b * b;
                let inv = if det.abs() > 0.0 { [c / det, -b / det, -b / det, a / det] } else { [0.0; 4] };
                (e, nn, offs, inv)
            })
            .collect();
        let mut east = Vec::with_capacity(n);
        let mut north = Vec::with_capacity(n);
        let mut offsets = Vec::with_capacity(n);
        let mut inv = Vec::with_capacity(n);
        for (e, nn, o, m) in rows {
            east.push(e);
            north.push(nn);
            offsets.push(o);
            inv.push(m);
        }
        Gradient { east, north, offsets, inv }
    }

    /// (∂/∂east, ∂/∂north) of a scalar at cell i, per metre.
    pub fn at(&self, g: &Grid, i: usize, v: impl Fn(usize) -> f64) -> (f64, f64) {
        let vi = v(i);
        let (mut sx, mut sy) = (0.0, 0.0);
        for (k, &j) in g.neighbors(i).iter().enumerate() {
            let (dx, dy) = self.offsets[i][k];
            let dv = v(j as usize) - vi;
            sx += dx * dv;
            sy += dy * dv;
        }
        let m = &self.inv[i];
        (m[0] * sx + m[1] * sy, m[2] * sx + m[3] * sy)
    }

    pub fn basis(&self, i: usize) -> (Vec3, Vec3) {
        (self.east[i], self.north[i])
    }

    /// Horizontal divergence (1/s) of a tangent vector field (m/s).
    pub fn divergence(&self, g: &Grid, i: usize, w: &[Vec3]) -> f64 {
        let (e, n) = (self.east[i], self.north[i]);
        let (dudx, _) = self.at(g, i, |j| w[j].dot(e));
        let (_, dvdy) = self.at(g, i, |j| w[j].dot(n));
        dudx + dvdy
    }
}

/// Monthly winds (m/s, tangent 3-D vectors) on the climate grid: returns
/// `(surface, synoptic)` where `synoptic` is the wind before local mountain
/// blocking (used for large-scale convergence without hill-slope noise).
#[allow(clippy::too_many_arguments)]
pub fn dynamic_winds(
    p: &WorldParams,
    g: &Grid,
    grad: &Gradient,
    base: &[Vec<Vec3>],
    t_sl: &[Vec<f32>],
    h: &[f64],
    water_frac: &[f64],
    barriers: &Barriers,
) -> (Vec<Vec<Vec3>>, Vec<Vec<Vec3>>) {
    let cp = &p.climate;
    let n = g.len();
    let omega = std::f64::consts::TAU / (p.planet.day_length_h.max(0.5) * 3600.0);
    let belts = super::climate::wind_belts(p);

    // Synoptic smoothing on a coarse sub-grid of the same hierarchy, about
    // SYNOPTIC_KM between cells whatever the climate level.
    let spacing_km = g.spacing * p.planet.radius_km;
    let down = (SYNOPTIC_KM / spacing_km).log2().round().max(0.0) as u32;
    let smooth_level = g.level.saturating_sub(down).clamp(2.min(g.level), g.level);
    let sg = Grid::new(smooth_level);
    let xfer = GridTransfer::new(g, &sg);
    let sgrad = Gradient::new(&sg, p.planet.radius_km * 1000.0);

    // Terrain slope for blocking (uphill unit vector and steepness in m/km).
    let slope: Vec<(Vec3, f64)> = (0..n)
        .map(|i| {
            let (gx, gy) = grad.at(g, i, |j| h[j]);
            let (e, nn) = grad.basis(i);
            let s = (gx * gx + gy * gy).sqrt();
            let dir = if s > 0.0 { (e * gx + nn * gy) * (1.0 / s) } else { Vec3::ZERO };
            (dir, s * 1000.0)
        })
        .collect();

    // The turn along high ranges scales with mountain blocking (full at the
    // default 0.7 and above).
    let turn = (cp.mountain_blocking / 0.7).clamp(0.0, 1.0);

    // Zonal-mean helper (area-weighted, 60 bands in sin(lat)).
    const ZB: usize = 60;
    let band = |lat: f64| (((lat.sin() + 1.0) / 2.0 * ZB as f64) as usize).min(ZB - 1);

    let pairs: Vec<(Vec<Vec3>, Vec<Vec3>)> = (0..12)
        .into_par_iter()
        .map(|m| {
            let t = &t_sl[m];
            let cz = super::climate::itcz_lat(p, m);
            let mut zs = [0.0f64; ZB];
            let mut zw = [0.0f64; ZB];
            for i in 0..n {
                let b = band(g.lat[i]);
                zs[b] += t[i] as f64 * g.area[i];
                zw[b] += g.area[i];
            }
            let zmean: Vec<f64> = (0..ZB).map(|b| if zw[b] > 0.0 { zs[b] / zw[b] } else { 0.0 }).collect();
            // Thermal pressure anomaly plus subtropical oceanic anticyclones:
            // Hadley subsidence concentrates over the subtropical oceans
            // (strongest in the summer hemisphere), spinning clockwise (NH) /
            // counterclockwise (SH) to bring moist poleward flow onto eastern
            // coasts and dry equatorward flow onto western coasts.
            let pres: Vec<f32> = (0..n)
                .map(|i| {
                    let a = t[i] as f64 - zmean[band(g.lat[i])];
                    let lift = 1.0 + 0.35 * (h[i] / 1000.0) * (1.0 - water_frac[i]);
                    // Cold continental highs are shallow; cool summer oceans are not damped.
                    let cold = if a < 0.0 { 1.0 - (1.0 - COLD_HIGH) * (1.0 - water_frac[i]) } else { 1.0 };
                    let lat_deg = g.lat[i].to_degrees();
                    let hemi_summer = (lat_deg.signum() * cz / 8.0).clamp(-1.0, 1.0);
                    let high_lat = (belts.hadley + 0.5 * cz * lat_deg.signum()).clamp(15.0, 45.0);
                    let dlat = (lat_deg.abs() - high_lat) / 10.0;
                    let oc_high = 4.5 * water_frac[i] * (-dlat * dlat).exp() * (0.65 + 0.55 * hemi_summer);
                    (-ALPHA_HPA_PER_C * a * lift * cold + oc_high) as f32
                })
                .collect();
            // Smooth to synoptic scale.
            let mut ps = xfer.down(g, sg.len(), &pres);
            for _ in 0..3 {
                ps = (0..sg.len())
                    .map(|i| {
                        let nb = sg.neighbors(i);
                        let s: f32 = nb.iter().map(|&j| ps[j as usize]).sum();
                        0.5 * ps[i] + 0.5 * s / nb.len() as f32
                    })
                    .collect();
            }
            // Pressure-gradient acceleration G = −∇p/ρ (hPa → Pa), computed on the
            // smoothing grid and interpolated as a vector: interpolating p and
            // differentiating afterwards would make G piecewise constant (faceted winds).
            let (mut gx3, mut gy3, mut gz3) = (vec![0.0f32; sg.len()], vec![0.0f32; sg.len()], vec![0.0f32; sg.len()]);
            for i in 0..sg.len() {
                let (px, py) = sgrad.at(&sg, i, |j| ps[j] as f64);
                let (e, nn) = sgrad.basis(i);
                let gv = (e * px + nn * py) * (-100.0 / RHO_AIR);
                gx3[i] = gv.x as f32;
                gy3[i] = gv.y as f32;
                gz3[i] = gv.z as f32;
            }
            let (gx3, gy3, gz3) = (xfer.up(&gx3), xfer.up(&gy3), xfer.up(&gz3));

            let mut surf = Vec::with_capacity(n);
            let mut syn = Vec::with_capacity(n);
            for i in 0..n {
                let (e, nn) = grad.basis(i);
                let gv = Vec3::new(gx3[i] as f64, gy3[i] as f64, gz3[i] as f64);
                let (gx, gy) = (gv.dot(e), gv.dot(nn));
                let f = 2.0 * omega * g.lat[i].sin();
                let den = FRICTION * FRICTION + f * f;
                let mut ve = (FRICTION * gx + f * gy) / den;
                let mut vn = (FRICTION * gy - f * gx) / den;
                let sp = (ve * ve + vn * vn).sqrt();
                if sp > MAX_THERMAL_MS {
                    ve *= MAX_THERMAL_MS / sp;
                    vn *= MAX_THERMAL_MS / sp;
                }
                let mut w_syn = base[m][i] * W_REF + (e * ve + nn * vn) * cp.thermal_wind;
                // Air that would come down from a high range runs along it
                // instead, toward lower pressure (or, with no pressure
                // gradient along the range, the way the belt wind leads).
                let sp = w_syn.len();
                if turn > 0.0 && sp > 0.1 {
                    let d = w_syn * (1.0 / sp);
                    let abs_lat = g.lat[i].to_degrees().abs();
                    let lat_w = 1.0 - smooth01((abs_lat - BARRIER_LAT.0) / (BARRIER_LAT.1 - BARRIER_LAT.0));
                    let (b_beh, range_beh) = barriers.behind(g, i, d);
                    // Easterly trade winds approaching a high western meridional wall
                    // cannot climb it and deflect poleward as a low-level jet (outside
                    // the equatorial band where Coriolis is negligible, over a shorter
                    // upwind blocking reach than downwind blocking).
                    let (b_ah, range_ah) = barriers.ahead(g, i, d);
                    let cor = smooth01((abs_lat - 5.0) / 10.0);
                    let u_west = (-d.dot(e)).max(0.0);
                    let wall_w = (-range_ah.dot(e)).max(0.0);
                    let b_trade = 0.8 * cor * b_ah.powf(1.5) * smooth01(u_west / 0.45) * smooth01(wall_w / 0.45);
                    let (b_raw, range, is_trade) = if b_trade > b_beh { (b_trade, range_ah, true) } else { (b_beh, range_beh, false) };
                    let b = (turn * lat_w * b_raw).min(1.0);
                    if b > 0.0 {
                        let mut along = g.pos[i].cross(range).normalized();
                        let flip = if is_trade {
                            (along.dot(nn) * g.lat[i].signum()) < 0.0
                        } else {
                            // (Flat: a small share of the gradient, or too weak
                            // to drive a flow of its own, as at the centre of
                            // the broad winter high over a continent.)
                            let ga = gv.dot(along);
                            let flat = (0.1 * gv.len()).max(BARRIER_PUSH_MS * den.sqrt());
                            if ga.abs() > flat { ga < 0.0 } else { base[m][i].dot(nn) * along.dot(nn) < 0.0 }
                        };
                        if flip {
                            along = along * -1.0;
                        }
                        w_syn = w_syn * (1.0 - b) + along * (sp * b);
                    }
                }
                syn.push(w_syn);

                // Mountain blocking: turn part of the upslope component along the contours.
                let mut w = w_syn;
                let (up, s_km) = slope[i];
                let wn = w.dot(up);
                if wn > 0.0 && cp.mountain_blocking > 0.0 {
                    let b = cp.mountain_blocking.clamp(0.0, 1.0) * (1.0 - (-s_km / 12.0).exp());
                    let along = w - up * wn;
                    let al = along.len();
                    let dir = if al > 1e-9 { along * (1.0 / al) } else { g.pos[i].cross(up).normalized() };
                    w = along + up * (wn * (1.0 - b)) + dir * (wn * b);
                }
                surf.push(w);
            }
            (surf, syn)
        })
        .collect();
    pairs.into_iter().unzip()
}

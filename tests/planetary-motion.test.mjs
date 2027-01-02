import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  OBLIQUITY_EARTH_DEG,
  SIDEREAL_SOLAR_DIFF_MIN,
  DAILY_ORBIT_ADVANCE_DEG,
  PRECESSION_PERIOD_YR,
  YEAR_PRECESSION_DIFF_MIN,
  AXIAL_TILT_PRESETS,
  solveAxialSeasons,
  solveEquationOfTime,
  computeAnalemmaPoints,
  solveSolarVsSidereal,
  solveAxialPrecession,
  formatDayOfYearTh,
  formatHoursMinutesTh,
  applyTurntableDrag,
  SIDEREAL_DAY_FRAC,
  solveSolarSiderealAlignment,
  computePrecessionConeGeometry
} from '../js/core/physics-axial-time.js';
import {
  SOLAR_SYSTEM_PLANETS,
  SOLAR_HZ_BOUNDS,
  solvePlanetaryConfiguration,
  getConfigSnapOffsetDeg,
  getSunlitLimbSide,
  advancePlanetaryConfigContinuous,
  computeSolarTrueScaleGeometry,
  computeSchematicBodyRadii
} from '../js/core/physics-configurations.js';
import { computeMiniChartSeries } from '../js/render/mini-chart.js';
import {
  solveSynodicPeriod,
  computeRetrogradeTrack,
  solveSynodicAtDay
} from '../js/core/physics-synodic-retrograde.js';
import {
  V_EARTH_KMS,
  solveKeplerEquation,
  solveOrbitState,
  computeEqualAreaSectors,
  solveHohmannTransfer
} from '../js/core/physics-kepler.js';
import {
  QUICK_SCENARIOS,
  GLOSSARY_TERMS,
  computeDynamicMechanismSummary
} from '../js/core/scenarios.js';
import {
  DEFAULT_STATE,
  createInitialState,
  LAB_MISSIONS,
  canUnlockMissionSolve,
  evaluateMission
} from '../js/core/missions.js';
import { texToHtml } from '../share/math-core.js';
import { ZODIAC_CONSTELLATIONS } from '../share/ecliptic-sky-mini.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LAB_ROOT = path.resolve(__dirname, '..');

// --- Mode 1: Axial Tilt, Seasons, Time & Precession ---
test('1A: Vernal equinox yields 12h day/night globally (0° declination)', () => {
  for (const lat of [-60, -15, 0, 15, 45, 70]) {
    const s = solveAxialSeasons({ dayOfYear: 79, latDeg: lat, tiltDeg: OBLIQUITY_EARTH_DEG });
    assert.ok(Math.abs(s.declinationDeg) < 0.01);
    assert.ok(Math.abs(s.dayHours - 12) < 0.02);
    assert.ok(Math.abs(s.nightHours - 12) < 0.02);
  }
});

test('1A: June solstice at 15°N gives >12.75h daylight & δ ≈ +23.44°', () => {
  const s = solveAxialSeasons({ dayOfYear: 172, latDeg: 15, tiltDeg: OBLIQUITY_EARTH_DEG });
  assert.ok(s.declinationDeg > 23.3 && s.declinationDeg <= 23.45);
  assert.ok(s.dayHours >= 12.75 && s.dayHours <= 13.2);
  assert.ok(Math.abs(s.dayHours + s.nightHours - 24) < 1e-9);
});

test('1A: December solstice at 15°N is shorter than 12h and matches inverse of June', () => {
  const jun = solveAxialSeasons({ dayOfYear: 172, latDeg: 15, tiltDeg: 23.44 });
  const dec = solveAxialSeasons({ dayOfYear: 355, latDeg: 15, tiltDeg: 23.44 });
  assert.ok(dec.declinationDeg < -23.3);
  assert.ok(dec.dayHours < 11.4);
  assert.ok(Math.abs(jun.dayHours + dec.dayHours - 24) < 0.25);
});

test('1A: Polar day/night clamping handles ±90° without NaN', () => {
  const np = solveAxialSeasons({ dayOfYear: 172, latDeg: 90, tiltDeg: 23.44 });
  const sp = solveAxialSeasons({ dayOfYear: 172, latDeg: -90, tiltDeg: 23.44 });
  assert.equal(np.dayHours, 24);
  assert.equal(np.polarState, 'midnight-sun');
  assert.equal(sp.dayHours, 0);
  assert.equal(sp.polarState, 'polar-night');
});

test('1A: Equator always receives ~12h daylight regardless of season', () => {
  for (const d of [1, 79, 172, 266, 355]) {
    const s = solveAxialSeasons({ dayOfYear: d, latDeg: 0, tiltDeg: 23.44 });
    assert.ok(Math.abs(s.dayHours - 12) < 1e-6);
  }
});

test('1A: Axial tilt presets cover Mercury..Venus (0°..180°) with retrograde spin > 90°', () => {
  assert.equal(AXIAL_TILT_PRESETS.length, 5);
  const venus = solveAxialSeasons({ dayOfYear: 172, latDeg: 20, tiltDeg: 177.36 });
  assert.equal(venus.isRetrogradeSpin, true);
  const mercury = solveAxialSeasons({ dayOfYear: 172, latDeg: 45, tiltDeg: 0.03 });
  assert.ok(Math.abs(mercury.dayHours - 12) < 0.02);
  const uranus = solveAxialSeasons({ dayOfYear: 172, latDeg: 40, tiltDeg: 97.77 });
  assert.equal(uranus.polarState, 'midnight-sun');
});

test('1A: formatHoursMinutesTh formats cleanly without 60 minutes overflow', () => {
  assert.equal(formatHoursMinutesTh(12), '12 ชม. 00 นาที');
  assert.equal(formatHoursMinutesTh(12.999), '13 ชม. 00 นาที');
  assert.equal(formatHoursMinutesTh(24), '24 ชม. 00 นาที');
});

test('1B: Solar vs Sidereal day difference ~3m 56s and orbital advance ~0.9856°/day', () => {
  assert.ok(Math.abs(SIDEREAL_SOLAR_DIFF_MIN - 3.9318) < 0.01);
  assert.ok(Math.abs(DAILY_ORBIT_ADVANCE_DEG - 0.9856) < 0.005);
  const sid = solveSolarVsSidereal({ dayFraction: 0.9973 });
  assert.equal(sid.siderealComplete, true);
  assert.equal(sid.solarComplete, false);
  const sol = solveSolarVsSidereal({ dayFraction: 1.0 });
  assert.equal(sol.solarComplete, true);
});

test('1B: Equation of Time peaks near -14 min (Feb) and +16 min (Nov) & forms Analemma', () => {
  const feb = solveEquationOfTime(43);
  const nov = solveEquationOfTime(307);
  assert.ok(feb.eotMin < -11 && feb.eotMin > -18, `Expected Feb EoT ~-14m, got ${feb.eotMin}`);
  assert.ok(nov.eotMin > 12 && nov.eotMin < 19, `Expected Nov EoT ~+16m, got ${nov.eotMin}`);
  const pts = computeAnalemmaPoints({ steps: 73 });
  assert.equal(pts.length, 73);
});

test('1B: Axial precession sweeps Polaris -> Vega (+12,000 yr) -> Thuban (-4,800 yr)', () => {
  assert.equal(PRECESSION_PERIOD_YR, 25772);
  assert.ok(Math.abs(YEAR_PRECESSION_DIFF_MIN - 20.4) < 0.2);
  assert.equal(solveAxialPrecession({ yearsOffset: 0 }).nearestPoleStar.id, 'polaris');
  assert.equal(solveAxialPrecession({ yearsOffset: 12000 }).nearestPoleStar.id, 'vega');
  assert.equal(solveAxialPrecession({ yearsOffset: -4800 }).nearestPoleStar.id, 'thuban');
  assert.equal(solveAxialPrecession({ yearsOffset: 25772 }).nearestPoleStar.id, 'polaris');
});

// --- Mode 2: Planetary Configurations, Elongation & HZ ---
test('2A: Venus max elongation ~46.3° and phase ~50% (dichotomy)', () => {
  const offE = getConfigSnapOffsetDeg('venus', 'greatest-east');
  const vE = solvePlanetaryConfiguration({ planetId: 'venus', earthLonDeg: 0, phaseOffsetDeg: offE });
  assert.ok(Math.abs(vE.elongDeg - 46.33) < 0.15, `Expected Venus max elong ~46.3°, got ${vE.elongDeg}`);
  assert.ok(vE.elongSignedDeg > 44);
  assert.ok(Math.abs(vE.illuminatedFrac - 0.5) < 0.02);
  assert.equal(vE.configKey, 'greatest-east');
  assert.ok(vE.skyRoleTh.includes('ดาวประจำเมือง'));
});

test('2A: Venus morning greatest west elongation shows ดาวประกายพรึก', () => {
  const offW = getConfigSnapOffsetDeg('venus', 'greatest-west');
  const vW = solvePlanetaryConfiguration({ planetId: 'venus', earthLonDeg: 0, phaseOffsetDeg: offW });
  assert.ok(vW.elongSignedDeg < -44);
  assert.ok(vW.skyRoleTh.includes('ดาวประกายพรึก'));
});

test('2A: Mercury max elongation ~22.8°', () => {
  const off = getConfigSnapOffsetDeg('mercury', 'greatest-east');
  const m = solvePlanetaryConfiguration({ planetId: 'mercury', phaseOffsetDeg: off });
  assert.ok(Math.abs(m.elongDeg - 22.77) < 0.2);
});

test('2A: Inferior vs Superior conjunction apparent size ratio', () => {
  const inf = solvePlanetaryConfiguration({ planetId: 'venus', phaseOffsetDeg: 0 });
  const sup = solvePlanetaryConfiguration({ planetId: 'venus', phaseOffsetDeg: 180 });
  assert.ok(inf.angularDiamArcsec > sup.angularDiamArcsec * 4.5);
  assert.ok(sup.illuminatedFrac > 0.99);
  assert.ok(inf.illuminatedFrac < 0.01);
});

test('2B: Mars Opposition yields ε=180°, k=1, and inside Solar System HZ (0.95–1.67 AU)', () => {
  const opp = solvePlanetaryConfiguration({ planetId: 'mars', phaseOffsetDeg: 0 });
  assert.ok(Math.abs(opp.elongDeg - 180) < 0.01);
  assert.ok(opp.illuminatedFrac > 0.999);
  assert.equal(opp.configKey, 'opposition');
  assert.equal(opp.isInHabitableZone, true);
  assert.equal(SOLAR_HZ_BOUNDS.innerAu, 0.95);
  assert.equal(SOLAR_HZ_BOUNDS.outerAu, 1.67);
});

test('2B: Outer planets quadrature yields ε ≈ 90° and Jupiter is outside HZ', () => {
  const offQ = getConfigSnapOffsetDeg('jupiter', 'east-quadrature');
  const q = solvePlanetaryConfiguration({ planetId: 'jupiter', phaseOffsetDeg: offQ });
  assert.ok(Math.abs(q.elongDeg - 90) < 0.1);
  assert.equal(q.isInHabitableZone, false);
});

// --- Mode 3: Synodic Period & Retrograde Motion ---
test('3A: Synodic periods match textbook values (Venus ~584d, Mars ~780d, Jupiter ~399d)', () => {
  assert.ok(Math.abs(solveSynodicPeriod('venus').synodicDays - 583.9) < 1.5);
  assert.ok(Math.abs(solveSynodicPeriod('mars').synodicDays - 779.9) < 1.5);
  assert.ok(Math.abs(solveSynodicPeriod('jupiter').synodicDays - 398.9) < 1.5);
  assert.ok(Math.abs(solveSynodicPeriod('mercury').synodicDays - 115.9) < 1.0);
});

test('3B: Mars is retrograde at opposition (day 0) and prograde at ±120 days', () => {
  const opp = solveSynodicAtDay({ planetId: 'mars', day: 0 });
  assert.equal(opp.isRetrograde, true);
  assert.ok(opp.dLonDtDegPerDay < -0.2);
  const pro = solveSynodicAtDay({ planetId: 'mars', day: 120 });
  assert.equal(pro.isRetrograde, false);
  assert.ok(pro.dLonDtDegPerDay > 0);
});

test('3B: computeRetrogradeTrack finds 2 stationary points around opposition', () => {
  const tr = computeRetrogradeTrack({ planetId: 'mars', currentDay: 0, steps: 120 });
  assert.equal(tr.stationaryIndices.length, 2);
  assert.equal(ZODIAC_CONSTELLATIONS.length, 12);
});

// --- Mode 4: Kepler's Laws & Hohmann Transfer ---
test('4A: Kepler equation solver converges to < 1e-10 across eccentricities', () => {
  for (const e of [0, 0.1, 0.35, 0.65, 0.85]) {
    for (const M of [-2.4, -0.8, 0.5, 1.9, 2.9]) {
      const E = solveKeplerEquation(M, e);
      const residual = Math.abs(E - e * Math.sin(E) - M);
      assert.ok(residual < 1e-10, `Kepler residual too large at e=${e}, M=${M}: ${residual}`);
    }
  }
});

test('4A: Kepler 3rd Law P² = a³ holds for all 8 Solar System planets within 1%', () => {
  for (const p of SOLAR_SYSTEM_PLANETS) {
    const o = solveOrbitState({ aAu: p.aAu, e: p.e, meanAnomalyDeg: 0 });
    assert.ok(Math.abs(o.periodYr * o.periodYr - p.aAu * p.aAu * p.aAu) / (p.aAu ** 3) < 1e-9);
    assert.ok(Math.abs(o.periodYr - p.pYr) / p.pYr < 0.015, `${p.id}: P=${o.periodYr} vs ${p.pYr}`);
  }
});

test('4A: Equal-area sectors match analytical area within 0.2%', () => {
  const res = computeEqualAreaSectors({ aAu: 2.0, e: 0.55, sectorCount: 4, deltaFrac: 1 / 12, samplesPerSector: 32 });
  for (const sec of res.sectors) {
    const relErr = Math.abs(sec.areaAu2 - res.expectedAreaAu2) / res.expectedAreaAu2;
    assert.ok(relErr < 0.002, `Sector ${sec.index} area error ${relErr}`);
  }
});

test('4A: Vis-Viva speed peaks at perihelion and minimizes at aphelion', () => {
  const peri = solveOrbitState({ aAu: 1.5, e: 0.6, meanAnomalyDeg: 0 });
  const ap = solveOrbitState({ aAu: 1.5, e: 0.6, meanAnomalyDeg: 180 });
  assert.ok(Math.abs(peri.speedKms - peri.vPeriKms) < 1e-6);
  assert.ok(Math.abs(ap.speedKms - ap.vApKms) < 1e-6);
  assert.ok(peri.speedKms > ap.speedKms * 3.5);
  assert.equal(peri.hzStatus, 'crosses-hz');
  assert.ok(Math.abs(solveOrbitState({ aAu: 1.0, e: 0, meanAnomalyDeg: 90 }).speedKms - V_EARTH_KMS) < 1e-6);
});

test('4B: Hohmann Transfer Earth -> Mars (~259 days, Δv ~5.59 km/s, lead ~44.3°)', () => {
  const h = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: 'mars', progress: 0 });
  assert.ok(Math.abs(h.tTransDays - 258.9) < 2.0, `Expected ~259d, got ${h.tTransDays}`);
  assert.ok(Math.abs(h.dvTotalKms - 5.59) < 0.15, `Expected ~5.59 km/s, got ${h.dvTotalKms}`);
  assert.ok(Math.abs(h.leadAngleDeg - 44.3) < 1.0, `Expected ~44.3°, got ${h.leadAngleDeg}`);
  const hEnd = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: 'mars', progress: 1 });
  assert.ok(Math.abs(hEnd.scDistAu - 1.523679) < 0.002);
});

test('4B: Hohmann Transfer Earth -> Venus (~146 days, negative lead angle)', () => {
  const h = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: 'venus', progress: 0.5 });
  assert.ok(Math.abs(h.tTransDays - 146.1) < 2.0);
  assert.ok(h.leadAngleDeg < -45 && h.leadAngleDeg > -65);
  assert.equal(h.isOutward, false);
});

// --- Missions, Scenarios & Solve Lock ---
test('Missions: Strictly 0/8 completed at DEFAULT_STATE', () => {
  const init = createInitialState();
  assert.equal(LAB_MISSIONS.length, 8);
  assert.equal(DEFAULT_STATE.activeMode, 'mode1');
  for (const m of LAB_MISSIONS) {
    assert.equal(evaluateMission(m.id, init).completed, false, `Mission ${m.id} auto-passed!`);
  }
});

test('Missions: Every mission passes on its own solvePatch', () => {
  for (const m of LAB_MISSIONS) {
    const st = { ...createInitialState(), ...m.solvePatch };
    assert.equal(evaluateMission(m.id, st).completed, true, `Mission ${m.id} failed solvePatch!`);
  }
});

test('Missions: Solve button locked until attempts >= 1 or hintViewed', () => {
  assert.equal(canUnlockMissionSolve({ attempts: 0, hintViewed: false }), false);
  assert.equal(canUnlockMissionSolve({ attempts: 1, hintViewed: false }), true);
  assert.equal(canUnlockMissionSolve({ attempts: 0, hintViewed: true }), true);
});

test('Scenarios: 10 quick scenarios present and valid', () => {
  assert.equal(QUICK_SCENARIOS.length, 10);
  for (const sc of QUICK_SCENARIOS) {
    assert.ok(sc.titleTh && sc.patch && sc.patch.activeMode);
  }
});

// --- Offline LaTeX, Hygiene, Engine v3.6 & Zero Forbidden Labels ---
test('Offline LaTeX renders all mechanism summaries, glossary & HTML data-latex with zero raw leaks', () => {
  const leakRe = /\\(?:frac|sqrt|sin|cos|tan|odot|oplus|varepsilon|lambda|delta|dot|left|right|text|mathrm|quad|qquad|approx|le|ge)\b/;
  const samples = [];
  for (const g of Object.values(GLOSSARY_TERMS)) samples.push(['glossary:' + g.term, g.formulaLatex]);
  const modes = [
    { activeMode: 'mode1', mode1SubView: '1A' },
    { activeMode: 'mode1', mode1SubView: '1B', mode1bKind: 'solar-sidereal' },
    { activeMode: 'mode1', mode1SubView: '1B', mode1bKind: 'precession' },
    { activeMode: 'mode2', mode2SubView: '2A' },
    { activeMode: 'mode2', mode2SubView: '2B' },
    { activeMode: 'mode3', mode3SubView: '3A' },
    { activeMode: 'mode3', mode3SubView: '3B' },
    { activeMode: 'mode4', mode4SubView: '4A' },
    { activeMode: 'mode4', mode4SubView: '4B' }
  ];
  for (const st of modes) {
    const s = { ...createInitialState(), ...st };
    samples.push([JSON.stringify(st), computeDynamicMechanismSummary(s).formulaLatex]);
  }
  const html = fs.readFileSync(path.join(LAB_ROOT, 'index.html'), 'utf8');
  for (const m of html.matchAll(/data-latex="([^"]+)"/g)) samples.push(['html', m[1]]);
  for (const [label, tex] of samples) {
    const plain = texToHtml(tex, false).replace(/<[^>]*>/g, '');
    assert.equal(leakRe.test(plain), false, `LaTeX leak in ${label}: ${tex} -> ${plain}`);
  }
});

test('Hygiene: Zero emojis, zero CDN, zero raw sun/moon glyphs, zero forbidden curriculum labels', () => {
  const emojiRe = /\p{Extended_Pictographic}/gu;
  const cdnRe = /(?:googleapis\.com|gstatic\.com|unpkg|cdnjs|jsdelivr)/i;
  const badGlyphRe = /[\u2609\u263E]/;
  const forbiddenTierRe = /พื้นฐาน|สอวน|โอลิมปิก|ระดับขั้นสูง|ขั้นสูง|ม\.ปลาย/;
  const standaloneAddRe = /(?<!ปัจจัย)เพิ่มเติม/;

  const walk = (d, out = []) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      if (ent.name === 'tests' || ent.name === 'node_modules') continue;
      const fp = path.join(d, ent.name);
      if (ent.isDirectory()) walk(fp, out);
      else if (/\.(html|js|css|webmanifest)$/i.test(ent.name)) out.push(fp);
    }
    return out;
  };
  for (const fp of walk(LAB_ROOT)) {
    const rel = path.relative(LAB_ROOT, fp);
    const txt = fs.readFileSync(fp, 'utf8');
    assert.equal(emojiRe.test(txt), false, `Emoji in ${rel}`);
    assert.equal(cdnRe.test(txt), false, `CDN in ${rel}`);
    assert.equal(badGlyphRe.test(txt), false, `Raw ☉/☾ glyph in ${rel}`);
    assert.equal(forbiddenTierRe.test(txt), false, `Forbidden curriculum label in ${rel}`);
    assert.equal(standaloneAddRe.test(txt), false, `Standalone "เพิ่มเติม" (outside ปัจจัยเพิ่มเติม) in ${rel}`);
  }
});

test('Engine v3.6 & SW Gate 19 invariants', () => {
  const d3 = fs.readFileSync(path.join(LAB_ROOT, 'js', 'render', 'diorama-orbit-3d.js'), 'utf8');
  assert.ok(d3.includes('withSceneEnvironment'));
  assert.ok(d3.includes('DIORAMA_TONE_MAPPING'));
  assert.ok(d3.includes('THREE.NormalBlending'));
  assert.ok(d3.includes('depthWrite: false'));
  assert.ok(d3.includes('bakePhysicalEarthTexturesAsync'));
  assert.ok(d3.includes('registerDprSettleCallback'));
  assert.ok(d3.includes('onWebGLContextChange'));
  assert.ok(d3.includes('shaftRadius: 0.016'));

  const sw = fs.readFileSync(path.join(LAB_ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("CACHE_NAME = 'planetary-motion-v18'"));
  assert.ok(sw.includes('skipWaiting()') && sw.includes('clients.claim()'));
  assert.ok(sw.includes("mode === 'navigate'") && sw.includes("cache: 'no-cache'"));
  assert.ok(sw.includes('ecliptic-sky-mini.js'));

  const html = fs.readFileSync(path.join(LAB_ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('./styles/main.css?v=18'));
  assert.ok(html.includes('./js/app.js?v=18'));
  assert.ok(html.includes('data-webgl-only'));
  assert.ok(html.includes('id="pmDayNightBar"'));
});

test('Extra: 1A solveAxialSeasons handles southern hemisphere inverse seasons', () => {
  const n = solveAxialSeasons({ dayOfYear: 355, latDeg: 35, tiltDeg: 23.44 });
  const s = solveAxialSeasons({ dayOfYear: 355, latDeg: -35, tiltDeg: 23.44 });
  assert.ok(s.dayHours > n.dayHours + 3.5);
});

test('Extra: 2B Saturn has rings flag and is far outside Solar System HZ', () => {
  const sat = solvePlanetaryConfiguration({ planetId: 'saturn', phaseOffsetDeg: 0 });
  assert.equal(sat.planet.hasRings, true);
  assert.equal(sat.isInHabitableZone, false);
});

test('Extra: 3A Earth synodic period is Infinity (zero division guard)', () => {
  const e = solveSynodicPeriod('earth');
  assert.equal(e.synodicYr, Infinity);
  assert.equal(e.relOmegaDegPerDay, 0);
});

test('Extra: 4A Specific orbital energy is strictly negative for bound ellipses', () => {
  for (const a of [0.5, 1.0, 2.5, 5.2]) {
    const o = solveOrbitState({ aAu: a, e: 0.4, meanAnomalyDeg: 120 });
    assert.ok(o.specificEnergyKm2S2 < 0);
    assert.ok(o.arealVelAu2Yr > 0);
  }
});

test('Extra: 4B Hohmann Transfer Earth -> Jupiter takes ~2.73 years (>990d)', () => {
  const h = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: 'jupiter', progress: 0 });
  assert.ok(h.tTransDays > 980 && h.tTransDays < 1010);
  assert.ok(h.dvTotalKms > 13 && h.dvTotalKms < 16);
});

test('1A: formatDayOfYearTh returns exact Thai equinox/solstice dates', () => {
  assert.equal(formatDayOfYearTh(1), '1 ม.ค.');
  assert.equal(formatDayOfYearTh(79), '20 มี.ค.');
  assert.equal(formatDayOfYearTh(172), '21 มิ.ย.');
  assert.equal(formatDayOfYearTh(266), '23 ก.ย.');
  assert.equal(formatDayOfYearTh(355), '21 ธ.ค.');
});

// --- v2 Regression Tests ---
test('v2: applyTurntableDrag uses natural 1:1 grab sign and clamps pitch [-45, 82]', () => {
  const c0 = { yawDeg: 40, pitchDeg: 32 };
  const cRight = applyTurntableDrag(c0, 20, 0);
  assert.ok(cRight.yawDeg < c0.yawDeg, 'Dragging right must decrease yaw for natural 1:1 grab');
  const cDown = applyTurntableDrag(c0, 0, 20);
  assert.ok(cDown.pitchDeg > c0.pitchDeg, 'Dragging down must increase pitch');
  assert.equal(applyTurntableDrag(c0, 0, 500).pitchDeg, 82);
  assert.equal(applyTurntableDrag(c0, 0, -500).pitchDeg, -45);
});

test('v2: Continuous unwrapped elapsedDays wraps multi-year & advances configs smoothly', () => {
  const sWrap = solveAxialSeasons({ dayOfYear: 365 + 79, latDeg: 15, tiltDeg: 23.44 });
  assert.equal(sWrap.dayOfYear, 79);
  assert.equal(sWrap.simYear, 2);
  const adv = advancePlanetaryConfigContinuous({ planetId: 'venus', baseEarthLonDeg: 0, basePhaseOffsetDeg: 0, elapsedDays: 583.9 });
  assert.ok(Math.abs(adv.phaseOffsetDeg) < 2.0, `After 1 synodic cycle Venus offset should return near 0°, got ${adv.phaseOffsetDeg}`);
});

test('v2: Hohmann coast mode keeps orbiting past t_trans without snapping back to 0', () => {
  const ref = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: 'mars', progress: 0 });
  const coast = solveHohmannTransfer({
    fromPlanetId: 'earth',
    toPlanetId: 'mars',
    elapsedDays: ref.tTransDays * 1.35,
    loopMode: 'coast'
  });
  assert.equal(coast.phaseLabel, 'coasting');
  assert.ok(coast.elapsedDays > ref.tTransDays * 1.3);
  assert.ok(coast.transferOrbits > 0.65);

  const wait = solveHohmannTransfer({
    fromPlanetId: 'earth',
    toPlanetId: 'mars',
    elapsedDays: ref.tTransDays * 1.35,
    loopMode: 'auto-window'
  });
  assert.equal(wait.phaseLabel, 'in-orbit-wait');
});

test('v2: Mode 1A mini-chart X-axis matches dayOfYear exactly (31 ธ.ค. = 365) & all modes have Thai axis labels', () => {
  for (const d of [1, 79, 172, 266, 355, 365]) {
    const ser = computeMiniChartSeries({ ...createInitialState(), activeMode: 'mode1', mode1SubView: '1A', dayOfYear: d });
    assert.equal(ser.markerPt.x, d, `Mini-chart markerPt.x must match dayOfYear=${d}`);
    assert.equal(ser.xMin, 1);
    assert.equal(ser.xMax, 365);
    assert.ok(ser.xLabel && ser.yLabel, 'Mode 1 mini-chart must provide axis labels');
  }
  for (const m of ['mode1', 'mode2', 'mode3', 'mode4']) {
    const ser = computeMiniChartSeries({ ...createInitialState(), activeMode: m });
    assert.ok(ser.xLabel && ser.xLabel.length > 0, `${m} missing xLabel`);
    assert.ok(ser.yLabel && ser.yLabel.length > 0, `${m} missing yLabel`);
  }
});

test('v2: Venus/Earth true ratio is 0.723332 and sunlit limb orientation matches E/W sky', () => {
  const venus = SOLAR_SYSTEM_PLANETS.find((p) => p.id === 'venus');
  const earth = SOLAR_SYSTEM_PLANETS.find((p) => p.id === 'earth');
  assert.ok(Math.abs(venus.aAu / earth.aAu - 0.723332) < 0.0005);
  assert.equal(getSunlitLimbSide(35), 'west-sunset');
  assert.equal(getSunlitLimbSide(-35), 'east-sunrise');
});

// --- v3 Regression & Expert Audit Tests ---
test('v3: computeSolarTrueScaleGeometry yields exact astronomical ratios', () => {
  const ts = computeSolarTrueScaleGeometry(2.45, 'earth');
  assert.ok(Math.abs(ts.sunDiametersPerAu - 107.42) < 0.2);
  assert.ok(Math.abs(ts.earthDiametersPerAu - 11740.5) < 5);
  assert.ok(Math.abs(ts.sunToEarthRatio - 109.3) < 0.2);
  assert.ok(ts.sunR > ts.earthR * 100);
});

test('v3: Every GLOSSARY_TERMS entry exposes non-empty title and body for popover', () => {
  for (const [k, entry] of Object.entries(GLOSSARY_TERMS)) {
    assert.ok(entry.title && entry.title.length > 2, `Missing title on ${k}`);
    assert.ok(entry.body && entry.body.length > 10, `Missing body on ${k}`);
  }
});

test('v3: Hohmann returns effectiveProgress, 3D locks ZYX Euler, and zero กราฟสด wording', () => {
  const h = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: 'mars', progress: 0.4 });
  assert.ok(Number.isFinite(h.effectiveProgress));
  const d3 = fs.readFileSync(path.join(LAB_ROOT, 'js', 'render', 'diorama-orbit-3d.js'), 'utf8');
  assert.ok(d3.includes("earthMesh.rotation.order = 'ZYX'"));
  const html = fs.readFileSync(path.join(LAB_ROOT, 'index.html'), 'utf8');
  assert.equal(html.includes('กราฟสด'), false);
  assert.equal(html.includes('กราฟวิเคราะห์สด'), false);
  assert.equal(html.includes('ข้อมูลสด'), false);
});

test('v3: Inclined retrograde track preserves exact orbital radius r² = x² + y² + z²', () => {
  const tr = computeRetrogradeTrack({ planetId: 'mars', currentDay: 0, steps: 24, incScale: 2.2 });
  const r2 = tr.planet.aAu * tr.planet.aAu;
  for (const pt of tr.points) {
    const d2 = pt.planetX * pt.planetX + pt.planetY * pt.planetY + pt.planetZ * pt.planetZ;
    assert.ok(Math.abs(d2 - r2) < 1e-6, `Expected r²=${r2}, got ${d2}`);
  }
});

// --- v4 Flagship Overhaul Regression Tests ---
test('v4: Outer planets never swallow Earth inside the Sun (sunVisualR < 0.42 * rEarthScene)', () => {
  for (const p of SOLAR_SYSTEM_PLANETS) {
    if (p.id === 'earth') continue;
    const maxAu = p.type === 'superior' ? Math.max(2.0, p.aAu * 1.15) : 1.18;
    const sc = 2.45 / maxAu;
    const rad = computeSchematicBodyRadii(sc * 1.0, sc * p.aAu);
    assert.ok(rad.sunVisualR < 0.42 * (sc * 1.0), `${p.id}: sunVisualR=${rad.sunVisualR} >= 0.42 * rEarth=${0.42 * sc}`);
  }
});

test('v4: Mode 1B solveSolarSiderealAlignment hits exact star (360°) and Sun alignments', () => {
  const a0 = solveSolarSiderealAlignment(0);
  assert.equal(a0.distantStarAligned, true);
  assert.equal(a0.sunAligned, true);
  const aSid = solveSolarSiderealAlignment(SIDEREAL_DAY_FRAC);
  assert.ok(Math.abs(aSid.meridianVisDeg - 360) < 1e-6);
  assert.equal(aSid.distantStarAligned, true);
  const aSol = solveSolarSiderealAlignment(1.0);
  assert.ok(Math.abs((aSol.meridianVisDeg - aSol.orbitVisDeg) - 360) < 1e-6);
  assert.equal(aSol.sunAligned, true);
});

test('v4: Precession cone rim radius and height match exact axisArrow tip circle', () => {
  for (const tilt of [15, 23.44, 35]) {
    const g = computePrecessionConeGeometry(tilt, 2.0, -0.35);
    assert.ok(Math.abs(Math.hypot(g.rimRadius, g.height) - 2.0) < 1e-9);
    assert.ok(Math.abs(g.rimY - (g.apexY + g.height)) < 1e-9);
  }
});

test('v4: Hohmann scVelDir is a unit tangent vector (orthogonal to radius at perihelion/aphelion)', () => {
  const h0 = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: 'mars', progress: 0 });
  assert.ok(Math.abs(Math.hypot(h0.scVelDir.x, h0.scVelDir.y) - 1) < 1e-9);
  const dot0 = h0.scPos.x * h0.scVelDir.x + h0.scPos.y * h0.scVelDir.y;
  assert.ok(Math.abs(dot0) < 1e-6, `Expected tangent orthogonal to radius at departure, dot=${dot0}`);
  const h1 = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: 'mars', progress: 1 });
  const dot1 = h1.scPos.x * h1.scVelDir.x + h1.scPos.y * h1.scVelDir.y;
  assert.ok(Math.abs(dot1) < 1e-6, `Expected tangent orthogonal to radius at arrival, dot=${dot1}`);
});

test('v4: Deduplicated camera reset, zero backdrop-filter over WebGL, transparent slider track', () => {
  const html = fs.readFileSync(path.join(LAB_ROOT, 'index.html'), 'utf8');
  assert.equal(/id="btnResetCam[1-4]/.test(html), false, 'Duplicate inline btnResetCam* buttons must be removed');
  assert.ok(html.includes('id="pmResetCamBtn"') && html.includes('id="pmFollowEarthBtn"'));
  const css = fs.readFileSync(path.join(LAB_ROOT, 'styles', 'main.css'), 'utf8');
  const shareDir = fs.existsSync(path.resolve(LAB_ROOT, '../../share'))
    ? path.resolve(LAB_ROOT, '../../share')
    : path.resolve(LAB_ROOT, './share');
  const sharedCss = fs.readFileSync(path.join(shareDir, 'physics-lab-shell.css'), 'utf8');
  const auroraCss = fs.readFileSync(path.join(shareDir, 'aurora-shell.css'), 'utf8');
  assert.ok(sharedCss.includes('backdrop-filter: none !important;') || css.includes('backdrop-filter: none !important;'));
  assert.ok(auroraCss.includes('background: transparent !important;') || css.includes('background: transparent !important;'));
});

test('v5: Sidebar matches planisphere Aurora glass capsule, gear icon, and dashed glossary chips', () => {
  const html = fs.readFileSync(path.join(LAB_ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('gg-anim-gear'), 'Sidebar header should include gear icon');
  const tabsIdx = html.indexOf('class="pl-sb-tabs"');
  const bodyIdx = html.indexOf('class="gg-sidebar-body"');
  assert.ok(tabsIdx > 0 && bodyIdx > 0 && tabsIdx < bodyIdx, '.pl-sb-tabs must sit above .gg-sidebar-body');
  const shareDir = fs.existsSync(path.resolve(LAB_ROOT, '../../share'))
    ? path.resolve(LAB_ROOT, '../../share')
    : path.resolve(LAB_ROOT, './share');
  const sharedCss = fs.readFileSync(path.join(shareDir, 'physics-lab-shell.css'), 'utf8');
  assert.ok(sharedCss.includes('.pl-sb-tab.is-active::after'), 'Active tab must render glowing 5px dot');
  assert.ok(sharedCss.includes('border-bottom: 1.5px dashed var(--aurora-accent)'), 'Glossary chip must use category-aware dashed bottom border');
  assert.ok(sharedCss.includes('background: transparent !important;'), 'Sidebar header on desktop must stay translucent');
});

test('v6: #pmQuickBar labels use compact harmonized typography (0.76rem)', () => {
  const shareDir = fs.existsSync(path.resolve(LAB_ROOT, '../../share'))
    ? path.resolve(LAB_ROOT, '../../share')
    : path.resolve(LAB_ROOT, './share');
  const sharedCss = fs.readFileSync(path.join(shareDir, 'physics-lab-shell.css'), 'utf8');
  const block = sharedCss.match(/\.pl-quick-bar\s+\.pl-quick-item\s+label\s*\{[^}]*\}/);
  assert.ok(block, 'Missing .pl-quick-bar .pl-quick-item label rule');
  assert.ok(block[0].includes('font-size: 0.76rem;'), 'Quick-bar label must stay at 0.76rem');
});

test('v7: Natural textbook Thai terminology hygiene (zero English-to-Thai calques)', () => {
  const banned = [
    'บ่วงถอยหลัง',
    'แดดเที่ยงสูง',
    'ความคืบหน้าโฮมันน์',
    'ความคืบหน้ารอบวัน',
    'ความคืบหน้าเดินทาง',
    'วันเทียบ Opposition',
    'ปล่อยรอบถัดไป',
    'พื้นที่กวาดเท่า '
  ];
  const files = [
    path.join(LAB_ROOT, 'index.html'),
    path.join(LAB_ROOT, 'manifest.webmanifest'),
    ...fs.readdirSync(path.join(LAB_ROOT, 'js')).filter((f) => f.endsWith('.js')).map((f) => path.join(LAB_ROOT, 'js', f)),
    ...fs.readdirSync(path.join(LAB_ROOT, 'js', 'core')).filter((f) => f.endsWith('.js')).map((f) => path.join(LAB_ROOT, 'js', 'core', f)),
    ...fs.readdirSync(path.join(LAB_ROOT, 'js', 'render')).filter((f) => f.endsWith('.js')).map((f) => path.join(LAB_ROOT, 'js', 'render', f))
  ];
  const shareMiniHub = path.resolve(LAB_ROOT, '../share/ecliptic-sky-mini.js');
  const shareMiniSt = path.resolve(LAB_ROOT, './share/ecliptic-sky-mini.js');
  if (fs.existsSync(shareMiniHub)) files.push(shareMiniHub);
  if (fs.existsSync(shareMiniSt)) files.push(shareMiniSt);
  for (const fp of files) {
    const src = fs.readFileSync(fp, 'utf8');
    for (const term of banned) {
      assert.equal(src.includes(term), false, `Found banned calque "${term}" in ${path.relative(LAB_ROOT, fp)}`);
    }
  }
});

test('v12: PNG export 4-arg adapter invokes renderDiagram2D without TypeError', async () => {
  const { renderDiagram2D } = await import('../js/render/diagram-2d.js');
  const { createInitialState } = await import('../js/core/missions.js');
  const appSrc = fs.readFileSync(path.join(LAB_ROOT, 'js', 'app.js'), 'utf8');
  assert.ok(
    appSrc.includes('renderDiagram2D: (c, rect, s, opts) => renderDiagram2D(c, rect.w, rect.h, s'),
    'attachSharedLabControls must use 4-arg (c, rect, s, opts) adapter for exportDiagramPng'
  );
  const grad = { addColorStop() {} };
  const mockCtx = {
    save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    arc() {}, ellipse() {}, rect() {}, roundRect() {}, fill() {}, stroke() {}, clip() {},
    translate() {}, rotate() {}, scale() {}, setTransform() {}, setLineDash() {},
    fillRect() {}, strokeRect() {}, clearRect() {}, fillText() {}, strokeText() {},
    measureText: (t) => ({ width: String(t).length * 7 }),
    createLinearGradient: (x0, y0, x1, y1) => {
      if (![x0, y0, x1, y1].every(Number.isFinite)) throw new TypeError('non-finite gradient');
      return grad;
    },
    createRadialGradient: (x0, y0, r0, x1, y1, r1) => {
      if (![x0, y0, r0, x1, y1, r1].every(Number.isFinite)) throw new TypeError('non-finite gradient');
      return grad;
    }
  };
  const adapter = (c, rect, s, opts) => renderDiagram2D(c, rect.w, rect.h, s, opts?.printWhite ? false : true);
  assert.doesNotThrow(() => {
    adapter(mockCtx, { x: 0, y: 0, w: 800, h: 450 }, createInitialState(), { isDark: false, printWhite: true, hideHeader: true });
  });
});

test('v15: #pmQuickBar renders explicit value IDs and syncs all quick-bar readouts inside updateReadoutsAndHud', () => {
  const appSrc = fs.readFileSync(path.join(LAB_ROOT, 'js', 'app.js'), 'utf8');
  for (const id of ['qbDayVal', 'qbLatVal', 'qbPrecVal', 'qbSolVal', 'qbOffVal', 'qbSynVal', 'qbEccVal', 'qbAVal', 'qbHohVal']) {
    assert.ok(appSrc.includes(`id="${id}"`), `Missing id="${id}" in renderQuickBar()`);
    assert.ok(appSrc.includes(`'${id}'`), `Missing sync call for '${id}' in syncQuickBarValues()`);
  }
  assert.ok(appSrc.includes('function syncQuickBarValues('), 'Missing syncQuickBarValues helper');
  const hudMatch = appSrc.match(/function updateReadoutsAndHud\(\)\s*\{[\s\S]*?syncQuickBarValues\(hohPct\);[\s\S]*?syncAllSliderFills\(\);/);
  assert.ok(hudMatch, 'updateReadoutsAndHud() must call syncQuickBarValues(hohPct) before syncAllSliderFills()');
});

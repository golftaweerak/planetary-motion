/**
 * Planetary Motion Lab — Axial Tilt, Seasons, Solar/Sidereal Time, EoT & Precession
 * Pure DOM-free ES Module (zero external dependencies).
 */

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export const DAY_OF_YEAR_EQUINOX = 79;
export const OBLIQUITY_EARTH_DEG = 23.439;
export const EARTH_ECCENTRICITY = 0.0167086;
export const SIDEREAL_DAY_SEC = 86164.0905;
export const SOLAR_DAY_SEC = 86400;
export const SIDEREAL_SOLAR_DIFF_MIN = (SOLAR_DAY_SEC - SIDEREAL_DAY_SEC) / 60; // ~3.9318 min
export const SIDEREAL_YEAR_DAYS = 365.25636;
export const TROPICAL_YEAR_DAYS = 365.24219;
export const DAILY_ORBIT_ADVANCE_DEG = 360 / SIDEREAL_YEAR_DAYS; // ~0.9856 deg/day
export const PRECESSION_PERIOD_YR = 25772;
export const YEAR_PRECESSION_DIFF_MIN = (SIDEREAL_YEAR_DAYS - TROPICAL_YEAR_DAYS) * 1440; // ~20.40 min

export const AXIAL_TILT_PRESETS = Object.freeze([
  { id: 'mercury', labelTh: 'พุธ 0.03°', tiltDeg: 0.03 },
  { id: 'earth', labelTh: 'โลก 23.44°', tiltDeg: 23.44 },
  { id: 'mars', labelTh: 'อังคาร 25.19°', tiltDeg: 25.19 },
  { id: 'uranus', labelTh: 'ยูเรนัส 97.8°', tiltDeg: 97.77 },
  { id: 'venus', labelTh: 'ศุกร์ 177.4°', tiltDeg: 177.36 }
]);

export const SEASON_MARKS = Object.freeze([
  { id: 'vernal', dayOfYear: 79, dateTh: '20 มี.ค.', nameTh: 'วสันตวิษุวัต', lambdaDeg: 0 },
  { id: 'summer', dayOfYear: 172, dateTh: '21 มิ.ย.', nameTh: 'ครีษมายัน', lambdaDeg: 90 },
  { id: 'autumn', dayOfYear: 266, dateTh: '23 ก.ย.', nameTh: 'ศารทวิษุวัต', lambdaDeg: 180 },
  { id: 'winter', dayOfYear: 355, dateTh: '21 ธ.ค.', nameTh: 'เหมายัน', lambdaDeg: 270 }
]);

export const POLE_STARS = Object.freeze([
  { id: 'polaris', nameTh: 'ดาวเหนือ (Polaris)', nameEn: 'Polaris', cycleDeg: 0, yearsOffset: 0, sepNoteTh: '0.7° จาก NCP ปัจจุบัน' },
  { id: 'errai', nameTh: 'ดาวเออร์ไร (γ Cep)', nameEn: 'Errai', cycleDeg: 28, yearsOffset: 2000, sepNoteTh: 'ดาวเหนือราว ค.ศ. 4000' },
  { id: 'alderamin', nameTh: 'ดาวอัลเดอรามิน (α Cep)', nameEn: 'Alderamin', cycleDeg: 77, yearsOffset: 5500, sepNoteTh: 'ดาวเหนือราว ค.ศ. 7500' },
  { id: 'deneb', nameTh: 'ดาวเดเนบ (Deneb)', nameEn: 'Deneb', cycleDeg: 112, yearsOffset: 8000, sepNoteTh: 'ใกล้ NCP ราว ค.ศ. 10000' },
  { id: 'vega', nameTh: 'ดาวเวกา (Vega)', nameEn: 'Vega', cycleDeg: 168, yearsOffset: 12000, sepNoteTh: 'ดาวเหนือสว่างมากราว ค.ศ. 14000' },
  { id: 'thuban', nameTh: 'ดาวธูบัน (Thuban)', nameEn: 'Thuban', cycleDeg: 292, yearsOffset: -4800, sepNoteTh: 'ดาวเหนือยุคอียิปต์โบราณ' },
  { id: 'kochab', nameTh: 'ดาวโคแคบ (Kochab)', nameEn: 'Kochab', cycleDeg: 318, yearsOffset: -3000, sepNoteTh: 'ใกล้ NCP ราว 1000 ปีก่อน ค.ศ.' }
]);

const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function wrapDeg360(d) {
  return ((d % 360) + 360) % 360;
}

/**
 * Natural 1:1 grab turntable camera drag helper.
 * Dragging pointer RIGHT (dx > 0) rotates the front of the scene RIGHT (decreases yaw).
 * Dragging pointer DOWN (dy > 0) tilts camera slightly higher (increases pitch).
 */
export function applyTurntableDrag(cam, dx, dy, { yawSens = 0.45, pitchSens = 0.35, minPitch = -45, maxPitch = 82 } = {}) {
  const yawDeg = wrapDeg360((Number(cam?.yawDeg) || 0) - (Number(dx) || 0) * yawSens);
  const pitchDeg = clamp((Number(cam?.pitchDeg) || 30) + (Number(dy) || 0) * pitchSens, minPitch, maxPitch);
  return { ...cam, yawDeg, pitchDeg };
}

/**
 * Unit 3D North-Pole spin axis direction maintaining strict axial parallelism all year.
 */
export function computeOrbitAxisDirection3D(tiltDeg = OBLIQUITY_EARTH_DEG) {
  const rad = clamp(Number(tiltDeg) || 0, 0, 180) * DEG2RAD;
  return { x: Math.sin(rad), y: Math.cos(rad), z: 0 };
}

export function formatDayOfYearTh(dayOfYear) {
  let d = ((Math.round(dayOfYear) - 1) % 365 + 365) % 365 + 1;
  for (let m = 0; m < 12; m += 1) {
    if (d <= MONTH_DAYS[m]) return `${d} ${THAI_MONTHS[m]}`;
    d -= MONTH_DAYS[m];
  }
  return '31 ธ.ค.';
}

export function formatHoursMinutesTh(hours) {
  const clamped = clamp(Number(hours) || 0, 0, 24);
  let h = Math.floor(clamped);
  let m = Math.round((clamped - h) * 60);
  if (m === 60) {
    h += 1;
    m = 0;
  }
  return `${h} ชม. ${String(m).padStart(2, '0')} นาที`;
}

export function formatHoursShort(hours) {
  const clamped = clamp(Number(hours) || 0, 0, 24);
  let h = Math.floor(clamped);
  let m = Math.round((clamped - h) * 60);
  if (m === 60) {
    h += 1;
    m = 0;
  }
  return `${h}:${String(m).padStart(2, '0')}`;
}

/**
 * Exact heliocentric axial-tilt season & daylight solver across ε ∈ [0°, 180°], φ ∈ [-90°, +90°].
 * Accepts optional unwrapped `elapsedDays` for continuous multi-year animation.
 */
export function solveAxialSeasons({
  dayOfYear = 172,
  elapsedDays = null,
  latDeg = 15,
  tiltDeg = OBLIQUITY_EARTH_DEG
} = {}) {
  const rawDay = Number.isFinite(Number(elapsedDays)) && elapsedDays !== null
    ? (Number(dayOfYear) - 1) + Number(elapsedDays)
    : Number(dayOfYear) - 1;
  const simYear = 1 + Math.floor(Math.max(0, rawDay) / TROPICAL_YEAR_DAYS);
  const day = ((rawDay % 365) + 365) % 365 + 1;
  const phi = clamp(Number(latDeg) || 0, -90, 90);
  const epsDeg = clamp(Number(tiltDeg) || 0, 0, 180);

  // Apparent ecliptic longitude of the Sun (0° = Vernal Equinox ~day 79)
  const solarLonDeg = wrapDeg360(((day - DAY_OF_YEAR_EQUINOX) / TROPICAL_YEAR_DAYS) * 360);
  const epsRad = epsDeg * DEG2RAD;
  const lamRad = solarLonDeg * DEG2RAD;

  // sin(delta) = sin(eps) * sin(lambda_sun); works cleanly for 0..180° obliquity
  const sinDec = clamp(Math.sin(epsRad) * Math.sin(lamRad), -1, 1);
  const declinationDeg = Math.asin(sinDec) * RAD2DEG;
  const isRetrogradeSpin = epsDeg > 90;

  let dayHours = 12;
  let polarState = 'normal';

  if (Math.abs(phi) >= 89.999) {
    const prod = Math.sign(phi) * declinationDeg;
    if (Math.abs(declinationDeg) < 0.05) {
      dayHours = 12;
      polarState = 'equinox-grazing';
    } else if (prod > 0) {
      dayHours = 24;
      polarState = 'midnight-sun';
    } else {
      dayHours = 0;
      polarState = 'polar-night';
    }
  } else if (Math.abs(declinationDeg) >= 89.999) {
    const prod = phi * Math.sign(declinationDeg);
    if (prod > 0) {
      dayHours = 24;
      polarState = 'midnight-sun';
    } else if (prod < 0) {
      dayHours = 0;
      polarState = 'polar-night';
    } else {
      dayHours = 12;
      polarState = 'normal';
    }
  } else {
    const x = -Math.tan(phi * DEG2RAD) * Math.tan(declinationDeg * DEG2RAD);
    if (x <= -1) {
      dayHours = 24;
      polarState = 'midnight-sun';
    } else if (x >= 1) {
      dayHours = 0;
      polarState = 'polar-night';
    } else {
      const h0Rad = Math.acos(clamp(x, -1, 1));
      dayHours = (2 * h0Rad / Math.PI) * 12;
      polarState = 'normal';
    }
  }

  const nightHours = 24 - dayHours;
  const noonAltDeg = clamp(90 - Math.abs(phi - declinationDeg), 0, 90);

  let seasonTh = 'ฤดูใบไม้ผลิ (ซีกเหนือ)';
  if (solarLonDeg >= 45 && solarLonDeg < 135) seasonTh = 'ฤดูร้อน (ซีกเหนือ)';
  else if (solarLonDeg >= 135 && solarLonDeg < 225) seasonTh = 'ฤดูใบไม้ร่วง (ซีกเหนือ)';
  else if (solarLonDeg >= 225 && solarLonDeg < 315) seasonTh = 'ฤดูหนาว (ซีกเหนือ)';

  // Heliocentric CCW angle: at June Solstice (solarLon=90°), theta=180° -> Earth at (-R,0,0) leaning North (+X) toward Sun!
  const earthOrbitAngleDeg = wrapDeg360(solarLonDeg + 90);

  return {
    dayOfYear: day,
    simYear,
    dateTh: formatDayOfYearTh(day),
    latDeg: phi,
    tiltDeg: epsDeg,
    effectiveTiltDeg: Math.min(epsDeg, 180 - epsDeg),
    isRetrogradeSpin,
    solarLonDeg,
    earthOrbitAngleDeg,
    declinationDeg,
    subsolarLatDeg: declinationDeg,
    dayHours,
    nightHours,
    dayLabelTh: formatHoursMinutesTh(dayHours),
    nightLabelTh: formatHoursMinutesTh(nightHours),
    dayShort: formatHoursShort(dayHours),
    nightShort: formatHoursShort(nightHours),
    noonAltDeg,
    polarState,
    seasonTh
  };
}

/**
 * Equation of Time: Δt = AST - MST (minutes).
 */
export function solveEquationOfTime(
  dayOfYear = 172,
  tiltDeg = OBLIQUITY_EARTH_DEG,
  ecc = EARTH_ECCENTRICITY
) {
  const day = ((Number(dayOfYear) - 1) % 365 + 365) % 365 + 1;
  const epsDeg = clamp(Number(tiltDeg) || OBLIQUITY_EARTH_DEG, 0, 180);
  const effEpsRad = Math.min(epsDeg, 180 - epsDeg) * DEG2RAD;
  const e = clamp(Number(ecc) || 0, 0, 0.5);

  const M = ((day - 3) / SIDEREAL_YEAR_DAYS) * Math.PI * 2;
  const eqCenterRad = 2 * e * Math.sin(M) + 1.25 * e * e * Math.sin(2 * M);
  const lamMean = ((day - DAY_OF_YEAR_EQUINOX) / TROPICAL_YEAR_DAYS) * Math.PI * 2;
  const lamTrue = lamMean + eqCenterRad;
  const y = Math.tan(effEpsRad * 0.5);
  const y2 = y * y;
  const reductionRad = -y2 * Math.sin(2 * lamTrue) + 0.5 * y2 * y2 * Math.sin(4 * lamTrue);

  const eotRad = -(eqCenterRad + reductionRad);
  const eotMin = eotRad * RAD2DEG * 4;
  const declinationDeg = Math.asin(clamp(Math.sin(epsDeg * DEG2RAD) * Math.sin(lamTrue), -1, 1)) * RAD2DEG;
  return {
    dayOfYear: day,
    eotMin,
    eotEccMin: -eqCenterRad * RAD2DEG * 4,
    eotObliqMin: -reductionRad * RAD2DEG * 4,
    declinationDeg,
    solarLonDeg: wrapDeg360(lamTrue * RAD2DEG)
  };
}

export function computeAnalemmaPoints({
  tiltDeg = OBLIQUITY_EARTH_DEG,
  ecc = EARTH_ECCENTRICITY,
  steps = 73
} = {}) {
  const pts = [];
  for (let i = 0; i < steps; i += 1) {
    const day = 1 + (i / steps) * 365;
    const sol = solveEquationOfTime(day, tiltDeg, ecc);
    pts.push({ dayOfYear: day, eotMin: sol.eotMin, declinationDeg: sol.declinationDeg });
  }
  return pts;
}

export function solveSolarVsSidereal({ dayFraction = 0, dayOfYear = 79 } = {}) {
  const frac = clamp(Number(dayFraction) || 0, 0, 1.05);
  const elapsedSec = frac * SOLAR_DAY_SEC;
  const siderealFrac = SIDEREAL_DAY_SEC / SOLAR_DAY_SEC;
  const orbitAdvanceDeg = frac * DAILY_ORBIT_ADVANCE_DEG;
  const earthSpinDeg = (elapsedSec / SIDEREAL_DAY_SEC) * 360;
  const siderealComplete = elapsedSec >= SIDEREAL_DAY_SEC - 0.5;
  const solarComplete = elapsedSec >= SOLAR_DAY_SEC - 0.5;
  const eot = solveEquationOfTime(dayOfYear);

  return {
    dayFraction: frac,
    elapsedHours: elapsedSec / 3600,
    elapsedSec,
    orbitAdvanceDeg,
    earthSpinDeg,
    extraSpinNeededDeg: DAILY_ORBIT_ADVANCE_DEG,
    siderealDayFrac: siderealFrac,
    siderealComplete,
    solarComplete,
    diffMinutes: SIDEREAL_SOLAR_DIFF_MIN,
    eotMin: eot.eotMin
  };
}

export function solveAxialPrecession({ yearsOffset = 0, tiltDeg = OBLIQUITY_EARTH_DEG } = {}) {
  const yr = Number(yearsOffset) || 0;
  const epsDeg = clamp(Number(tiltDeg) || OBLIQUITY_EARTH_DEG, 0, 180);
  const cycleFrac = ((yr / PRECESSION_PERIOD_YR) % 1 + 1) % 1;
  const precessionAngleDeg = cycleFrac * 360;
  const equinoxShiftDeg = -precessionAngleDeg;

  let nearestStar = POLE_STARS[0];
  let bestDist = 999;
  for (const s of POLE_STARS) {
    let diff = Math.abs(precessionAngleDeg - s.cycleDeg);
    if (diff > 180) diff = 360 - diff;
    if (diff < bestDist) {
      bestDist = diff;
      nearestStar = s;
    }
  }

  return {
    yearsOffset: yr,
    calendarYear: Math.round(2000 + yr),
    periodYr: PRECESSION_PERIOD_YR,
    cycleFrac,
    precessionAngleDeg,
    equinoxShiftDeg,
    coneRadiusDeg: Math.min(epsDeg, 180 - epsDeg),
    nearestPoleStar: nearestStar,
    tropicalYearDays: TROPICAL_YEAR_DAYS,
    siderealYearDays: SIDEREAL_YEAR_DAYS,
    yearDiffMin: YEAR_PRECESSION_DIFF_MIN
  };
}

export const SIDEREAL_DAY_FRAC = SIDEREAL_DAY_SEC / SOLAR_DAY_SEC;

/**
 * Exact visual alignment mapping for Mode 1B (Solar Day 24h vs Sidereal Day 23h 56m 4s).
 *  - f = 0: aligned with BOTH Sun and Distant Star (meridian=0, orbit=0)
 *  - f = SIDEREAL_DAY_FRAC: meridian === 360.0° (exact Distant Star alignment!)
 *  - f = 1.0: meridian - orbit === 360.0° (exact Sun alignment!)
 */
export function solveSolarSiderealAlignment(dayFraction = 0, { visualOrbitSweepDeg = 26 } = {}) {
  const f = clamp(Number(dayFraction) || 0, 0, 1);
  const fSidVis = 360 / (360 + visualOrbitSweepDeg);
  const u = f <= SIDEREAL_DAY_FRAC
    ? (f / SIDEREAL_DAY_FRAC) * fSidVis
    : fSidVis + ((f - SIDEREAL_DAY_FRAC) / (1 - SIDEREAL_DAY_FRAC)) * (1 - fSidVis);
  const orbitVisDeg = u * visualOrbitSweepDeg;
  const meridianVisDeg = u * (360 + visualOrbitSweepDeg);
  const realDiffDeg = Math.max(0, orbitVisDeg);
  return {
    dayFraction: f,
    orbitVisDeg,
    meridianVisDeg,
    visualOrbitSweepDeg,
    extraAngleDeg: realDiffDeg,
    distantStarAligned: Math.abs(meridianVisDeg - 360) < 0.75 || f === 0,
    sunAligned: Math.abs((meridianVisDeg - orbitVisDeg) - 360) < 0.75 || f === 0,
    elapsedHours: f * 24
  };
}

/**
 * Exact cone geometry anchored at apex (0, apexY, 0) so the rim matches the axisArrow tip circle.
 */
export function computePrecessionConeGeometry(tiltDeg = OBLIQUITY_EARTH_DEG, axisLen = 2.0, apexY = -0.35) {
  const effDeg = clamp(Math.min(Number(tiltDeg) || OBLIQUITY_EARTH_DEG, 180 - (Number(tiltDeg) || OBLIQUITY_EARTH_DEG)), 2, 42);
  const coneAngleRad = effDeg * DEG2RAD;
  const height = axisLen * Math.cos(coneAngleRad);
  const rimRadius = axisLen * Math.sin(coneAngleRad);
  return {
    coneAngleDeg: effDeg,
    coneAngleRad,
    axisLen,
    apexY,
    height,
    rimRadius,
    rimY: apexY + height,
    centerY: apexY + height * 0.5
  };
}

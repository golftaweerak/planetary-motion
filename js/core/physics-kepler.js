/**
 * Planetary Motion Lab — Kepler's 3 Laws, Vis-Viva, Equal Areas & Hohmann Transfer
 * Pure DOM-free ES Module (zero external dependencies).
 */

import { getPlanetById, SOLAR_HZ_BOUNDS, RAD2DEG, DEG2RAD, wrapDeg180 } from './physics-configurations.js?v=1';

export const V_EARTH_KMS = 29.7847; // circular orbital speed at 1 AU (km/s)
export const EARTH_YEAR_DAYS = 365.25636;
export const MU_SUN_AU_YR = 4 * Math.PI * Math.PI; // AU^3 / yr^2

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Newton-Raphson solver for Kepler's Equation: M = E - e * sin(E).
 */
export function solveKeplerEquation(meanAnomalyRad, ecc = 0) {
  const e = clamp(Number(ecc) || 0, 0, 0.96);
  let M = Number(meanAnomalyRad) || 0;
  // Wrap M into [-pi, pi]
  M = ((M + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  let E = e > 0.78 ? (M >= 0 ? Math.PI : -Math.PI) : M;
  for (let i = 0; i < 28; i += 1) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    const step = f / (fp || 1e-12);
    E -= step;
    if (Math.abs(f) < 1e-12 && Math.abs(step) < 1e-12) break;
  }
  return E;
}

export function eccentricToTrueAnomaly(eccAnomalyRad, ecc) {
  const e = clamp(Number(ecc) || 0, 0, 0.96);
  const sinE = Math.sin(eccAnomalyRad);
  const cosE = Math.cos(eccAnomalyRad);
  return Math.atan2(Math.sqrt(1 - e * e) * sinE, cosE - e);
}

export function solveOrbitState({
  aAu = 1.5,
  e = 0.35,
  meanAnomalyDeg = 45
} = {}) {
  const a = clamp(Number(aAu) || 1.0, 0.25, 35.0);
  const ecc = clamp(Number(e) || 0, 0, 0.88);
  const M = (Number(meanAnomalyDeg) || 0) * DEG2RAD;
  const E = solveKeplerEquation(M, ecc);
  const nu = eccentricToTrueAnomaly(E, ecc);
  const rAu = (a * (1 - ecc * ecc)) / (1 + ecc * Math.cos(nu));

  const qAu = a * (1 - ecc);
  const QAu = a * (1 + ecc);
  const bAu = a * Math.sqrt(1 - ecc * ecc);
  const cAu = a * ecc;
  const periodYr = Math.pow(a, 1.5);
  const periodDays = periodYr * EARTH_YEAR_DAYS;

  const speedKms = V_EARTH_KMS * Math.sqrt(Math.max(0, 2 / rAu - 1 / a));
  const vPeriKms = V_EARTH_KMS * Math.sqrt((1 + ecc) / (a * (1 - ecc)));
  const vApKms = V_EARTH_KMS * Math.sqrt((1 - ecc) / (a * (1 + ecc)));
  const specificEnergyKm2S2 = -(V_EARTH_KMS * V_EARTH_KMS) / (2 * a);
  const arealVelAu2Yr = (Math.PI * a * bAu) / periodYr;
  const specificAngMomAuV = Math.sqrt(a * (1 - ecc * ecc));

  // Position with Sun at origin (0,0); perihelion along +X
  const xAu = rAu * Math.cos(nu);
  const yAu = rAu * Math.sin(nu);

  // Unit tangent velocity direction (prograde CCW)
  const vx = -Math.sin(E);
  const vy = Math.sqrt(1 - ecc * ecc) * Math.cos(E);
  const vLen = Math.hypot(vx, vy) || 1;
  const tx = vx / vLen;
  const ty = vy / vLen;

  // Habitable Zone assessment relative to Solar System [0.95, 1.67] AU
  let hzStatus = 'too-cold';
  let hzLabelTh = 'อยู่นอกเขตเอื้อชีวิต (เย็นเกินไป)';
  if (qAu >= SOLAR_HZ_BOUNDS.innerAu && QAu <= SOLAR_HZ_BOUNDS.outerAu) {
    hzStatus = 'in-hz';
    hzLabelTh = 'อยู่ในเขตเอื้อชีวิตตลอดวงโคจร';
  } else if (QAu >= SOLAR_HZ_BOUNDS.innerAu && qAu <= SOLAR_HZ_BOUNDS.outerAu) {
    hzStatus = 'crosses-hz';
    hzLabelTh = 'วงโคจรตัดผ่านเข้า–ออกเขตเอื้อชีวิต';
  } else if (QAu < SOLAR_HZ_BOUNDS.innerAu) {
    hzStatus = 'too-hot';
    hzLabelTh = 'อยู่ใกล้ดวงอาทิตย์เกินไป (ร้อนเกินไป)';
  }

  return {
    aAu: a,
    e: ecc,
    bAu,
    cAu,
    qAu,
    QAu,
    meanAnomalyDeg: ((Number(meanAnomalyDeg) || 0) % 360 + 360) % 360,
    eccAnomalyRad: E,
    trueAnomalyDeg: ((nu * RAD2DEG) % 360 + 360) % 360,
    trueAnomalyRad: nu,
    rAu,
    xAu,
    yAu,
    velDir: { x: tx, y: ty },
    gravDir: { x: -xAu / rAu, y: -yAu / rAu },
    periodYr,
    periodDays,
    speedKms,
    vPeriKms,
    vApKms,
    specificEnergyKm2S2,
    arealVelAu2Yr,
    specificAngMomAuV,
    hzStatus,
    hzLabelTh
  };
}

/**
 * Generates equal-time orbital sectors proving Kepler's 2nd Law (dA/dt = const).
 * Computes each wedge's exact polygon area via shoelace formula for numerical verification.
 */
export function computeEqualAreaSectors({
  aAu = 1.5,
  e = 0.45,
  sectorCount = 4,
  deltaFrac = 1 / 12,
  samplesPerSector = 24
} = {}) {
  const a = clamp(Number(aAu) || 1.0, 0.25, 35.0);
  const ecc = clamp(Number(e) || 0, 0, 0.88);
  const sectors = [];

  for (let s = 0; s < sectorCount; s += 1) {
    const startFrac = s / sectorCount;
    const mStart = startFrac * Math.PI * 2;
    const mEnd = (startFrac + deltaFrac) * Math.PI * 2;
    const pts = [{ x: 0, y: 0 }];
    for (let k = 0; k <= samplesPerSector; k += 1) {
      const m = mStart + (k / samplesPerSector) * (mEnd - mStart);
      const E = solveKeplerEquation(m, ecc);
      const nu = eccentricToTrueAnomaly(E, ecc);
      const r = (a * (1 - ecc * ecc)) / (1 + ecc * Math.cos(nu));
      pts.push({ x: r * Math.cos(nu), y: r * Math.sin(nu) });
    }
    // Shoelace polygon area
    let sum = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length];
      sum += p1.x * p2.y - p2.x * p1.y;
    }
    sectors.push({
      index: s,
      startFrac,
      deltaFrac,
      pts,
      areaAu2: Math.abs(sum) * 0.5
    });
  }

  const periodYr = Math.pow(a, 1.5);
  const bAu = a * Math.sqrt(1 - ecc * ecc);
  const expectedAreaAu2 = Math.PI * a * bAu * deltaFrac;
  return { sectors, expectedAreaAu2, periodYr };
}

/**
 * Computes Hohmann Transfer ellipse between two circular solar orbits.
 */
export function solveHohmannTransfer({
  fromPlanetId = 'earth',
  toPlanetId = 'mars',
  progress = 0
} = {}) {
  const from = getPlanetById(fromPlanetId);
  const to = getPlanetById(toPlanetId === fromPlanetId ? (fromPlanetId === 'mars' ? 'venus' : 'mars') : toPlanetId);
  const r1 = from.aAu;
  const r2 = to.aAu;
  const isOutward = r2 > r1;

  const aTrans = (r1 + r2) * 0.5;
  const eTrans = Math.abs(r2 - r1) / (r1 + r2);
  const tTransYr = 0.5 * Math.pow(aTrans, 1.5);
  const tTransDays = tTransYr * EARTH_YEAR_DAYS;

  const v1 = V_EARTH_KMS / Math.sqrt(r1);
  const v2 = V_EARTH_KMS / Math.sqrt(r2);
  const vt1 = V_EARTH_KMS * Math.sqrt(2 / r1 - 1 / aTrans);
  const vt2 = V_EARTH_KMS * Math.sqrt(2 / r2 - 1 / aTrans);
  const dv1 = Math.abs(vt1 - v1);
  const dv2 = Math.abs(v2 - vt2);
  const dvTotal = dv1 + dv2;

  // Target planet lead angle at launch: alpha = wrap180(180 - 360 * t_trans / P_2)
  const leadAngleDeg = wrapDeg180(180 - 360 * (tTransYr / to.pYr));

  // Position of spacecraft & planets at progress ∈ [0, 1]
  const p = clamp(Number(progress) || 0, 0, 1);
  const M_t = isOutward ? p * Math.PI : Math.PI + p * Math.PI;
  const E_t = solveKeplerEquation(M_t, eTrans);
  const nu_t = eccentricToTrueAnomaly(E_t, eTrans);
  const r_sc = (aTrans * (1 - eTrans * eTrans)) / (1 + eTrans * Math.cos(nu_t));

  // Launch angle offset: place departure at angle 0 (+X)
  const rotOff = isOutward ? 0 : Math.PI;
  const scAngle = nu_t + rotOff;
  const scPos = { x: r_sc * Math.cos(scAngle), y: r_sc * Math.sin(scAngle) };

  const tNowYr = p * tTransYr;
  const fromAngle = (tNowYr / from.pYr) * Math.PI * 2;
  const toAngle = leadAngleDeg * DEG2RAD + (tNowYr / to.pYr) * Math.PI * 2;

  return {
    from,
    to,
    isOutward,
    r1Au: r1,
    r2Au: r2,
    aTransAu: aTrans,
    eTrans,
    tTransYr,
    tTransDays,
    v1Kms: v1,
    v2Kms: v2,
    vt1Kms: vt1,
    vt2Kms: vt2,
    dv1Kms: dv1,
    dv2Kms: dv2,
    dvTotalKms: dvTotal,
    leadAngleDeg,
    progress: p,
    scPos,
    scDistAu: r_sc,
    scSpeedKms: V_EARTH_KMS * Math.sqrt(Math.max(0, 2 / r_sc - 1 / aTrans)),
    fromPos: { x: r1 * Math.cos(fromAngle), y: r1 * Math.sin(fromAngle) },
    toPos: { x: r2 * Math.cos(toAngle), y: r2 * Math.sin(toAngle) },
    rotOff
  };
}

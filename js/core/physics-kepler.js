/**
 * Planetary Motion Lab — Kepler's 3 Laws, Vis-Viva, Equal Areas & Hohmann Transfer
 * Pure DOM-free ES Module (zero external dependencies).
 */

import { getPlanetById, SOLAR_HZ_BOUNDS, RAD2DEG, DEG2RAD, wrapDeg180 } from './physics-configurations.js?v=20';

export const V_EARTH_KMS = 29.7847;
export const EARTH_YEAR_DAYS = 365.25636;
export const MU_SUN_AU_YR = 4 * Math.PI * Math.PI;

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function solveKeplerEquation(meanAnomalyRad, ecc = 0) {
  const e = clamp(Number(ecc) || 0, 0, 0.96);
  let M = Number(meanAnomalyRad) || 0;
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

  const xAu = rAu * Math.cos(nu);
  const yAu = rAu * Math.sin(nu);

  const vx = -Math.sin(E);
  const vy = Math.sqrt(1 - ecc * ecc) * Math.cos(E);
  const vLen = Math.hypot(vx, vy) || 1;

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
    velDir: { x: vx / vLen, y: vy / vLen },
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
    let sum = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length];
      sum += p1.x * p2.y - p2.x * p1.y;
    }
    sectors.push({ index: s, startFrac, deltaFrac, pts, areaAu2: Math.abs(sum) * 0.5 });
  }

  const periodYr = Math.pow(a, 1.5);
  const bAu = a * Math.sqrt(1 - ecc * ecc);
  return { sectors, expectedAreaAu2: Math.PI * a * bAu * deltaFrac, periodYr };
}

/**
 * Computes Hohmann Transfer ellipse between two circular solar orbits.
 * When `elapsedDays !== null`, supports continuous never-resetting flight:
 *   - loopMode === 'coast': coasts smoothly around the full transfer ellipse forever (M advances monotonically).
 *   - loopMode === 'auto-window': rides target planet until next synodic launch window, then relaunches.
 */
export function solveHohmannTransfer({
  fromPlanetId = 'earth',
  toPlanetId = 'mars',
  progress = 0,
  elapsedDays = null,
  loopMode = 'coast'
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
  const fullEllipseDays = tTransDays * 2;

  const v1 = V_EARTH_KMS / Math.sqrt(r1);
  const v2 = V_EARTH_KMS / Math.sqrt(r2);
  const vt1 = V_EARTH_KMS * Math.sqrt(2 / r1 - 1 / aTrans);
  const vt2 = V_EARTH_KMS * Math.sqrt(2 / r2 - 1 / aTrans);
  const dv1 = Math.abs(vt1 - v1);
  const dv2 = Math.abs(v2 - vt2);
  const dvTotal = dv1 + dv2;

  const leadAngleDeg = wrapDeg180(180 - 360 * (tTransYr / to.pYr));
  const synodicDays = 1 / Math.max(1e-6, Math.abs(1 / from.pDays - 1 / to.pDays));
  const rotOff = isOutward ? 0 : Math.PI;

  const useElapsed = elapsedDays !== null && Number.isFinite(Number(elapsedDays));
  const tDays = useElapsed ? Math.max(0, Number(elapsedDays)) : clamp(Number(progress) || 0, 0, 1) * tTransDays;
  const tNowYr = tDays / EARTH_YEAR_DAYS;

  let scAngle;
  let rSc;
  let phaseLabel = 'outbound';
  let effectiveProgress = clamp(tDays / tTransDays, 0, 1);
  let transferOrbits = tDays / fullEllipseDays;
  let launchRot = 0;
  let scVelDir = { x: 0, y: 1 };

  if (useElapsed && loopMode === 'auto-window') {
    const windowIdx = Math.floor(tDays / synodicDays);
    const localT = tDays - windowIdx * synodicDays;
    launchRot = ((windowIdx * synodicDays) / from.pDays) * Math.PI * 2;
    if (localT <= tTransDays) {
      effectiveProgress = localT / tTransDays;
      const M_t = (isOutward ? 0 : Math.PI) + effectiveProgress * Math.PI;
      const E_t = solveKeplerEquation(M_t, eTrans);
      const nu_t = eccentricToTrueAnomaly(E_t, eTrans);
      rSc = (aTrans * (1 - eTrans * eTrans)) / (1 + eTrans * Math.cos(nu_t));
      scAngle = nu_t + rotOff + launchRot;
      const vr = eTrans * Math.sin(nu_t);
      const vt = 1 + eTrans * Math.cos(nu_t);
      const vx = vr * Math.cos(scAngle) - vt * Math.sin(scAngle);
      const vy = vr * Math.sin(scAngle) + vt * Math.cos(scAngle);
      const vLen = Math.hypot(vx, vy) || 1;
      scVelDir = { x: vx / vLen, y: vy / vLen };
      phaseLabel = 'outbound';
    } else {
      effectiveProgress = 1.0;
      rSc = r2;
      scAngle = leadAngleDeg * DEG2RAD + (tNowYr / to.pYr) * Math.PI * 2;
      scVelDir = { x: -Math.sin(scAngle), y: Math.cos(scAngle) };
      phaseLabel = 'in-orbit-wait';
    }
  } else {
    // Continuous elliptical coast (never snaps back to Earth!)
    effectiveProgress = useElapsed ? (tDays / tTransDays) : clamp(Number(progress) || 0, 0, 1);
    const M_t = (isOutward ? 0 : Math.PI) + effectiveProgress * Math.PI;
    const E_t = solveKeplerEquation(M_t, eTrans);
    const nu_t = eccentricToTrueAnomaly(E_t, eTrans);
    rSc = (aTrans * (1 - eTrans * eTrans)) / (1 + eTrans * Math.cos(nu_t));
    scAngle = nu_t + rotOff;
    const vr = eTrans * Math.sin(nu_t);
    const vt = 1 + eTrans * Math.cos(nu_t);
    const vx = vr * Math.cos(scAngle) - vt * Math.sin(scAngle);
    const vy = vr * Math.sin(scAngle) + vt * Math.cos(scAngle);
    const vLen = Math.hypot(vx, vy) || 1;
    scVelDir = { x: vx / vLen, y: vy / vLen };
    phaseLabel = effectiveProgress <= 1.0 ? 'outbound' : 'coasting';
  }

  const scPos = { x: rSc * Math.cos(scAngle), y: rSc * Math.sin(scAngle) };
  const fromAngle = (tNowYr / from.pYr) * Math.PI * 2;
  const toAngle = leadAngleDeg * DEG2RAD + (tNowYr / to.pYr) * Math.PI * 2;
  const depAngleRad = launchRot;
  const toLaunchAngleRad = launchRot + leadAngleDeg * DEG2RAD;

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
    fullEllipseDays,
    synodicDays,
    v1Kms: v1,
    v2Kms: v2,
    vt1Kms: vt1,
    vt2Kms: vt2,
    dv1Kms: dv1,
    dv2Kms: dv2,
    dvTotalKms: dvTotal,
    leadAngleDeg,
    progress: clamp(effectiveProgress, 0, 1),
    effectiveProgress,
    elapsedDays: tDays,
    transferOrbits,
    phaseLabel,
    scPos,
    scVelDir,
    scDistAu: rSc,
    depAngleRad,
    toLaunchAngleRad,
    scSpeedKms: V_EARTH_KMS * Math.sqrt(Math.max(0, 2 / rSc - 1 / aTrans)),
    fromPos: { x: r1 * Math.cos(fromAngle), y: r1 * Math.sin(fromAngle) },
    toPos: { x: r2 * Math.cos(toAngle), y: r2 * Math.sin(toAngle) },
    depPos: { x: r1 * Math.cos(launchRot), y: r1 * Math.sin(launchRot) },
    arrPos: { x: r2 * Math.cos(launchRot + Math.PI), y: r2 * Math.sin(launchRot + Math.PI) },
    rotOff,
    launchRot
  };
}

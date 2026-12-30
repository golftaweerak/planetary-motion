/**
 * Planetary Motion Lab — Planetary Configurations, Elongation, Phase & Solar System HZ
 * Pure DOM-free ES Module (zero external dependencies).
 */

export const AU_KM = 149597870.7;
export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;
export const ARCSEC_PER_RAD = 206264.806247;

export const SOLAR_HZ_BOUNDS = Object.freeze({
  innerAu: 0.95,
  outerAu: 1.67,
  optimisticInnerAu: 0.75,
  optimisticOuterAu: 1.77
});

export const SOLAR_SYSTEM_PLANETS = Object.freeze([
  {
    id: 'mercury', nameTh: 'ดาวพุธ', nameEn: 'Mercury', aAu: 0.387098, e: 0.2056, pYr: 0.240846, pDays: 87.969,
    radiusKm: 2439.7, incDeg: 7.005, type: 'inferior', colorDark: '#cbd5e1', colorLight: '#475569', hasRings: false
  },
  {
    id: 'venus', nameTh: 'ดาวศุกร์', nameEn: 'Venus', aAu: 0.723332, e: 0.0068, pYr: 0.615198, pDays: 224.701,
    radiusKm: 6051.8, incDeg: 3.395, type: 'inferior', colorDark: '#fde68a', colorLight: '#b45309', hasRings: false
  },
  {
    id: 'earth', nameTh: 'โลก', nameEn: 'Earth', aAu: 1.0, e: 0.0167, pYr: 1.0, pDays: 365.256,
    radiusKm: 6371.0, incDeg: 0.0, type: 'earth', colorDark: '#38bdf8', colorLight: '#0369a1', hasRings: false
  },
  {
    id: 'mars', nameTh: 'ดาวอังคาร', nameEn: 'Mars', aAu: 1.523679, e: 0.0934, pYr: 1.880816, pDays: 686.980,
    radiusKm: 3389.5, incDeg: 1.850, type: 'superior', colorDark: '#fb7185', colorLight: '#be123c', hasRings: false
  },
  {
    id: 'jupiter', nameTh: 'ดาวพฤหัสบดี', nameEn: 'Jupiter', aAu: 5.203363, e: 0.0489, pYr: 11.862, pDays: 4332.589,
    radiusKm: 69911, incDeg: 1.303, type: 'superior', colorDark: '#fdba74', colorLight: '#c2410c', hasRings: false
  },
  {
    id: 'saturn', nameTh: 'ดาวเสาร์', nameEn: 'Saturn', aAu: 9.53707, e: 0.0565, pYr: 29.457, pDays: 10759.22,
    radiusKm: 58232, incDeg: 2.485, type: 'superior', colorDark: '#fcd34d', colorLight: '#a16207', hasRings: true
  },
  {
    id: 'uranus', nameTh: 'ดาวยูเรนัส', nameEn: 'Uranus', aAu: 19.19126, e: 0.0457, pYr: 84.011, pDays: 30685.4,
    radiusKm: 25362, incDeg: 0.773, type: 'superior', colorDark: '#67e8f9', colorLight: '#0e7490', hasRings: true
  },
  {
    id: 'neptune', nameTh: 'ดาวเนปจูน', nameEn: 'Neptune', aAu: 30.06896, e: 0.0113, pYr: 164.79, pDays: 60189.0,
    radiusKm: 24622, incDeg: 1.770, type: 'superior', colorDark: '#818cf8', colorLight: '#3730a3', hasRings: false
  }
]);

export function getPlanetById(planetId) {
  return SOLAR_SYSTEM_PLANETS.find((p) => p.id === planetId) || SOLAR_SYSTEM_PLANETS[1]; // default Venus
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function wrapDeg180(d) {
  let x = ((d + 180) % 360 + 360) % 360 - 180;
  if (x === -180 && d > 0) x = 180;
  return x;
}

export function wrapDeg360(d) {
  return ((d % 360) + 360) % 360;
}

/**
 * Computes heliocentric & geocentric planetary configuration, signed elongation ε,
 * phase angle β, illuminated fraction k, apparent angular diameter, and HZ check.
 */
export function solvePlanetaryConfiguration({
  planetId = 'venus',
  earthLonDeg = 0,
  planetLonDeg = null,
  phaseOffsetDeg = null
} = {}) {
  const planet = getPlanetById(planetId);
  const eLon = wrapDeg360(Number(earthLonDeg) || 0);
  const pLon = phaseOffsetDeg !== null && Number.isFinite(Number(phaseOffsetDeg))
    ? wrapDeg360(eLon + Number(phaseOffsetDeg))
    : wrapDeg360(Number(planetLonDeg ?? (eLon + (planet.type === 'inferior' ? 42 : 135))));

  const eRad = eLon * DEG2RAD;
  const pRad = pLon * DEG2RAD;
  const rE = 1.0;
  const rP = planet.aAu;

  const earthX = rE * Math.cos(eRad);
  const earthY = rE * Math.sin(eRad);
  const planetX = rP * Math.cos(pRad);
  const planetY = rP * Math.sin(pRad);

  // Geocentric vector from Earth -> Planet
  const dx = planetX - earthX;
  const dy = planetY - earthY;
  const deltaAu = Math.max(1e-4, Math.hypot(dx, dy));

  // Direction from Earth -> Sun
  const sx = -earthX;
  const sy = -earthY;
  const sunDist = rE;

  // Unsigned elongation ε ∈ [0°, 180°]
  const cosElong = clamp((dx * sx + dy * sy) / (deltaAu * sunDist), -1, 1);
  const elongDeg = Math.acos(cosElong) * RAD2DEG;

  // Sign: positive = East of Sun (evening sky after sunset), negative = West (morning sky before sunrise)
  // Using right-handed CCW orbits viewed from North Ecliptic Pole:
  // Earth at (+1,0), SunVec=(-1,0); trailing planet (phase < 0) has dy < 0 -> cross = (-1)*dy > 0 (East/Evening).
  const cross = sx * dy - sy * dx;
  const elongSignedDeg = cross >= 0 ? elongDeg : -elongDeg;

  // Phase angle β (Sun-Planet-Earth)
  const cosBeta = clamp((rP * rP + deltaAu * deltaAu - rE * rE) / (2 * rP * deltaAu), -1, 1);
  const phaseAngleDeg = Math.acos(cosBeta) * RAD2DEG;
  const illuminatedFrac = (1 + cosBeta) * 0.5;

  // Apparent angular diameter (arcseconds)
  const angularDiamArcsec = 2 * Math.asin(clamp(planet.radiusKm / (deltaAu * AU_KM), 0, 0.999)) * ARCSEC_PER_RAD;

  const maxElongDeg = planet.type === 'inferior'
    ? Math.asin(clamp(rP / rE, 0, 1)) * RAD2DEG
    : 180;

  // Classify configuration
  const relPhase = wrapDeg180(pLon - eLon);
  let configKey = 'intermediate';
  let configLabelTh = 'ตำแหน่งกลางวงโคจร';
  let skyRoleTh = elongSignedDeg >= 0
    ? 'ปรากฏทางขอบฟ้าตะวันตกหลังอาทิตย์ตก'
    : 'ปรากฏทางขอบฟ้าตะวันออกก่อนอาทิตย์ขึ้น';

  if (planet.type === 'inferior') {
    if (Math.abs(relPhase) < 9) {
      configKey = 'inferior-conjunction';
      configLabelTh = 'ร่วมทิศวงใน (Inferior Conjunction)';
      skyRoleTh = 'อยู่ระหว่างโลกกับดวงอาทิตย์ มองไม่เห็นบนท้องฟ้า';
    } else if (Math.abs(Math.abs(relPhase) - 180) < 9) {
      configKey = 'superior-conjunction';
      configLabelTh = 'ร่วมทิศวงนอก (Superior Conjunction)';
      skyRoleTh = 'อยู่ด้านหลังดวงอาทิตย์ เต็มดวงแต่เล็กที่สุด';
    } else if (Math.abs(elongDeg - maxElongDeg) < 3.0) {
      configKey = elongSignedDeg >= 0 ? 'greatest-east' : 'greatest-west';
      configLabelTh = elongSignedDeg >= 0
        ? 'มุมห่างตะวันออกมากสุด (Greatest East)'
        : 'มุมห่างตะวันตกมากสุด (Greatest West)';
      skyRoleTh = elongSignedDeg >= 0
        ? 'ดาวประจำเมือง — ขอบฟ้าตะวันตกหลังอาทิตย์ตก'
        : 'ดาวประกายพรึก — ขอบฟ้าตะวันออกก่อนอาทิตย์ขึ้น';
    } else if (elongSignedDeg >= 0) {
      configLabelTh = 'มุมห่างฝั่งตะวันออก (Evening)';
      skyRoleTh = planet.id === 'venus' ? 'ดาวประจำเมือง (ช่วงหัวค่ำ ทิศตะวันตก)' : 'สังเกตได้หลังอาทิตย์ตก ทิศตะวันตก';
    } else {
      configLabelTh = 'มุมห่างฝั่งตะวันตก (Morning)';
      skyRoleTh = planet.id === 'venus' ? 'ดาวประกายพรึก (ช่วงเช้ามืด ทิศตะวันออก)' : 'สังเกตได้ก่อนอาทิตย์ขึ้น ทิศตะวันออก';
    }
  } else {
    if (elongDeg >= 170) {
      configKey = 'opposition';
      configLabelTh = 'ตำแหน่งตรงข้าม (Opposition)';
      skyRoleTh = 'ขึ้นขอบฟ้าตะวันออกตอนอาทิตย์ตก สว่างและใหญ่สุด';
    } else if (elongDeg <= 10) {
      configKey = 'conjunction';
      configLabelTh = 'ตำแหน่งร่วมทิศ (Conjunction)';
      skyRoleTh = 'อยู่หลังดวงอาทิตย์ มองไม่เห็นในช่วงกลางคืน';
    } else if (Math.abs(elongDeg - 90) <= 5) {
      configKey = elongSignedDeg >= 0 ? 'east-quadrature' : 'west-quadrature';
      configLabelTh = elongSignedDeg >= 0 ? 'ตั้งฉากตะวันออก (East Quadrature)' : 'ตั้งฉากตะวันตก (West Quadrature)';
      skyRoleTh = elongSignedDeg >= 0 ? 'อยู่สูงสุดทิศใต้ตอนอาทิตย์ตก' : 'อยู่สูงสุดทิศใต้ตอนอาทิตย์ขึ้น';
    } else if (elongSignedDeg >= 0) {
      configLabelTh = 'ท้องฟ้ายามค่ำ (ทิศตะวันตก–ใต้)';
      skyRoleTh = 'สังเกตได้ดีช่วงหัวค่ำถึงดึก';
    } else {
      configLabelTh = 'ท้องฟ้ายามเช้า (ทิศตะวันออก–ใต้)';
      skyRoleTh = 'สังเกตได้ดีช่วงดึกถึงเช้ามืด';
    }
  }

  const isInHabitableZone = rP >= SOLAR_HZ_BOUNDS.innerAu && rP <= SOLAR_HZ_BOUNDS.outerAu;

  return {
    planet,
    earthLonDeg: eLon,
    planetLonDeg: pLon,
    relPhaseDeg: relPhase,
    earthPos: { x: earthX, y: earthY },
    planetPos: { x: planetX, y: planetY },
    deltaAu,
    rAu: rP,
    elongDeg,
    elongSignedDeg,
    maxElongDeg,
    phaseAngleDeg,
    illuminatedFrac,
    angularDiamArcsec,
    configKey,
    configLabelTh,
    skyRoleTh,
    isInHabitableZone
  };
}

/**
 * Returns the exact phase offset (planetLon - earthLon) for quick-jump configuration buttons.
 */
export function getConfigSnapOffsetDeg(planetId, configKey) {
  const p = getPlanetById(planetId);
  if (p.type === 'inferior') {
    const phiMax = Math.acos(clamp(p.aAu, 0, 1)) * RAD2DEG;
    if (configKey === 'inferior-conjunction') return 0;
    if (configKey === 'superior-conjunction') return 180;
    if (configKey === 'greatest-east') return -phiMax;
    if (configKey === 'greatest-west') return phiMax;
    return -phiMax * 0.6;
  }
  const cosQ = clamp(1 / p.aAu, -1, 1);
  const quadPhase = Math.acos(cosQ) * RAD2DEG;
  if (configKey === 'opposition') return 0;
  if (configKey === 'conjunction') return 180;
  if (configKey === 'east-quadrature') return -quadPhase;
  if (configKey === 'west-quadrature') return quadPhase;
  return -30;
}

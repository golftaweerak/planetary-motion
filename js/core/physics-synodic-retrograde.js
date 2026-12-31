/**
 * Planetary Motion Lab — Sidereal vs Synodic Period & Apparent Retrograde Motion
 * Pure DOM-free ES Module (zero external dependencies).
 */

import { getPlanetById, DEG2RAD, RAD2DEG, wrapDeg360, wrapDeg180 } from './physics-configurations.js?v=13';

export const EARTH_PERIOD_YR = 1.0;
export const EARTH_PERIOD_DAYS = 365.25636;

export function solveSynodicPeriod(planetId = 'mars') {
  const planet = getPlanetById(planetId);
  const pYr = planet.pYr;
  const pDays = planet.pDays;

  if (planet.id === 'earth') {
    return {
      planet, siderealYr: 1, siderealDays: EARTH_PERIOD_DAYS,
      synodicYr: Infinity, synodicDays: Infinity,
      relOmegaDegPerDay: 0, stationaryPsiDeg: 0, retrogradeDurationDays: 0
    };
  }

  const invS = Math.abs(1 / EARTH_PERIOD_YR - 1 / pYr);
  const synodicYr = 1 / invS;
  const synodicDays = synodicYr * EARTH_PERIOD_DAYS;
  const omegaE = 360 / EARTH_PERIOD_DAYS;
  const omegaP = 360 / pDays;
  const relOmegaDegPerDay = Math.abs(omegaE - omegaP);

  const r1 = Math.min(1.0, planet.aAu);
  const r2 = Math.max(1.0, planet.aAu);
  const s = Math.sqrt(r1 * r2);
  const cosPsi = Math.max(-1, Math.min(1, s / (r1 - s + r2)));
  const stationaryPsiDeg = Math.acos(cosPsi) * RAD2DEG;
  const retrogradeDurationDays = (2 * stationaryPsiDeg) / relOmegaDegPerDay;

  return {
    planet,
    siderealYr: pYr,
    siderealDays: pDays,
    synodicYr,
    synodicDays,
    omegaEarthDegPerDay: omegaE,
    omegaPlanetDegPerDay: omegaP,
    relOmegaDegPerDay,
    stationaryPsiDeg,
    retrogradeDurationDays
  };
}

function sampleHelioPos(planet, day, incScale = 1.0) {
  const omegaP = (Math.PI * 2) / planet.pDays;
  const theta = omegaP * day;
  const incRad = planet.incDeg * incScale * DEG2RAD;
  const omegaNode = -25 * DEG2RAD;
  const u = theta - omegaNode;
  const cosO = Math.cos(omegaNode);
  const sinO = Math.sin(omegaNode);
  const cosU = Math.cos(u);
  const sinU = Math.sin(u);
  const cosI = Math.cos(incRad);
  const sinI = Math.sin(incRad);
  const r = planet.aAu;
  return {
    x: r * (cosO * cosU - sinO * sinU * cosI),
    y: r * (sinO * cosU + cosO * sinU * cosI),
    z: r * (sinU * sinI)
  };
}

function sampleGeoCoords(planet, day, incScale = 1.0) {
  const omegaE = (Math.PI * 2) / EARTH_PERIOD_DAYS;
  const tE = omegaE * day;
  const eX = Math.cos(tE);
  const eY = Math.sin(tE);
  const p = sampleHelioPos(planet, day, incScale);
  const dx = p.x - eX;
  const dy = p.y - eY;
  const dz = p.z;
  const distXY = Math.max(1e-6, Math.hypot(dx, dy));
  const lonDeg = wrapDeg360(Math.atan2(dy, dx) * RAD2DEG);
  const latDeg = Math.atan2(dz, distXY) * RAD2DEG;
  return { day, lonDeg, latDeg, earthX: eX, earthY: eY, planetX: p.x, planetY: p.y, planetZ: p.z };
}

/**
 * Traces apparent ecliptic longitude & latitude.
 * Supports unbounded `currentDay` with a smooth rolling trail window (`rolling: true`)
 * so continuous animation never wipes or snaps back to t = 0.
 */
export function computeRetrogradeTrack({
  planetId = 'mars',
  currentDay = 0,
  spanDays = null,
  steps = 120,
  incScale = 2.0,
  rolling = false
} = {}) {
  const syn = solveSynodicPeriod(planetId);
  const planet = syn.planet;
  const fullSpan = spanDays !== null
    ? spanDays
    : Math.max(120, Math.min(520, syn.retrogradeDurationDays * 3.7));
  const tStart = rolling ? currentDay - fullSpan * 0.85 : -fullSpan * 0.5;
  const tEnd = rolling ? currentDay + fullSpan * 0.15 : fullSpan * 0.5;
  const dt = (tEnd - tStart) / steps;

  const raw = [];
  for (let i = 0; i <= steps; i += 1) {
    raw.push(sampleGeoCoords(planet, tStart + i * dt, incScale));
  }

  const points = [];
  let unwrapped = raw[0].lonDeg;
  for (let i = 0; i < raw.length; i += 1) {
    if (i > 0) {
      unwrapped += wrapDeg180(raw[i].lonDeg - raw[i - 1].lonDeg);
    }
    points.push({ ...raw[i], unwrappedLonDeg: unwrapped, dLonDt: 0, isRetrograde: false });
  }

  const stationaryIndices = [];
  for (let i = 0; i < points.length; i += 1) {
    if (i === 0) {
      points[i].dLonDt = (points[1].unwrappedLonDeg - points[0].unwrappedLonDeg) / dt;
    } else if (i === points.length - 1) {
      points[i].dLonDt = (points[i].unwrappedLonDeg - points[i - 1].unwrappedLonDeg) / dt;
    } else {
      points[i].dLonDt = (points[i + 1].unwrappedLonDeg - points[i - 1].unwrappedLonDeg) / (2 * dt);
    }
    points[i].isRetrograde = points[i].dLonDt < 0;
  }

  for (let i = 1; i < points.length; i += 1) {
    if (points[i - 1].isRetrograde !== points[i].isRetrograde) {
      stationaryIndices.push(i);
    }
  }

  let currentIndex = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < points.length; i += 1) {
    const d = Math.abs(points[i].day - currentDay);
    if (d < bestDiff) {
      bestDiff = d;
      currentIndex = i;
    }
  }

  return {
    planet,
    synodic: syn,
    points,
    stationaryIndices,
    currentIndex,
    tStart,
    tEnd
  };
}

export function solveSynodicAtDay({ planetId = 'mars', day = 0 } = {}) {
  const syn = solveSynodicPeriod(planetId);
  const t = Number(day) || 0;
  const g0 = sampleGeoCoords(syn.planet, t, 1.0);
  const gp = sampleGeoCoords(syn.planet, t + 0.25, 1.0);
  const dLonDt = wrapDeg180(gp.lonDeg - g0.lonDeg) / 0.25;
  const chaseAngleDeg = wrapDeg180((syn.omegaEarthDegPerDay - syn.omegaPlanetDegPerDay) * t);
  const synodicCycles = Number.isFinite(syn.synodicDays) ? t / syn.synodicDays : 0;

  return {
    planet: syn.planet,
    synodic: syn,
    day: t,
    earthPos: { x: g0.earthX, y: g0.earthY },
    planetPos: { x: g0.planetX, y: g0.planetY },
    lonDeg: g0.lonDeg,
    latDeg: g0.latDeg,
    dLonDtDegPerDay: dLonDt,
    isRetrograde: dLonDt < 0,
    chaseAngleDeg,
    synodicCycles
  };
}

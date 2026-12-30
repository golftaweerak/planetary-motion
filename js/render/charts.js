/**
 * Planetary Motion Lab — Mode 5 Synchronized Live Analytical Charts (4 Charts)
 * Uses share/physics-charts-core.js with numeric ticks, >=10% headroom & live state dots.
 */

import { prepChartCanvas, getChartPalette, drawChartFrame, drawSeriesCurve } from '../../share/physics-charts-core.js?v=10';
import { solveAxialSeasons } from '../core/physics-axial-time.js?v=1';
import { SOLAR_SYSTEM_PLANETS, solvePlanetaryConfiguration } from '../core/physics-configurations.js?v=1';
import { computeRetrogradeTrack, solveSynodicPeriod } from '../core/physics-synodic-retrograde.js?v=1';
import { solveOrbitState } from '../core/physics-kepler.js?v=1';

export function renderLiveCharts(state, isDark = true) {
  const pal = getChartPalette(isDark);

  // Chart 1: Daylight Hours (h) & Solar Declination across 365 days
  const c1 = prepChartCanvas('pmChartDaylight', 280, 190);
  if (c1) {
    const { ctx, w, h } = c1;
    const ptsDay = [];
    const ptsDec = [];
    for (let d = 1; d <= 365; d += 4) {
      const s = solveAxialSeasons({ dayOfYear: d, latDeg: state.latDeg, tiltDeg: state.tiltDeg });
      ptsDay.push({ x: d, y: s.dayHours });
      ptsDec.push({ x: d, y: 12 + (s.declinationDeg / 90) * 12 });
    }
    const cur = solveAxialSeasons({ dayOfYear: state.dayOfYear, latDeg: state.latDeg, tiltDeg: state.tiltDeg });
    const frame = drawChartFrame(ctx, w, h, {
      xMin: 1, xMax: 365, yMin: 0, yMax: 26,
      xLabel: 'วันในปี', yLabel: 'กลางวัน (ชม.)',
      xTicks: 4, yTicks: 4,
      xFormat: (v) => String(Math.round(v)),
      yFormat: (v) => `${Math.round(v)}`,
      pal
    });
    drawSeriesCurve(ctx, frame, ptsDay, { color: pal.ek, lineWidth: 2.3, markerPt: { x: state.dayOfYear, y: cur.dayHours } });
    drawSeriesCurve(ctx, frame, ptsDec, { color: pal.p, lineWidth: 1.5, dashed: true });
  }

  // Chart 2: Elongation |ε|(t) & Illuminated Phase k(t) over 1 Synodic Cycle
  const c2 = prepChartCanvas('pmChartElongPhase', 280, 190);
  if (c2) {
    const { ctx, w, h } = c2;
    const syn = solveSynodicPeriod(state.configPlanetId);
    const maxY = Math.max(55, Math.min(198, syn.planet.type === 'inferior' ? 60 : 198));
    const ptsE = [];
    const ptsK = [];
    for (let i = 0; i <= 72; i += 1) {
      const offset = -180 + (i / 72) * 360;
      const cfg = solvePlanetaryConfiguration({ planetId: state.configPlanetId, earthLonDeg: 0, phaseOffsetDeg: offset });
      ptsE.push({ x: offset, y: cfg.elongDeg });
      ptsK.push({ x: offset, y: cfg.illuminatedFrac * (maxY * 0.9) });
    }
    const cur = solvePlanetaryConfiguration({ planetId: state.configPlanetId, earthLonDeg: 0, phaseOffsetDeg: state.configPhaseOffsetDeg });
    const frame = drawChartFrame(ctx, w, h, {
      xMin: -180, xMax: 180, yMin: 0, yMax: maxY,
      xLabel: 'มุมเฟส (°)', yLabel: 'ε (°) / k',
      xTicks: 4, yTicks: 4,
      xFormat: (v) => `${Math.round(v)}°`,
      yFormat: (v) => `${Math.round(v)}`,
      pal
    });
    drawSeriesCurve(ctx, frame, ptsE, { color: pal.es, lineWidth: 2.2, markerPt: { x: state.configPhaseOffsetDeg, y: cur.elongDeg } });
    drawSeriesCurve(ctx, frame, ptsK, { color: pal.ep, lineWidth: 1.7, dashed: true });
  }

  // Chart 3: Apparent Ecliptic Longitude λ(t) highlighting Retrograde Interval
  const c3 = prepChartCanvas('pmChartRetrograde', 280, 190);
  if (c3) {
    const { ctx, w, h } = c3;
    const track = computeRetrogradeTrack({ planetId: state.synodicPlanetId, currentDay: state.synodicDay, steps: 96, incScale: 1.0 });
    const vals = track.points.map((pt) => pt.unwrappedLonDeg);
    const minY = Math.min(...vals) - 6;
    const maxY = Math.max(...vals) + 6;
    const frame = drawChartFrame(ctx, w, h, {
      xMin: track.tStart, xMax: track.tEnd, yMin: minY, yMax: maxY,
      xLabel: 'วันเทียบ Opposition', yLabel: 'λ (°)',
      xTicks: 4, yTicks: 4,
      xFormat: (v) => `${Math.round(v)}`,
      yFormat: (v) => `${Math.round(v)}°`,
      pal
    });
    const proPts = track.points.map((pt) => ({ x: pt.day, y: pt.unwrappedLonDeg }));
    const curPt = track.points[track.currentIndex] || track.points[0];
    drawSeriesCurve(ctx, frame, proPts, { color: pal.p, lineWidth: 2.0, markerPt: { x: curPt.day, y: curPt.unwrappedLonDeg } });
    const retPts = track.points.filter((pt) => pt.isRetrograde).map((pt) => ({ x: pt.day, y: pt.unwrappedLonDeg }));
    if (retPts.length >= 2) {
      drawSeriesCurve(ctx, frame, retPts, { color: pal.mg, lineWidth: 3.0 });
    }
  }

  // Chart 4: Log-Log Kepler's 3rd Law (log10 P vs log10 a, slope 3/2) + live orbit dot
  const c4 = prepChartCanvas('pmChartKepler', 280, 190);
  if (c4) {
    const { ctx, w, h } = c4;
    const linePts = [
      { x: Math.log10(0.3), y: 1.5 * Math.log10(0.3) },
      { x: Math.log10(35), y: 1.5 * Math.log10(35) }
    ];
    const cur = solveOrbitState({ aAu: state.orbitAAu, e: state.orbitEcc, meanAnomalyDeg: state.orbitMeanDeg });
    const frame = drawChartFrame(ctx, w, h, {
      xMin: -0.55, xMax: 1.65, yMin: -0.85, yMax: 2.55,
      xLabel: 'log₁₀ a (AU)', yLabel: 'log₁₀ P (ปี)',
      xTicks: 4, yTicks: 4,
      xFormat: (v) => v.toFixed(1),
      yFormat: (v) => v.toFixed(1),
      pal
    });
    drawSeriesCurve(ctx, frame, linePts, { color: pal.total, lineWidth: 2.0 });

    // Solar system planets along slope 3/2
    for (const pl of SOLAR_SYSTEM_PLANETS) {
      const px = frame.toX(Math.log10(pl.aAu));
      const py = frame.toY(Math.log10(pl.pYr));
      ctx.fillStyle = isDark ? pl.colorDark : pl.colorLight;
      ctx.beginPath(); ctx.arc(px, py, 3.6, 0, Math.PI * 2); ctx.fill();
    }
    // Live orbit dot
    const lx = frame.toX(Math.log10(cur.aAu));
    const ly = frame.toY(Math.log10(cur.periodYr));
    ctx.fillStyle = pal.ek;
    ctx.beginPath(); ctx.arc(lx, ly, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = pal.ink; ctx.lineWidth = 1.2; ctx.stroke();
  }
}

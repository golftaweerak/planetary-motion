/**
 * Planetary Motion Lab — Compact Contextual Mini-Chart in Stage View
 */

import { prepChartCanvas, getChartPalette, drawChartFrame, drawSeriesCurve } from '../../share/physics-charts-core.js?v=10';
import { solveAxialSeasons } from '../core/physics-axial-time.js?v=1';
import { solvePlanetaryConfiguration } from '../core/physics-configurations.js?v=1';
import { computeRetrogradeTrack } from '../core/physics-synodic-retrograde.js?v=1';
import { solveOrbitState } from '../core/physics-kepler.js?v=1';

export function renderMiniChart(canvasEl, state, isDark = true) {
  const prep = prepChartCanvas(canvasEl, 190, 96);
  if (!prep) return;
  const { ctx, w, h } = prep;
  const pal = getChartPalette(isDark);
  const mode = state.activeMode || 'mode1';

  if (mode === 'mode1') {
    const pts = [];
    for (let d = 1; d <= 365; d += 10) {
      pts.push({ x: d, y: solveAxialSeasons({ dayOfYear: d, latDeg: state.latDeg, tiltDeg: state.tiltDeg }).dayHours });
    }
    const cur = solveAxialSeasons({ dayOfYear: state.dayOfYear, latDeg: state.latDeg, tiltDeg: state.tiltDeg });
    const frame = drawChartFrame(ctx, w, h, {
      pad: { l: 28, r: 8, t: 12, b: 20 }, xMin: 1, xMax: 365, yMin: 0, yMax: 24,
      xTicks: 2, yTicks: 2, xFormat: (v) => String(Math.round(v)), yFormat: (v) => String(Math.round(v)), pal
    });
    drawSeriesCurve(ctx, frame, pts, { color: pal.ek, lineWidth: 2, markerPt: { x: state.dayOfYear, y: cur.dayHours } });
    return;
  }

  if (mode === 'mode2') {
    const pts = [];
    for (let i = 0; i <= 40; i += 1) {
      const off = -180 + (i / 40) * 360;
      pts.push({ x: off, y: solvePlanetaryConfiguration({ planetId: state.configPlanetId, phaseOffsetDeg: off }).elongDeg });
    }
    const cur = solvePlanetaryConfiguration({ planetId: state.configPlanetId, phaseOffsetDeg: state.configPhaseOffsetDeg });
    const frame = drawChartFrame(ctx, w, h, {
      pad: { l: 30, r: 8, t: 12, b: 20 }, xMin: -180, xMax: 180, yMin: 0, yMax: cur.planet.type === 'inferior' ? 56 : 190,
      xTicks: 2, yTicks: 2, xFormat: (v) => `${Math.round(v)}`, yFormat: (v) => `${Math.round(v)}`, pal
    });
    drawSeriesCurve(ctx, frame, pts, { color: pal.es, lineWidth: 2, markerPt: { x: state.configPhaseOffsetDeg, y: cur.elongDeg } });
    return;
  }

  if (mode === 'mode3') {
    const tr = computeRetrogradeTrack({ planetId: state.synodicPlanetId, currentDay: state.synodicDay, steps: 48, incScale: 1.0 });
    const vals = tr.points.map((pt) => pt.unwrappedLonDeg);
    const frame = drawChartFrame(ctx, w, h, {
      pad: { l: 32, r: 8, t: 12, b: 20 }, xMin: tr.tStart, xMax: tr.tEnd, yMin: Math.min(...vals) - 4, yMax: Math.max(...vals) + 4,
      xTicks: 2, yTicks: 2, xFormat: (v) => `${Math.round(v)}`, yFormat: (v) => `${Math.round(v)}`, pal
    });
    const cur = tr.points[tr.currentIndex] || tr.points[0];
    drawSeriesCurve(ctx, frame, tr.points.map((pt) => ({ x: pt.day, y: pt.unwrappedLonDeg })), { color: pal.p, lineWidth: 2, markerPt: { x: cur.day, y: cur.unwrappedLonDeg } });
    return;
  }

  const pts = [];
  for (let i = 0; i <= 36; i += 1) {
    const mDeg = (i / 36) * 360;
    const o = solveOrbitState({ aAu: state.orbitAAu, e: state.orbitEcc, meanAnomalyDeg: mDeg });
    pts.push({ x: mDeg, y: o.speedKms });
  }
  const cur = solveOrbitState({ aAu: state.orbitAAu, e: state.orbitEcc, meanAnomalyDeg: state.orbitMeanDeg });
  const maxV = Math.max(40, cur.vPeriKms * 1.15);
  const frame = drawChartFrame(ctx, w, h, {
    pad: { l: 30, r: 8, t: 12, b: 20 }, xMin: 0, xMax: 360, yMin: 0, yMax: maxV,
    xTicks: 2, yTicks: 2, xFormat: (v) => `${Math.round(v)}`, yFormat: (v) => `${Math.round(v)}`, pal
  });
  drawSeriesCurve(ctx, frame, pts, { color: pal.ep, lineWidth: 2, markerPt: { x: state.orbitMeanDeg, y: cur.speedKms } });
}

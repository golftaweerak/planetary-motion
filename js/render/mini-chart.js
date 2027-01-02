/**
 * Planetary Motion Lab — Compact Contextual Mini-Chart in Stage View (v2)
 * Exact dayOfYear X-axis sync (1 ม.ค.=1, 21 มิ.ย.=172, 31 ธ.ค.=365) & Thai axis units.
 */

import { prepChartCanvas, getChartPalette, drawChartFrame, drawSeriesCurve } from '../../share/physics-charts-core.js?v=13';
import { solveAxialSeasons, solveEquationOfTime } from '../core/physics-axial-time.js?v=19';
import { solvePlanetaryConfiguration } from '../core/physics-configurations.js?v=19';
import { computeRetrogradeTrack } from '../core/physics-synodic-retrograde.js?v=19';
import { solveOrbitState, solveHohmannTransfer } from '../core/physics-kepler.js?v=19';

/**
 * Pure data builder exported for unit tests (exact axis & marker alignment).
 */
export function computeMiniChartSeries(state) {
  const mode = state?.activeMode || 'mode1';

  if (mode === 'mode1') {
    if (state.mode1SubView === '1B' && state.mode1bKind === 'solar-sidereal') {
      const pts = [];
      for (let d = 1; d <= 365; d += 7) {
        pts.push({ x: d, y: solveEquationOfTime(d, state.tiltDeg).eotMin });
      }
      const dayClamped = ((Number(state.dayOfYear) - 1) % 365 + 365) % 365 + 1;
      const cur = solveEquationOfTime(dayClamped, state.tiltDeg);
      return {
        mode,
        xMin: 1, xMax: 365, yMin: -20, yMax: 22,
        xLabel: 'วันในรอบปี (1=ม.ค. 365=ธ.ค.)',
        yLabel: 'สมการเวลา (นาที)',
        pts,
        markerPt: { x: dayClamped, y: cur.eotMin },
        colorKey: 'es'
      };
    }
    const pts = [];
    for (let d = 1; d <= 365; d += 7) {
      pts.push({ x: d, y: solveAxialSeasons({ dayOfYear: d, latDeg: state.latDeg, tiltDeg: state.tiltDeg }).dayHours });
    }
    if (pts[pts.length - 1].x !== 365) {
      pts.push({ x: 365, y: solveAxialSeasons({ dayOfYear: 365, latDeg: state.latDeg, tiltDeg: state.tiltDeg }).dayHours });
    }
    const dayClamped = ((Number(state.dayOfYear) - 1) % 365 + 365) % 365 + 1;
    const cur = solveAxialSeasons({ dayOfYear: dayClamped, latDeg: state.latDeg, tiltDeg: state.tiltDeg });
    return {
      mode,
      xMin: 1,
      xMax: 365,
      yMin: 0,
      yMax: 26.5,
      xLabel: 'วันในรอบปี (1=ม.ค. 365=ธ.ค.)',
      yLabel: 'กลางวัน (ชม.)',
      pts,
      markerPt: { x: dayClamped, y: cur.dayHours },
      colorKey: 'ek'
    };
  }

  if (mode === 'mode2') {
    const pts = [];
    for (let i = 0; i <= 48; i += 1) {
      const off = -180 + (i / 48) * 360;
      pts.push({ x: off, y: solvePlanetaryConfiguration({ planetId: state.configPlanetId, phaseOffsetDeg: off }).elongDeg });
    }
    const cur = solvePlanetaryConfiguration({ planetId: state.configPlanetId, phaseOffsetDeg: state.configPhaseOffsetDeg });
    return {
      mode,
      xMin: -180,
      xMax: 180,
      yMin: 0,
      yMax: cur.planet.type === 'inferior' ? 56 : 198,
      xLabel: 'มุมสัมพัทธ์ (°)',
      yLabel: 'มุมห่าง ε (°)',
      pts,
      markerPt: { x: state.configPhaseOffsetDeg, y: cur.elongDeg },
      colorKey: 'es'
    };
  }

  if (mode === 'mode3') {
    const tr = computeRetrogradeTrack({ planetId: state.synodicPlanetId, currentDay: state.synodicDay, steps: 54, incScale: 1.0, rolling: true });
    const vals = tr.points.map((pt) => pt.unwrappedLonDeg);
    const cur = tr.points[tr.currentIndex] || tr.points[0];
    return {
      mode,
      xMin: tr.tStart,
      xMax: tr.tEnd,
      yMin: Math.min(...vals) - 4,
      yMax: Math.max(...vals) + 4,
      xLabel: 'วันต่อเนื่อง',
      yLabel: 'ลองจิจูด λ (°)',
      pts: tr.points.map((pt) => ({ x: pt.day, y: pt.unwrappedLonDeg })),
      markerPt: { x: cur.day, y: cur.unwrappedLonDeg },
      colorKey: 'p'
    };
  }

  if (state.mode4SubView === '4B') {
    const pts = [];
    let maxV = 40;
    for (let i = 0; i <= 32; i += 1) {
      const prog = i / 32;
      const h = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: state.hohmannTargetId, progress: prog });
      pts.push({ x: prog * 100, y: h.scSpeedKms });
      if (h.scSpeedKms > maxV) maxV = h.scSpeedKms;
    }
    const cur = solveHohmannTransfer({
      fromPlanetId: 'earth',
      toPlanetId: state.hohmannTargetId,
      progress: state.hohmannProgress,
      elapsedDays: state.hohmannElapsedDays,
      loopMode: state.hohmannLoopMode || 'coast'
    });
    return {
      mode,
      xMin: 0,
      xMax: 100,
      yMin: 0,
      yMax: maxV * 1.15,
      xLabel: 'ตำแหน่งยานบนเส้นทาง (%)',
      yLabel: 'อัตราเร็ว v (km/s)',
      pts,
      markerPt: { x: Math.min(100, (cur.progress || 0) * 100), y: cur.scSpeedKms },
      colorKey: 'total'
    };
  }

  const pts = [];
  for (let i = 0; i <= 36; i += 1) {
    const mDeg = (i / 36) * 360;
    const o = solveOrbitState({ aAu: state.orbitAAu, e: state.orbitEcc, meanAnomalyDeg: mDeg });
    pts.push({ x: mDeg, y: o.speedKms });
  }
  const cur = solveOrbitState({ aAu: state.orbitAAu, e: state.orbitEcc, meanAnomalyDeg: state.orbitMeanDeg });
  const maxV = Math.max(40, cur.vPeriKms * 1.15);
  return {
    mode,
    xMin: 0,
    xMax: 360,
    yMin: 0,
    yMax: maxV,
    xLabel: 'มุมกวาดเฉลี่ย M (°)',
    yLabel: 'อัตราเร็ว v (km/s)',
    pts,
    markerPt: { x: ((Number(state.orbitMeanDeg) % 360) + 360) % 360, y: cur.speedKms },
    colorKey: 'ep'
  };
}

export function renderMiniChart(canvasEl, state, isDark = true) {
  const prep = prepChartCanvas(canvasEl, 210, 118);
  if (!prep) return;
  const { ctx, w, h } = prep;
  const pal = getChartPalette(isDark);
  const s = computeMiniChartSeries(state);
  const frame = drawChartFrame(ctx, w, h, {
    pad: { l: 34, r: 10, t: 18, b: 30 },
    xMin: s.xMin,
    xMax: s.xMax,
    yMin: s.yMin,
    yMax: s.yMax,
    xLabel: s.xLabel,
    yLabel: s.yLabel,
    xTicks: 2,
    yTicks: 2,
    xFormat: (v) => (s.mode === 'mode1' ? (v <= 10 ? 'ม.ค.' : v >= 355 ? 'ธ.ค.' : 'ก.ค.') : `${Math.round(v)}`),
    yFormat: (v) => `${Math.round(v)}`,
    pal
  });
  drawSeriesCurve(ctx, frame, s.pts, { color: pal[s.colorKey] || pal.ek, lineWidth: 2, markerPt: s.markerPt });
}

/**
 * Planetary Motion Lab — Exact 2D Diagram Renderer (0 WebGL contexts)
 * Strict 3D = 2D mathematical parity across sub-views 1A–4B.
 * Uses share/canvas-labels.js & share/ecliptic-sky-mini.js with zero emojis & Thai fonts.
 */

import {
  solveAxialSeasons,
  solveEquationOfTime,
  computeAnalemmaPoints,
  solveSolarVsSidereal,
  solveAxialPrecession,
  POLE_STARS,
  DEG2RAD
} from '../core/physics-axial-time.js?v=1';
import {
  SOLAR_SYSTEM_PLANETS,
  SOLAR_HZ_BOUNDS,
  solvePlanetaryConfiguration
} from '../core/physics-configurations.js?v=1';
import {
  solveSynodicPeriod,
  computeRetrogradeTrack,
  solveSynodicAtDay
} from '../core/physics-synodic-retrograde.js?v=1';
import {
  solveOrbitState,
  computeEqualAreaSectors,
  solveHohmannTransfer
} from '../core/physics-kepler.js?v=1';
import {
  drawCleanLabel,
  getCleanLabelColors
} from '../../share/canvas-labels.js?v=10';
import {
  drawHorizonSkyMiniDome,
  drawEclipticZodiacBand
} from '../../share/ecliptic-sky-mini.js?v=10';

const FONT_FAMILY = "'Sarabun', 'Kanit', 'Noto Sans Thai', sans-serif";

export function resetPmOverlayRects() {
  if (typeof window !== 'undefined') window.__ggCanvasOverlayRects = [];
}

export function recordPmOverlayRect(rect) {
  if (typeof window === 'undefined' || !rect || !Number.isFinite(rect.x) || !Number.isFinite(rect.y)) return;
  if (!Array.isArray(window.__ggCanvasOverlayRects)) window.__ggCanvasOverlayRects = [];
  if (window.__ggCanvasOverlayRects.length >= 160) return;
  window.__ggCanvasOverlayRects.push({
    kind: rect.kind || 'label',
    text: String(rect.text || '').slice(0, 40),
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    w: Math.round(rect.w || 0),
    h: Math.round(rect.h || 0),
    priority: rect.priority ?? 1,
    isVectorLabel: Boolean(rect.isVectorLabel),
    ownerBounds: rect.ownerBounds || null
  });
}

function getPalette(isDark) {
  return isDark
    ? {
        bgTop: '#040918',
        bgBot: '#09152d',
        ink: '#e2e8f0',
        muted: '#94a3b8',
        accent: '#7dd3fc',
        sun: '#fde047',
        sunGlow: 'rgba(250, 204, 21, 0.35)',
        orbit: 'rgba(148, 163, 184, 0.35)',
        orbitStrong: 'rgba(125, 211, 252, 0.65)',
        hzFill: 'rgba(16, 185, 129, 0.16)',
        hzStroke: 'rgba(52, 211, 153, 0.48)',
        earth: '#38bdf8',
        dayGold: '#fbbf24',
        nightBlue: '#1e3a8a',
        retro: '#fb7185',
        pro: '#7dd3fc',
        axis: '#f8fafc',
        cardBg: '#070e20',
        cardBorder: 'rgba(125, 211, 252, 0.34)',
        halo: '#050b1ad9',
        starAlpha: 0.55
      }
    : {
        bgTop: '#eaf2fa',
        bgBot: '#d9e7f5',
        ink: '#0f172a',
        muted: '#475569',
        accent: '#075985',
        sun: '#f59e0b',
        sunGlow: 'rgba(245, 158, 11, 0.25)',
        orbit: 'rgba(51, 65, 85, 0.28)',
        orbitStrong: 'rgba(7, 89, 133, 0.62)',
        hzFill: 'rgba(5, 150, 105, 0.16)',
        hzStroke: 'rgba(4, 120, 87, 0.50)',
        earth: '#0284c7',
        dayGold: '#d97706',
        nightBlue: '#1e3a8a',
        retro: '#be123c',
        pro: '#0369a1',
        axis: '#0f172a',
        cardBg: '#ffffff',
        cardBorder: 'rgba(7, 89, 133, 0.30)',
        halo: '#f8fafce8',
        starAlpha: 0.14
      };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function drawBackdrop(ctx, w, h, isDark) {
  const p = getPalette(isDark);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, p.bgTop);
  g.addColorStop(1, p.bgBot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Subtle deterministic circular starfield (never fillRect!)
  ctx.fillStyle = isDark ? `rgba(226, 232, 240, ${p.starAlpha})` : `rgba(15, 23, 42, ${p.starAlpha})`;
  const count = 42;
  for (let i = 0; i < count; i += 1) {
    const sx = ((i * 73.13 + 19.7) % 97) / 97 * w;
    const sy = ((i * 41.71 + 11.3) % 89) / 89 * h;
    const sr = 0.7 + ((i * 17) % 10) / 11;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSunMarker(ctx, x, y, r, isDark) {
  const glow = ctx.createRadialGradient(x, y, r * 0.25, x, y, r * 2.8);
  glow.addColorStop(0, '#fef08a');
  glow.addColorStop(0.38, isDark ? 'rgba(250, 204, 21, 0.58)' : 'rgba(245, 158, 11, 0.48)');
  glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.8, 0, Math.PI * 2);
  ctx.fill();

  const disc = ctx.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
  disc.addColorStop(0, '#fffbeb');
  disc.addColorStop(0.65, '#fde047');
  disc.addColorStop(1, '#f59e0b');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawSlimArrow(ctx, x1, y1, x2, y2, color, lineWidth = 2, headLen = 9) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 6) return;
  const ux = dx / len;
  const uy = dy / len;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - ux * headLen * 0.65, y2 - uy * headLen * 0.65);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - ux * headLen - uy * headLen * 0.36, y2 - uy * headLen + ux * headLen * 0.36);
  ctx.lineTo(x2 - ux * headLen + uy * headLen * 0.36, y2 - uy * headLen - ux * headLen * 0.36);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function labelSafe(ctx, text, x, y, bounds, isDark, opts = {}) {
  const p = getPalette(isDark);
  const labelColors = getCleanLabelColors(isDark, { halo: p.halo }, { halo: p.halo });
  const res = drawCleanLabel(ctx, text, x, y, bounds, {
    isDark,
    palette: labelColors,
    fontSize: opts.fontSize ?? 11,
    tier: opts.tier ?? 'primary',
    align: opts.align ?? 'center',
    color: opts.color ?? p.ink,
    haloWidth: 3.2,
    family: FONT_FAMILY
  });
  if (res && typeof res.w === 'number') {
    const al = opts.align ?? 'center';
    const left = al === 'left' ? x : al === 'right' ? x - res.w : x - res.w * 0.5;
    recordPmOverlayRect({ kind: 'label', text, x: left, y: y - res.h * 0.5, w: res.w, h: res.h, priority: opts.tier === 'primary' ? 1 : 2 });
  }
}

/**
 * Shared opaque Day/Night split bar drawn in Mode 1A (both 3D overlay and 2D Diagram).
 */
export function drawDayNightSplitBar(ctx, rect, axialSol, isDark) {
  const p = getPalette(isDark);
  const bg = p.cardBg;
  const x = rect.x;
  const y = rect.y;
  const w = rect.w;
  const h = rect.h;

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = p.cardBorder;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  const pad = 10;
  const barX = x + pad;
  const barW = w - pad * 2;
  const barY = y + h - 18;
  const barH = 10;
  const nightFrac = Math.max(0, Math.min(1, axialSol.nightHours / 24));
  const nightW = barW * nightFrac;

  // Header readout
  ctx.font = `600 10.5px ${FONT_FAMILY}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = isDark ? '#93c5fd' : '#1e3a8a';
  ctx.fillText(`กลางคืน ${axialSol.nightLabelTh}`, barX, y + 12);

  ctx.textAlign = 'right';
  ctx.fillStyle = isDark ? '#fcd34d' : '#92400e';
  ctx.fillText(`กลางวัน ${axialSol.dayLabelTh}`, barX + barW, y + 12);

  // Split bar
  drawRoundedRect(ctx, barX, barY, barW, barH, 5);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = isDark ? '#1e3a8a' : '#1e40af';
  ctx.fillRect(barX, barY, nightW, barH);
  ctx.fillStyle = isDark ? '#f59e0b' : '#f59e0b';
  ctx.fillRect(barX + nightW, barY, barW - nightW, barH);
  ctx.restore();

  ctx.strokeStyle = isDark ? 'rgba(226, 232, 240, 0.25)' : 'rgba(15, 23, 42, 0.20)';
  ctx.lineWidth = 0.8;
  drawRoundedRect(ctx, barX, barY, barW, barH, 5);
  ctx.stroke();
  ctx.restore();
}

/**
 * Shared opaque Telescopic Phase & Apparent Size Inset (Mode 2A / 2B).
 */
export function drawTelescopicPhaseInset(ctx, rect, cfg, isDark) {
  const p = getPalette(isDark);
  ctx.save();
  drawRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
  ctx.fillStyle = p.cardBg;
  ctx.fill();
  ctx.strokeStyle = p.cardBorder;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.font = `600 10.5px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = p.accent;
  ctx.fillText(`มุมมองกล้อง (${cfg.planet.nameTh})`, rect.x + rect.w * 0.5, rect.y + 14);

  const cx = rect.x + rect.w * 0.5;
  const cy = rect.y + rect.h * 0.50;
  // Scale apparent disc visibly based on angularDiamArcsec
  const maxR = Math.min(rect.w * 0.28, rect.h * 0.28);
  const discR = Math.max(8, Math.min(maxR, 8 + Math.sqrt(Math.max(1, cfg.angularDiamArcsec)) * 3.1));

  // Unlit sphere
  ctx.fillStyle = isDark ? '#172033' : '#cbd5e1';
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.fill();

  // Lit phase crescent / gibbous / full
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.clip();

  const k = cfg.illuminatedFrac;
  const litOnRight = cfg.elongSignedDeg >= 0; // Evening planet lit from Sun on the West/right side in sky
  const litCol = isDark ? cfg.planet.colorDark : cfg.planet.colorLight;

  if (k > 0.02) {
    ctx.fillStyle = litCol;
    // Half disc facing Sun
    ctx.beginPath();
    if (litOnRight) {
      ctx.arc(cx, cy, discR, -Math.PI / 2, Math.PI / 2, false);
    } else {
      ctx.arc(cx, cy, discR, Math.PI / 2, (Math.PI * 3) / 2, false);
    }
    ctx.closePath();
    ctx.fill();

    // Terminator ellipse
    const termRx = Math.abs(Math.cos(cfg.phaseAngleDeg * DEG2RAD)) * discR;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(0.5, termRx), discR, 0, 0, Math.PI * 2);
    ctx.fillStyle = k >= 0.5 ? litCol : (isDark ? '#172033' : '#cbd5e1');
    ctx.fill();
  }
  ctx.restore();

  ctx.strokeStyle = isDark ? 'rgba(226, 232, 240, 0.35)' : 'rgba(15, 23, 42, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.font = `600 10px ${FONT_FAMILY}`;
  ctx.fillStyle = p.ink;
  ctx.fillText(`ส่วนสว่าง ${(k * 100).toFixed(0)}% • ${cfg.angularDiamArcsec.toFixed(1)}"`, cx, rect.y + rect.h - 14);
  ctx.restore();
}

function drawEarthWithLatArc(ctx, ex, ey, r, axialSol, isDark, showLabels, bounds) {
  const p = getPalette(isDark);
  const tiltRad = axialSol.tiltDeg * DEG2RAD;
  const axLen = r * 1.75;
  // North pole unit vector in 2D side-on / oblique view: leans +X by sin(tilt)
  const nx = Math.sin(tiltRad);
  const ny = -Math.cos(tiltRad);

  ctx.save();
  // Night/Day shaded globe
  const sunOnLeft = Math.cos(axialSol.earthOrbitAngleDeg * DEG2RAD) < 0;
  ctx.fillStyle = isDark ? '#0f1f3d' : '#1e3a5f';
  ctx.beginPath();
  ctx.arc(ex, ey, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(ex, ey, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = isDark ? '#38bdf8' : '#0284c7';
  ctx.beginPath();
  ctx.arc(ex + (sunOnLeft ? -r * 0.22 : r * 0.22), ey, r, sunOnLeft ? Math.PI * 0.5 : -Math.PI * 0.5, sunOnLeft ? Math.PI * 1.5 : Math.PI * 0.5, false);
  ctx.fill();
  ctx.restore();

  // Glowing observer latitude band split into Gold (Day) and Cobalt (Night)
  const latRad = axialSol.latDeg * DEG2RAD;
  const bandOff = Math.sin(latRad) * r * 0.86;
  const bandHalf = Math.cos(latRad) * r * 0.96;
  const bcx = ex + nx * bandOff;
  const bcy = ey + ny * bandOff;
  // Axis perpendicular vector
  const px = Math.cos(tiltRad);
  const py = Math.sin(tiltRad);

  const dayFrac = axialSol.dayHours / 24;
  // Split segment visually so student sees Gold day arc vs Cobalt night arc
  const sx1 = bcx - px * bandHalf;
  const sy1 = bcy - py * bandHalf;
  const sx2 = bcx + px * bandHalf;
  const sy2 = bcy + py * bandHalf;
  const midFrac = sunOnLeft ? dayFrac : 1 - dayFrac;
  const mx = sx1 + (sx2 - sx1) * midFrac;
  const my = sy1 + (sy2 - sy1) * midFrac;

  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.strokeStyle = sunOnLeft ? p.dayGold : p.nightBlue;
  ctx.beginPath(); ctx.moveTo(sx1, sy1); ctx.lineTo(mx, my); ctx.stroke();
  ctx.strokeStyle = sunOnLeft ? p.nightBlue : p.dayGold;
  ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(sx2, sy2); ctx.stroke();

  // Axis arrow (strict parallelism)
  drawSlimArrow(ctx, ex - nx * axLen * 0.72, ey - ny * axLen * 0.72, ex + nx * axLen, ey + ny * axLen, isDark ? '#f8fafc' : '#0f172a', 2.0, 8);
  if (showLabels) {
    labelSafe(ctx, 'N', ex + nx * (axLen + 11), ey + ny * (axLen + 11), bounds, isDark, { fontSize: 10, tier: 'secondary' });
  }
  ctx.restore();
}

export function renderDiagram2D(ctx, w, h, state, isDark = true) {
  if (!ctx || w < 100 || h < 80) return;
  resetPmOverlayRects();
  const p = getPalette(isDark);
  const showLabels = state.layers?.showLabels !== false;
  const showVectors = state.layers?.showVectors !== false;
  const showHz = state.showHzBand !== false && state.layers?.showHzBand !== false;
  const bounds = { minX: 12, maxX: w - 12, minY: 62, maxY: h - 72 };
  const isNarrow = w < 640;

  drawBackdrop(ctx, w, h, isDark);

  const activeMode = state.activeMode || 'mode1';
  const sub = activeMode === 'mode1' ? state.mode1SubView
    : activeMode === 'mode2' ? state.mode2SubView
    : activeMode === 'mode3' ? state.mode3SubView
    : state.mode4SubView;

  if (sub === '1A') {
    const axial = solveAxialSeasons({ dayOfYear: state.dayOfYear, latDeg: state.latDeg, tiltDeg: state.tiltDeg });
    const cx = w * 0.5;
    const cy = h * 0.50;
    const rx = Math.min(w * 0.34, 240);
    const ry = Math.min(h * 0.22, 118);

    // Orbit ellipse
    ctx.strokeStyle = p.orbit;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Equinox/Solstice ticks
    const marks = [
      { ang: 0, label: '21 ธ.ค.' },
      { ang: 90, label: '20 มี.ค.' },
      { ang: 180, label: '21 มิ.ย.' },
      { ang: 270, label: '23 ก.ย.' }
    ];
    for (const m of marks) {
      const a = m.ang * DEG2RAD;
      const mx = cx + rx * Math.cos(a);
      const my = cy + ry * Math.sin(a);
      ctx.fillStyle = p.muted;
      ctx.beginPath(); ctx.arc(mx, my, 3, 0, Math.PI * 2); ctx.fill();
      if (showLabels) {
        labelSafe(ctx, m.label, cx + (rx + 30) * Math.cos(a), cy + (ry + 22) * Math.sin(a), bounds, isDark, { fontSize: 10, tier: 'secondary', color: p.muted });
      }
    }

    drawSunMarker(ctx, cx, cy, 24, isDark);
    if (showLabels) labelSafe(ctx, 'ดวงอาทิตย์', cx, cy + 40, bounds, isDark, { fontSize: 10.5, tier: 'secondary' });

    // Current Earth position
    const ang = (axial.solarLonDeg + 90) * DEG2RAD;
    const ex = cx + rx * Math.cos(ang);
    const ey = cy + ry * Math.sin(ang);
    drawEarthWithLatArc(ctx, ex, ey, isNarrow ? 22 : 28, axial, isDark, showLabels, bounds);
    if (showLabels) {
      labelSafe(ctx, `โลก (${axial.dateTh}) • ε=${axial.tiltDeg.toFixed(1)}°`, ex, ey + (isNarrow ? 38 : 44), bounds, isDark, { fontSize: 10.5, color: p.accent });
    }

    // Prominent Day/Night split bar positioned in clear top-center band on wider screens
    if (w >= 760) {
      const barW = Math.min(w - 60, 360);
      drawDayNightSplitBar(ctx, { x: (w - barW) * 0.5, y: 68, w: barW, h: 46 }, axial, isDark);
    }
    return;
  }

  if (sub === '1B') {
    if (state.mode1bKind === 'precession') {
      const prec = solveAxialPrecession({ yearsOffset: state.precessionYears, tiltDeg: state.tiltDeg });
      const cx = w * 0.5;
      const cy = h * 0.55;
      const coneH = Math.min(h * 0.34, 175);
      const coneR = coneH * Math.tan(Math.min(40, prec.coneRadiusDeg) * DEG2RAD) * 1.15;

      // Translucent precession cone
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy + 42);
      ctx.lineTo(cx - coneR, cy - coneH);
      ctx.lineTo(cx + coneR, cy - coneH);
      ctx.closePath();
      ctx.fillStyle = isDark ? 'rgba(125, 211, 252, 0.14)' : 'rgba(7, 89, 133, 0.11)';
      ctx.fill();
      ctx.strokeStyle = isDark ? 'rgba(125, 211, 252, 0.42)' : 'rgba(7, 89, 133, 0.38)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Top precession circle
      ctx.beginPath();
      ctx.ellipse(cx, cy - coneH, coneR, coneR * 0.30, 0, 0, Math.PI * 2);
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Pole stars along top ring
      for (const ps of POLE_STARS) {
        if (!['polaris', 'vega', 'thuban'].includes(ps.id)) continue;
        const a = (ps.cycleDeg - 90) * DEG2RAD;
        const sx = cx + coneR * Math.cos(a);
        const sy = cy - coneH + coneR * 0.30 * Math.sin(a);
        ctx.fillStyle = ps.id === prec.nearestPoleStar.id ? '#fde047' : p.muted;
        ctx.beginPath(); ctx.arc(sx, sy, ps.id === prec.nearestPoleStar.id ? 5 : 3.2, 0, Math.PI * 2); ctx.fill();
        if (showLabels) labelSafe(ctx, ps.nameEn, sx, sy - 14, bounds, isDark, { fontSize: 10, tier: 'secondary' });
      }

      // Live rotating Earth axis
      const aNow = (prec.precessionAngleDeg - 90) * DEG2RAD;
      const tipX = cx + coneR * Math.cos(aNow);
      const tipY = cy - coneH + coneR * 0.30 * Math.sin(aNow);
      ctx.fillStyle = p.earth;
      ctx.beginPath(); ctx.arc(cx, cy + 42, 32, 0, Math.PI * 2); ctx.fill();
      drawSlimArrow(ctx, cx, cy + 42, tipX, tipY, isDark ? '#fde047' : '#b45309', 2.4, 10);

      // NEP vertical dashed line
      ctx.strokeStyle = p.muted;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(cx, cy + 42); ctx.lineTo(cx, cy - coneH - 18); ctx.stroke();
      ctx.setLineDash([]);
      if (showLabels) {
        labelSafe(ctx, 'NEP', cx, cy - coneH - 28, bounds, isDark, { fontSize: 10, tier: 'secondary' });
        labelSafe(ctx, `ค.ศ. ${prec.calendarYear} • ใกล้ ${prec.nearestPoleStar.nameEn} (P = 25,772 ปี)`, cx, cy + 92, bounds, isDark, { fontSize: 11, color: p.accent });
      }
      ctx.restore();
      return;
    }

    // 1B Solar Day vs Sidereal Day + Analemma inset
    const sol = solveSolarVsSidereal({ dayFraction: state.solarDayFrac, dayOfYear: state.dayOfYear });
    const leftCx = isNarrow ? w * 0.5 : w * 0.36;
    const cy = h * 0.52;
    const rE = isNarrow ? 26 : 34;

    drawSunMarker(ctx, leftCx - Math.min(w * 0.24, 175), cy, 22, isDark);

    // Day 0 & Day 1 Earth positions along orbit arc
    const e0x = leftCx;
    const e0y = cy + 30;
    const e1x = leftCx + 68;
    const e1y = cy - 48;

    ctx.strokeStyle = p.orbit;
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(e0x, e0y); ctx.quadraticCurveTo(leftCx + 42, cy - 2, e1x, e1y); ctx.stroke();
    ctx.setLineDash([]);

    ctx.globalAlpha = 0.45;
    ctx.fillStyle = p.earth;
    ctx.beginPath(); ctx.arc(e0x, e0y, rE * 0.85, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = p.earth;
    ctx.beginPath(); ctx.arc(e1x, e1y, rE, 0, Math.PI * 2); ctx.fill();

    // Reference arrow to distant star (left horizontal) vs Sun
    drawSlimArrow(ctx, e1x, e1y, e1x - rE - 28, e1y, isDark ? '#7dd3fc' : '#0369a1', 1.8, 7);
    const sunDx = (leftCx - Math.min(w * 0.24, 175)) - e1x;
    const sunDy = cy - e1y;
    const sd = Math.hypot(sunDx, sunDy) || 1;
    drawSlimArrow(ctx, e1x, e1y, e1x + (sunDx / sd) * (rE + 30), e1y + (sunDy / sd) * (rE + 30), p.sun, 1.8, 7);

    if (showLabels) {
      labelSafe(ctx, 'วันดาราคติ 360° (23 ชม. 56 นาที)', e1x - rE - 40, e1y - 18, bounds, isDark, { fontSize: 10, color: p.accent });
      labelSafe(ctx, '+0.986° (+3 นาที 56 วิ)', e1x + 12, e1y + rE + 20, bounds, isDark, { fontSize: 10, color: isDark ? '#fcd34d' : '#b45309' });
    }

    // Analemma inset card on right (or bottom-right on narrow)
    if (!isNarrow) {
      const card = { x: w - 210, y: h * 0.5 - 102, w: 186, h: 204 };
      ctx.save();
      drawRoundedRect(ctx, card.x, card.y, card.w, card.h, 12);
      ctx.fillStyle = p.cardBg; ctx.fill();
      ctx.strokeStyle = p.cardBorder; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.font = `600 10.5px ${FONT_FAMILY}`;
      ctx.textAlign = 'center'; ctx.fillStyle = p.accent;
      ctx.fillText('อนาเลมมา (EoT vs δ)', card.x + card.w * 0.5, card.y + 16);

      const pts = computeAnalemmaPoints({ tiltDeg: state.tiltDeg });
      const plotX = (eot) => card.x + card.w * 0.5 + (eot / 19) * (card.w * 0.36);
      const plotY = (dec) => card.y + card.h * 0.54 - (dec / 26) * (card.h * 0.34);

      ctx.strokeStyle = p.orbit; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(card.x + 18, plotY(0)); ctx.lineTo(card.x + card.w - 18, plotY(0)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(plotX(0), card.y + 30); ctx.lineTo(plotX(0), card.y + card.h - 24); ctx.stroke();

      ctx.strokeStyle = isDark ? '#fde047' : '#b45309'; ctx.lineWidth = 1.8;
      ctx.beginPath();
      pts.forEach((pt, i) => {
        if (i === 0) ctx.moveTo(plotX(pt.eotMin), plotY(pt.declinationDeg));
        else ctx.lineTo(plotX(pt.eotMin), plotY(pt.declinationDeg));
      });
      ctx.closePath(); ctx.stroke();

      const nowEot = solveEquationOfTime(state.dayOfYear, state.tiltDeg);
      ctx.fillStyle = '#fb7185';
      ctx.beginPath(); ctx.arc(plotX(nowEot.eotMin), plotY(nowEot.declinationDeg), 4, 0, Math.PI * 2); ctx.fill();
      ctx.font = `500 9.5px ${FONT_FAMILY}`; ctx.fillStyle = p.muted;
      ctx.fillText(`Δt = ${nowEot.eotMin >= 0 ? '+' : ''}${nowEot.eotMin.toFixed(1)} นาที`, card.x + card.w * 0.5, card.y + card.h - 12);
      ctx.restore();
    }
    return;
  }

  if (sub === '2A' || sub === '2B') {
    const cfg = solvePlanetaryConfiguration({
      planetId: state.configPlanetId,
      earthLonDeg: state.configEarthLonDeg,
      phaseOffsetDeg: state.configPhaseOffsetDeg
    });
    const isSup = cfg.planet.type === 'superior';
    const maxAu = isSup ? Math.max(2.0, cfg.planet.aAu * 1.15) : 1.18;
    const cx = isNarrow ? w * 0.5 : w * 0.37;
    const cy = h * 0.48;
    const scale = Math.min(isNarrow ? w * 0.39 : w * 0.25, h * 0.30) / maxAu;
    const toPt = (xAu, yAu) => ({ x: cx + xAu * scale, y: cy - yAu * scale });

    // Emerald Habitable Zone annulus (0.95–1.67 AU)
    if (showHz && maxAu >= SOLAR_HZ_BOUNDS.innerAu) {
      const rOut = Math.min(maxAu * 1.05, SOLAR_HZ_BOUNDS.outerAu) * scale;
      const rIn = SOLAR_HZ_BOUNDS.innerAu * scale;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rOut, 0, Math.PI * 2, false);
      ctx.arc(cx, cy, rIn, 0, Math.PI * 2, true);
      ctx.fillStyle = p.hzFill;
      ctx.fill();
      ctx.strokeStyle = p.hzStroke;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, rIn, 0, Math.PI * 2); ctx.stroke();
      if (maxAu >= SOLAR_HZ_BOUNDS.outerAu * 0.9) {
        ctx.beginPath(); ctx.arc(cx, cy, rOut, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }

    // Orbits
    ctx.strokeStyle = p.orbit; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(cx, cy, scale * 1.0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = p.orbitStrong;
    ctx.beginPath(); ctx.arc(cx, cy, scale * cfg.planet.aAu, 0, Math.PI * 2); ctx.stroke();

    const ePt = toPt(cfg.earthPos.x, cfg.earthPos.y);
    const pPt = toPt(cfg.planetPos.x, cfg.planetPos.y);

    // Sightline & Sun-Earth vector
    if (showVectors) {
      drawSlimArrow(ctx, ePt.x, ePt.y, cx, cy, isDark ? 'rgba(253, 224, 71, 0.72)' : 'rgba(180, 83, 9, 0.65)', 1.5, 7);
      drawSlimArrow(ctx, ePt.x, ePt.y, pPt.x, pPt.y, isDark ? cfg.planet.colorDark : cfg.planet.colorLight, 2.0, 8);
    }

    // Bodies
    drawSunMarker(ctx, cx, cy, 16, isDark);
    ctx.fillStyle = p.earth; ctx.beginPath(); ctx.arc(ePt.x, ePt.y, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = isDark ? cfg.planet.colorDark : cfg.planet.colorLight;
    ctx.beginPath(); ctx.arc(pPt.x, pPt.y, isSup ? 8.5 : 7, 0, Math.PI * 2); ctx.fill();

    if (showLabels) {
      labelSafe(ctx, 'โลก', ePt.x, ePt.y + 18, bounds, isDark, { fontSize: 10.5 });
      labelSafe(ctx, cfg.planet.nameTh, pPt.x, pPt.y - 16, bounds, isDark, { fontSize: 10.5, color: isDark ? cfg.planet.colorDark : cfg.planet.colorLight });
      labelSafe(ctx, `ε = ${cfg.elongDeg.toFixed(1)}°`, cx, h - 82, bounds, isDark, { fontSize: 11, color: p.accent });
    }

    // Synchronized opaque Horizon Mini-Dome & Telescopic Phase Inset
    if (!isNarrow) {
      const cardW = Math.min(248, w * 0.28);
      drawHorizonSkyMiniDome(ctx, { x: w - cardW - 18, y: 74, w: cardW, h: 170 }, {
        isDark,
        elongSignedDeg: cfg.elongSignedDeg,
        planetNameTh: cfg.planet.nameTh,
        planetColor: isDark ? cfg.planet.colorDark : cfg.planet.colorLight,
        skyNoteTh: cfg.configLabelTh.split(' (')[0],
        onLabelRect: recordPmOverlayRect
      });
      drawTelescopicPhaseInset(ctx, { x: w - cardW - 18, y: 256, w: cardW, h: 146 }, cfg, isDark);
    } else {
      const cw = Math.min(180, (w - 28) * 0.5);
      drawHorizonSkyMiniDome(ctx, { x: 10, y: h - 220, w: cw, h: 140 }, {
        isDark, elongSignedDeg: cfg.elongSignedDeg, planetNameTh: cfg.planet.nameTh,
        planetColor: isDark ? cfg.planet.colorDark : cfg.planet.colorLight,
        onLabelRect: recordPmOverlayRect
      });
      drawTelescopicPhaseInset(ctx, { x: w - cw - 10, y: h - 220, w: cw, h: 140 }, cfg, isDark);
    }
    return;
  }

  if (sub === '3A' || sub === '3B') {
    const syn = solveSynodicAtDay({ planetId: state.synodicPlanetId, day: state.synodicDay });
    const track = computeRetrogradeTrack({ planetId: state.synodicPlanetId, currentDay: state.synodicDay, incScale: 2.2 });
    const maxAu = Math.max(1.8, syn.planet.aAu * 1.15);
    const cx = sub === '3B' ? (isNarrow ? w * 0.5 : w * 0.30) : w * 0.5;
    const cy = sub === '3B' ? (isNarrow ? h * 0.34 : h * 0.50) : h * 0.50;
    const scale = Math.min(sub === '3B' ? w * 0.22 : w * 0.34, h * 0.28) / maxAu;
    const toPt = (xAu, yAu) => ({ x: cx + xAu * scale, y: cy - yAu * scale });

    ctx.strokeStyle = p.orbit; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(cx, cy, scale, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = p.orbitStrong;
    ctx.beginPath(); ctx.arc(cx, cy, scale * syn.planet.aAu, 0, Math.PI * 2); ctx.stroke();

    const ePt = toPt(syn.earthPos.x, syn.earthPos.y);
    const pPt = toPt(syn.planetPos.x, syn.planetPos.y);

    if (showVectors) {
      drawSlimArrow(ctx, ePt.x, ePt.y, pPt.x, pPt.y, syn.isRetrograde ? p.retro : p.pro, 1.9, 8);
    }
    drawSunMarker(ctx, cx, cy, 14, isDark);
    ctx.fillStyle = p.earth; ctx.beginPath(); ctx.arc(ePt.x, ePt.y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = isDark ? syn.planet.colorDark : syn.planet.colorLight;
    ctx.beginPath(); ctx.arc(pPt.x, pPt.y, 8, 0, Math.PI * 2); ctx.fill();

    if (showLabels) {
      labelSafe(ctx, 'โลก', ePt.x, ePt.y + 16, bounds, isDark, { fontSize: 10 });
      labelSafe(ctx, syn.planet.nameTh, pPt.x, pPt.y - 16, bounds, isDark, { fontSize: 10 });
    }

    if (sub === '3B') {
      const bandRect = isNarrow
        ? { x: 12, y: h - 246, w: w - 24, h: 168 }
        : { x: w * 0.52, y: 74, w: w * 0.45, h: 220 };
      drawEclipticZodiacBand(ctx, bandRect, {
        isDark,
        trackPts: track.points,
        currentIndex: track.currentIndex,
        stationaryIndices: track.stationaryIndices,
        planetColor: isDark ? syn.planet.colorDark : syn.planet.colorLight,
        planetNameTh: syn.planet.nameTh,
        onLabelRect: recordPmOverlayRect
      });
    } else if (showLabels) {
      const per = solveSynodicPeriod(state.synodicPlanetId);
      labelSafe(ctx, `S = ${per.synodicDays.toFixed(1)} วัน | P = ${per.siderealDays.toFixed(1)} วัน`, cx, h - 86, bounds, isDark, { fontSize: 11, color: p.accent });
    }
    return;
  }

  // Mode 4: Kepler & Hohmann
  if (sub === '4A') {
    const o = solveOrbitState({ aAu: state.orbitAAu, e: state.orbitEcc, meanAnomalyDeg: state.orbitMeanDeg });
    const maxR = Math.max(o.QAu * 1.12, showHz ? SOLAR_HZ_BOUNDS.outerAu * 1.05 : 1.5);
    const scale = Math.min(w * 0.36, h * 0.32) / maxR;
    // Shift origin left slightly so ellipse fits comfortably centered
    const cx = w * 0.5 + o.cAu * scale * 0.6;
    const cy = h * 0.50;
    const toPt = (xAu, yAu) => ({ x: cx + xAu * scale, y: cy - yAu * scale });

    // HZ Band
    if (showHz) {
      const rOut = SOLAR_HZ_BOUNDS.outerAu * scale;
      const rIn = SOLAR_HZ_BOUNDS.innerAu * scale;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rOut, 0, Math.PI * 2, false);
      ctx.arc(cx, cy, rIn, 0, Math.PI * 2, true);
      ctx.fillStyle = p.hzFill;
      ctx.fill();
      ctx.restore();
    }

    // Equal-area sectors
    const eq = computeEqualAreaSectors({ aAu: state.orbitAAu, e: state.orbitEcc, sectorCount: 3, deltaFrac: 1 / 12 });
    const sectorColors = isDark
      ? ['rgba(125, 211, 252, 0.24)', 'rgba(251, 191, 36, 0.22)', 'rgba(52, 211, 153, 0.22)']
      : ['rgba(7, 89, 133, 0.18)', 'rgba(217, 119, 6, 0.18)', 'rgba(4, 120, 87, 0.18)'];
    eq.sectors.forEach((sec, idx) => {
      ctx.beginPath();
      sec.pts.forEach((pt, j) => {
        const sp = toPt(pt.x, pt.y);
        if (j === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.closePath();
      ctx.fillStyle = sectorColors[idx % sectorColors.length];
      ctx.fill();
    });

    // Ellipse path
    const centerPt = toPt(-o.cAu, 0);
    ctx.strokeStyle = p.orbitStrong; ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.ellipse(centerPt.x, centerPt.y, o.aAu * scale, o.bAu * scale, 0, 0, Math.PI * 2);
    ctx.stroke();

    const pPt = toPt(o.xAu, o.yAu);
    if (showVectors) {
      const vLen = Math.min(62, Math.max(20, o.speedKms * 1.15));
      drawSlimArrow(ctx, pPt.x, pPt.y, pPt.x + o.velDir.x * vLen, pPt.y - o.velDir.y * vLen, isDark ? '#34d399' : '#047857', 2.0, 8);
      drawSlimArrow(ctx, pPt.x, pPt.y, pPt.x + o.gravDir.x * 28, pPt.y - o.gravDir.y * 28, isDark ? '#fb7185' : '#be123c', 1.8, 7);
    }

    drawSunMarker(ctx, cx, cy, 14, isDark);
    ctx.fillStyle = p.accent;
    ctx.beginPath(); ctx.arc(pPt.x, pPt.y, 7.5, 0, Math.PI * 2); ctx.fill();

    if (showLabels) {
      labelSafe(ctx, `v = ${o.speedKms.toFixed(1)} km/s`, pPt.x, pPt.y - 18, bounds, isDark, { fontSize: 10.5, color: isDark ? '#6ee7b7' : '#065f46' });
      labelSafe(ctx, `P = ${o.periodYr.toFixed(2)} ปี • e = ${o.e.toFixed(2)}`, w * 0.5, h - 86, bounds, isDark, { fontSize: 11, color: p.accent });
    }
    return;
  }

  // 4B Hohmann Transfer
  const hoh = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: state.hohmannTargetId, progress: state.hohmannProgress });
  const maxR = Math.max(hoh.r1Au, hoh.r2Au) * 1.18;
  const cx = w * 0.5;
  const cy = h * 0.50;
  const scale = Math.min(w * 0.36, h * 0.32) / maxR;
  const toPt = (xAu, yAu) => ({ x: cx + xAu * scale, y: cy - yAu * scale });

  // Source & target orbits
  ctx.strokeStyle = p.orbit; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(cx, cy, hoh.r1Au * scale, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = p.orbitStrong;
  ctx.beginPath(); ctx.arc(cx, cy, hoh.r2Au * scale, 0, Math.PI * 2); ctx.stroke();

  // Hohmann half-ellipse transfer path
  ctx.strokeStyle = isDark ? '#fde047' : '#b45309';
  ctx.lineWidth = 2.2;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  for (let i = 0; i <= 60; i += 1) {
    const prog = i / 60;
    const th = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: state.hohmannTargetId, progress: prog });
    const pt = toPt(th.scPos.x, th.scPos.y);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  const fPt = toPt(hoh.fromPos.x, hoh.fromPos.y);
  const tPt = toPt(hoh.toPos.x, hoh.toPos.y);
  const scPt = toPt(hoh.scPos.x, hoh.scPos.y);

  drawSunMarker(ctx, cx, cy, 13, isDark);
  ctx.fillStyle = p.earth; ctx.beginPath(); ctx.arc(fPt.x, fPt.y, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = isDark ? hoh.to.colorDark : hoh.to.colorLight;
  ctx.beginPath(); ctx.arc(tPt.x, tPt.y, 8, 0, Math.PI * 2); ctx.fill();

  // Spacecraft marker (crisp diamond)
  ctx.fillStyle = isDark ? '#fef08a' : '#b45309';
  ctx.beginPath();
  ctx.moveTo(scPt.x, scPt.y - 6);
  ctx.lineTo(scPt.x + 6, scPt.y);
  ctx.lineTo(scPt.x, scPt.y + 6);
  ctx.lineTo(scPt.x - 6, scPt.y);
  ctx.closePath();
  ctx.fill();

  if (showLabels) {
    labelSafe(ctx, 'โลก', fPt.x, fPt.y + 16, bounds, isDark, { fontSize: 10 });
    labelSafe(ctx, hoh.to.nameTh, tPt.x, tPt.y - 16, bounds, isDark, { fontSize: 10 });
    labelSafe(ctx, `Δv = ${hoh.dvTotalKms.toFixed(2)} km/s • ${hoh.tTransDays.toFixed(0)} วัน • α = ${hoh.leadAngleDeg.toFixed(1)}°`, cx, h - 86, bounds, isDark, { fontSize: 11, color: p.accent });
  }
}

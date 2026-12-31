/**
 * Planetary Motion Lab — Exact 2D Diagram Renderer (v2, 0 WebGL contexts)
 * Strict 3D = 2D CCW mathematical parity across sub-views 1A–4B.
 * Mode 1A Day/Night bar now lives in dedicated DOM HUD #pmDayNightBar (zero overlap).
 * Reports canvas-drawn HUD insets via kind:'hud' for Gate 22 overlap verification.
 */

import {
  solveAxialSeasons,
  solveEquationOfTime,
  computeAnalemmaPoints,
  solveSolarSiderealAlignment,
  solveAxialPrecession,
  POLE_STARS,
  SEASON_MARKS,
  DEG2RAD
} from '../core/physics-axial-time.js?v=14';
import {
  SOLAR_HZ_BOUNDS,
  solvePlanetaryConfiguration,
  computeSolarTrueScaleGeometry,
  computeSchematicBodyRadii
} from '../core/physics-configurations.js?v=14';
import {
  solveSynodicPeriod,
  computeRetrogradeTrack,
  solveSynodicAtDay
} from '../core/physics-synodic-retrograde.js?v=14';
import {
  solveOrbitState,
  computeEqualAreaSectors,
  solveHohmannTransfer
} from '../core/physics-kepler.js?v=14';
import {
  drawDeepSpaceBackdrop2D,
  drawTexturedPlanet2D,
  drawSun2D
} from '../../share/realworld/astro-canvas-2d.js';

let diagramRedrawCb = null;
export function setDiagram2DRedrawCallback(cb) {
  diagramRedrawCb = typeof cb === 'function' ? cb : null;
}
import {
  drawCleanLabel,
  getCleanLabelColors,
  labelCollisionGuard,
  measureCleanLabel
} from '../../share/canvas-labels.js?v=13';
import {
  drawHorizonSkyMiniDome,
  drawEclipticZodiacBand
} from '../../share/ecliptic-sky-mini.js?v=13';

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

function getPalette(_isDark = true, opts = {}) {
  const isSpace = !opts?.printWhite;
  return isSpace
    ? {
        bgTop: '#040918',
        bgBot: '#09152d',
        ink: '#e2e8f0',
        muted: '#94a3b8',
        accent: '#7dd3fc',
        sun: '#fde047',
        orbit: 'rgba(148, 163, 184, 0.36)',
        orbitStrong: 'rgba(125, 211, 252, 0.68)',
        hzFill: 'rgba(16, 185, 129, 0.16)',
        hzStroke: 'rgba(52, 211, 153, 0.48)',
        earth: '#38bdf8',
        dayGold: '#fbbf24',
        nightBlue: '#1e3a8a',
        retro: '#fb7185',
        pro: '#7dd3fc',
        cardBg: '#070e20',
        cardBorder: 'rgba(125, 211, 252, 0.34)',
        halo: '#050b1ad9',
        starAlpha: 0.55
      }
    : {
        bgTop: '#ffffff',
        bgBot: '#f8fafc',
        ink: '#0f172a',
        muted: '#475569',
        accent: '#075985',
        sun: '#f59e0b',
        orbit: 'rgba(51, 65, 85, 0.28)',
        orbitStrong: 'rgba(7, 89, 133, 0.62)',
        hzFill: 'rgba(5, 150, 105, 0.16)',
        hzStroke: 'rgba(4, 120, 87, 0.50)',
        earth: '#0284c7',
        dayGold: '#d97706',
        nightBlue: '#1e3a8a',
        retro: '#be123c',
        pro: '#0369a1',
        cardBg: '#ffffff',
        cardBorder: 'rgba(7, 89, 133, 0.30)',
        halo: '#ffffffeb',
        starAlpha: 0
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

export function drawBackdrop(ctx, w, h, _isDark = true, opts = {}) {
  drawDeepSpaceBackdrop2D(ctx, w, h, {
    printWhite: Boolean(opts?.printWhite),
    starCount: 95,
    nebula: true
  });
}

function drawSunMarker(ctx, x, y, r, _isDark = true, opts = {}) {
  drawSun2D(ctx, x, y, r, { printWhite: Boolean(opts?.printWhite) });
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

/**
 * Filters out any projected/placed label whose bounding box intersects a visible DOM HUD card
 * (e.g. #pmMechanismBar, #pmMissionHud, #pmMiniChartCard, #pmControlDock, #pmDayNightBar).
 */
export function filterLabelsOutsideRects(placedLabels, avoidRects = [], pad = 4) {
  if (!Array.isArray(avoidRects) || avoidRects.length === 0) return placedLabels;
  return placedLabels.filter((it) => {
    const al = it.align ?? 'center';
    const left = (al === 'left' ? it.sx : al === 'right' ? it.sx - it.w : it.sx - it.w * 0.5) - pad;
    const right = left + it.w + pad * 2;
    const top = it.sy - it.h * 0.5 - pad;
    const bottom = it.sy + it.h * 0.5 + pad;
    for (const r of avoidRects) {
      if (!r || r.w < 4 || r.h < 4) continue;
      if (right > r.x && left < r.x + r.w && bottom > r.y && top < r.y + r.h) {
        return false;
      }
    }
    return true;
  });
}

function flushLabelsGuarded(ctx, items, bounds, isDark, avoidCircles = [], hudAvoidRects = []) {
  const p = getPalette(isDark);
  const labelColors = getCleanLabelColors(isDark, { halo: p.halo }, { halo: p.halo });
  const measured = items.map((it) => ({
    ...it,
    ...measureCleanLabel(ctx, it.text, { fontSize: it.fontSize ?? 10.5, tier: it.tier ?? 'primary', family: FONT_FAMILY })
  }));
  const placedRaw = labelCollisionGuard(measured, bounds, { minGap: 5, avoidCircles, dropSecondaryOnOverlap: true });
  const placed = filterLabelsOutsideRects(placedRaw, hudAvoidRects, 3);
  for (const it of placed) {
    drawCleanLabel(ctx, it.text, it.sx, it.sy, bounds, {
      isDark,
      palette: labelColors,
      fontSize: it.fontSize ?? 10.5,
      tier: it.tier ?? 'primary',
      align: it.align ?? 'center',
      color: it.color ?? p.ink,
      haloWidth: 3.2,
      family: FONT_FAMILY
    });
    const al = it.align ?? 'center';
    const left = al === 'left' ? it.sx : al === 'right' ? it.sx - it.w : it.sx - it.w * 0.5;
    recordPmOverlayRect({ kind: 'label', text: it.text, x: left, y: it.sy - it.h * 0.5, w: it.w, h: it.h, priority: it.priority ?? 1 });
  }
}

/**
 * Shared opaque Telescopic Phase & Apparent Size Inset (Mode 2A / 2B).
 */
export function drawTelescopicPhaseInset(ctx, rect, cfg, isDark) {
  const p = getPalette(isDark);
  recordPmOverlayRect({ kind: 'hud', text: `มุมมองกล้อง (${cfg.planet.nameTh})`, x: rect.x, y: rect.y, w: rect.w, h: rect.h });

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
  const maxR = Math.min(rect.w * 0.27, rect.h * 0.27);
  const discR = Math.max(8, Math.min(maxR, 8 + Math.sqrt(Math.max(1, cfg.angularDiamArcsec)) * 3.1));

  ctx.fillStyle = isDark ? '#172033' : '#cbd5e1';
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.clip();

  const k = cfg.illuminatedFrac;
  const litOnRight = cfg.elongSignedDeg >= 0; // Evening planet lit from West (right) Sun
  // Real NASA/USGS textured planet disc inside telescopic view (Mars polar caps, Venus clouds, Jupiter bands, Saturn rings!)
  drawTexturedPlanet2D(ctx, {
    bodyId: cfg.planet.id,
    x: cx,
    y: cy,
    r: discR,
    sunAngleRad: litOnRight ? 0 : Math.PI,
    showRings: Boolean(cfg.planet.hasRings),
    onReady: () => diagramRedrawCb?.()
  });

  if (k < 0.99) {
    // True geometric terminator phase shadow (gibbous k > 0.5 leaves only a slim crescent shadow!)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, discR, 0, Math.PI * 2);
    ctx.clip();
    const cosPhi = Math.cos(cfg.phaseAngleDeg * DEG2RAD);
    const termRx = Math.abs(cosPhi) * discR;
    ctx.fillStyle = isDark ? 'rgba(3, 8, 22, 0.80)' : 'rgba(15, 23, 42, 0.74)';
    ctx.beginPath();
    if (litOnRight) {
      // Dark side is on the LEFT semicircle; terminator bends LEFT when gibbous (k >= 0.5)
      ctx.arc(cx, cy, discR, Math.PI / 2, (Math.PI * 3) / 2, false);
      ctx.ellipse(cx, cy, Math.max(0.5, termRx), discR, 0, -Math.PI / 2, Math.PI / 2, k >= 0.5);
    } else {
      // Dark side is on the RIGHT semicircle; terminator bends RIGHT when gibbous (k >= 0.5)
      ctx.arc(cx, cy, discR, -Math.PI / 2, Math.PI / 2, false);
      ctx.ellipse(cx, cy, Math.max(0.5, termRx), discR, 0, Math.PI / 2, (Math.PI * 3) / 2, k >= 0.5);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  ctx.strokeStyle = isDark ? 'rgba(226, 232, 240, 0.35)' : 'rgba(15, 23, 42, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.stroke();

  // Clear sunlit direction hint pointing toward the Sun
  if (cfg.elongDeg > 12 && cfg.elongDeg < 168) {
    ctx.font = `500 9px ${FONT_FAMILY}`;
    ctx.fillStyle = isDark ? '#fde047' : '#92400e';
    ctx.fillText(litOnRight ? 'ทิศดวงอาทิตย์ →' : '← ทิศดวงอาทิตย์', cx, rect.y + rect.h - 27);
  }

  ctx.font = `600 10px ${FONT_FAMILY}`;
  ctx.fillStyle = p.ink;
  ctx.fillText(`ส่วนสว่าง ${(k * 100).toFixed(0)}% • ${cfg.angularDiamArcsec.toFixed(1)}"`, cx, rect.y + rect.h - 13);
  ctx.restore();
}

function drawEarthWithLatArc(ctx, ex, ey, r, axialSol, isDark, sunX, sunY) {
  const p = getPalette(isDark);
  const tiltRad = axialSol.tiltDeg * DEG2RAD;
  const axLen = r * 1.75;
  const nx = Math.sin(tiltRad);
  const ny = -Math.cos(tiltRad);
  // C2 fix: Smoothly orient sunlit semicircle directly toward the Sun year-round (zero equinox snap!)
  const sunAng = (Number.isFinite(sunX) && Number.isFinite(sunY))
    ? Math.atan2(sunY - ey, sunX - ex)
    : (Math.cos(axialSol.earthOrbitAngleDeg * DEG2RAD) > 0 ? Math.PI : 0);

  ctx.save();
  // Real NASA Earth Blue Marble + golden night city lights (Engine v4.0, 0 WebGL)
  drawTexturedPlanet2D(ctx, {
    bodyId: 'earth',
    x: ex,
    y: ey,
    r,
    sunAngleRad: sunAng,
    axialTiltRad: tiltRad,
    showNightLights: true,
    onReady: () => diagramRedrawCb?.()
  });

  const latRad = axialSol.latDeg * DEG2RAD;
  const bandOff = Math.sin(latRad) * r * 0.86;
  const bandHalf = Math.cos(latRad) * r * 0.96;
  const bcx = ex + nx * bandOff;
  const bcy = ey + ny * bandOff;
  const px = Math.cos(tiltRad);
  const py = Math.sin(tiltRad);

  const dayFrac = axialSol.dayHours / 24;
  const sunOnLeft = Math.cos(sunAng) < 0;
  const sx1 = bcx - px * bandHalf; const sy1 = bcy - py * bandHalf;
  const sx2 = bcx + px * bandHalf; const sy2 = bcy + py * bandHalf;
  const midFrac = sunOnLeft ? dayFrac : 1 - dayFrac;
  const mx = sx1 + (sx2 - sx1) * midFrac; const my = sy1 + (sy2 - sy1) * midFrac;

  ctx.lineWidth = 4.2; ctx.lineCap = 'round';
  ctx.strokeStyle = sunOnLeft ? p.dayGold : p.nightBlue;
  ctx.beginPath(); ctx.moveTo(sx1, sy1); ctx.lineTo(mx, my); ctx.stroke();
  ctx.strokeStyle = sunOnLeft ? p.nightBlue : p.dayGold;
  ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(sx2, sy2); ctx.stroke();

  drawSlimArrow(ctx, ex - nx * axLen * 0.72, ey - ny * axLen * 0.72, ex + nx * axLen, ey + ny * axLen, isDark ? '#f8fafc' : '#0f172a', 2.0, 8);
  ctx.restore();
}

export function renderDiagram2D(ctx, w, h, state, isDark = true, opts = {}) {
  if (!ctx || w < 100 || h < 80) return;
  resetPmOverlayRects();
  const effDark = opts?.printWhite ? false : true;
  const p = getPalette(effDark, opts);
  const showLabels = state.layers?.showLabels !== false;
  const showVectors = state.layers?.showVectors !== false;
  const showHz = state.showHzBand !== false && state.layers?.showHzBand !== false;
  const isCompact = w < 760 || h < 540;
  const isNarrow = w < 640;
  const isTrueScale = Boolean(state.trueScale);
  const hudAvoid = Array.isArray(state._hudAvoidRects) ? state._hudAvoidRects : [];
  const mechVisible = Boolean(state.layers?.showMechBar && !state._missionOpen && !isCompact);
  const bounds = { minX: 14, maxX: w - 14, minY: 120, maxY: h - (isCompact ? 132 : 84) };

  drawBackdrop(ctx, w, h, effDark, opts);
  isDark = effDark;

  const activeMode = state.activeMode || 'mode1';
  const sub = activeMode === 'mode1' ? state.mode1SubView
    : activeMode === 'mode2' ? state.mode2SubView
    : activeMode === 'mode3' ? state.mode3SubView
    : state.mode4SubView;

  if (sub === '1A') {
    const axial = solveAxialSeasons({ dayOfYear: state.dayOfYear, latDeg: state.latDeg, tiltDeg: state.tiltDeg });
    const cx = w * 0.5;
    const cy = h * 0.54;
    const rx = Math.min(w * 0.35, 250);
    const ry = Math.min(h * 0.22, 118);

    ctx.strokeStyle = p.orbit; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();

    // 4 cardinal season ticks + subtle parallel axis reference bars
    const labels = [];
    const tiltR = axial.tiltDeg * DEG2RAD;
    const axX = Math.sin(tiltR) * 18;
    const axY = -Math.cos(tiltR) * 18;
    for (const sm of SEASON_MARKS) {
      const th = (sm.lambdaDeg + 90) * DEG2RAD;
      const mx = cx + rx * Math.cos(th);
      const my = cy - ry * Math.sin(th);
      ctx.strokeStyle = isDark ? 'rgba(125,211,252,0.45)' : 'rgba(7,89,133,0.4)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(mx - axX * 0.6, my - axY * 0.6); ctx.lineTo(mx + axX, my + axY); ctx.stroke();
      ctx.fillStyle = p.muted;
      ctx.beginPath(); ctx.arc(mx, my, 3, 0, Math.PI * 2); ctx.fill();
      if (showLabels) {
        labels.push({
          text: sm.dateTh,
          sx: cx + (rx + 36) * Math.cos(th),
          sy: cy - (ry + 24) * Math.sin(th),
          fontSize: 10, tier: 'secondary', color: p.muted, priority: 2
        });
      }
    }

    const ts1a = isTrueScale ? computeSolarTrueScaleGeometry(rx, 'earth') : null;
    drawSunMarker(ctx, cx, cy, ts1a ? Math.max(3.5, ts1a.sunR) : 24, isDark);
    const ang = axial.earthOrbitAngleDeg * DEG2RAD;
    const ex = cx + rx * Math.cos(ang);
    const ey = cy - ry * Math.sin(ang);
    const earthR = ts1a ? Math.max(2.2, ts1a.earthR) : (isNarrow ? 21 : 27);
    if (ts1a) {
      ctx.save();
      ctx.fillStyle = isDark ? '#38bdf8' : '#0284c7';
      ctx.beginPath(); ctx.arc(ex, ey, earthR, 0, Math.PI * 2); ctx.fill();
      ctx.setLineDash([4, 3]); ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(cx, cy, 14, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#38bdf8'; ctx.beginPath(); ctx.arc(ex, ey, 12, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    } else {
      drawEarthWithLatArc(ctx, ex, ey, earthR, axial, isDark, cx, cy);
    }

    if (showLabels) {
      labels.push({ text: 'ดวงอาทิตย์', sx: cx, sy: cy + (ts1a ? 24 : 38), fontSize: 10.5, tier: 'secondary', priority: 2 });
      labels.push({ text: `โลก (${axial.dateTh})`, sx: ex, sy: ey + earthR + 18, fontSize: 10.5, color: p.accent, priority: 1 });
      if (ts1a) labels.push({ text: 'สเกลจริง 1:1 (1 AU ≈ 107.4 D⊙ ≈ 11,741 D⊕)', sx: cx, sy: bounds.maxY - 6, fontSize: 10, color: isDark ? '#6ee7b7' : '#065f46', priority: 2 });
      flushLabelsGuarded(ctx, labels, bounds, isDark, [{ x: cx, y: cy, r: ts1a ? 14 : 26 }, { x: ex, y: ey, r: Math.max(12, earthR + 4) }], hudAvoid);
    }

    // Item #8: Side-View Earth Axial Inset (horizontal Sun rays from left, exact tilted day:night latitude chord!)
    if (!isCompact) {
      const card = { x: w - 210, y: 74, w: 192, h: 162 };
      recordPmOverlayRect({ kind: 'hud', label: 'ภาพตัดขวางแกนเอียง', x: card.x, y: card.y, w: card.w, h: card.h });
      ctx.save();
      drawRoundedRect(ctx, card.x, card.y, card.w, card.h, 12);
      ctx.fillStyle = isDark ? 'rgba(8, 16, 32, 0.97)' : 'rgba(248, 250, 252, 0.97)';
      ctx.fill(); ctx.strokeStyle = p.cardBorder; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.font = `600 10.5px ${FONT_FAMILY}`; ctx.textAlign = 'center'; ctx.fillStyle = p.accent;
      ctx.fillText('ภาพตัดขวางแกนเอียง', card.x + card.w * 0.5, card.y + 16);

      const sCx = card.x + card.w * 0.56;
      const sCy = card.y + card.h * 0.54;
      const sR = 36;
      for (const dy of [-22, 0, 22]) {
        drawSlimArrow(ctx, card.x + 14, sCy + dy, sCx - sR - 10, sCy + dy, isDark ? 'rgba(253,224,71,0.65)' : 'rgba(180,83,9,0.65)', 1.2, 6);
      }
      const dRad = axial.declinationDeg * DEG2RAD;
      ctx.fillStyle = isDark ? '#0f1f3d' : '#1e3a5f';
      ctx.beginPath(); ctx.arc(sCx, sCy, sR, 0, Math.PI * 2); ctx.fill();
      ctx.save();
      ctx.beginPath(); ctx.arc(sCx, sCy, sR, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = isDark ? '#38bdf8' : '#0284c7';
      ctx.fillRect(sCx - sR, sCy - sR, sR, sR * 2);
      ctx.restore();

      const axDx = -Math.sin(dRad);
      const axDy = -Math.cos(dRad);
      drawSlimArrow(ctx, sCx - axDx * sR * 1.25, sCy - axDy * sR * 1.25, sCx + axDx * sR * 1.38, sCy + axDy * sR * 1.38, isDark ? '#f8fafc' : '#0f172a', 1.6, 6);
      const latR = axial.latDeg * DEG2RAD;
      const offN = Math.sin(latR) * sR * 0.92;
      const halfC = Math.cos(latR) * sR * 0.96;
      const cX = sCx + axDx * offN;
      const cY = sCy + axDy * offN;
      const pX = Math.cos(dRad);
      const pY = -Math.sin(dRad);
      const x1 = cX - pX * halfC; const y1 = cY - pY * halfC;
      const x2 = cX + pX * halfC; const y2 = cY + pY * halfC;
      const dFrac = axial.dayHours / 24;
      const mx = x1 + (x2 - x1) * dFrac; const my = y1 + (y2 - y1) * dFrac;
      ctx.lineWidth = 3.8; ctx.lineCap = 'round';
      ctx.strokeStyle = p.dayGold; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(mx, my); ctx.stroke();
      ctx.strokeStyle = p.nightBlue; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(x2, y2); ctx.stroke();

      ctx.font = `500 9.5px ${FONT_FAMILY}`; ctx.fillStyle = p.muted;
      ctx.fillText(`δ = ${axial.declinationDeg >= 0 ? '+' : ''}${axial.declinationDeg.toFixed(1)}° • วัน ${axial.dayShort}`, card.x + card.w * 0.5, card.y + card.h - 10);
      ctx.restore();
    }
    return;
  }

  if (sub === '1B') {
    if (state.mode1bKind === 'precession') {
      const prec = solveAxialPrecession({ yearsOffset: state.precessionYears, tiltDeg: state.tiltDeg });
      const cx = w * 0.5;
      const cy = h * 0.58;
      const coneH = Math.min(h * 0.34, 175);
      const coneR = coneH * Math.tan(Math.min(40, prec.coneRadiusDeg) * DEG2RAD) * 1.15;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy + 40); ctx.lineTo(cx - coneR, cy - coneH); ctx.lineTo(cx + coneR, cy - coneH); ctx.closePath();
      ctx.fillStyle = isDark ? 'rgba(125, 211, 252, 0.14)' : 'rgba(7, 89, 133, 0.11)';
      ctx.fill();
      ctx.strokeStyle = isDark ? 'rgba(125, 211, 252, 0.42)' : 'rgba(7, 89, 133, 0.38)';
      ctx.lineWidth = 1.4; ctx.stroke();

      ctx.beginPath(); ctx.ellipse(cx, cy - coneH, coneR, coneR * 0.30, 0, 0, Math.PI * 2);
      ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);

      const labels = [];
      for (const ps of POLE_STARS) {
        const a = (ps.cycleDeg - 90) * DEG2RAD;
        const sx = cx + coneR * Math.cos(a);
        const sy = cy - coneH + coneR * 0.30 * Math.sin(a);
        const active = ps.id === prec.nearestPoleStar.id;
        ctx.fillStyle = active ? (isDark ? '#fde047' : '#92400e') : p.muted;
        ctx.beginPath(); ctx.arc(sx, sy, active ? 5.2 : 3.2, 0, Math.PI * 2); ctx.fill();
        if (showLabels) labels.push({ text: ps.nameEn, sx, sy: sy - 14, fontSize: 9.2, tier: 'secondary', color: active ? (isDark ? '#fde047' : '#92400e') : p.muted, priority: active ? 1 : 2 });
      }

      const aNow = (prec.precessionAngleDeg - 90) * DEG2RAD;
      const tipX = cx + coneR * Math.cos(aNow);
      const tipY = cy - coneH + coneR * 0.30 * Math.sin(aNow);
      ctx.fillStyle = p.earth;
      ctx.beginPath(); ctx.arc(cx, cy + 40, 30, 0, Math.PI * 2); ctx.fill();
      drawSlimArrow(ctx, cx, cy + 40, tipX, tipY, isDark ? '#fde047' : '#92400e', 2.4, 10);
      ctx.strokeStyle = p.muted; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(cx, cy + 40); ctx.lineTo(cx, cy - coneH - 18); ctx.stroke(); ctx.setLineDash([]);
      if (showLabels) {
        labels.push({ text: 'NEP', sx: cx, sy: cy - coneH - 36, fontSize: 9.8, tier: 'secondary', priority: 2 });
        labels.push({ text: `ค.ศ. ${prec.calendarYear} • ${prec.nearestPoleStar.nameEn}`, sx: cx, sy: cy + 88, fontSize: 11, color: p.accent, priority: 1 });
        flushLabelsGuarded(ctx, labels, bounds, isDark, [{ x: cx, y: cy + 40, r: 32 }], hudAvoid);
      }
      ctx.restore();
      return;
    }

    // Item #6: Exact Solar vs Sidereal Day alignment diagram (Sun center, star ray, red pin, +0.986° arc)
    const al = solveSolarSiderealAlignment(state.solarDayFrac);
    const leftCx = isCompact ? w * 0.5 : w * 0.36;
    const cy = h * 0.52;
    const orbR = Math.min(isCompact ? w * 0.34 : w * 0.23, h * 0.26);
    const rE = isNarrow ? 22 : 28;
    const sunX = leftCx - orbR * 0.65;
    drawSunMarker(ctx, sunX, cy, 20, isDark);

    const e0x = sunX + orbR;
    const e0y = cy;
    const orbRad = al.orbitVisDeg * DEG2RAD;
    const e1x = sunX + orbR * Math.cos(orbRad);
    const e1y = cy - orbR * Math.sin(orbRad);
    ctx.strokeStyle = p.orbit; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.arc(sunX, cy, orbR, -orbRad - 0.14, 0.14, false); ctx.stroke(); ctx.setLineDash([]);

    ctx.globalAlpha = 0.35; ctx.fillStyle = p.earth;
    ctx.beginPath(); ctx.arc(e0x, e0y, rE * 0.85, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = p.earth;
    ctx.beginPath(); ctx.arc(e1x, e1y, rE, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = isDark ? '#34d399' : '#047857'; ctx.lineWidth = 1.6; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(e1x, e1y); ctx.lineTo(e1x - rE - 44, e1y); ctx.stroke(); ctx.setLineDash([]);
    const sd = Math.hypot(sunX - e1x, cy - e1y) || 1;
    drawSlimArrow(ctx, e1x, e1y, e1x + ((sunX - e1x) / sd) * (rE + 44), e1y + ((cy - e1y) / sd) * (rE + 44), p.sun, 1.8, 7);
    const merRad = Math.PI + al.meridianVisDeg * DEG2RAD;
    const mx = e1x + Math.cos(merRad) * (rE + 26);
    const my = e1y - Math.sin(merRad) * (rE + 26);
    drawSlimArrow(ctx, e1x, e1y, mx, my, '#ef4444', 2.2, 7);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.arc(e1x + Math.cos(merRad) * rE, e1y - Math.sin(merRad) * rE, 3.8, 0, Math.PI * 2); ctx.fill();

    if (showLabels) {
      flushLabelsGuarded(ctx, [
        { text: 'ดาวฤกษ์ไกล 360° (23h 56m)', sx: e1x - rE - 46, sy: e1y - 16, fontSize: 9.8, color: isDark ? '#6ee7b7' : '#065f46', priority: 1 },
        { text: 'ดวงอาทิตย์ (+0.986°)', sx: sunX, sy: cy + 32, fontSize: 9.8, color: isDark ? '#fde047' : '#92400e', priority: 2 }
      ], bounds, isDark, [{ x: e1x, y: e1y, r: rE + 4 }, { x: sunX, y: cy, r: 22 }], hudAvoid);
    }

    if (!isCompact) {
      const card = { x: w - 210, y: 74, w: 186, h: 196 };
      recordPmOverlayRect({ kind: 'hud', label: 'อนาเลมมา (EoT vs δ)', x: card.x, y: card.y, w: card.w, h: card.h });
      ctx.save();
      drawRoundedRect(ctx, card.x, card.y, card.w, card.h, 12);
      ctx.fillStyle = isDark ? 'rgba(8, 16, 32, 0.97)' : 'rgba(248, 250, 252, 0.97)';
      ctx.fill(); ctx.strokeStyle = p.cardBorder; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.font = `600 10.5px ${FONT_FAMILY}`; ctx.textAlign = 'center'; ctx.fillStyle = p.accent;
      ctx.fillText('อนาเลมมา (EoT vs δ)', card.x + card.w * 0.5, card.y + 16);
      const pts = computeAnalemmaPoints({ tiltDeg: state.tiltDeg });
      const plotX = (eot) => card.x + card.w * 0.5 + (eot / 19) * (card.w * 0.36);
      const plotY = (dec) => card.y + card.h * 0.54 - (dec / 26) * (card.h * 0.33);
      ctx.strokeStyle = p.orbit; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(card.x + 18, plotY(0)); ctx.lineTo(card.x + card.w - 18, plotY(0)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(plotX(0), card.y + 30); ctx.lineTo(plotX(0), card.y + card.h - 24); ctx.stroke();
      ctx.strokeStyle = isDark ? '#fde047' : '#b45309'; ctx.lineWidth = 1.8;
      ctx.beginPath();
      pts.forEach((pt, i) => { if (i === 0) ctx.moveTo(plotX(pt.eotMin), plotY(pt.declinationDeg)); else ctx.lineTo(plotX(pt.eotMin), plotY(pt.declinationDeg)); });
      ctx.closePath(); ctx.stroke();
      const nowEot = solveEquationOfTime(state.dayOfYear, state.tiltDeg);
      ctx.fillStyle = '#fb7185';
      ctx.beginPath(); ctx.arc(plotX(nowEot.eotMin), plotY(nowEot.declinationDeg), 4, 0, Math.PI * 2); ctx.fill();
      ctx.font = `500 9.5px ${FONT_FAMILY}`; ctx.fillStyle = p.muted;
      ctx.fillText(`Δt = ${nowEot.eotMin >= 0 ? '+' : ''}${nowEot.eotMin.toFixed(1)} นาที (${al.elapsedHours.toFixed(1)}h)`, card.x + card.w * 0.5, card.y + card.h - 12);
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
    const cx = isCompact ? w * 0.5 : w * 0.36;
    const cy = h * 0.49;
    const scale = Math.min(isCompact ? w * 0.38 : w * 0.25, h * 0.30) / maxAu;
    const toPt = (xAu, yAu) => ({ x: cx + xAu * scale, y: cy - yAu * scale });

    if (showHz && maxAu >= SOLAR_HZ_BOUNDS.innerAu) {
      const rOut = Math.min(maxAu * 1.05, SOLAR_HZ_BOUNDS.outerAu) * scale;
      const rIn = SOLAR_HZ_BOUNDS.innerAu * scale;
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, rOut, 0, Math.PI * 2, false); ctx.arc(cx, cy, rIn, 0, Math.PI * 2, true);
      ctx.fillStyle = p.hzFill; ctx.fill();
      ctx.strokeStyle = p.hzStroke; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, rIn, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle = p.orbit; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(cx, cy, scale * 1.0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = p.orbitStrong;
    ctx.beginPath(); ctx.arc(cx, cy, scale * cfg.planet.aAu, 0, Math.PI * 2); ctx.stroke();

    const ePt = toPt(cfg.earthPos.x, cfg.earthPos.y);
    const pPt = toPt(cfg.planetPos.x, cfg.planetPos.y);

    if (showVectors) {
      drawSlimArrow(ctx, ePt.x, ePt.y, cx, cy, isDark ? 'rgba(253, 224, 71, 0.72)' : 'rgba(180, 83, 9, 0.65)', 1.5, 7);
      drawSlimArrow(ctx, ePt.x, ePt.y, pPt.x, pPt.y, isDark ? cfg.planet.colorDark : cfg.planet.colorLight, 2.0, 8);
    }

    const schem = computeSchematicBodyRadii(scale * 1.0, scale * cfg.planet.aAu);
    drawSunMarker(ctx, cx, cy, isTrueScale ? Math.max(3, scale * 0.00465) : Math.max(6, Math.min(18, schem.sunVisualR * 0.65)), isDark);
    ctx.fillStyle = p.earth; ctx.beginPath(); ctx.arc(ePt.x, ePt.y, isTrueScale ? 2.4 : Math.max(4.5, Math.min(8.5, schem.earthVisualR * 0.85)), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = isDark ? cfg.planet.colorDark : cfg.planet.colorLight;
    ctx.beginPath(); ctx.arc(pPt.x, pPt.y, isTrueScale ? 2.8 : Math.max(5.5, Math.min(9.5, schem.planetVisualR * 0.9)), 0, Math.PI * 2); ctx.fill();

    if (showLabels) {
      const l2 = [
        { text: 'โลก', sx: ePt.x, sy: ePt.y + 18, fontSize: 10.5, priority: 1 },
        { text: cfg.planet.nameTh, sx: pPt.x, sy: pPt.y - 18, fontSize: 10.5, color: isDark ? cfg.planet.colorDark : cfg.planet.colorLight, priority: 1 }
      ];
      if (!mechVisible) l2.push({ text: `ε = ${cfg.elongDeg.toFixed(1)}° (${cfg.elongSignedDeg >= 0 ? 'E' : 'W'})`, sx: cx, sy: Math.min(h - 142, cy + scale * maxAu + 26), fontSize: 11, color: p.accent, priority: 1 });
      flushLabelsGuarded(ctx, l2, bounds, isDark, [{ x: cx, y: cy, r: 16 }, { x: ePt.x, y: ePt.y, r: 10 }, { x: pPt.x, y: pPt.y, r: 11 }], hudAvoid);
    }

    if (!isCompact || state.showMobileInset) {
      const cardW = isCompact ? Math.min(200, w - 28) : Math.min(248, w * 0.28);
      const cardX = isCompact ? 14 : w - cardW - 18;
      const cardY = isCompact ? 104 : 74;
      drawHorizonSkyMiniDome(ctx, { x: cardX, y: cardY, w: cardW, h: isCompact ? 132 : 168 }, {
        isDark,
        elongSignedDeg: cfg.elongSignedDeg,
        illuminatedFrac: cfg.illuminatedFrac,
        planetNameTh: cfg.planet.nameTh,
        planetColor: isDark ? cfg.planet.colorDark : cfg.planet.colorLight,
        skyNoteTh: cfg.configLabelTh.split(' (')[0],
        onLabelRect: recordPmOverlayRect,
        onHudRect: recordPmOverlayRect
      });
      if (!isCompact) {
        drawTelescopicPhaseInset(ctx, { x: w - cardW - 18, y: 254, w: cardW, h: 146 }, cfg, isDark);
      } else {
        drawTelescopicPhaseInset(ctx, { x: cardX, y: cardY + 138, w: cardW, h: 118 }, cfg, isDark);
      }
    }
    return;
  }

  if (sub === '3A' || sub === '3B') {
    const syn = solveSynodicAtDay({ planetId: state.synodicPlanetId, day: state.synodicDay });
    const track = computeRetrogradeTrack({ planetId: state.synodicPlanetId, currentDay: state.synodicDay, incScale: 2.2, rolling: true });
    const maxAu = Math.max(1.8, syn.planet.aAu * 1.15);
    const cx = sub === '3B' && !isCompact ? w * 0.30 : w * 0.5;
    const cy = h * 0.50;
    const scale = Math.min(sub === '3B' && !isCompact ? w * 0.22 : w * 0.34, h * 0.28) / maxAu;
    const toPt = (xAu, yAu) => ({ x: cx + xAu * scale, y: cy - yAu * scale });

    ctx.strokeStyle = p.orbit; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(cx, cy, scale, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = p.orbitStrong;
    ctx.beginPath(); ctx.arc(cx, cy, scale * syn.planet.aAu, 0, Math.PI * 2); ctx.stroke();

    const ePt = toPt(syn.earthPos.x, syn.earthPos.y);
    const pPt = toPt(syn.planetPos.x, syn.planetPos.y);

    if (showVectors) drawSlimArrow(ctx, ePt.x, ePt.y, pPt.x, pPt.y, syn.isRetrograde ? p.retro : p.pro, 1.9, 8);
    drawSunMarker(ctx, cx, cy, 14, isDark);
    ctx.fillStyle = p.earth; ctx.beginPath(); ctx.arc(ePt.x, ePt.y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = isDark ? syn.planet.colorDark : syn.planet.colorLight;
    ctx.beginPath(); ctx.arc(pPt.x, pPt.y, 8, 0, Math.PI * 2); ctx.fill();

    if (showLabels) {
      const l3 = [
        { text: 'โลก', sx: ePt.x, sy: ePt.y + 18, fontSize: 10, priority: 1 },
        { text: syn.planet.nameTh, sx: pPt.x, sy: pPt.y - 18, fontSize: 10, priority: 1 }
      ];
      if (sub === '3A' && !mechVisible) l3.push({ text: `S = ${solveSynodicPeriod(state.synodicPlanetId).synodicDays.toFixed(1)} วัน`, sx: cx, sy: Math.min(h - 142, cy + scale * maxAu + 26), fontSize: 11, color: p.accent, priority: 1 });
      flushLabelsGuarded(ctx, l3, bounds, isDark, [{ x: cx, y: cy, r: 16 }, { x: ePt.x, y: ePt.y, r: 9 }, { x: pPt.x, y: pPt.y, r: 10 }], hudAvoid);
    }

    if (sub === '3B' && (!isCompact || state.showMobileInset)) {
      const bandW = isCompact ? Math.min(340, w - 28) : Math.min(400, w * 0.43);
      const bandX = isCompact ? (w - bandW) * 0.5 : w - bandW - 18;
      const bandY = isCompact ? 104 : 74;
      drawEclipticZodiacBand(ctx, { x: bandX, y: bandY, w: bandW, h: isCompact ? 156 : 196 }, {
        isDark,
        trackPts: track.points,
        currentIndex: track.currentIndex,
        stationaryIndices: track.stationaryIndices,
        planetColor: isDark ? syn.planet.colorDark : syn.planet.colorLight,
        planetNameTh: syn.planet.nameTh,
        onLabelRect: recordPmOverlayRect,
        onHudRect: recordPmOverlayRect
      });
    }
    return;
  }

  if (sub === '4A') {
    const o = solveOrbitState({ aAu: state.orbitAAu, e: state.orbitEcc, meanAnomalyDeg: state.orbitMeanDeg });
    const maxR = Math.max(o.QAu * 1.12, showHz ? SOLAR_HZ_BOUNDS.outerAu * 1.05 : 1.5);
    const scale = Math.min(w * 0.36, h * 0.32) / maxR;
    const cx = w * 0.5 + o.cAu * scale * 0.6;
    const cy = h * 0.50;
    const toPt = (xAu, yAu) => ({ x: cx + xAu * scale, y: cy - yAu * scale });

    if (showHz) {
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, SOLAR_HZ_BOUNDS.outerAu * scale, 0, Math.PI * 2, false);
      ctx.arc(cx, cy, SOLAR_HZ_BOUNDS.innerAu * scale, 0, Math.PI * 2, true);
      ctx.fillStyle = p.hzFill; ctx.fill(); ctx.restore();
    }

    const eq = computeEqualAreaSectors({ aAu: state.orbitAAu, e: state.orbitEcc, sectorCount: 3, deltaFrac: 1 / 12 });
    const sectorColors = isDark
      ? ['rgba(125, 211, 252, 0.24)', 'rgba(251, 191, 36, 0.22)', 'rgba(52, 211, 153, 0.22)']
      : ['rgba(7, 89, 133, 0.18)', 'rgba(217, 119, 6, 0.18)', 'rgba(4, 120, 87, 0.18)'];
    eq.sectors.forEach((sec, idx) => {
      ctx.beginPath();
      sec.pts.forEach((pt, j) => { const sp = toPt(pt.x, pt.y); if (j === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y); });
      ctx.closePath(); ctx.fillStyle = sectorColors[idx % sectorColors.length]; ctx.fill();
    });

    const centerPt = toPt(-o.cAu, 0);
    ctx.strokeStyle = p.orbitStrong; ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.ellipse(centerPt.x, centerPt.y, o.aAu * scale, o.bAu * scale, 0, 0, Math.PI * 2); ctx.stroke();

    const pPt = toPt(o.xAu, o.yAu);
    if (showVectors) {
      const vLen = Math.min(72, Math.max(34, o.speedKms * 1.45));
      drawSlimArrow(ctx, pPt.x, pPt.y, pPt.x + o.velDir.x * vLen, pPt.y - o.velDir.y * vLen, isDark ? '#34d399' : '#047857', 2.2, 9);
      drawSlimArrow(ctx, pPt.x, pPt.y, pPt.x + o.gravDir.x * 32, pPt.y - o.gravDir.y * 32, isDark ? '#fb7185' : '#be123c', 1.9, 8);
    }

    drawSunMarker(ctx, cx, cy, 14, isDark);
    ctx.fillStyle = p.accent;
    ctx.beginPath(); ctx.arc(pPt.x, pPt.y, 7.5, 0, Math.PI * 2); ctx.fill();

    if (showLabels) {
      // Radially outward offset so velocity label never sits on top of planet or arrow shafts
      const rx = pPt.x - cx; const ry = pPt.y - cy;
      const rLen = Math.hypot(rx, ry) || 1;
      const l4 = [
        { text: `v = ${o.speedKms.toFixed(1)} km/s`, sx: pPt.x + (rx / rLen) * 38, sy: pPt.y + (ry / rLen) * 28, fontSize: 10.5, color: isDark ? '#6ee7b7' : '#065f46', priority: 1 }
      ];
      if (!mechVisible) l4.push({ text: `P = ${o.periodYr.toFixed(2)} ปี • e = ${o.e.toFixed(2)}`, sx: w * 0.5, sy: Math.min(h - 142, cy + scale * maxR + 22), fontSize: 11, color: p.accent, priority: 1 });
      flushLabelsGuarded(ctx, l4, bounds, isDark, [{ x: cx, y: cy, r: 18 }, { x: pPt.x, y: pPt.y, r: 14 }], hudAvoid);
    }
    return;
  }

  // 4B Hohmann Transfer with Δv₁, Δv₂ burn markers, lead-angle α arc & trajectory chevrons
  const hoh = solveHohmannTransfer({
    fromPlanetId: 'earth',
    toPlanetId: state.hohmannTargetId,
    progress: state.hohmannProgress,
    elapsedDays: state.hohmannElapsedDays,
    loopMode: state.hohmannLoopMode || 'coast'
  });
  const maxR = Math.max(hoh.r1Au, hoh.r2Au) * 1.18;
  const cx = w * 0.5;
  const cy = h * 0.50;
  const scale = Math.min(w * 0.36, h * 0.32) / maxR;
  const toPt = (xAu, yAu) => ({ x: cx + xAu * scale, y: cy - yAu * scale });

  ctx.strokeStyle = p.orbit; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(cx, cy, hoh.r1Au * scale, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = p.orbitStrong;
  ctx.beginPath(); ctx.arc(cx, cy, hoh.r2Au * scale, 0, Math.PI * 2); ctx.stroke();

  // C4 fix: Parametric full transfer ellipse rotated by hoh.rotOff + hoh.launchRot
  ctx.strokeStyle = isDark ? 'rgba(253, 224, 71, 0.38)' : 'rgba(180, 83, 9, 0.32)';
  ctx.lineWidth = 1.5; ctx.setLineDash([4, 5]);
  ctx.beginPath();
  for (let i = 0; i <= 96; i += 1) {
    const nu = (i / 96) * Math.PI * 2;
    const r = (hoh.aTransAu * (1 - hoh.eTrans * hoh.eTrans)) / (1 + hoh.eTrans * Math.cos(nu));
    const th = nu + hoh.rotOff + hoh.launchRot;
    const pt = toPt(r * Math.cos(th), r * Math.sin(th));
    if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke(); ctx.setLineDash([]);

  ctx.strokeStyle = isDark ? '#fde047' : '#b45309'; ctx.lineWidth = 2.3;
  ctx.beginPath();
  for (let i = 0; i <= 48; i += 1) {
    const nu = hoh.isOutward ? (i / 48) * Math.PI : Math.PI + (i / 48) * Math.PI;
    const r = (hoh.aTransAu * (1 - hoh.eTrans * hoh.eTrans)) / (1 + hoh.eTrans * Math.cos(nu));
    const th = nu + hoh.rotOff + hoh.launchRot;
    const pt = toPt(r * Math.cos(th), r * Math.sin(th));
    if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();

  // Burn markers Δv₁ & Δv₂
  const dPt = toPt(hoh.depPos.x, hoh.depPos.y);
  const aPt = toPt(hoh.arrPos.x, hoh.arrPos.y);
  ctx.strokeStyle = '#34d399'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(dPt.x, dPt.y, 9, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#fb7185';
  ctx.beginPath(); ctx.arc(aPt.x, aPt.y, 9, 0, Math.PI * 2); ctx.stroke();

  // Direction chevron at mid-transfer
  const nuMid1 = hoh.isOutward ? Math.PI * 0.5 : Math.PI * 1.5;
  const nuMid2 = nuMid1 + 0.14;
  const rMid1 = (hoh.aTransAu * (1 - hoh.eTrans * hoh.eTrans)) / (1 + hoh.eTrans * Math.cos(nuMid1));
  const rMid2 = (hoh.aTransAu * (1 - hoh.eTrans * hoh.eTrans)) / (1 + hoh.eTrans * Math.cos(nuMid2));
  const thM1 = nuMid1 + hoh.rotOff + hoh.launchRot;
  const thM2 = nuMid2 + hoh.rotOff + hoh.launchRot;
  const m1 = toPt(rMid1 * Math.cos(thM1), rMid1 * Math.sin(thM1));
  const m2 = toPt(rMid2 * Math.cos(thM2), rMid2 * Math.sin(thM2));
  drawSlimArrow(ctx, m1.x, m1.y, m2.x, m2.y, isDark ? '#fde047' : '#b45309', 2.0, 8);

  const fPt = toPt(hoh.fromPos.x, hoh.fromPos.y);
  const tPt = toPt(hoh.toPos.x, hoh.toPos.y);
  const scPt = toPt(hoh.scPos.x, hoh.scPos.y);

  drawSunMarker(ctx, cx, cy, 13, isDark);
  ctx.fillStyle = p.earth; ctx.beginPath(); ctx.arc(fPt.x, fPt.y, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = isDark ? hoh.to.colorDark : hoh.to.colorLight;
  ctx.beginPath(); ctx.arc(tPt.x, tPt.y, 8, 0, Math.PI * 2); ctx.fill();

  // Item #9: Lead-angle arc α between departure ray and target planet t=0 ray
  const leadR = Math.min(hoh.r1Au, hoh.r2Au) * scale * 0.58;
  ctx.save();
  ctx.strokeStyle = isDark ? 'rgba(251, 191, 36, 0.72)' : 'rgba(180, 83, 9, 0.68)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const aStart = -hoh.depAngleRad;
  const aEnd = -hoh.toLaunchAngleRad;
  ctx.arc(cx, cy, leadR, aStart, aEnd, hoh.leadAngleDeg > 0);
  ctx.stroke();
  ctx.restore();

  // Velocity-tangent rotated spacecraft arrow
  ctx.save();
  ctx.translate(scPt.x, scPt.y);
  ctx.rotate(Math.atan2(-hoh.scVelDir.y, hoh.scVelDir.x));
  ctx.fillStyle = isDark ? '#fef08a' : '#92400e';
  ctx.beginPath();
  ctx.moveTo(8.5, 0); ctx.lineTo(-5.5, -5.0); ctx.lineTo(-3.2, 0); ctx.lineTo(-5.5, 5.0);
  ctx.closePath(); ctx.fill();
  ctx.restore();

  if (showLabels) {
    const midA = (hoh.depAngleRad + hoh.toLaunchAngleRad) * 0.5;
    const l4b = [
      { text: 'โลก', sx: fPt.x, sy: fPt.y + 18, fontSize: 10, priority: 1 },
      { text: hoh.to.nameTh, sx: tPt.x, sy: tPt.y - 18, fontSize: 10, priority: 1 },
      { text: 'Δv₁', sx: dPt.x + 18, sy: dPt.y + 14, fontSize: 9.5, color: isDark ? '#6ee7b7' : '#065f46', priority: 2 },
      { text: 'Δv₂', sx: aPt.x - 18, sy: aPt.y - 14, fontSize: 9.5, color: isDark ? '#fda4af' : '#be123c', priority: 2 },
      { text: `α = ${hoh.leadAngleDeg.toFixed(1)}°`, sx: cx + (leadR + 18) * Math.cos(midA), sy: cy - (leadR + 18) * Math.sin(midA), fontSize: 9.5, color: isDark ? '#fcd34d' : '#92400e', priority: 2 }
    ];
    if (!mechVisible) l4b.push({ text: `Δv = ${hoh.dvTotalKms.toFixed(2)} km/s • ${hoh.tTransDays.toFixed(0)} วัน`, sx: cx, sy: Math.min(hoh.r2Au * scale + cy + 18, h - 142), fontSize: 10.5, color: p.accent, priority: 1 });
    flushLabelsGuarded(ctx, l4b, bounds, isDark, [{ x: cx, y: cy, r: 16 }, { x: fPt.x, y: fPt.y, r: 9 }, { x: tPt.x, y: tPt.y, r: 10 }], hudAvoid);
  }
}

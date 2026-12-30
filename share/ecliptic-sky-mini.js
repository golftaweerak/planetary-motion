/**
 * GGieSimulations — Lightweight Shared Ecliptic & Horizon Mini-Dome Helper
 * Pure Vanilla ES Module (Zero-Build, Node-safe, zero CDN, zero emojis).
 * Provides:
 *  - ZODIAC_CONSTELLATIONS (12 ecliptic constellations with simplified stick figures)
 *  - drawHorizonSkyMiniDome(ctx, rect, opts)  — opaque E-S-W twilight/night sky mini-dome
 *  - drawEclipticZodiacBand(ctx, rect, opts)  — opaque 2D ecliptic star-band & retrograde loop
 */

const FONT_FAMILY = "'Sarabun', 'Kanit', 'Noto Sans Thai', sans-serif";

export const ZODIAC_CONSTELLATIONS = Object.freeze([
  {
    id: 'aries', nameTh: 'แกะ', nameEn: 'Ari', lonStart: 28, lonEnd: 53, centerLon: 40,
    stars: [[34.0, 9.9, 2.0], [37.6, 8.5, 2.6], [42.0, 10.6, 3.6], [46.0, 7.6, 4.3]],
    lines: [[0, 1], [1, 2], [2, 3]]
  },
  {
    id: 'taurus', nameTh: 'วัว', nameEn: 'Tau', lonStart: 53, lonEnd: 90, centerLon: 71,
    stars: [[69.7, -5.5, 0.9], [64.5, -5.8, 3.4], [61.9, -4.0, 3.5], [66.0, -3.2, 3.8], [59.9, 4.0, 2.9], [82.5, 5.4, 1.7], [84.7, -2.2, 3.0]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 0], [0, 6], [3, 5], [2, 4]]
  },
  {
    id: 'gemini', nameTh: 'คนคู่', nameEn: 'Gem', lonStart: 90, lonEnd: 118, centerLon: 105,
    stars: [[110.2, 10.1, 1.6], [113.2, 6.7, 1.1], [104.5, 2.0, 3.5], [107.0, -1.5, 3.1], [99.1, -6.7, 1.9], [93.5, 0.9, 2.9], [101.3, 6.9, 3.0]],
    lines: [[0, 6], [6, 5], [1, 2], [2, 3], [3, 4], [0, 1], [6, 2]]
  },
  {
    id: 'cancer', nameTh: 'ปู', nameEn: 'Cnc', lonStart: 118, lonEnd: 138, centerLon: 128,
    stars: [[127.5, 0.8, 3.9], [128.7, -3.1, 3.5], [125.0, 9.6, 4.2], [134.5, -5.1, 4.3], [122.0, -5.0, 3.5]],
    lines: [[0, 1], [0, 2], [1, 3], [1, 4]]
  },
  {
    id: 'leo', nameTh: 'สิงโต', nameEn: 'Leo', lonStart: 138, lonEnd: 173, centerLon: 155,
    stars: [[149.8, 0.5, 1.4], [148.2, 4.9, 3.5], [149.6, 8.8, 2.0], [146.5, 11.4, 3.4], [141.4, 9.7, 3.0], [161.3, 14.3, 2.6], [164.5, 9.7, 3.3], [171.6, 12.3, 2.1]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5], [5, 7], [7, 6], [6, 0]]
  },
  {
    id: 'virgo', nameTh: 'หญิงสาว', nameEn: 'Vir', lonStart: 173, lonEnd: 218, centerLon: 195,
    stars: [[176.2, 0.7, 3.6], [184.0, 2.8, 3.9], [190.1, 2.8, 2.7], [194.2, 8.6, 3.4], [203.8, -2.1, 1.0], [199.5, 11.8, 2.8], [210.5, 2.2, 3.4]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 5], [2, 4], [4, 6]]
  },
  {
    id: 'libra', nameTh: 'คันชั่ง', nameEn: 'Lib', lonStart: 218, lonEnd: 241, centerLon: 230,
    stars: [[225.1, 0.4, 2.8], [229.4, 8.5, 2.6], [235.1, -1.7, 3.9], [231.0, -7.6, 3.3]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2]]
  },
  {
    id: 'scorpius', nameTh: 'แมงป่อง', nameEn: 'Sco', lonStart: 241, lonEnd: 266, centerLon: 253,
    stars: [[242.6, 1.0, 2.6], [242.9, -2.0, 2.3], [243.4, -5.5, 2.9], [249.8, -4.6, 1.0], [254.0, -10.5, 2.3], [260.5, -13.4, 1.6]],
    lines: [[0, 1], [1, 2], [1, 3], [3, 4], [4, 5]]
  },
  {
    id: 'sagittarius', nameTh: 'คนยิงธนู', nameEn: 'Sgr', lonStart: 266, lonEnd: 299, centerLon: 282,
    stars: [[271.2, -7.0, 3.0], [274.5, -11.0, 2.7], [276.2, -2.1, 2.8], [282.3, -2.9, 2.0], [284.7, -6.5, 2.6], [280.1, -10.8, 3.1], [289.2, -5.5, 3.3]],
    lines: [[0, 1], [1, 5], [5, 4], [4, 3], [3, 2], [2, 0], [3, 6], [6, 4]]
  },
  {
    id: 'capricornus', nameTh: 'มังกร', nameEn: 'Cap', lonStart: 299, lonEnd: 327, centerLon: 313,
    stars: [[303.9, 6.9, 3.6], [304.0, 4.6, 3.1], [312.6, -2.6, 4.1], [321.8, -2.6, 3.7], [323.5, -2.1, 2.9], [316.0, -8.5, 4.1]],
    lines: [[0, 1], [1, 2], [2, 5], [5, 3], [3, 4], [4, 0]]
  },
  {
    id: 'aquarius', nameTh: 'คนแบกหม้อน้ำ', nameEn: 'Aqr', lonStart: 327, lonEnd: 351, centerLon: 339,
    stars: [[323.4, 8.6, 2.9], [333.3, 10.6, 3.0], [336.9, 8.3, 3.8], [341.0, -1.6, 3.3], [344.2, -8.2, 3.3], [338.8, -5.4, 4.0]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 5], [5, 4]]
  },
  {
    id: 'pisces', nameTh: 'ปลาคู่', nameEn: 'Psc', lonStart: 351, lonEnd: 388, centerLon: 10,
    stars: [[352.6, 7.6, 3.8], [358.2, 8.8, 4.1], [6.4, 7.2, 4.3], [14.5, 5.4, 4.5], [29.4, -9.1, 3.8], [21.3, 2.1, 3.6], [19.8, 8.4, 4.3]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]]
  }
]);

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function wrapDeg360(d) {
  return ((d % 360) + 360) % 360;
}

function boxesOverlap(a, b, gap = 3) {
  return !(
    a.x + a.w + gap <= b.x ||
    b.x + b.w + gap <= a.x ||
    a.y + a.h + gap <= b.y ||
    b.y + b.h + gap <= a.y
  );
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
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

function placeMeasuredText(ctx, text, cx, cy, {
  rect,
  placedBoxes,
  align = 'center',
  font = `600 10.5px ${FONT_FAMILY}`,
  fill = '#e2e8f0',
  halo = 'rgba(7, 14, 32, 0.92)',
  haloWidth = 3,
  padX = 3,
  padY = 2,
  onLabelRect = null,
  skipOnOverlap = true
} = {}) {
  ctx.font = font;
  const m = ctx.measureText(String(text));
  const fs = parseFloat((font.match(/(\d+(?:\.\d+)?)px/) || [])[1] || '10.5');
  const tw = m.width;
  const th = Math.ceil(fs * 1.45);
  const w = tw + padX * 2;
  const h = th + padY * 2;

  let x = align === 'left' ? cx : align === 'right' ? cx - w : cx - w * 0.5;
  let y = cy - h * 0.5;
  x = clamp(x, rect.x + 4, rect.x + rect.w - w - 4);
  y = clamp(y, rect.y + 4, rect.y + rect.h - h - 4);

  const box = { x, y, w, h };
  if (skipOnOverlap && placedBoxes.some((b) => boxesOverlap(box, b, 2))) {
    return false;
  }
  placedBoxes.push(box);

  ctx.save();
  ctx.font = font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = haloWidth;
  ctx.strokeStyle = halo;
  const tx = x + padX;
  const ty = y + h * 0.5;
  ctx.strokeText(String(text), tx, ty);
  ctx.fillStyle = fill;
  ctx.fillText(String(text), tx, ty);
  ctx.restore();

  if (typeof onLabelRect === 'function') {
    onLabelRect({ kind: 'label', text: String(text), x, y, w, h, priority: 2 });
  }
  return true;
}

/**
 * Draws an opaque E–S–W horizon sky mini-dome inset showing the target planet's
 * twilight/night visibility relative to the Sun.
 */
export function drawHorizonSkyMiniDome(ctx, rect, opts = {}) {
  if (!ctx || !rect || rect.w < 120 || rect.h < 90) return;
  const {
    isDark = true,
    elongSignedDeg = 35,
    planetNameTh = 'ดาวศุกร์',
    planetColor = isDark ? '#fde68a' : '#b45309',
    titleTh = 'มุมมองขอบฟ้าผู้สังเกต',
    skyNoteTh = '',
    illuminatedFrac = null,
    onLabelRect = null,
    onHudRect = null
  } = opts;

  if (typeof onHudRect === 'function') {
    onHudRect({ kind: 'hud', text: titleTh, x: rect.x, y: rect.y, w: rect.w, h: rect.h });
  }

  const placedBoxes = [];
  const bg = isDark ? '#070e20' : '#ffffff';
  const border = isDark ? 'rgba(125, 211, 252, 0.34)' : 'rgba(7, 89, 133, 0.30)';
  const ink = isDark ? '#e2e8f0' : '#0f172a';
  const muted = isDark ? '#94a3b8' : '#475569';
  const halo = isDark ? 'rgba(7, 14, 32, 0.96)' : 'rgba(255, 255, 255, 0.96)';

  const absElong = Math.abs(elongSignedDeg);
  const isEvening = elongSignedDeg >= 0;
  const isOpposition = absElong >= 135;
  const isConjunction = absElong < 10;

  ctx.save();
  // Opaque card backdrop so zero background stage labels bleed through
  drawRoundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = border;
  ctx.stroke();

  // Clip inner dome
  const innerPad = 8;
  const hdrH = 22;
  const skyX = rect.x + innerPad;
  const skyY = rect.y + hdrH + 4;
  const skyW = rect.w - innerPad * 2;
  const skyH = rect.h - hdrH - innerPad - (skyNoteTh ? 20 : 6);
  const horY = skyY + skyH * 0.78;
  const domeR = Math.min(skyW * 0.44, skyH * 0.70);
  const domeCx = skyX + skyW * 0.5;

  // Header title
  placeMeasuredText(ctx, titleTh, rect.x + rect.w * 0.5, rect.y + 14, {
    rect, placedBoxes,
    font: `600 10.5px ${FONT_FAMILY}`,
    fill: isDark ? '#7dd3fc' : '#075985',
    halo, skipOnOverlap: false
  });

  // Sky dome semicircle gradient
  ctx.save();
  ctx.beginPath();
  ctx.arc(domeCx, horY, domeR, Math.PI, 0, false);
  ctx.closePath();
  ctx.clip();

  const skyGrad = ctx.createLinearGradient(domeCx, horY - domeR, domeCx, horY);
  if (isOpposition) {
    skyGrad.addColorStop(0, isDark ? '#050b1c' : '#1e293b');
    skyGrad.addColorStop(1, isDark ? '#0f2347' : '#334155');
  } else if (isConjunction) {
    skyGrad.addColorStop(0, '#0ea5e9');
    skyGrad.addColorStop(1, '#fde68a');
  } else {
    skyGrad.addColorStop(0, '#09142b');
    skyGrad.addColorStop(0.62, isEvening ? '#1e3a5f' : '#1d3557');
    skyGrad.addColorStop(1, isEvening ? '#b45309' : '#c2410c');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(skyX, skyY, skyW, skyH);

  // Subtle circular background stars (never fillRect!)
  const starAlpha = isConjunction ? 0.12 : isOpposition ? 0.85 : 0.62;
  ctx.fillStyle = `rgba(241, 245, 249, ${starAlpha})`;
  const starSeeds = [
    [-0.62, 0.55, 1.1], [-0.35, 0.78, 0.9], [0.05, 0.84, 1.2], [0.38, 0.72, 1.0],
    [0.64, 0.52, 1.1], [-0.48, 0.34, 0.8], [0.22, 0.48, 0.9], [-0.15, 0.60, 0.8]
  ];
  for (const [sx, sy, sr] of starSeeds) {
    ctx.beginPath();
    ctx.arc(domeCx + sx * domeR, horY - sy * domeR, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Horizon twilight glow near West (evening) or East (morning)
  if (!isOpposition) {
    const glowX = isEvening ? domeCx + domeR * 0.78 : domeCx - domeR * 0.78;
    const gRad = ctx.createRadialGradient(glowX, horY, 2, glowX, horY, domeR * 0.65);
    gRad.addColorStop(0, isConjunction ? 'rgba(253, 224, 71, 0.85)' : 'rgba(251, 146, 60, 0.58)');
    gRad.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = gRad;
    ctx.fillRect(skyX, skyY, skyW, skyH);
  }

  // Dashed ecliptic arc across dome
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.42)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(domeCx - domeR * 0.95, horY);
  ctx.quadraticCurveTo(domeCx, horY - domeR * 1.18, domeCx + domeR * 0.95, horY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Dome rim & horizon line
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.55)' : 'rgba(51, 65, 85, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(domeCx, horY, domeR, Math.PI, 0, false);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(skyX + 4, horY);
  ctx.lineTo(skyX + skyW - 4, horY);
  ctx.stroke();

  // Sun marker near horizon (or below in midnight opposition)
  let sunX = domeCx;
  let sunY = horY + 12;
  if (!isOpposition) {
    sunX = isEvening ? domeCx + domeR * 0.82 : domeCx - domeR * 0.82;
    sunY = isConjunction ? horY - domeR * 0.24 : horY + 6;
  }
  ctx.save();
  const sGlow = ctx.createRadialGradient(sunX, sunY, 1, sunX, sunY, 12);
  sGlow.addColorStop(0, '#fef08a');
  sGlow.addColorStop(0.5, 'rgba(245, 158, 11, 0.65)');
  sGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = sGlow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Target planet altitude along ecliptic arc based on elongation
  let pX;
  let pY;
  if (isOpposition) {
    pX = domeCx;
    pY = horY - domeR * 0.72;
  } else {
    const altFrac = clamp(absElong / 95, 0.08, 0.86);
    const side = isEvening ? 1 : -1;
    pX = domeCx + side * domeR * (0.76 - altFrac * 0.48);
    pY = horY - domeR * (0.10 + altFrac * 0.68);
  }
  // Target planet drawn as a phase-lit miniature sphere facing the Sun below/near horizon
  ctx.save();
  const pGlow = ctx.createRadialGradient(pX, pY, 1, pX, pY, 12);
  pGlow.addColorStop(0, planetColor);
  pGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = pGlow;
  ctx.beginPath();
  ctx.arc(pX, pY, 12, 0, Math.PI * 2);
  ctx.fill();

  const pDiscR = 5.0;
  ctx.fillStyle = isDark ? '#1e293b' : '#94a3b8';
  ctx.beginPath();
  ctx.arc(pX, pY, pDiscR, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(pX, pY, pDiscR, 0, Math.PI * 2);
  ctx.clip();
  const k = illuminatedFrac !== null ? clamp(illuminatedFrac, 0, 1) : (isOpposition ? 1 : 0.55);
  const darkDiscCol = isDark ? '#1e293b' : '#94a3b8';
  if (isOpposition || k >= 0.98) {
    ctx.fillStyle = planetColor;
    ctx.fillRect(pX - pDiscR, pY - pDiscR, pDiscR * 2, pDiscR * 2);
  } else if (k > 0.02) {
    // Exact orthographic ellipse terminator rotated toward the Sun marker
    const angToSun = Math.atan2(sunY - pY, sunX - pX);
    ctx.translate(pX, pY);
    ctx.rotate(angToSun);
    ctx.fillStyle = planetColor;
    ctx.beginPath();
    ctx.arc(0, 0, pDiscR, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.fill();
    const rx = Math.abs(2 * k - 1) * pDiscR;
    ctx.fillStyle = k >= 0.5 ? planetColor : darkDiscCol;
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(0.05, rx), pDiscR, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.75)' : 'rgba(15,23,42,0.55)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.arc(pX, pY, pDiscR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Compass labels (E–S–W)
  placeMeasuredText(ctx, 'E', domeCx - domeR * 0.92, horY + 11, {
    rect, placedBoxes, font: `600 9.5px ${FONT_FAMILY}`, fill: muted, halo, skipOnOverlap: false
  });
  placeMeasuredText(ctx, 'S', domeCx, horY + 11, {
    rect, placedBoxes, font: `600 9.5px ${FONT_FAMILY}`, fill: muted, halo, skipOnOverlap: false
  });
  placeMeasuredText(ctx, 'W', domeCx + domeR * 0.92, horY + 11, {
    rect, placedBoxes, font: `600 9.5px ${FONT_FAMILY}`, fill: muted, halo, skipOnOverlap: false
  });

  // Planet label
  placeMeasuredText(ctx, planetNameTh, pX, pY - 12, {
    rect, placedBoxes, font: `600 10px ${FONT_FAMILY}`, fill: ink, halo, onLabelRect, skipOnOverlap: true
  });

  if (skyNoteTh) {
    placeMeasuredText(ctx, skyNoteTh, rect.x + rect.w * 0.5, rect.y + rect.h - 11, {
      rect, placedBoxes, font: `500 9.5px ${FONT_FAMILY}`, fill: muted, halo, skipOnOverlap: true
    });
  }

  ctx.restore();
}

/**
 * Draws an opaque 2D ecliptic zodiac star-band with constellation lines,
 * circular stars, and an apparent planetary retrograde path.
 */
export function drawEclipticZodiacBand(ctx, rect, opts = {}) {
  if (!ctx || !rect || rect.w < 180 || rect.h < 90) return;
  const {
    isDark = true,
    trackPts = [],
    currentIndex = -1,
    stationaryIndices = [],
    planetColor = isDark ? '#fb7185' : '#be123c',
    planetNameTh = 'ดาวอังคาร',
    titleTh = 'แถบกลุ่มดาวจักรราศี (การเคลื่อนที่ถอยหลังปรากฏ)',
    onLabelRect = null,
    onHudRect = null
  } = opts;

  if (typeof onHudRect === 'function') {
    onHudRect({ kind: 'hud', text: titleTh, x: rect.x, y: rect.y, w: rect.w, h: rect.h });
  }

  const placedBoxes = [];
  const bg = isDark ? '#070e20' : '#ffffff';
  const border = isDark ? 'rgba(125, 211, 252, 0.34)' : 'rgba(7, 89, 133, 0.30)';
  const ink = isDark ? '#e2e8f0' : '#0f172a';
  const muted = isDark ? '#94a3b8' : '#475569';
  const halo = isDark ? 'rgba(7, 14, 32, 0.96)' : 'rgba(255, 255, 255, 0.96)';

  ctx.save();
  drawRoundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = border;
  ctx.stroke();

  const padL = 14;
  const padR = 14;
  const padT = 26;
  const padB = 22;
  const inner = {
    x: rect.x + padL,
    y: rect.y + padT,
    w: Math.max(80, rect.w - padL - padR),
    h: Math.max(40, rect.h - padT - padB)
  };

  placeMeasuredText(ctx, titleTh, rect.x + rect.w * 0.5, rect.y + 13, {
    rect, placedBoxes,
    font: `600 10.5px ${FONT_FAMILY}`,
    fill: isDark ? '#7dd3fc' : '#075985',
    halo, skipOnOverlap: false
  });

  // Compute continuous longitude range from trackPts (fallback 0..120 deg)
  let lonMin = 0;
  let lonMax = 120;
  let latAbsMax = 8;
  if (trackPts.length >= 2) {
    const uVals = trackPts.map((p) => (Number.isFinite(p.unwrappedLonDeg) ? p.unwrappedLonDeg : p.lonDeg));
    const minU = Math.min(...uVals);
    const maxU = Math.max(...uVals);
    const span = Math.max(28, maxU - minU);
    lonMin = minU - span * 0.14;
    lonMax = maxU + span * 0.14;
    const maxLat = Math.max(5.5, ...trackPts.map((p) => Math.abs(p.latDeg || 0)));
    latAbsMax = Math.min(18, maxLat * 1.45);
  }
  const lonSpan = Math.max(10, lonMax - lonMin);
  // Astronomical sky convention: East (increasing longitude) to the LEFT
  const toX = (uLon) => inner.x + inner.w - ((uLon - lonMin) / lonSpan) * inner.w;
  const toY = (lat) => inner.y + inner.h * 0.5 - (lat / latAbsMax) * (inner.h * 0.44);

  // Subtle inner sky background
  ctx.fillStyle = isDark ? 'rgba(2, 6, 23, 0.72)' : 'rgba(241, 245, 249, 0.90)';
  ctx.fillRect(inner.x, inner.y, inner.w, inner.h);

  // Clip inside plot area for zodiac lines & track
  ctx.save();
  ctx.beginPath();
  ctx.rect(inner.x, inner.y, inner.w, inner.h);
  ctx.clip();

  // Ecliptic reference line (beta = 0)
  const ecY = toY(0);
  ctx.strokeStyle = isDark ? 'rgba(253, 224, 71, 0.34)' : 'rgba(180, 83, 9, 0.34)';
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(inner.x, ecY);
  ctx.lineTo(inner.x + inner.w, ecY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Mark 0°/360° Vernal Equinox wrap boundary if inside window
  for (const eqLon of [0, 360, 720]) {
    if (eqLon > lonMin + 2 && eqLon < lonMax - 2) {
      const ex = toX(eqLon);
      ctx.save();
      ctx.strokeStyle = isDark ? 'rgba(248, 250, 252, 0.35)' : 'rgba(15, 23, 42, 0.28)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ex, inner.y); ctx.lineTo(ex, inner.y + inner.h); ctx.stroke();
      ctx.restore();
      placeMeasuredText(ctx, '0°/360°', ex, inner.y + 18, {
        rect: inner, placedBoxes, font: `600 8.5px ${FONT_FAMILY}`, fill: muted, halo, skipOnOverlap: true
      });
    }
  }

  // Render zodiac constellations visible in [lonMin, lonMax]
  const lineCol = isDark ? 'rgba(125, 211, 252, 0.30)' : 'rgba(7, 89, 133, 0.28)';
  const starCol = isDark ? 'rgba(226, 232, 240, 0.78)' : 'rgba(15, 23, 42, 0.55)';
  const zodiacToLabel = [];

  for (const con of ZODIAC_CONSTELLATIONS) {
    for (const cycle of [-360, 0, 360, 720]) {
      const shiftStart = con.lonStart + cycle;
      const shiftEnd = con.lonEnd + cycle;
      if (shiftEnd < lonMin - 5 || shiftStart > lonMax + 5) continue;
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 0.9;
      for (const [i, j] of con.lines) {
        const s1 = con.stars[i];
        const s2 = con.stars[j];
        if (!s1 || !s2) continue;
        ctx.beginPath();
        ctx.moveTo(toX(s1[0] + cycle), toY(s1[1]));
        ctx.lineTo(toX(s2[0] + cycle), toY(s2[1]));
        ctx.stroke();
      }
      ctx.fillStyle = starCol;
      for (const [slon, slat, mag] of con.stars) {
        const px = toX(slon + cycle);
        const py = toY(slat);
        const r = clamp(2.6 - mag * 0.32, 0.85, 2.2);
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      const cLon = con.centerLon + cycle;
      if (cLon >= lonMin + 4 && cLon <= lonMax - 4) {
        zodiacToLabel.push({ x: toX(cLon), text: `${con.nameTh} (${con.nameEn})` });
      }
    }
  }

  // Draw planetary track (prograde = cyan/sky, retrograde = amber/crimson) with smooth tail fade
  if (trackPts.length >= 2) {
    const proCol = isDark ? '#7dd3fc' : '#0369a1';
    const retCol = isDark ? '#fb7185' : '#be123c';
    const fadeCutoff = Math.max(1, Math.floor(trackPts.length * 0.25));
    for (let i = 1; i < trackPts.length; i += 1) {
      const a = trackPts[i - 1];
      const b = trackPts[i];
      const au = Number.isFinite(a.unwrappedLonDeg) ? a.unwrappedLonDeg : a.lonDeg;
      const bu = Number.isFinite(b.unwrappedLonDeg) ? b.unwrappedLonDeg : b.lonDeg;
      const isRet = Boolean(a.isRetrograde || b.isRetrograde);
      ctx.save();
      ctx.globalAlpha = i < fadeCutoff ? 0.2 + 0.8 * (i / fadeCutoff) : 1.0;
      ctx.strokeStyle = isRet ? retCol : proCol;
      ctx.lineWidth = isRet ? 2.6 : 1.8;
      ctx.beginPath();
      ctx.moveTo(toX(au), toY(a.latDeg || 0));
      ctx.lineTo(toX(bu), toY(b.latDeg || 0));
      ctx.stroke();
      ctx.restore();
    }

    // Stationary markers
    for (const idx of stationaryIndices) {
      const pt = trackPts[idx];
      if (!pt) continue;
      const u = Number.isFinite(pt.unwrappedLonDeg) ? pt.unwrappedLonDeg : pt.lonDeg;
      const sx = toX(u);
      const sy = toY(pt.latDeg || 0);
      ctx.fillStyle = isDark ? '#fde047' : '#b45309';
      ctx.beginPath();
      ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Live planet marker
    const cur = trackPts[clamp(currentIndex, 0, trackPts.length - 1)];
    if (cur) {
      const cu = Number.isFinite(cur.unwrappedLonDeg) ? cur.unwrappedLonDeg : cur.lonDeg;
      const cx = toX(cu);
      const cy = toY(cur.latDeg || 0);
      const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, 10);
      glow.addColorStop(0, planetColor);
      glow.addColorStop(1, 'rgba(251, 113, 133, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = planetColor;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.0;
      ctx.stroke();

      placeMeasuredText(ctx, `${planetNameTh}${cur.isRetrograde ? ' (ถอยหลัง)' : ''}`, cx, cy - 13, {
        rect: inner, placedBoxes, font: `600 9.8px ${FONT_FAMILY}`, fill: ink, halo, onLabelRect, skipOnOverlap: true
      });
    }
  }
  ctx.restore();

  // Zodiac labels below inner box
  for (const z of zodiacToLabel.slice(0, 6)) {
    placeMeasuredText(ctx, z.text, z.x, inner.y + inner.h + 11, {
      rect, placedBoxes, font: `500 9.2px ${FONT_FAMILY}`, fill: muted, halo, skipOnOverlap: true
    });
  }

  // Axis orientation hint
  placeMeasuredText(ctx, '← ตะวันออก (E)', inner.x + 4, inner.y + 9, {
    rect: inner, placedBoxes, align: 'left', font: `500 8.8px ${FONT_FAMILY}`, fill: muted, halo, skipOnOverlap: true
  });
  placeMeasuredText(ctx, 'ตะวันตก (W) →', inner.x + inner.w - 4, inner.y + 9, {
    rect: inner, placedBoxes, align: 'right', font: `500 8.8px ${FONT_FAMILY}`, fill: muted, halo, skipOnOverlap: true
  });

  // Inner border
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(51, 65, 85, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(inner.x, inner.y, inner.w, inner.h);

  // Longitude ticks hint at bottom edges (astronomical sky convention: λ decreases left → right)
  const leftLon = Math.round(wrapDeg360(lonMax));
  const rightLon = Math.round(wrapDeg360(lonMin));
  placeMeasuredText(ctx, `λ ${leftLon}°`, inner.x + 4, inner.y + inner.h - 8, {
    rect: inner, placedBoxes, align: 'left', font: `500 8.5px ${FONT_FAMILY}`, fill: muted, halo, skipOnOverlap: true
  });
  placeMeasuredText(ctx, `λ ${rightLon}°`, inner.x + inner.w - 4, inner.y + inner.h - 8, {
    rect: inner, placedBoxes, align: 'right', font: `500 8.5px ${FONT_FAMILY}`, fill: muted, halo, skipOnOverlap: true
  });

  ctx.restore();
}

/**
 * Planetary Motion Lab — Main App Controller
 * Strict On-Demand rAF (IdleRAF = 0 when paused), ?embed=1 boots in 2D Diagram (0 WebGL),
 * silent --disable-webgl fallback, Aurora Engine v3.6 DPR settle & Thai font redraw,
 * 8 Auto-Checked Missions (0/8 initial), Quiz Bridge & Offline PWA.
 */

import {
  solveAxialSeasons,
  solveEquationOfTime,
  solveAxialPrecession,
  formatDayOfYearTh,
  formatHoursShort,
  applyTurntableDrag
} from './core/physics-axial-time.js?v=18';
import {
  solvePlanetaryConfiguration,
  getConfigSnapOffsetDeg,
  advancePlanetaryConfigContinuous
} from './core/physics-configurations.js?v=18';
import { solveSynodicPeriod, solveSynodicAtDay } from './core/physics-synodic-retrograde.js?v=18';
import { solveOrbitState, solveHohmannTransfer } from './core/physics-kepler.js?v=18';
import {
  PM_BRIDGE_SCHEMA,
  QUICK_SCENARIOS,
  GLOSSARY_TERMS,
  getActiveParamSubview,
  computeDynamicMechanismSummary
} from './core/scenarios.js?v=18';
import {
  createInitialState,
  DEFAULT_STATE,
  LAB_MISSIONS,
  canUnlockMissionSolve,
  evaluateMission
} from './core/missions.js?v=18';
import { renderDiagram2D, setDiagram2DRedrawCallback } from './render/diagram-2d.js?v=18';
import { renderOrbit3D, setOrbit3DRedrawCallback, disposeOrbit3D, projectBodyHitTargets } from './render/diorama-orbit-3d.js?v=18';
import { renderMiniChart } from './render/mini-chart.js?v=18';
import { renderLiveCharts } from './render/charts.js?v=18';
import { renderStaticMath, texToHtml } from '../share/math-core.js?v=13';
import { parseSimBridgeParams } from '../share/sim-bridge.js?v=13';
import { attachSharedLabControls, initPhysicsGoldenUx, syncCameraHintTip } from '../share/physics-lab-shell.js?v=13';
import { applyExternalThemeSync } from '../share/aurora-sidebar.js?v=13';
import {
  registerLabMissions,
  recordMissionComplete,
  markMissionAssisted,
  clearMissionAssisted,
  isMissionAssisted,
  recordSimInteract,
  bindSimInteractListeners
} from '../share/sim-gamification.js?v=13';

const LAB_KEY = 'planetary-motion';
const STANDALONE_URL = 'https://golftaweerak.github.io/planetary-motion/';
const MISSIONS_DONE_KEY = 'pm_missions_done_v1';
const TIP_KEY = 'pm_tip_dismissed_v1';
const SPEEDS = [0.25, 0.5, 1, 2];

const SUB_VIEWS = {
  mode1: [
    { key: '1A', label: 'แกนขนาน & วัน–คืน' },
    { key: '1B', label: 'เวลา & ส่ายแกนโลก' }
  ],
  mode2: [
    { key: '2A', label: 'ดาวเคราะห์วงใน' },
    { key: '2B', label: 'ดาวเคราะห์วงนอก' }
  ],
  mode3: [
    { key: '3A', label: 'คาบซินอดิก' },
    { key: '3B', label: 'ถอยหลังปรากฏ' }
  ],
  mode4: [
    { key: '4A', label: 'กฎพื้นที่เท่ากัน & Vis-Viva' },
    { key: '4B', label: 'ถ่ายโอนโฮมันน์' }
  ]
};

function isDarkMode() {
  const root = document.documentElement;
  return root.classList.contains('dark')
    || root.getAttribute('data-color-mode') === 'dark'
    || root.getAttribute('data-theme') === 'dark';
}

function syncThemeMeta() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDarkMode() ? '#060b19' : '#eef2f9');
}

export function initPlanetaryMotionApp({ initAuroraSidebar, toggleColorMode }) {
  if (document.documentElement.getAttribute('data-theme') === 'night-vision') {
    document.documentElement.removeAttribute('data-theme');
  }

  const state = createInitialState();
  const parsedBridge = parseSimBridgeParams(window.location.search, { ...PM_BRIDGE_SCHEMA, speeds: SPEEDS });
  const isEmbed = parsedBridge.isEmbed;
  if (parsedBridge.meta.preset) {
    const sc = QUICK_SCENARIOS.find((x) => x.id === parsedBridge.meta.preset);
    if (sc?.patch) Object.assign(state, sc.patch);
  }
  Object.assign(state, parsedBridge.patch);
  if (isEmbed && !parsedBridge.meta.explicitView) {
    state.viewMode = 'diagram';
  }
  if (parsedBridge.meta.mechOverride !== null) {
    state.layers.showMechBar = parsedBridge.meta.mechOverride;
  }
  if (parsedBridge.meta.theme || parsedBridge.meta.shop) {
    applyExternalThemeSync({ colorMode: parsedBridge.meta.theme, shopTheme: parsedBridge.meta.shop });
  }
  syncThemeMeta();

  const cam = { yawDeg: 28, pitchDeg: 32, zoom: 1.0 };
  let activeMissionId = null;
  let missionAttempts = 0;
  let missionHintViewed = false;
  let completedMissions = new Set();
  try {
    const saved = JSON.parse(localStorage.getItem(MISSIONS_DONE_KEY) || '[]');
    if (Array.isArray(saved)) completedMissions = new Set(saved);
  } catch { /* ignore */ }
  const saveMissions = () => {
    try { localStorage.setItem(MISSIONS_DONE_KEY, JSON.stringify([...completedMissions])); } catch { /* ignore */ }
  };

  initAuroraSidebar?.({
    sidebarId: 'controlSidebar',
    toggleBtnId: 'ggSidebarToggleBtn',
    closeBtnId: 'ggSidebarCloseBtn',
    defaultOpenDesktop: !isEmbed,
    currentLab: LAB_KEY
  });

  registerLabMissions(LAB_KEY, LAB_MISSIONS.length);
  bindSimInteractListeners(LAB_KEY);

  const goldenUx = initPhysicsGoldenUx({
    storageKey: 'pm_show_all_params_v1',
    glossaryTerms: GLOSSARY_TERMS,
    sidebarId: 'controlSidebar',
    popoverId: 'pmTermPopover',
    showAllId: 'chkShowAllParams',
    chartsSheetBtnId: 'pmChartsSheetBtn',
    onBeforeOpenSheet: () => {
      if (quickBarOpen) setQuickBarOpen(false);
    }
  });

  const canvas = document.getElementById('pmCanvas');
  const ctx = canvas?.getContext('2d');
  const panelStage = document.getElementById('panelStage');
  const panelCharts = document.getElementById('panelCharts');
  const subViewBar = document.getElementById('pmSubViewBar');
  const mechBar = document.getElementById('pmMechanismBar');
  const tipEl = document.getElementById('pmFirstTimeTip');
  const displayPop = document.getElementById('pmDisplayPopover');
  const displayBtn = document.getElementById('pmDisplayBtn');
  const playBtn = document.getElementById('pmPlayBtn');
  const speedBtn = document.getElementById('pmSpeedBtn');
  const dockStatus = document.getElementById('pmDockStatus');
  const miniCard = document.getElementById('pmMiniChartCard');
  const miniCanvas = document.getElementById('pmMiniChartCanvas');
  const splitBtn = document.getElementById('pmSplitBtn');
  const quickWrap = document.getElementById('pmQuickWrap');
  const quickBar = document.getElementById('pmQuickBar');
  const quickToggleBtn = document.getElementById('pmQuickToggleBtn');
  const dayNightBar = document.getElementById('pmDayNightBar');

  let webglFellBack = false;
  let rafId = 0;
  let dampRafId = 0;
  let lastFrameMs = 0;
  let dampLastMs = 0;
  let velYaw = 0;
  let velPitch = 0;
  let quickBarOpen = false;
  let cachedW = 0;
  let cachedH = 0;
  let miniUserToggled = false;

  const syncMiniCollapseLabel = () => {
    const btn = document.getElementById('pmMiniCollapseBtn');
    if (btn && miniCard) {
      btn.textContent = miniCard.classList.contains('is-collapsed') ? 'กราฟ' : 'พับ';
    }
  };
  const syncMiniCollapseForViewport = () => {
    if (!miniCard || miniUserToggled) return;
    const sub = getActiveParamSubview(state);
    const hasSkyInset = ['1B', '2A', '2B', '3B'].includes(sub);
    if (hasSkyInset || window.innerWidth < 1024 || window.innerHeight < 760) {
      miniCard.classList.add('is-collapsed');
    } else {
      miniCard.classList.remove('is-collapsed');
    }
    syncMiniCollapseLabel();
  };
  syncMiniCollapseForViewport();

  // Item #13: Dynamic sleek slider fill percentage (--pm-pct)
  const syncAllSliderFills = () => {
    document.querySelectorAll('#controlSidebar input[type="range"], #pmQuickBar input[type="range"]').forEach((el) => {
      const min = Number(el.min || 0);
      const max = Number(el.max || 100);
      const val = Number(el.value || 0);
      const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
      el.style.setProperty('--pm-pct', `${pct.toFixed(1)}%`);
    });
  };

  // Item #2: Measure live DOM HUD cards in canvas-local CSS pixels so zero labels bleed behind them
  const measureHudAvoidRects = () => {
    if (!canvas) return [];
    const cRect = canvas.getBoundingClientRect();
    const out = [];
    const sels = ['#pmMechanismBar', '#pmMissionHud', '#pmMiniChartCard', '#pmControlDock', '#pmQuickWrap', '#pmDayNightBar', '.pl-stage-top', '#pmFirstTimeTip'];
    for (const sel of sels) {
      const el = document.querySelector(sel);
      if (!el || el.hidden) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      out.push({ x: r.left - cRect.left, y: r.top - cRect.top, w: r.width, h: r.height });
    }
    return out;
  };

  const invalidateMetrics = () => { cachedW = 0; cachedH = 0; };

  function resizeCanvas() {
    if (!canvas) return { w: 0, h: 0 };
    const r = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(r.width || canvas.clientWidth || 800));
    const h = Math.max(200, Math.round(r.height || canvas.clientHeight || 500));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    cachedW = w;
    cachedH = h;
    return { w, h };
  }

  function apply2DFallbackUi() {
    webglFellBack = true;
    state.viewMode = 'diagram';
    document.documentElement.setAttribute('data-webgl-fallback', 'true');
    document.body.classList.add('is-2d-mode');
    document.body.setAttribute('data-view-mode', 'diagram');
    document.querySelectorAll('[data-view-mode]').forEach((btn) => {
      const m = btn.getAttribute('data-view-mode');
      if (m === '3d' || m === 'compare') {
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
        btn.classList.remove('is-active');
        btn.setAttribute('aria-pressed', 'false');
      } else {
        btn.classList.add('is-active');
        btn.setAttribute('aria-pressed', 'true');
      }
    });
    document.querySelectorAll('[data-webgl-only], [id^="btnResetCam"]').forEach((b) => { b.hidden = true; });
    const span = document.querySelector('.pl-first-tip > span');
    if (span) span.textContent = 'โหมด Diagram 2 มิติ • ลากสไลเดอร์หรือกดเล่นเพื่อดูการโคจร';
  }

  function syncViewModeUi() {
    const is2D = state.viewMode === 'diagram' || webglFellBack;
    document.body.classList.toggle('is-2d-mode', is2D);
    document.body.setAttribute('data-view-mode', state.viewMode);
    document.querySelectorAll('[data-view-mode]').forEach((btn) => {
      const active = btn.getAttribute('data-view-mode') === state.viewMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    syncCameraHintTip({ state, fellBack: webglFellBack });
    if (is2D) {
      const tipSpan = document.querySelector('.pl-first-tip > span');
      if (tipSpan) tipSpan.textContent = 'โหมด Diagram 2 มิติ • ลากสไลเดอร์หรือกดเล่นเพื่อดูการโคจร';
    }
  }

  function renderFrame() {
    const dark = isDarkMode();
    if (state.activeMode === 'charts') {
      renderLiveCharts(state, dark);
      return;
    }
    const { w, h } = cachedW > 0 && cachedH > 0 ? { w: cachedW, h: cachedH } : resizeCanvas();
    if (!ctx || w < 100 || h < 80) return;

    window.__ggCanvasOverlayRects = [];
    state._hudAvoidRects = measureHudAvoidRects();

    if (state.viewMode === 'diagram' || webglFellBack) {
      renderDiagram2D(ctx, w, h, state, dark);
    } else if (state.viewMode === 'compare') {
      const half = Math.floor(w * 0.5);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, half, h); ctx.clip();
      const res = renderOrbit3D(ctx, half, h, state, cam, dark);
      ctx.restore();
      if (res?.fellBack) {
        apply2DFallbackUi();
        renderDiagram2D(ctx, w, h, state, dark);
      } else {
        ctx.save();
        ctx.translate(half, 0);
        ctx.beginPath(); ctx.rect(0, 0, w - half, h); ctx.clip();
        renderDiagram2D(ctx, w - half, h, state, dark);
        ctx.restore();
        ctx.strokeStyle = dark ? 'rgba(125,211,252,0.45)' : 'rgba(7,89,133,0.4)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(half, 0); ctx.lineTo(half, h); ctx.stroke();
      }
    } else {
      const res = renderOrbit3D(ctx, w, h, state, cam, dark);
      if (res?.fellBack) {
        apply2DFallbackUi();
        renderDiagram2D(ctx, w, h, state, dark);
      }
    }

    if (miniCard && !miniCard.hidden && miniCanvas) {
      renderMiniChart(miniCanvas, state, dark);
    }
  }

  const formatLatDeg = (lat) => (lat > 0 ? `${lat}°N` : lat < 0 ? `${Math.abs(lat)}°S` : '0°');

  function syncQuickBarValues(hohPct = Math.round(state.hohmannProgress * 100)) {
    if (!quickBar || !quickBarOpen) return;
    const setVal = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    const syncIn = (id, val, clamp = false) => {
      const el = document.getElementById(id);
      if (!el || document.activeElement === el) return;
      const num = clamp ? Math.max(Number(el.min), Math.min(Number(el.max), Number(val))) : val;
      el.value = String(num);
    };
    const sub = getActiveParamSubview(state);
    if (sub === '1A') {
      syncIn('qbDay', Math.round(state.dayOfYear));
      setVal('qbDayVal', formatDayOfYearTh(state.dayOfYear));
      syncIn('qbLat', state.latDeg);
      setVal('qbLatVal', formatLatDeg(state.latDeg));
    } else if (sub === '1B') {
      if (state.mode1bKind === 'precession') {
        syncIn('qbPrec', state.precessionYears);
        setVal('qbPrecVal', `${state.precessionYears >= 0 ? '+' : ''}${state.precessionYears}`);
      } else {
        syncIn('qbSol', state.solarDayFrac);
        setVal('qbSolVal', `${Math.round(state.solarDayFrac * 100)}%`);
      }
    } else if (sub === '2A' || sub === '2B') {
      syncIn('qbOff', Math.round(state.configPhaseOffsetDeg));
      setVal('qbOffVal', `${Math.round(state.configPhaseOffsetDeg)}°`);
    } else if (sub === '3A' || sub === '3B') {
      syncIn('qbSyn', Math.round(state.synodicDay), true);
      setVal('qbSynVal', String(Math.round(state.synodicDay)));
    } else if (sub === '4A') {
      syncIn('qbEcc', state.orbitEcc);
      setVal('qbEccVal', state.orbitEcc.toFixed(2));
      syncIn('qbA', state.orbitAAu);
      setVal('qbAVal', `${state.orbitAAu.toFixed(2)} AU`);
    } else {
      const pct = Math.min(100, hohPct);
      syncIn('qbHoh', pct);
      setVal('qbHohVal', `${hohPct}%`);
    }
  }

  function updateReadoutsAndHud() {
    const sub = getActiveParamSubview(state);
    const axial = solveAxialSeasons({ dayOfYear: state.dayOfYear, latDeg: state.latDeg, tiltDeg: state.tiltDeg });

    // 1A controls + Day/Night split bar
    const setVal = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    const setIn = (id, val) => { const el = document.getElementById(id); if (el) el.value = String(val); };

    setIn('slDayOfYear', Math.round(state.dayOfYear));
    setVal('slDayOfYearVal', `${axial.dateTh} (${Math.round(state.dayOfYear)})`);
    setIn('slLatDeg', state.latDeg);
    setVal('slLatDegVal', formatLatDeg(state.latDeg));
    setIn('slTiltDeg', state.tiltDeg);
    setVal('slTiltDegVal', `${Number(state.tiltDeg).toFixed(2)}°`);
    setVal('sbNightLabel', `กลางคืน ${axial.nightLabelTh}`);
    setVal('sbDayLabel', `กลางวัน ${axial.dayLabelTh}`);
    const nBar = document.getElementById('sbNightBar');
    const dBar = document.getElementById('sbDayBar');
    if (nBar) nBar.style.width = `${(axial.nightHours / 24) * 100}%`;
    if (dBar) dBar.style.width = `${(axial.dayHours / 24) * 100}%`;

    // Top-stage Mode 1A Day/Night split bar (clear of bottom quick dock across all widths)
    if (dayNightBar) {
      dayNightBar.hidden = sub !== '1A' || state.activeMode === 'charts';
      const latTxt = formatLatDeg(state.latDeg);
      const yrTxt = state.simYear > 0 ? ` ปี +${state.simYear}` : '';
      setVal('pmDnNightTxt', `กลางคืน ${formatHoursShort(axial.nightHours)} ชม.`);
      setVal('pmDnDateTxt', `${axial.dateTh}${yrTxt} • ${latTxt}`);
      setVal('pmDnDayTxt', `กลางวัน ${formatHoursShort(axial.dayHours)} ชม.`);
      const dnNight = document.getElementById('pmDnNightFill');
      const dnDay = document.getElementById('pmDnDayFill');
      if (dnNight) dnNight.style.width = `${(axial.nightHours / 24) * 100}%`;
      if (dnDay) dnDay.style.width = `${(axial.dayHours / 24) * 100}%`;
    }

    // 1B
    const isPrec = state.mode1bKind === 'precession';
    const boxSol = document.getElementById('pm1bSolarBox');
    const boxPrec = document.getElementById('pm1bPrecBox');
    if (boxSol) boxSol.hidden = isPrec;
    if (boxPrec) boxPrec.hidden = !isPrec;
    const hr = Math.floor(state.solarDayFrac * 24) % 24;
    const mn = Math.round((state.solarDayFrac * 24 - Math.floor(state.solarDayFrac * 24)) * 60) % 60;
    setIn('slSolarDayFrac', state.solarDayFrac);
    setVal('slSolarDayFracVal', `${String(hr).padStart(2, '0')}:${String(mn).padStart(2, '0')} น.`);
    const eot = solveEquationOfTime(state.dayOfYear, state.tiltDeg);
    setVal('pm1bSolarReadout', `วันดาราคติ 23 ชม. 56 นาที 4 วินาที • EoT ${eot.eotMin >= 0 ? '+' : ''}${eot.eotMin.toFixed(1)} นาที`);
    const prec = solveAxialPrecession({ yearsOffset: state.precessionYears, tiltDeg: state.tiltDeg });
    setIn('slPrecYears', state.precessionYears);
    setVal('slPrecYearsVal', `${state.precessionYears >= 0 ? '+' : ''}${state.precessionYears.toLocaleString()} ปี`);
    setVal('pm1bPrecReadout', `ค.ศ. ${prec.calendarYear} • ใกล้ ${prec.nearestPoleStar.nameTh}`);

    // 2A/2B
    const cfg = solvePlanetaryConfiguration({ planetId: state.configPlanetId, earthLonDeg: state.configEarthLonDeg, phaseOffsetDeg: state.configPhaseOffsetDeg });
    setIn('slCfgOffset2A', Math.round(state.configPhaseOffsetDeg));
    setVal('slCfgOffset2AVal', `${Math.round(state.configPhaseOffsetDeg)}°`);
    setVal('pm2AReadout', `ε = ${cfg.elongDeg.toFixed(1)}° (${cfg.elongSignedDeg >= 0 ? 'E' : 'W'}) • k = ${(cfg.illuminatedFrac * 100).toFixed(0)}% • ${cfg.angularDiamArcsec.toFixed(1)}"`);
    setIn('slCfgOffset2B', Math.round(state.configPhaseOffsetDeg));
    setVal('slCfgOffset2BVal', `${Math.round(state.configPhaseOffsetDeg)}°`);
    setVal('pm2BReadout', `${cfg.configLabelTh.split(' (')[0]} • ${cfg.isInHabitableZone ? 'อยู่ใน HZ' : 'นอก HZ'}`);

    // 3A/3B
    const synPer = solveSynodicPeriod(state.synodicPlanetId);
    const synNow = solveSynodicAtDay({ planetId: state.synodicPlanetId, day: state.synodicDay });
    setIn('slSynDay3A', Math.round(state.synodicDay));
    setVal('slSynDay3AVal', `${Math.round(state.synodicDay)} วัน`);
    setVal('pm3AReadout', `S = ${synPer.synodicDays.toFixed(1)} วัน • P = ${synPer.siderealDays.toFixed(1)} วัน`);
    setIn('slSynDay3B', Math.round(Math.max(-180, Math.min(180, state.synodicDay))));
    setVal('slSynDay3BVal', `${Math.round(state.synodicDay) >= 0 ? '+' : ''}${Math.round(state.synodicDay)} วัน`);
    setVal('lblSynDay3B', synPer.planet.type === 'inferior' ? 'วันเทียบร่วมทิศวงใน' : 'วันเทียบตำแหน่งตรงข้าม');
    setVal('pm3BReadout', `สถานะ: ${synNow.isRetrograde ? 'กำลังถอยหลัง (Retrograde)' : 'เดินหน้า (Prograde)'} • dλ/dt = ${synNow.dLonDtDegPerDay.toFixed(2)}°/วัน`);

    // 4A/4B
    const o = solveOrbitState({ aAu: state.orbitAAu, e: state.orbitEcc, meanAnomalyDeg: state.orbitMeanDeg });
    setIn('slOrbitA', state.orbitAAu); setVal('slOrbitAVal', `${state.orbitAAu.toFixed(2)} AU`);
    setIn('slOrbitE', state.orbitEcc); setVal('slOrbitEVal', state.orbitEcc.toFixed(2));
    setIn('slOrbitM', Math.round(state.orbitMeanDeg)); setVal('slOrbitMVal', `${Math.round(state.orbitMeanDeg)}°`);
    setVal('pm4AReadout', `P = ${o.periodYr.toFixed(2)} ปี • v = ${o.speedKms.toFixed(1)} km/s • ${o.hzLabelTh}`);

    const hoh = solveHohmannTransfer({
      fromPlanetId: 'earth',
      toPlanetId: state.hohmannTargetId,
      progress: state.hohmannProgress,
      elapsedDays: state.hohmannElapsedDays,
      loopMode: state.hohmannLoopMode || 'coast'
    });
    const hohPct = Math.round((hoh.effectiveProgress ?? hoh.progress) * 100);
    setIn('slHohProg', Math.min(100, hohPct));
    setVal('slHohProgVal', hoh.phaseLabel === 'coasting' ? `โคจรต่อ ${Math.round(hoh.transferOrbits * 100)}%` : `${hohPct}%`);
    setVal('pm4BReadout', `Δv รวม ${hoh.dvTotalKms.toFixed(2)} km/s • ${hoh.tTransDays.toFixed(0)} วัน • α = ${hoh.leadAngleDeg.toFixed(1)}°`);

    // Advanced badge count for 1A
    const advCount1A = (Math.abs(state.tiltDeg - DEFAULT_STATE.tiltDeg) > 0.05 ? 1 : 0);
    goldenUx.syncAdvancedBadges({ '1A': advCount1A });

    // Mechanism summary
    const mech = computeDynamicMechanismSummary(state);
    setVal('pmMechTitle', mech.title);
    const fEl = document.getElementById('pmMechFormula');
    if (fEl) fEl.innerHTML = texToHtml(mech.formulaLatex, false);
    setVal('pmMechBody', mech.body);
    if (mechBar) mechBar.hidden = !state.layers.showMechBar || state.activeMode === 'charts';

    // Item #1: Force #pmMechanismBar hidden whenever #pmMissionHud is open (zero overlap / bleed-through!)
    const missionHudEl = document.getElementById('pmMissionHud');
    const missionOpen = Boolean(activeMissionId && missionHudEl && !missionHudEl.hidden);
    state._missionOpen = missionOpen;
    if (mechBar) mechBar.hidden = missionOpen || !state.layers.showMechBar || state.activeMode === 'charts';

    // Item #8: Show Follow Earth button only in Mode 1A 3D/Compare
    const followBtn = document.getElementById('pmFollowEarthBtn');
    const is2DView = state.viewMode === 'diagram' || webglFellBack || isEmbed;
    if (followBtn) {
      followBtn.hidden = sub !== '1A' || state.activeMode === 'charts' || is2DView;
      followBtn.classList.toggle('is-active', state.cameraFocus === 'earth');
      followBtn.setAttribute('aria-pressed', String(state.cameraFocus === 'earth'));
    }

    syncQuickBarValues(hohPct);
    syncAllSliderFills();

    // Display button cue when 1:1 True Scale active
    if (displayBtn) {
      displayBtn.textContent = state.trueScale ? 'แสดงผล • 1:1' : 'แสดงผล';
    }

    // Concise non-truncating dock status
    if (dockStatus) {
      if (sub === '1A') dockStatus.textContent = `${formatDayOfYearTh(state.dayOfYear)} • กลางวัน ${formatHoursShort(axial.dayHours)}`;
      else if (sub === '1B') dockStatus.textContent = isPrec ? `ค.ศ. ${prec.calendarYear} • ${prec.nearestPoleStar.nameEn}` : 'ดาราคติ 23 ชม. 56 น.';
      else if (sub === '2A' || sub === '2B') dockStatus.textContent = `${cfg.planet.nameTh} • ε ${cfg.elongDeg.toFixed(1)}° ${cfg.elongSignedDeg >= 0 ? 'E' : 'W'}`;
      else if (sub === '3A' || sub === '3B') dockStatus.textContent = `${synNow.planet.nameTh} • S ${synPer.synodicDays.toFixed(0)} วัน`;
      else if (sub === '4A') dockStatus.textContent = `v ${o.speedKms.toFixed(1)} km/s • e ${o.e.toFixed(2)}`;
      else dockStatus.textContent = `Δv ${hoh.dvTotalKms.toFixed(2)} km/s • ${hoh.tTransDays.toFixed(0)} วัน`;
    }

    // Highlight active preset chips
    document.querySelectorAll('[data-tilt-preset]').forEach((b) => {
      b.classList.toggle('is-active', Math.abs(Number(b.getAttribute('data-tilt-preset')) - state.tiltDeg) < 0.08);
    });
    document.querySelectorAll('[data-1b-kind]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-1b-kind') === state.mode1bKind);
    });
    document.querySelectorAll('[data-cfg-planet]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-cfg-planet') === state.configPlanetId);
    });
    document.querySelectorAll('[data-syn-planet]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-syn-planet') === state.synodicPlanetId);
    });
    document.querySelectorAll('[data-hoh-target]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-hoh-target') === state.hohmannTargetId);
    });
    document.querySelectorAll('[data-hoh-loop]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-hoh-loop') === (state.hohmannLoopMode || 'coast'));
    });

    evaluateActiveMission();
  }

  function renderSubViewBar() {
    if (!subViewBar) return;
    const list = SUB_VIEWS[state.activeMode] || [];
    subViewBar.hidden = list.length === 0 || state.activeMode === 'charts';
    const cur = getActiveParamSubview(state);
    subViewBar.innerHTML = list.map((sv) =>
      `<button type="button" class="pl-chip-btn${sv.key === cur ? ' is-active' : ''}" data-sub-btn="${sv.key}" aria-pressed="${sv.key === cur}">${sv.label}</button>`
    ).join('');
    subViewBar.querySelectorAll('[data-sub-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-sub-btn');
        if (state.activeMode === 'mode1') state.mode1SubView = key;
        if (state.activeMode === 'mode2') {
          state.mode2SubView = key;
          if (key === '2A' && !['mercury', 'venus'].includes(state.configPlanetId)) state.configPlanetId = 'venus';
          if (key === '2B' && ['mercury', 'venus'].includes(state.configPlanetId)) state.configPlanetId = 'mars';
        }
        if (state.activeMode === 'mode3') {
          state.mode3SubView = key;
          if (key === '3B' && Math.abs(state.synodicDay) > 160) {
            state.synodicDay = Math.max(-150, Math.min(150, state.synodicDay));
          }
        }
        if (state.activeMode === 'mode4') state.mode4SubView = key;
        syncParamGroups();
        renderSubViewBar();
        miniUserToggled = false;
        syncMiniCollapseForViewport();
        if (quickBarOpen) renderQuickBar();
        updateReadoutsAndHud();
        renderFrame();
      });
    });
  }

  function syncParamGroups() {
    const isCharts = state.activeMode === 'charts';
    const wrap = document.getElementById('pmChartsParamWrap');
    const sw = document.getElementById('pmChartsParamSwitch');
    if (wrap) wrap.hidden = !isCharts;
    if (sw) sw.hidden = !isCharts;
    const activeSub = getActiveParamSubview(state);
    document.querySelectorAll('[data-param-subview]').forEach((el) => {
      el.hidden = el.getAttribute('data-param-subview') !== activeSub;
    });
  }

  function setMode(mode) {
    stopDamp();
    if (displayPop && !displayPop.hidden) {
      displayPop.hidden = true;
      displayBtn?.setAttribute('aria-expanded', 'false');
    }
    state.activeMode = mode;
    const isCharts = mode === 'charts';
    document.body.classList.toggle('is-charts-mode', isCharts);
    if (panelStage) panelStage.hidden = isCharts;
    if (panelCharts) panelCharts.hidden = !isCharts && !state.splitActive;
    if (isCharts && quickBarOpen) setQuickBarOpen(false);
    document.querySelectorAll('[data-mode]').forEach((btn) => {
      const active = btn.getAttribute('data-mode') === mode;
      btn.setAttribute('aria-selected', String(active));
      btn.classList.toggle('is-active', active);
    });
    if (mode === 'mode2') {
      if (state.mode2SubView === '2A' && !['mercury', 'venus'].includes(state.configPlanetId)) state.configPlanetId = 'venus';
      if (state.mode2SubView === '2B' && ['mercury', 'venus'].includes(state.configPlanetId)) state.configPlanetId = 'mars';
    }
    if (mode === 'mode3' && state.mode3SubView === '3B' && Math.abs(state.synodicDay) > 160) {
      state.synodicDay = 0;
    }
    syncParamGroups();
    renderSubViewBar();
    miniUserToggled = false;
    syncMiniCollapseForViewport();
    if (quickBarOpen) renderQuickBar();
    updateReadoutsAndHud();
    invalidateMetrics();
    renderFrame();
  }

  function renderMissionsAndScenarios() {
    const mList = document.getElementById('pmMissionList');
    const prog = document.getElementById('pmMissionProgress');
    if (prog) prog.textContent = `ภารกิจสำเร็จ ${completedMissions.size}/${LAB_MISSIONS.length}`;
    if (mList) {
      mList.innerHTML = LAB_MISSIONS.map((m) => {
        const done = completedMissions.has(m.id);
        return `<button type="button" class="pl-mission-btn${done ? ' is-done' : ''}" data-mission-id="${m.id}"><strong>${done ? '✓ ' : ''}${m.titleTh}</strong><small>${m.goalTh}</small></button>`;
      }).join('');
      mList.querySelectorAll('[data-mission-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-mission-id');
          const m = LAB_MISSIONS.find((x) => x.id === id);
          if (!m) return;
          activeMissionId = id;
          missionAttempts = 0;
          missionHintViewed = false;
          if (tipEl) tipEl.hidden = true;
          if (window.innerWidth < 1100 && miniCard) {
            miniCard.classList.add('is-collapsed');
            syncMiniCollapseLabel();
          }
          if (m.solvePatch?.activeMode) {
            state.activeMode = m.solvePatch.activeMode;
            ['mode1SubView', 'mode2SubView', 'mode3SubView', 'mode4SubView', 'mode1bKind'].forEach((k) => {
              if (k in m.solvePatch) state[k] = m.solvePatch[k];
            });
            setMode(state.activeMode);
          }
          if (m.id === 'm2_midnight_sun' || m.id === 'm3_precession_vega') goldenUx.expandAdvancedFor('1A');
          const hud = document.getElementById('pmMissionHud');
          if (hud) hud.hidden = false;
          document.getElementById('pmMissionHudHint')?.setAttribute('hidden', '');
          document.getElementById('pmMissionHudExplain')?.setAttribute('hidden', '');
          const sb = document.getElementById('pmMissionSolveBtn');
          if (sb) sb.disabled = true;
          updateReadoutsAndHud();
          renderFrame();
        });
      });
    }

    const sList = document.getElementById('pmScenarioList');
    if (sList) {
      sList.innerHTML = QUICK_SCENARIOS.map((sc) =>
        `<button type="button" class="pl-preset-btn" data-scenario-id="${sc.id}"><strong>${sc.titleTh}</strong><small>${sc.descTh}</small></button>`
      ).join('');
      sList.querySelectorAll('[data-scenario-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sc = QUICK_SCENARIOS.find((x) => x.id === btn.getAttribute('data-scenario-id'));
          if (!sc) return;
          Object.assign(state, sc.patch);
          if ('tiltDeg' in sc.patch && Math.abs(sc.patch.tiltDeg - 23.44) > 0.1) goldenUx.expandAdvancedFor('1A');
          setMode(state.activeMode);
          renderFrame();
        });
      });
    }
  }

  function evaluateActiveMission() {
    const hud = document.getElementById('pmMissionHud');
    if (!activeMissionId || !hud) return;
    const m = LAB_MISSIONS.find((x) => x.id === activeMissionId);
    if (!m) return;
    const res = evaluateMission(m.id, state);
    const passCount = res.results.filter((r) => r.pass).length;
    const tEl = document.getElementById('pmMissionHudTitle');
    const bEl = document.getElementById('pmMissionHudBadge');
    const gEl = document.getElementById('pmMissionHudGoal');
    const cEl = document.getElementById('pmMissionHudChecks');
    const eEl = document.getElementById('pmMissionHudExplain');
    if (tEl) tEl.textContent = m.titleTh;
    if (bEl) bEl.textContent = `ขั้นตอนย่อย ${passCount}/${res.results.length}`;
    if (gEl) gEl.textContent = m.goalTh;
    if (cEl) {
      cEl.innerHTML = res.results.map((r) =>
        `<li class="${r.pass ? 'is-pass' : ''}">${r.pass ? '✓' : '○'} ${r.label}</li>`
      ).join('');
    }
    if (res.completed) {
      if (eEl) { eEl.textContent = m.explainTh; eEl.hidden = false; }
      if (!completedMissions.has(m.id)) {
        completedMissions.add(m.id);
        saveMissions();
        recordMissionComplete(LAB_KEY, m.id, { solvedBySelf: !isMissionAssisted(LAB_KEY, m.id) });
        renderMissionsAndScenarios();
      }
    }
  }

  const noteAttempt = () => {
    recordSimInteract(LAB_KEY, 'param');
    if (!activeMissionId) return;
    missionAttempts += 1;
    const sb = document.getElementById('pmMissionSolveBtn');
    if (sb) sb.disabled = !canUnlockMissionSolve({ attempts: missionAttempts, hintViewed: missionHintViewed });
  };

  function stepAnimation(nowMs) {
    if (!state.playing) {
      rafId = 0;
      lastFrameMs = 0;
      return;
    }
    const dtSec = lastFrameMs ? Math.min(0.08, (nowMs - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = nowMs;
    const mult = SPEEDS[state.speedIdx] ?? 1;
    const sub = getActiveParamSubview(state);

    // Monotonic continuous time — NEVER auto-pauses or snaps back to t=0
    state.elapsedDays = (state.elapsedDays || 0) + dtSec * 22 * mult;

    if (sub === '1A') {
      const nextDay = state.dayOfYear + dtSec * 24 * mult;
      if (nextDay > 365) {
        state.simYear = (state.simYear || 0) + Math.floor((nextDay - 1) / 365);
      }
      state.dayOfYear = ((nextDay - 1) % 365 + 365) % 365 + 1;
      // Item #8: smooth decoupled Earth visual spin (~0.35 rev/sec, zero strobe!)
      state.visualSpinRad = ((state.visualSpinRad || 0) + dtSec * 0.35 * Math.PI * 2) % (Math.PI * 2);
    } else if (sub === '1B') {
      if (state.mode1bKind === 'precession') {
        state.precessionYears += dtSec * 1200 * mult;
        if (state.precessionYears > 26000) state.precessionYears -= 25772;
      } else {
        state.solarDayFrac = (state.solarDayFrac + dtSec * 0.14 * mult) % 1;
      }
    } else if (sub === '2A' || sub === '2B') {
      const adv = advancePlanetaryConfigContinuous({
        planetId: state.configPlanetId,
        baseEarthLonDeg: state.configEarthLonDeg,
        basePhaseOffsetDeg: state.configPhaseOffsetDeg,
        elapsedDays: dtSec * 36 * mult
      });
      state.configEarthLonDeg = adv.earthLonDeg;
      state.configPhaseOffsetDeg = adv.phaseOffsetDeg;
    } else if (sub === '3A' || sub === '3B') {
      // Unwrapped monotonic day — smooth rolling retrograde trail
      state.synodicDay += dtSec * (sub === '3B' ? 28 : 48) * mult;
    } else if (sub === '4A') {
      state.orbitMeanDeg = (state.orbitMeanDeg + dtSec * 42 * mult) % 360;
    } else {
      const hohRef = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: state.hohmannTargetId });
      const prevElapsed = state.hohmannElapsedDays !== null
        ? state.hohmannElapsedDays
        : state.hohmannProgress * hohRef.tTransDays;
      state.hohmannElapsedDays = prevElapsed + dtSec * 68 * mult;
      state.hohmannProgress = Math.min(1, state.hohmannElapsedDays / Math.max(1, hohRef.tTransDays));
    }

    updateReadoutsAndHud();
    renderFrame();
    rafId = requestAnimationFrame(stepAnimation);
  }

  function setPlaying(on) {
    state.playing = Boolean(on);
    playBtn?.classList.toggle('is-playing', state.playing);
    playBtn?.setAttribute('aria-pressed', String(state.playing));
    if (state.playing) {
      if (!rafId) {
        lastFrameMs = 0;
        rafId = requestAnimationFrame(stepAnimation);
      }
    } else if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
      lastFrameMs = 0;
    }
  }

  // Bind controls
  const bindRange = (id, key, onAfter) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => {
      state[key] = Number(el.value);
      noteAttempt();
      onAfter?.();
      updateReadoutsAndHud();
      renderFrame();
    });
  };
  bindRange('slDayOfYear', 'dayOfYear');
  bindRange('slLatDeg', 'latDeg');
  bindRange('slTiltDeg', 'tiltDeg');
  bindRange('slSolarDayFrac', 'solarDayFrac');
  bindRange('slPrecYears', 'precessionYears');
  bindRange('slCfgOffset2A', 'configPhaseOffsetDeg');
  bindRange('slCfgOffset2B', 'configPhaseOffsetDeg');
  bindRange('slSynDay3A', 'synodicDay');
  bindRange('slSynDay3B', 'synodicDay');
  bindRange('slOrbitA', 'orbitAAu');
  bindRange('slOrbitE', 'orbitEcc');
  bindRange('slOrbitM', 'orbitMeanDeg');
  document.getElementById('slHohProg')?.addEventListener('input', (e) => {
    state.hohmannProgress = Number(e.target.value) / 100;
    state.hohmannElapsedDays = null;
    noteAttempt();
    updateReadoutsAndHud();
    renderFrame();
  });

  // Top mode tabs & sidebar tabs
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.getAttribute('data-mode')));
  });
  document.querySelectorAll('[data-sb-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.getAttribute('data-sb-tab');
      document.querySelectorAll('[data-sb-tab]').forEach((b) => {
        const active = b.getAttribute('data-sb-tab') === t;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('[data-sb-pane]').forEach((p) => {
        p.hidden = p.getAttribute('data-sb-pane') !== t;
      });
    });
  });
  document.querySelectorAll('[data-chart-param]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.chartParamSub = btn.getAttribute('data-chart-param');
      document.querySelectorAll('[data-chart-param]').forEach((b) => b.classList.toggle('is-active', b === btn));
      syncParamGroups();
      renderFrame();
    });
  });

  // Quick-jump buttons
  document.querySelectorAll('[data-day-jump]').forEach((b) => b.addEventListener('click', () => {
    state.dayOfYear = Number(b.getAttribute('data-day-jump')); noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));
  document.querySelectorAll('[data-tilt-preset]').forEach((b) => b.addEventListener('click', () => {
    state.tiltDeg = Number(b.getAttribute('data-tilt-preset')); noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));
  document.querySelectorAll('[data-1b-kind]').forEach((b) => b.addEventListener('click', () => {
    state.mode1bKind = b.getAttribute('data-1b-kind'); noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));
  document.querySelectorAll('[data-sol-jump]').forEach((b) => b.addEventListener('click', () => {
    state.solarDayFrac = Number(b.getAttribute('data-sol-jump')); noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));
  document.querySelectorAll('[data-prec-jump]').forEach((b) => b.addEventListener('click', () => {
    state.precessionYears = Number(b.getAttribute('data-prec-jump')); noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));
  document.querySelectorAll('[data-cfg-planet]').forEach((b) => b.addEventListener('click', () => {
    state.configPlanetId = b.getAttribute('data-cfg-planet'); noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));
  document.querySelectorAll('[data-cfg-snap]').forEach((b) => b.addEventListener('click', () => {
    state.configPhaseOffsetDeg = getConfigSnapOffsetDeg(state.configPlanetId, b.getAttribute('data-cfg-snap'));
    noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));
  document.querySelectorAll('[data-syn-planet]').forEach((b) => b.addEventListener('click', () => {
    state.synodicPlanetId = b.getAttribute('data-syn-planet'); noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));
  document.querySelectorAll('[data-hoh-target]').forEach((b) => b.addEventListener('click', () => {
    state.hohmannTargetId = b.getAttribute('data-hoh-target');
    state.hohmannElapsedDays = null;
    noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));
  document.querySelectorAll('[data-hoh-loop]').forEach((b) => b.addEventListener('click', () => {
    state.hohmannLoopMode = b.getAttribute('data-hoh-loop');
    noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));

  // View mode buttons
  document.querySelectorAll('[data-view-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.getAttribute('data-view-mode');
      if (webglFellBack && m !== 'diagram') return;
      state.viewMode = m;
      syncViewModeUi();
      renderFrame();
    });
  });

  // Layer switches synced between sidebar & popover
  const bindDualCheck = (id1, id2, applyFn) => {
    const a = document.getElementById(id1);
    const b = document.getElementById(id2);
    const sync = (val) => {
      if (a) a.checked = val;
      if (b) b.checked = val;
      applyFn(val);
      updateReadoutsAndHud();
      renderFrame();
    };
    a?.addEventListener('change', () => sync(a.checked));
    b?.addEventListener('change', () => sync(b.checked));
  };
  const setMechBarVisible = (val, { userToggled = false } = {}) => {
    state.layers.showMechBar = Boolean(val);
    const c1 = document.getElementById('chkShowMechBar');
    const c2 = document.getElementById('popShowMechBar');
    const tb = document.getElementById('pmMechToggleBtn');
    if (c1) c1.checked = state.layers.showMechBar;
    if (c2) c2.checked = state.layers.showMechBar;
    if (tb) tb.setAttribute('aria-pressed', String(state.layers.showMechBar));
    if (userToggled && mechBar) mechBar.classList.toggle('is-user-shown', state.layers.showMechBar);
    updateReadoutsAndHud();
  };

  bindDualCheck('chkTrueScale', 'popTrueScale', (v) => {
    state.trueScale = v;
    if (!v && cam.zoom > 2.1) cam.zoom = 2.1;
  });
  bindDualCheck('chkShowHz', 'popShowHz', (v) => { state.showHzBand = v; state.layers.showHzBand = v; });
  bindDualCheck('chkShowVectors', 'popShowVectors', (v) => { state.layers.showVectors = v; });
  bindDualCheck('chkShowLabels', 'popShowLabels', (v) => { state.layers.showLabels = v; });
  bindDualCheck('chkShowMechBar', 'popShowMechBar', (v) => { setMechBarVisible(v, { userToggled: true }); });
  bindDualCheck('chkMobileInset', 'popMobileInset', (v) => { state.showMobileInset = v; });

  // Playback dock & buttons
  playBtn?.addEventListener('click', () => setPlaying(!state.playing));
  speedBtn?.addEventListener('click', () => {
    state.speedIdx = (state.speedIdx + 1) % SPEEDS.length;
    speedBtn.textContent = `${SPEEDS[state.speedIdx]}×`;
  });
  document.getElementById('pmResetBtn')?.addEventListener('click', () => {
    setPlaying(false);
    stopDamp();
    const keepMode = state.activeMode;
    const keepSub1 = state.mode1SubView;
    const keepSub2 = state.mode2SubView;
    const keepSub3 = state.mode3SubView;
    const keepSub4 = state.mode4SubView;
    const keepView = state.viewMode;
    Object.assign(state, createInitialState(), {
      activeMode: keepMode,
      mode1SubView: keepSub1,
      mode2SubView: keepSub2,
      mode3SubView: keepSub3,
      mode4SubView: keepSub4,
      viewMode: keepView
    });
    if (speedBtn) speedBtn.textContent = `${SPEEDS[state.speedIdx]}×`;
    if (activeMissionId) clearMissionAssisted(LAB_KEY, activeMissionId);
    ['chkTrueScale', 'popTrueScale', 'chkMobileInset', 'popMobileInset'].forEach((id) => {
      const el = document.getElementById(id); if (el) el.checked = false;
    });
    ['chkShowHz', 'popShowHz', 'chkShowVectors', 'popShowVectors', 'chkShowLabels', 'popShowLabels', 'chkShowMechBar', 'popShowMechBar'].forEach((id) => {
      const el = document.getElementById(id); if (el) el.checked = true;
    });
    if (state.splitActive) {
      state.splitActive = false;
      document.body.classList.remove('pl-split-active');
      if (splitBtn) { splitBtn.setAttribute('aria-pressed', 'false'); splitBtn.textContent = 'ขยาย'; }
      if (panelCharts) panelCharts.hidden = keepMode !== 'charts';
    }
    syncViewModeUi();
    syncParamGroups();
    renderSubViewBar();
    miniUserToggled = false;
    syncMiniCollapseForViewport();
    if (quickBarOpen) renderQuickBar();
    updateReadoutsAndHud();
    renderFrame();
  });
  document.getElementById('pmMechCloseBtn')?.addEventListener('click', () => setMechBarVisible(false, { userToggled: true }));
  document.getElementById('pmMechToggleBtn')?.addEventListener('click', () => setMechBarVisible(!state.layers.showMechBar, { userToggled: true }));
  document.getElementById('pmMissionHudCloseBtn')?.addEventListener('click', () => {
    activeMissionId = null;
    const h = document.getElementById('pmMissionHud'); if (h) h.hidden = true;
    updateReadoutsAndHud();
    renderFrame();
  });
  document.getElementById('pmMissionHintBtn')?.addEventListener('click', () => {
    const m = LAB_MISSIONS.find((x) => x.id === activeMissionId);
    const el = document.getElementById('pmMissionHudHint');
    if (m && el) { el.textContent = m.hintTh; el.hidden = false; }
    missionHintViewed = true;
    const sb = document.getElementById('pmMissionSolveBtn');
    if (sb) sb.disabled = false;
  });
  document.getElementById('pmMissionSolveBtn')?.addEventListener('click', () => {
    const m = LAB_MISSIONS.find((x) => x.id === activeMissionId);
    if (!m) return;
    markMissionAssisted(LAB_KEY, m.id);
    Object.assign(state, m.solvePatch);
    if ('tiltDeg' in m.solvePatch) goldenUx.expandAdvancedFor('1A');
    setMode(state.activeMode);
    renderFrame();
  });
  document.getElementById('pmMiniCollapseBtn')?.addEventListener('click', () => {
    miniUserToggled = true;
    miniCard?.classList.toggle('is-collapsed');
    if (window.innerWidth < 1100 && !miniCard?.classList.contains('is-collapsed') && quickBarOpen) {
      setQuickBarOpen(false);
    }
    syncMiniCollapseLabel();
  });
  const setSplitActive = (on) => {
    const canSplit = window.innerWidth >= 1100;
    state.splitActive = Boolean(on && canSplit);
    document.body.classList.toggle('pl-split-active', state.splitActive);
    if (splitBtn) {
      splitBtn.setAttribute('aria-pressed', String(state.splitActive));
      splitBtn.textContent = state.splitActive ? 'ปิดคู่' : 'ขยาย';
    }
    if (state.splitActive) {
      const sb = document.getElementById('controlSidebar');
      const sbBtn = document.getElementById('ggSidebarToggleBtn');
      if (sb?.classList.contains('is-open')) {
        sb.classList.remove('is-open');
        document.body.classList.remove('gg-sidebar-open');
        sbBtn?.setAttribute('aria-expanded', 'false');
      }
    }
    if (panelCharts) panelCharts.hidden = !state.splitActive && state.activeMode !== 'charts';
    if (panelStage) panelStage.hidden = state.activeMode === 'charts' && !state.splitActive;
    invalidateMetrics();
    resizeCanvas();
    renderFrame();
    if (state.splitActive) renderLiveCharts(state, isDarkMode());
  };
  splitBtn?.addEventListener('click', () => setSplitActive(!state.splitActive));
  const splitMq = window.matchMedia?.('(min-width: 1100px)');
  splitMq?.addEventListener?.('change', (ev) => {
    if (!ev.matches && state.splitActive) setSplitActive(false);
  });

  displayBtn?.addEventListener('click', () => {
    const open = displayPop.hidden;
    displayPop.hidden = !open;
    displayBtn.setAttribute('aria-expanded', String(open));
  });
  document.getElementById('pmDisplayCloseBtn')?.addEventListener('click', () => {
    displayPop.hidden = true;
    displayBtn?.setAttribute('aria-expanded', 'false');
  });
  document.addEventListener('pointerdown', (e) => {
    if (!displayPop || displayPop.hidden) return;
    if (displayPop.contains(e.target) || displayBtn?.contains(e.target)) return;
    displayPop.hidden = true;
    displayBtn?.setAttribute('aria-expanded', 'false');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (displayPop && !displayPop.hidden) {
      displayPop.hidden = true;
      displayBtn?.setAttribute('aria-expanded', 'false');
      return;
    }
    if (state.splitActive) setSplitActive(false);
  });
  document.getElementById('openGuideBtn')?.addEventListener('click', () => document.getElementById('guideDialog')?.showModal?.());
  document.getElementById('closeGuideBtn')?.addEventListener('click', () => document.getElementById('guideDialog')?.close?.());
  document.getElementById('pmTipCloseBtn')?.addEventListener('click', () => {
    if (tipEl) tipEl.hidden = true;
    try { localStorage.setItem(TIP_KEY, '1'); } catch { /* ignore */ }
  });
  document.getElementById('ggColorModeBtn')?.addEventListener('click', () => {
    toggleColorMode?.();
    syncThemeMeta();
    renderFrame();
  });
  document.getElementById('pmFollowEarthBtn')?.addEventListener('click', () => {
    state.cameraFocus = state.cameraFocus === 'earth' ? 'orbit' : 'earth';
    updateReadoutsAndHud();
    renderFrame();
  });
  document.getElementById('pmResetCamBtn')?.addEventListener('click', () => {
    cam.yawDeg = 28; cam.pitchDeg = 32; cam.zoom = 1.0;
    state.cameraFocus = 'orbit';
    updateReadoutsAndHud();
    renderFrame();
  });

  // Item #10: When "เปิดทุกตัวแปร" is checked, interacting with any subview card switches to that subview
  document.getElementById('controlSidebar')?.addEventListener('input', (e) => {
    const chkAll = document.getElementById('chkShowAllParams');
    if (!chkAll?.checked) return;
    const card = e.target?.closest?.('[data-param-subview]');
    const targetSub = card?.getAttribute('data-param-subview');
    if (!targetSub || targetSub === getActiveParamSubview(state)) return;
    const modeMap = { '1A': ['mode1', 'mode1SubView'], '1B': ['mode1', 'mode1SubView'], '2A': ['mode2', 'mode2SubView'], '2B': ['mode2', 'mode2SubView'], '3A': ['mode3', 'mode3SubView'], '3B': ['mode3', 'mode3SubView'], '4A': ['mode4', 'mode4SubView'], '4B': ['mode4', 'mode4SubView'] };
    const info = modeMap[targetSub];
    if (info) {
      state[info[1]] = targetSub;
      setMode(info[0]);
    }
  });

  // Item #4: Smart glossary popover repositioning (never covers sidebar preset chips!)
  const repositionGlossaryPopover = (trigEl) => {
    const pop = document.getElementById('pmTermPopover');
    if (!pop || pop.hidden || !trigEl) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(320, vw - 20);
    const popH = pop.offsetHeight || 140;
    const tRect = trigEl.getBoundingClientRect();
    const sb = document.getElementById('controlSidebar');
    if (vw >= 1024 && sb?.classList.contains('is-open') && sb.contains(trigEl)) {
      const sbRect = sb.getBoundingClientRect();
      const left = Math.min(vw - popW - 10, sbRect.right + 12);
      const top = Math.max(12, Math.min(vh - popH - 12, tRect.top - 12));
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;
    } else if (vw < 1024) {
      const left = Math.max(8, Math.min(vw - popW - 8, tRect.left));
      const top = tRect.top - popH - 10 >= 8 ? tRect.top - popH - 10 : Math.min(vh - popH - 8, tRect.bottom + 8);
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;
    }
  };
  ['click', 'pointerover', 'focusin'].forEach((evtName) => {
    document.addEventListener(evtName, (e) => {
      const trig = e.target?.closest?.('[data-term]');
      if (trig) requestAnimationFrame(() => repositionGlossaryPopover(trig));
    });
  });

  // Tab-Aware Quick Controls (#pmQuickBar) for mobile & split screens
  function renderQuickBar() {
    if (!quickBar) return;
    const sub = getActiveParamSubview(state);
    let html = '';
    if (sub === '1A') {
      html = `
        <div class="pl-quick-item"><label for="qbDay"><span class="pl-q-lbl">วันที่ในรอบปี</span><strong id="qbDayVal">${formatDayOfYearTh(state.dayOfYear)}</strong></label><input type="range" id="qbDay" min="1" max="365" step="1" value="${Math.round(state.dayOfYear)}"></div>
        <div class="pl-quick-item"><label for="qbLat"><span class="pl-q-lbl">ละติจูด</span><strong id="qbLatVal">${formatLatDeg(state.latDeg)}</strong></label><input type="range" id="qbLat" min="-90" max="90" step="1" value="${state.latDeg}"></div>`;
    } else if (sub === '1B') {
      const isPrec = state.mode1bKind === 'precession';
      html = isPrec
        ? `<div class="pl-quick-item"><label for="qbPrec">ปี <strong id="qbPrecVal">${state.precessionYears >= 0 ? '+' : ''}${state.precessionYears}</strong></label><input type="range" id="qbPrec" min="-13000" max="26000" step="200" value="${state.precessionYears}"></div>`
        : `<div class="pl-quick-item"><label for="qbSol">รอบวัน <strong id="qbSolVal">${Math.round(state.solarDayFrac * 100)}%</strong></label><input type="range" id="qbSol" min="0" max="1" step="0.01" value="${state.solarDayFrac}"></div>`;
    } else if (sub === '2A' || sub === '2B') {
      const opts = sub === '2A'
        ? [['mercury', 'พุธ'], ['venus', 'ศุกร์']]
        : [['mars', 'อังคาร'], ['jupiter', 'พฤหัสฯ'], ['saturn', 'เสาร์']];
      html = `<div class="pl-quick-chips">${opts.map(([id, lbl]) => `<button type="button" class="pl-seg-btn${state.configPlanetId === id ? ' is-active' : ''}" data-qb-cfg="${id}">${lbl}</button>`).join('')}</div>
        <div class="pl-quick-item"><label for="qbOff">เฟส <strong id="qbOffVal">${Math.round(state.configPhaseOffsetDeg)}°</strong></label><input type="range" id="qbOff" min="-180" max="180" step="1" value="${Math.round(state.configPhaseOffsetDeg)}"></div>`;
    } else if (sub === '3A' || sub === '3B') {
      const minD = sub === '3B' ? -180 : -200;
      const maxD = sub === '3B' ? 180 : 850;
      html = `<div class="pl-quick-item"><label for="qbSyn">วัน <strong id="qbSynVal">${Math.round(state.synodicDay)}</strong></label><input type="range" id="qbSyn" min="${minD}" max="${maxD}" step="1" value="${Math.max(minD, Math.min(maxD, Math.round(state.synodicDay)))}"></div>`;
    } else if (sub === '4A') {
      html = `
        <div class="pl-quick-item"><label for="qbEcc"><span class="pl-q-lbl">ความรี <i>e</i></span><strong id="qbEccVal">${state.orbitEcc.toFixed(2)}</strong></label><input type="range" id="qbEcc" min="0" max="0.82" step="0.01" value="${state.orbitEcc}"></div>
        <div class="pl-quick-item"><label for="qbA"><span class="pl-q-lbl">กึ่งแกนเอก <i>a</i></span><strong id="qbAVal">${state.orbitAAu.toFixed(2)} AU</strong></label><input type="range" id="qbA" min="0.4" max="5.5" step="0.05" value="${state.orbitAAu}"></div>`;
    } else {
      html = `
        <div class="pl-quick-chips">${[['venus', 'ศุกร์'], ['mars', 'อังคาร'], ['jupiter', 'พฤหัสฯ']].map(([id, lbl]) => `<button type="button" class="pl-seg-btn${state.hohmannTargetId === id ? ' is-active' : ''}" data-qb-hoh="${id}">${lbl}</button>`).join('')}</div>
        <div class="pl-quick-item"><label for="qbHoh">เดินทาง <strong id="qbHohVal">${Math.round(state.hohmannProgress * 100)}%</strong></label><input type="range" id="qbHoh" min="0" max="100" step="1" value="${Math.round(state.hohmannProgress * 100)}"></div>`;
    }
    html += `<button type="button" class="pl-quick-sheet-btn" id="qbAllBtn">ปรับค่าทั้งหมด</button>`;
    quickBar.innerHTML = html;

    const bindQb = (id, fn) => document.getElementById(id)?.addEventListener('input', (e) => { fn(Number(e.target.value)); noteAttempt(); updateReadoutsAndHud(); renderFrame(); });
    syncAllSliderFills();
    bindQb('qbDay', (v) => { state.dayOfYear = v; });
    bindQb('qbLat', (v) => { state.latDeg = v; });
    bindQb('qbPrec', (v) => { state.precessionYears = v; });
    bindQb('qbSol', (v) => { state.solarDayFrac = v; });
    bindQb('qbOff', (v) => { state.configPhaseOffsetDeg = v; });
    bindQb('qbSyn', (v) => { state.synodicDay = v; });
    bindQb('qbEcc', (v) => { state.orbitEcc = v; });
    bindQb('qbA', (v) => { state.orbitAAu = v; });
    bindQb('qbHoh', (v) => { state.hohmannProgress = v / 100; state.hohmannElapsedDays = null; });
    quickBar.querySelectorAll('[data-qb-cfg]').forEach((b) => b.addEventListener('click', () => {
      state.configPlanetId = b.getAttribute('data-qb-cfg'); noteAttempt(); renderQuickBar(); updateReadoutsAndHud(); renderFrame();
    }));
    quickBar.querySelectorAll('[data-qb-hoh]').forEach((b) => b.addEventListener('click', () => {
      state.hohmannTargetId = b.getAttribute('data-qb-hoh'); state.hohmannElapsedDays = null; noteAttempt(); renderQuickBar(); updateReadoutsAndHud(); renderFrame();
    }));
    document.getElementById('qbAllBtn')?.addEventListener('click', () => {
      setQuickBarOpen(false);
      goldenUx.openBottomSheet?.();
    });
  }

  function setQuickBarOpen(show) {
    quickBarOpen = Boolean(show);
    if (quickWrap) quickWrap.hidden = !quickBarOpen;
    panelStage?.classList.toggle('pl-quick-open', quickBarOpen);
    quickToggleBtn?.setAttribute('aria-expanded', String(quickBarOpen));
    if (miniCard) {
      if (window.innerWidth < 1100 && quickBarOpen) {
        miniCard.hidden = true;
      } else {
        miniCard.hidden = false;
        syncMiniCollapseLabel();
      }
    }
    if (quickBarOpen) renderQuickBar();
    invalidateMetrics();
    renderFrame();
  }

  quickToggleBtn?.addEventListener('click', () => setQuickBarOpen(!quickBarOpen));

  // Natural 1:1 turntable 3D drag + ~160ms micro-damping settle + direct planet orbit drag
  let dragging = false;
  let dragMode = 'orbit'; // 'orbit' | 'day'
  let lastX = 0;
  let lastY = 0;
  let lastMoveMs = 0;

  const stopDamp = () => {
    if (dampRafId) {
      cancelAnimationFrame(dampRafId);
      dampRafId = 0;
      dampLastMs = 0;
    }
  };
  const stepDamp = (nowMs) => {
    const dt = dampLastMs ? Math.min(0.05, (nowMs - dampLastMs) / 1000) : 0.016;
    dampLastMs = nowMs;
    const decay = Math.exp(-dt * 18); // ~160ms settle to IdleRAF: 0
    velYaw *= decay;
    velPitch *= decay;
    if (Math.abs(velYaw) < 0.01 && Math.abs(velPitch) < 0.01) {
      velYaw = 0;
      velPitch = 0;
      dampRafId = 0;
      dampLastMs = 0;
      return;
    }
    const next = applyTurntableDrag(cam, velYaw * dt * 60, velPitch * dt * 60);
    cam.yawDeg = next.yawDeg;
    cam.pitchDeg = next.pitchDeg;
    renderFrame();
    dampRafId = requestAnimationFrame(stepDamp);
  };

  canvas?.addEventListener('pointerdown', (e) => {
    if (state.viewMode === 'diagram' || webglFellBack) return;
    stopDamp();
    velYaw = 0;
    velPitch = 0;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const hits = projectBodyHitTargets();
    const earthHit = hits.find((t) => t.id === 'earth' && Math.hypot(t.sx - px, t.sy - py) <= Math.max(22, t.r || 20));
    dragMode = (earthHit && getActiveParamSubview(state) === '1A') ? 'day' : 'orbit';
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    lastMoveMs = performance.now();
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas?.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    const now = performance.now();
    const dt = Math.max(8, now - lastMoveMs);
    lastX = e.clientX;
    lastY = e.clientY;
    lastMoveMs = now;
    if (Math.abs(dx) + Math.abs(dy) > 4 && tipEl && !tipEl.hidden) {
      tipEl.hidden = true;
      try { localStorage.setItem(TIP_KEY, '1'); } catch { /* ignore */ }
    }
    if (dragMode === 'day') {
      state.dayOfYear = ((state.dayOfYear - 1 + dx * 0.45) % 365 + 365) % 365 + 1;
      noteAttempt();
      updateReadoutsAndHud();
      renderFrame();
    } else {
      const next = applyTurntableDrag(cam, dx, dy);
      cam.yawDeg = next.yawDeg;
      cam.pitchDeg = next.pitchDeg;
      velYaw = (dx / dt) * 16;
      velPitch = (dy / dt) * 16;
      renderFrame();
    }
  });
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    if (!reducedMotion && dragMode === 'orbit' && (Math.abs(velYaw) > 0.25 || Math.abs(velPitch) > 0.25)) {
      dampLastMs = 0;
      dampRafId = requestAnimationFrame(stepDamp);
    }
    dragMode = 'orbit';
  };
  canvas?.addEventListener('pointerup', endDrag);
  canvas?.addEventListener('pointercancel', endDrag);
  canvas?.addEventListener('wheel', (e) => {
    if (state.viewMode === 'diagram' || webglFellBack) return;
    e.preventDefault();
    const maxZ = state.trueScale ? 8.0 : 2.1;
    cam.zoom = Math.max(0.55, Math.min(maxZ, cam.zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
    renderFrame();
  }, { passive: false });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopDamp(); });

  // ResizeObserver on .pl-canvas-wrap (fixes canvas stretching when toggling desktop sidebar)
  const canvasWrap = canvas?.parentElement;
  if (typeof ResizeObserver !== 'undefined' && canvasWrap) {
    let roRaf = 0;
    const ro = new ResizeObserver(() => {
      if (roRaf) return;
      roRaf = requestAnimationFrame(() => {
        roRaf = 0;
        invalidateMetrics();
        resizeCanvas();
        renderFrame();
      });
    });
    ro.observe(canvasWrap);
  }
  const stageTopEl = document.querySelector('.pl-stage-top');
  if (typeof ResizeObserver !== 'undefined' && stageTopEl && panelStage) {
    const updateTopH = () => {
      panelStage.style.setProperty('--pm-stage-top-h', `${Math.ceil(stageTopEl.offsetHeight + 8)}px`);
    };
    updateTopH();
    new ResizeObserver(updateTopH).observe(stageTopEl);
  }
  // External theme sync observer
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(() => {
      syncThemeMeta();
      renderFrame();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-color-mode'] });
  }

  // Attach shared bridge, PNG export, resize & SW lifecycle
  setOrbit3DRedrawCallback(() => renderFrame());
  setDiagram2DRedrawCallback(() => renderFrame());
  const sharedControls = attachSharedLabControls({
    labSlug: LAB_KEY,
    standaloneUrl: STANDALONE_URL,
    state,
    bridgeSchema: PM_BRIDGE_SCHEMA,
    isEmbed,
    ids: { embedOpenBtn: 'pmEmbedOpenBtn' },
    getActiveSubView: () => getActiveParamSubview(state),
    renderDiagram2D: (c, rect, s, opts) => renderDiagram2D(c, rect.w, rect.h, s, opts?.printWhite ? false : isDarkMode(), opts),
    setPlaying,
    syncViewModeUi,
    updateHud: updateReadoutsAndHud,
    drawCurrent: renderFrame,
    invalidateMetrics,
    onResize: () => { syncMiniCollapseForViewport(); resizeCanvas(); renderFrame(); },
    syncThemeMetaFn: syncThemeMeta,
    dispose3D: () => { stopDamp(); disposeOrbit3D(); }
  });

  // One-shot Thai font canvas redraw
  document.fonts?.ready?.then(() => renderFrame());
  window.addEventListener('gg-fonts-ready', () => renderFrame());

  // First-time tip
  try {
    if (!isEmbed && !localStorage.getItem(TIP_KEY) && tipEl) tipEl.hidden = false;
  } catch { /* ignore */ }

  // Render static offline math & initialize view
  renderStaticMath(document);
  renderMissionsAndScenarios();
  syncViewModeUi();
  setMode(state.activeMode);
  sharedControls.notifyReady();
}

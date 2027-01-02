/**
 * Planetary Motion Lab — 8 Interactive Missions (strict 0/8 initial completion!)
 * Pure DOM-free ES Module (zero forbidden curriculum tier labels, zero emojis).
 */

import { solveAxialSeasons, solveAxialPrecession } from './physics-axial-time.js?v=16';
import { solvePlanetaryConfiguration } from './physics-configurations.js?v=16';
import { solveSynodicAtDay } from './physics-synodic-retrograde.js?v=16';
import { solveOrbitState, solveHohmannTransfer } from './physics-kepler.js?v=16';

export const DEFAULT_STATE = Object.freeze({
  activeMode: 'mode1',
  mode1SubView: '1A',
  mode1bKind: 'solar-sidereal',
  mode2SubView: '2A',
  mode3SubView: '3A',
  mode4SubView: '4A',
  chartParamSub: '1A',
  // Mode 1: Axial Tilt, Seasons, Time & Precession
  dayOfYear: 79,
  latDeg: 15,
  tiltDeg: 23.44,
  solarDayFrac: 0.65,
  precessionYears: 0,
  // Mode 2: Planetary Configurations
  configPlanetId: 'venus',
  configEarthLonDeg: 0,
  configPhaseOffsetDeg: -22,
  showHzBand: true,
  // Mode 3: Synodic Period & Retrograde
  synodicPlanetId: 'mars',
  synodicDay: 110,
  // Mode 4: Kepler & Hohmann
  orbitAAu: 1.5,
  orbitEcc: 0.35,
  orbitMeanDeg: 65,
  hohmannTargetId: 'mars',
  hohmannProgress: 0.0,
  hohmannLoopMode: 'coast',
  hohmannElapsedDays: null,
  elapsedDays: 0,
  visualSpinRad: 0,
  cameraFocus: 'orbit',
  // Controls & Display
  playing: false,
  speedIdx: 2,
  splitActive: false,
  viewMode: '3d',
  trueScale: false,
  showMobileInset: false,
  layers: {
    showLabels: true,
    showVectors: true,
    showHzBand: true,
    showMechBar: true
  }
});

export function createInitialState() {
  return {
    ...DEFAULT_STATE,
    layers: { ...DEFAULT_STATE.layers }
  };
}

export function canUnlockMissionSolve({ attempts = 0, hintViewed = false } = {}) {
  return Boolean(hintViewed || (Number(attempts) || 0) >= 1);
}

export const LAB_MISSIONS = Object.freeze([
  {
    id: 'm1_june_solstice',
    titleTh: '1. ฤดูร้อนซีกเหนือ & กลางวันยาวสุด',
    goalTh: 'ตั้งวันที่ช่วงครีษมายัน (21 มิ.ย., วัน 165–180) และสังเกตความยาวกลางวันที่ละติจูด 15°N เกิน 12 ชม. 45 นาที',
    hintTh: 'กดปุ่มลัด "21 มิ.ย." หรือเลื่อนสไลเดอร์วันที่ในรอบปีไปใกล้ 172',
    explainTh: 'ที่ครีษมายัน แกนโลกเหนือเอนเข้าหาดวงอาทิตย์มากที่สุด (δ = +23.44°) ทำให้กลางวันในซีกโลกเหนือยาวที่สุดของปี',
    solvePatch: { activeMode: 'mode1', mode1SubView: '1A', dayOfYear: 172, latDeg: 15, tiltDeg: 23.44 },
    checks: [
      { label: 'วันที่อยู่ในช่วงครีษมายัน (165–180)', test: (s) => s.dayOfYear >= 165 && s.dayOfYear <= 180 },
      { label: 'ความยาวกลางวัน ≥ 12.75 ชม.', test: (s) => solveAxialSeasons(s).dayHours >= 12.75 }
    ]
  },
  {
    id: 'm2_midnight_sun',
    titleTh: '2. ตามหาพระอาทิตย์เที่ยงคืน',
    goalTh: 'ปรับละติจูดผู้สังเกตไปทางเหนือจนเกิดกลางวันต่อเนื่อง 24 ชม. ในช่วงเดือนมิถุนายน',
    hintTh: 'ตั้งวันราว 172 (21 มิ.ย.) แล้วเลื่อนละติจูดเกิน +66.6°N (เช่น 72°N)',
    explainTh: 'เหนือวงกลมอาร์กติก (φ ≥ 90° − ε ≈ 66.56°N) ดวงอาทิตย์ไม่ตกลับขอบฟ้าในวันครีษมายัน',
    solvePatch: { activeMode: 'mode1', mode1SubView: '1A', dayOfYear: 172, latDeg: 72, tiltDeg: 23.44 },
    checks: [
      { label: 'ละติจูดเหนือกว่าวงกลมอาร์กติก (φ > 66.6°)', test: (s) => s.latDeg > 66.6 },
      { label: 'เกิดสภาวะพระอาทิตย์เที่ยงคืน (24 ชม.)', test: (s) => solveAxialSeasons(s).polarState === 'midnight-sun' }
    ]
  },
  {
    id: 'm3_precession_vega',
    titleTh: '3. เดินทางข้ามเวลาสู่ดาวเหนือ Vega',
    goalTh: 'เปิดโหมดการส่ายแกนโลก (1B) แล้วเลื่อนเวลาไปข้างหน้าจนขั้วฟ้าเหนือเข้าใกล้ดาวเวกา (Vega)',
    hintTh: 'สลับไป 1B เลือก "การส่ายแกนโลก" แล้วเลื่อนปีไปราว +11,000 ถึง +13,000 ปี',
    explainTh: 'แกนโลกส่ายครบ 1 รอบใน 25,772 ปี ราว ค.ศ. 14,000 (+12,000 ปี) ขั้วฟ้าเหนือจะชี้ใกล้ดาวเวกาแทนดาว Polaris',
    solvePatch: { activeMode: 'mode1', mode1SubView: '1B', mode1bKind: 'precession', precessionYears: 12000 },
    checks: [
      { label: 'อยู่ในโหมดการส่ายแกนโลก (1B)', test: (s) => s.mode1SubView === '1B' && s.mode1bKind === 'precession' },
      { label: 'ดาวใกล้ขั้วฟ้าเหนือคือ Vega', test: (s) => solveAxialPrecession({ yearsOffset: s.precessionYears }).nearestPoleStar.id === 'vega' }
    ]
  },
  {
    id: 'm4_venus_evening',
    titleTh: '4. จับจังหวะดาวประจำเมือง (มุมห่างสูงสุด)',
    goalTh: 'จัดตำแหน่งดาวศุกร์ให้เป็นมุมห่างตะวันออกมากสุด (Greatest East Elongation) ในโหมด 2A',
    hintTh: 'เลือกดาวศุกร์และกดปุ่มลัด "มุมห่าง E สูงสุด" (ε ≈ 46.3°)',
    explainTh: 'ดาวศุกร์อยู่ที่มุมห่างตะวันออกสูงสุดเมื่อเส้นสายตาจากโลกสัมผัสวงโคจรดาวศุกร์ ทำให้เห็นเป็นครึ่งดวง (k ≈ 50%) หลังอาทิตย์ตก',
    solvePatch: { activeMode: 'mode2', mode2SubView: '2A', configPlanetId: 'venus', configPhaseOffsetDeg: -43.7 },
    checks: [
      { label: 'เลือกดาวศุกร์ (โหมด 2A)', test: (s) => s.configPlanetId === 'venus' },
      { label: 'มุมห่างตะวันออกสูงสุด (ε ≥ 44° ฝั่ง E)', test: (s) => {
        const c = solvePlanetaryConfiguration({ planetId: s.configPlanetId, earthLonDeg: s.configEarthLonDeg, phaseOffsetDeg: s.configPhaseOffsetDeg });
        return c.elongSignedDeg >= 44.0 && c.elongDeg <= 47.0;
      } }
    ]
  },
  {
    id: 'm5_mars_opposition',
    titleTh: '5. ดาวอังคารตำแหน่งตรงข้าม (Opposition)',
    goalTh: 'เปิดโหมดดาวเคราะห์วงนอก (2B) เลือกดาวอังคาร และปรับให้เกิด Opposition (ε ≥ 172°)',
    hintTh: 'เลือกดาวอังคารแล้วกดปุ่มลัด "ตำแหน่งตรงข้าม" เพื่อให้โลกอยู่ระหว่างดวงอาทิตย์กับดาวอังคาร',
    explainTh: 'ณ ตำแหน่งตรงข้าม ดาวเคราะห์วงนอกจะอยู่ใกล้โลกที่สุด เต็มดวง (~100%) และขึ้นทางทิศตะวันออกตอนดวงอาทิตย์ตก',
    solvePatch: { activeMode: 'mode2', mode2SubView: '2B', configPlanetId: 'mars', configPhaseOffsetDeg: 0 },
    checks: [
      { label: 'เลือกดาวอังคาร (โหมด 2B)', test: (s) => s.configPlanetId === 'mars' },
      { label: 'มุมห่าง ε ≥ 172° (Opposition)', test: (s) => {
        const c = solvePlanetaryConfiguration({ planetId: s.configPlanetId, earthLonDeg: s.configEarthLonDeg, phaseOffsetDeg: s.configPhaseOffsetDeg });
        return c.elongDeg >= 172;
      } }
    ]
  },
  {
    id: 'm6_retrograde_capture',
    titleTh: '6. บันทึกช่วงดาวอังคารเดินถอยหลัง',
    goalTh: 'ในโหมด 3B เลื่อนเวลาจนดาวอังคารกำลังเคลื่อนที่ถอยหลังปรากฏ (dλ/dt < 0)',
    hintTh: 'เลื่อนสไลเดอร์วันเข้าใกล้ 0 (ช่วงโลกแซงดาวอังคาร)',
    explainTh: 'ขณะโลกโคจรวงในแซงดาวอังคาร ทิศของเส้นสายตาจะกวาดย้อนกลับเทียบดาวฉากหลัง ทำให้เห็นการเคลื่อนที่ถอยหลังปรากฏบนแถบกลุ่มดาวจักรราศี',
    solvePatch: { activeMode: 'mode3', mode3SubView: '3B', synodicPlanetId: 'mars', synodicDay: 0 },
    checks: [
      { label: 'อยู่ในโหมด 3B ถอยหลังปรากฏ', test: (s) => s.mode3SubView === '3B' },
      { label: 'ดาวกำลังเดินถอยหลัง (dλ/dt < 0)', test: (s) => solveSynodicAtDay({ planetId: s.synodicPlanetId, day: s.synodicDay }).isRetrograde }
    ]
  },
  {
    id: 'm7_kepler_fast_perihelion',
    titleTh: '7. พิสูจน์กฎเคปเลอร์ข้อ 2 ที่จุดใกล้สุด',
    goalTh: 'ปรับวงโคจรให้มีความรีสูง (e ≥ 0.60) และเลื่อนตำแหน่งดาวไปใกล้ดวงอาทิตย์จนความเร็ว ≥ 42 km/s',
    hintTh: 'ปรับความรี e = 0.65 และเลื่อนมุมกวาดเฉลี่ยไปใกล้ 0° (จุด Perihelion)',
    explainTh: 'ตามกฎอนุรักษ์โมเมนตัมเชิงมุมและสมการ Vis-Viva ดาวเคราะห์จะเร่งความเร็วสูงสุดเมื่อผ่านจุดใกล้ดวงอาทิตย์ที่สุด',
    solvePatch: { activeMode: 'mode4', mode4SubView: '4A', orbitAAu: 1.5, orbitEcc: 0.65, orbitMeanDeg: 2 },
    checks: [
      { label: 'ความรีวงโคจร e ≥ 0.60', test: (s) => s.orbitEcc >= 0.60 },
      { label: 'ความเร็วโคจร ≥ 42 km/s', test: (s) => solveOrbitState({ aAu: s.orbitAAu, e: s.orbitEcc, meanAnomalyDeg: s.orbitMeanDeg }).speedKms >= 42 }
    ]
  },
  {
    id: 'm8_hohmann_mars_arrival',
    titleTh: '8. ส่งยานโฮมันน์ถึงดาวอังคาร',
    goalTh: 'ในโหมด 4B เลือกปลายทางดาวอังคาร และเลื่อนตำแหน่งยานบนเส้นทางจนเทียบวงโคจร (≥ 95%)',
    hintTh: 'เลือกปลายทาง "ดาวอังคาร" แล้วเลื่อนตำแหน่งยานบนเส้นทางไปที่ 100%',
    explainTh: 'ยานออกจากโลกด้วย Δv₁ ≈ 2.94 km/s เดินทางตามวงรีครึ่งรอบนาน ~259 วัน แล้วจุดเครื่องยนต์ครั้งที่ 2 (Δv₂ ≈ 2.65 km/s) เพื่อเข้าสู่วงโคจรดาวอังคาร',
    solvePatch: { activeMode: 'mode4', mode4SubView: '4B', hohmannTargetId: 'mars', hohmannProgress: 1.0, hohmannElapsedDays: null },
    checks: [
      { label: 'เลือกปลายทางดาวอังคาร (4B)', test: (s) => s.hohmannTargetId === 'mars' },
      { label: 'ยานถึงวงโคจรปลายทาง (≥ 95%)', test: (s) => s.hohmannProgress >= 0.95 && solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: s.hohmannTargetId, progress: s.hohmannProgress }).scDistAu >= 1.48 }
    ]
  }
]);

export function evaluateMission(missionId, state) {
  const mission = LAB_MISSIONS.find((m) => m.id === missionId);
  if (!mission || !state) return { completed: false, results: [] };
  const results = mission.checks.map((c) => ({
    label: c.label,
    pass: Boolean(c.test(state))
  }));
  return {
    completed: results.every((r) => r.pass),
    results
  };
}

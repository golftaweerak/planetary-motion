/**
 * Planetary Motion Lab — Bridge Schema, Scenarios, Glossary & Mechanism Summaries
 * Pure DOM-free ES Module (zero forbidden curriculum tier labels, zero emojis).
 */

import { solveAxialSeasons, solveEquationOfTime, solveAxialPrecession, formatHoursMinutesTh } from './physics-axial-time.js?v=16';
import { solvePlanetaryConfiguration, SOLAR_HZ_BOUNDS } from './physics-configurations.js?v=16';
import { solveSynodicPeriod, solveSynodicAtDay } from './physics-synodic-retrograde.js?v=16';
import { solveOrbitState, solveHohmannTransfer } from './physics-kepler.js?v=16';

export const PM_BRIDGE_SCHEMA = {
  defaultSub: '1A',
  validModes: ['mode1', 'mode2', 'mode3', 'mode4', 'charts'],
  subMap: {
    '1A': { mode: 'mode1', subKey: 'mode1SubView' },
    '1B': { mode: 'mode1', subKey: 'mode1SubView' },
    '2A': { mode: 'mode2', subKey: 'mode2SubView' },
    '2B': { mode: 'mode2', subKey: 'mode2SubView' },
    '3A': { mode: 'mode3', subKey: 'mode3SubView' },
    '3B': { mode: 'mode3', subKey: 'mode3SubView' },
    '4A': { mode: 'mode4', subKey: 'mode4SubView' },
    '4B': { mode: 'mode4', subKey: 'mode4SubView' }
  },
  fields: [
    { key: 'day', stateKey: 'dayOfYear', type: 'number', min: 1, max: 365 },
    { key: 'lat', stateKey: 'latDeg', type: 'number', min: -90, max: 90 },
    { key: 'tilt', stateKey: 'tiltDeg', type: 'number', min: 0, max: 180 },
    { key: 'sub1b', stateKey: 'mode1bKind', type: 'enum', allowed: ['solar-sidereal', 'precession'] },
    { key: 'precYr', stateKey: 'precessionYears', type: 'number', min: -13000, max: 26000 },
    { key: 'planet', stateKey: 'configPlanetId', type: 'enum', allowed: ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'] },
    { key: 'elong', stateKey: 'configPhaseOffsetDeg', type: 'number', min: -180, max: 180 },
    { key: 'hz', stateKey: 'showHzBand', type: 'bool' },
    { key: 'planet3', stateKey: 'synodicPlanetId', type: 'enum', allowed: ['mercury', 'venus', 'mars', 'jupiter', 'saturn'] },
    { key: 'day3', stateKey: 'synodicDay', type: 'number', min: -260, max: 900 },
    { key: 'a', stateKey: 'orbitAAu', type: 'number', min: 0.35, max: 8.0 },
    { key: 'e', stateKey: 'orbitEcc', type: 'number', min: 0, max: 0.85 },
    { key: 'nu', stateKey: 'orbitMeanDeg', type: 'number', min: 0, max: 360 },
    { key: 'hTarget', stateKey: 'hohmannTargetId', type: 'enum', allowed: ['mercury', 'venus', 'mars', 'jupiter'] },
    { key: 'hProg', stateKey: 'hohmannProgress', type: 'number', min: 0, max: 1 },
    { key: 'scale1to1', stateKey: 'trueScale', type: 'bool' },
    { key: 'focus', stateKey: 'cameraFocus', type: 'enum', allowed: ['orbit', 'earth'] }
  ]
};

export function getActiveParamSubview(state) {
  if (!state) return '1A';
  if (state.activeMode === 'mode1') return state.mode1SubView || '1A';
  if (state.activeMode === 'mode2') return state.mode2SubView || '2A';
  if (state.activeMode === 'mode3') return state.mode3SubView || '3A';
  if (state.activeMode === 'mode4') return state.mode4SubView || '4A';
  return state.chartParamSub || '1A';
}

export const QUICK_SCENARIOS = Object.freeze([
  {
    id: 'june-solstice-th',
    titleTh: 'ครีษมายัน 21 มิ.ย. (ไทย 15°N)',
    descTh: 'ขั้วโลกเหนือเอนเข้าหาดวงอาทิตย์ กลางวันยาวที่สุดของปีในไทย',
    patch: { activeMode: 'mode1', mode1SubView: '1A', dayOfYear: 172, latDeg: 15, tiltDeg: 23.44 }
  },
  {
    id: 'arctic-midnight-sun',
    titleTh: 'พระอาทิตย์เที่ยงคืน (72°N)',
    descTh: 'กลางวันเต็ม 24 ชม. เหนือวงกลมอาร์กติก (72°N) ในช่วงเดือนมิถุนายน',
    patch: { activeMode: 'mode1', mode1SubView: '1A', dayOfYear: 172, latDeg: 72, tiltDeg: 23.44 }
  },
  {
    id: 'uranus-sideways',
    titleTh: 'ยูเรนัสนอนตะแคง (97.8°)',
    descTh: 'สังเกตผลของแกนหมุนเอียงเกือบขนานระนาบวงโคจร',
    patch: { activeMode: 'mode1', mode1SubView: '1A', dayOfYear: 172, latDeg: 35, tiltDeg: 97.77 }
  },
  {
    id: 'precession-vega',
    titleTh: 'ดาวเหนือเปลี่ยนเป็น Vega (+12,000 ปี)',
    descTh: 'การส่ายแกนโลก 25,772 ปี เลื่อนขั้วฟ้าเหนือไปใกล้ดาวเวกา',
    patch: { activeMode: 'mode1', mode1SubView: '1B', mode1bKind: 'precession', precessionYears: 12000 }
  },
  {
    id: 'venus-evening',
    titleTh: 'ดาวศุกร์: ดาวประจำเมือง',
    descTh: 'มุมห่างตะวันออกมากสุด เห็นชัดหลังอาทิตย์ตกทางทิศตะวันตก',
    patch: { activeMode: 'mode2', mode2SubView: '2A', configPlanetId: 'venus', configPhaseOffsetDeg: -43.7 }
  },
  {
    id: 'mars-opposition',
    titleTh: 'ดาวอังคารตำแหน่งตรงข้าม (Opposition)',
    descTh: 'โลกแทรกระหว่างดวงอาทิตย์กับดาวอังคาร สว่างและใหญ่ที่สุด',
    patch: { activeMode: 'mode2', mode2SubView: '2B', configPlanetId: 'mars', configPhaseOffsetDeg: 0, showHzBand: true }
  },
  {
    id: 'mars-retrograde-peak',
    titleTh: 'ช่วงดาวอังคารเคลื่อนที่ถอยหลัง',
    descTh: 'โลกแซงดาวอังคารทำให้เห็นดาวอังคารเดินย้อนกลับเทียบดาวฉากหลัง',
    patch: { activeMode: 'mode3', mode3SubView: '3B', synodicPlanetId: 'mars', synodicDay: 0 }
  },
  {
    id: 'kepler-comet-ecc',
    titleTh: 'วงโคจรรีมาก (e = 0.65)',
    descTh: 'เปรียบเทียบความเร็วใกล้ดวงอาทิตย์ vs ไกลดวงอาทิตย์กับพื้นที่กวาดเท่ากัน',
    patch: { activeMode: 'mode4', mode4SubView: '4A', orbitAAu: 1.5, orbitEcc: 0.65, orbitMeanDeg: 8, showHzBand: true }
  },
  {
    id: 'hohmann-mars',
    titleTh: 'ถ่ายโอนโฮมันน์: โลก → ดาวอังคาร',
    descTh: 'ใช้เวลา ~259 วัน มุมนำหน้า ~44.3° ประหยัดเชื้อเพลิงที่สุด',
    patch: { activeMode: 'mode4', mode4SubView: '4B', hohmannTargetId: 'mars', hohmannProgress: 0.5, hohmannElapsedDays: null }
  },
  {
    id: 'hohmann-venus',
    titleTh: 'ถ่ายโอนโฮมันน์: โลก → ดาวศุกร์',
    descTh: 'ลดความเร็วเพื่อตกเข้าสู่วงโคจรชั้นในไปยังดาวศุกร์',
    patch: { activeMode: 'mode4', mode4SubView: '4B', hohmannTargetId: 'venus', hohmannProgress: 0.5, hohmannElapsedDays: null }
  }
]);

export const GLOSSARY_TERMS = Object.freeze({
  AxialParallelism: {
    term: 'ความขนานของแกนหมุน',
    title: 'ความขนานของแกนหมุน',
    formulaLatex: '\\sin\\delta = \\sin\\varepsilon \\sin\\lambda_{\\odot}',
    definition: 'แกนหมุนของโลกชี้ไปในทิศเดิมตลอดการโคจรรอบดวงอาทิตย์ ทำให้ซีกโลกเหนือและใต้สลับกันเอนเข้าหาและออกห่างจากดวงอาทิตย์ เกิดฤดูกาลและความยาวกลางวัน–กลางคืนต่างกัน',
    body: 'แกนหมุนของโลกชี้ไปในทิศเดิมตลอดการโคจรรอบดวงอาทิตย์ ทำให้ซีกโลกเหนือและใต้สลับกันเอนเข้าหาและออกห่างจากดวงอาทิตย์ เกิดฤดูกาลและความยาวกลางวัน–กลางคืนต่างกัน (sin δ = sin ε · sin λ)'
  },
  SolarSiderealDay: {
    term: 'วันสุริยคติ vs วันดาราคติ',
    title: 'วันสุริยคติ vs วันดาราคติ',
    formulaLatex: 'T_{\\text{sol}} - T_{\\text{sid}} \\approx 3\\text{ m }56\\text{ s}',
    definition: 'วันดาราคติคือเวลาที่โลกหมุนครบ 360° เทียบดาวฤกษ์ (23 ชม. 56 นาที 4 วินาที) ส่วนวันสุริยคติยาว 24 ชม. เพราะโลกต้องหมุนเพิ่มอีก ~0.986° เพื่อชดเชยการโคจรไปข้างหน้า',
    body: 'วันดาราคติคือเวลาที่โลกหมุนครบ 360° เทียบดาวฤกษ์ (23 ชม. 56 นาที 4 วินาที) ส่วนวันสุริยคติยาว 24 ชม. เพราะโลกต้องหมุนเพิ่มอีก ~0.986° เพื่อชดเชยการโคจรไปข้างหน้า'
  },
  EquationOfTime: {
    term: 'สมการแห่งเวลา & อนาเลมมา',
    title: 'สมการแห่งเวลา & อนาเลมมา',
    formulaLatex: '\\Delta t = \\text{AST} - \\text{MST}',
    definition: 'ผลต่างระหว่างเวลาดวงอาทิตย์ปรากฏจริง (นาฬิกาแดด) กับเวลาสุริยคติปานกลาง (นาฬิกามาตรฐาน) เกิดจากวงโคจรรีของโลกและความเอียงของแกนหมุน ทำให้เกิดเส้นเลขแปดที่เรียกว่าอนาเลมมา',
    body: 'ผลต่างระหว่างเวลาดวงอาทิตย์ปรากฏจริง (นาฬิกาแดด) กับเวลาสุริยคติปานกลาง (นาฬิกามาตรฐาน) เกิดจากวงโคจรรีของโลกและความเอียงของแกนหมุน ทำให้เกิดเส้นเลขแปดที่เรียกว่าอนาเลมมา (Δt = AST − MST)'
  },
  AxialPrecession: {
    term: 'การส่ายของแกนโลก (Precession)',
    title: 'การส่ายของแกนโลก (Precession)',
    formulaLatex: 'P_{\\text{prec}} \\approx 25{,}772\\text{ yr}',
    definition: 'แรงไทดัลจากดวงอาทิตย์และดวงจันทร์ทำให้แกนหมุนโลกส่ายเป็นกรวยรอบขั้วสุริยวิถี ขั้วฟ้าเหนือจึงเคลื่อนผ่านดาวเหนือ (Polaris) ไปยัง Vega และ Thuban เป็นวัฏจักร',
    body: 'แรงไทดัลจากดวงอาทิตย์และดวงจันทร์ทำให้แกนหมุนโลกส่ายเป็นกรวยรอบขั้วสุริยวิถี (คาบ ~25,772 ปี) ขั้วฟ้าเหนือจึงเคลื่อนผ่าน Polaris → Vega → Thuban เป็นวัฏจักร'
  },
  Elongation: {
    term: 'มุมห่าง (Elongation)',
    title: 'มุมห่าง (Elongation)',
    formulaLatex: '\\sin\\varepsilon_{\\max} = \\frac{a_{\\text{in}}}{a_{\\oplus}}',
    definition: 'มุมที่วัดจากโลกไปดวงอาทิตย์เทียบกับแนวไปยังดาวเคราะห์ ดาวเคราะห์วงในมีมุมห่างจำกัด (ดาวพุธ ≤ 22.8°, ดาวศุกร์ ≤ 46.3° โดยประมาณ) จึงไม่เคยเห็นตรงข้ามดวงอาทิตย์',
    body: 'มุมที่วัดจากโลกไปดวงอาทิตย์เทียบกับแนวไปยังดาวเคราะห์ ดาวเคราะห์วงในมีมุมห่างจำกัด (ดาวพุธ ≤ 22.8°, ดาวศุกร์ ≤ 46.3° โดยประมาณ) จึงไม่เคยเห็นตรงข้ามดวงอาทิตย์'
  },
  HabitableZone: {
    term: 'เขตเอื้อชีวิตระบบสุริยะ (HZ)',
    title: 'เขตเอื้อชีวิตระบบสุริยะ (HZ)',
    formulaLatex: '0.95\\text{ AU} \\le r \\le 1.67\\text{ AU}',
    definition: 'ช่วงระยะห่างจากดวงอาทิตย์ที่ดาวเคราะห์หินมีโอกาสคงน้ำในสถานะของเหลวบนพื้นผิวได้ (แบบอนุรักษ์ราว 0.95–1.67 AU โดยโลกอยู่ที่ 1.00 AU)',
    body: 'ช่วงระยะห่างจากดวงอาทิตย์ที่ดาวเคราะห์หินมีโอกาสคงน้ำในสถานะของเหลวบนพื้นผิวได้ (แบบอนุรักษ์ 0.95–1.67 AU โดยโลกอยู่ที่ 1.00 AU)'
  },
  SynodicPeriod: {
    term: 'คาบซินอดิก vs คาบดาราคติ',
    title: 'คาบซินอดิก vs คาบดาราคติ',
    formulaLatex: '\\frac{1}{S} = \\left|\\frac{1}{P_{\\oplus}} - \\frac{1}{P_p}\\right|',
    definition: 'คาบดาราคติ (P) คือเวลาโคจรรอบดวงอาทิตย์จริงเทียบดาวฤกษ์ ส่วนคาบซินอดิก (S) คือช่วงเวลาที่ดาวเคราะห์กลับมาปรากฏในตำแหน่งเดิมเทียบกับดวงอาทิตย์เมื่อมองจากโลก',
    body: 'คาบดาราคติ (P) คือเวลาโคจรรอบดวงอาทิตย์จริงเทียบดาวฤกษ์ ส่วนคาบซินอดิก (S) คือช่วงเวลาที่ดาวเคราะห์กลับมาปรากฏในตำแหน่งเดิมเทียบกับดวงอาทิตย์เมื่อมองจากโลก (1/S = |1/Pโลก − 1/Pดาว|)'
  },
  RetrogradeMotion: {
    term: 'การเคลื่อนที่ถอยหลังปรากฏ',
    title: 'การเคลื่อนที่ถอยหลังปรากฏ',
    formulaLatex: '\\frac{d\\lambda}{dt} < 0',
    definition: 'ปรากฏการณ์ที่โลกโคจรเร็วกว่าแล้วแซงดาวเคราะห์วงนอก (หรือดาววงในแซงโลก) ทำให้ดาวเคราะห์ดูเหมือนเดินย้อนทิศตะวันออก→ตะวันตกชั่วคราวบนฉากหลังกลุ่มดาวจักรราศี',
    body: 'ปรากฏการณ์ที่โลกโคจรเร็วกว่าแล้วแซงดาวเคราะห์วงนอก (หรือดาววงในแซงโลก) ทำให้ดาวเคราะห์ดูเหมือนเดินย้อนทิศตะวันออก→ตะวันตกชั่วคราว (dλ/dt < 0)'
  },
  KeplerVisViva: {
    term: 'สมการ Vis-Viva & กฎเคปเลอร์',
    title: 'สมการ Vis-Viva & กฎเคปเลอร์',
    formulaLatex: 'v = \\sqrt{GM_{\\odot}\\left(\\frac{2}{r} - \\frac{1}{a}\\right)}',
    definition: 'เชื่อมโยงความเร็วโคจรเข้ากับระยะห่างปัจจุบัน (r) และกึ่งแกนเอก (a) ยิ่งดาวเข้าใกล้ดวงอาทิตย์ยิ่งเคลื่อนที่เร็ว สอดคล้องกับกฎพื้นที่กวาดเท่ากันและกฎ P² = a³',
    body: 'เชื่อมโยงความเร็วโคจรเข้ากับระยะห่างปัจจุบัน (r) และกึ่งแกนเอก (a) ยิ่งดาวเข้าใกล้ดวงอาทิตย์ยิ่งเคลื่อนที่เร็ว สอดคล้องกับกฎพื้นที่กวาดเท่ากันและกฎ P² = a³'
  },
  HohmannTransfer: {
    term: 'วงโคจรถ่ายโอนโฮมันน์',
    title: 'วงโคจรถ่ายโอนโฮมันน์',
    formulaLatex: 'a_t = \\frac{r_1 + r_2}{2},\\quad t_t = \\frac{1}{2}a_t^{3/2}',
    definition: 'วงโคจรวงรีสัมผัสวงโคจรต้นทางและปลายทางเพื่อส่งยานอวกาศระหว่างดาวเคราะห์ด้วยพลังงานเปลี่ยนความเร็ว (Δv) ต่ำที่สุดแบบสองจังหวะจุดเครื่องยนต์',
    body: 'วงโคจรวงรีสัมผัสวงโคจรต้นทางและปลายทางเพื่อส่งยานอวกาศระหว่างดาวเคราะห์ด้วย Δv ต่ำที่สุดแบบสองจังหวะจุดเครื่องยนต์ (aₜ = (r₁ + r₂)/2)'
  }
});

export function computeDynamicMechanismSummary(state) {
  const sub = getActiveParamSubview(state);
  const scaleNote = state.trueScale ? ' • สเกลจริง 1:1 (1 AU ≈ 107.4 D⊙ ≈ 11,741 D⊕)' : '';
  const latStr = state.latDeg >= 0 ? `${state.latDeg}°N` : `${Math.abs(state.latDeg)}°S`;
  if (sub === '1A') {
    const s = solveAxialSeasons({ dayOfYear: state.dayOfYear, latDeg: state.latDeg, tiltDeg: state.tiltDeg });
    return {
      title: `แกนขนาน & กลางวัน–กลางคืน (${s.dateTh})`,
      formulaLatex: '\\sin\\delta = \\sin\\varepsilon \\sin\\lambda_{\\odot}',
      body: `δ = ${s.declinationDeg >= 0 ? '+' : ''}${s.declinationDeg.toFixed(1)}° • กลางคืน ${s.nightLabelTh} | กลางวัน ${s.dayLabelTh} • มุมเงยเที่ยงวัน ${s.noonAltDeg.toFixed(1)}°${scaleNote}`
    };
  }
  if (sub === '1B') {
    if (state.mode1bKind === 'precession') {
      const p = solveAxialPrecession({ yearsOffset: state.precessionYears, tiltDeg: state.tiltDeg });
      return {
        title: `การส่ายแกนโลก (ปี ค.ศ. ${p.calendarYear})`,
        formulaLatex: 'P_{\\text{prec}} = 25{,}772\\text{ yr},\\quad P_{\\text{sid}} - P_{\\text{trop}} \\approx 20.4\\text{ min}',
        body: `ขั้วฟ้าเหนือใกล้ ${p.nearestPoleStar.nameTh} • วสันตวิษุวัตเลื่อน ${Math.abs(p.equinoxShiftDeg).toFixed(1)}°`
      };
    }
    const eot = solveEquationOfTime(state.dayOfYear, state.tiltDeg);
    return {
      title: 'วันสุริยคติ (24 ชม.) vs วันดาราคติ (23 ชม. 56 นาที 4 วินาที)',
      formulaLatex: '\\Delta t = \\text{AST} - \\text{MST},\\quad \\Delta\\theta \\approx 0.9856^{\\circ}/\\text{day}',
      body: `โลกต้องหมุนเพิ่ม 3 นาที 56 วินาที • สมการแห่งเวลาวันนี้ ${eot.eotMin >= 0 ? '+' : ''}${eot.eotMin.toFixed(1)} นาที`
    };
  }
  if (sub === '2A' || sub === '2B') {
    const cfg = solvePlanetaryConfiguration({
      planetId: state.configPlanetId,
      earthLonDeg: state.configEarthLonDeg,
      phaseOffsetDeg: state.configPhaseOffsetDeg
    });
    return {
      title: `${cfg.planet.nameTh} — ${cfg.configLabelTh}`,
      formulaLatex: sub === '2A' ? '\\sin\\varepsilon_{\\max} = \\frac{a_{\\text{in}}}{a_{\\oplus}},\\; k = \\frac{1+\\cos\\beta}{2}' : 'k = \\frac{1+\\cos\\beta}{2},\\; \\text{HZ} \\approx 0.95\\text{–}1.67\\text{ AU}',
      body: `มุมห่าง ε = ${cfg.elongDeg.toFixed(1)}° (${cfg.elongSignedDeg >= 0 ? 'E เย็น' : 'W เช้า'}) • ส่วนสว่าง ${(cfg.illuminatedFrac * 100).toFixed(0)}% • ขนาด ${cfg.angularDiamArcsec.toFixed(1)}" • ${cfg.skyRoleTh}${scaleNote}`
    };
  }
  if (sub === '3A') {
    const syn = solveSynodicPeriod(state.synodicPlanetId);
    return {
      title: `คาบดาราคติ vs คาบซินอดิก (${syn.planet.nameTh})`,
      formulaLatex: '\\frac{1}{S} = \\left|\\frac{1}{P_{\\oplus}} - \\frac{1}{P_p}\\right|',
      body: `P = ${syn.siderealDays.toFixed(1)} วัน (${syn.siderealYr.toFixed(2)} ปี) • S = ${syn.synodicDays.toFixed(1)} วัน • ระยะถอยหลัง ~${syn.retrogradeDurationDays.toFixed(0)} วัน${scaleNote}`
    };
  }
  if (sub === '3B') {
    const s = solveSynodicAtDay({ planetId: state.synodicPlanetId, day: state.synodicDay });
    return {
      title: `การเคลื่อนที่ถอยหลังปรากฏบนแถบจักรราศี (${s.planet.nameTh})`,
      formulaLatex: '\\frac{d\\lambda}{dt} < 0',
      body: `วันที่ ${s.day >= 0 ? '+' : ''}${s.day.toFixed(0)} จากตำแหน่งตรงข้าม/ร่วมทิศ • ${s.isRetrograde ? 'กำลังถอยหลัง (Retrograde)' : 'เดินหน้า (Prograde)'} • dλ/dt = ${s.dLonDtDegPerDay >= 0 ? '+' : ''}${s.dLonDtDegPerDay.toFixed(2)}°/วัน${scaleNote}`
    };
  }
  if (sub === '4A') {
    const o = solveOrbitState({ aAu: state.orbitAAu, e: state.orbitEcc, meanAnomalyDeg: state.orbitMeanDeg });
    return {
      title: 'กฎของเคปเลอร์ & ความเร็ว Vis-Viva',
      formulaLatex: 'v = \\sqrt{GM_{\\odot}\\left(\\frac{2}{r} - \\frac{1}{a}\\right)},\\quad P^2 = a^3',
      body: `r = ${o.rAu.toFixed(2)} AU • v = ${o.speedKms.toFixed(2)} km/s (ใกล้สุด ${o.vPeriKms.toFixed(1)} / ไกลสุด ${o.vApKms.toFixed(1)}) • P = ${o.periodYr.toFixed(2)} ปี • HZ ${SOLAR_HZ_BOUNDS.innerAu}–${SOLAR_HZ_BOUNDS.outerAu} AU${scaleNote}`
    };
  }
  if (sub === '4B') {
    const h = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: state.hohmannTargetId, progress: state.hohmannProgress });
    return {
      title: `ถ่ายโอนโฮมันน์: โลก → ${h.to.nameTh}`,
      formulaLatex: 'a_t = \\frac{r_1+r_2}{2},\\quad t_t = \\frac{1}{2}a_t^{3/2}',
      body: `เวลาเดินทาง ${h.tTransDays.toFixed(0)} วัน • Δv รวม ${h.dvTotalKms.toFixed(2)} km/s (${h.dv1Kms.toFixed(2)} + ${h.dv2Kms.toFixed(2)}) • มุมนำหน้า ${h.leadAngleDeg.toFixed(1)}°${scaleNote}`
    };
  }
  return {
    title: 'กราฟวิเคราะห์วงโคจรดาวเคราะห์',
    formulaLatex: 'P^2 = a^3,\\quad \\frac{1}{S} = \\left|\\frac{1}{P_{\\oplus}} - \\frac{1}{P_p}\\right|',
    body: `กลางวัน ${latStr}: ${formatHoursMinutesTh(solveAxialSeasons({ dayOfYear: state.dayOfYear, latDeg: state.latDeg, tiltDeg: state.tiltDeg }).dayHours)}`
  };
}

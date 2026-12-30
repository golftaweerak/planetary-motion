/**
 * Planetary Motion Lab — Aurora Real-World Engine v3.6 WebGL2 3D Renderer
 * Features:
 *  - Shared WebGL2 singleton (diorama-core.js) + withSceneEnvironment PMREM lighting
 *  - Two-Stage IndexedDB-backed Earth textures (ggie_engine_tex_v36) via cartography-engine.js
 *  - Rayleigh blue Fresnel limb + amber twilight terminator scatter (NormalBlending in Light Mode)
 *  - Translucent 3D volumes (depthWrite: false) for HZ 0.95–1.67 AU, Precession Cone, Equal Areas
 *  - Slim 3D vector proportions (shaftRadius <= 0.020, headLength/headRadius >= 3.0)
 *  - Zero internal rAF, seamless context-loss/restored recovery, & silent fallback to 2D
 */

import * as THREE from '../../share/vendor/three.module.min.js';
import {
  getSharedWebGLRenderer,
  setSharedRendererSize,
  withSceneEnvironment,
  DIORAMA_TONE_MAPPING,
  DIORAMA_TONE_EXPOSURE,
  onWebGLContextChange,
  registerDprSettleCallback,
  projectWorldPt
} from '../../share/realworld/diorama-core.js?v=10';
import {
  loadWorldGeoData,
  bakePhysicalEarthTextures,
  bakePhysicalEarthTexturesAsync
} from '../../share/realworld/cartography-engine.js?v=10';
import { setAstroHiResCallback } from '../../share/realworld/astro-bodies-3d.js?v=10';
import {
  solveAxialSeasons,
  solveAxialPrecession,
  POLE_STARS,
  DEG2RAD
} from '../core/physics-axial-time.js?v=1';
import {
  SOLAR_HZ_BOUNDS,
  solvePlanetaryConfiguration
} from '../core/physics-configurations.js?v=1';
import {
  computeRetrogradeTrack,
  solveSynodicAtDay
} from '../core/physics-synodic-retrograde.js?v=1';
import {
  solveOrbitState,
  computeEqualAreaSectors,
  solveHohmannTransfer
} from '../core/physics-kepler.js?v=1';
import { drawCleanLabel, getCleanLabelColors } from '../../share/canvas-labels.js?v=10';
import { drawHorizonSkyMiniDome, drawEclipticZodiacBand } from '../../share/ecliptic-sky-mini.js?v=10';
import {
  drawBackdrop,
  drawDayNightSplitBar,
  drawTelescopicPhaseInset,
  resetPmOverlayRects,
  recordPmOverlayRect
} from './diagram-2d.js?v=1';

export const SLIM_VECTOR_SPEC = Object.freeze({
  shaftRadius: 0.016,
  headRadius: 0.036,
  headLength: 0.125
});

const FONT_FAMILY = "'Sarabun', 'Kanit', 'Noto Sans Thai', sans-serif";

const EARTH_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const EARTH_FRAG = /* glsl */ `
  uniform sampler2D uAlbedo;
  uniform sampler2D uNightLights;
  uniform vec3 uSunDir;
  uniform float uHasTex;
  uniform float uIsDark;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    vec3 L = normalize(uSunDir);
    float ndl = dot(N, L);
    float ndv = max(dot(N, V), 0.0);
    float fres = pow(1.0 - ndv, 3.0);
    float dayF = smoothstep(-0.14, 0.16, ndl);
    float diff = max(ndl, 0.0);

    vec3 baseCol = uHasTex > 0.5
      ? texture2D(uAlbedo, vUv).rgb
      : mix(vec3(0.05, 0.25, 0.56), vec3(0.18, 0.54, 0.34), smoothstep(0.35, 0.65, sin(vUv.x * 18.0) * cos(vUv.y * 12.0) * 0.5 + 0.5));
    vec3 nightCity = uHasTex > 0.5 ? texture2D(uNightLights, vUv).rgb : vec3(0.0);

    // Amber twilight terminator scatter along N · L ≈ 0
    float twilight = exp(-pow((ndl + 0.02) * 5.8, 2.0));
    vec3 twiCol = vec3(0.98, 0.52, 0.18) * twilight * 0.26 * (0.65 + 0.35 * fres);

    vec3 nightCol = baseCol * mix(0.08, 0.04, uIsDark) + nightCity * smoothstep(0.0, -0.22, ndl) * 0.55;
    vec3 dayCol = baseCol * (0.14 + 1.05 * diff);
    vec3 col = mix(nightCol, dayCol, dayF) + twiCol;

    // Rayleigh blue Fresnel limb glow
    vec3 rayleigh = mix(vec3(0.14, 0.48, 0.90), vec3(0.35, 0.78, 1.0), dayF);
    col += rayleigh * fres * (0.28 + 0.48 * dayF) * mix(0.70, 1.0, uIsDark);

    gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
  }
`;

let sceneState = null;
let earthTexStage = 0; // 0=none, 1=256x128, 2=1024x512
let earthTexLoading = false;
let redrawCb = null;
let hooksBound = false;

export function setOrbit3DRedrawCallback(cb) {
  redrawCb = typeof cb === 'function' ? cb : null;
  setAstroHiResCallback(redrawCb);
}

function ensureHooks() {
  if (hooksBound || typeof document === 'undefined') return;
  hooksBound = true;
  onWebGLContextChange((ev) => {
    if (ev === 'lost') {
      disposeOrbit3D();
    } else if (ev === 'restored') {
      disposeOrbit3D();
      redrawCb?.();
    }
  });
  registerDprSettleCallback(() => redrawCb?.());
}

function makeEarthTexturePair(baked) {
  const albedoTex = new THREE.CanvasTexture(baked.albedoCanvas);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  albedoTex.needsUpdate = true;
  const nightTex = new THREE.CanvasTexture(baked.nightLightsCanvas);
  nightTex.colorSpace = THREE.SRGBColorSpace;
  nightTex.needsUpdate = true;
  return { albedoTex, nightTex };
}

function ensureEarthTexturesAsync() {
  if (earthTexLoading || earthTexStage >= 2 || typeof document === 'undefined') return;
  earthTexLoading = true;
  loadWorldGeoData()
    .then(() => {
      // Stage 1: instant 256x128 bake
      if (sceneState && earthTexStage < 1) {
        const fast = bakePhysicalEarthTextures(256, 128);
        if (fast && sceneState) {
          const pair = makeEarthTexturePair(fast);
          sceneState.earthMat.uniforms.uAlbedo.value = pair.albedoTex;
          sceneState.earthMat.uniforms.uNightLights.value = pair.nightTex;
          sceneState.earthMat.uniforms.uHasTex.value = 1.0;
          sceneState.earthTextures = pair;
          earthTexStage = 1;
          redrawCb?.();
        }
      }
      // Stage 2: IndexedDB-cached non-blocking 1024x512 upgrade
      return bakePhysicalEarthTexturesAsync(1024, 512, { sliceBudgetMs: 10, useCache: true });
    })
    .then((hi) => {
      if (hi && sceneState) {
        const old = sceneState.earthTextures;
        const pair = makeEarthTexturePair(hi);
        sceneState.earthMat.uniforms.uAlbedo.value = pair.albedoTex;
        sceneState.earthMat.uniforms.uNightLights.value = pair.nightTex;
        sceneState.earthMat.uniforms.uHasTex.value = 1.0;
        sceneState.earthTextures = pair;
        old?.albedoTex?.dispose?.();
        old?.nightTex?.dispose?.();
        earthTexStage = 2;
        redrawCb?.();
      }
    })
    .catch(() => { /* graceful procedural fallback */ })
    .finally(() => { earthTexLoading = false; });
}

function createSlimArrow(colorHex) {
  const grp = new THREE.Group();
  const shaftGeo = new THREE.CylinderGeometry(SLIM_VECTOR_SPEC.shaftRadius, SLIM_VECTOR_SPEC.shaftRadius, 1, 10);
  shaftGeo.translate(0, 0.5, 0);
  const headGeo = new THREE.ConeGeometry(SLIM_VECTOR_SPEC.headRadius, SLIM_VECTOR_SPEC.headLength, 12);
  headGeo.translate(0, SLIM_VECTOR_SPEC.headLength * 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.42, metalness: 0.18 });
  const shaft = new THREE.Mesh(shaftGeo, mat);
  const head = new THREE.Mesh(headGeo, mat);
  grp.add(shaft, head);
  grp.userData = { shaft, head, mat };
  return grp;
}

function setSlimArrow(grp, origin, dir, length, colorHex) {
  if (!grp || length < 0.08) {
    if (grp) grp.visible = false;
    return;
  }
  grp.visible = true;
  const d = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize();
  grp.position.set(origin[0], origin[1], origin[2]);
  grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  const shaftLen = Math.max(0.02, length - SLIM_VECTOR_SPEC.headLength);
  grp.userData.shaft.scale.set(1, shaftLen, 1);
  grp.userData.head.position.set(0, shaftLen, 0);
  grp.userData.mat.color.setHex(colorHex);
}

function buildScene() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 16 / 10, 0.1, 120);
  const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
  keyLight.position.set(4, 6, 5);
  const ambLight = new THREE.AmbientLight(0xcbd5e1, 0.55);
  scene.add(keyLight, ambLight);

  // Sun sphere + soft glow halo
  const sunGeo = new THREE.SphereGeometry(0.42, 32, 24);
  const sunMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const sunMesh = new THREE.Mesh(sunGeo, sunMat);
  scene.add(sunMesh);

  // Earth sphere with custom Rayleigh Fresnel + Twilight GLSL shader
  const earthGeo = new THREE.SphereGeometry(0.32, 36, 26);
  const earthMat = new THREE.ShaderMaterial({
    vertexShader: EARTH_VERT,
    fragmentShader: EARTH_FRAG,
    uniforms: {
      uAlbedo: { value: null },
      uNightLights: { value: null },
      uSunDir: { value: new THREE.Vector3(-1, 0, 0) },
      uHasTex: { value: 0.0 },
      uIsDark: { value: 1.0 }
    }
  });
  const earthMesh = new THREE.Mesh(earthGeo, earthMat);
  scene.add(earthMesh);

  // Translucent Rayleigh outer atmosphere rim (depthWrite: false, switches NormalBlending in Light Mode)
  const atmoGeo = new THREE.SphereGeometry(0.355, 32, 20);
  const atmoMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide
  });
  const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
  scene.add(atmoMesh);

  // Target planet sphere
  const planetGeo = new THREE.SphereGeometry(0.22, 28, 20);
  const planetMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.62, metalness: 0.08 });
  const planetMesh = new THREE.Mesh(planetGeo, planetMat);
  scene.add(planetMesh);

  // Orbit rings
  const makeRingLine = (colorHex, opacity = 0.45) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(129 * 3), 3));
    const m = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity, depthWrite: false });
    const l = new THREE.Line(g, m);
    scene.add(l);
    return l;
  };
  const orbitLineA = makeRingLine(0x94a3b8, 0.45);
  const orbitLineB = makeRingLine(0x7dd3fc, 0.72);
  const transferLine = makeRingLine(0xfde047, 0.85);
  const sightLine = makeRingLine(0x38bdf8, 0.75);

  // Translucent Solar System Habitable Zone annulus (depthWrite: false)
  const hzGeo = new THREE.RingGeometry(0.95, 1.67, 72);
  hzGeo.rotateX(-Math.PI * 0.5);
  const hzMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.20,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const hzMesh = new THREE.Mesh(hzGeo, hzMat);
  scene.add(hzMesh);

  // Translucent Axial Precession Cone (depthWrite: false)
  const coneGeo = new THREE.ConeGeometry(0.75, 1.8, 40, 1, true);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const coneMesh = new THREE.Mesh(coneGeo, coneMat);
  coneMesh.visible = false;
  scene.add(coneMesh);

  // Observer latitude ring (two half-arcs: gold day & cobalt night)
  const latRingGroup = new THREE.Group();
  const latDayGeo = new THREE.BufferGeometry();
  latDayGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(33 * 3), 3));
  const latDayLine = new THREE.Line(latDayGeo, new THREE.LineBasicMaterial({ color: 0xfbbf24 }));
  const latNightGeo = new THREE.BufferGeometry();
  latNightGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(33 * 3), 3));
  const latNightLine = new THREE.Line(latNightGeo, new THREE.LineBasicMaterial({ color: 0x2563eb }));
  latRingGroup.add(latDayLine, latNightLine);
  scene.add(latRingGroup);

  // Equal-area wedge group (Mode 4A)
  const sectorGroup = new THREE.Group();
  scene.add(sectorGroup);

  // Slim arrows
  const axisArrow = createSlimArrow(0xf8fafc);
  const velArrow = createSlimArrow(0x34d399);
  const gravArrow = createSlimArrow(0xfb7185);
  scene.add(axisArrow, velArrow, gravArrow);

  // Subtle spacecraft marker for Hohmann 4B
  const scMesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.09, 0),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xb45309, emissiveIntensity: 0.35, roughness: 0.35 })
  );
  scMesh.visible = false;
  scene.add(scMesh);

  return {
    scene, camera, keyLight, ambLight,
    sunMesh, earthMesh, earthMat, atmoMesh, atmoMat,
    planetMesh, planetMat, scMesh,
    orbitLineA, orbitLineB, transferLine, sightLine,
    hzMesh, hzMat, coneMesh, coneMat,
    latRingGroup, latDayLine, latNightLine,
    sectorGroup, axisArrow, velArrow, gravArrow,
    earthTextures: null
  };
}

function setCircleRing(line, radius, y = 0) {
  const pos = line.geometry.attributes.position;
  for (let i = 0; i <= 128; i += 1) {
    const a = (i / 128) * Math.PI * 2;
    pos.setXYZ(i, radius * Math.cos(a), y, -radius * Math.sin(a));
  }
  pos.needsUpdate = true;
  line.geometry.setDrawRange(0, 129);
  line.visible = true;
}

function setEllipsePoints(line, pts3) {
  const pos = line.geometry.attributes.position;
  const n = Math.min(129, pts3.length);
  for (let i = 0; i < n; i += 1) {
    pos.setXYZ(i, pts3[i][0], pts3[i][1], pts3[i][2]);
  }
  pos.needsUpdate = true;
  line.geometry.setDrawRange(0, n);
  line.visible = n >= 2;
}

function updateLatRing(s, latDeg, dayHours, sunOnRight) {
  const latR = latDeg * DEG2RAD;
  const y = Math.sin(latR) * 0.332;
  const rad = Math.cos(latR) * 0.332;
  const dayPos = s.latDayLine.geometry.attributes.position;
  const nightPos = s.latNightLine.geometry.attributes.position;
  const dayAng = (dayHours / 24) * Math.PI * 2;
  const startDay = sunOnRight ? -dayAng * 0.5 : Math.PI - dayAng * 0.5;
  for (let i = 0; i <= 32; i += 1) {
    const aD = startDay + (i / 32) * dayAng;
    dayPos.setXYZ(i, rad * Math.cos(aD), y, rad * Math.sin(aD));
    const aN = startDay + dayAng + (i / 32) * (Math.PI * 2 - dayAng);
    nightPos.setXYZ(i, rad * Math.cos(aN), y, rad * Math.sin(aN));
  }
  dayPos.needsUpdate = true;
  nightPos.needsUpdate = true;
}

function rebuildSectors(group, eq, scale, isDark) {
  while (group.children.length > 0) {
    const child = group.children.pop();
    child.geometry?.dispose?.();
    child.material?.dispose?.();
  }
  const cols = isDark ? [0x7dd3fc, 0xfbbf24, 0x34d399] : [0x0369a1, 0xd97706, 0x047857];
  eq.sectors.forEach((sec, idx) => {
    const shape = new THREE.Shape();
    sec.pts.forEach((pt, j) => {
      const px = pt.x * scale;
      const py = pt.y * scale;
      if (j === 0) shape.moveTo(px, py);
      else shape.lineTo(px, py);
    });
    shape.closePath();
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI * 0.5);
    const m = new THREE.MeshBasicMaterial({
      color: cols[idx % cols.length],
      transparent: true,
      opacity: isDark ? 0.25 : 0.20,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    group.add(new THREE.Mesh(g, m));
  });
}

function label3D(ctx, text, pt3, cam, w, h, isDark, color = null, tier = 'primary') {
  const proj = projectWorldPt(pt3[0], pt3[1], pt3[2], cam, { x: 0, y: 0, w, h });
  if (!proj || !proj.visible) return;
  const bounds = { minX: 14, maxX: w - 14, minY: 64, maxY: h - 72 };
  const labelColors = getCleanLabelColors(isDark);
  const res = drawCleanLabel(ctx, text, proj.sx, proj.sy, bounds, {
    isDark, palette: labelColors, fontSize: 10.5, tier, color: color || labelColors.primary, family: FONT_FAMILY
  });
  if (res && typeof res.w === 'number') {
    recordPmOverlayRect({ kind: 'label', text, x: proj.sx - res.w * 0.5, y: proj.sy - res.h * 0.5, w: res.w, h: res.h, priority: tier === 'primary' ? 1 : 2 });
  }
}

export function renderOrbit3D(ctx, w, h, state, camCtrl, isDark = true) {
  if (!ctx || w < 100 || h < 80) return { ok: false, fellBack: false };
  ensureHooks();
  const renderer = getSharedWebGLRenderer();
  if (!renderer) return { ok: false, fellBack: true };

  if (!sceneState) sceneState = buildScene();
  ensureEarthTexturesAsync();

  const s = sceneState;
  resetPmOverlayRects();
  drawBackdrop(ctx, w, h, isDark);

  const yaw = (camCtrl?.yawDeg ?? 28) * DEG2RAD;
  const pitch = Math.max(8, Math.min(82, camCtrl?.pitchDeg ?? 30)) * DEG2RAD;
  const aspectFactor = (w / h) < 0.85 ? 1.55 : (state.viewMode === 'compare' ? 1.48 : 1.0);
  const dist = ((camCtrl?.zoom ? 6.8 / Math.max(0.5, Math.min(2.2, camCtrl.zoom)) : 6.8) * aspectFactor);
  s.camera.aspect = w / h;
  s.camera.position.set(
    dist * Math.cos(pitch) * Math.sin(yaw),
    dist * Math.sin(pitch),
    dist * Math.cos(pitch) * Math.cos(yaw)
  );
  s.camera.lookAt(0, 0, 0);
  s.camera.updateProjectionMatrix();

  // Light-mode vs Dark-mode atmospheric blending (NormalBlending in Light Mode!)
  s.earthMat.uniforms.uIsDark.value = isDark ? 1.0 : 0.0;
  s.atmoMat.blending = isDark ? THREE.AdditiveBlending : THREE.NormalBlending;
  s.atmoMat.color.setHex(isDark ? 0x38bdf8 : 0x0284c7);
  s.atmoMat.opacity = isDark ? 0.22 : 0.14;
  s.atmoMat.needsUpdate = true;

  // Reset visibility flags
  s.sunMesh.visible = true;
  s.earthMesh.visible = true;
  s.atmoMesh.visible = true;
  s.planetMesh.visible = false;
  s.scMesh.visible = false;
  s.orbitLineA.visible = false;
  s.orbitLineB.visible = false;
  s.transferLine.visible = false;
  s.sightLine.visible = false;
  s.hzMesh.visible = false;
  s.coneMesh.visible = false;
  s.latRingGroup.visible = false;
  s.sectorGroup.visible = false;
  s.axisArrow.visible = false;
  s.velArrow.visible = false;
  s.gravArrow.visible = false;

  const activeMode = state.activeMode || 'mode1';
  const sub = activeMode === 'mode1' ? state.mode1SubView
    : activeMode === 'mode2' ? state.mode2SubView
    : activeMode === 'mode3' ? state.mode3SubView
    : state.mode4SubView;
  const showLabels = state.layers?.showLabels !== false;
  const showVectors = state.layers?.showVectors !== false;
  const showHz = state.showHzBand !== false && state.layers?.showHzBand !== false;
  const labelsQueue = [];

  if (sub === '1A') {
    const axial = solveAxialSeasons({ dayOfYear: state.dayOfYear, latDeg: state.latDeg, tiltDeg: state.tiltDeg });
    const orbitR = 2.45;
    const ang = (axial.solarLonDeg + 90) * DEG2RAD;
    const ex = orbitR * Math.cos(ang);
    const ez = orbitR * Math.sin(ang);

    setCircleRing(s.orbitLineA, orbitR);
    s.earthMesh.position.set(ex, 0, ez);
    s.atmoMesh.position.set(ex, 0, ez);
    const tiltRad = axial.tiltDeg * DEG2RAD;
    s.earthMesh.rotation.set(0, 0, -tiltRad);
    s.earthMat.uniforms.uSunDir.value.set(-ex, 0, -ez).normalize();

    s.latRingGroup.position.set(ex, 0, ez);
    s.latRingGroup.rotation.set(0, 0, -tiltRad);
    s.latRingGroup.visible = true;
    updateLatRing(s, axial.latDeg, axial.dayHours, ex < 0);

    const nx = Math.sin(tiltRad);
    const ny = Math.cos(tiltRad);
    setSlimArrow(s.axisArrow, [ex - nx * 0.45, -ny * 0.45, ez], [nx, ny, 0], 1.15, isDark ? 0xf8fafc : 0x0f172a);
    labelsQueue.push(['ดวงอาทิตย์', [0, 0.65, 0], isDark ? '#fde047' : '#b45309', 'secondary']);
    labelsQueue.push([`โลก (${axial.dateTh})`, [ex, -0.58, ez], isDark ? '#7dd3fc' : '#075985', 'primary']);
  } else if (sub === '1B') {
    if (state.mode1bKind === 'precession') {
      const prec = solveAxialPrecession({ yearsOffset: state.precessionYears, tiltDeg: state.tiltDeg });
      s.sunMesh.visible = false;
      s.earthMesh.position.set(0, -0.4, 0);
      s.atmoMesh.position.set(0, -0.4, 0);
      s.earthMesh.scale.setScalar(2.4);
      s.atmoMesh.scale.setScalar(2.4);
      s.earthMat.uniforms.uSunDir.value.set(1, 0.3, 0.8).normalize();

      const cRad = Math.min(40, prec.coneRadiusDeg) * DEG2RAD;
      const aNow = prec.precessionAngleDeg * DEG2RAD;
      const ax = Math.sin(cRad) * Math.cos(aNow);
      const ay = Math.cos(cRad);
      const az = Math.sin(cRad) * Math.sin(aNow);
      setSlimArrow(s.axisArrow, [0, -0.4, 0], [ax, ay, az], 2.1, isDark ? 0xfde047 : 0xb45309);

      s.coneMesh.visible = true;
      s.coneMesh.position.set(0, 0.5, 0);
      s.coneMesh.rotation.set(Math.PI, 0, 0);
      s.coneMesh.scale.set(Math.tan(cRad) * 2.2, 1.0, Math.tan(cRad) * 2.2);

      for (const ps of POLE_STARS) {
        if (!['polaris', 'vega', 'thuban'].includes(ps.id)) continue;
        const a = ps.cycleDeg * DEG2RAD;
        labelsQueue.push([ps.nameEn, [Math.sin(cRad) * 2.0 * Math.cos(a), 1.65, Math.sin(cRad) * 2.0 * Math.sin(a)], ps.id === prec.nearestPoleStar.id ? (isDark ? '#fde047' : '#92400e') : null, 'secondary']);
      }
      labelsQueue.push([`ค.ศ. ${prec.calendarYear}`, [0, -1.45, 0], isDark ? '#7dd3fc' : '#075985', 'primary']);
    } else {
      s.earthMesh.scale.setScalar(1.8);
      s.atmoMesh.scale.setScalar(1.8);
      s.sunMesh.position.set(-2.3, 0, 0);
      s.earthMesh.position.set(1.2, 0, 0);
      s.atmoMesh.position.set(1.2, 0, 0);
      s.earthMat.uniforms.uSunDir.value.set(-1, 0, 0);
      setSlimArrow(s.axisArrow, [1.2, 0, 0], [-1, 0, 0], 1.1, isDark ? 0xfde047 : 0xb45309);
      labelsQueue.push(['ดวงอาทิตย์', [-2.3, 0.65, 0], isDark ? '#fde047' : '#b45309', 'secondary']);
      labelsQueue.push(['+3 นาที 56 วิ', [1.2, 0.85, 0], isDark ? '#7dd3fc' : '#075985', 'primary']);
    }
  } else if (sub === '2A' || sub === '2B') {
    const cfg = solvePlanetaryConfiguration({
      planetId: state.configPlanetId,
      earthLonDeg: state.configEarthLonDeg,
      phaseOffsetDeg: state.configPhaseOffsetDeg
    });
    const maxAu = cfg.planet.type === 'superior' ? Math.max(2.0, cfg.planet.aAu * 1.15) : 1.18;
    const sc = 2.45 / maxAu;
    s.earthMesh.scale.setScalar(0.82);
    s.atmoMesh.scale.setScalar(0.82);
    s.sunMesh.position.set(0, 0, 0);

    setCircleRing(s.orbitLineA, sc * 1.0);
    setCircleRing(s.orbitLineB, sc * cfg.planet.aAu);
    if (showHz) {
      s.hzMesh.visible = true;
      s.hzMesh.scale.setScalar(sc);
      s.hzMesh.position.set(0, -0.02, 0);
    }
    const ex = cfg.earthPos.x * sc; const ez = -cfg.earthPos.y * sc;
    const px = cfg.planetPos.x * sc; const pz = -cfg.planetPos.y * sc;
    s.earthMesh.position.set(ex, 0, ez);
    s.atmoMesh.position.set(ex, 0, ez);
    s.earthMat.uniforms.uSunDir.value.set(-ex, 0, -ez).normalize();

    s.planetMesh.visible = true;
    s.planetMesh.position.set(px, 0, pz);
    s.planetMat.color.set(isDark ? cfg.planet.colorDark : cfg.planet.colorLight);

    if (showVectors) {
      setEllipsePoints(s.sightLine, [[ex, 0.02, ez], [px, 0.02, pz]]);
    }
    labelsQueue.push(['โลก', [ex, 0.42, ez], isDark ? '#7dd3fc' : '#075985', 'primary']);
    labelsQueue.push([cfg.planet.nameTh, [px, 0.42, pz], isDark ? cfg.planet.colorDark : cfg.planet.colorLight, 'primary']);
  } else if (sub === '3A' || sub === '3B') {
    const syn = solveSynodicAtDay({ planetId: state.synodicPlanetId, day: state.synodicDay });
    const sc = 2.25 / Math.max(1.8, syn.planet.aAu * 1.15);
    s.earthMesh.scale.setScalar(0.82);
    s.atmoMesh.scale.setScalar(0.82);
    setCircleRing(s.orbitLineA, sc * 1.0);
    setCircleRing(s.orbitLineB, sc * syn.planet.aAu);
    const ex = syn.earthPos.x * sc; const ez = -syn.earthPos.y * sc;
    const px = syn.planetPos.x * sc; const pz = -syn.planetPos.y * sc;
    s.earthMesh.position.set(ex, 0, ez);
    s.atmoMesh.position.set(ex, 0, ez);
    s.earthMat.uniforms.uSunDir.value.set(-ex, 0, -ez).normalize();
    s.planetMesh.visible = true;
    s.planetMesh.position.set(px, 0, pz);
    s.planetMat.color.set(isDark ? syn.planet.colorDark : syn.planet.colorLight);
    if (showVectors) setEllipsePoints(s.sightLine, [[ex, 0.02, ez], [px, 0.02, pz]]);
    labelsQueue.push(['โลก', [ex, 0.4, ez], isDark ? '#7dd3fc' : '#075985', 'primary']);
    labelsQueue.push([syn.planet.nameTh, [px, 0.4, pz], isDark ? syn.planet.colorDark : syn.planet.colorLight, 'primary']);
  } else if (sub === '4A') {
    const o = solveOrbitState({ aAu: state.orbitAAu, e: state.orbitEcc, meanAnomalyDeg: state.orbitMeanDeg });
    const sc = 2.45 / Math.max(o.QAu * 1.12, showHz ? SOLAR_HZ_BOUNDS.outerAu * 1.05 : 1.5);
    s.earthMesh.visible = false;
    s.atmoMesh.visible = false;
    const ePts = [];
    for (let i = 0; i <= 128; i += 1) {
      const th = (i / 128) * Math.PI * 2;
      const r = (o.aAu * (1 - o.e * o.e)) / (1 + o.e * Math.cos(th));
      ePts.push([r * Math.cos(th) * sc, 0, -r * Math.sin(th) * sc]);
    }
    setEllipsePoints(s.orbitLineB, ePts);
    if (showHz) {
      s.hzMesh.visible = true;
      s.hzMesh.scale.setScalar(sc);
    }
    const eq = computeEqualAreaSectors({ aAu: state.orbitAAu, e: state.orbitEcc, sectorCount: 3, deltaFrac: 1 / 12 });
    rebuildSectors(s.sectorGroup, eq, sc, isDark);
    s.sectorGroup.visible = true;

    const px = o.xAu * sc; const pz = -o.yAu * sc;
    s.planetMesh.visible = true;
    s.planetMesh.position.set(px, 0, pz);
    s.planetMat.color.setHex(isDark ? 0x7dd3fc : 0x0369a1);
    if (showVectors) {
      setSlimArrow(s.velArrow, [px, 0.04, pz], [o.velDir.x, 0, -o.velDir.y], Math.min(1.5, Math.max(0.45, o.speedKms * 0.028)), isDark ? 0x34d399 : 0x047857);
      setSlimArrow(s.gravArrow, [px, 0.04, pz], [o.gravDir.x, 0, -o.gravDir.y], 0.72, isDark ? 0xfb7185 : 0xbe123c);
    }
    labelsQueue.push([`v = ${o.speedKms.toFixed(1)} km/s`, [px, 0.52, pz], isDark ? '#6ee7b7' : '#065f46', 'primary']);
  } else {
    // 4B Hohmann Transfer
    const hoh = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: state.hohmannTargetId, progress: state.hohmannProgress });
    const sc = 2.45 / Math.max(hoh.r1Au, hoh.r2Au);
    s.earthMesh.scale.setScalar(0.75);
    s.atmoMesh.scale.setScalar(0.75);
    setCircleRing(s.orbitLineA, hoh.r1Au * sc);
    setCircleRing(s.orbitLineB, hoh.r2Au * sc);
    const tPts = [];
    for (let i = 0; i <= 60; i += 1) {
      const th = solveHohmannTransfer({ fromPlanetId: 'earth', toPlanetId: state.hohmannTargetId, progress: i / 60 });
      tPts.push([th.scPos.x * sc, 0.03, -th.scPos.y * sc]);
    }
    setEllipsePoints(s.transferLine, tPts);
    s.earthMesh.position.set(hoh.fromPos.x * sc, 0, -hoh.fromPos.y * sc);
    s.atmoMesh.position.copy(s.earthMesh.position);
    s.planetMesh.visible = true;
    s.planetMesh.position.set(hoh.toPos.x * sc, 0, -hoh.toPos.y * sc);
    s.planetMat.color.set(isDark ? hoh.to.colorDark : hoh.to.colorLight);
    s.scMesh.visible = true;
    s.scMesh.position.set(hoh.scPos.x * sc, 0.06, -hoh.scPos.y * sc);
    labelsQueue.push(['โลก', [hoh.fromPos.x * sc, 0.36, -hoh.fromPos.y * sc], isDark ? '#7dd3fc' : '#075985', 'primary']);
    labelsQueue.push([hoh.to.nameTh, [hoh.toPos.x * sc, 0.36, -hoh.toPos.y * sc], isDark ? hoh.to.colorDark : hoh.to.colorLight, 'primary']);
  }

  // Restore earth/atmo scale back to 1 outside 1B/2/3/4B
  if (sub === '1A') {
    s.earthMesh.scale.setScalar(1.0);
    s.atmoMesh.scale.setScalar(1.0);
    s.sunMesh.position.set(0, 0, 0);
  }

  // Render via Aurora Engine v3.6 withSceneEnvironment (restores scene.environment & ACES in try/finally)
  setSharedRendererSize(w, h);
  withSceneEnvironment(s.scene, renderer, () => {
    renderer.clear();
    renderer.render(s.scene, s.camera);
  }, {
    isDark,
    preset: 'studio',
    toneMapping: DIORAMA_TONE_MAPPING,
    toneExposure: DIORAMA_TONE_EXPOSURE
  });

  ctx.drawImage(renderer.domElement, 0, 0, w, h);

  // Project clean halo labels
  if (showLabels) {
    for (const [text, pt3, color, tier] of labelsQueue) {
      label3D(ctx, text, pt3, s.camera, w, h, isDark, color, tier);
    }
  }

  // Shared 2D opaque HUD insets (strict 3D = 2D parity)
  const isNarrow = w < 640;
  if (sub === '1A') {
    if (w >= 760) {
      const axial = solveAxialSeasons({ dayOfYear: state.dayOfYear, latDeg: state.latDeg, tiltDeg: state.tiltDeg });
      const barW = Math.min(w - 60, 360);
      drawDayNightSplitBar(ctx, { x: (w - barW) * 0.5, y: 68, w: barW, h: 46 }, axial, isDark);
    }
  } else if ((sub === '2A' || sub === '2B') && !isNarrow) {
    const cfg = solvePlanetaryConfiguration({
      planetId: state.configPlanetId,
      earthLonDeg: state.configEarthLonDeg,
      phaseOffsetDeg: state.configPhaseOffsetDeg
    });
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
  } else if (sub === '3B' && !isNarrow) {
    const track = computeRetrogradeTrack({ planetId: state.synodicPlanetId, currentDay: state.synodicDay, incScale: 2.2 });
    const bandW = Math.min(390, w * 0.36);
    drawEclipticZodiacBand(ctx, { x: w - bandW - 18, y: 74, w: bandW, h: 176 }, {
      isDark,
      trackPts: track.points,
      currentIndex: track.currentIndex,
      stationaryIndices: track.stationaryIndices,
      planetColor: isDark ? track.planet.colorDark : track.planet.colorLight,
      planetNameTh: track.planet.nameTh,
      onLabelRect: recordPmOverlayRect
    });
  }

  return { ok: true, fellBack: false };
}

export function disposeOrbit3D() {
  if (!sceneState) return;
  const s = sceneState;
  try { s.earthTextures?.albedoTex?.dispose?.(); } catch { /* ignore */ }
  try { s.earthTextures?.nightTex?.dispose?.(); } catch { /* ignore */ }
  s.scene.traverse((obj) => {
    if (obj.geometry) { try { obj.geometry.dispose(); } catch { /* ignore */ } }
    if (obj.material) { try { obj.material.dispose(); } catch { /* ignore */ } }
  });
  sceneState = null;
  earthTexStage = 0;
}

/**
 * Planetary Motion Lab — Aurora Real-World Engine v3.6 WebGL2 3D Renderer (v2)
 * Upgrades in v2:
 *  - Animated GLSL convective solar photosphere shader + limb darkening + soft corona glow
 *  - True CCW Mode 1A orbit + 4 cardinal parallel-axis reference markers (20 มี.ค./21 มิ.ย./23 ก.ย./21 ธ.ค.)
 *  - Mode 4B elevated pitch, 3D spacecraft probe (gold bus + solar panels), Δv₁/Δv₂ burn rings & lead angle α
 *  - Mode 4A labelCollisionGuard outward offset + avoidCircles
 *  - Desktop right-side HUD camera shift (never hides orbits behind Horizon Dome / Zodiac / Mini-Chart)
 *  - Exported projectBodyHitTargets() for direct 3D orbit dragging
 *  - Reports canvas-drawn HUD insets via kind:'hud' for Gate 22 overlap verification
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
} from '../../share/realworld/diorama-core.js?v=13';
import {
  loadWorldGeoData,
  bakePhysicalEarthTextures,
  bakePhysicalEarthTexturesAsync
} from '../../share/realworld/cartography-engine.js?v=13';
import { setAstroHiResCallback } from '../../share/realworld/astro-bodies-3d.js?v=13';
import {
  solveAxialSeasons,
  solveAxialPrecession,
  solveSolarSiderealAlignment,
  computePrecessionConeGeometry,
  POLE_STARS,
  SEASON_MARKS,
  DEG2RAD
} from '../core/physics-axial-time.js?v=16';
import {
  SOLAR_HZ_BOUNDS,
  solvePlanetaryConfiguration,
  computeSolarTrueScaleGeometry,
  computeSchematicBodyRadii
} from '../core/physics-configurations.js?v=16';
import {
  computeRetrogradeTrack,
  solveSynodicAtDay
} from '../core/physics-synodic-retrograde.js?v=16';
import {
  solveOrbitState,
  computeEqualAreaSectors,
  solveHohmannTransfer
} from '../core/physics-kepler.js?v=16';
import {
  drawCleanLabel,
  getCleanLabelColors,
  labelCollisionGuard,
  measureCleanLabel
} from '../../share/canvas-labels.js?v=13';
import { drawHorizonSkyMiniDome, drawEclipticZodiacBand } from '../../share/ecliptic-sky-mini.js?v=13';
import {
  drawBackdrop,
  drawTelescopicPhaseInset,
  filterLabelsOutsideRects,
  resetPmOverlayRects,
  recordPmOverlayRect
} from './diagram-2d.js?v=16';
import {
  createEarthDayNightMaterial,
  createPlanetLitMaterial,
  bindPlanetMaterialBody,
  createSaturnRingMesh,
  disposePlanetAtlas
} from '../../share/realworld/solar-system-atlas.js';
import {
  createOrbitRibbon3D,
  updateOrbitRibbon3D
} from '../../share/realworld/trajectory-ribbons-3d.js';
import {
  createCoronaBillboard,
  updateCoronaTheme
} from '../../share/realworld/luminous-corona-kit.js';

const _vDir = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);

export const SLIM_VECTOR_SPEC = Object.freeze({
  shaftRadius: 0.016,
  headRadius: 0.036,
  headLength: 0.125
});

const FONT_FAMILY = "'Sarabun', 'Kanit', 'Noto Sans Thai', sans-serif";

const SUN_VERT = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vLocal;
  void main() {
    vLocal = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SUN_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIsDark;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vLocal;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i + vec3(0,0,0));
    float n100 = hash31(i + vec3(1,0,0));
    float n010 = hash31(i + vec3(0,1,0));
    float n110 = hash31(i + vec3(1,1,0));
    float n001 = hash31(i + vec3(0,0,1));
    float n101 = hash31(i + vec3(1,0,1));
    float n011 = hash31(i + vec3(0,1,1));
    float n111 = hash31(i + vec3(1,1,1));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }
  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    float mu = clamp(dot(N, V), 0.0, 1.0);
    float n1 = vnoise(vLocal * 7.5 + vec3(uTime * 0.25, -uTime * 0.18, uTime * 0.12));
    float n2 = vnoise(vLocal * 16.5 - vec3(uTime * 0.35, uTime * 0.15, -uTime * 0.2));
    float n3 = vnoise(vLocal * 31.0 + vec3(0.0, uTime * 0.4, 0.0));
    float gran = n1 * 0.50 + n2 * 0.32 + n3 * 0.18;
    // Darker intergranular convection cell seams
    float cell = smoothstep(0.24, 0.78, gran);
    float spot = smoothstep(0.76, 0.90, vnoise(vLocal * 4.2 + vec3(0.8, 0.2, -0.5)));
    float limb = pow(mu, 0.52);
    vec3 seam = vec3(0.84, 0.36, 0.06);
    vec3 mid = vec3(1.0, 0.66, 0.16);
    vec3 core = vec3(1.0, 0.94, 0.66);
    vec3 photosphere = mix(seam, mix(mid, core, cell * 0.72), smoothstep(0.08, 0.95, cell));
    photosphere *= mix(1.0, 0.74, spot * 0.45);
    vec3 edgeCol = vec3(0.76, 0.24, 0.02);
    vec3 col = mix(edgeCol, photosphere, smoothstep(0.0, 0.72, limb));
    col *= mix(0.95, 1.05, uIsDark);
    gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
  }
`;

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

    float twilight = exp(-pow((ndl + 0.02) * 5.8, 2.0));
    vec3 twiCol = vec3(0.98, 0.52, 0.18) * twilight * 0.26 * (0.65 + 0.35 * fres);

    vec3 nightCol = baseCol * mix(0.08, 0.04, uIsDark) + nightCity * smoothstep(0.0, -0.22, ndl) * 0.55;
    vec3 dayCol = baseCol * (0.14 + 1.05 * diff);
    vec3 col = mix(nightCol, dayCol, dayF) + twiCol;

    vec3 rayleigh = mix(vec3(0.14, 0.48, 0.90), vec3(0.35, 0.78, 1.0), dayF);
    col += rayleigh * fres * (0.28 + 0.48 * dayF) * mix(0.70, 1.0, uIsDark);

    gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
  }
`;

let sceneState = null;
let earthTexStage = 0;
let earthTexLoading = false;
let redrawCb = null;
let hooksBound = false;
let lastHitTargets = [];

export function projectBodyHitTargets() {
  return lastHitTargets.slice();
}

export function setOrbit3DRedrawCallback(cb) {
  redrawCb = typeof cb === 'function' ? cb : null;
  setAstroHiResCallback(redrawCb);
}

function ensureHooks() {
  if (hooksBound || typeof document === 'undefined') return;
  hooksBound = true;
  onWebGLContextChange((ev) => {
    if (ev === 'lost') disposeOrbit3D();
    else if (ev === 'restored') { disposeOrbit3D(); redrawCb?.(); }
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
  // Engine v4.0: solar-system-atlas.js handles instant fallback + async NASA Blue/Black Marble WebP + IndexedDB cache!
  if (earthTexStage >= 2 || typeof document === 'undefined') return;
  earthTexStage = 2;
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
  _vDir.set(dir[0], dir[1], dir[2]);
  if (_vDir.lengthSq() < 1e-8) { grp.visible = false; return; }
  _vDir.normalize();
  grp.visible = true;
  grp.position.set(origin[0], origin[1], origin[2]);
  grp.quaternion.setFromUnitVectors(_vUp, _vDir);
  const shaftLen = Math.max(0.02, length - SLIM_VECTOR_SPEC.headLength);
  grp.userData.shaft.scale.set(1, shaftLen, 1);
  grp.userData.head.position.set(0, shaftLen, 0);
  grp.userData.mat.color.setHex(colorHex);
}

function createSpacecraftGroup() {
  const g = new THREE.Group();
  // Forward nose points strictly along +X so rotation.y = atan2(velY, velX) aligns with velocity tangent
  const bus = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.08, 0.09),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.65, roughness: 0.28 })
  );
  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.045, 0.09, 12),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xd97706, emissiveIntensity: 0.4, metalness: 0.5, roughness: 0.25 })
  );
  nose.rotation.z = -Math.PI * 0.5;
  nose.position.x = 0.095;
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0c4a6e, emissiveIntensity: 0.35, metalness: 0.5, roughness: 0.25 });
  const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.015, 0.20), panelMat);
  leftP.position.z = -0.15;
  const rightP = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.015, 0.20), panelMat);
  rightP.position.z = 0.15;
  const dish = new THREE.Mesh(
    new THREE.ConeGeometry(0.045, 0.035, 12),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.2 })
  );
  dish.position.y = 0.06;
  dish.rotation.x = Math.PI;
  g.add(bus, nose, leftP, rightP, dish);
  return g;
}

function buildScene() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 16 / 10, 0.1, 120);
  const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
  keyLight.position.set(4, 6, 5);
  const ambLight = new THREE.AmbientLight(0xcbd5e1, 0.55);
  scene.add(keyLight, ambLight);

  // Rich GLSL convective solar photosphere
  const sunGeo = new THREE.SphereGeometry(0.42, 36, 26);
  const sunMat = new THREE.ShaderMaterial({
    vertexShader: SUN_VERT,
    fragmentShader: SUN_FRAG,
    uniforms: { uTime: { value: 0 }, uIsDark: { value: 1.0 } }
  });
  const sunMesh = new THREE.Mesh(sunGeo, sunMat);
  scene.add(sunMesh);

  // Soft radial Fresnel outer corona halo (smoothly fades to alpha=0 at rim, zero hard edge)
  const coronaGeo = new THREE.SphereGeometry(0.64, 28, 18);
  const coronaMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    uniforms: { uIsDark: { value: 1.0 } },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPosW = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIsDark;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vec3 N = normalize(-vNormalW);
        vec3 V = normalize(cameraPosition - vPosW);
        float d = clamp(dot(N, V), 0.0, 1.0);
        float glow = pow(d, 2.8) * 0.52 * mix(0.35, 1.0, uIsDark);
        gl_FragColor = vec4(1.0, 0.68, 0.18, glow);
      }
    `
  });
  const coronaMesh = createCoronaBillboard(THREE, {
    color: 0xfef08a, outerColor: 0xf97316, scale: 2.15, opacity: 0.90, warm: true
  });
  scene.add(coronaMesh);

  // Real NASA Blue Marble + Golden Black Marble city lights (Engine v4.0!)
  const earthGeo = new THREE.SphereGeometry(0.32, 44, 30);
  const earthMat = createEarthDayNightMaterial(THREE, {
    onReady: () => redrawCb?.(),
    sunDir: new THREE.Vector3(-1, 0, 0),
    isDark: true
  });
  const earthMesh = new THREE.Mesh(earthGeo, earthMat);
  // C1 fix: ZYX Euler order locks tilted spin axis strictly to (+sin ε, +cos ε, 0) during spin
  earthMesh.rotation.order = 'ZYX';
  scene.add(earthMesh);

  const atmoGeo = new THREE.SphereGeometry(0.355, 32, 20);
  const atmoMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.07,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide
  });
  const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
  scene.add(atmoMesh);

  // Real NASA planet textures with true solar-terminator GLSL shading (Engine v4.0!)
  const planetGeo = new THREE.SphereGeometry(0.22, 32, 22);
  const planetMat = createPlanetLitMaterial(THREE, 'mars', {
    onReady: () => redrawCb?.(),
    sunDir: new THREE.Vector3(-1, 0, 0),
    isDark: true
  });
  const planetMesh = new THREE.Mesh(planetGeo, planetMat);
  scene.add(planetMesh);

  // Authentic NASA Cassini radial-UV Saturn ring (Cassini Division + Encke Gap!)
  const planetRingMesh = createSaturnRingMesh(THREE, 0.28, 0.52, {
    onReady: () => redrawCb?.(),
    opacity: 0.90
  });
  planetRingMesh.visible = false;
  scene.add(planetRingMesh);

  // Luminous tapered 3D orbit ribbons (Engine v4.0!)
  const ribbonA = createOrbitRibbon3D(THREE, { maxPoints: 130, width: 0.036, color: 0x38bdf8, tailColor: 0x0ea5e9, opacity: 0.72, closed: true, renderOrder: 2 });
  const ribbonB = createOrbitRibbon3D(THREE, { maxPoints: 130, width: 0.042, color: 0x7dd3fc, tailColor: 0x38bdf8, opacity: 0.85, closed: true, renderOrder: 2 });
  const ribbonTransfer = createOrbitRibbon3D(THREE, { maxPoints: 130, width: 0.052, color: 0xfde047, tailColor: 0xf59e0b, opacity: 0.92, closed: true, renderOrder: 3 });
  scene.add(ribbonA, ribbonB, ribbonTransfer);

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

  // Soft radially-feathered Habitable Zone annulus (zero hard plastic carpet edge!)
  const hzGeo = new THREE.RingGeometry(0.95, 1.67, 72);
  hzGeo.rotateX(-Math.PI * 0.5);
  const hzMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(0x10b981) } },
    vertexShader: /* glsl */ `
      varying vec2 vPos;
      void main() {
        vPos = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec2 vPos;
      void main() {
        float r = length(vPos);
        float inner = smoothstep(0.95, 1.32, r);
        float outer = 1.0 - smoothstep(1.30, 1.67, r);
        float a = inner * outer * 0.17;
        gl_FragColor = vec4(uColor, a);
      }
    `
  });
  const hzMesh = new THREE.Mesh(hzGeo, hzMat);
  scene.add(hzMesh);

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

  // Mode 1A 4 cardinal season reference ticks & mini parallel-axis lines
  const seasonTickGroup = new THREE.Group();
  scene.add(seasonTickGroup);

  const latRingGroup = new THREE.Group();
  const latDayGeo = new THREE.BufferGeometry();
  latDayGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(33 * 3), 3));
  const latDayLine = new THREE.Line(latDayGeo, new THREE.LineBasicMaterial({ color: 0xfbbf24 }));
  const latNightGeo = new THREE.BufferGeometry();
  latNightGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(33 * 3), 3));
  const latNightLine = new THREE.Line(latNightGeo, new THREE.LineBasicMaterial({ color: 0x2563eb }));
  latRingGroup.add(latDayLine, latNightLine);
  scene.add(latRingGroup);

  const sectorGroup = new THREE.Group();
  scene.add(sectorGroup);

  const axisArrow = createSlimArrow(0xf8fafc);
  const velArrow = createSlimArrow(0x34d399);
  const gravArrow = createSlimArrow(0xfb7185);
  scene.add(axisArrow, velArrow, gravArrow);

  const scMesh = createSpacecraftGroup();
  scMesh.visible = false;
  scene.add(scMesh);

  // Hohmann Δv₁ & Δv₂ burn rings (depthWrite: false)
  const burnGeo = new THREE.RingGeometry(0.11, 0.16, 28);
  burnGeo.rotateX(-Math.PI * 0.5);
  const depBurnRing = new THREE.Mesh(burnGeo, new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  const arrBurnRing = new THREE.Mesh(burnGeo, new THREE.MeshBasicMaterial({ color: 0xfb7185, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  depBurnRing.visible = false;
  arrBurnRing.visible = false;
  scene.add(depBurnRing, arrBurnRing);

  return {
    scene, camera, keyLight, ambLight,
    sunMesh, sunMat, coronaMesh, coronaMat,
    earthMesh, earthMat, atmoMesh, atmoMat,
    planetMesh, planetMat, planetRingMesh, scMesh, depBurnRing, arrBurnRing,
    orbitLineA, orbitLineB, transferLine, sightLine,
    ribbonA, ribbonB, ribbonTransfer,
    hzMesh, hzMat, coneMesh, coneMat,
    seasonTickGroup, latRingGroup, latDayLine, latNightLine,
    sectorGroup, axisArrow, velArrow, gravArrow,
    earthTextures: null,
    cacheSeasonKey: '',
    cacheSectorKey: '',
    cacheHohmannKey: ''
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
  for (let i = 0; i < n; i += 1) pos.setXYZ(i, pts3[i][0], pts3[i][1], pts3[i][2]);
  pos.needsUpdate = true;
  line.geometry.setDrawRange(0, n);
  line.visible = n >= 2;
}

function rebuildSeasonTicks(group, orbitR, tiltDeg, isDark) {
  while (group.children.length > 0) {
    const c = group.children.pop();
    c.geometry?.dispose?.();
    c.material?.dispose?.();
  }
  const tiltRad = tiltDeg * DEG2RAD;
  const nx = Math.sin(tiltRad) * 0.28;
  const ny = Math.cos(tiltRad) * 0.28;
  const lineMat = new THREE.LineBasicMaterial({ color: isDark ? 0x7dd3fc : 0x075985, transparent: true, opacity: 0.55, depthWrite: false });
  const dotMat = new THREE.MeshBasicMaterial({ color: isDark ? 0x94a3b8 : 0x475569 });
  const dotGeo = new THREE.SphereGeometry(0.055, 10, 8);
  for (const sm of SEASON_MARKS) {
    const th = (sm.lambdaDeg + 90) * DEG2RAD;
    const mx = orbitR * Math.cos(th);
    const mz = -orbitR * Math.sin(th);
    const d = new THREE.Mesh(dotGeo, dotMat);
    d.position.set(mx, 0, mz);
    group.add(d);
    const lGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(mx - nx * 0.65, -ny * 0.65, mz),
      new THREE.Vector3(mx + nx, ny, mz)
    ]);
    group.add(new THREE.Line(lGeo, lineMat));
  }
}

function updateLatRing(s, latDeg, dayHours, sunDirWorld, tiltRad) {
  const latR = latDeg * DEG2RAD;
  const y = Math.sin(latR) * 0.332;
  const rad = Math.cos(latR) * 0.332;
  const dayPos = s.latDayLine.geometry.attributes.position;
  const nightPos = s.latNightLine.geometry.attributes.position;
  // C2 fix: Transform world Sun unit vector into tilted local frame via R_z(+tiltRad)
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);
  const lx = sunDirWorld.x * cosT - sunDirWorld.y * sinT;
  const lz = sunDirWorld.z;
  const sunAz = Math.atan2(lz, lx);
  const dayAng = (dayHours / 24) * Math.PI * 2;
  const startDay = sunAz - dayAng * 0.5;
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
      if (j === 0) shape.moveTo(px, py); else shape.lineTo(px, py);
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

export function renderOrbit3D(ctx, w, h, state, camCtrl, isDark = true) {
  if (!ctx || w < 100 || h < 80) return { ok: false, fellBack: false };
  ensureHooks();
  const renderer = getSharedWebGLRenderer();
  if (!renderer) return { ok: false, fellBack: true };

  if (!sceneState) sceneState = buildScene();
  ensureEarthTexturesAsync();

  const s = sceneState;
  resetPmOverlayRects();
  lastHitTargets = [];
  drawBackdrop(ctx, w, h, isDark);

  const activeMode = state.activeMode || 'mode1';
  const sub = activeMode === 'mode1' ? state.mode1SubView
    : activeMode === 'mode2' ? state.mode2SubView
    : activeMode === 'mode3' ? state.mode3SubView
    : state.mode4SubView;
  const isCompact = w < 760 || h < 540;
  const hasRightHud = !isCompact && (sub === '2A' || sub === '2B' || sub === '3B');
  const isTrueScale = Boolean(state.trueScale) && sub !== '1B';

  const yaw = (camCtrl?.yawDeg ?? 28) * DEG2RAD;
  const rawPitch = camCtrl?.pitchDeg ?? 32;
  const minModePitch = -45;
  const pitch = Math.max(minModePitch, Math.min(82, rawPitch)) * DEG2RAD;
  const baseDist = (sub === '1A' || sub === '2A' || sub === '2B' || sub === '3B') ? 7.9 : 6.9;
  const aspectFactor = (w / h) < 0.85 ? 1.55 : (state.viewMode === 'compare' ? (sub === '4B' ? 1.62 : 1.52) : ((sub === '1A' || sub === '4B') && w < 860 ? 1.24 : 1.0));
  const maxZoomCap = isTrueScale ? 8.0 : 2.1;
  let dist = ((camCtrl?.zoom ? baseDist / Math.max(0.5, Math.min(maxZoomCap, camCtrl.zoom)) : baseDist) * aspectFactor);

  // Subtle camera shift so right-side HUD insets never occlude the orbital center on desktop
  let lookX = hasRightHud ? Math.cos(yaw) * 0.95 : 0;
  let lookZ = hasRightHud ? -Math.sin(yaw) * 0.95 : 0;

  // Item #8: Mode 1A Follow Earth close-up camera mode
  if (sub === '1A' && state.cameraFocus === 'earth') {
    const axFollow = solveAxialSeasons({ dayOfYear: state.dayOfYear, latDeg: state.latDeg, tiltDeg: state.tiltDeg });
    const fAng = axFollow.earthOrbitAngleDeg * DEG2RAD;
    lookX = 2.45 * Math.cos(fAng);
    lookZ = -2.45 * Math.sin(fAng);
    dist = 1.95 / Math.max(0.6, Math.min(2.4, camCtrl?.zoom || 1.0));
  }

  s.camera.aspect = w / h;
  s.camera.position.set(
    lookX + dist * Math.cos(pitch) * Math.sin(yaw),
    dist * Math.sin(pitch),
    lookZ + dist * Math.cos(pitch) * Math.cos(yaw)
  );
  s.camera.lookAt(lookX, 0, lookZ);
  s.camera.updateProjectionMatrix();

  s.sunMat.uniforms.uTime.value = (Number(state.elapsedDays) || 0) * 0.08;
  s.sunMat.uniforms.uIsDark.value = isDark ? 1.0 : 0.0;
  updateCoronaTheme(s.coronaMesh, { isDark });

  s.earthMat.uniforms.uIsDark.value = isDark ? 1.0 : 0.0;
  s.planetMat.uniforms.uIsDark.value = isDark ? 1.0 : 0.0;
  s.atmoMat.blending = isDark ? THREE.AdditiveBlending : THREE.NormalBlending;
  s.atmoMat.color.setHex(isDark ? 0x38bdf8 : 0x0284c7);
  s.atmoMat.opacity = isDark ? 0.07 : 0.05;
  s.atmoMat.needsUpdate = true;

  // Reset visibility & default scales
  s.sunMesh.visible = true;
  s.sunMesh.scale.setScalar(1.0);
  s.coronaMesh.visible = true;
  s.coronaMesh.scale.setScalar(1.0);
  s.earthMesh.visible = true;
  s.earthMesh.quaternion.identity();
  s.atmoMesh.visible = true;
  s.planetMesh.visible = false;
  s.planetMesh.scale.setScalar(1.0);
  s.planetRingMesh.visible = false;
  s.scMesh.visible = false;
  s.depBurnRing.visible = false;
  s.arrBurnRing.visible = false;
  s.orbitLineA.visible = false;
  s.orbitLineB.visible = false;
  s.transferLine.visible = false;
  s.ribbonA.visible = false;
  s.ribbonB.visible = false;
  s.ribbonTransfer.visible = false;
  s.sightLine.visible = false;
  updateCoronaTheme(s.coronaMesh, { isDark, scale: 1.65 });
  s.hzMesh.visible = false;
  s.coneMesh.visible = false;
  s.seasonTickGroup.visible = false;
  s.latRingGroup.visible = false;
  s.sectorGroup.visible = false;
  s.axisArrow.visible = false;
  s.velArrow.visible = false;
  s.gravArrow.visible = false;

  const showLabels = state.layers?.showLabels !== false;
  const showVectors = state.layers?.showVectors !== false;
  const showHz = state.showHzBand !== false && state.layers?.showHzBand !== false;
  const labels3D = [];
  const avoid3D = [];
  const radar3D = [];
  const earthSpinAngle = (Number(state.elapsedDays) || 0) * 1.4;

  const applyBodyScale = (orbitR1Au, planetId = 'earth') => {
    if (!isTrueScale) return null;
    const ts = computeSolarTrueScaleGeometry(orbitR1Au, planetId);
    const sScale = Math.max(0.085, ts.sunR / 0.42);
    s.sunMesh.scale.setScalar(sScale);
    s.coronaMesh.scale.setScalar(sScale * 0.9);
    s.earthMesh.scale.setScalar(Math.max(0.09, ts.earthR / 0.32));
    s.atmoMesh.visible = false;
    s.planetMesh.scale.setScalar(Math.max(0.09, ts.planetR / 0.22));
    return ts;
  };

  const applySchematicScale = (rEarthScene, rPlanetScene) => {
    if (isTrueScale) return null;
    const scR = computeSchematicBodyRadii(rEarthScene, rPlanetScene);
    s.sunMesh.scale.setScalar(scR.sunVisualR / 0.42);
    s.coronaMesh.scale.setScalar(scR.coronaVisualR / 0.64);
    s.earthMesh.scale.setScalar(scR.earthVisualR / 0.32);
    s.atmoMesh.scale.setScalar(scR.earthVisualR / 0.32);
    s.planetMesh.scale.setScalar(scR.planetVisualR / 0.22);
    return scR;
  };

  if (sub === '1A') {
    const axial = solveAxialSeasons({ dayOfYear: state.dayOfYear, latDeg: state.latDeg, tiltDeg: state.tiltDeg });
    const orbitR = 2.45;
    // True CCW viewed from North (+Y)
    const ang = axial.earthOrbitAngleDeg * DEG2RAD;
    const ex = orbitR * Math.cos(ang);
    const ez = -orbitR * Math.sin(ang);

    setCircleRing(s.orbitLineA, orbitR);
    const sKey = `${axial.tiltDeg.toFixed(2)}_${isDark ? 1 : 0}`;
    if (s.cacheSeasonKey !== sKey) {
      rebuildSeasonTicks(s.seasonTickGroup, orbitR, axial.tiltDeg, isDark);
      s.cacheSeasonKey = sKey;
    }
    s.seasonTickGroup.visible = true;

    s.sunMesh.position.set(0, 0, 0);
    s.coronaMesh.position.set(0, 0, 0);
    s.earthMesh.scale.setScalar(1.0);
    s.atmoMesh.scale.setScalar(1.0);
    const ts = applyBodyScale(orbitR, 'earth');
    s.earthMesh.position.set(ex, 0, ez);
    s.atmoMesh.position.set(ex, 0, ez);
    const tiltRad = axial.tiltDeg * DEG2RAD;
    // Item #8: smooth decoupled visual spin (~0.35 rev/s) — zero strobe while uSunDir stays locked to Sun!
    const smoothSpin = Number.isFinite(state.visualSpinRad) ? state.visualSpinRad : earthSpinAngle;
    s.earthMesh.rotation.set(0, smoothSpin, -tiltRad);
    const sunDirW = new THREE.Vector3(-ex, 0, -ez).normalize();
    s.earthMat.uniforms.uSunDir.value.copy(sunDirW);

    if (!ts) {
      s.latRingGroup.position.set(ex, 0, ez);
      s.latRingGroup.rotation.set(0, 0, -tiltRad);
      s.latRingGroup.visible = true;
      updateLatRing(s, axial.latDeg, axial.dayHours, sunDirW, tiltRad);
    }

    const nx = Math.sin(tiltRad);
    const ny = Math.cos(tiltRad);
    setSlimArrow(s.axisArrow, [ex - nx * 0.45, -ny * 0.45, ez], [nx, ny, 0], 1.15, isDark ? 0xf8fafc : 0x0f172a);
    for (const sm of SEASON_MARKS) {
      const th = (sm.lambdaDeg + 90) * DEG2RAD;
      const isMar = sm.dateTh.includes('มี.ค.');
      const isSep = sm.dateTh.includes('ก.ย.');
      const rr = isMar ? orbitR + 0.94 : (isSep ? orbitR + 0.52 : orbitR + 0.72);
      const yy = isMar ? 0.36 : (isSep ? 0.56 : 0.24);
      labels3D.push({ text: sm.dateTh, pt3: [rr * Math.cos(th), yy, -rr * Math.sin(th)], color: isDark ? '#cbd5e1' : '#475569', tier: (isMar || isSep) ? 'primary' : 'secondary', priority: (isMar || isSep) ? 1 : 2 });
    }
    labels3D.push({ text: 'ดวงอาทิตย์', pt3: [0, ts ? 0.34 : 0.76, 0], color: isDark ? '#fde047' : '#92400e', tier: 'secondary', priority: 2 });
    labels3D.push({ text: `โลก (${axial.dateTh})`, pt3: [ex, ts ? -0.34 : -0.58, ez], color: isDark ? '#7dd3fc' : '#075985', tier: 'primary', priority: 1 });
    avoid3D.push({ pt3: [0, 0, 0], r: ts ? 14 : 28 }, { pt3: [ex, 0, ez], r: ts ? 12 : 22 });
    if (ts) radar3D.push({ pt3: [0, 0, 0], color: '#f59e0b', r: 16 }, { pt3: [ex, 0, ez], color: '#38bdf8', r: 14 });
    const pe = projectWorldPt(ex, 0, ez, s.camera, { x: 0, y: 0, w, h });
    if (pe.visible) lastHitTargets.push({ id: 'earth', kind: 'earth-1a', sx: pe.sx, sy: pe.sy, r: 28 });
  } else if (sub === '1B') {
    if (state.mode1bKind === 'precession') {
      // Item #7: Exact apex-anchored precession cone & ALL 7 POLE_STARS
      const prec = solveAxialPrecession({ yearsOffset: state.precessionYears, tiltDeg: state.tiltDeg });
      const apexY = -0.35;
      const geom = computePrecessionConeGeometry(prec.coneRadiusDeg, 2.0, apexY);
      s.sunMesh.visible = false;
      s.coronaMesh.visible = false;
      s.earthMesh.position.set(0, apexY, 0);
      s.atmoMesh.position.set(0, apexY, 0);
      s.earthMesh.scale.setScalar(1.85);
      s.atmoMesh.scale.setScalar(1.85);
      s.earthMat.uniforms.uSunDir.value.set(1, 0.3, 0.8).normalize();

      const aNow = prec.precessionAngleDeg * DEG2RAD;
      const ax = Math.sin(geom.coneAngleRad) * Math.cos(aNow);
      const ay = Math.cos(geom.coneAngleRad);
      const az = Math.sin(geom.coneAngleRad) * Math.sin(aNow);
      const qTilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(ax, ay, az).normalize());
      const qSpin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), earthSpinAngle);
      s.earthMesh.quaternion.copy(qTilt).multiply(qSpin);
      setSlimArrow(s.axisArrow, [0, apexY, 0], [ax, ay, az], geom.axisLen, isDark ? 0xfde047 : 0x92400e);

      s.coneMesh.visible = true;
      s.coneMesh.position.set(0, geom.centerY, 0);
      s.coneMesh.rotation.set(Math.PI, 0, 0);
      s.coneMesh.scale.set(geom.rimRadius / 0.75, geom.height / 1.8, geom.rimRadius / 0.75);

      // Ecliptic reference ring & exact precession rim ring + vertical NEP axis
      setCircleRing(s.orbitLineA, 1.45, apexY);
      setCircleRing(s.orbitLineB, geom.rimRadius, geom.rimY);
      setEllipsePoints(s.sightLine, [[0, apexY, 0], [0, geom.rimY + 0.42, 0]]);
      labels3D.push({ text: 'NEP', pt3: [0, geom.rimY + 0.56, 0], color: isDark ? '#94a3b8' : '#475569', tier: 'secondary', priority: 2 });

      for (const ps of POLE_STARS) {
        const a = ps.cycleDeg * DEG2RAD;
        const active = ps.id === prec.nearestPoleStar.id;
        labels3D.push({
          text: ps.nameEn,
          pt3: [geom.rimRadius * 1.15 * Math.cos(a), geom.rimY + 0.14, geom.rimRadius * 1.15 * Math.sin(a)],
          color: active ? (isDark ? '#fde047' : '#92400e') : (isDark ? '#cbd5e1' : '#475569'),
          tier: active ? 'primary' : 'secondary',
          priority: active ? 1 : 2
        });
      }
      labels3D.push({ text: `ค.ศ. ${prec.calendarYear}`, pt3: [0, apexY - 0.95, 0], color: isDark ? '#7dd3fc' : '#075985', tier: 'primary', priority: 1 });
    } else {
      // Item #6: True-center Sun Solar vs Sidereal Day 3D alignment
      const al = solveSolarSiderealAlignment(state.solarDayFrac);
      const orbR = 2.55;
      const orbRad = al.orbitVisDeg * DEG2RAD;
      const ex = orbR * Math.cos(orbRad);
      const ez = -orbR * Math.sin(orbRad);
      s.sunMesh.position.set(0, 0, 0);
      s.coronaMesh.position.set(0, 0, 0);
      s.sunMesh.scale.setScalar(0.85);
      s.coronaMesh.scale.setScalar(0.80);
      s.earthMesh.scale.setScalar(1.35);
      s.atmoMesh.scale.setScalar(1.35);
      setCircleRing(s.orbitLineA, orbR, 0);

      s.earthMesh.position.set(ex, 0, ez);
      s.atmoMesh.position.set(ex, 0, ez);
      s.earthMesh.rotation.set(0, al.meridianVisDeg * DEG2RAD, 0);
      s.earthMat.uniforms.uSunDir.value.set(-ex, 0, -ez).normalize();

      // Gold Sun ray (Earth -> Sun center)
      setSlimArrow(s.axisArrow, [ex, 0, ez], [-ex, 0, -ez], 1.55, isDark ? 0xfde047 : 0x92400e);
      // Red Local Meridian Ray (rotating strictly by al.meridianVisDeg CCW from -X)
      const merRad = (180 + al.meridianVisDeg) * DEG2RAD;
      setSlimArrow(s.velArrow, [ex, 0.08, ez], [Math.cos(merRad), 0, -Math.sin(merRad)], 1.25, 0xef4444);
      // Green Fixed Distant Star ray (parallel -X)
      setEllipsePoints(s.sightLine, [[ex, 0.02, ez], [ex - 1.9, 0.02, ez]]);
      // Highlight angular wedge between Distant Star (-X) and Sun ray
      const sunAngRad = Math.atan2(ez, -ex);
      const arcPts = [];
      for (let i = 0; i <= 16; i += 1) {
        const a = Math.PI - (i / 16) * (al.orbitVisDeg * DEG2RAD);
        arcPts.push([ex + 0.85 * Math.cos(a), 0.04, ez - 0.85 * Math.sin(a)]);
      }
      if (Math.abs(al.orbitVisDeg) > 1 && Number.isFinite(sunAngRad)) {
        setEllipsePoints(s.transferLine, arcPts);
      }

      labels3D.push({ text: 'ดวงอาทิตย์', pt3: [0, 0.65, 0], color: isDark ? '#fde047' : '#92400e', tier: 'secondary', priority: 2 });
      labels3D.push({ text: 'ดาวฤกษ์ไกล 360°', pt3: [ex - 1.85, 0.25, ez], color: isDark ? '#6ee7b7' : '#065f46', tier: 'secondary', priority: 2 });
      labels3D.push({ text: '+0.986° (+3m 56s)', pt3: [ex - 0.9, -0.35, ez + 0.25], color: isDark ? '#7dd3fc' : '#075985', tier: 'primary', priority: 1 });
    }
  } else if (sub === '2A' || sub === '2B') {
    const cfg = solvePlanetaryConfiguration({
      planetId: state.configPlanetId,
      earthLonDeg: state.configEarthLonDeg,
      phaseOffsetDeg: state.configPhaseOffsetDeg
    });
    const maxAu = cfg.planet.type === 'superior' ? Math.max(2.0, cfg.planet.aAu * 1.15) : 1.18;
    const sc = 2.45 / maxAu;
    const ts = applyBodyScale(sc, cfg.planet.id);
    const scR = applySchematicScale(sc * 1.0, sc * cfg.planet.aAu);
    s.sunMesh.position.set(0, 0, 0);
    s.coronaMesh.position.set(0, 0, 0);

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
    s.earthMesh.rotation.set(0, earthSpinAngle, -23.44 * DEG2RAD);
    s.earthMat.uniforms.uSunDir.value.set(-ex, 0, -ez).normalize();

    s.planetMesh.visible = true;
    s.planetMesh.position.set(px, 0, pz);
    bindPlanetMaterialBody(s.planetMat, THREE, cfg.planet.id, () => redrawCb?.());
    s.planetMat.uniforms.uSunDir.value.set(-px, 0, -pz).normalize();
    if (cfg.planet.hasRings && !ts) {
      s.planetRingMesh.visible = true;
      s.planetRingMesh.position.set(px, 0, pz);
    }
    if (showVectors) setEllipsePoints(s.sightLine, [[ex, 0.02, ez], [px, 0.02, pz]]);

    labels3D.push({ text: 'โลก', pt3: [ex, ts || scR?.needsInnerTargetRing ? 0.30 : 0.45, ez], color: isDark ? '#7dd3fc' : '#075985', tier: 'primary', priority: 1 });
    const pLen2 = Math.hypot(px, pz) || 1;
    labels3D.push({ text: cfg.planet.nameTh, pt3: [px + (px / pLen2) * 0.48, ts ? 0.34 : -0.36, pz + (pz / pLen2) * 0.48], color: isDark ? cfg.planet.colorDark : cfg.planet.colorLight, tier: 'primary', priority: 1 });
    avoid3D.push({ pt3: [0, 0, 0], r: ts || scR?.needsInnerTargetRing ? 12 : 22 }, { pt3: [ex, 0, ez], r: ts ? 10 : 16 }, { pt3: [px, 0, pz], r: ts ? 10 : 16 });
    if (ts) radar3D.push({ pt3: [0, 0, 0], color: '#f59e0b', r: 14 }, { pt3: [ex, 0, ez], color: '#38bdf8', r: 12 }, { pt3: [px, 0, pz], color: isDark ? cfg.planet.colorDark : cfg.planet.colorLight, r: 12 });
    else if (scR?.needsInnerTargetRing) radar3D.push({ pt3: [ex, 0, ez], color: '#38bdf8', r: 11 });
    const pp = projectWorldPt(px, 0, pz, s.camera, { x: 0, y: 0, w, h });
    if (pp.visible) lastHitTargets.push({ id: cfg.planet.id, kind: 'planet-2', sx: pp.sx, sy: pp.sy, r: 26 });
  } else if (sub === '3A' || sub === '3B') {
    const syn = solveSynodicAtDay({ planetId: state.synodicPlanetId, day: state.synodicDay });
    const sc = 2.25 / Math.max(1.8, syn.planet.aAu * 1.15);
    s.sunMesh.position.set(0, 0, 0);
    s.coronaMesh.position.set(0, 0, 0);
    const ts = applyBodyScale(sc, syn.planet.id);
    const scR = applySchematicScale(sc * 1.0, sc * syn.planet.aAu);
    setCircleRing(s.orbitLineA, sc * 1.0);
    setCircleRing(s.orbitLineB, sc * syn.planet.aAu);
    const ex = syn.earthPos.x * sc; const ez = -syn.earthPos.y * sc;
    const px = syn.planetPos.x * sc; const pz = -syn.planetPos.y * sc;
    s.earthMesh.position.set(ex, 0, ez);
    s.atmoMesh.position.set(ex, 0, ez);
    s.earthMesh.rotation.set(0, earthSpinAngle, 0);
    s.earthMat.uniforms.uSunDir.value.set(-ex, 0, -ez).normalize();
    s.planetMesh.visible = true;
    s.planetMesh.position.set(px, 0, pz);
    bindPlanetMaterialBody(s.planetMat, THREE, syn.planet.id, () => redrawCb?.());
    s.planetMat.uniforms.uSunDir.value.set(-px, 0, -pz).normalize();
    if (syn.planet.hasRings && !ts) {
      s.planetRingMesh.visible = true;
      s.planetRingMesh.position.set(px, 0, pz);
    }
    if (showVectors) setEllipsePoints(s.sightLine, [[ex, 0.02, ez], [px, 0.02, pz]]);
    labels3D.push({ text: 'โลก', pt3: [ex, ts || scR?.needsInnerTargetRing ? 0.30 : 0.44, ez], color: isDark ? '#7dd3fc' : '#075985', tier: 'primary', priority: 1 });
    labels3D.push({ text: syn.planet.nameTh, pt3: [px, ts ? 0.30 : 0.44, pz], color: isDark ? syn.planet.colorDark : syn.planet.colorLight, tier: 'primary', priority: 1 });
    avoid3D.push({ pt3: [0, 0, 0], r: ts || scR?.needsInnerTargetRing ? 12 : 22 }, { pt3: [ex, 0, ez], r: ts ? 10 : 16 }, { pt3: [px, 0, pz], r: ts ? 10 : 16 });
    if (ts) radar3D.push({ pt3: [0, 0, 0], color: '#f59e0b', r: 14 }, { pt3: [ex, 0, ez], color: '#38bdf8', r: 12 }, { pt3: [px, 0, pz], color: isDark ? syn.planet.colorDark : syn.planet.colorLight, r: 12 });
    else if (scR?.needsInnerTargetRing) radar3D.push({ pt3: [ex, 0, ez], color: '#38bdf8', r: 11 });
  } else if (sub === '4A') {
    const o = solveOrbitState({ aAu: state.orbitAAu, e: state.orbitEcc, meanAnomalyDeg: state.orbitMeanDeg });
    const sc = 2.45 / Math.max(o.QAu * 1.12, showHz ? SOLAR_HZ_BOUNDS.outerAu * 1.05 : 1.5);
    s.sunMesh.position.set(0, 0, 0);
    s.coronaMesh.position.set(0, 0, 0);
    s.earthMesh.visible = false;
    s.atmoMesh.visible = false;
    const ts = applyBodyScale(sc, 'earth');
    const ePts = [];
    for (let i = 0; i <= 128; i += 1) {
      const th = (i / 128) * Math.PI * 2;
      const r = (o.aAu * (1 - o.e * o.e)) / (1 + o.e * Math.cos(th));
      ePts.push([r * Math.cos(th) * sc, 0, -r * Math.sin(th) * sc]);
    }
    setEllipsePoints(s.orbitLineB, ePts);
    updateOrbitRibbon3D(s.ribbonB, ePts, { width: 0.044, color: 0x38bdf8, tailColor: 0x0ea5e9, opacity: 0.85, closed: true, cameraPos: s.camera.position });
    if (showHz) { s.hzMesh.visible = true; s.hzMesh.scale.setScalar(sc); }
    const secKey = `${state.orbitAAu.toFixed(2)}_${state.orbitEcc.toFixed(2)}_${sc.toFixed(2)}_${isDark ? 1 : 0}`;
    if (s.cacheSectorKey !== secKey) {
      const eq = computeEqualAreaSectors({ aAu: state.orbitAAu, e: state.orbitEcc, sectorCount: 3, deltaFrac: 1 / 12 });
      rebuildSectors(s.sectorGroup, eq, sc, isDark);
      s.cacheSectorKey = secKey;
    }
    s.sectorGroup.visible = true;

    const px = o.xAu * sc; const pz = -o.yAu * sc;
    s.planetMesh.visible = true;
    s.planetMesh.position.set(px, 0, pz);
    bindPlanetMaterialBody(s.planetMat, THREE, 'earth', () => redrawCb?.());
    s.planetMat.uniforms.uSunDir.value.set(-px, 0, -pz).normalize();
    if (showVectors) {
      setSlimArrow(s.velArrow, [px, 0.04, pz], [o.velDir.x, 0, -o.velDir.y], Math.min(1.5, Math.max(0.45, o.speedKms * 0.028)), isDark ? 0x34d399 : 0x047857);
      setSlimArrow(s.gravArrow, [px, 0.04, pz], [o.gravDir.x, 0, -o.gravDir.y], 0.72, isDark ? 0xfb7185 : 0xbe123c);
    }
    // Radially outward offset for clean vector label separation
    const rLen = Math.hypot(px, pz) || 1;
    labels3D.push({ text: `v = ${o.speedKms.toFixed(1)} km/s`, pt3: [px + (px / rLen) * 0.65, 0.62, pz + (pz / rLen) * 0.52], color: isDark ? '#6ee7b7' : '#065f46', tier: 'primary', priority: 1 });
    avoid3D.push({ pt3: [0, 0, 0], r: ts ? 12 : 24 }, { pt3: [px, 0, pz], r: ts ? 12 : 22 });
    if (ts) radar3D.push({ pt3: [0, 0, 0], color: '#f59e0b', r: 14 }, { pt3: [px, 0, pz], color: '#38bdf8', r: 12 });
    const pp = projectWorldPt(px, 0, pz, s.camera, { x: 0, y: 0, w, h });
    if (pp.visible) lastHitTargets.push({ id: 'kepler', kind: 'planet-4a', sx: pp.sx, sy: pp.sy, r: 26 });
  } else {
    // 4B Hohmann Transfer (C4 fix: full parametric ellipse rotated by rotOff + launchRot!)
    const hoh = solveHohmannTransfer({
      fromPlanetId: 'earth',
      toPlanetId: state.hohmannTargetId,
      progress: state.hohmannProgress,
      elapsedDays: state.hohmannElapsedDays,
      loopMode: state.hohmannLoopMode || 'coast'
    });
    const sc = 2.45 / Math.max(hoh.r1Au, hoh.r2Au);
    s.sunMesh.position.set(0, 0, 0);
    s.coronaMesh.position.set(0, 0, 0);
    s.earthMesh.scale.setScalar(0.75);
    s.atmoMesh.scale.setScalar(0.75);
    const ts = applyBodyScale(sc, hoh.to.id);
    setCircleRing(s.orbitLineA, hoh.r1Au * sc);
    setCircleRing(s.orbitLineB, hoh.r2Au * sc);

    const hKey = `${state.hohmannTargetId}_${hoh.launchRot.toFixed(3)}_${sc.toFixed(2)}`;
    const tPts = [];
    for (let i = 0; i <= 128; i += 1) {
      const nu = (i / 128) * Math.PI * 2;
      const r = (hoh.aTransAu * (1 - hoh.eTrans * hoh.eTrans)) / (1 + hoh.eTrans * Math.cos(nu));
      const th = nu + hoh.rotOff + hoh.launchRot;
      tPts.push([r * Math.cos(th) * sc, 0.03, -r * Math.sin(th) * sc]);
    }
    updateOrbitRibbon3D(s.ribbonTransfer, tPts, { width: 0.056, color: 0xfde047, tailColor: 0xf59e0b, opacity: 0.92, closed: true, cameraPos: s.camera.position });
    s.cacheHohmannKey = hKey;

    s.depBurnRing.visible = true;
    s.depBurnRing.position.set(hoh.depPos.x * sc, 0.02, -hoh.depPos.y * sc);
    s.arrBurnRing.visible = true;
    s.arrBurnRing.position.set(hoh.arrPos.x * sc, 0.02, -hoh.arrPos.y * sc);

    s.earthMesh.position.set(hoh.fromPos.x * sc, 0, -hoh.fromPos.y * sc);
    s.atmoMesh.position.copy(s.earthMesh.position);
    s.earthMat.uniforms.uSunDir.value.set(-hoh.fromPos.x, 0, hoh.fromPos.y).normalize();

    s.planetMesh.visible = true;
    s.planetMesh.position.set(hoh.toPos.x * sc, 0, -hoh.toPos.y * sc);
    bindPlanetMaterialBody(s.planetMat, THREE, hoh.to.id, () => redrawCb?.());
    s.planetMat.uniforms.uSunDir.value.set(-hoh.toPos.x, 0, hoh.toPos.y).normalize();

    s.scMesh.visible = true;
    s.scMesh.position.set(hoh.scPos.x * sc, 0.08, -hoh.scPos.y * sc);
    // Item #9: align spacecraft nose (+X) strictly along velocity tangent vector!
    s.scMesh.rotation.y = Math.atan2(hoh.scVelDir.y, hoh.scVelDir.x);

    // Lead-angle arc α between departure ray and target planet t=0 ray
    const leadR = Math.min(hoh.r1Au, hoh.r2Au) * sc * 0.58;
    const lPts = [];
    for (let i = 0; i <= 24; i += 1) {
      const a = hoh.depAngleRad + (i / 24) * (hoh.toLaunchAngleRad - hoh.depAngleRad);
      lPts.push([leadR * Math.cos(a), 0.04, -leadR * Math.sin(a)]);
    }
    setEllipsePoints(s.sightLine, lPts);
    const midA = (hoh.depAngleRad + hoh.toLaunchAngleRad) * 0.5;
    labels3D.push({ text: `α = ${hoh.leadAngleDeg.toFixed(1)}°`, pt3: [(leadR + 0.34) * Math.cos(midA), 0.12, -(leadR + 0.34) * Math.sin(midA)], color: isDark ? '#fcd34d' : '#92400e', tier: 'secondary', priority: 2 });

    labels3D.push({ text: 'โลก', pt3: [hoh.fromPos.x * sc, 0.42, -hoh.fromPos.y * sc], color: isDark ? '#7dd3fc' : '#075985', tier: 'primary', priority: 1 });
    labels3D.push({ text: hoh.to.nameTh, pt3: [hoh.toPos.x * sc, 0.42, -hoh.toPos.y * sc], color: isDark ? hoh.to.colorDark : hoh.to.colorLight, tier: 'primary', priority: 1 });
    const depR = Math.hypot(hoh.depPos.x, hoh.depPos.y) || 1;
    const arrR = Math.hypot(hoh.arrPos.x, hoh.arrPos.y) || 1;
    labels3D.push({ text: 'Δv₁ (จุดส่ง)', pt3: [(hoh.depPos.x - (hoh.depPos.x / depR) * 0.18) * sc, -0.78, -(hoh.depPos.y - (hoh.depPos.y / depR) * 0.18) * sc + 0.42], color: isDark ? '#6ee7b7' : '#065f46', tier: 'primary', priority: 1 });
    labels3D.push({ text: 'Δv₂ (เข้าวงโคจร)', pt3: [(hoh.arrPos.x + (hoh.arrPos.x / arrR) * 0.68) * sc, 0.58, -(hoh.arrPos.y + (hoh.arrPos.y / arrR) * 0.68) * sc], color: isDark ? '#fda4af' : '#be123c', tier: 'primary', priority: 1 });
    avoid3D.push({ pt3: [0, 0, 0], r: ts ? 12 : 22 });
    if (ts) radar3D.push({ pt3: [0, 0, 0], color: '#f59e0b', r: 14 }, { pt3: [hoh.fromPos.x * sc, 0, -hoh.fromPos.y * sc], color: '#38bdf8', r: 12 }, { pt3: [hoh.toPos.x * sc, 0, -hoh.toPos.y * sc], color: isDark ? hoh.to.colorDark : hoh.to.colorLight, r: 12 });
  }

  setSharedRendererSize(w, h);
  withSceneEnvironment(s.scene, renderer, () => {
    renderer.clear();
    renderer.render(s.scene, s.camera);
  }, { isDark, preset: 'studio', toneMapping: DIORAMA_TONE_MAPPING, toneExposure: DIORAMA_TONE_EXPOSURE });

  ctx.drawImage(renderer.domElement, 0, 0, w, h);

  // True 1:1 Scale radar target rings & scale ruler
  if (isTrueScale && radar3D.length > 0) {
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.3;
    for (const rr of radar3D) {
      const pr = projectWorldPt(rr.pt3[0], rr.pt3[1], rr.pt3[2], s.camera, { x: 0, y: 0, w, h });
      if (!pr.visible) continue;
      ctx.strokeStyle = rr.color;
      ctx.beginPath(); ctx.arc(pr.sx, pr.sy, rr.r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.setLineDash([]);
    const rText = w >= 600
      ? 'สเกลจริง 1:1 — 1 AU ≈ 107.4 D⊙ ≈ 11,741 D⊕ (ซูมเข้าเพื่อดูขนาดจริง)'
      : 'สเกลจริง 1:1 (1 AU ≈ 107.4 D⊙)';
    drawCleanLabel(ctx, rText, w * 0.5, sub === '1A' ? 132 : 76, { minX: 14, maxX: w - 14, minY: 48, maxY: h - 76 }, {
      isDark, fontSize: 10, tier: 'secondary', color: isDark ? '#6ee7b7' : '#065f46', family: FONT_FAMILY
    });
    ctx.restore();
  }

  // Guarded projected clean halo labels
  if (showLabels && labels3D.length > 0) {
    const bounds = { minX: 16, maxX: hasRightHud ? w - 280 : w - 16, minY: sub === '1A' ? 120 : 68, maxY: h - 76 };
    const avoidCircles = [];
    for (const a of avoid3D) {
      const pr = projectWorldPt(a.pt3[0], a.pt3[1], a.pt3[2], s.camera, { x: 0, y: 0, w, h });
      if (pr.visible) avoidCircles.push({ x: pr.sx, y: pr.sy, r: a.r });
    }
    const labelColors = getCleanLabelColors(isDark);
    const measured = [];
    for (const it of labels3D) {
      const pr = projectWorldPt(it.pt3[0], it.pt3[1], it.pt3[2], s.camera, { x: 0, y: 0, w, h });
      if (!pr.visible) continue;
      measured.push({
        text: it.text,
        sx: pr.sx,
        sy: pr.sy,
        color: it.color || labelColors.primary,
        tier: it.tier || 'primary',
        priority: it.priority ?? 1,
        ...measureCleanLabel(ctx, it.text, { fontSize: 10.5, tier: it.tier || 'primary', family: FONT_FAMILY })
      });
    }
    const placedRaw = labelCollisionGuard(measured, bounds, { minGap: 5, avoidCircles, dropSecondaryOnOverlap: true });
    const placed = filterLabelsOutsideRects(placedRaw, Array.isArray(state._hudAvoidRects) ? state._hudAvoidRects : [], 4);
    for (const it of placed) {
      drawCleanLabel(ctx, it.text, it.sx, it.sy, bounds, {
        isDark, palette: labelColors, fontSize: 10.5, tier: it.tier, color: it.color, family: FONT_FAMILY
      });
      recordPmOverlayRect({ kind: 'label', text: it.text, x: it.sx - it.w * 0.5, y: it.sy - it.h * 0.5, w: it.w, h: it.h, priority: it.priority });
    }
  }

  // Opaque desktop right-side sky insets (strictly clear of #pmMiniChartCard bottom-right)
  if ((sub === '2A' || sub === '2B') && !isCompact) {
    const cfg = solvePlanetaryConfiguration({
      planetId: state.configPlanetId,
      earthLonDeg: state.configEarthLonDeg,
      phaseOffsetDeg: state.configPhaseOffsetDeg
    });
    const cardW = Math.min(248, w * 0.28);
    drawHorizonSkyMiniDome(ctx, { x: w - cardW - 18, y: 74, w: cardW, h: 168 }, {
      isDark,
      elongSignedDeg: cfg.elongSignedDeg,
      illuminatedFrac: cfg.illuminatedFrac,
      planetNameTh: cfg.planet.nameTh,
      planetColor: isDark ? cfg.planet.colorDark : cfg.planet.colorLight,
      skyNoteTh: cfg.configLabelTh.split(' (')[0],
      onLabelRect: recordPmOverlayRect,
      onHudRect: recordPmOverlayRect
    });
    drawTelescopicPhaseInset(ctx, { x: w - cardW - 18, y: 254, w: cardW, h: 146 }, cfg, isDark);
  } else if (sub === '3B' && !isCompact) {
    const track = computeRetrogradeTrack({ planetId: state.synodicPlanetId, currentDay: state.synodicDay, incScale: 2.2, rolling: true });
    const bandW = Math.min(390, w * 0.36);
    drawEclipticZodiacBand(ctx, { x: w - bandW - 18, y: 74, w: bandW, h: 176 }, {
      isDark,
      trackPts: track.points,
      currentIndex: track.currentIndex,
      stationaryIndices: track.stationaryIndices,
      planetColor: isDark ? track.planet.colorDark : track.planet.colorLight,
      planetNameTh: track.planet.nameTh,
      onLabelRect: recordPmOverlayRect,
      onHudRect: recordPmOverlayRect
    });
  }

  return { ok: true, fellBack: false };
}

export function disposeOrbit3D() {
  if (!sceneState) return;
  const s = sceneState;
  disposePlanetAtlas();
  try { s.earthTextures?.albedoTex?.dispose?.(); } catch { /* ignore */ }
  try { s.earthTextures?.nightTex?.dispose?.(); } catch { /* ignore */ }
  s.scene.traverse((obj) => {
    if (obj.geometry) { try { obj.geometry.dispose(); } catch { /* ignore */ } }
    if (obj.material) { try { obj.material.dispose(); } catch { /* ignore */ } }
  });
  sceneState = null;
  earthTexStage = 0;
}

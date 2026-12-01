import * as THREE from './vendor/three.module.js';
import { createRenderPipeline } from './rendering.js?v=1.0.0';
import { createAtmosphere } from './atmosphere.js';
import { createGameModel, gridCoordinate, boardLayout } from './game-state.js';
import { createGameplay } from './gameplay.js?v=1.0.0';
import { createGameAudio } from './audio.js?v=1.0.0';
import { createProgressionUI } from './progression-ui.js?v=1.0.0';
import { createGamePersistence } from './persistence.js?v=1.0.0';

import { createPerformanceController } from './performance-controller.js';
import { createPokiIntegration } from './poki.js';

// All shapes, lighting and textures are generated here. No image backdrop is used.
const canvas = document.querySelector('#scene');
const gameFrame = document.querySelector('#experience');
const platform = createPokiIntegration();
const gameSave = createGamePersistence();
const captureMode = false;
const savedSettings = gameSave.readSettings();
const gameAudio = createGameAudio(document.querySelector('#sound'), {
  enabled: savedSettings.soundEnabled,
  onEnabledChange: () => savePreferences(),
});
const MAX_GAME_WIDTH = 1920;
const MAX_GAME_HEIGHT = 1080;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TAU = Math.PI * 2;
const appearanceUniforms = { uAppearanceTime: { value: 0 }, uAppearancePixelRatio: { value: 1 } };
const palette = {
  blue: { body: '#065beb', glow: '#1682ff', edge: '#72c3ff', top: '#449fff' },
  green: { body: '#72ad08', glow: '#9fdf1d', edge: '#c9eb7a', top: '#b4dc58' },
  gold: { body: '#f4a500', glow: '#ffc012', edge: '#ffe778', top: '#ffd54b' },
  red: { body: '#d72224', glow: '#ff4938', edge: '#ffaca0', top: '#ff7766' },
  violet: { body: '#8c48d5', glow: '#ba7bff', edge: '#e6c4ff', top: '#c79bf4' },
  wild: { body: '#6677ad', glow: '#afb9ff', edge: '#e4d9ff', top: '#d2c9ee' },
};

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: captureMode });
} catch (error) {
  document.querySelector('#loading').hidden = true;
  document.querySelector('#error').hidden = false;
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor('#192333');
const frameDiagnostics = null;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#192333');
scene.fog = new THREE.FogExp2('#192333', .014);
const camera = new THREE.PerspectiveCamera(25, 1, .1, 110);
const focus = new THREE.Vector3(0, .32, 0);
const baseAzimuth = Math.PI / 4;
const initialElevation = .88;
const minElevation = .06;
const maxElevation = Math.PI / 2 - .035;
const orbitRadius = 31;
let yaw = savedSettings.view?.yaw ?? 0;
let targetYaw = yaw;
let elevation = THREE.MathUtils.clamp(savedSettings.view?.elevation ?? initialElevation, minElevation, maxElevation);
let targetElevation = elevation;
let dragging = false;
let activePointerId = null;
let lastPointerX = 0;
let lastPointerY = 0;
let pointerDownX = 0;
let pointerDownY = 0;
let pressedCube = null;

const world = new THREE.Group();
scene.add(world);

function roundedBox(width, height, depth, radius = .035, segments = 8) {
  radius = Math.min(radius, width * .49, height * .49, depth * .49);
  const geometry = new THREE.BoxGeometry(1, 1, 1, segments, segments, segments);
  const positions = geometry.attributes.position;
  const normals = geometry.attributes.normal;
  const half = new THREE.Vector3(width / 2, height / 2, depth / 2);
  const inner = half.clone().addScalar(-radius);
  const v = new THREE.Vector3();
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const remap = (value, h, r) => {
    const b = h - r;
    const coordinates = segments === 4 ? [-h, -b, 0, b, h] : [-h, -b - r * .75, -b - r * .3, -b, 0, b, b + r * .3, b + r * .75, h];
    return coordinates[Math.round((value + .5) * segments)];
  };
  for (let i = 0; i < positions.count; i++) {
    v.fromBufferAttribute(positions, i);
    v.set(remap(v.x, half.x, radius), remap(v.y, half.y, radius), remap(v.z, half.z, radius));
    p.copy(v).clamp(inner.clone().negate(), inner);
    n.copy(v).sub(p).normalize();
    v.copy(p).addScaledVector(n, radius);
    positions.setXYZ(i, v.x, v.y, v.z);
    normals.setXYZ(i, n.x, n.y, n.z);
  }
  geometry.computeBoundingSphere();
  return geometry;
}

function plateGeometry(width, height, depth, radius = .19) {
  const bevel = Math.min(.022, height / 5);
  const x = width / 2 - bevel;
  const z = depth / 2 - bevel;
  const r = radius - bevel;
  const shape = new THREE.Shape();
  shape.moveTo(-x + r, -z);
  shape.lineTo(x - r, -z); shape.quadraticCurveTo(x, -z, x, -z + r);
  shape.lineTo(x, z - r); shape.quadraticCurveTo(x, z, x - r, z);
  shape.lineTo(-x + r, z); shape.quadraticCurveTo(-x, z, -x, z - r);
  shape.lineTo(-x, -z + r); shape.quadraticCurveTo(-x, -z, -x + r, -z);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 16, steps: 1 });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, -height / 2 + bevel, 0);
  return geometry;
}

function roundedPath(width, depth, radius, y = 0, centerX = 0, centerZ = 0) {
  const points = [];
  const corners = [
    [width / 2 - radius, depth / 2 - radius, 0],
    [-width / 2 + radius, depth / 2 - radius, Math.PI / 2],
    [-width / 2 + radius, -depth / 2 + radius, Math.PI],
    [width / 2 - radius, -depth / 2 + radius, Math.PI * 1.5],
  ];
  for (const [x, z, start] of corners) {
    for (let j = 0; j <= 10; j++) {
      const a = start + j / 10 * Math.PI / 2;
      points.push(new THREE.Vector3(centerX + x + Math.cos(a) * radius, y, centerZ + z + Math.sin(a) * radius));
    }
  }
  points.push(points[0].clone());
  return points;
}

function roundedRail(width, depth, cornerRadius, y, radius, material, parent = world) {
  const x = width / 2 - cornerRadius, z = depth / 2 - cornerRadius;
  const sections = [];
  for (const [cx, cz, start] of [[x, z, 0], [-x, z, Math.PI / 2], [-x, -z, Math.PI], [x, -z, Math.PI * 1.5]]) {
    for (let step = 0; step <= 24; step++) {
      const angle = start + step / 24 * Math.PI / 2;
      sections.push({ x: cx + Math.cos(angle) * cornerRadius, z: cz + Math.sin(angle) * cornerRadius, nx: Math.cos(angle), nz: Math.sin(angle) });
    }
  }
  sections.push(sections[0]);
  const positions = [], normals = [], indices = [];
  const sides = 8;
  sections.forEach((section, i) => {
    for (let side = 0; side <= sides; side++) {
      const angle = side / sides * Math.PI * 2;
      const outward = Math.cos(angle), up = Math.sin(angle);
      positions.push(section.x + section.nx * outward * radius, y + up * radius, section.z + section.nz * outward * radius);
      normals.push(section.nx * outward, up, section.nz * outward);
      if (i < sections.length - 1 && side < sides) {
        const a = i * (sides + 1) + side, b = a + 1, c = a + sides + 1;
        indices.push(a, b, c, b, c + 1, c);
      }
    }
  });
  // Analytic normals and a closed seam: no Frenet-frame twists. Sampling is
  // concentrated on the arcs; each perfectly straight side needs only a quad.
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, material);
  parent.add(mesh);
  return mesh;
}

function luminousMaterial(hex, intensity = 1, opacity = 1) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(intensity), transparent: opacity < 1, opacity, toneMapped: false, depthWrite: opacity === 1 });
}

function glowTexture(star = false) {
  const image = document.createElement('canvas');
  image.width = image.height = 128;
  const ctx = image.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(star ? .035 : .08, 'rgba(255,255,255,.88)');
  gradient.addColorStop(.2, 'rgba(255,255,255,.32)');
  gradient.addColorStop(.52, 'rgba(255,255,255,.06)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  if (star) {
    for (const vertical of [false, true]) {
      ctx.save();
      ctx.translate(64, 64);
      if (vertical) ctx.rotate(Math.PI / 2);
      const streak = ctx.createLinearGradient(-58, 0, 58, 0);
      streak.addColorStop(0, '#ffffff00');
      streak.addColorStop(.47, '#ffffffaa');
      streak.addColorStop(.5, '#ffffff');
      streak.addColorStop(.53, '#ffffffaa');
      streak.addColorStop(1, '#ffffff00');
      ctx.fillStyle = streak;
      ctx.beginPath();
      ctx.moveTo(-58, 0); ctx.lineTo(0, -1.5); ctx.lineTo(58, 0); ctx.lineTo(0, 1.5); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  return new THREE.CanvasTexture(image);
}
const softGlow = glowTexture();
const starGlow = glowTexture(true);

function groundGlow(x, z, color, width = 2.5, depth = width, opacity = .2, y = .008, parent = world) {
  const mat = new THREE.MeshBasicMaterial({ map: softGlow, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function makeStudioEnvironment() {
  const image = document.createElement('canvas');
  image.width = 1024; image.height = 512;
  const ctx = image.getContext('2d');
  ctx.fillStyle = '#263247'; ctx.fillRect(0, 0, 1024, 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#8e9bb0'); g.addColorStop(.43, '#293649'); g.addColorStop(.6, '#121b2a'); g.addColorStop(1, '#0a101a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 512);
  ctx.filter = 'blur(18px)';
  ctx.fillStyle = '#f5f2e2'; ctx.fillRect(100, 65, 210, 92);
  ctx.fillStyle = '#b8d1ef'; ctx.fillRect(660, 95, 165, 105);
  ctx.fillStyle = '#edc883'; ctx.fillRect(415, 170, 80, 24);
  ctx.filter = 'none';
  const texture = new THREE.CanvasTexture(image);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  const generator = new THREE.PMREMGenerator(renderer);
  const map = generator.fromEquirectangular(texture).texture;
  texture.dispose(); generator.dispose();
  return map;
}
scene.environment = makeStudioEnvironment();
scene.environmentIntensity = .72;
scene.add(new THREE.HemisphereLight('#d6e5ff', '#182024', .82));
const key = new THREE.DirectionalLight('#fff1dc', 2.7);
key.position.set(-5, 12, -2);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.camera.left = key.shadow.camera.bottom = -10;
key.shadow.camera.right = key.shadow.camera.top = 10;
key.shadow.camera.near = 1; key.shadow.camera.far = 32;
key.shadow.bias = -.00035; key.shadow.normalBias = .025;
key.shadow.radius = 5;
scene.add(key);
const coolLight = new THREE.DirectionalLight('#8cb5ff', .85);
coolLight.position.set(7, 7, -9); scene.add(coolLight);
const frontLight = new THREE.DirectionalLight('#d4e5ff', .60);
frontLight.position.set(0, 5, 10); scene.add(frontLight);

// A quietly textured, satin navy floor, with inset gold diagram lines.
const noiseSize = 256;
const noisePixels = new Uint8Array(noiseSize * noiseSize * 4);
let randomState = 11217;
function random() { randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0; return randomState / 4294967296; }
for (let i = 0; i < noisePixels.length; i += 4) {
  const value = 110 + random() * 40;
  noisePixels[i] = noisePixels[i + 1] = noisePixels[i + 2] = value; noisePixels[i + 3] = 255;
}
const noiseTexture = new THREE.DataTexture(noisePixels, noiseSize, noiseSize);
noiseTexture.wrapS = noiseTexture.wrapT = THREE.RepeatWrapping;
noiseTexture.repeat.set(27, 27);
noiseTexture.needsUpdate = true;
const floorMaterial = new THREE.MeshStandardMaterial({ color: '#192434', metalness: .25, roughness: .76, roughnessMap: noiseTexture, bumpMap: noiseTexture, bumpScale: .003, envMapIntensity: .18 });
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), floorMaterial);
floor.rotation.x = -Math.PI / 2; floor.position.y = -.055; floor.receiveShadow = true; world.add(floor);

const etchedMaterial = new THREE.LineBasicMaterial({ color: '#8b8981', transparent: true, opacity: .095 });
const etchedShadow = new THREE.LineBasicMaterial({ color: '#060e1b', transparent: true, opacity: .25 });
// Four connected, gently turning seams describe large floor panels. The seams
// leave the cross open, and only catch a faint highlight on one lip.
for (let quadrant = 0; quadrant < 4; quadrant++) {
  const path = new THREE.Path();
  path.moveTo(-14, -3.05);
  path.lineTo(-4.08, -3.05);
  path.bezierCurveTo(-3.3, -3.05, -3.05, -3.3, -3.05, -4.08);
  path.lineTo(-3.05, -14);
  const angle = quadrant * Math.PI / 2;
  const points = path.getPoints(110).map(p => new THREE.Vector3(p.x * Math.cos(angle) - p.y * Math.sin(angle), -.036, p.x * Math.sin(angle) + p.y * Math.cos(angle)));
  world.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), etchedShadow));
  world.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points.map(p => p.clone().add(new THREE.Vector3(.027, .003, .027)))), etchedMaterial));
  const outer = roundedPath(10.4, 10.0, 1.0, -.038, -8.4, -8.2).map(p => new THREE.Vector3(p.x * Math.cos(angle) - p.z * Math.sin(angle), p.y, p.x * Math.sin(angle) + p.z * Math.cos(angle)));
  world.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(outer), etchedMaterial));
}

// Only short, fading glints remain. There is no continuous ring or dark
// underlay between them; additive blending cannot darken the floor.
const arcGlintMaterial = new THREE.LineBasicMaterial({
  vertexColors: true, transparent: true, opacity: .64,
  blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
});
for (const [center, sharpness] of [[.77, 58], [3.75, 85], [2.18, 65]]) {
  const points = [];
  const colors = [];
  for (let i = 0; i <= 90; i++) {
    const offset = (i / 90 * 2 - 1) * .45;
    const a = center + offset;
    points.push(new THREE.Vector3(Math.cos(a) * 9.45, -.025, Math.sin(a) * 9.45));
    const fade = 1 - THREE.MathUtils.smoothstep(Math.abs(offset), .30, .45);
    const flare = Math.pow(Math.max(0, Math.cos(offset)), sharpness) * fade;
    const color = new THREE.Color('#c6924a').multiplyScalar(flare * 4.6);
    colors.push(color.r, color.g, color.b);
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  world.add(new THREE.Line(geometry, arcGlintMaterial));
}
for (const a of [.77, 3.75, 2.18]) {
  const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: starGlow, color: '#ffcf7b', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  glint.position.set(Math.cos(a) * 9.45, .005, Math.sin(a) * 9.45);
  glint.material.rotation = -.28;
  glint.scale.set(1.12, .36, 1); world.add(glint);
}

const goldMaterial = new THREE.MeshPhysicalMaterial({ color: '#876536', metalness: .83, roughness: .30, clearcoat: .8, clearcoatRoughness: .2, emissive: '#d69742', emissiveIntensity: .025, envMapIntensity: .85 });
const plateMaterial = new THREE.MeshStandardMaterial({ color: '#192431', metalness: .46, roughness: .35, envMapIntensity: .45 });
const goldEdge = luminousMaterial('#ffc575', 2.1);
goldEdge.onBeforeCompile = shader => {
  shader.uniforms.uAppearanceTime = appearanceUniforms.uAppearanceTime;
  shader.uniforms.uGoldEye = { value: camera.position };
  shader.vertexShader = 'varying vec3 vGoldWorld;\n' + shader.vertexShader;
  shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGoldWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
  shader.fragmentShader = 'uniform float uAppearanceTime; uniform vec3 uGoldEye; varying vec3 vGoldWorld;\n' + shader.fragmentShader;
  shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    vec3 eyeDirection=normalize(uGoldEye-vGoldWorld);
    float phase=vGoldWorld.x*.78+vGoldWorld.z*.56+eyeDirection.x*2.3-uAppearanceTime*.055;
    float shine=pow(.5+.5*sin(phase),14.);
    float warmSpot=exp(-dot(vGoldWorld.xz-vec2(-2.35,2.4),vGoldWorld.xz-vec2(-2.35,2.4))*.45);
    diffuseColor.rgb*=.32+shine*1.1+warmSpot*.85;
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.,1.15,1.45),shine*.28);
  `);
};
goldEdge.customProgramCacheKey = () => 'gold-rail-shimmer-v3';
const rimInner = luminousMaterial('#eccb98', .37);
const tileMaterials = [0, 1, 2].map(i => new THREE.MeshPhysicalMaterial({ color: ['#1d2937', '#22303e', '#1c2834'][i], metalness: .35, roughness: .32, clearcoat: .30, clearcoatRoughness: .25, envMapIntensity: .42 }));
const tileLine = new THREE.LineBasicMaterial({ color: '#66717a', transparent: true, opacity: .22 });
const tileGeometry = roundedBox(1.51, .075, 1.51, .045);
const boardTiles = [];
const platformRoot = new THREE.Group();
platformRoot.name = 'playfield-platforms';
world.add(platformRoot);
const platformMaterials = [];
const glints = [];

function makePlatform(x, z, width, depth, main = false, gridSize = 3) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  platformRoot.add(group);
  const goldBase = new THREE.Mesh(plateGeometry(width, .23, depth, .19), goldMaterial);
  goldBase.position.y = .115; goldBase.castShadow = true; goldBase.receiveShadow = true; group.add(goldBase);
  const inset = new THREE.Mesh(plateGeometry(width - .065, .105, depth - .065, .17), plateMaterial);
  inset.position.y = .246; inset.castShadow = true; inset.receiveShadow = true; group.add(inset);
  roundedRail(width - .075, depth - .075, .19, .302, .014, goldEdge, group);
  roundedRail(width - .15, depth - .15, .18, .307, .0035, rimInner, group);
  // A soft, long contact shadow gives the bases weight independently of the key light.
  const shadowMat = new THREE.MeshBasicMaterial({ map: softGlow, color: '#000000', transparent: true, opacity: .65, depthWrite: false });
  platformMaterials.push(shadowMat);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.6, depth * 1.6), shadowMat);
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -.023; group.add(shadow);
  if (main) {
    for (let row = 0; row < gridSize; row++) for (let col = 0; col < gridSize; col++) {
      const tile = new THREE.Mesh(tileGeometry, tileMaterials[(row + col + 2) % 3].clone());
      const x = gridCoordinate(col, gridSize), z = gridCoordinate(row, gridSize);
      tile.position.set(x, .339, z);
      platformMaterials.push(tile.material);
      tile.receiveShadow = true; group.add(tile);
      boardTiles.push({ row, column: col, material: tile.material, mesh: tile });
      group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(roundedPath(1.495, 1.495, .085, .378, x, z)), tileLine));
    }
  }
  return group;
}

const cubeGeometry = roundedBox(1.04, .91, 1.04, .058);
const cubeMaterials = {};
for (const name of ['blue', 'green', 'gold', 'red', 'violet', 'wild']) {
  const color = palette[name];
  const material = new THREE.MeshPhysicalMaterial({ color: color.body, metalness: .02, roughness: .27, clearcoat: .52, clearcoatRoughness: .24, transmission: 0, thickness: .72, ior: 1.45, attenuationColor: color.glow, attenuationDistance: 2.1, specularIntensity: .70, emissive: color.glow, emissiveIntensity: .05, envMapIntensity: .68 });
  material.specularColor.set(color.edge);
  if (name === 'wild') {
    material.transparent = true; material.opacity = .58; material.depthWrite = false; material.transmission = 0;
    material.iridescence = 1; material.iridescenceIOR = 1.3; material.iridescenceThicknessRange = [160, 420];
  }
  // Rim light belongs to the rounded surface: tinted light gradients fade into
  // the faces, rather than drawing a separate white wire around each cube.
  material.onBeforeCompile = shader => {
    shader.uniforms.capColor = { value: new THREE.Color(color.top) };
    shader.uniforms.innerGlow = { value: new THREE.Color(color.glow) };
    shader.uniforms.rimColor = { value: new THREE.Color(color.edge) };
    shader.uniforms.uCubeHover = { value: 0 };
    shader.uniforms.uStacked = { value: 0 };
    shader.uniforms.uCovered = { value: 0 };
    shader.uniforms.uDissolve = { value: 0 };
    shader.vertexShader = 'varying vec3 vCubeNormal; varying vec3 vCubePosition;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvCubeNormal = normal;');
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCubePosition = position;');
    shader.fragmentShader = `
      uniform vec3 capColor,innerGlow,rimColor;
      uniform float uCubeHover,uStacked,uCovered,uDissolve;
      varying vec3 vCubeNormal,vCubePosition;
      float cubeHash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
      float cubeNoise(vec3 p){
        vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(mix(cubeHash(i),cubeHash(i+vec3(1.,0.,0.)),f.x),
                       mix(cubeHash(i+vec3(0.,1.,0.)),cubeHash(i+vec3(1.,1.,0.)),f.x),f.y),
                   mix(mix(cubeHash(i+vec3(0.,0.,1.)),cubeHash(i+vec3(1.,0.,1.)),f.x),
                       mix(cubeHash(i+vec3(0.,1.,1.)),cubeHash(i+vec3(1.,1.,1.)),f.x),f.y),f.z);
      }
    ` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float cap = smoothstep(0.45, 0.96, vCubeNormal.y);
      float heightTint = smoothstep(-0.455, 0.455, vCubePosition.y);
      float cubeDissolveEdge=0.;
      if(uDissolve>.0001){
        float field=mix((vCubePosition.y+.455)/.91,cubeNoise(vCubePosition*10.),.68);
        float threshold=uDissolve*1.10-.05;
        if(field<threshold)discard;
        cubeDissolveEdge=1.-smoothstep(threshold,threshold+.08,field);
      }
      float capDistance=max(0.,min(.52-abs(vCubePosition.x),.52-abs(vCubePosition.z)));
      float capRim=exp(-pow(capDistance/.105,1.45));
      // GLSL pow() is undefined for a negative base, even for exponent 2.
      float sheenDistance=(vCubePosition.x+vCubePosition.z*.45+.18)*2.;
      float sweepDistance=(vCubePosition.x+vCubePosition.z*.5+.22)*1.5;
      float capSheen=exp(-sheenDistance*sheenDistance);
      float edgeSweep=.64+.36*exp(-sweepDistance*sweepDistance);
      float sideShade=mix(.68,1.,abs(vCubeNormal.z));
      vec3 sideColor=diffuseColor.rgb*mix(mix(.22,.60,uStacked),mix(.97,.88,uStacked),heightTint)*sideShade;
      diffuseColor.rgb=mix(sideColor,capColor*(.68+.19*capSheen),cap*.62);
      diffuseColor.rgb=mix(diffuseColor.rgb,rimColor*.92,cap*capRim*edgeSweep*.30*(1.-uCovered*.76));
      diffuseColor.rgb=mix(diffuseColor.rgb,capColor,cap*uCubeHover*.07);
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float capEmission=smoothstep(.50,.97,vCubeNormal.y);
      vec3 cubeNormal=normalize(vCubeNormal);
      vec3 absNormal=abs(cubeNormal);
      float bevelLight=smoothstep(.002,.19,1.-max(absNormal.x,max(absNormal.y,absNormal.z)));
      float rimFacing=.35+.65*max(dot(cubeNormal,normalize(vec3(-.4,.9,.15))),0.);
      float sideEdgeDistance=mix(.52-abs(vCubePosition.z),.52-abs(vCubePosition.x),step(absNormal.x,absNormal.z));
      float sideRim=exp(-pow(max(sideEdgeDistance,0.)/.085,1.5))*(1.-capEmission);
      float footRim=exp(-pow(max(.455+vCubePosition.y,0.)/.07,1.4))*(1.-capEmission);
      float coreDistance=(vCubePosition.y+.04)*3.5;
      float sideCore=exp(-coreDistance*coreDistance);
      vec3 coloredRim=mix(innerGlow,rimColor,.62);
      float contactLight=1.-uCovered*smoothstep(.26,.455,vCubePosition.y)*.78;
      totalEmissiveRadiance+=innerGlow*mix(.032+sideCore*.055,.065,uStacked)*(1.-capEmission);
      totalEmissiveRadiance+=mix(innerGlow,capColor,.18)*capEmission*(.18+capSheen*.06)*contactLight;
      totalEmissiveRadiance+=coloredRim*(capRim*capEmission*.52*edgeSweep+bevelLight*.50*rimFacing+sideRim*.10*rimFacing)*contactLight;
      totalEmissiveRadiance+=innerGlow*footRim*.05*(1.-uStacked*.78);
      totalEmissiveRadiance+=innerGlow*uCubeHover*(.16+sideCore*.10);
      totalEmissiveRadiance+=coloredRim*uCubeHover*(capRim*capEmission*.22+bevelLight*.18);
      totalEmissiveRadiance+=mix(innerGlow,capColor,.45)*cubeDissolveEdge*1.10;
    `);
  };
  if (name === 'wild') {
    const compileSurface = material.onBeforeCompile;
    material.onBeforeCompile = shader => {
      compileSurface(shader);
      shader.uniforms.uWildTime = appearanceUniforms.uAppearanceTime;
      shader.fragmentShader = 'uniform float uWildTime;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `
        vec3 wildSpectrum=pow(max(vec3(0.),.5+.5*cos(vec3(0.,2.094,4.188)+uWildTime*.58+vCubePosition.y*2.8+vCubePosition.x*1.8+vCubePosition.z*1.2)),vec3(1.65))*.88+.07;
        diffuseColor.rgb=mix(diffuseColor.rgb,wildSpectrum*.84,.74);
        #include <alphamap_fragment>
      `);
      // Append after the existing surface lighting, keeping its dissolve edge.
      shader.fragmentShader = shader.fragmentShader.replace('totalEmissiveRadiance+=mix(innerGlow,capColor,.45)*cubeDissolveEdge*1.10;', `
        totalEmissiveRadiance+=mix(innerGlow,capColor,.45)*cubeDissolveEdge*1.10;
        float wildRibbon=pow(max(0.,.5+.5*sin(vCubePosition.y*9.+vCubePosition.x*4.-vCubePosition.z*3.-uWildTime*1.35)),10.);
        float wildBreath=.94+.06*sin(uWildTime*1.7);
        totalEmissiveRadiance+=wildSpectrum*(.40+bevelLight*2.0+wildRibbon*.58)*wildBreath;
      `);
    };
  }
  material.customProgramCacheKey = () => `cube-${name}-v30`;
  cubeMaterials[name] = material;
}

const hoverCubes = [];
const hoverBodies = [];
const hoverPointer = new THREE.Vector2();
const hoverRaycaster = new THREE.Raycaster();
let pointerInsideScene = false;
let illuminatedCube = null;
let lastInteractionAt = performance.now();
const hoverPointLight = new THREE.PointLight('#ffe4ad', 0, 3.8, 2);
hoverPointLight.name = 'cube-hover-light';
scene.add(hoverPointLight);

function cubeMaterial(color, hoverUniform, visualUniforms) {
  const baseMaterial = cubeMaterials[color];
  const material = baseMaterial.clone();
  material.onBeforeCompile = shader => {
    baseMaterial.onBeforeCompile(shader);
    shader.uniforms.uCubeHover = hoverUniform;
    shader.uniforms.uStacked = visualUniforms.stacked;
    shader.uniforms.uCovered = visualUniforms.covered;
    shader.uniforms.uDissolve = visualUniforms.dissolve;
  };
  material.customProgramCacheKey = baseMaterial.customProgramCacheKey;
  return material;
}
function setSourceColor(cube, color) {
  cube.material.dispose();
  cube.color = color;
  cube.material = cubeMaterial(color, cube.hoverUniform, cube.visualUniforms);
  cube.body.material = cube.material;
  cube.aura.material.color.set(palette[color].glow);
  cube.surfacePool.material.color.set(palette[color].glow);
  if (cube.floorPool) cube.floorPool.material.color.set(palette[color].glow);
}
function setStackAppearance(cube, level, height) {
  const stacked = height > 1;
  const covered = level < height - 1;
  cube.visualUniforms.stacked.value = stacked ? 1 : 0;
  cube.visualUniforms.covered.value = covered ? 1 : 0;
  const transmission = 0;
  if (cube.material.transmission !== transmission) {
    cube.material.transmission = transmission;
    cube.material.needsUpdate = true;
  }
  const wild = cube.color === 'wild';
  cube.material.roughness = wild ? .20 : stacked ? .31 : .27;
  cube.material.clearcoat = wild ? .86 : stacked ? .40 : .52;
  cube.aura.material.opacity = wild ? cube.baseAura * (covered ? .55 : 1) : stacked ? (covered ? .012 : .032) : cube.baseAura;
  // These almost invisible stacked overlays used to cost a draw per cube.
  // The surface shader still supplies the colored rim and all wild effects.
  cube.aura.visible = wild || !stacked;
  cube.surfacePool.visible = level === 0 && (wild || !stacked);
  cube.surfacePool.material.opacity = stacked ? .045 : cube.baseSurface;
}
function removeBoardCube(cube) {
  const index = hoverBodies.indexOf(cube.body);
  if (index >= 0) hoverBodies.splice(index, 1);
  cube.group.removeFromParent();
  cube.material.dispose();
  cube.aura.material.dispose();
  if (cube.wildCore) {
    const geometries = new Set(), materials = new Set();
    cube.wildCore.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) materials.add(object.material);
    });
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
  }
  for (const pool of [cube.surfacePool, cube.floorPool]) {
    if (!pool) continue;
    pool.removeFromParent();
    pool.material.dispose();
    pool.geometry.dispose();
  }
}

function createWildCore(group, visualUniforms) {
  const core = new THREE.Group();
  core.name = 'wild-cube-prismatic-core';
  group.add(core);
  const count = 96;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions.set([(Math.random() - .5) * .72, (Math.random() - .5) * .70, (Math.random() - .5) * .72], i * 3);
    seeds[i] = Math.random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: appearanceUniforms.uAppearanceTime, uDpr: appearanceUniforms.uAppearancePixelRatio, uDissolve: visualUniforms.dissolve },
    vertexShader: `
      attribute float aSeed; uniform float uTime,uDpr,uDissolve;
      varying vec3 vTint; varying float vAlpha,vStar;
      void main(){
        vec3 p=position;
        p.x+=sin(uTime*.45+aSeed*23.)*.055;
        p.z+=cos(uTime*.37+aSeed*17.)*.055;
        p.y=mod(p.y+.35+uTime*(.026+aSeed*.027),.70)-.35;
        vTint=.12+.88*pow(max(vec3(0.),.5+.5*cos(vec3(0.,2.094,4.188)+aSeed*6.283+uTime*.60)),vec3(1.5));
        vAlpha=(.60+.24*sin(uTime*1.4+aSeed*35.))*(1.-smoothstep(.05,1.,uDissolve));
        vStar=step(.72,aSeed);
        vec4 viewPosition=modelViewMatrix*vec4(p,1.);
        gl_PointSize=(2.3+aSeed*3.8)*uDpr*clamp(28./max(3.,-viewPosition.z),.5,2.);
        gl_Position=projectionMatrix*viewPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vTint; varying float vAlpha,vStar;
      void main(){
        vec2 q=gl_PointCoord-.5;
        float r=dot(q,q);
        float core=exp(-r*24.)*(1.-smoothstep(.17,.25,r));
        float rays=exp(-abs(q.x)*55.-abs(q.y)*8.)+exp(-abs(q.y)*55.-abs(q.x)*8.);
        gl_FragColor=vec4(vTint*2.7,(core+rays*vStar*.36)*vAlpha);
      }
    `,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'wild-cube-spectrum';
  points.renderOrder = 3;
  points.frustumCulled = false;
  core.add(points);

  // A bright four-point emblem reads as a special cube even when its hue
  // temporarily matches a nearby normal cube. It stays attached to the cap.
  const signatureMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: appearanceUniforms.uAppearanceTime, uDissolve: visualUniforms.dissolve, uCovered: visualUniforms.covered, uStacked: visualUniforms.stacked },
    // Leave the central II / cap marker readable on a stacked wild cube.
    vertexShader: 'uniform float uStacked;varying vec2 vUv;void main(){vUv=uv;vec3 p=position;p.xy*=mix(1.,.38,uStacked);p.xy+=vec2(.28)*uStacked;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
    fragmentShader: `
      uniform float uTime,uDissolve,uCovered; varying vec2 vUv;
      void main(){
        vec2 p=(vUv-.5)*2.;
        float shape=abs(p.x)+abs(p.y)+1.8*sqrt(abs(p.x*p.y));
        float star=1.-smoothstep(.66,.72,shape);
        float diamond=1.-smoothstep(.018,.055,abs(abs(p.x)+abs(p.y)-.89));
        float halo=exp(-dot(p,p)*8.);
        vec3 tint=.20+.80*(.5+.5*cos(vec3(0.,2.094,4.188)+uTime*.58+p.x*1.8+p.y*1.4));
        float fade=(1.-smoothstep(.02,.82,uDissolve))*(1.-uCovered);
        float alpha=(star*.90+diamond*.33+halo*.10)*fade;
        gl_FragColor=vec4(tint*(2.8+.2*sin(uTime*1.7)),alpha);
      }
    `,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const signature = new THREE.Mesh(new THREE.PlaneGeometry(.86, .86), signatureMaterial);
  signature.rotation.x = -Math.PI / 2;
  signature.position.y = .464;
  signature.renderOrder = 4;
  core.add(signature);

  // Two luminous arcs move through the interior, like a small energy nucleus.
  const orbitGeometry = new THREE.TorusGeometry(.27, .012, 6, 48, Math.PI * 1.7);
  const orbitMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: appearanceUniforms.uAppearanceTime, uDissolve: visualUniforms.dissolve },
    vertexShader: `
      uniform float uTime; varying vec3 vOrbit;
      void main(){
        vec3 p=position; float a=uTime*.48;
        p.xy=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xy;
        vOrbit=p;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: `
      uniform float uTime,uDissolve; varying vec3 vOrbit;
      void main(){
        vec3 tint=.10+.90*(.5+.5*cos(vec3(0.,2.094,4.188)+vOrbit.x*7.+vOrbit.y*5.-uTime*.8));
        gl_FragColor=vec4(tint*2.5,.62*(1.-smoothstep(.02,.85,uDissolve)));
      }
    `,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  for (const tilt of [-1.0, 1.0]) {
    const orbit = new THREE.Mesh(orbitGeometry, orbitMaterial);
    orbit.rotation.set(tilt, tilt * .7, tilt * .35);
    orbit.renderOrder = 3;
    core.add(orbit);
  }
  return core;
}

function makeCube(x, z, color, bottom = .34, options = {}) {
  const group = new THREE.Group();
  group.position.set(x, bottom + .455, z);
  world.add(group);
  // Independent materials let each source fade, travel and change color while
  // the rest of its color group keeps its own animation state.
  const hoverUniform = { value: 0 };
  const visualUniforms = { stacked: { value: 0 }, covered: { value: 0 }, dissolve: { value: 0 } };
  const material = cubeMaterial(color, hoverUniform, visualUniforms);
  const body = new THREE.Mesh(cubeGeometry, material);
  body.castShadow = true; body.receiveShadow = true; group.add(body);
  const wildCore = color === 'wild' ? createWildCore(group, visualUniforms) : null;
  if (wildCore) body.renderOrder = 2;
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: softGlow, color: color === 'wild' ? '#9acbff' : palette[color].glow, transparent: true, opacity: color === 'wild' ? .15 : options.active ? .115 : .065, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  aura.position.y = .07; aura.scale.set(color === 'wild' ? 2.15 : 1.9, color === 'wild' ? 2.1 : 1.85, 1); group.add(aura);
  const surfacePool = groundGlow(x, z, palette[color].glow, 1.9, 1.9, color === 'wild' ? .15 : options.active ? .21 : .09, bottom + .002);
  let floorPool = null;
  if (!options.stack) {
    floorPool = groundGlow(x, z, palette[color].glow, 2.55, 2.4, options.active ? .18 : .09);
  }
  const hoverState = {
    group, body, material, hoverUniform, visualUniforms, aura, surfacePool, floorPool, wildCore, color, strength: 0, visualWeight: 1,
    baseAura: aura.material.opacity,
    baseSurface: surfacePool.material.opacity,
    baseFloor: floorPool?.material.opacity ?? 0,
  };
  if (options.interactive !== false) {
    body.userData.hoverCube = hoverState;
    hoverCubes.push(hoverState);
  }
  // Placed cubes also occlude picking, so a tall stack cannot be clicked through.
  hoverBodies.push(body);
  return hoverState;
}

const gameModel = createGameModel();
gameSave.restore(gameModel);
// Also checkpoint a newly created run and a recovered, fully settled move.
gameSave.save(gameModel);

function rebuildStage() {
  for (const cube of hoverCubes) removeBoardCube(cube);
  hoverCubes.length = 0;
  const geometries = new Set();
  platformRoot.traverse(object => { if (object.geometry && object.geometry !== tileGeometry) geometries.add(object.geometry); });
  for (const geometry of geometries) geometry.dispose();
  for (const material of platformMaterials) material.dispose();
  platformMaterials.length = 0; boardTiles.length = 0; platformRoot.clear();
  const layout = boardLayout(gameModel.size);
  makePlatform(0, 0, layout.plateSize, layout.plateSize, true, gameModel.size);
  makePlatform(0, layout.northZ, layout.sideLength, 1.65);
  makePlatform(0, layout.southZ, layout.sideLength, 1.65);
  makePlatform(-layout.sideX, 0, 1.65, layout.sideLength);
  makePlatform(layout.sideX, 0, 1.65, layout.sideLength);
  for (const lane of gameModel.lanes) {
    const cube = makeCube(lane.x, lane.z, lane.color);
    cube.lane = lane;
  }
  const half = layout.plateSize / 2 - .11;
  glints.forEach((sprite, index) => sprite.position.set(index === 2 ? half : -half, .3, index === 1 ? -half : half));
}
rebuildStage();
const progressionUI = createProgressionUI(gameModel, gameAudio);

const energyUniforms = { uTime: { value: 0 } };
// Preserve the beams and their lights as one switchable effect for future play.
const beamEffects = new THREE.Group();
beamEffects.name = 'energy-beams';
beamEffects.visible = false;
world.add(beamEffects);
function energyBeam(length, alongX = false, wide = false) {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...energyUniforms, uWide: { value: wide ? 1 : 0 } },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `varying vec2 vUv; uniform float uTime; uniform float uWide;
      void main(){
        float x = abs(vUv.x - .5) * 2.;
        float band = pow(max(0.,1.-x), 1.25);
        float inner = 1. - smoothstep(.49,.53,x);
        float edgeDistance = (x-.52)*55.;
        float edge = exp(-edgeDistance*edgeDistance);
        float ends = smoothstep(0., .035, vUv.y) * smoothstep(0.,.035,1.-vUv.y);
        float flow = .96 + .04*sin(vUv.y*20.-uTime*.7);
        float alpha = (band*.13 + inner*.035 + edge*.065)*ends*flow;
        vec3 color = mix(vec3(.48,.85,.055),vec3(.72,1.,.14),band);
        if(uWide>.5) alpha=pow(max(0.,1.-x),2.)*.065*ends;
        gl_FragColor=vec4(color*2.1,alpha);
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide ? 1.85 : .98, length), material);
  mesh.rotation.x = -Math.PI / 2;
  if (alongX) mesh.rotation.z = Math.PI / 2;
  mesh.position.set(0, wide ? .91 : .96, alongX ? 0 : -.15);
  beamEffects.add(mesh);
  return mesh;
}
energyBeam(9.5); energyBeam(9.3, true);
energyBeam(9.5, false, true); energyBeam(9.3, true, true);
groundGlow(0, 0, '#a1f127', 4.3, 4.3, .17, .395, beamEffects);
groundGlow(-4.65, 0, '#bcff3a', 2.9, 2.9, .32, .319, beamEffects);
groundGlow(0, 4.5, '#beff36', 3.0, 2.8, .33, .319, beamEffects);
const intersectionLight = new THREE.PointLight('#caff71', 5, 6, 2);
intersectionLight.position.set(0, 1.2, .8); beamEffects.add(intersectionLight);

const atmosphere = createAtmosphere({
  count: 480,
  pixelRatio: renderer.getPixelRatio(),
  cubePositions: hoverCubes.map(cube => cube.group.position),
});
world.add(atmosphere.object);
export function setBeamsEnabled(enabled) {
  beamEffects.visible = Boolean(enabled);
  atmosphere.setBeamStrength(enabled ? 1 : 0);
}
setBeamsEnabled(false);

function makeGameplay() { return createGameplay({
  scene, world, camera, model: gameModel, sources: hoverCubes, boardTiles,
  cubeGeometry, queueGeometry: roundedBox(.38, .20, .38, .023, 4), palette, softGlow,
  createBoardCube: (x, z, color, bottom) => makeCube(x, z, color, bottom, { interactive: false, stack: true }),
  removeBoardCube, setSourceColor, setStackAppearance, atmosphere, audio: gameAudio,
  pixelRatio: () => renderer.getPixelRatio(),
  onScoreChange: () => progressionUI.update(),
  onCheckpoint: pending => gameSave.save(gameModel, pending),
}); }
let gameplay = makeGameplay();
platform.setAudioHandler(paused => gameAudio.setPaused(paused));
platform.setPauseHandler(paused => {
  if (!paused) return;
  pointerInsideScene = false;
  endDrag();
  gameplay.setSelection(null);
});

function trackHoverPointer(event) {
  lastInteractionAt = performance.now();
  if (event.pointerType === 'touch') { pointerInsideScene = false; return; }
  const bounds = canvas.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width;
  const y = (event.clientY - bounds.top) / bounds.height;
  pointerInsideScene = x >= 0 && x <= 1 && y >= 0 && y <= 1;
  hoverPointer.set(x * 2 - 1, 1 - y * 2);
}

function pickCubeAt(event) {
  const bounds = canvas.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width;
  const y = (event.clientY - bounds.top) / bounds.height;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  camera.updateMatrixWorld();
  world.updateMatrixWorld(true);
  hoverRaycaster.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), camera);
  return hoverRaycaster.intersectObjects(hoverBodies, false)[0]?.object.userData.hoverCube ?? null;
}

function updateCubeHover(delta) {
  let hovered = null;
  if (!platform.paused && pointerInsideScene && !dragging && !document.querySelector('dialog[open]')) {
    camera.updateMatrixWorld();
    world.updateMatrixWorld(true);
    hoverRaycaster.setFromCamera(hoverPointer, camera);
    hovered = hoverRaycaster.intersectObjects(hoverBodies, false)[0]?.object.userData.hoverCube ?? null;
  }
  if (hovered) illuminatedCube = hovered;
  const selectedCube = hovered ?? (activePointerId !== null ? pressedCube : null);
  gameplay.setSelection(dragging ? null : selectedCube?.lane.id ?? null);
  gameAudio.hover(!dragging && !gameplay.busy ? selectedCube?.lane ?? null : null);
  for (const cube of hoverCubes) {
    const target = gameplay.isLaneActive(cube.lane.id) ? 1 : 0;
    const blend = 1 - Math.exp(-delta * (target ? 6.5 : 4.5));
    cube.strength = THREE.MathUtils.lerp(cube.strength, target, blend);
    const weight = cube.group.visible ? cube.visualWeight : 0;
    const strength = cube.strength * weight;
    cube.hoverUniform.value = strength;
    cube.material.emissiveIntensity = .05 + strength * .07;
    cube.aura.material.opacity = cube.baseAura * weight + strength * .14;
    cube.aura.scale.set(1.9 + strength * .35, 1.85 + strength * .35, 1);
    cube.surfacePool.position.x = cube.group.position.x;
    cube.surfacePool.position.z = cube.group.position.z;
    cube.surfacePool.material.opacity = cube.baseSurface * weight + strength * .18;
    cube.surfacePool.scale.setScalar(1 + strength * .18);
    if (cube.floorPool) {
      cube.floorPool.position.x = cube.group.position.x;
      cube.floorPool.position.z = cube.group.position.z;
      cube.floorPool.material.opacity = cube.baseFloor * weight + strength * .11;
      cube.floorPool.scale.setScalar(1 + strength * .15);
    }
  }
  if (illuminatedCube && illuminatedCube.strength < .001 && !hovered) illuminatedCube = null;
  const lightStrength = illuminatedCube?.group.visible ? illuminatedCube.strength * illuminatedCube.visualWeight : 0;
  if (illuminatedCube) {
    hoverPointLight.position.copy(illuminatedCube.group.position);
    hoverPointLight.position.y += .95;
    hoverPointLight.color.set(palette[illuminatedCube.color].glow);
  }
  hoverPointLight.intensity = lightStrength * .55;
  atmosphere.setHoverLight(hoverPointLight.position, hoverPointLight.color, lightStrength);
}

// Small glints accent the corners of the gold frame.
for (const [x, y, z, scale, color] of [[-2.5, .3, 2.47, .7, '#ffd397'], [-2.46, .3, -2.47, .47, '#ffdaad'], [2.48, .3, 2.48, .45, '#ffc879']]) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: starGlow, color, transparent: true, opacity: .83, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  sprite.position.set(x, y, z); sprite.scale.set(scale, scale, 1); world.add(sprite); glints.push(sprite);
}

const performanceController = createPerformanceController();
const renderPipeline = createRenderPipeline(renderer, scene, camera, floor, performanceController.settings);
function resize() {
  const gutter = platform.active ? 0 : THREE.MathUtils.clamp(Math.min(innerWidth, innerHeight) * .018, 6, 24);
  const frameWidth = Math.min(MAX_GAME_WIDTH, Math.max(1, innerWidth - gutter * 2), Math.max(1, innerHeight - gutter * 2) * 16 / 9);
  gameFrame.style.width = `${frameWidth}px`;
  gameFrame.style.height = `${frameWidth * 9 / 16}px`;
  const width = Math.max(1, canvas.clientWidth);
  const height = Math.max(1, canvas.clientHeight);
  const quality = performanceController.settings;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2, quality.width / width, quality.height / height));
  appearanceUniforms.uAppearancePixelRatio.value = renderer.getPixelRatio();
  renderer.setSize(width, height, false);
  const aspect = width / height;
  const boardScale = 1 + (gameModel.size - 3) * .15;
  const sceneZoom = gameModel.size === 5 ? 1.10 : 1;
  const viewHeight = Math.max(13.35, 17.4 / aspect) * boardScale / sceneZoom;
  // Match the previous framing at the board's center, while keeping normal
  // perspective: nearer cubes grow and distant cubes recede.
  camera.aspect = aspect;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(viewHeight / (2 * orbitRadius)));
  camera.updateProjectionMatrix();
  renderPipeline.setQuality(quality);
  renderPipeline.resize(width, height);
  renderPipeline.setBoardScale(boardScale);
  atmosphere.setPixelRatio(renderer.getPixelRatio());
}
addEventListener('resize', resize);
resize();
canvas.addEventListener('pointermove', event => {
  if (platform.paused) return;
  trackHoverPointer(event);
  if (activePointerId === null || event.pointerId !== activePointerId) return;
  if (event.pointerType === 'mouse' && (event.buttons & 1) === 0) { endDrag(event); return; }
  if (!dragging) {
    if (Math.hypot(event.clientX - pointerDownX, event.clientY - pointerDownY) < 5) return;
    dragging = true;
    pressedCube = null;
    canvas.classList.add('is-dragging');
  }
  const rotationScale = TAU / Math.max(canvas.clientHeight, 480);
  targetYaw -= (event.clientX - lastPointerX) * rotationScale;
  targetElevation = THREE.MathUtils.clamp(targetElevation + (event.clientY - lastPointerY) * rotationScale * .7, minElevation, maxElevation);
  lastPointerX = event.clientX;
  lastPointerY = event.clientY;
});
canvas.addEventListener('pointerdown', event => {
  if (platform.paused || document.querySelector('dialog[open]') || activePointerId !== null || !event.isPrimary || event.button !== 0) return;
  platform.firstInput();
  trackHoverPointer(event);
  event.preventDefault();
  dragging = false;
  activePointerId = event.pointerId;
  lastPointerX = event.clientX;
  lastPointerY = event.clientY;
  pointerDownX = event.clientX;
  pointerDownY = event.clientY;
  pressedCube = gameplay.busy ? null : pickCubeAt(event);
  if (event.pointerType === 'touch' && pressedCube) gameplay.setSelection(pressedCube.lane.id);
  canvas.focus({ preventScroll: true });
  canvas.setPointerCapture(event.pointerId);
});
function endDrag(event) {
  if (activePointerId === null || (event?.pointerId != null && event.pointerId !== activePointerId)) return;
  const pointerId = activePointerId;
  const clicked = !dragging && event?.type === 'pointerup' && pressedCube && pickCubeAt(event) === pressedCube;
  const clickedCube = pressedCube;
  dragging = false;
  activePointerId = null;
  pressedCube = null;
  canvas.classList.remove('is-dragging');
  if (event?.type === 'pointerup') trackHoverPointer(event);
  if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
  if (clicked && !platform.paused) gameplay.commit(clickedCube.lane.id);
  savePreferences();
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('lostpointercapture', endDrag);
canvas.addEventListener('pointerleave', () => { pointerInsideScene = false; });
addEventListener('blur', () => { pointerInsideScene = false; endDrag(); });
function savePreferences() {
  gameSave.saveSettings({
    soundEnabled: gameAudio.enabled,
    view: { yaw: ((targetYaw + Math.PI) % TAU + TAU) % TAU - Math.PI, elevation: targetElevation },
  });
}
addEventListener('pagehide', savePreferences);
document.addEventListener('visibilitychange', () => { if (document.hidden) savePreferences(); });
function resetCamera() {
  targetYaw = Math.round(yaw / TAU) * TAU;
  targetElevation = initialElevation;
  savePreferences();
}
canvas.addEventListener('dblclick', event => { if (!platform.paused && !gameplay.busy && !pickCubeAt(event)) resetCamera(); });
addEventListener('keydown', event => {
  if (platform.active && event.key === 'Escape' && !document.querySelector('dialog[open]')) {
    event.preventDefault();
    document.querySelector('#pause-dialog').showModal();
    return;
  }
  if (platform.paused || document.querySelector('dialog[open]')) return;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
    platform.firstInput();
    lastInteractionAt = performance.now();
    event.preventDefault();
    if (event.key === 'ArrowLeft') targetYaw -= .075;
    if (event.key === 'ArrowRight') targetYaw += .075;
    if (event.key === 'ArrowUp') targetElevation = Math.min(targetElevation + .06, maxElevation);
    if (event.key === 'ArrowDown') targetElevation = Math.max(targetElevation - .06, minElevation);
    savePreferences();
  }
  if (event.key === 'Home') { platform.firstInput(); event.preventDefault(); resetCamera(); }
});

const helpDialog = document.querySelector('#help-dialog');
document.querySelector('#help').addEventListener('click', () => { helpDialog.showModal(); helpDialog.scrollTop = 0; });
function closeHelp() { void platform.continueGameplay(() => helpDialog.close()); }
helpDialog.querySelector('.close').addEventListener('click', closeHelp);
helpDialog.addEventListener('cancel', event => { event.preventDefault(); closeHelp(); });
helpDialog.addEventListener('click', event => { if (event.target === helpDialog) { const box = helpDialog.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeHelp(); } });
const pauseDialog = document.querySelector('#pause-dialog');
function resumeGame() { void platform.continueGameplay(() => pauseDialog.close()); }
pauseDialog.querySelector('button').addEventListener('click', resumeGame);
pauseDialog.addEventListener('cancel', event => { event.preventDefault(); resumeGame(); });
document.querySelector('#retry').addEventListener('click', () => { void platform.continueGameplay(() => {
  endDrag();
  pointerInsideScene = false;
  illuminatedCube = null;
  gameAudio.reset();
  gameplay.dispose();
  gameModel.reset();
  gameSave.save(gameModel);
  rebuildStage();
  gameplay = makeGameplay();
  document.querySelector('#game-over-dialog').close();
  renderer.shadowMap.needsUpdate = true;
  resize();
  resetCamera();
  canvas.focus({ preventScroll: true });
}); });



let previousTime = performance.now();
let nextFrameAt = 0;
let elapsed = 0;
let firstFrame = true;
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden) { previousTime = now; nextFrameAt = now; return; }
  if (platform.inputBlocked) { previousTime = now; nextFrameAt = now; return; }
  const cameraMoving = Math.abs(targetYaw - yaw) > .0001 || Math.abs(targetElevation - elevation) > .0001;
  const active = dragging || gameplay.busy || cameraMoving || Boolean(illuminatedCube) || now - lastInteractionAt < 1400;
  const targetFps = document.querySelector('dialog[open]') ? 15 : active ? 60 : 30;
  if (now < nextFrameAt - .5) return;
  const interval = 1000 / targetFps;
  const behind = Math.max(0, now - nextFrameAt);
  nextFrameAt = now + interval - (behind % interval);
  const frameInterval = now - previousTime;
  const dt = THREE.MathUtils.clamp(frameInterval / 1000, 0, .05);
  previousTime = now;
  frameDiagnostics?.begin(now);
  if (!reducedMotion && !platform.paused) elapsed += dt;
  const orbitBlend = 1 - Math.exp(-dt * (reducedMotion ? 18 : 10.5));
  if (!platform.paused) {
    yaw = THREE.MathUtils.lerp(yaw, targetYaw, orbitBlend);
    elevation = THREE.MathUtils.clamp(THREE.MathUtils.lerp(elevation, targetElevation, orbitBlend), minElevation, maxElevation);
  }
  const azimuth = baseAzimuth + yaw;
  camera.position.set(focus.x + Math.sin(azimuth) * Math.cos(elevation) * orbitRadius, focus.y + Math.sin(elevation) * orbitRadius, focus.z + Math.cos(azimuth) * Math.cos(elevation) * orbitRadius);
  camera.lookAt(focus);
  const wasBusy = gameplay.busy;
  if (!platform.paused) gameplay.update(elapsed, dt);
  if (!platform.paused && !gameplay.busy && gameModel.needsExpansion) {
    endDrag(); pointerInsideScene = false; illuminatedCube = null;
    gameplay.dispose();
    gameModel.expandBoard();
    gameSave.save(gameModel);
    rebuildStage();
    gameplay = makeGameplay();
    resize();
    renderer.shadowMap.needsUpdate = true;
  }
  if (document.querySelector('dialog[open]') && activePointerId !== null) endDrag();
  updateCubeHover(dt);
  if (wasBusy || gameplay.busy || gameplay.consumeShadowUpdate()) renderer.shadowMap.needsUpdate = true;
  energyUniforms.uTime.value = elapsed;
  appearanceUniforms.uAppearanceTime.value = elapsed;
  atmosphere.update(elapsed, dt);
  glints.forEach((sprite, i) => { sprite.material.opacity = .65 + Math.sin(elapsed * .55 + i * 2) * .14; });
  renderPipeline.render(now, cameraMoving || wasBusy || gameplay.busy, active);
  frameDiagnostics?.end();
  if (performanceController.record(now, frameInterval, targetFps)) resize();
  if (firstFrame) {
    firstFrame = false;
    document.querySelector('#loading').classList.add('ready');
    setTimeout(() => { document.querySelector('#loading').hidden = true; platform.loadingFinished(); }, 900);
  }
}
requestAnimationFrame(frame);

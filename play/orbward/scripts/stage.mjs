import * as THREE from "../vendor/three.module.js";
import { addFrescoes } from "./frescoes.mjs";
import { addSummit } from "./summit.mjs";
import { createGoldRain } from "./celebration.mjs";
import { addWallReliefs } from "./wall-reliefs.mjs";

const clamp = THREE.MathUtils.clamp;

function noise(x, y) {
  const hash = (a, b) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(hash(ix, iy), hash(ix + 1, iy), u),
    THREE.MathUtils.lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), u), v);
}

function canvasTexture(width, height, paint, repeat = false) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d"), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function makeTextures() {
  function stone(kind) {
    const marble = kind === "marble" || kind === "floor";
    return canvasTexture(512, 512, (ctx, width, height) => {
      const image = ctx.createImageData(width, height);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const broad = noise(x / 72, y / 72);
        const grain = noise(x / 2.1, y / 2.1);
        const pores = noise(x * 1.4, y * 1.4);
        const fiber = kind === "wood" ? Math.sin(y * .13 + noise(x / 105, y / 65) * 5) * 3 : 0;
        const variation = (broad - .5) * 13 + (grain - .5) * 7 - (pores > .86 ? 11 : 0) + fiber;
        const vein = marble ? Math.exp(-Math.abs(Math.sin(x * .018 + y * .009 + broad * 2.5)) * 70) * 26 : 0;
        const base = marble ? [249, 250, 248] : kind === "wall" ? [232, 228, 219] : [234, 218, 188];
        const i = (y * width + x) * 4;
        let tileShade = 0, seam = 0;
        if (kind === "floor") {
          // Two diagonal grout lines form a seamless field of marble diamonds.
          const a = x + y, b = x - y;
          const mod = (n) => ((n % 256) + 256) % 256;
          const distance = Math.min(mod(a), 256 - mod(a), mod(b), 256 - mod(b)) / Math.SQRT2;
          seam = Math.max(0, 1 - distance / 1.5) * 34;
          tileShade = ((Math.floor(a / 256) + Math.floor(b / 256)) & 1) ? 5 : 0;
        }
        for (let c = 0; c < 3; c++) image.data[i + c] = base[c] + variation - vein - tileShade - seam;
        image.data[i + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
    }, true);
  }
  const sky = canvasTexture(1024, 1024, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, "#a5bfdc");
    gradient.addColorStop(.55, "#c7d9e9");
    gradient.addColorStop(1, "#e7eff5");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    for (let cloud = 0; cloud < 9; cloud++) {
      const centerX = ((cloud * .61803) % 1) * w;
      const centerY = (.25 + ((cloud * .38197) % 1) * .76) * h;
      for (let part = 0; part < 9; part++) {
        const x = centerX + (part - 4) * 28;
        const y = centerY + Math.sin(part * 2.4 + cloud) * 25;
        const radius = 45 + ((part * 7 + cloud * 3) % 5) * 9;
        const puff = ctx.createRadialGradient(x, y, 0, x, y, radius);
        puff.addColorStop(0, "#ffffff95");
        puff.addColorStop(.4, "#ffffff68");
        puff.addColorStop(1, "#ffffff00");
        ctx.fillStyle = puff;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
    }
  });
  const glow = canvasTexture(128, 128, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gradient.addColorStop(0, "#fffdf2ff");
    gradient.addColorStop(.12, "#fff3c7e0");
    gradient.addColorStop(.38, "#ffe6a442");
    gradient.addColorStop(1, "#fff0b000");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  });
  return { stone: stone("wood"), wall: stone("wall"), marble: stone("marble"), floor: stone("floor"), sky, glow };
}

export function roundedBlock(width, height, depth, bevel = .045) {
  const b = Math.min(bevel, height / 6, width / 6, depth / 6);
  const x = width / 2 - b, y = height / 2 - b, r = b;
  const shape = new THREE.Shape();
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r);
  shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y);
  shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r);
  shape.quadraticCurveTo(-x, -y, -x + r, -y);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * b, steps: 1,
    bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 4 });
  geometry.translate(0, 0, -depth / 2 + b);
  return geometry;
}

function leafGeometry() {
  const positions = [], uv = [], indices = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8, width = Math.sin(t * Math.PI) * .27;
    positions.push(-width, t, .07 * Math.sin(t * Math.PI), 0, t, .15 * Math.sin(t * Math.PI), width, t, .07 * Math.sin(t * Math.PI));
    uv.push(0, t, .5, t, 1, t);
    if (i < 8) for (let side = 0; side < 2; side++) {
      const a = i * 3 + side, b = a + 3;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Separate scene construction from WebGL so geometry and effects can also be checked in Node.
export function buildStage({ surfaces, finish, radius, wall, front, back, boxX, boxY = (box) => box.y, frescoOpacity = .2, textures = makeTextures(), reducedMotion = false, loadingManager }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#ded8cc");
  scene.fog = new THREE.Fog("#e1dacf", 58, 110);
  const reflection = textures.sky.clone();
  reflection.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = reflection;
  scene.environmentIntensity = .32;
  scene.add(new THREE.HemisphereLight("#fff9ef", "#a8a291", .95));
  const fill = new THREE.DirectionalLight("#e7f0ff", .3);
  scene.add(fill);
  const light = new THREE.DirectionalLight("#fff4df", 3.3);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  Object.assign(light.shadow.camera, { left: -wall - 5, right: wall + 5, top: 32, bottom: -32, near: .5, far: 180 });
  light.shadow.bias = -.00012;
  light.shadow.normalBias = .018;
  light.shadow.radius = 6;
  light.shadow.blurSamples = 12;
  light.shadow.intensity = .78;
  scene.add(light, light.target);

  const stone = new THREE.MeshStandardMaterial({ map: textures.stone, color: "#f3e5cf", roughness: .96, bumpMap: textures.stone, bumpScale: .055 });
  const marble = new THREE.MeshPhysicalMaterial({ map: textures.marble, roughness: .27, metalness: .025,
    clearcoat: .18, clearcoatRoughness: .3 });
  const gold = new THREE.MeshStandardMaterial({ color: "#bb9254", roughness: .32, metalness: .58 });
  function mesh(geometry, material, x, y, z, name = "") {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = object.receiveShadow = true;
    object.name = name;
    scene.add(object);
    return object;
  }
  const wallMap = (textures.wall ?? textures.stone).clone();
  wallMap.wrapS = wallMap.wrapT = THREE.RepeatWrapping;
  const roofBottom = finish.y + 10.12;
  const wallTop = finish.y + 11.05;
  wallMap.repeat.set((wall * 2 + 5) / 3.5, (wallTop + 10) / 3.5);
  const wallMaterial = new THREE.MeshStandardMaterial({ map: wallMap,
    color: "#f2eee5", roughness: .94, bumpMap: wallMap, bumpScale: .022 });
  const columnMaterial = new THREE.MeshStandardMaterial({ map: textures.marble, color: "#f1eee6", roughness: .55,
    bumpMap: textures.wall ?? textures.stone, bumpScale: .012 });
  const reliefMaterial = new THREE.MeshStandardMaterial({ color: "#d4c5af", roughness: .88,
    map: textures.wall ?? textures.stone, bumpMap: textures.wall ?? textures.stone, bumpScale: .012 });
  const wallMesh = mesh(new THREE.BoxGeometry(wall * 2 + 5, wallTop + 10, .6), wallMaterial,
    0, (wallTop - 10) / 2, -back - .31, "back-wall");
  wallMesh.castShadow = false;
  const floorMap = (textures.floor ?? textures.marble).clone();
  floorMap.wrapS = floorMap.wrapT = THREE.RepeatWrapping;
  // Extruded cap UVs are measured in metres: one image spans four metres.
  floorMap.repeat.set(.25, .25);
  const floorMaterial = new THREE.MeshPhysicalMaterial({ map: floorMap, color: "#fafaf6",
    roughness: .48, metalness: .01, clearcoat: .12, clearcoatRoughness: .4 });
  const floorGeometry = roundedBlock(wall * 2 + 20, 26, 2.4, .075);
  floorGeometry.rotateX(-Math.PI / 2);
  // One solid mesh; its top is exactly Y=0, with no overlapping second surface.
  const floor = mesh(floorGeometry, [floorMaterial, marble], 0, -1.2, 4.5, "ground");
  floor.castShadow = false;
  addFrescoes(scene, { finishY: finish.y, back, opacity: frescoOpacity, texture: textures.fresco, loadingManager });

  const shaftGeometry = new THREE.CylinderGeometry(.72, .72, 16.55, 160, 1);
  const shaftPositions = shaftGeometry.attributes.position;
  for (let i = 0; i < shaftPositions.count; i++) {
    const x = shaftPositions.getX(i), z = shaftPositions.getZ(i), radius = Math.hypot(x, z);
    if (radius < .1) continue;
    const angle = Math.atan2(z, x);
    const flute = .055 * Math.sin(angle * 10) ** 2;
    shaftPositions.setXYZ(i, x * (radius - flute) / radius, shaftPositions.getY(i), z * (radius - flute) / radius);
  }
  shaftGeometry.computeVertexNormals();
  const baseGeometry = roundedBlock(1.44, .25, 1.44, .035);
  const baseRingGeometry = new THREE.CylinderGeometry(.64, .71, .21, 64);
  const neckGeometry = new THREE.CylinderGeometry(.57, .59, .25, 48);
  const echinus = new THREE.LatheGeometry([[.57, 0], [.59, .04], [.64, .12], [.7, .23], [.72, .32]]
    .map(([x, y]) => new THREE.Vector2(x, y)), 64);
  for (const side of [-1, 1]) {
    const x = side * (wall + .72);
    for (let y = -.2; y < roofBottom - .01;) {
      const top = roofBottom - y < 20 ? roofBottom : y + 18;
      const shaftHeight = Math.max(.1, top - y - 1.45);
      mesh(baseGeometry, columnMaterial, x, y + .125, 0, "column-base");
      mesh(baseRingGeometry, columnMaterial, x, y + .36, 0, "column-molding");
      mesh(shaftGeometry, columnMaterial, x, y + .5 + shaftHeight / 2, 0, "fluted-column").scale.y = shaftHeight / 16.55;
      mesh(neckGeometry, columnMaterial, x, top - .825, 0, "column-neck");
      mesh(echinus, columnMaterial, x, top - .7, 0, "doric-capital");
      mesh(baseGeometry, columnMaterial, x, top - .225, 0, "column-abacus");
      mesh(new THREE.CylinderGeometry(.65, .65, .15, 48), columnMaterial, x, top - .075, 0);
      y = top;
    }
  }
  const summit = addSummit(scene, { finish, radius, wall, back, marble,
    gold, relief: reliefMaterial, textures, roundedBlock, leafGeometry, canvasTexture, reducedMotion, loadingManager });

  function fretBand(y, z) {
    for (let i = 0; i < 16; i++) {
      const x = -4.8 + i * .6;
      const points = [[0, 0], [0, .5], [.5, .5], [.5, .12], [.16, .12], [.16, .34], [.35, .34]]
        .map(([px, py]) => new THREE.Vector3(x + px, y + py, z));
      const curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0);
      mesh(new THREE.TubeGeometry(curve, 36, .024, 6, false), reliefMaterial, 0, 0, 0, "greek-meander");
    }
  }
  fretBand(-1.25, 17.52);
  fretBand(summit.roofY - .29, .84);

  addWallReliefs(scene, { finishY: finish.y, back, material: reliefMaterial });

  const blocks = surfaces.map((box, index) => {
    const object = mesh(roundedBlock(box.width, box.height, back - front), box.kind === "marble" ? marble : stone,
      box.x, box.y - box.height / 2, -(back + front) / 2, "platform-" + index);
    return { box, object };
  });

  const ball = mesh(new THREE.SphereGeometry(radius, 48, 32), new THREE.MeshPhysicalMaterial({
    color: "#f6f0e5", roughness: .2, metalness: .015, clearcoat: .7, clearcoatRoughness: .19
  }), 0, radius, 0, "ball");
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(radius + .11, -.035);
  for (const [x, y] of [[1.05, -.035], [1.05, -.14], [1.36, 0], [1.05, .14], [1.05, .035], [radius + .11, .035]]) arrowShape.lineTo(x, y);
  arrowShape.closePath();
  const arrow = mesh(new THREE.ExtrudeGeometry(arrowShape, { depth: .04, bevelEnabled: true, bevelSegments: 2,
    steps: 1, bevelSize: .012, bevelThickness: .012 }), gold, 0, radius, .06, "aim-arrow");
  // The aiming aid must remain readable when aimed down through the supporting ledge.
  arrow.material = gold.clone();
  arrow.material.depthTest = arrow.material.depthWrite = false;
  arrow.renderOrder = 9;

  const celebration = createGoldRain(scene, finish, textures.glow, reducedMotion);
  let previousX, previousY;
  const rotationAxis = new THREE.Vector3();
  const lightDirection = new THREE.Vector3(-4.5, 7, 13 + back).normalize();
  let shadowExtent = 0;
  return {
    scene, ball, blocks, bowl: summit.bowl, celebration,
    resetEffects() { celebration.reset(); previousX = previousY = undefined; },
    update(state, cameraY, camera) {
      const dt = clamp(state.dt ?? 0, 0, .05);
      for (const { box, object } of blocks) object.position.set(boxX(box, state.time), boxY(box, state.time) - box.height / 2, -(back + front) / 2);
      if (previousX !== undefined) {
        const dx = state.ball.x - previousX, dy = state.ball.y - previousY;
        const distance = Math.hypot(dx, dy);
        if (distance > .00001 && distance < 1) ball.rotateOnWorldAxis(rotationAxis.set(-dy, dx, 0).normalize(), distance / radius);
      }
      previousX = state.ball.x; previousY = state.ball.y;
      ball.position.set(previousX, previousY, 0);
      arrow.position.set(previousX, previousY, .06);
      arrow.rotation.z = state.angle;
      arrow.visible = Boolean(state.ball.support) && !state.won;
      // Cover the actual perspective view plus offscreen column sections that
      // cast into it. A distant light origin keeps tall columns inside the depth range.
      const halfViewHeight = camera ? Math.hypot(camera.position.x, camera.position.z)
        * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) : 14;
      const centerY = camera?.position.y ?? cameraY + 3;
      const extent = Math.max(24, halfViewHeight * 1.15 + 10);
      const lightDistance = 80 + halfViewHeight;
      if (Math.abs(extent - shadowExtent) > .001) {
        Object.assign(light.shadow.camera, { top: extent, bottom: -extent, far: lightDistance + extent + 40 });
        light.shadow.camera.updateProjectionMatrix();
        shadowExtent = extent;
      }
      light.target.position.set(0, centerY, -back);
      light.position.copy(lightDirection).multiplyScalar(lightDistance).add(light.target.position);
      light.target.updateMatrixWorld();
      fill.position.set(6, cameraY + 7, 10);
      fill.target.position.set(0, cameraY + 3, 0);
      fill.target.updateMatrixWorld();
      summit.landscape.update(dt, camera);
      celebration.update(state.won, dt, camera);
    }
  };
}

import * as T from '../vendor/three.module.js';
import { ballRadius, barrelLength, cannonPivot } from './level.js';
import { archPieces, domeProfile, gableOutline, roundTopOutline } from './physics.js';

export function randomFrom(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function paint(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function slate() {
  const texture = paint(384, 384, (ctx, w, h) => {
    const rand = randomFrom(13895);
    const grid = 7;
    const cells = Array.from({ length: grid * grid }, () => [.14 + rand() * .72, .14 + rand() * .72, rand()]);
    const pixels = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x / w) * grid + .076 * Math.sin(y / 13 + x / 27);
        const v = (y / h) * grid + .069 * Math.sin(x / 16 - y / 20);
        const tx = Math.floor(u), ty = Math.floor(v);
        let near = Infinity, next = Infinity, shade = 0;
        for (let cy = ty - 1; cy <= ty + 1; cy++) {
          for (let cx = tx - 1; cx <= tx + 1; cx++) {
            const index = ((cy + grid) % grid) * grid + (cx + grid) % grid;
            const [px, py, value] = cells[index];
            const distance = (u - cx - px) ** 2 + (v - cy - py) ** 2;
            if (distance < near) {
              next = near;
              near = distance;
              shade = value;
            } else if (distance < next) next = distance;
          }
        }
        const seam = Math.max(0, 1 - (next - near) / .069);
        const i = (y * w + x) * 4;
        const gray = 202 + (shade - .5) * 17 - seam * 20 + 5 * Math.cos(x / 18 + y / 29) + (rand() - .5) * 7;
        pixels.data[i] = gray + 4;
        pixels.data[i + 1] = gray + 3;
        pixels.data[i + 2] = gray + 10;
        pixels.data[i + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
  });
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  return texture;
}

const surface = (color, extra = {}) => new T.MeshStandardMaterial({ color, roughness: .49, ...extra });

function brushedMetal() {
  const texture = paint(512, 256, (ctx, w, h) => {
    const random = randomFrom(7243);
    ctx.fillStyle = '#e7e9ed';
    ctx.fillRect(0, 0, w, h);
    for (let line = 0; line < 570; line++) {
      const x = random() * w - 55;
      const shade = (line % 3 === 0) ? '255,253,247' : '84,105,139';
      ctx.fillStyle = `rgba(${shade},${.018 + random() * .083})`;
      ctx.fillRect(x, random() * h, 12 + random() * 160, .25 + random() * .73);
    }
  });
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  return texture;
}

function oiledMaple() {
  const texture = paint(640, 384, (ctx, w, h) => {
    const random = randomFrom(62011);
    const honey = ctx.createLinearGradient(0, 0, 0, h);
    honey.addColorStop(0, '#edd3aa');
    honey.addColorStop(.3, '#ffe9c5');
    honey.addColorStop(.61, '#f7deba');
    honey.addColorStop(1, '#f3d7b1');
    ctx.fillStyle = honey;
    ctx.fillRect(0, 0, w, h);
    for (let line = 0; line < 126; line++) {
      const y = random() * h;
      const phase = random() * 2.8;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 8; x <= w; x += 8) {
        const swell = Math.exp(-((x - 392) ** 2) / 14000 - ((y - 237) ** 2) / 2950);
        const bend = 5.5 * Math.sin(x / 131 + y / 110) + 2.3 * Math.sin(x / 75 + phase)
          + Math.tanh((y - 237) / 16) * 20 * swell;
        ctx.lineTo(x, y + bend);
      }
      ctx.strokeStyle = line % 4 === 0 ? `rgba(255,247,220,${.15 + random() * .25})` : `rgba(158,99,57,${.028 + random() * .065})`;
      ctx.lineWidth = .55 + random() * 2.4;
      ctx.stroke();
    }
  });
  texture.wrapS = texture.wrapT = T.MirroredRepeatWrapping;
  return texture;
}

export function makePalette(loading) {
  const painted = paint(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#e7e7e7';
    ctx.fillRect(0, 0, w, h);
  });
  const wood = new T.TextureLoader(loading).load('assets/toy-maple.webp', (texture) => {
    const { width, height } = painted.image;
    const ctx = painted.image.getContext('2d');
    ctx.save();
    ctx.filter = 'grayscale(1) brightness(1.28)';
    ctx.drawImage(texture.image, 0, 0, width, height);
    ctx.restore();
    painted.needsUpdate = true;
  });
  wood.colorSpace = T.SRGBColorSpace;
  wood.anisotropy = 16;
  painted.anisotropy = 16;
  wood.wrapS = wood.wrapT = painted.wrapS = painted.wrapT = T.MirroredRepeatWrapping;
  const stone = slate();
  const metal = brushedMetal();
  const maple = oiledMaple();
  const coat = (color, roughness = .56, relief = .029, map = painted) => new T.MeshPhysicalMaterial({ color, map, bumpMap: map,
    bumpScale: relief, roughness, clearcoat: .19, clearcoatRoughness: .50, vertexColors: true });
  return {
    wood: coat('#ffe4c2', .52, .047, wood), red: coat('#d23c32', .47), blue: coat('#3a61b9', .46),
    stone: surface('#807f96', { map: stone, bumpMap: stone, bumpScale: .032, roughness: .63, vertexColors: true }),
    silver: new T.MeshPhysicalMaterial({ color: '#c0ccdd', map: metal, bumpMap: metal, bumpScale: .003,
      metalness: .74, roughness: .25, clearcoat: .22, clearcoatRoughness: .27, envMapIntensity: 1.27 }),
    silverEdge: surface('#788ba9', { roughness: .35, metalness: .54 }),
    gold: new T.MeshPhysicalMaterial({ color: '#ffca64', roughness: .30, metalness: .40, clearcoat: .24, envMapIntensity: 1.12 }),
    brass: surface('#bc8050', { map: metal, roughness: .39, metalness: .44 }),
    cream: surface('#fff0cf'), silk: surface('#b52d42', { roughness: .75, side: T.DoubleSide }),
    flagRed: surface('#d7352e', { roughness: .58, side: T.DoubleSide }),
    navy: surface('#294b91', { roughness: .42 }),
    enamel: new T.MeshPhysicalMaterial({ color: '#365eaf', roughness: .39, clearcoat: .43, clearcoatRoughness: .37 }),
    cannonWood: new T.MeshPhysicalMaterial({ color: '#dba365', map: maple, bumpMap: maple, bumpScale: .009,
      roughness: .5, clearcoat: .20, clearcoatRoughness: .43 }),
    cannonTrim: surface('#d39140', { roughness: .43, metalness: .31 }),
    cannonGold: new T.MeshPhysicalMaterial({ color: '#ffc64d', roughness: .32, metalness: .34, clearcoat: .25, clearcoatRoughness: .35 }),
    wheels: new T.MeshPhysicalMaterial({ color: '#c44646', roughness: .44, clearcoat: .29, clearcoatRoughness: .42 }),
    wheelFace: surface('#d65c51', { roughness: .47 }), dark: surface('#262436', { roughness: .56 }),
    ball: surface('#5e6f8d', { map: metal, roughness: .24, metalness: .68 }), face: surface('#efb581', { roughness: .65 }),
    beard: coat('#673629'), hair: coat('#50292b'), cheeks: surface('#d76e54'), gem: surface('#d72b48', { roughness: .21 }),
    jade: coat('#438354'), moss: coat('#568239'), violet: coat('#8649bb', .5), amber: coat('#eca026', .49),
    yellow: coat('#f6bc28', .46), umber: coat('#995629', .54), plankShade: coat('#763b20', .56),
    gateOak: coat('#a76336', .52),
    limestone: surface('#bab3a9', { map: stone, bumpMap: stone, bumpScale: .018, roughness: .69, vertexColors: true }),
    hemp: surface('#a67442', { roughness: .86 }),
    glass: new T.MeshPhysicalMaterial({ color: '#55a7d8', roughness: .24, clearcoat: .87, metalness: .06 }),
    paleGlass: new T.MeshPhysicalMaterial({ color: '#7ec5dd', roughness: .25, clearcoat: .86, metalness: .06 }),
    lanternGlass: surface('#ffd66d', { emissive: '#ffc151', emissiveIntensity: .76, roughness: .24 }),
  };
}

const rounded = new Map();
export function roundedBlock(w, h, d, radius = .055, grainAlongLength = false) {
  const key = [w, h, d, radius, grainAlongLength].join('/');
  if (rounded.has(key)) return rounded.get(key);
  const geometry = new T.BoxGeometry(1, 1, 1, 6, 6, 6).toNonIndexed();
  const positions = geometry.attributes.position;
  const normals = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  const color = new T.Float32BufferAttribute(new Float32Array(positions.count * 3), 3);
  const extents = new T.Vector3(w, h, d).multiplyScalar(.5);
  const inner = extents.clone().addScalar(-radius);
  const point = new T.Vector3();
  const edge = new T.Vector3();
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).multiplyScalar(2);
    edge.copy(point).clampScalar(-.999, .999);
    // Concentrate vertices in the rounded corners while leaving wide faces flat.
    for (const axis of ['x', 'y', 'z']) {
      const value = point[axis];
      const abs = Math.abs(value);
      edge[axis] = Math.sign(value) * Math.min(1, abs * 3) * inner[axis];
      point[axis] = Math.sign(value) * Math.max(0, 1.5 * abs - .5);
    }
    point.normalize();
    normals.setXYZ(i, point.x, point.y, point.z);
    edge.addScaledVector(point, radius);
    positions.setXYZ(i, edge.x, edge.y, edge.z);
    const side = geometry.groups.findIndex((group) => i >= group.start && i < group.start + group.count);
    const u = side < 2 ? edge.z : edge.x;
    const v = side === 2 || side === 3 ? edge.z : edge.y;
    const longFace = grainAlongLength && side >= 4 && w > h * 1.55;
    uv.setXY(i, (longFace ? v : u) * .57 + .5, (longFace ? u : v) * .57 + .5);
    const bottom = .5 + edge.y / h;
    const bevel = 1 - Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z));
    const shade = .80 + bottom * .20 - bevel * .085;
    color.setXYZ(i, shade, shade, shade);
  }
  geometry.setAttribute('color', color);
  geometry.computeBoundingSphere();
  rounded.set(key, geometry);
  return geometry;
}

const sphere = new T.SphereGeometry(1, 24, 18);
const toruses = new Map();

export function place(parent, geometry, material, x = 0, y = 0, z = 0) {
  if (material.vertexColors && !geometry.hasAttribute('color')) {
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const positions = geometry.getAttribute('position');
    const tint = new T.Float32BufferAttribute(new Float32Array(positions.count * 3), 3);
    const height = Math.max(.001, max.y - min.y);
    for (let i = 0; i < positions.count; i++) {
      const shade = .87 + .13 * (positions.getY(i) - min.y) / height;
      tint.setXYZ(i, shade, shade, shade);
    }
    geometry.setAttribute('color', tint);
  }
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function bead(parent, material, x, y, z, sx, sy = sx, sz = sx) {
  const mesh = place(parent, sphere, material, x, y, z);
  mesh.scale.set(sx, sy, sz);
  return mesh;
}

function ring(parent, material, radius, tube, x, y, z) {
  const key = `${radius}/${tube}`;
  if (!toruses.has(key)) toruses.set(key, new T.TorusGeometry(radius, tube, 10, 36));
  return place(parent, toruses.get(key), material, x, y, z);
}

function traceOutline(path, points) {
  points.forEach(([x, y], i) => i === 0 ? path.moveTo(x, y) : path.lineTo(x, y));
  path.closePath();
  return path;
}

function outline(points, depth, bevel, holes = []) {
  const shape = traceOutline(new T.Shape(), points);
  shape.holes = holes.map((hole) => traceOutline(new T.Path(), hole));
  const geometry = new T.ExtrudeGeometry(shape, {
    depth: Math.max(.002, depth - 2 * bevel), bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 12,
  });
  geometry.translate(0, 0, -depth / 2 + bevel);
  return geometry;
}

function archOutline(spec, bevel) {
  const { h, w } = spec;
  const wedges = archPieces(spec).slice(1, -1);
  const curve = [...wedges.map((wedge) => wedge[0]), wedges.at(-1)[1]];
  const left = -w / 2 + bevel;
  const right = w / 2 - bevel;
  const top = h / 2 - bevel;
  const bottom = -h / 2 + bevel;
  return [[left, top], [left, bottom], ...curve.map(([x, y]) => [x, Math.max(bottom, y)]), [right, bottom], [right, top]];
}

function starPoints(outer, inner, tips = 5) {
  return Array.from({ length: tips * 2 }, (_, i) => {
    const angle = Math.PI / 2 + i * Math.PI / tips;
    const radius = i % 2 ? inner : outer;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  });
}

const flagPieces = [];
const windmillRotors = new Set();

function flag(parent, mat, x, y, z, scale = 1) {
  const group = new T.Group();
  group.position.set(x, y, z);
  group.scale.setScalar(scale);
  parent.add(group);
  place(group, new T.CylinderGeometry(.022, .027, .77, 14), mat.gold, 0, .385, 0);
  bead(group, mat.gold, 0, .792, 0, .047);
  const cloth = new T.PlaneGeometry(.53, .23, 12, 4);
  const position = cloth.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const tip = Math.max(0, (position.getX(i) - .20) / .065);
    const notch = .091 * tip * (1 - Math.abs(position.getY(i)) / .115);
    position.setX(i, position.getX(i) - notch);
  }
  const mesh = place(group, cloth, mat.flagRed, .265, .62);
  mesh.castShadow = false;
  flagPieces.push({ mesh, base: cloth.attributes.position.array.slice(), phase: x * 3.3 });
}

export function animateToys(time) {
  for (const { mesh, base, phase } of flagPieces) {
    const position = mesh.geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const x = base[i * 3];
      const flex = (x + .265) / .53;
      const wave = Math.sin(flex * 5 - time * 5 + phase);
      position.setXYZ(i, x, base[i * 3 + 1] * (1 - .45 * flex) - .05 * flex + wave * flex * .045, wave * flex * .10);
    }
    position.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }
  for (const rotor of windmillRotors) rotor.rotation.z = Math.PI / 4 - time * .34;
}

function pennant(group, mat, x, z, crown = false) {
  const shape = [[-.26, .16], [-.26, -.61], [0, -.47], [.26, -.61], [.26, .16]];
  const border = place(group, outline(shape, .025, .013), mat.gold, x, 0, z);
  border.rotation.x = -.08;
  const cloth = place(group, outline(shape.map(([px, py]) => [px * .86, py * .91 + .015]), .014, .006), mat.silk, x, 0, z + .022);
  cloth.rotation.x = -.08;
  const emblem = crown
    ? [[-.108, -.061], [-.132, .070], [-.067, .023], [0, .105], [.067, .023], [.132, .070], [.108, -.061]]
    : starPoints(.123, .055);
  place(group, outline(emblem, .02, .013), mat.gold, x, -.16, z + .043);
}

function king(group, mat) {
  const box = (w, h, d, material, x, y, z, bevel = .044) => place(group, roundedBlock(w, h, d, bevel), material, x, y, z);
  box(.58, .13, .54, mat.brass, 0, -.47, 0);
  for (const side of [-1, 1]) box(.23, .13, .26, mat.hair, side * .147, -.353, .125);
  const cloak = place(group, new T.CylinderGeometry(.22, .32, .45, 24), mat.red, 0, -.115, -.025);
  cloak.scale.z = .80;
  box(.52, .105, .43, mat.gold, 0, -.299, -.013);
  box(.41, .073, .075, mat.cream, 0, .043, .17);
  box(.068, .26, .046, mat.cream, 0, -.088, .175, .017);
  bead(group, mat.gold, 0, -.04, .208, .035);
  bead(group, mat.gold, 0, -.14, .208, .029);
  bead(group, mat.hair, 0, .266, -.037, .264, .245, .207);
  bead(group, mat.face, 0, .246, .026, .24, .222, .201);
  bead(group, mat.beard, 0, .11, .075, .232, .148, .185);
  for (const side of [-1, 1]) {
    bead(group, mat.face, side * .239, .226, .069, .066, .085, .052);
    bead(group, mat.cheeks, side * .162, .19, .177, .05, .039, .04);
    bead(group, mat.cream, side * .088, .267, .199, .057, .067, .031);
    bead(group, mat.hair, side * .088 + .006, .264, .223, .031, .045, .017);
    bead(group, mat.cream, side * .088 + .015, .285, .235, .010);
    bead(group, mat.hair, side * .091, .345, .201, .059, .017, .023).rotation.z = side * -.15;
    bead(group, mat.hair, side * .069, .167, .231, .094, .039, .042).rotation.z = side * -.32;
    bead(group, mat.red, side * .259, -.08, .021, .09, .159, .081).rotation.z = side * -.32;
    bead(group, mat.face, side * .295, -.184, .068, .073, .071, .076);
  }
  bead(group, mat.face, 0, .215, .232, .062, .064, .053);
  bead(group, mat.cream, 0, .115, .25, .067, .020, .015);
  const crown = place(group, new T.CylinderGeometry(.247, .222, .093, 30, 1, true), mat.gold, 0, .444, 0);
  crown.material = mat.gold.clone();
  crown.material.side = T.DoubleSide;
  ring(group, mat.brass, .224, .013, 0, .399, 0).rotation.x = Math.PI / 2;
  for (let i = 0; i < 7; i++) {
    const a = 2 * Math.PI * i / 7;
    const tall = i === 0 ? .161 : .122;
    const tip = place(group, outline([[-.11, -.023], [0, tall], [.11, -.023]], .04, .01), mat.gold,
      Math.sin(a) * .223, .475, Math.cos(a) * .223);
    tip.rotation.y = a;
    bead(group, mat.gold, Math.sin(a) * .223, .475 + tall, Math.cos(a) * .223, .021);
  }
  bead(group, mat.gem, 0, .487, .247, .044, .048, .022);
  const scepter = place(group, new T.CylinderGeometry(.025, .027, .56, 16), mat.gold, -.313, -.009, .11);
  scepter.rotation.z = .10;
  bead(group, mat.gold, -.342, .283, .11, .058);
  bead(group, mat.gem, -.343, .33, .11, .032);
}

function sentryHelmet(group, mat) {
  const profile = [[.255, .305], [.260, .332], [.253, .366], [.232, .407], [.200, .450],
    [.159, .486], [.107, .515], [.051, .531], [0, .535]];
  const dome = place(group, new T.LatheGeometry(profile.map(([radius, y]) => new T.Vector2(radius, y)), 40), mat.silver, 0, 0, -.021);
  dome.scale.z = .92;
  const rim = ring(group, mat.silverEdge, .254, .013, 0, .322, -.013);
  rim.rotation.x = Math.PI / 2;
  rim.scale.y = .94;

  const frame = [[-.242, .288], [-.229, .333], [-.146, .355], [0, .364], [.146, .355], [.229, .333],
    [.242, .288], [.231, .246], [.195, .209], [.118, .216], [.052, .224], [0, .211],
    [-.052, .224], [-.118, .216], [-.195, .209], [-.231, .246]];
  const eye = [[.033, .242], [.109, .232], [.177, .242], [.198, .261], [.172, .281], [.095, .293], [.033, .285]];
  const visor = outline(frame, .033, .008, [eye, eye.map(([x, y]) => [-x, y])]);
  const vertices = visor.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    vertices.setZ(i, vertices.getZ(i) + .263 - 1.62 * vertices.getX(i) ** 2);
  }
  visor.computeVertexNormals();
  const hingeY = .317;
  const hingeZ = .202;
  visor.translate(0, -hingeY, -hingeZ);
  const mask = place(group, visor, mat.silver, 0, hingeY, hingeZ);
  mask.name = 'Sentry visor';
  mask.rotation.x = -1.06;

  const cheek = [[-.043, .056], [.035, .052], [.048, -.012], [.034, -.074], [0, -.113], [-.035, -.071], [-.043, -.021]];
  for (const side of [-1, 1]) {
    const points = cheek.map(([x, y]) => [side * x, y]);
    const plate = place(group, outline(points, .034, .010), mat.silver, side * .216, .224, .154);
    plate.rotation.set(.04, side * .68, side * -.15);
    bead(group, mat.silverEdge, side * .211, hingeY, hingeZ - .005, .027, .027, .017);
    bead(group, mat.gold, side * .211, hingeY + .001, hingeZ + .009, .016, .016, .013);
  }

  const crest = place(group, outline([[-.049, .025], [.049, .025], [.043, -.016], [0, -.046], [-.043, -.016]], .026, .009),
    mat.gold, 0, .426, .191);
  crest.rotation.x = -.42;
  bead(group, mat.blue, 0, .530, -.027, .079, .105, .092).rotation.z = -.26;
}

function sentry(group, mat) {
  const paint = mat.blue;
  const box = (w, h, d, finish, x, y, z, bevel = .042) => place(group, roundedBlock(w, h, d, bevel), finish, x, y, z);
  box(.59, .108, .53, mat.cannonWood, 0, -.48, 0);
  for (const side of [-1, 1]) {
    box(.20, .14, .31, mat.hair, side * .145, -.366, .046);
    bead(group, mat.red, side * .263, -.047, .015, .096, .14, .087).rotation.z = side * -.38;
    bead(group, mat.face, side * .296, -.150, .058, .066);
  }
  const tunic = place(group, new T.CylinderGeometry(.221, .286, .422, 26), paint, 0, -.12, -.025);
  tunic.scale.z = .81;
  box(.49, .071, .432, mat.beard, 0, -.254, -.012, .024);
  box(.106, .079, .031, mat.gold, 0, -.25, .223, .021);
  bead(group, mat.face, 0, .210, .025, .235, .225, .207);
  bead(group, mat.face, 0, .191, .225, .054, .045, .043);
  for (const side of [-1, 1]) {
    bead(group, mat.face, side * .217, .204, .044, .058, .076, .052);
    bead(group, mat.hair, side * .082, .248, .205, .024, .033, .021);
    bead(group, mat.cream, side * .082 + .007, .261, .223, .009);
    bead(group, mat.cheeks, side * .145, .169, .173, .045, .033, .029);
  }
  bead(group, mat.beard, 0, .135, .202, .058, .018, .021);
  sentryHelmet(group, mat);
  const spear = new T.Group();
  spear.position.set(-.309, -.11, .136);
  spear.rotation.z = .075;
  group.add(spear);
  place(spear, new T.CylinderGeometry(.021, .024, .84, 16), mat.cannonWood, 0, .092);
  place(spear, outline([[-.045, -.095], [0, .115], [.045, -.095]], .032, .008), mat.silver, 0, .57);
  const shield = new T.Group();
  shield.position.set(.248, -.144, .198);
  shield.rotation.set(-.16, -.19, -.12);
  group.add(shield);
  const shieldOutline = [[-.16, .15], [.16, .15], [.153, -.014], [.098, -.136], [0, -.194], [-.098, -.133], [-.153, -.016]];
  place(shield, outline(shieldOutline, .04, .018), mat.silver);
  place(shield, outline(shieldOutline.map(([x, y]) => [x * .81, y * .82]), .025, .01), paint, 0, 0, .030);
  place(shield, outline(starPoints(.073, .034), .012, .007), mat.gold, 0, -.006, .053);
}

function windmill(group, mat, depth) {
  const rotor = new T.Group();
  rotor.position.set(0, -.62, depth / 2 + .15);
  group.add(rotor);
  for (let i = 0; i < 4; i++) {
    const sail = new T.Group();
    sail.rotation.z = i * Math.PI / 2;
    rotor.add(sail);
    place(sail, roundedBlock(.55, 1.74, .148, .045), mat.wood, 0, .96, 0);
    for (const x of [-.195, .195]) place(sail, roundedBlock(.04, 1.65, .027, .012), mat.cannonWood, x, .96, .077);
  }
  place(rotor, new T.CylinderGeometry(.223, .247, .153, 32), mat.yellow, 0, 0, .090).rotation.x = Math.PI / 2;
  bead(rotor, mat.gold, 0, 0, .172, .092, .092, .033);
  windmillRotors.add(rotor);
}

function miller(group, mat) {
  const box = (w, h, d, material, x, y, z, bevel = .039) =>
    place(group, roundedBlock(w, h, d, bevel), material, x, y, z);
  for (const side of [-1, 1]) {
    box(.24, .16, .35, mat.hair, side * .142, -.46, .02);
    bead(group, mat.blue, side * .247, -.11, -.005, .09, .15, .082).rotation.z = -.18 * side;
    bead(group, mat.face, side * .27, -.23, .042, .07);
  }
  place(group, new T.CylinderGeometry(.19, .267, .45, 32), mat.blue, 0, -.19).scale.z = .79;
  box(.33, .28, .045, mat.cream, 0, -.23, .203);
  for (const side of [-1, 1]) box(.054, .18, .034, mat.cream, side * .106, -.058, .182, .014);
  bead(group, mat.face, 0, .183, .016, .230, .222, .199);
  for (const side of [-1, 1]) {
    bead(group, mat.face, side * .221, .174, .026, .062, .074, .055);
    bead(group, mat.hair, side * .082, .224, .20, .026, .031, .021);
    bead(group, mat.beard, side * .067, .118, .205, .088, .040, .043).rotation.z = side * .22;
  }
  bead(group, mat.face, 0, .16, .225, .052, .047, .045);
  place(group, new T.CylinderGeometry(.317, .323, .046, 44), mat.beard, 0, .336, 0);
  bead(group, mat.umber, 0, .357, 0, .229, .157, .212);
  ring(group, mat.cannonTrim, .216, .018, 0, .365, 0).rotation.x = Math.PI / 2;
}

function barrelModel(group, { radius, h }, mat) {
  const profile = [[0, -.50], [.78, -.50], [.82, -.46], [.95, -.26], [1, 0], [.95, .26], [.82, .46], [.80, .50], [0, .50]];
  const geometry = new T.LatheGeometry(profile.map(([x, y]) => new T.Vector2(x * radius, y * h)), 48);
  place(group, geometry, mat.umber);
  for (let stave = 0; stave < 12; stave++) {
    const angle = stave * Math.PI / 6;
    const path = new T.CatmullRomCurve3(profile.slice(1, -1).map(([x, y]) => new T.Vector3(
      Math.sin(angle) * (x * radius + .002), y * h, Math.cos(angle) * (x * radius + .002),
    )));
    place(group, new T.TubeGeometry(path, 12, .007, 4, false), mat.plankShade);
  }
  for (const side of [-1, 1]) {
    const band = new T.CylinderGeometry(radius * (side < 0 ? .96 : .915), radius * (side < 0 ? .915 : .96), .069, 48, 1, true);
    place(group, band, mat.brass, 0, side * h * .34);
  }
}

function crateFront(group, { w, h, d }, mat) {
  const z = d / 2;
  place(group, roundedBlock(w * .86, h * .84, .041, .017), mat.plankShade, 0, 0, z + .002);
  for (const side of [-1, 1]) {
    place(group, roundedBlock(w * .19, h * .82, .055, .019), mat.cannonWood, side * w * .38, 0, z + .03);
    place(group, roundedBlock(w * .82, h * .15, .057, .020, true), mat.cannonWood, 0, side * h * .36, z + .03);
    place(group, roundedBlock(w * .085, h * .94, .057, .016), mat.cannonTrim, 0, 0, z + .03).rotation.z = side * .73;
  }
}

function roofPlanks(group, { w, h, d }, mat) {
  for (const ratio of [.30, .60]) {
    const width = w * (1 - ratio) - .076;
    place(group, roundedBlock(width, .010, .011, .004, true), mat.plankShade, 0, h * (ratio - .5), d / 2 - .004);
  }
}

function archStones(group, { radius, h, d, ashlar }, mat) {
  const doorway = ashlar === 'doorway';
  const count = doorway ? 11 : 9;
  const outer = doorway ? h - .017 : radius + .24;
  const sector = Math.PI / count;
  for (let i = 0; i < count; i++) {
    const from = i * sector + .015;
    const to = (i + 1) * sector - .015;
    const inner = radius + .012;
    const point = (r, angle) => [r * Math.cos(angle), -h / 2 + r * Math.sin(angle)];
    const stone = [point(inner, from), point(outer, from), point(outer, to), point(inner, to)];
    place(group, outline(stone, .052, doorway ? .008 : .011), mat.limestone, 0, 0, d / 2 + .014);
  }
}

function gateJamb(group, { h, d, jambSide }, mat) {
  place(group, roundedBlock(.137, h - .015, .48, .015), mat.limestone, -jambSide * .214, 0, d / 2 - .15);
}

function doubleGate(group, { w, h, d }, mat) {
  const halfWidth = w / 2 - .023;
  const rise = halfWidth;
  const springline = h / 2 - rise - .020;
  const bottom = -h / 2 + .025;
  const front = d / 2;
  const gap = .012;
  const boardWidth = (halfWidth - gap) / 4;
  const casing = roundTopOutline({ w: w + .09, h: h + .05 });
  const opening = roundTopOutline({ w: w - .10, h: h - .065 });
  place(group, outline(casing, .037, .010, [opening]), mat.umber, 0, .025, front - .026);

  for (const side of [-1, 1]) {
    for (let board = 0; board < 4; board++) {
      const start = gap + boardWidth * board + .004;
      const end = gap + boardWidth * (board + 1) - .004;
      const curvedTop = Array.from({ length: 10 }, (_, i) => {
        const x = end - (end - start) * i / 9;
        return [side * x, springline + rise * Math.sqrt(1 - (x / halfWidth) ** 2)];
      });
      const grain = board % 2 ? mat.gateOak : mat.umber;
      place(group, outline([[side * start, bottom], [side * end, bottom], ...curvedTop], .032, .005), grain, 0, 0, front);
    }
    for (const y of [-.51, .21]) {
      const x = side * w * .325;
      place(group, roundedBlock(.32, .062, .033, .013, true), mat.brass, x, y, front + .027);
      for (const offset of [-.105, .105]) bead(group, mat.gold, x + offset, y, front + .053, .021, .021, .012);
    }
    const handleX = side * .135;
    bead(group, mat.cannonTrim, handleX, -.025, front + .037, .061, .068, .024);
    ring(group, mat.gold, .055, .012, handleX, -.062, front + .072);
    bead(group, mat.brass, handleX, -.010, front + .070, .023);
  }
}

function gateDoor(group, { w, h, d }, mat) {
  const count = 8;
  const stave = w / count;
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * stave;
    const normalized = (Math.abs(x) + stave / 2) / (w / 2);
    const height = h - w / 2 + w / 2 * Math.sqrt(Math.max(0, 1 - normalized ** 2));
    place(group, roundedBlock(stave - .012, height, .032, .013), i % 3 === 1 ? mat.cannonWood : mat.umber,
      x, (height - h) / 2, d / 2);
  }
  for (const side of [-1, 1]) {
    ring(group, mat.brass, .061, .016, side * .109, -.04, d / 2 + .036);
    bead(group, mat.gold, side * .109, .017, d / 2 + .036, .023);
  }
}

function masonryDrum(group, { radius, h, y, color }, mat) {
  const count = 10;
  const increment = Math.PI * 2 / count;
  const offset = y * .58 % increment;
  for (let i = 0; i < count; i++) {
    const material = i % 3 === 0 ? mat.wood : mat[color];
    const band = new T.CylinderGeometry(radius + .010, radius + .010, h * .966, 5, 1, true,
      i * increment + offset + .014, increment - .028);
    place(group, band, material);
  }
}

function trainToy(group, { w, h, d, toy }, mat) {
  const base = -h / 2;
  const engine = toy === 'engine';
  const red = engine ? mat.red : mat.blue;
  const box = (width, height, depth, material, x, y, z, bevel = .038) =>
    place(group, roundedBlock(width, height, depth, bevel), material, x, base + y, z);
  box(w, .161, d * .9, red, 0, .223, 0);
  box(w * .94, .055, d * .91, mat.gold, 0, .304, 0, .023);
  const axles = engine ? [-.40, -.03, .37] : [-.23, .23];
  for (const x of axles) for (const sign of [-1, 1]) {
    const axle = sign * .219;
    place(group, new T.CylinderGeometry(.119, .119, .074, 28), mat.cannonTrim, x, base + .120, axle).rotation.x = Math.PI / 2;
    place(group, new T.CylinderGeometry(.087, .087, .021, 28), mat.gold, x, base + .120, sign * .253).rotation.x = Math.PI / 2;
    bead(group, mat.wood, x, base + .120, sign * .266, .035, .035, .014);
  }
  if (engine) {
    box(.371, .379, .458, mat.blue, -.359, .49, 0, .043);
    box(.455, .105, .512, mat.gold, -.366, .735, 0, .039);
    for (const sign of [-1, 1]) box(.158, .131, .031, mat.navy, -.364, .577, sign * .231, .014);
    place(group, new T.CylinderGeometry(.172, .190, .69, 36), mat.red, .217, base + .475).rotation.z = -Math.PI / 2;
    place(group, new T.CylinderGeometry(.16, .17, .05, 36), mat.cannonTrim, .546, base + .475).rotation.z = -Math.PI / 2;
    place(group, new T.CylinderGeometry(.063, .071, .144, 24), mat.gold, .38, base + .678);
    bead(group, mat.cream, .574, base + .494, 0, .029, .054, .054);
  } else {
    box(w * .91, .218, d * .91, mat.blue, 0, .402, 0);
    box(w * .94, .065, d * .95, mat.gold, 0, .537, 0, .021);
    box(w * .72, .027, d * .62, mat.wood, 0, .571, 0, .011);
  }
}

function spruceToy(group, { h, w }, mat) {
  const floor = -h / 2;
  place(group, new T.CylinderGeometry(.25, .29, .12, 40), mat.cannonWood, 0, floor + .06);
  place(group, new T.CylinderGeometry(.109, .128, .31, 30), mat.umber, 0, floor + .225);
  for (const [index, [height, radius]] of [[.22, .46], [.43, .37], [.64, .28]].entries()) {
    const profile = [[0, 0], [.87, 0], [.99, .025], [1, .067], [.81, .16], [.52, .30], [.18, .42], [0, .49]];
    place(group, new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r * radius * w / .92, y)), 42),
      index % 2 === 0 ? mat.jade : mat.moss, 0, floor + height);
  }
}

function horseToy(group, { h }, mat) {
  const floor = -h / 2;
  const rail = [[-.55, .14], [-.42, .075], [-.18, .035], [.18, .035], [.42, .075], [.55, .14],
    [.53, .21], [.39, .15], [.18, .115], [-.18, .115], [-.39, .15], [-.53, .21]];
  const profile = [[-.35, .11], [-.23, .11], [-.12, .33], [.17, .34], [.27, .12], [.37, .12], [.32, .44],
    [.46, .33], [.49, .43], [.33, .55], [.13, .56], [-.05, .57], [-.21, .73], [-.22, .88],
    [-.315, .85], [-.36, .76], [-.47, .72], [-.48, .61], [-.35, .54], [-.27, .59], [-.25, .45]];
  for (const side of [-1, 1]) {
    place(group, outline(rail, .13, .029), mat.red, 0, floor, side * .18);
    bead(group, mat.hair, -.348, floor + .703, side * .143, .024);
    bead(group, mat.gold, -.267, floor + .616, side * .159, .035);
  }
  place(group, outline(profile, .275, .036), mat.wood, 0, floor);
  place(group, roundedBlock(.28, .10, .34, .044), mat.blue, .025, floor + .564);
  place(group, new T.CylinderGeometry(.030, .030, .43, 16), mat.cannonWood, -.281, floor + .73).rotation.x = Math.PI / 2;
}

function ringStackToy(group, { h }, mat) {
  const floor = -h / 2;
  place(group, new T.CylinderGeometry(.303, .345, .095, 40), mat.wood, 0, floor + .05);
  place(group, new T.CylinderGeometry(.064, .076, .70, 24), mat.wood, 0, floor + .37);
  for (const [i, color] of ['red', 'blue', 'moss', 'yellow'].entries()) {
    ring(group, mat[color], .241 - i * .039, .067, 0, floor + .157 + i * .132, 0).rotation.x = Math.PI / 2;
  }
  bead(group, mat.red, 0, floor + .72, 0, .060);
}

function glazedFanlight(group, { w, h, d }, mat) {
  const front = d / 2;
  const outer = roundTopOutline({ w: w - .078, h: h - .078 });
  const innerSpec = { w: w - .27, h: h - .258 };
  const inner = roundTopOutline(innerSpec);
  place(group, outline(inner, .036, .013), mat.paleGlass, 0, 0, front + .006);
  place(group, outline(outer, .10, .019, [inner]), mat.cannonWood, 0, 0, front + .022);
  place(group, outline(roundTopOutline({ w: w - .16, h: h - .15 }), .034, .008, [inner]),
    mat.wood, 0, 0, front + .067);

  const radius = innerSpec.w / 2;
  const springline = innerSpec.h / 2 - radius;
  const hub = springline + .075;
  for (const angle of [Math.PI * .18, Math.PI * .34, Math.PI * .50, Math.PI * .66, Math.PI * .82]) {
    const x = (radius - .022) * Math.cos(angle);
    const y = springline + (radius - .028) * Math.sin(angle);
    const spoke = place(group, roundedBlock(Math.hypot(x, y - hub), .043, .044, .012, true),
      mat.cannonTrim, x / 2, (y + hub) / 2, front + .055);
    spoke.rotation.z = Math.atan2(y - hub, x);
  }
  bead(group, mat.cannonGold, 0, hub, front + .085, .082, .066, .024);
}

function framedGlass(group, { w, h, d }, mat) {
  const front = d / 2;
  const paneWidth = (w - .30) / 3;
  const paneHeight = (h - .23) / 2;
  for (let column = -1; column <= 1; column++) {
    for (const row of [-1, 1]) {
      const tint = row > 0 && column < 1 ? mat.paleGlass : mat.glass;
      place(group, roundedBlock(paneWidth - .032, paneHeight - .037, .049, .020),
        tint, paneWidth * column, paneHeight / 2 * row, front + .008);
    }
  }
  for (const side of [-1, 1]) {
    place(group, roundedBlock(.105, h * .92, .115, .033), mat.cannonWood, side * (w / 2 - .094), 0, front);
    place(group, roundedBlock(w * .94, .106, .117, .030, true), mat.wood, 0, side * (h / 2 - .075), front + .032);
    place(group, roundedBlock(.036, h * .82, .057, .011), mat.cannonTrim, side * paneWidth / 2, 0, front + .035);
    for (const y of [-.37, .37]) bead(group, mat.cannonGold, side * (w / 2 - .094), y, front + .062, .024, .024, .011);
  }
  place(group, roundedBlock(w * .86, .044, .061, .014, true), mat.cannonTrim, 0, 0, front + .037);
}

function windowGrid(group, { w, h, d }, mat) {
  const front = d / 2 + .012;
  for (const x of [-.46, -.154, .154, .46]) {
    place(group, roundedBlock(Math.abs(x) > .3 ? .073 : .034, h * .91, .053, .012),
      Math.abs(x) > .3 ? mat.wood : mat.navy, x * w, 0, front);
  }
  for (const y of [-.45, 0, .45]) {
    place(group, roundedBlock(w * .93, y ? .073 : .041, .053, .012, true),
      y ? mat.wood : mat.navy, 0, y * h, front);
  }
}

function lantern(group, { w, h, d, lanternSide }, mat) {
  const reach = lanternSide * (w / 2 + .30);
  const z = d * .27;
  place(group, roundedBlock(.47, .12, .16, .030, true), mat.wood, reach - lanternSide * .18, h * .43, z);
  place(group, new T.CylinderGeometry(.018, .018, .17, 12), mat.brass, reach, h * .43 - .15, z);
  lanternBody(group, mat, reach, h * .43 - .35, z);
}

function lanternBody(group, mat, x, y, z) {
  const body = new T.Group();
  body.position.set(x, y, z);
  group.add(body);
  place(body, roundedBlock(.168, .23, .168, .038), mat.lanternGlass);
  for (const side of [-1, 1]) {
    place(body, roundedBlock(.222, .064, .217, .024), mat.brass, 0, .127 * side, 0);
    for (const front of [-1, 1]) {
      place(body, roundedBlock(.029, .23, .029, .011), mat.brass, .079 * side, 0, .079 * front);
    }
  }
  return body;
}

function gateLantern(group, { h }, mat) {
  const top = h / 2;
  place(group, roundedBlock(.32, .087, .32, .026), mat.brass, 0, top, 0);
  const body = lanternBody(group, mat, 0, top + .26, 0);
  body.scale.setScalar(1.42);
  place(body, new T.CylinderGeometry(.039, .151, .090, 4), mat.brass, 0, .197).rotation.y = Math.PI / 4;
  ring(body, mat.gold, .031, .009, 0, .267, 0);
}

export function modelFor(spec, mat) {
  const group = new T.Group();
  const { color, type, w, h, d, radius } = spec;
  switch (spec.toy) {
    case 'engine':
    case 'wagon': trainToy(group, spec, mat); return group;
    case 'tree': spruceToy(group, spec, mat); return group;
    case 'horse': horseToy(group, spec, mat); return group;
    case 'rings': ringStackToy(group, spec, mat); return group;
  }
  let geometry;
  switch (type) {
    case 'figure':
      if (spec.role === 'king') king(group, mat);
      else if (spec.role === 'miller') miller(group, mat);
      else sentry(group, mat);
      return group;
    case 'ball': bead(group, mat.ball, 0, 0, 0, ballRadius); return group;
    case 'arch': {
      const bevel = Math.min(.035, (h - radius) / 4, (w / 2 - radius) / 3);
      geometry = outline(archOutline(spec, bevel), d, bevel);
      break;
    }
    case 'gable': geometry = outline(gableOutline({ w: w - .07, h: h - .07, peak: spec.peak }), d, .037); break;
    case 'round-top': geometry = outline(roundTopOutline({ w: w - .056, h: h - .056 }), d, .029); break;
    case 'frame':
      for (const { w, h, d, x, y, z, angle } of spec.members) {
        place(group, roundedBlock(w, h, d, .047, true), mat.wood, x, y, z).rotation.z = angle;
      }
      return group;
    case 'column':
      if (spec.barrel) {
        barrelModel(group, spec, mat);
        return group;
      }
      geometry = new T.CylinderGeometry(radius * .992, radius, h, 48, 2);
      break;
    case 'cone': {
      const profile = [[0, -.49], [.93, -.49], [1, -.44], [.98, -.39], [.76, -.06], [.51, .19], [.23, .38], [.055, .5], [0, .51]];
      geometry = new T.LatheGeometry(profile.map(([x, y]) => new T.Vector2(x * radius, y * h)), 48);
      break;
    }
    case 'dome': geometry = new T.LatheGeometry(domeProfile(spec).map(([x, y]) => new T.Vector2(x, y)), 40); break;
    default: geometry = roundedBlock(w, h, d, Math.min(color === 'stone' ? .094 : .072, h * .17), color !== 'stone');
  }
  place(group, geometry, mat[color]);
  if (spec.pivot) {
    for (let board = -2; board <= 2; board++) {
      place(group, roundedBlock(w * .88, .034, d * .176, .015, true), mat.wood,
        0, h / 2 - .005, board * d * .184);
    }
    for (const side of [-1, 1]) {
      place(group, new T.CylinderGeometry(.093, .093, .075, 24), mat.brass, side * w / 2, -h / 2, 0).rotation.z = Math.PI / 2;
      bead(group, mat.gold, side * (w / 2 + .04), -h / 2, 0, .026, .046, .046);
    }
  }
  if (spec.crate) crateFront(group, spec, mat);
  if (spec.plankRoof) roofPlanks(group, spec, mat);
  if (spec.ashlar) archStones(group, spec, mat);
  if (spec.jambSide) gateJamb(group, spec, mat);
  if (spec.door === 'double') doubleGate(group, spec, mat);
  else if (spec.door) gateDoor(group, spec, mat);
  if (spec.curvedBlocks) masonryDrum(group, spec, mat);
  if (spec.windowGrid === 'fanlight') glazedFanlight(group, spec, mat);
  else if (spec.windowGrid === 'framed') framedGlass(group, spec, mat);
  else if (spec.windowGrid) windowGrid(group, spec, mat);
  if (spec.lanternSide) lantern(group, spec, mat);
  if (spec.gateLantern) gateLantern(group, spec, mat);
  if (spec.window) {
    const front = (d ?? radius * 2) / 2;
    if (type === 'column') bead(group, mat.plankShade, 0, .025, front - .009, .047, .095, .021);
    else place(group, roundedBlock(w * .35, h * .62, .024, .012), mat.plankShade, 0, .017, front);
  }
  if (spec.battlements) {
    const step = w / spec.battlements;
    for (let i = 0; i < spec.battlements; i++) {
      const x = (i - (spec.battlements - 1) / 2) * step;
      place(group, roundedBlock(step * .68, .26, d * .24, .040), mat.wood, x, h / 2 + .105, d * .38);
    }
  }
  if (spec.plated) {
    const front = d / 2;
    place(group, roundedBlock(w * .88, h * .82, .041, .017), mat.silverEdge, 0, 0, front - .011);
    place(group, roundedBlock(w * .84, h * .76, .033, .014), mat.silver, 0, 0, front + .008);
    for (const x of [-w * .335, w * .335]) {
      for (const y of [-h * .245, h * .245]) {
        bead(group, mat.silverEdge, x, y, front + .025, .069, .069, .016);
        bead(group, mat.silver, x, y, front + .036, .048, .048, .025);
      }
    }
  }
  if (spec.badge) {
    const size = type === 'gable' ? .157 : .250;
    place(group, outline(starPoints(size, size * .482), .031, .016), mat.gold, 0, type === 'gable' ? -.10 : 0, d / 2 + .019);
  }
  if (spec.flag) flag(group, mat, 0, h / 2 - .018, 0, type === 'gable' ? .83 : .70);
  if (spec.banners) for (const side of [-1, 1]) pennant(group, mat, side * 1.1, d / 2 + .024);
  if (spec.crownBanner) pennant(group, mat, 0, d / 2 + .023, true);
  if (spec.mill) windmill(group, mat, d);
  return group;
}

export function forgetToyAnimations(model) {
  for (const rotor of windmillRotors) if (rotor.parent === model) windmillRotors.delete(rotor);
  for (let i = flagPieces.length - 1; i >= 0; i--) {
    let object = flagPieces[i].mesh;
    while (object && object !== model) object = object.parent;
    if (object) {
      flagPieces.splice(i, 1);
    }
  }
}

export function cannonModel(mat) {
  const root = new T.Group();
  root.position.set(cannonPivot.x, 0, cannonPivot.z);
  const mount = new T.Group();
  root.add(mount);
  place(mount, roundedBlock(1.26, .25, 1.49, .097), mat.cannonWood, 0, .287, .10);
  place(mount, roundedBlock(1.29, .198, .30, .073), mat.cannonWood, 0, .385, .759);
  place(mount, roundedBlock(1.13, .067, .235, .029), mat.cannonTrim, 0, .209, .73);

  const side = new T.Shape();
  side.moveTo(-.74, -.215);
  side.lineTo(.685, -.215);
  side.quadraticCurveTo(.745, -.209, .731, -.104);
  side.quadraticCurveTo(.705, .008, .515, .014);
  side.quadraticCurveTo(.32, .027, .225, .226);
  side.quadraticCurveTo(.164, .368, -.018, .368);
  side.quadraticCurveTo(-.226, .368, -.272, .184);
  side.quadraticCurveTo(-.345, .009, -.572, .018);
  side.quadraticCurveTo(-.755, .031, -.755, -.156);
  side.closePath();
  const bracket = new T.ExtrudeGeometry(side, { depth: .16, bevelThickness: .045, bevelSize: .040, bevelSegments: 4, curveSegments: 12 });
  bracket.translate(0, 0, -.08);

  const lathe = (profile) => new T.LatheGeometry(profile.map(([x, y]) => new T.Vector2(x, y)), 64);
  const tire = lathe([[0, -.127], [.34, -.127], [.407, -.125], [.442, -.112], [.470, -.089],
    [.481, -.055], [.484, .005], [.481, .064], [.468, .099], [.44, .119], [.405, .128], [0, .128]]);
  for (const sign of [-1, 1]) {
    place(mount, bracket, mat.cannonWood, sign * .442, .536, .05).rotation.y = Math.PI / 2;
    const trunnion = place(mount, new T.CylinderGeometry(.143, .171, .16, 42), mat.cannonTrim, sign * .53, .832, .05);
    trunnion.rotation.z = sign * -Math.PI / 2;
    bead(mount, mat.cannonGold, sign * .612, .832, .05, .038, .118, .118);

    place(mount, tire, mat.wheels, sign * .69, .486, .125).rotation.z = -sign * Math.PI / 2;
    place(mount, new T.CylinderGeometry(.377, .390, .037, 56), mat.wheelFace, sign * .823, .486, .125).rotation.z = -sign * Math.PI / 2;
    ring(mount, mat.cannonTrim, .377, .015, sign * .843, .486, .125).rotation.y = Math.PI / 2;
    ring(mount, mat.cannonGold, .343, .014, sign * .844, .486, .125).rotation.y = Math.PI / 2;
    const hub = place(mount, new T.CylinderGeometry(.146, .203, .12, 44), mat.cannonGold, sign * .892, .486, .125);
    hub.rotation.z = -sign * Math.PI / 2;
    bead(mount, mat.cannonTrim, sign * .955, .486, .125, .042, .106, .106);
    bead(mount, mat.cannonGold, sign * .987, .486, .125, .031, .068, .068);
    bead(mount, mat.cannonTrim, sign * .461, .393, .905, .049, .049, .024);
    bead(mount, mat.cannonGold, sign * .461, .393, .929, .033, .033, .014);
  }
  const pivot = new T.Group();
  pivot.position.y = cannonPivot.y;
  mount.add(pivot);
  const barrel = new T.Group();
  barrel.scale.set(1.11, 1, 1.11);
  pivot.add(barrel);
  const profile = [[0, -.655], [.175, -.655], [.249, -.635], [.309, -.593], [.348, -.516], [.363, -.416],
    [.359, -.245], [.343, .17], [.327, .58], [.323, .87], [.336, 1.091], [.36, 1.156], [.363, 1.208],
    [.295, 1.218], [.258, 1.151], [.249, .994], [0, .994]];
  place(barrel, lathe(profile), mat.enamel);
  const mouth = place(barrel, new T.CylinderGeometry(.274, .250, .19, 48, 1, true), mat.dark, 0, barrelLength - .14);
  mouth.material = mat.dark.clone();
  mouth.material.side = T.DoubleSide;
  place(barrel, new T.CircleGeometry(.269, 44), mat.dark, 0, 1.078).rotation.x = -Math.PI / 2;
  const muzzle = [[.357, 1.045], [.383, 1.047], [.402, 1.070], [.409, 1.111], [.409, 1.223],
    [.397, 1.265], [.375, 1.280], [.295, 1.280], [.275, 1.261], [.269, 1.221], [.284, 1.160], [.347, 1.150], [.357, 1.045]];
  place(barrel, lathe(muzzle), mat.cannonGold);
  ring(barrel, mat.cannonTrim, .392, .013, 0, 1.079, 0).rotation.x = Math.PI / 2;
  const breech = [[.353, -.505], [.382, -.480], [.398, -.455], [.398, -.370], [.384, -.341], [.357, -.324], [.353, -.505]];
  place(barrel, lathe(breech), mat.cannonGold);
  ring(barrel, mat.cannonTrim, .384, .011, 0, -.470, 0).rotation.x = Math.PI / 2;
  bead(barrel, mat.cannonTrim, 0, -.630, 0, .166, .102, .166);
  bead(barrel, mat.cannonGold, 0, -.704, 0, .133, .094, .133);
  const emblem = place(barrel, outline(starPoints(.165, .076), .027, .016), mat.cannonGold, 0, .33, .337);
  emblem.rotation.z = .06;
  return { root, mount, pivot, barrel };
}

function rugPattern(width, depth, anisotropy, loading) {
  const stars = [
    [-1.23, .77, .34, .52, '#ffc139', -.21],
    [ 1.17, .70, .35, .55, '#ffb52d', .15],
    [ 1.20, -.60, .24, .36, '#f9d98b', -.18],
    [-1.13, -.62, .24, .37, '#eea38c', .32],
  ];
  const weave = paint(1536, 1216, (ctx, w, h) => {
    const dye = ctx.createLinearGradient(0, 0, w, h);
    dye.addColorStop(0, '#7161ad');
    dye.addColorStop(.47, '#6351a1');
    dye.addColorStop(1, '#58438c');
    ctx.fillStyle = dye;
    ctx.fillRect(0, 0, w, h);
    for (const [x, z, rx, rz, color, turn] of stars) {
      const cx = (x / width + .5) * w;
      const cy = (z / depth + .5) * h;
      ctx.beginPath();
      starPoints(1, .459).forEach(([sx, sy], index) => {
        const ax = sx * Math.cos(turn) - sy * Math.sin(turn);
        const az = sx * Math.sin(turn) + sy * Math.cos(turn);
        const px = cx + ax * rx * w / width;
        const py = cy - az * rz * h / depth;
        if (index === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  });
  weave.anisotropy = anisotropy;
  new T.ImageLoader(loading).load('assets/star-rug.webp', (image) => {
    // Sample unprinted fibers and repeat them over the color pattern.
    const tile = document.createElement('canvas');
    const size = 256;
    tile.width = tile.height = size;
    const sample = tile.getContext('2d', { willReadFrequently: true });
    sample.drawImage(image, image.width * .445, image.height * .355, image.width * .136, image.height * .261, 0, 0, size, size);
    const pixels = sample.getImageData(0, 0, size, size);
    let total = 0;
    for (let i = 0; i < pixels.data.length; i += 4) total += pixels.data[i + 1];
    const mean = total / (size * size);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const brightness = 127 + (pixels.data[i + 1] - mean) * 1.78;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = brightness;
    }
    sample.putImageData(pixels, 0, 0);
    const ctx = weave.image.getContext('2d');
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = .79;
    for (let y = 0; y < Math.ceil(weave.image.height / size); y++) {
      for (let x = 0; x < Math.ceil(weave.image.width / size); x++) {
        ctx.save();
        ctx.translate((x + x % 2) * size, (y + y % 2) * size);
        ctx.scale(x % 2 ? -1 : 1, y % 2 ? -1 : 1);
        ctx.drawImage(tile, 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
    weave.needsUpdate = true;
  });
  return weave;
}

export function rugModel(anisotropy, loading) {
  const w = 4.04;
  const d = 3.20;
  const centerX = cannonPivot.x;
  const centerZ = cannonPivot.z - .54;
  const a = w / 2;
  const b = d / 2;
  const r = .56;
  const edge = new T.Shape();
  edge.moveTo(-a + r, -b);
  edge.lineTo(a - r, -b);
  edge.quadraticCurveTo(a, -b, a, -b + r);
  edge.lineTo(a, b - r);
  edge.quadraticCurveTo(a, b, a - r, b);
  edge.lineTo(-a + r, b);
  edge.quadraticCurveTo(-a, b, -a, b - r);
  edge.lineTo(-a, -b + r);
  edge.quadraticCurveTo(-a, -b, -a + r, -b);
  const geometry = new T.ExtrudeGeometry(edge, { depth: .018, bevelSize: .028, bevelThickness: .012, bevelSegments: 3, curveSegments: 24 });
  const positions = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, positions.getX(i) / w + .5, positions.getY(i) / d + .5);

  const fibers = paint(512, 512, (ctx, width, height) => {
    const random = randomFrom(5322);
    ctx.fillStyle = '#858585';
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 12600; i++) {
      const x = random() * width;
      const y = random() * height;
      ctx.strokeStyle = i % 3 === 0 ? '#37373758' : '#e1e1e16d';
      ctx.lineWidth = .6 + random() * 1.38;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 1 + random() * 3, y + 1, x + (random() - .45) * 6, y + 2.5 + random() * 3.4);
      ctx.stroke();
    }
  });
  fibers.colorSpace = T.NoColorSpace;
  fibers.wrapS = fibers.wrapT = T.RepeatWrapping;
  fibers.repeat.set(2.25, 1.85);
  fibers.anisotropy = anisotropy;
  const wool = rugPattern(w, d, anisotropy, loading);
  const top = new T.MeshPhysicalMaterial({ map: wool, roughness: .98,
    bumpMap: fibers, bumpScale: .012, sheen: .18, sheenColor: new T.Color('#b6a5e1'), sheenRoughness: .94, envMapIntensity: .09 });
  const bind = surface('#675987', { roughness: .99 });
  const rug = new T.Mesh(geometry, [top, bind]);
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(centerX, .011, centerZ);
  rug.receiveShadow = true;
  rug.castShadow = true;
  return rug;
}

export function studioTexture() {
  const texture = paint(512, 256, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, '#c6bdd3'); gradient.addColorStop(.47, '#827a9b');
    gradient.addColorStop(.78, '#ba8969'); gradient.addColorStop(1, '#59415c');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
    const light = ctx.createRadialGradient(386, 77, 20, 386, 77, 91);
    light.addColorStop(0, '#fff5d8b3');
    light.addColorStop(1, '#fff3d200');
    ctx.fillStyle = light; ctx.fillRect(284, 0, 205, 171);
    ctx.fillStyle = '#fff8e7'; ctx.fillRect(342, 32, 48, 44); ctx.fillRect(395, 34, 37, 44);
    ctx.fillStyle = '#ffeecc'; ctx.fillRect(342, 80, 48, 43); ctx.fillRect(395, 82, 37, 44);
    ctx.fillStyle = '#d2d9ee'; ctx.fillRect(110, 52, 49, 63);
  });
  texture.mapping = T.EquirectangularReflectionMapping;
  return texture;
}

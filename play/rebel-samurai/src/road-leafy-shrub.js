import * as THREE from '../vendor/three.module.min.js';
import { randomSource } from './art.js';

let leafMaterial;
function foliageMaterial() {
  if (leafMaterial) return leafMaterial;
  leafMaterial = new THREE.MeshLambertMaterial({vertexColors: true, alphaTest: .37, alphaToCoverage: true});
  leafMaterial.name = 'Wayside broadleaf cutouts';
  if (typeof document !== 'undefined') {
    leafMaterial.visible = false;
    const texture = new THREE.TextureLoader().load(
      new URL('../assets/textures/road-shrub-sprays.png', import.meta.url).href,
      () => { leafMaterial.visible = true; }
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    leafMaterial.map = texture;
  }
  return leafMaterial;
}

export function shrubSprays(seed, variant) {
  const random = randomSource(seed);
  const position = [], normal = [], color = [], uv = [], indices = [];
  const turn = Math.PI * 2;
  const shape = [
    {width: 1.05, height: .90, tint: [1.00, 1.00, .94]},
    {width: .95, height: 1.07, tint: [.92, .99, 1.00]},
    {width: 1.00, height: 1.00, tint: [1.05, .98, .87]},
  ][variant % 3];

  function addShoot(angle, reach, height, halfWidth) {
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const bend = (random() - .5) * .26;
    const bank = (random() < .5 ? -1 : 1) * (.37 + .44 * random());
    const twist = (random() - .5) * .48;
    const rootDistance = .015 + random() * .10;
    const tile = Math.floor(random() * 4);
    const flip = random() < .5;
    const exposure = .88 + random() * .12;
    const first = position.length / 3;
    // Basal wood grows outward; the leafy terminal shoots reach back up.
    // Roll each spray about its own stem and cup its edges so it keeps its
    // volume when viewed at eye level or looking down on the road verge.
    for (let row = 0; row <= 4; row++) {
      const t = row / 4;
      const growthR = reach * (1.58 - 1.16 * t), growthY = height * (.65 + .70 * t);
      const growth = Math.hypot(growthR, growthY);
      for (let column = 0; column <= 4; column++) {
        const side = column * .5 - 1;
        const roll = bank + twist * t;
        const width = side * halfWidth * (.74 + .26 * t);
        const cup = Math.sin(roll) * width - .26 * halfWidth * side * side * (.45 + .55 * t);
        const radius = rootDistance + reach * (1.58 * t - .58 * t * t) - cup * growthY / growth;
        const spread = Math.cos(roll) * width + bend * t * t;
        const y = height * (.65 * t + .35 * t * t) + cup * growthR / growth;
        position.push((dx * radius - dz * spread) * shape.width, y * shape.height,
          (dz * radius + dx * spread) * shape.width);
        // Light the leaf mass gently from the outside rather than lighting an
        // entire sheet on one side. Both faces share the same botanical normal.
        const nx = .43 * dx - side * .42 * dz, ny = .55 + .40 * t;
        const nz = .43 * dz + side * .42 * dx, length = Math.hypot(nx, ny, nz);
        normal.push(nx / length, ny / length, nz / length);
        const shade = (.75 + .25 * t) * exposure;
        color.push(...shape.tint.map(channel => channel * shade));
        const u = flip ? 1 - column / 4 : column / 4;
        const margin = .002;
        uv.push(((tile % 2) + margin + (1 - 2 * margin) * u) * .5,
          ((1 - Math.floor(tile / 2)) + margin + (1 - 2 * margin) * t) * .5);
        if (row && column) {
          const d = first + row * 5 + column, c = d - 1, b = d - 5, a = d - 6;
          indices.push(a, c, b, b, c, d, b, c, a, d, c, b);
        }
      }
    }
  }

  // Stagger three tiers so older, spreading shoots sit underneath new growth.
  const firstAngle = turn * random();
  for (let i = 0; i < 6; i++) {
    addShoot(firstAngle + turn * (i + .28 * random()) / 6,
      .73 + .20 * random(), .49 + .16 * random(), .41 + .15 * random());
  }
  for (let i = 0; i < 4; i++) {
    addShoot(firstAngle + .48 + turn * (i + .27 * random()) / 4,
      .38 + .19 * random(), .63 + .16 * random(), .39 + .11 * random());
  }
  addShoot(firstAngle - .81, .22, .79 + random() * .10, .36);
  addShoot(firstAngle + 2.22, .19, .70 + random() * .08, .34);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return new THREE.Mesh(geometry, foliageMaterial());
}

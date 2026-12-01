import * as THREE from '../vendor/three.module.min.js';

// The game's slightly curved blade fits an arc in its local XY plane.
// Sliding around the same centre keeps the steel inside the hollow shell
// throughout the draw. Travel is measured from the seated guard.
const radius = 7.4;
const acrossBlade = new THREE.Vector3(0, 0, 1);
const twist = new THREE.Quaternion();
const contacts = [];

export function sampleSheathedSword(scabbard, travel, position, quaternion) {
  const angle = travel / radius;
  position.set(2 * radius * Math.sin(angle / 2) ** 2, -radius * Math.sin(angle), 0);
  scabbard.localToWorld(position);
  scabbard.getWorldQuaternion(quaternion).multiply(twist.setFromAxisAngle(acrossBlade, angle));
}

function shellGeometry() {
  const lacquer = 0, brass = 1, cord = 2, lining = 3;
  // Stations run down the outside, around the closed end and back through
  // the bore. A station's material continues up to the next station.
  const rows = [
    [.003, .036, .019, brass], [.005, .038, .020, brass],
    [.018, .038, .020, brass], [.021, .036, .018, lacquer],
    [.054, .036, .018, lacquer],
    [.081, .036, .018, cord, .003], [.084, .038, .024, cord, .003],
    [.095, .038, .024, cord, .003], [.098, .036, .018, lacquer, .003],
    [.102, .036, .018, cord, -.002], [.105, .038, .024, cord, -.002],
    [.117, .038, .024, cord, -.002], [.120, .036, .018, lacquer, -.002],
    [.27, .036, .018, lacquer], [.41, .0358, .0177, lacquer],
    [.55, .0355, .0175, lacquer], [.69, .0352, .0173, lacquer],
    [.83, .0349, .0172, lacquer], [.97, .0348, .0172, lacquer],
    [1.003, .0348, .0172, brass], [1.006, .0357, .0182, brass],
    [1.022, .0357, .0182, brass], [1.032, .030, .016, brass],
    [1.039, .019, .011, brass], [1.042, .002, .002, brass],
    [1.024, .002, .002, lining], [1.021, .031, .014, lining],
    [.85, .031, .014, lining], [.68, .031, .014, lining],
    [.51, .031, .014, lining], [.34, .031, .014, lining],
    [.17, .031, .014, lining], [.010, .031, .014, lining],
    [.003, .0315, .0145, brass],
  ];
  const tipRow = rows.findIndex(row => row[0] === 1.042);
  const vertices = [], indices = [[], [], [], []], sections = 32;
  for (const [depth, width, thickness, , slant = 0] of rows) {
    for (let j = 0; j < sections; j++) {
      const angle = 2 * Math.PI * j / sections;
      const x = Math.cos(angle), z = Math.sin(angle);
      const cross = width * Math.sign(x) * Math.abs(x) ** .70;
      const along = (depth + slant * x) / radius;
      vertices.push(2 * radius * Math.sin(along / 2) ** 2 + cross * Math.cos(along),
        (radius - cross) * Math.sin(along), thickness * Math.sign(z) * Math.abs(z) ** .70);
    }
  }
  for (let i = 0; i < rows.length; i++) {
    const next = (i + 1) % rows.length, faces = indices[rows[i][3]];
    if (i === tipRow) {
      // Flat, closed faces at the end of the lacquer and the bottom of the bore.
      for (const [row, surface, reverse] of [[i, brass, true], [next, lining, false]]) {
        const angle = rows[row][0] / radius, centre = vertices.length / 3;
        vertices.push(2*radius*Math.sin(angle/2)**2, radius*Math.sin(angle), 0);
        for (let j = 0; j < sections; j++) {
          const a = row*sections+j, b = row*sections+(j+1)%sections;
          indices[surface].push(centre, reverse ? b : a, reverse ? a : b);
        }
      }
      continue;
    }
    for (let j = 0; j < sections; j++) {
      const k = (j + 1) % sections, a = i*sections+j, b = next*sections+j;
      faces.push(a, b, next*sections+k, a, next*sections+k, i*sections+k);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices.flat());
  let start = 0;
  indices.forEach((group, i) => {
    geometry.addGroup(start, group.length, i);
    start += group.length;
  });
  geometry.computeVertexNormals();
  // Keep the exterior contours (including the actual rounded tip) for floor
  // support. The interior and the undersides of the fittings are irrelevant.
  for (let i = 0; i <= tipRow; i++) for (let j = 0; j < sections; j += 2) {
    contacts.push(new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, i*sections+j));
  }
  return geometry;
}

const shell = shellGeometry();
// Cutting out the same fragments in the colour and shadow passes lets the
// deck show through the disappearing case. The tip dissolves first.
const dissolveFragment = `
  if (scabbardFade > 0.0) {
    float tip = clamp(vPosition.y / 1.042, 0.0, 1.0);
    float threshold = mix(getAlphaHashThreshold(vPosition), 1.0 - tip, 0.32);
    if (scabbardFade > threshold) discard;
  }
`;

export function setScabbardFade(scabbard, amount) {
  const fade = THREE.MathUtils.clamp(amount, 0, 1);
  scabbard.userData.fade.value = fade;
  scabbard.visible = fade < 1;
}

const up = new THREE.Vector3(0,1,0), horizontal = new THREE.Vector3(), offset = new THREE.Vector3();
const verticalInCase = new THREE.Vector3(), forwardInCase = new THREE.Vector3();
const orientation = new THREE.Quaternion(), inverseParent = new THREE.Quaternion();

// The rigid case pivots in its belt loop when its lower end meets the deck.
export function settleScabbard(actor) {
  const shell = actor.scabbard;
  if (!shell.visible) return;
  shell.quaternion.copy(actor.scabbardRest.quaternion);
  shell.getWorldQuaternion(orientation);
  const targetY = .003 - shell.getWorldPosition(offset).y;
  horizontal.set(.073,1.04,0).applyQuaternion(orientation).setY(0);
  if (horizontal.lengthSq() < 1e-7) horizontal.set(0,0,-1).transformDirection(actor.root.matrixWorld).setY(0);
  horizontal.normalize();
  orientation.invert();
  verticalInCase.copy(up).applyQuaternion(orientation);
  forwardInCase.copy(horizontal).applyQuaternion(orientation);
  let lift = 0;
  for (const contact of contacts) {
    const height = contact.dot(verticalInCase);
    if (height >= targetY) continue;
    const run = contact.dot(forwardInCase), span = Math.hypot(run, height);
    const elevation = Math.asin(THREE.MathUtils.clamp(targetY / span, -1, 1));
    lift = Math.max(lift, elevation - Math.atan2(height, run));
  }
  if (lift > 0) {
    const axis = horizontal.cross(up).applyQuaternion(shell.parent.getWorldQuaternion(inverseParent).invert());
    shell.quaternion.premultiply(twist.setFromAxisAngle(axis, lift));
  }
}

export function createScabbard(actor) {
  const materials = [
    new THREE.MeshStandardMaterial({ color: 0x323039, roughness: .36, metalness: .08 }),
    new THREE.MeshStandardMaterial({ color: 0xa48a64, roughness: .43, metalness: .55 }),
    new THREE.MeshStandardMaterial({ color: actor.team === 'enemy' ? 0x854c49 : 0x354668, roughness: .9 }),
    new THREE.MeshStandardMaterial({ color: 0x29201c, roughness: .94 }),
  ];
  const scabbard = new THREE.Mesh(shell, materials);
  const fade = { value: 0 };
  scabbard.userData.fade = fade;
  scabbard.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  for (const material of [...materials, scabbard.customDepthMaterial]) {
    material.alphaHash = true;
    material.onBeforeCompile = shader => {
      shader.uniforms.scabbardFade = fade;
      shader.fragmentShader = 'uniform float scabbardFade;\n' +
        shader.fragmentShader.replace('#include <alphahash_fragment>', dissolveFragment);
    };
  }
  scabbard.name = 'Lacquered scabbard';
  scabbard.castShadow = scabbard.receiveShadow = true;
  if(actor.rank==='emperor')scabbard.position.set(.201,.135,.142);
  else scabbard.position.set(.162,.135,.11);
  const shaft = new THREE.Vector3(.14, -.42, -.90).normalize();
  const edge = new THREE.Vector3(0, 1, 0).addScaledVector(shaft, -shaft.y).normalize();
  const face = edge.clone().cross(shaft);
  scabbard.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(edge, shaft, face));
  actor.pelvis.add(scabbard);
  return scabbard;
}

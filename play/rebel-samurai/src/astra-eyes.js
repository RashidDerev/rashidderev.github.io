import * as THREE from '../vendor/three.module.min.js';
import { BlinkCycle } from './blink.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const irisMaterials = new Set(['Iris perimeter', 'Walnut iris', 'Pupil']);

// The sculpt has a sloping, almond-shaped eye: even the pupil is trimmed
// against the upper lid. Read the actual opening in the asset's bind space.
function eyeSurface(geometry) {
  const points = geometry.attributes.position, index = geometry.index;
  const outline = new Map(), triangles = [];
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i);
    const row = outline.get(x) ?? { x, lower: y, upper: y };
    row.lower = Math.min(row.lower, y);
    row.upper = Math.max(row.upper, y);
    outline.set(x, row);
  }
  const rows = [...outline.values()].sort((a, b) => a.x - b.x);
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [i, i + 1, i + 2].map(k => new THREE.Vector3().fromBufferAttribute(points, index.getX(k)));
    const ab = b.sub(a), ac = c.sub(a), area = ab.x * ac.y - ac.x * ab.y;
    if (Math.abs(area) > 1e-13) triangles.push({ a, ab, ac, area });
  }
  function opening(x) {
    // Astra's eye is lofted over evenly spaced columns, including both corners.
    const t = clamp((x - rows[0].x) / (rows.at(-1).x - rows[0].x), 0, 1) * (rows.length - 1);
    const k = Math.min(Math.floor(t), rows.length - 2), a = rows[k], b = rows[k + 1];
    return [lerp(a.lower, b.lower, t - k), lerp(a.upper, b.upper, t - k)];
  }
  function depth(x, y) {
    const [bottom, top] = opening(x);
    y = clamp(y, bottom, top);
    for (const { a, ab, ac, area } of triangles) {
      const dx = x - a.x, dy = y - a.y;
      const u = (dx * ac.y - dy * ac.x) / area, v = (ab.x * dy - ab.y * dx) / area;
      if (u >= -.0003 && v >= -.0003 && u + v <= 1.0003) return a.z + u * ab.z + v * ac.z;
    }
    return null;
  }
  return { opening, depth };
}

function morph(geometry, name, offset) {
  const positions = geometry.attributes.position, deltas = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) {
    deltas.set(offset(positions.getX(i), positions.getY(i), positions.getZ(i)), i * 3);
  }
  const attribute = new THREE.BufferAttribute(deltas, 3);
  attribute.name = name;
  geometry.morphTargetsRelative = true;
  (geometry.morphAttributes.position ??= []).push(attribute);
}

export function createAstraEyes(actor, skeleton, meshes) {
  const eyeballs = meshes.filter(m => m.material.name === 'Warm sclera');
  const lids = [], irises = [], eyeCentre = new THREE.Vector3();
  const faceSurfaces = meshes.filter(m => irisMaterials.has(m.material.name)
    || m.material.name === 'Eyelid skin' || m.material.name === 'Upper eyelid margin');
  for (const eyeball of eyeballs) {
    const surface = eyeSurface(eyeball.geometry);
    const centre = eyeball.geometry.boundingBox.getCenter(new THREE.Vector3());
    eyeCentre.add(centre);
    for (const part of faceSurfaces) {
      if (part.geometry.boundingBox.max.x * centre.x < 0) continue;
      const geometry = part.geometry.clone();
      if (irisMaterials.has(part.material.name)) {
        for (const [name, dx, dy] of [
          ['lookLeft', -.005, 0], ['lookRight', .005, 0], ['lookDown', 0, -.004], ['lookUp', 0, .003],
        ]) {
          morph(geometry, name, (x, y) => {
            const [bottom, top] = surface.opening(x + dx);
            const ny = clamp(y + dy, bottom, top);
            const z = surface.depth(x, y), nz = surface.depth(x + dx, ny);
            return [dx, ny - y, z === null || nz === null ? 0 : nz - z];
          });
        }
        irises.push(part);
      } else {
        const upper = part.name.startsWith('Upper'), lash = part.material.name === 'Upper eyelid margin';
        morph(geometry, 'blink', (x, y) => {
          const [bottom, top] = surface.opening(x), height = top - bottom;
          const edge = upper ? top : bottom, closed = bottom + .23 * height;
          // Keep the crease attached to the face while the rim travels across the eye.
          const crease = upper ? y - edge : edge - y;
          const weight = lash ? 1 : 1 - smoothstep(crease, 0, Math.max(.0001, height * (upper ? .48 : .30)));
          const ny = y + (closed - edge) * weight;
          const z = surface.depth(x, y), nz = surface.depth(x, ny);
          const clearance = (lash ? .0015 : .0012) * Math.min(1, height / .012);
          return [0, ny - y, weight * clearance + (z === null || nz === null ? 0 : nz - z)];
        });
        lids.push(part);
      }
      part.geometry = geometry;
      part.updateMorphTargets();
    }
  }
  eyeCentre.multiplyScalar(1 / eyeballs.length);
  const head = skeleton.bones.findIndex(bone => bone.name === 'skin:Head');
  const headBindWorld = skeleton.boneInverses[head].clone().invert();
  const local = new THREE.Vector3();
  const eyeMaterials = new Set([...eyeballs, ...irises].map(part => part.material));
  const blink = new BlinkCycle();
  let horizontal = 0, vertical = 0, previous = null, dead = false;
  function setLids(amount) {
    for (const lid of lids) lid.morphTargetInfluences[0] = amount;
    // The two decimated rims share sub-millimetre gaps at the corners when shut.
    for (const material of eyeMaterials) material.visible = amount < .995;
  }
  return {
    setDead(value) {
      dead = value;
      blink.reset();
      previous = null;
      horizontal = vertical = 0;
      setLids(value ? 1 : 0);
      for (const iris of irises) iris.morphTargetInfluences.fill(0);
    },
    update(time) {
      if (dead) return;
      const dt = clamp(time - (previous ?? time), 0, .1);
      previous = time;
      setLids(blink.closure(time));

      let yaw = 0, pitch = 0;
      if (actor.gazeTarget && !actor.isOut) {
        // Undo the already posed head and measure only what is left for the eyes.
        skeleton.bones[head].worldToLocal(local.copy(actor.gazeTarget));
        local.applyMatrix4(headBindWorld).sub(eyeCentre);
        yaw = clamp(Math.atan2(local.x, Math.max(.001, local.z)) / .52, -1, 1);
        pitch = clamp(Math.atan2(local.y, Math.hypot(local.x, local.z)) / .43, -1, 1);
      }
      const follow = 1 - Math.exp(-23 * dt);
      horizontal = lerp(horizontal, yaw, follow);
      vertical = lerp(vertical, pitch, follow);
      // Keep diagonals inside the same four projected eye poses.
      const norm = Math.max(1, Math.abs(horizontal) + Math.abs(vertical));
      for (const iris of irises) {
        const w = iris.morphTargetInfluences;
        w[0] = Math.max(0, -horizontal) / norm;
        w[1] = Math.max(0, horizontal) / norm;
        w[2] = Math.max(0, -vertical) / norm;
        w[3] = Math.max(0, vertical) / norm;
      }
    },
  };
}

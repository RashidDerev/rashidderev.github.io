import { MathUtils, Vector3 } from '../vendor/three.module.min.js';

const { smoothstep } = MathUtils;

// The rolled cotton hem, its lining and the fitted under-sleeve are three
// materials of a single sewn piece. Keep the rings of the roll on the same
// elbow blend, including the part which turns back up inside the sleeve.
function forearmWeight(along) {
  return .43 * smoothstep(along, -.11, -.028) + .57 * smoothstep(along, .024, .095);
}

function fullness(along, radius) {
  const muscle = .42 * smoothstep(along, -.04, .034) * (1 - smoothstep(along, .075, .172));
  const wrist = .295 * smoothstep(along, .06, .145) * (1 - smoothstep(along, .166, .213));
  return (muscle + wrist) * (1 - smoothstep(radius, .055, .075));
}

export function prepareArmFit(surfaces) {
  const meshes = new Map(surfaces.map(({ source }) => [source.name, source]));
  const vertex = new Vector3(), radial = new Vector3(), n = new Vector3();
  for (const side of ['L', 'R']) {
    const sleeve = 'Tailored_layered_sleeve' + side;
    const outer = meshes.get(sleeve + '_1');
    const bones = outer.skeleton.bones;
    const indexOf = name => bones.findIndex(b => b.name === name + side);
    const upper = indexOf('UpperArm'), lower = indexOf('Forearm');
    const origin = i => outer.worldToLocal(bones[i].getWorldPosition(new Vector3()));
    const elbow = origin(lower);
    const upperAxis = elbow.clone().sub(origin(upper)).normalize();
    const axis = origin(indexOf('Hand')).sub(elbow).normalize();
    const hand = meshes.get('Relaxed_hand' + side);

    for (const mesh of [outer, meshes.get(sleeve + '_2'), meshes.get(sleeve + '_3'), hand]) {
      const { position, normal, skinIndex, skinWeight } = mesh.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        vertex.fromBufferAttribute(position, i);
        radial.subVectors(vertex, elbow);
        const cuffHeight = radial.dot(upperAxis);
        if (mesh !== hand && cuffHeight > -.11) {
          const blend = forearmWeight(cuffHeight);
          skinIndex.setXYZW(i, upper, lower, 0, 0);
          skinWeight.setXYZW(i, 1 - blend, blend, 0, 0);
        }
        const along = radial.dot(axis);
        radial.addScaledVector(axis, -along);
        const radius = radial.length(), extra = fullness(along, radius);
        if (!extra || radius < .00001) continue;
        vertex.addScaledVector(radial, extra);
        position.setXYZ(i, vertex.x, vertex.y, vertex.z);

        // Inverse transpose of the tapered radial stretch. This preserves
        // the sculpted lighting across the guard and its exposed wrist cuff.
        const h = .0001;
        const dr = (fullness(along, radius + h) - fullness(along, radius - h)) / (2 * h);
        const da = (fullness(along + h, radius) - fullness(along - h, radius)) / (2 * h);
        radial.divideScalar(radius);
        n.fromBufferAttribute(normal, i);
        const axial = n.dot(axis), outward = n.dot(radial);
        const newOutward = outward / (1 + extra + radius * dr);
        n.addScaledVector(axis, -axial).addScaledVector(radial, -outward).divideScalar(1 + extra);
        n.addScaledVector(radial, newOutward).addScaledVector(axis, axial - radius * da * newOutward).normalize();
        normal.setXYZ(i, n.x, n.y, n.z);
      }
      if (mesh !== hand) skinIndex.needsUpdate = skinWeight.needsUpdate = true;
      position.needsUpdate = normal.needsUpdate = true;
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();
    }
  }
}

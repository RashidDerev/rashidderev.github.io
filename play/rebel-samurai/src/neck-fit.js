import * as THREE from '../vendor/three.module.min.js';

const lower = 1.442, upper = 1.512, sectors = 72;
const turn = 2 * Math.PI;

// Sample the actual skin surfaces in their common bind space, including the
// baked colour under the jaw and the sculpted direction of the skin normal.
function sample(mesh, ray, origin, direction) {
  ray.set(origin, direction);
  const hit = ray.intersectObject(mesh, false)[0];
  const { position, normal, color } = mesh.geometry.attributes;
  const corners = [hit.face.a, hit.face.b, hit.face.c];
  const points = corners.map(i => new THREE.Vector3().fromBufferAttribute(position, i));
  const bary = THREE.Triangle.getBarycoord(hit.point, ...points, new THREE.Vector3());
  function interpolate(attribute) {
    const v = new THREE.Vector3();
    corners.forEach((i, j) => v.addScaledVector(new THREE.Vector3().fromBufferAttribute(attribute, i), bary.getComponent(j)));
    return v;
  }
  return { p: hit.point, n: interpolate(normal).normalize(), tint: interpolate(color) };
}

function profile(ring, t, result) {
  const s = 1 - t;
  return result.set(0, 0, 0)
    .addScaledVector(ring.bottom.p, s*s*s).addScaledVector(ring.c1, 3*s*s*t)
    .addScaledVector(ring.c2, 3*s*t*t).addScaledVector(ring.top.p, t*t*t);
}

export function prepareNeckFit(surfaces) {
  const neck = surfaces.find(({ source }) => source.name === 'Throat_and_nape').source;
  const face = surfaces.find(({ source }) => source.name.startsWith('Continuous_cranium')).source;
  const samplingMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const throat = new THREE.Mesh(neck.geometry, samplingMaterial), skull = new THREE.Mesh(face.geometry, samplingMaterial);
  const ray = new THREE.Raycaster(), up = new THREE.Vector3(0,1,0);
  const rings = Array.from({ length: sectors }, (_, i) => {
    const angle = i * turn / sectors, radial = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
    const bottom = sample(throat, ray, radial.clone().multiplyScalar(.13).setY(lower), radial.clone().negate());
    // The hair descends to a point at the centre of the nape. Meet the
    // occiput deeper here while keeping the broad transition below each ear.
    const beneathHair = THREE.MathUtils.smoothstep(-radial.z, .45, 1);
    const radius = bottom.p.dot(radial) + .021 - .006 * Math.max(0, radial.z) - .0235 * beneathHair;
    const top = sample(skull, ray, radial.clone().multiplyScalar(radius).setY(1.425), up);
    // End just inside the skull so facets on the two closed surfaces cannot
    // open a hairline crack. Its underside is retained for the detached head.
    top.p.y += .00035;
    const span = top.p.distanceTo(bottom.p);
    const tangent = n => radial.clone().multiplyScalar(-n.y).addScaledVector(up, n.dot(radial)).normalize();
    const c1 = bottom.p.clone().addScaledVector(tangent(bottom.n), .40 * span);
    const c2 = top.p.clone().addScaledVector(tangent(top.n), -.36 * span);
    return { bottom, top, c1, c2 };
  });
  samplingMaterial.dispose();

  const { position, normal, color, skinWeight, skinIndex } = neck.geometry.attributes;
  const head = neck.skeleton.bones.findIndex(bone => bone.name === 'Head');
  const p = new THREE.Vector3(), left = new THREE.Vector3(), right = new THREE.Vector3();
  const across = new THREE.Vector3(), along = new THREE.Vector3(), n = new THREE.Vector3(), tint = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    if (p.y <= lower) continue;
    const y = p.y;
    const t = Math.min(1, (y - lower) / (upper - lower));
    const sector = ((Math.atan2(p.x,p.z) / turn + 1) % 1) * sectors;
    const k = Math.floor(sector), f = sector - k, a = rings[k], b = rings[(k+1) % sectors];
    const at = u => profile(a,u,left).lerp(profile(b,u,right), f);
    // Below the transition the source scan is untouched; above it the
    // remaining rings fold back inside the head, preserving the closed neck.
    const buried = THREE.MathUtils.smoothstep(y, upper, 1.536);
    const fadeIn = THREE.MathUtils.smoothstep(t, 0, .14);
    at(t).lerp(p, 1 - fadeIn * (1 - buried));
    position.setXYZ(i,left.x,left.y,left.z);
    across.subVectors(profile(b,t,right), profile(a,t,left));
    along.copy(at(Math.min(1,t+.001))).sub(at(Math.max(0,t-.001)));
    n.crossVectors(across,along).normalize();
    const finish = THREE.MathUtils.smoothstep(t,.78,1);
    n.lerp(left.copy(a.top.n).lerp(b.top.n,f),finish)
      .lerp(right.fromBufferAttribute(normal,i),1 - fadeIn*(1-buried)).normalize();
    normal.setXYZ(i,n.x,n.y,n.z);
    tint.copy(a.bottom.tint).lerp(b.bottom.tint, f)
      .lerp(left.copy(a.top.tint).lerp(b.top.tint,f),t*t*(3-2*t))
      .lerp(right.fromBufferAttribute(color,i), 1 - fadeIn*(1-buried));
    color.setXYZ(i,tint.x,tint.y,tint.z);

    // The skin next to the hairline follows the skull exactly even at full
    // gaze rotation. Ease through the original neck weights towards the collar.
    const follow = THREE.MathUtils.smoothstep(t, .05, .84);
    let slot = 0;
    for (let j = 0; j < 4; j++) {
      if (skinIndex.getComponent(i,j) === head) { slot = j; break; }
      if (skinWeight.getComponent(i,j) === 0) slot = j;
    }
    skinIndex.setComponent(i,slot,head);
    for (let j = 0; j < 4; j++) {
      skinWeight.setComponent(i,j,skinWeight.getComponent(i,j)*(1-follow) + (j===slot ? follow : 0));
    }
  }
  for (const attr of [position,normal,color,skinWeight,skinIndex]) attr.needsUpdate = true;
  neck.geometry.computeBoundingBox();
  neck.geometry.computeBoundingSphere();
}

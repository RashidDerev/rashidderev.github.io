import * as THREE from '../vendor/three.module.min.js';

const point = () => new THREE.Vector3();
const vertexKey = p => p.toArray().map(x => Math.round(x * 1e5)).join('/');
const newPanel = () => ({ position: [], normal: [], uv: [], color: [], skinIndex: [], skinWeight: [], indices: [] });

function addVertex(panel, p, normal, weights) {
  const index = panel.position.length / 3;
  panel.position.push(p.x, p.y, p.z);
  panel.normal.push(normal.x, normal.y, normal.z);
  panel.uv.push(p.z * 3, p.y * 3);
  panel.color.push(1, 1, 1, 1);
  for (let j = 0; j < 4; j++) {
    panel.skinIndex.push(weights[j]?.[0] ?? 0);
    panel.skinWeight.push(weights[j]?.[1] ?? 0);
  }
  return index;
}

function finishPanel(panel) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 4], ['skinWeight', 4]]) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(panel[name], size));
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(panel.skinIndex, 4));
  geometry.setIndex(panel.indices);
  geometry.computeBoundingSphere();
  return geometry;
}

function meshVertex(attributes, i) {
  const weights = [];
  for (let j = 0; j < 4; j++) {
    const weight = attributes.skinWeight.getComponent(i, j);
    if (weight > 0) weights.push([attributes.skinIndex.getComponent(i, j), weight]);
  }
  const color = attributes.color;
  return {
    p: point().fromBufferAttribute(attributes.position, i),
    n: point().fromBufferAttribute(attributes.normal, i),
    uv: new THREE.Vector2().fromBufferAttribute(attributes.uv, i),
    color: new THREE.Vector4(color.getX(i), color.getY(i), color.getZ(i), color.itemSize === 4 ? color.getW(i) : 1),
    weights,
  };
}

function blendWeights(a, b, t) {
  const totals = new Map();
  for (const [bone, w] of a) totals.set(bone, w * (1 - t));
  for (const [bone, w] of b) totals.set(bone, (totals.get(bone) ?? 0) + w * t);
  const weights = [...totals].sort((x, y) => y[1] - x[1]).slice(0, 4);
  const sum = weights.reduce((total, pair) => total + pair[1], 0);
  return weights.map(([bone, w]) => [bone, w / sum]);
}

function putVertex(panel, v) {
  const i = addVertex(panel, v.p, v.n, v.weights);
  v.uv.toArray(panel.uv, i * 2);
  v.color.toArray(panel.color, i * 4);
  return i;
}

// Split the original triangles exactly at a fabric seam. Both sides get
// identical interpolated position, normal and skin weights along the cut.
function cutCloth(geometry, distance, inside, outside) {
  const index = geometry.index.array;
  const attributes = geometry.attributes, count = attributes.position.count;
  const cuts = new Map(), newVertices = [], boundary = new Map();
  const sides = [inside, outside], maps = [new Map(), new Map()];
  const vertex = i => i < count ? meshVertex(attributes, i) : newVertices[i - count];
  function intersection(a, b) {
    const key = Math.min(a, b) * count + Math.max(a, b);
    if (cuts.has(key)) return cuts.get(key);
    const t = distance[a] / (distance[a] - distance[b]), u = vertex(a), v = vertex(b);
    const result = {
      p: u.p.lerp(v.p, t), n: u.n.lerp(v.n, t).normalize(),
      uv: u.uv.lerp(v.uv, t), color: u.color.lerp(v.color, t),
      weights: blendWeights(u.weights, v.weights, t),
    };
    const id = count + newVertices.length;
    newVertices.push(result);
    boundary.set(vertexKey(result.p), result);
    cuts.set(key, id);
    return id;
  }
  function emit(side, polygon) {
    const panel = sides[side];
    if (!panel || polygon.length < 3) return;
    const map = maps[side];
    const indices = polygon.map(id => {
      if (!map.has(id)) map.set(id, putVertex(panel, vertex(id)));
      return map.get(id);
    });
    for (let j = 2; j < indices.length; j++) panel.indices.push(indices[0], indices[j-1], indices[j]);
  }
  for (let i = 0; i < index.length; i += 3) {
    const ids = [index[i], index[i + 1], index[i + 2]];
    const side = ids.map(id => Number(distance[id] < 0));
    if (side[0] === side[1] && side[1] === side[2]) {
      emit(side[0], ids);
      continue;
    }
    const polygons = [[],[]];
    for (let j = 0; j < 3; j++) {
      const k = (j + 1) % 3;
      polygons[side[j]].push(ids[j]);
      if (side[j] !== side[k]) {
        const edge = intersection(ids[j], ids[k]);
        polygons[0].push(edge);
        polygons[1].push(edge);
      }
    }
    emit(0, polygons[0]);
    emit(1, polygons[1]);
  }
  return [...boundary.values()];
}

// Close the side of the vest with a shallow cotton panel. Its outermost
// strip shares vertex positions and joint weights with the jacket and panel;
// the colour change is a material seam and has no projecting lip.
function closeSide(side, ring, torso, tape, lining) {
  const panel = newPanel();
  const centre = new THREE.Box3().setFromPoints(ring.map(s => s.p)).getCenter(point());
  const angle = p => Math.atan2(p.z - centre.z, p.y - centre.y);
  ring.sort((a, b) => angle(a.p) - angle(b.p));
  const sideNormal = point().set(side, -.25, 0).normalize(), normal = point(), p = point();
  const root = tape.position.length / 3;
  const totals = new Map();
  for (let i = 0; i < ring.length; i++) {
    const { p: edge, n, index } = ring[i];
    const weights = [];
    for (let k = 0; k < 4; k++) {
      const bone = torso.skinIndex.getComponent(index, k), w = torso.skinWeight.getComponent(index, k);
      weights.push([bone, w]);
      totals.set(bone, (totals.get(bone) ?? 0) + w);
    }
    const width = .008 * THREE.MathUtils.smoothstep(edge.y - centre.y, -.043, .024);
    p.copy(edge).lerp(centre, width / edge.distanceTo(centre));
    normal.lerpVectors(n, sideNormal, .18).normalize();
    addVertex(tape, edge, n, weights);
    addVertex(tape, p, normal, weights);
    addVertex(panel, p, normal, weights);
    const next = (i + 1) % ring.length;
    const a = root + 2*i, b = root + 2*next;
    if (side > 0) tape.indices.push(a,b,b+1,a,b+1,a+1);
    else tape.indices.push(a,b+1,b,a,a+1,b+1);
  }
  const weights = [...totals].sort((a,b) => b[1]-a[1]).slice(0,4);
  const sum = weights.reduce((total,w) => total+w[1],0);
  for (const pair of weights) pair[1] /= sum;
  // The closed lining sits inside the underarm. It also closes the opening
  // if gameplay removes the sleeve together with its arm.
  centre.x -= side * .035;
  const middle = addVertex(panel, centre, sideNormal, weights);
  for (let i = 0; i < ring.length; i++) {
    const next = (i+1) % ring.length;
    if (side > 0) panel.indices.push(i,next,middle);
    else panel.indices.push(i,middle,next);
  }
  lining.geometry = finishPanel(panel);
  return ring.map((_,i) => meshVertex(lining.geometry.attributes, i));
}

// Sew the authored sleeve to the actual armhole. Every ring at the coat
// has the coat's joint weights; the distal seam has the sleeve's weights.
// This replaces the GLB's overlapping shoulder cap with continuous cloth.
function setInSleeve(sleeve, suffix, side, armhole) {
  const joint = name => sleeve.skeleton.bones.find(bone => bone.name === name + suffix);
  const shoulder = sleeve.worldToLocal(joint('UpperArm').getWorldPosition(point()));
  const axis = sleeve.worldToLocal(joint('Forearm').getWorldPosition(point())).sub(shoulder).normalize();
  const { position } = sleeve.geometry.attributes;
  const capLength = .111;
  const distance = new Float32Array(position.count), p = point();
  for (let i = 0; i < position.count; i++) {
    distance[i] = p.fromBufferAttribute(position, i).sub(shoulder).dot(axis) - capLength;
  }
  const cloth = newPanel();
  const sleeveEdge = cutCloth(sleeve.geometry, distance, cloth, null);
  const upward = point().set(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
  const forward = point().crossVectors(axis, upward).multiplyScalar(side).normalize();
  const centreOf = ring => new THREE.Box3().setFromPoints(ring.map(v => v.p)).getCenter(point());
  const angles = (ring, centre, up, front) => {
    for (const v of ring) {
      p.subVectors(v.p, centre);
      v.angle = Math.atan2(p.dot(front), p.dot(up));
    }
    ring.sort((a, b) => a.angle - b.angle);
  };
  angles(armhole, centreOf(armhole), point().set(0, 1, 0), point().set(0, 0, 1));
  angles(sleeveEdge, shoulder.clone().addScaledVector(axis, capLength), upward, forward);
  function sample(ring, angle) {
    let j = ring.findIndex(v => v.angle > angle);
    if (j === -1) j = 0;
    const a = ring[(j + ring.length - 1) % ring.length], b = ring[j];
    const turn = Math.PI * 2;
    const t = ((angle - a.angle + turn) % turn) / ((b.angle - a.angle + turn) % turn);
    return {
      p: a.p.clone().lerp(b.p, t), n: a.n.clone().lerp(b.n, t).normalize(),
      weights: blendWeights(a.weights, b.weights, t),
    };
  }
  const around = [...new Set([...armhole, ...sleeveEdge].map(v => v.angle))].sort((a, b) => a - b);
  const rows = [[], [], [], [], []];
  for (const angle of around) {
    const a = sample(armhole, angle), b = sample(sleeveEdge, angle);
    const chord = b.p.clone().sub(a.p), span = chord.length();
    const departure = chord.clone().addScaledVector(a.n, -chord.dot(a.n)).normalize();
    const arrival = chord.clone().addScaledVector(b.n, -chord.dot(b.n)).normalize();
    // Hermite tangents carry the fabric's contour over the deltoid and back
    // into the sleeve, including underneath an arm raised in guard.
    for (let j = 0; j < rows.length; j++) {
      const t = j / (rows.length - 1), ease = t * t * (3 - 2 * t);
      const position = a.p.clone().lerp(b.p, ease)
        .addScaledVector(departure, span * t * (1 - t) * (1 - t))
        .addScaledVector(arrival, -span * t * t * (1 - t));
      const normal = a.n.clone().lerp(b.n, t).normalize();
      rows[j].push(addVertex(cloth, position, normal, blendWeights(a.weights, b.weights, t)));
    }
  }
  for (let j = 1; j < rows.length; j++) {
    for (let i = 0; i < around.length; i++) {
      const next = (i + 1) % around.length;
      const a = rows[j-1][i], b = rows[j-1][next], c = rows[j][next], d = rows[j][i];
      if (side > 0) cloth.indices.push(a,b,c,a,c,d);
      else cloth.indices.push(a,c,b,a,d,c);
    }
  }
  sleeve.geometry = finishPanel(cloth);
  sleeve.geometry.computeBoundingBox();
}

export function prepareArmholes(surfaces) {
  const parts = new Map(surfaces.map(item => [item.source.name, item]));
  const coat = parts.get('Cross-wrapped_upper_kimono_1').source;
  const binding = parts.get('Cross-wrapped_upper_kimono_2').source;
  const torso = coat.geometry.attributes;
  const p = point(), tape = newPanel(), tapeKeys = new Set();
  const dye = new Float32Array(torso.position.count).fill(-.1);
  const oldTape = binding.geometry.attributes.position;
  for (let i = 0; i < oldTape.count; i++) tapeKeys.add(vertexKey(p.fromBufferAttribute(oldTape,i)));

  for (const [side,suffix] of [[-1,'R'],[1,'L']]) {
    const seams = new Map();
    for (let i = 0; i < torso.position.count; i++) {
      p.fromBufferAttribute(torso.position,i);
      if (side*p.x < .07) continue;
      const key = vertexKey(p);
      if (tapeKeys.has(key)) seams.set(key, { p: p.clone(), n: point().fromBufferAttribute(torso.normal,i), index:i });
    }
    const edges = [...seams.values()];
    const centre = new THREE.Box3().setFromPoints(edges.map(s => s.p)).getCenter(point());
    // Drop the underarm into the side of the wrap. Grade the alteration from
    // the obi upwards so the side is a long bias cut with no gathered ridge.
    function cut(x,y,z,out) {
      const flank = THREE.MathUtils.smoothstep(side*x,.078,.15);
      const amount = flank * THREE.MathUtils.smoothstep(y,1.036,1.15);
      const crest = THREE.MathUtils.smoothstep(y,1.175,1.383);
      const fromBelt = THREE.MathUtils.smoothstep(y,1.043,1.145);
      const sideEase = (-.013 + .040*fromBelt) * THREE.MathUtils.smoothstep(y,1.036,1.050) *
        (1-THREE.MathUtils.smoothstep(y,1.20,1.34));
      return out.set(x + side*(amount*(.010-.042*crest)+flank*sideEase),
        y - amount*(.038-.032*crest), z - amount*(.07+.10*crest)*(z-centre.z));
    }
    const jacobian = new THREE.Matrix3(), dx = point(), dy = point(), dz = point(), lo = point(), normal = point();
    const h = .0001, flankNormal = point();
    for (let i = 0; i < torso.position.count; i++) {
      p.fromBufferAttribute(torso.position,i);
      if (side*p.x <= .065 || p.y <= 1.036) continue;
      const {x,y,z} = p;
      cut(x+h,y,z,dx).sub(cut(x-h,y,z,lo)).divideScalar(2*h);
      cut(x,y+h,z,dy).sub(cut(x,y-h,z,lo)).divideScalar(2*h);
      cut(x,y,z+h,dz).sub(cut(x,y,z-h,lo)).divideScalar(2*h);
      jacobian.set(dx.x,dy.x,dz.x, dx.y,dy.y,dz.y, dx.z,dy.z,dz.z).invert().transpose();
      normal.fromBufferAttribute(torso.normal,i).applyMatrix3(jacobian).normalize();
      // Blend the old folded armhole shading into the rounded side panel.
      // Keep the inner lining's lighting oriented toward the inside.
      const flank = THREE.MathUtils.smoothstep(side*x,.078,.145) *
        THREE.MathUtils.smoothstep(y,1.046,1.116) * (1-THREE.MathUtils.smoothstep(y,1.210,1.333));
      flankNormal.set(x, -.010, (z-centre.z)*1.57).normalize();
      if(normal.dot(flankNormal)<0)flankNormal.negate();
      normal.lerp(flankNormal,flank*.91).normalize();
      torso.normal.setXYZ(i,normal.x,normal.y,normal.z);
      let nearest = edges[0].p, distance = Infinity;
      for (const edge of edges) {
        const d = p.distanceToSquared(edge.p);
        if (d < distance) { nearest = edge.p; distance = d; }
      }
      const width = .025 * THREE.MathUtils.smoothstep(nearest.y-centre.y,-.068,.023);
      dye[i] = width - Math.sqrt(distance) - .0001;
      cut(x,y,z,p);
      torso.position.setXYZ(i,p.x,p.y,p.z);
    }
    const outside = edges.filter(({p,n}) => n.y*(p.y-centre.y)+n.z*(p.z-centre.z) > 0);
    for (const edge of outside) {
      edge.p.fromBufferAttribute(torso.position,edge.index);
      edge.n.fromBufferAttribute(torso.normal,edge.index);
    }
    const lining = parts.get('Inset_sleeve_lining'+suffix);
    const armhole = closeSide(side,outside,torso,tape,lining.source);
    setInSleeve(parts.get('Tailored_layered_sleeve' + suffix + '_1').source,suffix,side,armhole);
    lining.source.material = coat.material;
    lining.zone = 'body';
  }
  const cotton = newPanel();
  cutCloth(coat.geometry, dye, tape, cotton);
  coat.geometry = finishPanel(cotton);
  binding.geometry = finishPanel(tape);
  coat.geometry.computeBoundingBox();
  coat.geometry.computeBoundingSphere();
}

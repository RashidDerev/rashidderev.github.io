import * as THREE from '../vendor/three.module.min.js';
import { vec, clamp } from './math.js';
import { surfaceHeight } from './bridge-space.js';

const UP=vec(0,1,0),FLOOR=.006;

// Each axis contributes the two actual vertices furthest apart along it.
// Include world up for first contact and distribute the rest on a hemisphere.
const supportAxes = [vec(1,0,0), UP, vec(0,0,1)];
for (let i = 0; i < 18; i++) {
  const y = (i + .5) / 18, radius = Math.sqrt(1 - y*y);
  const angle = i * Math.PI * (3 - Math.sqrt(5));
  supportAxes.push(vec(radius * Math.cos(angle), y, radius * Math.sin(angle)));
}

function measureSpans(meshes, inverse, axes) {
  const spans = axes.map(axis => ({axis, min: Infinity, max: -Infinity, low: vec(), high: vec()}));
  const vertex = vec(), matrix = new THREE.Matrix4();
  for (const mesh of meshes) {
    matrix.multiplyMatrices(inverse, mesh.matrixWorld);
    const positions = mesh.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      vertex.fromBufferAttribute(positions, i).applyMatrix4(matrix);
      for (const span of spans) {
        const distance = vertex.dot(span.axis);
        if (distance < span.min) { span.min = distance; span.low.copy(vertex); }
        if (distance > span.max) { span.max = distance; span.high.copy(vertex); }
      }
    }
  }
  return spans;
}

function supportHull(meshes, inverse) {
  const spans = measureSpans(meshes, inverse, supportAxes);
  const points = [];
  let restHeight = Infinity, normal = UP;
  for (const span of spans) {
    if (!Number.isFinite(span.min)) continue;
    for (const p of [span.low, span.high]) {
      if (!points.some(existing => existing.distanceToSquared(p) < 1e-10)) points.push(p);
    }
    const height = span.max - span.min;
    if (height < restHeight) { restHeight = height; normal = span.axis; }
  }
  if (!points.length) return { points: [vec()], normal: UP, restHeight: 0 };
  // Search fine angles on the small hull, then measure the winning plane
  // against the full mesh so its real extremities also touch the floor.
  let candidate = normal, bestEstimate = restHeight;
  for (let i = 0; i < 256; i++) {
    const y = (i + .5) / 256, radius = Math.sqrt(1 - y*y);
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    const axis = vec(radius*Math.cos(angle), y, radius*Math.sin(angle));
    let low = Infinity, high = -Infinity;
    for (const point of points) {
      const projection = point.dot(axis);
      low = Math.min(low, projection); high = Math.max(high, projection);
    }
    if (high - low < bestEstimate) { candidate = axis; bestEstimate = high - low; }
  }
  // The true optimum can sit between the sampled normals of the hull.
  const tangent = candidate.clone().cross(Math.abs(candidate.y) < .9 ? UP : supportAxes[0]).normalize();
  const bitangent = candidate.clone().cross(tangent);
  const nearby = [candidate];
  for (const radius of [.045, .11]) for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    nearby.push(candidate.clone().addScaledVector(tangent, radius * Math.cos(angle))
      .addScaledVector(bitangent, radius * Math.sin(angle)).normalize());
  }
  let best = null;
  for (const exact of measureSpans(meshes, inverse, nearby)) {
    const height = exact.max - exact.min;
    if (height < restHeight) { normal = exact.axis; restHeight = height; best = exact; }
  }
  if (best) points.push(best.low, best.high);
  return { points, normal, restHeight };
}

// A small rigid-body solver for severed mannequin pieces and dropped swords.
// Motion is integrated about the centre of mass. Floor impulses include torque,
// so the bottom of an upright leg acts as a pivot instead of freezing its spin.
export class RigidDebris {
  constructor(scene,visual,velocity,kind='part',groundHeight=surfaceHeight) {
    this.groundHeight=groundHeight;
    this.object=new THREE.Group();scene.add(this.object,visual);
    visual.updateWorldMatrix(true,true);
    const meshes=[];let volume=0;const centre=vec();
    const visit=object=>{
      if(!object.visible)return;
      if(object.isMesh) {
        object.geometry.computeBoundingBox();
        const box=object.geometry.boundingBox,scale=object.getWorldScale(vec()),size=box.getSize(vec()).multiply(scale);
        const mass=Math.max(1e-7,Math.abs(size.x*size.y*size.z));
        centre.addScaledVector(box.getCenter(vec()).applyMatrix4(object.matrixWorld),mass);volume+=mass;meshes.push(object);
      }
      object.children.forEach(visit);
    };
    visit(visual);
    if(volume>0)centre.divideScalar(volume);else centre.copy(visual.position);
    this.object.position.copy(centre);this.object.updateWorldMatrix(true,false);this.object.attach(visual);
    const hull = supportHull(meshes, this.object.matrixWorld.clone().invert());
    this.points = hull.points;
    this.restNormal = hull.normal;
    this.restHeight = hull.restHeight;
    const bounds=new THREE.Box3().setFromPoints(this.points),size=bounds.getSize(vec());
    this.mass=clamp(volume*900,.5,12);this.inverseMass=1/this.mass;
    this.inverseInertia=vec(
      12/(this.mass*Math.max(.002,size.y*size.y+size.z*size.z)),
      12/(this.mass*Math.max(.002,size.x*size.x+size.z*size.z)),
      12/(this.mass*Math.max(.002,size.x*size.x+size.y*size.y))
    );
    this.velocity=velocity.clone();
    const tipAxis=vec(velocity.z,0,-velocity.x);
    if(tipAxis.lengthSq()<.01)tipAxis.set(1,0,.35);
    this.angular=tipAxis.normalize().multiplyScalar(kind==='sword'?4:3.2).add(vec(0,.6,0));
    this.age=0;this.sleeping=false;this.settlingRotation=null;
    this.longest=Math.max(size.x,size.y,size.z);this.box=new THREE.Box3();this.height=size.y;
  }
  inertia(vector) {
    const inverse=this.object.quaternion.clone().invert();
    return vector.clone().applyQuaternion(inverse).multiply(this.inverseInertia).applyQuaternion(this.object.quaternion);
  }
  impulse(impulse,r) {
    this.velocity.addScaledVector(impulse,this.inverseMass);
    this.angular.add(this.inertia(r.clone().cross(impulse)));
  }
  denominator(r,normal) {
    return this.inverseMass+normal.dot(this.inertia(r.clone().cross(normal)).cross(r));
  }
  updateBounds() {
    this.object.updateMatrixWorld(true);
    this.box.makeEmpty();
    const vertex = vec();
    for (const point of this.points) this.box.expandByPoint(vertex.copy(point).applyMatrix4(this.object.matrixWorld));
    this.height = this.box.max.y - this.box.min.y;
  }
  settle(dt) {
    this.velocity.multiplyScalar(Math.exp(-6 * dt));
    this.object.position.addScaledVector(this.velocity, dt);
    this.object.quaternion.slerp(this.settlingRotation, 1 - Math.exp(-4 * dt));
    if (this.object.quaternion.angleTo(this.settlingRotation) < .006 && this.velocity.length() < .025) {
      this.object.quaternion.copy(this.settlingRotation); this.velocity.set(0,0,0); this.sleeping = true;
    }
    const p = vec();
    let contact = -Infinity;
    for (const point of this.points) {
      p.copy(point).applyQuaternion(this.object.quaternion).add(this.object.position);
      contact = Math.max(contact, this.groundHeight(p.x,p.z) + FLOOR - p.y);
    }
    this.object.position.y += contact;
    this.updateBounds();
  }
  update(dt) {
    if(this.sleeping)return;
    this.age+=dt;
    if (this.settlingRotation) { this.settle(dt); return; }
    const steps=Math.max(1,Math.ceil(dt/(1/180))),h=dt/steps;
    let touching=false;
    for(let step=0;step<steps;step++) {
      this.velocity.y-=9.81*h;
      this.angular.multiplyScalar(Math.exp(-.12*h));
      this.object.position.addScaledVector(this.velocity,h);
      const spin=this.angular.length();
      if(spin>1e-7)this.object.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(this.angular.clone().divideScalar(spin),spin*h)).normalize();
      for(let iteration=0;iteration<4;iteration++) {
        let deepest=null,penetration=0;
        for(const point of this.points) {
          const p=point.clone().applyQuaternion(this.object.quaternion).add(this.object.position);
          const depth=this.groundHeight(p.x,p.z)+FLOOR-p.y;
          if(depth>penetration){penetration=depth;deepest=p;}
        }
        if(!deepest)break;
        touching=true;
        this.object.position.y+=penetration;
        const r=deepest.sub(this.object.position),contact=this.angular.clone().cross(r).add(this.velocity);
        const normalSpeed=contact.y;
        if(normalSpeed>=0)continue;
        const normalImpulse=-(1+(normalSpeed<-.7?.10:0))*normalSpeed/this.denominator(r,UP);
        this.impulse(UP.clone().multiplyScalar(normalImpulse),r);
        const tangent=this.angular.clone().cross(r).add(this.velocity);tangent.y=0;
        const tangentSpeed=tangent.length();
        if(tangentSpeed>.0001) {
          tangent.divideScalar(tangentSpeed);
          const friction=Math.min(tangentSpeed/this.denominator(r,tangent),normalImpulse*.6);
          this.impulse(tangent.multiplyScalar(-friction),r);
        }
      }
    }
    // Once supported and slow, finish rolling onto a broad side. Gravity
    // impulses no longer fight the contact and keep the resting piece shaking.
    if(touching && this.age > 1 && this.velocity.length() < .75 && this.angular.length() < 4) {
      const normal = this.restNormal.clone().applyQuaternion(this.object.quaternion);
      if (normal.y < 0) normal.negate();
      this.settlingRotation = new THREE.Quaternion().setFromUnitVectors(normal, UP).multiply(this.object.quaternion);
      this.velocity.y = 0; this.angular.set(0,0,0);
      this.settle(dt);
    } else this.updateBounds();
  }
}

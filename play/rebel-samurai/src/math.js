import * as THREE from '../vendor/three.module.min.js';

export const TAU = Math.PI * 2;
export const clamp = THREE.MathUtils.clamp;
export const damp = (a, b, rate, dt) => THREE.MathUtils.lerp(a, b, 1 - Math.exp(-rate * dt));
export const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export function freshBladeGesture(delta,axis) {
  const length=delta.length();
  if(axis.lengthSq()<.01)return length>.23;
  const along=delta.dot(axis);
  return along<-.22||(length>.34&&Math.abs(along)<length*.42);
}
const down = vec(0, -1, 0);

// Carry the palm along the same rotation arc when the two frames pass 180°.
export function turnPalm(from, to, weight, arc) {
  const relative = from.clone().invert().multiply(to).normalize();
  if ((weight === 0 ? relative.w : relative.dot(arc)) < 0) {
    relative.set(-relative.x,-relative.y,-relative.z,-relative.w);
  }
  arc.copy(relative);
  if (weight === 1) return to;
  const axisLength = Math.hypot(relative.x,relative.y,relative.z);
  if (weight === 0 || axisLength < 1e-7) return from;
  const angle = weight * Math.atan2(axisLength, relative.w);
  const scale = Math.sin(angle) / axisLength;
  return from.multiply(relative.set(relative.x*scale, relative.y*scale, relative.z*scale, Math.cos(angle)));
}

// Exact two-link IK with an explicit bend plane. Segment lengths never change.
// Flexion is measured from a straight limb; a positive minimum prevents hyperextension.
export function solveTwoBone(origin, target, pole, a, b, minFlex = 0.1, maxFlex = 2.65) {
  const direction = target.clone().sub(origin);
  const requestedDistance = direction.length();
  if (requestedDistance < 1e-7) direction.set(0, -1, 0); else direction.divideScalar(requestedDistance);
  const maxDistance = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(minFlex));
  const minDistance = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(maxFlex));
  const distance = clamp(requestedDistance, minDistance, maxDistance);
  const along = (a * a - b * b + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, a * a - along * along));
  const bend = pole.clone().sub(origin);
  bend.addScaledVector(direction, -bend.dot(direction));
  if (bend.lengthSq() < 1e-8) {
    bend.set(Math.abs(direction.x) < .8 ? 1 : 0, 0, Math.abs(direction.x) < .8 ? 0 : 1);
    bend.addScaledVector(direction, -bend.dot(direction));
  }
  bend.normalize();
  return {
    joint: origin.clone().addScaledVector(direction, along).addScaledVector(bend, height),
    end: origin.clone().addScaledVector(direction, distance),
    flexion: Math.acos(clamp((distance * distance - a * a - b * b) / (2 * a * b), -1, 1)),
    error: Math.abs(requestedDistance - distance),
  };
}

export function orientBone(bone, start, end) {
  // Bend in the parent's frame so the limb keeps the roll of the torso.
  // An identical stance facing the opposite direction has the same local pose.
  const toParent = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  const localDirection = end.clone().sub(start).normalize().applyQuaternion(toParent);
  bone.quaternion.setFromUnitVectors(down, localDirection);
  bone.updateWorldMatrix(false, false);
}

export function setWorldQuaternion(object, worldQuaternion) {
  const parent = object.parent.getWorldQuaternion(new THREE.Quaternion());
  object.quaternion.copy(parent.invert().multiply(worldQuaternion));
  object.updateWorldMatrix(false, false);
}

// Stable critically damped spring; small substeps keep heavy blades well behaved at low FPS.
export class Spring {
  constructor(value = 0) { this.value = value; this.velocity = 0; }
  update(target, frequency, dt) {
    const steps = Math.max(1, Math.ceil(dt / .008));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.velocity += ((target - this.value) * frequency * frequency - 2 * frequency * this.velocity) * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
  reset(value = 0) { this.value = value; this.velocity = 0; }
}

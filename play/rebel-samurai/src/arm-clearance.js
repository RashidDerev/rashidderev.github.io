import { Matrix4 } from '../vendor/three.module.min.js';
import { clamp, vec } from './math.js';

// Posed clothing envelopes, expanded by the thickness of the arm. Transform
// the complete limb segments to unit spheres so a crossing between joints is
// detected even when the elbow and wrist themselves are both outside.
function envelope(bone, centre, radii) {
  const normalize = new Matrix4().makeScale(1/radii.x, 1/radii.y, 1/radii.z)
    .multiply(new Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z));
  return { bone, normalize, fromWorld: new Matrix4() };
}

export class ArmClearance {
  constructor(actor) {
    const belly = { guard: .019, imperial: .035, emperor: .045 }[actor.rank] ?? 0;
    this.zones = [
      envelope(actor.chest, vec(0, .018, .015), vec(.275, .25, .205 + belly*.35)),
      envelope(actor.pelvis, vec(0, .095, .021), vec(.233 + belly, .254, .197 + belly)),
    ];
    this.start = vec();
    this.end = vec();
    this.delta = vec();
    this.trial = vec();
  }

  update() {
    for (const zone of this.zones) {
      zone.fromWorld.copy(zone.bone.matrixWorld).invert().premultiply(zone.normalize);
    }
  }

  segmentDistanceSq(a, b, from) {
    const d = this.delta.subVectors(b, a);
    const t = clamp(-a.dot(d) / (d.lengthSq() || 1), from, 1);
    const x = a.x + d.x*t, y = a.y + d.y*t, z = a.z + d.z*t;
    return x*x + y*y + z*z;
  }

  armClearance(shoulder, elbow, wrist) {
    let margin = Infinity;
    for (const {fromWorld} of this.zones) {
      const a = this.start.copy(shoulder).applyMatrix4(fromWorld);
      const b = this.end.copy(elbow).applyMatrix4(fromWorld);
      // The deltoid meets the torso at the shoulder seam.
      margin = Math.min(margin, this.segmentDistanceSq(a, b, .29));
      a.copy(wrist).applyMatrix4(fromWorld);
      margin = Math.min(margin, this.segmentDistanceSq(b, a, 0));
    }
    return margin;
  }

  handClearance(wrist, grip) {
    let margin = Infinity;
    for (const {fromWorld} of this.zones) {
      const a = this.start.copy(wrist).applyMatrix4(fromWorld);
      const b = this.end.copy(grip).applyMatrix4(fromWorld);
      margin = Math.min(margin, this.segmentDistanceSq(a, b, 0));
    }
    return margin;
  }

  // For a fixed wrist the elbow lies on a circle. Adjust only its swivel,
  // which keeps both bone lengths, the flexion angle and the grip unchanged.
  fitElbow(shoulder, solution, outward) {
    const {joint, end} = solution;
    let best = this.armClearance(shoulder, joint, end);
    if (best >= 1) return best;
    const axis = end.clone().sub(shoulder).normalize();
    const radial = joint.clone().sub(shoulder);
    const centre = shoulder.clone().addScaledVector(axis, radial.dot(axis));
    radial.subVectors(joint, centre);
    const tangent = axis.clone().cross(radial);
    // Use the outward tangent of this arm's arc. Choosing between two safe
    // arcs by score can swap sides when breathing moves a shoulder a millimetre.
    const limit = clamp(2*tangent.dot(outward) / Math.max(.001, radial.length()), -1.05, 1.05);
    const elbowAt = (angle, point) => point.copy(centre)
      .addScaledVector(radial, Math.cos(angle)).addScaledVector(tangent, Math.sin(angle));
    let angle = 0;
    for (let i = 0; i < 5 && best < 1; i++) {
      const step = clamp(limit-angle, -.24, .24) * Math.min(1, 4*(1-Math.sqrt(best)));
      elbowAt(angle + step, this.trial);
      const margin = this.armClearance(shoulder, this.trial, end);
      if (margin <= best) break;
      angle += step * Math.min(1, (margin-best)/.025);
      elbowAt(angle, joint);
      best = this.armClearance(shoulder, joint, end);
    }
    return best;
  }
}

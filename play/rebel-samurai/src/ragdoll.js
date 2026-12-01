import * as THREE from '../vendor/three.module.min.js';
import { vec, smooth, angleDelta, clamp, solveTwoBone, setWorldQuaternion, turnPalm } from './math.js';
import { constrainToArena } from './bridge-space.js';

const up = vec(0, 1, 0);
const progress = (time, start, end) => smooth((time - start) / (end - start));
const angles = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const lerp = THREE.MathUtils.lerp;
const sideDuration = 1.91;
const backDuration = 2.16;
// Foot-local heel, toe and edge of the fitted Astra sandal (left outline).
const soleOutline = [[-.053,-.050],[-.063,-.022],[-.048,.135],[-.025,.192],
  [.015,.208],[.069,.191],[.088,.144],[.079,.097],[.031,-.051],[-.001,-.066]];

function palmOnDeck(chain, side, bearing, time) {
  const forearm = chain.end.clone().sub(chain.joint);
  const horizontal = Math.hypot(forearm.x, forearm.z);
  // Directly under the elbow there is no reliable heading on the floor.
  // Keep the last bearing there, then follow the solved forearm as it lands.
  const turn = 10 * Math.max(0, time - bearing.time) * smooth((horizontal - .012) / .045);
  bearing.yaw += clamp(angleDelta(bearing.yaw, Math.atan2(forearm.x, forearm.z)), -turn, turn);
  bearing.time = time;
  const fingers = vec(Math.sin(bearing.yaw), 0, Math.cos(bearing.yaw));
  const knuckles = fingers.clone().cross(up).multiplyScalar(side);
  const dip = Math.asin(clamp((chain.end.y - .015) / .16, 0, .80));
  fingers.applyAxisAngle(knuckles, side * clamp(Math.atan2(forearm.y, horizontal), -dip, .12));
  const wristX = knuckles.clone().cross(fingers);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(wristX, knuckles, fingers));
}

function aimFromPose(bone, start, end) {
  const toParent = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  const direction = end.clone().sub(start).normalize().applyQuaternion(toParent);
  const from = vec(0, -1, 0).applyQuaternion(bone.quaternion);
  bone.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(from, direction));
  bone.updateWorldMatrix(false, false);
}

function ankleClearance(orientation, side) {
  const normal = up.clone().applyQuaternion(orientation.clone().invert());
  const rim = normal.y >= 0 ? -.079 : -.054;
  let low = Infinity;
  for (const [x,z] of soleOutline) low = Math.min(low, normal.x * x * side + normal.y * rim + normal.z * z);
  const bevel = .009 * Math.min(1, Math.hypot(normal.x, normal.z) * 2);
  return .003 + bevel - low;
}

// The middle joint of a two-link chain lies on a circle perpendicular to
// the line between its ends. Slide along that circle if the chosen bend
// plane puts a knee or elbow inside the floor, preserving both lengths.
function clearDeck(origin, chain, floor) {
  if (chain.joint.y >= floor) return;
  const axis = chain.end.clone().sub(origin).normalize();
  const centre = origin.clone().addScaledVector(axis, chain.joint.clone().sub(origin).dot(axis));
  const spoke = chain.joint.clone().sub(centre), radius = spoke.length();
  const vertical = up.clone().addScaledVector(axis, -axis.y), gain = vertical.length();
  if (radius * gain < .00001) return;
  vertical.divideScalar(gain);
  const lateral = axis.clone().cross(vertical);
  if (lateral.dot(spoke) < 0) lateral.negate();
  const cosine = THREE.MathUtils.clamp((floor - centre.y) / (radius * gain), -1, 1);
  chain.joint.copy(centre).addScaledVector(vertical, radius * cosine)
    .addScaledVector(lateral, radius * Math.sqrt(Math.max(0, 1 - cosine * cosine)));
}

function followLeg(bone, start, end, previous, release, dt) {
  // A fully folded shin points almost straight back up the thigh. Transport
  // its roll from the previous frame rather than constructing a fresh roll
  // from antiparallel axes, which would spin the leg and its weighted cloth.
  const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  const direction = end.clone().sub(start).normalize().applyQuaternion(parent);
  const from = vec(0,-1,0).applyQuaternion(previous);
  const next = new THREE.Quaternion().setFromUnitVectors(from, direction).multiply(previous);
  const error = next.clone().invert().multiply(bone.quaternion);
  const spin = 2 * Math.atan2(error.y, error.w);
  const shortest = Math.atan2(Math.sin(spin), Math.cos(spin));
  next.multiply(new THREE.Quaternion().setFromAxisAngle(up, THREE.MathUtils.clamp(shortest, -dt*11, dt*11) * release));
  // At a corner the catch step can move the pelvis over its planted heel.
  // Limit the correction there as the former support foot is unloaded.
  previous.rotateTowards(next, 11 * dt);
  bone.quaternion.copy(previous);
  bone.updateWorldMatrix(false, false);
}

function supportedEnd(origin, direction, length, floor) {
  direction.normalize();
  const height = Math.min(.98, (floor - origin.y) / length);
  if (direction.y < height) {
    direction.y = 0;
    direction.setLength(Math.sqrt(1 - height * height));
    direction.y = height;
  }
  return origin.clone().addScaledVector(direction, length);
}

function landingCorrection(arena, minX, maxX, minZ, maxZ) {
  const x = arena.halfWidth - .13, z = arena.halfLength - .13;
  return vec(Math.max(0, -x - minX) + Math.min(0, x - maxX), 0,
    Math.max(0, -z - minZ) + Math.min(0, z - maxZ));
}

function keepPalmInArena(point, arena) {
  point.x = THREE.MathUtils.clamp(point.x, .22 - arena.halfWidth, arena.halfWidth - .22);
  point.z = THREE.MathUtils.clamp(point.z, .22 - arena.halfLength, arena.halfLength - .22);
  return point;
}

function landingRoom(arena, origin, right, forward, side) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  // Approximate the final head, feet and folded knees before choosing a side.
  for (const [lateral, depth, margin] of [[1.03,.16,.16],[-.64,.04,.16],[-.17,.37,.14]]) {
    const p = origin.clone().addScaledVector(right, side * lateral).addScaledVector(forward, depth);
    minX = Math.min(minX, p.x-margin); maxX = Math.max(maxX, p.x+margin);
    minZ = Math.min(minZ, p.z-margin); maxZ = Math.max(maxZ, p.z+margin);
  }
  return landingCorrection(arena, minX, maxX, minZ, maxZ);
}

function chooseLanding(arena, origin, right, forward, preferred) {
  let best;
  // Near a railing the fighter can turn into the clear length of the deck
  // during the catch step, instead of sliding the prone body away afterward.
  for (const turn of [0, -.55, .55, -1.0, 1.0]) {
    const across = right.clone().applyAxisAngle(up, turn), facing = forward.clone().applyAxisAngle(up, turn);
    for (const side of [preferred, -preferred]) {
      const shift = landingRoom(arena, origin, across, facing, side);
      const score = shift.length() + Math.abs(turn) * .10 + (side === preferred ? 0 : .018);
      if (!best || score < best.score) best = { score, turn, side, shift, across };
    }
    if (best.score < .025) break;
  }
  return best;
}

// Sample the live rig at contact. The stagger keeps one foot supporting the
// body, then gives way to a joint-space fall which retains every bone length.
export class Ragdoll {
  constructor(actor, impulse = vec(), zone = '') {
    this.actor = actor;
    actor.root.updateMatrixWorld(true);
    this.start = actor.root.position.clone();
    this.hips = actor.pelvis.position.clone();
    this.air = Math.max(0, actor.jumpY);
    this.airSpeed = this.air > 0 ? Math.min(.6, actor.jumpVelocity) : 0;
    this.right = vec(1, 0, 0).applyAxisAngle(up, actor.heading);
    this.forward = vec(0, 0, 1).applyAxisAngle(up, actor.heading);
    this.retreat = actor.hurtRetreat.clone();
    this.retreat.y = 0;
    if (this.retreat.lengthSq() < .001) this.retreat.copy(this.forward).negate();
    this.retreat.normalize();
    const lateral = this.right.dot(impulse);
    let side = Math.abs(lateral) > .1 ? Math.sign(lateral) : actor.team === 'enemy' ? 1 : -1;
    if (zone.endsWith('_leg')) side = zone.startsWith('left') ? 1 : -1;
    const hasArm = s => !actor.missing.has(s < 0 ? 'right_arm' : 'left_arm');
    if (!hasArm(side) && hasArm(-side)) side *= -1;
    this.shortStep = actor.missing.has('left_leg') || actor.missing.has('right_leg');
    const landing = this.start.clone().addScaledVector(this.retreat, this.shortStep ? .045 : .18);
    this.landing = chooseLanding(actor.arena, landing, this.right, this.forward, side);
    side = this.landing.side;
    this.braceSide = hasArm(side) ? side : hasArm(-side) ? -side : 0;
    this.handOpen = 0;
    this.freeHandOpen = 0;
    this.shoulders = actor.arms.map(arm => ({arm, start: arm.upper.position.clone()}));
    this.braceArm = actor.arms.find(arm => arm.side === this.braceSide);
    const facing = this.forward.clone().applyAxisAngle(up, this.landing.turn);
    this.landingFacing = facing;
    if (this.braceArm) {
      // A spot on the deck, kept in world space as the shoulder passes over it.
      this.handPlant = landing.clone().add(this.landing.shift)
        .addScaledVector(this.landing.across, side * (side === this.braceSide ? .60 : .44))
        .addScaledVector(facing, side === this.braceSide ? .29 : .23);
      keepPalmInArena(this.handPlant, actor.arena);
      this.handPlant.y = .031;
      const fingers = facing.clone().addScaledVector(this.landing.across, this.braceSide * .29).normalize();
      this.braceBearing = {yaw: Math.atan2(fingers.x, fingers.z), time: 0, arc: new THREE.Quaternion()};
      this.elbowBend = vec();
      this.elbowTime = 0;
    }
    // The first collapse differs by fighter. Cycling per actor also gives
    // repeated bouts at the same location both endings, independently of FPS.
    const take = actor.fallSequence ?? (actor.team === 'enemy' ? 1 : 0);
    actor.fallSequence = (take + 1) % 3;
    this.rollOntoBack = take === 1;
    this.curled = take === 2;
    this.looseArm = actor.arms.find(arm => arm !== this.braceArm && hasArm(arm.side));
    this.looseBearing = {yaw: Math.atan2(facing.x, facing.z), time: 0, arc: new THREE.Quaternion()};
    this.rate = this.shortStep ? 1.84 : 1.63;
    this.duration = this.rollOntoBack ? backDuration : sideDuration;
    this.age = 0;
    this.railOffset = vec();
    this.tracks = [];
    this.supports = [];
    const track = (bone, flinch, kneel, seated, rest, delay = 0, back = null, neutral = null) => {
      const pose = xyz => {
        const q = angles(...xyz);
        return neutral ? q.multiply(neutral) : q;
      };
      this.tracks.push({bone, initial: bone.quaternion.clone(), flinch: pose(flinch),
        kneel: pose(kneel), seated: pose(seated), rest: pose(rest), delay, back});
    };
    const support = (bone, center, radii) => this.supports.push({ bone, center: vec(...center), radii: vec(...radii),
      trunk: bone === actor.pelvis || bone === actor.chest });
    const fold = zone === 'torso' ? 1 : .65;
    // The pelvis sits on the near hip while the upper body is still held up
    // on the bracing arm. The shoulder, then the tucked head, come down last.
    const flatHips = angles(0, .10*side, -1.54*side).multiply(angles(0, -1.56*side, 0));
    track(actor.pelvis, [.11, 0, -.05*side], [.29, .09*side, -.40*side], [.04, .14*side, -1.18*side], [-.09, .05*side, -1.25*side], 0, flatHips);
    track(actor.spine, [.46*fold, -.08*side, .09*side], [.51*fold, -.09*side, -.08*side], [.31, .15*side, .19*side], [.22, .21*side, .02*side], .04, angles(-.02, .05*side, 0));
    track(actor.chest, [.38*fold, .15*side, .02*side], [.30, .17*side, -.09*side], [.23, .20*side, -.04*side], [.16, .25*side, -.54*side], .07, angles(-.05, -.07*side, .02*side));
    track(actor.neck, [.20, -.06*side, 0], [.15, -.16*side, .03*side], [.10, -.15*side, .07*side], [.07, -.15*side, -.23*side], .11, angles(.06, -.23*side, 0));
    track(actor.head, [.20, 0, 0], [.16, 0, .05*side], [.14, -.04*side, .06*side], [.10, .07*side, .03*side], .14, angles(.12, -.39*side, 0));
    support(actor.pelvis, [0, .015, 0], [.16, .10, .12]);
    support(actor.pelvis, [0, -.064, 0], [.183, .09, .13]);
    support(actor.chest, [0, .07, 0], [.18, .18, .12]);
    if (!actor.missing.has('head')) support(actor.head, [0, .015, 0], [.103, .14, .115]);
    if (this.rollOntoBack) {
      // The obi lies along the back; the hair knot can precede the scalp
      // into contact as the face turns upward.
      support(actor.pelvis, [0, -.15, -.134], [.045,.018,.005]);
      if (!actor.missing.has('head')) support(actor.head, [0,.20,-.098], [.073,.073,.070]);
    }
    this.feet = actor.legs.map(leg => {
      const s = leg.side, lowerSide = s === side;
      track(leg.upper, [-.38, 0, s*.12], [lowerSide ? -.66 : -1.29, s*.08, s*.08], [lowerSide ? -.55 : -1.28, s*.08, s*.11], [lowerSide ? -.38 : this.curled ? -1.14 : -.72, s*.08, lowerSide ? -s*.18 : side*.17]);
      track(leg.lower, [.73, 0, 0], [lowerSide ? 2.48 : 2.13, 0, 0], [lowerSide ? 1.59 : 1.84, 0, 0], [lowerSide ? .56 : this.curled ? 1.42 : 1.03, 0, 0]);
      track(leg.ankle, [-.26, 0, 0], [lowerSide ? -.03 : -.67, 0, 0], [-.31, s*.08, 0], [-.15, s*.10, 0]);
      if (!actor.missing.has(s < 0 ? 'right_leg' : 'left_leg')) {
        support(leg.lower, [0, 0, 0], [.09, .065, .09]);
        support(leg.ankle, [0, -.042, .053], [.052, .036, .114]);
      }
      return { leg, start: leg.ankle.getWorldPosition(vec()), orientation: leg.ankle.getWorldQuaternion(new THREE.Quaternion()),
        thighRoll: leg.upper.quaternion.clone(), shinRoll: leg.lower.quaternion.clone() };
    });
    this.firstFoot = this.feet[0].start.dot(this.retreat) >= this.feet[1].start.dot(this.retreat) ? 0 : 1;
    for (const arm of actor.arms) {
      const s = arm.side, lowerSide = s === side;
      // The flared Astra shoulder binding reaches beyond the sleeve sphere.
      // This point on its outer seam can touch down before the upper arm.
      support(actor.chest, [s*.314, .166, .045], [.008, .012, .012]);
      if (this.rollOntoBack) support(actor.chest, [s*.313, .163, -.071], [.003, .003, .004]);
      track(arm.clavicle, [.02, s*.06, 0], [.02, s*.12, 0], [.09, s*.17, 0], [0, s*.10, 0]);
      track(arm.upper, [-.34, s*.12, -s*.28], [lowerSide ? -.94 : -.18, s*.12, -s*.18], [-.42, -s*.12, -s*.23], [lowerSide ? -1.05 : -.36, lowerSide ? -s*.22 : -s*.35, lowerSide ? -s*.26 : -s*.17]);
      track(arm.lower, [-1.74, s*.13, -s*.52], [-1.64, s*.11, -s*.51], [-1.38, -.05*s, -s*.37], [lowerSide ? -.48 : -1.26, -s*.10, lowerSide ? -s*.11 : -s*.24]);
      track(arm.wrist, [.08, 0, s*.12], [.10, 0, s*.10], [.11, .07*s, s*.12], [.14, s*.14, s*.12], 0, null, arm.relaxedWrist);
      if (!actor.missing.has(s < 0 ? 'right_arm' : 'left_arm')) {
        support(arm.upper, [0, -.04, 0], [.063, .10, .069]);
        support(arm.upper, [s*.006, -.301, 0], [.085, .063, .083]);
        support(arm.lower, [0, -.03, 0], [.045, .07, .045]);
        if (s !== this.braceSide) {
          if (arm.relaxedWrist) support(arm.wrist, [0, 0, .042], [.035, .044, .062]);
          else support(arm.wrist, [0, -.035, 0], [.046, .062, .045]);
        }
      }
    }
  }

  plantFeet(time, air, dt, back) {
    this.feet.forEach(({ leg, start, orientation, thighRoll, shinRoll }, i) => {
      const near = leg.side === this.landing.side;
      const release = progress(time, near ? .91 : 1.04, near ? 1.48 : 1.62);
      const first = i === this.firstFoot;
      const step = first ? progress(time, .11, .44) : progress(time, .39, .69);
      const target = start.clone().addScaledVector(this.retreat, this.shortStep ? 0 : step * (first ? .245 : .105));
      target.y = lerp(start.y - this.air, .079, progress(time, 0, .22)) + air;
      if (!this.shortStep) target.y += Math.sin(step * Math.PI) * .038;
      const hip = leg.upper.getWorldPosition(vec());
      const pole = hip.clone().add(this.forward).addScaledVector(this.right, leg.side * .12);
      // Let one knee bear the weight while the opposite foot stays planted.
      // Position knee and heel together so the shin can fold back onto the
      // deck without the ankle sweeping below the boards during a blend.
      const tuck = near ? progress(time, .30, .70) : progress(time, .64, .97);
      const thighLength = leg.lower.position.length(), shinLength = leg.ankle.position.length();
      const restingAnkle = leg.ankle.getWorldPosition(vec()), restingKnee = leg.lower.getWorldPosition(vec());
      const blend = progress(time, 0, .08);
      const planted = orientation.clone().multiply(angles(tuck * (near ? .33 : .16), 0, 0));
      const ankleRotation = leg.ankle.getWorldQuaternion(new THREE.Quaternion()).slerp(planted, blend * (1-release));
      const sole = ankleClearance(ankleRotation, leg.side);
      target.y = Math.max(target.y, sole);
      const chain = solveTwoBone(hip, target, pole, thighLength, shinLength, .08, 2.79);
      chain.joint.copy(supportedEnd(hip, chain.joint.clone().sub(hip), thighLength, .143));
      chain.end.copy(supportedEnd(chain.joint, chain.end.clone().sub(chain.joint), shinLength, sole));
      if (tuck > 0) {
        // Once the load moves onto the knee it becomes the pivot. Direct
        // the heel from that joint, avoiding a pole flip as it passes the hip.
        const drop = THREE.MathUtils.clamp((hip.y - air - (near ? .143 : .17)) / thighLength, -.4, .97);
        const kneeDir = this.landingFacing.clone().addScaledVector(this.landing.across, leg.side * (near ? .16 : .38))
          .setLength(Math.sqrt(1 - drop * drop));
        kneeDir.y = -drop;
        kneeDir.lerp(restingKnee.clone().sub(hip).normalize(), release);
        const originalShin = chain.end.clone().sub(chain.joint).normalize();
        const knee = supportedEnd(hip, chain.joint.clone().sub(hip).normalize().lerp(kneeDir.normalize(), tuck), thighLength, .143);
        const lift = THREE.MathUtils.clamp((air + Math.max(sole, .115) - knee.y) / shinLength, -.94, .94);
        const shinDir = this.landingFacing.clone().negate().addScaledVector(this.landing.across, leg.side * .52)
          .setLength(Math.sqrt(1 - lift * lift));
        shinDir.y = lift;
        shinDir.lerp(restingAnkle.clone().sub(restingKnee).normalize(), release);
        chain.joint.copy(knee);
        chain.end.copy(supportedEnd(knee, originalShin.lerp(shinDir.normalize(), tuck), shinLength, sole));
      }
      if (back > 0) {
        // As the back takes the load, the heels settle into the deck. Leave
        // one knee bent and allow the other leg to slide out a little longer.
        const heelward = this.landing.across.clone().multiplyScalar(-this.landing.side);
        const splay = this.landingFacing.clone().multiplyScalar(leg.side * this.landing.side);
        const kneeY = near ? .17 : .32;
        const kneeSlope = THREE.MathUtils.clamp((kneeY - hip.y) / thighLength, -.95, .95);
        const thighDir = heelward.clone().addScaledVector(splay, near ? .22 : .39)
          .setLength(Math.sqrt(1 - kneeSlope * kneeSlope));
        thighDir.y = kneeSlope;
        const oldShin = chain.end.clone().sub(chain.joint).normalize();
        chain.joint.copy(supportedEnd(hip, chain.joint.clone().sub(hip).normalize().lerp(thighDir, back), thighLength, .143));
        const shinSlope = THREE.MathUtils.clamp((sole - chain.joint.y) / shinLength, -.98, .98);
        const shinDir = heelward.addScaledVector(splay, near ? .08 : -.25).setLength(Math.sqrt(1 - shinSlope * shinSlope));
        shinDir.y = shinSlope;
        chain.end.copy(supportedEnd(chain.joint, oldShin.lerp(shinDir, back), shinLength, sole));
      }
      followLeg(leg.upper, hip, chain.joint, thighRoll, release, dt);
      followLeg(leg.lower, leg.lower.getWorldPosition(vec()), chain.end, shinRoll, release, dt);
      setWorldQuaternion(leg.ankle, ankleRotation);
    });
  }

  brace(time, air, savePlane = true) {
    const weight = progress(time, .24, .66);
    if (!this.braceArm || weight === 0) return;
    const arm = this.braceArm, shoulder = arm.upper.getWorldPosition(vec());
    const target = this.handPlant.clone();
    target.y += air + .29 * (1 - progress(time, .36, .75));
    const release = progress(time, 1.30, this.rollOntoBack ? 1.98 : 1.81);
    if (release > 0) {
      const towardFeet = this.landing.across.clone().multiplyScalar(-this.landing.side);
      const rest = shoulder.clone().addScaledVector(towardFeet, this.rollOntoBack ? .32 : .19)
        .addScaledVector(this.landingFacing, this.rollOntoBack ? arm.side * this.landing.side * .24 : this.curled ? .34 : .45);
      rest.y = .050;
      keepPalmInArena(rest, this.actor.arena);
      target.lerp(rest, release);
    }
    const pole = shoulder.clone().addScaledVector(this.landing.across, arm.side * .50)
      .addScaledVector(this.forward, -.48);
    pole.y = Math.max(pole.y + .32, .44);
    if (release > 0) {
      const restingElbow = shoulder.clone().addScaledVector(this.landing.across, this.landing.side * .29)
        .addScaledVector(this.landingFacing, .25);
      restingElbow.y = .085;
      pole.lerp(restingElbow, release);
    }
    if (weight < 1) {
      target.lerp(arm.wrist.getWorldPosition(vec()), 1 - weight);
      pole.lerp(arm.lower.getWorldPosition(vec()), 1 - weight);
    }
    const chain = solveTwoBone(shoulder, target, pole, arm.lower.position.length(), arm.wrist.position.length(), .17, 2.67);
    const cuffHeight = lerp(.105, .102, release);
    clearDeck(shoulder, chain, cuffHeight);
    // The hand may pass directly under the shoulder. Carry the last elbow
    // plane through the singularity rather than swinging around the wrist.
    const axis = chain.end.clone().sub(shoulder).normalize();
    const mid = shoulder.clone().addScaledVector(axis, chain.joint.clone().sub(shoulder).dot(axis));
    const spoke = chain.joint.clone().sub(mid);
    const previous = this.elbowBend.clone().projectOnPlane(axis);
    if (previous.lengthSq() > .001 && spoke.lengthSq() > .00001) {
      const swivel = Math.atan2(axis.dot(previous.clone().cross(spoke)), previous.dot(spoke));
      const limit = (time - this.elbowTime) * 6;
      previous.setLength(spoke.length()).applyAxisAngle(axis, THREE.MathUtils.clamp(swivel, -limit, limit));
      chain.joint.copy(mid).add(previous);
      clearDeck(shoulder, chain, cuffHeight);
    }
    if (savePlane) {
      this.elbowBend.subVectors(chain.joint, mid).normalize();
      this.elbowTime = time;
    }
    aimFromPose(arm.upper, shoulder, chain.joint);
    aimFromPose(arm.lower, chain.joint, chain.end);
    const palm = palmOnDeck(chain, arm.side, this.braceBearing, time);
    const wrist = arm.wrist.getWorldQuaternion(new THREE.Quaternion());
    setWorldQuaternion(arm.wrist, turnPalm(wrist, palm, weight, this.braceBearing.arc));
  }

  settleFreeArm(weight) {
    const arm = this.looseArm;
    if (!arm || weight <= 0) return;
    const shoulder = arm.upper.getWorldPosition(vec());
    const heelward = this.landing.across.clone().multiplyScalar(-this.landing.side);
    const outward = this.rollOntoBack ? -1 : 1;
    const target = shoulder.clone().addScaledVector(heelward, this.curled ? .095 : .18)
      .addScaledVector(this.landingFacing, outward * (this.rollOntoBack ? .38 : .24));
    target.y = .0615 + .022 * Math.sin(Math.PI * weight);
    keepPalmInArena(target, this.actor.arena);
    const pole = shoulder.clone().addScaledVector(heelward, .40).addScaledVector(this.landingFacing, outward * .20);
    pole.y = .10;
    target.lerp(arm.wrist.getWorldPosition(vec()), 1-weight);
    pole.lerp(arm.lower.getWorldPosition(vec()), 1-weight);
    const chain = solveTwoBone(shoulder, target, pole, arm.lower.position.length(), arm.wrist.position.length(), .15, 2.75);
    clearDeck(shoulder, chain, .104);
    aimFromPose(arm.upper, shoulder, chain.joint);
    aimFromPose(arm.lower, chain.joint, chain.end);
    const palm = palmOnDeck(chain, arm.side, this.looseBearing, this.age);
    const wrist = arm.wrist.getWorldQuaternion(new THREE.Quaternion());
    setWorldQuaternion(arm.wrist, turnPalm(wrist, palm, weight, this.looseBearing.arc));
  }

  settleHead(weight) {
    if (weight <= 0 || this.actor.missing.has('head')) return;
    const {neck, head} = this.actor;
    const pivot = neck.getWorldPosition(vec()), target = head.getWorldPosition(vec());
    const direction = target.clone().sub(pivot), length = direction.length();
    const rotation = head.getWorldQuaternion(new THREE.Quaternion());
    const normal = up.clone().applyQuaternion(rotation.clone().invert());
    // The temple or the back of the head takes the load. The tied hair
    // projects behind the head, so account for it when the face turns up.
    const scalp = .0055 + Math.hypot(.117*normal.x, .147*normal.y, .14*normal.z);
    const bun = .004 - .18*normal.y + .095*normal.z + Math.hypot(.075*normal.x,.065*normal.y,.069*normal.z);
    const slope = THREE.MathUtils.clamp((Math.max(scalp,bun) - pivot.y) / length, -.95,.95);
    const down = direction.clone().setY(0).setLength(Math.sqrt(1-slope*slope)).setY(slope);
    const tilt = new THREE.Quaternion().setFromUnitVectors(direction.normalize(), down);
    const hinge = neck.getWorldQuaternion(new THREE.Quaternion());
    setWorldQuaternion(neck, hinge.clone().slerp(tilt.multiply(hinge), weight));
    // Counter-rotate the head as the neck gives way. This lets the temple
    // come to rest without burying the hair knot or twisting the chin down.
    setWorldQuaternion(head, rotation);
  }

  fitToDeck(settle, dt) {
    const a = this.actor, center = vec();
    let low = Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    // Oriented ellipsoid supports include the sleeves and soles. Shift the
    // entire pose at a rail so its joints can never be squeezed together.
    const unload = progress(this.age, 1.05, 1.54);
    for (const { bone, center: local, radii, trunk } of this.supports) {
      center.copy(local).applyMatrix4(bone.matrixWorld);
      const m = bone.matrixWorld.elements;
      const extent = i => Math.hypot(m[i]*radii.x, m[i+4]*radii.y, m[i+8]*radii.z);
      const x = extent(0), z = extent(2);
      low = Math.min(low, center.y - extent(1) + (trunk ? 0 : .60 * unload));
      minX = Math.min(minX, center.x - x); maxX = Math.max(maxX, center.x + x);
      minZ = Math.min(minZ, center.z - z); maxZ = Math.max(maxZ, center.z + z);
    }
    for (const {leg} of this.feet) {
      if (a.missing.has(leg.side < 0 ? 'right_leg' : 'left_leg')) continue;
      const sole = leg.ankle.matrixWorld.elements[13] - ankleClearance(leg.ankle.getWorldQuaternion(new THREE.Quaternion()), leg.side);
      low = Math.min(low, sole + .007 + .60 * unload);
    }
    const correction = landingCorrection(a.arena, minX, maxX, minZ, maxZ);
    // Clear the rail immediately. When a tucked limb no longer needs that
    // clearance, ease the shift out instead of snapping the whole body back.
    for (const axis of ['x','z']) {
      const previous = this.railOffset[axis], required = correction[axis];
      this.railOffset[axis] = previous * required >= 0 && Math.abs(previous) > Math.abs(required)
        ? Math.sign(previous) * Math.max(Math.abs(required), Math.abs(previous) - dt*.70)
        : required;
    }
    a.position.add(this.railOffset);
    a.root.position.copy(a.position);
    const lift = .007 - low;
    a.pelvis.position.y += lift > 0 ? lift : lift * settle;
    a.root.updateMatrixWorld(true);
  }

  update(dt) {
    if (this.age >= this.duration) return;
    this.age = Math.min(this.duration, this.age + dt * this.rate);
    const t = this.age, a = this.actor;
    const flinch = progress(t, 0, .22), stagger = progress(t, .10, .56);
    const kneel = progress(t, .14, .76), sit = progress(t, .60, 1.06), roll = progress(t, .87, 1.49);
    const back = this.rollOntoBack ? progress(t, 1.31, 2.00) : 0;
    const release = progress(t, 1.22, this.duration - .04);
    this.handOpen = this.braceArm ? progress(t, .025, .48) * (1-.16*release) : 0;
    this.freeHandOpen = .52 * progress(t, .035, .44) + .18 * progress(t, 1.38, this.duration);
    const airTime = t / this.rate;
    a.jumpY = Math.max(0, this.air + this.airSpeed * airTime - 4.905 * airTime * airTime);
    a.position.copy(this.start).addScaledVector(this.retreat, stagger * (this.shortStep ? .045 : .18))
      .addScaledVector(this.landing.across, this.landing.side * (.055*kneel + .145*sit + .015*roll))
      .addScaledVector(this.landingFacing, -.12 * back)
      .addScaledVector(this.landing.shift, kneel);
    constrainToArena(a.position,null,a.arena);
    a.root.position.copy(a.position);
    a.root.rotation.y = a.heading + this.landing.turn * progress(t, .15, .90);
    a.pelvis.position.copy(this.hips);
    const caught = lerp(this.hips.y - this.air, .79, flinch);
    const sideHeight = lerp(lerp(lerp(caught, .34, kneel), .265, sit), .25, roll);
    a.pelvis.position.y = lerp(sideHeight, .118, back) + a.jumpY;
    for (const key of this.tracks) {
      key.bone.quaternion.copy(key.initial).slerp(key.flinch, flinch).slerp(key.kneel, kneel)
        .slerp(key.seated, sit).slerp(key.rest, progress(t, .87 + key.delay, 1.49 + key.delay));
      if (back > 0 && key.back) key.bone.quaternion.slerp(key.back, progress(t, 1.31 + key.delay, 1.92 + key.delay));
    }
    if (!this.rollOntoBack) a.pelvis.rotateY(this.landing.side * (this.curled ? .27 : -.12) * release);
    if (back > 0) {
      const side = this.landing.side;
      // Rotate about the long axis of the body already on its side. The hip
      // rolls through first, followed by the ribs, with a little head lag.
      for (const leg of a.legs) {
        const outside = leg.side !== side;
        leg.upper.rotateX(back * (outside ? .45 : -.13));
        leg.upper.rotateZ(leg.side * back * .19);
        leg.lower.rotateX(back * (outside ? -.68 : .14));
      }
      for (const arm of a.arms) {
        arm.upper.quaternion.slerp(angles(-.05, 0, arm.side * .44), back);
        arm.lower.quaternion.slerp(angles(-.32, -.12*side, -arm.side * 1.04), back);
      }
    }
    a.root.updateMatrixWorld(true);
    for (const {arm,start} of this.shoulders) {
      // Let the humerus settle inside the flared shoulder of the jacket.
      // The bound rim of the garment keeps its own shape against the deck.
      const sink = this.rollOntoBack ? .076 : arm.side === this.landing.side ? .066 : .014;
      const down = up.clone().applyQuaternion(arm.clavicle.getWorldQuaternion(new THREE.Quaternion()).invert()).negate();
      arm.upper.position.copy(start).addScaledVector(down, sink * release);
    }
    a.root.updateMatrixWorld(true);
    const legStep = dt * this.rate * (release > 0 ? .5 : 1);
    this.plantFeet(t, a.jumpY, legStep, back);
    a.root.updateMatrixWorld(true);
    this.brace(t, a.jumpY, t < .66);
    a.root.updateMatrixWorld(true);
    this.fitToDeck(progress(t, .93, 1.58), dt);
    if (release > 0) {
      this.plantFeet(t, a.jumpY, legStep, back);
      this.settleHead(release);
      this.settleFreeArm(release);
    }
    // Contact fitting can move the shoulder when the knee or hip lands.
    // Resolve the planted wrist again in that corrected frame.
    if (t >= .66) {
      this.brace(t, a.jumpY);
      a.root.updateMatrixWorld(true);
    }
  }
}

import * as THREE from '../vendor/three.module.min.js';
import { angleDelta, vec, orientBone, setWorldQuaternion, solveTwoBone, turnPalm } from './math.js';
import { sampleSheathedSword, setScabbardFade } from './scabbard.js';

const phase = THREE.MathUtils.smoothstep;
const up = vec(0, 1, 0);
const quat = () => new THREE.Quaternion();
const euler = (x, y, z) => quat().setFromEuler(new THREE.Euler(x, y, z));
export const drawStart = .23, bladeClear = .51;
const crest = .745;
const drop = .822;
const planted = .946;
const waitingShoulderYaw = -THREE.MathUtils.degToRad(24);

function blendBody(joint, x, y, z, guard) {
  joint.quaternion.slerp(euler(x, y, z), 1 - guard);
}

function poseArm(arm, target, pole, orientation) {
  const shoulder = arm.upper.getWorldPosition(vec());
  arm.solution = solveTwoBone(shoulder, target, pole, -arm.lower.position.y, -arm.wrist.position.y, .11, 2.63);
  orientBone(arm.upper, shoulder, arm.solution.joint);
  orientBone(arm.lower, arm.solution.joint, arm.solution.end);
  setWorldQuaternion(arm.wrist, orientation);
}

// Sampled after Character.update, so the closing pose is always the same one
// that the active camera, character proportions and normal sword IK would give.
export class DuelIntro {
  constructor(actor) {
    this.actor = actor;
    this.case = actor.scabbard;
    this.mount = actor.scabbardRest;
    this.guardPosition = vec();
    this.guardRotation = quat();
    this.reachArcs = actor.arms.map(() => quat());
    this.releaseArc = quat();
    this.restYaw = actor.team==='player' ? 0 : actor.rank==='emperor' ? -.19 : waitingShoulderYaw;
    this.waitingYaw = this.restYaw;
  }

  alignWaitingStance(opponentPosition) {
    const a = this.actor;
    const bearing = Math.atan2(opponentPosition.x - a.position.x, opponentPosition.z - a.position.z);
    this.waitingYaw = angleDelta(a.heading, bearing) + this.restYaw;
  }

  body(p, reach, pull, rise, lower, catchWeight) {
    const a = this.actor;
    const finish = phase(p, bladeClear, planted);
    const breath = Math.sin(a.time * 1.64 + (a.team === 'enemy' ? 2.2 : .3));
    const turn = reach - 1.44 * pull;
    const waiting = 1 - reach;
    const yaw = this.waitingYaw * waiting;
    const shift = .012 * (phase(p, .20, .33) - phase(p, bladeClear, crest)) - .009 * waiting;
    const upright=a.rank==='emperor'?waiting:0;
    a.pelvis.position.lerp(vec(shift, .953 + breath * .004 - .018 * reach + .009 * pull - .008 * waiting + .025*upright, .004), 1-finish);
    blendBody(a.pelvis, -.012, .19 * turn + .55 * yaw, -.012 * reach, finish);
    blendBody(a.spine, .015 - .031*upright + .10 * reach - .095 * pull, .27 * turn + .24 * yaw, -.10 * reach + .13 * pull, finish);
    blendBody(a.chest, -.017 - .012 * breath + .09 * reach - .11 * pull, .34 * turn + .21 * yaw, -.035 * reach, finish);
    blendBody(a.neck, .025 + .13 * reach - .14 * pull, -.23 * turn, 0, finish);
    blendBody(a.head, .065 * reach - .08 * pull, -.31 * turn + .026 * breath, .012 * breath, finish);
    const high = rise - lower;
    a.pelvis.position.y += .011 * high - .030 * catchWeight;
    a.pelvis.position.z += .019 * catchWeight;
    a.spine.rotation.x += -.076 * high + .065 * catchWeight;
    a.chest.rotation.y -= .105 * high;
    a.neck.rotation.x += .045 * high;
    a.head.rotation.y += .073 * high;
    for (const arm of a.arms) {
      arm.clavicle.rotation.z = THREE.MathUtils.lerp(arm.side * (-.055 + .09 * reach), arm.clavicle.rotation.z, finish);
      arm.clavicle.position.y += .018 * high;
    }
    a.root.updateMatrixWorld(true);
  }

  gaze(target, weight) {
    if (!target || weight <= 0) return;
    const a = this.actor;
    for (const joint of [a.neck, a.head]) {
      const forward = a.head.getWorldDirection(vec());
      const origin = a.getGazePoint(vec());
      // Aim from the plane of the pivot: the eye's offset along the sightline
      // does not change which way the face should turn.
      origin.addScaledVector(forward, a.head.getWorldPosition(vec()).sub(origin).dot(forward));
      const direction = target.clone().sub(origin).normalize();
      const correction = quat().setFromUnitVectors(forward, direction);
      const share = joint === a.neck ? .40 * weight : weight;
      const turn = quat().slerp(correction, share);
      setWorldQuaternion(joint, turn.multiply(joint.getWorldQuaternion(quat())));
    }
  }

  feet(p) {
    const a = this.actor;
    for (const leg of a.legs) {
      const step = leg.side < 0 ? phase(p, .28, .54) : phase(p, .65, planted);
      // Keep the leading sandal planted at its waiting angle until this leg steps.
      const stanceYaw = .70 * this.waitingYaw;
      const target = a.root.localToWorld(vec(leg.side * .158, .079, leg.side * .022).applyAxisAngle(up, stanceYaw));
      target.lerp(leg.planted, step);
      target.y += .028 * Math.sin(Math.PI * step);
      const hip = leg.upper.getWorldPosition(vec());
      const pole = a.root.localToWorld(vec(leg.side * .23, .66, .90).applyAxisAngle(up, stanceYaw * (1-step)));
      leg.solution = solveTwoBone(hip, target, pole, -leg.lower.position.y, -leg.ankle.position.y, .09, 2.45);
      orientBone(leg.upper, hip, leg.solution.joint);
      orientBone(leg.lower, leg.solution.joint, leg.solution.end);
      const foot = quat().setFromAxisAngle(up, leg.rotation + stanceYaw * (1-step));
      foot.multiply(euler(.10 * Math.sin(Math.PI * 2 * step), 0, 0));
      setWorldQuaternion(leg.ankle, foot);
    }
  }

  setCase(pull) {
    // The sheathed prop pivots on the sash; the supporting hand carries
    // the mouth a short distance as the two props separate.
    this.case.position.copy(this.mount.position).addScaledVector(vec(.10, .035, .105), pull);
    this.case.quaternion.copy(this.mount.quaternion).premultiply(euler(.10 * pull, -1.42 * pull, .12 * pull));
    this.case.updateWorldMatrix(true, false);
  }

  sword(p, pull, rise, lower, catchWeight) {
    const a = this.actor;
    this.setCase(pull);
    sampleSheathedSword(this.case, 1.04 * pull, a.sword.position, a.sword.quaternion);
    if (rise > 0) {
      // Give the hilt its own overhead mark. The arc passes in front of
      // the shoulder before the hands meet above the brow.
      const crownGrip = a.root.localToWorld(vec(-.09, 1.95, .29));
      const arc = Math.sin(Math.PI * rise);
      const elbowBend = vec(.095, -.064, .06).applyQuaternion(a.root.quaternion);
      a.sword.position.lerp(crownGrip, rise).addScaledVector(elbowBend, arc);
      a.sword.position.lerp(this.guardPosition, lower);
      a.sword.position.y -= .036 * catchWeight;
      const tall = vec(-.10, 1, -.14).normalize().applyQuaternion(a.root.quaternion);
      const guardAxis = up.clone().applyQuaternion(this.guardRotation);
      const crownRotation = quat().setFromUnitVectors(guardAxis, tall).multiply(this.guardRotation);
      // Interpolating blade roll alone can swing the tip behind the chest.
      // Guide its long axis around the front while preserving the wrist roll.
      const bladeAxis = up.clone().applyQuaternion(a.sword.quaternion).lerp(tall, rise)
        .addScaledVector(vec(0,0,1).applyQuaternion(a.root.quaternion), .34 * arc).normalize();
      a.sword.quaternion.slerp(crownRotation, rise);
      const rolledAxis = up.clone().applyQuaternion(a.sword.quaternion);
      a.sword.quaternion.premultiply(quat().setFromUnitVectors(rolledAxis, bladeAxis)).slerp(this.guardRotation, lower);
      a.sword.quaternion.multiply(euler(.052 * catchWeight, 0, 0));
    }
    a.sword.updateMatrixWorld(true);
    this.setCase(pull * (1 - phase(p, bladeClear, .63)));
  }

  hands(dt, p) {
    const a = this.actor;
    // The scabbard owns the hilt until the draw finishes. From the two-hand
    // pose onward the same clearance constraints as active combat apply.
    a.updateArms(dt, p >= crest);
    const release = phase(p, .565, crest);
    for (const [i,arm] of a.arms.entries()) {
      const right = arm.side < 0;
      const reach = right ? phase(p, .025, .225) : phase(p, .005, .19);
      if ((right && reach === 1) || (!right && release === 1)) continue;
      const grip = arm.wrist.getWorldPosition(vec());
      let orientation = arm.wrist.getWorldQuaternion(quat());
      if (!right) {
        const mountQ = this.case.getWorldQuaternion(quat());
        const shoulder = arm.upper.getWorldPosition(vec());
        const mouth = this.case.localToWorld(vec(0,.055,0));
        const local = shoulder.sub(mouth).applyQuaternion(mountQ.clone().invert());
        const hold = mountQ.multiply(quat().setFromAxisAngle(up, Math.atan2(-local.x,-local.z)));
        const offset = arm.gripFit?.offset ?? a.appearance.wristOffsets?.get(arm.side) ?? vec();
        const onCase = offset.clone().applyQuaternion(hold).add(mouth);
        grip.lerp(onCase, 1-release);
        grip.addScaledVector(vec(0,.035,.095).applyQuaternion(a.root.quaternion), Math.sin(Math.PI*release));
        orientation = turnPalm(hold, orientation, release, this.releaseArc);
      }
      const breathe = .009 * Math.sin(a.time * 1.5 + arm.side);
      const waitingYaw = this.waitingYaw * (1-reach);
      const rest = a.root.localToWorld(vec(arm.side * .25, .914 + breathe, .063).applyAxisAngle(up, waitingYaw));
      const target = rest.lerp(grip, reach);
      target.addScaledVector(vec(0,.055,.14).applyQuaternion(a.root.quaternion), Math.sin(Math.PI*reach));
      const relaxed = a.root.quaternion.clone().multiply(quat().setFromAxisAngle(up, waitingYaw)).multiply(euler(1.43, 0, arm.side * .09));
      const wrist = turnPalm(relaxed, orientation, reach, this.reachArcs[i]);
      const pole = a.root.localToWorld(vec(arm.side * (.31 + .36 * reach), .82, -.30 + .48 * reach).applyAxisAngle(up, waitingYaw));
      poseArm(arm,target,pole,wrist);
    }
    const gripRight = phase(p, .12, .23);
    const gripLeft = phase(p, .085, .19);
    const passing = phase(p, .55, .64) - phase(p, .68, crest);
    a.appearance.setIntroHands?.(.81 * (1-gripRight), .78 * (1-gripLeft) + .51 * passing);
  }

  update(dt, progress, target) {
    const a = this.actor;
    if (progress < 1) {
      this.guardPosition.copy(a.sword.position);
      this.guardRotation.copy(a.sword.quaternion);
      const reach = phase(progress,.025,drawStart), pull = phase(progress,drawStart,bladeClear);
      const rise = phase(progress, bladeClear, crest), lower = phase(progress, drop, planted);
      const catchWeight = lower - phase(progress, planted, 1);
      this.body(progress, reach, pull, rise, lower, catchWeight);
      this.gaze(target, 1 - reach);
      this.feet(progress);
      this.sword(progress, pull, rise, lower, catchWeight);
      this.hands(dt, progress);
      a.appearance.update(a.time, 0);
      a.root.updateMatrixWorld(true);
    } else {
      this.setCase(0);
      a.appearance.setIntroHands?.(0,0);
    }
    setScabbardFade(this.case, phase(progress, .595, .88));
    a.refreshBlade();
  }
}

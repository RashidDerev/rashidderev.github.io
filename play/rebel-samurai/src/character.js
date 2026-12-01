import * as THREE from '../vendor/three.module.min.js';
import { vec, clamp, damp, smooth, angleDelta, Spring, solveTwoBone, orientBone, setWorldQuaternion } from './math.js';
import { CombatFootwork } from './footwork.js';
import { ArmClearance } from './arm-clearance.js';
import { Ragdoll } from './ragdoll.js';
import { dressSamurai } from './appearance.js';
import { cloneRigidBranch } from './avatar-skin.js';
import { BRIDGE, constrainToArena } from './bridge-space.js';
import { advanceInOrbit } from './duel-movement.js';
import { createScabbard, settleScabbard, setScabbardFade } from './scabbard.js';

const UP = vec(0, 1, 0);
const sideGuardRotation = new THREE.Quaternion().setFromUnitVectors(UP, vec(-.10,.98,.12).normalize());
const crossGuardRotation = new THREE.Quaternion().setFromUnitVectors(UP, vec(-.98,.12,.15).normalize());
const mirroredCrossRotation = new THREE.Quaternion().setFromUnitVectors(UP, vec(.98,.12,.15).normalize());
const BLADE_BASE = vec(0, .04, 0);
const BLADE_TIP = vec(.077, .995, 0);
const guardMin = vec(-.53,.73,.46), guardMax = vec(.53,1.96,1.17);
function bladeAxisAt(distance) {
  const along=clamp((distance-BLADE_BASE.y)/(BLADE_TIP.y-BLADE_BASE.y),0,1);
  return BLADE_BASE.clone().lerp(BLADE_TIP,along).normalize();
}
// Midpoint of Astra's two pupils in the gameplay head bone's rest frame.
const EYE_LINE = vec(0, -.021, .11);
const swordTrim = new THREE.MeshStandardMaterial({ color: 0x9a7a50, roughness: .38, metalness: .6 });
const UPPER_ARM = .30, FOREARM = .275;
// The guard settles below the belt. Angle the hilt across the body so the
// rear hand can stay low while both wrists still share the same handle.
const victoryHilt = vec(-.12,-.53,.34);
const victoryBlade = new THREE.Quaternion().setFromEuler(new THREE.Euler(2.38,-.96,0,'YXZ'))
  .multiply(new THREE.Quaternion().setFromAxisAngle(UP,Math.PI/2));
const MIN_ELBOW_BEND = .16, MAX_ELBOW_BEND = 2.52;
const wristLimitSq = bend => UPPER_ARM ** 2 + FOREARM ** 2 + 2 * UPPER_ARM * FOREARM * Math.cos(bend);
const nearestWristSq = wristLimitSq(MAX_ELBOW_BEND);
const farthestWristSq = wristLimitSq(MIN_ELBOW_BEND);

// Distances from the shoulder to the nearest and farthest points on a
// wrist's circle around the hilt, in sword space.
function canReachGrip(offset, shoulder) {
  const radius = Math.hypot(offset.x, offset.z);
  const shoulderRadius = Math.hypot(shoulder.x, shoulder.z);
  const heightSq = (offset.y - shoulder.y) ** 2;
  return heightSq + (shoulderRadius - radius) ** 2 <= farthestWristSq &&
    heightSq + (shoulderRadius + radius) ** 2 >= nearestWristSq;
}

// Roll the closed fingers around the hilt to align the palm with the arriving
// forearm. The reachable wrist positions form an arc of this same circle.
function gripRoll(offset, elbow, shoulder, previous, dt, pairedRoll, pairing, maxOutwardTurn) {
  const radius = Math.hypot(offset.x, offset.z);
  const elbowRadius = Math.hypot(elbow.x, elbow.z);
  const towardElbow = Math.atan2(-elbow.x, -elbow.z);
  let ideal = elbowRadius > 1e-5
    ? towardElbow + Math.asin(clamp(offset.x / elbowRadius, -1, 1))
    : previous ?? 0;
  if(pairing>0){
    const deviation=angleDelta(pairedRoll,ideal);
    ideal+=(clamp(deviation,-.78,.78)-deviation)*pairing;
  }
  if (maxOutwardTurn > 0) {
    ideal += clamp(angleDelta(ideal, pairedRoll), -maxOutwardTurn, maxOutwardTurn);
  }
  if (previous !== undefined) {
    // Near the hilt axis the elbow has almost no bearing around the handle.
    const turn = angleDelta(previous, ideal) * smooth((elbowRadius - .012) / .055);
    ideal = previous + clamp(turn, -dt * 10, dt * 10);
  }
  const shoulderRadius = Math.hypot(shoulder.x, shoulder.z);
  if (radius < 1e-5 || shoulderRadius < 1e-5) return ideal;
  const centre = Math.atan2(shoulder.x, shoulder.z) - Math.atan2(offset.x, offset.z);
  const distanceTerm = radius * radius + shoulderRadius * shoulderRadius + (offset.y - shoulder.y) ** 2;
  const radiusTerm = 2 * radius * shoulderRadius;
  const inner = Math.acos(clamp((distanceTerm - nearestWristSq) / radiusTerm, -1, 1));
  const outer = Math.acos(clamp((distanceTerm - farthestWristSq) / radiusTerm, -1, 1));
  const delta = angleDelta(centre, ideal);
  if (Math.abs(delta) >= inner && Math.abs(delta) <= outer) return ideal;
  // Both sides of the hilt can be reachable. At the gap between them,
  // follow the current wrist rather than flipping when the target crosses zero.
  const limit = Math.abs(delta) < inner ? inner : outer;
  const reference = previous ?? ideal;
  const positive = centre + limit, negative = centre - limit;
  return Math.abs(angleDelta(reference, positive)) < Math.abs(angleDelta(reference, negative)) ? positive : negative;
}

// A planted hand can straighten at the wrist by swivelling the elbow about
// the shoulder-to-wrist axis. The two bone lengths and the grip stay fixed.
function alignElbowWithPalm(shoulder, solution, palmDirection, weight) {
  const axis=solution.end.clone().sub(shoulder).normalize();
  const radial=solution.joint.clone().sub(shoulder);
  const centre=shoulder.clone().addScaledVector(axis,radial.dot(axis));
  radial.subVectors(solution.joint,centre);
  const desired=palmDirection.clone().negate();
  desired.addScaledVector(axis,-desired.dot(axis));
  const length=radial.length()*desired.length();
  if(length<.0001)return;
  const turn=axis.dot(radial.clone().cross(desired))/length;
  const alignment=radial.dot(desired)/length;
  const angle=clamp(Math.atan2(turn,Math.max(.16,alignment)),-1.10,1.10);
  solution.joint.copy(centre).add(radial.applyAxisAngle(axis,angle*weight));
}

function mesh(geometry, mat, parent, position = vec()) {
  const object = new THREE.Mesh(geometry, mat);
  object.position.copy(position);
  object.castShadow = true;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}
function bone(name, parent, x = 0, y = 0, z = 0) {
  const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); parent.add(b); return b;
}

function createSword() {
  const group = new THREE.Group(); group.name = 'Katana';
  const steel = new THREE.MeshStandardMaterial({ color: 0xe0e8e9, metalness: .83, roughness: .22 });
  const edge = new THREE.MeshStandardMaterial({ color: 0xf6f7ed, metalness: .6, roughness: .2 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x513d37, roughness: .84 });
  const wrap = new THREE.MeshStandardMaterial({ color: 0xa88a65, roughness: .82 });
  const shape = new THREE.Shape();
  shape.moveTo(-.023, 0);
  shape.lineTo(.022, 0);
  shape.quadraticCurveTo(.025, .62, .084, 1.01);
  shape.lineTo(.043, .96);
  shape.quadraticCurveTo(-.019, .55, -.023, 0);
  const blade = mesh(new THREE.ExtrudeGeometry(shape, { depth: .009, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: .002, bevelThickness: .002 }), steel, group, vec(0, 0, -.0045));
  // A separate transparent layer follows the exact blade silhouette on both
  // faces. Each sword owns its texture, also retained by a dropped sword clone.
  const width=64,height=512,pixels=new Uint8Array(width*height*4);
  const bloodTexture=new THREE.DataTexture(pixels,width,height);
  bloodTexture.colorSpace=THREE.SRGBColorSpace;
  bloodTexture.minFilter=THREE.LinearFilter;bloodTexture.magFilter=THREE.LinearFilter;bloodTexture.needsUpdate=true;
  const bloodGeometry=blade.geometry.clone(),positions=bloodGeometry.getAttribute('position'),uv=new Float32Array(positions.count*2);
  for(let i=0;i<positions.count;i++){uv[i*2]=(positions.getX(i)+.03)/.13;uv[i*2+1]=positions.getY(i)/1.02;}
  bloodGeometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  const bloodLayer=new THREE.Mesh(bloodGeometry,new THREE.MeshStandardMaterial({map:bloodTexture,transparent:true,depthWrite:false,alphaTest:.02,roughness:.42,metalness:.06,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
  bloodLayer.name='Blade blood';bloodLayer.receiveShadow=true;blade.add(bloodLayer);
  group.blood={pixels,texture:bloodTexture,width,height,stains:0};
  const curve = new THREE.QuadraticBezierCurve3(vec(-.023, .015, .007), vec(-.018, .55, .007), vec(.043, .96, .007));
  mesh(new THREE.TubeGeometry(curve, 30, .0023, 4, false), edge, group);
  const guard = mesh(new THREE.CylinderGeometry(.064, .064, .014, 12), swordTrim, group, vec(0, -.004, 0));
  guard.scale.z = .74;
  mesh(new THREE.CylinderGeometry(.022, .021, .302, 12), leather, group, vec(0, -.167, 0));
  mesh(new THREE.CylinderGeometry(.024, .024, .018, 12), swordTrim, group, vec(0, -.319, 0));
  for (let i = 0; i < 11; i++) {
    const band = mesh(new THREE.TorusGeometry(.022, .003, 4, 12), wrap, group, vec(0, -.033 - i * .025, 0));
    band.rotation.x = Math.PI / 2; band.rotation.y = i % 2 ? .26 : -.26;
  }
  return group;
}

export class Character {
  constructor(scene, options = {}) {
    this.arena = options.arena ?? BRIDGE;
    this.scene = scene; this.team = options.team || 'player';
    this.rank = options.rank ?? 'samurai';
    this.maxHealth = options.maxHealth ?? ({guard:150, imperial:200, emperor:300}[this.rank] ?? 100);
    this.root = new THREE.Group(); this.root.name = 'Samurai'; scene.add(this.root);
    this.pelvis = bone('pelvis', this.root, 0, .96, 0);
    this.spine = bone('lumbar', this.pelvis, 0, .14, 0);
    this.chest = bone('thorax', this.spine, 0, .22, 0);
    this.neck = bone('neck', this.chest, 0, .24, 0);
    this.head = bone('head', this.neck, 0, .17, 0);
    this.arms = [-1, 1].map(side => {
      const clavicle = bone(side < 0 ? 'right_clavicle' : 'left_clavicle', this.chest, side * .175, .14, 0);
      const upper = bone(side < 0 ? 'right_upper_arm' : 'left_upper_arm', clavicle, side * .052, 0, 0);
      const lower = bone(side < 0 ? 'right_forearm' : 'left_forearm', upper, 0, -UPPER_ARM, 0);
      const wrist = bone(side < 0 ? 'right_wrist' : 'left_wrist', lower, 0, -FOREARM, 0);
      const fingers = bone(side < 0 ? 'right_grip' : 'left_grip', wrist, 0, -.035, 0);
      return { side, clavicle, upper, lower, wrist, fingers, hiltY: side < 0 ? -.077 : -.231,
        solution: null };
    });
    this.legs = [-1, 1].map(side => {
      const upper = bone(side < 0 ? 'right_thigh' : 'left_thigh', this.pelvis, side * .113, -.035, 0);
      const lower = bone(side < 0 ? 'right_shin' : 'left_shin', upper, 0, -.435, 0);
      const ankle = bone(side < 0 ? 'right_ankle' : 'left_ankle', lower, 0, -.43, 0);
      const toes = bone(side < 0 ? 'right_toes' : 'left_toes', ankle, 0, -.045, .12);
      return { side, upper, lower, ankle, toes, planted: vec(side * .145, .079, side < 0 ? .17 : -.17), start: vec(), target: vec(), swing: false, progress: 0, rotation: 0, startRotation: 0, targetRotation: 0, solution: null };
    });
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.root.getObjectsByProperty('isBone', true));
    this.rest = this.skeleton.bones.map(b => ({ bone: b, position: b.position.clone(), quaternion: b.quaternion.clone() }));
    this.helper = new THREE.SkeletonHelper(this.root);
    this.helper.material.depthTest = false;
    this.helper.material.transparent = true;
    this.helper.material.opacity = .9;
    this.helper.material.color.set(0xffcf75);
    this.helper.renderOrder = 10; this.helper.visible = false; scene.add(this.helper);
    this.sword = createSword(); scene.add(this.sword);
    this.scabbard = createScabbard(this);
    this.scabbardRest = { position: this.scabbard.position.clone(), quaternion: this.scabbard.quaternion.clone() };
    this.appearance = (options.createAppearance ?? dressSamurai)(this);
    this.velocity = vec(); this.position = vec();
    this.heading = 0; this.time = 0;
    this.gazeTarget = null;
    this.lookAngles = new THREE.Vector2();
    this.lookDirection = vec();
    this.lookRotation = new THREE.Euler(0, 0, 0, 'YXZ');
    this.lookOffset = new THREE.Quaternion();
    this.aimX = new Spring(); this.aimY = new Spring(.12);
    this.bodyTwist = new Spring(); this.hipTurn = new Spring(); this.bodyDip = new Spring();
    this.weightTransfer = new Spring();
    this.strokeTurn=0;this.strokeRise=0;this.strokeReach=0;
    this.jumpY = 0; this.jumpVelocity = 0; this.landing = 0; this.jumpCooldown = 0;
    this.supportCompression = 0; this.anticipationBlend = 0;
    this.bladeSpeed = 0; this.previousTip = null; this.previousLocalTip=null;this.localBladeSpeed=0;this.turnRate=0;
    this.airborne = false; this.jumpRequested = false; this.weight = .45;
    this.base = vec(); this.tip = vec(); this.debug = {};
    this.footwork = new CombatFootwork();
    this.armClearance = new ArmClearance(this);
    this.health = this.maxHealth; this.dead = false; this.ragdoll = null;
    this.missing = new Set(); this.wounds = []; this.cutMarks = [];
    this.reaction = vec(); this.stun = 0; this.swordDropped = false;
    this.carry = new THREE.Vector2(); this.lastAim = new THREE.Vector2(0, .12);
    this.swingSpeed = 0; this.parryTime = 0;
    this.hurtTime=0;this.hurtDuration=0;this.hurtStrength=0;this.hurtPose=0;this.hurtZone='';this.hurtSide=0;this.hurtRetreat=vec();
    this.strikeExtension=0;this.strikeSettle=0;this.strikeLean=new Spring();this.weightShift=new Spring();this.injuryGuard=0;
    this.incapacitated=false;this.bladeBind=null;this.bladePressureOffset=vec();this.bladePressureTime=0;this.guardRequest=null;this.guardBlend=0;
    this.guardWeights={side:new Spring(),cross:new Spring(),low:new Spring()};
    this.upperGuardAim=new THREE.Vector2(0,1.25);
    this.guardContact=null;
    this.crossMirror=0;this.crossOffset=0;
    this.lowGuardBlend=0;this.lowGuardAim=new THREE.Vector2(0,.5);this.lowGuardDepth=.48;
  }

  get isOut() {return this.dead||this.incapacitated;}
  get hasGuardArmor() {return this.rank==='guard'||this.rank==='imperial';}

  getGazePoint(out) {
    if (this.missing.has('head')) return this.chest.localToWorld(out.set(0, .07, .035));
    return this.head.localToWorld(out.copy(EYE_LINE));
  }

  trackGaze(dt) {
    if (!this.gazeTarget) return;
    // Measure against this frame's breathing, recoil and swing pose, before
    // adding any gaze correction. Counterturn even when the chest is twisting.
    const local = this.head.worldToLocal(this.lookDirection.copy(this.gazeTarget)).sub(EYE_LINE);
    if (local.lengthSq() < .0001) return;
    const horizontal = Math.hypot(local.x, local.z);
    let yaw = Math.atan2(local.x, local.z);
    if (local.z < 0 && Math.abs(yaw) > 2.85 && Math.abs(this.lookAngles.x) > .4) {
      yaw = Math.sign(this.lookAngles.x) * Math.PI;
    }
    const pitch = -Math.atan2(local.y, horizontal);
    const follow = .89 - Math.min(1, this.hurtPose) * .18;
    this.lookAngles.x = damp(this.lookAngles.x, clamp(yaw * follow, -1.05, 1.05), 6.5, dt);
    this.lookAngles.y = damp(this.lookAngles.y, clamp(pitch * follow, -.65, 1.05), 6, dt);
    const turnJoint = (joint, share) => {
      this.lookRotation.set(this.lookAngles.y * share, this.lookAngles.x * share, 0);
      joint.quaternion.multiply(this.lookOffset.setFromEuler(this.lookRotation));
    };
    turnJoint(this.neck, .37);
    turnJoint(this.head, .63);
  }

  reset(position = vec(), heading = 0) {
    this.appearance.setDead(false);
    this.rest.forEach(r => { r.bone.position.copy(r.position); r.bone.quaternion.copy(r.quaternion); r.bone.visible = true; });
    this.cutMarks.forEach(m => { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); }); this.cutMarks.length = 0;
    this.position.copy(position); this.velocity.set(0, 0, 0); this.heading = heading;
    this.gazeTarget = null; this.lookAngles.set(0, 0);
    this.root.position.copy(position); this.root.rotation.set(0, heading, 0);
    this.jumpY = 0; this.jumpVelocity = 0; this.airborne = false; this.jumpRequested = false;
    this.landing = 0; this.jumpCooldown = 0;
    this.supportCompression = 0; this.anticipationBlend = 0;
    this.aimX.reset(); this.aimY.reset(.12); this.bodyTwist.reset(); this.hipTurn.reset(); this.bodyDip.reset();
    this.weightTransfer.reset();
    this.strokeTurn=0;this.strokeRise=0;this.strokeReach=0;
    this.previousTip = null; this.previousLocalTip=null;this.localBladeSpeed=0;this.turnRate=0;this.bladeSpeed = 0;
    this.footwork.reset();
    for (const arm of this.arms) {
      arm.gripRoll = undefined;
      arm.gripFit?.setPitch(arm.gripFit.neutralPitch);
    }
    this.legs.forEach(l => { l.planted.copy(this.footwork.neutral(this, l)); l.swing = false; l.roll = 0; l.bank = 0; l.rotation = this.footwork.orientation(this,l); });
    this.health = this.maxHealth; this.dead = false; this.ragdoll = null; this.missing.clear(); this.wounds.length = 0;
    this.reaction.set(0,0,0); this.stun = 0; this.swordDropped = false; this.sword.visible = true;
    this.scabbard.position.copy(this.scabbardRest.position);
    this.scabbard.quaternion.copy(this.scabbardRest.quaternion);
    setScabbardFade(this.scabbard, 0);
    this.sword.blood.pixels.fill(0);this.sword.blood.stains=0;this.sword.blood.texture.needsUpdate=true;
    this.carry.set(0,0); this.lastAim.set(0,.12); this.swingSpeed = 0; this.parryTime = 0;
    this.hurtTime=0;this.hurtDuration=0;this.hurtStrength=0;this.hurtPose=0;this.hurtZone='';this.hurtSide=0;this.hurtRetreat.set(0,0,0);
    this.strikeExtension=0;this.strikeSettle=0;this.strikeLean.reset();this.weightShift.reset();this.injuryGuard=0;
    this.incapacitated=false;this.bladeBind=null;this.bladePressureOffset.set(0,0,0);this.bladePressureTime=0;this.guardRequest=null;this.guardBlend=0;
    for(const weight of Object.values(this.guardWeights))weight.reset();
    this.upperGuardAim.set(0,1.25);
    this.guardContact=null;
    this.crossMirror=0;this.crossOffset=0;
    this.lowGuardBlend=0;this.lowGuardAim.set(0,.5);this.lowGuardDepth=.48;
  }

  jump() { if (!this.isOut&&!this.airborne && this.jumpCooldown <= 0) { this.jumpRequested = true; this.jumpCooldown = .55; } }

  updateGuard(request,dt) {
    this.guardRequest=request ?? null;
    if(!request && this.guardBlend===0)return;
    const kind=request?.kind;
    const {side,cross,low}=this.guardWeights;
    if(request?.contact){
      const entering=!this.guardContact||side.value+cross.value<.01;
      const mirror=request.mirror?1:0;
      if(entering)this.guardContact=request.contact.clone();
      else this.guardContact.lerp(request.contact,1-Math.exp(-32*dt));
      this.guardContact.clamp(guardMin,guardMax);
      this.crossMirror=entering?mirror:damp(this.crossMirror,mirror,18,dt);
    }else if(kind==='side'||kind==='cross')this.guardContact=null;
    // Capture the target while its pose has no influence. A guard already in
    // view tracks a moving target continuously instead of jumping to it.
    if(kind==='side'){
      const x=clamp(request.side,-.32,.32);
      this.upperGuardAim.x=side.value<.01?x:damp(this.upperGuardAim.x,x,20,dt);
    }else if(kind==='cross'){
      const y=clamp(request.height,.78,1.72);
      this.upperGuardAim.y=cross.value<.01?y:damp(this.upperGuardAim.y,y,20,dt);
      const mirror=request.mirror?1:0, offset=clamp(request.side ?? 0,-.32,.32)*.50;
      if(!request.contact)this.crossMirror=cross.value<.01?mirror:damp(this.crossMirror,mirror,18,dt);
      this.crossOffset=cross.value<.01?offset:damp(this.crossOffset,offset,20,dt);
    }else if(kind==='low'){
      const x=clamp(request.side,-.35,.35),y=clamp(request.height,.16,.91);
      const depth=clamp(request.depth??.48,.40,.83);
      this.lowGuardDepth=low.value<.01?depth:damp(this.lowGuardDepth,depth,21,dt);
      if(low.value<.01)this.lowGuardAim.set(x,y);
      else{
        this.lowGuardAim.x=damp(this.lowGuardAim.x,x,17,dt);
        this.lowGuardAim.y=damp(this.lowGuardAim.y,y,17,dt);
      }
    }
    // Equal spring rates make a change of guard one continuous transfer. The
    // decision to parry is immediate, while the first frames accelerate into it.
    const guardRate=request ? 61 : 52;
    side.update(kind==='side'?1:0,guardRate,dt);
    cross.update(kind==='cross'?1:0,guardRate,dt);
    this.lowGuardBlend=low.update(kind==='low'?1:0,guardRate,dt);
    this.guardBlend=clamp(side.value+cross.value+low.value,0,1);
    if(!request && this.guardBlend<.0001){
      side.reset();cross.reset();low.reset();
      this.guardBlend=0;this.lowGuardBlend=0;
    }
  }

  update(dt, input) {
    this.time += dt;
    if (this.isOut) {
      if (this.ragdoll && this.ragdoll.age < this.ragdoll.duration) {
        this.ragdoll.update(dt);
        settleScabbard(this);
      }
      this.appearance.update(this.time, 0);
      this.debug = { ...this.debug, dead: this.dead, incapacitated:this.incapacitated,health: this.health, speed: 0 };
      return;
    }
    this.jumpCooldown -= dt;
    this.stun = Math.max(0, this.stun-dt); this.parryTime = Math.max(0, this.parryTime-dt);
    this.bladePressureTime=Math.max(0,this.bladePressureTime-dt);
    if(this.bladePressureTime===0)this.bladePressureOffset.multiplyScalar(Math.exp(-14*dt));
    this.hurtTime=Math.max(0,this.hurtTime-dt);
    const sinceHit=this.hurtDuration-this.hurtTime;
    const hurtTarget=this.hurtTime>0?smooth(sinceHit/.065)*smooth(this.hurtTime/Math.max(.1,this.hurtDuration*.75))*this.hurtStrength:0;
    this.hurtPose=damp(this.hurtPose,hurtTarget,23,dt);
    const damagedArm=this.missing.has('right_arm')||this.missing.has('left_arm');
    this.injuryGuard=damp(this.injuryGuard,damagedArm?.45:0,5,dt);
    this.reaction.multiplyScalar(Math.exp(-6*dt));
    this.weight = input.weight;
    this.updateGuard(input.guard,dt);
    if(this.bladeBind) {
      this.bladeBind.age+=dt;
      if(this.bladeBind.age>=this.bladeBind.duration)this.releaseBlade();
    }
    const frequency = 24 - input.weight * 8;
    this.carry.x = damp(this.carry.x, clamp((input.aim.x-this.lastAim.x)/Math.max(dt,.001)*.014,-.18,.18),22,dt);
    this.carry.y = damp(this.carry.y, clamp((input.aim.y-this.lastAim.y)/Math.max(dt,.001)*.010,-.12,.12),22,dt);
    this.lastAim.copy(input.aim);
    const aimX = this.aimX.update(clamp(input.aim.x*(1-this.hurtPose*.58)+this.carry.x,-1.12,1.12), frequency, dt);
    const aimY = this.aimY.update(clamp(input.aim.y*(1-this.hurtPose*.58)+this.carry.y-this.hurtPose*.16,-1.08,1.08), frequency, dt);
    const legInjury = this.wounds.filter(w=>w.zone.endsWith('_leg')).reduce((sum,w)=>sum+w.severity,0);
    const movementScale = clamp(1-legInjury*.15-(this.stun>0?.35:0)-this.hurtPose*.5,.15,1);
    const targetVelocity = input.move.clone().multiplyScalar((input.speed ?? (input.running ? 1.65 : .84))*movementScale);
    if (this.hurtTime > 0) {
      // A short recovery step follows the torso's flinch, then the feet settle.
      const retreatPulse = Math.sin(Math.PI * clamp((sinceHit - .035) / .53, 0, 1));
      targetVelocity.addScaledVector(this.hurtRetreat, retreatPulse * (.20 + this.hurtStrength * .40));
    }
    if(this.bladeBind){const inward=targetVelocity.dot(this.bladeBind.away);if(inward<0)targetVelocity.addScaledVector(this.bladeBind.away,-inward);}
    this.velocity.lerp(targetVelocity, 1 - Math.exp(-(this.airborne ? 3 : 9) * dt));
    const speed = this.velocity.length();
    if (input.orbitCenter && !this.airborne && this.hurtTime <= 0 && !this.bladeBind) {
      advanceInOrbit(this.position, this.velocity, input.orbitCenter, dt);
    } else {
      this.position.addScaledVector(this.velocity, dt);
    }
    constrainToArena(this.position,this.velocity,this.arena);
    const turnLimit = input.orbitCenter ? 2.7 : (this.team === 'player' ? 1.5 : 2.6);
    const turn=clamp(angleDelta(this.heading,input.heading??this.heading)*(1-Math.exp(-22*dt)),-turnLimit*dt,turnLimit*dt);
    this.heading+=turn;this.turnRate=turn/Math.max(.001,dt);

    // A small anticipation before takeoff, followed by ballistic flight and a soft landing.
    let anticipation = 0;
    if (this.jumpRequested) {
      anticipation = Math.sin(clamp((.55 - this.jumpCooldown) / .12, 0, 1) * Math.PI / 2);
      if (this.jumpCooldown < .43) {
        this.jumpRequested = false; this.airborne = true; this.jumpVelocity = 3.4;
        this.legs.forEach(l => l.swing = false);
      }
    }
    if (this.airborne) {
      this.jumpVelocity -= 9.81 * dt;
      this.jumpY += this.jumpVelocity * dt;
      if (this.jumpY <= 0) {
        this.jumpY = 0; this.jumpVelocity = 0; this.airborne = false; this.landing = .105;
        this.legs.forEach(l => {
          l.planted.copy(this.footwork.neutral(this,l));
          l.rotation = this.footwork.orientation(this,l); l.swing = false;
        });
      }
    }
    this.landing = damp(this.landing, 0, 11, dt);
    this.anticipationBlend = damp(this.anticipationBlend, anticipation, 20, dt);
    const gestureSpeed = Math.hypot(this.aimX.velocity, this.aimY.velocity);
    const sideGuard=this.guardWeights.side.value, crossGuard=this.guardWeights.cross.value;
    const guardTurn=this.guardContact
      ? (2*this.crossMirror-1)*(.38*sideGuard-.34*crossGuard) + (sideGuard+crossGuard)*this.guardContact.x*.20
      : crossGuard*.18-sideGuard*.10;
    const twist = this.bodyTwist.update(aimX * .58 + clamp(this.aimX.velocity * .036, -.32, .32) + guardTurn, 13, dt);
    const dip = this.bodyDip.update(clamp(gestureSpeed * .007 * (.6 + input.weight), 0, .07), 11, dt);
    const drive=clamp((gestureSpeed-.5)/7,0,1)*(1-clamp(this.hurtPose,0,1));
    this.strikeExtension=damp(this.strikeExtension,drive,16,dt);
    this.strikeSettle=damp(this.strikeSettle,Math.max(0,this.strikeExtension-drive),10,dt);
    const attackLean=this.strikeLean.update(clamp(-this.aimY.velocity*.023+gestureSpeed*.003,-.14,.24),13,dt);
    const freeMotion=(1-this.guardBlend)*(1-clamp(this.hurtPose,0,1))*(this.bladeBind||this.airborne?0:1);
    const sweepTurn = input.dueling ? aimX*drive*.48 : 0;
    this.strokeTurn=damp(this.strokeTurn,(input.bodyTurn??sweepTurn)*freeMotion,18,dt);
    this.strokeRise=damp(this.strokeRise,(input.bodyRise??0)*freeMotion,16,dt);
    this.strokeReach=damp(this.strokeReach,(input.bodyReach??0)*freeMotion,19,dt);
    const turnPose=this.strokeTurn,risePose=this.strokeRise;
    const transferCue=input.transfer ?? clamp(-aimY*.38-this.aimY.velocity*.11+gestureSpeed*.055,-.75,1);
    const transfer=this.weightTransfer.update(transferCue*freeMotion,15,dt);
    const shift=this.weightShift.update(clamp(aimX*.031+this.aimX.velocity*.006,-.055,.055)*freeMotion,13,dt);
    this.footwork.update(this, dt, targetVelocity.length());
    const moveBlend = smooth(speed / .5);
    const support = this.footwork.supportSide;
    const victoryBlend=input.victory?.blend ?? 0;
    const stanceYaw = this.airborne ? 0 : this.footwork.stanceAngle(this)*(1-.45*Math.abs(turnPose))*(1-.70*victoryBlend);
    const phase = this.team === 'enemy' ? 2.41 : .36;
    const breath = Math.sin(this.time * (this.team === 'enemy' ? 1.62 : 1.76)
      + phase + .19 * Math.sin(this.time * .49 + phase));
    const quiet = (1 - .65 * moveBlend) * (1 - this.strikeExtension) * (1 - clamp(this.hurtPose, 0, 1));
    const glance = quiet * smooth((Math.sin(this.time * .72 + phase) - .14) / .82)
      * Math.sin(this.time * 1.13 + phase) * .072;
    const raised = smooth((aimY - .08) / .94);
    const turnLead=this.team==='enemy'?clamp(input.aim.x-aimX,-.6,.6)*(1-this.guardBlend)*.22:0;
    const hipsYaw = this.hipTurn.update(input.aim.x * .26 * freeMotion + twist * .17 + support * .065 + turnLead + turnPose*.29 + stanceYaw*.76, 15, dt);
    const ribYaw = twist * .48 + turnPose*.34 + stanceYaw*.24;
    const weightDrop = this.footwork.landingLoad * .006 + Math.abs(transfer) * .018 + Math.max(0,-risePose)*.070;
    const reach = raised * .043 + this.strikeExtension * (.037 + .022 * raised);
    const courtPoise=this.rank==='emperor' ? quiet*(1-this.lowGuardBlend)*(1-this.guardBlend) : 0;
    const height = .92 + .016*moveBlend + .021*courtPoise + this.jumpY + breath * .004 + reach - weightDrop
      - this.strikeSettle * .035 - this.landing - this.anticipationBlend * .075 - dip * .22
      - this.reaction.length() * .025 - this.hurtPose * .09 - this.injuryGuard * .025 - this.guardBlend * .022
      - this.lowGuardBlend * .065;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.heading;
    this.pelvis.position.set(support * .024 + shift + turnPose*.034, height,
      this.footwork.supportDepth + transfer*.083 + attackLean*.035);
    this.pelvis.rotation.set(-.035 + attackLean * .35 + transfer * .065, hipsYaw + this.reaction.y * .13, -support * .030);
    this.spine.rotation.set(-aimY * .045 + this.reaction.x * .18 + attackLean * .60 + transfer * .080 - risePose*.105, twist * .31 + turnPose*.16, -aimX * .025 + support * .018 + this.reaction.z * .14);
    this.chest.rotation.set(-.025 - aimY * .07 - raised * .045 - breath * .016 + this.reaction.x * .27 + attackLean * .55 - risePose*.115,
      ribYaw + this.reaction.y * .20, -aimX * .045 - turnPose*.078 + this.reaction.z * .22);
    this.neck.rotation.set(.035 + aimY * .045, -hipsYaw * .43 + glance * .35, support * .012);
    this.head.rotation.set(-.015 - raised * .095 - this.strikeExtension * .055 + quiet * Math.sin(this.time * 1.02 + phase) * .023,
      -ribYaw * .59 + glance, glance * .20);
    this.spine.rotation.x+=this.hurtPose*(this.hurtZone==='torso'?.58:.42)+this.injuryGuard*.38;
    this.chest.rotation.x+=this.hurtPose*(this.hurtZone==='torso'?.38:.28)+this.injuryGuard*.25;
    this.spine.rotation.z+=this.hurtSide*this.hurtPose*.10;
    this.chest.rotation.z+=this.hurtSide*this.hurtPose*.16;
    this.spine.rotation.x+=this.lowGuardBlend*.11;
    this.chest.rotation.x+=this.lowGuardBlend*.06;
    this.head.rotation.x+=this.hurtPose*.16;
    this.trackGaze(dt);
    if (!input.restingGrip) {
      const liftShoulder=Math.max(0,risePose);
      for (const a of this.arms) {
        a.clavicle.rotation.z = a.side * (raised * .14 + liftShoulder*.19 + breath * .016);
        a.clavicle.position.z = -a.side * clamp(this.aimX.velocity*.006 + aimX*.015 + turnPose*.036 + guardTurn*.13,-.080,.080)
          + this.strokeReach*.057 - this.hurtPose*.025;
        a.clavicle.position.y = .14 + breath*.004 + raised*.022 + liftShoulder*.030 + this.strikeExtension*.014 - this.injuryGuard*.035;
      }
    }
    this.root.updateMatrixWorld(true);

    this.updateFeet(dt);
    if (input.restingGrip) {
      // The settled arms are already parented to the chest. Carry the katana
      // in that same frame so quiet breathing moves all three together.
      this.sword.matrix.multiplyMatrices(this.chest.matrixWorld, input.restingGrip);
      this.sword.matrix.decompose(this.sword.position, this.sword.quaternion, this.sword.scale);
    } else {
      if(input.victory){
        const {startPosition,startRotation,blend}=input.victory;
        this.sword.position.lerpVectors(startPosition,victoryHilt,blend).applyMatrix4(this.chest.matrixWorld);
        const local=startRotation.clone().slerp(victoryBlade,blend);
        this.sword.quaternion.copy(this.chest.getWorldQuaternion(new THREE.Quaternion())).multiply(local);
        this.projectSwordReach();
      }else this.updateSword(aimX,aimY,twist);
      this.updateArms(dt,true,victoryBlend);
    }
    this.appearance.update(this.time, speed);
    this.root.updateMatrixWorld(true);
    this.sword.updateMatrixWorld(true);
    this.base.copy(BLADE_BASE).applyMatrix4(this.sword.matrixWorld);
    this.tip.copy(BLADE_TIP).applyMatrix4(this.sword.matrixWorld);
    const tipVelocity = this.previousTip ? this.previousTip.distanceTo(this.tip) / Math.max(.001, dt) : 0;
    this.bladeSpeed = damp(this.bladeSpeed, tipVelocity, 16, dt);
    // Root turning moves the world-space blade, but adds no arm-driven cut energy.
    const localTip=this.tip.clone().sub(this.position).applyAxisAngle(UP,-this.heading);
    this.localBladeSpeed=this.previousLocalTip?localTip.distanceTo(this.previousLocalTip)/Math.max(.001,dt):0;
    this.swingSpeed = damp(this.swingSpeed,this.localBladeSpeed,20,dt);
    this.previousLocalTip=localTip;
    this.previousTip = this.tip.clone();
    this.debug = {
      speed, airborne: this.airborne, heading: this.heading,turnRate:this.turnRate,localBladeSpeed:this.localBladeSpeed,
      gripError: Math.max(...this.arms.map(a => a.solution.error)),
      armFlexion: this.arms.map(a => a.solution.flexion),
      kneeFlexion: this.legs.map(l => l.solution.flexion),
      footError: Math.max(...this.legs.map(l => l.solution.error)),
      planted: this.legs.map(l => !l.swing && !this.airborne),
      bones: this.skeleton.bones.length, health: this.health, dead: this.dead,incapacitated:this.incapacitated,
      swingSpeed: this.swingSpeed, missing: [...this.missing], stepPhase: this.footwork.step ? (this.footwork.step.follow?'follow':'lead') : 'guard',
      hurtTime:this.hurtTime,hurtPose:this.hurtPose,hurtZone:this.hurtZone,
      strikeExtension:this.strikeExtension,attackLean,injuryGuard:this.injuryGuard,
      bladeBound:Boolean(this.bladeBind),bladePressing:this.bladePressureTime>0,recoilAge:this.bladeBind?.age??0,guardBlend:this.guardBlend,
    };
  }

  updateFeet(dt) {
    const forward = vec(0, 0, 1).applyAxisAngle(UP, this.heading);
    const right = vec(1, 0, 0).applyAxisAngle(UP, this.heading);
    // Ease into the height needed by the incoming foot before touchdown.
    // The planted leg keeps its full reach constraint throughout the step.
    let compression = 0;
    if (!this.airborne) {
      const supportReach = .860;
      for (const leg of this.legs) {
        const settling = leg.swing ? smooth((leg.progress-.60)/.40) : 1;
        if (settling === 0) continue;
        const hip = leg.upper.getWorldPosition(vec());
        const horizontalSq = (hip.x - leg.planted.x) ** 2 + (hip.z - leg.planted.z) ** 2;
        const allowedY = leg.planted.y + Math.sqrt(Math.max(.05, supportReach ** 2 - horizontalSq));
        compression = Math.max(compression, (hip.y - allowedY)*settling);
      }
    }
    // Compression follows contact immediately, but releases gradually as the
    // support changes. This prevents the pelvis popping up at toe-off.
    compression = Math.min(.27, compression);
    this.supportCompression = Math.max(compression, damp(this.supportCompression, compression, 12, dt));
    this.pelvis.position.y -= this.supportCompression;
    this.root.updateMatrixWorld(true);
    for (const leg of this.legs) {
      const hip = leg.upper.getWorldPosition(vec());
      let target = leg.planted.clone();
      if (this.airborne) {
        const tuck = Math.max(0, this.jumpVelocity) * .024;
        target = this.position.clone().addScaledVector(right, leg.side * .15).addScaledVector(forward, leg.side * .08 - tuck);
        target.y = .079 + this.jumpY + tuck;
      }
      const kneeForward=this.airborne ? forward : vec(Math.sin(leg.rotation),0,Math.cos(leg.rotation));
      const pole = hip.clone().add(kneeForward).addScaledVector(right, leg.side * .12);
      leg.solution = solveTwoBone(hip, target, pole, .435, .43, .09, 2.45);
      orientBone(leg.upper, hip, leg.solution.joint);
      orientBone(leg.lower, leg.solution.joint, leg.solution.end);
      const pitch = this.airborne ? -.18 : (leg.roll || 0);
      const yaw = this.airborne ? this.footwork.orientation(this, leg) : leg.rotation;
      const footQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, leg.bank || 0, 'YXZ'));
      setWorldQuaternion(leg.ankle, footQ);
      leg.toes.rotation.x = -Math.max(0, pitch) * .45;
    }
  }

  updateSword(aimX, aimY, twist) {
    // A high left/right gesture should still describe a lateral arc. At the
    // top centre the original overhead pose remains fully available.
    const diagonal = this.team==='player' ? .50*smooth(Math.abs(aimX))*smooth((aimY-.28)/.72) : 0;
    const pitch = .25 + aimY * 1.48 - diagonal + Math.max(0,this.strokeRise)*.31 - this.hurtPose*.25;
    const yaw = aimX * 1.68 + twist * .25;
    const direction = vec(Math.sin(yaw) * Math.max(.12, Math.abs(Math.cos(pitch))), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).normalize();
    const bodyQ = new THREE.Quaternion().setFromAxisAngle(UP, this.heading);
    this.sword.quaternion.copy(bodyQ).multiply(new THREE.Quaternion().setFromUnitVectors(UP,direction));
    // Rotate the blade flat with the sweep, while keeping the grip axis unchanged.
    this.sword.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(UP,aimX*.25));
    const grip = vec(aimX * .35, 1.22 + aimY * .54 + Math.max(0, aimY) * .10, .43 - Math.abs(aimX) * .035);
    // A high pose brings the hilt up and back; mid-swing it describes a
    // wider arc away from the chest before both elbows fold on the exit.
    grip.x+=this.strokeTurn*.095;
    grip.y+=Math.max(0,this.strokeRise)*.16;
    grip.z+=this.strokeReach*.29-Math.abs(this.strokeTurn)*.065-Math.max(0,this.strokeRise)*.095;
    grip.y+=this.strokeReach*.40*(1.39-grip.y);
    grip.y-=this.hurtPose*.27+this.injuryGuard*.16;grip.z-=this.hurtPose*.10+this.injuryGuard*.05;
    // Carry the hilt with the moving chest. Keep some independent hand travel
    // for aiming and use the resulting single sword for both wrists and collisions.
    const chestGrip=grip.clone();
    chestGrip.y-=1.28;
    chestGrip.applyMatrix4(this.chest.matrixWorld);
    grip.y+=this.jumpY-this.landing;
    grip.applyQuaternion(bodyQ).add(this.position);
    this.sword.position.copy(grip).lerp(chestGrip,.54);
    const upperWeight=this.guardWeights.side.value+this.guardWeights.cross.value;
    let contactTarget=null;
    if(upperWeight>.005) {
      const cross=this.guardWeights.cross.value/upperWeight;
      const position=vec(
        THREE.MathUtils.lerp(this.upperGuardAim.x,.14-.28*this.crossMirror+this.crossOffset,cross),
        THREE.MathUtils.lerp(.96,this.upperGuardAim.y,cross),
        THREE.MathUtils.lerp(.37,.32,cross)
      );
      const across=crossGuardRotation.clone().slerp(mirroredCrossRotation,this.crossMirror);
      const quaternion=sideGuardRotation.clone().slerp(across,cross);
      if(this.guardContact){
        const point=this.guardContact;
        const entrySide=2*this.crossMirror-1;
        const meet=smooth((point.z-.53)/.49);
        const handX=entrySide*THREE.MathUtils.lerp(.34,-.36,cross)*(1-meet*.25) + point.x*.20;
        position.set(handX,clamp(point.y-(.45-.32*cross),.94,1.57),
          THREE.MathUtils.lerp(.29,.60,meet));
        // Orient the actual curved blade segment through the predicted point.
        // The two-hand reach solver still has the final say on the hilt.
        const toPoint=point.clone().sub(position);
        quaternion.setFromUnitVectors(bladeAxisAt(toPoint.length()),toPoint.normalize());
        // Retain the last contact through the fading guard. Dropping this
        // correction on the first frame of recovery can flick the wrists.
        if(upperWeight>.48 && !this.bladeBind && this.bladePressureOffset.lengthSq()<.00001){
          contactTarget=point.clone().applyQuaternion(bodyQ).add(this.position);
          contactTarget.y+=this.jumpY-this.landing;
        }
      }
      quaternion.premultiply(bodyQ);
      position.y+=this.jumpY-this.landing;position.applyQuaternion(bodyQ).add(this.position);
      const blend=clamp(upperWeight/(1-this.lowGuardBlend),0,1);
      this.sword.position.lerp(position,blend);this.sword.quaternion.slerp(quaternion,blend);
    }
    if(this.lowGuardBlend>.005) {
      // Place the sloping blade through the forecast contact in front of the legs.
      // The guard and both hands remain near the waist even for an ankle-height pass.
      const {x,y}=this.lowGuardAim;
      const handHeight=1.02+.12*y;
      const forward=.17+Math.max(0,this.lowGuardDepth-.48)*1.6;
      const direction=vec(clamp(x/.24,-1,1)*.22,-.92,forward).normalize();
      const tilt=new THREE.Quaternion().setFromEuler(new THREE.Euler(
        Math.PI-Math.asin(direction.z),0,Math.atan2(direction.x,-direction.y),'ZXY'
      ));
      const start=BLADE_BASE.clone().applyQuaternion(tilt);
      const span=BLADE_TIP.clone().sub(BLADE_BASE).applyQuaternion(tilt);
      const along=clamp((y-handHeight-start.y)/span.y,0,1);
      const contact=start.addScaledVector(span,along);
      const grip=vec(x-contact.x,handHeight,this.lowGuardDepth-contact.z);
      grip.y+=this.jumpY-this.landing;
      grip.applyQuaternion(bodyQ).add(this.position);
      this.sword.position.lerp(grip,this.lowGuardBlend);
      this.sword.quaternion.slerp(tilt.premultiply(bodyQ),this.lowGuardBlend);
    }
    if(this.bladeBind) {
      const b=this.bladeBind,t=clamp(b.age/b.duration,0,1);
      const returnBlend=smooth((t-.36)/.64),kick=1-(1-clamp(t/.36,0,1))**2;
      const position=b.position.clone().add(this.position.clone().sub(b.bodyAt)).addScaledVector(b.normal,b.distance*kick);
      const quaternion=new THREE.Quaternion().setFromAxisAngle(b.rotationAxis,b.angle*kick).multiply(b.quaternion);
      // A brief outward deflection, then blend back to the current mouse pose.
      this.sword.position.lerpVectors(position,this.sword.position.clone(),returnBlend);
      this.sword.quaternion.copy(quaternion.slerp(this.sword.quaternion,returnBlend));
    }
    this.sword.position.add(this.bladePressureOffset);
    this.projectSwordReach();
    if(contactTarget) {
      this.turnBladeToward(contactTarget,smooth((upperWeight-.48)/.48));
    }
  }

  extendBothArms(hands,weight) {
    // Use the fitted wrists, including each palm's pitch and roll. Their
    // reach spheres intersect in a circle of possible hilt positions.
    const centres=hands.map(hand=>hand.shoulder.clone().sub(hand.offset));
    const axis=centres[1].clone().sub(centres[0]);
    const span=axis.length(), reach=.566;
    if(span<.001 || span>=2*reach)return;
    axis.divideScalar(span);
    const centre=centres[0].addScaledVector(axis,span*.5);
    const radial=this.sword.position.clone().sub(centre);
    radial.addScaledVector(axis,-radial.dot(axis));
    if(radial.lengthSq()<.001)return;
    centre.addScaledVector(radial.normalize(),Math.sqrt(reach*reach-span*span*.25));
    this.sword.position.lerp(centre,weight);
  }

  turnBladeToward(point,weight) {
    const toPoint=point.clone().sub(this.sword.position);
    const distance=toPoint.length();
    if(distance<.045)return;
    toPoint.divideScalar(distance);
    const current=bladeAxisAt(distance).applyQuaternion(this.sword.quaternion);
    const angle=current.angleTo(toPoint);
    if(angle<.006)return;
    const rotation=new THREE.Quaternion().setFromUnitVectors(current,toPoint).multiply(this.sword.quaternion);
    this.sword.quaternion.slerp(rotation,weight);
    this.projectSwordReach();
  }

  projectSwordReach() {
    // Project the common two-hand grip into both arm reach spheres. Move the sword as
    // one rigid object, preserving both hand contacts rather than stretching either arm.
    for (let iteration = 0; iteration < 10; iteration++) {
      let adjusted=false;
      for (const arm of this.arms) {
        if (this.missing.has(arm.side<0?'right_arm':'left_arm')) continue;
        const handOffset = this.neutralHandOffset(arm).applyQuaternion(this.sword.quaternion);
        const target = this.sword.position.clone().add(handOffset);
        const shoulder = arm.upper.getWorldPosition(vec());
        const delta = target.clone().sub(shoulder);
        const distance = delta.length();
        const maxReach = .565;
        const minReach = .19;
        const reach=clamp(distance,minReach,maxReach);
        if (distance > 1e-6 && Math.abs(reach-distance) > .000001) {
          this.sword.position.addScaledVector(delta,(reach-distance)/distance);adjusted=true;
        }
      }
      if(!adjusted)break;
    }
    this.sword.updateMatrixWorld(true);
  }

  neutralHandOffset(arm) {
    const grip = vec(0, arm.hiltY, 0);
    const wrist = this.appearance.wristOffsets?.get(arm.side);
    return wrist ? grip.add(wrist) : grip;
  }

  captureRestingGrip() {
    return this.chest.matrixWorld.clone().invert().multiply(this.sword.matrixWorld);
  }

  beginVictoryHold() {
    const startPosition=vec(), startRotation=new THREE.Quaternion();
    this.captureRestingGrip().decompose(startPosition,startRotation,vec());
    return {startPosition,startRotation,elapsed:0,blend:0};
  }

  updateArms(dt = 0, allowGripShift = true, victoryBlend = 0) {
    const shoulderFrame = new THREE.Quaternion().setFromAxisAngle(UP, this.heading);
    shoulderFrame.slerp(this.chest.getWorldQuaternion(new THREE.Quaternion()), .65 * this.strikeExtension);
    const forward = vec(0, 0, 1).applyQuaternion(shoulderFrame);
    const right = vec(1, 0, 0).applyQuaternion(shoulderFrame);
    const rotation = this.sword.quaternion;
    const inverse = rotation.clone().invert();
    const downBlend=smooth((.05-vec(0,1,0).applyQuaternion(rotation).y)/.60);
    const chestRotation=victoryBlend>0 ? this.chest.getWorldQuaternion(new THREE.Quaternion()) : null;
    this.armClearance.update();
    const hands = this.arms.filter(arm => !this.missing.has(arm.side < 0 ? 'right_arm' : 'left_arm'))
      .map(arm => ({
        arm, shoulder: arm.upper.getWorldPosition(vec()),
        outward: forward.clone().addScaledVector(right, arm.side * .6).normalize(),
        offset: this.neutralHandOffset(arm).applyQuaternion(rotation),
        gripOffset: vec(0, arm.hiltY, 0).applyQuaternion(rotation),
      }));

    // Construct the bend plane from the unrolled grip every time. Both elbows
    // can follow the chest without last frame's wrist turn steering the blade.
    const neutralPose = hand => {
      const {arm, shoulder} = hand;
      const target = this.sword.position.clone().add(hand.offset);
      const raised = clamp((target.y - shoulder.y + .12) * 2, 0, 1);
      const pole = shoulder.clone().addScaledVector(right, arm.side * .75).addScaledVector(forward, .20 + raised * .4);
      pole.y -= .65 - raised * .3 - (arm.side>0 ? downBlend*.22 : 0);
      if(chestRotation){
        const relaxed = vec(arm.side*.13,-.30,.02);
        relaxed.applyQuaternion(chestRotation).add(shoulder);
        pole.lerp(relaxed,victoryBlend);
      }
      return {pole, solution: solveTwoBone(shoulder, target, pole, UPPER_ARM, FOREARM, MIN_ELBOW_BEND, MAX_ELBOW_BEND)};
    };

    if (allowGripShift && hands.length) {
      // Only translate the shared hilt when a sleeve or palm meets the coat.
      // Use the fixed grip offsets here so wrist roll never feeds back into aim.
      // At victory, clear the belt by moving the hands forward at hip
      // height. The combat correction would pull them back up to the chest.
      const centre = vec(0, THREE.MathUtils.lerp(.070,-.39,victoryBlend), .365)
        .applyMatrix4(this.chest.matrixWorld);
      for (const hand of hands) centre.addScaledVector(hand.offset, -1 / hands.length);
      for (let i = 0; i < 8; i++) {
        let clearance = Infinity;
        for (const hand of hands) {
          const {solution} = neutralPose(hand);
          const grip = this.sword.position.clone().add(hand.gripOffset);
          clearance = Math.min(clearance, this.armClearance.handClearance(solution.end, grip),
            this.armClearance.fitElbow(hand.shoulder, solution, hand.outward));
        }
        const depth = 1 - Math.sqrt(clearance);
        if (depth < .001) break;
        const distance = this.sword.position.distanceTo(centre);
        if (distance < .0001) break;
        this.sword.position.lerp(centre, Math.min(1, .24 * depth / distance));
        this.projectSwordReach();
      }
    }

    // At rest the rear hand presents its knuckles toward its own shoulder.
    // The leading wrist can turn independently without rolling that palm over.
    const outward=right.clone().applyQuaternion(inverse);
    const rearRoll=Math.atan2(-outward.z,outward.x);
    const rearWeight=downBlend*smooth(Math.hypot(outward.x,outward.z)/.45)*(1-.85*victoryBlend);
    for (const hand of hands) {
      const {arm, shoulder} = hand;
      const {pole, solution: initial} = neutralPose(hand);
      const orientation = rotation.clone();
      const wrist = this.appearance.wristOffsets?.get(arm.side);
      if (wrist) {
        const pairing=arm.side>0 ? rearWeight : 0;
        const grip = this.sword.position.clone().add(hand.gripOffset);
        const shoulderLocal = shoulder.clone().sub(grip).applyQuaternion(inverse);
        this.armClearance.fitElbow(shoulder, initial, hand.outward);
        const elbowLocal = initial.joint.clone().sub(grip).applyQuaternion(inverse);
        // Incline the palm with the approaching forearm while the knuckles
        // stay on the handle. This correction only moves the wrist and elbow.
        let offset = wrist;
        const fit = arm.gripFit;
        if (fit) {
          const approach = initial.end.clone().sub(initial.joint).applyQuaternion(inverse);
          let pitch = Math.atan2(approach.y, Math.hypot(approach.x, approach.z));
          if(pairing>0)pitch=THREE.MathUtils.lerp(pitch,fit.neutralPitch,pairing*.15);
          offset = fit.setPitch(damp(fit.pitch, pitch, 18, dt),victoryBlend);
          if (!canReachGrip(offset, shoulderLocal)) {
            let clear = fit.neutralPitch, blocked = fit.pitch;
            for (let i = 0; i < 6; i++) {
              const mid = (clear + blocked) * .5;
              if (canReachGrip(fit.setPitch(mid,victoryBlend), shoulderLocal)) clear = mid;
              else blocked = mid;
            }
            offset = fit.setPitch(clear,victoryBlend);
          }
        }
        const maxOutwardTurn = arm.side > 0 ? victoryBlend * THREE.MathUtils.degToRad(35) : 0;
        arm.gripRoll = gripRoll(offset, elbowLocal, shoulderLocal, arm.gripRoll, dt, rearRoll, pairing, maxOutwardTurn);
        orientation.multiply(new THREE.Quaternion().setFromAxisAngle(UP, arm.gripRoll));
        hand.offset.copy(offset).applyQuaternion(orientation).add(hand.gripOffset);
      }
      hand.orientation=orientation;
      hand.pole=pole;
    }
    if (victoryBlend > 0 && hands.length === 2) {
      // Both elbows settle at the same soft bend using the fitted wrist
      // positions, including the rear hand's offset from the guard.
      this.extendBothArms(hands, victoryBlend);
    } else if(dt>0 && allowGripShift && hands.length===2 && this.strokeReach>.42 &&
      !this.bladeBind && this.bladePressureTime<=0 && !this.guardRequest){
      const extension=smooth((this.strokeReach-.42)/.52)*(1-this.guardBlend);
      this.extendBothArms(hands,extension);
    }
    for(const hand of hands){
      const {arm,shoulder,orientation,pole}=hand;
      const target=this.sword.position.clone().add(hand.offset);
      const solution=solveTwoBone(shoulder,target,pole,UPPER_ARM,FOREARM,MIN_ELBOW_BEND,MAX_ELBOW_BEND);
      if(arm.side>0 && arm.gripFit && downBlend>0){
        const pitch=arm.gripFit.pitch;
        const palmDirection=vec(0,Math.sin(pitch),Math.cos(pitch)).applyQuaternion(orientation);
        alignElbowWithPalm(shoulder,solution,palmDirection,downBlend);
      }
      this.armClearance.fitElbow(shoulder, solution, hand.outward);
      arm.solution = solution;
      orientBone(arm.upper, shoulder, solution.joint);
      orientBone(arm.lower, solution.joint, solution.end);
      setWorldQuaternion(arm.wrist, orientation);
    }
  }

  react(direction, strength, parry = false, zone='',retreatDirection=null) {
    if(this.isOut)return;
    const local=direction.clone().normalize().applyAxisAngle(UP,-this.heading);
    this.reaction.add(vec(local.z*.9,local.x*.45,-local.x*.8).multiplyScalar(strength));
    this.reaction.clampLength(0,1.6);
    const planar=direction.clone();planar.y=0;
    if(planar.lengthSq()>1e-8)planar.normalize();
    this.velocity.addScaledVector(planar,parry?.035:clamp(strength*.075,.018,.13));
    // Repeated glancing taps can add wounds and move the body, while the
    // recovery step already in progress still gets to finish.
    const lightLegHit=!parry&&zone.endsWith('_leg')&&strength<.75;
    if(lightLegHit&&this.hurtTime>0&&this.hurtZone.endsWith('_leg'))return;
    this.stun=Math.max(this.stun,parry?.08:.12+strength*.14);
    if(parry){this.aimX.velocity*=-.28;this.aimY.velocity*=-.28;this.parryTime=.11;}
    else {
      this.releaseBlade();
      this.hurtDuration=lightLegHit ? .32+strength*.28 : clamp(.65+strength*.40,.65,1.3);
      this.hurtTime=this.hurtDuration;
      this.hurtStrength=clamp(.50+strength*.65,.52,1.15);this.hurtZone=zone;
      this.hurtSide=zone.startsWith('right_')?1:zone.startsWith('left_')?-1:clamp(local.x,-1,1);
      this.hurtRetreat.copy(retreatDirection||vec(0,0,-1).applyAxisAngle(UP,this.heading));this.hurtRetreat.y=0;
      if(this.hurtRetreat.lengthSq()>.001)this.hurtRetreat.normalize();
      this.aimX.velocity*=.2;this.aimY.velocity*=.2;this.carry.multiplyScalar(.15);
    }
  }

  hitVolumes() {
    if(this.isOut)return [];
    const volumes=[],world=b=>b.getWorldPosition(vec());
    const add=(zone,bone,a,b,radius)=>{if(!this.missing.has(zone))volumes.push({zone,bone,a,b,radius});};
    const hp=world(this.head);
    add('head',this.head,hp.clone().add(vec(0,-.045,0)),hp.clone().add(vec(0,.055,0)),.105);
    add('neck',this.neck,world(this.neck).add(vec(0,-.015,0)),hp.clone().add(vec(0,-.12,0)),.055);
    add('torso',this.chest,world(this.spine).add(vec(0,-.05,0)),world(this.chest).add(vec(0,.13,0)),.15);
    for(const a of this.arms){const zone=a.side<0?'right_arm':'left_arm';add(zone,a.upper,world(a.upper),world(a.lower),.061);add(zone,a.lower,world(a.lower),world(a.wrist),.047);}
    for(const l of this.legs){const zone=l.side<0?'right_leg':'left_leg';add(zone,l.upper,world(l.upper),world(l.lower),.072);add(zone,l.lower,world(l.lower),world(l.ankle),.052);}
    return volumes;
  }

  stainBlade(point,severity) {
    const blood=this.sword.blood,local=this.sword.worldToLocal(point.clone());
    const strength=clamp(severity,.1,2),centerY=clamp(local.y,.06,.96);
    const centerX=.052*centerY*centerY+.003,radiusX=.010+strength*.003,radiusY=.045+strength*.025;
    const seed=++blood.stains;
    const first=Math.max(0,Math.floor((centerY-radiusY)/1.02*blood.height));
    const last=Math.min(blood.height-1,Math.ceil((centerY+radiusY)/1.02*blood.height));
    for(let y=first;y<=last;y++)for(let x=0;x<blood.width;x++) {
      const dy=((y+.5)/blood.height*1.02-centerY)/radiusY;
      const dx=((x+.5)/blood.width*.13-.03-centerX-Math.sin(dy*5+seed)*.002)/radiusX;
      const noise=Math.sin(x*12.9898+y*78.233+seed*37.719)*43758.5453;
      const grain=noise-Math.floor(noise),falloff=1-dx*dx-dy*dy;
      if(falloff<=0||grain<.08)continue;
      const index=(y*blood.width+x)*4;
      const alpha=Math.round(clamp(falloff*3,0,1)*(.40+strength*.16)*(.65+grain*.35)*255);
      if(alpha<=blood.pixels[index+3])continue;
      blood.pixels[index]=130+Math.round(grain*24);blood.pixels[index+1]=7+Math.round(grain*5);blood.pixels[index+2]=17+Math.round(grain*8);blood.pixels[index+3]=alpha;
    }
    blood.texture.needsUpdate=true;
  }

  addCut(volume, point, severity) {
    const mark=new THREE.Mesh(new THREE.SphereGeometry(1,10,6),new THREE.MeshStandardMaterial({color:0x7f1220,roughness:.65}));
    mark.scale.set(.025+severity*.012,.007,.012+severity*.004);
    volume.bone.add(mark);mark.position.copy(volume.bone.worldToLocal(point.clone()));
    mark.quaternion.setFromEuler(new THREE.Euler(.3,0,.6));this.cutMarks.push(mark);
  }

  sever(zone) {
    if(this.missing.has(zone)||zone==='neck')return null;
    let part;
    if(zone==='head')part=this.neck;
    else if(zone.endsWith('_arm'))part=this.arms.find(a=>(a.side<0?'right_arm':'left_arm')===zone).upper;
    else if(zone.endsWith('_leg'))part=this.legs.find(l=>(l.side<0?'right_leg':'left_leg')===zone).upper;
    if(!part)return null;
    if(zone==='head')this.appearance.setDead(true);
    this.root.updateMatrixWorld(true);
    const detached=cloneRigidBranch(part);
    part.matrixWorld.decompose(detached.position,detached.quaternion,detached.scale);
    detached.visible=true;part.visible=false;this.missing.add(zone);
    detached.userData.detachedZone=zone;
    // Release the former weapon pose before the independent body hits the floor.
    // The cloned joints are no longer connected to the two-handed grip solver.
    if(zone.endsWith('_arm')) {
      const lower=detached.getObjectByName(zone.startsWith('right')?'right_forearm':'left_forearm');
      const wrist=detached.getObjectByName(zone.startsWith('right')?'right_wrist':'left_wrist');
      if(lower)lower.quaternion.setFromAxisAngle(vec(1,0,0),.28);
      if(wrist)wrist.quaternion.identity();
      // Relax the curled grip fingers instead of leaving an upright grasping hand.
      if(wrist)wrist.children.filter(c=>!c.isBone).forEach(hand=>{hand.rotation.z=zone.startsWith('right')?.20:-.20;});
    }
    if(zone==='neck'||zone==='head'){this.missing.add('head');this.missing.add('neck');}
    const cap=new THREE.Mesh(new THREE.SphereGeometry(1,14,8),new THREE.MeshStandardMaterial({color:0x8e1521,roughness:.6}));
    cap.scale.set(zone==='head'||zone==='neck'?.052:.064,.012,zone==='head'||zone==='neck'?.052:.064);
    cap.position.copy(part.position);cap.quaternion.copy(part.quaternion);part.parent.add(cap);this.cutMarks.push(cap);
    const endCap=cap.clone();endCap.position.set(0,0,0);endCap.quaternion.identity();detached.add(endCap);
    return detached;
  }

  woundAnchor(zone) {
    if(zone==='head'||zone==='neck')return this.neck;
    if(zone.endsWith('_arm'))return this.arms.find(a=>(a.side<0?'right_arm':'left_arm')===zone).upper;
    if(zone.endsWith('_leg'))return this.legs.find(l=>(l.side<0?'right_leg':'left_leg')===zone).upper;
    return this.chest;
  }

  dropSword() {
    if(this.swordDropped)return null;
    this.swordDropped=true;this.sword.updateMatrixWorld(true);
    const dropped=this.sword.clone(true);this.sword.matrixWorld.decompose(dropped.position,dropped.quaternion,dropped.scale);
    this.sword.visible=false;return dropped;
  }

  die(impulse = vec(), zone = this.hurtZone) {
    if(this.dead)return;
    this.appearance.setDead(true);
    this.dead=true;this.health=0;this.velocity.set(0,0,0);this.airborne=false;
    this.releaseBlade();this.ragdoll??=new Ragdoll(this,impulse,zone);
  }

  incapacitate(impulse=vec(), zone = this.hurtZone) {
    if(this.isOut)return;
    this.incapacitated=true;this.velocity.set(0,0,0);this.airborne=false;this.releaseBlade();
    this.ragdoll=new Ragdoll(this,impulse,zone);
  }

  bindBlade(pose,axis,away,normal=away,power=1) {
    if(this.isOut)return;
    this.bladePressureOffset.set(0,0,0);this.bladePressureTime=0;
    const bladeDirection=UP.clone().applyQuaternion(pose.quaternion),rotationAxis=bladeDirection.clone().cross(normal);
    if(rotationAxis.lengthSq()<.001)rotationAxis.set(1,0,0);rotationAxis.normalize();
    const strength=clamp(power/1.6,0,1);
    this.bladeBind={age:0,duration:.18+.096*strength,position:pose.position.clone(),quaternion:pose.quaternion.clone(),
      controlAt:this.lastAim.clone(),axis:axis.clone(),away:away.clone(),normal:normal.clone(),rotationAxis,
      distance:.034+.090*strength,angle:.12+.43*strength,bodyAt:this.position.clone()};
    this.aimX.velocity-=axis.x*1.6;this.aimY.velocity-=axis.y*1.6;this.carry.set(0,0);this.parryTime=.12;
    this.sword.position.copy(pose.position);this.sword.quaternion.copy(pose.quaternion);this.sword.updateMatrixWorld(true);
    this.projectSwordReach();this.updateArms();this.refreshBlade();
    this.bladeBind.position.copy(this.sword.position);
    this.bladeBind.quaternion.copy(this.sword.quaternion);
  }

  releaseBlade() {this.bladeBind=null;}

  pushBlade(delta) {
    if(this.isOut||this.swordDropped)return;
    const before=this.bladePressureOffset.clone();
    const previousGrip=this.sword.position.clone();
    this.bladePressureOffset.add(delta).clampLength(0,.48);
    const requested=this.bladePressureOffset.clone().sub(before);
    this.sword.position.add(requested);
    this.bladePressureTime=.05;
    this.projectSwordReach();this.updateArms();this.refreshBlade();
    // A blocked wrist cannot store pressure behind the breastplate and then
    // jump through the missing part of the offset as the fighter turns.
    const actual=this.sword.position.clone().sub(previousGrip);
    const share=clamp(actual.dot(requested)/(requested.lengthSq() || 1),0,1);
    this.bladePressureOffset.copy(before).addScaledVector(requested,share);
  }

  refreshBlade() {
    this.sword.updateMatrixWorld(true);
    this.base.copy(BLADE_BASE).applyMatrix4(this.sword.matrixWorld);this.tip.copy(BLADE_TIP).applyMatrix4(this.sword.matrixWorld);
    this.previousTip=this.tip.clone();this.previousLocalTip=this.tip.clone().sub(this.position).applyAxisAngle(UP,-this.heading);this.localBladeSpeed=0;this.bladeSpeed=0;this.swingSpeed=0;
  }
}

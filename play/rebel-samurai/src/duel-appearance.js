import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';
import { createAstraEyes } from './astra-eyes.js';
import { prepareArmholes } from './kimono-armholes.js';
import { prepareArmFit } from './arm-fit.js';
import { prepareHandFit, rearGrip } from './hand-fit.js';
import { prepareNeckFit } from './neck-fit.js';
import { cleanKimonoBack } from './kimono-back.js';
import { fitKimonoWaist } from './kimono-waist.js';
import { applyTextile, courtTextile } from './court-textiles.js';
import { addGuardKusazuri } from './guard-kusazuri.js';
import { addCourtMantle, addInnerRobe, equipCourtRank, fitGuardWaist, tailorEmperor } from './imperial-regalia.js';
import { angleDelta, clamp } from './math.js';

const vector = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rotation = () => new THREE.Quaternion();
const unit = (s = 1) => vector(s, s, s);
const forward = vector(0, 0, 1);
const up = vector(0, 1, 0);
const across = vector(1, 0, 0);
const fingers = ['Index', 'Middle', 'Ring', 'Little', 'Thumb'];
const phalanges = ['Proximal', 'Middle', 'Distal'];

const enemyDyes = {
  'Indigo binding': 0x98514d,
  'Indigo collar': 0x884343,
  'Indigo underlayer': 0x503e43,
  'Indigo sash': 0x994c47,
  'Upper sash fold': 0xa25b52,
  'Deep blue hakama': 0x594952,
  'Inside the hakama': 0x3b343c,
  'Indigo hair ribbon': 0x944641,
};

const rankDyes = {
  guard: {
    'Unbleached warm cotton':0x904844,'Cotton edge in shade':0x6a3c3b,
    'Indigo binding':0x936f4f,'Indigo sash':0x693740,'Upper sash fold':0x914a46,
    'Indigo collar':0x363541,'Indigo underlayer':0x373e4b,
    'Deep blue hakama':0x48414c,'Inside the hakama':0x332f38,
    'Sandal strap':0xb58a55,'Sandal footbed':0xa98860,'Sandal outsole':0x483c36,
  },
  imperial: {
    'Unbleached warm cotton':0x913f3b,'Cotton edge in shade':0x754139,
    'Indigo binding':0xd7ad65,'Indigo sash':0x4b3540,'Upper sash fold':0x84413c,
    'Indigo collar':0xb4844e,'Indigo underlayer':0x4a383e,
    'Deep blue hakama':0x553542,'Inside the hakama':0x352b34,
    'Sandal footbed':0x936c43,'Sandal outsole':0x30272b,
  },
  emperor: {
    'Indigo binding':0xe0b76c,'Indigo collar':0x86383b,'Indigo underlayer':0x943b3d,
    'Indigo sash':0x49323a,'Upper sash fold':0x9a7145,'Cotton edge in shade':0xb48c58,
    'Deep blue hakama':0x762a32,'Inside the hakama':0x4e222c,'Umber hair':0xf0ede4,
    'Dark eyebrow hair':0xfff6e6,'Sandal strap':0xb6986b,'Sandal footbed':0xc0a883,
  },
};

function nameOf(bone) {
  return (bone.userData.name || bone.name).replace(/\./g, '');
}

function labellingZone(source) {
  for (let node = source; node; node = node.parent) {
    if (node.userData.zone) return node.userData.zone;
  }
  throw new Error(`Missing duel zone for ${source.name}`);
}

// Construct an orthonormal frame from the long axis of a palm and its knuckle
// line. This retains the native hand roll when wrapping either side of the hilt.
function frame(lengthwise, across) {
  const z = lengthwise.clone().normalize();
  const x = across.clone().cross(z).normalize();
  const y = z.clone().cross(x);
  return rotation().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

// Work in handle coordinates (+Y toward the guard). Each joint sits
// outside the wrap, with room for the pad along the straight phalanx.
function curledFinger(base, lengths, side, padRadius, rowHeight) {
  const points = [base];
  for (const [i, length] of lengths.entries()) {
    const start = points[i], radius = Math.hypot(start.x, start.z);
    const dy = rowHeight === undefined ? -length * [.22, .13, .04][i]
      : clamp(rowHeight - .003*i - start.y,-.38*length,.38*length);
    const chordSq = length*length - dy*dy;
    const endRadius = Math.sqrt(padRadius*padRadius + chordSq*.25);
    const turn = Math.acos(clamp((radius*radius + endRadius*endRadius - chordSq)/(2*radius*endRadius), -1, 1));
    const angle = Math.atan2(start.z, side*start.x) + turn;
    points.push(vector(side*endRadius*Math.cos(angle), start.y+dy, endRadius*Math.sin(angle)));
  }
  return points;
}

function opposedThumb(base, lengths, side, indexPad) {
  // Follow the outside of the wrap all the way from the thenar pad.
  // A point target at the index alone also admits a folded-back thumb.
  const points = [base];
  const rear = side>0;
  const heights = rear ? [.004,.008,.005] : [.023,.019,.011];
  const indexRadius = Math.hypot(indexPad.x,indexPad.z);
  const radii = rear ? [.034,.033,indexRadius+.004] : [.040,.041,indexRadius+.010];
  let angle = Math.atan2(base.z, side*base.x);
  for (const [i, length] of lengths.entries()) {
    const from = points[i], radius = Math.hypot(from.x,from.z);
    const dy = clamp(indexPad.y+heights[i]-from.y, -length*.57, length*.57);
    const next = radii[i];
    const cosine = (radius*radius + next*next - length*length + dy*dy)/(2*radius*next);
    angle -= Math.acos(clamp(cosine,-1,1));
    points.push(vector(side*next*Math.cos(angle), from.y+dy, next*Math.sin(angle)));
  }
  return points;
}

// The two belt ends have different lengths and slightly curved hems. Retain
// points on the actual outer edges in the local frame of each sash joint.
function sashHem(source, boneIndex) {
  const toJoint = source.skeleton.boneInverses[boneIndex].clone().multiply(source.bindMatrix);
  const points = [], position = source.geometry.attributes.position, p = vector();
  for (const x of [-.7, 0, .7]) for (const z of [-.7, .7]) {
    const end = vector();
    let maximum = -Infinity;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(toJoint);
      const extent = p.y + x * p.x + z * p.z;
      if (extent > maximum) { maximum = extent; end.copy(p); }
    }
    points.push(end);
  }
  return points;
}

function yieldSashToDeck(proxy, hem) {
  proxy.updateWorldMatrix(true, false);
  const matrix = proxy.matrixWorld, anchor = vector().setFromMatrixPosition(matrix);
  const tips = hem.map(p => p.clone().applyMatrix4(matrix).sub(anchor));
  if (tips.every(p => anchor.y + p.y >= .003)) return;
  // Swing the end out along its current drape while the knot stays fixed.
  const horizontal = tips.reduce((sum, p) => sum.add(p), vector());
  horizontal.y = 0;
  if (horizontal.lengthSq() < .00001) horizontal.set(0, 0, -1).transformDirection(proxy.parent.matrixWorld).setY(0);
  horizontal.normalize();
  let angle = 0;
  for (const tip of tips) {
    if (anchor.y + tip.y >= .003) continue;
    const reach = tip.dot(horizontal), span = Math.hypot(reach, tip.y);
    const elevation = Math.asin(THREE.MathUtils.clamp((.003 - anchor.y) / span, -1, 1));
    angle = Math.max(angle, elevation - Math.atan2(tip.y, reach));
  }
  const axis = horizontal.cross(up).applyQuaternion(proxy.parent.getWorldQuaternion(rotation()).invert());
  proxy.quaternion.premultiply(rotation().setFromAxisAngle(axis, angle));
}

function buildSkin(actor, source) {
  const native = new Map(source.bones.map(bone => [nameOf(bone), bone]));
  const joint = name => {
    const bone = native.get(name);
    if (!bone) throw new Error(`Missing character joint ${name}`);
    return bone;
  };
  const origin = name => joint(name).getWorldPosition(vector());
  const basis = name => joint(name).getWorldQuaternion(rotation());
  const proxies = new Map();
  const wristOffsets = new Map();
  const cloth = [];
  const fitThighs = [];
  const hands = [];

  // One small transform per original weighted joint. They follow the game's
  // actual bones directly, including IK corrections made after a blade contact
  // and the final ragdoll pose. The two actors share no mutable pose state.
  function attach(name, driver, pos, quat = basis(name), scale = unit()) {
    const proxy = new THREE.Object3D();
    proxy.name = `skin:${name}`;
    proxy.position.copy(pos);
    proxy.quaternion.copy(quat);
    proxy.scale.copy(scale);
    driver.add(proxy);
    proxies.set(name, proxy);
    return proxy;
  }
  function segment(name, child, driver, start, end, thickness = 1.05) {
    const authored = origin(child).sub(origin(name));
    const length = authored.length();
    authored.normalize();
    const rest = basis(name), target = vector();
    const proxy = attach(name, driver, start, rest, unit(thickness));
    function fit(from, to) {
      target.subVectors(to, from);
      proxy.position.copy(from);
      proxy.scale.y = target.length() / length;
      proxy.quaternion.setFromUnitVectors(authored, target.normalize()).multiply(rest);
    }
    fit(start, end);
    return fit;
  }

  attach('Root', actor.root, vector());
  // Fit the whole jacket, waist and seat from the same authored rest pose.
  // The game pivots can then animate them without elongating each spine segment.
  const bodyScale = 1.075;
  const neckline = actor.root.worldToLocal(actor.neck.localToWorld(vector(0, -.052, 0)));
  const bodyOrigin = neckline.sub(origin('Neck').multiplyScalar(bodyScale));
  function landmark(name, driver) {
    const point = origin(name).multiplyScalar(bodyScale).add(bodyOrigin);
    return driver.worldToLocal(actor.root.localToWorld(point));
  }
  for (const [name, driver] of [
    ['Hips', actor.pelvis], ['Spine', actor.spine], ['Chest', actor.chest],
    ['Neck', actor.neck], ['Head', actor.head],
  ]) {
    attach(name, driver, landmark(name, driver), basis(name), unit(bodyScale));
  }

  for (const leg of actor.legs) {
    const suffix = leg.side < 0 ? 'R' : 'L';
    const thigh = 'Thigh' + suffix;
    const shin = 'Shin' + suffix;
    const foot = 'Foot' + suffix;
    const toe = 'Toe' + suffix;
    // Gameplay places the contact ankle at .079 above the deck. Preserve the
    // imported footbed, thong and toes as a unit at their original clearance.
    const footOffset = vector(0, origin(foot).y - .079, 0);
    const hipInPelvis = landmark(thigh, actor.pelvis);
    const hipInThigh = landmark(thigh, leg.upper);
    const fitThigh = segment(thigh, shin, leg.upper, hipInThigh, leg.lower.position, bodyScale);
    const toThigh = rotation();
    fitThighs.push(() => {
      // Keep the top of the trouser leg at the tailored hip even while the
      // gameplay thigh rotates about its lower, wider IK pivot.
      hipInThigh.subVectors(hipInPelvis, leg.upper.position)
        .applyQuaternion(toThigh.copy(leg.upper.quaternion).invert());
      fitThigh(hipInThigh, leg.lower.position);
    });
    segment(shin, foot, leg.lower, vector(), leg.ankle.position.clone().add(footOffset));
    attach(foot, leg.ankle, footOffset);
    attach(toe, leg.toes, origin(toe).sub(origin(foot)).add(footOffset).sub(leg.toes.position));

    for (const [part, follow] of [['Skirt', .48], ['Sash', .16]]) {
      const name = part + suffix;
      const rest = basis(name);
      const proxy = attach(name, actor.pelvis, landmark(name, actor.pelvis), rest, unit(bodyScale));
      cloth.push({ proxy, rest, leg, follow });
    }
  }

  for (const arm of actor.arms) {
    const suffix = arm.side < 0 ? 'R' : 'L';
    const clavicle = 'Clavicle' + suffix;
    const upper = 'UpperArm' + suffix;
    const lower = 'Forearm' + suffix;
    const hand = 'Hand' + suffix;
    // The original clavicle starts near the sternum; the game joint is nearer
    // the shoulder. Both versions end at the same calibrated upper-arm anchor.
    const collarOrigin = landmark(clavicle, arm.clavicle);
    segment(clavicle, upper, arm.clavicle, collarOrigin, arm.upper.position);
    segment(upper, lower, arm.upper, vector(), arm.lower.position);
    segment(lower, hand, arm.lower, vector(), arm.wrist.position);

    const wrist = origin(hand);
    const knuckles = fingers.slice(0, 4).map(f => origin(f + 'Proximal' + suffix));
    const centre = knuckles.reduce((sum, p) => sum.add(p), vector()).multiplyScalar(.25);
    const palmLength = centre.distanceTo(wrist);
    const knuckleLine = knuckles[0].clone().sub(knuckles[3]);
    const openFrame = frame(forward, up).multiply(
      frame(centre.clone().sub(wrist), knuckleLine).invert()
    );
    const thumbBack = vector(arm.side*.45, .89, 0).applyQuaternion(openFrame.clone().invert());
    const openPalm = openFrame.clone().multiply(basis(hand));
    // A relaxed gameplay wrist must reproduce the imported hand in the
    // fitted forearm's frame. The hand's length axis is +Z, the arm's is -Y.
    const sleeve = proxies.get(lower), sleeveRest = sleeve.quaternion.clone();
    arm.relaxedWrist = sleeveRest.clone().multiply(basis(lower).invert()).multiply(openFrame.clone().invert());
    const dorsal = vector(arm.side, 0, 0).applyQuaternion(arm.relaxedWrist);
    const restYaw = Math.atan2(dorsal.x, dorsal.z);
    let sleeveTurn = 0, lastTime = 0;
    function followWrist() {
      // Share pronation with the fitted forearm. Turning the skin about its
      // long axis leaves both skeleton anchors and the sword contact in place.
      dorsal.set(arm.side, 0, 0).applyQuaternion(arm.wrist.quaternion);
      const yaw = Math.atan2(dorsal.x, dorsal.z) - restYaw;
      const bearing = THREE.MathUtils.smoothstep(Math.hypot(dorsal.x, dorsal.z), .10, .45);
      const step = 7 * Math.max(0, actor.time - lastTime);
      sleeveTurn = clamp(sleeveTurn + clamp(bearing * angleDelta(sleeveTurn, yaw), -step, step), -1.25, 1.25);
      sleeve.quaternion.setFromAxisAngle(up, .8 * sleeveTurn).multiply(sleeveRest);
      lastTime = actor.time;
    }

    function wristAt(pitch, out) {
      // Pivot around the knuckles touching the handle, not the cuff.
      const rear = arm.side > 0;
      return out.set(rear ? rearGrip.x : -.031, -palmLength * Math.sin(pitch),
        (rear ? rearGrip.z : .014) - palmLength * Math.cos(pitch));
    }

    // Bake a few inclinations of the same closed hand. At each inclination
    // the pads curl around the cylinder, with the index toward the guard.
    function gripAt(pitch) {
      const handFrame = rotation().setFromAxisAngle(across, -pitch).multiply(openFrame);
      const palm = handFrame.clone().multiply(basis(hand));
      const offset = wristAt(pitch, vector());
      const joints = [];
      let indexPad;
      for (const [fingerIndex, digit] of fingers.entries()) {
        const thumb = digit === 'Thumb';
        const rear = arm.side > 0;
        // The terminal joints have no child bone. Use the distance from
        // the distal joint to the end of each finger on the native mesh.
        const tipLength = rear ? [.027,.027,.023,.021,.022][fingerIndex] : .018;
        const directions = phalanges.map((part, i) => {
          const name = digit + part + suffix;
          return i + 1 < phalanges.length
            ? origin(digit + phalanges[i+1] + suffix).sub(origin(name))
            : up.clone().applyQuaternion(basis(name)).multiplyScalar(tipLength);
        });
        const lengths = directions.map(d => d.length());
        const base = origin(digit + 'Proximal' + suffix).sub(wrist).applyQuaternion(handFrame).add(offset);
        const padRadius = rear ? .033-fingerIndex*.0006 : .029-fingerIndex*.0007;
        const rowHeight = rear ? (1.5-fingerIndex)*.0205 : undefined;
        const points = thumb ? opposedThumb(base, lengths, arm.side, indexPad)
          : curledFinger(base, lengths, arm.side, padRadius, rowHeight);
        if (digit === 'Index') indexPad = points[2].clone().lerp(points[3], .72);
        let parentPose = palm;
        for (const [i, direction] of directions.entries()) {
          const name = digit + phalanges[i] + suffix;
          const tangent = points[i+1].clone().sub(points[i]);
          const outside = thumb ? points[i].clone().lerp(points[i+1], .5).setY(0).normalize() : up;
          const pose = frame(tangent, outside).multiply(frame(direction, thumb ? thumbBack : knuckleLine).invert()).multiply(basis(name));
          joints.push(parentPose.clone().invert().multiply(pose));
          parentPose = pose;
        }
      }
      return {pitch, palm, joints};
    }

    const combatPitch = arm.side>0 ? .52 : .68;
    const restingPitch = .88;
    const grips = (arm.side>0 ? [-.10,.06,rearGrip.pitch,.38,combatPitch,restingPitch]
      : [-.42,-.08,.28,.48,combatPitch,restingPitch]).map(gripAt);
    const neutral = grips[2];
    wristOffsets.set(arm.side, wristAt(neutral.pitch, vector()));
    const fit = arm.gripFit = {
      neutralPitch: neutral.pitch, pitch: neutral.pitch, offset: wristAt(neutral.pitch, vector()),
      setPitch(pitch,victoryBlend=0) {
        const limit=THREE.MathUtils.lerp(combatPitch,restingPitch,victoryBlend);
        this.pitch = THREE.MathUtils.clamp(pitch, grips[0].pitch, limit);
        return wristAt(this.pitch, this.offset);
      },
    };
    const palm = attach(hand, arm.wrist, vector(), neutral.palm);
    const bones = [];
    for (const digit of fingers) {
      let parent = palm, parentName = hand;
      for (const part of phalanges) {
        const name = digit + part + suffix;
        const fromParent = basis(parentName).invert();
        const offset = origin(name).sub(origin(parentName)).applyQuaternion(fromParent);
        const open = fromParent.multiply(basis(name));
        const proxy = attach(name, parent, offset, neutral.joints[bones.length]);
        bones.push({proxy, open});
        parent = proxy;
        parentName = name;
      }
    }
    hands.push({side: arm.side, bones, palm, openPalm, grips, fit, followWrist,
      lastPitch: neutral.pitch, openness: 0, introOpenness: 0});
  }

  const bones = source.bones.map(bone => {
    const proxy = proxies.get(nameOf(bone));
    if (!proxy) throw new Error(`Unmapped character joint ${bone.name}`);
    return proxy;
  });
  const skeleton = new THREE.Skeleton(bones, source.boneInverses);
  function updateFingers() {
    const fall = actor.ragdoll;
    for (const hand of hands) {
      hand.followWrist();
      const openness = fall ? (fall.braceSide === hand.side ? fall.handOpen : fall.freeHandOpen) : hand.introOpenness;
      if(hand.surface)hand.surface.morphTargetInfluences[0]=1-openness;
      const pitch = hand.fit.pitch;
      if (openness === hand.openness && Math.abs(pitch - hand.lastPitch) < .0001) continue;
      const upper = hand.grips.findIndex(pose => pose.pitch >= pitch);
      const b = hand.grips[upper], a = hand.grips[Math.max(0, upper-1)];
      const t = a === b ? 0 : (pitch-a.pitch)/(b.pitch-a.pitch);
      hand.palm.quaternion.slerpQuaternions(a.palm, b.palm, t).slerp(hand.openPalm, Math.min(1, 2*openness));
      for (const [i, {proxy, open}] of hand.bones.entries()) {
        proxy.quaternion.slerpQuaternions(a.joints[i], b.joints[i], t).slerp(open, openness);
      }
      hand.lastPitch = pitch;
      hand.openness = openness;
    }
  }
  function setIntroHands(right, left) {
    for (const hand of hands) {
      hand.introOpenness = THREE.MathUtils.clamp(hand.side < 0 ? right : left, 0, 1);
    }
    updateFingers();
  }
  return { skeleton, wristOffsets, cloth, fitThighs, updateFingers, setIntroHands, hands };
}

export async function loadDuelAppearance() {
  const url = new URL('../model/samurai/samurai-game.glb', import.meta.url);
  const { scene } = await new GLTFLoader().loadAsync(url.href);
  scene.updateMatrixWorld(true);
  const surfaces = [];
  scene.traverse(node => {
    if (node.isSkinnedMesh) surfaces.push({ source: node, zone: labellingZone(node) });
  });
  if (!surfaces.length) throw new Error('The samurai asset has no skinned surfaces');
  const sourceSkin = surfaces[0].source.skeleton;
  cleanKimonoBack(surfaces);
  fitKimonoWaist(surfaces);
  prepareArmFit(surfaces);
  prepareArmholes(surfaces);
  prepareHandFit(surfaces);
  prepareNeckFit(surfaces);
  const sashHems = new Map();
  for (const { source } of surfaces) {
    const suffix = /^Hanging_obi_end([LR])$/.exec(source.name)?.[1];
    if (!suffix) continue;
    const name = 'Sash' + suffix;
    const index = source.skeleton.bones.findIndex(bone => nameOf(bone) === name);
    sashHems.set('skin:' + name, sashHem(source, index));
  }
  return actor => {
    const { skeleton, wristOffsets, cloth, fitThighs, updateFingers, setIntroHands, hands } = buildSkin(actor, sourceSkin);
    const thighDirection = vector(), sashTilt = rotation();
    const branches = {
      body: actor.root, head: actor.neck,
      right_arm: actor.arms[0].upper, left_arm: actor.arms[1].upper,
      right_leg: actor.legs[0].upper, left_leg: actor.legs[1].upper,
    };
    const materials = new Map();
    const headMeshes = [];
    const rank=actor.rank, dyes=rankDyes[rank] ?? (actor.team==='enemy'?enemyDyes:{});
    function materialFor(original,textile=null,tabi=false) {
      const key=tabi?'Guard woven tabi':textile ?? original;
      if (materials.has(key)) return materials.get(key);
      const material = original.clone();
      if(dyes[material.name]!==undefined)material.color.setHex(dyes[material.name]);
      if(textile)applyTextile(material,rank,textile);
      if(tabi){material.color.setHex(rank==='emperor'?0xf0e3ce:0x414552);material.roughness=.95;material.metalness=0;}
      materials.set(key, material);
      return material;
    }
    for (const { source, zone } of surfaces) {
      const owner = branches[zone];
      if (!owner) throw new Error(`Unsupported duel zone ${zone}`);
      // Helmets and court caps enclose the coiffure.
      if(rankDyes[rank] && ['Indigo hair ribbon','Umber topknot'].includes(source.material.name))continue;
      if(rank==='imperial'&&source.name.startsWith('Sandal_'))continue;
      if(rank==='emperor' && source.name.startsWith('Hakama') && source.name.includes('_body'))continue;
      const textile=rankDyes[rank] && courtTextile(rank,source);
      const tabi=(actor.hasGuardArmor||rank==='emperor')&&source.name.startsWith('Foot_and_calf');
      const material = Array.isArray(source.material) ? source.material.map(m=>materialFor(m)) : materialFor(source.material,textile,tabi);
      const geometry=rank==='emperor'?tailorEmperor(source):actor.hasGuardArmor?fitGuardWaist(source,rank):source.geometry;
      const mesh = new THREE.SkinnedMesh(geometry, material);
      if(source.name==='Relaxed_handL'){
        hands.find(hand=>hand.side>0).surface=mesh;
        mesh.morphTargetInfluences[0]=1;
      }
      mesh.name = source.name;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      owner.add(mesh);
      mesh.bind(skeleton, source.bindMatrix);
      if(actor.hasGuardArmor&&source.name.startsWith('Ivory_jacket'))addGuardKusazuri(mesh,rank);
      if (zone === 'head') headMeshes.push(mesh);
    }
    if(rankDyes[rank]){
      const face=headMeshes.find(m=>m.material.name==='Warm matte skin').geometry;
      equipCourtRank(rank,skeleton,face);
      if(rank==='emperor'){
        const outer=surfaces.find(({source})=>source.name.startsWith('Ivory_jacket')).source;
        addInnerRobe(actor.root,skeleton,outer);
        addCourtMantle(actor,skeleton,outer.bindMatrix);
      }
    }
    const eyes = createAstraEyes(actor, skeleton, headMeshes);
    actor.root.updateMatrixWorld(true);
    return {
      wristOffsets,
      setIntroHands,
      setDead(dead) {
        if (!dead) setIntroHands(0, 0);
        eyes.setDead(dead);
      },
      update(time) {
        eyes.update(time);
        for (const fit of fitThighs) fit();
        updateFingers();
        for (const { proxy, rest, leg, follow } of cloth) {
          proxy.quaternion.identity().slerp(leg.upper.quaternion, follow).multiply(rest);
          const hem = sashHems.get(proxy.name);
          if (!hem) continue;
          // A rearward step lifts the ribbon over the hakama on that side.
          // Transfer support to the deck as the character falls.
          const rearward = -thighDirection.set(0, -1, 0).applyQuaternion(leg.upper.quaternion).z;
          const support = actor.ragdoll ? 1 - THREE.MathUtils.smoothstep(actor.ragdoll.age, .16, .80) : 1;
          const lift = THREE.MathUtils.clamp((rearward + .06) * .72, 0, .32) * support;
          proxy.quaternion.premultiply(sashTilt.setFromAxisAngle(across, lift));
          if (actor.ragdoll) yieldSashToDeck(proxy, hem);
        }
      },
    };
  };
}

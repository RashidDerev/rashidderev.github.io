import { MathUtils, Vector2, Vector3 } from '../vendor/three.module.min.js';

export const rearGrip = { x:.036, z:.008, pitch:.22 };

// Measurements are relative to the wrist crease and the line of knuckles.
// Put most of the extra volume on the back and edges of the hand. Leave
// the pads against the handle and let the knuckles taper into the fingers.
function handSection(along, depth, palmLength, result) {
  const t = along / palmLength;
  const palm = MathUtils.smoothstep(t, -.20, .36) * (1 - MathUtils.smoothstep(t, .69, 1.30));
  const knuckle = MathUtils.smoothstep(t, .55, .97) * (1 - MathUtils.smoothstep(t, 1.47, 1.90));
  const back = MathUtils.smoothstep(depth + .18 * Math.max(0, along - palmLength), -.015, .012);
  return result.set(1 + .20 * palm * back, back * (.010 * palm + .0033 * knuckle));
}

// Seat the fleshy part of the rear palm on the wrap. Finger joints alone
// cannot bend the broad part of the skin that is weighted to the wrist.
function seatedPalm(s, a, d, length) {
  const t=s/length;
  const area=MathUtils.smoothstep(t,.26,.64)*(1-MathUtils.smoothstep(t,.97,1.29));
  const z=rearGrip.z+(s-length)*Math.cos(rearGrip.pitch)-a*Math.sin(rearGrip.pitch);
  const pad=.024*Math.exp(-.5*(z/.022)**2);
  const inner=1-MathUtils.smoothstep(d,-.014,.006);
  return area*(.84*inner*MathUtils.clamp(pad-rearGrip.x-d,-.006,.014)
    -.005*MathUtils.smoothstep(d,.003,.024));
}

export function prepareHandFit(surfaces) {
  const v = new Vector3(), n = new Vector3();
  const section = new Vector2(), byLength = new Vector2(), byDepth = new Vector2(), minus = new Vector2();
  for (const { source } of surfaces) {
    const side = /^Relaxed_hand([LR])$/.exec(source.name)?.[1];
    if (!side) continue;
    const joint = name => source.worldToLocal(source.skeleton.bones
      .find(bone => bone.name === name + side).getWorldPosition(new Vector3()));
    const wrist = joint('Hand');
    const knuckles = ['Index', 'Middle', 'Ring', 'Little'].map(digit => joint(digit + 'Proximal'));
    const along = knuckles.reduce((sum, p) => sum.add(p), new Vector3()).multiplyScalar(.25).sub(wrist);
    const palmLength = along.length();
    along.normalize();
    const across = knuckles[0].clone().sub(knuckles[3]);
    across.addScaledVector(along, -across.dot(along)).normalize();
    const dorsal = new Vector3().crossVectors(across, along).multiplyScalar(side === 'L' ? 1 : -1);
    const { position, normal } = source.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).sub(wrist);
      const s = v.dot(along), a = v.dot(across), d = v.dot(dorsal);
      handSection(s, d, palmLength, section);
      if (section.x === 1 && section.y === 0) continue;
      v.add(wrist).addScaledVector(across, a * (section.x - 1)).addScaledVector(dorsal, section.y);
      position.setXYZ(i, v.x, v.y, v.z);

      // Carry the original sculpted normals through the change of section.
      // The local Jacobian is triangular since finger lengths stay constant.
      const h = .0001;
      handSection(s+h, d, palmLength, byLength).sub(handSection(s-h, d, palmLength, minus)).divideScalar(2*h);
      handSection(s, d+h, palmLength, byDepth).sub(handSection(s, d-h, palmLength, minus)).divideScalar(2*h);
      n.fromBufferAttribute(normal, i);
      const na = n.dot(across) / section.x;
      const nd = (n.dot(dorsal) - na * a * byDepth.x) / (1 + byDepth.y);
      const ns = n.dot(along) - na * a * byLength.x - nd * byLength.y;
      n.copy(across).multiplyScalar(na).addScaledVector(dorsal, nd).addScaledVector(along, ns).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
    position.needsUpdate = normal.needsUpdate = true;
    if(side==='L'){
      const closed=position.clone(), shading=normal.clone();
      const {skinIndex,skinWeight}=source.geometry.attributes;
      const palmJoint=source.skeleton.bones.findIndex(bone=>bone.name==='HandL');
      const h=.0002;
      for(let i=0;i<position.count;i++){
        let weight=0;
        for(let k=0;k<4;k++)if(skinIndex.getComponent(i,k)===palmJoint)weight+=skinWeight.getComponent(i,k);
        if(!weight)continue;
        v.fromBufferAttribute(position,i).sub(wrist);
        const s=v.dot(along),a=v.dot(across),d=v.dot(dorsal);
        const offset=seatedPalm(s,a,d,palmLength);
        if(!offset)continue;
        v.add(wrist).addScaledVector(dorsal,weight*offset);
        closed.setXYZ(i,v.x,v.y,v.z);
        const slopeS=(seatedPalm(s+h,a,d,palmLength)-offset)*weight/h;
        const slopeA=(seatedPalm(s,a+h,d,palmLength)-offset)*weight/h;
        const slopeD=(seatedPalm(s,a,d+h,palmLength)-offset)*weight/h;
        n.fromBufferAttribute(normal,i);
        const nd=n.dot(dorsal)/Math.max(.16,1+slopeD);
        n.addScaledVector(along,-nd*slopeS).addScaledVector(across,-nd*slopeA)
          .addScaledVector(dorsal,-nd*slopeD).normalize();
        shading.setXYZ(i,n.x,n.y,n.z);
      }
      source.geometry.morphTargetsRelative=false;
      source.geometry.morphAttributes.position=[closed];
      source.geometry.morphAttributes.normal=[shading];
    }
    source.geometry.computeBoundingBox();
    source.geometry.computeBoundingSphere();
  }
}

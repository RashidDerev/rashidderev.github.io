import * as THREE from '../vendor/three.module.min.js';

export function bodyWeights(y) {
  if(y<=1.035)return [['pelvis',1]];
  if(y<1.18){const t=(y-1.035)/.145;return [['pelvis',1-t],['lumbar',t]];}
  if(y<1.34){const t=(y-1.18)/.16;return [['lumbar',1-t],['thorax',t]];}
  return [['thorax',1]];
}
export function neckWeights(y) {
  if(y<=1.47)return [['thorax',1]];
  if(y<1.57){const t=(y-1.47)/.10;return [['thorax',1-t],['neck',t]];}
  const t=THREE.MathUtils.clamp((y-1.57)/.10,0,1);
  return [['neck',1-t],['head',t]];
}
export function skirtWeights(p) {
  const t=THREE.MathUtils.clamp((1.02-p.y)/.24,0,.60);
  const left=THREE.MathUtils.smoothstep(p.x,-.09,.09);
  return [['pelvis',1-t],['right_thigh',t*(1-left)],['left_thigh',t*left]];
}

// Geometry can be authored either in the joint's rest coordinates, or in the
// common rest space of the body. Attached bind mode keeps both conventions
// correct when IK, torso recoil and root turning update the same skeleton.
export function skinnedPart(actor,parent,geometry,material,weights,{worldSpace=false,name='Tailored garment'}={}) {
  parent.updateWorldMatrix(true,false);
  const rest=parent.matrixWorld.clone(),inverse=rest.clone().invert(),positions=geometry.attributes.position;
  const indices=new Uint16Array(positions.count*4),values=new Float32Array(positions.count*4),p=new THREE.Vector3();
  const bones=new Map(actor.skeleton.bones.map((b,i)=>[b.name,i]));
  for(let i=0;i<positions.count;i++) {
    p.fromBufferAttribute(positions,i);
    const local=p.clone(),world=worldSpace?p.clone():p.clone().applyMatrix4(rest);
    const blend=weights(local,world).filter(([,w])=>w>0).slice(0,4),sum=blend.reduce((n,[,w])=>n+w,0)||1;
    blend.forEach(([bone,w],j)=>{indices[i*4+j]=bones.get(bone)??bones.get('pelvis');values[i*4+j]=w/sum;});
    if(worldSpace){p.applyMatrix4(inverse);positions.setXYZ(i,p.x,p.y,p.z);}
  }
  if(worldSpace)geometry.computeVertexNormals();
  geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4));geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(values,4));
  const mesh=new THREE.SkinnedMesh(geometry,material);mesh.name=name;mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;
  parent.add(mesh);mesh.updateWorldMatrix(true,false);mesh.bind(actor.skeleton,rest);return mesh;
}

function frozenGeometry(mesh) {
  const geometry = mesh.geometry.clone();
  const count = geometry.attributes.position.count;
  const positions = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
  const vertex = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    mesh.getVertexPosition(i, vertex);
    positions.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  geometry.setAttribute('position', positions);
  // getVertexPosition has already baked the facial pose into these vertices.
  geometry.morphAttributes = {};
  geometry.deleteAttribute('skinIndex');
  geometry.deleteAttribute('skinWeight');
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

// Detached clothes must stop referencing the live fighter's bones. Bake only
// the severed branch at its current pose before handing it to rigid debris.
export function cloneRigidBranch(source) {
  source.updateWorldMatrix(true,true);
  const clone=source.clone(true);
  function freeze(a,b) {
    const copies=b.children.slice();
    a.children.forEach((child,i)=>{
      const copied=copies[i];
      if(child.isSkinnedMesh) {
        const rigid=new THREE.Mesh(frozenGeometry(child),child.material);rigid.name=copied.name;
        rigid.userData.ownsFrozenGeometry = true;
        rigid.position.copy(copied.position);rigid.quaternion.copy(copied.quaternion);rigid.scale.copy(copied.scale);
        rigid.visible=copied.visible;rigid.castShadow=copied.castShadow;rigid.receiveShadow=copied.receiveShadow;
        rigid.renderOrder=copied.renderOrder;rigid.frustumCulled=false;
        b.remove(copied);b.add(rigid);
      } else freeze(child,copied);
    });
  }
  freeze(source,clone);return clone;
}

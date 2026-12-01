import { BufferGeometry } from '../vendor/three.module.min.js';

// At the back of a formation a few millimetres of cloth occupy less than a
// pixel. Reuse the authored skin, normals, dye and UVs with a coarser index.
const distantIndices=new WeakMap();
function distantSurface(source) {
  if(distantIndices.has(source))return distantIndices.get(source);
  const {position:p,normal:n,uv,skinIndex:joints,skinWeight:weights}=source.attributes;
  const cells=new Map(), remap=new Uint32Array(p.count), indices=[];
  for(let i=0;i<p.count;i++){
    let joint=0;
    for(let j=1;j<4;j++)if(weights.getComponent(i,j)>weights.getComponent(i,joint))joint=j;
    const x=n.getX(i),y=n.getY(i),z=n.getZ(i);
    const nx=Math.abs(x),ny=Math.abs(y),nz=Math.abs(z);
    const face=nx>ny&&nx>nz?(x>0?0:1):ny>nz?(y>0?2:3):(z>0?4:5);
    const key=[Math.round(p.getX(i)*115),Math.round(p.getY(i)*115),Math.round(p.getZ(i)*115),
      face,joints.getComponent(i,joint),uv && uv.getX(i)>.5,uv && uv.getY(i)>.5].join(',');
    if(!cells.has(key))cells.set(key,i);
    remap[i]=cells.get(key);
  }
  const original=source.index.array;
  for(let i=0;i<original.length;i+=3){
    const a=remap[original[i]],b=remap[original[i+1]],c=remap[original[i+2]];
    if(a!==b&&b!==c&&c!==a)indices.push(a,b,c);
  }
  let result=source;
  if(indices.length && indices.length<original.length*.85){
    result=new BufferGeometry();
    for(const [name,attribute] of Object.entries(source.attributes))result.setAttribute(name,attribute);
    result.setIndex(indices);
    result.boundingBox=source.boundingBox;
    result.boundingSphere=source.boundingSphere;
  }
  distantIndices.set(source,result);
  return result;
}

export class GuardDetail {
  constructor(actor) {
    this.meshes=[];
    actor.root.traverse(mesh=>{
      if(mesh.isSkinnedMesh&&mesh.geometry.index?.count>4200&&!mesh.geometry.groups.length&&!mesh.morphTargetInfluences){
        this.meshes.push([mesh,mesh.geometry]);
      }
    });
    this.distant=false;
  }
  update(passive,distanceSquared) {
    const distant=passive && distanceSquared>(this.distant?36:49);
    if(distant===this.distant)return;
    this.distant=distant;
    for(const [mesh,source] of this.meshes)mesh.geometry=distant?distantSurface(source):source;
  }
}

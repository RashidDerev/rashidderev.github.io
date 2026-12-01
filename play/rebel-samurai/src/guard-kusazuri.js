import * as THREE from '../vendor/three.module.min.js';
import { kusazuriMaterial } from './court-textiles.js';

// The original coat already has a front vent and a hem weighted to both legs.
// Below the belt, lengthen those same panels and let each hem follow its thigh.
export function lengthenGuardCoat(geometry,skeleton){
  const {position,skinIndex,skinWeight}=geometry.attributes;
  const thigh=['ThighR','ThighL'].map(name=>skeleton.bones.findIndex(b=>b.name===name));
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)-.016;
    const hem=THREE.MathUtils.clamp((.961-y)/.232,0,1);
    if(!hem)continue;
    position.setXYZ(i,x*(1+.26*hem),y-.217*hem**1.12,.016+z*(1+.31*hem));
    const follow=.96*THREE.MathUtils.smoothstep(hem,.40,.93);
    if(!follow)continue;
    const left=THREE.MathUtils.smoothstep(x,-.052,.052);
    const weights=new Map([[thigh[0],follow*(1-left)],[thigh[1],follow*left]]);
    for(let j=0;j<4;j++){
      const bone=skinIndex.getComponent(i,j);
      weights.set(bone,(weights.get(bone)??0)+skinWeight.getComponent(i,j)*(1-follow));
    }
    const kept=[...weights].sort((a,b)=>b[1]-a[1]).slice(0,4);
    const total=kept.reduce((sum,[,w])=>sum+w,0);
    for(let j=0;j<4;j++){
      skinIndex.setComponent(i,j,kept[j]?.[0]??0);
      skinWeight.setComponent(i,j,(kept[j]?.[1]??0)/total);
    }
  }
  geometry.computeVertexNormals();
}

// Sample the outer cloth in its bind pose once. Every plate inherits the
// weights of the cloth under it, including the blend across the rear seam.
function panelGeometry(coat,rows){
  const ray=new THREE.Raycaster(),hits=[],centerZ=.016,reach=.6;
  const {position,skinIndex,skinWeight}=coat.attributes;
  // Horizontal rays can only meet triangles in their own height band.
  // The temporary indices reference the original garment vertices and weights.
  const band=y=>Math.floor(y/.03),bands=new Map();
  for(let i=0;i<coat.index.count;i+=3){
    const ia=coat.index.getX(i),ib=coat.index.getX(i+1),ic=coat.index.getX(i+2);
    const ya=position.getY(ia),yb=position.getY(ib),yc=position.getY(ic);
    const hi=band(Math.max(ya,yb,yc));
    for(let k=band(Math.min(ya,yb,yc));k<=hi;k++){
      if(!bands.has(k))bands.set(k,[]);
      bands.get(k).push(ia,ib,ic);
    }
  }
  const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),surfaces=new Map();
  for(const [k,index] of bands){
    const strip=new THREE.BufferGeometry().setAttribute('position',position).setIndex(index);
    strip.boundingSphere=coat.boundingSphere;
    surfaces.set(k,new THREE.Mesh(strip,material));
  }
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),bary=new THREE.Vector3();
  const pos=[],uv=[],indices=[],joints=[],weights=[];
  function vertex(angle,y,lift,u,v){
    const sx=Math.sin(angle),cz=Math.cos(angle);
    ray.ray.origin.set(reach*sx,y,centerZ+reach*cz);
    ray.ray.direction.set(-sx,0,-cz);ray.far=reach;hits.length=0;
    ray.intersectObject(surfaces.get(band(y)),false,hits);
    const {point,face}=hits[0];
    THREE.Triangle.getBarycoord(point,a.fromBufferAttribute(position,face.a),
      b.fromBufferAttribute(position,face.b),c.fromBufferAttribute(position,face.c),bary);
    pos.push(point.x+sx*lift,y,point.z+cz*lift);uv.push(u,v);
    const mix=new Map();
    for(const [index,fraction] of [[face.a,bary.x],[face.b,bary.y],[face.c,bary.z]]){
      for(let j=0;j<4;j++){
        const bone=skinIndex.getComponent(index,j);
        mix.set(bone,(mix.get(bone)??0)+fraction*skinWeight.getComponent(index,j));
      }
    }
    const kept=[...mix].sort((a,b)=>b[1]-a[1]).slice(0,4),sum=kept.reduce((t,[,w])=>t+w,0);
    for(let j=0;j<4;j++){joints.push(kept[j]?.[0]??0);weights.push((kept[j]?.[1]??0)/sum);}
  }
  // Two front, two hip and two back panels. The gaps let the two sides move
  // independently. The last few millimetres turn under the lip of each lame.
  const spans=[[.288,1.155,7],[1.22,1.929,6],[2.001,Math.PI-.051,8]];
  const columns=12;
  for(const side of [-1,1])for(const [start,end,stitches] of spans){
    for(let row=0;row<rows;row++){
      const top=.949-row*.052,base=pos.length/3;
      const slices=[[0,.008,289],[.105,.010,293],[.85,.016,334],[.96,.017,338],[1,.009,339]];
      for(const [level,lift,texelY] of slices){
        for(let j=0;j<=columns;j++){
          const t=j/columns;
          const frontGap=start<.3?.058*(row+level)/4:0;
          const corner=level*Math.max(0,1-10*Math.min(t,1-t));
          const phi=THREE.MathUtils.lerp(start+frontGap,end,t);
          const y=top-.055*level+.005*corner;
          vertex(side*phi,y,lift,.125+t*stitches/32,1-texelY/512);
        }
      }
      for(let j=0;j<slices.length-1;j++)for(let i=0;i<columns;i++){
        const p=base+j*(columns+1)+i,q=p+columns+1;
        if(side>0)indices.push(p,q,p+1,p+1,q,q+1);
        else indices.push(p,p+1,q,p+1,q+1,q);
      }
    }
  }
  material.dispose();
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(joints,4));
  geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}

const panelSets=new WeakMap();
export function addGuardKusazuri(coat,rank){
  if(!panelSets.has(coat.geometry))panelSets.set(coat.geometry,panelGeometry(coat.geometry,rank==='imperial'?6:4));
  const plates=new THREE.SkinnedMesh(panelSets.get(coat.geometry),kusazuriMaterial(rank));
  plates.name='Laced kusazuri';plates.castShadow=true;plates.receiveShadow=true;plates.frustumCulled=false;
  coat.parent.add(plates);plates.bind(coat.skeleton,coat.bindMatrix);
}

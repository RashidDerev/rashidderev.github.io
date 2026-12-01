import * as THREE from '../vendor/three.module.min.js';
import { BRIDGE } from './bridge-space.js';
import { randomSource } from './art.js';

let cedar;

export function cedarMaterial(color,grain=.20) {
  if (!cedar && typeof document !== 'undefined') {
    cedar=new THREE.TextureLoader().load(new URL('../assets/textures/brushed-cedar.png',import.meta.url).href);
    cedar.colorSpace=THREE.SRGBColorSpace;cedar.wrapS=cedar.wrapT=THREE.RepeatWrapping;cedar.anisotropy=8;
  }
  const m=new THREE.MeshStandardMaterial({color,map:cedar??null,roughness:.86,metalness:0});
  m.userData.cedar=true;
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #ifdef USE_MAP
        vec4 cedarSample=texture2D(map,vMapUv);
        float cedarGrain=dot(cedarSample.rgb,vec3(.3,.5,.2));
        diffuseColor.rgb*=mix(${(1-grain).toFixed(3)},${(1+grain).toFixed(3)},smoothstep(.09,.45,cedarGrain));
      #endif
    `);
  };
  m.customProgramCacheKey=()=>`cedar-${grain}`;return m;
}

export function woodUV(geometry,size,offset=0) {
  const p=geometry.attributes.position,n=geometry.attributes.normal,uv=geometry.attributes.uv;
  const along=size[0]>=size[1]&&size[0]>=size[2]?0:size[1]>=size[2]?1:2;
  for(let i=0;i<p.count;i++) {
    const q=[p.getX(i),p.getY(i),p.getZ(i)],normal=[Math.abs(n.getX(i)),Math.abs(n.getY(i)),Math.abs(n.getZ(i))];
    const axis=normal[0]>normal[1]&&normal[0]>normal[2]?0:normal[1]>normal[2]?1:2;
    const across=[0,1,2].find(a=>a!==along&&a!==axis)??(along+1)%3;
    uv.setXY(i,q[along]/(along===1?2.1:3.2)+offset,q[across]/.42+offset*.37);
  }
  uv.needsUpdate=true;return geometry;
}

export function bevelBox(width,height,depth,radius=.012) {
  const shape=new THREE.Shape(),x=width/2-radius,y=height/2-radius;
  shape.moveTo(-x,-height/2);shape.lineTo(x,-height/2);shape.quadraticCurveTo(width/2,-height/2,width/2,-y);shape.lineTo(width/2,y);shape.quadraticCurveTo(width/2,height/2,x,height/2);shape.lineTo(-x,height/2);shape.quadraticCurveTo(-width/2,height/2,-width/2,y);shape.lineTo(-width/2,-y);shape.quadraticCurveTo(-width/2,-height/2,-x,-height/2);
  const g=new THREE.ExtrudeGeometry(shape,{depth:depth-radius*2,bevelEnabled:true,bevelThickness:radius,bevelSize:radius*.55,bevelSegments:2,curveSegments:4,steps:1});g.translate(0,0,-depth/2+radius);return g;
}

class Joinery {
  constructor() {
    this.position=[]; this.uv=[]; this.color=[]; this.indices=[];
  }
  face(points, texture, color) {
    const start=this.position.length/3;
    for(let i=0;i<points.length;i++) {
      this.position.push(...points[i]);
      this.uv.push(...texture[i]);
      this.color.push(color.r,color.g,color.b);
    }
    for(let i=1;i<points.length-1;i++) this.indices.push(start,start+i,start+i+1);
  }
  finish(root,name,material) {
    const geometry=new THREE.BufferGeometry();
    geometry.setIndex(this.indices);
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(this.position,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(this.color,3));
    geometry.computeVertexNormals();
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);
  }
}

// Sweep an eased rectangular section along the cut of the timber. The grain
// follows the length of a bowed rail, the width of a plank, or the height of a post.
function timber(batch,axis,centers,width,thickness,corner,color,offset=0) {
  const u=width/2,v=thickness/2,r=Math.min(corner,u*.8,v*.8);
  const section=[[-u+r,-v],[u-r,-v],[u,-v+r],[u,v-r],[u-r,v],[-u+r,v],[-u,v-r],[-u,-v+r]];
  const rings=centers.map(([x,y,z])=>section.map(([a,b])=>{
    if(axis===0)return [x,y+b,z-a];
    if(axis===1)return [x+a,y,z-b];
    return [x+a,y+b,z];
  }));
  const pigment=new THREE.Color(color);
  function uvAt(i,j,k) {
    const along=centers[i][axis], transverse=section[j][k];
    return [along/(axis===1?2.1:6.4)+offset, transverse/.83 + .31*offset];
  }
  for(let j=0;j<8;j++) {
    const k=(j+1)%8;
    const transverse=Math.abs(section[j][0]-section[k][0]) >= Math.abs(section[j][1]-section[k][1]) ? 0 : 1;
    const faceTone=pigment.clone().multiplyScalar(axis===1?1:[.84,.91,.98,1.045,1.015,1.045,.98,.91][j]);
    for(let i=1;i<rings.length;i++) {
      batch.face([rings[i-1][j],rings[i-1][k],rings[i][k],rings[i][j]],
        [uvAt(i-1,j,transverse),uvAt(i-1,k,transverse),uvAt(i,k,transverse),uvAt(i,j,transverse)],faceTone);
    }
  }
  const endUV=section.map(([a,b])=>[a/.64+offset,b/.64+offset]);
  batch.face(rings[0].slice().reverse(),endUV.slice().reverse(),pigment);
  batch.face(rings.at(-1),endUV,pigment);
}

function boxBeam(batch,axis,center,length,width,thickness,bevel,color,shift) {
  const a=center.slice(),b=center.slice();a[axis]-=length/2;b[axis]+=length/2;
  timber(batch,axis,[a,b],width,thickness,bevel,color,shift);
}

function postCap(stone,x,y,z,width) {
  // Low square hip cap, with a narrow warm-grey edge below the four slate slopes.
  boxBeam(stone,1,[x,y+.029,z],.058,width,width,.011,0x575566,0);
  const r=width/2;
  const corners=[[x-r,y+.057,z-r],[x+r,y+.057,z-r],[x+r,y+.057,z+r],[x-r,y+.057,z+r]];
  const peak=[x,y+.192,z];
  const tones=[0x726879,0x656273,0x777080,0x676474];
  for(let i=0;i<4;i++) {
    stone.face([corners[(i+1)%4],corners[i],peak],[[0,0],[1,0],[.5,1]],new THREE.Color(tones[i]));
  }
}

export function buildBridge(scene) {
  const wood=new Joinery(),stone=new Joinery(),random=randomSource(1881);
  const root=new THREE.Group();root.name='Vermilion cedar bridge';scene.add(root);
  const length=2*BRIDGE.halfLength, halfWidth=BRIDGE.halfWidth, railX=halfWidth-.075;
  const shade=0x734a43, rails=0xa75849;
  boxBeam(wood,2,[0,-.135,0],length+.10,halfWidth*2,.145,.014,shade,1.5);
  // Each slab has a broad face and a shallow bevel. The top stays exactly at the
  // collision surface even at the ends, where the rails sweep down to the bank.
  const boardCount=35;
  const widths=Array.from({length:boardCount},()=>.90+.20*random());
  const widthSum=widths.reduce((sum,w)=>sum+w,0);
  const palette=[0xb27c65,0xb6806a,0xb37c68,0xb9826d,0xb47e69,0xad7966];
  let z=-BRIDGE.halfLength;
  for(let i=0;i<boardCount;i++) {
    const width=widths[i]*length/widthSum;
    const center=[0,-.05,z+width/2];
    boxBeam(wood,0,center,halfWidth*2-.08,width-.012,.10,.007,palette[Math.floor(random()*palette.length)],random()*11);
    z+=width;
  }
  const crest=z=>.55+.63*Math.max(0,Math.cos(z/BRIDGE.halfLength*Math.PI/2))**1.72;
  for(const side of [-1,1]) {
    const x=side*railX;
    boxBeam(wood,2,[x,.020,0],length+.12,.19,.155,.019,0x9a5d4e,side*.47);
    for(const [level,width,height,tone] of [[1,.185,.157,rails],[.51,.133,.126,0xa15a4c]]) {
      const centers=[];
      for(let i=0;i<=40;i++) {
        const z=(i/40-.5)*(length+.08);
        centers.push([x,crest(z)*level,z]);
      }
      timber(wood,2,centers,width,height,.016,tone,side*.73+level);
    }
    const ends=BRIDGE.halfLength-.12;
    const posts=[-ends,-ends*.58,0,ends*.58,ends];
    for(let i=0;i<posts.length;i++) {
      const z=posts[i],capSeat=crest(z)+.177;
      boxBeam(wood,1,[x,(capSeat-.05)/2,z],capSeat+.05,.335,.33,.014,0xa35c50,random()*4);
      boxBeam(wood,1,[x,capSeat-.021,z],.051,.364,.36,.008,0x935348,random()*4);
      postCap(stone,x,capSeat,z,.426);
      if(i<posts.length-1) {
        const midZ=(z+posts[i+1])/2,h=crest(midZ)-.035;
        boxBeam(wood,1,[x,h/2,midZ],h,.109,.131,.006,0x965447,random()*4);
      }
    }
    // Sills, crossheads and piers are visible when looking along the river.
    boxBeam(wood,2,[side*2.45,-.315,0],length+.12,.255,.32,.015,shade,side*.61);
    for(const z of [-5.65,5.65]) {
      boxBeam(stone,1,[side*2.45,-1.41,z],2.12,.64,.84,.047,0x817f88,0);
      boxBeam(stone,1,[side*2.45,-.55,z],.19,.80,.99,.025,0x918891,0);
    }
  }
  for(const z of [-5.65,5.65]) boxBeam(wood,0,[0,-.42,z],halfWidth*2+.09,.32,.23,.018,shade,.49);
  const boards=cedarMaterial(0xffffff,.23);boards.vertexColors=true;
  wood.finish(root,'Cedar planks and lacquered railings',boards);
  stone.finish(root,'Slate post caps and granite piers',new THREE.MeshStandardMaterial({vertexColors:true,roughness:.91}));
  return root;
}

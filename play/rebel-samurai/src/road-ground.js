import * as THREE from '../vendor/three.module.min.js';
import { randomSource } from './art.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const brushwork = new URL('../assets/textures/road-brushwork.png', import.meta.url);
export const roadArena = {
  walkX: 3.1, walkZ: 4.8, halfWidth: 3.65, halfLength: 5.4,
  hasRails: false, surfaceHeight: roadHeight,
};

// Survey points for the pass. Slopes are dx/dz; both abutments lie on the
// same straight approach so the ruts run into the bridge deck at an angle.
const route = [
  [-110, 12, 0], [-36, 4.5, -.12], [-18, -3.3, -.15], [-8, -.7, .25],
  [-3, 0, 0], [4, .08, .06], [8, .64, .21], [13, 2.48, .35], [17.5, 3.65, .09],
  [20.5, 3.50, -.33], [24.76, -.19, -4/3], [27.84, -4.31, -4/3], [31.7, -7.15, -.03],
  [35, -6.10, .63], [39, -4, .2], [52, -3.5, .03], [110, 1, 0],
];
export function roadCenter(z) {
  const i = route.findIndex(point => point[0] >= z);
  if (i < 0) return route.at(-1)[1];
  if (!i) return route[0][1];
  const [z0, x0, d0] = route[i-1], [z1, x1, d1] = route[i];
  const span = z1-z0, t = (z-z0)/span, b = t*(1-t);
  return lerp(x0,x1,t*t*(3-2*t)) + span*b*((1-t)*d0-t*d1);
}

export function roadHalfWidth(z) {
  const broad = 4.69 - 3.70*smoothstep(z, 4.5, 24.76) - 2.55*smoothstep(-z, 8, 24);
  const slope = (roadCenter(z+.12)-roadCenter(z-.12))/.24;
  return broad*Math.hypot(1,slope);
}

function channel(x) {
  return 26.3 + 7*Math.tanh((x+2.25)*4/21);
}
export function streamDistance(x,z) {
  const cross = Math.tanh((x+2.25)*4/21);
  return (z-channel(x)) / Math.hypot(1, 4/3*(1-cross*cross));
}
function noise(x,z) {
  const ix=Math.floor(x), iz=Math.floor(z);
  const hash=(a,b)=>{
    let n=Math.imul(a,1597334677)^Math.imul(b,3812015801);
    n=Math.imul(n^(n>>>15),2246822519);
    return ((n^(n>>>13))>>>0)/4294967296;
  };
  const u=smoothstep(x-ix,0,1), v=smoothstep(z-iz,0,1);
  return lerp(lerp(hash(ix,iz),hash(ix+1,iz),u),lerp(hash(ix,iz+1),hash(ix+1,iz+1),u),v);
}

// The outside of the bend is a low alluvial meadow. The road itself remains
// on a raised shoulder as it approaches the first bridge abutment.
function floodMeadow(x,z,offset,width) {
  return smoothstep(z,6,12)*(1-smoothstep(z,24.7,29))
    *(1-smoothstep(Math.abs(x+3.7),4.4,9.0))*smoothstep(offset,width-.20,width+.65);
}
export function roadHeight(x,z) {
  if(Math.abs(x)<=3.6 && Math.abs(z)<=5.5)return 0;
  const offset=Math.abs(x-roadCenter(z)), width=roadHalfWidth(z);
  const meadow=smoothstep(offset,width-.12,width+3.2);
  const approach=clamp((z-5.5)/(24.76-5.5),0,1);
  const crest=1.17*approach*approach + .10*smoothstep(z,24.76,27.84) + .5*smoothstep(z,28,39);
  const swells=.09+.60*Math.sin(x*.21+z*.13)+.46*Math.sin(x*.12-z*.22)+.95*noise(x*.105,z*.095);
  let height=crest+meadow*swells;
  height=lerp(height,.015+.15*noise(x*.23,z*.32),floodMeadow(x,z,offset,width));
  const flatArena=smoothstep(Math.max(Math.abs(x)-3.6,Math.abs(z)-5.5),0,1.4);
  height*=flatArena;
  // Flat crown beneath the keep and an irregular green slope down to the river.
  const hill=Math.hypot((x+4)/12,(z-39)/10);
  height=lerp(height,3.25,(1-smoothstep(hill,.39,1.6))*smoothstep(z,27.84,33));
  const bank=Math.abs(streamDistance(x,z)) / lerp(.78,1,smoothstep(Math.abs(x+2.25),3,11));
  height=lerp(-.52,height,smoothstep(bank,.88,3.04));
  return height-10*smoothstep(Math.hypot(x,z),64,111);
}

const clay=new THREE.Color(0xbf755f), ochre=new THREE.Color(0xd08a70);
const worn=new THREE.Color(0xdca082), silt=new THREE.Color(0xa66959);
const sage=new THREE.Color(0x849260), straw=new THREE.Color(0xa4a86b), green=new THREE.Color(0x586f4b);
const shore=new THREE.Color(0xa29a76);
const foregroundStones=[[4.26,.72,.82], [4.18,2.26,.43], [-3.98,.48,.84],[-4.18,3.45,.64]];
function pigment(x,z,color,grass) {
  const lateral=x-roadCenter(z), width=roadHalfWidth(z);
  const wash=noise(x*.46+10,z*.31), dapple=noise(x*.18,z*.17);
  const detail=noise(x*1.72,z*1.29);
  const rim=Math.abs(lateral)-width+(noise(x*1.4,z*2.4)-.5)*.45+.17*Math.sin(z*1.32);
  color.copy(clay).lerp(ochre,clamp(.13+wash*.54+dapple*.24,0,1));
  const rut=Math.abs(Math.abs(lateral/width + .028*Math.sin(z*.47)+.025*Math.sin(z*.19))-.37);
  color.lerp(worn,(1-smoothstep(rut,.035,.23))*(.19+.48*dapple))
    .lerp(silt,(1-smoothstep(Math.abs(rut-.095),0,.033))*(.23+.10*wash))
    .lerp(silt,.21*smoothstep(rim,-.60,-.25));
  grass.copy(sage).lerp(straw,clamp(.10+.85*dapple+.18*(wash-.5),0,1));
  grass.lerp(green,.35*smoothstep(detail+dapple*.4,.65,1.2));
  let grassMix=smoothstep(rim,-.11,.23);
  if(Math.abs(z)<5 && Math.abs(x)>3){
    for(const [gx,gz,radius] of foregroundStones){
      const distance=Math.hypot((x-gx)/1.07,(z-gz)/1.25);
      grassMix=Math.max(grassMix,.92*(1-smoothstep(distance,radius*.68,radius*1.48)));
    }
  }
  color.lerp(grass,grassMix);
  color.lerp(shore,.75*(1-smoothstep(Math.abs(streamDistance(x,z)),1.4,2.8)));
  return color.multiplyScalar(.95+.09*detail);
}

function surfaceMesh(scene) {
  const positions=[],uv=[],colors=[],indices=[], color=new THREE.Color(), grass=new THREE.Color();
  const margins=[.16,.36,.66,1,1.5,2.1,2.85,3.8,5,6.4,8,10,12.5,15.5,19,23,28,34,41,50,61,75,93,115];
  const sections=40, cols=sections+1+2*margins.length;
  let row=0;
  for(let z=-108;z<111;z+=z < -32 || z > 64 ? 1.8 : z < -13 || z > 37 ? .63 : .29){
    const center=roadCenter(z), width=roadHalfWidth(z);
    for(let col=0;col<cols;col++){
      const j=col-margins.length;
      const offset=j<0?-width-margins[-j-1]:j>sections?width+margins[j-sections-1]:width*(2*j/sections-1);
      const x=center+offset;
      positions.push(x,roadHeight(x,z),z);
      // Rotate the brush sheet slightly relative to the road and break its
      // repetition with broad, continuous changes of direction.
      uv.push(x*.185+z*.042+.065*Math.sin(z*.16),z*.173-x*.05+.059*Math.sin(x*.24));
      pigment(x,z,color,grass); colors.push(color.r,color.g,color.b);
      if(row && col){
        const a=row*cols+col, b=a-cols;
        indices.push(b-1,a-1,b, b,a-1,a);
      }
    }
    row++;
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();
  const material=new THREE.MeshLambertMaterial({vertexColors:true});
  if(typeof document!=='undefined'){
    new THREE.TextureLoader().load(brushwork.href,map=>{
      map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
      map.wrapS=map.wrapT=THREE.RepeatWrapping;
      material.map=map;material.needsUpdate=true;
    });
  }
  const mesh=new THREE.Mesh(g,material);mesh.name='Ochre road and painted summer meadow';
  mesh.receiveShadow=true;scene.add(mesh);
}

function fracturedStone(seed) {
  const rand=randomSource(seed), sides=7, vertices=[],colors=[];
  const angles=Array.from({length:sides},(_,i)=>2*Math.PI*(i+rand()*.2)/sides);
  const ring=(r,y,twist,shift)=>angles.map(a=>{
    const w=r*(.79+.24*rand());
    return new THREE.Vector3(Math.cos(a+twist)*w+shift,y+rand()*.19,Math.sin(a+twist)*w*.82);
  });
  const foot=ring(.75,-.35,.16,0), belly=ring(1,.17,0,0), top=ring(.65,.74,.13,.09);
  const crown=new THREE.Vector3(.15,.96,-.12);
  function face(a,b,c,tone){
    for(const p of [a,b,c]){vertices.push(p.x,p.y,p.z);colors.push(tone,tone*.986,tone);}
  }
  for(let i=0;i<sides;i++){
    const j=(i+1)%sides, t=.82+.14*rand();
    face(foot[i],belly[j],foot[j],t*.82);face(foot[i],belly[i],belly[j],t*.92);
    face(belly[i],top[j],belly[j],t);face(belly[i],top[i],top[j],t*.995);
    face(top[i],crown,top[j],.92+.08*rand());
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();return g;
}

function stoneFields(scene,random) {
  const colors=[0x99929a,0xab9996,0x8a8a99,0xb5aba0,0xb6a89d,0xa89991].map(c=>new THREE.Color(c));
  const groups=[[],[],[]], dummy=new THREE.Object3D();
  function stone(x,z,size,flat,roadChip=false){
    dummy.position.set(x,roadHeight(x,z)+(roadChip?.008:0),z);
    dummy.rotation.set((random()-.5)*.24,random()*Math.PI*2,(random()-.5)*.2);
    dummy.scale.set(size*(.86+.40*random()),size*flat,size*(.72+.56*random()));dummy.updateMatrix();
    const tint=colors[Math.floor(random()*colors.length)].clone();
    if(roadChip)tint.lerp(worn,.45);
    groups[Math.floor(random()*3)].push([dummy.matrix.clone(),tint]);
  }
  // Outcrops consist of a broad fractured stone, chips from its foot, and open turf between groups.
  for(let i=0;i<215;i++){
    const z=-30+random()*84, side=random()<.5?-1:1;
    const distance=i<95?.32+random()*2.4:1.7+random()*18;
    const x=roadCenter(z)+side*(roadHalfWidth(z)+distance);
    const openness=floodMeadow(x,z,Math.abs(x-roadCenter(z)),roadHalfWidth(z));
    const r=(.18+Math.pow(random(),2)*.93)*(1-.78*openness);
    if(Math.hypot(x+4,z-39)<3.5)continue;
    stone(x,z,r,.51+random()*.32);
    const chips=2+Math.floor(random()*5);
    for(let j=0;j<chips;j++){
      const a=random()*Math.PI*2, spread=r*(.64+1.24*random());
      stone(x+Math.cos(a)*spread,z+Math.sin(a)*spread,r*(.1+random()*.37),.48);
    }
  }
  for(let i=0;i<780;i++){
    const z=-22+random()*57, side=random()<.5?-1:1;
    const nearRim=i%5!==0;
    const x=roadCenter(z)+side*roadHalfWidth(z)*(nearRim?.86+random()*.27:random()*.83);
    if(Math.abs(streamDistance(x,z))<2)continue;
    stone(x,z,.014+random()*(nearRim?.076:.043),.23+random()*.23,true);
  }
  for(const [x,z,r] of foregroundStones){
    stone(x,z,r,.65);
    stone(x+Math.sign(x)*r*.57,z-r*.64,r*.49,.48);
    stone(x-Math.sign(x)*r*.33,z+r*.76,r*.30,.50);
  }
  const mat=new THREE.MeshLambertMaterial({vertexColors:true});
  groups.forEach((items,i)=>{
    const mesh=new THREE.InstancedMesh(fracturedStone(70+i*11),mat,items.length);
    items.forEach(([matrix,tint],j)=>{mesh.setMatrixAt(j,matrix);mesh.setColorAt(j,tint);});
    mesh.name='Split granite and worn gravel';mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);
  });
}

function tuftGeometry() {
  const random=randomSource(743), positions=[], colors=[];
  const tones=[new THREE.Color(0x74884b),new THREE.Color(0xc2c780),new THREE.Color(0x9cac61)];
  function triangle(a,b,c,shade){
    for(const [point,brightness] of [[a,.74],[b,.9],[c,1]]){
      positions.push(...point); colors.push(shade.r*brightness,shade.g*brightness,shade.b*brightness);
    }
  }
  for(let i=0;i<9;i++){
    const a=i*2.40+random()*.32, dx=Math.cos(a),dz=Math.sin(a);
    const h=.16+.34*random(), bend=.10+.27*random(), w=.028+.031*random(), s=.10*random();
    const foot1=[dx*s-dz*w,0,dz*s+dx*w],foot2=[dx*s+dz*w,0,dz*s-dx*w];
    const middle=[dx*(s+bend*.38),h*.59,dz*(s+bend*.38)];
    const tip=[dx*(s+bend),h,dz*(s+bend)];
    triangle(foot1,middle,foot2,tones[i%3]);triangle(foot2,middle,tip,tones[(i+1)%3]);triangle(foot1,tip,middle,tones[i%3]);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();return g;
}
function grasses(scene,random) {
  const clumps=[],dummy=new THREE.Object3D();
  for(let i=0;i<700;i++){
    const side=random()<.5?-1:1,z=-21+random()*63;
    const x=roadCenter(z)+side*(roadHalfWidth(z)+.14+Math.pow(random(),1.7)*(i%3?3:16));
    if(Math.hypot(x+4,z-39)<3.65)continue;
    const blades=2+Math.floor(random()*5);
    for(let j=0;j<blades;j++){
      const xx=x+(random()-.5)*1.4,zz=z+(random()-.5)*1.15;
      if(Math.abs(xx-roadCenter(zz))<roadHalfWidth(zz)-.08 || Math.abs(streamDistance(xx,zz))<1.95)continue;
      const s=.19+.66*random();
      dummy.scale.set(s,s*(.65+.55*random()),s);dummy.position.set(xx,roadHeight(xx,zz)-.018,zz);
      dummy.rotation.set(0,6.28*random(),0);dummy.updateMatrix();clumps.push(dummy.matrix.clone());
    }
  }
  for(const [x,z,r] of foregroundStones){
    for(let i=0;i<15;i++){
      const a=random()*Math.PI*2, extent=r*(.78+.40*random());
      const xx=x+Math.cos(a)*extent, zz=z+Math.sin(a)*extent;
      const s=.39+.33*random();
      dummy.position.set(xx,roadHeight(xx,zz)-.018,zz);dummy.rotation.y=a;
      dummy.scale.set(s,s*.84,s);dummy.updateMatrix();clumps.push(dummy.matrix.clone());
    }
  }
  const mat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  const mesh=new THREE.InstancedMesh(tuftGeometry(),mat,clumps.length);
  clumps.forEach((m,i)=>mesh.setMatrixAt(i,m));
  mesh.name='Grass tussocks along the verge';mesh.receiveShadow=true;scene.add(mesh);
}

function stream(scene,random) {
  const p=[],colors=[],indices=[],waterY=.10, columns=12;
  const deep=new THREE.Color(0x4c9aac), shallow=new THREE.Color(0x80c2bb), c=new THREE.Color();
  for(let i=0;i<=136;i++){
    const x=-71+i*1.05, z0=channel(x);
    for(let j=0;j<=columns;j++){
      const z=z0+(j/columns-.5)*11, n=i*(columns+1)+j;
      const distance=Math.abs(streamDistance(x,z));
      p.push(x,waterY,z);
      c.copy(deep).lerp(shallow,clamp(.18+.22*noise(x*.22,z*.4)+distance*.22,0,1));colors.push(c.r,c.g,c.b);
      if(i&&j)indices.push(n-columns-2,n-columns-1,n, n-columns-2,n,n-1);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(indices);g.computeVertexNormals();
  const water=new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true}));water.name='Shallow blue stream';scene.add(water);
  const glints=[], currents=[], phases=[];
  for(let i=0;i<400;i++){
    const x=(random()-.5)*90,z=channel(x)+(random()-.5)*3.6;
    if(roadHeight(x,z)>.05)continue;
    const y=waterY+.009, length=.09+random()*.29;
    const dz=channel(x+length)-channel(x);
    const width=.014+random()*.023, phase=random()*Math.PI*2;
    const nx=-dz/Math.hypot(length,dz),nz=length/Math.hypot(length,dz);
    glints.push(x-length,y,z-dz,x+nx*width,y,z+nz*width,x+length,y,z+dz);
    for(let j=0;j<3;j++){currents.push(length,dz);phases.push(phase);}
  }
  const ripples=new THREE.BufferGeometry();
  ripples.setAttribute('position',new THREE.Float32BufferAttribute(glints,3));
  ripples.setAttribute('current',new THREE.Float32BufferAttribute(currents,2));
  ripples.setAttribute('phase',new THREE.Float32BufferAttribute(phases,1));
  const clock={value:0};
  const material=new THREE.MeshBasicMaterial({color:0xc2e1db,side:THREE.DoubleSide,transparent:true,depthWrite:false});
  material.onBeforeCompile=shader=>{
    shader.uniforms.uStreamTime=clock;
    shader.vertexShader='attribute vec2 current;attribute float phase;uniform float uStreamTime;varying float vSheen;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      float t=uStreamTime*.36+phase;transformed.xz+=current*.65*sin(t);vSheen=.17+.53*pow(.5+.5*cos(t),2.);`);
    shader.fragmentShader='varying float vSheen;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n diffuseColor.a*=vSheen;');
  };
  const sheen=new THREE.Mesh(ripples,material);
  sheen.name='Painted river highlights';scene.add(sheen);
  return {update(dt,time){clock.value=time;}};
}

export function buildRoadGround(scene) {
  const random=randomSource(384723);
  surfaceMesh(scene);stoneFields(scene,random);grasses(scene,random);
  return stream(scene,random);
}

import * as THREE from '../vendor/three.module.min.js';
import { randomSource } from './art.js';
import { cherryPaint } from './blossom-paint.js';
import { BRIDGE, surfaceHeight } from './bridge-space.js';

const tau=2*Math.PI, lerp=THREE.MathUtils.lerp;
const vec=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const timber=new THREE.MeshLambertMaterial({vertexColors:true});
const crown=new THREE.MeshLambertMaterial({
  vertexColors:true,alphaTest:.34,alphaToCoverage:true,emissive:0x683542,emissiveIntensity:.09,
});
if(typeof document!=='undefined')crown.map=cherryPaint();

class TreeSurface {
  constructor(){this.positions=[];this.normals=[];this.colors=[];this.uv=[];this.indices=[];}
  vertex(p,n,color,u,v){
    this.positions.push(p.x,p.y,p.z);this.normals.push(n.x,n.y,n.z);this.colors.push(color.r,color.g,color.b);
    if(u!==undefined)this.uv.push(u,v);
  }
  geometry(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(this.normals,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    if(this.uv.length)g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    g.setIndex(this.indices);g.computeBoundingSphere();return g;
  }
}

function addLimb(surface,points,radii,sides,steps,rnd,marked) {
  const curve=new THREE.CatmullRomCurve3(points);
  const count=(points.length-1)*steps, frames=curve.computeFrenetFrames(count,false);
  const first=surface.positions.length/3,phase=rnd()*tau;
  const ribs=Array.from({length:sides},()=>.91+rnd()*.16);
  const grain=ribs.map(()=>new THREE.Color(0x825740).lerp(new THREE.Color(0xa66e52),rnd()*.65));
  for(let i=0;i<=count;i++){
    const t=i/count, p=curve.getPointAt(t);
    const station=curve.getUtoTmapping(t)*(radii.length-1),j=Math.min(radii.length-2,Math.floor(station));
    const radius=lerp(radii[j],radii[j+1],station-j);
    for(let k=0;k<sides;k++){
      const a=k/sides*tau+.12*t+phase, r=radius*ribs[k]*(1+.045*Math.cos(3*a+3*t));
      const n=frames.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i],Math.sin(a)).normalize();
      const base=p.clone().addScaledVector(n,r);
      const shade=grain[k].clone().multiplyScalar(.9+.11*Math.sin(5*t+k)+.09*t);
      surface.vertex(base,n,shade);
      const q=first+i*sides+k, u=first+i*sides+(k+1)%sides;
      if(i<count)surface.indices.push(q,u,q+sides,u,u+sides,q+sides);
    }
  }
  const barkMarkStart=surface.indices.length;
  if (marked) {
    // The old trunk carries a few broken bands of lenticels around its curves.
    for(let i=0;i<count-1;i++)for(let k=0;k<sides;k++){
      if(rnd()>.26)continue;
      const q=first+i*sides+k,u=first+i*sides+(k+1)%sides;
      const p=index=>vec().fromArray(surface.positions,index*3);
      const n=vec().fromArray(surface.normals,q*3).lerp(vec().fromArray(surface.normals,u*3),.5).normalize();
      const t=.23+rnd()*.52, lift=.002;
      const a=p(q).lerp(p(q+sides),t),b=p(u).lerp(p(u+sides),t+.035);
      const c=a.clone().lerp(p(q+sides),.045+rnd()*.025);
      const at=surface.positions.length/3, color=new THREE.Color(rnd()<.42?0x795340:0xad7e64);
      surface.vertex(a.clone().lerp(b,.08).addScaledVector(n,lift),n,color);
      surface.vertex(a.clone().lerp(b,.42+rnd()*.40).addScaledVector(n,lift),n,color);
      surface.vertex(c.clone().lerp(b,.24).addScaledVector(n,lift),n,color);
      surface.indices.push(at,at+1,at+2);
    }
  }
  return barkMarkStart;
}

function floweringSpray(surface, center, radius, angle, length, rise, breadth, tilt, shade, rnd) {
  const tile=Math.floor(rnd()*4), flip=rnd()<.5;
  const dx=Math.cos(angle), dz=Math.sin(angle), bank=Math.sin(tilt);
  const normal=vec(), pos=vec(), color=new THREE.Color();
  const tipLift=radius*(.06+rnd()*.11), first=surface.positions.length/3;
  for(let j=0;j<3;j++){
    const t=j/2;
    for(let k=0;k<3;k++){
      const s=k-1, f=(t-.29)*length;
      const offset=s*breadth*.5, across=offset*Math.cos(tilt);
      pos.set(center.x+dx*f-dz*across,center.y+rise*t+bank*offset
        +tipLift*(1-s*s)*Math.sin(Math.PI*t),center.z+dz*f+dx*across);
      normal.set(dx*(.35+.38*t)-dz*s*.29,.84+.2*t,dz*(.35+.38*t)+dx*s*.29).normalize();
      color.setRGB(1,.97,.985).multiplyScalar(shade*(.86+.14*t));
      const u=flip?1-k/2:k/2;
      surface.vertex(pos,normal,color,((tile%2)+u)*.5,(1-Math.floor(tile/2)+t)*.5);
      if(j && k){
        const q=first+j*3+k;
        // Both sides use the normal of the flower cluster, including its underside.
        surface.indices.push(q-4,q-1,q-3,q-3,q-1,q, q-3,q-1,q-4,q,q-1,q-3);
      }
    }
  }
}

// A curved outer spray runs from the shaded, drooping edge to the illuminated
// crest. Viewed from the deck, the face of the blossoms stays in silhouette.
function outerSpray(surface,center,r,angle,shade,rnd){
  const tile=Math.floor(rnd()*4), flip=rnd()<.5, first=surface.positions.length/3;
  const angleWidth=.90+rnd()*.19, broad=r*(.87+rnd()*.25);
  const depth=r*(.70+rnd()*.21), height=r*(.92+rnd()*.30), twist=(rnd()-.5)*.20;
  const droop=.07+rnd()*.18,lean=(rnd()-.5)*.23;
  const normal=vec(), pos=vec(), color=new THREE.Color();
  for(let j=0;j<4;j++)for(let k=0;k<3;k++){
    const t=j/3,s=k-1,a=angle+s*angleWidth+twist*(t-.5);
    const bulge=.39+.67*Math.sin(Math.PI*(.04+t*.95));
    const dx=Math.cos(a),dz=Math.sin(a),roof=1-s*s*.23;
    pos.set(center.x+dx*bulge*broad, center.y+height*((t-.38)*roof-.08*s*s
      +s*lean-(1-t)**2*(1-s*s*.7)*droop),
      center.z+dz*bulge*depth);
    normal.set(dx*(1-.50*t),.53+1.1*t,dz*(1-.50*t)).normalize();
    color.setRGB(1,.967,.985).multiplyScalar(shade*(.88+.16*t));
    surface.vertex(pos,normal,color,((tile%2)+(flip?1-k/2:k/2))*.5,(1-Math.floor(tile/2)+t)*.5);
    if(j&&k){const q=first+j*3+k;surface.indices.push(q-4,q-1,q-3,q-3,q-1,q,q-3,q-1,q-4,q,q-1,q-3);}
  }
}

function flowerBank(surface,center,r,direction,hero,rnd){
  const count=hero?6:5,phase=direction+rnd()*.6;
  const tint=.82+rnd()*.20;
  for(let i=0;i<count;i++) {
    const a=phase+tau*(i+(rnd()-.5)*.22)/count;
    outerSpray(surface,center,r,a,tint*(.91+rnd()*.12),rnd);
  }
  for(let i=0;i<(hero?3:2);i++){
    const a=phase+tau*(i/3+.11);
    floweringSpray(surface,center,r,a,r*(.63+rnd()*.19),r*(.51+rnd()*.31),
      r*(1.12+rnd()*.23),(.72-rnd()*1.44),tint*1.09,rnd);
  }
}

function sculptRootFlare(surface,sides,seamRing,markStart,group,heightAt) {
  const {position,scale,rotation}=group, cos=Math.cos(rotation.y),sin=Math.sin(rotation.y);
  function localSoil(x,z){
    const worldX=position.x+cos*x*scale.x+sin*z*scale.z;
    const worldZ=position.z-sin*x*scale.x+cos*z*scale.z;
    return (heightAt(worldX,worldZ)-position.y)/scale.y;
  }
  const seam=seamRing*sides,top=[],center=vec(),wood=surface.positions;
  for(let i=0;i<sides;i++){
    const index=seam+i;
    const point=vec().fromArray(wood,index*3);center.add(point);
    top.push({point,normal:vec().fromArray(surface.normals,index*3),
      color:new THREE.Color().fromArray(surface.colors,index*3)});
  }
  center.divideScalar(sides);
  // Continue the upper bark from its actual perimeter; remove the old base
  // faces and any little painted bark marks that were sitting on them.
  const old=surface.indices;
  surface.indices=old.slice(seam*6,markStart);
  const markFloor=Math.max(...top.map(column=>column.point.y))+.02;
  for(let i=markStart;i<old.length;i+=3){
    if(wood[old[i]*3+1]>markFloor && wood[old[i+1]*3+1]>markFloor && wood[old[i+2]*3+1]>markFloor){
      surface.indices.push(old[i],old[i+1],old[i+2]);
    }
  }
  const splits=5,around=sides*splits,rows=[.12,.26,.42,.59,.74,.88,1];
  const first=wood.length/3,firstFace=surface.indices.length;
  // Different widths and reaches give the old trunk broad, irregular folds
  // instead of identical spokes. All folds belong to this one bark surface.
  const folds=[[-2.57,.47,.49],[-1.36,.38,.40],[-.51,.51,.57],
    [.60,.42,.39],[1.54,.48,.55],[2.77,.35,.36]];
  for(const [row,t] of rows.entries())for(let i=0;i<around;i++){
    const k=Math.floor(i/splits),h=i%splits/splits,a=top[k],b=top[(k+1)%sides];
    const point=a.point.clone().lerp(b.point,h),nx=point.x-center.x,nz=point.z-center.z;
    const radius=Math.hypot(nx,nz),bearing=Math.atan2(nz,nx);
    let ridge=0;
    for(const [angle,width,reach] of folds){
      const delta=bearing-angle-.13*(1-t);
      const distance=Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)));
      ridge=Math.max(ridge,reach*(1-THREE.MathUtils.smoothstep(distance,0,width)));
    }
    const spread=(.20+.77*ridge)*t**1.63, dx=nx/radius,dz=nz/radius;
    const x=lerp(center.x,.012,t)+dx*(radius+spread),z=lerp(center.z,0,t)+dz*(radius+spread);
    const soil=localSoil(x,z);
    const downhill=THREE.MathUtils.smoothstep(-soil,.10,.63);
    const y=lerp(point.y,soil-.21-.045*downhill,t)+ridge*(.20-.08*downhill)*Math.sin(Math.PI*t);
    const n=a.normal.clone().lerp(b.normal,h).normalize();
    const color=a.color.clone().lerp(b.color,h).multiplyScalar(1-.067*t);
    surface.vertex(vec(x,y,z),n,color);
    const lower=first+row*around+i,next=first+row*around+(i+1)%around;
    if(row===0){
      surface.indices.push(lower,next,seam+k);
      if(i%splits===splits-1)surface.indices.push(next,seam+(k+1)%sides,seam+k);
    }else{
      surface.indices.push(lower,next,lower-around,next,next-around,lower-around);
    }
  }
  const sum=Array.from({length:around*rows.length},()=>vec());
  const a=vec(),b=vec(),c=vec(),face=vec();
  for(let i=firstFace;i<surface.indices.length;i+=3){
    const ia=surface.indices[i],ib=surface.indices[i+1],ic=surface.indices[i+2];
    a.fromArray(wood,ia*3);b.fromArray(wood,ib*3);c.fromArray(wood,ic*3);
    face.crossVectors(b.sub(a),c.sub(a));
    for(const j of [ia,ib,ic])if(j>=first)sum[j-first].add(face);
  }
  for(const [i,n] of sum.entries()){
    const t=rows[Math.floor(i/around)],offset=(first+i)*3;
    a.fromArray(surface.normals,offset).lerp(n.normalize(),THREE.MathUtils.smoothstep(t,0,.42)).normalize();
    a.toArray(surface.normals,offset);
  }
}

export function createCherryTree(scene,x,z,scale,seed,groundHeight,soilHeight=groundHeight,shadowDistance=13) {
  const hero=seed===14;
  let rnd=randomSource(seed);
  const y=groundHeight(x,z), heightScale=scale*(hero?.86:.80+rnd()*.13);
  const group=new THREE.Group();group.name='Flowering cherry';group.position.set(x,y,z);
  group.scale.set(scale,heightScale,scale);group.rotation.y=hero?0:rnd()*tau;scene.add(group);
  const wood=new TreeSurface(), petals=new TreeSurface(), tips=[];
  const p=(...a)=>vec(...a), turn=group.rotation.y;
  function limb(coords,radii,sides=hero?9:6,steps=hero?3:1,marked=false){
    return addLimb(wood,coords.map(a=>p(...a)),radii,sides,steps,rnd,marked);
  }
  const markStart=limb([[0,-.12,0],[.07,.43,-.015],[-.12,1.04,.04],[-.37,1.64,.075],[-.54,2.12,.13],
    [-.91,2.64,.08],[-1.09,3.12,.01],[-.91,3.63,.18],[-1.13,4.0,.2]],
    [.53,.38,.32,.285,.235,.187,.132,.079,.018],hero?13:8,hero?3:2,hero);
  const shadow=hero || Math.hypot(x,z)<shadowDistance;
  if(shadow)sculptRootFlare(wood,hero?13:8,hero?4:3,markStart,group,soilHeight);
  // The canopy has its own fixed stream so changes to the roots leave the
  // hand-composed branch silhouettes and all petal release points intact.
  if(hero)rnd=randomSource(0xb933066a);
  // The longest low fork opens towards the bridge. At the other side a
  // counterweight grows upward; the space between them stays open to the sky.
  const boughs=[
    [[-.31,1.46,.07],[-.97,2.00,.05],[-1.60,2.23,.04],[-2.22,2.42,.09],[-2.67,2.78,.14]],
    [[-.24,1.48,.04],[.04,1.99,-.06],[.57,2.39,-.09],[.90,2.96,-.14],[1.27,3.32,-.22]],
    [[-.73,2.40,.08],[-1.02,2.64,-.33],[-1.34,2.96,-.67],[-1.70,3.20,-1.10],[-1.82,3.59,-1.38]],
    [[-.48,1.99,.11],[-.51,2.45,.52],[-.30,2.90,.93],[-.39,3.18,1.45],[-.26,3.47,1.80]],
    [[-.95,2.76,.05],[-1.30,3.03,.25],[-1.73,3.26,.46],[-2.02,3.63,.56],[-2.34,3.78,.66]],
    [[-.93,3.42,.10],[-.75,3.52,-.06],[-.42,3.79,-.42],[-.16,3.96,-.68],[-.03,4.30,-.79]],
    [[.44,2.31,-.10],[.66,2.48,-.38],[.97,2.77,-.68],[1.23,2.99,-.94],[1.34,3.25,-1.17]],
  ];
  if(hero) {
    boughs.push([[.01,1.22,0],[.19,1.66,-.10],[.51,1.99,-.04],[.69,2.29,.14],[.94,2.47,.30]]);
    boughs.push([[-.48,1.97,.10],[-.72,2.16,.36],[-.93,2.35,.55],[-1.11,2.55,.76],[-1.35,2.74,.96]]);
  }
  function bank(at,r,angle){
    flowerBank(petals,at,r,angle,hero,rnd);
    tips.push(vec(x+(at.x*Math.cos(turn)+at.z*Math.sin(turn))*scale,
      y+at.y*heightScale,z+(-at.x*Math.sin(turn)+at.z*Math.cos(turn))*scale));
  }
  for(const [i,bough] of boughs.entries()) {
    const major=i<2;
    const start=bough[0],foot=[start[0]+.026,start[1]-.14,start[2]];
    limb([foot,...bough],major?[.12,.226,.201,.151,.093,.024]:[.076,.135,.117,.083,.045,.014],hero?10:6,hero?3:1,major&&hero);
    const tip=p(...bough[4]), base=p(...bough[2]), a=Math.atan2(tip.z-base.z,tip.x-base.x);
    const r=.72+rnd()*.27;
    bank(tip,r*(hero&&i===0?1.00:1.18),a);
    for(const side of [-1,1]) {
      const origin=base.clone().lerp(tip,.27+.22*rnd()),forkAngle=a+side*(.70+rnd()*.68);
      const lateral=(.60+rnd()*.30)*r;
      const end=origin.clone().add(vec(Math.cos(forkAngle)*lateral,.24+rnd()*.28,Math.sin(forkAngle)*lateral));
      const mid=origin.clone().lerp(end,.60);mid.y-=.085;
      addLimb(wood,[origin,mid,end],[.059,.033,.008],hero?6:4,hero?2:1,rnd,false);
      bank(end,r*(.79+rnd()*.20),forkAngle);
    }
    if(hero && (i===0 || i===4 || i===8)){
      const fork=base.clone().lerp(tip,.83);
      const angle=a+(i===4?-.51:.46);
      const end=fork.clone().add(vec(Math.cos(angle)*.53,-.26,Math.sin(angle)*.53));
      const mid=fork.clone().lerp(end,.60);mid.y+=.09;
      addLimb(wood,[fork,mid,end],[.042,.020,.006],5,2,rnd,false);
      bank(end,.45*r,angle);
    }
  }
  bank(p(-1.13,4.0,.2),1.02,2.3);
  bank(p(-.94,3.88,.51),.88,.3);
  const branches=new THREE.Mesh(wood.geometry(),timber);branches.name='Sweeping cherry boughs';
  branches.castShadow=branches.receiveShadow=shadow;group.add(branches);
  const flowers=new THREE.Mesh(petals.geometry(),crown);flowers.name='Layered cherry blossom sprays';
  flowers.castShadow=shadow;flowers.receiveShadow=false;group.add(flowers);
  return {x,y,z,scale,heightScale,clusters:tips,groundHeight,group};
}

// Distant trees share two draws once planted. The hero keeps its own bounds
// and shadow silhouette for the close-up and the moving camera.
function batchDistantOrchard(scene,trees) {
  const distant=trees.filter(tree=>tree.group&&!tree.group.children[0].castShadow);
  if(distant.length<2)return;
  for (let part=0;part<2;part++){
    const joined=new TreeSurface(), n=vec(), p=vec(), c=new THREE.Color(), normalMatrix=new THREE.Matrix3();
    for(const tree of distant){
      const mesh=tree.group.children[part],g=mesh.geometry,{position,normal,color,uv}=g.attributes;
      mesh.updateWorldMatrix(true,false);normalMatrix.getNormalMatrix(mesh.matrixWorld);
      const base=joined.positions.length/3;
      for(let i=0;i<position.count;i++)joined.vertex(
        p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld),
        n.fromBufferAttribute(normal,i).applyNormalMatrix(normalMatrix),
        c.fromBufferAttribute(color,i),uv?.getX(i),uv?.getY(i));
      for(const index of g.index.array)joined.indices.push(base+index);
      g.dispose();
    }
    const mesh=new THREE.Mesh(joined.geometry(),part===0?timber:crown);
    mesh.name=part===0?'Distant cherry boughs':'Distant flowering orchard';scene.add(mesh);
  }
  for(const tree of distant)tree.group.removeFromParent();
}

function singlePetal() {
  const edges=[[0,-.53],[-.18,-.31],[-.31,-.02],[-.29,.23],[-.18,.43],[-.06,.48],
    [.015,.37],[.13,.46],[.23,.37],[.29,.22],[.27,.01],[.16,-.23]];
  const g=new TreeSurface(), light=new THREE.Color(0xffbdcf),dark=new THREE.Color(0xdd91ac);
  g.vertex(vec(-.015,-.03,.035),vec(0,0,1),light.clone().lerp(dark,.26));
  for(let i=0;i<edges.length;i++){
    const [x,y]=edges[i], fold=.045+.13*x+.065*(y+.5)**2;
    g.vertex(vec(x,y,fold),vec(-.17,.12,1).normalize(),dark.clone().lerp(light,.38+.50*(y+.53)+x*.35));
    g.indices.push(0,(i+1)%edges.length+1,i+1);
  }
  return g.geometry();
}

export function driftingPetals(scene,trees,layout=null) {
  batchDistantOrchard(scene,trees);
  const random=randomSource(813),count=layout?.airborne??39,geo=singlePetal(),dummy=new THREE.Object3D();
  const resident=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,
    emissive:0xf29fb5,emissiveIntensity:.13});
  const drift=resident.clone();drift.transparent=true;drift.depthWrite=false;drift.forceSinglePass=true;
  drift.onBeforeCompile=s=>{
    s.vertexShader='attribute float petalFade; varying float vPetalFade;\n'+s.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvPetalFade=petalFade;');
    s.fragmentShader='varying float vPetalFade;\n'+s.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a *= vPetalFade;');
  };
  const fade=new THREE.InstancedBufferAttribute(new Float32Array(count),1).setUsage(THREE.DynamicDrawUsage);
  const airborne=new THREE.InstancedMesh(geo,drift,count);
  geo.setAttribute('petalFade',fade);airborne.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  airborne.frustumCulled=false;airborne.name='Drifting and settling cherry petals';scene.add(airborne);
  const resting=new THREE.InstancedMesh(singlePetal(),resident,layout?.resting??32);
  for(let i=0;i<resting.count;i++){
    const [x,z]=layout?layout.restPoint(random):[(random()-.5)*(BRIDGE.halfWidth*2-.28),(random()-.5)*(BRIDGE.halfLength*2-.18)];
    dummy.position.set(x,layout?layout.floorAt(x,z)+.012:.010,z);dummy.rotation.set(-Math.PI/2+.05*random(),0,random()*tau);
    dummy.scale.setScalar(.082+random()*.083);dummy.updateMatrix();resting.setMatrixAt(i,dummy.matrix);
  }
  resting.receiveShadow=true;resting.name=layout?'Blossoms on courtyard flagstones':'Blossoms on the timber';scene.add(resting);
  const source=trees[0];
  const floorAt=layout?.floorAt??((x,z)=>{
    if(Math.abs(x)<=BRIDGE.halfWidth&&Math.abs(z)<=BRIDGE.halfLength)return surfaceHeight(x,z);
    return Math.max(BRIDGE.waterY,source.groundHeight(x,z));
  });
  const nearby=trees.filter(t=>Math.hypot(t.x,t.z)<16);
  const particles=Array.from({length:count},()=>({p:vec()}));
  function release(s) {
    const tree=random()<(layout ? .12 : .78) || !nearby.length?source:nearby[Math.floor(random()*nearby.length)];
    const tip=tree.clusters[Math.floor(random()*tree.clusters.length)];
    s.p.set(tip.x+(random()-.5)*.54,tip.y+random()*.34,tip.z+(random()-.5)*.58);
    s.age=0;s.rest=0;s.phase=random()*tau;s.spin=(random()-.5)*1.9;s.size=.060+random()*.075;
    s.speed=.27+random()*.19;s.yaw=random()*tau;s.stay=2.8+random()*5.4;
    // A breeze through the opening carries the nearer sprays across the rail.
    const targetX=layout?(random()-.5)*layout.width:lerp(-BRIDGE.halfWidth-1.6,BRIDGE.halfWidth-.35,random());
    s.wind=THREE.MathUtils.clamp((targetX-s.p.x)*s.speed/Math.max(1,s.p.y),-.95,layout ? .95 : .60);
    s.wake=layout?THREE.MathUtils.clamp((random()*7-1-s.p.z)*s.speed/Math.max(1,s.p.y),-.55,.52):(random()-.5)*.18;
    s.water=false;s.parked=false;
  }
  function advance(s,dt) {
    s.age+=dt;
    if(s.parked) {
      s.rest+=dt;
      if(s.water){s.p.x+=dt*.15;s.p.z+=dt*.025*Math.sin(s.phase+s.age);}
      if(s.rest>=s.stay)release(s);
      return;
    }
    s.p.x+=dt*(s.wind+.14*Math.sin(s.age*1.43+s.phase));
    s.p.z+=dt*(s.wake+.12*Math.cos(s.age*1.22+s.phase));
    s.p.y-=dt*s.speed*(1+.18*Math.cos(1.9*s.age+s.phase));
    const floor=floorAt(s.p.x,s.p.z);
    if(s.p.y<=floor+.01){s.p.y=floor+.01;s.parked=true;s.water=!layout&&floor===BRIDGE.waterY;}
  }
  for(const s of particles){
    release(s);
    const age=random()*13;
    for(let i=0;i<age;i+=.11)advance(s,.11);
  }
  function update(dt,time){
    for(const [i,s] of particles.entries()){
      advance(s,dt);dummy.position.copy(s.p);
      if(s.parked){
        dummy.rotation.set(-Math.PI*.5+(s.water?.085*Math.sin(time*1.6+s.phase):0),0,s.yaw);
      }else{
        dummy.rotation.set(.25+Math.sin(s.phase+s.age*1.81)*.88,s.age*s.spin,s.yaw+.55*Math.sin(s.age*1.2+s.phase));
      }
      dummy.scale.setScalar(s.size);dummy.updateMatrix();airborne.setMatrixAt(i,dummy.matrix);
      fade.setX(i,Math.max(0,Math.min(1,s.age/.60,(s.stay-s.rest)/1.4)));
    }
    airborne.instanceMatrix.needsUpdate=true;fade.needsUpdate=true;
  }
  update(0,0);
  return update;
}

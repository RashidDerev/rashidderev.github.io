import * as THREE from '../vendor/three.module.min.js';
import { faceTexture } from './art.js';
import { BlinkCycle } from './blink.js';
import { characterMaterial,sandalTexture } from './avatar-materials.js';
import { bodyWeights,neckWeights,skirtWeights,skinnedPart } from './avatar-skin.js';
import { clothLoft,hakamaGeometry,sleeveGeometry,bracerGeometry,calfGeometry,garmentTorso,fitToGarment,coatSkirt,curvedBand,footGeometry,sandalSole,roundedPanel,sashGeometry } from './tailoring.js';

const sphere=new THREE.SphereGeometry(1,40,28),clamp=THREE.MathUtils.clamp;
function add(parent,geometry,material,position=[0,0,0],scale=null) {
  const mesh=new THREE.Mesh(geometry,material);mesh.position.set(...position);if(scale)mesh.scale.set(...scale);
  mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function ellipsoid(parent,material,position,scale){return add(parent,sphere,material,position,scale);}
function doubleSided(material){const m=material.clone();m.onBeforeCompile=material.onBeforeCompile;m.customProgramCacheKey=material.customProgramCacheKey;m.side=THREE.DoubleSide;return m;}
function blend(a,b,t){t=clamp(t,0,1);return [[a,1-t],[b,t]];}
function coatWeights(p) {
  const base=bodyWeights(p.y),shoulder=clamp((Math.abs(p.x)-.15)/.08,0,1)*clamp((p.y-1.31)/.14,0,1)*.36;
  return [...base.map(([b,w])=>[b,w*(1-shoulder)]),[p.x<0?'right_clavicle':'left_clavicle',shoulder]];
}
function sculptHead(g,offset=0) {
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++) {
    let x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    x*=.140*(1-.15*clamp((-y-.15)/.85,0,1));y*=.171;z*=.135;
    if(z>0){const nose=Math.exp(-(x*x/.00022+(y+.020)**2/.00062));z+=.0085*nose;z+=.0020*Math.exp(-((Math.abs(x)-.065)**2/.001+(y+.029)**2/.0013));}
    const n=new THREE.Vector3(x,y,z).normalize().multiplyScalar(offset);p.setXYZ(i,x+n.x,y+n.y,z+n.z);
  }g.computeVertexNormals();return g;
}
function addHead(actor,skin,hair,bun,trim) {
  add(actor.head,sculptHead(new THREE.SphereGeometry(1,64,44)),skin);
  for(const side of [-1,1]) {
    ellipsoid(actor.head,skin,[side*.132,-.002,-.002],[.020,.030,.020]);
    const ear=ellipsoid(actor.head,characterMaterial(0xd9a789,{skin:true}),[side*.145,-.003,.006],[.003,.017,.009]);ear.castShadow=false;
  }
  const g=new THREE.SphereGeometry(1,80,44,0,Math.PI*2,0,2.15),p=g.attributes.position,uv=g.attributes.uv;
  for(let i=0;i<p.count;i++) {
    const phi=uv.getX(i)*Math.PI*2,t=1-uv.getY(i),theta=t*(1.70-.38*Math.sin(phi)+.050*Math.sin(phi*2));
    const lock=1+.006*Math.cos(phi*11+theta*.9)*Math.sin(theta)**2;
    p.setXYZ(i,-Math.cos(phi)*Math.sin(theta)*.148*lock,Math.cos(theta)*.174+.008,Math.sin(phi)*Math.sin(theta)*.144*lock-.010);
  }
  g.computeVertexNormals();add(actor.head,g,hair);
  const knot=ellipsoid(actor.head,bun,[0,.204,-.063],[.074,.063,.072]);knot.rotation.z=-.13;
  const tie=add(actor.head,new THREE.TorusGeometry(.044,.009,12,48),trim,[0,.159,-.054]);tie.rotation.x=Math.PI/2;
  const faceMaterial=characterMaterial(0xffffff,{skin:true});faceMaterial.map=faceTexture(false);faceMaterial.transparent=true;faceMaterial.alphaTest=.025;faceMaterial.depthWrite=false;
  faceMaterial.polygonOffset=true;faceMaterial.polygonOffsetFactor=-1;faceMaterial.polygonOffsetUnits=-1;
  const face=add(actor.head,sculptHead(new THREE.SphereGeometry(1,48,32,.60,Math.PI-1.2,.28*Math.PI,.49*Math.PI),.0008),faceMaterial);face.name='Painted expression';face.castShadow=false;
  return faceMaterial;
}

function addHands(actor,arm,skin) {
  const side=arm.side<0?1:-1,hand=new THREE.Group();hand.name='Curled two-hand grip';arm.wrist.add(hand);
  ellipsoid(hand,skin,[side*.029,-.002,-.006],[.028,.046,.024]);
  for(let i=0;i<4;i++) {
    const y=-.032+i*.020,r=i===3?.0073:.0087;
    const path=new THREE.CatmullRomCurve3([[side*.047,y,-.008],[side*.037,y,.017],[side*.014,y,.030],[-side*.010,y,.022],[-side*.018,y,.005]].map(p=>new THREE.Vector3(...p)));
    add(hand,new THREE.TubeGeometry(path,18,r,8,false),skin);
    ellipsoid(hand,skin,[-side*.018,y,.005],[r,r,r]);
  }
  const thumb=new THREE.CatmullRomCurve3([[side*.041,.030,-.006],[side*.035,.039,.015],[side*.014,.031,.033],[-side*.001,.019,.027]].map(p=>new THREE.Vector3(...p)));
  add(hand,new THREE.TubeGeometry(thumb,20,.011,10,false),skin);
}

function addFoot(actor,leg,skin,trim,sole,straw) {
  const lower=leg.lower.name,ankle=leg.ankle.name;
  const bridge=clothLoft([[.096,.030,.029],[.047,.031,.030],[.005,.034,.032],[-.028,.039,.033]],{segments:40,cap:false});
  skinnedPart(actor,leg.ankle,bridge,skin,p=>blend(ankle,lower,(p.y-.018)/.065),{name:'Continuous ankle'});
  add(leg.ankle,footGeometry(),skin);
  add(leg.ankle,sandalSole(.018),sole,[0,-.055,0]);
  add(leg.ankle,sandalSole(.006),straw,[0,-.046,0],[.94,1,.96]);
  const straps=doubleSided(trim);
  for(const side of [-1,1])add(leg.ankle,curvedBand([[side*.057,-.032,.045],[side*.035,.000,.077],[side*.009,-.002,.116],[0,-.013,.132]],.014,{normal:[0,1,0],roll:.002}),straps);
  add(leg.ankle,curvedBand([[-.041,-.014,-.024],[-.035,.014,-.004],[0,.021,.018],[.035,.014,-.004],[.041,-.014,-.024]],.017,{normal:[0,1,0],roll:.001}),straps);
  add(leg.ankle,clothLoft([[.060,.032,.031],[.042,.033,.032]],{segments:40,cap:false}),trim);
  for(let i=0;i<3;i++) {
    const crease=curvedBand([[.016+i*.010,-.014-i*.002,.145],[.014+i*.010,-.013-i*.002,.158],[.012+i*.010,-.018-i*.002,.172]],.0008,{normal:[0,1,0],steps:8,across:2,roll:0});
    const line=add(leg.ankle,crease,characterMaterial(0xc99e81,{skin:true}));line.castShadow=false;
  }
}

export function dressSamurai(actor) {
  const old=[];actor.root.traverse(o=>{if(o.isMesh && o !== actor.scabbard)old.push(o);});old.forEach(o=>o.removeFromParent());
  const enemy=actor.team==='enemy';
  const ivory=characterMaterial(0xecd8bd,{fabric:true,vertexColors:true}),plainIvory=characterMaterial(0xecd8bd,{fabric:true}),lapel=characterMaterial(0xf0ddc4,{fabric:true});
  const under=characterMaterial(enemy?0x514643:0x3e5471,{fabric:true}),pants=characterMaterial(enemy?0x584b49:0x3d4a65,{fabric:true,vertexColors:true});
  const trim=characterMaterial(enemy?0xb75e58:0x355f94,{fabric:true}),skin=characterMaterial(0xe9be98,{skin:true});
  const hair=characterMaterial(0x49352c,{hair:true}),bun=characterMaterial(0x49352c,{hair:true,bun:true});
  const sole=characterMaterial(0x4b4140),straw=characterMaterial(0xd1b69a);straw.map=sandalTexture();
  const faceMaterial=addHead(actor,skin,hair,bun,trim);

  const neck=clothLoft([[1.665,.054,.051],[1.615,.055,.052],[1.56,.056,.052],[1.515,.069,.060],[1.458,.091,.069]],{cap:false});
  skinnedPart(actor,actor.neck,neck,skin,p=>neckWeights(p.y),{worldSpace:true,name:'Neck flowing into shoulders'});
  const undershirt=clothLoft([[1.575,.054,.052],[1.520,.075,.067],[1.465,.219,.123],[1.34,.200,.125],[1.19,.171,.122],[1.025,.161,.124]],{cap:false});
  skinnedPart(actor,actor.root,undershirt,under,p=>p.y>1.47?neckWeights(p.y):bodyWeights(p.y),{name:'Continuous inner kimono'});
  const jacket=garmentTorso();
  skinnedPart(actor,actor.root,jacket,ivory,coatWeights,{name:'Soft wrap jacket, closed back'});

  function bodyBand(points,width,material,normal=[0,0,1],clearance=.0014) {
    const band=fitToGarment(curvedBand(points,width,{normal}),jacket,clearance);
    return skinnedPart(actor,actor.root,band,doubleSided(material),coatWeights,{name:'Tailored seam binding'});
  }
  // Curved lapels sit on the cloth surface; their lower ends disappear inside
  // the obi. No freestanding plates can poke through the trousers.
  bodyBand([[-.070,1.505,.060],[-.084,1.452,.109],[-.050,1.361,.146],[.026,1.208,.142],[.086,1.060,.137]],.043,lapel);
  bodyBand([[.070,1.505,.060],[.084,1.452,.109],[.047,1.361,.150],[-.031,1.208,.146],[-.086,1.060,.139]],.046,lapel,[0,0,1],.0030);
  bodyBand([[-.058,1.497,.060],[-.054,1.429,.104],[0,1.337,.149]],.014,under,[0,0,1],.0045);
  bodyBand([[.058,1.497,.060],[.054,1.429,.104],[0,1.337,.151]],.014,under,[0,0,1],.0054);
  // Overlapping shoulder folds across a fully closed back, as in concept 05.
  bodyBand([[-.069,1.510,-.064],[-.105,1.451,-.123],[-.038,1.322,-.145],[.057,1.190,-.139]],.028,lapel,[0,0,-1]);
  bodyBand([[.069,1.510,-.064],[.105,1.451,-.123],[.029,1.319,-.148],[-.066,1.170,-.140]],.031,plainIvory,[0,0,-1],.0028);
  for(const side of [-1,1]) {
    bodyBand([[side*.186,1.311,-.136],[side*.216,1.421,-.126],[side*.220,1.483,-.076],[side*.223,1.491,0],[side*.219,1.464,.084],[side*.193,1.327,.137]],.027,trim,[side*.9,0,.1]);
  }

  const hip=clothLoft([[1.08,.168,.135],[1.015,.187,.146],[.947,.198,.147],[.865,.181,.124],[.812,.148,.105]],{folds:4,foldDepth:.018,cap:false,colorFolds:true});
  skinnedPart(actor,actor.pelvis,hip,pants,p=>{
    const t=clamp((.98-p.y)/.18,0,.35),left=THREE.MathUtils.smoothstep(p.x,-.08,.08);
    return [['pelvis',1-t],['right_thigh',t*(1-left)],['left_thigh',t*left]];
  },{worldSpace:true,name:'Hakama hip yoke'});
  for(const [start,end] of [[Math.PI,Math.PI*2],[0,1.12],[Math.PI-1.12,Math.PI]]) {
    skinnedPart(actor,actor.pelvis,coatSkirt(start,end),doubleSided(plainIvory),p=>skirtWeights(p),{worldSpace:true,name:'Flared wrap coat skirt'});
    if(enemy) {
      const points=[];for(let i=0;i<=18;i++){const a=start+(end-start)*i/18;points.push([Math.cos(a)*.283,.806+Math.sin(a*2)*.004,Math.sin(a)*.219]);}
      const g=curvedBand(points,.018,{normal:[0,-1,0],roll:.001});
      skinnedPart(actor,actor.pelvis,g,doubleSided(trim),p=>skirtWeights(p),{worldSpace:true,name:'Red coat hem'});
    }
  }

  if(enemy)for(const a of [1.12,Math.PI-1.12]) {
    const points=[[1.052,.185,.152],[1.010,.201,.163],[.936,.231,.183],[.855,.263,.204],[.806,.283,.219]]
      .map(([y,rx,rz])=>[Math.cos(a)*rx,y,Math.sin(a)*rz]);
    skinnedPart(actor,actor.pelvis,curvedBand(points,.017,{normal:[0,0,1]}),doubleSided(trim),p=>skirtWeights(p),{worldSpace:true,name:'Bound opening of wrap coat'});
  }

  const obi=clothLoft([[.132,.179,.145],[.117,.187,.151],[.067,.189,.152],[.025,.186,.151]],{folds:0,cap:false});
  add(actor.pelvis,obi,trim).name='Broad folded obi';
  for(const y of [.043,.093,.123])add(actor.pelvis,clothLoft([[y+.003,.190,.154],[y-.003,.190,.154]],{cap:false}),trim);
  const knot=add(actor.pelvis,roundedPanel(.105,.067,.032,.012),trim,[.010,.079,-.173]);knot.rotation.z=.09;
  add(actor.pelvis,roundedPanel(.032,.074,.037,.006),trim,[.010,.079,-.178]);
  const tails=[];
  for(const side of [-1,1]) {
    const tail=new THREE.Group();tail.position.set(side*.037,.050,-.186);tail.rotation.z=side*.10;actor.pelvis.add(tail);
    add(tail,sashGeometry(.063,side<0?.378:.330,side),doubleSided(trim));tails.push(tail);
  }

  for(const arm of actor.arms) {
    const upper=arm.upper.name,lower=arm.lower.name,wrist=arm.wrist.name,clavicle=arm.clavicle.name;
    skinnedPart(actor,arm.upper,sleeveGeometry(),enemy?under:plainIvory,p=>{
      if(p.y>.005)return blend(upper,clavicle,(p.y-.005)/.13);
      return blend(upper,lower,clamp((-p.y-.16)/.17,0,.52));
    },{name:'Soft shoulder and sleeve'});
    const elbow=clothLoft([[.058,.046,.043],[.005,.047,.044],[-.065,.048,.043]],{cap:false});
    skinnedPart(actor,arm.lower,elbow,under,p=>blend(lower,upper,(p.y+.025)/.13),{name:'Covered elbow'});
    skinnedPart(actor,arm.lower,bracerGeometry(),under,p=>blend(lower,wrist,clamp((-p.y-.17)/.14,0,.45)),{name:'Fitted forearm wrap'});
    const cuff=clothLoft([[-.211,.035,.034],[-.225,.035,.034]],{cap:false});
    skinnedPart(actor,arm.lower,cuff,trim,p=>blend(lower,wrist,.25),{name:'Fabric cuff'});
    const handBridge=clothLoft([[.075,.028,.027],[.025,.027,.026],[-.018,.026,.025]],{cap:false});
    skinnedPart(actor,arm.wrist,handBridge,skin,p=>blend(wrist,lower,(p.y-.008)/.10),{name:'Continuous wrist'});
    addHands(actor,arm,skin);
  }
  for(const leg of actor.legs) {
    const upper=leg.upper.name,lower=leg.lower.name;
    skinnedPart(actor,leg.upper,hakamaGeometry(leg.side),pants,p=>{
      if(p.y>-.025)return blend(upper,'pelvis',clamp((p.y+.025)/.14,0,.50));
      return blend(upper,lower,clamp((-p.y-.25)/.31,0,.66));
    },{name:'Open pleated hakama leg'});
    skinnedPart(actor,leg.lower,calfGeometry(),skin,p=>blend(lower,upper,clamp((p.y+.055)/.22,0,.32)),{name:'Shaped calf without exposed joint cap'});
    addFoot(actor,leg,skin,trim,sole,straw);
  }
  const blink = new BlinkCycle();
  let eyesAtRest = false;
  return {
    setDead(dead) {
      eyesAtRest = dead;
      blink.reset();
      faceMaterial.map = faceTexture(dead);
    },
    update(time,speed) {
      if (!eyesAtRest) faceMaterial.map = faceTexture(blink.closure(time) > .57, false);
      tails.forEach((tail,i)=>{tail.rotation.x=Math.sin(time*3.1+i)*.024+Math.min(.16,speed*.07);tail.rotation.z=(i?1:-1)*(.10+Math.sin(time*2.4)*.022);});
    },
  };
}

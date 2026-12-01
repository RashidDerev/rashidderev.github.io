import * as THREE from '../vendor/three.module.min.js';
import { Character } from './character.js';
import { solveTwoBone, orientBone } from './math.js';
import { randomSource } from './art.js';
import { addPlanarReflection } from './palace-reflection.js';
import { bannerPainting, entranceLacquer, floorSeal, floorStone, screenPainting, silkRunner, strawWeave, lacquerGrain, lanternPaper } from './imperial-paint.js';

export const hallSun={
  'throne-hall':{offset:[24,10.6,-8.2],color:0xffdfb4,sky:0xd1cede,ground:0x96848c,hemi:.78,ambient:.12,rim:.33,fill:.19,intensity:2.15},
  shogun:{offset:[15.5,6.55,-3.5],color:0xffcfaa,sky:0xaebbd9,ground:0x937c87,hemi:.65,ambient:.105,rim:.34,fill:.17,intensity:2.08},
};
const standard=(color,roughness=.74,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
const PI=Math.PI, unitBox=new THREE.BoxGeometry(), unitDrum=new THREE.CylinderGeometry(.5,.5,1,24);
const unitBead=new THREE.SphereGeometry(.5,16,10);

// Repeated timbers, lacquer collars and metalwork share geometry and draw calls.
class Joinery {
  constructor(scene){this.scene=scene;this.parts=new Map();this.transform=new THREE.Object3D();}
  place(shape, material, x,y,z, w,h,d, ry=0, rz=0) {
    if(!this.parts.has(material))this.parts.set(material,new Map());
    const set=this.parts.get(material);
    if(!set.has(shape))set.set(shape,[]);
    this.transform.position.set(x,y,z);this.transform.rotation.set(0,ry,rz);
    this.transform.scale.set(w,h,d);this.transform.updateMatrix();
    set.get(shape).push(this.transform.matrix.clone());
  }
  box(...args){this.place(unitBox,...args);}
  post(m,x,y,z,d,h){this.place(unitDrum,m,x,y,z,d,h,d);}
  bead(m,x,y,z,w,h=w,d=w){this.place(unitBead,m,x,y,z,w,h,d);}
  finish(nonCasters){
    for(const [material,shapes] of this.parts)for(const [shape,matrices] of shapes){
      const batch=new THREE.InstancedMesh(shape,material,matrices.length);
      matrices.forEach((matrix,i)=>batch.setMatrixAt(i,matrix));
      batch.castShadow=!nonCasters.has(material);batch.receiveShadow=true;this.scene.add(batch);
    }
  }
}

function surface(scene,w,h,mat,x,y,z,floor=false) {
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),mat);
  mesh.position.set(x,y,z);
  if(floor)mesh.rotation.x=-PI/2;
  else mesh.rotation.y=PI;
  mesh.receiveShadow=true;scene.add(mesh);return mesh;
}
function repeated(texture,x,y) {
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(x,y);return texture;
}
function glowTexture() {
  const c=document.createElement('canvas');c.width=c.height=128;
  const ink=c.getContext('2d'),g=ink.createRadialGradient(64,64,0,64,64,64);
  for(const [u,a] of [[0,.9],[.14,.65],[.34,.23],[.63,.054],[1,0]])g.addColorStop(u,'rgba(255,202,128,'+a+')');
  ink.fillStyle=g;ink.fillRect(0,0,128,128);
  const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;return texture;
}

function createHallPalette(finalHall) {
  const p={
    lacquer:standard(0x6a302b,.38), red:standard(0x934338,.43), join:standard(0x412e30,.58),
    timber:standard(0x61413d,.68), panel:standard(0x765751), plaster:standard(0xa99486,.96),
    foundation:standard(0x57515a), midnight:standard(0x38303a), cap:standard(0x4c3c3c,.44),
    gold:standard(0xcba063,.39,.23), darkGold:standard(0x90653e,.48,.17),
    cushion:standard(0x813b43,.86), paper:standard(0xffdda6,.78), shoji:standard(0xcbbda9,.85),
    tatami:standard(0xa69c83,1), tatamiDark:standard(0xa0967e,.96)
  };
  const weave=strawWeave(),grain=lacquerGrain();
  p.tatami.map=p.tatamiDark.map=weave;
  for(const name of ['lacquer','red','join','timber','panel'])p[name].map=grain;
  p.paper.emissive.setHex(0xffb66a);p.paper.emissiveIntensity=1.13;
  p.lantern=standard(0xffe7bc,.8);p.lantern.map=p.lantern.emissiveMap=lanternPaper();
  p.lantern.emissive.setHex(0xffcb8b);p.lantern.emissiveIntensity=.98;
  p.shoji.emissive.setHex(0xd8a06c);p.shoji.emissiveIntensity=.23;
  p.gold.emissive.setHex(0x80603a);p.gold.emissiveIntensity=.105;
  if(finalHall){
    p.gold.color.setHex(0xe8b45e);p.gold.metalness=.83;p.gold.roughness=.24;p.gold.emissiveIntensity=.028;
    p.darkGold.color.setHex(0xa87538);p.darkGold.metalness=.67;p.darkGold.roughness=.34;
    p.red.color.setHex(0x842f2e);p.red.roughness=.30;
    p.cushion.color.setHex(0x842938);
    p.paper.emissiveIntensity=1.66;p.lantern.emissiveIntensity=1.43;
  }
  return p;
}

function buildRoofAndWalls(b,p,finalHall) {
  const end=14, height=7.1, half=9.7;
  b.box(p.midnight,0,height+.12,0,half*2,.24,2*end);
  // Shoji panels have deep reveals, separate sill, lintel and an offset inner lattice.
  for(const sign of [-1,1]) {
    const x=sign*half;
    b.box(p.panel,x,1.28,0,.26,2.56,2*end);
    b.box(p.timber,x,5.96,0,.26,2.46,2*end);
    b.box(p.join,x-sign*.12,.13,0,.16,.26,2*end);
    for(let k=0;k<7;k++){
      const z=-12+k*4, frame=x-sign*.075;
      const glass=sign===1&&finalHall?p.paper:p.shoji;
      b.box(glass,x,3.64,z,.06,2.20,3.7);
      for(const y of [2.56,3.02,3.54,4.02,4.73])b.box(p.join,frame,y,z,.092,y===2.56||y===4.73?.12:.047,3.79);
      for(let j=-3;j<=3;j++)b.box(p.join,frame,3.64,z+j*.51,.095,2.24,j%3?.043:.085);
      b.box(p.join,x-sign*.12,3.58,z-1.93,.24,height,.16);
      // Rectangular lower-wall frame and inset lip.
      for(const y of [.38,1.92])b.box(p.timber,frame,y,z,.10,.13,3.74);
      for(const dz of [-1.65,1.65])b.box(p.timber,frame,1.16,z+dz,.094,1.55,.105);
    }
    b.box(p.plaster,0,3.52,sign*end,half*2,7.04,.28);
    b.box(p.panel,0,.91,sign*(end-.18),half*2,1.82,.18);
    for(const x0 of [-8,-5.35,-2.68,0,2.68,5.35,8])b.box(p.timber,x0,3.52,sign*(end-.28),.20,7.04,.23);
    for(const y of [.24,1.86,4.88,6.84])b.box(p.join,0,y,sign*(end-.28),half*2,.17,.24);
  }
  for(let k=0;k<7;k++){
    const z=-12+4*k;
    b.box(p.timber,0,6.61,z,19.4,.34,.42);
    b.box(p.darkGold,0,6.40,z,11,.042,.38);
    for(const s of [-1,1]){
      const x=s*(finalHall?5.95:5.70);
      b.post(p.foundation,x,.18,z,.72,.36);b.post(p.gold,x,.405,z,.66,.105);
      b.post(finalHall?p.red:p.timber,x,3.32,z,.55,5.76);
      b.post(p.gold,x,5.89,z,.60,.11);b.post(p.lacquer,x,6.09,z,.71,.27);
      if(finalHall){
        // A broad polished sleeve turns the light, with a rolled lip and a
        // recessed bronze seam at both ends, as on a fitted metal collar.
        for(const [cy,h,d] of [[.48,.22,.65],[5.85,.19,.61]]){
          b.post(p.gold,x,cy,z,d,h);
          for(const dir of [-1,1]){
            b.post(p.darkGold,x,cy+dir*(h*.5+.006),z,d+.014,.021);
            b.post(p.gold,x,cy+dir*(h*.5+.022),z,d+.038,.022);
          }
          for(let i=0;i<8;i++){
            const a=i*PI/4;
            b.bead(p.darkGold,x+.5*d*Math.cos(a),cy,z+.5*d*Math.sin(a),.028);
          }
        }
      }
      // Bracket stack (tokyō) supports the long roof members at each intersection.
      for(let j=0;j<3;j++){
        b.box(j===1?p.red:p.timber,x,6.21+j*.12,z,.65+j*.30,.13,.69+j*.14);
        b.box(p.darkGold,x,6.25+j*.12,z,.44+j*.31,.027,.70+j*.14);
      }
    }
  }
  for(const x of [-7.84,-5.84,-2.92,0,2.92,5.84,7.84])b.box(p.join,x,6.94,0,.19,.23,28);
}

function goldScreens(scene,b,p,finalHall,mural) {
  const number=6, width=finalHall?8.48:10.35, h=finalHall?5.15:4.58, y=1.41;
  const painted=new THREE.MeshStandardMaterial({map:mural,roughness:.53,metalness:.12,emissive:0xb77d42,emissiveIntensity:.21});
  for(let i=0;i<number;i++){
    const size=width/number, angle=(i%2?1:-1)*.115, x=(i-(number-1)/2)*size*Math.cos(angle);
    const geometry=new THREE.PlaneGeometry(size,h), uv=geometry.getAttribute('uv');
    for(let j=0;j<uv.count;j++)uv.setX(j,(number-1-i+uv.getX(j))/number);
    const panel=new THREE.Mesh(geometry,painted);panel.position.set(x,y+h*.5,12.74);
    panel.rotation.y=PI+angle;scene.add(panel);
    b.box(p.cap,x,y+h+.018,12.76,size+.026,.09,.11,angle);
    b.box(p.cap,x,y+.018,12.76,size+.026,.10,.11,angle);
    b.box(p.darkGold,x-.5*size*Math.cos(angle),y+h*.5,12.72+.5*size*Math.sin(angle),.035,h,.047);
  }
  if(finalHall){
    const petal=new THREE.Shape();
    petal.moveTo(-.027,.16);petal.quadraticCurveTo(-.07,.43,-.146,.77);
    petal.bezierCurveTo(-.22,1.045,.22,1.045,.146,.77);
    petal.quadraticCurveTo(.07,.43,.027,.16);petal.closePath();
    const relief=new THREE.ExtrudeGeometry(petal,{depth:.027,bevelEnabled:true,bevelSegments:2,
      bevelSize:.012,bevelThickness:.014,curveSegments:9});
    for(let i=0;i<16;i++){
      b.place(relief,p.gold,0,4.86,12.55,.99,.99,1,0,i*PI/8);
    }
    b.bead(p.darkGold,0,4.86,12.55,.38,.38,.08);
    b.bead(p.gold,0,4.86,12.51,.31,.31,.09);
  }
}

function audienceDoors(scene,b,p){
  const z=-13.33;
  const painted=new THREE.MeshStandardMaterial({map:entranceLacquer(),roughness:.52,metalness:.10});
  const width=4.65;
  b.box(p.join,0,1.8,z,width+.30,3.60,.29);
  for(const s of [-1,1]){
    const x=s*width*.25;
    b.box(p.lacquer,x,1.76,z+.17,width*.5-.03,3.35,.14);
    const panel=surface(scene,width*.5-.23,2.16,painted,x,2.02,z+.25);
    panel.rotation.y=0;
    const uv=panel.geometry.attributes.uv;
    for(let j=0;j<uv.count;j++)uv.setX(j,(uv.getX(j)+(s>0?1:0))*.5);
    for(const y of [.25,.80,.89,3.15,3.28])b.box(p.gold,x,y,z+.255,width*.5-.075,.032,.043);
    for(const dx of [-1,1])b.box(p.darkGold,x+dx*(width*.25-.091),1.79,z+.255,.027,3.06,.038);
    for(let i=0;i<7;i++)b.box(p.join,x+(i-3)*.281,.522,z+.245,.025,.47,.04);
    b.box(p.cap,s*.175,1.25,z+.26,.17,.34,.045);
    b.bead(p.gold,s*.175,1.26,z+.302,.105,.143,.045);
    b.bead(p.cap,s*.175,1.26,z+.324,.065,.092,.023);
    const jamb=s*(width/2+.17);
    b.box(p.lacquer,jamb,2.18,z,.31,4.36,.55);
    for(const y of [.18,.36,3.47,4.14])b.box(p.darkGold,jamb,y,z,.337,.075,.566);
  }
  b.box(p.cap,0,.071,z+.22,width+.64,.142,.68);
  b.box(p.gold,0,.141,z+.45,width+.57,.024,.086);
  b.box(p.join,0,3.87,z,width+.32,.60,.30);
  // Diagonal kumiko slots span the full transom between the two rails.
  for(let i=-6;i<=6;i++)for(const s of [-1,1]){
    b.box(p.gold,i*.35+s*.087,3.85,z+.18,.031,.58,.047,0,s*.64);
  }
  for(const [y,w,h] of [[3.52,5.25,.16],[4.19,5.46,.17],[4.36,5.75,.14]]){
    b.box(p.lacquer,0,y,z,w,h,.60);
    b.box(p.gold,0,y+.052,z+.31,w-.10,.026,.046);
  }
}

function buildBanners(scene,b,p,finalHall) {
  const flags=[false,true].map(navy=>new THREE.MeshStandardMaterial({map:bannerPainting(navy),alphaTest:.5,side:THREE.DoubleSide,roughness:.96}));
  function hang(x,y,z,width,height,angle,navy){
    const geometry=new THREE.PlaneGeometry(width,height,12,10), pts=geometry.getAttribute('position');
    for(let i=0;i<pts.count;i++){
      const v=pts.getX(i)/width,t=.5-pts.getY(i)/height;
      pts.setZ(i,(.028+.045*t)*Math.cos(2*PI*v*2.55)+t*t*.034);
    }
    geometry.computeVertexNormals();
    const mesh=new THREE.Mesh(geometry,flags[Number(navy)]);
    mesh.position.set(x,y-height*.5,z);mesh.rotation.y=angle;scene.add(mesh);
    b.box(p.gold,x,y+.07,z,width+.33,.066,.072,angle);
    for(const s of [-1,1])b.bead(p.darkGold,x+s*Math.cos(angle)*(width*.5+.19),y+.07,z-s*Math.sin(angle)*(width*.5+.19),.115);
  }
  for(const s of [-1,1]){
    hang(s*(finalHall?5.75:5.50),5.95,12.27,1.44,3.66,PI,!finalHall&&s>0);
    for(const z of [-7,1.2,8.5])hang(s*8.18,5.29,z,1.22,2.66,-s*PI/2,!finalHall&&z!==1.2);
  }
}

function lampFixtures(scene,b,p,glow,finalHall) {
  const haloMaterial=new THREE.SpriteMaterial({map:glow,color:0xffb779,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false});
  const poolMat=new THREE.MeshBasicMaterial({map:glow,color:0xe39250,blending:THREE.AdditiveBlending,opacity:finalHall?.26:.20,transparent:true,depthWrite:false});
  const lights=[];
  function lantern(x,base,z,scale,floorY=base){
    const box=(m,y,w,h,d,ox=0,oz=0)=>b.box(m,x+ox*scale,base+y*scale,z+oz*scale,w*scale,h*scale,d*scale);
    box(p.cap,.055,.52,.11,.52);box(p.darkGold,.122,.48,.052,.48);
    for(const sx of [-1,1])for(const sz of [-1,1]){
      box(p.join,.536,.053,.83,.053,sx*.166,sz*.166);
      box(p.darkGold,.916,.032,.63,.032,sx*.201,sz*.201);
    }
    box(p.cap,.54,.48,.075,.48);
    box(p.lantern,.856,.397,.58,.397);box(p.join,1.16,.49,.067,.49);
    for(const y of [.604,1.103])box(p.darkGold,y,.408,.020,.408);
    box(p.darkGold,1.209,.56,.043,.56);box(p.cap,1.251,.64,.052,.64);
    b.bead(p.gold,x,base+1.30*scale,z,.105*scale,.108*scale,.105*scale);
    const sprite=new THREE.Sprite(haloMaterial);sprite.position.set(x,base+.86*scale,z);
    sprite.scale.setScalar(1.62*scale);scene.add(sprite);
    const pool=surface(scene,2.7*scale,2.7*scale,poolMat,x,floorY+.014,z,true);pool.receiveShadow=false;
  }
  for(const x of [-4.9,4.9])for(const z of [-8,-3.0,2.9,7.6]){
    const tall=!finalHall&&((x>0&&z===-8)||(x<0&&z===2.9));
    if(!tall){lantern(x,0,z,finalHall?1.1:.93);continue;}
    const base=2.05,scale=1.16;
    b.box(p.cap,x,.10,z,.55,.20,.55);b.post(p.lacquer,x,base/2,z,.21,base);
    for(const y of [.21,.34,base-.12])b.post(p.gold,x,y,z,.24,.052);
    b.box(p.cap,x,base-.05,z,.54,.10,.54);
    lantern(x,base,z,scale,0);
    // The source sits just outside the paper on the aisle side of the frame.
    const light=new THREE.SpotLight(0xffdfaf,145,19,Math.PI*.34,.36,2);
    light.position.set(x-Math.sign(x)*.32,base+.86*scale,z);
    light.target.position.set(-Math.sign(x)*.65,.40,z+(x>0?1.75:.90));
    light.castShadow=true;light.shadow.mapSize.set(1024,1024);
    light.shadow.camera.near=.22;light.shadow.bias=-.00010;light.shadow.normalBias=.004;
    light.shadow.radius=1;light.shadow.autoUpdate=false;light.shadow.needsUpdate=true;
    scene.add(light,light.target);lights.push(light);
  }
  if(!finalHall)for(const x of [-3.48,3.48])lantern(x,0,-12.77,1.25);
  for(const s of [-1,1]){
    lantern(s*2.13,1.46,10.90,1.28);
    if(finalHall){
      const lampLight=new THREE.PointLight(0xffb471,34,14,2);
      lampLight.position.set(s*4.61,.97,s>0?-3.0:2.9);scene.add(lampLight);lights.push(lampLight);
    }
  }
  if(finalHall){
    for(const s of [-1,1]){
      const wash=new THREE.PointLight(0xffbc77,21,8.5,2);
      wash.position.set(s*2.08,2.60,11.24);scene.add(wash);
    }
  }else{
    const throneLight=new THREE.PointLight(0xffce99,27,13,2);throneLight.position.set(0,3.6,8.80);scene.add(throneLight);
  }
  return lights;
}

function buildDais(scene,b,p,finalHall,runner) {
  const w=finalHall?8.4:6.98, steps=8, rise=1.46/steps, run=.34, start=7.38;
  const stair=new THREE.MeshStandardMaterial({map:runner,roughness:1});
  for(let i=0;i<steps;i++){
    const y=rise*(i+1),z=start+i*run;
    b.box(p.foundation,0,y*.5,z,w,y,.348);
    const runnerWidth=finalHall?3.47:2.80;
    for(const s of [-1,1])b.box(p.darkGold,s*(w+runnerWidth)*.25,y-.054,z-.169,(w-runnerWidth)*.5,.023,.029);
    surface(scene,runnerWidth,.343,stair,0,y+.006,z,true);
    surface(scene,runnerWidth,rise,stair,0,y-rise/2,z-.177);
  }
  b.box(p.midnight,0,.73,11.91,19.4,1.46,4.54);
  b.box(p.darkGold,0,1.397,11.91,19.4,.046,4.55);
  b.box(p.timber,0,1.449,11.91,19.4,.033,4.56);
  surface(scene,finalHall?3.47:2.80,3.92,stair,0,1.476,11.70,true);
  const z=11.42, y=1.47;
  for(const x of [-.60,.60])for(const dz of [-.32,.32]){
    b.box(p.join,x,y+.215,z+dz,.13,.43,.13);
    b.box(p.gold,x,y+.08,z+dz,.142,.062,.142);
  }
  b.box(p.gold,0,y+.45,z,1.60,.13,.97);b.box(p.cushion,0,y+.565,z-.03,1.41,.145,.90);
  b.box(p.gold,0,y+1.16,z+.456,1.55,1.38,.145);b.box(p.cushion,0,y+1.16,z+.364,1.39,1.23,.09);
  for(const s of [-1,1]){
    b.box(p.darkGold,.736*s,y+1.18,z+.427,.08,1.45,.146);
    b.bead(p.gold,.735*s,y+1.884,z+.442,.155);
    const armX=s*(finalHall?.757:.365),armY=y+(finalHall?.966:.842);
    for(const dz of [-.30,.33])b.box(p.gold,armX,(armY+y+.48)*.5,z+dz,.071,armY-y-.48,.074);
    b.box(p.darkGold,armX,armY,z,.116,.085,.92);
    b.bead(p.gold,armX,armY,z-.465,.108);
  }
  if(finalHall){
    // One gilded crest rail follows the upswept back of the lacquered seat.
    const silhouette=new THREE.Shape();
    silhouette.moveTo(-.75,1.69);silhouette.lineTo(-.75,1.91);
    silhouette.bezierCurveTo(-.53,1.83,-.43,1.88,-.30,2.02);
    silhouette.bezierCurveTo(-.16,2.17,.16,2.17,.30,2.02);
    silhouette.bezierCurveTo(.43,1.88,.53,1.83,.75,1.91);
    silhouette.lineTo(.75,1.69);silhouette.closePath();
    const crest=new THREE.ExtrudeGeometry(silhouette,{depth:.091,bevelEnabled:true,bevelThickness:.018,
      bevelSize:.018,bevelSegments:2,curveSegments:10});
    b.place(crest,p.gold,0,y,z+.370,1,1,1);
    b.place(crest,p.cushion,0,y+.033,z+.346,.89,.94,.46);
    for(const s of [-1,1]){
      b.box(p.lacquer,.745*s,y+.73,z-.04,.14,.33,.91);
      b.box(p.gold,.745*s,y+.92,z-.04,.143,.033,.93);
      for(let i=0;i<5;i++)b.bead(p.darkGold,s*.65,y+.72+i*.21,z+.302,.036);
    }
  }else b.bead(p.gold,0,y+1.86,z+.424,.54,.28,.13);
  b.box(p.join,0,y+.063,z-.60,1.30,.126,.42);
  b.box(p.darkGold,0,y+.123,z-.60,1.28,.034,.414);
  function fence(x,y,z){
    b.post(p.lacquer,x,y+.334,z,.11,.668);b.post(p.gold,x,y+.603,z,.134,.073);
    b.bead(p.gold,x,y+.71,z,.15);b.box(p.cap,x,y+.065,z,.24,.13,.24);
  }
  for(const s of [-1,1]){
    const sideRail=[s*(w*.5+.28),s*5.35,s*7.06,s*8.78];
    for(const x of sideRail)fence(x,1.47,9.86);
    for(let i=1;i<sideRail.length;i++)for(const h of [.25,.51]){
      const x=(sideRail[i-1]+sideRail[i])*.5;
      b.box(p.red,x,1.47+h,9.86,Math.abs(sideRail[i-1]-sideRail[i]),.066,.072);
    }
  }
  if(!finalHall){
    const cord=standard(0x8c443e,.86);
    const posts=[-4.3,-2.18,0,2.18,4.3];
    for(const x of posts)fence(x,0,6.94);
    for(let i=1;i<posts.length;i++){
      const x0=posts[i-1],x1=posts[i];
      const curve=new THREE.QuadraticBezierCurve3(new THREE.Vector3(x0,.61,6.94),new THREE.Vector3((x0+x1)/2,.24,6.94),new THREE.Vector3(x1,.61,6.94));
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve,14,.025,6,false),cord));
    }
  }
}

function throneAudience(scene,createAppearance) {
  const character=new Character(scene,{team:'enemy',rank:'emperor',createAppearance});
  character.root.name='Shogun seated in the audience hall';
  character.reset(new THREE.Vector3(0,1.67,11.31),PI);
  character.sword.visible=false;character.scabbard.visible=false;
  character.pelvis.position.y=.475;
  character.spine.rotation.x=-.06;
  for(const leg of character.legs){
    leg.upper.rotation.set(-1.51,0,leg.side*.255);
    leg.lower.rotation.x=1.56;
    leg.ankle.rotation.x=-.06;
  }
  for(const arm of character.arms){
    const shoulder=arm.upper.getWorldPosition(new THREE.Vector3());
    const wrist=new THREE.Vector3(-arm.side*.365,2.397,11.17);
    const elbow=new THREE.Vector3(-arm.side*.59,2.34,11.54);
    const pose=solveTwoBone(shoulder,wrist,elbow,-arm.lower.position.y,-arm.wrist.position.y,.1,2.61);
    orientBone(arm.upper,shoulder,pose.joint);orientBone(arm.lower,pose.joint,pose.end);
    arm.wrist.rotation.set(.19,0,-arm.side*.18);
  }
  character.appearance.setIntroHands?.(.72,.72);
  character.root.updateMatrixWorld(true);character.appearance.update(0);
  return character;
}

function windowMotes(scene,glow) {
  const random=randomSource(552),dust=new THREE.BufferGeometry(),points=[];
  const [dx,dy,dz]=hallSun.shogun.offset;
  for(let i=0;i<122;i++){
    const pane=4*(Math.floor(random()*5)-2),height=2.75+random()*1.74;
    const run=random()*(height-.36)*dx/dy;
    points.push(9.5-run,height-run*dy/dx,pane+random()*2.8-1.4-run*dz/dx);
  }
  dust.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  const motes=new THREE.Points(dust,new THREE.PointsMaterial({size:.017,map:glow,transparent:true,opacity:.43,depthWrite:false,blending:THREE.AdditiveBlending,color:0xffd39d}));
  scene.add(motes);return motes;
}

// A single capture of the furnished hall supplies window and lantern highlights
// to curved metal, including the regalia that enters the room after it is built.
function reflectHall(scene,renderer){
  const cube=new THREE.WebGLCubeRenderTarget(128,{type:THREE.HalfFloatType});
  const probe=new THREE.CubeCamera(.1,55,cube),filter=new THREE.PMREMGenerator(renderer);
  const shadows=renderer.shadowMap,autoUpdate=shadows.autoUpdate;
  try{
    probe.position.set(0,1.78,2);
    shadows.autoUpdate=false;shadows.needsUpdate=true;
    probe.update(renderer,scene);
    const environment=filter.fromCubemap(cube.texture);
    scene.environment=environment.texture;scene.environmentIntensity=.48;
  }finally{
    shadows.autoUpdate=autoUpdate;shadows.needsUpdate=true;
    cube.dispose();filter.dispose();
  }
}

export async function buildImperialHall(scene, composition, stageId, context) {
  const finalHall=stageId==='shogun';
  const p=createHallPalette(finalHall),b=new Joinery(scene),glow=glowTexture(),runner=silkRunner();
  scene.background=new THREE.Color(finalHall?0x474050:0x59494c);
  scene.fog=new THREE.FogExp2(finalHall?0x584957:0x705955,finalHall?.018:.015);
  buildRoofAndWalls(b,p,finalHall);
  const mural=await new THREE.TextureLoader().loadAsync(new URL('../assets/textures/audience-cranes.png',import.meta.url).href)
    .catch(()=>screenPainting(finalHall));
  mural.colorSpace=THREE.SRGBColorSpace;mural.anisotropy=8;
  if(!finalHall)audienceDoors(scene,b,p);
  goldScreens(scene,b,p,finalHall,mural);buildBanners(scene,b,p,finalHall);
  buildDais(scene,b,p,finalHall,runner);
  const lights=lampFixtures(scene,b,p,glow,finalHall);
  const floor=surface(scene,19.50,28.2,new THREE.MeshStandardMaterial({map:repeated(floorStone(),5.5,8),roughness:finalHall?.32:.39,metalness:finalHall?.14:.09}),0,-.003,0,true);
  let reflection,motes,emperor;
  if(finalHall){
    const gilt=new THREE.MeshStandardMaterial({map:floorSeal(),roughness:.47,metalness:.22,transparent:true,alphaTest:.025,depthWrite:false});
    surface(scene,8.82,8.82,gilt,0,.003,.07,true);
    motes=windowMotes(scene,glow);
  }else{
    const carpet=new THREE.MeshStandardMaterial({map:repeated(silkRunner(true),1,4),roughness:.89});
    surface(scene,2.80,21.36,carpet,0,.004,-3.46,true);
    for(const s of [-1,1])for(let i=0;i<5;i++)for(let j=0;j<11;j++){
      const x=s*(1.43+(.5+i)*1.55),z=-13+(j+.5)*1.82;
      b.box((i+j)%3?p.tatami:p.tatamiDark,x,-.021,z,1.535,.046,1.805);
      b.box(p.join,x+s*.741,.0045,z,.033,.006,1.81);
    }
  }
  b.finish(new Set([p.midnight,p.plaster,p.panel,p.shoji,p.paper,p.lantern,p.tatami,p.tatamiDark]));
  if(finalHall){
    reflectHall(scene,context.renderer);
    reflection=addPlanarReflection(floor,{height:-.003,strength:.32,blur:.0038});
  }
  let now=0,lastAudience=0;
  const lastShadowTick=[-1,-1],lampIntensities=lights.map(lamp=>lamp.intensity);
  return {
    setCourtAppearance(createAppearance){if(!finalHall&&!emperor)emperor=throneAudience(scene,createAppearance);},
    update(dt,time){
      now=time;
      lights.forEach((lamp,i)=>{
        lamp.intensity=lampIntensities[i]*(1+.025*Math.sin(time*3.8+i*7)+.014*Math.sin(time*7.5+.4*i));
        if(lamp.isSpotLight){
          const tick=Math.floor(time*30+i*.5);
          if(tick!==lastShadowTick[i]){lamp.shadow.needsUpdate=true;lastShadowTick[i]=tick;}
        }
      });
      if(motes){motes.position.y=.095*Math.sin(time*.23);motes.position.z=.14*Math.cos(time*.18);}
      if(emperor&&time-lastAudience>.13){
        emperor.chest.rotation.x=.013*Math.sin(time*1.19);
        emperor.head.rotation.y=.024*Math.sin(time*.51);
        emperor.root.updateMatrixWorld(true);emperor.appearance.update(time);lastAudience=time;
      }
    },
    updateView(camera){reflection?.updateView(camera,context.renderer,scene,now);}
  };
}

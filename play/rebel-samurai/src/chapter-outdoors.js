import * as T from '../vendor/three.module.min.js';
import { ChapterArchitecture,pavingTexture } from './chapter-architecture.js';
import { koiGarden,gardenFloorHole } from './chapter-koi.js';
import { buildKeep } from './keep.js';
import { createCherryTree,driftingPetals } from './foliage.js';
import { cloudTexture } from './cloud-texture.js';
import { randomSource } from './art.js';
import { shrubSprays } from './road-leafy-shrub.js';
import { gardenFence, marketHouse, marketWell, villageSurfaces } from './village-carpentry.js';
import { gardenGate,teaPavilion } from './garden-carpentry.js';
import { gardenBorders } from './garden-borders.js';
import { palaceGateScenery, gatePlanting, gateMeadow } from './castle-gate.js';
import { palaceCourtyard, courtyardBlossoms, courtyardTrees, approachBank } from './palace-courtyard.js';
import { hillsidePines } from './road-flora.js';
export { constrainGardenBank } from './chapter-koi.js';

const tau=Math.PI*2;
export const chapterSun={
  village:{offset:[20,26,-13],color:0xffe1ba,intensity:2.54,sky:0xcbdcfa,ground:0xc29b7d,hemi:.92,ambient:.15,rim:.26,fill:.14},
  'sakura-garden':{offset:[21,10,9],color:0xffdfae,intensity:2.46,sky:0xc1d0ee,ground:0xab998b,hemi:.88,ambient:.14,rim:.29,fill:.22},
  'castle-gates':{offset:[10.2,8.3,28.4],color:0xffb588,intensity:1.76,sky:0xc5afcf,ground:0x996f78,hemi:.84,ambient:.17,rim:.47,fill:.32},
  'palace-courtyard':{offset:[-15.6,16,12.4],color:0xa3b5f1,intensity:.77,sky:0xb8bfe9,ground:0x866479,hemi:.55,ambient:.085,rim:.35,fill:.22},
};

const skyPaint={
  village:['#4a85d0','#90bbef','#eecfbe','#909cbd','#738bab','#758aa0','#8d937f'],
  'sakura-garden':['#697db7','#a2b3d9','#f4cead','#aaa3bd','#8b8eaa','#728578','#7d9476'],
  'castle-gates':['#393052','#a56480','#ffae76','#936a88','#80596d','#665867','#62685e'],
  'palace-courtyard':['#182544','#404671','#b18490','#605470','#49485f','#3a4353','#3e4b48'],
};

function buildSky(scene,stage) {
  const tones=skyPaint[stage],night=stage==='palace-courtyard',sunset=stage==='castle-gates',rng=randomSource(1372);
  const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1024;
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  const wash=c.createLinearGradient(0,0,0,h);
  wash.addColorStop(0,tones[0]);wash.addColorStop(.30,tones[0]);wash.addColorStop(.455,tones[1]);wash.addColorStop(.504,tones[2]);wash.addColorStop(.60,tones[6]);wash.addColorStop(1,tones[6]);c.fillStyle=wash;c.fillRect(0,0,w,h);
  if(night)for(let i=0;i<470;i++){
    const x=rng()*w,y=32+rng()*414;c.fillStyle='rgba(238,229,209,'+((1-y/480)*rng()*.71)+')';c.beginPath();c.arc(x,y,.32+rng()*.9,0,tau);c.fill();
  }
  const gardenSun=stage==='sakura-garden'?new T.Vector3(...chapterSun[stage].offset).normalize():null;
  const angle=gardenSun?Math.atan2(gardenSun.z,gardenSun.x):sunset?Math.atan2(64,23.1):night?1.96:.49,altitude=gardenSun?Math.asin(gardenSun.y):sunset?.128:night?.38:.70;
  const sx=w*(.5+angle/tau),sy=h*(.5-altitude/Math.PI);
  const glow=c.createRadialGradient(sx,sy,1,sx,sy,sunset?134:57);
  glow.addColorStop(0,night?'rgba(218,226,247,.55)':'rgba(255,226,161,.94)');glow.addColorStop(.24,night?'rgba(199,212,245,.21)':'rgba(255,195,117,.43)');glow.addColorStop(1,'rgba(255,229,171,0)');
  c.fillStyle=glow;c.fillRect(sx-140,sy-140,280,280);
  if(!sunset&&!gardenSun){c.fillStyle=night?'#eee8d8':'#fff1ca';c.beginPath();c.arc(sx,sy,night?5.4:4.4,0,tau);c.fill();}
  for(let i=0;i<3;i++){
    const texture=cloudTexture(i),img=texture.image;
    for(let j=0;j<7;j++){
      const x=rng()*w,y=341+rng()*140,ww=62+rng()*125;c.globalAlpha=night?.055:sunset?.25:.69;c.drawImage(img,x,y,ww,ww*.24);
      if(x+ww>w)c.drawImage(img,x-w,y,ww,ww*.24);
    }
    texture.dispose();
  }c.globalAlpha=1;
  for(let k=0;k<3;k++){
    const tint=c.createLinearGradient(0,413,0,565);tint.addColorStop(0,tones[3+k]);tint.addColorStop(1,tones[6]);c.fillStyle=tint;c.beginPath();c.moveTo(0,620);
    for(let x=0;x<=w;x+=2){
      const a=x/w*tau;
      const y=478+k*11+10*Math.sin(a*8+k*1.29)+5.5*Math.sin(a*19+k*.8)+2.3*Math.sin(a*37+k)+4*Math.sin(a*3+k*.19);
      c.lineTo(x,y);
    }c.lineTo(w,620);c.closePath();c.fill();
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.mapping=T.EquirectangularReflectionMapping;
  scene.background=map;scene.environment=map;scene.environmentIntensity=night?.19:.31;
  scene.fog=new T.Fog(tones[3],night?19:26,night?84:116);
  if(sunset||gardenSun){
    // A separate HDR disk keeps a defined rim above the wall after the sky
    // panorama is filtered down for ambient reflections.
    const lamp=document.createElement('canvas');lamp.width=lamp.height=192;
    const l=lamp.getContext('2d'),g=l.createRadialGradient(96,96,0,96,96,94);
    g.addColorStop(0,'rgba(255,224,128,1)');g.addColorStop(.23,'rgba(255,214,119,1)');
    g.addColorStop(.25,'rgba(255,161,71,.52)');g.addColorStop(.47,'rgba(255,145,65,.16)');g.addColorStop(1,'rgba(255,128,55,0)');
    l.fillStyle=g;l.fillRect(0,0,192,192);const disk=new T.CanvasTexture(lamp);disk.colorSpace=T.SRGBColorSpace;
    const sprite=new T.Sprite(new T.SpriteMaterial({map:disk,transparent:true,depthWrite:false,fog:false,color:new T.Color(2.0,1.25,.83)}));
    if(gardenSun){sprite.position.copy(gardenSun).multiplyScalar(178);sprite.scale.setScalar(24);sprite.material.color.setRGB(1.84,1.55,1.20);}
    else{sprite.position.set(23.1,8.85,64);sprite.scale.setScalar(13.3);}
    scene.add(sprite);
  }
}

function ground(scene,stage) {
  const inGarden=stage==='sakura-garden',village=stage==='village',gateStage=stage==='castle-gates';
  const court=stage==='palace-courtyard';
  const half=court?10.4:62,front=court?10.65:62,back=court?11.1:62;
  const shape=new T.Shape();shape.moveTo(-half,-front);shape.lineTo(half,-front);
  shape.lineTo(half,back);shape.lineTo(-half,back);shape.closePath();
  if(court){
    const turf=new T.PlaneGeometry(124,124);turf.rotateX(-Math.PI/2);
    const uv=turf.attributes.uv,pos=turf.attributes.position;
    for(let i=0;i<pos.count;i++)uv.setXY(i,pos.getX(i)*.49,pos.getZ(i)*.49);
    const lawn=new T.Mesh(turf,new T.MeshStandardMaterial({map:gateMeadow(),roughness:1}));
    lawn.position.y=-.055;lawn.receiveShadow=true;scene.add(lawn);
  }
  if(inGarden)shape.holes.push(gardenFloorHole());
  const geo=new T.ShapeGeometry(shape);geo.rotateX(-Math.PI/2);
  const uv=geo.attributes.uv,pts=geo.attributes.position;
  const repeat=village?4.6:inGarden?6.5:6.9;
  for(let i=0;i<pts.count;i++)uv.setXY(i,pts.getX(i)/repeat,pts.getZ(i)/repeat);
  const relief=inGarden||court?document.createElement('canvas'):null;
  const map=pavingTexture(inGarden?'garden':village?'village':'castle',relief);
  const material=new T.MeshStandardMaterial({map,roughness:inGarden?.85:.90,color:village?0xf4e3d5:0xfff7e8});
  if(relief){
    const bump=new T.CanvasTexture(relief);bump.wrapS=bump.wrapT=T.RepeatWrapping;bump.anisotropy=8;
    material.bumpMap=bump;material.bumpScale=.014;
  }
  if(gateStage){
    const grassMap=gateMeadow();
    material.onBeforeCompile=shader=>{
      shader.uniforms.meadow={value:grassMap};
      shader.vertexShader='varying vec2 gateXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n gateXZ=position.xz;');
      shader.fragmentShader='uniform sampler2D meadow;varying vec2 gateXZ;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        vec2 q=gateXZ;float distanceBack=smoothstep(7.,16.,-q.y);
        float roadHalf=mix(8.75,1.42,distanceBack);
        float bend=2.1*smoothstep(15.,32.,-q.y);
        vec3 turf=texture2D(meadow,q*.49).rgb;
        float mottling=texture2D(meadow,q*.115+vec2(.16,.79)).g;
        float edge=smoothstep(roadHalf-.42,roadHalf+.26,abs(q.x-bend)+.18*sin(q.y*1.75)+.56*mottling);
        edge=max(edge,max(smoothstep(11.,14.,q.y),smoothstep(27.,36.,-q.y)));
        diffuseColor.rgb=mix(diffuseColor.rgb,turf*(.93+.34*mottling),edge);`);
    };
    material.customProgramCacheKey=()=>'gate-grass-verge';
  }
  if(inGarden||village){
    let brush;
    if(village){
      brush=new T.TextureLoader().load(new URL('../assets/textures/road-brushwork.png',import.meta.url).href);
      brush.wrapS=brush.wrapT=T.RepeatWrapping;brush.anisotropy=8;
    }
    material.onBeforeCompile=shader=>{
      if(brush)shader.uniforms.streetBrush={value:brush};
      shader.vertexShader='varying vec2 groundXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n groundXZ=(modelMatrix*vec4(position,1.)).xz;');
      shader.fragmentShader=`${village?'uniform sampler2D streetBrush;':''}
        varying vec2 groundXZ;
        float groundHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
        float groundNoise(vec2 p){
          vec2 i=floor(p), f=fract(p);f=f*f*(3.-2.*f);
          return mix(mix(groundHash(i),groundHash(i+vec2(1,0)),f.x),mix(groundHash(i+vec2(0,1)),groundHash(i+1.),f.x),f.y);
        }\n`+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
          vec2 q=groundXZ;float big=groundNoise(q*.43),small=groundNoise(q*2.7),grain=groundNoise(q*23.);
          float grass=smoothstep(4.15,6.65,abs(q.x-.56*sin(q.y*.27))+1.7*big);
          float distanceGrass=smoothstep(11.,18.,abs(q.y));
          grass=max(grass,distanceGrass*smoothstep(1.0,2.4,abs(q.x-1.15*sin(q.y*.39))+big));
          ${village?`float cart=abs(q.x-.42*sin(q.y*.22));
            vec2 uv=vec2(.26*q.x+.06*q.y,.27*q.y-.045*q.x);
            float grit=texture2D(streetBrush,uv).r;
            float bed=.68*big+.27*small+.05*grain;
            float dust=1.-smoothstep(2.80,3.95,cart+(bed-.5)*2.65);
            dust*=.88+.12*smoothstep(.31,.51,bed);
            float rut=1.-smoothstep(.035,.16,abs(cart-1.04+.05*sin(q.y*.79)));
            vec3 earth=mix(vec3(.385,.218,.128),vec3(.59,.375,.238),bed);
            earth*=.86+.21*grit+.095*grain-.11*rut*(.4+.6*small);
            diffuseColor.rgb=mix(diffuseColor.rgb,earth,dust);`:
          `float rim=length((q-vec2(4.4,5.6))/vec2(3.35,3.05));
            grass=max(grass,1.-smoothstep(1.02,1.52,rim-.13*small));`}
          vec3 turf=mix(vec3(.14,.204,.093),vec3(.37,.409,.197),big)*(.87+.21*small+.065*grain);
          diffuseColor.rgb=mix(diffuseColor.rgb,turf,grass);
        `);
      if(inGarden)shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',
        'vec3 turfNormal=normal;\n#include <normal_fragment_maps>\nnormal=normalize(mix(normal,turfNormal,grass));');
    };
    material.customProgramCacheKey=()=>stage+'-wayside';
  }
  const floor=new T.Mesh(geo,material);
  floor.position.y=-.018;floor.receiveShadow=true;floor.name='Hand-laid paving';scene.add(floor);
}

function crate(k,g,x,z,y=0,size=.73) {
  const frame=k.mat(0xa3744e,'wood'),board=k.mat(0x926340,'wood'),nail=k.mat(0x5d514c,'metal');
  const b=k.group(x,z,.11*Math.sin(x*2),y,g);
  k.box(b,0,size*.48,0,size,size*.96,size*.84,board);
  for(const side of [-1,1]){
    const zz=side*size*.435;
    for(const xx of [-.45,.45])k.box(b,xx*size,size*.5,zz,.067*size,size,.06,frame);
    for(const yy of [.07,.92])k.box(b,0,yy*size,zz,size,.095*size,.058,frame);
    const brace=k.box(b,0,.5*size,zz,1.19*size,.072*size,.066,frame);brace.rotation.z=.69;
    for(let i=-1;i<=1;i++)k.box(b,i*size*.20,size*.99,0,.014,.01,size*.78,nail);
  }
}

function barrel(k,g,x,z,height=.93,angle=0) {
  const r=height*.36,b=k.group(x,z,angle,0,g);
  const stave=k.mat(0xb17b4c,'wood'),iron=k.mat(0x5b5354,'metal');
  const profile=[[.82,.015],[.95,.12],[1,.48],[.97,.78],[.86,.985]].map(([a,y])=>new T.Vector2(a*r,y*height));
  k.mesh(b,new T.LatheGeometry(profile,16),stave);
  k.cylinder(b,0,height*.98,0,r*.86,r*.86,.035,stave,16);
  for(const [y,radius] of [[.14,.96],[.76,.986],[.94,.9]])k.cylinder(b,0,height*y,0,r*radius+.006,r*radius+.006,height*.033,iron,16);
}

function torii(k,x,z,scale=1){
  const g=k.group(x,z),red=k.mat(0xa94f43,'wood'),cap=k.mat(0x464757),stone=k.mat(0x918787);g.scale.setScalar(scale);
  for(const sx of [-1.65,1.65]){k.cylinder(g,sx,1.58,0,.14,.19,3.18,red);k.cylinder(g,sx,.17,0,.23,.24,.34,stone);}
  k.box(g,0,2.73,0,4.23,.20,.25,red);k.box(g,0,3.18,0,4.54,.28,.36,red);k.box(g,0,2.98,0,.17,.32,.18,red);
  k.box(g,0,3.37,0,4.68,.16,.46,cap);
  for(const s of [-1,1]){const tip=k.box(g,s*2.47,3.41,0,.32,.15,.44,cap);tip.rotation.z=s*.26;}
}

function lanternStone(k,x,z,scale=1){
  const g=k.group(x,z),s=k.mat(0x9e9c8c),edge=k.mat(0x828a7e),light=k.mat(0xffdb93);g.scale.setScalar(scale);
  k.cylinder(g,0,.11,0,.42,.47,.22,edge,8);k.cylinder(g,0,.27,0,.23,.39,.15,s,8);
  k.cylinder(g,0,.65,0,.145,.17,.72,s,8);k.cylinder(g,0,1.02,0,.34,.16,.19,s,8);k.box(g,0,1.14,0,.58,.09,.58,s);k.box(g,0,1.33,0,.39,.36,.39,light);
  for(const u of [-1,1])for(const v of [-1,1])k.box(g,u*.212,1.34,v*.212,.074,.39,.074,edge);
  const e=k.cylinder(g,0,1.60,0,.39,.57,.15,edge,4);e.rotation.y=Math.PI/4;
  const f=k.cylinder(g,0,1.73,0,.11,.39,.15,s,4);f.rotation.y=.25*Math.PI;k.cylinder(g,0,1.86,0,.065,.12,.15,s,9);
}

function villageStreetEdges(k){
  const rnd=randomSource(556),count=51;
  const shades=[0x819251,0x839852,0xa0a562,0x62795b,0x647d54,0x99a154].map(c=>k.mat(c));
  const stone=[0xb3aaa2,0x999297,0xaaa49a].map(c=>k.mat(c));
  for(let i=0;i<count;i++){
    const s=i%2?1:-1;
    let x=s*(5.15+rnd()*4.3),z=(rnd()-.5)*33;
    if(Math.abs(x)>6.9&&Math.abs(z)<6)continue;
    const size=.10+rnd()*.39;
    if(i%4===0){const m=k.mesh(k.root,new T.IcosahedronGeometry(1,0),stone[i%3],x,.12*size,z);m.scale.set(size*1.7,size*.73,size*1.15);m.rotation.y=rnd()*tau;}
    else for(let j=0;j<4;j++){const a=rnd()*tau,q=k.mesh(k.root,new T.ConeGeometry(.048+rnd()*.025,.17+size*.58,3),shades[(i+j)%6],x+.05*Math.cos(a),size*.19,z+.05*Math.sin(a));q.rotation.set(.50*Math.sin(a),a,.53*Math.cos(a));}
  }
}

// Irregular, gently terraced profiles give the castle a real wooded hill. The
// meadow contours overlap at ground level and carry through the reverse view.
function hills(k,stage){
  const garden=stage==='sakura-garden',villageStage=stage==='village',night=stage==='palace-courtyard';
  const sites=garden?[[0,26,15,11,2.5],[-14,14,10,8,2.0],[16,13,10,11,2.4],[11,-20,14,9,3],[-13,-16,11,11,2.7]]:
    villageStage?[[-6,37,16,12,3.4],[15,32,9,7,2.4],[-22,13,8,12,2.6],[23,-13,11,11,3.0],[-9,-29,18,10,3.7]]:
    night?[[0,32,10.6,8,1.6],[-13.1,37.2,10,8.4,1.65],[17,19,10,9,2.6],[-15,-20,12,10,3.3]]:
    [[14.8,27.5,13,12,2.9],[-12,21,10,9,2.7],[12,-15,14,11,2.4],[-14,-19,13,10,2.6],[.4,-43,24,11,3.2]];
  const hillside=new T.MeshStandardMaterial({vertexColors:true,roughness:1});
  if(garden){
    hillside.name='Garden foothills';
    const meadow=new T.TextureLoader().load(new URL('../assets/textures/road-brushwork.png',import.meta.url).href);
    meadow.wrapS=meadow.wrapT=T.RepeatWrapping;meadow.anisotropy=4;
    hillside.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec2 gardenSlope;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n gardenSlope=position.xz;');
      shader.uniforms.meadowPaint={value:meadow};
      shader.fragmentShader='uniform sampler2D meadowPaint;varying vec2 gardenSlope;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec2 q=gardenSlope;
        float m=sin(q.x*2.2+sin(q.y*1.3))*sin(q.y*1.6+q.x*.65);
        float fine=texture2D(meadowPaint,q*.32).r*2.-1.;
        diffuseColor.rgb*=vec3(.80,.88,.76)*(.94+.045*m+.15*fine);
        float bend=smoothstep(16.,28.,q.y);
        float lane=abs(q.x+.75+5.8*bend-.65*sin(bend*5.8));
        float gravel=(1.-smoothstep(.56,1.06,lane+.07*m))*smoothstep(16.,18.,q.y)*(1.-smoothstep(27.,30.,q.y));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.45,.39,.31)*(.96+.08*fine),gravel);
      `);
    };
  }
  if(stage==='castle-gates'||night){
    hillside.name=night?'Courtyard foothills':'Gate foothills';
    const texture=gateMeadow();
    hillside.onBeforeCompile=shader=>{
      shader.uniforms.meadow={value:texture};
      shader.vertexShader='varying vec2 gateXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n gateXZ=position.xz;');
      shader.fragmentShader='uniform sampler2D meadow;varying vec2 gateXZ;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec3 grass=texture2D(meadow,gateXZ*.49).rgb;
        float mottling=texture2D(meadow,gateXZ*.115+vec2(.16,.79)).g;
        diffuseColor.rgb=grass*(.83+.32*mottling)*mix(vec3(.94),diffuseColor.rgb*2.3,.18);
      `);
    };
  }
  if(villageStage){
    hillside.name='Village foothills';
    hillside.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec2 hillXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n hillXZ=position.xz;');
      shader.fragmentShader='varying vec2 hillXZ;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        float rise=smoothstep(21.,34.,hillXZ.y);
        float lane=abs(hillXZ.x+4.9*rise-.70*sin(5.9*rise));
        float grain=sin(hillXZ.y*12.+hillXZ.x*3.)*sin(hillXZ.x*9.-hillXZ.y*1.8);
        float path=smoothstep(21.,23.,hillXZ.y)*(1.-smoothstep(34.,35.,hillXZ.y))*
          (1.-smoothstep(.65,1.32,lane+grain*.085));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.53,.34,.23)*(.93+.07*grain),path);
      `);
    };
  }
  function heightAt(x,z){
    let ground=-.035;
    for(const [idx,[cx,cz,w,d,h]] of sites.entries()){
      const u=(x-cx)/w,v=(z-cz)/d,a=Math.atan2(v,u),extent=1+.078*Math.sin(a*5+.78*idx)+.04*Math.cos(a*7+.8);
      ground=Math.max(ground,h*(1-T.MathUtils.smoothstep(Math.hypot(u,v)/extent,.24,1))-.095);
    }
    return ground;
  }
  for(const [idx,[x,z,w,d,h]] of sites.entries()){
    const p=[],colors=[],uv=[],tris=[],rows=7,cols=29;
    const lo=new T.Color(garden?0x94a777:0x829570),hi=new T.Color(garden?0xbfc19a:0xb4b88f),color=new T.Color();
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const a=tau*(i%cols)/cols,v=j/rows,edge=1+.078*Math.sin(a*5+.78*idx)+.04*Math.cos(a*7+.8);
      const height=h*(1-T.MathUtils.smoothstep(v,.24,1))-.095;
      p.push(x+w*v*edge*Math.cos(a),height+.09*v*Math.sin(a*7+j),z+d*v*edge*Math.sin(a));uv.push(v,i/cols);
      color.copy(lo).lerp(hi,.45+.19*Math.sin(a*2+idx)+.16*Math.sin(j*.79+a*5));colors.push(color.r,color.g,color.b);
      if(j<rows&&i<cols){const n=j*(cols+1)+i;tris.push(n,n+1,n+cols+1,n+1,n+cols+2,n+cols+1);}
    }
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(tris);geo.computeVertexNormals();k.mesh(k.root,geo,hillside);
  }
  if(night)approachBank(k,hillside);
  return heightAt;
}

function shrubs(k,stage){
  const garden=stage==='sakura-garden',villageStage=stage==='village',rng=randomSource(874);
  if(!garden&&!villageStage)return;
  const anchor= garden ? [[4.0,.96,.55],[6.6,1.6,.68],[7.98,4.5,.99],[6.8,8.9,.86],[2.1,9.2,.68],[-4.95,4,.55],[-5.35,.9,.65],[5.8,-4.4,.7],[-6,-5.5,.75],[2.18,13.8,.70],[-3.72,14.4,.69]]:
    [[6.05,7.9,.59],[-6.9,6.15,.65],[-7.3,9.9,.87],[-6.8,10.78,.73],[9.4,8.33,.90],
     [9.85,8.6,.74],[5.6,15.75,.47],[-5.64,12.50,.70],[4.1,18.4,.72],[-4.9,20.3,.82],
     [-5.7,-12.15,.64],[5.50,-4.57,.54]];
  for(const [i,[x,z,s]] of anchor.entries()){
    const bush=shrubSprays(611+i*47,i%3);bush.scale.set(s*1.18,s,s);bush.position.set(x,0,z);bush.rotation.y=rng()*tau;k.root.add(bush);
    if(garden&&i%2===0)for(let n=0;n<16;n++){
      const a=rng()*tau,r=s*(.23+.48*rng());
      const blossom=k.mesh(k.root,new T.IcosahedronGeometry(1,0),k.mat([0xcf8096,0xebbbbf,0xac6d89][n%3]),x+r*Math.cos(a),s*(.37+.23*rng()),z+r*Math.sin(a));blossom.scale.set(.067,.048,.066);
    }
  }
}

function village(k){
  const s=villageSurfaces(k);
  // Leave a full courtyard on each side: the well and its cherry share the
  // eastern one, the dyer's garden sits between the two western shops.
  const houses=[
    [8.5,-8.8,6.35,4.05,2.85,1.31,1], [8.5,-.8,5.85,3.85,3.04,1.38,0],
    [8.1,15.85,5.75,4.10,3.97,1.39,5], [9.25,23.95,6.20,4.2,2.85,1.36,4],
    [-8.15,-7.65,5.85,3.85,2.57,1.20,2], [-8.3,1.40,6.60,4.20,2.90,1.43,1],
    [-8.35,16.20,5.90,3.65,2.69,1.22,0], [-9.10,23.95,5.65,3.75,2.86,1.30,4],
  ];
  for(const [x,z,width,depth,height,rise,kind] of houses)
    marketHouse(k,s,{x,z,rotation:Math.sign(x)*Math.PI/2+(kind===5?-.12:0),width,depth,height,rise,kind,accent:kind%2?k.blue:k.red});
  gardenFence(k,s,12.24,7.16,9.2);gardenFence(k,s,-12.05,8.87,8.35);
  marketWell(k,s,6.65,4.96);
  crate(k,k.root,-5.58,3.15);crate(k,k.root,-5.72,3.83,0,.84);crate(k,k.root,-5.72,3.83,.81,.55);
  for(const [x,z,h] of [[5.94,.93,.97],[5.76,.34,.74],[-5.60,-.75,.9],[5.52,12.37,.94],[-5.66,-6.0,.84]])barrel(k,k.root,x,z,h);
  // Low garden enclosures leave the trunks visible from the fighting street.
  for(const [x,z,length] of [[-6.07,9.01,5.5],[5.44,20.64,2.25],[-6.25,19.95,1.85]]){
    const fence=k.group(x,z,Math.PI/2);
    const posts=Math.ceil(length/1.55);
    for(let i=0;i<=posts;i++)k.box(fence,length*(i/posts-.5),.40,0,.10,.82,.095,s.joinery);
    for(const y of [.25,.61])k.box(fence,0,y,0,length,.063,.080,s.sill);
  }
  torii(k,0,21.9,1.20);k.standard(k.root,-2.85,21.5,-1,k.red,2.75);k.standard(k.root,2.85,21.5,1,k.blue,2.75);
  buildKeep(k.scene,()=>3.3,new T.Vector3(-6,0,37));
}

function garden(k,soil){
  const pool=koiGarden(k.scene,k,soil);
  lanternStone(k,2.25,8.75,1.12);lanternStone(k,7.7,3.5,.94);lanternStone(k,-5.75,1.9,.93);
  lanternStone(k,4.48,-9.75,.90);
  teaPavilion(k);gardenGate(k);
  gardenBorders(k,soil);
  const x=-6.5,z=26.9,base=Math.max(soil(x,z),0),g=k.group(x,z,.06,base);
  const stone=k.mat(0x878e82),rim=k.mat(0x69796e);
  k.box(g,0,.14,0,.98,.30,.96,stone);k.box(g,0,.33,0,.81,.14,.79,rim);
  for(let j=0;j<4;j++){
    const y=.4+j*.43,w=1.05-.143*j;
    k.box(g,0,y+.12,0,w*.41,.26,w*.40,stone);
    const roof=k.cylinder(g,0,y+.32,0,w*.32,w*.72,.16,rim,4);roof.rotation.y=Math.PI/4;
    k.box(g,0,y+.403,0,w*.44,.044,w*.44,stone);
  }
  k.cylinder(g,0,2.19,0,.045,.11,.28,stone,12);
  return pool;
}

function gates(k){
  palaceGateScenery(k);
  torii(k,0,-14.5,1.17);buildKeep(k.scene,()=>2.09,new T.Vector3(14.8,0,27));
}

const treeSites={
  village:[[9.65,9.46,1.12,14],[-8.64,8.92,1.02,73],[4.2,29.65,1.06,281],[-8.1,30.6,1.00,171],[6.35,-16.65,.99,129],[-7.70,-15.98,1.07,257],[14.3,18.2,.88,139]],
  'sakura-garden':[[7.1,3.0,1.24,14],[-5.46,3.71,1.05,73],[5.36,12.2,1.03,229],[9.3,-5.7,1.27,133],[-6.8,-7.4,1.33,72],[6.4,-12.4,1.28,176],[-3.5,-14.2,1.00,91],[8,17.1,1.04,199],[-10,19.2,.88,330],[-12,3.7,.86,127]],
  'castle-gates':[[7.9,3.3,1.17,14],[-9.4,-5.3,.87,190],[11.8,13.9,1.17,188],[-8,15.3,1.00,373]],
  'palace-courtyard':courtyardTrees,
};

export function buildChapterOutdoors(scene,composition,stageId,context){
  buildSky(scene,stageId);ground(scene,stageId);
  const k=new ChapterArchitecture(scene,stageId==='palace-courtyard'?1:stageId==='castle-gates'?.80:stageId==='sakura-garden'?.23:0);
  const land=hills(k,stageId);
  // Sample the rendered triangles before static batching. Small terraces matter
  // at a stepping stone or a trunk even when the analytic hill is close.
  const hillMeshes=k.root.children.filter(mesh=>['Village foothills','Garden foothills','Gate foothills','Courtyard foothills'].includes(mesh.material?.name));
  const ray=new T.Raycaster(),hits=[];
  ray.ray.direction.set(0,-1,0);
  function soil(x,z){
    if(!hillMeshes.length)return land(x,z);
    ray.ray.origin.set(x,8,z);hits.length=0;ray.intersectObjects(hillMeshes,false,hits);
    return Math.max(-.018,hits[0]?.point.y??-.018);
  }
  let pool;
  if(stageId==='village')village(k);
  else if(stageId==='sakura-garden')pool=garden(k,soil);
  else if(stageId==='castle-gates')gates(k);
  else palaceCourtyard(k,soil);
  shrubs(k,stageId);
  if(stageId==='castle-gates')gatePlanting(k,soil);
  else if(stageId==='village')villageStreetEdges(k);
  const updatePines=stageId==='village'?hillsidePines(scene,land):
    stageId==='castle-gates'?hillsidePines(scene,soil,[[-14,-21,3],[13,-20,3],[-21,4,2],[19,-5,2],[-9,22,3],[20,23,2],[-5,-39,3],[7,-41,3]]):
    stageId==='sakura-garden'?hillsidePines(scene,land,[
      [-15,23,3],[8.7,24,3],[18,12,3],[18,-1,2],[13,-24,3],[-15,-20,3],[-8,-24,2],[-17,-2,3]
    ]):null;
  const grove=treeSites[stageId].map(([x,z,scale,seed])=>{
    const tree=hillMeshes.length?createCherryTree(scene,x,z,scale,seed,soil,soil,34):createCherryTree(scene,x,z,scale,seed,land);
    tree.groundHeight=land;return tree;
  });
  k.seal('Architecture and scenery — '+stageId);
  const petals=driftingPetals(scene,grove,stageId==='palace-courtyard'?courtyardBlossoms:null);
  let time=0;
  return {
    update(dt,elapsed){time=elapsed;petals(dt,time);k.update(time);pool?.update(time);},
    updateView(camera){updatePines?.(camera);pool?.updateView(camera,context.renderer,time);}
  };
}

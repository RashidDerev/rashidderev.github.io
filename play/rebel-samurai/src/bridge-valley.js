import * as THREE from '../vendor/three.module.min.js';
import { randomSource } from './art.js';
import { BRIDGE } from './bridge-space.js';
import { LOOK } from './look.js';
import { shrubSprays } from './road-leafy-shrub.js';

const { lerp, smoothstep, clamp } = THREE.MathUtils;
const tau = Math.PI * 2;
const v = (x,y,z) => new THREE.Vector3(x,y,z);

function noise(x,z) {
  const ix=Math.floor(x), iz=Math.floor(z);
  const hash=(a,b)=>{
    let h=Math.imul(a,1597334677)^Math.imul(b,3812015801);
    h=Math.imul(h^(h>>>16),2246822519);
    return ((h^(h>>>13))>>>0)/4294967296;
  };
  const s=smoothstep(x-ix,0,1), t=smoothstep(z-iz,0,1);
  return lerp(lerp(hash(ix,iz),hash(ix+1,iz),s),lerp(hash(ix,iz+1),hash(ix+1,iz+1),s),t);
}

// The two landing spits narrow the stream directly under the end posts.
// As soon as it clears them the water opens out into low, rocky coves.
function banks(x) {
  const open=smoothstep(Math.abs(x),2.87,5.35);
  const bend=(1.52*Math.sin(x*.103)+.92*Math.sin(x*.213)) * open;
  return [bend-lerp(6.6,10.6+1.2*Math.sin(x*.14),open),
          bend+lerp(6.6,15.2+.86*Math.sin(x*.18+1),open)];
}
function support(x,z,sx,sz,rx,rz) {
  const r=Math.hypot((x-sx)/rx,(z-sz)/rz);
  return 1-smoothstep(r,.21,1);
}

function valleyFloor(composition) {
  const site=composition.castle, tree=composition.sakura;
  const islands=[[tree.x,tree.z,2.12,2.40,tree.y],[-6.15,4.4,1.80,1.90,.10]];
  return (x,z)=>{
    const [south,north]=banks(x);
    const coast=Math.max(z-north,south-z);
    const weather=noise(x*.081-4,z*.066)*.54+noise(x*.19,z*.15)*.16;
    const pasture=-.84+.34*Math.sin(x*.13+z*.06)+.24*Math.cos(z*.26-x*.043)+.65*weather;
    const sideHills=1.65*smoothstep(Math.abs(x),9,27)*(.1+.9*noise(x*.043,z*.048));
    let dry=pasture+sideHills;
    // An open low meadow in front of the central rise keeps both the path
    // and the base of the keep visible beyond the level bridge landing.
    const hillDistance=Math.hypot((x-site.x)/1.28,z-site.z);
    const rise=1-smoothstep(hillDistance,3.5,13.5);
    dry=lerp(dry,site.y+.025,rise);
    let y=BRIDGE.waterY-1.7*(1-smoothstep(coast,-3.5,0));
    y=lerp(y,Math.max(BRIDGE.waterY+.23,dry),smoothstep(coast,0,2.7));
    // Earth meets the timber at the abutments. The banks beyond their
    // outer corners recede, leaving the current visible between the rails.
    const ramp=(1-smoothstep(Math.abs(x),3.24,4.6))*smoothstep(Math.abs(z),6.65,7.90);
    y=lerp(y,-.035,ramp*(1-smoothstep(Math.abs(z),8.10,12.8)));
    for (const [sx,sz,rx,rz,top] of islands) {
      const w=support(x,z,sx,sz,rx,rz);
      if(w>0)y=lerp(y,top-.18+.18*w,w);
    }
    return y - 13*smoothstep(Math.hypot(x,z),49,85);
  };
}

function groundTexture() {
  const random=randomSource(271), canvas=document.createElement('canvas');
  const size=384;canvas.width=canvas.height=size;
  const c=canvas.getContext('2d');
  c.fillStyle='#f3f1e7';c.fillRect(0,0,size,size);
  for(let i=0;i<1900;i++){
    const x=random()*size,z=random()*size,w=1.5+random()**2*19,h=.4+random()*2.3;
    c.fillStyle=i%4?'rgba(145,141,119,.16)':'rgba(255,254,247,.70)';
    for(const dx of x+w>size?[0,-size]:[0]){
      c.beginPath();c.moveTo(x+dx,z);c.lineTo(x+dx+w*.66,z-h);
      c.lineTo(x+dx+w,z-h*.5);c.lineTo(x+dx+w*.23,z+h*.4);c.fill();
    }
  }
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.anisotropy=4;return tex;
}

function pathOf(z,site) {
  if(z<=8)return 0;
  const t=clamp((z-8)/(site.z-8),0,1);
  return site.x*t*t*(3-2*t) + 3.22*Math.sin(t*Math.PI)**2 + .62*Math.sin(t*tau);
}
function elevations() {
  const positive=[];
  for(let i=0;i<117;){positive.push(i);i+=i<13?.45:i<37?.73:i<62?2.1:4.8;}
  return positive.slice(1).reverse().map(n=>-n).concat(positive);
}
function plantGround(scene,heightAt,composition) {
  const ticks=elevations(),size=ticks.length,positions=[],uv=[],colors=[],index=[],trail=[];
  const centers=ticks.map(z=>pathOf(z,composition.castle));
  const green=new THREE.Color(0x90945e),straw=new THREE.Color(0xb8a56a);
  const moss=new THREE.Color(0x74855f),sand=new THREE.Color(0xa99c83);
  const out=new THREE.Color();
  for(let i=0;i<size;i++)for(let j=0;j<size;j++){
    const x=ticks[j],z=ticks[i],y=heightAt(x,z);
    const sweep=noise(x*.17+.3,z*.12+.7),dark=noise(x*.08,z*.16);
    const fine=noise(x*.49,z*.33);
    out.copy(green).lerp(straw,.12+.81*sweep).lerp(moss,.45*smoothstep(dark, .42,.81));
    const shore=1-smoothstep(y,BRIDGE.waterY+.06,BRIDGE.waterY+.61);
    out.lerp(sand,shore*.88).multiplyScalar(.93+.115*fine);
    positions.push(x,y,z);uv.push(x*.32-z*.044,z*.29+x*.049);colors.push(out.r,out.g,out.b);trail.push(centers[i]);
    if(i&&j){const d=i*size+j,c=d-1,b=d-size,a=b-1;index.push(a,c,b,b,c,d);}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('trailCenter',new THREE.Float32BufferAttribute(trail,1));g.setIndex(index);g.computeVertexNormals();
  const mat=new THREE.MeshLambertMaterial({vertexColors:true,map:typeof document==='undefined'?null:groundTexture()});
  // Interpolating the path's centre rather than its coverage keeps its
  // painted edge continuous as the terrain triangles get larger in the distance.
  mat.onBeforeCompile=shader=>{
    shader.uniforms.trailEnd={value:composition.castle.z};
    shader.uniforms.earth={value:new THREE.Color(0xccac99)};
    shader.vertexShader='attribute float trailCenter;varying vec3 meadow;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nmeadow=vec3(position.xz,trailCenter);');
    shader.fragmentShader='uniform float trailEnd;uniform vec3 earth;varying vec3 meadow;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 meadowXZ=meadow.xy;
      float along=clamp((meadowXZ.y-7.8)/(trailEnd-7.8),0.,1.);
      float brush=sin(meadowXZ.y*1.35)*.041+sin(meadowXZ.y*3.7+meadowXZ.x*2.9)*.032;
      float halfWidth=mix(.94,.46,along)+brush;
      float edgeFade=1.-smoothstep(halfWidth*.88,halfWidth+.12,abs(meadowXZ.x-meadow.z));
      float sunDust=.98+.027*sin(meadowXZ.y*2.3+meadowXZ.x);
      diffuseColor.rgb=mix(diffuseColor.rgb,earth*sunDust,
        edgeFade*.91*smoothstep(7.65,8.03,meadowXZ.y)*(1.-smoothstep(trailEnd-.4,trailEnd+.2,meadowXZ.y)));`);
  };
  const surface=new THREE.Mesh(g,mat);surface.receiveShadow=true;surface.name='Brush-painted summer banks and castle path';scene.add(surface);
  // Sample the very same triangles that are drawn. The curved island profile
  // between grid points is higher than the sloping face beneath a tree root.
  const heights=g.attributes.position;
  function cellAt(coordinate) {
    let low=0, high=size-1;
    while(high-low>1){
      const mid=(low+high)>>1;
      if(coordinate<ticks[mid])high=mid;else low=mid;
    }
    return low;
  }
  return (x,z)=>{
    const column=cellAt(x),row=cellAt(z);
    const u=clamp((x-ticks[column])/(ticks[column+1]-ticks[column]),0,1);
    const v=clamp((z-ticks[row])/(ticks[row+1]-ticks[row]),0,1);
    const a=row*size+column,b=a+1,c=a+size,d=c+1;
    if(u+v<=1)return (1-u-v)*heights.getY(a)+u*heights.getY(b)+v*heights.getY(c);
    return (u+v-1)*heights.getY(d)+(1-u)*heights.getY(c)+(1-v)*heights.getY(b);
  };
}

function plantBatch(scene,name,geometry,material,items) {
  const mesh=new THREE.InstancedMesh(geometry,material,items.length),o=new THREE.Object3D();
  for(let i=0;i<items.length;i++){
    const [x,y,z,sx,sy,sz,rotation,color]=items[i];
    o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.rotation.y=rotation;o.updateMatrix();
    mesh.setMatrixAt(i,o.matrix);mesh.setColorAt(i,new THREE.Color(color));
  }
  mesh.name=name;mesh.receiveShadow=true;scene.add(mesh);
}

function reedBlades() {
  const rng=randomSource(391),p=[],colors=[];
  for(let i=0;i<10;i++){
    const a=i*2.40+rng()*.31,dx=Math.cos(a),dz=Math.sin(a);
    const r=.12*rng(), reach=.10+rng()*.24, w=.027+rng()*.031, h=.20+rng()*.42;
    const foot=v(r*dx,0,r*dz),left=foot.clone().add(v(w*dz,0,-w*dx)),right=foot.clone().add(v(-w*dz,0,w*dx));
    const vein=foot.clone().add(v(dx*.25*reach,h*.62,dz*.25*reach));
    const tip=foot.clone().add(v(dx*reach,h,dz*reach));
    for(const [a,b,c,shade] of [[left,right,vein,.67],[vein,right,tip,.85],[vein,tip,left,1.08]]){
      for(const v of [a,b,c]){p.push(v.x,v.y,v.z);colors.push(shade,shade,shade*.94);}
    }
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
}

function shoreDetails(scene,heightAt,composition) {
  const rng=randomSource(80012),stones=[],shrubs=[],leafyShrubs=[],tufts=[],waterRocks=[];
  const rockColors=[0x9892a1,0xaaa1a3,0xa59b9a,0x8e91a1,0xafa396];
  const leaves=[0x78885f,0x859463,0x8a945e,0x6b805e,0x929863];
  const reed=[0x829354,0x9d9e61,0xa5aa6c,0x88985a];
  const choose=palette=>palette[Math.floor(rng()*palette.length)];
  function clearPath(x,z,pad){
    return Math.abs(x)<3.68+pad&&Math.abs(z)<9.1+pad ||
      (z>7.4&&z<composition.castle.z+2&&Math.abs(x-pathOf(z,composition.castle))<1.35+pad) ||
      Math.hypot((x-composition.castle.x)*.88,z-composition.castle.z)<4.3+pad;
  }
  function blades(x,z,r,count){
    for(let i=0;i<count;i++){
      const a=rng()*tau,d=r*(.6+rng()*.87),xx=x+Math.cos(a)*d,zz=z+Math.sin(a)*d,y=heightAt(xx,zz);
      if(y<=BRIDGE.waterY+.11||clearPath(xx,zz,0))continue;
      const s=.28+.55*rng();tufts.push([xx,y-.022,zz,s,s*(.67+rng()*.27),s,rng()*tau,choose(reed)]);
    }
  }
  function rock(x,z,size,aspect,wet=false) {
    if(clearPath(x,z,size*.62))return;
    const h=heightAt(x,z),sy=size*aspect, yaw=rng()*tau;
    const y=wet?Math.max(BRIDGE.waterY-sy*.34,h+sy*.18):h+sy*.25;
    const sx=size*(.84+.32*rng()),sz=size*(.70+.27*rng());
    stones.push([x,y,z,sx,sy,sz,yaw,choose(rockColors)]);
    if(wet && y-sy<BRIDGE.waterY && y+sy*.87>BRIDGE.waterY)waterRocks.push([x,z,sx,sz,yaw]);
  }
  function outcrop(x,z,s){
    rock(x,z,s,.66,heightAt(x,z)<BRIDGE.waterY);
    for(let i=0;i<3;i++){
      const a=rng()*tau,d=s*(.58+.69*rng()),xx=x+Math.cos(a)*d,zz=z+Math.sin(a)*d;
      rock(xx,zz,s*(.20+.43*rng()),.62,heightAt(xx,zz)<BRIDGE.waterY);
    }
    blades(x,z,s,5);
  }
  for(let i=0;i<110;i++){
    const x=(rng()-.5)*98, edges=banks(x),sign=i%2?1:-1;
    const z=edges[i%2]+sign*(rng()-.27)*7.4;
    outcrop(x,z,.30+.89*rng()**1.5);
  }
  const sx=composition.sakura.x,sz=composition.sakura.z;
  for(const [x,z,s] of [[sx+1.13,sz+.90,.85],[sx-.87,sz+1.07,.56],[sx-.75,sz-.88,.55],
    [sx+1.55,sz-.68,.92],[-6.84,5.65,.92],[-5.67,3.0,.51],[-8.13,-1.85,.73],[7.3,6.5,.59]]){
    outcrop(x,z,s);
  }
  // Rounded groups of undergrowth give the grass banks a darker wooded edge.
  function thicket(x,z,s) {
    if(heightAt(x,z)<BRIDGE.waterY+.20 || clearPath(x,z,s*.75) || Math.hypot(x,z)<9.5)return;
    const close=Math.hypot(x,z)<27;
    for(let j=0;j<5;j++){
      const a=rng()*tau,d=j?s*(.35+.55*rng()):0,xx=x+Math.cos(a)*d,zz=z+Math.sin(a)*d;
      const size=j?s*(.39+.31*rng()):s*.88;
      const h=size*(.53+.30*rng()),angle=rng()*tau,color=choose(leaves),ground=heightAt(xx,zz);
      if(close){
        // Cutout shoots break up the low silhouette of waterside thickets.
        // Three staggered sprays per group share one mesh and the wayside leaf atlas.
        if(j<3)leafyShrubs.push([xx,ground-.015,zz,size*.98,h*1.02,size*.84,angle,j===0?0xf3eedb:0xeceede]);
      }else {
        shrubs.push([xx,ground+size*.29,zz,size,h,size*.78,angle,color]);
      }
    }
    blades(x,z,s*.88,4);
  }
  for(let i=0;i<146;i++)thicket((rng()-.5)*105,(rng()-.5)*98,.42+rng()**1.4*1.56);
  const borders=[[6.1,17.9,1.05],[-6.75,15.45,.91],[11.3,20.5,1.55],[-11.7,16.35,1.31],
    [composition.castle.x+6.65,composition.castle.z-5.5,1.35],
    [composition.castle.x-6,composition.castle.z-4.25,1.07]];
  for(const [x,z,s] of borders){
    thicket(x,z,s);
    thicket(x+s*1.23,z+s*.35,s*.52);
    outcrop(x-s*1.19,z-.78,s*.70);
    blades(x,z,s*1.22,8);
  }
  for(let i=0;i<420;i++){
    const x=(rng()-.5)*68,z=(rng()-.5)*62;
    if(Math.abs(x)<10||heightAt(x,z)>BRIDGE.waterY+.13)blades(x,z,.42,2);
  }
  for(const [x,z,s] of [[10.5,13.7,.97],[9.1,15.55,.53],[-6.3,13.1,.84],[-5.15,11.8,.45]])outcrop(x,z,s);
  const granite=new THREE.IcosahedronGeometry(1,1),pos=granite.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),r=.91+.19*noise(x*6.3+14,z*5.4+y*1.5);
    pos.setXYZ(i,x*r+.14*y,Math.min(.79,y)*r,z*r);
  }
  granite.computeVertexNormals();
  plantBatch(scene,'Rounded pink granite outcrops',granite,new THREE.MeshLambertMaterial({flatShading:true}),stones);
  plantBatch(scene,'Dappled dwarf trees on the hillside',new THREE.IcosahedronGeometry(1,1),new THREE.MeshLambertMaterial(),shrubs);
  const spray=shrubSprays(528,2);
  plantBatch(scene,'Low leafy thickets beside the bridge',spray.geometry,spray.material,leafyShrubs);
  // Keep the tallest blades beside the root flare, clear of its bark.
  const openTufts=tufts.filter(([x,,z])=>Math.hypot(x-sx,z-sz)>1.07 && Math.hypot(x+6.15,z-4.4)>.72);
  plantBatch(scene,'Painted blades beside the river',reedBlades(),new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}),openTufts);
  return waterRocks;
}

// World-coordinate washes keep the reflected sky and the depth of the channel
// independent of camera rotation. Only the fine crests travel downstream.
function waterSurface(scene,heightAt,tree,clock) {
  const xs=elevations(),p=[],depth=[],ix=[],rows=47;
  for(let i=0;i<xs.length;i++){
    const x=xs[i],[lo,hi]=banks(x);
    for(let j=0;j<rows;j++){
      const z=lerp(lo-1.0,hi+1.0,j/(rows-1));
      p.push(x,BRIDGE.waterY,z);depth.push(BRIDGE.waterY-heightAt(x,z));
      if(i&&j){const d=i*rows+j,c=d-1,b=d-rows,a=b-1;ix.push(a,b,c,b,d,c);}
    }
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  geo.setAttribute('bedDepth',new THREE.Float32BufferAttribute(depth,1));geo.setIndex(ix);
  const uniforms={
    time:clock, sunDir:{value:v(...LOOK.sunlight.offset).normalize()},
    cherry:{value:new THREE.Vector2(tree.x,tree.z)},
    chalk:{value:new THREE.Color(0x99babf)}, deep:{value:new THREE.Color(0x386b86)},
    sand:{value:new THREE.Color(0x759e95)}, rock:{value:new THREE.Color(0x54737a)},
    sky:{value:new THREE.Color(0x8ba9bd)}, blossom:{value:new THREE.Color(0xaf949f)},
  };
  const mat=new THREE.ShaderMaterial({uniforms,
    vertexShader:`attribute float bedDepth;varying float depth;varying vec3 P;
      void main(){P=(modelMatrix*vec4(position,1.)).xyz;depth=bedDepth;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
    fragmentShader:`uniform float time;uniform vec3 sunDir,chalk,deep,sand,rock,sky,blossom;
      uniform vec2 cherry;varying float depth;varying vec3 P;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float wash(vec2 p){
        vec2 k=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(k),hash(k+vec2(1,0)),f.x),mix(hash(k+vec2(0,1)),hash(k+1.),f.x),f.y);
      }
      // Each row has irregular lengths, broken tips and its own normal:
      // the visible strokes stay horizontal as the stream curves past shore.
      float glint(vec2 p){
        vec2 cell=floor(p);float q=hash(cell);vec2 f=fract(p)-.5;
        f.y-=(q-.5)*.54+.09*sin(f.x*5.+q*9.);
        float lens=1.-abs(f.x)*2.;float w=.027+.12*max(0.,lens);
        return smoothstep(-.11,.15,lens)* (1.-smoothstep(w*.26,w+fwidth(f.y)*.65,abs(f.y))) * smoothstep(.39,.88,q);
      }
      float reflectedCrown(vec2 point,vec2 center,vec2 radius) {
        float r=length((point-center)/radius);
        return 1.-smoothstep(.65,1.13,r);
      }
      void main(){
        vec2 xz=P.xz;float dist=distance(cameraPosition,P);
        float cloud=wash(xz*vec2(.29,.70)+vec2(-time*.062,2.6));
        float fill=smoothstep(.04,1.52,max(depth,0.));
        vec3 pigment=mix(sand,deep,fill*.81);
        pigment=mix(pigment,rock,(1.-fill)*(.11+.26*wash(xz*2.2)));
        float broad=wash(xz*vec2(.47,.98));
        pigment*=.85+.17*broad;
        float a=sin(xz.x*.91+xz.y*2.06-time*.64+cloud*3.);
        float b=sin(xz.x*1.22-xz.y*1.74-time*.51);
        vec3 normal=normalize(vec3(.018*a+.011*b,1.,.036*b+.013*a));
        vec3 eye=normalize(cameraPosition-P),ray=reflect(-eye,normal);
        float grazing=pow(1.-max(dot(eye,normal),0.),2.);
        pigment=mix(pigment,sky,(.08+.31*grazing)*(.56+.44*cloud));
        // A handful of irregular pools of reflected light give the open
        // surface larger shapes between the isolated crests.
        float skyWash=wash(xz*vec2(.58,1.44)+vec2(-time*.058,.17*a))+.12*broad;
        pigment=mix(pigment,sky,.25*smoothstep(.47,.58,skyWash));
        // Break the tree's pink reflection into short horizontal brush strokes.
        vec2 reflected=xz+ray.xz*min(85.,4.22/max(ray.y,.035));
        reflected+=vec2(.57*a,.31*b);
        float pink=max(reflectedCrown(reflected,cherry,vec2(3.45,2.85)),
                       reflectedCrown(reflected,vec2(-6.15,4.4),vec2(2.98,2.5)));
        pigment=mix(pigment,blossom,.37*pink*(.45+.55*cloud));
        vec2 samplePos=xz*vec2(.94,2.33)+vec2(-time*.22, .39*a+.33*b);
        float marks=glint(samplePos)*smoothstep(.30,.65,broad)*(1.-smoothstep(21.,58.,dist));
        float pebbledEdge=1.-smoothstep(.06,.49,max(depth,0.));
        float sunPath=pow(max(dot(ray,sunDir),0.),31.);
        pigment=mix(pigment,chalk,marks*(.31+.21*cloud)+pebbledEdge*.14*(.2+.8*cloud));
        pigment+=vec3(.52,.41,.24)*sunPath*(.10+.64*marks);
        vec2 bridgeShadow=xz+sunDir.xz*(abs(P.y)/sunDir.y);
        float shade=(1.-smoothstep(3.,3.95,abs(bridgeShadow.x)))*(1.-smoothstep(7.7,9.0,abs(bridgeShadow.y)));
        pigment*=mix(vec3(1.),vec3(.69,.77,.84),shade);
        pigment=mix(pigment,sky,smoothstep(36.,102.,dist)*.60);
        gl_FragColor=vec4(pigment,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const water=new THREE.Mesh(geo,mat);water.name='Cloud-washed turquoise river';scene.add(water);
}

function stoneRipples(scene,waterRocks,clock) {
  const rng=randomSource(77256),p=[],drift=[],phase=[],indices=[];
  for(const [x,z,sx,sz,yaw] of waterRocks){
    const bands=sx>.55?2:1;
    for(let j=0;j<bands;j++){
      const start=-1.22+rng()*.45,arc=1.7+rng()*1.02,t=rng()*tau;
      const spread=1.13+j*.32;
      for(let k=0;k<=10;k++){
        const u=k/10,angle=start+arc*u,w=(.018+.035*sx)*Math.sin(Math.PI*u);
        for(const side of [-1,1]){
          const dx=Math.cos(angle)*(spread*sx+side*w),dz=Math.sin(angle)*(spread*sz+side*w);
          p.push(x+dx*Math.cos(yaw)+dz*Math.sin(yaw),BRIDGE.waterY+.006,z-dx*Math.sin(yaw)+dz*Math.cos(yaw));
          drift.push(dx*.047,dz*.047);phase.push(t);
        }
        if(k){const d=p.length/3-1;indices.push(d-3,d-1,d-2,d-2,d-1,d);}
      }
    }
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('swell',new THREE.Float32BufferAttribute(drift,2));g.setAttribute('beat',new THREE.Float32BufferAttribute(phase,1));g.setIndex(indices);
  const material=new THREE.MeshBasicMaterial({color:0xabc5c6,transparent:true,opacity:.60,depthWrite:false,side:THREE.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.uniforms.waterClock=clock;
    shader.vertexShader='attribute vec2 swell;attribute float beat;uniform float waterClock;varying float shimmer;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      float ripplePhase=waterClock*.87+beat;transformed.xz+=swell*sin(ripplePhase);shimmer=.4+.6*(.5+.5*cos(ripplePhase));`);
    shader.fragmentShader='varying float shimmer;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=shimmer;');
  };
  const ripples=new THREE.Mesh(g,material);ripples.name='Broken wake lines around stones';scene.add(ripples);
}

export function buildBridgeValley(scene,composition) {
  const terrainHeight=valleyFloor(composition), clock={value:0};
  const soilHeight=plantGround(scene,terrainHeight,composition);
  const wetStones=shoreDetails(scene,terrainHeight,composition);
  waterSurface(scene,terrainHeight,composition.sakura,clock);
  stoneRipples(scene,wetStones,clock);
  return {terrainHeight,soilHeight,update(dt,time){clock.value=time;}};
}

import * as THREE from '../vendor/three.module.min.js';
import { randomSource } from './art.js';

const plaster=0xf0e3d4, trim=0xd7c8c7, recess=0x4d5264;
const tile=0x5e6a85, verge=0x556077, underside=0x444e61, crest=0x81899b;

class CastleMesh {
  constructor(litWindows=null) {
    this.points=[];this.colors=[];this.indices=[];this.color=new THREE.Color();
    this.litWindows=litWindows;
  }
  face(points,tone) {
    const first=this.points.length/3,c=this.color.setHex(tone);
    for(const p of points) {this.points.push(...p);this.colors.push(c.r,c.g,c.b);}
    for(let i=1;i<points.length-1;i++)this.indices.push(first,first+i,first+i+1);
  }
  box(x,y,z,w,h,d,tone) {
    const x0=x-w/2,x1=x+w/2,y1=y+h,z0=z-d/2,z1=z+d/2;
    const a=[x0,y,z0],b=[x1,y,z0],c=[x1,y,z1],d0=[x0,y,z1];
    const A=[x0,y1,z0],B=[x1,y1,z0],C=[x1,y1,z1],D=[x0,y1,z1];
    for(const face of [[a,A,B,b],[b,B,C,c],[c,C,D,d0],[d0,D,A,a],[A,D,C,B],[a,b,c,d0]])this.face(face,tone);
  }
  finish(root,material) {
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(this.points,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    geometry.setIndex(this.indices);geometry.computeVertexNormals();
    const mesh=new THREE.Mesh(geometry,material??new THREE.MeshStandardMaterial({
      vertexColors:true,roughness:.91,side:THREE.DoubleSide,
    }));
    mesh.name='Ishigaki walls, plaster gables and ceramic roofs';
    mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);
  }
}

// Each wall, roof facet and sloping stone course uses the same walk around its perimeter.
function perimeter(side,u,w,d) {
  if(side===0)return [-w+2*w*u,-d];
  if(side===1)return [w,-d+2*d*u];
  if(side===2)return [w-2*w*u,d];
  return [-w,d-2*d*u];
}
function addHeight(p,height) {return [p[0],p[1]+height,p[2]];}

function foundation(batch,random) {
  const y0=-.55,top=2.68;
  const shell=(side,u,y,out=0)=>{
    const taper=(top-y)/(top-y0),bow=taper*(.65+.35*taper);
    const [x,z]=perimeter(side,u,3.22+.89*bow+out,2.67+.82*bow+out);
    return [x,y,z];
  };
  const palette=[0xa4a3aa,0x999aa8,0xa5a2a9,0x9598a6,0x9c9da8,0xafa9ac];
  const rows=6;
  for(let side=0;side<4;side++) {
    for(let j=0;j<rows;j++) {
      const cuts=[0],count=(side%2?6:8)+j%2;
      for(let k=1;k<count;k++)cuts.push((k+(random()-.5)*.52)/count);
      cuts.push(1);
      const low=y0+(top-y0)*j/rows+.009,high=low+(top-y0)/rows-.018;
      batch.face([shell(side,0,low-.011,-.006),shell(side,0,high+.011,-.006),
        shell(side,1,high+.011,-.006),shell(side,1,low-.011,-.006)],0x808593);
      for(let k=1;k<cuts.length;k++) {
        const a=cuts[k-1]+.0011,b=cuts[k]-.0011,hip=Math.min(.019,(b-a)*.12),out=.015+random()*.013;
        const color=palette[Math.floor(random()*palette.length)];
        batch.face([shell(side,a+hip,low,out),shell(side,a,low+.071,out),shell(side,a+.002,high-.063,out),
          shell(side,a+hip,high,out),shell(side,b-hip*.7,high,out),shell(side,b,high-.085,out),
          shell(side,b-.002,low+.052,out),shell(side,b-hip,low,out)],color);
      }
    }
  }
  batch.box(0,top-.03,0,6.54,.13,5.46,0xb0a9ad);
}

function roof(batch,x,z,y,w,d,h) {
  // A curved hip roof rises from a wide eave to a long narrow ridge. The
  // corners curl highest near the lip, separately from the central ridge.
  const halfW=w/2,halfD=d/2,ridgeW=halfW*.45;
  const point=(side,u,t)=>{
    const [a,b]=perimeter(side,u,halfW,halfD),[c,e]=perimeter(side,u,ridgeW,.035);
    return [x+THREE.MathUtils.lerp(a,c,t),
      y+h*(.12*t+.88*t*t)+.31*h*Math.pow(Math.abs(2*u-1),4)*(1-t)**3,
      z+THREE.MathUtils.lerp(b,e,t)];
  };
  const rings=[0,.12,.36,.63,.83,1];
  const roofColors=[tile,0x606d87,0x63708b,0x63708a,0x65718b,0x606d87];
  for(let side=0;side<4;side++) {
    const panels=Math.max(8,Math.ceil((side%2?d:w)/.29));
    for(let i=0;i<panels;i++) {
      const u=i/panels,v=(i+1)/panels;
      const a=point(side,u,0),b=point(side,v,0);
      const nearA=addHeight(point(side,u,.23),-.16),nearB=addHeight(point(side,v,.23),-.16);
      batch.face([a,b,addHeight(b,-.095),addHeight(a,-.095)],verge);
      batch.face([addHeight(a,-.095),addHeight(b,-.095),nearB,nearA],underside);
      for(let k=1;k<rings.length;k++) {
        const t=rings[k-1],s=rings[k];
        batch.face([point(side,u,t),point(side,u,s),point(side,v,s),point(side,v,t)],roofColors[(i+side)%roofColors.length]);
        // A fine pair of light/dark faces catches the light along each tile run.
        const width=Math.min(.055/panels,.004),ridgeColor=i===0?crest:0x727c93;
        const at=(v,t)=>addHeight(point(side,v,t),i===0?.032:.014);
        batch.face([point(side,u,t),at(u+width,t),at(u+width,s),point(side,u,s)],ridgeColor);
        batch.face([at(u+width,t),point(side,u+width*2,t),point(side,u+width*2,s),at(u+width,s)],verge);
      }
    }
  }
  // The ridge tiles turn up at both gable ends; the outside faces read in silhouette.
  const n=14;
  const ridge=(i,dy,dz)=>{
    const t=i/n*2-1;
    return [x+t*(ridgeW+.12),y+h+dy+.16*Math.abs(t)**7,z+dz];
  };
  for(let i=0;i<n;i++) {
    for(const sign of [-1,1]) {
      batch.face([ridge(i,-.061,sign*.086),ridge(i+1,-.061,sign*.086),ridge(i+1,.061,sign*.067),ridge(i,.061,sign*.067)],verge);
      batch.face([ridge(i,.061,sign*.067),ridge(i+1,.061,sign*.067),ridge(i+1,.092,0),ridge(i,.092,0)],crest);
    }
  }
}

function gable(batch,x,y,z,width,height,depth,angle=0) {
  const sin=Math.sin(angle),cos=Math.cos(angle);
  const p=(u,v,w)=>[x+u*cos+w*sin,y+v,z-u*sin+w*cos];
  const r=width/2;
  batch.face([p(-r,0,0),p(0,height,0),p(r,0,0)],plaster);
  const vent=.053;
  batch.face([p(-vent,height*.22,-.009),p(-vent,height*.43,-.009),p(vent,height*.43,-.009),p(vent,height*.22,-.009)],recess);
  for(const side of [-1,1]) {
    const section=(t,w,offset=0)=>p(side*r*1.18*t,height*(1-.99*t+.20*t**5)+offset,w);
    for(let i=0;i<7;i++) {
      const a=i/7,b=(i+1)/7;
      batch.face([section(a,-.14),section(b,-.14),section(b,depth),section(a,depth)],tile);
      batch.face([section(a,-.14),section(a,-.14,-.065),section(b,-.14,-.065),section(b,-.14)],verge);
      batch.face([section(a,-.10,-.069),section(a,-.10,-.105),section(b,-.10,-.105),section(b,-.10,-.069)],trim);
    }
  }
}

function storey(batch,x,z,y,w,d,h,windows) {
  batch.box(x,y,z,w,h,d,plaster);
  batch.box(x,y+.015,z,w+.035,.092,d+.035,trim);
  batch.box(x,y+h-.078,z,w+.045,.074,d+.045,0xc4babe);
  for(let side=0;side<4;side++) {
    const span=side%2?d:w,count=side%2?Math.max(2,windows-2):windows;
    const point=(u,v,out)=>{
      const [a,b]=perimeter(side,u,w/2+out,d/2+out);
      return [x+a,y+v,z+b];
    };
    const sill=h*.34,head=h*.76,half=.106/span;
    for(let j=0;j<count;j++) {
      const u=(j+.82)/(count+.64);
      const opening=[point(u-half,sill,.009),point(u-half,head,.009),point(u+half,head,.009),point(u+half,sill,.009)];
      if(batch.litWindows && (j+side+windows)%3!==0)batch.litWindows.face(opening,0xffffff);
      else batch.face(opening,recess);
      batch.face([point(u-half*1.27,sill-.038,.016),point(u-half*1.27,sill,.016),point(u+half*1.27,sill,.016),point(u+half*1.27,sill-.038,.016)],trim);
    }
  }
}

export function buildKeep(scene,heightAt,site=new THREE.Vector3(2,0,34),windowMaterial=null) {
  const root=new THREE.Group();
  root.name='Hilltop tenshu';root.position.set(site.x,heightAt(site.x,site.z)-.025,site.z);
  root.rotation.y=.44;root.scale.set(.88,.68,.88);scene.add(root);
  const litWindows=windowMaterial?new CastleMesh():null;
  const batch=new CastleMesh(litWindows);
  foundation(batch,randomSource(192));
  storey(batch,0,0,2.75,5.88,4.91,1.34,5);
  roof(batch,0,0,4.01,7.52,6.42,1.23);
  gable(batch,-.62,4.02,-2.95,2.37,.95,1.50);
  gable(batch,3.48,4.06,.13,2.46,1.05,1.41,-Math.PI/2);
  storey(batch,-.03,.02,4.20,4.40,3.57,1.57,4);
  roof(batch,-.03,.02,5.68,5.98,4.84,1.13);
  gable(batch,.44,5.72,-2.21,1.77,.82,1.10);
  gable(batch,2.66,5.71,.02,1.81,.84,1.04,-Math.PI/2);
  storey(batch,-.09,.05,5.92,3.00,2.43,1.47,3);
  roof(batch,-.09,.05,7.31,4.48,3.64,1.29);
  gable(batch,1.29,7.51,.06,2.18,.97,.77,-Math.PI/2);
  gable(batch,-1.48,7.51,.06,2.18,.97,.77,Math.PI/2);
  // The two flanking yagura sit well below the main eaves and join the rear curtain.
  for(const side of [-1,1]) {
    const x=side*4.54,z=2.12+(side>0?.63:0);
    batch.box(x,-1.45,z,2.51,2.83,2.26,0x9598a1);
    storey(batch,x,z,1.38,2.27,1.98,.86,3);
    roof(batch,x,z,2.15,3.13,2.70,.62);
    batch.box(side*3.18,.21,z+1.10,3.18,1.50,.48,trim);
    batch.box(side*3.18,1.71,z+1.10,3.22,.15,.63,verge);
  }
  batch.finish(root);
  if(litWindows)litWindows.finish(root,windowMaterial);
  return root;
}

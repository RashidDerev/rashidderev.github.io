import * as T from '../vendor/three.module.min.js';
import { randomSource } from './art.js';
import { pondBridge } from './garden-carpentry.js';
import { gardenBoulder } from './garden-stone.js';
import { addPlanarReflection } from './palace-reflection.js';

const tau=Math.PI*2, cx=4.4,cz=5.6,rx=3.35,rz=3.05;
const waterY=-.11;
const shoreAt=a=>1+.064*Math.sin(3*a+.3)+.051*Math.cos(5*a+.2)+.036*Math.sin(2*a-.8);
const point=(a,t)=>[cx+Math.cos(a)*rx*shoreAt(a)*t,cz+Math.sin(a)*rz*shoreAt(a)*t];

export function constrainGardenBank(position,velocity) {
  const x=(position.x-cx)/rx,z=(position.z-cz)/rz,dist=Math.hypot(x,z);
  let angle=Math.atan2(z,x),edge=shoreAt(angle)+.11;
  if(dist>=edge)return;
  // Against the back boundary slide to the left shore instead of pushing a
  // fighter outside the arena. Solve the outline at the same world Z.
  if(cz+rz*Math.sin(angle)*edge>6.2){
    let lo=Math.PI/2,hi=Math.PI;
    for(let i=0;i<12;i++){
      const a=(lo+hi)*.5;
      if(Math.sin(a)*(shoreAt(a)+.11)>z)lo=a;else hi=a;
    }
    angle=hi;edge=shoreAt(angle)+.11;
  }
  position.x=cx+rx*Math.cos(angle)*edge;position.z=cz+rz*Math.sin(angle)*edge;
  if(velocity){
    const nx=Math.cos(angle)/rx,nz=Math.sin(angle)/rz,dot=velocity.x*nx+velocity.z*nz;
    if(dot<0){velocity.x-=nx*dot/(nx*nx+nz*nz);velocity.z-=nz*dot/(nx*nx+nz*nz);}
  }
}

export function gardenFloorHole(){
  const hole=new T.Path();
  for(let i=0;i<96;i++){const [x,z]=point(tau*i/96,.984);if(i===0)hole.moveTo(x,-z);else hole.lineTo(x,-z);}
  hole.closePath();return hole;
}

function koi(scene,index) {
  const body=new T.Group(),pos=[],colors=[],ids=[];
  const length=.59+(index%3)*.074,ivory=new T.Color(0xffe5bc),orange=new T.Color(0xe4703e),dark=new T.Color(0x473d42);
  const rings=24,around=20;
  for(let i=0;i<=rings;i++){
    const t=i/rings,z=(t-.55)*length;
    const swell=Math.pow(Math.max(.00006,Math.sin(t*Math.PI)),.68)*(.48+.72*t);
    for(let j=0;j<=around;j++){
      const a=tau*j/around;const u=Math.cos(a),back=Math.sin(a);
      pos.push(swell*.157*u,swell*.11*back,z);
      const markings=Math.sin(13*t+index*2.3+u*1.9)+.47*Math.cos(24*t-u*2.4+index);
      const color=markings>.20&&back>-.58?orange:markings<-1.11&&back>-.05&&index%2?dark:ivory;
      colors.push(color.r,color.g,color.b);
      if(i<rings&&j<around){const k=i*(around+1)+j;ids.push(k,k+1,k+around+1,k+1,k+around+2,k+around+1);}
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(ids);geo.computeVertexNormals();
  const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,emissive:0xb39070,emissiveIntensity:.18,roughness:.56});
  body.add(new T.Mesh(geo,material));
  const finMat=new T.MeshStandardMaterial({color:0xf3c7a0,side:T.DoubleSide,roughness:.7});
  function fin(pts){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts.flat(),3));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();return new T.Mesh(g,finMat);
  }
  const tail=fin([[0,0,.025],[.119,.025,-.145],[.008,0,-.108],[-.114,.02,-.14]]);tail.position.z=-length*.53;body.add(tail);
  for(const s of [-1,1]){
    body.add(fin([[.091*s,.001,.079],[.199*s,-.026,.021],[.214*s,-.048,-.101],[.091*s,-.030,-.041]]));
    const eye=new T.Mesh(new T.SphereGeometry(.018,8,6),new T.MeshStandardMaterial({color:0x342c30}));eye.position.set(s*.065,.037,length*.334);body.add(eye);
  }
  scene.add(body);
  return {body,tail};
}

export function koiGarden(scene,kit,soil) {
  const rng=randomSource(362);
  const waterShape=new T.Shape();
  for(let i=0;i<96;i++){const [x,z]=point(i*tau/96,1.006);if(!i)waterShape.moveTo(x,-z);else waterShape.lineTo(x,-z);}
  waterShape.closePath();
  const shape=new T.ShapeGeometry(waterShape);shape.rotateX(-Math.PI/2);
  const bottom=new T.Mesh(shape,new T.MeshStandardMaterial({color:0x3d8180,roughness:.9}));bottom.position.y=-.46;scene.add(bottom);
  const water=new T.Mesh(shape,new T.MeshStandardMaterial({color:0x669a9c,transparent:true,opacity:.44,roughness:.23,metalness:.08,depthWrite:false,envMapIntensity:.30}));
  water.position.y=waterY;water.renderOrder=1;water.name='Reflecting water over the koi pool';scene.add(water);
  const mirror=addPlanarReflection(water,{height:waterY,strength:.61,blur:.0010,ripple:.0024,resolution:384});
  const frustum=new T.Frustum(),viewProjection=new T.Matrix4();
  const onApproach=pondBridge(kit,point(2.65,1),point(.43,1),soil);
  const blades=kit.mat(0x738749),tips=kit.mat(0x95a353);
  for(let i=0;i<51;i++){
    const a=tau*i/51,[x,z]=point(a,1);
    if(onApproach(x,z,.40))continue;
    gardenBoulder(kit,x,-.015+rng()*.068,z,.29+rng()*.36,.20+rng()*.23,.29+rng()*.28,907+i);
    if(i%5===1){
      for(let j=0;j<9;j++){
        const xx=x+.32*Math.cos(a)+(rng()-.5)*.20,zz=z+.32*Math.sin(a)+(rng()-.5)*.19;
        const geo=new T.ConeGeometry(.037,.36+rng()*.49,3);const reed=kit.mesh(kit.root,geo,j%3?blades:tips,xx,.20,zz);reed.rotation.set((rng()-.5)*.85,Math.PI*rng(),(rng()-.5)*.8);
      }
    }
  }
  const leaf=kit.mat(0x729556),flower=kit.mat(0xf6bbcc);
  for(const [ang,size] of [[.8,.23],[2.0,.17],[2.25,.24],[.16,.18],[4.9,.21]]){
    const [x,z]=point(ang,.63+rng()*.13);
    const pad=kit.mesh(kit.root,new T.CircleGeometry(size,18,.28,tau-.52),leaf,x,waterY+.017,z);
    pad.rotation.x=-Math.PI/2;pad.rotation.z=rng()*tau;
    if(size>.21)for(let k=0;k<7;k++){
      const a=tau*k/7,p=kit.mesh(kit.root,new T.SphereGeometry(1,7,5),flower,x+.044*Math.cos(a),waterY+.056,z+.044*Math.sin(a));
      p.scale.set(.061,.035,.028);p.rotation.z=.53;p.rotation.y=-a;
    }
  }
  const fish=Array.from({length:6},(_,i)=>koi(scene,i));
  const rippleMaterial=new T.MeshBasicMaterial({color:0xbce3d6,transparent:true,opacity:.21,side:T.DoubleSide,depthWrite:false});
  const ripples=fish.map(()=>{const m=new T.Mesh(new T.RingGeometry(.97,1,60),rippleMaterial.clone());m.rotation.x=-Math.PI/2;m.renderOrder=2;scene.add(m);return m;});
  return {
    update(time){
      fish.forEach(({body,tail},i)=>{
        const speed=.17+i*.016,phi=time*speed+i*2.25,r=.35+.38*(i%3)/2,s=i%2?-1:1;
        body.position.set(cx+rx*r*Math.cos(phi),-.262+.03*Math.sin(phi*2.1+i),cz+rz*r*Math.sin(phi)*s+.16*Math.sin(phi*2+i));
        body.rotation.y=Math.atan2(-rx*r*Math.sin(phi),rz*r*Math.cos(phi)*s+.32*Math.cos(phi*2+i));tail.rotation.y=.40*Math.sin(time*5.7+i*1.9);
        const ring=ripples[i],p=(time*.31+i*.39)%1;
        ring.position.set(body.position.x,waterY+.009,body.position.z);ring.scale.setScalar(.12+p*.35);ring.material.opacity=.17*(1-p)**2;
      });
    },
    updateView(camera,renderer,time){
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      if(frustum.intersectsObject(water))mirror.updateView(camera,renderer,scene,time);
    }
  };
}

import * as THREE from '../vendor/three.module.min.js';
import { vec, clamp } from './math.js';
import { RigidDebris } from './debris.js';
import { surfaceHeight } from './bridge-space.js';

const bloodCapacity=4200, up=vec(0,1,0);

export class CombatEffects {
  constructor(scene,groundHeight=surfaceHeight) {
    this.groundHeight=groundHeight;
    this.scene=scene;this.blood=[];this.sparks=[];this.debris=[];
    this.bloodIndex=0;this.sparkIndex=0;this.time=0;
    this.stats={bloodEmitted:0,sparksEmitted:0,detached:0};
    this.matrix=new THREE.Object3D();
    const dropProfile=[[0,-.51],[.32,-.42],[.48,-.15],[.44,.10],[.25,.34],[0,.59]];
    const dropGeometry=new THREE.LatheGeometry(dropProfile.map(([r,y])=>new THREE.Vector2(r,y)),10);
    this.dropAxis=vec();
    this.bloodMesh=new THREE.InstancedMesh(dropGeometry,new THREE.MeshStandardMaterial({color:0xb2182b,roughness:.52,metalness:.02}),bloodCapacity);
    this.bloodMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.bloodMesh.frustumCulled=false;
    this.bloodMesh.castShadow=false;this.bloodMesh.receiveShadow=true;
    this.sparkMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:0xffd199,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}),360);
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.sparkMesh.frustumCulled=false;
    scene.add(this.bloodMesh,this.sparkMesh);
    this.flash=new THREE.PointLight(0xffbb65,0,2.4,2);scene.add(this.flash);
    this.clear();
  }
  hide(mesh,index) { this.matrix.position.set(0,-10,0);this.matrix.scale.setScalar(0);this.matrix.updateMatrix();mesh.setMatrixAt(index,this.matrix.matrix); }
  clear() {
    this.blood.length=0;this.sparks.length=0;
    for (const piece of this.debris) {
      piece.object.removeFromParent();
      piece.object.traverse(node => {
        if (node.userData.ownsFrozenGeometry) node.geometry.dispose();
      });
    }
    this.debris.length=0;
    this.bloodIndex=0;this.bloodMesh.count=0;
    for(let i=0;i<this.sparkMesh.count;i++)this.hide(this.sparkMesh,i);
    this.bloodMesh.instanceMatrix.needsUpdate=true;this.sparkMesh.instanceMatrix.needsUpdate=true;
    this.flash.intensity=0;this.stats={bloodEmitted:0,sparksEmitted:0,detached:0};
  }
  bloodBurst(point,direction,count=75,power=1) {
    if(globalThis.rebelPlatform?.familyPresentation)return;
    for(let i=0;i<count;i++) {
      const index=this.bloodIndex++%bloodCapacity;
      const spread=vec(Math.random()-.5,Math.random()*.95,Math.random()-.5).multiplyScalar(.8+power*1.4);
      const velocity=direction.clone().multiplyScalar(.3+Math.random()*power).add(spread);
      this.blood[index]={index,p:point.clone(),v:velocity,size:.013+Math.random()*.023,yaw:Math.atan2(velocity.x,velocity.z),width:.76+Math.random()*.24,life:18+Math.random()*14,wet:0,grounded:false};
      this.bloodMesh.setColorAt(index,new THREE.Color().setHSL(.978+Math.random()*.012,.75+Math.random()*.2,.22+Math.random()*.10));
      this.stats.bloodEmitted++;
    }
    if(this.bloodMesh.instanceColor)this.bloodMesh.instanceColor.needsUpdate=true;
  }
  clash(point,normal,power=1) {
    const strength=clamp(power/1.6,0,1);
    const count=Math.round(2+strength*56);
    for(let i=0;i<count;i++) {
      const index=this.sparkIndex++%this.sparkMesh.count;
      const velocity=vec(Math.random()-.5,.15+Math.random()*.8,Math.random()-.5)
        .addScaledVector(normal,(Math.random()-.5)*.65).normalize()
        .multiplyScalar((.55+3.2*strength)*(.65+Math.random()));
      this.sparks[index]={index,p:point.clone(),v:velocity,life:(.08+.22*strength)*(.65+Math.random()*.7),size:.48+strength*.68};
      this.stats.sparksEmitted++;
    }
    this.flash.position.copy(point);this.flash.intensity=.18+strength*8;
  }
  addDebris(object,velocity,kind='part') {
    if(!object)return;
    this.debris.push(new RigidDebris(this.scene,object,velocity,kind,this.groundHeight));
    if(kind==='part')this.stats.detached++;
  }
  update(dt) {
    this.time+=dt;this.flash.intensity*=Math.exp(-26*dt);
    let drawCount=0;
    for(const p of this.blood) {
      if(!p)continue;
      p.life-=dt;if(p.life<=0){this.hide(this.bloodMesh,p.index);this.blood[p.index]=null;continue;}
      drawCount=p.index+1;
      if(!p.grounded) {
        p.v.y-=9.81*dt;p.p.addScaledVector(p.v,dt);
        const floor=this.groundHeight(p.p.x,p.p.z)+.004;
        if(p.p.y<p.size*.35+floor){p.p.y=floor;p.grounded=true;p.v.y=0;}
      } else {
        p.wet=Math.min(1,p.wet+dt*3);
        p.p.addScaledVector(p.v,dt*.20);p.v.multiplyScalar(Math.exp(-7*dt));p.p.y=this.groundHeight(p.p.x,p.p.z)+.004;
      }
      this.matrix.position.copy(p.p);
      const size=p.size*Math.min(1,p.life/3);
      if(p.grounded){
        const spread=size*(1+p.wet*1.5);
        this.matrix.rotation.set(0,p.yaw,0);
        this.matrix.scale.set(spread*p.width,size*.12,spread);
      }else{
        const stretch=1+Math.min(.85,p.v.length()*.19);
        this.matrix.quaternion.setFromUnitVectors(up,this.dropAxis.copy(p.v).negate().normalize());
        this.matrix.scale.set(size/Math.sqrt(stretch),size*stretch,size/Math.sqrt(stretch));
      }
      this.matrix.updateMatrix();this.bloodMesh.setMatrixAt(p.index,this.matrix.matrix);
    }
    this.bloodMesh.count=drawCount;
    for(const s of this.sparks) {
      if(!s)continue;s.life-=dt;
      if(s.life<=0){this.hide(this.sparkMesh,s.index);continue;}
      s.v.y-=5*dt;s.p.addScaledVector(s.v,dt);
      if(s.p.y<.015){s.p.y=.015;s.v.y=Math.abs(s.v.y)*.3;s.v.x*=.7;s.v.z*=.7;}
      this.matrix.position.copy(s.p);this.matrix.quaternion.setFromUnitVectors(vec(0,1,0),s.v.clone().normalize());
      const fade=clamp(s.life/.075,0,1)*s.size;
      this.matrix.scale.set(.006*fade,(.026+s.v.length()*.010)*fade,.006*fade);this.matrix.updateMatrix();this.sparkMesh.setMatrixAt(s.index,this.matrix.matrix);
    }
    for(const d of this.debris)d.update(dt);
    this.bloodMesh.instanceMatrix.needsUpdate=true;this.sparkMesh.instanceMatrix.needsUpdate=true;
  }
}

import * as THREE from '../vendor/three.module.min.js';
import { createCherryTree,driftingPetals } from './foliage.js';
import { buildBackdrop } from './backdrop.js';
import { buildBridgeValley } from './bridge-valley.js';
import { buildBridge } from './wood.js';
import { buildKeep } from './keep.js';
import { referenceComposition } from './look.js';
import { BRIDGE } from './bridge-space.js';

function buildStandards(scene,terrainHeight,anchors) {
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=512;
  const ink=canvas.getContext('2d');
  ink.fillStyle='#a44850';ink.fillRect(0,0,256,512);
  ink.fillStyle='#ead6c2';ink.beginPath();ink.arc(128,166,82,0,Math.PI*2);ink.fill();
  for(let i=0;i<5;i++){
    ink.save();ink.translate(128,166);ink.rotate(i*2*Math.PI/5);
    ink.fillStyle='#b66868';ink.beginPath();ink.moveTo(0,2);
    ink.bezierCurveTo(-8,-12,-27,-27,-20,-49);ink.quadraticCurveTo(-15,-62,-5,-65);
    ink.lineTo(0,-57);ink.lineTo(6,-67);ink.bezierCurveTo(36,-52,20,-15,0,2);ink.fill();ink.restore();
  }
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  const fabric=new THREE.MeshStandardMaterial({map,side:THREE.DoubleSide,roughness:1});
  const cedar=new THREE.MeshStandardMaterial({color:0x86604e,roughness:1}),banners=[];
  for(const [i,point] of anchors.entries()){
    const scale=i===0?1.02:.46,x=point.x;
    let z=point.z;
    while(z<24 && terrainHeight(x,z)<BRIDGE.waterY+.30)z+=.25;
    const y=terrainHeight(x,z);
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(.037*scale,.047*scale,3.04*scale,10),cedar);
    pole.position.set(x,y+1.52*scale,z);scene.add(pole);
    const arm=new THREE.Mesh(new THREE.BoxGeometry(1.07*scale,.052*scale,.061*scale),cedar);
    arm.position.set(x+.35*scale,y+2.94*scale,z);scene.add(arm);
    const geometry=new THREE.PlaneGeometry(.79*scale,1.79*scale,8,12),p=geometry.attributes.position;
    for(let k=0;k<p.count;k++){
      const weight=(.895*scale-p.getY(k))/(1.79*scale);
      const notch=Math.max(0,1-Math.abs(p.getX(k))/(.115*scale));
      p.setY(k,p.getY(k)+.29*scale*notch*Math.pow(weight,10));
    }
    const flag=new THREE.Mesh(geometry,fabric);
    flag.position.set(x+.35*scale,y+2.03*scale,z);flag.castShadow=true;scene.add(flag);banners.push({p,scale,i});
  }
  return time=>{
    for(const {p,scale,i} of banners){
      for(let j=0;j<p.count;j++){
        const y=p.getY(j),u=p.getX(j)/scale,flex=1-y/(1.79*scale)-.5;
        p.setZ(j,(Math.sin(y*3.3+time*1.15+i)*.055+Math.sin(u*5.5+time*.78+i)*.038)*flex*scale);
      }
      p.needsUpdate=true;
    }
  };
}

export function buildGarden(scene,composition=referenceComposition(window.innerWidth/window.innerHeight)) {
  const {sakura,castle}=composition;
  buildBackdrop(scene,composition);
  const valley=buildBridgeValley(scene,composition),height=valley.terrainHeight;
  buildBridge(scene);buildKeep(scene,height,castle);
  const trees=[
    [sakura.x,sakura.z,1.18,14],[-6.15,4.4,.79,42],
    [castle.x+4.8,castle.z-5.8,.53,83],[castle.x-3.2,castle.z-6.6,.61,123],
    [castle.x+8.1,castle.z-9.2,.40,293],[castle.x-7.3,castle.z-4,.48,210],
    [9.4,20,.56,265],[-9,-14,.78,331],[5.8,-17,.68,562],[19,-9,.64,397]
  ].map(([x,z,size,seed])=>createCherryTree(scene,x,z,size,seed,height,valley.soilHeight));
  const petals=driftingPetals(scene,trees),flags=buildStandards(scene,height,composition.standards);
  return {update(dt,time){valley.update(dt,time);petals(dt,time);flags(time);}};
}

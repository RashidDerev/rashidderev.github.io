import * as THREE from '../vendor/three.module.min.js';

// Approved art direction: assets/reference/scene-05.png. Keep composition,
// garment colours and light in one place instead of tuning unrelated parts.
export const LOOK={
  camera:{yaw:Math.PI+.245,elevation:.175,distance:4.85,focusHeight:1.23,forward:.68,shoulder:.44,fov:42},
  player:[0,0,-1.50],enemy:[0,0,1.60],
  poses:{player:[-.22,.30],enemy:[-.20,.33]},
  colors:{ivory:0xe8d4b9,blue:0x355b87,red:0xb6605b,playerCloth:0x3e4c69,enemyCloth:0x574b4c,skin:0xe8c09b,cedar:0xb9816c,vermilion:0xc16f5e,cap:0x555c73},
  sunlight:{color:0xffe4ca,intensity:2.52,offset:[-10.5,10,8.5]},
};

export function referenceComposition(aspect,bridge=true) {
  // The painted backdrop has its own original camera calibration.
  const yaw=3.295,shoulder=.12;
  const elevation=.18,distance=5.05,focusHeight=1.35,forward=.58,fov=38;
  const focus=new THREE.Vector3(LOOK.player[0],focusHeight,LOOK.player[2]+forward);
  const offsetX=shoulder*Math.min(1,aspect/1.45);
  focus.x+=Math.cos(yaw)*offsetX;focus.z-=Math.sin(yaw)*offsetX;
  const offset=new THREE.Vector3(Math.sin(yaw)*Math.cos(elevation),Math.sin(elevation),Math.cos(yaw)*Math.cos(elevation));
  const camera=focus.clone().addScaledVector(offset,distance),direction=offset.clone().negate();
  const right=direction.clone().cross(new THREE.Vector3(0,1,0)).normalize(),up=right.clone().cross(direction).normalize();
  const half=Math.tan(fov*Math.PI/360);
  const framing=THREE.MathUtils.clamp(aspect,1.05,2.05);
  const anchor=(x,y,depth,frame=framing)=>camera.clone().addScaledVector(direction,depth).addScaledVector(right,(x*2-1)*depth*half*frame).addScaledVector(up,(1-y*2)*depth*half);
  const narrow=1-THREE.MathUtils.smoothstep(aspect,.55,1.05);
  const castle=anchor(.837-.093*narrow,.365,35+9*narrow,Math.min(framing,aspect*(1+.22*narrow)));
  const sakura=anchor(.015,.59,9.0);
  castle.y+=.90;
  sakura.x=Math.max(4.95,sakura.x);
  const enemy=new THREE.Vector3(...LOOK.enemy);enemy.x-=THREE.MathUtils.clamp(aspect-4/3,-.45,1.0)*.57;
  if(bridge)enemy.x-=.55;
  const clouds=[{position:anchor(.70,.18,60),scale:1.6},{position:anchor(.49,.245,68),scale:1.05},{position:anchor(1.025,.095,78),scale:1.9}];
  const standards=[anchor(.986,.48,22),anchor(.545,.42,21.5)];
  return {castle,sakura,enemy,clouds,standards};
}

import * as THREE from '../vendor/three.module.min.js';

export function randomSource(seed=7) {
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}

const textures=new Map();
function headlessTexture(key) {
  const texture=new THREE.DataTexture(new Uint8Array([255,255,255,key.startsWith('face')?0:255]),1,1);texture.needsUpdate=true;textures.set(key,texture);return texture;
}
export function paintedTexture(kind) {
  if(textures.has(kind))return textures.get(kind);
  if(typeof document==='undefined')return headlessTexture(kind);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
  const c=canvas.getContext('2d'),rnd=randomSource(37+kind.length);
  c.fillStyle=kind==='wood'?'#c68c73':kind==='stone'?'#a3a0a5':'#eee9dc';c.fillRect(0,0,256,256);
  if(kind==='wood') {
    for(let i=0;i<110;i++) {
      const y=rnd()*256;c.strokeStyle=i%3?'rgba(83,43,37,.12)':'rgba(255,224,184,.16)';c.lineWidth=.4+rnd()*1.3;
      c.beginPath();c.moveTo(-4,y);c.bezierCurveTo(70,y+rnd()*5,180,y-rnd()*5,260,y+rnd()*3);c.stroke();
    }
    for(let i=0;i<8;i++){const x=rnd()*256,y=rnd()*256;c.strokeStyle='rgba(89,49,40,.10)';c.beginPath();c.ellipse(x,y,8+rnd()*16,1.5+rnd()*2,0,0,Math.PI*2);c.stroke();}
  } else if(kind==='stone') {
    for(let y=0;y<256;y+=64)for(let x=-64;x<256;x+=90){const shift=(y/64%2)*45;c.fillStyle=`rgba(65,61,80,${.03+rnd()*.09})`;c.fillRect(x+shift+3,y+3,85,59);c.strokeStyle='rgba(69,67,85,.25)';c.lineWidth=2;c.strokeRect(x+shift,y,90,64);}
  } else {
    for(let i=0;i<256;i+=2){c.strokeStyle=`rgba(86,70,67,${.015+rnd()*.025})`;c.beginPath();c.moveTo(i,0);c.lineTo(i,256);c.stroke();c.beginPath();c.moveTo(0,i);c.lineTo(256,i);c.stroke();}
    for(let i=0;i<800;i++){c.fillStyle='rgba(255,255,245,.10)';c.fillRect(rnd()*256,rnd()*256,1,2);}
  }
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=4;textures.set(kind,texture);return texture;
}

export function faceTexture(closed=false, relaxedMouth=closed) {
  const key=closed?(relaxedMouth?'face-closed':'face-blink'):'face-alert';if(textures.has(key))return textures.get(key);
  if(typeof document==='undefined')return headlessTexture(key);
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=768;const c=canvas.getContext('2d');c.scale(2,2);
  c.lineCap='round';c.lineJoin='round';
  for(const side of [-1,1]) {
    c.save();c.translate(256,0);c.scale(side,1);
    c.strokeStyle='#49372c';c.lineWidth=11;c.beginPath();c.moveTo(49,130);c.bezierCurveTo(63,121,84,117,106,121);c.stroke();
    if(closed){c.strokeStyle='#49362d';c.lineWidth=5;c.beginPath();c.moveTo(59,164);c.quadraticCurveTo(79,172,101,163);c.stroke();}
    else {
      c.fillStyle='#3b3029';c.beginPath();c.ellipse(78,164,7.0,10.5,0,0,Math.PI*2);c.fill();
      c.fillStyle='rgba(255,238,208,.42)';c.beginPath();c.arc(76.5,161,1.4,0,Math.PI*2);c.fill();
    }
    const cheek=c.createRadialGradient(101,211,2,101,211,31);cheek.addColorStop(0,'rgba(199,116,87,.13)');cheek.addColorStop(1,'rgba(199,116,87,0)');c.fillStyle=cheek;c.fillRect(68,178,66,66);c.restore();
  }
  const nose=c.createRadialGradient(261,217,0,261,217,15);nose.addColorStop(0,'rgba(161,101,64,.13)');nose.addColorStop(1,'rgba(161,101,64,0)');c.fillStyle=nose;c.fillRect(245,200,34,34);
  c.strokeStyle='rgba(145,91,59,.29)';c.lineWidth=2.5;c.beginPath();c.moveTo(251,225);c.quadraticCurveTo(258,228,265,224);c.stroke();
  c.strokeStyle='rgba(112,74,54,.68)';c.lineWidth=3.6;c.beginPath();c.moveTo(240,266);c.quadraticCurveTo(255,relaxedMouth?269:264,272,266);c.stroke();
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;textures.set(key,texture);return texture;
}

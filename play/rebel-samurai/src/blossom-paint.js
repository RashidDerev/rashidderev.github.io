import * as THREE from '../vendor/three.module.min.js';
import { randomSource } from './art.js';

// Paint whole sprays, with shared fields of colour across neighbouring flowers.
// Only a few blooms open directly towards the viewer.
export function cherryPaint() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  const random = randomSource(41182);
  const tau = 2 * Math.PI;
  const rose = [184, 80, 102], blush = [255, 200, 202];
  const paint = t => 'rgb(' + rose.map((v,i) => Math.round(THREE.MathUtils.lerp(v,blush[i],Math.max(0,Math.min(1,t))))).join(',') + ')';
  function flower(x,y,r,light,open) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate((random()-.5)*.9);
    ctx.scale(1,.68+random()*.25);
    const phase = random()*tau;
    for (let i=0;i<5;i++) {
      ctx.save();ctx.rotate(phase+i*tau/5+(random()-.5)*.19);
      const h = r*(.84+random()*.22), w = h*(.43+random()*.09);
      const value = light+(random()-.5)*(open?.16:.075);
      const wash = ctx.createLinearGradient(0,1,0,-h);
      wash.addColorStop(0,paint(value-(open?.13:.065)));
      wash.addColorStop(.68,paint(value));wash.addColorStop(1,paint(value+.025));
      ctx.fillStyle=wash;ctx.beginPath();ctx.moveTo(-.07*w,.10*h);
      ctx.bezierCurveTo(-.40*w,-.16*h,-1.16*w,-.55*h,-.94*w,-.79*h);
      ctx.bezierCurveTo(-.78*w,-.97*h,-.40*w,-1.02*h,-.21*w,-.96*h);
      ctx.lineTo(.02*w,-.85*h);ctx.quadraticCurveTo(.36*w,-1.01*h,.58*w,-.96*h);
      ctx.bezierCurveTo(1.06*w,-.87*h,1.04*w,-.61*h,.76*w,-.45*h);
      ctx.quadraticCurveTo(.36*w,-.12*h,.06*w,.11*h);ctx.closePath();ctx.fill();
      ctx.restore();
    }
    if(open) {
      ctx.fillStyle=paint(light-.15);ctx.beginPath();ctx.ellipse(0,0,r*.056,r*.038,.3,0,tau);ctx.fill();
    }
    ctx.restore();
  }
  for(let tile=0;tile<4;tile++) {
    ctx.save();ctx.translate(tile%2*512,Math.floor(tile/2)*512);ctx.scale(2,2);
    // Unequal crowns form small sprays with openings around their perimeter.
    const flowers=[[88,166,45],[149,167,40],[60,129,38],[180,131,40],[117,144,54],
      [80,89,37],[148,83,43],[119,66,37],[114,108,47],[167,104,32]];
    for(let i=0;i<flowers.length;i++) {
      const [x,y,r]=flowers[i];
      const shift=tile%2?-1:1;
      const value=.32+(176-y)*.0040+(random()-.5)*.105+tile*.018;
      flower(128+(x-128)*shift+(random()-.5)*11,y+(random()-.5)*12,r*(.88+random()*.22),value,i===8||i===7);
    }
    ctx.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  return map;
}

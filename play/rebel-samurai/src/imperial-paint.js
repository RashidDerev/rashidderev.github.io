import * as THREE from '../vendor/three.module.min.js';
import { randomSource } from './art.js';

function paper(width,height,draw) {
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  draw(canvas.getContext('2d'),width,height);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;
  return texture;
}

function chrysanthemum(c,x,y,r,front,back) {
  c.save();c.translate(x,y);
  for(let row=0;row<2;row++){
    const length=row?r:r*.95, width=r*(row?.092:.105);
    c.fillStyle=row?front:back;
    for(let k=0;k<16;k++){
      c.save();c.rotate((k+(row?0:.5))*Math.PI/8);
      c.beginPath();c.moveTo(-width*.42,-r*.18);
      c.bezierCurveTo(-width,-r*.42,-width*1.19,-r*.81,-width*.75,-length*.955);
      c.quadraticCurveTo(0,-length*1.073,width*.75,-length*.955);
      c.bezierCurveTo(width*1.19,-r*.81,width,-r*.42,width*.42,-r*.18);
      c.closePath();c.fill();c.restore();
    }
  }
  c.fillStyle=back;c.beginPath();c.arc(0,0,r*.198,0,2*Math.PI);c.fill();
  c.fillStyle=front;c.beginPath();c.arc(0,0,r*.157,0,2*Math.PI);c.fill();c.restore();
}

function foil(c,w,h,random) {
  const light=c.createLinearGradient(0,0,w,h);
  light.addColorStop(0,'#edd49c');light.addColorStop(.23,'#d5a866');light.addColorStop(.53,'#e7c783');light.addColorStop(.84,'#ae7c44');light.addColorStop(1,'#cc9f65');
  c.fillStyle=light;c.fillRect(0,0,w,h);
  const step=w/12;
  for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){
    c.fillStyle=`rgba(255,237,187,${random()*.13})`;c.fillRect(x,y,step-.7,step-.7);
    c.strokeStyle='rgba(113,76,47,.11)';c.lineWidth=.65;c.strokeRect(x,y,step,step);
  }
}

function rockyRidge(c,w,h,y,rough,seed,color) {
  const rand=randomSource(seed);c.fillStyle=color;c.beginPath();c.moveTo(0,h);
  for(let i=0;i<=110;i++){
    const u=i/110,wave=.60*Math.sin(u*11+seed)+.25*Math.sin(u*21)+.15*Math.cos(u*49);
    c.lineTo(w*u,h*(y+rough*(wave+.13*rand())));
  }
  c.lineTo(w,h);c.closePath();c.fill();
}

function pineSpray(c,x,y,size,angle) {
  c.save();c.translate(x,y);c.rotate(angle);c.scale(size,size);
  c.strokeStyle='rgba(75,60,47,.8)';c.lineCap='round';c.lineWidth=5;
  c.beginPath();c.moveTo(0,0);c.bezierCurveTo(26,-6,20,-14,48,-17);c.stroke();
  c.lineWidth=2;
  for(let i=0;i<15;i++){
    const u=i/14, px=6+u*41,py=-3-u*14;
    for(let n=0;n<8;n++){
      const theta=-2.73+n*.32+.24*Math.sin(i*.9);
      const l=8+5*Math.cos(n*.7+i*.6);
      c.beginPath();c.moveTo(px,py);c.quadraticCurveTo(px+Math.cos(theta)*l*.6,py+Math.sin(theta)*l*.9,px+Math.cos(theta)*l,py+Math.sin(theta)*l);c.stroke();
    }
  }c.restore();
}

export function screenPainting(finalHall) {
  return paper(1536,768,(c,w,h)=>{
    const rand=randomSource(52);foil(c,w,h,rand);
    rockyRidge(c,w,h,.73,.079,7,'rgba(121,114,99,.24)');
    rockyRidge(c,w,h,.84,.055,11,'rgba(117,102,78,.23)');
    rockyRidge(c,w,h,.94,.033,32,'rgba(110,94,67,.22)');
    for(let i=0;i<17;i++){
      const x=rand()*w,y=h*(.76+rand()*.21);
      c.fillStyle='rgba(246,217,158,.46)';c.beginPath();c.ellipse(x,y,44+rand()*120,1+rand()*4,-.015,0,Math.PI*2);c.fill();
    }
    for(const sign of [-1,1]){
      c.save();c.translate(sign>0?0:w,h*.80);c.scale(sign,1);
      c.lineCap='round';c.strokeStyle='rgba(76,61,51,.80)';c.lineWidth=13;c.beginPath();
      c.moveTo(-12,50);c.bezierCurveTo(53,47,67,5,123,-11);c.bezierCurveTo(153,-20,190,-13,238,-48);c.stroke();
      for(let i=0;i<11;i++)pineSpray(c,39+i*18,18-i*5.6,1.1-.03*i,i%3?-.07:-.63);
      c.restore();
    }
    chrysanthemum(c,w*.50,h*.405,h*(finalHall?.235:.205),'#a56b31','#c08d45');
    for(let i=0;i<3700;i++){c.fillStyle=i%3?'rgba(255,245,203,.085)':'rgba(100,74,41,.055)';c.fillRect(rand()*w,rand()*h,.8+rand()*2,1);}
  });
}

export function bannerPainting(indigo) {
  return paper(256,640,(c,w,h)=>{
    c.beginPath();c.moveTo(0,0);c.lineTo(w,0);c.lineTo(w,h-57);c.lineTo(w/2,h);c.lineTo(0,h-57);c.closePath();c.clip();
    const fill=c.createLinearGradient(0,0,w,0);
    const shades=indigo?['#1c303e','#354b57','#233845']:['#713035','#a14742','#743134'];
    fill.addColorStop(0,shades[0]);fill.addColorStop(.38,shades[1]);fill.addColorStop(1,shades[2]);c.fillStyle=fill;c.fillRect(0,0,w,h);
    c.strokeStyle='#ca9b5a';c.lineWidth=4;c.beginPath();c.moveTo(6,0);c.lineTo(6,h-61);c.lineTo(w/2,h-8);c.lineTo(w-6,h-61);c.lineTo(w-6,0);c.stroke();
    for(let i=0;i<100;i++){
      const x=(i%8)*38,y=Math.floor(i/8)*55+310;
      c.strokeStyle='rgba(230,173,105,.13)';c.lineWidth=1;
      for(let r=3;r<23;r+=5){c.beginPath();c.arc(x+((i>>3)%2)*17,y,r,Math.PI,Math.PI*2);c.stroke();}
    }
    chrysanthemum(c,w*.5,h*.31,77,'#f2ce86','#c59859');
  });
}

export function floorStone() {
  return paper(1024,1024,(c,w,h)=>{
    const random=randomSource(584);
    c.fillStyle='#3f3439';c.fillRect(0,0,w,h);
    for(let j=0;j<4;j++)for(let i=0;i<4;i++){
      const x=i*256,y=j*256,v=Math.round(random()*12);
      const fill=c.createLinearGradient(x,y,x+246,y+257);
      fill.addColorStop(0,`rgb(${98+v},${78+v},${82+v})`);fill.addColorStop(1,`rgb(${90+v},${74+v},${82+v})`);
      c.fillStyle=fill;c.fillRect(x+1,y+1,254,254);
      c.fillStyle='rgba(239,207,172,.17)';c.fillRect(x+1,y+2,253,1);c.fillRect(x+1,y+2,1,252);
    }
    for(let i=0;i<4300;i++){c.fillStyle=i%2?'rgba(231,197,169,.045)':'rgba(37,34,47,.05)';c.fillRect(random()*w,random()*h,random()*4+1,random()*2+1);}
    for(let i=0;i<75;i++){
      const x=random()*w,y=random()*h,l=random()*49+10;
      c.strokeStyle='rgba(237,199,175,.065)';c.lineWidth=.85;c.beginPath();c.moveTo(x,y);c.bezierCurveTo(x+l*.3,y+5,x+l*.8,y-7,x+l,y-4);c.stroke();
    }
  });
}

function embroiderAisle(c,w,h){
  // Small, staggered sprays of mist, sewn with a single couched thread.
  const mist=new Path2D();
  mist.moveTo(-44,4);mist.lineTo(-23,4);mist.bezierCurveTo(-19,4,-18,-3,-11,-3);
  mist.bezierCurveTo(-6,-3,-5,-1,-4,0);mist.bezierCurveTo(-6,-14,12,-17,18,-6);
  mist.bezierCurveTo(21,-1,26,-3,31,-3);mist.lineTo(40,-3);
  mist.moveTo(-20,10);mist.lineTo(0,10);mist.bezierCurveTo(7,10,9,5,18,5);mist.lineTo(34,5);
  c.save();c.lineCap='round';
  for(let row=0;row<8;row++){
    const xs=row%2?[.50]:[.24,.76];
    for(const x of xs){
      c.save();c.translate(w*x,(row+.5)*h/8);
      const direction=(row%4<2)===(x>.5)?1:-1;
      c.scale(direction,.92);
      c.strokeStyle='rgba(204,150,82,.72)';c.lineWidth=1.8;c.stroke(mist);
      c.setLineDash([2,5]);c.strokeStyle='rgba(247,206,136,.58)';c.lineWidth=.8;c.stroke(mist);
      c.restore();
    }
  }
  c.restore();
}

export function silkRunner(embroidered=false) {
  return paper(512,1024,(c,w,h)=>{
    const random=randomSource(18), gradient=c.createLinearGradient(0,0,w,0);
    gradient.addColorStop(0,'#762936');gradient.addColorStop(.28,'#a44249');gradient.addColorStop(.62,'#a94349');gradient.addColorStop(1,'#832f39');
    c.fillStyle=gradient;c.fillRect(0,0,w,h);
    for(const side of [0,w-22]){
      c.fillStyle='#bd985e';c.fillRect(side,0,22,h);c.fillStyle='#654637';c.fillRect(side+2,0,2,h);c.fillRect(side+17,0,2,h);
      for(let y=0;y<h;y+=15){c.save();c.translate(side+11,y);c.rotate(Math.PI*.25);c.fillStyle='#e2bd7d';c.fillRect(-2.5,-2.5,5,5);c.restore();}
    }
    if(embroidered)embroiderAisle(c,w,h);
    for(let i=0;i<1500;i++){c.fillStyle=i%2?'rgba(66,33,38,.045)':'rgba(253,227,178,.045)';c.fillRect(23+random()*(w-46),random()*h,3+random()*19,1);}
  });
}

export function entranceLacquer(){
  return paper(1024,512,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,w,h);
    g.addColorStop(0,'#193539');g.addColorStop(.42,'#35494a');g.addColorStop(.78,'#233234');g.addColorStop(1,'#142d30');
    c.fillStyle=g;c.fillRect(0,0,w,h);
    const random=randomSource(213);
    for(const side of [-1,1]){
      c.save();c.translate(side<0?w:0,0);c.scale(side,1);
      for(let stalk=0;stalk<5;stalk++){
        const x=23+stalk*43,top=35+random()*152,lean=40+random()*55;
        c.lineCap='round';
        for(let node=0;node<5;node++){
          const t=node/5,x0=x+lean*t,y0=h-(h-top)*t;
          c.strokeStyle=stalk%2?'#937849':'#b7985d';c.lineWidth=5;
          c.beginPath();c.moveTo(x0,y0);c.lineTo(x0+lean/5,y0-(h-top)/5+3);c.stroke();
          if(node<2)continue;
          const dx=(stalk%2?1:-1)*(30+random()*20),dy=-22-random()*22;
          c.lineWidth=2;c.beginPath();c.moveTo(x0,y0);c.quadraticCurveTo(x0+dx*.6,y0-4,x0+dx,y0+dy);c.stroke();
          for(let n=0;n<4;n++){
            c.save();c.translate(x0+dx*(.56+n*.14),y0+dy*(.46+n*.18));
            c.rotate((n%2?.7:-.6)+Math.sign(dx)*.48);c.fillStyle=n%2?'#bfa169':'#927946';
            c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(-8,-13,0,-34);c.quadraticCurveTo(6,-11,0,0);c.fill();c.restore();
          }
        }
      }
      c.restore();
    }
    for(const x of [w*.33,w*.67])chrysanthemum(c,x,h*.43,44,'#d4ac68','#a17b48');
  });
}

export function floorSeal() {
  return paper(1024,1024,(c,w)=>{
    const r=w*.455;c.translate(w/2,w/2);
    for(const [radius,weight,color] of [[r,6,'#c9995d'],[r-9,2,'#e1b478'],[r-20,1.5,'#b88a54']]){
      c.strokeStyle=color;c.lineWidth=weight;c.beginPath();c.arc(0,0,radius,0,2*Math.PI);c.stroke();
    }
    for(let k=0;k<8;k++){
      c.save();c.rotate(k*Math.PI*.25);c.translate(0,-r+14);c.rotate(Math.PI*.25);
      c.fillStyle='#d9b075';c.fillRect(-5,-5,10,10);c.restore();
    }
    chrysanthemum(c,0,0,w*.115,'#dbb071','#bf904e');
  });
}

export function strawWeave() {
  return paper(384,512,(ctx,w,h)=>{
    const random=randomSource(6992);
    ctx.fillStyle='#f6eedb';ctx.fillRect(0,0,w,h);
    // Four overlapping reed strands per course; tiny offsets keep the weave alive at grazing angles.
    for(let j=0;j<h;j+=3){
      ctx.fillStyle=`rgba(95,76,50,${.075+random()*.13})`;ctx.fillRect(0,j,w,.84);
      for(let k=0;k<5;k++){
        const x=k*w/5+random()*7-3;
        ctx.fillStyle=`rgba(110,83,59,${.035+random()*.082})`;ctx.fillRect(x,j+.8,w/5-2,1.1);
        ctx.fillStyle='rgba(255,251,236,.31)';ctx.fillRect(x,j+2,w/5-2,.6);
      }
    }
    for(let i=0;i<w;i+=13){ctx.fillStyle='rgba(119,103,70,.065)';ctx.fillRect(i,0,.83,h);}
  });
}

export function lacquerGrain() {
  return paper(256,512,(ctx,w,h)=>{
    const random=randomSource(491);ctx.fillStyle='#f7f4ee';ctx.fillRect(0,0,w,h);
    for(let j=0;j<200;j++){
      const x=random()*w,y=random()*h;
      ctx.lineWidth=random()*2.0+.38;ctx.strokeStyle=`rgba(98,62,48,${random()*.10+.012})`;
      ctx.beginPath();ctx.moveTo(x,y-100);ctx.bezierCurveTo(x-2.5,y-38,x+5,y+29,x+1,y+145);ctx.stroke();
    }
  });
}

export function lanternPaper() {
  return paper(160,224,(ctx,w,h)=>{
    const g=ctx.createRadialGradient(w*.5,h*.62,3,w*.48,h*.52,h*.72);
    g.addColorStop(0,'#fff1cf');g.addColorStop(.5,'#ffe3a7');g.addColorStop(1,'#d9a267');
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    for(let y=0;y<h;y+=5){ctx.fillStyle='rgba(154,110,62,.054)';ctx.fillRect(0,y,w,.6);}
    chrysanthemum(ctx,w*.5,h*.48,24,'#a88a60','#b89764');
    ctx.strokeStyle='rgba(139,100,65,.30)';ctx.lineWidth=1.2;ctx.strokeRect(9,10,w-18,h-20);
  });
}

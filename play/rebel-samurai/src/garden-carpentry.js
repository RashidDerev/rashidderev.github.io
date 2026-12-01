import * as T from '../vendor/three.module.min.js';
import { beamProfile, tiledRoof, villageSurfaces, windowBay } from './village-carpentry.js';

function roundel(k,g,x,y,z,r,field,gild){
  const mount=k.group(x,z,0,y,g);
  // The plaque is finished on both faces so the entrance reads from either bank.
  for(const side of [-1,1]){
    const disk=k.cylinder(mount,0,0,side*.132,r,r,.045,field,32);disk.rotation.x=Math.PI/2;
    const ring=k.mesh(mount,new T.TorusGeometry(r*.91,.012,6,32),gild,0,0,side*.160);
    for(let j=0;j<5;j++){
      const a=j*Math.PI*2/5,p=k.mesh(mount,new T.SphereGeometry(1,9,6),gild,.32*r*Math.sin(a),.32*r*Math.cos(a),ring.position.z);
      p.scale.set(.20*r,.33*r,.021);p.rotation.z=-a;
    }
    const heart=k.cylinder(mount,0,0,side*.171,r*.105,r*.105,.025,gild,10);heart.rotation.x=Math.PI/2;
  }
}

export function gardenGate(k){
  const g=k.group(-.75,15.1),red=k.mat(0xa64a38,'wood'),lip=k.mat(0x77372e,'wood');
  const cap=k.mat(0x3e444a),brass=k.mat(0xc3a062,'metal'),stone=k.mat(0x9b9385);
  for(const s of [-1,1]){
    const x=s*1.91;
    k.box(g,x,.09,0,.69,.19,.71,stone);
    k.cylinder(g,x,.23,0,.30,.38,.19,stone,12);
    const foot=[x,.29,0],top=[s*1.72,3.65,0];
    k.stick(g,foot,top,.179,red,20);
    k.stick(g,foot,[x-s*.022,.69,0],.193,cap,20);
    for(const y of [.67,2.54,3.29]){
      const xx=x-s*.19*(y-.29)/3.36;
      k.stick(g,[xx,y,0],[xx-s*.004,y+.048,0],.191,brass,20);
    }
    k.box(g,s*1.74,3.48,0,.48,.15,.49,lip);
    for(const dir of [-1,1])k.box(g,s*2.01,2.71,dir*.14,.16,.09,.080,brass);
  }
  k.box(g,0,2.73,0,4.77,.205,.235,red);
  k.box(g,0,3.19,0,.26,.73,.20,red);
  function sweep(length,y,depth,height,material,rise){
    const slices=[];
    for(let j=0;j<=24;j++){
      const u=j/12-1,x=u*length*.5,base=y+rise*u**4,d=depth*.5;
      slices.push([[x,base,-d],[x,base,d],[x,base+height,d],[x,base+height,-d]]);
    }
    beamProfile(k,g,slices,material);
  }
  sweep(5.40,3.47,.46,.19,red,.24);
  sweep(5.54,3.65,.54,.07,lip,.26);
  sweep(5.64,3.72,.61,.096,cap,.265);
  roundel(k,g,0,3.135,0,.286,cap,brass);
  const straw=k.mat(0xb39761),binding=k.mat(0x7f6a48),paper=k.mat(0xeee2c9);
  const rope=x=>2.58-.195*(1-(x/1.83)**2);
  const knots=28;
  for(let i=0;i<knots;i++){
    const a=3.66*(i/knots-.5),b=a+3.66/knots;
    k.stick(g,[a,rope(a),-.15],[b,rope(b),-.15],.039,straw,8);
    if(i%2===0)k.stick(g,[a,rope(a),-.15],[a+.023,rope(a+.023),-.15],.043,binding,8);
  }
  for(const x of [-1.18,-.59,0,.59,1.18]){
    const drop=rope(x)-.06;
    const ribbon=k.group(x,-.15,0,drop,g);
    for(let j=0;j<3;j++){
      const strip=k.box(ribbon,-j*.025,-j*.068-.034,-j*.009,.079,.093,.013,paper);
      strip.rotation.z=-.23;strip.rotation.x=j%2?.34:-.29;
    }
  }
  // Dressed thresholds sit flush with a short gravel approach.
  for(let i=0;i<3;i++)k.box(g,0,.003,-.65+i*.67,3.34,.055,.63,stone);
}

export function teaPavilion(k){
  const g=k.group(-7.45,10.85,-.63),s=villageSurfaces(k),w=4.75,d=3.55;
  const plate=tiledRoof(k,g,s,w,d,2.47,1.03,true);
  k.box(g,0,.17,.03,w+.05,.33,d+.10,s.masonry);
  for(let j=0;j<15;j++)k.box(g,0,.355,-1.79+j*.253,w+.14,.106,.246,s.planks);
  k.box(g,0,.095,-2.04,2.44,.19,.49,s.masonry);
  k.box(g,0,.23,-1.86,2.28,.12,.41,s.sill);
  for(const x of [-w/2,0,w/2])for(const z of [-d/2,d/2]){
    k.box(g,x,.25,z,.27,.48,.28,s.masonry);
    k.box(g,x,(plate+.38)/2,z,.162,plate-.38,.17,s.joinery);
    k.box(g,x,plate-.16,z,.31,.11,.27,s.sill);
  }
  for(const z of [-d/2,d/2])k.box(g,0,plate-.058,z,w+.26,.19,.20,s.joinery);
  // Set the screens back a full bay under the projecting roof. Their recess
  // and the bench are lit by the same sun that makes the shadow on the gravel.
  const front=-.44,back=d/2;
  k.box(g,0,(plate+.38)/2,back-.04,w-.14,plate-.38,.11,s.plaster);
  for(const sign of [-1,1]){
    const x=sign*(w/2-.085);
    k.box(g,x,(plate+.39)/2,(back+front)/2,.12,plate-.39,back-front,s.plaster);
    for(const y of [.56,2.1])k.box(g,x,y,(back+front)/2,.16,.076,back-front,s.sill);
    for(const z of [front,.65,back])k.box(g,x,(plate+.38)/2,z,.165,plate-.38,.12,s.joinery);
  }
  for(let i=0;i<2;i++){
    const x=(i-1.5)*1.10;windowBay(k,g,s,x,front,1.07,.39,plate-.095,false);
    k.box(g,x-.546,(plate+.39)/2,front+.006,.075,plate-.39,.12,s.joinery);
  }
  // A round bamboo-lattice window and an open bay reveal the depth of the room.
  const wallX=1.46,cy=1.44,r=.48,top=plate-.12;
  const shape=new T.Shape();shape.moveTo(-.79,.40-cy);shape.lineTo(.79,.40-cy);shape.lineTo(.79,top-cy);shape.lineTo(-.79,top-cy);shape.closePath();
  const circle=new T.Path();circle.absarc(0,0,r,0,Math.PI*2,true);shape.holes.push(circle);
  const panel=new T.ExtrudeGeometry(shape,{depth:.082,bevelEnabled:false,curveSegments:32});
  k.mesh(g,panel,s.plaster,wallX,cy,front);
  k.mesh(g,new T.TorusGeometry(r,.037,8,48),s.joinery,wallX,cy,front-.016);
  for(const off of [-.26,-.11,.11,.26]){
    const edge=Math.sqrt(r*r-off*off);
    k.stick(g,[wallX+off,cy-edge,front+.030],[wallX+off,cy+edge,front+.030],.014,s.sill,8);
  }
  k.stick(g,[wallX-r,cy-.01,front+.05],[wallX+r,cy-.01,front+.05],.018,s.sill,8);
  k.box(g,.67,(plate+.39)/2,front,.10,plate-.39,.15,s.joinery);
  k.box(g,.29,.45,.55,.77,.087,2.0,k.mat(0xb5a57c));
  k.box(g,.33,1.50,1.64,.52,1.20,.025,k.mat(0x776b52));
  k.box(g,.33,1.51,1.617,.42,.95,.021,k.mat(0xd7c59f));
  k.stick(g,[.24,1.13,1.598],[.34,1.82,1.598],.014,s.sill,6);
  for(const [i,y] of [1.29,1.42,1.56,1.65].entries()){
    const sign=i%2?-1:1;
    const leaf=k.mesh(g,new T.SphereGeometry(1,8,5),s.joinery,.29+sign*.048,y,1.598);
    leaf.scale.set(.022,.085,.008);leaf.rotation.z=-sign*.68;
  }
  k.box(g,0,plate-.11,front,4.62,.19,.17,s.joinery);
  k.box(g,1.08,.70,-.94,1.75,.09,.37,s.sill);
  for(const x of [.43,1.73])k.box(g,x,.54,-.94,.105,.30,.29,s.joinery);
  k.lantern(g,-1.26,plate-.42,-1.70,.68);
}

export function pondBridge(k,left,right,soil){
  const span=Math.hypot(right[0]-left[0],right[1]-left[1]),dx=(right[0]-left[0])/span,dz=(right[1]-left[1])/span;
  const mx=(left[0]+right[0])/2,mz=(left[1]+right[1])/2;
  const g=k.group(mx,mz,-Math.atan2(dz,dx)),half=span/2+.86,width=1.19;
  const timber=k.mat(0x995144,'wood'),rail=k.mat(0xb45643,'wood'),dark=k.mat(0x6b493b,'wood');
  const boards=[0xad8261,0xb18666,0xb88a68,0xa77d60].map(c=>k.mat(c,'wood'));
  const stone=k.mat(0x9e998c),footing=k.mat(0x807e76),metal=k.mat(0x5b5853,'metal');
  const terrain=(x,z)=>soil(mx+x*dx-z*dz,mz+x*dz+z*dx);
  const ends=[-1,1].map(side=>Math.max(...[-.7,0,.7].map(z=>terrain(side*half,z))));
  const slope=(ends[1]-ends[0])/(2*half);
  const deck=x=>.19+ends[0]+slope*(x+half)+.55*(1-(x/half)**2);
  function archBeam(z,offset,h,d,material){
    const sections=[];
    for(let i=0;i<=32;i++){
      const x=half*(2*i/32-1),y=deck(x)+offset;
      sections.push([[x,y,z-d/2],[x,y,z+d/2],[x,y+h,z+d/2],[x,y+h,z-d/2]]);
    }
    beamProfile(k,g,sections,material);
  }
  for(const side of [-1,1]){
    // Foundations begin below the waterline and extend into solid ground.
    const entryLevel=ends[side>0?1:0];
    k.box(g,side*(half-.43),entryLevel-.14,0,.92,.43,width+.18,footing);
    k.box(g,side*(half+.07),entryLevel+.018,0,.70,.18,width+.39,stone);
    k.box(g,side*(half+.52),entryLevel-.003,0,.44,.11,width+.31,stone);
    for(const edge of [-1,1]){
      k.box(g,side*(half-.37),entryLevel-.085,edge*(width*.5+.085),.99,.37,.23,footing);
      k.box(g,side*(half-.30),entryLevel+.107,edge*(width*.5+.085),.83,.079,.255,stone);
    }
    if(side>0)for(let j=0;j<7;j++){
      // The outer landing turns uphill into the orchard. Each slab is bedded
      // into this slope; the inner landing opens directly onto the paved walk.
      const x=half+.99+j*.55,z=.075*j+.045*j*j,along=.30,across=.49;
      const y=terrain(x,z),step=k.cylinder(g,x,y+.016,z,.68,.66,.105,stone,8);
      step.scale.set(.52,1,.88);
      step.rotation.z=Math.atan2(terrain(x+along,z)-terrain(x-along,z),2*along);
      step.rotation.x=-Math.atan2(terrain(x,z+across)-terrain(x,z-across),2*across);
    }
  }
  for(const z of [-.46,.46])archBeam(z,-.235,.16,.135,dark);
  const count=Math.ceil(2*half/.205),pitch=2*half/count;
  for(let i=0;i<count;i++){
    const x=(i+.5)*pitch-half;
    const board=k.box(g,x,deck(x)-.052,0,pitch-.006,.104,width,boards[(i*7+Math.floor(i/3))%4]);
    board.rotation.z=Math.atan(slope-1.10*x/(half*half));
  }
  for(const z of [-.56,.56]){
    archBeam(z,.655,.081,.113,rail);archBeam(z,.295,.066,.069,timber);
    for(let i=0;i<=8;i++){
      const x=half*(i/4-1),y=deck(x);
      k.box(g,x,y+.32,z,.102,.79,.102,timber);
      if(i%2===0){k.box(g,x,y+.744,z,.131,.071,.131,metal);k.cylinder(g,x,y+.795,z,.036,.072,.043,metal,8);}
    }
  }
  return (x,z,margin=0)=>Math.abs((x-mx)*dx+(z-mz)*dz)<half+.73+margin &&
    Math.abs(-(x-mx)*dz+(z-mz)*dx)<width/2+margin;
}


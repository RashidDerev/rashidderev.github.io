import * as T from '../vendor/three.module.min.js';
import { randomSource } from './art.js';
import { flower } from './chapter-architecture.js';

function paintedMap(width,height,paint){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  paint(canvas.getContext('2d'),width,height);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  return map;
}

// Tile lips overlap in short horizontal courses. The ridge on each pan is
// painted at the same spacing as the little ceramic noses along the eave.
function firedClay(){
  const rng=randomSource(8391);
  const map=paintedMap(512,512,(c,w,h)=>{
    const columns=8,rows=6,dx=w/columns,dy=h/rows;
    c.fillStyle='#4e5261';c.fillRect(0,0,w,h);
    for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
      const x=i*dx,y=j*dy,tone=30+rng()*5;
      const shade=c.createLinearGradient(x,0,x+dx,0);
      for(const [t,v] of [[0,0],[.08,5],[.19,11],[.28,8],[.40,-1],[.48,-4],[.70,-1],[1,0]])
        shade.addColorStop(t,'hsl(219 14% '+(tone+v)+'%)');
      c.fillStyle=shade;c.fillRect(x,y,dx,dy+1);
      for(let n=0;n<16;n++){
        c.fillStyle=n%3?'rgba(212,208,194,.036)':'rgba(25,25,39,.045)';
        c.beginPath();c.ellipse(x+rng()*dx,y+rng()*dy,1+rng()*4,1+rng()*4,0,0,Math.PI*2);c.fill();
      }
      const lip=y+dy-4;
      c.strokeStyle='rgba(29,27,38,.46)';c.lineWidth=3;c.beginPath();c.moveTo(x,lip);
      c.bezierCurveTo(x+dx*.17,lip-3,x+dx*.20,lip-3,x+dx*.34,lip);
      c.quadraticCurveTo(x+dx*.64,lip+4,x+dx,lip);c.stroke();
      c.translate(0,-2);c.strokeStyle='rgba(204,197,187,.34)';c.lineWidth=1.4;c.stroke();c.translate(0,2);
    }
  });
  map.wrapS=map.wrapT=T.RepeatWrapping;
  return new T.MeshStandardMaterial({map,roughness:.84});
}

function limewash(){
  const rng=randomSource(107);
  const map=paintedMap(512,384,(c,w,h)=>{
    const wash=c.createLinearGradient(0,0,0,h);
    wash.addColorStop(0,'#b6a598');wash.addColorStop(.21,'#deceb6');
    wash.addColorStop(.68,'#e1d1b8');wash.addColorStop(1,'#cebaa0');
    c.fillStyle=wash;c.fillRect(0,0,w,h);
    for(let i=0;i<2600;i++){
      c.fillStyle=i%2?'rgba(83,62,44,.030)':'rgba(255,251,226,.066)';
      c.beginPath();c.ellipse(rng()*w,rng()*h,.4+rng()*6,.4+rng()*2,rng(),0,Math.PI*2);c.fill();
    }
  });
  return new T.MeshStandardMaterial({map,roughness:1});
}

function dyedCloth(color){
  const map=paintedMap(256,256,(c,w,h)=>{
    c.fillStyle=color;c.fillRect(0,0,w,h);
    for(let i=0;i<w;i+=5){c.fillStyle='rgba(236,217,189,.033)';c.fillRect(i,0,1,h);c.fillRect(0,i,w,1);}
    flower(c,w/2,h*.51,h*.28,'#efdbb4');
    c.fillStyle='rgba(226,205,169,.35)';c.fillRect(0,h*.90,w,2);
  });
  return new T.MeshStandardMaterial({map,roughness:1,side:T.DoubleSide});
}

export function villageSurfaces(k){
  return {
    tile:firedClay(),plaster:limewash(),fascia:k.mat(0x575462),ridge:k.mat(0x626570),
    soffit:k.mat(0x674c3e,'wood'),joinery:k.mat(0x634738,'wood'),sill:k.mat(0x946a4c,'wood'),
    planks:k.mat(0xa47c5a,'wood'),inset:k.mat(0x45362e,'wood'),shoji:k.mat(0xe3c9a2),
    masonry:k.mat(0x877d78),mortar:k.mat(0x716967),iron:k.mat(0x484142,'metal'),
    blueCloth:dyedCloth('#364e70'),redCloth:dyedCloth('#a0493e'),
  };
}

// A continuous rectangular-section sweep, including both end caps. Each
// profile is ordered looking down the run; winding is fixed per face using
// the local outward vector so back-face shadow passes see the same solid.
export function beamProfile(k,g,sections,mat){
  const verts=[],uv=[],indices=[],centre=points=>points.reduce((a,p)=>a.add(new T.Vector3(...p)),new T.Vector3()).multiplyScalar(1/points.length);
  function face(points,out){
    const start=verts.length/3,a=new T.Vector3(...points[0]);
    const cross=new T.Vector3(...points[1]).sub(a).cross(new T.Vector3(...points[2]).sub(a));
    if(cross.dot(out)<0)points=points.slice().reverse();
    for(const [i,p] of points.entries()){verts.push(...p);uv.push(i===1||i===2?1:0,i>=2?1:0);}
    for(let i=1;i<points.length-1;i++)indices.push(start,start+i,start+i+1);
  }
  for(let i=1;i<sections.length;i++){
    const prev=sections[i-1],next=sections[i],axis=centre(prev).lerp(centre(next),.5);
    for(let j=0;j<prev.length;j++){
      const jj=(j+1)%prev.length,p=[prev[j],next[j],next[jj],prev[jj]];
      face(p,centre(p).sub(axis));
    }
  }
  const end=sections.length-1;
  face(sections[0],centre(sections[0]).sub(centre(sections[1])));
  face(sections[end],centre(sections[end]).sub(centre(sections[end-1])));
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);geo.computeVertexNormals();k.mesh(g,geo,mat);
}

function timberBetween(k,g,a,b,width,depth,mat){
  const from=new T.Vector3(...a),to=new T.Vector3(...b),span=to.clone().sub(from);
  const mid=from.lerp(to,.5),m=k.box(g,mid.x,mid.y,mid.z,width,span.length(),depth,mat);
  m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),span.normalize());
}

// Wall, rafter and tile dimensions all come from this same profile. The
// gable stands over the end wall; the verge is farther out, over the eaves.
export function tiledRoof(k,g,s,w,d,eaveHeight,rise,open=false){
  const over=open?.36:.52,half=w/2+over,depth=d/2+over,thick=.085;
  const top=(x,z)=>{
    const v=Math.min(1,Math.abs(z)/depth);
    return eaveHeight+rise*(1-v)*(1-.25*v)+.14*Math.abs(x/half)**6*(.30+.70*v*v);
  };
  const wall=-depth+over,plate=top(0,wall)-thick-.057;
  const intervals=Math.ceil(w/.64)*2,rows=6,tiles=Math.round(2*half/.23);
  const vertex=(x,z,drop=0)=>[x,top(x,z)-drop,z];
  for(const dir of [-1,1]){
    for(const underside of [false,true]){
      const pos=[],uv=[],faces=[];
      for(let j=0;j<=rows;j++)for(let i=0;i<=intervals;i++){
        const x=(2*i/intervals-1)*half,z=dir*j/rows*depth;
        pos.push(...vertex(x,z,underside?thick:0));
        uv.push(i/intervals*tiles/8,1-j/rows*Math.max(1,Math.round(depth/.32))/6);
        if(i===intervals||j===rows)continue;
        const a=j*(intervals+1)+i,b=a+1,c=a+intervals+1,e=c+1;
        if((dir>0)!==underside)faces.push(a,c,b,b,c,e);
        else faces.push(a,b,c,b,e,c);
      }
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geo.setIndex(faces);geo.computeVertexNormals();k.mesh(g,geo,underside?s.soffit:s.tile);
    }
    const eave=[];
    for(let i=0;i<=intervals;i++){
      const x=(2*i/intervals-1)*half,z=dir*depth,y=top(x,z);
      eave.push([[x,y+.01,z-dir*.07],[x,y,z+dir*.025],[x,y-thick-.06,z+dir*.025],[x,y-thick-.06,z-dir*.07]]);
    }
    beamProfile(k,g,eave,s.fascia);
    for(let i=0;i<tiles;i++){
      const x=half*((i+.19)/tiles*2-1),z=dir*depth,y=top(x,z);
      k.stick(g,[x,y+.017,z+dir*.017],[x,top(x,z-dir*.15)+.014,z-dir*.15],.034,s.ridge,8);
    }
    for(const sign of [-1,1]){
      const verge=[];
      for(let j=0;j<=rows;j++){
        const x=sign*half,z=dir*depth*j/rows,y=top(x,z);
        verge.push([[x-sign*.085,y+.022,z],[x+sign*.018,y+.022,z],[x+sign*.018,y-thick-.056,z],[x-sign*.085,y-thick-.056,z]]);
      }
      beamProfile(k,g,verge,s.fascia);
    }
    const rafters=Math.ceil(w/(open?.49:.55));
    for(let i=0;i<=rafters;i++){
      const x=w*(i/rafters-.5),zOuter=dir*(depth-.08),zInner=open?0:dir*(d/2-.19);
      timberBetween(k,g,vertex(x,zInner,thick+.042),vertex(x,zOuter,thick+.042),.077,.090,s.sill);
    }
  }
  const ridge=[];
  for(let i=0;i<=intervals;i++){
    const x=(i/intervals*2-1)*(half+.055),y=top(x,0);
    ridge.push([[x,y-.062,-.117],[x,y+.081,-.117],[x,y+.141,-.055],[x,y+.141,.055],[x,y+.081,.117],[x,y-.062,.117]]);
  }
  beamProfile(k,g,ridge,s.ridge);
  for(const sign of [-1,1]){
    const x=w/2*sign,low=plate-.115;
    if(!open){
      const points=[],uv=[];
      for(let j=-rows;j<rows;j++){
        const z=d/2*j/rows,zz=d/2*(j+1)/rows;
        const a=[x,low,z],b=vertex(x,z,thick*.82),c=vertex(x,zz,thick*.82),e=[x,low,zz];
        const quad=sign>0?[a,b,c,a,c,e]:[a,c,b,a,e,c];
        for(const p of quad){points.push(...p);uv.push(.5+p[2]/d,.12+(p[1]-low)/rise*.76);}
      }
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.computeVertexNormals();k.mesh(g,geo,s.plaster);
    }
    // The king post and collar tie bear on the wall (or on the well posts).
    const xx=x+sign*(open?0:.012),tie=plate-.064;
    k.box(g,xx,tie,0,.16,.16,d+.12,s.joinery);
    for(const z of open?[0]:[-d*.26,0,d*.26]){
      const height=top(x,z)-thick-tie;
      k.box(g,xx,tie+height/2,z,.122,height,.118,s.joinery);
    }
    for(const dir of [-1,1]){
      for(let i=0;i<3;i++){
        const a=dir*i*d/6,b=dir*(i+1)*d/6;
        timberBetween(k,g,vertex(xx,a,thick+.046),vertex(xx,b,thick+.046),.14,.105,s.joinery);
      }
    }
  }
  return plate;
}

function shopCloth(k,g,s,front,width,height,color,split){
  const mount=k.group(0,front,0,height,g);
  const clothWidth=width*.62,reach=split?.32:.75,drop=split?.08:.51;
  const pigment=color===k.red?'#a0493e':'#364e70';
  for(const sign of [-1,1]){
    const x=sign*(clothWidth/2-.09);
    k.box(mount,x,-.13,-.012,.10,.38,.16,s.joinery);
    timberBetween(k,mount,[x,-.28,-.027],[x,-drop+.02,-reach],.055,.055,s.sill);
  }
  k.stick(mount,[-clothWidth/2-.06,-drop,-reach],[clothWidth/2+.06,-drop,-reach],.036,s.joinery);
  if(!split){
    const cover=new T.PlaneGeometry(clothWidth,1,12,4),p=cover.attributes.position;
    for(let i=0;i<p.count;i++){
      const t=.5-p.getY(i);
      p.setXYZ(i,p.getX(i),.03-(drop+.025)*t-.039*Math.sin(t*Math.PI),-reach*t);
      const u=cover.attributes.uv.getX(i);
      cover.attributes.uv.setX(i,.5+(u-.5)*clothWidth/Math.hypot(reach,drop));
    }
    const index=cover.index.array;
    for(let i=0;i<index.length;i+=3)[index[i+1],index[i+2]]=[index[i+2],index[i+1]];
    cover.computeVertexNormals();k.mesh(mount,cover,color===k.red?s.redCloth:s.blueCloth);
  }
  const count=split?4:3,ww=clothWidth/count,hh=split?.55:.23;
  for(let n=0;n<count;n++){
    const geo=new T.PlaneGeometry(ww-.016,hh,6,3),p=geo.attributes.position;
    for(let i=0;i<p.count;i++){
      const u=p.getX(i)/ww+.5,v=.5-p.getY(i)/hh;
      p.setZ(i,-.023*Math.cos(u*Math.PI*2+n*.45)*(.4+v));
      p.setY(i,p.getY(i)+.017*v*Math.cos(u*Math.PI*2+n));
      geo.attributes.uv.setX(i,.5+(geo.attributes.uv.getX(i)-.5)*ww/hh);
    }
    geo.computeVertexNormals();
    const ink=split&&n===1?(color===k.red?s.redCloth:s.blueCloth):k.mat(pigment);
    const panel=k.mesh(mount,geo,ink,ww*(n+.5-count/2),-drop-hh/2,-reach-.024);
    panel.rotation.y=Math.PI;
  }
}

function wallPost(k,g,s,x,z,bottom,top){
  k.box(g,x,(top+bottom)/2,z,.132,top-bottom,.15,s.joinery);
}

export function windowBay(k,g,s,x,z,w,base,lintel,slats){
  const sill=base+.54,top=lintel-.12;
  k.box(g,x,(top+sill)/2,z+.065,w,top-sill,.065,slats?s.inset:s.shoji);
  const bars=slats?10:5;
  for(let j=0;j<=bars;j++)k.box(g,x+(j/bars-.5)*w,(top+sill)/2,z-.010,.035,top-sill,.064,s.sill);
  for(const f of [0,.37,.73,1])k.box(g,x,sill+f*(top-sill),z-.018,w+.045,.045,.067,s.sill);
  const n=Math.ceil(w/.235);
  for(let j=0;j<n;j++)k.box(g,x+((j+.5)/n-.5)*w,base+.25,z+.023,w/n-.008,.50,.083,s.planks);
  k.box(g,x,sill-.028,z-.034,w+.08,.082,.132,s.joinery);
}

// A recessed shop bay with a sill that projects over the boardwalk.
function potteryBay(k,g,s,x,z,w,base,lintel){
  const counter=base+.58;
  k.box(g,x,(lintel+base)/2,z+.182,w,lintel-base,.036,s.inset);
  k.box(g,x,base+.28,z+.024,w,.54,.10,s.sill);
  for(const y of [counter,lintel-.58])k.box(g,x,y,z+.025,w+.035,.071,.51,s.planks);
  const jars=[k.mat(0x6b8482),k.mat(0xa66a4f),k.mat(0xc39c77)];
  for(let i=0;i<6;i++){
    const size=[.23,.16,.19,.145,.19,.16][i],xx=x+((i%3)-1)*w*.28;
    const profile=[[.53,0],[.70,.09],[.96,.34],[1,.63],[.86,.85],[.54,1.02],[.54,1.14],[.63,1.14],[.64,1.21],[.48,1.21],[.45,1.05]].map(([r,h])=>new T.Vector2(r*size,h*size*1.45));
    k.mesh(g,new T.LatheGeometry(profile,14),jars[i%3],xx,(i<3?counter:lintel-.58)+.035,z-.034);
  }
}

export function marketHouse(k,s,{x,z,rotation,width:w,depth:d,height:h,rise,kind,accent}){
  const g=k.group(x,z,rotation),front=-d/2,base=.34;
  const plate=tiledRoof(k,g,s,w,d,h,rise),loft=kind===5,lintel=loft?2.32:plate-.42;
  k.box(g,0,.13,0,w+.16,.29,d+.15,s.mortar);
  k.box(g,0,.275,0,w+.10,.12,d+.10,s.masonry);
  // The front bays sit behind the post faces, with real window and door reveals.
  k.box(g,0,(plate+base)/2,.11,w,plate-base,d-.22,s.plaster);
  for(const zz of [front,-front])k.box(g,0,plate+.018,zz,w+.15,.09,.15,s.soffit);
  for(const sign of [-1,1]){
    const xx=sign*w/2;
    for(const zz of [front,0,-front])wallPost(k,g,s,xx,zz,base-.045,plate);
    for(const y of [base,lintel,plate-.07])k.box(g,xx,y,0,.145,.12,d+.13,s.joinery);
    for(let i=0;i<4;i++)k.box(g,xx,(base+.32),front+(i+.5)*d/4,.105,.60,d/4-.015,s.planks);
    // A shaded service window occupies one side bay; its projecting frame
    // leaves a readable sill and jambs even when the facade faces the sun.
    const zz=sign*d*.235,sw=d*.31,sh=.83,wy=1.60;
    k.box(g,xx+sign*.028,wy,zz,.09,sh,sw,s.inset);
    for(let n=0;n<=7;n++)k.box(g,xx+sign*.091,wy,zz+sw*(n/7-.5),.080,sh,.037,s.sill);
    for(const yy of [wy-sh/2,wy+sh/2])k.box(g,xx+sign*.069,yy,zz,.175,.077,sw+.13,s.joinery);
    if(loft){
      k.box(g,xx+sign*.068,3.19,0,.06,.67,d*.58,s.inset);
      for(let n=-3;n<=3;n++)k.box(g,xx+sign*.106,3.19,n*d*.075,.07,.67,.043,s.sill);
      for(const y of [2.83,3.55])k.box(g,xx+sign*.084,y,0,.14,.081,d*.63,s.joinery);
    }
  }
  k.box(g,0,base/2-.04,front-.36,w+.15,.19,.76,s.masonry);
  const boards=Math.ceil(w/.32);
  for(let n=0;n<boards;n++)k.box(g,w*((n+.5)/boards-.5),.262,front-.33,w/boards-.010,.095,.79,s.planks);
  const span=w/3;
  for(let i=0;i<=3;i++)wallPost(k,g,s,-w/2+span*i,front,base-.04,plate);
  for(const y of [base,lintel,plate-.055])k.box(g,0,y,front,w+.11,.13,.155,s.joinery);
  k.box(g,0,(lintel+plate)/2,front+.03,w-.10,plate-lintel-.10,.073,s.plaster);
  if(loft){
    for(const bx of [-w/3,0,w/3]){
      const ww=w*.235;
      k.box(g,bx,3.21,front-.025,ww,.73,.077,s.inset);
      for(let n=0;n<=8;n++)k.box(g,bx+ww*(n/8-.5),3.21,front-.085,.045,.73,.069,s.sill);
      for(const y of [2.83,3.59])k.box(g,bx,y,front-.066,ww+.105,.089,.132,s.joinery);
    }
  }
  const door=kind%3;
  k.box(g,(door-1)*span,.062,front-.88,span*.91,.14,.37,s.masonry);
  for(let i=0;i<3;i++){
    const bx=(i-1)*span,bw=span-.135;
    if(i!==door){
      if(kind<=1 && i===2)potteryBay(k,g,s,bx,front,bw,base+.035,lintel);
      else windowBay(k,g,s,bx,front,bw,base+.035,lintel,kind===2||kind===4);
      continue;
    }
    k.box(g,bx,(lintel+base)/2,front+.13,bw,lintel-base,.09,s.inset);
    k.box(g,bx,(lintel+base)/2,front+.066,bw-.09,lintel-base-.08,.046,s.sill);
    const upper=lintel-.18,lower=base+.49;
    k.box(g,bx,(upper+lower)/2,front+.031,bw-.19,upper-lower,.036,s.shoji);
    for(let n=0;n<=6;n++)k.box(g,bx+(n/6-.5)*(bw-.18),(upper+lower)/2,front+.002,.035,upper-lower,.046,s.joinery);
    for(const t of [0,.34,.69,1])k.box(g,bx,lower+(upper-lower)*t,front,w/3-.27,.041,.045,s.sill);
    k.box(g,bx+.31*bw,base+.83,front-.029,.042,.165,.045,s.iron);
  }
  if(kind!==4)shopCloth(k,g,s,front-.08,w,lintel+.065,accent,kind%2===1);
  const lx=(door===2?-1:1)*w*.395;
  k.box(g,lx,lintel+.13,front-.18,.082,.095,.43,s.joinery);
  k.lantern(g,lx,lintel-.30,front-.363,.72);
  return g;
}

export function gardenFence(k,s,x,z,length){
  const g=k.group(x,z,Math.PI/2);
  const bays=Math.ceil(length/1.65);
  k.box(g,0,.16,0,length,.33,.27,s.masonry);
  for(let i=0;i<=bays;i++)k.box(g,length*(i/bays-.5),.73,0,.133,1.44,.144,s.joinery);
  for(const y of [.43,1.10,1.37])k.box(g,0,y,0,length+.095,.082,.12,s.sill);
  const slats=Math.ceil(length/.16);
  for(let j=0;j<slats;j++)
    k.box(g,length*((j+.5)/slats-.5),.82,-.05,.103,1.03,.047,s.planks);
}

export function marketWell(k,s,x,z){
  const g=k.group(x,z,-.23);
  const w=1.91,d=1.43,h=2.27,rise=.64;
  const plate=tiledRoof(k,g,s,w,d,h,rise,true);
  for(const side of [-1,1]){
    const x=side*w/2;
    k.box(g,x,plate*.5,0,.17,plate,.19,s.joinery);
    for(const dir of [-1,1])
      timberBetween(k,g,[x,plate-.53,0],[x,plate-.09,dir*d*.37],.095,.105,s.sill);
  }
  const stone=[0x998982,0xa5988a,0x978986,0xaea297,0x9b9591].map(c=>k.mat(c));
  const rng=randomSource(341),tau=2*Math.PI;
  const grout=[[.695,.01],[.965,.01],[.965,.65],[.695,.65],[.695,.01]].map(([a,b])=>new T.Vector2(a,b));
  k.mesh(g,new T.LatheGeometry(grout,48),s.mortar);
  for(let row=0;row<4;row++){
    const coping=row===3,n=coping?12:14,outer=coping?1.046:.99,inner=coping?.65:.68;
    const floor=row*.214,ceil=floor+(coping?.125:.204);
    for(let j=0;j<n;j++){
      const sections=[];
      const r=outer+rng()*.017,cap=ceil+rng()*.011;
      for(let t=0;t<=3;t++){
        const a=(j+.50*(row%2)+.014+.972*t/3)*tau/n,c=Math.cos(a),v=Math.sin(a);
        sections.push([[r-.017,floor],[r,floor+.025],[r,cap-.026],[r-.025,cap],[inner+.019,cap],[inner,cap-.020],[inner,floor]].map(([rad,y])=>[rad*c,y,rad*v]));
      }
      beamProfile(k,g,sections,stone[Math.floor(rng()*stone.length)]);
    }
  }
  k.cylinder(g,0,.18,0,.71,.71,.025,k.mat(0x415f61),32);
  const rope=k.mat(0xa58359),axle=1.70;
  k.stick(g,[-1.11,axle,0],[1.19,axle,0],.092,s.joinery,12);
  for(let j=0;j<12;j++){
    const coil=k.cylinder(g,-.21+j*.032,axle,0,.121,.121,.031,rope,12);
    coil.rotation.z=Math.PI/2;
  }
  k.stick(g,[1.16,axle,0],[1.16,axle-.23,.13],.043,s.sill);
  k.stick(g,[1.12,axle-.23,.13],[1.33,axle-.23,.13],.048,s.joinery);
  const bucketY=.73,bucketZ=-.11;
  k.stick(g,[.08,axle,-.11],[.08,bucketY+.37,bucketZ],.020,rope);
  const pail=[[.119,0],[.156,.045],[.176,.23],[.171,.263],[.151,.263],[.145,.10]].map(([a,b])=>new T.Vector2(a,b));
  k.mesh(g,new T.LatheGeometry(pail,12),s.planks,.08,bucketY,bucketZ);
  for(const [hh,r] of [[.045,.157],[.211,.177]])k.cylinder(g,.08,bucketY+hh,bucketZ,r,r,.016,s.iron,12);
  for(const sign of [-1,1])k.stick(g,[.08+sign*.151,bucketY+.24,bucketZ],[.08,bucketY+.37,bucketZ],.017,s.iron);
}

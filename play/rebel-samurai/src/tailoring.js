import * as THREE from '../vendor/three.module.min.js';

function geometry(p,uv,index,colors=null) {
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  if(colors)g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(index);g.computeVertexNormals();return g;
}

// Descending rings; the last rings can turn inward and upward for an open hem.
export function clothLoft(rings,{segments=64,folds=0,foldDepth=0,cap=true,colorFolds=false,phase=0}={}) {
  const p=[],uv=[],c=[],index=[];
  rings.forEach(([y,rx,rz,cx=0,cz=0],row)=>{
    const t=row/(rings.length-1);
    for(let j=0;j<=segments;j++) {
      const a=j/segments*Math.PI*2,f=folds?Math.cos(a*folds+phase+.10*Math.sin(t*Math.PI)):0;
      const strength=.25+.75*Math.sin(Math.min(1,t*1.35)*Math.PI*.5),r=1+f*foldDepth*strength;
      p.push(cx+Math.cos(a)*rx*r,y+Math.sin(a*2)*.0025*Math.sin(t*Math.PI),cz+Math.sin(a)*rz*r);
      uv.push(j/segments,t);const shade=.985+f*.015*strength;c.push(shade,shade,shade);
      if(row<rings.length-1&&j<segments){const n=row*(segments+1)+j,b=n+1,d=n+segments+1;index.push(n,b,d,b,d+1,d);}
    }
  });
  if(cap)for(const row of [0,rings.length-1]) {
    const [y,,,cx=0,cz=0]=rings[row],center=p.length/3;p.push(cx,y,cz);uv.push(.5,.5);c.push(1,1,1);
    const start=row*(segments+1);for(let j=0;j<segments;j++)index.push(...(row===0?[center,start+j+1,start+j]:[center,start+j,start+j+1]));
  }
  return geometry(p,uv,index,colorFolds?c:null);
}

export function hakamaGeometry(side=1) {
  return clothLoft([[.065,.105,.103],[-.015,.117,.111],[-.10,.133,.122],[-.20,.148,.132],[-.30,.161,.141],[-.39,.171,.146],[-.455,.172,.145],[-.460,.165,.138],[-.435,.162,.136]],{folds:6,foldDepth:.065,phase:side*.4,cap:false,colorFolds:true});
}
export function sleeveGeometry() {
  return clothLoft([[.079,.025,.025],[.062,.062,.061],[.025,.085,.080],[-.035,.098,.087],[-.12,.105,.091],[-.21,.107,.091],[-.274,.101,.086],[-.277,.094,.080],[-.255,.091,.077]],{folds:3,foldDepth:.026,cap:false});
}
export function bracerGeometry() {
  return clothLoft([[.040,.043,.041],[-.015,.050,.046],[-.075,.052,.046],[-.16,.045,.040],[-.227,.034,.033],[-.242,.034,.033],[-.244,.030,.029],[-.226,.029,.028]],{segments:48,folds:4,foldDepth:.014,cap:false});
}
export function calfGeometry() {
  return clothLoft([[.037,.040,.039],[-.025,.046,.044],[-.095,.049,.044,.002,.003],[-.17,.047,.041,.001,.004],[-.26,.038,.034],[-.35,.029,.028],[-.425,.028,.027]],{segments:48});
}

function signedPower(n,p){return Math.sign(n)*Math.abs(n)**p;}
// High closed back collar; only the front of the opening drops into a V.
export function garmentTorso() {
  const rows=[
    {y:1.521,x:.066,z:.061,dip:.103},
    {y:1.494,x:.238,z:.127,dip:.156},
    {y:1.416,x:.232,z:.140,dip:.098},
    {y:1.304,x:.207,z:.141,dip:0},
    {y:1.184,x:.179,z:.133,dip:0},
    {y:1.090,x:.172,z:.135,dip:0},
    {y:1.024,x:.173,z:.136,dip:0},
  ];
  const p=[],uv=[],color=[],index=[],segments=96;
  rows.forEach((row,i)=>{
    for(let j=0;j<=segments;j++) {
      const a=j/segments*Math.PI*2,front=Math.max(0,Math.sin(a)),back=Math.max(0,-Math.sin(a));
      const x=signedPower(Math.cos(a),.80)*row.x,y=row.y-row.dip*front**3;
      const fold=Math.sin((x/row.x)*8+(y-1.1)*9)*.0022*back*Math.sin(i/(rows.length-1)*Math.PI);
      const z=signedPower(Math.sin(a),.82)*row.z-fold;
      p.push(x,y,z);uv.push(j/segments,i/(rows.length-1));
      const shade=1-Math.max(0,fold)*3;color.push(shade,shade,shade);
      if(i<rows.length-1&&j<segments){const n=i*(segments+1)+j,d=n+segments+1;index.push(n,n+1,d,n+1,d+1,d);}
    }
  });return geometry(p,uv,index,color);
}

// Fit decorative fabric to the actual jacket surface in the common bind pose.
// The same skin weights are then assigned to the jacket and its trim, so the
// seam stays attached during twisting instead of revealing a floating strip.
export function fitToGarment(strip,surface,clearance=.0014) {
  const sp=surface.attributes.position,sn=surface.attributes.normal,idx=surface.index,triangles=[];
  for(let i=0;i<idx.count;i+=3) {
    const ids=[idx.getX(i),idx.getX(i+1),idx.getX(i+2)];
    const triangle=new THREE.Triangle(...ids.map(n=>new THREE.Vector3().fromBufferAttribute(sp,n)));
    triangles.push({triangle,ids});
  }
  const p=strip.attributes.position,uv=strip.attributes.uv,point=new THREE.Vector3(),closest=new THREE.Vector3(),bestPoint=new THREE.Vector3(),bary=new THREE.Vector3(),normal=new THREE.Vector3(),temp=new THREE.Vector3();
  for(let i=0;i<p.count;i++) {
    point.fromBufferAttribute(p,i);let distance=Infinity,best=null;
    for(const entry of triangles) {
      entry.triangle.closestPointToPoint(point,closest);const d=closest.distanceToSquared(point);
      if(d<distance){distance=d;best=entry;bestPoint.copy(closest);}
    }
    best.triangle.getBarycoord(bestPoint,bary);normal.set(0,0,0);
    best.ids.forEach((id,j)=>normal.addScaledVector(temp.fromBufferAttribute(sn,id),bary.getComponent(j)));
    normal.normalize();bestPoint.addScaledVector(normal,clearance+Math.sin(uv.getX(i)*Math.PI)*.0012);
    p.setXYZ(i,bestPoint.x,bestPoint.y,bestPoint.z);
  }
  strip.computeVertexNormals();return strip;
}

export function coatSkirt(start=0,end=Math.PI*2) {
  const rows=[[1.061,.180,.148],[1.010,.199,.161],[.936,.229,.181],[.855,.261,.202],[.804,.281,.217],[.801,.276,.212],[.816,.270,.207]];
  const p=[],uv=[],index=[],segments=Math.max(20,Math.ceil((end-start)*18));
  rows.forEach(([y,rx,rz],row)=>{
    for(let j=0;j<=segments;j++) {
      const a=start+(end-start)*j/segments,fold=Math.cos(a*5+.3)*.007*Math.sin(row/(rows.length-1)*Math.PI*.6);
      p.push(Math.cos(a)*(rx+fold),y+Math.sin(a*2)*.004,Math.sin(a)*(rz+fold));uv.push(j/segments,row/(rows.length-1));
      if(row<rows.length-1&&j<segments){const n=row*(segments+1)+j,d=n+segments+1;index.push(n,n+1,d,n+1,d+1,d);}
    }
  });return geometry(p,uv,index);
}

export function curvedBand(points,width,{steps=40,across=6,normal=[0,0,1],roll=.0015}={}) {
  const path=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),n=new THREE.Vector3(...normal).normalize();
  const p=[],uv=[],index=[];
  for(let i=0;i<=steps;i++) {
    const t=i/steps,center=path.getPoint(t),tangent=path.getTangent(t).normalize(),side=new THREE.Vector3().crossVectors(tangent,n).normalize();
    for(let j=0;j<=across;j++) {
      const u=j/across,v=center.clone().addScaledVector(side,(u-.5)*width).addScaledVector(n,Math.sin(u*Math.PI)*roll);
      p.push(v.x,v.y,v.z);uv.push(u,t);
      if(i<steps&&j<across){const k=i*(across+1)+j,d=k+across+1;index.push(k,k+1,d,k+1,d+1,d);}
    }
  }
  return geometry(p,uv,index);
}

export function footGeometry() {
  const rows=[[-.061,-.024,.015,.016],[-.042,-.019,.037,.030],[0,-.014,.041,.034],[.055,-.023,.050,.028],[.112,-.032,.054,.023],[.155,-.037,.047,.020],[.182,-.040,.028,.015],[.193,-.041,.004,.006]];
  const p=[],uv=[],index=[],segments=40;
  rows.forEach(([z,y,rx,ry],row)=>{
    for(let j=0;j<=segments;j++){
      const a=j/segments*Math.PI*2;p.push(Math.cos(a)*rx,y+Math.sin(a)*ry,z);uv.push(j/segments,row/(rows.length-1));
      if(row<rows.length-1&&j<segments){const n=row*(segments+1)+j,d=n+segments+1;index.push(n,n+1,d,n+1,d+1,d);}
    }
  });
  for(const row of [0,rows.length-1]) {
    const [z,y]=rows[row],center=p.length/3,start=row*(segments+1);p.push(0,y,z);uv.push(.5,.5);
    for(let j=0;j<segments;j++)index.push(...(row===0?[center,start+j+1,start+j]:[center,start+j,start+j+1]));
  }
  return geometry(p,uv,index);
}
export function sandalSole(depth=.018) {
  const s=new THREE.Shape();s.moveTo(-.035,-.077);s.bezierCurveTo(-.063,-.076,-.060,-.026,-.061,.045);s.bezierCurveTo(-.077,.137,-.067,.204,-.021,.210);s.bezierCurveTo(.020,.220,.064,.198,.067,.157);s.bezierCurveTo(.071,.090,.057,.045,.056,-.025);s.bezierCurveTo(.054,-.068,.040,-.079,-.035,-.077);
  const g=new THREE.ExtrudeGeometry(s,{depth,bevelEnabled:true,bevelSize:.004,bevelThickness:.003,bevelSegments:3,curveSegments:14,steps:1});g.rotateX(Math.PI/2);return g;
}
export function roundedPanel(w,h,d,r=.01) {
  const s=new THREE.Shape(),x=w*.5-r,y=h*.5-r;
  s.moveTo(-x,-h*.5);s.lineTo(x,-h*.5);s.quadraticCurveTo(w*.5,-h*.5,w*.5,-y);s.lineTo(w*.5,y);s.quadraticCurveTo(w*.5,h*.5,x,h*.5);s.lineTo(-x,h*.5);s.quadraticCurveTo(-w*.5,h*.5,-w*.5,y);s.lineTo(-w*.5,-y);s.quadraticCurveTo(-w*.5,-h*.5,-x,-h*.5);
  const g=new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:true,bevelSize:r*.5,bevelThickness:r*.55,bevelSegments:3,curveSegments:6,steps:1});g.translate(0,0,-d*.5);return g;
}
export function sashGeometry(width,length,phase=0) {
  const p=[],uv=[],index=[];
  for(let i=0;i<=20;i++)for(const side of [-1,1]){
    const t=i/20;p.push(side*width*.5,-t*length,-Math.sin(t*2.1)*.042+Math.sin(t*4+phase)*.009*t);uv.push(side<0?0:1,1-t);
    if(i<20&&side===-1){const n=i*2;index.push(n,n+1,n+2,n+1,n+3,n+2);}
  }return geometry(p,uv,index);
}

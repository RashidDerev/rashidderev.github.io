import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries } from '../vendor/addons/utils/BufferGeometryUtils.js';
import { lengthenGuardCoat } from './guard-kusazuri.js';

const TAU=Math.PI*2;
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
const smooth=THREE.MathUtils.smoothstep;
const black=0x22262e, oxblood=0x722c35, gold=0xe0ac51, gilt=0xf5d387, bronze=0xa87843;
const steel=0x343f4d, silver=0x858281;
const finishes={
  lacquer:new THREE.MeshStandardMaterial({vertexColors:true,metalness:.14,roughness:.37,side:THREE.DoubleSide}),
  metal:new THREE.MeshStandardMaterial({vertexColors:true,metalness:.42,roughness:.33,side:THREE.DoubleSide}),
  fibre:new THREE.MeshStandardMaterial({vertexColors:true,metalness:0,roughness:.88,side:THREE.DoubleSide}),
};
const regaliaTemplates=new Map();
const tailoredGeometry=new WeakMap();

// Ornament geometry is authored against the same bind-space landmarks as the
// clothing. Merge by finish per moving joint, sharing each template across guards.
class Fittings {
  constructor(){this.parts=new Map();}
  add(geometry,colour,finish='metal') {
    const geom=geometry.index?geometry.toNonIndexed():geometry;
    for(const attr of Object.keys(geom.attributes))if(attr!=='position'&&attr!=='normal')geom.deleteAttribute(attr);
    if(!geom.attributes.normal)geom.computeVertexNormals();
    const tint=new THREE.Color(colour), data=new Float32Array(geom.attributes.position.count*3);
    for(let i=0;i<data.length;i+=3)tint.toArray(data,i);
    geom.setAttribute('color',new THREE.BufferAttribute(data,3));
    if(!this.parts.has(finish))this.parts.set(finish,[]);
    this.parts.get(finish).push(geom);
  }
  oval(x,y,z,rx,ry,rz,colour,finish='metal') {
    this.add(new THREE.SphereGeometry(1,16,10).scale(rx,ry,rz).translate(x,y,z),colour,finish);
  }
  thread(points,radius,colour,finish='metal') {
    this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>v(...p))),Math.max(8,points.length*3),radius,5,false),colour,finish);
  }
  // An elliptical shell, including open visor and shoulder panels. Each row
  // has its own silhouette. Round bevels catch a highlight along a plate lip.
  shell(rows,colour,finish='lacquer',start=0,end=TAU,segments=32) {
    const positions=[],indices=[];
    for(const row of rows){
      const [y,rx,rz,cx=0,cz=0,tilt=0,raise=0]=row;
      for(let i=0;i<=segments;i++){
        const a=start+(end-start)*i/segments;
        positions.push(cx+rx*Math.sin(a),y+tilt*Math.sin(a)+raise*Math.cos(a),cz+rz*Math.cos(a));
      }
    }
    const w=segments+1;
    for(let j=0;j<rows.length-1;j++)for(let i=0;i<segments;i++){
      const a=j*w+i;indices.push(a,a+1,a+w,a+1,a+w+1,a+w);
    }
    const geom=new THREE.BufferGeometry();
    geom.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geom.setIndex(indices);geom.computeVertexNormals();
    this.add(geom,colour,finish);
  }
  crest(x,y,z,r,colour) {
    for(let i=0;i<12;i++){
      const a=i*TAU/12;
      this.add(new THREE.SphereGeometry(1,8,5).scale(r*.094,r*.44,r*.075)
        .rotateZ(-a).translate(x+Math.sin(a)*r*.49,y+Math.cos(a)*r*.49,z),colour);
    }
    this.oval(x,y,z,r*.18,r*.18,r*.10,colour);
  }
  finish(name) {
    const group=new THREE.Group();group.name=name;
    for(const [kind,list] of this.parts){
      const mesh=new THREE.Mesh(mergeGeometries(list),finishes[kind]);
      mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
    }
    return group;
  }
}

function profileFitting(f,points,z,depth,colour) {
  const shape=new THREE.Shape();
  shape.moveTo(...points[0]);
  for(const [x,y] of points.slice(1))shape.lineTo(x,y);
  shape.closePath();
  const geom=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSize:.0018,bevelThickness:.0018,bevelSegments:2});
  f.add(geom.translate(0,0,z),colour);
}

function kabuto(f,golden){
  const shell=golden?0x4a3e35:steel, edge=golden?gold:bronze;
  f.shell([[1.615,.117,.136,0,-.016],[1.626,.119,.138,0,-.016],[1.66,.118,.14,0,-.018],
    [1.706,.111,.126,0,-.024],[1.74,.083,.108,0,-.032],[1.761,.046,.064,0,-.041],[1.768,.009,.014,0,-.044]],shell);
  // Ribs converge on the crown boss.
  for(let i=0;i<12;i++){
    const a=i*TAU/12, sn=Math.sin(a),cs=Math.cos(a);
    f.thread([[sn*.118,1.632,-.016+cs*.138],[sn*.116,1.678,-.020+cs*.137],
      [sn*.081,1.742,-.032+cs*.107],[sn*.028,1.764,-.043+cs*.044]],.0027,golden?bronze:0x5a5b5c);
  }
  f.oval(0,1.769,-.045,.023,.009,.030,edge);
  // Shikoro splays at the nape while leaving the cheeks and eyes clear.
  for(let j=0;j<(golden?4:6);j++){
    const lower=Math.max(0,j-3), slope=lower*.009, opening=.9+lower*.075;
    const y=1.601-j*.024, rx=.129+j*.009-lower*.005,rz=.153+j*.010-lower*.004;
    f.shell([[y-.012,rx,rz,0,-.019,0,slope],[y-.009,rx+.001,rz+.001,0,-.019,0,slope],
      [y+.018,rx-.015,rz-.019,0,-.018,0,slope]],j%2?shell:black,'lacquer',opening,TAU-opening);
    f.shell([[y-.013,rx,rz,0,-.019,0,slope],[y-.009,rx+.0013,rz+.0013,0,-.019,0,slope]],edge,'metal',opening,TAU-opening);
    for(let i=0;i<18;i++){
      const a=opening+.12+i*(TAU-2*(opening+.12))/17;
      const laceY=y+slope*Math.cos(a);
      f.thread([[Math.sin(a)*(rx-.0015),laceY-.002,-.019+Math.cos(a)*(rz-.0015)],
        [Math.sin(a+.012)*(rx-.007),laceY+.010,-.019+Math.cos(a+.012)*(rz-.008)]],.0026,oxblood,'fibre');
    }
  }
  f.shell([[1.612,.148,.173,0,-.005,0,-.003],[1.616,.147,.173,0,-.005],
    [1.630,.117,.139,0,-.017]],shell,'lacquer',-1.49,1.49);
  f.shell([[1.612,.148,.174,0,-.005,0,-.003],[1.616,.148,.173,0,-.005]],edge,'metal',-1.49,1.49);
  // A folded brass kuwagata with a plum boss. The clear prongs keep the
  // silhouettes readable even when several helmets share the same frame.
  for(const sign of [-1,1]){
    profileFitting(f,[[.006,1.650],[.025,1.648],[.067,1.690],[.088,1.747],[.088,1.783],
      [.073,1.744],[.045,1.708],[.018,1.684]].map(([x,y])=>[sign*x,y]),.119,.006,edge);
  }
  f.oval(0,1.656,.134,.021,.021,.005,golden?oxblood:0x504038);
  f.crest(0,1.656,.140,.018,gilt);
}

function courtCap(f) {
  f.shell([[1.629,.105,.121,0,-.015],[1.636,.114,.14,0,-.017],[1.671,.112,.141,0,-.021],
    [1.713,.105,.132,0,-.025],[1.759,.089,.114,0,-.031],[1.779,.067,.093,0,-.039],
    [1.785,.025,.042,0,-.042],[1.787,.001,.002,0,-.043]],0x28242b,'fibre');
  f.shell([[1.635,.114,.141,0,-.017],[1.649,.114,.142,0,-.017]],0x9d6f3f);
  f.shell([[1.646,.115,.143,0,-.017],[1.649,.115,.143,0,-.017]],gilt);
  f.shell([[1.777,.002,.002,0,-.029],[1.777,.181,.032,0,-.029],[1.785,.189,.038,0,-.029],
    [1.793,.185,.036,0,-.029],[1.796,.002,.002,0,-.029]],gold,'metal',0,TAU,36);
  for(const s of [-1,1]){
    f.thread([[s*.161,1.782,-.034],[s*.163,1.739,-.035],[s*.159,1.703,-.030]],.0028,oxblood,'fibre');
    f.oval(s*.159,1.699,-.030,.004,.007,.004,gold);
  }
  f.crest(0,1.669,.123,.018,gold);
}

function shoulder(f,side,rank) {
  const s=side;
  const imperial=rank==='imperial';
  const edge=imperial?gilt:bronze, face=imperial?0xc89854:steel;
  // Front, side and back of the pauldron rotate with the native upper-arm
  // joint. Its medial edge remains open to the collar through high guards.
  const a=s<0?[Math.PI-.76,TAU+.76]:[-.76,Math.PI+.76];
  // The tiles sit on one stiff lined sleeve. Wrap it over the shoulder cap
  // so the lining is visible from inside the sode when the arm lifts.
  const drop=.094;
  f.shell([[1.351-drop,.079,.089,s*(.174+drop*.45),0,s*.003],
    [1.357,.093,.094,s*.174,0,-s*.005],
    [1.377,.078,.083,s*.173,0,s*.008],[1.391,.052,.058,s*.166,0],
    [1.397,.005,.007,s*.166,0]],0x503735,'lacquer');
  for(let i=0;i<4;i++){
    const y=1.362-i*.031, cx=s*(.174+i*.013), rx=.097+i*.001;
    const lift=-.007;
    const cross=s*lift;
    f.shell([[y-.009,rx,.103,cx,0,cross],[y-.005,rx+.002,.105,cx,0,cross],
      [y+.013,rx-.014,.087,cx,0,cross+.003*s]],face,imperial?'metal':'lacquer',...a,18);
    f.shell([[y-.009,rx+.001,.104,cx,0,cross],[y-.005,rx+.003,.106,cx,0,cross]],edge,'metal',...a,18);
    for(const t of [.28,.52,.76]){
      const angle=a[0]+(a[1]-a[0])*t;
      f.oval(cx+Math.sin(angle)*(rx+.001),y+.001+cross*Math.sin(angle),.102*Math.cos(angle),.0035,.004,.0035,oxblood);
    }
  }
  f.shell([[1.352,.103,.106,s*.174,0,0],
    [1.379,.080,.087,s*.174,0,s*.012],[1.392,.048,.064,s*.169,0],
      [1.399,.001,.001,s*.164,0]],face,imperial?'metal':'lacquer',0,TAU,26);
}

// Gate guards wear a hanging rectangular sode on the outside of the arm.
// Each gilt lame turns around the front and rear corners of the sleeve.
function guardSode(f,side){
  const at=(x,y,z)=>[side*x,y,z];
  f.shell([[1.247,.067,.081,side*.192],[1.331,.071,.086,side*.167],[1.355,.067,.079,side*.163],
    [1.381,.055,.071,side*.162],[1.394,.012,.016,side*.162]],0x483b3a);
  // The gilded top board and its two silk cords turn over the shoulder.
  // This also gives the hanging plates a visible attachment in front view.
  f.shell([[1.357,.075,.093,side*.171],[1.364,.082,.097,side*.172],
    [1.376,.080,.091,side*.171],[1.389,.058,.073,side*.168],
    [1.395,.014,.023,side*.164],[1.396,.001,.001,side*.164]],0xc79a59,'metal');
  f.oval(side*.164,1.396,0,.016,.005,.021,bronze);
  for(const z of [-.042,.042])
    f.thread([at(.140,1.392,z),at(.169,1.394,z),at(.213,1.39,z),at(.244,1.377,z),at(.253,1.361,z)],.0034,oxblood,'fibre');
  for(let i=0;i<4;i++){
    const y=1.341-.029*i,x=.253+.012*i,d=.109+.005*i;
    const face=(u,h,offset=0)=>at(x-.091*Math.abs(u)**2.6+(1-h)*.008+offset,
      y+h*.036-.003*u*u,d*u);
    const pos=[];
    for(let j=0;j<12;j++){
      const u=j/6-1,v=(j+1)/6-1,low=t=>Math.max(0,(Math.abs(t)-.92)*2.75);
      const corners=[face(u,low(u)),face(v,low(v)),face(v,1),face(u,1)];
      pos.push(...corners[0],...corners[1],...corners[2],...corners[0],...corners[2],...corners[3]);
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.computeVertexNormals();
    f.add(geo,i%2?0xc99548:0xdbaf61,'metal');
    const lip=Array.from({length:13},(_,n)=>face(n/6-1,Math.max(0,(Math.abs(n/6-1)-.92)*2.75),.0015));
    f.thread(lip,.0038,gilt);
    for(const u of [-.82,-.48,0,.48,.82]){
      f.thread([face(u-.045,.80,.0025),face(u,.48,.0045),face(u+.045,.80,.0025)],.0029,oxblood,'fibre');
    }
    for(const u of [-1,1])f.thread([face(u,.22),face(u,.94)],.003,bronze);
  }
}

function throatGuard(f,royal){
  // Rolled cloth shows above the low scoop of the cuirass and folds back onto the neck.
  f.shell([[1.405,.101,.100,0,-.007,0,-.015],[1.425,.089,.091,0,-.006,0,-.015],
    [1.449,.080,.081,0,-.004,0,-.018],[1.457,.075,.076,0,-.004,0,-.021],
    [1.454,.050,.056,0,-.003,0,-.021]],0xad4743,'fibre');
  // The dished bib sits on the cuirass with a low scoop under the chin.
  for(let i=0;i<3;i++){
    const y=1.356+i*.026,rx=.136-i*.017,rz=.129-i*.014;
    const row=(h,spread)=>[y+h,rx+spread,rz+spread,0,-.008,0,-.030+i*.004];
    f.shell([row(-.005,.002),row(0,.003),row(.029,-.011)],royal?0xc29655:i===2?0x55423a:steel);
    f.shell([row(-.006,.0035),row(-.001,.004)],i===2?gilt:bronze,'metal');
    for(const a of [-.93,-.50,.50,.93]){
      const sn=Math.sin(a),cs=Math.cos(a);
      f.oval((rx-.003)*sn,y+.010+(-.030+i*.004)*cs,-.008+(rz-.003)*cs,.0038,.0044,.0037,oxblood,'fibre');
    }
  }
  if(royal)f.shell([[1.431,.087,.087,0,-.005,0,-.010],[1.448,.080,.080,0,-.005,0,-.007],
    [1.451,.078,.079,0,-.005,0,-.007]],gilt,'metal');
}

function shinGuard(f,side,royal){
  const profile=[
    [.108,.188,.056,.056,-.019],[.137,.186,.058,.057,-.018],
    [.202,.183,.065,.063,-.015],[.268,.179,.069,.071,-.012],[.329,.177,.068,.073,-.009],
  ];
  function point(row,a,lift=0){
    const [y,x,rx,rz,cz]=row;
    return [side*x+(rx+lift)*Math.sin(a),y,cz+(rz+lift)*Math.cos(a)];
  }
  const shaft=profile.map(([y,x,rx,rz,cz])=>[y,rx,rz,side*x,cz]);
  if(royal)f.shell([[.079,.052,.057,side*.189,-.016],...shaft],0x433438,'fibre');
  const plates=royal?shaft.map(([y,rx,rz,x,z])=>[y,rx+.002,rz+.002,x,z]):shaft;
  for(let j=-2;j<=2;j++){
    const az=j*.42,r=.184;
    f.shell(plates,royal?(j%2?0x8b6345:0xb1844f):j%2?0x454951:steel,'lacquer',az-r,az+r,5);
    f.thread(profile.map(row=>point(row,az,royal?.004:.0016)),.0023,royal?gilt:bronze);
  }
  for(const i of [1,3]){
    const [y,x,rx,rz,cz]=profile[i];
    f.shell([[y-.006,rx+.004,rz+.004,side*x,cz],[y+.006,rx+.004,rz+.004,side*x,cz]],oxblood,'fibre');
    if(royal)f.shell([[y+.005,rx+.005,rz+.005,side*x,cz],[y+.008,rx+.005,rz+.005,side*x,cz]],gold,'fibre');
  }
  if(royal)for(const s of [-1,1]){
    const edge=1.37*s, rows=profile.slice(1);
    f.thread(rows.map(row=>point(row,edge,.003)),.002,gold,'fibre');
    for(let i=0;i<rows.length-1;i++){
      const mid=rows[i].map((v,k)=>(v+rows[i+1][k])*.5);
      f.thread([point(rows[i],edge,.003),point(mid,edge+s*.39,.004),point(rows[i+1],edge,.003)],.0024,gilt,'fibre');
    }
  }
}

function embroideredBoot(f,side){
  // Arched leather vamp follows the toe and heel of the existing weighted sole.
  const sections=[[-.078,.181,.024,.060],[-.050,.184,.050,.091],[-.016,.189,.053,.135],
    [.020,.194,.055,.124],[.060,.200,.057,.098],[.101,.207,.061,.087],
    [.143,.211,.059,.076],[.173,.211,.044,.068],[.185,.210,.013,.050],[.187,.210,.002,.027]];
  const at=([z,x,r,h],a,lift=0)=>[side*(x+r*Math.cos(a)),.023+(h-.023+lift)*Math.sin(a),z];
  const pts=[],idx=[],steps=16;
  for(const section of sections)for(let j=0;j<=steps;j++)pts.push(...at(section,j*Math.PI/steps));
  for(let i=0;i<sections.length-1;i++)for(let j=0;j<steps;j++){
    const a=i*(steps+1)+j,b=a+steps+1;
    if(side>0)idx.push(a,a+1,b,a+1,b+1,b);else idx.push(a,b,a+1,a+1,b,b+1);
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));
  geometry.setIndex(idx);geometry.computeVertexNormals();f.add(geometry,0x4b3638,'fibre');
  for(const section of [sections[4],sections[6]]){
    f.thread(Array.from({length:15},(_,j)=>at(section,(j+1)*Math.PI/16,.002)),.0023,gold,'fibre');
  }
  for(const s of [-1,1]){
    const atSide=(row,t)=>at(sections[row],Math.PI*.5+s*t,.0026);
    f.thread([atSide(4,.04),atSide(5,.51),atSide(6,.07)],.0024,gilt,'fibre');
    f.thread(sections.slice(0,-1).map(row=>at(row,s>0?.12:Math.PI-.12,.001)),.0021,bronze,'fibre');
  }
}

// The raised obi has the same cut as the lower jacket. The front gains
// more depth than the back, so the volume reads as a belly in profile.
const shogunCut={
  breadth:.245,girth:.195,forward:.020,
  fullness(x,y){
    const top=THREE.MathUtils.lerp(1.29,1.141,smooth(Math.abs(x),.095,.177));
    return smooth(y,.52,.945)*(1-smooth(y,1.066,top));
  }
};

function buckle(f,rank) {
  const r=rank==='emperor'?.044:.024;
  const offset=rank==='emperor'?shogunCut.fullness(0,1.003)*((.149-.016)*shogunCut.girth+shogunCut.forward):0;
  f.oval(0,1.003,.149+offset,r,r,.009,bronze);
  f.oval(0,1.003,.154+offset,r*.86,r*.86,.006,rank==='emperor'?gold:black);
  f.crest(0,1.003,.162+offset,r*.68,gilt);
}

// Interpolate the front surface of the actual broad-cheeked sculpt. Hair
// follows the lip, cheek and chin even at the corners, visible in profile.
function facialDepth(geometry) {
  const {position}=geometry.attributes, index=geometry.index, faces=[];
  for(let i=0;i<(index?.count??position.count);i+=3){
    const tri=[0,1,2].map(k=>new THREE.Vector3().fromBufferAttribute(position,index?index.getX(i+k):i+k));
    const [a,b,c]=tri, ymin=Math.min(a.y,b.y,c.y), ymax=Math.max(a.y,b.y,c.y);
    if(ymin>1.6||ymax<1.445||Math.max(a.z,b.z,c.z)<.015)continue;
    const ab=b.clone().sub(a),ac=c.clone().sub(a),det=ab.x*ac.y-ab.y*ac.x;
    if(Math.abs(det)>1e-12)faces.push({a,ab,ac,det,ymin,ymax});
  }
  return (x,y)=>{
    let z=-Infinity;
    for(const f of faces){
      if(y<f.ymin||y>f.ymax)continue;
      const dx=x-f.a.x,dy=y-f.a.y,u=(dx*f.ac.y-dy*f.ac.x)/f.det,w=(f.ab.x*dy-f.ab.y*dx)/f.det;
      if(u>=-1e-5&&w>=-1e-5&&u+w<=1.00001)z=Math.max(z,f.a.z+u*f.ab.z+w*f.ac.z);
    }
    return Number.isFinite(z)?z:.099;
  };
}

function gildedMenpo(f,face) {
  const depth=facialDepth(face);
  // The top dips below each cheekbone and rises only over the tip of the nose.
  // Sample the same bind-space face as the beard, including its profile.
  function plate(u,t,lift=0) {
    const side=u*u;
    const x=u*(.081+.010*t);
    const chin=1.454+.052*side;
    const top=1.529+.025*Math.exp(-22*side)+.022*side;
    const y=chin+(top-chin)*t;
    const clearance=.013+.007*(1-side);
    const z=depth(x,y)+clearance+.004*Math.sin(Math.PI*t)*(1-side)+lift;
    return [x,y,z];
  }
  const cols=24,rows=9,positions=[],indices=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    positions.push(...plate(2*i/cols-1,j/rows));
    if(j===rows||i===cols)continue;
    const a=j*(cols+1)+i,b=a+cols+1;
    indices.push(a,a+1,b,b,a+1,b+1);
  }
  const shell=new THREE.BufferGeometry();
  shell.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  shell.setIndex(indices);shell.computeVertexNormals();
  f.add(shell,0xc49346);
  // Turn the edge back toward the lining so the spaced plate has a visible lip in profile.
  const contour=[];
  for(let i=0;i<cols;i++)contour.push(i);
  for(let j=0;j<rows;j++)contour.push(j*(cols+1)+cols);
  for(let i=cols;i>0;i--)contour.push(rows*(cols+1)+i);
  for(let j=rows;j>0;j--)contour.push(j*(cols+1));
  const rim=[],rimFaces=[];
  for(const [i,index] of contour.entries()){
    const [x,y,z]=positions.slice(index*3,index*3+3);
    rim.push(x,y,z,x*.98,y+(1.509-y)*.035,z-.007);
    const a=2*i,b=2*((i+1)%contour.length);
    rimFaces.push(a,a+1,b,b,a+1,b+1);
  }
  const lipMesh=new THREE.BufferGeometry();
  lipMesh.setAttribute('position',new THREE.Float32BufferAttribute(rim,3));
  lipMesh.setIndex(rimFaces);lipMesh.computeVertexNormals();f.add(lipMesh,bronze);
  for(const t of [0,1]){
    const lip=Array.from({length:17},(_,i)=>plate(i/8-1,t,.0008));
    f.thread(lip,t===1?.0021:.0027,t===1?gilt:bronze);
  }
  // Paired cloud scrolls embossed into the cheeks, and a recessed lip line.
  const scroll=[[.19,.54],[.37,.61],[.57,.72],[.76,.71],[.81,.59],[.73,.51],[.65,.55]];
  for(const side of [-1,1]){
    f.thread(scroll.map(([u,t])=>plate(side*u,t)),.0024,bronze);
    f.thread(scroll.map(([u,t])=>plate(side*u,t+.029,.0016)),.00135,gilt);
    const stud=v(...plate(side*.93,.68,.002)),hinge=v(side*.122,1.550,.078);
    const along=hinge.clone().sub(stud),length=along.length();
    along.normalize();
    const normal=along.clone().cross(v(0,1,0)).normalize(),up=normal.clone().cross(along);
    const tab=new THREE.SphereGeometry(1,16,8).scale(length*.58,.009,.004);
    const centre=stud.clone().lerp(hinge,.5);
    tab.applyMatrix4(new THREE.Matrix4().makeBasis(along,up,normal));
    f.add(tab.translate(centre.x,centre.y,centre.z),gold);
    f.oval(hinge.x,hinge.y,hinge.z,.0055,.008,.007,bronze);
    f.oval(hinge.x+side*.004,hinge.y,hinge.z+.002,.003,.004,.004,gilt);
    f.oval(stud.x,stud.y,stud.z,.0055,.0055,.004,gilt);
  }
  f.thread([[-.40,.50],[-.23,.46],[0,.49],[.23,.46],[.40,.50]].map(([u,t])=>plate(u,t,.0013)),.0016,0x795035);
}

function imperialBeard(f,face) {
  const depth=facialDepth(face);
  const dark=0xd0cec6, mid=0xe9e6dc, light=0xfff8e9;
  for(const s of [-1,1]){
    f.shell([[1.540,.001,.003,s*.091,.036],[1.557,.005,.010,s*.094,.037],
      [1.587,.007,.016,s*.097,.031],[1.614,.009,.021,s*.098,.023],
      [1.638,.007,.021,s*.097,.013]],mid,'fibre',0,TAU,14);
    // The moustache follows the cheek at the root, then falls away from it.
    const row=(t,u)=>{
      const x=s*(.0015+.072*t-.011*t**3);
      const top=1.518+.006*Math.sin(t*Math.PI)-.045*t**1.8;
      const breadth=.001+.016*Math.sin(Math.PI*(.19+.80*t));
      const y=top-u*breadth;
      const root=depth(x,y)+.002, tip=depth(s*.047,1.50)+.001;
      const z=THREE.MathUtils.lerp(root,tip,smooth(t,.60,.98))+.0065*Math.sin(Math.PI*u)*Math.sin(Math.PI*(.09+.89*t));
      return [x,y,z];
    };
    const pts=[],idx=[];
    for(let i=0;i<=16;i++)for(let j=0;j<=5;j++)pts.push(...row(i/16,j/5));
    for(let i=0;i<16;i++)for(let j=0;j<5;j++){let a=i*6+j;idx.push(a,a+1,a+6,a+6,a+1,a+7);}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));geo.setIndex(idx);geo.computeVertexNormals();f.add(geo,dark,'fibre');
    for(let j=0;j<5;j++){
      const line=[];
      for(let i=0;i<7;i++){const p=row(.06+i*.14,.12+.14*j+.08*Math.sin(i*.45));p[2]+=.0005;line.push(p);}
      f.thread(line,.00085,j===2?light:mid,'fibre');
    }
    for(const line of [[[.043,1.559],[.054,1.559],[.065,1.568]],
      [[.055,1.558],[.069,1.564],[.077,1.572]],[[.028,1.525],[.036,1.519],[.044,1.505]]]){
      const crease=line.map(([x,y])=>[s*x,y,depth(s*x,y)+.0004]);
      f.thread(crease,.00068,0xc49b80,'fibre');
    }
  }
  // The beard leaves the chin and tapers forward, clear of the wrap collar.
  const rows=[[1.383,.0015,.003,.122],[1.401,.010,.009,.119],[1.427,.022,.016,.115],
    [1.451,.032,.018,.110],[1.468,.032,.014,.109],[1.479,.023,.008,.113],[1.487,.008,.003,.115]];
  f.shell(rows.map(([y,rx,rz,cz])=>[y,rx,rz,0,cz]),dark,'fibre',0,TAU,20);
  for(const s of [-1,1]){
    for(let i=0;i<3;i++){
      const w=.005+i*.008;
      f.thread([[s*w,1.478,.121-i*.0013],[s*w*1.13,1.456,.129-i*.0018],
        [s*w*.90,1.429,.131-i*.0019],[s*w*.43,1.407,.130-i*.0014],
        [s*w*.14,1.392,.128-i*.0008]],.0011,i===1?light:mid,'fibre');
    }
  }
}

function getTemplates(rank,face) {
  if(regaliaTemplates.has(rank))return regaliaTemplates.get(rank);
  const parts=new Map();
  function make(bone,name,build) {
    const f=new Fittings();build(f);parts.set(bone,f.finish(name));
  }
  make('Head',rank==='emperor'?'Court cap and beard':'Laced kabuto',f=>{
    if(rank==='emperor'){courtCap(f);imperialBeard(f,face);}
    else {
      kabuto(f,rank==='imperial');
      if(rank==='imperial')gildedMenpo(f,face);
    }
  });
  for(const side of rank==='emperor'?[]:[-1,1]){
    const joint='UpperArm'+(side<0?'R':'L');
    make(joint,'Sode',f=>rank==='guard'?guardSode(f,side):shoulder(f,side,rank));
    const suffix=side<0?'R':'L',royal=rank==='imperial';
    make('Shin'+suffix,'Laced suneate',f=>shinGuard(f,side,royal));
    if(royal)make('Foot'+suffix,'Embroidered boot',f=>embroideredBoot(f,side));
    for(const mesh of parts.get(joint).children)mesh.position.set(-side*.009,-.019,0);
  }
  if(rank!=='emperor')make('Chest','Lacquered throat guard',f=>throatGuard(f,rank==='imperial'));
  make('Hips','Chrysanthemum girdle',f=>buckle(f,rank));
  if(rank!=='emperor')for(const mesh of parts.get('Hips').children)mesh.position.z=rank==='imperial'?.027:.013;
  regaliaTemplates.set(rank,parts);return parts;
}

export function equipCourtRank(rank,skeleton,face) {
  for(const [name,template] of getTemplates(rank,face)){
    const index=skeleton.bones.findIndex(b=>b.name==='skin:'+name);
    const mount=template.clone(true);
    mount.matrix.copy(skeleton.boneInverses[index]);mount.matrixAutoUpdate=false;
    skeleton.bones[index].add(mount);
  }
}

const mantleSides=new Map();
export function addCourtMantle(actor,skeleton,bindMatrix) {
  for(const arm of actor.arms){
    const side=arm.side;
    if(!mantleSides.has(side)){
      const suffix=side<0?'R':'L';
      const joint=name=>skeleton.bones.findIndex(b=>b.name==='skin:'+name);
      const ids=['Chest','Clavicle'+suffix,'UpperArm'+suffix].map(joint);
      const pos=[],bones=[],weights=[],tint=[],idx=[],colour=new THREE.Color();
      const along=[0,.018,.038,.07,.13,.21,.34,.48,.62,.75,.86,.925,.944,.962,.983,1];
      const across=[-1,-.96,-.925,-.89,-.79,-.63,-.43,-.20,0,.20,.43,.63,.79,.89,.925,.96,1];
      const length=along.length, width=across.length;
      for(const bottom of [false,true]){
        for(const u of along)for(const r of across){
          const arc=Math.sin(u*Math.PI),sweep=Math.abs(r);
          const x=side*(.064+.226*u-sweep*sweep*.022*arc);
          const y=1.380+.031*arc+.017*u*u-.052*r*r-(bottom?.011:0);
          const z=r*(.039+.058*arc+.022*u)-.013;
          pos.push(x,y,z);
          const upper=smooth(u,.19,.76)*.83, chest=(1-smooth(u,.02,.54))*.88;
          bones.push(...ids,0);weights.push(chest,1-chest-upper,upper,0);
          const rim=sweep>.96||u>.983||u<.018;
          const binding=(sweep>.925&&sweep<=.96)||(u>.944&&u<=.962);
          colour.setHex(rim?gilt:binding?bronze:bottom?oxblood:gold);
          if(!bottom)colour.multiplyScalar(.94+.08*arc+.04*Math.cos(r*Math.PI*3)*arc);
          tint.push(colour.r,colour.g,colour.b);
        }
      }
      const layer=width*length;
      function quad(a,b,c,d){idx.push(a,b,d,b,c,d);}
      for(let j=0;j<length-1;j++)for(let i=0;i<width-1;i++){
        const a=j*width+i,b=a+1,c=b+width,d=a+width;
        quad(a,b,c,d);quad(d+layer,c+layer,b+layer,a+layer);
        if(j===0)quad(b,a,a+layer,b+layer);
        if(j===length-2)quad(d,c,c+layer,d+layer);
        if(i===0)quad(a,d,d+layer,a+layer);
        if(i===width-2)quad(c,b,b+layer,c+layer);
      }
      if(side<0)idx.reverse();
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      geo.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
      geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(bones,4));
      geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
      geo.setIndex(idx);geo.computeVertexNormals();mantleSides.set(side,geo);
    }
    const mesh=new THREE.SkinnedMesh(mantleSides.get(side),finishes.metal);
    mesh.name='Gilt court mantle';mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;
    arm.upper.add(mesh);mesh.bind(skeleton,bindMatrix);
  }
}

// The red inner robe runs continuously between the two ivory front facings.
// Broader pleats bridge the moving knees without exposing the inside of the coat.
let underRobe=null;
export function addInnerRobe(parent,skeleton,outer) {
  if(!underRobe){
    const cols=26, pos=[], tint=[], weights=[], bones=[], indices=[];
    const levels=[...Array.from({length:22},(_,i)=>i/22),.985,.986,.993,.994,1];
    const original=outer.geometry.attributes.position;
    const tailored=tailorEmperor(outer).attributes;
    const edges=[[],[]];
    // Find both sewn edges in the authored jacket. The under-panel inherits
    // their weights exactly, even when the two shins take opposite strides.
    for(let i=0;i<original.count;i++){
      const x=original.getX(i),y=original.getY(i),z=original.getZ(i);
      const edgeX=.0147+(.969-y)*.218;
      if(z<.092||Math.abs(Math.abs(x)-edgeX)>.004||y>.975)continue;
      edges[x>0?1:0].push({i,y});
    }
    for(const edge of edges)edge.sort((a,b)=>a.y-b.y);
    function at(edge,y){
      const hi=edge.findIndex(point=>point.y>=y);
      const b=edge[hi<0?edge.length-1:hi],a=edge[Math.max(0,hi<0?edge.length-1:hi-1)];
      const mix=a.y===b.y?0:THREE.MathUtils.clamp((y-a.y)/(b.y-a.y),0,1);
      return [[a.i,1-mix],[b.i,mix]];
    }
    const color=new THREE.Color();
    for(const t of levels){
      const sourceY=.968-.243*t;
      const left=at(edges[0],sourceY),right=at(edges[1],sourceY);
      for(let i=0;i<=cols;i++){
        const q=i/cols,u=q*2-1;
        const pleat=Math.cos(u*Math.PI*3);
        const point=v(0,0,0),w=new Map();
        for(const [edge,frac] of [[left,1-q],[right,q]]){
          for(const [id,k] of edge){
            const fraction=frac*k;
            point.addScaledVector(new THREE.Vector3().fromBufferAttribute(tailored.position,id),fraction);
            for(let j=0;j<4;j++){
              const bone=tailored.skinIndex.getComponent(id,j);
              w.set(bone,(w.get(bone)??0)+fraction*tailored.skinWeight.getComponent(id,j));
            }
          }
        }
        point.x+=.006*u;point.y-=.008*(1-u*u)*t;
        point.z-=.007+.016*(1-pleat)*t;
        pos.push(point.x,point.y,point.z);
        color.setHex(t>=.986&&t<=.993?0xc18d50:0x953935).multiplyScalar(.84+.16*pleat);
        tint.push(color.r,color.g,color.b);
        const order=[...w].sort((a,b)=>b[1]-a[1]).slice(0,4);
        const sum=order.reduce((total,[,value])=>total+value,0);
        for(let k=0;k<4;k++){bones.push(order[k]?.[0]??0);weights.push((order[k]?.[1]??0)/sum);}
      }
    }
    for(let j=0;j<levels.length-1;j++)for(let i=0;i<cols;i++){
      const a=j*(cols+1)+i,b=a+cols+1;indices.push(a,b,a+1,b,b+1,a+1);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
    geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(bones,4));
    geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    underRobe=geometry;
  }
  const mesh=new THREE.SkinnedMesh(underRobe,finishes.fibre);mesh.name='Pleated inner court robe';
  mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;
  parent.add(mesh);mesh.bind(skeleton,outer.bindMatrix);
}

export function tailorEmperor(source) {
  const original=source.geometry;
  if(tailoredGeometry.has(original))return tailoredGeometry.get(original);
  const face=source.material.name==='Warm matte skin', hair=source.material.name==='Umber hair';
  const brow=source.material.name==='Dark eyebrow hair';
  const hakama=source.name.startsWith('Hakama');
  const leg=hakama && !source.name.includes('_body');
  const overrobe=source.name.startsWith('Ivory_jacket');
  const sleeve=source.name.startsWith('Tailored_layered_sleeve')&&source.material.name!=='Indigo underlayer';
  const wraps=waistGarment.test(source.name);
  if(!face&&!hair&&!brow&&!wraps&&!sleeve)return original;
  const geo=original.clone(), p=geo.attributes.position, colors=geo.attributes.color;
  const joints=source.skeleton.bones;
  const joint=name=>joints.findIndex(b=>b.name===name);
  const skirtJoints=overrobe?['ThighR','ThighL','ShinR','ShinL'].map(joint):[];
  const facing=overrobe?new Float32Array(p.count):null;
  let shoulder,armAxis,forearmDelta,elbowIndex,armLength;
  const cuff=sleeve?new Float32Array(p.count):null;
  if(sleeve){
    const suffix=p.getX(0)<0?'R':'L';
    const pivot=id=>new THREE.Vector3().setFromMatrixPosition(source.skeleton.boneInverses[id].clone().invert())
      .applyMatrix4(source.bindMatrix.clone().invert());
    shoulder=pivot(joint('UpperArm'+suffix));elbowIndex=joint('Forearm'+suffix);
    const elbow=pivot(elbowIndex);
    armAxis=elbow.clone().sub(shoulder);armLength=armAxis.length();armAxis.normalize();
    forearmDelta=pivot(joint('Hand'+suffix)).sub(elbow);
  }
  for(let i=0;i<p.count;i++){
    let x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    if(face){
      // Stronger zygomatic arch and jaw, blending out before the eye rims.
      const cheek=Math.exp(-(((y-1.542)/.022)**2))*smooth(Math.abs(x),.034,.077);
      const jaw=Math.exp(-(((y-1.490)/.027)**2))*smooth(Math.abs(x),.020,.066);
      x*=1+.115*cheek+.13*jaw;z+=.004*cheek*smooth(z,.008,.076);
    }else if((hair||brow) && colors){
      const temple=smooth(Math.abs(x),.056,.099)*(1-smooth(y,1.59,1.68));
      const strand=Math.cos((z+.18*(y-1.55))*415)**2;
      const shade=(brow?.78:.62)+.16*colors.getX(i)+.11*temple*strand;
      colors.setXYZ(i,shade,shade,shade);
    }else if(sleeve){
      const point=v(x,y,z),along=point.clone().sub(shoulder).dot(armAxis);
      const center=shoulder.clone().addScaledVector(armAxis,along);
      const t=along/armLength,fall=smooth(t,.12,1.0);
      point.sub(center).multiplyScalar(1+.39*fall).add(center).addScaledVector(forearmDelta,.68*fall);
      x=point.x;y=point.y;z=point.z;
      cuff[i]=1-THREE.MathUtils.clamp(t/1.074,0,1);
      // The new bell cuff reaches beyond the elbow and bends with the forearm.
      const ids=geo.attributes.skinIndex, weights=geo.attributes.skinWeight;
      let slot=0;
      for(let j=0;j<4;j++){
        if(ids.getComponent(i,j)===elbowIndex){slot=j;break;}
        if(weights.getComponent(i,j)<weights.getComponent(i,slot))slot=j;
      }
      const blend=.97*smooth(t,.36,.99);
      if(blend>0){
        const carried=weights.getComponent(i,slot);
        for(let j=0;j<4;j++)weights.setComponent(i,j,weights.getComponent(i,j)*(1-blend));
        ids.setComponent(i,slot,elbowIndex);weights.setComponent(i,slot,carried*(1-blend)+blend);
      }
    }else if(hakama){
      const drape=1-smooth(y,.30,.83),side=x<0?-1:1;
      const centre=leg?side*(.11+.05*drape)*(1-smooth(y,.70,.86)):0;
      x=centre+(x-centre)*(.72+drape*.035);z*=.76;
      if(leg)y-=.155*drape;
    }else if(overrobe){
      const sourceY=y;
      const drape=1-smooth(y,.715,.980);
      facing[i]=z>.07?Math.abs(x)-(.0147+(.969-y)*.218):.3;
      const openFront=smooth(z,.075,.13)*(1-smooth(Math.abs(x),.075,.185));
      const folds=.034*Math.cos(8*Math.atan2(x,z-.018))*drape;
      x+=Math.sign(x)*(.010+.067*drape)*openFront;
      x*=1+.86*drape+folds;z*=1+.39*drape+folds;y-=.606*drape;
      // Weight the long panels to the nearby leg. The continuous rear hem
      // bridges both shins over a narrow span of cloth in the middle.
      const follow=1-smooth(sourceY,.86,.943);
      if(follow>0){
        const side=smooth(x,-.064,.064), shin=1-smooth(y,.31,.62);
        const weights=new Map();
        for(let j=0;j<4;j++){
          const skin=geo.attributes.skinIndex.getComponent(i,j);
          weights.set(skin,(weights.get(skin)??0)+(1-follow)*geo.attributes.skinWeight.getComponent(i,j));
        }
        const garment=[(1-side)*(1-shin),side*(1-shin),(1-side)*shin,side*shin];
        for(let j=0;j<4;j++)weights.set(skirtJoints[j],(weights.get(skirtJoints[j])??0)+garment[j]*follow);
        const kept=[...weights].sort((a,b)=>b[1]-a[1]).slice(0,4);
        const total=kept.reduce((sum,[,w])=>sum+w,0);
        for(let j=0;j<4;j++){
          geo.attributes.skinIndex.setComponent(i,j,kept[j]?.[0]??0);
          geo.attributes.skinWeight.setComponent(i,j,(kept[j]?.[1]??0)/total);
        }
      }
    }
    p.setXYZ(i,x,y,z);
  }
  if(leg&&original.index){
    // Only the turned cuffs can be seen under the two full-length robes.
    const indices=[],base=original.attributes.position,sourceIndex=original.index;
    for(let k=0;k<sourceIndex.count;k+=3){
      const a=sourceIndex.getX(k),b=sourceIndex.getX(k+1),c=sourceIndex.getX(k+2);
      if(Math.min(base.getY(a),base.getY(b),base.getY(c))<.395)indices.push(a,b,c);
    }
    geo.setIndex(indices);
  }
  if(facing)geo.setAttribute('courtFacing',new THREE.BufferAttribute(facing,1));
  if(cuff)geo.setAttribute('courtCuff',new THREE.BufferAttribute(cuff,1));
  if(hakama||overrobe||sleeve)geo.computeVertexNormals();
  if(wraps)shapeWaist(geo,shogunCut);
  geo.computeBoundingBox();geo.computeBoundingSphere();
  tailoredGeometry.set(original,geo);
  return geo;
}

// Ease the two forward flanks into one shallow breastplate. Apply the same
// displacement to overlapped panels and transport their authored cloth normals.
function flattenRoyalChest(geometry){
  const band=y=>smooth(y,1.068,1.18)*(1-smooth(y,1.292,1.396));
  const inset=x=>(.011+.015*smooth(Math.abs(x),.018,.086))*(1-smooth(Math.abs(x),.145,.20));
  const front=z=>smooth(z,.048,.112);
  const {position,normal}=geometry.attributes,step=.0002;
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    const h=band(y),w=inset(x),d=front(z);
    if(!h||!w||!d)continue;
    position.setZ(i,z-h*w*d);
    const dx=h*d*(inset(x+step)-inset(x-step))/(2*step);
    const dy=w*d*(band(y+step)-band(y-step))/(2*step);
    const dz=h*w*(front(z+step)-front(z-step))/(2*step);
    const nz=normal.getZ(i)/(1-dz);
    const nx=normal.getX(i)+dx*nz,ny=normal.getY(i)+dy*nz;
    const length=Math.hypot(nx,ny,nz)||1;
    normal.setXYZ(i,nx/length,ny/length,nz/length);
  }
}

const waistGarment=/^(Cross-wrapped_upper_kimono|Wrapped_indigo_obi|Hanging_obi_end|Folded_central_obi|Ivory_jacket|Hakama)/;
const guardCuts={
  guard:{breadth:.135,girth:.09,fullness:(x,y)=>smooth(y,.75,.965)*(1-smooth(y,1.085,1.32))},
  imperial:{breadth:.26,girth:.195,fullness:(x,y)=>smooth(y,.62,.91)*(1-smooth(y,1.095,1.34))}
};

function shapeWaist(geometry,{breadth,girth,forward=0,fullness}){
  const {position:p,normal:n}=geometry.attributes;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)-.016,f=fullness(x,y);
    if(!f)continue;
    const dx=breadth*x,dz=girth*z+forward;
    p.setXYZ(i,x+dx*f,y,.016+z+dz*f);
    // Inverse-transpose of the cloth deformation preserves the authored folds.
    const fx=(fullness(x+.0002,y)-fullness(x-.0002,y))/.0004;
    const fy=(fullness(x,y+.0002)-fullness(x,y-.0002))/.0004;
    const nz=n.getZ(i)/(1+girth*f);
    const nx=(n.getX(i)-dz*fx*nz)/(1+breadth*f+dx*fx);
    const ny=n.getY(i)-fy*(dx*nx+dz*nz);
    const len=Math.hypot(nx,ny,nz)||1;n.setXYZ(i,nx/len,ny/len,nz/len);
  }
}

// Fit the belt, its knot and the overlapping skirt together through a stride.
const guardFits={guard:new WeakMap(),imperial:new WeakMap()};
export function fitGuardWaist(source,rank){
  const original=source.geometry,cache=guardFits[rank],royal=rank==='imperial';
  if(cache.has(original))return cache.get(original);
  const sleeve=royal&&/^(Inset_sleeve_lining|Tailored_layered_sleeve)/.test(source.name);
  const wraps=waistGarment.test(source.name);
  if(!sleeve&&!wraps)return original;
  const geo=original.clone();
  if(wraps)shapeWaist(geo,guardCuts[rank]);
  if(royal&&(sleeve||source.name.startsWith('Cross-wrapped_upper_kimono')))flattenRoyalChest(geo);
  if(source.name.startsWith('Ivory_jacket'))lengthenGuardCoat(geo,source.skeleton);
  geo.computeBoundingBox();geo.computeBoundingSphere();cache.set(original,geo);return geo;
}

import * as T from '../vendor/three.module.min.js';
import { mergeGeometries } from '../vendor/addons/utils/BufferGeometryUtils.js';
import { cedarMaterial, woodUV } from './wood.js';
import { randomSource } from './art.js';

const tau=Math.PI*2;
function canvasTexture(width,height,paint) {
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  paint(canvas.getContext('2d'),width,height);
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  return texture;
}

export function flower(c,x,y,r,ink) {
  c.save();c.translate(x,y);c.fillStyle=ink;
  for(let i=0;i<5;i++){
    c.save();c.rotate(tau*i/5);
    c.beginPath();c.moveTo(0,r*.01);c.bezierCurveTo(-r*.53,-r*.45,-r*.40,-r*.82,-r*.16,-r);
    c.lineTo(0,-r*.85);c.lineTo(r*.16,-r);c.bezierCurveTo(r*.48,-r*.82,r*.45,-r*.42,0,r*.01);c.fill();c.restore();
  }
  c.beginPath();c.arc(0,0,r*.09,0,tau);c.fill();c.restore();
}

function roofMap() {
  const texture=canvasTexture(512,256,(c,w,h)=>{
    const rng=randomSource(6294);
    c.fillStyle='#7786a0';c.fillRect(0,0,w,h);
    for(let y=0;y<h;y+=64)for(let x=0;x<w;x+=64){
      const light=28+Math.floor(rng()*7);
      const shade=c.createLinearGradient(x,0,x+64,0);
      for(const [p,v] of [[0,light-6],[.1,light+13],[.20,light+6],[.31,light-7],[.48,light-1],[.99,light+1]])shade.addColorStop(p,'hsl(220 16% '+v+'%)');
      c.fillStyle=shade;c.fillRect(x,y,64,64);
      c.fillStyle='rgba(16,22,42,.25)';c.fillRect(x,y+61,64,3);
      c.fillStyle='rgba(223,220,211,.19)';c.fillRect(x,y+1,64,1.6);
    }
  });texture.wrapS=texture.wrapT=T.RepeatWrapping;return texture;
}

// A shallow, double-ring plum seal, cut into a few of the larger flagstones.
function cutFlower(c,x,y,r,ink,width){
  c.save();c.translate(x,y);c.strokeStyle=ink;c.lineWidth=width;c.lineJoin='round';
  c.beginPath();c.arc(0,0,r,0,tau);c.stroke();
  for(let j=0;j<5;j++){
    c.rotate(tau/5);c.beginPath();c.moveTo(0,-r*.10);
    c.bezierCurveTo(-r*.16,-r*.21,-r*.39,-r*.50,-r*.25,-r*.69);
    c.quadraticCurveTo(-r*.13,-r*.84,0,-r*.70);
    c.quadraticCurveTo(r*.20,-r*.88,r*.27,-r*.62);
    c.quadraticCurveTo(r*.35,-r*.43,0,-r*.10);c.stroke();
  }
  c.beginPath();c.arc(0,0,r*.118,0,tau);c.stroke();c.restore();
}

export function pavingTexture(style,reliefCanvas=null) {
  const rustic=style==='village',moss=style==='garden';
  const texture=canvasTexture(1024,1024,(c,w,h)=>{
    const rng=randomSource(1284+(rustic?4:moss?13:23));
    c.fillStyle=rustic?'#9b8276':moss?'#73765e':'#716d75';c.fillRect(0,0,w,h);
    const rows=rustic?12:moss?9:8;
    const cols=rustic?8:moss?7:6;
    let relief;
    if(reliefCanvas){
      reliefCanvas.width=w;reliefCanvas.height=h;relief=reliefCanvas.getContext('2d');
      relief.fillStyle='#565656';relief.fillRect(0,0,w,h);
    }
    const sy=h/rows,sx=w/cols;
    // Repeat the grid at the edges of the map so the irregular joints line up.
    const joints=Array.from({length:rows},(_,j)=>Array.from({length:cols},(_,i)=>[(rng()-.5)*sx*.19,(rng()-.5)*sy*.23]));
    const joint=(i,j)=>joints[(j+rows)%rows][(i+cols)%cols];
    const stone=(i,j)=>{
      const offset=(j%2? .48:0)*sx;
      const x=i*sx+offset,y=j*sy;
      const a=joint(i,j),b=joint(i+1,j);
      const inset=rustic?5:moss?3:1.8;
      const points=[[x+a[0]+inset,y+a[1]*.28+inset],[x+sx+b[0]-inset,y+b[1]*.28+inset],[x+sx+b[0]-inset-2,y+sy-inset+b[1]*.12],[x+a[0]+inset+1,y+sy-inset+a[1]*.12]];
      const outline=new Path2D();
      for(let n=0;n<4;n++){
        const p=points[n],q=points[(n+1)%4],r=points[(n+3)%4],s=.035+rng()*.035;
        const pre=[p[0]+(r[0]-p[0])*s,p[1]+(r[1]-p[1])*s],post=[p[0]+(q[0]-p[0])*s,p[1]+(q[1]-p[1])*s];
        if(n===0)outline.moveTo(...pre);else outline.lineTo(...pre);
        outline.quadraticCurveTo(p[0],p[1],...post);
      }
      outline.closePath();
      if(relief){
        relief.fillStyle='#b6b6b6';relief.fill(outline);
        relief.lineWidth=2.5;relief.strokeStyle='#959595';relief.stroke(outline);
      }
      const hue=rustic?18+rng()*15:moss?30+rng()*36:236+rng()*31;
      const sat=rustic?20+rng()*12:moss?6+rng()*9:5+rng()*5;
      const light=rustic?60+rng()*10:moss?56+rng()*9:54+rng()*10;
      const gradient=c.createLinearGradient(x,y,x+sx*.67,y+sy);
      gradient.addColorStop(0,'hsl('+hue+' '+sat+'% '+(light+3)+'%)');
      gradient.addColorStop(1,'hsl('+hue+' '+sat+'% '+(light-3)+'%)');c.fillStyle=gradient;c.fill(outline);
      c.strokeStyle='rgba(247,221,189,.31)';c.lineWidth=2;c.stroke(outline);
      c.save();c.clip(outline);for(let d=0;d<30;d++){c.fillStyle=d%3?'rgba(24,33,37,.032)':'rgba(244,229,199,.08)';const px=x+rng()*sx,py=y+rng()*sy;c.beginPath();c.ellipse(px,py,1+rng()*15,1+rng()*5,rng()*.9,0,tau);c.fill();}
      if(rng()<.30){const px=x+sx*rng(),py=y+sy*rng();c.strokeStyle='rgba(55,44,52,.22)';c.lineWidth=1.3;c.beginPath();c.moveTo(px,py);c.lineTo(px+sx*.06,py+sy*.1);c.lineTo(px+sx*.14,py+sy*.13);c.lineTo(px+sx*.16,py+sy*.21);c.stroke();}if(relief){
        const cell=(i+cols)%cols+cols*((j+rows)%rows);
        if(cell===10||cell===31||cell===51){
          const xx=x+sx*.51,yy=y+sy*.50,r=sy*.263;
          cutFlower(c,xx+.7,yy+1,r,'rgba(244,227,200,.46)',2.4);
          cutFlower(c,xx,yy,r,'rgba(65,74,66,.44)',2.0);
          cutFlower(relief,xx,yy,r,'#696969',2.6);
        }
      }
      c.restore();
    };
    for(let j=-1;j<=rows;j++)for(let i=-1;i<=cols;i++)stone(i,j);
  });
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=8;return texture;
}

function cloth(color,crest=true) {
  const map=canvasTexture(256,384,(c,w,h)=>{
    c.fillStyle=color;c.fillRect(0,0,w,h);
    const grad=c.createLinearGradient(0,0,w,0);
    for(let i=0;i<=8;i++)grad.addColorStop(i/8,i%2?'rgba(244,213,181,.07)':'rgba(36,21,44,.055)');
    c.fillStyle=grad;c.fillRect(0,0,w,h);if(crest)flower(c,w*.5,h*.41,66,'#f0d8b5');
    c.strokeStyle='rgba(247,219,190,.20)';c.lineWidth=1.7;c.strokeRect(7,3,w-14,h-9);
  });
  return new T.MeshStandardMaterial({map,side:T.DoubleSide,roughness:.97});
}

function paperLamp() {
  const map=canvasTexture(256,192,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#d58c49');g.addColorStop(.3,'#ffe6aa');g.addColorStop(.7,'#ffcf86');g.addColorStop(1,'#dc954f');c.fillStyle=g;c.fillRect(0,0,w,h);
    for(let i=0;i<16;i++){c.fillStyle='rgba(92,45,34,.16)';c.fillRect(0,i*12+2,w,1.3);}
    flower(c,64,96,26,'#975530');flower(c,192,96,26,'#975530');
  });
  return new T.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffc889,emissiveIntensity:1.05,roughness:.92});
}

function glowMap(){
  return canvasTexture(128,128,(c,w,h)=>{
    const g=c.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,205,117,.85)');g.addColorStop(.18,'rgba(255,174,85,.48)');g.addColorStop(.52,'rgba(247,116,45,.13)');g.addColorStop(1,'rgba(246,113,40,0)');c.fillStyle=g;c.fillRect(0,0,w,h);
  });
}

export class ChapterArchitecture {
  constructor(scene,darkness=0) {
    this.scene=scene;this.root=new T.Group();this.darkness=darkness;this.glows=[];
    this.materials=new Map();
    this.roof=new T.MeshStandardMaterial({map:roofMap(),roughness:.78,metalness:.06,side:T.DoubleSide});
    this.red=cloth('#aa4144');this.blue=cloth('#304e80');this.paper=paperLamp();this.glow=glowMap();
    this.covered=new T.MeshStandardMaterial({color:0xe8d3b2,roughness:.91,side:T.DoubleSide});
  }
  mat(color,kind='paint') {
    const key=kind+color;if(this.materials.has(key))return this.materials.get(key);
    const m=kind==='wood'?cedarMaterial(color,.29):new T.MeshStandardMaterial({color,roughness:kind==='metal'?.41:.90,metalness:kind==='metal'?.52:0});
    this.materials.set(key,m);return m;
  }
  group(x=0,z=0,angle=0,y=0,parent=this.root) {
    const g=new T.Group();g.position.set(x,y,z);g.rotation.y=angle;parent.add(g);return g;
  }
  mesh(parent,geo,material,x=0,y=0,z=0) {
    const obj=new T.Mesh(geo,material);obj.position.set(x,y,z);parent.add(obj);return obj;
  }
  box(g,x,y,z,w,h,d,mat) {
    const geo=new T.BoxGeometry(w,h,d);
    if(mat.userData.cedar)woodUV(geo,[w,h,d],.15*(x+z));
    return this.mesh(g,geo,mat,x,y,z);
  }
  cylinder(g,x,y,z,top,bottom,h,m,n=12) {return this.mesh(g,new T.CylinderGeometry(top,bottom,h,n),m,x,y,z);}
  stick(g,a,b,r,m,n=7) {
    const start=new T.Vector3(...a),end=new T.Vector3(...b),axis=end.clone().sub(start);
    const mid=start.addScaledVector(axis,.5);const mesh=this.cylinder(g,mid.x,mid.y,mid.z,r,r,axis.length(),m,n);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());return mesh;
  }
  roofAt(g,x,y,z,w,d,rise) {
    const root=this.group(x,z,0,y,g),verts=[],uv=[],indices=[];
    const nx=Math.max(8,Math.ceil(w*1.5)),ny=6;
    const half=w/2,depth=d/2;
    const verge=this.mat(0x424556),ridge=this.mat(0x535b70),timber=this.mat(0x80513d,'wood');
    const at=(u,v,s)=>{
      const corner=Math.pow(Math.abs(u),5)*(.08+.22*v*v);
      return [half*u,(1-v)*(1-v*.37)*rise+corner,s*depth*v];
    };
    for(const side of [-1,1]){
      const offset=verts.length/3;
      for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
        const u=i/nx*2-1,v=j/ny;verts.push(...at(u,v,side));uv.push(i/nx*w/.95,v*d/2.8);
      }
      for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
        const a=offset+j*(nx+1)+i,b=a+1,c=a+nx+1,e=c+1;
        if(side>0)indices.push(a,c,b,b,c,e);else indices.push(a,b,c,b,e,c);
      }
      for(let i=0;i<nx;i++)this.stick(root,at(2*i/nx-1,1,side),at(2*(i+1)/nx-1,1,side),.079,verge);
      for(const u of [-1,1])for(let j=0;j<ny;j++)this.stick(root,at(u,j/ny,side),at(u,(j+1)/ny,side),.084,verge);
      for(let i=0;i<=Math.floor(w/.46);i++){
        const u=(i+.5)*.46/half-1;if(u>1)break;
        const a=at(u,1,side),b=at(u,.70,side);a[1]-=.14;b[1]-=.14;this.stick(root,a,b,.051,timber,4);
      }
    }
    const geo=new T.BufferGeometry();geo.setIndex(indices);geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.computeVertexNormals();this.mesh(root,geo,this.roof);
    this.stick(root,[-half-.12,rise+.13,0],[half+.12,rise+.13,0],.105,ridge,10);
    for(const u of [-1,1]){
      this.stick(root,[u*half,rise+.15,0],[u*(half+.15),rise+.34,0],.079,ridge,8);
      const gg=new T.BufferGeometry();
      gg.setAttribute('position',new T.Float32BufferAttribute([[u*(half-.19),-.08,-depth+.17],[u*(half-.19),rise+.07,0],[u*(half-.19),-.08,depth-.17]].flat(),3));gg.computeVertexNormals();
      gg.setAttribute('uv',new T.Float32BufferAttribute([0,0,.5,1,1,0],2));this.mesh(root,gg,this.covered);
    }
  }
  lantern(g,x,y,z,size=1,post=false,illuminate=false) {
    const timber=this.mat(0x684537,'wood'),iron=this.mat(0x4d4141,'metal'),base=this.mat(0x797679);
    if(post){
      this.box(g,x,.12,z,.48*size,.24,.48*size,base);
      this.box(g,x,y/2,z,.16*size,y,.16*size,timber);
      this.box(g,x,y-.32*size,z,.67*size,.10,.67*size,iron);
    }else this.stick(g,[x,y+.32*size,z],[x,y+.62*size,z],.019,timber);
    const profile=[[.10,-.32],[.21,-.25],[.256,-.15],[.27,0],[.255,.15],[.21,.25],[.12,.31]].map(([r,h])=>new T.Vector2(size*r,size*h));
    this.mesh(g,new T.LatheGeometry(profile,16),this.paper,x,y,z);
    for(const dy of [-.31,.31])this.cylinder(g,x,y+dy*size,z,.18*size,.18*size,.045*size,iron);
    if(post){
      const cap=this.cylinder(g,x,y+.39*size,z,.11*size,.48*size,.19*size,iron,4);cap.rotation.y=Math.PI/4;
    }
    if(this.darkness>.01){
      g.updateWorldMatrix(true,false);const center=g.localToWorld(new T.Vector3(x,y,z));
      const material=new T.SpriteMaterial({map:this.glow,color:0xffac6a,opacity:this.darkness*.29,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
      const glow=new T.Sprite(material);glow.position.copy(center);glow.scale.setScalar(size*1.85);this.scene.add(glow);this.glows.push(glow);
      if(illuminate){const l=new T.PointLight(0xffb166,8*this.darkness,8,2);l.position.copy(center);this.scene.add(l);}
    }
  }
  standard(g,x,z,side,color,height=3.5) {
    const pole=this.mat(0x71503f,'wood');const scale=height/3.5;
    this.stick(g,[x,0,z],[x,height+.14,z],.047*scale,pole);
    this.stick(g,[x-side*.15*scale,height,z],[x+side*.99*scale,height,z],.045*scale,pole);
    const geo=new T.PlaneGeometry(.83*scale,2.24*scale,8,12),p=geo.attributes.position;
    for(let i=0;i<p.count;i++){
      const t=(1.12*scale-p.getY(i))/(2.24*scale),u=p.getX(i)/(.415*scale);
      p.setZ(i,.061*scale*t*Math.sin(u*3+t*1.7));
      p.setY(i,p.getY(i)+.16*scale*t**9*(1-Math.min(1,Math.abs(u)*4)));
    }geo.computeVertexNormals();this.mesh(g,geo,color,x+side*.47*scale,height-1.20*scale,z+.02);
  }
  seal(name) {
    this.root.updateWorldMatrix(true,true);
    const bins=new Map();
    this.root.traverse(node=>{
      if(!node.isMesh)return;
      const geo=node.geometry.index?node.geometry.toNonIndexed():node.geometry;
      geo.applyMatrix4(node.matrixWorld);
      if(!bins.has(node.material))bins.set(node.material,[]);
      bins.get(node.material).push(geo);
      if(geo!==node.geometry)node.geometry.dispose();
    });
    for(const [mat,items] of bins){
      const geometry=mergeGeometries(items);const mesh=new T.Mesh(geometry,mat);
      mesh.name=name;mesh.castShadow=true;mesh.receiveShadow=true;this.scene.add(mesh);
      for(const item of items)item.dispose();
    }
    this.root.clear();
  }
  update(time){
    for(let i=0;i<this.glows.length;i++)this.glows[i].material.opacity=this.darkness*(.27+.017*Math.sin(time*2.1+i*2.9)+.009*Math.sin(time*4.6+i));
  }
}

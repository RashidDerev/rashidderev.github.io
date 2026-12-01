import * as T from '../vendor/three.module.min.js';
import { randomSource } from './art.js';
import { shrubSprays } from './road-leafy-shrub.js';
import { gardenBoulder } from './garden-stone.js';

const turn=2*Math.PI;

// Three flowering sprays: purple iris by the water, white and pink azalea
// among the shady evergreens. Keep transparent space between the stems.
function flowerSpray(variant){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
  const c=canvas.getContext('2d'),random=randomSource(751+variant);
  const iris=variant===0,palette=iris?['#705798','#bda6dc','#e0c9e8']:variant===1?['#b97185','#ed9ca6','#ffd1c3']:['#c6b7ac','#f4e1ca','#fff4df'];
  function leaf(x,y,tx,ty,width){
    const curve=(tx-x)*.26;
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+curve-width,(y+ty)*.5,tx,ty);
    c.quadraticCurveTo(x+curve+width,(y+ty)*.5,x,y);
    const g=c.createLinearGradient(x,y,tx,ty);g.addColorStop(0,'#425345');g.addColorStop(.6,'#627750');g.addColorStop(1,'#98a563');c.fillStyle=g;c.fill();
  }
  function bloom(x,y,size,angle){
    c.save();c.translate(x,y);c.rotate(angle);c.scale(size,size);
    for(let i=0;i<(iris?3:5);i++){
      c.save();c.rotate(i*turn/(iris?3:5));
      const g=c.createLinearGradient(0,0,0,-1);g.addColorStop(0,palette[0]);g.addColorStop(.7,palette[1]);g.addColorStop(1,palette[2]);
      c.fillStyle=g;c.beginPath();c.moveTo(0,.04);c.bezierCurveTo(-.20,-.15,-.67,-.68,-.39,-.92);
      c.bezierCurveTo(-.20,-1.13,-.08,-.90,0,-.96);c.bezierCurveTo(.42,-1.19,.71,-.66,.25,-.30);c.closePath();c.fill();
      c.strokeStyle=iris?'#d4ab69':'#ae796d';c.lineWidth=.045;c.beginPath();c.moveTo(0,-.14);c.lineTo(-.055,-.60);c.stroke();c.restore();
    }
    c.fillStyle='#dfb360';c.beginPath();c.arc(0,0,.13,0,turn);c.fill();c.restore();
  }
  for(let i=0;i<(iris?18:7);i++)leaf(116+random()*25,251,12+random()*233,75+random()*101,iris?4:7);
  for(let i=0;i<(iris?5:8);i++){
    const x=27+random()*200,y=22+random()*104,base=103+random()*46;
    c.strokeStyle=iris?'#738651':'#685a43';c.lineWidth=iris?2.8:3.2;c.beginPath();c.moveTo(base,255);
    c.quadraticCurveTo(.55*base+.45*x,y+67,x,y);c.stroke();
    for(let j=1;j<=3;j++){
      const f=j/5,xx=x+(base-x)*f,yy=y+(252-y)*f,side=(i+j)%2?1:-1;
      leaf(xx,yy,xx+side*(16+random()*21),yy-13-random()*21,iris?3.6:8.3);
    }
    if(!iris)bloom(x+8,y+9,6.7+random()*3.5,.9);
    bloom(x,y,iris?12+random()*4:9+random()*3,random()*turn);
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const material=new T.MeshLambertMaterial({map,alphaTest:.38,alphaToCoverage:true});
  const p=[],uv=[],norm=[],idx=[];
  for(let j=0;j<3;j++){
    const a=j*Math.PI/3+.21,co=Math.cos(a),si=Math.sin(a),start=p.length/3;
    for(const [u,v] of [[0,0],[1,0],[0,1],[1,1]]){
      const lateral=(u-.5)*.94;
      p.push(lateral*co+si*.055*v,v*.83,lateral*si-co*.055*v);uv.push(u,v);norm.push(0,1,0);
    }
    idx.push(start,start+2,start+1,start+2,start+3,start+1,start,start+1,start+2,start+2,start+1,start+3);
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);
  return new T.Mesh(geo,material);
}

// Slender leaves arch outward from each tuft. Small variations in the
// midrib keep the shaded and sunlit sides distinct even at ground level.
export function sedge(){
  const random=randomSource(477),pos=[],norm=[],shade=[],uv=[],ids=[];
  for(let i=0;i<19;i++){
    const a=i*2.39996+random()*.5,dx=Math.cos(a),dz=Math.sin(a);
    const reach=.15+random()*.23,h=.21+random()*.27,root=random()*.13,w=.011+random()*.012;
    const color=new T.Color([0x7d8e5c,0x96a86e,0x718959,0xb0ae74][i%4]),base=pos.length/3;
    for(let j=0;j<=4;j++){
      const t=j/4,r=root+t**1.6*reach,y=h*(1.6*t-.73*t*t);
      for(const k of [-1,0,1]){
        const edge=k*w*(.48+.78*Math.sin(Math.PI*t))*(1-t*t);
        pos.push(dx*r-dz*edge,y+(k===0?.009*(1-t):0),dz*r+dx*edge);
        norm.push(dx*.51-k*dz*.24,.77,dz*.51+k*dx*.24);
        const light=(.62+.38*t)*(k===0?1.07:1);shade.push(color.r*light,color.g*light,color.b*light);uv.push((k+1)*.5,t);
      }
      if(j>0)for(let k=0;k<2;k++){
        const n=base+(j-1)*3+k;ids.push(n,n+1,n+3,n+1,n+4,n+3,n,n+3,n+1,n+1,n+3,n+4);
      }
    }
  }
  const geo=new T.BufferGeometry();
  for(const [key,list,size] of [['position',pos,3],['normal',norm,3],['color',shade,3],['uv',uv,2]])geo.setAttribute(key,new T.Float32BufferAttribute(list,size));
  geo.setIndex(ids);return new T.Mesh(geo,new T.MeshLambertMaterial({vertexColors:true}));
}

export function plantInstances(scene,template,list,name){
  const stamp=new T.Object3D();
  const batch=new T.InstancedMesh(template.geometry,template.material,list.length);
  batch.name=name;batch.castShadow=true;batch.receiveShadow=true;
  list.forEach(([x,y,z,angle,size],i)=>{
    stamp.position.set(x,y,z);stamp.rotation.y=angle;stamp.scale.setScalar(size);stamp.updateMatrix();batch.setMatrixAt(i,stamp.matrix);
  });
  batch.computeBoundingSphere();scene.add(batch);
}

export function gardenBorders(k,land){
  const bamboo=k.mat(0xa68f61,'wood'),joints=k.mat(0x645743);
  // Short sections follow the land rather than fencing the arena in. The
  // path visible over the player's shoulder disappears between the two beds.
  function bambooScreen(x,z,length,angle){
    const places=[],bays=Math.ceil(length/1.04);
    for(let i=0;i<=bays;i++){
      const dist=(i/bays-.5)*length,xx=x+Math.cos(angle)*dist,zz=z+Math.sin(angle)*dist,y=Math.max(-.018,land(xx,zz));
      const node=[xx,y,zz];places.push(node);
      k.stick(k.root,[xx,y-.10,zz],[xx,y+.86,zz],.046,bamboo,9);
      for(const h of [.27,.62,.82])k.cylinder(k.root,xx,y+h,zz,.049,.05,.038,joints,9);
      if(i===0)continue;
      const [px,py,pz]=places[i-1];
      for(const h of [.28,.62])k.stick(k.root,[px,py+h,pz],[xx,y+h,zz],.034,bamboo,8);
      k.stick(k.root,[px,py+.15,pz],[xx,y+.75,zz],.021,bamboo,7);
    }
  }
  bambooScreen(4.3,-12.8,5.5,.40);bambooScreen(-5.55,-12,4.8,-.50);
  bambooScreen(10.7,10.7,5.5,1.30);
  const random=randomSource(88324),shrubs=[[],[],[]],flowers=[[],[],[]];
  const sites=[
    // Understory on the far banks, the reverse view, and the side gardens.
    [-9,22,3.8,2.1,1.08],[2.8,24.5,2.3,1.9,1.04],[7,21,3.3,2,1.13],[14.5,15,3.8,2.3,1.21],
    [-15,14,3.1,3,1.4],[-15,5,3.1,2.2,1.22],[-12,-3,2.4,3,1.03],[-13,-12.5,3.4,2,1.1],
    [-12,-18,3,2.3,1.4],[-5.2,-18,2.6,2,1.14],[2,-20.5,3.5,2.1,1.24],[9,-16.2,3.4,2,1.3],
    [14,-10.4,3.0,2.8,1.17],[13,-2.8,2.4,2.9,1.06],[13.5,5,2.8,2.4,1.18],
    [-5.65,-9.9,1.8,1,1.0],[5.45,-11,2.2,1.05,.98],[-7.7,-4.2,1.44,1.65,.91],
    [7.5,-3.0,1.7,1.5,.91],[-7.8,5.2,1.4,1.55,.86],[7.9,12.9,1.84,1.65,.98],
    [3.1,16.2,1.0,1.65,.85],[-4.7,16.9,1.35,1.4,.82]
  ];
  function place(list,x,z,size,y=0){
    list.push([x,Math.max(-.018,land(x,z))+y,z,random()*turn,size]);
  }
  for(const [index,[x,z,rx,rz,scale]] of sites.entries()){
    const count=rx>2?9:6;
    for(let j=0;j<count;j++){
      const a=j*2.39996+random()*.32,r=Math.sqrt(j/count);
      const xx=x+rx*r*Math.cos(a),zz=z+rz*r*Math.sin(a),size=scale*(.66+random()*.51);
      place(shrubs[(index+j)%3],xx,zz,size,-.045);
      if((j+index)%3!==0||rx<2)place(flowers[index%4===0?0:1+index%2],xx+.26,zz-.18,size*(.75+random()*.23),size*.18);
    }
    if(index%3===0||rx<2){
      const xx=x-rx*.68,zz=z+rz*.24;
      gardenBoulder(k,xx,Math.max(0,land(xx,zz))-.08,zz,.80*scale,.49*scale,.63*scale,871+index);
    }
  }
  for(const [x,z,size] of [[3.25,2.37,.62],[4.5,2.08,.69],[6.38,2.76,.78],[8.05,5.24,.86],[7.8,8.45,.73],[2.68,8.47,.64],[-4.84,-3.8,.64],[4.9,-6.4,.76]]){
    for(let i=0;i<4;i++)place(flowers[0],x+(random()-.5)*.65,z+(random()-.5)*.53,size*(.76+random()*.35));
  }
  const grasses=[];
  for(let i=0;i<174;i++){
    const x=(i%2?1:-1)*(4.85+random()*7.4),z=(random()-.5)*40;
    if(((x-4.4)/3.95)**2+((z-5.6)/3.62)**2<1.03)continue;
    if(x< -4.4 && x> -10.7 && z>7.4 && z<14.0)continue;
    if(x>7.2 && z>5.68 && z<8.6)continue;
    const size=.45+random()*.63;
    place(grasses,x,z,size);
    place(grasses,x+.25,z-.17,size*.72);
  }
  plantInstances(k.scene,sedge(),grasses,'Ribbon sedge along the walks');
  for(let j=0;j<3;j++){
    plantInstances(k.scene,shrubSprays(544+j*73,j),shrubs[j],'Garden evergreen borders');
    plantInstances(k.scene,flowerSpray(j),flowers[j],['Water iris','Rose azalea','Ivory azalea'][j]);
  }
}


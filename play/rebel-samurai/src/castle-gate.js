import * as T from '../vendor/three.module.min.js';
import { randomSource } from './art.js';
import { tiledRoof, villageSurfaces } from './village-carpentry.js';
import { shrubSprays } from './road-leafy-shrub.js';
import { plantInstances, sedge } from './garden-borders.js';
import { gardenBoulder } from './garden-stone.js';

const tau=2*Math.PI;
const textureUrl=name=>new URL('../assets/textures/'+name,import.meta.url).href;
let meadowTexture;
export function gateMeadow(){
  if(!meadowTexture){
    meadowTexture=new T.TextureLoader().load(textureUrl('gate-meadow.png'));
    meadowTexture.colorSpace=T.SRGBColorSpace;
    meadowTexture.wrapS=meadowTexture.wrapT=T.RepeatWrapping;
    meadowTexture.anisotropy=8;
  }
  return meadowTexture;
}

export function gatePlanting(k,soil){
  const random=randomSource(94117),shrubs=[[],[],[]],grass=[];
  // Frame the rear torii with a break in the hedges where the path leaves the court.
  const thickets=[
    [-8.8,-12.0,2.4,1.9],[-5.8,-17.4,2.1,1.7],[5.5,-16.9,2.2,1.6],[10.0,-12.7,2.8,1.9],
    [14.4,-17.0,3.5,2.7],[-14.7,-20.6,3.6,2.3],[7.7,-22.4,2.8,2.4],[-8.4,-25,3.7,2.8],
    [-19,1.3,3.6,2.4],[17.3,4.0,3.7,2.1],[-11.7,21,3.4,2.4],[9.2,18.0,3.2,2.1],
    [-9.4,-6.8,1.33,1.0],[9.45,-6.1,1.31,.97],[-9.4,4.7,1.42,1.1],[9.6,4.3,1.45,1.12]
  ];
  for(const [index,[x,z,rx,rz]] of thickets.entries()){
    const count=rx>2?12:5,base=rx>2?1.38:.72;
    for(let j=0;j<count;j++){
      const a=2.39996*j+random()*.36,r=Math.sqrt(j/count);
      const px=x+Math.cos(a)*rx*r,pz=z+Math.sin(a)*rz*r;
      shrubs[(j+index)%3].push([px,soil(px,pz)-.05,pz,random()*tau,base*(1.28-.36*r+random()*.32)]);
      const gx=px+.56*Math.cos(a),gz=pz+.45*Math.sin(a);
      grass.push([gx,soil(gx,gz),gz,random()*tau,.65+random()*.5]);
    }
    if(index%2===0||rx<2){
      const xx=x+rx*.56,zz=z-rz*.77,scale=rx>2?1.18:.68;
      gardenBoulder(k,xx,soil(xx,zz)-.075,zz,.92*scale,.53*scale,.77*scale,820+index);
    }
  }
  for(let i=0;i<88;i++){
    const x=(i%2?1:-1)*(2.75+random()*6),z=-12-random()*14;
    grass.push([x,soil(x,z),z,random()*tau,.51+random()*.58]);
  }
  for(let j=0;j<3;j++)plantInstances(k.scene,shrubSprays(881+j*77,j),shrubs[j],'Castle gate evergreen thickets');
  plantInstances(k.scene,sedge(),grass,'Gate meadow sedges');
}

function stoneFinish(){
  const load=name=>{
    const map=new T.TextureLoader().load(textureUrl(name));map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=8;return map;
  };
  const map=load('gate-granite.png');map.colorSpace=T.SRGBColorSpace;
  const mat=new T.MeshStandardMaterial({map,bumpMap:load('gate-granite-height.png'),bumpScale:.024,roughness:.96,vertexColors:true});
  mat.name='Split granite and mineral grain';return mat;
}

// A battered plinth, with individually dressed blocks on both faces. The
// contour between courses is shared, so the irregular stones still bed together.
export function curtainWall(k,s,g,length,height,seed){
  const rng=randomSource(seed),mortar=k.mat(0x655f5d);
  const rows=[0,.37,.72,1.06],halfDepth=y=>.48-.14*y;
  const level=(x,row)=>rows[row]+(row===0||row===3?0:.034*Math.sin(2.2*x+.5*row)+.015*Math.sin(5.7*x+row));
  k.box(g,0,.525,0,length,1.05,.66,mortar);
  for(const dir of [-1,1]){
    const positions=[],uv=[],colors=[];
    for(let j=0;j<3;j++){
      let start=-length*.5;
      while(start<length*.5-.01){
        const remaining=length*.5-start;
        let width=.65+rng()*.64;
        if(remaining<width+.42)width=remaining;
        const l=start+.010,r=start+width-.010;start+=width;
        const bl=level(l,j)+.012,br=level(r,j)+.012,tl=level(l,j+1)-.013,tr=level(r,j+1)-.013;
        const bevel=.021+rng()*.033;
        const face=[[l+.052,bl],[r-.062,br],[r,br+.040],[r,tr-.049],[r-.061,tr],[l+.07,tl],[l,tl-.064],[l,bl+.063]];
        const tint=new T.Color([0xc2bcb4,0xc4c0b9,0xb0ada9,0xb2b2ac,0xbdb7ad,0xb5ada9][Math.floor(rng()*6)]);
        const sunlight=.98+rng()*.055,lip=rng()*.026,mid=(l+r)/2,yMid=(bl+tr)/2,tx=rng()*3,ty=rng()*3;
        const back=face.map(([x,y])=>[x,y,dir*.306]);
        const edge=face.map(([x,y])=>[x,y,dir*(halfDepth(y)+lip)]);
        const inset=face.map(([x,y])=>[T.MathUtils.lerp(x,mid,bevel/width*2),T.MathUtils.lerp(y,yMid,.11),dir*(halfDepth(y)+lip+bevel)]);
        function triangle(a,b,c,shade){
          for(const p of (dir===1?[a,b,c]:[a,c,b])){
            positions.push(...p);uv.push(tx+p[0]*.81,ty+p[1]*.81+p[2]*.13);
            colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
          }
        }
        for(let n=0;n<8;n++){
          const m=(n+1)%8;
          triangle(back[n],back[m],edge[n],.83);triangle(back[m],edge[m],edge[n],.83);
          triangle(edge[n],edge[m],inset[n],.94);triangle(edge[m],inset[m],inset[n],.94);
          if(n>0&&n<7)triangle(inset[0],inset[n],inset[m],sunlight);
        }
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geo.computeVertexNormals();k.mesh(g,geo,s.granite);
  }
  k.box(g,0,1.07,0,length,.086,.79,s.masonry);
  const plate=tiledRoof(k,g,s,length,.54,height,.35);
  k.box(g,0,(1.09+plate)/2,0,length,plate-1.09,.51,s.plaster);
  for(let n=0,bays=Math.ceil(length/2.95);n<=bays;n++)k.box(g,length*(n/bays-.5),.5*(1.11+plate),0,.115,plate-1.11,.55,s.joinery);
  k.box(g,0,plate-.075,0,length+.09,.14,.61,s.joinery);
}

function disc(k,g,x,y,z,r,depth,material){
  const mesh=k.cylinder(g,x,y,z,r,r,depth,material,24);mesh.rotation.x=Math.PI/2;return mesh;
}

function imperialSeal(k,g,s){
  const y=2.04,r=.55,z=-.210;
  for(const side of [-1,1]){
    const turn=side>0?-Math.PI/2:Math.PI/2,dx=side*.017;
    const shape=new T.Shape();shape.absarc(0,0,r,turn,turn+Math.PI,false);shape.closePath();
    const mount=new T.ExtrudeGeometry(shape,{depth:.035,bevelEnabled:true,bevelSize:.009,bevelThickness:.008,bevelSegments:2,curveSegments:32});
    k.mesh(g,mount,s.patina,dx,y,z);
    for(const [radius,tube] of [[r-.020,.014],[r-.076,.009]]){
      const ring=k.mesh(g,new T.TorusGeometry(radius,tube,7,32,Math.PI),s.gilt,dx,y,z-.017);
      ring.rotation.z=turn;
    }
    const core=new T.Shape();core.absarc(0,0,.081,turn,turn+Math.PI,false);core.closePath();
    k.mesh(g,new T.ExtrudeGeometry(core,{depth:.025,bevelEnabled:true,bevelSize:.007,bevelThickness:.007,bevelSegments:2}),s.gilt,dx,y,z-.043);
    for(let i=0;i<8;i++){
      const a=turn+(i+.5)*Math.PI/8,c=Math.cos(a),b=Math.sin(a);
      const leaf=k.mesh(g,new T.SphereGeometry(1,10,7),s.gold,dx+.237*c,y+.237*b,z-.022);
      leaf.scale.set(.170,.050,.037);leaf.rotation.z=a;
    }
  }
}

function decoratedDoors(k,s,g){
  const leafWidth=2.86;
  for(const side of [-1,1]){
    const mid=side*(leafWidth/2+.015),front=-.16;
    k.box(g,mid,1.76,.04,leafWidth,3.48,.21,s.inset);
    for(let j=0;j<11;j++)k.box(g,mid+leafWidth*((j+.5)/11-.5),1.76,-.055,leafWidth/11-.009,3.46,.19,s.door[j%3]);
    for(const x of [mid-side*(leafWidth/2-.08),mid+side*(leafWidth/2-.08)])
      k.box(g,x,1.78,front,.106,3.40,.048,s.frame);
    for(const y of [.39,3.12]){
      k.box(g,mid,y,front,leafWidth-.13,.239,.056,s.patina);
      for(const h of [-.096,.096])k.box(g,mid,y+h,front-.039,leafWidth-.13,.015,.023,s.gold);
      // A single course of overlapping wave fans, picked out in aged brass.
      for(let n=0;n<8;n++){
        const x=mid+(n-3.5)*.318;
        for(const radius of [.071,.111,.148]){
          const arc=k.mesh(g,new T.TorusGeometry(radius,.007,5,15,Math.PI),s.gold,x,y-.066,front-.039);
          arc.scale.y=.75;
        }
      }
    }
    for(const y of [.93,2.69]){
      k.box(g,mid+side*.13,y,front-.012,leafWidth-.48,.095,.047,s.iron);
      for(let n=0;n<5;n++)disc(k,g,mid+side*(.14+(n-2)*.48),y,front-.049,.026,.025,s.bronze);
      disc(k,g,mid+side*(leafWidth/2-.23),y,front-.052,.120,.033,s.patina);
      disc(k,g,mid+side*(leafWidth/2-.23),y,front-.078,.071,.025,s.gold);
    }
    const x=side*.24;
    disc(k,g,x,1.38,-.189,.108,.046,s.bronze);
    const ring=k.mesh(g,new T.TorusGeometry(.084,.016,8,28),s.iron,x,1.307,-.247);
    ring.rotation.x=-.12;disc(k,g,x,1.386,-.230,.041,.058,s.gold);
  }
  imperialSeal(k,g,s);
}

export function palaceGatehouse(k,s,z=9.5,angle=0){
  const g=k.group(0,z,angle),plate=tiledRoof(k,g,s,7.03,2.16,3.68,1.05,false);
  decoratedDoors(k,s,g);
  for(const side of [-1,1]){
    const x=side*3.08;
    // The doors close against a jamb in their own plane, between the two posts.
    k.box(g,side*3.04,1.76,0,.36,3.51,.43,s.joinery);
    for(const z of [-.88,.88]){
      k.box(g,x,plate/2,z,.39,plate,.395,s.joinery);k.box(g,x,.144,z,.55,.29,.57,s.masonry);
      k.box(g,x,.335,z,.44,.099,.451,s.patina);
      for(let i=0;i<3;i++)k.box(g,x,plate-.50+i*.135,z,.51+i*.145,.145,.54+i*.18,i===1?s.sill:s.joinery);
      const brace=k.box(g,x-side*.29,plate-.57,z,.177,.84,.19,s.sill);brace.rotation.z=-side*.73;
    }
    k.box(g,x,plate-.13,0,.53,.22,2.43,s.joinery);
    k.lantern(g,x-side*.35,2.85,-1.18,1.08,false,true);
  }
  for(const z of [-.88,.88])k.box(g,0,plate-.110,z,6.94,.25,.32,s.joinery);
  k.box(g,0,3.51,0,6.34,.23,.46,s.joinery);
  // A solid lintel fills the cavity over the doors up to the roof structure.
  k.box(g,0,(plate+3.52)/2,0,6.26,plate-3.50,1.73,s.soffit);
}

export function stoneLantern(k,s,x,z,y=0,scale=1,illuminate=true){
  const g=k.group(x,z,Math.PI*.12,y),stone=s.lanternStone;
  g.scale.setScalar(scale);
  const lathe=(profile,material,seg=8)=>k.mesh(g,new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),seg),material);
  lathe([[.39,0],[.40,.07],[.35,.11],[.30,.14],[.31,.20],[.23,.25],[.14,.34],[.118,.46],[.118,1.12],[.17,1.17],[.17,1.23],[.26,1.29],[.37,1.36],[.37,1.40],[.30,1.44]],stone);
  k.cylinder(g,0,1.66,0,.222,.235,.47,k.paper,8);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    k.stick(g,[.246*Math.sin(a),1.41,.246*Math.cos(a)],[.225*Math.sin(a),1.91,.225*Math.cos(a)],.019,s.patina,6);
    const p=(angle,y)=>[.229*Math.sin(angle),y,.229*Math.cos(angle)];
    k.stick(g,p(a+.04,1.8),p(a+.35,1.72),.009,s.bronze,5);
    k.stick(g,p(a+.35,1.72),p(a+.74,1.8),.009,s.bronze,5);
  }
  for(const y of [1.445,1.53,1.81,1.88])k.cylinder(g,0,y,0,.245-(y-1.44)*.048,.246-(y-1.44)*.048,.021,s.bronze,8);
  lathe([[.22,1.87],[.46,1.91],[.47,1.95],[.39,1.971],[.28,2.013],[.185,2.081],[.115,2.16],[.086,2.18]],s.patina);
  lathe([[.464,1.927],[.47,1.94],[.455,1.951]],s.gold);
  lathe([[.080,2.17],[.086,2.21],[.051,2.24],[.087,2.29],[.051,2.34],[.008,2.39]],s.bronze,12);
  for(const y of [.42,1.10])k.cylinder(g,0,y,0,.134,.139,.044,s.bronze,8);
  const halo=new T.Sprite(new T.SpriteMaterial({map:k.glow,color:0xffb26b,opacity:.22,blending:T.AdditiveBlending,transparent:true,depthWrite:false}));
  halo.position.set(x,y+1.67*scale,z);halo.scale.setScalar(1.55*scale);k.scene.add(halo);k.glows.push(halo);
  if(!illuminate)return;
  const light=new T.PointLight(0xffb167,5.7*scale*scale,5.2*scale,2);light.position.copy(halo.position);k.scene.add(light);
}

export function palaceSurfaces(k){
  const s=villageSurfaces(k);
  Object.assign(s,{granite:stoneFinish(),door:[0x985e41,0x935a40,0x996449].map(c=>k.mat(c,'wood')),frame:k.mat(0x724431,'wood'),
    gilt:k.mat(0xe0b86e,'metal'),gold:k.mat(0xc69b56,'metal'),bronze:k.mat(0x9d744c,'metal'),patina:k.mat(0x514941,'metal')});
  s.lanternStone=s.granite.clone();s.lanternStone.vertexColors=false;s.lanternStone.name='Carved lantern granite';
  s.lanternStone.color.setHex(0xb8b5aa);s.lanternStone.bumpScale=.011;
  return s;
}

export function palaceGateScenery(k){
  const s=palaceSurfaces(k);
  palaceGatehouse(k,s);
  for(const side of [-1,1]){
    curtainWall(k,s,k.group(side*7.66,9.5),8.83,2.54,911+side);
    curtainWall(k,s,k.group(side*12,-.39,side*Math.PI/2),18.60,2.10,405+side);
    k.standard(k.root,side*4.74,8.02,side,k.red,3.62);
    stoneLantern(k,s,side*5.58,5.04);
  }
}

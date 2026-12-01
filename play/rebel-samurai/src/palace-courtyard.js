import * as T from '../vendor/three.module.min.js';
import { palaceSurfaces, palaceGatehouse, curtainWall, stoneLantern, gateMeadow } from './castle-gate.js';
import { tiledRoof } from './village-carpentry.js';
import { buildKeep } from './keep.js';
import { randomSource } from './art.js';
import { plantInstances, sedge } from './garden-borders.js';
import { shrubSprays } from './road-leafy-shrub.js';

const startZ=7.25, tread=.61, rows=40, roadEnd=startZ+rows*tread;
const lampZ=[12.1,16.4,20.6,24.9,29.2];
const cherryBeds=[
  {x:-7.35,z:-3.5,rx:1.65,rz:1.33,size:1.08,seed:73},
  {x:7.35,z:-5.8,rx:1.66,rz:1.39,size:1.06,seed:193},
  {x:7.9,z:.12,rx:1.48,rz:1.23,size:.86,seed:288}
];
export const courtyardTrees=[
  ...cherryBeds.map(({x,z,size,seed})=>[x,z,size,seed]),
  [-6.1,15.6,.96,108],[6.3,18.4,1.03,280],[-7.3,23.3,.88,338]
];
const steps=(row,first,count)=>T.MathUtils.clamp(row-first+1,0,count);
function roadHeight(z){
  const row=Math.floor((z-startZ)/tread);
  return .025+.153*(steps(row,12,6)+steps(row,23,7)+steps(row,33,5));
}

export function approachBank(k,meadow){
  const geo=new T.PlaneGeometry(17,26,24,68);geo.rotateX(-Math.PI/2);geo.translate(0,0,23);
  const pos=geo.attributes.position,colors=[];
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i);
    const shoulder=1-T.MathUtils.smoothstep(Math.abs(x),2.85,8.25);
    const grade=(roadHeight(z-.43)+roadHeight(z+.43))*.5-.29;
    const undulation=.085*Math.cos(z*.74+x)*Math.sin(x*1.7);
    pos.setY(i,-.066+shoulder*Math.max(0,grade+undulation));
    colors.push(.40,.46,.31);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
  k.mesh(k.root,geo,meadow);
}

export const courtyardBlossoms={
  airborne:84, resting:182, width:9.8,
  restPoint(random){
    if(random()<.17)return [(random()-.5)*3.63,startZ+random()*(roadEnd-startZ)];
    const side=random()<.5?-1:1;
    // Windrows collect near the two cherry beds, with loose petals between them.
    return [side*(.20+5.94*random()**.62),-8.95+random()*17.45];
  },
  floorAt(x,z){
    if(z>=startZ&&z<roadEnd&&Math.abs(x)<2.11)return roadHeight(z)+(Math.abs(x)>1.90?.09:0);
    return -.018;
  }
};

function chrysanthemum(k,g,s,x,y,z,r){
  const disc=k.cylinder(g,x,y,z,r,r,.05,s.patina,28);disc.rotation.x=Math.PI/2;
  k.mesh(g,new T.TorusGeometry(r*.93,r*.04,6,30),s.gold,x,y,z-.03);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    const petal=k.mesh(g,new T.SphereGeometry(1,8,6),s.gilt,x+r*.41*Math.cos(a),y+r*.41*Math.sin(a),z-.04);
    petal.scale.set(r*.30,r*.092,r*.08);petal.rotation.z=a;
  }
  const boss=k.cylinder(g,x,y,z-.055,r*.15,r*.15,.044,s.gold,12);boss.rotation.x=Math.PI/2;
}

function passage(k,s){
  const g=k.group(0,10.36),plate=tiledRoof(k,g,s,6.76,1.85,3.28,.81,true);
  for(const side of [-1,1]){
    const x=side*2.98;
    for(const z of [-.77,.77]){
      k.box(g,x,plate/2,z,.29,plate,.32,s.frame);
      k.box(g,x,.14,z,.50,.28,.51,s.lanternStone);
      k.box(g,x,.34,z,.34,.13,.37,s.patina);
      for(let j=0;j<3;j++)k.box(g,x,plate-.49+j*.14,z,.41+.28*j,.145,.44+.10*j,j===1?s.sill:s.joinery);
      const brace=k.box(g,x-side*.40,plate-.48,z,.14,.91,.165,s.sill);
      brace.rotation.z=-side*.86;
    }
    k.box(g,x,plate-.13,0,.48,.22,2.05,s.joinery);
  }
  for(const z of [-.77,.77]){
    k.box(g,0,plate-.105,z,6.82,.24,.30,s.joinery);
    k.box(g,0,plate-.23,z,6.65,.054,.27,s.sill);
  }
  k.box(g,0,plate-.105,-.955,1.11,.35,.10,s.patina);
  for(const y of [-.154,.154])k.box(g,0,plate-.105+y,-1.014,1.14,.022,.024,s.gold);
  chrysanthemum(k,g,s,0,plate-.105,-1.017,.152);
  for(const side of [-1,1])k.lantern(g,side*2.55,plate-.72,-.81,.92);
}

function castleEntry(k,s){
  // The audience hall terminates the avenue. The covered wing links it to
  // the tenshu, whose silhouette reads beside the near portal in combat view.
  const keep=buildKeep(k.scene,()=>1.58,new T.Vector3(-13.1,0,37.2));
  keep.rotation.y=0;keep.scale.multiplyScalar(1.47);
  const {x:sx,y:sy,z:sz}=keep.scale,base=keep.position.y;
  const level=roadHeight(roadEnd),front=32.28;
  const hall=k.group(0,34.0,0,level);
  const floorstone=s.lanternStone;
  k.box(hall,0,-1.43,0,6.32,2.86,3.63,floorstone);
  k.box(hall,0,-.052,0,6.56,.15,3.79,s.masonry);
  const plate=tiledRoof(k,hall,s,6.04,3.44,2.29,.92);
  k.box(hall,0,plate/2,0,6.01,plate,3.44,s.plaster);
  const paper=new T.MeshStandardMaterial({color:0xffdfa0,emissive:0xffb25b,emissiveIntensity:.92,roughness:.93});
  function litBay(group,x,z,y,w,h){
    k.box(group,x,y,z,w,h,.065,s.inset);
    k.box(group,x,y,z-.047,w-.09,h-.10,.039,paper);
    for(const u of [-.25,0,.25])k.box(group,x+w*u,y,z-.077,.030,h-.06,.030,s.joinery);
    k.box(group,x,y-.09,z-.077,w-.04,.030,.03,s.joinery);
  }
  for(const side of [-1,1]){
    litBay(hall,side*2.0,-1.747,1.13,1.09,.91);
    for(const x of [1.15,2.9])k.box(hall,side*x,plate/2,-1.735,.14,plate,.16,s.joinery);
  }
  k.box(hall,0,.36,-1.75,6.06,.66,.14,s.door[0]);
  const wing=k.group(-6.63,35.17,0,level-.43);
  k.box(wing,0,-1.17,0,7.62,2.34,1.77,floorstone);
  const wingPlate=tiledRoof(k,wing,s,7.60,1.60,1.85,.52);
  k.box(wing,0,wingPlate/2,0,7.62,wingPlate,1.59,s.plaster);
  for(let j=-2;j<=2;j++){
    litBay(wing,j*1.41,-.81,1.02,.84,.74);
    k.box(wing,j*1.41+.65,wingPlate/2,-.80,.12,wingPlate,.12,s.joinery);
  }
  const g=k.group(0,front-.47,0,level);
  k.box(g,0,-.11,-.02,3.83,.22,1.32,s.lanternStone);
  k.box(g,0,.83,.36,1.58,1.66,.31,s.inset);
  for(let j=0;j<10;j++)k.box(g,(j-4.5)*.148,.8,.185,.142,1.60,.11,s.door[j%3]);
  for(const x of [-.78,0,.78])k.box(g,x,.84,.105,.058,1.68,.065,s.patina);
  for(const side of [-1,1]){
    k.box(g,side*1.04,1.01,-.59,.16,2.02,.17,s.joinery);
    k.lantern(g,side*.87,1.35,-.60,.50);
  }
  k.box(g,0,1.99,-.56,2.41,.21,.26,s.joinery);
  tiledRoof(k,g,s,2.40,1.35,2.02,.44,true);

  for(const [ox,oz,y,w,d,h,count] of [[0,0,2.75,5.88,4.91,1.34,5],[-.03,.02,4.20,4.40,3.57,1.57,4],[-.09,.05,5.92,3,2.43,1.47,3]]){
    for(let j=0;j<count;j++){
      if(j===2&&count===5)continue;
      const x=keep.position.x+sx*(ox+w*((j+.82)/(count+.64)-.5)),cy=base+sy*(y+h*.55);
      const z=keep.position.z+sz*(oz-d/2-.022);
      k.box(k.root,x,cy,z,.184*sx,h*.37*sy,.015,paper);
      k.box(k.root,x,cy,z-.014,.017,h*.37*sy,.018,s.joinery);
    }
  }
}

// Paint the fixed lantern spill into the stone shader. The ten lanterns share
// the same light field on treads, risers and kerbs, including the distant ones.
function walkStone(s,tint){
  const mat=s.lanternStone.clone();mat.color.setHex(tint);
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 walkXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nwalkXZ=(modelMatrix*vec4(position,1.)).xz;');
    const pools=lampZ.map(z=>'exp(-.54*(dx*dx+pow(abs(walkXZ.y-'+z.toFixed(1)+')*.86,2.)))').join('+');
    shader.fragmentShader='varying vec2 walkXZ;\n'+shader.fragmentShader.replace('#include <lights_fragment_end>',
      '#include <lights_fragment_end>\nfloat dx=abs(walkXZ.x)-2.45;float pool='+pools+';'+
      'reflectedLight.indirectDiffuse+=diffuseColor.rgb*(vec3(.13,.14,.19)+pool*vec3(1.45,.73,.28));');
  };
  return mat;
}

function lanternWalk(k,s){
  const rng=randomSource(11291),flags=[0xdad4cb,0xd2cec8,0xcdcdd0,0xdbd4cd].map(tint=>walkStone(s,tint));
  const kerb=walkStone(s,0xbfbab3);
  const half=1.90;
  for(let i=0;i<rows;i++){
    const z=startZ+(i+.5)*tread,y=roadHeight(z);
    const seams=i%2?[-half,-1.31,-.20,1.05,half]:[-half,-.91,.41,1.49,half];
    // Continuous supporting cheeks meet the grade underneath every landing.
    k.box(k.root,0,(y-.11)/2,z,4.14,y+.09,tread+.002,s.mortar);
    for(let j=1;j<seams.length;j++){
      const l=seams[j-1],r=seams[j];
      k.box(k.root,(l+r)/2,y-.050,z,r-l-.014,.10,tread-.010,flags[Math.floor(rng()*flags.length)]);
    }
    for(const side of [-1,1])k.box(k.root,side*2.005,y+.003,z,.209,.17,tread-.006,kerb);
  }
  for(const side of [-1,1])for(const [j,z] of lampZ.entries()){
    const y=roadHeight(z),x=side*2.45;
    k.box(k.root,x,(y-.08)/2,z,.81,y+.16,.82,s.masonry);
    k.box(k.root,x,y+.044,z,.87,.088,.88,kerb);
    stoneLantern(k,s,x,z,y+.088,.70,j===0);
  }
  castleEntry(k,s);
}

// One bay displays lacquered scabbards. The other opens on a working hearth.
function armoury(k,s){
  const g=k.group(-6.44,6.14,-Math.PI*.285);
  g.scale.setScalar(.85);
  const deck=.23,plate=tiledRoof(k,g,s,5.55,2.24,2.53,.72,false);
  k.box(g,0,.09,0,5.55,.22,2.48,s.masonry);
  for(let i=0;i<19;i++)k.box(g,(i-9)*.291,.215,-.09,.282,.11,2.44,s.planks);
  k.box(g,0,.065,-1.42,4.79,.13,.34,s.lanternStone);
  k.box(g,0,(plate+deck)/2,1.03,5.43,plate-deck,.17,s.plaster);
  for(const x of [-2.59,0,2.59]){
    for(const z of [-1.0,1.0]){
      k.box(g,x,plate/2,z,.17,plate,.19,s.joinery);
      k.box(g,x,.30,z,.22,.30,.24,s.patina);
      k.box(g,x,plate-.20,z,.43,.17,.30,s.sill);
    }
  }
  for(const z of [-1,1])k.box(g,0,plate-.069,z,5.64,.18,.25,s.joinery);
  k.box(g,0,.61,.912,5.37,.70,.09,s.door[0]);
  k.box(g,0,1.0,.88,5.40,.084,.12,s.sill);
  for(let i=0;i<4;i++)k.box(g,.43+i*.57,plate-.37,-1.075,.54,.50,.04,s.blueCloth);

  const stand=k.group(1.33,-.38,0,deck+.045,g);
  for(const x of [-.55,.55]){
    k.box(stand,x,.06,0,.16,.12,.47,s.patina);
    k.box(stand,x,.58,.085,.098,1.08,.11,s.frame);
    for(const y of [.32,.64,.96]){
      k.box(stand,x,y,-.055,.105,.064,.29,s.sill);
      k.box(stand,x,y+.049,-.185,.095,.11,.07,s.sill);
    }
  }
  k.box(stand,0,.19,.09,1.22,.095,.093,s.frame);
  const lacquer=k.mat(0x293441,'metal'),oxblood=k.mat(0x663d38,'wood');
  for(let i=0;i<3;i++){
    const y=.39+i*.32,m=i===1?oxblood:lacquer;
    const points=[[-.92,y+.094,-.10],[-.62,y+.037,-.10],[-.18,y,-.10],[.40,y-.007,-.10]];
    for(let j=1;j<points.length;j++)k.stick(stand,points[j-1],points[j],.042,m,10);
    k.stick(stand,[.40,y-.007,-.10],[.76,y+.002,-.10],.046,s.inset,10);
    k.stick(stand,[.393,y-.007,-.10],[.423,y-.007,-.10],.077,s.gold,10);
    for(let j=0;j<5;j++)k.stick(stand,[.46+.063*j,y-.004,-.10],[.474+.063*j,y-.004,-.10],.048,s.bronze,8);
  }

  const forge=k.group(-1.34,.08,0,deck+.035,g);
  k.box(forge,0,.28,.13,1.49,.55,.69,s.masonry);
  k.box(forge,0,.25,-.221,.68,.39,.05,s.inset);
  for(let row=0;row<3;row++)for(const side of [-1,1]){
    const width=row%2?.48:.40;
    k.box(forge,side*(.755-width/2),.087+row*.176,-.31,width,.162,.34,s.lanternStone);
  }
  k.box(forge,0,.48,-.31,.74,.145,.32,s.lanternStone);
  k.box(forge,0,.575,0,1.60,.10,1.01,s.lanternStone);
  const glow=new T.MeshStandardMaterial({color:0xad3927,emissive:0xff6f26,emissiveIntensity:1.64,roughness:.95});
  k.box(forge,0,.626,0,1.13,.035,.63,s.iron);
  const rng=randomSource(3304);
  for(let n=0;n<31;n++){
    const m=k.mesh(forge,new T.IcosahedronGeometry(.089+rng()*.03,0),n%3===0?s.iron:glow,(rng()-.5)*1.03,.66+rng()*.036,(rng()-.5)*.51);
    m.scale.set(1,.50,1);m.rotation.y=rng()*6;
  }
  for(const side of [-1,1])k.box(forge,side*.68,.704,0,.21,.19,.98,s.lanternStone);
  const hood=k.cylinder(forge,0,1.68,.15,.30,.67,.45,s.iron,4);hood.scale.z=.81;hood.rotation.y=Math.PI/4;
  k.box(forge,0,2.05,.15,.37,.48,.34,s.iron);
  const stump=k.cylinder(forge,.91,.275,-.57,.24,.27,.56,s.sill,12);
  k.cylinder(forge,stump.position.x,.43,stump.position.z,.246,.246,.064,s.patina,12);
  k.box(forge,.91,.61,-.57,.53,.14,.24,s.iron);
  const horn=k.cylinder(forge,.54,.625,-.57,.012,.091,.24,s.iron,6);horn.rotation.z=Math.PI/2;
  // Implements hung from the timber rail cast small shadows on the plaster.
  k.box(g,-1.34,1.76,.81,2.06,.13,.13,s.frame);
  for(const [i,x] of [-2.13,-1.89,-.69,-.44].entries()){
    k.stick(g,[x,1.75,.78],[x,1.75,.66],.029,s.bronze);
    if(i<2){
      for(const side of [-1,1]){
        k.stick(g,[x+side*.031,1.73,.68],[x-side*.052,1.40,.68],.015,s.iron);
        k.stick(g,[x-side*.052,1.40,.68],[x-side*.023,1.30,.68],.016,s.iron);
      }
    }else{
      k.box(g,x,1.54,.68,.035,.38,.035,s.sill);
      k.box(g,x,1.72,.68,.17,.069,.088,s.iron);
    }
  }
  k.box(g,2.30,(plate+2.36)/2,-1.03,.062,plate-2.36,.062,s.joinery);
  k.lantern(g,2.30,1.94,-1.03,.71,false,true);
  forge.updateWorldMatrix(true,false);
  const fire=new T.PointLight(0xff8c45,3.1,3.5,2);
  forge.localToWorld(fire.position.set(0,.90,-.25));k.scene.add(fire);
}

function trainingBay(k,s){
  const g=k.group(6.70,6.15,Math.PI*.25);
  for(const x of [-1.25,1.25]){
    k.box(g,x,.09,0,.34,.18,.89,s.lanternStone);
    k.box(g,x,.87,0,.15,1.64,.17,s.joinery);
    k.box(g,x,1.57,0,.17,.09,.19,s.bronze);
  }
  for(const y of [.36,1.29])k.box(g,0,y,0,2.89,.13,.19,s.sill);
  for(let i=0;i<6;i++){
    const x=(i-2.5)*.37,y=1.89+Math.cos(i*.96)*.12;
    k.stick(g,[x,.025,-.24],[x,y,.15],.027,s.sill,9);
    k.stick(g,[x,y-.15,.122],[x,y+.018,.154],.037,s.patina,9);
    const tip=k.mesh(g,new T.OctahedronGeometry(1),s.iron,x,y+.159,.177);
    tip.scale.set(.068,.19,.032);tip.rotation.x=.18;
    k.box(g,x,1.32,.12,.093,.084,.11,s.bronze);
  }
  for(const [x,z,w] of [[1.93,.70,.95],[2.04,-.04,.75]]){
    k.box(g,x,.31,z,w,.60,.63,s.door[0]);
    k.box(g,x,.62,z,w+.065,.09,.68,s.frame);
    for(const side of [-1,1])k.box(g,x+side*w*.33,.334,z,.06,.68,.66,s.patina);
    k.box(g,x,.47,z-.337,.16,.15,.033,s.gold);
  }
}

function planting(k,s,soil){
  const earth=new T.MeshStandardMaterial({map:gateMeadow(),color:0xb4a58b,roughness:1});
  for(const {x,z,rx,rz} of cherryBeds){
    const bed=k.group(x,z);
    const soilDisc=k.cylinder(bed,0,-.012,0,1,1,.116,earth,40);
    soilDisc.scale.set(rx,1,rz);
    for(let j=0;j<20;j++){
      const a=j*Math.PI/10+.005,b=(j+1)*Math.PI/10-.005;
      const outline=new T.Shape();
      outline.absarc(0,0,1.06,a,b,false);outline.absarc(0,0,.98,b,a,true);outline.closePath();
      const edging=new T.ExtrudeGeometry(outline,{depth:.069,bevelEnabled:true,bevelSize:.006,bevelThickness:.009,bevelSegments:1,curveSegments:8});
      edging.rotateX(-Math.PI/2);edging.scale(rx,1,rz);k.mesh(bed,edging,s.lanternStone);
    }
  }
  const beds=[...cherryBeds.map(({x,z,rx})=>[x,z,rx*.86]),[-7.95,.3,.91],[8.4,8.75,.95],
    [-5.3,14.8,1.53],[5.5,16.9,1.66],[-6.2,20,1.67],[5.7,22.3,1.50],[-7,25.7,1.7],[7.3,26.3,1.64]];
  const rng=randomSource(4802),bushes=[[],[],[]],grasses=[];
  for(const [i,[x,z,r]] of beds.entries()){
    for(let j=0;j<11;j++){
      const a=j*2.40+.21*rng(),o=r*Math.sqrt(j/11),xx=x+o*Math.cos(a),zz=z+o*.78*Math.sin(a);
      bushes[(i+j)%3].push([xx,soil(xx,zz)-.03,zz,rng()*6.28,.66+rng()*.54]);
      const gx=xx+.34*Math.cos(a),gz=zz+.34*Math.sin(a);
      grasses.push([gx,soil(gx,gz),gz,rng()*6.28,.57+rng()*.39]);
    }
  }
  bushes.forEach((list,i)=>plantInstances(k.scene,shrubSprays(602+i*67,i),list,'Courtyard evergreen beds'));
  plantInstances(k.scene,sedge(),grasses,'Courtyard border sedges');
}

export function palaceCourtyard(k,soil){
  const s=palaceSurfaces(k);
  palaceGatehouse(k,s,-10.70,Math.PI);
  for(const side of [-1,1]){
    curtainWall(k,s,k.group(side*6.72,-10.70),6.90,2.64,367+side);
    curtainWall(k,s,k.group(side*6.58,10.36),7.18,2.52,678+side);
    curtainWall(k,s,k.group(side*10.1,-.16,side*Math.PI/2),20.86,2.25,526+side);
    k.standard(k.root,side*4.48,9.72,side,side<0?k.blue:k.red,3.0);
    stoneLantern(k,s,side*5.68,3.14);
    stoneLantern(k,s,side*5.47,-7.25,0,.83,false);
  }
  passage(k,s);lanternWalk(k,s);armoury(k,s);trainingBay(k,s);planting(k,s,soil);
}

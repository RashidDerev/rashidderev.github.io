import * as THREE from '../vendor/three.module.min.js';

const TAU = 2 * Math.PI;
const clothSize = 512;
const silk = '#f1dfbd', vermilion = '#903832', gold = '#e4ad5a', gilt = '#ffe2a0';
const textures = new Map();

// Petals, cloud scrolls and braided fastenings are drawn into the garment itself.
// The same piece of cloth keeps its pattern as the jacket bends across joints.
function chrysanthemum(c, x, y, r, ink) {
  c.save();
  c.translate(x, y);
  c.fillStyle = ink;
  for(let i=0;i<16;i++){
    c.beginPath();
    c.ellipse(0,-r*.49,r*.095,r*.50,0,0,TAU);
    c.fill();
    c.rotate(TAU/16);
  }
  c.beginPath();c.arc(0,0,r*.16,0,TAU);c.fill();
  c.restore();
}

function cloudBorder(c, top, bottom) {
  c.fillStyle=vermilion;c.fillRect(0,top,clothSize,bottom-top);
  c.strokeStyle=gold;c.lineWidth=5;
  for(let x=-64;x<=clothSize;x+=64){
    const h=bottom-top;
    c.beginPath();c.moveTo(x,top+h*.66);
    c.bezierCurveTo(x+12,top+h*.70,x+15,top+h*.47,x+29,top+h*.47);
    c.bezierCurveTo(x+45,top+h*.47,x+48,top+h*.20,x+36,top+h*.22);
    c.bezierCurveTo(x+26,top+h*.25,x+34,top+h*.40,x+40,top+h*.36);
    c.moveTo(x+32,top+h*.47);c.bezierCurveTo(x+49,top+h*.49,x+47,top+h*.65,x+64,top+h*.66);
    c.stroke();
  }
  c.fillStyle=gilt;c.fillRect(0,top,clothSize,2);c.fillRect(0,bottom-5,clothSize,2);
}

function brocade(c) {
  c.fillStyle=silk;c.fillRect(0,0,512,512);
  for(let y=-30;y<560;y+=56){
    for(let x=(y+30)%112===0?0:-24;x<550;x+=48){
      chrysanthemum(c,x,y,12,'#e9d6b3');
      c.strokeStyle='#e7d3ad';c.lineWidth=1;
      c.beginPath();c.moveTo(x+9,y+12);c.bezierCurveTo(x+25,y+15,x+23,y+31,x+32,y+39);c.stroke();
    }
  }
}

function tideHem(c){
  // The pale crests cut into a continuous red border at the feet. Each
  // repeat meets the next with the same height and tangent around the back.
  c.fillStyle=vermilion;c.beginPath();c.moveTo(0,446);
  for(let x=0;x<512;x+=128){
    c.bezierCurveTo(x+20,446,x+20,406,x+51,407);
    c.bezierCurveTo(x+75,407,x+83,438,x+98,438);
    c.bezierCurveTo(x+112,438,x+116,446,x+128,446);
  }
  c.lineTo(512,512);c.lineTo(0,512);c.closePath();c.fill();
  c.lineCap='round';
  for(let x=-128;x<512;x+=128){
    c.strokeStyle=gold;c.lineWidth=5;c.beginPath();c.moveTo(x,467);
    c.bezierCurveTo(x+24,467,x+28,423,x+53,423);
    c.bezierCurveTo(x+69,423,x+72,444,x+60,444);
    c.bezierCurveTo(x+51,444,x+50,436,x+57,435);c.moveTo(x+61,444);
    c.bezierCurveTo(x+86,440,x+85,467,x+128,467);c.stroke();
    c.strokeStyle=gilt;c.lineWidth=2;c.beginPath();c.moveTo(x,476);
    c.bezierCurveTo(x+27,476,x+35,449,x+48,449);
    c.bezierCurveTo(x+72,449,x+81,476,x+128,476);c.stroke();
  }
  c.fillStyle=gold;c.fillRect(0,503,512,3);
}

function paintGoldObi(c){
  const {width,height}=c.canvas;
  const silk=c.createLinearGradient(0,0,0,height);
  for(const [stop,tone] of [[0,'#87582f'],[.16,'#c89b59'],[.38,'#d5ae70'],[.72,'#b88a4d'],[1,'#80532f']]){
    silk.addColorStop(stop,tone);
  }
  c.fillStyle=silk;c.fillRect(0,0,width,height);
  // A pair of woven selvedges frames interlocking hishi diamonds.
  for(const y of [8,height-12]){
    c.fillStyle='#805637';c.fillRect(0,y,width,5);
    c.fillStyle=gilt;c.fillRect(0,y+1,width,2);
  }
  const middle=height/2,repeat=128;
  for(let x=0;x<=width;x+=repeat){
    c.beginPath();c.moveTo(x-repeat/2,middle);c.lineTo(x,middle-26);
    c.lineTo(x+repeat/2,middle);c.lineTo(x,middle+26);c.closePath();
    c.strokeStyle='#966637';c.lineWidth=6;c.stroke();
    c.strokeStyle='#f8d791';c.lineWidth=2.5;c.stroke();
    for(const [dx,dy] of [[-12,0],[12,0],[0,-8],[0,8]]){
      c.beginPath();c.ellipse(x+dx,middle+dy,dx?9:4,dy?7:4,0,0,TAU);
      c.fillStyle='#895432';c.fill();
    }
    c.fillStyle=gilt;c.beginPath();c.arc(x,middle,3,0,TAU);c.fill();
  }
}

function paintRobe(c, part) {
  if(part==='obi'){paintGoldObi(c);return;}
  brocade(c);
  if(part==='jacket'){
    for(const x of [0,512])chrysanthemum(c,x,120,28,'#c69b56');
    return;
  }
  if(part==='overrobe'){tideHem(c);return;}
  if(part==='sleeve'){cloudBorder(c,476,512);return;}
  if(part!=='hakama')return;
  c.fillStyle='#762d32';c.fillRect(0,0,512,512);
  c.strokeStyle='rgba(237,162,110,.20)';c.lineWidth=1;
  for(let x=20;x<530;x+=42){c.beginPath();c.moveTo(x,0);c.lineTo(x-7,511);c.stroke();}
  c.fillStyle='#965241';c.fillRect(0,501,512,4);
}

function paintDo(c, golden) {
  const base=golden?'#a87a39':'#293544';
  const light=golden?'#e5bf74':'#4d5762';
  const edge=golden?'#fae2a1':'#8b7659';
  const cord=golden?'#873f3d':'#aa5649';
  c.fillStyle=golden?'#6d2d32':'#632f38';c.fillRect(0,0,512,512);
  // Curved top and bottom edges of the lacquered do leave the collar open.
  c.save();c.beginPath();c.moveTo(0,145);
  for(let x=0;x<=512;x+=4)c.lineTo(x,145-22*Math.cos(x*TAU/256));
  c.lineTo(512,512);c.lineTo(0,512);c.closePath();c.clip();
  c.fillStyle=base;c.fillRect(0,100,512,412);
  for(let i=0;i<7;i++){
    const y=125+i*54;
    const shade=c.createLinearGradient(0,y,0,y+54);
    shade.addColorStop(0,light);shade.addColorStop(.24,base);shade.addColorStop(.88,base);shade.addColorStop(1,'#312a2b');
    c.fillStyle=shade;c.fillRect(0,y,512,54);c.fillStyle=edge;c.fillRect(0,y+4,512,2.5);
    for(let x=0;x<512;x+=16){
      c.strokeStyle=cord;c.lineWidth=3.3;c.lineCap='round';c.beginPath();
      c.moveTo(x+3,y+19);c.lineTo(x+8,y+39);c.moveTo(x+12,y+19);c.lineTo(x+8,y+39);c.stroke();
    }
  }
  c.restore();
  for(const x of [0,256,512]){
    if(golden&&x===256)continue;
    c.fillStyle=base;c.beginPath();c.arc(x,225,27,0,TAU);c.fill();
    c.strokeStyle=edge;c.lineWidth=2;c.stroke();
    chrysanthemum(c,x,225,21,edge);
  }
  if(golden){
    // The jacket wraps horizontally around the torso. A narrower mark in the
    // atlas reads as a round mon on the front, even when the guard turns.
    c.save();c.translate(256,228);c.scale(.40,1);
    c.beginPath();c.arc(0,0,50,0,TAU);
    c.fillStyle='#795333';c.fill();c.strokeStyle=edge;c.lineWidth=4;c.stroke();
    c.beginPath();c.arc(0,0,43,0,TAU);c.strokeStyle='#d8a756';c.lineWidth=2;c.stroke();
    chrysanthemum(c,0,0,37,'#ffdc87');
    c.restore();
  }
}

function textile(rank, part) {
  const key=rank+'-'+part;
  if(textures.has(key))return textures.get(key);
  const canvas=document.createElement('canvas');
  canvas.width=part==='obi'?1024:clothSize;canvas.height=part==='obi'?96:clothSize;
  const c=canvas.getContext('2d');
  if(rank==='emperor')paintRobe(c,part);else paintDo(c,rank==='imperial');
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;map.wrapS=THREE.RepeatWrapping;map.anisotropy=4;
  textures.set(key,map);return map;
}

// The hanging armour uses UVs cut from an undecorated row of the breastplate atlas.
const skirtFinishes=new Map();
export function kusazuriMaterial(rank){
  if(!skirtFinishes.has(rank))skirtFinishes.set(rank,new THREE.MeshStandardMaterial({
    map:textile(rank,'jacket'),roughness:.53,metalness:.17,side:THREE.DoubleSide
  }));
  return skirtFinishes.get(rank);
}

const layouts={
  obi: ['p.x/.186','(p.z-.036)/.147','(p.y-.945)/.114'],
  jacket: ['p.x/.18','(p.z-.013)/.145','(p.y-1.026)/.387'],
  overrobe: ['p.x/.36','(p.z-.018)/.195','(p.y-.117)/.853'],
  sleeve: ['(abs(p.x)-(.18+(1.34-p.y)*.51))/.10','p.z/.10','vCuff'],
  hakama: ['(abs(p.x)-mix(.182,.105,smoothstep(.14,.88,p.y)))/.14','p.z/.15','(p.y-.144)/.79'],
};

export function courtTextile(rank, source) {
  const name=source.name;
  if(name.startsWith('Cross-wrapped_upper_kimono') && source.material.name==='Unbleached warm cotton')return 'jacket';
  if(rank!=='emperor')return null;
  if(name.startsWith('Wrapped_indigo_obi'))return 'obi';
  if(name.startsWith('Ivory_jacket') && source.material.name==='Unbleached warm cotton')return 'overrobe';
  if(name.startsWith('Tailored_layered_sleeve') && source.material.name==='Unbleached warm cotton')return 'sleeve';
  if(name.startsWith('Hakama') && !name.includes('_body') && source.material.name==='Deep blue hakama')return 'hakama';
  return null;
}

export function applyTextile(material, rank, part) {
  const [x,z,y]=layouts[part];
  material.map=textile(rank,part);
  material.color.set(0xffffff);
  material.roughness=rank==='emperor'?.76:rank==='imperial'&&part==='jacket'?.63:.53;
  material.metalness=rank==='emperor'?.035:.17;
  if(part==='obi'){
    material.vertexColors=false;material.roughness=.48;material.metalness=.31;
  }
  material.onBeforeCompile=shader=>{
    const robe=part==='overrobe';
    const sleeve=part==='sleeve';
    const varying=robe?'varying float vFacing;\n':sleeve?'varying float vCuff;\n':'';
    const attribute=robe?'attribute float courtFacing;':sleeve?'attribute float courtCuff;':'';
    shader.vertexShader=attribute+varying+'varying vec3 vCourtPoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nvCourtPoint=position;'+(robe?'vFacing=courtFacing;':sleeve?'vCuff=courtCuff;':''));
    const mapped=THREE.ShaderChunk.map_fragment.replaceAll('vMapUv','courtUv');
    const facing=robe?`
      diffuseColor.rgb=mix(vec3(.25,.034,.028),diffuseColor.rgb,smoothstep(.018,.019,vFacing));
      float goldEdge=1.-smoothstep(.0015,.0025,abs(vFacing-.017));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.50,.17),goldEdge);
    `:'';
    shader.fragmentShader=varying+'varying vec3 vCourtPoint;\n'+shader.fragmentShader.replace('#include <map_fragment>',
      'vec3 p=vCourtPoint;\nvec2 courtUv=vec2(0.5+atan('+x+','+z+')/6.2831853,clamp('+y+',0.,1.));\n'+mapped+facing);
  };
  material.customProgramCacheKey=()=>rank+'-'+part;
}

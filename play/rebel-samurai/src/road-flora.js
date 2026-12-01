import * as THREE from '../vendor/three.module.min.js';
import { randomSource } from './art.js';
import { roadArena, roadHeight, roadCenter, roadHalfWidth, streamDistance } from './road-ground.js';
import { createPineSprays } from './road-pine-sprays.js';
import { shrubSprays } from './road-leafy-shrub.js';
import { makePineLOD } from './road-pine-lod.js';

const TAU = Math.PI * 2;
const point = (x, y, z) => new THREE.Vector3(x, y, z);
const tint = (hex, value = 1) => new THREE.Color(hex).multiplyScalar(value);

// Opaque timber and the silhouettes on the far hills share this vertex-painted material.
class PaintedMesh {
  constructor(barkUV = false) {
    this.positions = []; this.colors = [];
    if (barkUV) this.uv = [];
  }
  triangle(a, b, c, color) {
    for (const v of [a, b, c]) {
      this.positions.push(v.x, v.y, v.z);
      this.colors.push(color.r, color.g, color.b);
    }
  }
  quad(a, b, c, d, color) {
    this.triangle(a, b, d, color);
    this.triangle(b, c, d, color);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    return g;
  }
}

function pineBranch(mesh, coordinates, radii, random, bark, sides, steps = 2) {
  const knots = coordinates.map(p => point(...p));
  const curve = new THREE.CatmullRomCurve3(knots);
  const segments = (knots.length - 1) * steps;
  const frames = curve.computeFrenetFrames(segments, false);
  const wraps = Math.max(1, Math.round(radii[0] * TAU / .65));
  const length = curve.getLength() / .86;
  const ribs = Array.from({length:sides}, () => .85 + random() * .26);
  const barkColors = ribs.map(r => tint(bark, .76 + (r - .85) * 1.45));
  const rings = [];
  for (let row = 0; row <= segments; row++) {
    const t = row / segments;
    const center = curve.getPointAt(t);
    const u = curve.getUtoTmapping(t) * (radii.length - 1);
    const i = Math.min(radii.length - 2, Math.floor(u));
    const radius = THREE.MathUtils.lerp(radii[i], radii[i + 1], u - i);
    const ring = [];
    for (let j = 0; j < sides; j++) {
      const angle = TAU * j / sides + .16 * t;
      const r = radius * ribs[j] * (1 + .035 * Math.sin(angle * 4 + t * 13));
      ring.push(center.clone().addScaledVector(frames.normals[row],r * Math.cos(angle))
        .addScaledVector(frames.binormals[row],r * Math.sin(angle)));
    }
    if (row) {
      const lower = rings[row - 1];
      for (let j = 0; j < sides; j++) {
        const k = (j + 1) % sides;
        mesh.quad(lower[j], lower[k], ring[k], ring[j], barkColors[j]);
        if (mesh.uv) {
          const u0=j/sides*wraps, u1=(j+1)/sides*wraps;
          const v0=(row-1)/segments*length, v1=t*length;
          mesh.uv.push(u0,v0, u1,v0, u0,v1, u1,v0, u1,v1, u0,v1);
        }
      }
    }
    rings.push(ring);
  }
}

// At skyline scale the individual sprays merge into a scalloped silhouette.
function distantCrown(mesh, x, y, z, width, depth, height, spin, random, palette) {
  const sides = 9;
  const phase = random() * TAU, planeX = .14 - random() * .28, planeZ = .10 - random() * .20;
  const cos = Math.cos(spin), sin = Math.sin(spin);
  const local = (dx,dy,dz) => point(x + dx*cos - dz*sin, y + dy + planeX*dx + planeZ*dz, z + dx*sin + dz*cos);
  const skirt = [];
  const peak = local(-width * .10, height * .88, depth * .04);
  const bottom = local(0, -height * .48, 0);
  for (let j = 0; j < sides; j++) {
    const a = TAU * j / sides;
    const r = .90 + .13 * Math.cos(3*a + phase) + .09 * Math.sin(5*a - phase) + random() * .14;
    const dx = Math.cos(a) * width * r, dz = Math.sin(a) * depth * r;
    const roll = (random() - .5) * .22;
    skirt.push(local(dx, height * roll, dz));
  }
  for (let j = 0; j < sides; j++) {
    const k = (j + 1) % sides, lift = .94 + random() * .10;
    mesh.triangle(peak, skirt[k], skirt[j], tint(j % 3 ? palette.upper : palette.top, lift));
    mesh.triangle(skirt[j], skirt[k], bottom, tint(palette.edge, lift));
  }
}

const pineColors = [
  {top:0x688b60,upper:0x4e795b,edge:0x355f54},
  {top:0x71935e,upper:0x577d58,edge:0x416957},
  {top:0x739367,upper:0x547e64,edge:0x3e685e}
];

function pineModels(seed, hero, variant, barkMaterial, distantMaterial) {
  const nearWood = new PaintedMesh(true), midWood = new PaintedMesh(true), far = new PaintedMesh();
  const nearSprays = createPineSprays(seed), midSprays = createPineSprays(seed, 'mid');
  const random = randomSource(seed), midRandom = randomSource(seed+1), farRandom = randomSource(seed+2);
  const bark = hero ? 0x886248 : 0x715a4d;
  // Author each fork once. Decorations on the two lighter versions get their
  // own random streams so no branch jumps or changes length in a transition.
  function limb(path, radii, sides, visibleOnSkyline = true) {
    pineBranch(nearWood,path,radii,random,bark,sides);
    pineBranch(midWood,path,radii,midRandom,bark,Math.min(6,sides),1);
    if (visibleOnSkyline) pineBranch(far,path,radii,farRandom,bark,5,1);
  }
  const lean = -.68 - random() * .32;
  const trunk = [[0,-.13,0],[.13,.42,-.04],[.17,1.02,.07],[-.04,1.53,.06],[-.48,2.11,-.09],
    [-.36,2.64,-.17],[-.69,3.17,.03],[lean,3.63,.02],[lean+.08,4.12,-.08]];
  const girth=[.48,.30,.24,.203,.164,.126,.095,.071,.028].map(r=>r*(hero?1.23:1));
  limb(trunk,girth,hero?13:8);
  if (hero) for (let i=0;i<7;i++) {
    const a = TAU*i/7+random()*.4, dx = Math.cos(a), dz = Math.sin(a);
    limb([[.08,.41,0],[dx*.36,.11,dz*.28],[dx*.72,.014,dz*.59],[dx*1.07,-.10,dz*.79]],
      [.17,.13,.07,.02],7);
  }
  function crown(at, width, depth, height, spin) {
    nearSprays.addPad(...at, width, depth, height, spin);
    midSprays.addPad(...at, width, depth, height, spin);
    distantCrown(far, ...at, width, depth, height, spin, farRandom, pineColors[variant]);
  }
  const boughs = [
    hero ? [2,Math.PI,2.17,1.99,.72] : [3,Math.PI,2.20,2.31,1.02], [3,.25,1.78,2.47,.91],
    [4,-1.38,1.44,2.85,.88], [4,2.16,1.41,3.02,.90],
    [5,-.45,1.53,3.30,.88], [6,2.94,1.10,3.49,.78],
    [6,1.01,1.12,3.75,.76], [7,-1.9,.68,3.92,.64],
  ];
  for (const [index,azimuth,length,level,padWidth] of boughs) {
    const [ox,oy,oz] = trunk[index];
    const a = azimuth + (random()-.5) * (hero ? .18 : .55);
    const dx = Math.cos(a), dz = Math.sin(a);
    const reach = length * (hero ? .95+random()*.22 : .71+random()*.59);
    const bx = ox+dx*reach*.58, bz = oz+dz*reach*.58;
    const tip = [ox+dx*reach,level+.05*(random()-.5),oz+dz*reach];
    const fork = [bx,level-.35,bz];
    limb([[ox,oy-.04,oz], [ox+dx*.26,oy+.16,oz+dz*.26],fork,
      [ox+dx*reach*.88,level-.22,oz+dz*reach*.88],tip],
      [.22-(index*.018),.13-(index*.007),.065,.045,.019],hero?8:5);
    const w = padWidth*(.81+random()*.30);
    crown(tip,w,w*.81,w*.46,a);
    for (const side of [-1,1]) {
      const sideReach = (.49+random()*.22)*w*side;
      const end = [bx+dx*.18-dz*sideReach,level+side*.11+.11,bz+dz*.18+dx*sideReach];
      limb([fork,[end[0]-.07*dx,end[1]-.19,end[2]-.07*dz],end],[.054,.032,.011],6,false);
      crown(end,w*.67,w*.62,w*.35,a+.35*side);
    }
  }
  const tip = trunk[trunk.length-1];
  crown(tip,.93,.78,.54,.1);
  crown([tip[0]-.43,tip[1]-.06,tip[2]+.07],.66,.48,.33,-.18);
  const near = [new THREE.Mesh(nearWood.geometry(),barkMaterial), nearSprays.finish()];
  const mid = [new THREE.Mesh(midWood.geometry(),barkMaterial), midSprays.finish()];
  const skyline = [new THREE.Mesh(far.geometry(),distantMaterial)];
  near[0].name = mid[0].name = 'Pine timber';
  near[1].name = mid[1].name = 'Pine needle sprays';
  skyline[0].name = 'Skyline pine';
  const scale = [[1,1,1],[.80,1.12,.84],[1.16,.84,1.12]][variant];
  for (const parts of [near,mid,skyline]) {
    for (const part of parts) {
      if (variant !== 0) part.geometry.scale(...scale);
      part.castShadow = part.receiveShadow = parts === near;
    }
  }
  return [{parts:near}, {parts:mid}, {parts:skyline}];
}

// Loose, flaking bark follows the length of each limb around its bends.
// Repeat edge-crossing flakes so the wrap on the far side has no visible seam.
function pineBarkMaterial() {
  const canvas=document.createElement('canvas'), size=384;
  canvas.width=canvas.height=size;
  const c=canvas.getContext('2d'), random=randomSource(32601);
  c.fillStyle='#f2ebe3';c.fillRect(0,0,size,size);
  for (let i=0;i<430;i++) {
    const x=random()*size, y=random()*size;
    const w=2+random()**2*16, h=5+random()**2*44, lean=(random()-.5)*w*.9;
    const shade=random();
    for(const dx of [-size,0,size]) for(const dy of [-size,0,size]) {
      const px=x+dx, py=y+dy;
      if(px+w*2<0 || px-w*2>size || py+h<0 || py-h>size)continue;
      c.beginPath();c.moveTo(px-w*.40,py-h*.42);
      c.lineTo(px-w*.12+lean,py-h*.61);c.lineTo(px+w*.36+lean,py-h*.17);
      c.lineTo(px+w*.27,py+h*.28);c.lineTo(px-w*.21,py+h*.53);
      c.lineTo(px-w*.45,py+h*.06);c.closePath();
      c.fillStyle=shade<.54?'rgba(75,58,61,.14)':'rgba(255,246,225,.62)';c.fill();
      if(w<6)continue;
      c.beginPath();c.moveTo(px-w*.40,py-h*.40);
      c.lineTo(px-w*.45,py+h*.06);c.lineTo(px-w*.21,py+h*.48);
      c.strokeStyle='rgba(83,63,63,.30)';c.lineWidth=.8;c.stroke();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;
  return new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:1});
}

function shrubGeometry(seed,variant) {
  const mesh = new PaintedMesh(), random = randomSource(seed);
  const palettes = [
    [0x9aa765,0x80945d,0x637d55],
    [0x91a569,0x758d60,0x617d58],
    [0x819e70,0x6a8965,0x5a7861]
  ];
  const palette=palettes[variant], points=new THREE.IcosahedronGeometry(1,1);
  const template=points.attributes.position;
  for (let i=0;i<4;i++) {
    const a = i*2.4+random()*.4;
    const r=i?.49+random()*.35:0, w=.54+random()*.38, height=i?w*.62:w*.84;
    const cx=Math.cos(a)*r, cz=Math.sin(a)*r*.78, cy=i?.08:.21;
    const phase=random()*TAU;
    for(let j=0;j<template.count;j+=3) {
      const face=[];
      let level=0;
      for(let k=0;k<3;k++) {
        const x=template.getX(j+k),y=template.getY(j+k),z=template.getZ(j+k);
        const roll=1+.1*Math.sin(4*x+3*z+phase)*Math.cos(3*y-phase);
        const dx=x*w*roll, dz=z*w*.77*roll;
        face.push(point(cx+Math.cos(a)*dx-Math.sin(a)*dz,cy+Math.max(-.35,y)*height*roll,cz+Math.sin(a)*dx+Math.cos(a)*dz));
        level+=y/3;
      }
      const shade=level>.50?palette[0]:level>-.1?palette[1]:palette[2];
      mesh.triangle(...face,tint(shade,.95+random()*.10));
    }
  }
  points.dispose();
  return mesh.geometry();
}

function instancePlants(scene,name,geometry,material,anchors,shadows) {
  if (!anchors.length) return;
  const plants = new THREE.InstancedMesh(geometry,material,anchors.length);
  const transform = new THREE.Object3D();
  for (let i=0;i<anchors.length;i++) {
    const [x,z,s,yaw] = anchors[i];
    transform.position.set(x,roadHeight(x,z)-.025*s,z);
    transform.scale.setScalar(s); transform.rotation.y=yaw; transform.updateMatrix();
    plants.setMatrixAt(i,transform.matrix);
  }
  plants.name=name; plants.castShadow=shadows; plants.receiveShadow=true;
  plants.computeBoundingSphere(); scene.add(plants);
}

function waymarkGeometry() {
  const mesh = new PaintedMesh();
  function timber(x,y,z,w,h,d,color,roll=0) {
    const corners = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]
      .map(([a,b,c]) => point(x + a*w*.5*Math.cos(roll) - b*h*.5*Math.sin(roll),
        y + a*w*.5*Math.sin(roll) + b*h*.5*Math.cos(roll), z + c*d*.5));
    for (const [a,b,c,e,light] of [[0,3,2,1,1],[4,5,6,7,.99],[0,4,7,3,.89],[1,2,6,5,.94],[0,1,5,4,.78],[3,7,6,2,1.07]]) {
      mesh.quad(corners[a],corners[b],corners[c],corners[e],tint(color,light));
    }
  }
  timber(0,.69,0,.123,1.45,.135,0x855432);
  timber(.013,.37,-.069,.011,.49,.006,0x966443);
  timber(-.022,.28,.069,.007,.34,.006,0x714d35);
  timber(0,1.045,0,.62,.59,.145,0x724a38);
  for (const side of [-1,1]) {
    timber(0,1.052,side*.076,.527,.468,.016,0xeacb99);
    for (const x of [-.285,.285]) timber(x,1.05,side*.081,.044,.545,.031,0x986647);
    for (const y of [.775,1.315]) timber(0,y,side*.081,.644,.048,.041,0x966144);
    // Four lacquered lozenges set into the cream face on each side.
    for (const [dx,dy] of [[0,.085],[-.085,0],[.085,0],[0,-.085]]) {
      timber(dx,1.055+dy,side*.09,.095,.095,.011,0xb7392c,Math.PI/4);
    }
    const faceZ=side*.076;
    const a=point(-.31,1.35,faceZ), b=point(.31,1.35,faceZ), c=point(0,1.55,faceZ);
    if(side>0)mesh.triangle(a,b,c,tint(0x794b36));else mesh.triangle(a,c,b,tint(0x794b36));
  }
  for (const side of [-1,1]) {
    const slope = -side*.53;
    timber(side*.191,1.452,0,.485,.058,.344,0x684838,slope);
    for (let i=0;i<4;i++) timber(side*.185,1.489,(i-1.5)*.094,.477,.056,.091,i%2?0x9a6d49:0x996645,slope);
    timber(side*.215,1.462,-.196,.509,.077,.039,0x976241,slope);
    timber(side*.215,1.462,.196,.509,.077,.039,0x976241,slope);
  }
  timber(0,1.616,0,.092,.067,.435,0x77533f);
  return mesh.geometry();
}

function dryGround(x,z) {
  return Math.abs(streamDistance(x,z)) > 2.5 && Math.hypot(x+4,z-39) > 4.8
    && Math.abs(x-roadCenter(z)) > roadHalfWidth(z)+.75;
}

function clearOfBridgeView(x,z,clearance) {
  if(z<5 || z>29)return true;
  const t=(z+5.8)/32.1;
  return Math.abs(x+2.25) > t*2.9+clearance;
}

// Along the village boundary the same painted pines frame the look down the
// street. Their roots follow the village hills rather than the Road terrain.
const villageCopses=[[15.9,5.1,4],[-18,8.3,4],[17,-12,4],[-18,-12,4],
    [-13,31,5],[14.7,29.9,5],[4.0,32,4],[-3,-23,5],[12.6,-22.5,4],[-15,-26,4]];
export function hillsidePines(scene,heightAt,copses=villageCopses) {
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.97});
  const bark=pineBarkMaterial(),random=randomSource(898);
  const stands=[[],[]];

  for(const [cx,cz,n] of copses)for(let i=0;i<n;i++){
    const x=cx+(random()-.5)*4.3,z=cz+(random()-.5)*5;
    stands[i%2].push([x,z,.50+.42*random(),random()*TAU]);
  }
  return makePineLOD(scene,stands.map((anchors,i)=>({
    anchors,variants:pineModels(197+i*94,false,i,bark,material),
  })),heightAt);
}

export function buildRoadFlora(scene) {
  const material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.97});
  const bark = typeof document === 'undefined' ? material : pineBarkMaterial();
  function nearArena(x,z) {
    return Math.hypot(Math.max(0,Math.abs(x)-roadArena.walkX), Math.max(0,Math.abs(z)-roadArena.walkZ)) <= 13;
  }
  const signs = [[5.32,3.8,1,.24],[-3.39,9.32,.91,-.10]];
  instancePlants(scene,'Roofed roadside waymarks',waymarkGeometry(),material,signs,true);

  // Place the near stands by hand. Leave an opening across the stream towards the keep.
  const trees = [
    [8.0,15.6,.43], [9.9,13.2,.27], [7.6,19.1,.56],
    [-6.8,12.8,.44], [-10.4,16.1,.82], [-12.8,17.6,.40],
    [2.5,16.9,.63], [1.4,18.6,.44], [-7.8,26.6,.39],
    [-11.7,30.8,.59], [3.1,31.0,.73], [6.0,34.7,.47],
    [12.6,3.2,.88], [16.5,6.1,.99], [-13.2,5.0,.93],
    [7.9,-6.5,1.0], [12.2,-10.8,.64], [-7.3,-10.1,1.06],
    [-10.4,-8.8,.63], [2.1,-18.7,.85], [-6.8,-19.7,1.16], [9.9,-23.3,.88],
  ];
  const random = randomSource(718);
  const distantTrees=[];
  for (let i=0;i<99;i++) {
    const a=random()*TAU,r=25+random()*35;
    const x=Math.cos(a)*r, z=Math.sin(a)*r;
    if (z>19 && Math.abs(x+3.7)<5.9) continue;
    distantTrees.push([x,z,.24+random()*.53]);
  }
  const anchorsByShape=[[],[],[]];
  for (const [x,z,s] of [...trees,...distantTrees]) {
    if (dryGround(x,z) && clearOfBridgeView(x,z,s*2)) {
      anchorsByShape[Math.floor(random()*3)].push([x,z,s,random()*TAU]);
    }
  }
  const stands=anchorsByShape.map((anchors,i)=>({
    anchors, variants:pineModels(9173+i*89,false,i,bark,material),
  }));
  stands.push({anchors:[[5.77,2.53,1.12,-.07]],variants:pineModels(344,true,0,bark,material)});
  const shrubs=[[],[],[]];
  for (let i=0;i<220;i++) {
    const a=random()*TAU,r=6.4+random()*52;
    const x=Math.cos(a)*r, z=Math.sin(a)*r;
    if (dryGround(x,z) && clearOfBridgeView(x,z,.95))shrubs[i%3].push([x,z,.25+random()*.75,random()*TAU]);
  }
  // Anchor a few thickets beside the stones, below the two sign faces.
  shrubs[0].push([4.84,2.96,.65,1.45],[-4.57,2.88,.62,2.0],[5.94,-2.36,.82,.24]);
  shrubs[1].push([5.25,3.12,.44,2.20],[-4.94,3.46,.47,.45],[-6.14,-4.40,.83,2.96]);
  shrubs[2].push([6.72,.68,1.02,2.18],[-5.37,7.56,.79,1.86],[5.44,-7.01,.65,.74]);
  for (let i=0;i<shrubs.length;i++) {
    const seed=320+i*89, near=shrubs[i].filter(([x,z])=>nearArena(x,z));
    const far=shrubs[i].filter(([x,z])=>!nearArena(x,z));
    if (near.length) {
      const leaves=shrubSprays(seed,i);
      instancePlants(scene,'Broadleaf wayside shrubs',leaves.geometry,leaves.material,near,true);
    }
    instancePlants(scene,'Distant evergreen scrub',shrubGeometry(seed,i),material,far,false);
  }
  return makePineLOD(scene, stands);
}

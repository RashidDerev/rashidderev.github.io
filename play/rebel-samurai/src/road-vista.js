import * as THREE from '../vendor/three.module.min.js';
import { cloudTexture } from './cloud-texture.js';
import { randomSource } from './art.js';

const P = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = THREE.MathUtils.lerp;
const turn = 2 * Math.PI;
const unitBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed().getAttribute('position');
const upright = P(0, 1, 0);

// Each landmark has a single opaque draw, including the small trim and roof tiles.
class PaintedMesh {
  constructor() {
    this.positions = [];
    this.colors = [];
    this.paint = new THREE.Color();
  }
  triangle(a, b, c, color) {
    this.paint.set(color);
    for (const p of [a, b, c]) {
      this.positions.push(p.x, p.y, p.z);
      this.colors.push(this.paint.r, this.paint.g, this.paint.b);
    }
  }
  quad(a, b, c, d, color) {
    this.triangle(a, b, c, color); this.triangle(a, c, d, color);
  }
  box(x, y, z, w, h, d, color, rotation) {
    const vertices = [];
    for (let i = 0; i < unitBox.count; i++) {
      const p = P(unitBox.getX(i) * w, unitBox.getY(i) * h, unitBox.getZ(i) * d);
      if (rotation) p.applyQuaternion(rotation);
      p.x += x; p.y += y; p.z += z;
      vertices.push(p);
    }
    for (let i = 0; i < vertices.length; i += 3) this.triangle(vertices[i], vertices[i+1], vertices[i+2], color);
  }
  beam(a, b, w, d, color) {
    const axis = b.clone().sub(a), length = axis.length();
    const q = new THREE.Quaternion().setFromUnitVectors(upright, axis.normalize());
    const mid = a.clone().lerp(b, .5);
    this.box(mid.x, mid.y, mid.z, w, length, d, color, q);
  }
  finish(scene, name, lit = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.computeVertexNormals();
    const material = lit ? new THREE.MeshLambertMaterial({vertexColors:true, side:THREE.DoubleSide})
      : new THREE.MeshBasicMaterial({vertexColors:true, side:THREE.DoubleSide, fog:false});
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name; scene.add(mesh);
    return mesh;
  }
}

function archedBridge(scene) {
  const mesh = new PaintedMesh();
  const half = 3.3, edge = .94, segments = 36;
  const arch = x => 1.05 * (1 - (x/half)**2);
  const woods = [0xc68059, 0xc2805c, 0xcf8e67, 0xc58763, 0xb97656];
  for (let i = 0; i < segments; i++) {
    const x = lerp(-half, half, i/segments), next = x + 2*half/segments;
    const y = arch(x), nextY = arch(next);
    mesh.quad(P(x,y,-edge), P(x,y,edge), P(next,nextY,edge), P(next,nextY,-edge), woods[i%woods.length]);
    for (const side of [-1,1]) {
      const z=side*edge;
      mesh.quad(P(x,y-.26,z),P(next,nextY-.26,z),P(next,nextY,z),P(x,y,z),0x98483c);
      mesh.quad(P(x,y-.06,z*1.01),P(next,nextY-.06,z*1.01),P(next,nextY,z*1.01),P(x,y,z*1.01),0xdb7550);
      for (const [lift, w, color] of [[.26,.085,0xb2483b],[.68,.12,0xd04c36]]) {
        mesh.beam(P(x,y+lift,z),P(next,nextY+lift,z),w,w,color);
      }
    }
  }
  for (let i = 0; i <= 8; i++) {
    const x = lerp(-half, half, i/8), h = arch(x);
    const terminal = i === 0 || i === 8;
    for (const side of [-1,1]) {
      const z = edge*side, width = terminal ? .16 : .105;
      mesh.box(x,h+.32,z,width,.86,width,0xba5440);
      mesh.box(x,h+.755,z,width*1.24,.07,width*1.24,0xed9a66);
      if (terminal) mesh.box(x,h+.815,z,.12,.055,.12,0x3f5367);
    }
  }
  for (const side of [-1,1]) {
    mesh.box(side*(half-.13),-.25,0,.43,.52,2.04,0x84878c);
    mesh.box(side*(half-.13),-.58,0,.60,.22,2.16,0x777c87);
  }
  const bridge = mesh.finish(scene, 'Vermilion bridge over the valley stream');
  bridge.position.set(-2.25,1.22,26.3);
  bridge.scale.setScalar(.78);
  bridge.rotation.y = Math.atan2(-.6,-.8);
  bridge.rotation.z = Math.atan2(.10,2*half*bridge.scale.x);
}

function rectangle(w, d, y) {
  return [P(-w,y,-d), P(-w,y,d), P(w,y,d), P(w,y,-d)];
}

function castle(scene) {
  const mesh = new PaintedMesh(), random = randomSource(78931);
  const stone = [0x7a808f,0x8a8892,0x99939b,0x808797,0x93949d,0x8c8d95];
  const bottom = rectangle(2.7,2.14,-.26), cap = rectangle(2.34,1.84,1.17);
  for (let i=0;i<4;i++) {
    const j=(i+1)%4;
    mesh.quad(bottom[i],bottom[j],cap[j],cap[i],0x717580);
    const face=(u,t)=> {
      const p=bottom[i].clone().lerp(bottom[j],u).lerp(cap[i].clone().lerp(cap[j],u),t);
      p.x*=1.008; p.z*=1.008;
      return p;
    };
    for (let row=0;row<5;row++) {
      const width=.105, start=row%2 ? -.045 : 0;
      for(let u=start;u<1;u+=width) {
        const lo=Math.max(0,u+.002), hi=Math.min(1,u+width-.002);
        if(hi<=lo)continue;
        const t0=row/5+.006, t1=(row+1)/5-.006;
        mesh.quad(face(lo,t0),face(hi,t0),face(hi,t1),face(lo,t1),stone[Math.floor(random()*stone.length)]);
      }
    }
  }
  mesh.box(0,1.17,0,4.72,.09,3.73,0x7d8090);
  function roof(w,d,y,h) {
    // Concave hipped eaves roll up towards four corners, then narrow into a long ridge.
    const base=rectangle(w/2,d/2,y);
    const ridge=rectangle(w*.24,.036,y+h);
    const point=(face,u,t)=>{
      const next=(face+1)%4;
      const p=base[face].clone().lerp(base[next],u).lerp(ridge[face].clone().lerp(ridge[next],u),t);
      p.y=y+h*Math.pow(t,1.48)+h*.40*Math.pow(Math.abs(2*u-1),5.8)*(1-t)**3;
      return p;
    };
    for (let f=0;f<4;f++) {
      const n = f%2 ? 16 : 12;
      for (let i=0;i<n;i++) {
        const u=i/n,v=(i+1)/n,a=point(f,u,0),b=point(f,v,0);
        mesh.quad(a.clone().addScaledVector(upright,-.07),b.clone().addScaledVector(upright,-.07),b,a,0x37465f);
        for (const [t,k] of [[0,.22],[.22,.52],[.52,.8],[.8,1]]) {
          const p=point(f,u,t),q=point(f,u,k);
          mesh.quad(p,point(f,v,t),point(f,v,k),q,(i%4===1)?0x526583:0x485c7b);
          if (i%2===0) mesh.beam(p,q,.025,.022,0x61738d);
        }
      }
    }
    mesh.box(0,y+h+.03,0,w*.51,.085,.115,0x465c77);
    for (const side of [-1,1]) {
      const end=side*w*.255;
      mesh.beam(P(end,y+h+.03,0),P(end+side*.09,y+h+.18,.003),.058,.074,0x465b72);
    }
  }
  for(const [w,d,y,h,rise] of [[3.85,3.07,1.18,1.04,.65],[2.89,2.32,2.60,.85,.56],[1.98,1.66,3.82,.73,.62]]) {
    mesh.box(0,y+h/2,0,w,h,d,0xf1e4d3);
    mesh.box(0,y+.055,0,w+.03,.095,d+.03,0xb8b6bd);
    mesh.box(0,y+h-.042,0,w+.042,.075,d+.042,0xa8a7b1);
    for(const s of [-1,1]) {
      for(let i=0;i<5;i++) {
        const x=(i-2)*w/5.8, pane=.14*w/3.85;
        mesh.box(x,y+h*.56,s*(d/2+.008),pane,h*.32,.022,0x424c60);
      }
      for(let i=0;i<3;i++)mesh.box(s*(w/2+.008),y+h*.56,(i-1)*d/4,.022,h*.32,.13,0x465063);
    }
    roof(w+.68,d+.64,y+h-.035,rise);
    if (w>2.4) {
      const gableW=w*.31, gy=y+h+.13, gz=-d*.48-.17, peak=gy+gableW*.32;
      mesh.triangle(P(-gableW/2,gy,gz),P(0,peak,gz),P(gableW/2,gy,gz),0xf0ddca);
      for(const sign of [-1,1])mesh.beam(P(0,peak+.027,gz),P(sign*gableW*.58,gy-.017,gz),.07,.12,0x42536d);
    }
  }
  const keep=mesh.finish(scene,'White roadside castle and tiled gables');
  keep.position.set(-4,3.25,39);keep.rotation.y=-.32;
}

function sky(scene) {
  const dome=new THREE.Mesh(new THREE.SphereGeometry(188,60,28),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,fog:false,
    uniforms:{
      zenith:{value:new THREE.Color(0x426bc1)}, horizon:{value:new THREE.Color(0x82afe1)},
      low:{value:new THREE.Color(0xa7c5e1)}
    },
    vertexShader:`varying vec3 direction;
      void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 direction;uniform vec3 horizon,zenith,low;
      void main(){
        vec3 d=normalize(direction);float rise=smoothstep(-.04,.23,d.y);
        vec3 col=mix(low,horizon,smoothstep(-.18,.045,d.y));
        col=mix(col,zenith,rise);
        col+=vec3(.023,.020,.009)*pow(max(0.,dot(d,normalize(vec3(-.58,.30,-.46)))),10.);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
  }));
  dome.name='Clear blue valley sky';dome.renderOrder=-3;scene.add(dome);
}

function mountains(scene) {
  const rings = [
    {r:134,n:145,base:8.5,relief:5.2,foot:0x91a8c8,crest:0x7396c0,phase:.34},
    {r:100,n:119,base:4.6,relief:3.8,foot:0x819ab3,crest:0x5e82aa,phase:1.91},
    {r:72,n:96,base:2.65,relief:2.9,foot:0x839c91,crest:0x62829d,phase:5.42},
  ];
  for(const [layer,ring] of rings.entries()){
    const random=randomSource(6823+layer),mesh=new PaintedMesh(),summits=[];
    const foot=new THREE.Color(ring.foot),crest=new THREE.Color(ring.crest);
    const shade=P(-.68,.48,.55).normalize();
    for(let i=0;i<ring.n;i++){
      const a=(i+(random()-.5)*.38)/ring.n*turn,phase=ring.phase;
      const peaks=.90*Math.sin(a*5+phase)+.53*Math.sin(a*13+phase*.7)+.24*Math.cos(a*27+phase)
        +.19*(random()-.5);
      const radius=ring.r+3*Math.sin(a*7+phase)+random();
      const crags=Math.cos(a*31+.6+layer)*.58+Math.sin(a*47+layer)*.27;
      const h=ring.base+ring.relief*peaks+crags;
      // The folds veer away from the crest as they descend. Neighbouring
      // triangles therefore describe valleys with visible lit and shaded sides.
      const ledge=(inset,angle,y)=>P(Math.sin(angle)*(radius-inset),y,Math.cos(angle)*(radius-inset));
      summits.push([ledge(0,a,h),ledge(5+random()*4,a+.014*(random()-.5),h-2.8-random()),
        ledge(11+4*random(),a+.025*(random()-.5),h-6-random()*2),ledge(17,a,-10.5)]);
    }
    for(let i=0;i<summits.length;i++){
      const segment=summits[i],next=summits[(i+1)%summits.length];
      for(let band=0;band<3;band++){
        for(const tri of [[segment[band],next[band],segment[band+1]],[next[band],next[band+1],segment[band+1]]]){
          const [a,b,c]=tri;
          const normal=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
          if(normal.y<0)normal.negate();
          const ink=foot.clone().lerp(crest,1-band*.32)
            .multiplyScalar(.86+.15*normal.dot(shade)+random()*.035);
          mesh.triangle(a,b,c,ink);
        }
      }
    }
    mesh.finish(scene,'Painted mountain range '+(layer+1),false);
  }
}

function paintedClouds(scene) {
  const cards=[], plane=new THREE.PlaneGeometry(1,1);
  const inks=[0,1,2].map(i=>new THREE.MeshBasicMaterial({
    map:cloudTexture(i),transparent:true,side:THREE.DoubleSide,depthWrite:false,fog:false
  }));
  // Angle, radius, elevation above horizon, width, height. The opening view
  // has two separated banks, leaving the castle's silhouette uncluttered.
  const places=[
    [.12,119,.131,25,6.5],[.44,127,.080,19,5.6],[-.24,121,.100,22,6.3],
    [1.14,113,.20,25,7],[1.77,125,.095,16,4.3],[2.35,104,.12,26,6.5],
    [2.94,126,.21,32,8.4],[3.45,124,.086,21,5.3],[4.02,116,.148,28,7.8],
    [4.74,112,.090,23,5.8],[5.24,126,.23,26,8.4],[5.62,118,.11,18,5.5]
  ];
  for(const [i,[a,r,h,w,d]] of places.entries()){
    const card=new THREE.Mesh(plane,inks[i%3]);
    card.position.set(Math.sin(a)*r,h*r+2,Math.cos(a)*r);
    card.rotation.y=a+Math.PI;card.scale.set(w,d,1);
    card.name='Hand-painted cloud bank';scene.add(card);
    cards.push({card,angle:a,radius:r});
  }
  return time=>{
    for(const {card,angle,radius} of cards){
      const a=angle+.045*Math.sin(time*.004);
      card.position.x=Math.sin(a)*radius;card.position.z=Math.cos(a)*radius;card.rotation.y=a+Math.PI;
    }
  };
}

export function buildRoadVista(scene) {
  sky(scene);
  mountains(scene);
  archedBridge(scene);
  castle(scene);
  const moveClouds=paintedClouds(scene);
  return {update(dt,time){moveClouds(time);}};
}

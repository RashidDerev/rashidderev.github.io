import * as THREE from '../vendor/three.module.min.js';
import { randomSource } from './art.js';

const tau = Math.PI * 2;
let material;

function pineMaterial() {
  if (material) return material;
  const atlas = typeof document === 'undefined' ? null :
    new THREE.TextureLoader().load(new URL('../assets/textures/road-pine-sprays.png', import.meta.url).href);
  if (atlas) {
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.anisotropy = 4;
  }
  material = new THREE.MeshLambertMaterial({
    map: atlas, color: 0xb9cabb, side: THREE.DoubleSide, alphaTest: .155, alphaToCoverage: true, vertexColors: true,
    emissive: 0x1c3027, emissiveIntensity: .20,
  });
  material.name = 'Japanese black pine | painted needle sprays';
  // The normals belong to the entire bough, so keep that lighting direction
  // on both faces of a card. The underside still carries a cooler, darker value.
  const normalChunk = '#include <normal_fragment_begin>';
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(normalChunk, normalChunk +
      '\nnormal *= faceDirection;\nif (!gl_FrontFacing) diffuseColor.rgb *= vec3(.84,.89,.91);');
  };
  return material;
}

export function createPineSprays(seed, detail = 'near') {
  const random = randomSource(seed);
  const positions = [], normals = [], colors = [], uvs = [], indices = [];
  const normal = new THREE.Vector3();
  const between = (lo, hi) => lo + (hi-lo)*random();
  const middle = detail === 'mid';
  const acrossShoot = middle ? [-1,1] : [-1,0,1];

  function spray(pad, angle, origin, reach, rise, breadth, bank, tier, keepAtMiddle) {
    const [x, y, z, rx, rz, h, spin] = pad;
    const cs = Math.cos(spin), sn = Math.sin(spin);
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const variant = Math.floor(random()*4), flip = random() < .5;
    const tileU = (variant%2)*.5, tileV = Math.floor(variant/2)*.5;
    const drift = between(-.15,.15), lift = between(.10,.33);
    const twist = between(-.40,.40);
    const lateralScale = Math.hypot(rx*dz, rz*dx);
    const light = between(.90,1.05);
    // Sample every fork before thinning. The remaining forks keep their angle,
    // origin and painted needles when the camera crosses the detail boundary.
    if (middle) {
      if (!keepAtMiddle) return;
      breadth *= 1.24;
    }
    const start = positions.length/3;
    // The centre rib sags before turning up at the new growth. A banked,
    // cambered cross section keeps adjoining forks from collapsing into one sheet.
    for (const t of [0,.42,1]) {
      const roll = bank*(.77+.23*t) + twist*t;
      for (const across of acrossShoot) {
        const forward = reach*t, s = across*breadth*.5;
        const lateral = s*Math.cos(roll) + drift*t*t;
        const px = (origin[0] + dx*forward - dz*lateral)*rx;
        const pz = (origin[2] + dz*forward + dx*lateral)*rz;
        const py = h*(origin[1] + rise*t + lift*(t*t-t) + .18*(1-across*across)*t)
          + s*lateralScale*Math.sin(roll);
        positions.push(x + cs*px-sn*pz, y + py, z + sn*px+cs*pz);
        // The normal describes the crown volume; neighbouring sheet edges
        // receive continuous skylight even when their actual surfaces cross.
        const nx = .55*(dx*t - dz*s), nz = .55*(dz*t + dx*s);
        normal.set(cs*nx-sn*nz, .91, sn*nx+cs*nz).normalize();
        normals.push(normal.x,normal.y,normal.z);
        const value = light*(.80+.15*t+.07*tier);
        colors.push(value*(.95+.04*tier),value,value*(1.02-.05*tier));
        const u = .50 + (flip?-1:1)*across*.474;
        uvs.push(tileU+u*.5, tileV+(.071 + t*.895)*.5);
      }
    }
    const columns=acrossShoot.length;
    for(let j=0;j<2;j++) for(let i=0;i<columns-1;i++){
      const p=start+j*columns+i;
      indices.push(p,p+1,p+columns,p+1,p+columns+1,p+columns);
    }
  }

  function addPad(x,y,z,width,depth,height,spin) {
    const pad = [x,y,z,width,depth,height,spin];
    const phase = random()*tau;
    // Lower whorls carry broad, mature forks, while the shorter new shoots
    // emerge from inside the bough at a steeper angle.
    for (let i=0;i<8;i++) {
      const a=phase+tau*(i+between(-.29,.29))/8;
      const origin=[between(-.10,.10),between(-.27,.09),between(-.10,.10)];
      const bank=(i%2?-1:1)*between(.60,1.19);
      spray(pad,a,origin,between(.82,1.18),between(-.26,.64),between(.98,1.28),bank,0,i%4!==2);
    }
    for (let i=0;i<6;i++) {
      const a=phase+tau*(i+between(-.33,.33))/6+.4;
      const offset=between(.12,.34);
      const origin=[Math.cos(a)*offset,between(-.04,.22),Math.sin(a)*offset];
      spray(pad,a+between(-.50,.50),origin,between(.43,.84),between(.53,1.23),
        between(.72,1.04),between(-1.02,1.02),1,i%2===0);
    }
    for (let i=0;i<3;i++) {
      const a=phase+tau*(i+between(-.24,.24))/3;
      const origin=[between(-.20,.20),between(.02,.18),between(-.2,.2)];
      spray(pad,a,origin,between(.22,.48),between(.92,1.58),between(.48,.77),between(-.55,.55),1,i===1);
    }
  }

  function finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry,pineMaterial());
    mesh.name='Layered black pine needles';
    mesh.castShadow=mesh.receiveShadow=true;
    return mesh;
  }

  return {addPad, finish};
}

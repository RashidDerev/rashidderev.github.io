import * as THREE from '../vendor/three.module.min.js';
import { BRIDGE } from './bridge-space.js';
import { CinematicFrame } from './cinematic.js';
import { LOOK,referenceComposition } from './look.js';

export function createGameRenderer(host, shadowType=THREE.VSMShadowMap) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = shadowType;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.appendChild(renderer.domElement);
  return renderer;
}

export async function createWorld(host, stageId) {
  const road = stageId === 'road' ? await import('./road.js') : null;
  const bridge = !stageId || stageId==='bridge';
  const hall = stageId==='throne-hall'||stageId==='shogun';
  const audience = stageId==='throne-hall';
  const garden=stageId==='sakura-garden';
  const fixedShadows=hall||stageId==='village'||garden||stageId==='castle-gates'||stageId==='palace-courtyard';
  const chapter = road||bridge ? null : hall ? await import('./imperial-hall.js') : await import('./chapter-outdoors.js');
  const buildScenery = road?.buildRoad ?? chapter?.buildChapterOutdoors ?? chapter?.buildImperialHall ?? (await import('./garden.js')).buildGarden;
  const light=(chapter?.chapterSun??chapter?.hallSun)?.[stageId];
  const arena = road?.roadArena ?? (bridge ? BRIDGE : {
    walkX:4.2,walkZ:6.2,halfWidth:4.65,halfLength:6.65,hasRails:false,surfaceHeight:()=>0,
    walkMinZ:audience?-10.75:undefined,
    constrain:stageId==='sakura-garden'?chapter.constrainGardenBank:undefined,
  });
  const cameraView = {
    ...LOOK.camera,
    limits:audience?[5.08,-12.96,7.7]:hall?[5.08,-11,7.7]:stageId==='palace-courtyard'?[6.6,-8.8,8.2]:
      stageId==='village'?[5.1,-14,20]:stageId==='castle-gates'?[9.8,-14,8.5]:null,
  };
  const renderer = createGameRenderer(host,fixedShadows ? THREE.PCFShadowMap : THREE.VSMShadowMap);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xaac7e7);
  scene.fog = road ? new THREE.Fog(0xafc9e8, 25, 125) : new THREE.Fog(0xa7b7d4, 14, 88);
  const camera = new THREE.PerspectiveCamera(cameraView.fov, window.innerWidth / window.innerHeight, .05, 240);

  scene.add(new THREE.HemisphereLight(light?.sky??(road?0xbcd7ff:0xd0d9ff),light?.ground??(road?0xc29b76:0xc49a90),light?.hemi??(road?1.26:1.40)));
  scene.add(new THREE.AmbientLight(road ? 0xffdfcd : 0xe8d8ed, light?.ambient??(road ? .20 : .27)));
  const sun = new THREE.DirectionalLight(light?.color??(road ? 0xffe3b8 : LOOK.sunlight.color), light?.intensity??(road ? 2.72 : LOOK.sunlight.intensity));
  const sunOffset = new THREE.Vector3(...(light?.offset??(road?[-6.4,8.6,5]:LOOK.sunlight.offset)));
  const fixedSunTarget=fixedShadows?new THREE.Vector3(0,0,audience?-1:hall?0:garden?2:5):null;
  if(fixedSunTarget)sun.target.position.copy(fixedSunTarget);
  sun.position.copy(sun.target.position).add(sunOffset);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 12, bottom: -12, near: .5, far: 38 });
  sun.shadow.normalBias = .010;
  sun.shadow.bias = -.00008;
  sun.shadow.radius = road ? 2.8 : 7;
  sun.shadow.blurSamples=road ? 10 : 14;
  if(fixedShadows){
    const width=hall?18:garden?21:28,height=hall?14:garden?20:24;
    Object.assign(sun.shadow.camera,{left:-width,right:width,top:height,bottom:-height,near:.5,far:75});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias=.018;sun.shadow.bias=-.00014;sun.shadow.radius=1.45;
  }
  scene.add(sun,sun.target);
  const rim = new THREE.DirectionalLight(0xc2d8ff, light?.rim??.48);
  rim.position.set(3, 4, -4);
  scene.add(rim);
  const fill=new THREE.DirectionalLight(0xffead7,light?.fill??.22);fill.position.set(-3,4,-5);scene.add(fill);

  const composition=referenceComposition(camera.aspect,bridge);
  composition.player=audience?new THREE.Vector3(0,0,-9.12):new THREE.Vector3(...LOOK.player);
  const scenery=await buildScenery(scene,composition,stageId,{renderer,camera,sun});
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 128;
  const ctx = shadowCanvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  gradient.addColorStop(0, audience?'rgba(35,24,36,.56)':'rgba(48,38,55,0.25)');
  gradient.addColorStop(.42, audience?'rgba(38,26,38,.27)':'rgba(48,38,55,0.14)');
  gradient.addColorStop(1, 'rgba(48,38,55,0)');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.45), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = audience?.013:.008;
  scene.add(shadow);
  const cinematic=new CinematicFrame(renderer,camera);
  if(garden||stageId==='shogun')cinematic.lightPass=(await import('./sun-shafts.js')).sunShaftPass(cinematic,sun,hall);
  function render(actors) {
    scenery.updateView?.(camera);
    cinematic.render(scene,actors);
  }
  return { scene, renderer, camera, cameraView, shadow, sun, sunOffset, fixedSunTarget, arena, composition, update:scenery.update, setCourtAppearance:scenery.setCourtAppearance, render };
}

// Soft contact directly under the planted soles, including in the penumbra
// of a column where the hall's lantern shadows overlap.
export function addHallFootShadows(scene,actors,material){
  const legs=actors.flatMap(actor=>actor.legs);
  const plane=new THREE.PlaneGeometry(.35,.48).rotateX(-Math.PI/2);
  const contacts=new THREE.InstancedMesh(plane,material,legs.length);
  contacts.name='Hall foot contact shadows';contacts.frustumCulled=false;contacts.renderOrder=2;
  contacts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(contacts);
  const transform=new THREE.Object3D(),ankle=new THREE.Vector3(),toe=new THREE.Vector3();
  return ()=>{
    for(const [i,leg] of legs.entries()){
      leg.ankle.getWorldPosition(ankle);leg.toes.getWorldPosition(toe);
      const lift=Math.max(0,Math.min(ankle.y-.079,toe.y-.033));
      const weight=1-THREE.MathUtils.smoothstep(lift,.014,.24);
      transform.rotation.y=Math.atan2(toe.x-ankle.x,toe.z-ankle.z);
      transform.position.lerpVectors(ankle,toe,.43);transform.position.y=.015;
      transform.scale.set(weight,1,weight);transform.updateMatrix();
      contacts.setMatrixAt(i,transform.matrix);
    }
    contacts.instanceMatrix.needsUpdate=true;
  };
}

export class BladeTrail {
  constructor(scene) {
    this.samples = [];
    this.max = 22;
    const geometry = new THREE.BufferGeometry();
    this.position = new Float32Array((this.max - 1) * 6 * 3);
    this.alpha = new Float32Array((this.max - 1) * 6);
    geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      vertexShader: 'attribute float aAlpha; varying float vAlpha; void main(){ vAlpha=aAlpha; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying float vAlpha; void main(){ gl_FragColor=vec4(0.66,0.70,0.74,vAlpha); }',
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    scene.add(this.mesh);
  }
  update(base, tip, speed, dt) {
    this.samples.forEach(s => s.age += dt);
    this.samples.unshift({ base: base.clone(), tip: tip.clone(), age: 0, strength: Math.min(.145, Math.max(0, speed - 2.5) * .014) });
    this.samples.length = Math.min(this.max, this.samples.length);
    let vertex = 0;
    for (let i = 0; i < this.samples.length - 1; i++) {
      const a = this.samples[i], b = this.samples[i + 1];
      for (const [point, sample, edge] of [[a.base,a,0],[a.tip,a,1],[b.tip,b,1],[a.base,a,0],[b.tip,b,1],[b.base,b,0]]) {
        point.toArray(this.position, vertex * 3);
        this.alpha[vertex++] = Math.max(0, 1 - sample.age / .13) * sample.strength * (edge ? 1 : .055);
      }
    }
    this.mesh.geometry.setDrawRange(0, vertex);
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.aAlpha.needsUpdate = true;
  }
  reset() { this.samples.length = 0; this.mesh.geometry.setDrawRange(0, 0); }
}

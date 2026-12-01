import * as THREE from './vendor/three.module.js';
import { MAX_LANES } from './game-state.js';

// Dust already exists in the air. A nearby light or a restored cross-beam
// reveals it, rather than spawning a burst of glitter at the light source.
export function createAtmosphere({ count = 480, pixelRatio = 1, cubePositions = [] } = {}) {
  let randomState = 91763;
  function random() {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState / 4294967296;
  }
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let x;
    let y;
    let z;
    const region = random();
    if (region < .22 && cubePositions.length) {
      const center = cubePositions[Math.floor(random() * cubePositions.length)];
      const angle = random() * Math.PI * 2;
      const radius = .65 + random() * 1.1;
      x = center.x + Math.cos(angle) * radius;
      y = .45 + random() * 2.5;
      z = center.z + Math.sin(angle) * radius;
    } else if (region < .48) {
      const alongX = random() > .5;
      const length = (random() - .5) * 9.8;
      const width = (random() - .5) * 1.4;
      x = alongX ? length : width;
      y = .65 + random() * 1.3;
      z = alongX ? width : length;
    } else {
      x = (random() - .5) * 15.2;
      y = .35 + Math.pow(random(), 1.35) * 4.0;
      z = (random() - .5) * 15.2;
    }
    positions.set([x, y, z], i * 3);
    seeds[i] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
  const uniforms = {
    uTime: { value: 0 },
    uDpr: { value: pixelRatio },
    uBeamStrength: { value: 0 },
    uHoverPosition: { value: new THREE.Vector3() },
    uHoverColor: { value: new THREE.Color('#f2dca6') },
    uHoverStrength: { value: 0 },
    uLaneStarts: { value: Array.from({ length: MAX_LANES }, () => new THREE.Vector3()) },
    uLaneEnds: { value: Array.from({ length: MAX_LANES }, () => new THREE.Vector3()) },
    uLaneColors: { value: Array.from({ length: MAX_LANES }, () => new THREE.Color()) },
    uLaneStrengths: { value: new Float32Array(MAX_LANES) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute float seed;
      uniform float uTime,uDpr,uBeamStrength,uHoverStrength;
      uniform vec3 uHoverPosition,uHoverColor;
      uniform vec3 uLaneStarts[${MAX_LANES}],uLaneEnds[${MAX_LANES}],uLaneColors[${MAX_LANES}];
      uniform float uLaneStrengths[${MAX_LANES}];
      varying vec3 vDustColor;
      varying float vDustAlpha;
      void main(){
        float phase=seed*73.31;
        vec3 p=position;
        p.x+=sin(uTime*(.075+seed*.045)+phase)*.12;
        p.y+=sin(uTime*(.095+seed*.055)+phase*1.7)*.11;
        p.z+=cos(uTime*(.065+seed*.04)+phase*.8)*.14;
        float heightDistance=(p.y-.96)/.40;
        vec2 crossDistance=p.xz/.57;
        float beamHeight=exp(-heightDistance*heightDistance);
        float beamX=exp(-crossDistance.y*crossDistance.y)*(1.-smoothstep(4.35,5.0,abs(p.x)));
        float beamZ=exp(-crossDistance.x*crossDistance.x)*(1.-smoothstep(4.35,5.0,abs(p.z+.15)));
        float legacyLight=max(beamX,beamZ)*beamHeight*uBeamStrength;
        float laneLight=0.;
        vec3 laneTint=vec3(.80,1.,.40);
        for(int i=0;i<${MAX_LANES};i++){
          if(uLaneStrengths[i]>.005){
            vec2 segment=uLaneEnds[i].xz-uLaneStarts[i].xz;
            float along=clamp(dot(p.xz-uLaneStarts[i].xz,segment)/max(.001,dot(segment,segment)),0.,1.);
            vec2 toLane=p.xz-(uLaneStarts[i].xz+segment*along);
            float laneHeightDistance=(p.y-.65)/.55;
            float revealed=exp(-dot(toLane,toLane)/.30-laneHeightDistance*laneHeightDistance)*uLaneStrengths[i];
            if(revealed>laneLight){laneLight=revealed;laneTint=uLaneColors[i];}
          }
        }
        float beamLight=max(legacyLight,laneLight);
        vec3 beamTint=laneLight>legacyLight?laneTint:vec3(.80,1.,.40);
        beamTint/=max(.4,max(beamTint.r,max(beamTint.g,beamTint.b)));
        vec3 toLight=p-uHoverPosition;
        float hoverLight=exp(-dot(toLight,toLight)/2.7)*uHoverStrength;
        float breathing=.55+.45*pow(.5+.5*sin(uTime*(.32+seed*.2)+phase),2.);
        float body=.05+seed*.075;
        vDustAlpha=(body+beamLight*.40+hoverLight*.32)*breathing;
        vec3 ambient=mix(vec3(.70,.80,1.),vec3(1.,.85,.55),smoothstep(.22,.88,seed));
        vec3 hoverTint=uHoverColor/max(.4,max(uHoverColor.r,max(uHoverColor.g,uHoverColor.b)));
        vDustColor=mix(ambient,mix(beamTint,vec3(1.),.16),beamLight*.75);
        vDustColor=mix(vDustColor,mix(hoverTint,vec3(1.),.22),hoverLight*.85);
        vDustColor*=.85+beamLight*.75+hoverLight*.65;
        vec4 viewPosition=modelViewMatrix*vec4(p,1.);
        float depthScale=clamp(30./max(2.,-viewPosition.z),.55,1.9);
        float size=(.9+seed*seed*1.5)*depthScale*(1.+hoverLight*.22+beamLight*.16);
        gl_PointSize=clamp(size,.8,3.8)*uDpr;
        gl_Position=projectionMatrix*viewPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vDustColor;
      varying float vDustAlpha;
      void main(){
        vec2 q=gl_PointCoord-.5;
        float radius2=dot(q,q);
        float softness=exp(-radius2*18.)*(1.-smoothstep(.14,.25,radius2));
        gl_FragColor=vec4(vDustColor,softness*vDustAlpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
  });
  const ambientDust = new THREE.Points(geometry, material);
  ambientDust.name = 'ambient-dust';
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += .3;
  // A separate, denser population lives inside the twelve possible light
  // volumes. It remains invisible until that particular lane is illuminated.
  const particlesPerLane = 88;
  const laneCount = MAX_LANES * particlesPerLane;
  const laneGeometry = new THREE.BufferGeometry();
  const laneSeeds = new Float32Array(laneCount * 4);
  const laneIds = new Float32Array(laneCount);
  for (let i = 0; i < laneCount; i++) {
    laneSeeds.set([random(), random(), random(), random()], i * 4);
    laneIds[i] = Math.floor(i / particlesPerLane);
  }
  laneGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(laneCount * 3), 3));
  laneGeometry.setAttribute('aSeed', new THREE.BufferAttribute(laneSeeds, 4));
  laneGeometry.setAttribute('aLane', new THREE.BufferAttribute(laneIds, 1));
  const laneMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute vec4 aSeed;attribute float aLane;
      uniform float uTime,uDpr;
      uniform vec3 uLaneStarts[${MAX_LANES}],uLaneEnds[${MAX_LANES}],uLaneColors[${MAX_LANES}];
      uniform float uLaneStrengths[${MAX_LANES}];
      varying vec3 vTint;varying float vAlpha,vStar;
      void main(){
        int lane=int(aLane+.5);
        vec3 start=uLaneStarts[lane],end=uLaneEnds[lane];
        vec3 segment=end-start;
        vec3 direction=segment/max(.001,length(segment));
        vec3 across=vec3(-direction.z,0.,direction.x);
        float along=fract(aSeed.x+uTime*(.010+aSeed.w*.013));
        float angle=aSeed.y*6.283185+sin(uTime*.16+aSeed.w*41.)*.23;
        float radius=sqrt(aSeed.z)*.46;
        vec3 p=mix(start,end,along)+across*(cos(angle)*radius);
        p.y+=.32+sin(angle)*radius*.78+sin(uTime*.24+aSeed.x*51.)*.045;
        float shimmer=.5+.5*sin(uTime*(.75+aSeed.y*.7)+aSeed.w*83.);
        float ends=smoothstep(0.,.05,along)*(1.-smoothstep(.88,1.,along));
        vAlpha=uLaneStrengths[lane]*ends*(1.-along*.48)*(.18+.25*shimmer*shimmer);
        vec3 tint=uLaneColors[lane]/max(.4,max(uLaneColors[lane].r,max(uLaneColors[lane].g,uLaneColors[lane].b)));
        vTint=mix(tint,vec3(1.),.26+shimmer*.12);
        vStar=step(.96,aSeed.w);
        vec4 viewPosition=modelViewMatrix*vec4(p,1.);
        float depth=clamp(28./max(2.,-viewPosition.z),.6,1.7);
        gl_PointSize=(1.1+aSeed.w*aSeed.w*2.5+vStar*1.2)*depth*uDpr;
        gl_Position=projectionMatrix*viewPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vTint;varying float vAlpha,vStar;
      void main(){
        vec2 q=gl_PointCoord-.5;
        float radius=dot(q,q);
        float soft=exp(-radius*20.)*(1.-smoothstep(.15,.25,radius));
        float star=exp(-abs(q.x)*70.-abs(q.y)*9.)+exp(-abs(q.y)*70.-abs(q.x)*9.);
        gl_FragColor=vec4(vTint,(soft+star*vStar*.25)*vAlpha);
      }
    `,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const laneDust = new THREE.Points(laneGeometry, laneMaterial);
  laneDust.name = 'illuminated-lane-dust';
  laneDust.frustumCulled = false;
  const object = new THREE.Group();
  object.name = 'atmospheric-dust';
  object.add(ambientDust, laneDust);
  let beamTarget = 0;
  return {
    object,
    setBeamStrength(value) { beamTarget = THREE.MathUtils.clamp(value, 0, 1); },
    setHoverLight(position, color, strength) {
      uniforms.uHoverPosition.value.copy(position);
      uniforms.uHoverColor.value.copy(color);
      uniforms.uHoverStrength.value = strength;
    },
    setPixelRatio(value) { uniforms.uDpr.value = value; },
    setLaneBeams(beams) {
      for (let i = 0; i < MAX_LANES; i++) {
        const beam = beams[i];
        uniforms.uLaneStrengths.value[i] = beam?.strength.value ?? 0;
        if (beam) {
          uniforms.uLaneStarts.value[i].copy(beam.start);
          uniforms.uLaneEnds.value[i].copy(beam.end);
          uniforms.uLaneColors.value[i].copy(beam.color);
        }
      }
    },
    update(time, delta) {
      uniforms.uTime.value = time;
      uniforms.uBeamStrength.value = THREE.MathUtils.lerp(uniforms.uBeamStrength.value, beamTarget, 1 - Math.exp(-delta * 4.5));
    },
  };
}

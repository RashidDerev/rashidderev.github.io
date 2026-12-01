import * as THREE from '../vendor/three.module.min.js';
import { LOOK } from './look.js';
import { cloudTexture } from './cloud-texture.js';

// The direction is shared with the key light and the specular light on the river.
function buildSky(scene) {
  const material=new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,
    uniforms:{
      uSun:{value:new THREE.Vector3(...LOOK.sunlight.offset).normalize()},
      uHorizon:{value:new THREE.Color(0x9aafd6)},uZenith:{value:new THREE.Color(0x415492)}
    },
    vertexShader:`varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);}`,
    fragmentShader:`varying vec3 ray;uniform vec3 uSun;uniform vec3 uHorizon;uniform vec3 uZenith;
      void main(){
        vec3 d=normalize(ray);
        float h=smoothstep(-.09,.23,d.y);
        vec3 sky=mix(uHorizon,uZenith,h);
        float angle2=max(0.,2.*(1.-dot(d,uSun)));
        sky=mix(sky,vec3(1.04,.75,.53),.43*exp(-angle2*24.));
        sky+=vec3(.95,.64,.35)*exp(-angle2*325.)+vec3(.42,.35,.23)*exp(-angle2*1550.);
        vec3 sun=vec3(3.4,2.65,1.75);
        sky=mix(sky,sun,1.-smoothstep(.00020,.00031,angle2));
        gl_FragColor=vec4(sky,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const sky=new THREE.Mesh(new THREE.SphereGeometry(175,64,32),material);
  sky.name='Spring sky and sun';sky.renderOrder=-100;sky.frustumCulled=false;scene.add(sky);

  // A small HDR panorama supplies sky and land colours to polished surfaces.
  // Three filters it once for the different material roughnesses.
  const width=128,height=64,light=material.uniforms.uSun.value;
  const pixels=new Uint16Array(width*height*4);
  const ground=new THREE.Color(0x9f8479),haze=new THREE.Color(0xd3dcf2),blue=new THREE.Color(0x7898ce);
  const direction=new THREE.Vector3(),sample=new THREE.Color(),half=THREE.DataUtils.toHalfFloat;
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const azimuth=((i+.5)/width-.5)*Math.PI*2,altitude=((j+.5)/height-.5)*Math.PI;
    direction.set(Math.cos(azimuth)*Math.cos(altitude),Math.sin(altitude),Math.sin(azimuth)*Math.cos(altitude));
    sample.copy(ground).lerp(haze,THREE.MathUtils.smoothstep(direction.y,-.24,.08));
    sample.lerp(blue,THREE.MathUtils.smoothstep(direction.y,.08,.78));
    const glow=4.8*Math.exp(-90*(1-direction.dot(light)));
    const k=(j*width+i)*4;
    pixels[k]=half(sample.r+glow);pixels[k+1]=half(sample.g+glow*.84);pixels[k+2]=half(sample.b+glow*.65);pixels[k+3]=half(1);
  }
  const reflection=new THREE.DataTexture(pixels,width,height,THREE.RGBAFormat,THREE.HalfFloatType);
  reflection.mapping=THREE.EquirectangularReflectionMapping;reflection.minFilter=reflection.magFilter=THREE.LinearFilter;
  reflection.needsUpdate=true;scene.environment=reflection;scene.environmentIntensity=.34;
}

function mountainRange(scene,layer) {
  const rings=[
    {radius:140,peak:-1.2,relief:3.5,phase:.55,color:0x8395b9},
    {radius:108,peak:-2.9,relief:3.2,phase:1.83,color:0x7587ac},
    {radius:76,peak:-4.6,relief:2.8,phase:-.73,color:0x687e9c}
  ];
  const {radius,peak,relief,phase,color}=rings[layer], count=128;
  const verts=[], depthColor=new THREE.Color(color), footColor=depthColor.clone().lerp(new THREE.Color(0x8998b2),.55);
  for(let i=0;i<=count;i++){
    const a=Math.PI*2*(i%count)/count;
    const ridge=2/Math.PI*Math.asin(Math.sin(a*16+phase));
    const crest=peak+relief*(ridge*.94+Math.sin(a*5+phase)*.39+Math.sin(a*24-phase*2)*.24);
    for(let j=0;j<4;j++){
      const radiusHere=radius-[25,16,6,0][j]+Math.sin(a*8.0+j*.65+phase)*3;
      const angle=a+[.024,-.022,.018,0][j]*Math.sin(a*5+phase);
      const y=[-17,crest*.31-4,crest*.72-1.4,crest][j];
      verts.push([Math.sin(angle)*radiusHere,y,Math.cos(angle)*radiusHere]);
    }
  }
  const position=[],colors=[];
  for(let i=0;i<count;i++)for(let j=0;j<3;j++){
    const a=i*4+j;
    for(const tri of [[a,a+1,a+5],[a,a+5,a+4]]){
      const wash=.975+.047*Math.sin(i*.74+layer*2+j*.65)+.025*Math.sin(i*.27-j);
      for(const k of tri){
        position.push(...verts[k]);const c=footColor.clone().lerp(depthColor,(k%4)/3).multiplyScalar(wash);
        colors.push(c.r,c.g,c.b);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(position,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,fog:false}));
  mesh.name='Hazed mountain ridge';scene.add(mesh);
}

export function buildBackdrop(scene,composition) {
  buildSky(scene);
  for(let i=0;i<3;i++)mountainRange(scene,i);
  const clouds=[0,1,2].map(i=>new THREE.SpriteMaterial({map:cloudTexture(i),fog:false,opacity:.90,depthWrite:false}));
  const place=(p,width,variant)=>{
    const cloud=new THREE.Sprite(clouds[variant]);cloud.position.copy(p);cloud.scale.set(width,width*.32,1);
    cloud.name='Painted cloud';cloud.renderOrder=-2;scene.add(cloud);
  };
  for(const [i,{position,scale}] of composition.clouds.entries())place(position,scale*6.8,i);
  for(const [i,[a,height,width]] of [[1.02,6.9,12],[1.91,10.2,11],[2.74,5.3,10],[3.24,12.5,14],[4.16,7.5,12],[4.82,13,14],[5.35,8.8,11]].entries()){
    place(new THREE.Vector3(Math.sin(a)*82,height,Math.cos(a)*82),width,i%3);
  }
}

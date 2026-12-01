import * as T from '../vendor/three.module.min.js';

// Each window lights a broad, soft-edged volume along the sun direction.
// In the sheared window frame the density is (1 - radiusSquared)^2.
// Its integral over the visible part of a ray has a closed form.
const palaceWindowLight=`
  float densityIntegral(float t){
    float t2=t*t;
    return t*(1.+t2*(-2./3.+t2*.2));
  }
  float windowLight(vec3 origin,vec3 ray,float reach,vec3 sunward){
    vec2 slope=sunward.yz/sunward.x;
    vec3 radii=vec3(16.,1.32,2.14);
    vec2 opening=origin.yz+(9.7-origin.x)*slope;
    vec3 start=vec3(origin.x-9.7,opening.x-3.64,opening.y)/radii;
    vec3 axis=vec3(ray.x,ray.yz-ray.x*slope)/radii;
    float speed2=dot(axis,axis);
    if(ray.x>.0001)reach=min(reach,(9.7-origin.x)/ray.x);
    float light=0.;
    for(int bay=-3;bay<=3;bay++){
      vec3 offset=start-vec3(0.,0.,4.*float(bay)/radii.z);
      float middle=-dot(offset,axis)/speed2;
      vec3 closest=offset+middle*axis;
      float height=1.-dot(closest,closest);
      if(height<=0.)continue;
      float halfSpan=sqrt(height/speed2);
      float lo=max(-halfSpan,-middle),hi=min(halfSpan,reach-middle);
      if(lo<hi){
        light+=height*height*halfSpan*(densityIntegral(hi/halfSpan)-densityIntegral(lo/halfSpan));
      }
    }
    return light;
  }`;

// The depth buffer stops both kinds of shafts at the first visible surface.
export function sunShaftPass(frame,sun,windows){
  const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
  const camera=frame.camera,finish=frame.finish;
  const direction=sun.position.clone().sub(sun.target.position).normalize();
  const material=new T.ShaderMaterial({
    defines:windows?{PALACE_WINDOWS:1}:{},
    depthTest:false,depthWrite:false,toneMapped:false,vertexShader:finish.vertexShader,
    uniforms:{
      sceneDepth:{value:frame.target.depthTexture},sunDepth:{value:null},shadowTransform:{value:sun.shadow.matrix},
      cameraWorld:{value:camera.matrixWorld},projectionSize:finish.uniforms.uProjection,
      sunward:{value:direction},nearClip:{value:camera.near},farClip:{value:camera.far}
    },
    fragmentShader:`varying vec2 vUv;
      uniform sampler2D sceneDepth,sunDepth;uniform mat4 cameraWorld,shadowTransform;
      uniform vec2 projectionSize;uniform vec3 sunward;uniform float nearClip,farClip;
      #include <packing>
      ${windows?palaceWindowLight:''}
      void main(){
        float depth=nearClip*farClip/(farClip-texture2D(sceneDepth,vUv).r*(farClip-nearClip));
        vec3 view=vec3((2.*vUv-1.)*projectionSize,-1.);
        vec3 origin=cameraWorld[3].xyz,ray=normalize(mat3(cameraWorld)*view);
        float reach=min(28.,depth*length(view));
        float phase=.38+1.25*pow(max(dot(ray,sunward),0.),3.);
        #ifdef PALACE_WINDOWS
        float sum=windowLight(origin,ray,reach,sunward);
        gl_FragColor=vec4(sum*.048*(.68+.70*phase),min(depth,64.),0.,1.);
        #else
        float stepSize=reach/32.;
        float jitter=fract(dot(mod(gl_FragCoord.xy,4.),vec2(.25,.5625)));
        vec3 p=origin+ray*stepSize*(.15+.70*jitter);
        vec3 shadow=(shadowTransform*vec4(p,1.)).xyz;
        vec3 delta=ray*stepSize,ds=(shadowTransform*vec4(delta,0.)).xyz;
        float sum=0.;
        for(int i=0;i<32;i++){
          float mask=(1.-smoothstep(3.8,6.3,p.y))*smoothstep(-.22,.6,p.y);
          mask*=1.-smoothstep(13.,23.,length(p.xz));
          if(mask>.001 && all(greaterThan(shadow,vec3(0.))) && all(lessThan(shadow,vec3(1.)))){
            float visibility=step(shadow.z-.00018,unpackRGBAToDepth(texture2D(sunDepth,shadow.xy)));
            sum+=stepSize*mask*visibility;
          }
          p+=delta;shadow+=ds;
        }
        gl_FragColor=vec4(sum*.0068*phase,min(depth,64.),0.,1.);
        #endif
      }`
  });
  finish.uniforms.sunVolume={value:target.texture};
  finish.uniforms.lightTexel={value:new T.Vector2()};
  finish.fragmentShader='uniform sampler2D sunVolume;uniform vec2 lightTexel;\n'+finish.fragmentShader.replace('color=filmic(color*uExposure);',`
    // Bilateral upsampling keeps the quarter-size volume off silhouette edges.
    vec2 grid=vUv/lightTexel-.5,cell=floor(grid),f=fract(grid);
    float glow=0.,weight=0.;
    for(int j=0;j<2;j++)for(int i=0;i<2;i++){
      vec2 corner=vec2(float(i),float(j));vec2 sampleUv=(cell+corner+.5)*lightTexel;
      vec2 value=texture2D(sunVolume,sampleUv).rg;
      vec2 w=mix(1.-f,f,corner);
      float k=w.x*w.y*exp(-abs(value.y-min(depth,64.))/max(.10,depth*.065));
      glow+=value.x*k;weight+=k;
    }
    color+=vec3(1.,.75,.43)*glow/max(.001,weight);
    color=filmic(color*uExposure);`);
  return ()=>{
    const w=Math.ceil(frame.size.x/4),h=Math.ceil(frame.size.y/4);
    if(target.width!==w||target.height!==h){
      target.setSize(w,h);finish.uniforms.lightTexel.value.set(1/w,1/h);
    }
    if(!windows)material.uniforms.sunDepth.value=sun.shadow.map.texture;
    frame.quad.material=material;frame.renderer.setRenderTarget(target);frame.renderer.render(frame.scene,frame.ortho);
  };
}


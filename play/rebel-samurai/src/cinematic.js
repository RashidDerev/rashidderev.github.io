import * as THREE from '../vendor/three.module.min.js';

const vertexShader=`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const depthFunctions=`
  uniform float uNear;uniform float uFar;
  float viewDepth(float d){return uNear*uFar/(uFar-d*(uFar-uNear));}
`;

// Scene-linear HDR, bilateral background blur, local contact shading, then a
// single colour transform. The focus interval always includes both fighters.
export class CinematicFrame {
  constructor(renderer,camera) {
    this.renderer=renderer;this.camera=camera;
    this.target=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:true});
    this.target.samples=4;this.target.depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
    this.blurA=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false});
    this.blurB=this.blurA.clone();
    this.scene=new THREE.Scene();this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2));this.quad.frustumCulled=false;this.scene.add(this.quad);
    this.ortho=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    this.blur=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,toneMapped:false,vertexShader,
      uniforms:{tColor:{value:null},tDepth:{value:this.target.depthTexture},uStep:{value:new THREE.Vector2()},uNear:{value:camera.near},uFar:{value:camera.far}},
      fragmentShader:`varying vec2 vUv;uniform sampler2D tColor;uniform sampler2D tDepth;uniform vec2 uStep;${depthFunctions}
        void main(){float center=viewDepth(texture2D(tDepth,vUv).x);vec3 sum=vec3(0.);float total=0.;
          for(int i=-4;i<=4;i++){float f=float(i);vec2 uv=clamp(vUv+uStep*f,vec2(.001),vec2(.999));
            float d=viewDepth(texture2D(tDepth,uv).x);float w=exp(-f*f*.105)*exp(-abs(d-center)/max(.45,center*.055));
            sum+=texture2D(tColor,uv).rgb*w;total+=w;}
          gl_FragColor=vec4(sum/max(total,.0001),1.);}`});
    this.finish=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,toneMapped:false,vertexShader,
      uniforms:{tColor:{value:this.target.texture},tBlur:{value:this.blurB.texture},tDepth:{value:this.target.depthTexture},uTexel:{value:new THREE.Vector2()},uNear:{value:camera.near},uFar:{value:camera.far},uFocus:{value:new THREE.Vector2(3,7)},uProjection:{value:new THREE.Vector2()},uExposure:{value:1.04}},
      fragmentShader:`varying vec2 vUv;uniform sampler2D tColor;uniform sampler2D tBlur;uniform sampler2D tDepth;
        uniform vec2 uTexel;uniform vec2 uFocus;uniform vec2 uProjection;uniform float uExposure;${depthFunctions}
        vec3 positionAt(vec2 uv,float d){return vec3((uv*2.-1.)*uProjection*d,-d);}
        float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
        vec3 filmic(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
        void main(){
          float depth=viewDepth(texture2D(tDepth,vUv).x);vec3 color=texture2D(tColor,vUv).rgb;
          vec3 n=texture2D(tColor,vUv+vec2(0.,uTexel.y)).rgb,s=texture2D(tColor,vUv-vec2(0.,uTexel.y)).rgb;
          vec3 e=texture2D(tColor,vUv+vec2(uTexel.x,0.)).rgb,w=texture2D(tColor,vUv-vec2(uTexel.x,0.)).rgb;
          float contrast=max(max(luma(n),luma(s)),max(luma(e),luma(w)))-min(min(luma(n),luma(s)),min(luma(e),luma(w)));
          color=mix(color,(color*4.+n+s+e+w)/8.,smoothstep(.10,.75,contrast)*.32);
          float blur=smoothstep(uFocus.y+3.0,uFocus.y+30.,depth)*.60;
          blur=max(blur,(1.-smoothstep(uFocus.x-1.2,uFocus.x-.15,depth))*.25);
          color=mix(color,texture2D(tBlur,vUv).rgb,blur);
          vec3 p=positionAt(vUv,depth),normal=normalize(cross(dFdx(p),dFdy(p)));
          if(normal.z<0.)normal=-normal;float ao=0.;
          if(depth<24.){
            float radius=min(32.,.17/(max(depth,.1)*uProjection.y*uTexel.y*2.));
            for(int i=0;i<12;i++){
              float f=float(i),angle=f*2.399963;vec2 offset=vec2(cos(angle),sin(angle))*sqrt((f+.8)/12.)*radius*uTexel;
              vec2 uv=clamp(vUv+offset,vec2(.001),vec2(.999));float d=viewDepth(texture2D(tDepth,uv).x);
              vec3 delta=positionAt(uv,d)-p;float distance=length(delta);
              ao+=max(0.,dot(normal,delta/max(distance,.001))-.16)*(1.-smoothstep(.015,.35,distance));
            }
          }
          color*=1.-clamp(ao/12.*.95,0.,.17);
          color=filmic(color*uExposure);
          color=mix(vec3(luma(color)),color,1.025);
          float shadow=1.-smoothstep(.09,.40,luma(color));
          color+=vec3(.014,.010,.025)*shadow;
          color*=vec3(1.012,1.0,.993);
          float vignette=smoothstep(.24,.85,length((vUv-.5)*vec2(.85,1.)));
          color*=1.-vignette*.055;
          gl_FragColor=vec4(color,1.);
          #include <colorspace_fragment>
        }`});
    this.size=new THREE.Vector2();this.direction=new THREE.Vector3();
  }
  resize() {
    this.renderer.getDrawingBufferSize(this.size);const w=this.size.x,h=this.size.y;
    if(this.target.width===w&&this.target.height===h)return;
    this.target.setSize(w,h);this.blurA.setSize(Math.ceil(w/2),Math.ceil(h/2));this.blurB.setSize(Math.ceil(w/2),Math.ceil(h/2));
    this.finish.uniforms.uTexel.value.set(1/w,1/h);
  }
  render(scene,actors=[]) {
    this.resize();const r=this.renderer,c=this.camera;this.finish.uniforms.uProjection.value.set(Math.tan(c.fov*Math.PI/360)*c.aspect,Math.tan(c.fov*Math.PI/360));
    c.getWorldDirection(this.direction);
    const depths=actors.map(a=>a.position.clone().add(new THREE.Vector3(0,a.isOut?.4:1.1,0)).sub(c.position).dot(this.direction)).filter(d=>d>.25);
    const near=depths.length?Math.min(...depths)-.85:3,far=depths.length?Math.max(...depths)+.85:7;
    this.finish.uniforms.uFocus.value.set(Math.max(.5,near),Math.max(near+2,far));
    r.setRenderTarget(this.target);r.clear();r.render(scene,c);
    this.quad.material=this.blur;this.blur.uniforms.tColor.value=this.target.texture;this.blur.uniforms.uStep.value.set(1.1/this.size.x,0);
    r.setRenderTarget(this.blurA);r.render(this.scene,this.ortho);
    this.blur.uniforms.tColor.value=this.blurA.texture;this.blur.uniforms.uStep.value.set(0,1.1/this.size.y);
    r.setRenderTarget(this.blurB);r.render(this.scene,this.ortho);
    this.lightPass?.();
    this.quad.material=this.finish;r.setRenderTarget(null);r.render(this.scene,this.ortho);
  }
}

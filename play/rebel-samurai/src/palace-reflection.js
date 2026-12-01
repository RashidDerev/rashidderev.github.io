import * as THREE from '../vendor/three.module.min.js';

// A half-resolution reflection is filtered in the surface shader so a polished
// slab still reads as stone. The clip plane removes everything below the waterline.
export function addPlanarReflection(mesh, {height=0, strength=.27, blur=.0025, resolution=448, ripple=0}={}) {
  const target = new THREE.WebGLRenderTarget(resolution,resolution,{type:THREE.HalfFloatType});
  const reflected = new THREE.PerspectiveCamera();
  const projection = new THREE.Matrix4();
  const bias = new THREE.Matrix4().set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1);
  const surface = new THREE.Plane(new THREE.Vector3(0,1,0),-height);
  const clippingPlane = new THREE.Plane(), clip = new THREE.Vector4(), corner = new THREE.Vector4();
  const direction = new THREE.Vector3(), eye = new THREE.Vector3();
  const clock={value:0};
  const material = mesh.material;
  const previousCompile = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    previousCompile(shader, renderer);
    shader.uniforms.uPalaceReflection = {value:target.texture};
    shader.uniforms.uPalaceReflectMatrix = {value:projection};
    shader.uniforms.uMirrorTime = clock;
    shader.vertexShader = 'uniform mat4 uPalaceReflectMatrix; varying vec4 vPalaceReflect;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n vPalaceReflect=uPalaceReflectMatrix*modelMatrix*vec4(transformed,1.);');
    shader.fragmentShader = 'uniform float uMirrorTime; uniform sampler2D uPalaceReflection; varying vec4 vPalaceReflect;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 reflUv=clamp(vPalaceReflect.xy/vPalaceReflect.w,vec2(.003),vec2(.997));
      ${ripple ? `reflUv+=${ripple.toFixed(5)}*vec2(sin(150.*reflUv.y+uMirrorTime*2.1)+.45*sin(57.*reflUv.x+111.*reflUv.y-uMirrorTime),.5*sin(51.*reflUv.x-136.*reflUv.y+1.25*uMirrorTime));` : ''}
      vec2 spread=vec2(${blur.toFixed(5)})*(1.0+.9*abs(reflUv.y-.5));
      vec3 hallReflection=texture2D(uPalaceReflection,reflUv).rgb*.32;
      hallReflection+=.17*(texture2D(uPalaceReflection,reflUv+spread).rgb+texture2D(uPalaceReflection,reflUv-spread).rgb);
      hallReflection+=.17*(texture2D(uPalaceReflection,reflUv+vec2(spread.x,-spread.y)).rgb+texture2D(uPalaceReflection,reflUv+vec2(-spread.x,spread.y)).rgb);
      float atGrazing=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),2.);
      outgoingLight=mix(outgoingLight,hallReflection,${strength.toFixed(4)}*(.58+.70*atGrazing));
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'palace-reflection-'+strength+'-'+blur+'-'+ripple;
  material.needsUpdate = true;
  let lastTime = -Infinity;
  return {
    updateView(camera,renderer,scene,time) {
      clock.value=time;
      if (!mesh.visible || camera.position.y <= height+.015) return;
      if (time > lastTime && time-lastTime < 1/25) return;
      lastTime = time;
      camera.updateMatrixWorld();
      eye.setFromMatrixPosition(camera.matrixWorld);
      reflected.position.set(eye.x,2*height-eye.y,eye.z);
      camera.getWorldDirection(direction);
      direction.y *= -1;
      reflected.up.set(0,1,0).transformDirection(camera.matrixWorld);
      reflected.up.y *= -1;
      reflected.lookAt(direction.add(reflected.position));
      reflected.updateMatrixWorld();
      reflected.near=camera.near; reflected.far=camera.far;
      reflected.projectionMatrix.copy(camera.projectionMatrix);
      projection.copy(bias).multiply(reflected.projectionMatrix).multiply(reflected.matrixWorldInverse);
      clippingPlane.copy(surface).applyMatrix4(reflected.matrixWorldInverse);
      clip.set(clippingPlane.normal.x,clippingPlane.normal.y,clippingPlane.normal.z,clippingPlane.constant);
      const p=reflected.projectionMatrix.elements;
      corner.set((Math.sign(clip.x)+p[8])/p[0],(Math.sign(clip.y)+p[9])/p[5],-1,(1+p[10])/p[14]);
      clip.multiplyScalar(2/clip.dot(corner));
      p[2]=clip.x; p[6]=clip.y; p[10]=clip.z+1-.002; p[14]=clip.w;
      reflected.projectionMatrixInverse.copy(reflected.projectionMatrix).invert();
      const oldTarget=renderer.getRenderTarget(), shadows=renderer.shadowMap.autoUpdate, xr=renderer.xr.enabled;
      mesh.visible=false; renderer.shadowMap.autoUpdate=false; renderer.xr.enabled=false;
      try {
        renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene,reflected);
      } finally {
        mesh.visible=true; renderer.xr.enabled=xr; renderer.shadowMap.autoUpdate=shadows;
        renderer.setRenderTarget(oldTarget);
      }
    },
    dispose(){ target.dispose(); }
  };
}

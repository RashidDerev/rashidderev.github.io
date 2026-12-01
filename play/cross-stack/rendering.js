import * as THREE from './vendor/three.module.js';

// The floor receives a real, camera-correct reflection of the geometry, blurred
// at two scales to match a satin surface rather than a perfect bathroom mirror.
export function createRenderPipeline(renderer, scene, camera, floor, settings) {
  const postScene = new THREE.Scene();
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  postScene.add(quad);
  const vertexShader = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
  // Reject invalid channels before any blur: one NaN/Inf in a floating-point
  // target can otherwise contaminate every larger level of the bloom pyramid.
  // The ordered comparison is false for NaN; the cap also bounds positive Inf.
  const finiteColor = `
    float finiteHDRChannel(float value){return value>=0.?min(value,64.):0.;}
    vec3 finiteHDR(vec3 value){return vec3(finiteHDRChannel(value.r),finiteHDRChannel(value.g),finiteHDRChannel(value.b));}
  `;
  const makePass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader: finiteColor + fragmentShader, depthTest: false, depthWrite: false });
  const blur = makePass({ tInput: { value: null }, uStep: { value: new THREE.Vector2() } }, `
    uniform sampler2D tInput; uniform vec2 uStep; varying vec2 vUv;
    void main(){
      vec3 c=finiteHDR(texture2D(tInput,vUv).rgb)*.227027;
      c+=(finiteHDR(texture2D(tInput,vUv+uStep*1.384615).rgb)+finiteHDR(texture2D(tInput,vUv-uStep*1.384615).rgb))*.316216;
      c+=(finiteHDR(texture2D(tInput,vUv+uStep*3.230769).rgb)+finiteHDR(texture2D(tInput,vUv-uStep*3.230769).rgb))*.070270;
      gl_FragColor=vec4(c,1.);
    }
  `);
  const bright = makePass({ tInput: { value: null } }, `
    uniform sampler2D tInput; varying vec2 vUv;
    void main(){
      vec3 c=finiteHDR(texture2D(tInput,vUv).rgb);
      float brightness=max(c.r,max(c.g,c.b));
      float knee=smoothstep(.82,1.45,brightness);
      gl_FragColor=vec4(c*knee*max(brightness-.82,0.)/max(brightness,.001),1.);
    }
  `);
  const composite = makePass({
    tScene: { value: null }, tSoftScene: { value: null },
    tBloom0: { value: null }, tBloom1: { value: null }, tBloom2: { value: null }, tBloom3: { value: null }, tBloom4: { value: null },
    uInverseViewProjection: { value: new THREE.Matrix4() },
    uFloorY: { value: floor.position.y },
    uFocusScale: { value: 1 },
  }, `
    uniform sampler2D tScene,tSoftScene,tBloom0,tBloom1,tBloom2,tBloom3,tBloom4;
    uniform mat4 uInverseViewProjection; uniform float uFloorY,uFocusScale; varying vec2 vUv;
    vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    vec3 srgb(vec3 x){return mix(x*12.92,1.055*pow(max(x,vec3(0.)),vec3(1./2.4))-.055,step(vec3(.0031308),x));}
    void main(){
      vec4 nearPoint=uInverseViewProjection*vec4(vUv*2.-1.,-1.,1.);
      vec4 farPoint=uInverseViewProjection*vec4(vUv*2.-1.,1.,1.);
      vec3 origin=nearPoint.xyz/nearPoint.w;
      vec3 ray=normalize(farPoint.xyz/farPoint.w-origin);
      float defocus=1.;
      // A perspective view can include the horizon. Only intersect downward
      // rays with the floor; rays above it are background, not a floor point.
      if(ray.y<-.0001){
        vec3 floorPoint=origin+ray*((uFloorY-origin.y)/ray.y);
        float focusRadius=length(floorPoint.xz*vec2(.96,1.));
        defocus=smoothstep(6.5*uFocusScale,11.7*uFocusScale,focusRadius);
      }
      // Keep the board and cube silhouettes untouched by the background blur.
      vec3 c=mix(finiteHDR(texture2D(tScene,vUv).rgb),finiteHDR(texture2D(tSoftScene,vUv).rgb),defocus*.88);
      vec3 bloom=finiteHDR(texture2D(tBloom0,vUv).rgb)*.22+finiteHDR(texture2D(tBloom1,vUv).rgb)*.19
        +finiteHDR(texture2D(tBloom2,vUv).rgb)*.15+finiteHDR(texture2D(tBloom3,vUv).rgb)*.085+finiteHDR(texture2D(tBloom4,vUv).rgb)*.045;
      c=aces(c+bloom*.74);
      float luminance=dot(c,vec3(.2126,.7152,.0722));
      c=max(vec3(0.),mix(vec3(luminance),c,1.055));
      c=pow(clamp(c,0.,1.),vec3(1.01));
      float vignette=smoothstep(.25,.73,length((vUv-.5)*vec2(1.,.85)));
      c*=1.-vignette*.25;
      c=srgb(c);
      float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
      gl_FragColor=vec4(c+grain*.004,1.);
    }
  `);

  const reflectionCamera = camera.clone();
  const reflectionMatrix = new THREE.Matrix4();
  const biasMatrix = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
  const floorUniforms = {
    uReflection: { value: null }, uSoftReflection: { value: null },
    uReflectionMatrix: { value: reflectionMatrix },
    uReflectionTexel: { value: new THREE.Vector2() },
  };
  floor.material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, floorUniforms);
    shader.vertexShader = 'uniform mat4 uReflectionMatrix; varying vec4 vFloorReflection; varying vec3 vFloorWorld;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 floorWorld=modelMatrix*vec4(transformed,1.);
      vFloorWorld=floorWorld.xyz;
      vFloorReflection=uReflectionMatrix*floorWorld;
    `);
    shader.fragmentShader = finiteColor + `uniform sampler2D uReflection,uSoftReflection; uniform vec2 uReflectionTexel;
      varying vec4 vFloorReflection; varying vec3 vFloorWorld;\n` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec2 reflectionUV=vFloorReflection.xy/vFloorReflection.w;
      vec2 microRipple=vec2(sin(vFloorWorld.z*3.1+vFloorWorld.x*1.3),cos(vFloorWorld.x*2.7-vFloorWorld.z*1.1))*uReflectionTexel*.38;
      reflectionUV+=microRipple;
      vec3 reflected=mix(finiteHDR(texture2D(uReflection,reflectionUV).rgb),finiteHDR(texture2D(uSoftReflection,reflectionUV).rgb),.70);
      // A very slight color separation comes from the coated surface.
      reflected.r=mix(reflected.r,finiteHDRChannel(texture2D(uReflection,reflectionUV+uReflectionTexel*.55).r),.13);
      reflected.b=mix(reflected.b,finiteHDRChannel(texture2D(uReflection,reflectionUV-uReflectionTexel*.55).b),.13);
      float grazing=clamp(1.-abs(normalize(cameraPosition-vFloorWorld).y),0.,1.);
      float reflectance=.20+.16*grazing*grazing*grazing;
      outgoingLight=mix(outgoingLight,reflected,reflectance);
      outgoingLight+=vec3(.0015,.002,.003)*exp(-length(vFloorWorld.xz)*.08);
      #include <opaque_fragment>
    `);
  };
  floor.material.customProgramCacheKey = () => 'satin-floor-planar-reflection-v12';
  floor.material.needsUpdate = true;

  let main;
  let highlights;
  let softScene;
  let reflection;
  let softReflection;
  let bloom = [];
  let lastReflectionAt = -Infinity;
  const targets = [];
  const target = (w, h, depth = false, samples = 0) => {
    const result = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: depth, samples });
    targets.push(result);
    return result;
  };
  const pair = (w, h) => ({ a: target(w, h), b: target(w, h), w, h });
  function resize(width, height) {
    for (const old of targets) old.dispose();
    targets.length = 0;
    const w = Math.max(2, Math.round(width * renderer.getPixelRatio()));
    const h = Math.max(2, Math.round(height * renderer.getPixelRatio()));
    main = target(w, h, true, Math.min(settings.samples, renderer.capabilities.maxSamples));
    highlights = target(Math.max(1, w >> 1), Math.max(1, h >> 1));
    softScene = pair(Math.max(1, w >> 1), Math.max(1, h >> 1));
    reflection = target(Math.max(2, Math.round(w * settings.reflectionScale)), Math.max(2, Math.round(h * settings.reflectionScale)), true);
    softReflection = [pair(reflection.width, reflection.height), pair(Math.max(1, reflection.width >> 1), Math.max(1, reflection.height >> 1))];
    bloom = Array.from({ length: 5 }, (_, i) => pair(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    composite.uniforms.tScene.value = main.texture;
    composite.uniforms.tSoftScene.value = softScene.b.texture;
    bloom.forEach((level, i) => { composite.uniforms[`tBloom${i}`].value = level.b.texture; });
    floorUniforms.uReflection.value = softReflection[0].b.texture;
    floorUniforms.uSoftReflection.value = softReflection[1].b.texture;
    floorUniforms.uReflectionTexel.value.set(1 / reflection.width, 1 / reflection.height);
    lastReflectionAt = -Infinity;
  }
  function pass(material, output) {
    quad.material = material;
    renderer.setRenderTarget(output);
    renderer.render(postScene, postCamera);
  }
  function soften(input, level, radius = 1) {
    blur.uniforms.tInput.value = input;
    blur.uniforms.uStep.value.set(radius / level.w, 0);
    pass(blur, level.a);
    blur.uniforms.tInput.value = level.a.texture;
    blur.uniforms.uStep.value.set(0, radius / level.h);
    pass(blur, level.b);
  }
  const reflectedTarget = new THREE.Vector3();
  const cameraDirection = new THREE.Vector3();
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -floor.position.y - .012);
  const reflectionClipping = [clipPlane];
  const reflectionBackground = new THREE.Color('#172130');
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  function render(now = performance.now(), moving = false, active = true) {
    camera.updateMatrixWorld();
    const reflectionFps = active ? settings.reflectionFps : Math.min(15, settings.reflectionFps);
    if (moving || now - lastReflectionAt >= 1000 / reflectionFps - .5) {
      reflectionCamera.copy(camera, false);
      reflectionCamera.position.y = floor.position.y * 2 - camera.position.y;
      reflectionCamera.up.set(0, -1, 0);
      camera.getWorldDirection(cameraDirection);
      reflectedTarget.copy(camera.position).add(cameraDirection);
      reflectedTarget.y = floor.position.y * 2 - reflectedTarget.y;
      reflectionCamera.lookAt(reflectedTarget);
      reflectionCamera.updateMatrixWorld();
      reflectionMatrix.copy(biasMatrix).multiply(reflectionCamera.projectionMatrix).multiply(reflectionCamera.matrixWorldInverse);
      const oldClipping = renderer.clippingPlanes;
      const oldBackground = scene.background;
      floor.visible = false;
      renderer.clippingPlanes = reflectionClipping;
      scene.background = reflectionBackground;
      renderer.setRenderTarget(reflection);
      renderer.render(scene, reflectionCamera);
      floor.visible = true;
      renderer.clippingPlanes = oldClipping;
      scene.background = oldBackground;
      soften(reflection.texture, softReflection[0], 2.0);
      soften(softReflection[0].b.texture, softReflection[1], 1.4);
      lastReflectionAt = now;
    }

    renderer.setRenderTarget(main);
    renderer.render(scene, camera);
    soften(main.texture, softScene, 1.8);
    bright.uniforms.tInput.value = main.texture;
    pass(bright, highlights);
    let input = highlights.texture;
    for (const level of bloom) {
      soften(input, level, 1);
      input = level.b.texture;
    }
    composite.uniforms.uInverseViewProjection.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    pass(composite, null);
  }
  return { resize, render, setQuality(value) { settings = value; }, setBoardScale(scale) { composite.uniforms.uFocusScale.value = scale; } };
}

import * as THREE from "../vendor/three.module.js";

// Painted alpha layers live at real, different distances behind the temple.
// Perspective supplies parallax; a little camera following makes the sky slower still.
export function createOlympusLandscape(scene, { finishY, skyFallback, reducedMotion = false, loadingManager }) {
  const loader = typeof document !== "undefined" ? new THREE.TextureLoader(loadingManager) : null;
  const layers = [];
  function layer({ name, file, width, x, y, z, opacity, follow, order, fallback, blur, haze }) {
    const material = new THREE.MeshBasicMaterial({ map: fallback ?? null, transparent: !fallback,
      opacity, fog: false, depthWrite: false, toneMapped: false, color: "#f8f5ee" });
    const atmosphere = {
      landscapeTexel: { value: new THREE.Vector2(1 / 1536, 1 / 1024) },
      landscapeBlur: { value: blur }, landscapeHaze: { value: haze },
      landscapeMist: { value: new THREE.Color("#e6e8e2") }
    };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, atmosphere);
      shader.fragmentShader = `
        uniform vec2 landscapeTexel;
        uniform float landscapeBlur, landscapeHaze;
        uniform vec3 landscapeMist;
        #ifdef USE_MAP
        vec4 softLandscape(sampler2D sourceMap, vec2 uv) {
          vec2 stepUV = landscapeTexel * landscapeBlur;
          vec4 sum = vec4(0.0);
          // Blur in premultiplied alpha so transparent mountain edges stay clean.
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            float weight = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
            vec4 sampleColour = texture2D(sourceMap, uv + vec2(float(x), float(y)) * stepUV);
            sum += vec4(sampleColour.rgb * sampleColour.a, sampleColour.a) * weight;
          }
          vec3 colour = sum.rgb / max(sum.a, 0.0001);
          float luminance = dot(colour, vec3(0.2126, 0.7152, 0.0722));
          colour = mix(vec3(luminance), colour, 0.85);
          colour = mix(colour, landscapeMist, landscapeHaze);
          return vec4(colour, sum.a / 16.0);
        }
        #endif
      ` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
        #ifdef USE_MAP
          diffuseColor *= softLandscape(map, vMapUv);
        #endif
      `);
    };
    material.customProgramCacheKey = () => "olympus-soft-atmosphere-v1";
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, width / 1.5), material);
    plane.name = name; plane.position.set(x, y, z); plane.renderOrder = order;
    plane.visible = Boolean(fallback); scene.add(plane);
    layers.push({ plane, x, y, follow });
    loader?.load(new URL("../assets/" + file, import.meta.url).href, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      atmosphere.landscapeTexel.value.set(1 / texture.image.width, 1 / texture.image.height);
      material.map = texture; material.transparent = !fallback;
      material.needsUpdate = true; plane.visible = true;
    }, undefined, () => { plane.visible = Boolean(fallback); });
    return plane;
  }
  const sky = layer({ name: "painted-olympus-clouds", file: "olympus-sky-v1.png",
    width: 230, x: 0, y: finishY + 55, z: -94, opacity: 1, follow: .58, order: -30,
    fallback: skyFallback, blur: 2.4, haze: .16 });
  layer({ name: "painted-olympus-peaks", file: "olympus-mountains-v1.png",
    width: 128, x: 0, y: finishY + 12.5, z: -57, opacity: .88, follow: .08, order: -20, blur: 4.5, haze: .34 });
  layer({ name: "painted-olympus-sanctuary", file: "olympus-foothills-v1.png",
    width: 48, x: -3, y: finishY + 18.7, z: -32, opacity: .84, follow: 0, order: -10, blur: 5.5, haze: .27 });
  let elapsed = 0;
  return {
    update(dt, camera) {
      if (!camera) return;
      elapsed += reducedMotion ? 0 : dt;
      const cameraRise = camera.position.y - (finishY + 10);
      for (const { plane, y, follow } of layers) plane.position.y = y + cameraRise * follow;
      sky.position.x = reducedMotion ? 0 : Math.sin(elapsed * .026) * 1.4;
    }
  };
}

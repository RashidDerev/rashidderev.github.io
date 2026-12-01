import * as THREE from "../vendor/three.module.js";

const FRESCO_FILES = ["roman-fresco-v1.png", ...Array.from({ length: 9 }, (_, i) => `roman-fresco-${String(i + 2).padStart(2, "0")}.jpg`)];
// Replace the former mythological nude group with a fully clothed emperor.
FRESCO_FILES[7] = "roman-fresco-08-emperor-v1.png";
const GENERATED_FRESCOES = new Set([0, 7]);
// Keep the opening painting; the ascent now uses ruler names and cup reliefs.
const ACTIVE_FRESCOES = [{ index: 0, y: 7.1, x: .55 }];
// Texture coordinates crop out photographic frames/floor, leaving the paintings.
// Source files remain unmodified; the fade below softens the cropped boundaries.
const CROPS = [
  [0, 0, 1, 1], [.02, .02, .96, .96], [0, 0, 1, 1], [.015, .03, .97, .94],
  [.06, .06, .88, .86], [0, 0, 1, 1], [.08, .08, .84, .84], [0, 0, 1, 1],
  [.02, .29, .62, .69], [.06, .11, .88, .67]
];

function frescoMaterial(texture, index, opacity, lossState) {
  const isPhoto = !GENERATED_FRESCOES.has(index);
  const material = new THREE.MeshStandardMaterial({ map: texture, color: "#c7b38f",
    transparent: true, opacity: THREE.MathUtils.clamp(opacity * (isPhoto ? 2.6 : 2.2), 0, .9),
    depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  material.onBeforeCompile = (shader) => {
    lossState.shader = shader;
    shader.uniforms.frescoLossMap = { value: lossState.texture };
    shader.uniforms.frescoPhoto = { value: isPhoto ? 1 : 0 };
    shader.uniforms.frescoSeed = { value: index * 3.71 + .83 };
    shader.vertexShader = "varying vec2 vFrescoUv;\n" + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\n vFrescoUv = uv;");
    shader.fragmentShader = `
      varying vec2 vFrescoUv;
      uniform float frescoPhoto;
      uniform float frescoSeed;
      uniform sampler2D frescoLossMap;
      float frescoHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float frescoNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(frescoHash(i), frescoHash(i + vec2(1.0, 0.0)), f.x),
          mix(frescoHash(i + vec2(0.0, 1.0)), frescoHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
    ` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
      if (frescoPhoto > 0.5) {
        // Preserve the actual figures and shading. The old 0.56–1.1 remapping
        // flattened the image into a nearly uniform patch under the scene light.
        vec3 frescoSample = texture2D(map, vMapUv).rgb;
        float inkTone = dot(frescoSample, vec3(0.2126, 0.7152, 0.0722));
        vec3 agedPigment = mix(vec3(inkTone), frescoSample, 0.3);
        agedPigment = clamp((agedPigment - 0.18) * 1.12 + 0.18, 0.0, 1.0);
        diffuseColor.rgb = diffuse * agedPigment;
      }`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <alphamap_fragment>", `#include <alphamap_fragment>
      float frescoEdge = smoothstep(0.0, 0.15, vFrescoUv.x) * smoothstep(0.0, 0.15, 1.0 - vFrescoUv.x)
        * smoothstep(0.0, 0.17, vFrescoUv.y) * smoothstep(0.0, 0.17, 1.0 - vFrescoUv.y);
      if (frescoPhoto > 0.5) {
        vec2 frescoP = vFrescoUv + frescoSeed;
        float edgeDistance = min(min(vFrescoUv.x, 1.0 - vFrescoUv.x), min(vFrescoUv.y, 1.0 - vFrescoUv.y));
        float patches = frescoNoise(frescoP * 11.0);
        float brokenEdge = smoothstep(0.015 + patches * 0.025, 0.115 + patches * 0.025, edgeDistance);
        float edgeBand = 1.0 - smoothstep(0.08, 0.17, edgeDistance);
        float edgeWear = mix(0.78, 1.0, frescoNoise(frescoP * 17.0));
        // The middle stays continuous and readable. Weathering only affects the
        // perimeter; the original paintings already contain cracks and abrasion.
        frescoEdge = brokenEdge * mix(1.0, edgeWear, edgeBand);
        // Art-directed missing plaster: only the edited alpha is used. The
        // visible paint still comes from the unmodified original photograph.
        float plasterAlpha = texture2D(frescoLossMap, vMapUv).a;
        frescoEdge *= plasterAlpha;
      }
      diffuseColor.a *= frescoEdge;`);
  };
  material.customProgramCacheKey = () => "roman-fresco-clothed-emperor-v5";
  return material;
}

export function addFrescoes(scene, { finishY, back, opacity = .2, texture = null, loadingManager }) {
  const geometry = new THREE.PlaneGeometry(1, 1);
  const loader = typeof document !== "undefined" ? new THREE.TextureLoader(loadingManager) : null;
  for (const { index, y, x } of ACTIVE_FRESCOES) {
    if (y >= finishY - 5) continue;
    const crop = CROPS[index];
    let fresco;
    function sizeToImage(image) {
      const aspect = (image?.naturalWidth || image?.width || 16) * crop[2]
        / ((image?.naturalHeight || image?.height || 9) * crop[3]);
      const width = Math.min(11.7, 8.8 * aspect);
      fresco.scale.set(width, width / aspect, 1);
    }
    const map = index === 0 && texture ? texture : loader?.load(new URL(`../assets/${FRESCO_FILES[index]}`, import.meta.url).href,
      (loaded) => sizeToImage(loaded.image), undefined, () => { if (fresco) fresco.visible = false; });
    if (!map) continue;
    map.colorSpace = THREE.SRGBColorSpace;
    map.offset.set(crop[0], crop[1]); map.repeat.set(crop[2], crop[3]);
    const lossState = { texture: map, shader: null };
    const material = frescoMaterial(map, index, opacity, lossState);
    if (!GENERATED_FRESCOES.has(index) && loader) {
      loader.load(new URL(`../assets/roman-fresco-${String(index + 1).padStart(2, "0")}-worn-v2.png`, import.meta.url).href, (lossMap) => {
        lossMap.colorSpace = THREE.NoColorSpace;
        lossState.texture = lossMap;
        if (lossState.shader) lossState.shader.uniforms.frescoLossMap.value = lossMap;
      }, undefined, () => { /* The original painting remains visible if an optional mask is unavailable. */ });
    }
    fresco = new THREE.Mesh(geometry, material);
    fresco.name = `roman-fresco-${index + 1}`;
    fresco.position.set(x, y, -back + .014);
    fresco.castShadow = false; fresco.receiveShadow = true;
    sizeToImage(map.image);
    scene.add(fresco);
  }
}

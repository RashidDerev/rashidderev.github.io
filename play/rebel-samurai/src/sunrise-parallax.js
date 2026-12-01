import * as THREE from '../vendor/three.module.min.js';

const { smoothstep } = THREE.MathUtils;

function band(value, from, to, feather) {
  return smoothstep(value, from - feather, from) * (1 - smoothstep(value, to, to + feather));
}

// Coordinates refer to the uncropped painting, with y measured from the top.
// Leave rigid regions across the roofs and lamps. Changes in depth fall in
// open sky, foliage and receding ground, where the image can stretch a little.
function paintingDepth(x, y) {
  const flare = smoothstep(y, .18, .46);
  const castle = band(x, .35 - .14 * flare, .515 + .10 * flare, .075) * band(y, .08, .66, .08);
  const pine = band(x, .60, .72, .055) * band(y, .40, .63, .06);
  const ground = smoothstep(y, .61 + .17 * smoothstep(x, .61, .80), 1);
  const overheadBranch = 1 - smoothstep(x + .78 * y, .22, .31);
  const leftCherry = (1 - smoothstep(x, .09 + .09 * smoothstep(y, .34, .59), .25)) * smoothstep(y, .24, .34);
  const nearLantern = band(x, .096, .177, .045) * band(y, .62, .90, .08);
  return Math.max(.025, .48 * castle, .44 * pine, ground, overheadBranch, .73 * leftCherry, .87 * nearLantern);
}

// A continuous textured surface keeps every twig and roof ornament attached
// to its original pixels. At the end of the move it matches the still exactly.
export function createSunriseParallax(image) {
  const canvas = document.createElement('canvas');
  canvas.className = 'finale-art';
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
  if (!context) return null;

  const renderer = new THREE.WebGLRenderer({ canvas, context });
  renderer.setSize(image.naturalWidth, image.naturalHeight, false);
  const geometry = new THREE.PlaneGeometry(2, 2, 96, 44);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    position.setZ(i, paintingDepth(uv.getX(i), 1 - uv.getY(i)));
  }
  const texture = new THREE.Texture(image);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const material = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { painting: { value: texture }, approach: { value: 1 } },
    vertexShader: `
      uniform float approach;
      varying vec2 paintingUv;
      void main() {
        paintingUv = uv;
        float depth = position.z;
        float scale = 1.0 / (1.0 - approach * (0.004 + 0.095 * depth));
        vec2 focus = vec2(-0.18, 0.04);
        vec2 projected = focus + (position.xy - focus) * scale;
        projected += vec2(0.027, -0.006) * approach * depth;
        gl_Position = vec4(projected, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D painting;
      varying vec2 paintingUv;
      void main() {
        gl_FragColor = texture2D(painting, paintingUv);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const camera = new THREE.Camera();
  canvas.addEventListener('webglcontextlost', () => canvas.remove(), { once: true });

  return {
    canvas,
    draw(approach) {
      material.uniforms.approach.value = approach;
      renderer.render(scene, camera);
    },
    dispose() {
      canvas.remove();
      geometry.dispose();
      material.dispose();
      texture.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    }
  };
}

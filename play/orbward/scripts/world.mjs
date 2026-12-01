import * as THREE from "../vendor/three.module.js";
import { buildStage } from "./stage.mjs";

// Physics stays in X–Y. Legacy positive depth points away from the player.
export function createView() {
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 180);
  const raycaster = new THREE.Raycaster();
  const playPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const vector = new THREE.Vector3();
  const pointer = new THREE.Vector2();
  let width = 1, height = 1, cameraY = 0, azimuth = 0, halfWidth = 7.3, groundFraction = .75;

  function follow(y = cameraY) {
    cameraY = y;
    const a = THREE.MathUtils.degToRad(azimuth);
    const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    // Fit both columns even when one side is closer to the perspective camera.
    const distance = halfWidth * (Math.cos(a) / (tangent * camera.aspect) + Math.abs(Math.sin(a)));
    const eyeY = y + (groundFraction - .5) * 2 * distance * tangent;
    camera.position.set(Math.sin(a) * distance, eyeY, Math.cos(a) * distance);
    camera.lookAt(0, eyeY, 0);
    camera.updateMatrixWorld();
  }

  return {
    camera,
    follow,
    resize(w, h, scale, groundLine) {
      width = w;
      height = h;
      camera.aspect = w / h;
      halfWidth = w / (2 * scale) * 1.17;
      groundFraction = groundLine / h;
      camera.updateProjectionMatrix();
      follow();
    },
    setAzimuth(degrees) {
      azimuth = THREE.MathUtils.clamp(degrees, -30, 30);
      follow();
    },
    project(x, y, depth = 0) {
      vector.set(x, y, -depth).project(camera);
      return [(vector.x + 1) * width / 2, (1 - vector.y) * height / 2];
    },
    unproject(x, y) {
      pointer.set(x / width * 2 - 1, 1 - y / height * 2);
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.ray.intersectPlane(playPlane, vector);
      return hit ? { x: hit.x, y: hit.y } : null;
    }
  };
}

function createFocusPass(renderer, camera) {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType,
    samples: Math.min(4, renderer.capabilities.maxSamples), stencilBuffer: false });
  target.texture.colorSpace = THREE.LinearSRGBColorSpace;
  target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const uniforms = {
    image: { value: target.texture }, depth: { value: target.depthTexture },
    inverseSize: { value: new THREE.Vector2(1, 1) }, near: { value: camera.near }, far: { value: camera.far },
    focus: { value: 25 }, pixelScale: { value: renderer.getPixelRatio() * 1.4 }
  };
  const material = new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false,
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `uniform sampler2D image;
      uniform sampler2D depth;
      uniform vec2 inverseSize;
      uniform float near, far, focus, pixelScale;
      varying vec2 vUv;
      float linearDepth(vec2 uv) {
        return near * far / (far - texture2D(depth, uv).x * (far - near));
      }
      void main() {
        float centerDepth = linearDepth(vUv);
        float coc = smoothstep(focus + 0.8, focus + 4.0, centerDepth);
        vec2 offset = inverseSize * coc * pixelScale;
        vec3 color = texture2D(image, vUv).rgb;
        float total = 1.0;
        for (int i = 0; i < 4; i++) {
          vec2 direction = i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(-1.0, 0.0)
            : i == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
          vec2 uv = clamp(vUv + direction * offset, vec2(0.0), vec2(1.0));
          // Do not smear the ball or a platform edge into the rear wall.
          float weight = 0.6 * (1.0 - smoothstep(0.3, 1.0, abs(linearDepth(uv) - centerDepth)));
          color += texture2D(image, uv).rgb * weight;
          total += weight;
        }
        color /= total;
        color *= 1.0 - 0.025 * smoothstep(0.25, 0.85, length(vUv - vec2(0.5, 0.55)));
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
  const screenCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const position = new THREE.Vector3();
  return {
    resize(width, height) {
      target.setSize(width, height);
      uniforms.inverseSize.value.set(1 / width, 1 / height);
    },
    render(world, focusPosition) {
      uniforms.focus.value = -position.copy(focusPosition).applyMatrix4(camera.matrixWorldInverse).z;
      renderer.setRenderTarget(target);
      renderer.render(world, camera);
      renderer.setRenderTarget(null);
      renderer.render(scene, screenCamera);
    }
  };
}

export function createWorld(options) {
  const renderer = new THREE.WebGLRenderer({ canvas: options.canvas, antialias: true, alpha: false,
    preserveDrawingBuffer: Boolean(options.preserveDrawingBuffer), powerPreference: "high-performance" });
  renderer.setPixelRatio(options.pixelRatio ?? Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  const hdrAvailable = renderer.extensions.has("EXT_color_buffer_float");
  renderer.shadowMap.type = hdrAvailable ? THREE.VSMShadowMap : THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  const view = createView();
  const loadingManager = new THREE.LoadingManager();
  const ready = new Promise((resolve) => { loadingManager.onLoad = resolve; });
  const stage = buildStage({ ...options, loadingManager,
    reducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false });
  const focusPass = hdrAvailable ? createFocusPass(renderer, view.camera) : null;
  const drawingSize = new THREE.Vector2();
  let cameraY = 0;
  return {
    ready,
    captureInfo: { renderer: "Three.js WebGLRenderer", shadowMap: hdrAvailable ? "VSM" : "PCF",
      hdrFocusPass: Boolean(focusPass), toneMapping: "ACESFilmic", colorSpace: "sRGB" },
    project: view.project,
    unproject: view.unproject,
    setAzimuth: view.setAzimuth,
    resetEffects: stage.resetEffects,
    follow(y) { cameraY = y; view.follow(y); },
    resize(width, height, scale, groundLine) {
      renderer.setSize(width, height, false);
      view.resize(width, height, scale, groundLine);
      renderer.getDrawingBufferSize(drawingSize);
      focusPass?.resize(drawingSize.x, drawingSize.y);
    },
    render(state) {
      stage.update(state, cameraY, view.camera);
      if (focusPass) focusPass.render(stage.scene, stage.ball.position);
      else renderer.render(stage.scene, view.camera);
    }
  };
}

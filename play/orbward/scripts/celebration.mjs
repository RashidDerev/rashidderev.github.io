import * as THREE from "../vendor/three.module.js";

// Gold leaf, small glints and out-of-focus foreground motes fall through the
// whole camera frustum. They share the actual 3D camera, rather than a burst point.
export function createGoldRain(scene, finish, texture, reducedMotion) {
  const count = 480, positions = new Float32Array(count * 3);
  const tint = new Float32Array(count * 3), specks = new Float32Array(count * 4);
  const particles = [];
  const palette = ["#c08a2c", "#e1ac3d", "#f3cc6b", "#c49b4f", "#f7dfa1"].map(c => new THREE.Color(c));
  for (let i = 0; i < count; i++) {
    const kind = Math.random(), near = Math.random();
    particles.push({ x: Math.random() * 2.1 - 1.05, phase: Math.random() * 2.65,
      speed: .22 + Math.random() * .32, depth: .23 + (1 - near) * .84,
      sway: .025 + Math.random() * .06, seed: Math.random() * Math.PI * 2 });
    palette[i % palette.length].toArray(tint, i * 3);
    specks[i * 4] = kind > .83 ? 14 + near * 19 : kind > .65 ? 8 + near * 8 : 4 + near * 6;
    specks[i * 4 + 1] = kind;
    specks[i * 4 + 2] = particles[i].seed;
    specks[i * 4 + 3] = kind > .83 ? .32 + near * .23 : .7 + near * .27;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("aTint", new THREE.BufferAttribute(tint, 3));
  geometry.setAttribute("aSpeck", new THREE.BufferAttribute(specks, 4));
  geometry.setDrawRange(0, reducedMotion ? 65 : count);
  const uniforms = { uTime: { value: 0 }, uOpacity: { value: 0 },
    uPixelRatio: { value: typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 2) } };
  const material = new THREE.ShaderMaterial({ uniforms, transparent: true, depthTest: false,
    depthWrite: false, blending: THREE.NormalBlending, toneMapped: false,
    vertexShader: `
      attribute vec3 aTint;
      attribute vec4 aSpeck;
      uniform float uPixelRatio;
      varying vec3 vTint;
      varying vec3 vSpeck;
      void main() {
        vTint = aTint;
        vSpeck = aSpeck.yzw;
        gl_PointSize = aSpeck.x * uPixelRatio;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime, uOpacity;
      varying vec3 vTint;
      varying vec3 vSpeck;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float kind = vSpeck.x, seed = vSpeck.y;
        float angle = seed + uTime * (0.7 + fract(seed) * 0.7);
        float c = cos(angle), s = sin(angle);
        p = mat2(c, -s, s, c) * p;
        float shine = pow(0.5 + 0.5 * sin(uTime * 2.9 + seed * 3.0), 3.0);
        float alpha;
        vec3 colour;
        if (kind < 0.65) {
          float tilt = 0.19 + 0.76 * abs(sin(angle * 0.83));
          float edge = max(abs(p.x) / tilt, abs(p.y) / 0.73);
          alpha = 1.0 - smoothstep(0.7, 0.97, edge);
          colour = mix(vTint * 0.65, vec3(1.0, 0.84, 0.43), shine);
          colour += pow(max(0.0, 1.0 - abs(p.x + 0.2)), 13.0) * shine * 0.32;
        } else if (kind < 0.83) {
          float cross = exp(-abs(p.x) * 24.0 - abs(p.y) * 3.7)
            + exp(-abs(p.y) * 24.0 - abs(p.x) * 3.7);
          alpha = min(1.0, cross) * (0.35 + 0.65 * shine);
          colour = mix(vTint, vec3(1.0, 0.95, 0.72), 0.65);
        } else {
          float r = length(p);
          alpha = exp(-r * r * 3.1) * (1.0 - smoothstep(0.65, 1.0, r));
          colour = mix(vTint, vec3(1.0, 0.82, 0.38), 0.3 + shine * 0.4);
        }
        alpha *= vSpeck.z * uOpacity;
        if (alpha < 0.006) discard;
        gl_FragColor = vec4(colour, alpha);
        #include <colorspace_fragment>
      }`
  });
  const rain = new THREE.Points(geometry, material);
  rain.name = "victory-golden-rain"; rain.frustumCulled = false;
  rain.renderOrder = 20; rain.visible = false; scene.add(rain);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, color: "#ffe8a8", transparent: true,
    depthWrite: false, opacity: .32, blending: THREE.AdditiveBlending, toneMapped: false }));
  glow.position.set(finish.x, finish.y + 1.1, -.6); glow.scale.set(5.3, 5.3, 1); scene.add(glow);
  const lamp = new THREE.PointLight("#ffe2a3", 0, 8, 2);
  lamp.position.set(finish.x, finish.y + 1, 1.4); scene.add(lamp);
  const position = new THREE.Vector3();
  let elapsed = 0;
  return {
    rain, glow,
    reset() { elapsed = 0; rain.visible = false; uniforms.uOpacity.value = 0; glow.material.opacity = .32; lamp.intensity = 0; },
    update(won, dt, camera) {
      if (!won || !camera) {
        elapsed = 0; rain.visible = false; uniforms.uOpacity.value = 0;
        glow.material.opacity = .32; lamp.intensity = .7; return;
      }
      elapsed += dt;
      rain.visible = true;
      const t = reducedMotion ? 0 : elapsed;
      uniforms.uTime.value = t;
      uniforms.uOpacity.value = reducedMotion ? .66 : (1 - Math.exp(-elapsed * 3.5));
      glow.material.opacity = reducedMotion ? .65 : .62 + Math.sin(elapsed * 1.5) * .09;
      lamp.intensity = 3;
      const cameraDistance = Math.hypot(camera.position.x, camera.position.z);
      const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      for (let i = 0; i < count; i++) {
        const p = particles[i], depth = Math.max(3, cameraDistance * p.depth);
        const halfHeight = tangent * depth, halfWidth = halfHeight * camera.aspect;
        const x = p.x + Math.sin(t * 1.1 + p.seed) * p.sway;
        const y = 1.3 - (p.phase + t * p.speed) % 2.65;
        position.set(x * halfWidth, y * halfHeight, -depth).applyMatrix4(camera.matrixWorld);
        position.toArray(positions, i * 3);
      }
      geometry.attributes.position.needsUpdate = true;
    }
  };
}

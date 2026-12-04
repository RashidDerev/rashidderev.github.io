import * as T from '../vendor/three.module.js';
import { randomFrom } from './art.js';

const paths = [
  { start: [-7.06, 5.32, -2.69], end: [1.73, 1.63, -6.06], near: .14, far: .77, alpha: .091 },
  { start: [-7.08, 4.91, -2.11], end: [2.23, 1.14, -5.61], near: .29, far: .91, alpha: .061 },
  { start: [-7.05, 4.50, -1.34], end: [.56, .79, -4.34], near: .12, far: .61, alpha: .068 },
];

function sunlight(path) {
  const [sx, sy, sz] = path.start;
  const [ex, ey, ez] = path.end;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([
    sx - path.near * .36, sy - path.near, sz, sx + path.near * .36, sy + path.near, sz,
    ex - path.far * .42, ey - path.far, ez, ex + path.far * .42, ey + path.far, ez,
  ], 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  return new T.Mesh(geometry, new T.ShaderMaterial({
    uniforms: { intensity: { value: path.alpha } },
    side: T.DoubleSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 beamUV;
      void main() {
        beamUV = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 beamUV;
      uniform float intensity;
      void main() {
        float crossBeam = pow(max(0.0, 1.0 - abs(2.0 * beamUV.x - 1.0)), 2.1);
        float along = smoothstep(0.0, 0.17, beamUV.y) * (1.0 - smoothstep(0.33, 1.0, beamUV.y));
        gl_FragColor = vec4(1.0, 0.77, 0.43, crossBeam * along * intensity);
      }
    `,
  }));
}

export function makeWindowLight() {
  const model = new T.Group();
  for (const path of paths) model.add(sunlight(path));

  const random = randomFrom(18046);
  const coords = [];
  const phases = [];
  for (let i = 0; i < 48; i++) {
    const path = paths[i % paths.length];
    const along = .08 + random() * .80;
    coords.push(...path.start.map((start, axis) => T.MathUtils.lerp(start, path.end[axis], along) + (random() - .5) * .80));
    phases.push(random());
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  geometry.setAttribute('phase', new T.Float32BufferAttribute(phases, 1));
  const glints = new T.Points(geometry, new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, pixelRatio: { value: 1 } },
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
    vertexShader: /* glsl */ `
      uniform float time;
      uniform float pixelRatio;
      attribute float phase;
      varying float pulse;
      void main() {
        vec3 drift = position + vec3(sin(time * 0.36 + phase * 24.0), cos(time * 0.49 + phase * 11.0), 0.0) * 0.16;
        vec4 eye = modelViewMatrix * vec4(drift, 1.0);
        pulse = pow(max(0.0, sin(phase * 61.0 + time * (0.70 + phase * 0.5))), 2.4);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = (4.5 + phase * 4.7) * pixelRatio * 12.0 / clamp(-eye.z, 8.0, 21.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float pulse;
      void main() {
        vec2 p = abs(gl_PointCoord - vec2(0.5)) * 2.0;
        float radius = length(p);
        float center = 1.0 - smoothstep(0.05, 1.0, radius);
        float glint = exp(-min(p.x, p.y) * 13.0) * (1.0 - smoothstep(0.12, 0.99, max(p.x, p.y)));
        gl_FragColor = vec4(1.0, 0.85, 0.56, (center * 0.29 + glint * 0.22) * pulse);
      }
    `,
  }));
  model.add(glints);
  return { model, uniforms: glints.material.uniforms };
}

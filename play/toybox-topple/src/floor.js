import * as T from '../vendor/three.module.js';
import { Reflector } from '../vendor/Reflector.js';
import { roomBounds } from './level.js';

export const reflectionLayer = 1;

const roomFloorLine = .381;
const photoWidth = 1672;
const photoHeight = 941;
const photoAspect = photoWidth / photoHeight;
const frameEdge = [-1, -.67, -.34, 0, .34, .67, 1];
const photoEdgeTolerance = .0004;
const teddyCrop = { top: 423, width: 196, height: 196 };
const teddyOutline = [
  [20, 436], [27, 430], [39, 429], [49, 436], [58, 434], [70, 429], [84, 429], [95, 430],
  [104, 435], [108, 432], [115, 430], [122, 431], [127, 438], [131, 448], [129, 462], [126, 469],
  [126, 484], [125, 494], [121, 503], [115, 510], [117, 514], [128, 520], [142, 529], [153, 537],
  [160, 545], [164, 553], [173, 554], [181, 554], [187, 558], [190, 567], [191, 579], [188, 590],
  [183, 601], [178, 607], [169, 611], [155, 610], [140, 608], [122, 608], [108, 608], [99, 612],
  [86, 615], [74, 615], [63, 612], [50, 611], [41, 607], [35, 600], [32, 593], [33, 584],
  [27, 586], [20, 586], [13, 582], [8, 576], [6, 567], [7, 555], [11, 543], [18, 533],
  [27, 524], [35, 518], [43, 514], [40, 510], [34, 503], [28, 495], [26, 485], [25, 475],
  [19, 472], [14, 466], [12, 457], [12, 448], [15, 441],
];

function loadTeddyTone(loading) {
  const canvas = document.createElement('canvas');
  canvas.width = teddyCrop.width;
  canvas.height = teddyCrop.height;
  const tone = new T.CanvasTexture(canvas);
  tone.colorSpace = T.SRGBColorSpace;
  tone.anisotropy = 8;
  new T.ImageLoader(loading).load('assets/playroom-teddy-tone.webp', (image) => {
    if (image.width !== photoWidth || image.height !== photoHeight) return;
    const ctx = canvas.getContext('2d');
    ctx.translate(0, -teddyCrop.top);
    ctx.beginPath();
    for (const [i, [x, y]] of teddyOutline.entries()) {
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(image, 0, 0);
    tone.needsUpdate = true;
  });
  return tone;
}

export function roomPhotoUV(x, y, join, crop) {
  const height = y < join ? y * roomFloorLine / join
    : roomFloorLine + (y - join) * (1 - roomFloorLine) / (1 - join);
  return [0.5 + (x - 0.5) * crop.x, roomFloorLine + (height - roomFloorLine) * crop.y];
}

export function makeRoom(loading) {
  const room = new T.Group();
  room.visible = false;
  const photo = new T.TextureLoader(loading).load('assets/playroom-corner.webp', () => { room.visible = true; });
  photo.colorSpace = T.SRGBColorSpace;
  photo.anisotropy = 8;
  const projected = new T.ShaderMaterial({
    toneMapped: false,
    uniforms: {
      image: { value: photo },
      teddyTone: { value: loadTeddyTone(loading) },
      teddyRect: { value: new T.Vector4(0, (photoHeight - teddyCrop.top - teddyCrop.height) / photoHeight,
        teddyCrop.width / photoWidth, teddyCrop.height / photoHeight) },
      imageCamera: { value: new T.Matrix4() },
      crop: { value: new T.Vector2(1, 1) },
      floorLine: { value: roomFloorLine },
      roomJoin: { value: roomFloorLine },
    },
    vertexShader: /* glsl */ `
      uniform mat4 imageCamera;
      varying vec4 photoPosition;
      varying vec3 surfacePoint;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        surfacePoint = world.xyz;
        photoPosition = imageCamera * world;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D image;
      uniform sampler2D teddyTone;
      uniform vec4 teddyRect;
      uniform vec2 crop;
      uniform float floorLine;
      uniform float roomJoin;
      varying vec4 photoPosition;
      varying vec3 surfacePoint;

      vec3 roomEdge(vec3 point) {
        float light = 0.91 + 0.093 * exp(-abs(point.x + 5.0) * 0.25);
        float baseboard = smoothstep(0.01, 0.025, point.y) * (1.0 - smoothstep(0.16, 0.184, point.y));
        vec3 wall = mix(vec3(0.242, 0.166, 0.193), vec3(0.49, 0.284, 0.185), baseboard);
        wall = mix(wall, vec3(0.345, 0.248, 0.254), smoothstep(6.1, 8.7, point.y));

        float row = floor(point.x * 2.34);
        float offset = fract(sin(row * 73.92) * 4375.63);
        vec2 board = vec2(fract(point.x * 2.34), fract(point.z * 0.47 + offset));
        float seamX = smoothstep(0.002, 0.022, min(board.x, 1.0 - board.x));
        float seamZ = smoothstep(0.001, 0.012, min(board.y, 1.0 - board.y));
        float grain = 0.026 * sin(point.x * 79.0 + sin(point.z * 2.64) * 1.55);
        vec3 wood = vec3(0.543, 0.296, 0.141) * (0.89 + 0.15 * offset + grain + 0.09 * seamX * seamZ);
        return mix(wood, wall, smoothstep(0.002, 0.019, point.y)) * light;
      }
      void main() {
        vec2 uv = photoPosition.xy / max(photoPosition.w, 0.05) * 0.5 + 0.5;
        uv.y = uv.y < roomJoin ? uv.y * floorLine / roomJoin
          : floorLine + (uv.y - roomJoin) * (1.0 - floorLine) / (1.0 - roomJoin);
        vec2 anchor = vec2(0.5, floorLine);
        uv = anchor + (uv - anchor) * crop;
        float edgeDistance = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y));
        vec3 color = roomEdge(surfacePoint);
        if (edgeDistance >= -${photoEdgeTolerance} && photoPosition.w > 0.05) {
          vec3 photograph = texture2D(image, uv).rgb;
          vec2 teddyUV = (uv - teddyRect.xy) / teddyRect.zw;
          if (all(greaterThanEqual(teddyUV, vec2(0.0))) && all(lessThanEqual(teddyUV, vec2(1.0)))) {
            vec4 tone = texture2D(teddyTone, teddyUV);
            photograph = mix(photograph, tone.rgb, tone.a * 0.82);
          }
          float luminance = dot(photograph, vec3(0.2126, 0.7152, 0.0722));
          photograph = max(vec3(0.0), (mix(vec3(luminance), photograph, 1.06) - 0.24) * 1.055 + 0.24);
          color = mix(color, photograph, smoothstep(-${photoEdgeTolerance}, 0.0, edgeDistance));
        }
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const { left, right, back, front, ceiling } = roomBounds;
  const width = right - left;
  const depth = front - back;
  const x = (left + right) / 2;
  const z = (back + front) / 2;
  // Each surface is world geometry, textured from the same fixed wide-angle view.
  const surfaces = [
    [width, depth, x, 0, z, -Math.PI / 2, 0],
    [width, depth, x, ceiling, z, Math.PI / 2, 0],
    [width, ceiling, x, ceiling / 2, back, 0, 0],
    [depth, ceiling, left, ceiling / 2, z, 0, Math.PI / 2],
    [depth, ceiling, right, ceiling / 2, z, 0, -Math.PI / 2],
    [width, ceiling, x, ceiling / 2, front, 0, Math.PI],
  ];
  for (const [w, h, px, py, pz, pitch, yaw] of surfaces) {
    const mesh = new T.Mesh(new T.PlaneGeometry(w, h), projected);
    mesh.position.set(px, py, pz);
    mesh.rotation.set(pitch, yaw, 0);
    room.add(mesh);
  }
  const seam = new T.Vector3(0, 0, back);
  const bounds = new T.Box3(new T.Vector3(left, 0, back), new T.Vector3(right, ceiling, front));
  const ray = new T.Ray();
  const point = new T.Vector3();
  const projectedPoint = new T.Vector3();
  let reference;

  function withinPhoto(camera, x, y) {
    ray.origin.copy(camera.position);
    ray.direction.set(x, y, .5).unproject(camera).sub(ray.origin).normalize();
    if (!ray.intersectBox(bounds, point)) return false;
    projectedPoint.copy(point).project(reference);
    const [u, v] = roomPhotoUV((projectedPoint.x + 1) / 2, (projectedPoint.y + 1) / 2,
      projected.uniforms.roomJoin.value, projected.uniforms.crop.value);
    return u >= -photoEdgeTolerance && u <= 1 + photoEdgeTolerance
      && v >= -photoEdgeTolerance && v <= 1 + photoEdgeTolerance;
  }

  return {
    model: room,
    setProjection(camera) {
      reference = camera;
      projected.uniforms.imageCamera.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      projected.uniforms.crop.value.set(Math.min(1, camera.aspect / photoAspect), Math.min(1, photoAspect / camera.aspect));
      seam.set(0, 0, back).project(camera);
      projected.uniforms.roomJoin.value = T.MathUtils.clamp(seam.y * .5 + .5, .16, .7);
    },
    coversView(camera) {
      camera.updateMatrixWorld();
      for (const edge of frameEdge) {
        if (!withinPhoto(camera, edge, -1) || !withinPhoto(camera, edge, 1)
          || !withinPhoto(camera, -1, edge) || !withinPhoto(camera, 1, edge)) return false;
      }
      return true;
    },
  };
}

const satin = {
  name: 'SatinFloor',
  uniforms: {
    color: { value: null },
    textureMatrix: { value: null },
    tDiffuse: { value: null },
    texel: { value: new T.Vector2() },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 mirrorUV;
    varying float floorDepth;

    void main() {
      vec4 point = vec4(position, 1.0);
      mirrorUV = textureMatrix * point;
      floorDepth = (modelMatrix * point).z;
      gl_Position = projectionMatrix * modelViewMatrix * point;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform vec2 texel;
    varying vec4 mirrorUV;
    varying float floorDepth;

    void main() {
      vec2 p = mirrorUV.xy / mirrorUV.w;
      float spread = 0.85 + 1.46 * smoothstep(-5.4, 5.3, floorDepth);
      vec2 blur = texel * spread;
      vec4 image = texture2D(tDiffuse, p) * 0.30;
      image += texture2D(tDiffuse, p + vec2(blur.x, 0.0)) * 0.13;
      image += texture2D(tDiffuse, p - vec2(blur.x, 0.0)) * 0.13;
      image += texture2D(tDiffuse, p + vec2(0.0, blur.y)) * 0.12;
      image += texture2D(tDiffuse, p - vec2(0.0, blur.y)) * 0.12;
      image += texture2D(tDiffuse, p + blur) * 0.05;
      image += texture2D(tDiffuse, p - blur) * 0.05;
      image += texture2D(tDiffuse, p + vec2(blur.x, -blur.y)) * 0.05;
      image += texture2D(tDiffuse, p + vec2(-blur.x, blur.y)) * 0.05;

      float falloff = smoothstep(-11.4, -7.6, floorDepth) * (1.0 - smoothstep(1.3, 5.3, floorDepth));
      gl_FragColor = vec4((image.rgb / max(image.a, 0.001)) * color, image.a * falloff * 0.245);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export function makeReflection() {
  const mirror = new Reflector(new T.PlaneGeometry(48, 20), {
    color: '#ffe9d4', textureWidth: 608, textureHeight: 384, clipBias: .0002, multisample: 0, shader: satin,
  });
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.set(0, .002, -3.1);
  mirror.renderOrder = 1;
  mirror.camera.layers.set(reflectionLayer);
  mirror.material.transparent = true;
  mirror.material.depthWrite = false;
  return mirror;
}

export function resizeReflection(mirror, width, height) {
  const factor = 720 / Math.max(width, height);
  const x = Math.max(210, Math.round(width * factor));
  const y = Math.max(210, Math.round(height * factor));
  mirror.getRenderTarget().setSize(x, y);
  mirror.material.uniforms.texel.value.set(1 / x, 1 / y);
}

export function radialTexture(stops) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const falloff = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, alpha] of stops) falloff.addColorStop(at, `rgba(255,255,255,${alpha})`);
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(canvas);
}

export function contactShadow(texture, x = 0, z = 0, height = .008) {
  const material = new T.MeshBasicMaterial({ map: texture, color: '#4e3043', transparent: true, opacity: 0, depthWrite: false });
  const disk = new T.Mesh(new T.PlaneGeometry(1, 1), material);
  disk.position.set(x, height, z);
  disk.rotation.x = -Math.PI / 2;
  disk.renderOrder = 3;
  return disk;
}

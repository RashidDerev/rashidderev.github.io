import * as THREE from '../vendor/three.module.min.js';
import { roadHeight } from './road-ground.js';

const fadeDuration = 230; // milliseconds
const nearEnter = .38, nearLeave = .32;
const midEnter = .155, midLeave = .135;
const nearbyEnter = 23.5, nearbyLeave = 25.5;

function detailLevel(heightOnScreen, distanceSq, previous) {
  if (heightOnScreen >= (previous === 0 ? nearLeave : nearEnter)) return 0;
  // A short sapling can share the roadside with an adult pine. Keep its
  // painted branches when the camera is close even if it occupies few pixels.
  const wasTextured = previous <= 1;
  const nearby = wasTextured ? nearbyLeave : nearbyEnter;
  if (heightOnScreen >= (wasTextured ? midLeave : midEnter) || distanceSq <= nearby*nearby) return 1;
  return 2;
}

// Both representations use one screen-space mask. Each sample belongs to
// precisely one of them, including in the directional light's depth pass.
function fadeMaterial(source) {
  const material = source.clone();
  material.customProgramCacheKey = () => source.customProgramCacheKey() + '|pine-fade';
  material.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer);
    shader.vertexShader = 'attribute float pineFade; varying float vPineFade;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPineFade = pineFade;');
    shader.fragmentShader = 'varying float vPineFade;\n' + shader.fragmentShader
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (abs(vPineFade) < 1.) {
          float sampleRank = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056,.00583715))));
          if (vPineFade >= 0. ? sampleRank >= vPineFade : sampleRank < -vPineFade) discard;
        }`);
  };
  return material;
}

function makeBatch(scene, parts, capacity, materials) {
  const fade = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
  const transforms = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16).setUsage(THREE.DynamicDrawUsage);
  const bounds = new THREE.Sphere();
  const meshes = parts.map(part => {
    // Only the instance attribute is private to a batch. The vertex and
    // index buffers remain shared even when several levels use the same bark.
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(part.geometry.index);
    for (const [key, value] of Object.entries(part.geometry.attributes)) geometry.setAttribute(key, value);
    geometry.setAttribute('pineFade', fade);
    if (!materials.has(part.material)) materials.set(part.material, fadeMaterial(part.material));
    const mesh = new THREE.InstancedMesh(geometry, materials.get(part.material), capacity);
    mesh.name = part.name;
    mesh.instanceMatrix = transforms;
    mesh.boundingSphere = bounds;
    mesh.castShadow = part.castShadow;
    mesh.receiveShadow = part.receiveShadow;
    if (mesh.castShadow || mesh.receiveShadow) {
      // Three copies the painted cutout's map, cutoff and sidedness into this
      // depth material before drawing it into the VSM texture.
      mesh.customDepthMaterial = fadeMaterial(new THREE.MeshDepthMaterial({depthPacking: THREE.RGBADepthPacking}));
    }
    mesh.count = 0;
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });
  return {meshes, fade, transforms, bounds, ids: new Int32Array(capacity).fill(-1),
    count: 0, previousCount: 0, moved: false, faded: false};
}

function append(batch, tree, mask) {
  const slot = batch.count++;
  if (batch.ids[slot] !== tree.id) {
    batch.ids[slot] = tree.id;
    tree.matrix.toArray(batch.transforms.array, slot * 16);
    batch.moved = true;
  }
  if (batch.fade.array[slot] !== mask) {
    batch.fade.array[slot] = mask;
    batch.faded = true;
  }
}

function submit(batch, trees) {
  if (batch.moved || batch.count !== batch.previousCount) {
    batch.bounds.makeEmpty();
    for (let i = 0; i < batch.count; i++) batch.bounds.union(trees[batch.ids[i]].bounds);
    for (const mesh of batch.meshes) {
      mesh.count = batch.count;
      mesh.visible = batch.count > 0;
    }
  }
  if (batch.moved) batch.transforms.needsUpdate = true;
  if (batch.faded) batch.fade.needsUpdate = true;
  batch.previousCount = batch.count;
  batch.moved = batch.faded = false;
}

export function makePineLOD(scene, stands, groundHeight=roadHeight) {
  const transform = new THREE.Object3D(), materials = new Map();
  const forest = stands.filter(stand => stand.anchors.length).map(({anchors, variants}) => {
    const box = new THREE.Box3();
    for (const variant of variants) for (const part of variant.parts) {
      const g = part.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      box.union(g.boundingBox);
    }
    const modelBounds = box.getBoundingSphere(new THREE.Sphere()), height = box.max.y - box.min.y;
    const trees = anchors.map(([x,z,scale,yaw], id) => {
      transform.position.set(x, groundHeight(x,z) - .025*scale, z);
      transform.scale.setScalar(scale);
      transform.rotation.y = yaw;
      transform.updateMatrix();
      const matrix = transform.matrix.clone();
      return {id, matrix, height:height*scale, bounds:modelBounds.clone().applyMatrix4(matrix),
        level:2, from:2, since:0, visible:false};
    });
    const batches = variants.map(v => makeBatch(scene, v.parts, trees.length, materials));
    return {trees, batches};
  });
  const frustum = new THREE.Frustum(), shadowBounds = new THREE.Sphere();
  const viewProjection = new THREE.Matrix4(), previous = new THREE.Matrix4().multiplyScalar(0);
  const eye = new THREE.Vector3(), forward = new THREE.Vector3(), delta = new THREE.Vector3();
  let animating = false;
  return function update(camera) {
    camera.updateWorldMatrix(true, false);
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const changed = !viewProjection.equals(previous);
    if (!changed && !animating) return;
    if (changed) {
      previous.copy(viewProjection);
      frustum.setFromProjectionMatrix(viewProjection);
      eye.setFromMatrixPosition(camera.matrixWorld);
      camera.getWorldDirection(forward);
    }
    const now = performance.now();
    animating = false;
    for (const {trees, batches} of forest) {
      for (const batch of batches) batch.count = 0;
      for (const tree of trees) {
        let firstView = false;
        if (changed) {
          // A pine just outside the frame can still cast its shadow into
          // the road. The extra radius exceeds the sun's horizontal throw.
          shadowBounds.copy(tree.bounds);
          shadowBounds.radius += tree.height;
          const visible = frustum.intersectsSphere(shadowBounds);
          firstView = visible && !tree.visible;
          tree.visible = visible;
        }
        if (!tree.visible) continue;
        if (tree.from !== tree.level && now - tree.since >= fadeDuration) tree.from = tree.level;
        if (tree.from === tree.level || firstView) {
          delta.subVectors(tree.bounds.center, eye);
          // Depth along the optical axis includes large trees at the edges
          // of a wide view. The distance floor only matters for shadow casters
          // outside it. Projection[5] already includes lens changes and zoom.
          const distanceSq = delta.lengthSq();
          const depth = Math.max(.1, delta.dot(forward), .30*Math.sqrt(distanceSq));
          const fraction = tree.height*camera.projectionMatrix.elements[5]/(2*depth);
          const next = detailLevel(fraction, distanceSq, firstView ? 2 : tree.level);
          if (firstView) {
            tree.from = tree.level = next;
          } else if (next !== tree.level) {
            tree.from = tree.level; tree.level = next; tree.since = now;
          }
        }
        if (tree.from !== tree.level) {
          const t = (now - tree.since) / fadeDuration;
          if (t === 0) append(batches[tree.from], tree, 1);
          else {
            append(batches[tree.from], tree, -t);
            append(batches[tree.level], tree, t);
          }
          animating = true;
        } else {
          append(batches[tree.level], tree, 1);
        }
      }
      for (const batch of batches) submit(batch, trees);
    }
  };
}

import * as T from '../vendor/three.module.js';
import { animateToys, cannonModel, forgetToyAnimations, makePalette, modelFor, place, randomFrom, rugModel, studioTexture } from './art.js';
import { contactShadow, makeReflection, makeRoom, radialTexture, reflectionLayer, resizeReflection } from './floor.js';
import { aimPlaneZ, aimToward, ballRadius, cannonPivot, roomBounds } from './level.js';
import { makeWindowLight } from './window-light.js';

const up = new T.Vector3(0, 1, 0);
const heading = new T.Vector3();
const ropeStart = new T.Vector3();
const ropeEnd = new T.Vector3();
const ropeAxis = new T.Vector3();
const sharedParticle = new T.IcosahedronGeometry(1, 0);
const clamp = T.MathUtils.clamp;

function footprint({ type, w, d, h, radius }) {
  if (type === 'figure') return [.66, 1.08, .57];
  if (type === 'ball') return Array(3).fill(ballRadius * 2);
  return [w ?? radius * 2, h, d ?? radius * 2];
}

function revealObstructions(position, points, obstacles) {
  const ray = new T.Ray();
  const intersection = new T.Vector3();
  const models = new Set();
  let blockedPoints = 0;
  for (const point of points) {
    ray.origin.copy(position);
    ray.direction.subVectors(point, position);
    const distance = ray.direction.lengthSq();
    ray.direction.normalize();
    let blocked = false;
    for (const { model, bounds } of obstacles) {
      if (ray.intersectBox(bounds, intersection) && position.distanceToSquared(intersection) < distance) {
        blocked = true;
        models.add(model);
      }
    }
    if (blocked) blockedPoints++;
  }
  return { models, blockedPoints };
}

export class ToyView {
  constructor(stage, onTextures) {
    this.stage = stage;
    const loading = new T.LoadingManager();
    this.ready = new Promise((resolve) => { loading.onLoad = resolve; });
    loading.onProgress = (_url, loaded, total) => onTextures(loaded / total);
    this.renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0, 0);
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.07;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    stage.append(this.renderer.domElement);
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(35, 1, .1, 75);
    this.projector = new T.PerspectiveCamera(35, 1, .1, 75);
    this.entities = new Map();
    this.particles = [];
    this.random = randomFrom(6304);
    this.aim = new T.Vector3(0, 2.14, -3.65);
    this.cameraHome = new T.Vector3(0, 2.58, 13.75);
    this.cameraPose = new T.Vector3();
    this.cameraTarget = new T.Vector3();
    this.nextPose = new T.Vector3();
    this.nextTarget = new T.Vector3();
    this.straightPose = new T.Vector3();
    this.framedTarget = new T.Vector3();
    this.pointer = new T.Vector3();
    this.shotFocus = null;
    this.figureReveal = null;
    this.materials = makePalette(loading);

    const env = studioTexture();
    const filter = new T.PMREMGenerator(this.renderer);
    this.scene.environment = filter.fromEquirectangular(env).texture;
    this.scene.environmentIntensity = .56;
    filter.dispose();
    env.dispose();
    const ambient = new T.HemisphereLight('#fff0df', '#8a789e', 1.44);
    const sunlight = new T.DirectionalLight('#ffcf94', 3.08);
    sunlight.position.set(-7.6, 7.4, 3.5);
    sunlight.target.position.set(0, 0, -.9);
    sunlight.castShadow = true;
    sunlight.shadow.mapSize.set(2048, 2048);
    Object.assign(sunlight.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: .1, far: 29 });
    sunlight.shadow.bias = -.00031;
    sunlight.shadow.normalBias = .018;
    sunlight.shadow.radius = 4.5;
    const rim = new T.DirectionalLight('#ffd5a6', 1.24);
    rim.position.set(3, 5, -7);
    const fill = new T.DirectionalLight('#c3d4ff', .61);
    fill.position.set(4, 5, 6);
    for (const light of [ambient, sunlight, rim, fill]) light.layers.enable(reflectionLayer);
    this.scene.add(ambient, sunlight, sunlight.target, rim, fill);

    this.room = makeRoom(loading);
    this.scene.add(this.room.model);
    this.reflection = makeReflection();
    this.scene.add(this.reflection);
    const shadow = place(this.scene, new T.PlaneGeometry(80, 80), new T.ShadowMaterial({ color: '#473040', opacity: .34 }), 0, .004);
    shadow.rotation.x = -Math.PI / 2;
    shadow.castShadow = false;
    shadow.renderOrder = 2;
    this.contactTexture = radialTexture([[0, 1], [.46, .92], [.65, .59], [.84, .18], [1, 0]]);
    this.hitPuff = radialTexture([[0, .94], [.30, .64], [.60, .16], [1, 0]]);
    this.scene.add(rugModel(Math.min(16, this.renderer.capabilities.getMaxAnisotropy()), loading));

    const floorCube = modelFor({ type: 'box', color: 'red', w: .49, h: .46, d: .48 }, this.materials);
    floorCube.position.set(4.04, .23, -2.47);
    floorCube.rotation.y = -.27;
    floorCube.traverse((object) => object.layers.enable(reflectionLayer));
    const cubeContact = contactShadow(this.contactTexture, floorCube.position.x, floorCube.position.z);
    cubeContact.scale.set(.84, .95, 1);
    cubeContact.material.opacity = .62;
    this.scene.add(floorCube, cubeContact);

    this.cannon = cannonModel(this.materials);
    this.cannon.root.position.y = .025;
    this.scene.add(this.cannon.root);
    const cannonContact = contactShadow(this.contactTexture, cannonPivot.x, cannonPivot.z + .1, .044);
    cannonContact.scale.set(2.25, 1.58, 1);
    cannonContact.material.opacity = .44;
    this.scene.add(cannonContact);
    this.windowLight = makeWindowLight();
    this.scene.add(this.windowLight.model);
    this.resize();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(stage);
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.stage;
    if (!width || !height) return;
    const aspect = width / height;
    this.camera.aspect = aspect;
    const narrow = aspect < 1.02;
    const portrait = T.MathUtils.clamp((1.02 - aspect) / .56, 0, 1);
    this.camera.fov = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(31.5 * Math.PI / 360) * Math.max(1, 1.19 / aspect)));
    this.cameraHome.set(-.16 - .14 * portrait, 1.50 + 1.90 * portrait, 13.67 - .56 * portrait);
    this.aim.set(-.43 + .38 * portrait, 2.02 + 1.28 * portrait, -5.0);
    this.camera.updateProjectionMatrix();
    this.projector.fov = this.camera.fov;
    this.projector.aspect = aspect;
    this.projector.position.copy(this.cameraHome);
    this.projector.lookAt(this.aim);
    this.projector.updateProjectionMatrix();
    this.projector.updateMatrixWorld();
    this.room.setProjection(this.projector);
    const pixelRatio = Math.min(narrow ? 1.6 : 1.85, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(pixelRatio);
    this.windowLight.uniforms.pixelRatio.value = pixelRatio;
    this.renderer.setSize(width, height, false);
    resizeReflection(this.reflection, width, height);
  }

  aimCannon(direction, yaw) {
    this.cannon.mount.rotation.y = -T.MathUtils.degToRad(yaw) * .85;
    heading.set(direction.x, direction.y, direction.z).applyAxisAngle(up, -this.cannon.mount.rotation.y);
    this.cannon.pivot.quaternion.setFromUnitVectors(up, heading);
  }

  aimAt(clientX, clientY) {
    const { left, top, width, height } = this.stage.getBoundingClientRect();
    const eye = this.projector.position;
    this.pointer.set((clientX - left) / width * 2 - 1, 1 - (clientY - top) / height * 2, .5)
      .unproject(this.projector).sub(eye);
    this.pointer.multiplyScalar((aimPlaneZ - eye.z) / this.pointer.z).add(eye);
    this.pointer.y = clamp(this.pointer.y, -.53, 7.1);
    return aimToward(this.pointer);
  }

  add(entity) {
    const model = modelFor(entity.spec, this.materials);
    model.traverse((object) => object.layers.enable(reflectionLayer));
    const shadow = contactShadow(this.contactTexture);
    const rope = entity.spec.suspension ? new T.Mesh(new T.CylinderGeometry(.023, .023, 1, 10), this.materials.hemp) : null;
    if (rope) {
      rope.castShadow = true;
      rope.layers.enable(reflectionLayer);
      this.scene.add(rope);
    }
    this.entities.set(entity, { model, shadow, rope, size: footprint(entity.spec) });
    this.scene.add(model, shadow);
  }

  remove(entity) {
    const visual = this.entities.get(entity);
    if (!visual) return;
    const { model, shadow, rope } = visual;
    this.entities.delete(entity);
    this.scene.remove(model, shadow);
    if (rope) {
      this.scene.remove(rope);
      rope.geometry.dispose();
    }
    shadow.geometry.dispose();
    shadow.material.dispose();
    forgetToyAnimations(model);
    model.traverse((mesh) => {
      if (!mesh.isMesh) return;
      if (mesh.geometry.type !== 'BoxGeometry' && mesh.geometry.type !== 'SphereGeometry' && mesh.geometry.type !== 'TorusGeometry') {
        mesh.geometry.dispose();
      }
      if (!Array.isArray(mesh.material) && !Object.values(this.materials).includes(mesh.material)) mesh.material.dispose();
    });
  }

  burst(point, kind, strength = 1) {
    const r = this.random;
    const blast = kind === 'blast';
    const stone = kind === 'stone';
    const win = kind === 'win';
    const contact = !blast && !win;
    const colors = win ? ['#ffd660', '#ec786b', '#94aef8', '#fff3bd', '#ee9d5c']
      : blast ? ['#fff3bb', '#ffbd61', '#fb8e55'] : stone ? ['#bfceee', '#eee4d8', '#9da0bd'] : ['#efb579', '#f5d7a3', '#b87b4a'];
    const count = win ? 53 : blast ? 22 : Math.min(9, 3 + Math.floor(strength * .34));
    for (let i = 0; i < count; i++) {
      const color = colors[Math.floor(r() * colors.length)];
      const treatment = { color, transparent: true, toneMapped: false, depthWrite: false };
      const mesh = contact ? new T.Sprite(new T.SpriteMaterial({ ...treatment, map: this.hitPuff }))
        : new T.Mesh(sharedParticle, new T.MeshBasicMaterial(treatment));
      mesh.position.set(point.x, point.y, point.z);
      mesh.rotation.set(r() * 6, r() * 6, r() * 6);
      const scale = (blast ? .064 : contact ? .12 : .032) + r() * (win ? .11 : .072);
      mesh.scale.set(scale, scale * (win ? .52 : .7 + r() * .7), scale * .64);
      this.scene.add(mesh);
      const life = win ? 1.14 + r() * .86 : contact ? .22 + r() * .24 : .38 + r() * .35;
      const velocity = new T.Vector3((r() - .5) * (win ? 7 : contact ? 2 : 4), (win ? 3.1 : .6) + r() * 3.1, (r() - .38) * 3);
      this.particles.push({ mesh, life, duration: life, velocity, spin: (r() - .5) * 12, gravity: win ? 4.3 : contact ? .8 : 7.2 });
    }
  }

  fired(ball, origin) {
    this.shotFocus = { ball, launchZ: origin.z, returning: false, impact: null };
    this.burst(origin, 'blast', 5);
  }

  noteImpact(ball, point, kind) {
    const focus = this.shotFocus;
    if (focus?.ball !== ball || focus.returning || (focus.impact && !focus.impact.surface)) return;
    const surface = kind === 'floor' || kind === 'wall';
    if (surface && focus.impact) return;
    focus.impact = { point, surface };
  }

  returnToCannon() {
    if (this.shotFocus) this.shotFocus.returning = true;
  }

  revealFigure(entity, reducedMotion) {
    this.shotFocus = null;
    this.figureReveal = { entity, reducedMotion, elapsed: 0 };
  }

  planFigureReveal(reveal) {
    const targetModel = this.entities.get(reveal.entity).model;
    const bounds = new T.Box3().setFromObject(targetModel);
    const target = bounds.getCenter(new T.Vector3());
    const size = bounds.getSize(new T.Vector3());
    const points = [-.29, 0, .33].map((portion) => target.clone().addScaledVector(up, size.y * portion));
    const obstacles = [this.cannon.root, ...[...this.entities.values()].map(({ model }) => model)]
      .filter((model) => model !== targetModel && model.visible)
      .map((model) => ({ model, bounds: new T.Box3().setFromObject(model) }));
    const trial = this.projector.clone();
    const frameHeight = Math.max(2.08, (Math.max(size.x, size.z) + .58) / trial.aspect);
    const { left, right, front, ceiling } = roomBounds;
    let best;
    for (const distance of [3.6, 5.2]) {
      for (const rise of [1.0, 1.9]) {
        for (const offset of [0, -1.5, 1.5, -2.7, 2.7]) {
          const position = new T.Vector3(clamp(target.x + offset, left + .45, right - .45),
            clamp(target.y + rise, 1.05, ceiling - .42), Math.min(target.z + distance, front - .45));
          trial.position.copy(position);
          trial.lookAt(target);
          trial.fov = T.MathUtils.radToDeg(2 * Math.atan(frameHeight / (2 * position.distanceTo(target))));
          trial.updateProjectionMatrix();
          const { models, blockedPoints } = revealObstructions(position, points, obstacles);
          const score = (this.room.coversView(trial) ? 0 : 40) + blockedPoints * 8 + models.size * 2
            + Math.abs(offset) * .35 + distance * .25 + rise * .14;
          if (!best || score < best.score) best = { position, fov: trial.fov, models, score };
        }
      }
    }
    reveal.target = target;
    reveal.position = best.position;
    reveal.fov = best.fov;
    reveal.fromPosition = this.camera.position.clone();
    reveal.fromTarget = this.camera.getWorldDirection(new T.Vector3())
      .multiplyScalar(Math.max(1, reveal.fromPosition.distanceTo(target))).add(reveal.fromPosition);
    reveal.fromFov = this.camera.fov;
    reveal.faded = [];
    for (const model of best.models) {
      model.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const original = mesh.material;
        const materials = (Array.isArray(original) ? original : [original]).map((material) => {
          const faded = material.clone();
          faded.transparent = true;
          faded.depthWrite = false;
          return faded;
        });
        reveal.faded.push({ mesh, original, materials, castShadow: mesh.castShadow,
          opacity: materials.map((material) => material.opacity) });
        mesh.material = Array.isArray(original) ? materials : materials[0];
        mesh.castShadow = false;
      });
    }
  }

  moveFigureReveal(delta) {
    const reveal = this.figureReveal;
    if (!reveal.position) this.planFigureReveal(reveal);
    if (reveal.elapsed >= 1) return;
    reveal.elapsed = reveal.reducedMotion ? 1 : Math.min(1, reveal.elapsed + delta / .92);
    const blend = T.MathUtils.smoothstep(reveal.elapsed, 0, 1);
    this.camera.position.lerpVectors(reveal.fromPosition, reveal.position, blend);
    this.camera.lookAt(this.framedTarget.lerpVectors(reveal.fromTarget, reveal.target, blend));
    this.setCameraLens(T.MathUtils.lerp(reveal.fromFov, reveal.fov, blend));
    const opacity = T.MathUtils.lerp(1, .14, T.MathUtils.smoothstep(reveal.elapsed, .18, .88));
    for (const block of reveal.faded) {
      block.materials.forEach((material, i) => { material.opacity = block.opacity[i] * opacity; });
    }
  }

  parkCamera() {
    for (const { mesh, original, materials, castShadow } of this.figureReveal?.faded ?? []) {
      mesh.material = original;
      mesh.castShadow = castShadow;
      for (const material of materials) material.dispose();
    }
    this.figureReveal = null;
    this.shotFocus = null;
    this.cameraPose.copy(this.cameraHome);
    this.cameraTarget.copy(this.aim);
  }

  setCameraLens(fov) {
    if (this.camera.fov === fov) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  fitShotFrame() {
    if (this.room.coversView(this.camera)) return;
    const shotFov = this.camera.fov;
    const homeFov = this.projector.fov;

    // Keep the forward move when the photograph has room for a straight-on view.
    const anchor = this.straightPose.copy(this.cameraHome);
    anchor.z = this.cameraPose.z;
    this.camera.position.copy(anchor);
    this.camera.lookAt(this.aim);
    this.setCameraLens(homeFov);
    if (!this.room.coversView(this.camera)) anchor.copy(this.cameraHome);

    const frame = (amount) => {
      this.camera.position.lerpVectors(anchor, this.cameraPose, amount);
      this.camera.lookAt(this.framedTarget.lerpVectors(this.aim, this.cameraTarget, amount));
      this.setCameraLens(T.MathUtils.lerp(homeFov, shotFov, amount));
    };
    let low = 0;
    let high = 1;
    for (let i = 0; i < 6; i++) {
      const amount = (low + high) / 2;
      frame(amount);
      if (this.room.coversView(this.camera)) low = amount;
      else high = amount;
    }
    frame(low);
  }

  moveCamera(delta) {
    if (this.figureReveal) {
      this.moveFigureReveal(delta);
      return;
    }
    const focus = this.shotFocus;
    this.nextPose.copy(this.cameraHome);
    this.nextTarget.copy(this.aim);
    if (focus && !focus.returning) {
      const { x, y, z } = focus.impact?.point ?? focus.ball.body.translation();
      const follow = clamp((focus.launchZ - z) * .46, 0, 4.24);
      const inspecting = focus.impact && !focus.impact.surface;
      const travel = inspecting ? 5.2 : follow;
      this.nextPose.set(this.cameraHome.x + clamp(x * .21, -1.18, 1.18),
        this.cameraHome.y + travel * .17, this.cameraHome.z - travel);
      this.nextTarget.set(clamp(x * (inspecting ? .56 : .69), -3.75, 3.75),
        inspecting ? clamp(2.64 + y * .17, 2.64, 3.62) : clamp(y + .20, 1.14, 4.7),
        inspecting ? -5.12 : clamp(z - 1.5, -8.3, -1.6));
    }
    const blend = focus ? 1 - Math.exp(-delta * (focus.returning ? 7.5 : 7)) : 1;
    this.cameraPose.lerp(this.nextPose, blend);
    this.cameraTarget.lerp(this.nextTarget, blend);
    this.camera.position.copy(this.cameraPose);
    this.camera.lookAt(this.cameraTarget);
    const fov = this.projector.fov + clamp((this.cameraHome.z - this.cameraPose.z) / 5.2, 0, 1) * 4.2;
    this.setCameraLens(fov);
    if (focus) this.fitShotFrame();
  }

  clearEffects() {
    for (const { mesh } of this.particles) {
      this.scene.remove(mesh);
      mesh.material.dispose();
    }
    this.particles.length = 0;
    this.parkCamera();
  }

  render(delta, time) {
    for (const [entity, { model, shadow, size }] of this.entities) {
      const p = entity.body.translation();
      const q = entity.body.rotation();
      model.position.set(p.x, p.y, p.z);
      model.quaternion.set(q.x, q.y, q.z, q.w);
      const [w, h, d] = size;
      const xy = 2 * (q.x * q.y + q.z * q.w);
      const yy = 1 - 2 * (q.x ** 2 + q.z ** 2);
      const zy = 2 * (q.y * q.z - q.x * q.w);
      const halfHeight = (Math.abs(xy) * w + Math.abs(yy) * h + Math.abs(zy) * d) / 2;
      const gap = Math.max(0, p.y - halfHeight);
      shadow.visible = gap < .48;
      if (shadow.visible) {
        shadow.position.x = p.x;
        shadow.position.z = p.z;
        shadow.rotation.z = 2 * Math.atan2(q.y, q.w);
        shadow.scale.set(w * 1.18 + .27 + gap * .6, d * 1.36 + .3 + gap * .6, 1);
        shadow.material.opacity = .64 * (1 - gap / .48) ** 2;
      }
    }
    for (const [entity, { model, rope }] of this.entities) {
      if (!rope) continue;
      const { parent, start, end } = entity.suspension;
      const anchor = this.entities.get(parent).model;
      ropeStart.copy(start).applyQuaternion(anchor.quaternion).add(anchor.position);
      ropeEnd.copy(end).applyQuaternion(model.quaternion).add(model.position);
      ropeAxis.subVectors(ropeStart, ropeEnd);
      rope.position.copy(ropeStart).lerp(ropeEnd, .5);
      rope.scale.y = ropeAxis.length();
      rope.quaternion.setFromUnitVectors(up, ropeAxis.normalize());
    }
    animateToys(time);
    this.moveCamera(delta);
    this.windowLight.uniforms.time.value = time;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const particle = this.particles[i];
      particle.life -= delta;
      if (particle.life <= 0) {
        this.scene.remove(particle.mesh);
        particle.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      particle.velocity.y -= delta * particle.gravity;
      particle.mesh.position.addScaledVector(particle.velocity, delta);
      particle.mesh.rotation.x += delta * particle.spin;
      particle.mesh.rotation.z -= delta * particle.spin * .8;
      particle.mesh.material.opacity = Math.min(1, particle.life / particle.duration * 2);
    }
    this.renderer.render(this.scene, this.camera);
  }
}

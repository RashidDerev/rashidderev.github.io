import { MathUtils, Vector3 } from '../vendor/three.module.min.js';
import { BRIDGE } from './bridge-space.js';
import { angleDelta, smooth } from './math.js';

const portraitDistance = 1.68;
const portraitHalfAngle = MathUtils.degToRad(20);
const wideTime = 1.7;
const portraitTime = 5.1;
const mix = MathUtils.lerp;

// Keep forward movement on screen pointing right. A few degrees around the
// same cheek let us avoid a nearby rail post or the fallen opponent.
function profileYaw(winner, opponent) {
  const arena = winner.arena ?? BRIDGE;
  let bestScore = -Infinity;
  let bestYaw = winner.heading;
  for (const angle of [77, 71, 84]) {
    const yaw = winner.heading - MathUtils.degToRad(angle);
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const x = winner.position.x + dx * portraitDistance;
    const z = winner.position.z + dz * portraitDistance;
    const overRail = arena.hasRails ? Math.max(0, Math.abs(x) - (arena.halfWidth - .32)) : 0;
    const overEnd = arena.hasRails ? Math.max(0, Math.abs(z) - (arena.halfLength - .15)) : 0;
    const clearance = Math.hypot(x - opponent.position.x, z - opponent.position.z);
    const score = - .013 * Math.abs(angle - 77) - 4 * overRail - 2 * overEnd
      - 1.6 * Math.max(0, .9 - clearance);
    if (score > bestScore) { bestScore = score; bestYaw = yaw; }
  }
  return bestYaw;
}

// Distance available along a ray inside the throne hall's camera bounds.
function hallRadius(origin, yaw, radius, [side, back, front]) {
  const dx = Math.sin(yaw), dz = Math.cos(yaw);
  if (Math.abs(dx) > .0001) radius = Math.min(radius, ((dx > 0 ? side : -side) - origin.x) / dx);
  if (Math.abs(dz) > .0001) radius = Math.min(radius, ((dz > 0 ? front : back) - origin.z) / dz);
  return Math.max(0, radius);
}

export class ShogunVictoryCamera {
  constructor(camera, hero, gameplayFocus, limits) {
    this.camera = camera;
    this.hero = hero;
    this.limits = limits;
    this.openingFocus = gameplayFocus.clone();
    this.focus = new Vector3();
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.dissolveAt = this.reducedMotion ? 1 : 5;

    const offset = camera.position.clone().sub(hero.position);
    this.openingYaw = Math.atan2(offset.x, offset.z);
    this.openingRadius = Math.hypot(offset.x, offset.z);
    this.openingHeight = offset.y;
    this.closeRadius = 2.65;
    this.wideRadius = 6.15;

    // Either cheek can face the lens. Favor room for the pullback and a
    // clear route around the hero, especially when the duel ends by a wall.
    let bestScore = -Infinity;
    for (const degrees of [-54, 54, -76, 76, -32, 32]) {
      const yaw = hero.heading + MathUtils.degToRad(degrees);
      const turn = angleDelta(this.openingYaw, yaw);
      const halfway = hallRadius(hero.position, this.openingYaw + turn / 2, this.closeRadius, limits);
      const pullback = hallRadius(hero.position, yaw, this.wideRadius, limits);
      const score = pullback + halfway - .6 * Math.abs(turn) - .025 * Math.abs(Math.abs(degrees) - 54);
      if (score > bestScore) { bestScore = score; this.turn = turn; }
    }
  }

  update(time) {
    if (this.reducedMotion) return;
    const orbit = smooth(time / 3.5);
    const pullback = smooth((time - 2.8) / 4);
    const yaw = this.openingYaw + this.turn * orbit;
    const distance = mix(mix(this.openingRadius, this.closeRadius, orbit), this.wideRadius, pullback);
    const radius = hallRadius(this.hero.position, yaw, distance, this.limits);
    const height = mix(mix(this.openingHeight, 1.67, orbit), 2.32, pullback);
    this.camera.position.set(Math.sin(yaw) * radius, height, Math.cos(yaw) * radius).add(this.hero.position);
    this.focus.copy(this.hero.position);
    this.focus.y += mix(1.36, 1.12, pullback) + this.hero.jumpY * .35;
    this.focus.lerp(this.openingFocus, 1 - orbit);
    this.camera.lookAt(this.focus);
  }
}

export class VictoryCamera {
  constructor(camera, winner, opponent) {
    this.camera = camera;
    this.winner = winner;
    this.openingFov = camera.fov;
    this.wideCenter = winner.position.clone().lerp(opponent.position, .5);
    this.wideCenter.y += .84;
    this.pivot = new Vector3();
    this.direction = new Vector3();
    this.eye = new Vector3();
    this.forward = new Vector3(Math.sin(winner.heading), 0, Math.cos(winner.heading));
    this.planeNormal = new Vector3(this.forward.z, 0, -this.forward.x);
    this.menuRay = new Vector3();

    // Reconstruct a point on the actual optical axis, also after a free orbit.
    // Both position and direction therefore match the gameplay camera at t=0.
    camera.getWorldDirection(this.direction);
    const depth = this.pivot.copy(this.wideCenter).sub(camera.position).dot(this.direction);
    this.openingCenter = camera.position.clone().addScaledVector(this.direction, Math.max(.75, depth));
    const offset = this.pivot.copy(camera.position).sub(this.openingCenter);
    this.openingRadius = Math.hypot(offset.x, offset.z);
    this.openingHeight = offset.y;
    this.openingYaw = Math.atan2(offset.x, offset.z);
    this.profileYaw = profileYaw(winner, opponent);
    this.wideYaw = this.openingYaw + angleDelta(this.openingYaw, this.profileYaw) * .14;
    this.wideHeight = Math.max(3.25, camera.position.y - this.wideCenter.y + .85);
    this.wideFov = Math.max(this.openingFov, 41);
    const spacing = winner.position.clone().sub(opponent.position);
    this.wideHalfWidth = Math.abs(spacing.x * Math.cos(this.wideYaw) - spacing.z * Math.sin(this.wideYaw)) * .5 + .60;
    this.wideDepth = Math.abs(spacing.x * Math.sin(this.wideYaw) + spacing.z * Math.cos(this.wideYaw)) * .5;
  }

  update(elapsedSeconds) {
    const camera = this.camera;
    const rise = smooth(elapsedSeconds / wideTime);
    const portrait = smooth((elapsedSeconds - wideTime) / (portraitTime - wideTime));
    const wideRadius = Math.max(4.8, this.openingRadius * 1.04,
      this.wideDepth + this.wideHalfWidth / (camera.aspect * Math.tan(MathUtils.degToRad(this.wideFov * .5))));
    const radius = mix(mix(this.openingRadius, wideRadius, rise), portraitDistance, portrait);
    const height = mix(mix(this.openingHeight, this.wideHeight, rise), -.14, portrait);
    const yaw = mix(this.openingYaw, this.wideYaw, rise) + angleDelta(this.wideYaw, this.profileYaw) * portrait;
    this.winner.getGazePoint(this.eye);
    this.pivot.copy(this.openingCenter).lerp(this.wideCenter, rise).lerp(this.eye, portrait);
    camera.position.set(Math.sin(yaw) * radius, height, Math.cos(yaw) * radius).add(this.pivot);

    // Keep the extended grip inside the portrait even in a narrow viewport.
    const closeHalfAngle = Math.max(portraitHalfAngle, Math.atan(.56 / (portraitDistance * camera.aspect)));
    const fov = mix(mix(this.openingFov, this.wideFov, rise), MathUtils.radToDeg(2 * closeHalfAngle), portrait);
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }

    // Sightlines across the railing pass above even its tallest finial.
    const arena = this.winner.arena ?? BRIDGE;
    if (arena.hasRails) {
      const nearRail = smooth((Math.abs(camera.position.x) - arena.halfWidth + .36) / .36);
      camera.position.y += portrait * nearRail * Math.max(0, 1.69 - camera.position.y);
    }

    // Solve the view's yaw and pitch with zero roll, such that the live eye
    // projects to its requested screen position at any aspect ratio.
    this.direction.copy(this.pivot).sub(camera.position).normalize();
    const landscape = smooth((camera.aspect - .68) / .62);
    const eyeX = mix(.24,.28,landscape);
    const eyeY = mix(.53,.35,landscape);
    const tanHalfFov = Math.tan(MathUtils.degToRad(fov * .5));
    const x = (eyeX * 2 - 1) * portrait * tanHalfFov * camera.aspect;
    const y = (1-2*eyeY) * portrait * tanHalfFov;
    const norm = Math.hypot(x, y, 1);
    const flat = Math.hypot(this.direction.x, this.direction.z);
    const viewYaw = Math.atan2(this.direction.x, this.direction.z)
      + Math.asin(MathUtils.clamp(x / (norm * Math.max(.001, flat)), -1, 1));
    let viewPitch = Math.asin(MathUtils.clamp(this.direction.y * norm / Math.hypot(1, y), -1, 1)) - Math.atan(y);
    // Once the hands have settled, frame the guard at the lower edge.
    // Use the actual grip height so the crop also follows the bridge slope.
    const frameGrip = smooth((elapsedSeconds - 2.8) / (portraitTime - 2.8));
    if (frameGrip > 0 && this.winner.sword.visible) {
      const grip = this.direction.subVectors(this.winner.sword.position, camera.position);
      const depth = grip.x * Math.sin(viewYaw) + grip.z * Math.cos(viewYaw);
      if (depth > 0) {
        const gripPitch = Math.atan2(grip.y, depth) + Math.atan(tanHalfFov);
        viewPitch = mix(viewPitch, gripPitch, frameGrip);
      }
    }
    this.pivot.set(Math.cos(viewPitch) * Math.sin(viewYaw), Math.sin(viewPitch), Math.cos(viewPitch) * Math.cos(viewYaw)).add(camera.position);
    camera.lookAt(this.pivot);
  }

  gazeAt(ndc, out) {
    const camera = this.camera;
    camera.updateWorldMatrix(true, false);
    this.winner.getGazePoint(this.eye);
    this.menuRay.set(ndc.x, ndc.y, .5).unproject(camera).sub(camera.position).normalize();
    const dot = this.menuRay.dot(this.planeNormal);
    const planeDistance = out.copy(this.eye).sub(camera.position).dot(this.planeNormal);
    const travel = Math.abs(dot) > .001 ? planeDistance / dot : -1;
    if (travel <= 0) return out.copy(this.eye).addScaledVector(this.forward, 5);
    out.copy(camera.position).addScaledVector(this.menuRay, travel).sub(this.eye);
    const ahead = Math.max(.12, out.dot(this.forward));
    const lift = MathUtils.clamp(out.y, -.65 * ahead, .45 * ahead);
    out.copy(this.eye).addScaledVector(this.forward, ahead);
    out.y += lift;
    return out;
  }
}

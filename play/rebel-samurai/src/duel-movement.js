import { vec } from './math.js';

// At the rear camera angle, screen-right is the fighter's local -X.
export function duelMove(advance, strafe, bearing) {
  const sin = Math.sin(bearing), cos = Math.cos(bearing);
  const length = Math.max(1, Math.hypot(advance, strafe));
  return vec((advance * sin - strafe * cos) / length, 0, (advance * cos + strafe * sin) / length);
}

export function advanceInOrbit(position, velocity, centre, dt) {
  const x = position.x - centre.x, z = position.z - centre.z;
  const radius = Math.hypot(x, z);
  if (radius < .05) {
    position.addScaledVector(velocity, dt);
    return;
  }
  const outward = (velocity.x * x + velocity.z * z) / radius;
  const sideways = (velocity.x * z - velocity.z * x) / radius;
  const angle = sideways * dt / Math.max(.05, radius + outward * dt * .5);
  const sin = Math.sin(angle), cos = Math.cos(angle);
  const scale = Math.max(.05, radius + outward * dt) / radius;
  position.x = centre.x + (x * cos + z * sin) * scale;
  position.z = centre.z + (z * cos - x * sin) * scale;
  // Transport the smoothed velocity along the arc. A held strafe keeps its
  // radius and the next input can still accelerate, brake or reverse normally.
  const vx = velocity.x, vz = velocity.z;
  velocity.x = vx * cos + vz * sin;
  velocity.z = vz * cos - vx * sin;
}

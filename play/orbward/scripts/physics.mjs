import { toGameBoxes, boxX, boxY, boxVx, boxVy } from "./level.mjs";
import { bowlFor } from "./goal.mjs";

export const STEP = 1 / 240;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// The game and the route generator use this same collision and landing model.
export function createPhysics(project, { goalEnabled = true } = {}) {
  const { radius: RADIUS, restitution: WALL_RESTITUTION } = project.physics;
  const WALL = project.wall;
  const ground = { x: 0, y: 0 };
  const surfaces = toGameBoxes(project).sort((a, b) => a.y - b.y);
  const platforms = surfaces.filter((box) => box.kind !== "marble");
  const finish = surfaces.find((box) => box.id === project.finishId);
  const bowl = goalEnabled ? bowlFor(finish, RADIUS, WALL) : null;

  function circleBox(ball, box, x, y = box.y) {
    const left = x - box.width / 2, right = x + box.width / 2, bottom = y - box.height;
    const dx = ball.x - clamp(ball.x, left, right), dy = ball.y - clamp(ball.y, bottom, y);
    const distanceSquared = dx * dx + dy * dy;
    if (distanceSquared >= RADIUS * RADIUS) return null;
    const distance = Math.sqrt(distanceSquared);
    if (distance > 0) return { nx: dx / distance, ny: dy / distance, depth: RADIUS - distance };
    const sides = [
      { nx: 0, ny: 1, depth: y - ball.y + RADIUS },
      { nx: 0, ny: -1, depth: ball.y - bottom + RADIUS },
      { nx: -1, ny: 0, depth: ball.x - left + RADIUS },
      { nx: 1, ny: 0, depth: right - ball.x + RADIUS }
    ];
    return sides.reduce((nearest, side) => side.depth < nearest.depth ? side : nearest);
  }

  function makeJump(ball, angle, speed, at = 0) {
    ball.vx = Math.cos(angle) * speed + boxVx(ball.support, at);
    ball.vy = Math.sin(angle) * speed + boxVy(ball.support, at);
    ball.support = null;
    ball.bowlEntered = false;
  }

  function placeBall(ball, platform, x = platform.x, at = 0) {
    Object.assign(ball, { x: clamp(x, -WALL + RADIUS, WALL - RADIUS),
      y: boxY(platform, at) + RADIUS, vx: 0, vy: 0, support: platform, bowlEntered: false });
  }

  function collideBowl(ball, previousY, onImpact) {
    if (!bowl) return null;
    if (ball.y - RADIUS > bowl.rimY + .05
        || Math.abs(ball.x - bowl.x) > bowl.innerRadius + RADIUS + .3) ball.bowlEntered = false;
    if (ball.y + RADIUS < bowl.y || ball.y - RADIUS > bowl.rimY + .15
        || Math.abs(ball.x - bowl.x) > bowl.innerRadius + RADIUS + .3) return null;
    const throughMouth = previousY >= bowl.rimY && ball.y < bowl.rimY && ball.vy < 0
      && Math.abs(ball.x - bowl.x) < bowl.innerRadius - RADIUS - .025;
    // Also accept a rim-grazing entry once the whole sphere is in the central
    // cavity; touching the rim or the outside alone can never satisfy this.
    const insideCavity = ball.y + RADIUS <= bowl.rimY + .02 && ball.y - RADIUS >= bowl.floorY - .13
      && Math.abs(ball.x - bowl.x) <= bowl.floorRadius - RADIUS + .045;
    if (throughMouth || insideCavity) ball.bowlEntered = true;
    // A sphere only counts once it is inside the vessel and touches its floor.
    if (ball.bowlEntered && ball.vy <= 0 && ball.y - RADIUS <= bowl.floorY + .035
        && ball.y - RADIUS >= bowl.floorY - .13
        && Math.abs(ball.x - bowl.x) <= bowl.floorRadius - RADIUS + .045) {
      onImpact?.("hard", -ball.vy);
      placeBall(ball, bowl.support, ball.x);
      return "win";
    }
    for (let pass = 0; pass < 3; pass++) for (const s of bowl.segments) {
      const dx = s.bx - s.ax, dy = s.by - s.ay;
      const t = clamp(((ball.x - s.ax) * dx + (ball.y - s.ay) * dy) / (dx * dx + dy * dy), 0, 1);
      const px = s.ax + dx * t, py = s.ay + dy * t;
      const nx = ball.x - px, ny = ball.y - py, distance = Math.hypot(nx, ny);
      if (distance >= RADIUS + .012 || distance < .000001) continue;
      const normalX = nx / distance, normalY = ny / distance;
      const depth = RADIUS + .012 - distance;
      ball.x += normalX * depth; ball.y += normalY * depth;
      const impact = ball.vx * normalX + ball.vy * normalY;
      if (impact >= 0) continue;
      onImpact?.("hard", -impact);
      // Inside the bowl, a subdued bounce lets the ball settle into the cup.
      const restitution = ball.bowlEntered ? .16 : WALL_RESTITUTION;
      ball.vx -= (1 + restitution) * impact * normalX;
      ball.vy -= (1 + restitution) * impact * normalY;
    }
    return null;
  }

  function advance(ball, time, gravity, onImpact) {
    const previousY = ball.y;
    ball.x += ball.vx * STEP;
    ball.y += (ball.vy - gravity * STEP / 2) * STEP;
    ball.vy -= gravity * STEP;
    const boundary = WALL - RADIUS;
    const wallOvershoot = Math.abs(ball.x) - boundary;
    if (wallOvershoot > 0) {
      onImpact?.("hard", Math.abs(ball.vx));
      ball.x = Math.sign(ball.x) * (boundary - wallOvershoot * WALL_RESTITUTION);
      ball.vx *= -WALL_RESTITUTION;
    }
    if (ball.y <= RADIUS && ball.vy <= 0) {
      onImpact?.("sand", -ball.vy);
      placeBall(ball, ground, ball.x);
      return "land";
    }
    const goalEvent = collideBowl(ball, previousY, onImpact);
    if (goalEvent) return goalEvent;
    for (const platform of surfaces) {
      const top = boxY(platform, time);
      if (ball.y - RADIUS > top || ball.y + RADIUS < top - platform.height) continue;
      const hit = circleBox(ball, platform, boxX(platform, time), top);
      if (!hit) continue;
      const { nx, ny, depth } = hit;
      const normalSpeed = (ball.vx - boxVx(platform, time)) * nx + (ball.vy - boxVy(platform, time)) * ny;
      ball.x += nx * depth; ball.y += ny * depth;
      if (normalSpeed >= 0) continue;
      const isMarble = platform.kind === "marble";
      onImpact?.(isMarble ? "hard" : "wood", -normalSpeed);
      if (!isMarble && ny >= .985 && ball.vy - boxVy(platform, time) <= 0) {
        const center = boxX(platform, time);
        const x = clamp(ball.x, center - platform.width / 2, center + platform.width / 2);
        const platformVx = boxVx(platform, time), platformVy = boxVy(platform, time);
        const rebound = Math.min((platformVy - ball.vy) * .18, Math.sqrt(2 * gravity * .12));
        if (rebound > .28) {
          Object.assign(ball, { x, y: top + RADIUS,
            vx: platformVx + (ball.vx - platformVx) * .2, vy: platformVy + rebound, support: null });
          return "bounce";
        }
        placeBall(ball, platform, x, time);
        return "land";
      }
      const restitution = isMarble ? WALL_RESTITUTION : .25 + .45 * Math.abs(nx);
      const bounce = (1 + restitution) * normalSpeed;
      ball.vx -= bounce * nx; ball.vy -= bounce * ny;
    }
    return null;
  }
  return { ground, surfaces, platforms, finish, bowl, makeJump, placeBall, advance };
}

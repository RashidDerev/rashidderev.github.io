import { normalizeProject } from "./level.mjs";
import { createPhysics, STEP } from "./physics.mjs";
import { bowlFor } from "./goal.mjs";

const TAU = Math.PI * 2;
const round = (n) => Math.round(n * 100) / 100;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const yieldToUI = () => new Promise((resolve) => setTimeout(resolve, 0));

function bounds(block) {
  const end = block.motion;
  return { left: Math.min(block.x, end?.toX ?? block.x) - block.width / 2,
    right: Math.max(block.x, end?.toX ?? block.x) + block.width / 2,
    bottom: Math.min(block.y, end?.toY ?? block.y) - block.height,
    top: Math.max(block.y, end?.toY ?? block.y) };
}
function overlaps(a, b, gap = 0) {
  return a.left < b.right + gap && a.right > b.left - gap && a.bottom < b.top + gap && a.top > b.bottom - gap;
}
function touchesPaths(rect, paths, clearance) {
  const square = clearance * clearance;
  for (const path of paths) {
    if (path.maxY + clearance < rect.bottom || path.minY - clearance > rect.top) continue;
    for (const p of path.points) {
      const dx = p.x - clamp(p.x, rect.left, rect.right), dy = p.y - clamp(p.y, rect.bottom, rect.top);
      if (dx * dx + dy * dy <= square) return true;
    }
  }
  return false;
}
function highAngle(dx, dy, speed, gravity) {
  const v2 = speed * speed;
  const discriminant = v2 * v2 - gravity * (gravity * dx * dx + 2 * dy * v2);
  if (discriminant <= 0 || Math.abs(dx) < .1) return null;
  const a = Math.atan((v2 + Math.sqrt(discriminant)) / (gravity * Math.abs(dx)));
  return dx < 0 ? Math.PI - a : a;
}

// Certify the complete flight, including the little wooden rebounds and settling.
// We also reserve two neighbouring aim angles, rather than one pixel-perfect shot.
function certify(project, sourceId, launchX, target, isFinish) {
  const world = createPhysics(project, { goalEnabled: isFinish }), { gravity, speed, radius } = project.physics;
  const source = world.surfaces.find((box) => box.id === sourceId) ?? world.ground;
  const angle = highAngle((world.bowl?.x ?? target.x) - launchX,
    (world.bowl?.floorY ?? target.y) - source.y, speed, gravity);
  if (angle === null) return null;
  const paths = [];
  let landingX;
  for (const offset of [0, -.45 * Math.PI / 180, .45 * Math.PI / 180]) {
    const ball = {};
    world.placeBall(ball, source, launchX);
    world.makeJump(ball, angle + offset, speed);
    const path = { points: [{ x: ball.x, y: ball.y }], minY: ball.y, maxY: ball.y };
    const maxSteps = Math.ceil((2 * speed / gravity + 2) / STEP);
    let landed = false, hardImpact = false;
    for (let i = 1; i <= maxSteps; i++) {
      const event = world.advance(ball, i * STEP, gravity, (kind) => {
        if (kind === "hard" && !(isFinish && ball.bowlEntered)) hardImpact = true;
      });
      path.minY = Math.min(path.minY, ball.y); path.maxY = Math.max(path.maxY, ball.y);
      if (i % 3 === 0 || event === "land" || event === "win") path.points.push({ x: ball.x, y: ball.y });
      if (hardImpact || ball.y < source.y - radius) return null;
      if (event === "win" && isFinish) { landingX = ball.x; landed = true; break; }
      if (event === "land") {
        if (isFinish) return null;
        if (ball.support?.id !== target.id || Math.abs(ball.x - target.x) > target.width / 2 - radius - .09) return null;
        if (offset === 0) landingX = ball.x;
        landed = true; break;
      }
    }
    if (!landed) return null;
    paths.push(path);
  }
  return { paths, landingX };
}

export async function createRandomProject(input, { seed, onProgress = () => {} } = {}) {
  const base = normalizeProject(input), { speed, gravity, radius } = base.physics;
  const finishY = base.blocks.find((b) => b.id === base.finishId).y;
  const peak = speed * speed / (2 * gravity);
  if (peak < Math.max(2.5, radius * 3 + 1) || finishY / (peak * .44) > 600 || base.wall < radius * 3 + 2) {
    throw new Error("These physics settings leave too little room for a varied climb. Increase Jump speed or reduce Gravity in the editor.");
  }
  if (seed === undefined) seed = globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
  seed >>>= 0;
  let state = seed || 0x9e3779b9;
  const random = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296; };
  const pick = (a, b) => a + random() * (b - a);
  const prefix = `r-${seed.toString(36)}`;
  // Samples are 3 physics steps apart. This padding covers motion between samples
  // plus extra visual/aim clearance; swept moving rectangles protect every phase.
  const clearance = radius + speed * STEP * 1.5 + .14;
  const blocks = [], records = [];
  let paths = [], launchX = 0, attempts = 0, backtracks = 0;
  while ((blocks.at(-1)?.y ?? 0) < finishY) {
    const source = blocks.at(-1), fromY = source?.y ?? 0, remaining = finishY - fromY;
    const minWidth = radius * 2 + 1.05;
    const difficulty = fromY / Math.max(1, finishY);
    let accepted = false;
    for (let trial = 0; trial < 90; trial++) {
      if (++attempts % 18 === 0) { onProgress(Math.min(.8, fromY / finishY * .8)); await yieldToUI(); }
      const minGap = peak * (source ? .43 : .3), maxGap = peak * (source ? .61 : .4);
      let gap = remaining <= maxGap ? remaining : pick(minGap, maxGap);
      if (remaining > maxGap && remaining - gap < minGap * .75) gap = remaining / 2;
      const isFinish = gap >= remaining - .001;
      const width = round(isFinish ? Math.max(2.6, minWidth + .4) : minWidth + pick(.08, .95 - difficulty * .22));
      const xLimit = base.wall - width / 2 - radius * 2 - .3;
      if (xLimit <= 0) continue;
      const x = round(pick(-xLimit, xLimit));
      const minShift = source ? (source.width + width) * .36 + radius + .25 : 1.7 + radius;
      if (Math.abs(x - launchX) < minShift) continue;
      const candidate = { id: `${prefix}-wood-${blocks.length}`, material: "wood", x,
        y: isFinish ? finishY : round(fromY + gap), width, height: round(pick(.32, 1.02)) };
      if (touchesPaths(bounds(candidate), paths, clearance)) continue;
      const partial = { ...base, blocks: [...blocks, candidate], finishId: candidate.id };
      const certificate = certify(partial, source?.id, launchX, candidate, isFinish);
      if (!certificate) continue;
      records.push({ launchX, pathCount: paths.length });
      blocks.push(candidate); paths.push(...certificate.paths); launchX = certificate.landingX;
      accepted = true; break;
    }
    if (!accepted) {
      if (!blocks.length || ++backtracks > 70 || attempts > 12000) {
        throw new Error("Could not build a comfortable route with these settings. Try again, or increase Jump speed in the editor.");
      }
      blocks.pop(); const previous = records.pop(); launchX = previous.launchX; paths.length = previous.pathCount;
    }
  }
  const finishId = blocks.at(-1).id;
  const desiredExtras = finishY < 4 ? 0 : Math.max(1, Math.floor(blocks.length * pick(.25, .43)));
  const occupied = blocks.map(bounds);
  const goal = bowlFor(blocks.at(-1), radius, base.wall);
  occupied.push({ left: goal.x - goal.innerRadius - goal.thickness,
    right: goal.x + goal.innerRadius + goal.thickness, bottom: goal.y, top: goal.rimY + radius });
  let extras = 0;
  for (let i = 0; i < desiredExtras * 100 && extras < desiredExtras; i++) {
    if (i % 45 === 0) { onProgress(.8 + .19 * extras / desiredExtras); await yieldToUI(); }
    const material = random() < .83 ? "marble" : "wood";
    const upright = material === "marble" && random() < .3;
    const width = round(upright ? pick(.36, .65) : pick(Math.max(.9, radius * 2), 2.25));
    const height = round(upright ? pick(1.3, 2.7) : pick(.25, .8));
    const limit = base.wall - width / 2 - radius * 2 - .2;
    if (limit <= 0) continue;
    const block = { id: `${prefix}-extra-${extras}`, material, x: round(pick(-limit, limit)),
      y: round(pick(1.8, Math.max(1.81, finishY - 2))), width, height };
    if (random() < .6) {
      const direction = random();
      const dx = direction < .55 || direction > .8 ? pick(.65, 1.9) * (random() < .5 ? -1 : 1) : 0;
      const dy = direction >= .55 ? pick(.65, 2.1) * (random() < .5 ? -1 : 1) : 0;
      block.motion = { enabled: true, toX: round(clamp(block.x + dx, -limit, limit)),
        toY: round(clamp(block.y + dy, .5, Math.max(.5, finishY - 1.5))), period: round(pick(4, 7.5)), phase: random() * TAU };
    }
    const rect = bounds(block);
    if (occupied.some((other) => overlaps(rect, other, radius * 2 + .16)) || touchesPaths(rect, paths, clearance)) continue;
    blocks.push(block); occupied.push(rect); extras++;
  }
  onProgress(1);
  return normalizeProject({ ...base, name: "Random Ascent", finishId, blocks });
}

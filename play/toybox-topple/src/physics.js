import RAPIER from '../vendor/rapier.mjs';
import { ballRadius, gravity, launchFor, levels, roomBounds, timeStep } from './level.js';

const blocks = 1;
const shots = 2;
const bounce = 4;
const floor = 8;
const groups = (membership, filter) => (membership << 16) | filter;
const speedOf = ({ x, y, z }) => Math.hypot(x, y, z);
const isStoneColor = (color) => color === 'stone' || color === 'limestone';
const toppledTilt = Math.cos(65 * Math.PI / 180);
const toppledHoldTicks = Math.ceil(.15 / timeStep);

export const initPhysics = () => RAPIER.init();

export function archPieces({ w, h, radius }) {
  const bottom = -h / 2;
  const top = h / 2;
  const curve = Array.from({ length: 11 }, (_, index) => {
    const angle = Math.PI * (1 - index / 10);
    return [radius * Math.cos(angle), bottom + radius * Math.sin(angle)];
  });
  const edge = (left, right) => [[left, bottom], [right, bottom], [right, top], [left, top]];
  return [edge(-w / 2, -radius), ...curve.slice(1).map(([x, y], index) => {
    const [left, lower] = curve[index];
    return [[left, lower], [x, y], [x, top], [left, top]];
  }), edge(radius, w / 2)];
}

export function gableOutline({ w, h, peak = 0 }) {
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [peak * w, h / 2]];
}

export function roundTopOutline({ w, h }) {
  const radius = Math.min(w / 2, h);
  const bottom = -h / 2;
  const springline = h / 2 - radius;
  const curve = Array.from({ length: 17 }, (_, i) => {
    const angle = i * Math.PI / 16;
    return [w / 2 * Math.cos(angle), springline + radius * Math.sin(angle)];
  });
  return [[-w / 2, bottom], [w / 2, bottom], ...curve];
}

export function domeProfile({ radius, h }) {
  const crown = Array.from({ length: 9 }, (_, i) => {
    const angle = i * Math.PI / 16;
    return [radius * Math.cos(angle), h * (.92 * Math.sin(angle) - .42)];
  });
  return [[0, -h / 2], [radius * .90, -h / 2], ...crown];
}

function prism(points, depth) {
  return RAPIER.ColliderDesc.convexHull(new Float32Array(points.flatMap(([x, y]) => [x, y, -depth / 2, x, y, depth / 2])));
}

function blockShape(w, h, d) {
  const bevel = Math.min(.032, w / 4, h / 4, d / 4);
  return RAPIER.ColliderDesc.roundCuboid(w / 2 - bevel, h / 2 - bevel, d / 2 - bevel, bevel);
}

function toyShapes(spec) {
  const { type, w, h, d, radius } = spec;
  switch (type) {
    case 'box': return [blockShape(w, h, d)];
    case 'arch': return archPieces(spec).map((points) => prism(points, d));
    case 'gable': return [prism(gableOutline(spec), d)];
    case 'round-top': return [prism(roundTopOutline(spec), d)];
    case 'frame': return spec.members.map(({ w, h, d, x, y, z, angle }) => blockShape(w, h, d)
      .setTranslation(x, y, z).setRotation({ x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) }));
    case 'column': return [RAPIER.ColliderDesc.roundCylinder(h / 2 - .025, radius - .025, .025)];
    case 'cone': return [RAPIER.ColliderDesc.cone(h / 2, radius)];
    case 'dome': {
      const points = domeProfile(spec).flatMap(([r, y]) => Array.from({ length: 16 }, (_, i) => {
        const angle = i * Math.PI / 8;
        return [r * Math.cos(angle), y, r * Math.sin(angle)];
      }).flat());
      return [RAPIER.ColliderDesc.convexHull(new Float32Array(points))];
    }
    case 'figure': return [RAPIER.ColliderDesc.roundCuboid(.29, .50, .244, .04)];
    case 'ball': return [RAPIER.ColliderDesc.ball(ballRadius)];
    default: throw new Error(`Unknown toy: ${type}`);
  }
}

export class ToyPhysics {
  constructor(effects = {}, layout = levels[0]) {
    this.effects = effects;
    this.world = new RAPIER.World({ x: 0, y: gravity, z: 0 });
    this.world.timestep = timeStep;
    this.world.numSolverIterations = 12;
    this.world.integrationParameters.maxCcdSubsteps = 4;
    this.queue = new RAPIER.EventQueue(true);
    this.entities = new Set();
    this.lookup = new Map();
    this.surfaces = new Map();
    this.contactCooldowns = new Map();
    this.figures = [];
    this.figuresToppled = 0;
    this.tick = 0;

    this.addRoomColliders();
    for (const spec of layout.parts) this.add(spec);
    const partsById = new Map([...this.entities].filter(({ spec }) => spec.id).map((entity) => [entity.spec.id, entity]));
    for (const entity of this.entities) {
      const pivot = entity.spec.pivot;
      if (pivot) {
        const parent = partsById.get(pivot.parent);
        const start = { x: 0, y: pivot.y, z: 0 };
        const end = { x: 0, y: -entity.spec.h / 2, z: 0 };
        const joint = this.world.createImpulseJoint(RAPIER.JointData.revolute(start, end, pivot.axis), parent.body, entity.body, true);
        joint.setContactsEnabled(false);
        joint.setLimits(-pivot.limit, pivot.limit);
        joint.configureMotorPosition(0, 18, 3.6);
      }
      const attachment = entity.spec.suspension;
      if (!attachment) continue;
      const parent = partsById.get(attachment.parent);
      const start = attachment.anchor;
      const end = { x: 0, y: attachment.rise, z: 0 };
      const length = Math.hypot(parent.spec.x + start.x - entity.spec.x, parent.spec.y + start.y - entity.spec.y - end.y,
        parent.spec.z + start.z - entity.spec.z);
      this.world.createImpulseJoint(RAPIER.JointData.rope(length, start, end), parent.body, entity.body, true);
      entity.suspension = { parent, start, end };
    }
    for (let frame = 0; frame < 180; frame++) this.world.step();
  }

  addRoomColliders() {
    const { left, right, back, front, ceiling } = roomBounds;
    const halfW = (right - left) / 2;
    const halfD = (front - back) / 2;
    const halfH = ceiling / 2;
    const cx = (left + right) / 2;
    const cz = (front + back) / 2;
    const boundaries = [
      [halfW + 1, .4, halfD + 1, cx, -.4, cz, 'floor'],
      [.35, halfH, halfD + .35, left - .35, halfH, cz, 'wall'],
      [.35, halfH, halfD + .35, right + .35, halfH, cz, 'wall'],
      [halfW, halfH, .35, cx, halfH, back - .35, 'wall'],
      [halfW, halfH, .35, cx, halfH, front + .35, 'wall'],
      [halfW, .35, halfD, cx, ceiling + .35, cz, 'wall'],
    ];
    for (const [w, h, d, x, y, z, kind] of boundaries) {
      const collider = this.world.createCollider(RAPIER.ColliderDesc.cuboid(w, h, d)
        .setTranslation(x, y, z).setFriction(.68).setRestitution(.18)
        .setCollisionGroups(groups(floor, blocks | shots)));
      this.surfaces.set(collider.handle, kind);
    }
  }

  add(spec) {
    const { x, y, z, type, color } = spec;
    const isStone = isStoneColor(color);
    const isBall = type === 'ball';
    const yaw = (spec.turn ?? 0) / 2;
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z)
      .setRotation({ x: 0, y: Math.sin(yaw), z: 0, w: Math.cos(yaw) }).setLinearDamping(isBall ? 0 : .12)
      .setAngularDamping(isBall ? .28 : .26).setCcdEnabled(isBall));
    const entity = { spec, body };
    const density = isStone ? 5.4 : isBall ? 48 : type === 'figure' ? 1.65 : .89;

    const contactGroups = isBall ? groups(shots, blocks | bounce | floor) : groups(blocks, blocks | floor | (isStone ? 0 : shots));
    const forceEvents = isBall || this.effects.settle ? RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS : 0;
    const collisionEvents = isBall || spec.wakeOnSupportLoss ? RAPIER.ActiveEvents.COLLISION_EVENTS : 0;
    for (const shape of toyShapes(spec)) {
      const collider = this.world.createCollider(shape.setDensity(density).setFriction(isBall ? .24 : .68)
        .setRestitution(isBall ? .12 : .06).setCollisionGroups(contactGroups)
        .setContactForceEventThreshold(isBall ? 0 : 42)
        .setActiveEvents(forceEvents | collisionEvents), body);
      this.lookup.set(collider.handle, entity);
      if (type === 'figure') {
        entity.collider = collider;
        entity.toppledTicks = 0;
        this.figures.push(entity);
      }
    }
    if (isStone) {
      // This skin only contacts the cannonball. Stone stacks keep ordinary low restitution.
      for (const shape of toyShapes(spec)) {
        const collider = this.world.createCollider(shape.setDensity(0).setFriction(.18).setRestitution(.86)
          .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
          .setCollisionGroups(groups(bounce, shots)), body);
        this.lookup.set(collider.handle, entity);
      }
    }
    this.entities.add(entity);
    this.effects.add?.(entity);
    return entity;
  }

  shoot(aim) {
    const { origin, direction, velocity } = launchFor(aim);
    const ball = this.add({ type: 'ball', ...origin });
    ball.body.setLinvel(velocity, true);
    ball.body.setAngvel({ x: 6, y: 2, z: -1 }, true);
    return { ball, origin, direction };
  }

  step() {
    this.tick++;
    for (const entity of this.entities) {
      if (entity.spec.type === 'ball' || this.effects.settle) entity.incoming = entity.body.linvel();
    }
    this.world.step(this.queue);
    const impacts = new Map();
    const falling = new Map();
    this.queue.drainContactForceEvents((event) => {
      const first = event.collider1();
      const second = event.collider2();
      const a = this.lookup.get(first);
      const b = this.lookup.get(second);
      const impulse = event.totalForceMagnitude() * timeStep;
      const ball = a?.spec.type === 'ball' ? a : b?.spec.type === 'ball' ? b : null;
      const target = ball === a ? b : a;
      if (ball && impulse > .50 && impulse > (impacts.get(ball)?.impulse ?? 0)) {
        const surface = this.surfaces.get(ball === a ? second : first);
        impacts.set(ball, { target, impulse, surface });
      }
      if (ball || !this.effects.settle || (!a && !b) || impulse < .51) return;
      const av = a?.incoming;
      const bv = b?.incoming;
      const direction = event.maxForceDirection();
      const approach = (av?.x ?? 0) - (bv?.x ?? 0);
      const rise = (av?.y ?? 0) - (bv?.y ?? 0);
      const drift = (av?.z ?? 0) - (bv?.z ?? 0);
      if (Math.abs(approach * direction.x + rise * direction.y + drift * direction.z) < .73) return;
      const left = a?.body.handle ?? first;
      const right = b?.body.handle ?? second;
      const pair = left < right ? `${left}/${right}` : `${right}/${left}`;
      if (this.tick - (this.contactCooldowns.get(pair) ?? -1000) < 9 || impulse <= (falling.get(pair)?.impulse ?? 0)) return;
      const surface = this.surfaces.get(first) ?? this.surfaces.get(second);
      const kind = surface === 'floor' ? 'land' : isStoneColor(a?.spec.color) && isStoneColor(b?.spec.color) ? 'stone' : 'wood';
      falling.set(pair, { body: (a ?? b).body, impulse, kind });
    });
    this.queue.drainCollisionEvents((first, second, started) => {
      const a = this.lookup.get(first);
      const b = this.lookup.get(second);
      if (!started) {
        // A moving support can leave contact without waking the stack it was carrying.
        for (const entity of [a, b]) {
          if (entity?.spec.wakeOnSupportLoss && this.entities.has(entity) && entity.body.isSleeping()) entity.body.wakeUp();
        }
        return;
      }
      const ball = a?.spec.type === 'ball' ? a : b?.spec.type === 'ball' ? b : null;
      if (ball && !impacts.has(ball) && speedOf(ball.incoming) > 5) {
        impacts.set(ball, { target: ball === a ? b : a, impulse: .65, surface: this.surfaces.get(ball === a ? second : first) });
      }
    });
    for (const [ball, { target, impulse, surface }] of impacts) {
      const p = ball.body.translation();
      const color = target?.spec.color;
      const kind = isStoneColor(color) ? 'stone' : color ?? target?.spec.type ?? surface;
      this.effects.impact?.(p, kind, impulse, ball);
    }
    if (falling.size) {
      const strongest = [...falling].sort((a, b) => b[1].impulse - a[1].impulse).slice(0, 3);
      for (const [pair, { body, impulse, kind }] of strongest) {
        this.contactCooldowns.set(pair, this.tick);
        this.effects.settle(body.translation(), kind, impulse);
      }
    }
    this.countToppledFigures();
  }

  countToppledFigures() {
    this.figuresToppled = 0;
    for (const figure of this.figures) {
      const { x, z } = figure.body.rotation();
      const upY = 1 - 2 * (x * x + z * z);
      const resting = upY <= toppledTilt && speedOf(figure.body.linvel()) < .85 && speedOf(figure.body.angvel()) < 1.1
        && this.hasContact(figure.collider);
      figure.toppledTicks = resting ? Math.min(figure.toppledTicks + 1, toppledHoldTicks) : 0;
      if (figure.toppledTicks === toppledHoldTicks) this.figuresToppled++;
    }
  }

  get untoppledFigures() {
    return this.figures.filter(({ toppledTicks }) => toppledTicks < toppledHoldTicks);
  }

  hasContact(collider) {
    let touching = false;
    this.world.contactPairsWith(collider, (other) => {
      if (touching) return;
      this.world.contactPair(collider, other, (manifold) => {
        for (let i = 0; i < manifold.numContacts(); i++) {
          if (manifold.contactDist(i) <= .014) touching = true;
        }
      });
    });
    return touching;
  }

  structureInMotion() {
    if (this.figures.some(({ toppledTicks }) => toppledTicks > 0 && toppledTicks < toppledHoldTicks)) return true;
    for (const { body, spec } of this.entities) {
      if (spec.type === 'ball' || body.isSleeping()) continue;
      if (speedOf(body.linvel()) > .24 || (body.translation().y > .65 && speedOf(body.angvel()) > .42)) return true;
    }
    return false;
  }

  dispose() {
    for (const entity of this.entities) this.effects.remove?.(entity);
    this.entities.clear();
    this.lookup.clear();
    this.contactCooldowns.clear();
    this.figures.length = 0;
    this.queue.free();
    this.world.free();
  }
}

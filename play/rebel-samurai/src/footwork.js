import { vec, clamp, smooth, damp, angleDelta } from './math.js';

const UP = vec(0, 1, 0);
const ankleHeight = .079;

export class CombatFootwork {
  constructor() { this.reset(); }

  reset(leadSide = -1) {
    this.step = null;
    this.leadSide = leadSide;
    this.gatherFoot = null;
    this.switchQueued = false;
    this.runBlend = 0;
    this.supportSide = 0;
    this.supportDepth = 0;
    this.landingLoad = 0;
  }

  changeLead() {
    this.switchQueued = true;
  }

  stanceAngle(actor) {
    const [right,left] = actor.legs;
    const dx = right.planted.x-left.planted.x, dz = right.planted.z-left.planted.z;
    const depth = dx*Math.sin(actor.heading)+dz*Math.cos(actor.heading);
    return clamp(Math.atan2(depth,.39)*.65,-.54,.54)*(1-this.runBlend);
  }

  orientation(actor, leg) {
    const outward = leg.side === this.leadSide ? .045 : .29;
    return actor.heading + leg.side * (outward*(1-this.runBlend)+.055*this.runBlend);
  }

  neutral(actor, leg, heading = actor.heading) {
    const travelling = smooth(actor.velocity.length() / .75);
    const width = (actor.team === 'enemy' ? .202 : .189) - travelling * .025;
    const stagger = (.165 - travelling*.074) * (1 - this.runBlend*.68);
    return vec(leg.side * width, ankleHeight, leg.side * this.leadSide * stagger)
      .applyAxisAngle(UP, heading).add(actor.position);
  }

  landingPoint(actor, leg, support, timeLeft, switching) {
    const heading = actor.heading + clamp(actor.turnRate * timeLeft, -.32, .32);
    const point = this.neutral(actor, leg, heading);
    point.addScaledVector(actor.velocity, timeLeft + (switching ? .025 : .085));
    // Keep room for the planted sandal on reversals and tight circles.
    const separation = point.sub(support.planted).applyAxisAngle(UP, -heading);
    separation.x = leg.side * Math.max(.16, leg.side * separation.x);
    if (!switching) {
      const order = leg.side * this.leadSide;
      const gap = .085 - this.runBlend * .42;
      separation.z = order * clamp(order * separation.z, gap, .46 + this.runBlend*.16);
    }
    return separation.applyAxisAngle(UP, heading).add(support.planted);
  }

  begin(actor, leg, speed, follow, switching = false) {
    const support = actor.legs.find(other => other !== leg);
    const beat = .325 - .090*smooth(speed/.90) - .057*smooth((speed-.82)/.83);
    const load = beat*.16, travel = beat-load;
    this.step = { leg, support, follow, switching, start: leg.planted.clone(), rotation: leg.rotation,
      landingRotation: this.orientation(actor, leg), load, travel, elapsed: 0, paceScale: 1,
      initialSupport: this.supportSide };
    leg.target.copy(this.landingPoint(actor, leg, support, load + travel, switching));
  }

  update(actor, dt, requestedSpeed = 0) {
    if (actor.airborne) {
      this.reset(this.leadSide);
      for (const leg of actor.legs) { leg.swing = false; leg.roll = 0; leg.bank = 0; }
      return;
    }
    const speed = actor.velocity.length();
    const strideSpeed = Math.max(speed, requestedSpeed);
    this.runBlend = damp(this.runBlend,smooth((speed-1.21)/.44),12,dt);
    const [right,left] = actor.legs;
    const share = .5 + this.supportSide*.27;
    const supportX = right.planted.x + (left.planted.x-right.planted.x)*share - actor.position.x;
    const supportZ = right.planted.z + (left.planted.z-right.planted.z)*share - actor.position.z;
    const balance = supportX*Math.sin(actor.heading)+supportZ*Math.cos(actor.heading);
    this.supportDepth = damp(this.supportDepth,clamp(balance*.38,-.055,.055),11,dt);
    if (!this.step && !actor.jumpRequested) {
      const drift = actor.legs.map(leg => this.neutral(actor, leg).distanceTo(leg.planted)
        + .13 * Math.abs(angleDelta(leg.rotation, this.orientation(actor, leg))));
      const threshold = .095 - .042*smooth(speed/.72);
      if (this.gatherFoot && drift[actor.legs.indexOf(this.gatherFoot)] > threshold*.78) {
        this.begin(actor, this.gatherFoot, strideSpeed, true);
      } else if (this.switchQueued && this.runBlend < .35) {
        const oldLead = actor.legs.find(leg => leg.side === this.leadSide);
        this.leadSide *= -1;
        this.switchQueued = false;
        this.begin(actor, oldLead, strideSpeed, false, true);
      } else if (Math.max(...drift) > threshold) {
        const local = actor.velocity.clone().applyAxisAngle(UP, -actor.heading);
        let side = Math.abs(local.z) > Math.abs(local.x) ? this.leadSide*Math.sign(local.z) : Math.sign(local.x);
        if (speed < .10 || this.runBlend>.65) {
          side = drift[0] > drift[1] ? -1 : 1;
        }
        let next = actor.legs.find(leg => leg.side === side);
        // A small change of heading may leave only the rear foot out of
        // place. Replant that foot instead of repeatedly lifting the lead.
        if (drift[actor.legs.indexOf(next)] < threshold*.55) {
          next = actor.legs.find(leg => leg !== next);
        }
        this.begin(actor, next, strideSpeed, false);
      }
      this.gatherFoot = null;
    }
    if (!this.step) {
      this.supportSide = damp(this.supportSide, 0, 5, dt);
      this.landingLoad = damp(this.landingLoad, 0, 8, dt);
      return;
    }

    const s = this.step, leg = s.leg;
    // Shorten an already committed step if a sudden start or reversal puts
    // the support foot too far behind the hips. Release it before the IK
    // would have to drop the entire torso to maintain ground contact.
    const supportingReach = Math.hypot(s.support.planted.x - actor.position.x, s.support.planted.z - actor.position.z);
    const unloadReach = s.elapsed < s.load ? Math.hypot(leg.planted.x - actor.position.x, leg.planted.z - actor.position.z) : 0;
    const urgency = smooth((Math.max(supportingReach, unloadReach) - .31) / .16);
    s.paceScale = damp(s.paceScale, 1 + urgency * .50, 13, dt);
    s.elapsed += dt * s.paceScale;
    const t = clamp((s.elapsed - s.load) / s.travel, 0, 1);
    // Load the supporting leg first. The last third of the flight is committed
    // to a world-space landing point, including when the opponent is circling.
    const liftWeight = smooth(s.elapsed / (s.load + s.travel*.13));
    const support = s.initialSupport + (s.support.side-s.initialSupport)*liftWeight;
    const receive = smooth((t-.72)/.28);
    this.supportSide = damp(this.supportSide, support + (leg.side*.65-support)*receive, 12, dt);
    if (t < .67) {
      const remaining = s.load + s.travel - s.elapsed;
      const predicted = this.landingPoint(actor, leg, s.support, remaining, s.switching);
      leg.target.lerp(predicted, 1 - Math.exp(-12 * dt));
      s.landingRotation = this.orientation(actor, leg) + clamp(actor.turnRate * remaining, -.32, .32);
    }
    leg.swing = t > 0 && t < 1;
    leg.progress = t;
    // Release the heel before transporting the foot; finish its travel
    // just before it takes the weight. Both feet use the same swing profile.
    const swing = smooth((t-.075)/.86);
    leg.planted.lerpVectors(s.start, leg.target, swing);
    const travel = leg.target.clone().sub(s.start).applyAxisAngle(UP, -actor.heading);
    const toeOff = Math.sin(Math.PI * Math.min(t/.52, 1)) ** 2;
    const landing = Math.sin(Math.PI * clamp((t-.52)/.48, 0, 1)) ** 2;
    leg.roll = (toeOff - landing*.72) * clamp(travel.z*.68, -.18, .18);
    leg.bank = (landing-toeOff) * clamp(travel.x*.30, -.057, .057);
    const stride = travel.length();
    const pivot = Math.abs(angleDelta(s.rotation, s.landingRotation));
    const size = smooth((stride + .11*pivot)/.32);
    const clearance = .022 + .030*size + .019*this.runBlend;
    const lift = smooth(t/.44) * (1-smooth((t-.44)/.56));
    const soleLift = Math.max(.168 * leg.roll, -.061 * leg.roll) + .055 * Math.abs(leg.bank);
    leg.planted.y = ankleHeight + lift*clearance + soleLift;
    leg.rotation = s.rotation + angleDelta(s.rotation, s.landingRotation) * swing;
    const loadAtHeel = receive * Math.min(stride / .48, 1);
    this.landingLoad = damp(this.landingLoad, loadAtHeel, 13, dt);
    if (t === 1) {
      leg.roll = 0; leg.bank = 0; leg.planted.y = ankleHeight;
      this.gatherFoot = s.follow ? null : s.support;
      this.step = null;
    }
  }
}

import * as THREE from '../vendor/three.module.min.js';
import { DuelIntro } from './duel-intro.js';
import { LOOK } from './look.js';
import { vec } from './math.js';

export const reliefDrawDuration = 1.5;

export class GuardEntrance {
  constructor(actor, standbyStep=1/24, phaseOffset=0) {
    this.actor = actor;
    this.standbyStep=standbyStep;
    this.phaseOffset=phaseOffset;
    this.intro = new DuelIntro(actor);
    this.focus = vec();
    this.input = { move: vec(), heading: 0, aim: new THREE.Vector2(...LOOK.poses.enemy), weight: .45 };
  }

  reset(player, watchPost, heading = Math.atan2(player.position.x - watchPost.x, player.position.z - watchPost.z)) {
    this.phase = 'waiting';
    this.drawTime = 0;
    this.standbyTime = this.phaseOffset*this.standbyStep;
    this.actor.reset(watchPost, heading);
    this.actor.time+=this.phaseOffset*2;
    this.actor.aimX.reset(this.input.aim.x);
    this.actor.aimY.reset(this.input.aim.y);
    this.actor.lastAim.copy(this.input.aim);
    this.intro.alignWaitingStance(player.position);
    this.pose(1 / 120, player, 0);
  }

  begin(delay=0) {
    this.phase = 'drawing';
    this.drawTime = -delay;
  }

  pose(dt, player, progress) {
    const actor = this.actor;
    const dx = player.position.x - actor.position.x, dz = player.position.z - actor.position.z;
    if (dx * dx + dz * dz > .01) this.input.heading = Math.atan2(dx, dz);
    actor.gazeTarget = player.getGazePoint(this.focus);
    actor.update(dt, this.input);
    this.intro.update(dt, progress, this.focus);
  }

  update(dt, player) {
    if (this.phase === 'waiting') {
      this.standbyTime += dt;
      if (this.standbyTime >= this.standbyStep) {
        this.pose(this.standbyTime, player, 0);
        this.standbyTime = 0;
      }
    } else if (this.phase === 'drawing') {
      this.drawTime = Math.min(reliefDrawDuration, this.drawTime + dt);
      this.pose(dt, player, Math.max(0,this.drawTime) / reliefDrawDuration);
      if (this.drawTime === reliefDrawDuration)this.phase = 'active';
    }
  }
}

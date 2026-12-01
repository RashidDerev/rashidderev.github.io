import { MathUtils } from '../vendor/three.module.min.js';

// Use the actor's animation clock so a paused frame holds its eye pose.
export class BlinkCycle {
  reset() { this.next = undefined; }

  closure(time) {
    this.next ??= time + 1.9 + Math.random() * 2.7;
    const age = time - this.next;
    if (age >= .215) {
      this.next = time + 2.7 + Math.random() * 3.4;
      return 0;
    }
    return age < .070 ? MathUtils.smoothstep(age, 0, .070)
      : 1 - MathUtils.smoothstep(age, .086, .215);
  }
}

import { angleDelta, clamp } from './math.js';

// Mouse movement requests a facing, never an unlimited queue of revolutions.
export class FacingTurn {
  constructor() { this.reset(); }
  reset(heading=0) { this.heading=heading;this.target=heading;this.velocity=0;this.dragging=false;this.manual=false; }
  begin() { this.dragging=true; }
  drag(pixels) {
    if(!this.dragging||!pixels)return;
    if(!this.manual)this.target=this.heading;
    this.manual=true;
    this.target=this.heading+clamp(this.target-this.heading-pixels*.004,-Math.PI+.01,Math.PI-.01);
  }
  release() { this.dragging=false; }
  update(dt, focusHeading = null) {
    // Finish the requested turn after release. Resume tracking when the
    // opponent is already in front, without undoing a deliberate look away.
    if(this.manual&&!this.dragging&&focusHeading!==null&&Math.abs(this.target-this.heading)<.035
      &&Math.abs(angleDelta(this.target,focusHeading))<.18)this.manual=false;
    const tracking = !this.manual && focusHeading !== null;
    if (tracking) this.target = this.heading + angleDelta(this.heading, focusHeading);
    const delta=this.target-this.heading;
    const limit=tracking?2.7:1.45;
    const desired=clamp(delta*(tracking?16:9),-limit,limit);
    const acceleration=tracking?9:6;
    this.velocity+=clamp(desired-this.velocity,-acceleration*dt,acceleration*dt);
    let step=this.velocity*dt;
    if(Math.sign(step)===Math.sign(delta)&&Math.abs(step)>Math.abs(delta)) {step=delta;this.velocity=0;}
    this.heading+=step;
    if(Math.abs(this.target-this.heading)<.0001 && Math.abs(this.velocity)<.01){
      this.heading=this.target;this.velocity=0;
    }
    return this.heading;
  }
}

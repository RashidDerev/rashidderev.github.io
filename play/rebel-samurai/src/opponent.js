import * as THREE from '../vendor/three.module.min.js';
import { vec, clamp, smooth, angleDelta } from './math.js';
import { LOOK } from './look.js';
import { duelMove } from './duel-movement.js';
import { constrainToArena } from './bridge-space.js';

const up=vec(0,1,0);
const pose=(x,y)=>new THREE.Vector2(x,y);
// These are hand-control poses in animation space. The middle pose shapes
// each curve without forcing the hands to stop at another keyframe.
const attacks = [
  { lift:pose(-.88,.54), arc:pose(-.42,.69), finish:pose(.92,-.52), duration:.44, turn:-.90, rise:.62 },
  { lift:pose(.86,.57), arc:pose(.38,.65), finish:pose(-.90,-.53), duration:.45, turn:.94, rise:.60 },
  { lift:pose(-.98,.19), arc:pose(-.14,.56), finish:pose(.96,.06), duration:.41, turn:-1, rise:.28 },
  { lift:pose(.98,.17), arc:pose(.14,.37), finish:pose(-.97,-.23), duration:.42, turn:1, rise:.32 },
  { lift:pose(-.12,1), arc:pose(-.21,.73), finish:pose(.19,-.73), duration:.46, turn:-.54, rise:1 },
  { lift:pose(-.54,-.55), arc:pose(.12,-.34), finish:pose(.51,.45), duration:.36, turn:-.76, rise:-.38 },
  { lift:pose(.54,-.55), arc:pose(-.12,-.34), finish:pose(-.51,.45), duration:.36, turn:.76, rise:-.38 },
];

// Closest part of the visible lower blade to the space in front of the legs.
// Clip it to leg height first: the hilt and tip can be at very different levels.
function lowIntercept(base,tip) {
  let start=0,end=1;
  const dy=tip.y-base.y;
  if(Math.abs(dy)<.001) {
    if(base.y<.02||base.y>.86)return null;
  } else {
    const a=(.02-base.y)/dy,b=(.86-base.y)/dy;
    start=Math.max(0,Math.min(a,b));end=Math.min(1,Math.max(a,b));
    if(start>end)return null;
  }
  const dx=tip.x-base.x,dz=tip.z-base.z;
  const fraction=clamp((dx*-base.x+dz*(.48-base.z))/(dx*dx+dz*dz||1),start,end);
  const point=base.clone().lerp(tip,fraction);
  const gap=Math.hypot(point.x,(point.z-.48)*1.25);
  return gap<.70?{point,gap}:null;
}

export class Opponent {
  constructor(actor) {this.actor=actor;this.focusPoint=vec();this.reset();}
  reset() {
    this.time=0;this.phase='guard';this.elapsed=0;this.wait=.32;this.attack=0;
    this.firstMeasure=0;
    this.aim=new THREE.Vector2(...LOOK.poses.enemy);this.serial=0;this.paused=false;
    this.actor.aiStrokeId=0;this.actor.aiCutActive=false;
    this.reply=false;this.parryReply=null;
    this.longCut=false;
    this.retreatRange=1.60;this.recoveryTime=.32;this.recoveryTransfer=0;
    this.phaseStart=this.aim.clone();
    this.startTurn=0;this.startRise=0;this.startReach=0;
    this.restPose=this.aim.clone();
    this.lastFinish=pose(0,.13);
    this.lastTargetTip=null;this.lastTargetBase=null;this.parryCooldown=0;this.guard=null;
    this.lowRead=0;this.lowHabit=0;this.lastLow=-Infinity;this.lowDirection=0;
    this.lastSweepHit=null;
    this.stepSide=1;this.nextStepChoice=0;
    this.nextLeadChange=1.15;
    this.stats={attacks:0,guardAttempts:0,lowGuards:0,disengages:0};
  }

  nextAttack(fromLow=false) {
    return fromLow?(this.stepSide<0?5:6):this.serial%5;
  }

  nearestReply(fromLow) {
    if(fromLow)return this.nextAttack(true);
    const c=this.actor;
    const direction=c.tip.clone().sub(c.base).normalize().applyAxisAngle(up,-c.heading);
    const current=pose(clamp(Math.atan2(direction.x,direction.z)/1.68,-1,1),
      clamp((Math.asin(clamp(direction.y,-1,1))-.25)/1.48,-1,1));
    let best=this.nextAttack(),distance=Infinity;
    for(let i=0;i<5;i++){
      const index=(this.serial+i)%5;
      const repeat = this.stats.attacks > 0 && index === this.attack;
      const cost=attacks[index].lift.distanceToSquared(current) + (repeat ? .55 : 0) + (index===4 ? .28 : 0);
      if(cost<distance){best=index;distance=cost;}
    }
    return best;
  }

  prepareAttack(range,attack=this.nextAttack(),reply=false) {
    const fromRebound=this.phase==='deflected';
    this.phase='windup';this.elapsed=0;
    this.phaseStart.copy(this.aim);
    this.startTurn=this.actor.strokeTurn;this.startRise=this.actor.strokeRise;this.startReach=this.actor.strokeReach;
    this.attack=attack;this.reply=reply;
    // Count committed strokes; interrupted preparations cannot skip the
    // longer animation. Select it early enough to show the gathering motion.
    const beat=this.stats.attacks%3;
    this.longCut=range>1.18 && (beat===0 || (range>1.56 && beat===2));
    if(reply)this.parryCooldown=Math.max(this.parryCooldown,fromRebound ? .065 : .105);
    this.serial++;
  }

  settleStance() {
    if(this.time<this.nextLeadChange)return;
    this.actor.footwork.changeLead();
    this.nextLeadChange=this.time+1.65+.25*(this.stats.attacks%3);
  }

  prepareRecovery(range, makeSpace) {
    this.phase='recover';this.elapsed=0;this.phaseStart.copy(this.aim);
    this.startTurn=this.actor.strokeTurn;this.startRise=this.actor.strokeRise;this.startReach=this.actor.strokeReach;
    this.recoveryTransfer=this.actor.weightTransfer.value;
    this.recoveryTime=makeSpace ? .53 : .30;
    this.retreatRange=clamp(range+(makeSpace ? .44 : .18),1.52,1.94);
  }

  observeHit(attacker,point,axis) {
    const {x,y}=axis;
    if(Math.abs(x)<.06 || Math.abs(x)<1.65*Math.abs(y))return;
    const facing=Math.cos(attacker.heading-this.actor.heading);
    if(Math.abs(facing)<.40)return;
    this.lastSweepHit={time:this.time,exitSide:Math.sign(x*facing),
      height:clamp(point[1]-this.actor.position.y,.20,1.94),prepared:false};
  }

  upperIntercept(target,tipVelocity,baseVelocity,x=0,y=1.33,z=.76,lead=.115-.085*this.actor.guardBlend) {
    // Aim across the incoming segment in reachable space. Keep the depth:
    // two blades at the same screen coordinates can still be a metre apart.
    // Once the guard is up it only needs to lead its remaining tracking lag.
    const forecast=(point,velocity)=>point.clone()
      .add(velocity.clone().multiplyScalar(lead).clampLength(0,.45))
      .sub(this.actor.position).applyAxisAngle(up,-this.actor.heading);
    const base=forecast(target.base,baseVelocity),tip=forecast(target.tip,tipVelocity);
    const span=tip.clone().sub(base);
    const along=clamp(((x-base.x)*span.x+(y-base.y)*span.y*.28+(z-base.z)*span.z)
      /(span.x*span.x+span.y*span.y*.28+span.z*span.z||1),.05,1);
    return base.addScaledVector(span,along);
  }

  readReturnSweep(target,range,tipVelocity,baseVelocity) {
    const hit=this.lastSweepHit, c=this.actor;
    if(!hit || this.time-hit.time>2.8 || range>2.2 || target.bladeBind || target.swordDropped)return null;
    const motion=tipVelocity.clone().sub(target.velocity).applyAxisAngle(up,-c.heading);
    // Read the visible blade as it comes back in, including a second
    // attempt from the original side. Ignore the outgoing follow-through.
    const tip=target.tip.clone().sub(c.position).applyAxisAngle(up,-c.heading);
    const incoming=Math.abs(motion.x)>1.05 && Math.abs(motion.x)>1.25*Math.abs(motion.y)
      && Math.abs(target.aimX.velocity)>1.25*Math.abs(target.aimY.velocity) && tip.x*motion.x<0;
    const entrySide=incoming?-Math.sign(motion.x):hit.exitSide;
    let point=vec(entrySide*.34,hit.height,.60);
    if(incoming){
      const lead=.11-.075*c.guardBlend;
      const crossing=this.upperIntercept(target,tipVelocity,baseVelocity,point.x,point.y,point.z,lead);
      if(Math.abs(crossing.y-hit.height)>.35 || Math.abs(crossing.x-point.x)>.56 || crossing.z<.16 || crossing.z>1.26)return null;
      point=crossing;
    }else if(hit.prepared || this.time-hit.time>.50)return null;
    const low=point.y<.78;
    return {kind:low?'low':'side',side:clamp(point.x,-.34,.34),mirror:entrySide>0,
      height:point.y,depth:clamp(point.z,.40,.83),contact:low?null:point,sweepGuard:true};
  }

  observeLow(dt,target,range,tipVelocity,baseVelocity) {
    this.lowHabit*=Math.exp(-dt*.77);
    let intercept=null,lateralSpeed=0;
    if(range<2.25&&!target.bladeBind&&!target.swordDropped&&target.swingSpeed>1.55&&target.hurtTime<.20) {
      const toLocal=point=>point.clone().sub(this.actor.position).applyAxisAngle(up,-this.actor.heading);
      const base=toLocal(target.base),tip=toLocal(target.tip);
      const tipLead=tipVelocity.clone().applyAxisAngle(up,-this.actor.heading).multiplyScalar(.075).clampLength(0,.48);
      const baseLead=baseVelocity.clone().applyAxisAngle(up,-this.actor.heading).multiplyScalar(.075).clampLength(0,.19);
      lateralSpeed=tipLead.x/.075;
      if(tipLead.lengthSq()+baseLead.lengthSq()>.003) {
        const current=lowIntercept(base,tip);
        const next=lowIntercept(base.add(baseLead),tip.add(tipLead));
        intercept=next&&(!current||next.gap<current.gap)?next:current;
      }
    }
    this.lowRead=clamp(this.lowRead+(intercept?dt:-dt*1.7),0,.16);
    if(!intercept)return null;
    // Remember distinct visible sweeps, rather than counting frames of one cut.
    const direction=Math.abs(lateralSpeed)>1.1?Math.sign(lateralSpeed):0;
    const gap=this.time-this.lastLow;
    if(gap>.48||(direction&&direction!==this.lowDirection&&gap>.11)) {
      this.lowHabit=Math.min(1,this.lowHabit+.39);
      this.lastLow=this.time;this.lowDirection=direction;
    }
    const x=intercept.point.x;
    const side=Math.abs(x)>.10?x:(direction?-direction*.17:x);
    return {kind:'low',height:clamp(intercept.point.y,.16,.78),side:clamp(side,-.34,.34),
      depth:clamp(intercept.point.z,.40,.83)};
  }

  escapeDirection(heading) {
    const {position,arena}=this.actor;
    const preferred=duelMove(-1,.20*this.stepSide,heading);
    const freeTravel=direction=>{
      const point=position.clone().addScaledVector(direction,.52);
      constrainToArena(point,null,arena);
      return point.sub(position).dot(direction);
    };
    if(freeTravel(preferred)>.46)return preferred;
    const left=duelMove(-.20,this.stepSide,heading),right=duelMove(-.20,-this.stepSide,heading);
    return freeTravel(left)+.015>=freeTravel(right)?left:right;
  }

  update(dt,target) {
    const c=this.actor;this.time+=dt;this.elapsed+=dt;this.parryCooldown=Math.max(0,this.parryCooldown-dt);
    c.aiCutActive=false;
    c.gazeTarget=c.isOut?null:target.getGazePoint(this.focusPoint);
    const delta=target.position.clone().sub(c.position),range=delta.length(),heading=Math.atan2(delta.x,delta.z),move=vec();
    const tipVelocity=this.lastTargetTip?target.tip.clone().sub(this.lastTargetTip).divideScalar(Math.max(.001,dt)):vec();
    const baseVelocity=this.lastTargetBase?target.base.clone().sub(this.lastTargetBase).divideScalar(Math.max(.001,dt)):vec();
    this.lastTargetTip=target.tip.clone();this.lastTargetBase=target.base.clone();
    if(this.paused||target.isOut||c.isOut){
      let restHeading=c.heading;
      if(c.gazeTarget){
        const dx=c.gazeTarget.x-c.position.x,dz=c.gazeTarget.z-c.position.z;
        const bearing=Math.hypot(dx,dz)>.18?Math.atan2(dx,dz):c.heading;
        const offset=angleDelta(c.heading,bearing);
        // The eyes and neck lead. Turn in place only when the target would
        // otherwise move past the comfortable range of the neck.
        restHeading+=offset-clamp(offset,-.62,.62);
      }
      c.update(dt,{move,heading:restHeading,aim:this.aim,weight:.5});return;
    }
    // Read closing speed as well as distance so the defender can start
    // moving before the attacker's body occupies the space needed to animate.
    const closing=range>.001 ? (c.velocity.dot(delta)-target.velocity.dot(delta))/range : 0;
    const pressure=smooth((1.46-range+.16*clamp(closing,0,1.9))/.39);
    const advancePose=input=>{
      if(pressure>0){
        input.move.multiplyScalar(input.speed).lerp(this.escapeDirection(heading).multiplyScalar(1.83),pressure);
        input.speed=1;
      }
      c.update(dt,input);
    };
    const low=this.observeLow(dt,target,range,tipVelocity,baseVelocity);
    const lowReady=low&&this.lowRead>.060-.030*this.lowHabit;
    const learned=this.readReturnSweep(target,range,tipVelocity,baseVelocity);
    const recentSweep=this.lastSweepHit && this.time-this.lastSweepHit.time<.24;
    const flinch=recentSweep ? .105 : lowReady&&this.lowHabit>.55 ? .14 : .23;
    const earlyPain=c.hurtTime>0&&c.hurtDuration-c.hurtTime<flinch;
    if(earlyPain) {
      this.phase='hurt';this.elapsed=0;this.aim.lerp(new THREE.Vector2(0,-.1),1-Math.exp(-8*dt));
      const legPressure=this.lowHabit>.48&&c.hurtZone.endsWith('_leg')&&range<1.55;
      if(legPressure)move.copy(duelMove(-.76,this.stepSide*.79,heading));
      const cover=legPressure&&c.lowGuardBlend>.18&&this.guard?.kind==='low'?this.guard:null;
      advancePose({move,heading:c.heading,aim:this.aim,weight:.5,speed:legPressure?1.52:.7,guard:cover});return;
    }
    if(c.bladeBind) {
      const bind=c.bladeBind;
      if(this.phase!=='deflected'){
        this.phase='deflected';this.elapsed=0;this.stats.disengages++;this.settleStance();
      }
      const pull=bind.axis.lengthSq()>.01?bind.axis.clone().multiplyScalar(-.48):new THREE.Vector2(.36,.24);
      this.aim.copy(bind.controlAt).addScaledVector(pull,smooth(bind.age/.10));
      const lowRebound=this.guard?.kind==='low'&&this.lowHabit>.27;
      if(lowRebound&&range<1.75)move.copy(duelMove(-.69,this.stepSide*.76,heading));
      else if(range<1.72)move.copy(duelMove(-.64,this.stepSide*.16,heading));
      advancePose({move,heading:c.heading,aim:this.aim,weight:.45,speed:lowRebound?1.52:.84});return;
    }
    if(this.phase==='deflected'){
      this.prepareAttack(range,this.nearestReply(this.guard?.kind==='low'&&this.lowHabit>.27),true);
    }
    const canSeeBlade=range<2.28&&target.hurtTime<.20&&!target.bladeBind&&!target.swordDropped;
    const intercept=canSeeBlade?this.upperIntercept(target,tipVelocity,baseVelocity):null;
    const inReach=intercept&&intercept.z>.23&&intercept.z<1.17&&Math.abs(intercept.x)<.72&&intercept.y>.75&&intercept.y<2.15;
    const movingBlade=canSeeBlade && target.swingSpeed>1.05 && Math.hypot(target.aimX.velocity,target.aimY.velocity)>.54;
    const approachingLane=intercept && intercept.z>.10 && intercept.z<1.68 && Math.abs(intercept.x)<1.06 && intercept.y>.65;
    const upperThreat=!lowReady && movingBlade && approachingLane;
    const canReadLow=this.phase!=='cut'&&(this.phase!=='windup'||(this.attack<5&&this.elapsed<.18+this.lowHabit*.07));
    const changeLevel=this.phase==='parry'&&this.guard?.kind!=='low'&&this.elapsed>.075;
    if(learned && this.phase!=='cut' && (this.phase!=='windup'||this.elapsed<.13)
      && (this.phase==='parry' || this.parryCooldown<=0 || this.phase==='hurt')){
      if(this.phase!=='parry'){
        this.phase='parry';this.elapsed=0;this.parryReply=null;this.stats.guardAttempts++;
        if(learned.kind==='low')this.stats.lowGuards++;
      }
      this.guard=learned;this.lastSweepHit.prepared=true;
    } else if(lowReady&&canReadLow&&(changeLevel||(this.phase!=='parry'&&this.parryCooldown<=0))) {
      this.guard=low;this.phase='parry';this.elapsed=0;
      this.parryReply=null;
      if(this.time>=this.nextStepChoice){
        this.stepSide=Math.sign(low.side)||1;this.nextStepChoice=this.time+.8;
      }
      this.stats.guardAttempts++;this.stats.lowGuards++;this.parryCooldown=.24;
    } else if(upperThreat&&this.parryCooldown<=0&&this.phase!=='parry'&&this.phase!=='cut'
      &&(this.phase!=='windup'||this.elapsed<(this.reply ? .11 : .26))) {
      const sweep = tipVelocity.clone().sub(target.velocity).applyAxisAngle(up, -c.heading);
      const across = Math.abs(sweep.y) > Math.abs(sweep.x)*.9 || intercept.y>1.70;
      // Pick the side the cut is arriving from. The tip can already have
      // crossed the centre by the time the forecast reaches the guard.
      const entry = intercept.x - clamp(sweep.x*.085, -.48, .48);
      this.guard={kind:across?'cross':'side',height:clamp(intercept.y-.05,.78,1.7),
        side:clamp(intercept.x,-.32,.32),mirror:entry>0,contact:intercept};
      this.parryReply=null;
      this.phase='parry';this.elapsed=0;this.stats.guardAttempts++;this.parryCooldown=.20;
    }
    if(this.phase==='parry') {
      const guardingLow=this.guard.kind==='low';
      const guardDuration=this.guard.sweepGuard ? .39 : guardingLow ? .23+this.lowHabit*.12 : (movingBlade&&inReach ? .33 : .23);
      // Carry the pose underneath the guard towards its eventual exit. Removing
      // the guard no longer pulls both hands through an unrelated neutral pose.
      const anticipation=smooth(this.elapsed/guardDuration);
      if(this.elapsed>=.10){
        this.parryReply??=this.nearestReply(guardingLow&&this.lowHabit>.55&&this.stats.lowGuards%2===0);
        this.aim.lerp(attacks[this.parryReply].lift,1-Math.exp(-6*anticipation*dt));
      }
      if(guardingLow){
        if(low){
          const follow=1-Math.exp(-8*dt);
          this.guard.side+=(low.side-this.guard.side)*follow;
          this.guard.height+=(low.height-this.guard.height)*follow;
          this.guard.depth+=(low.depth-this.guard.depth)*follow;
        }
        const close=clamp((1.92-range)*2.1,0,1);
        move.copy(duelMove(-close,this.stepSide*close*(.32+this.lowHabit*.49),heading));
      }
      else {
        if(!this.guard.sweepGuard&&movingBlade&&approachingLane){
          this.guard.contact=intercept;
          const motion=tipVelocity.clone().sub(target.velocity).applyAxisAngle(up,-c.heading);
          const incomingX=intercept.x-clamp(motion.x*.085,-.48,.48);
          if(Math.abs(incomingX)>.24 && incomingX*motion.x<-.27)this.guard.mirror=incomingX>0;
        }
        // Meet the opposing blade before the two bodies crowd each other.
        move.copy(duelMove(clamp((range-1.56)*2.8,-.78,.58),this.stepSide*.10,heading));
      }
      advancePose({move,heading,aim:this.aim,weight:.4,guard:this.guard,speed:guardingLow?1.46:.84});
      if(this.elapsed>guardDuration)this.prepareAttack(range,this.parryReply ?? this.nextAttack(),true);
      return;
    }
    if(c.hurtTime>.10) {
      this.phase='hurt';this.elapsed=0;this.aim.lerp(new THREE.Vector2(0,.02),1-Math.exp(-9*dt));
      if(this.lowHabit>.50&&range<1.55)move.copy(duelMove(-.76,this.stepSide*.79,heading));
      advancePose({move,heading,aim:this.aim,weight:.5,speed:1.40});return;
    }
    if(this.phase==='hurt')this.prepareRecovery(range,true);
    // Between exchanges the feet can still adjust while the hands keep
    // a quiet, slightly asymmetric pose inherited from the previous stroke.
    this.restPose.set(this.lastFinish.x*.48+Math.sin(this.time*1.6)*.035,
      .13+(this.lastFinish.y-.13)*.25+Math.sin(this.time*1.8)*.025);
    let transfer=0,bodyTurn=0,bodyRise=0,bodyReach=0;
    if(this.phase==='guard') {
      this.aim.lerp(this.restPose,1-Math.exp(-8*dt));
      const advance = clamp((range - 1.65) * 2.4, -.72, 1);
      const arc = Math.sin(this.time * .81 + .7) * .36 * (1-smooth((range-2.05)/1.15));
      move.copy(duelMove(advance, arc, heading));
      // Count the first ready beat from arrival; a long approach should
      // not spend it before the unarmoured opponent can see the first swing.
      if(range<1.91)this.firstMeasure+=dt;
      const ready=this.serial>0 || c.rank!=='samurai' || this.firstMeasure>.22;
      if(ready && this.elapsed>this.wait && range<1.91)this.prepareAttack(range);
    } else if(this.phase==='windup') {
      const duration=this.reply ? .24 : .40;
      const beat=this.elapsed/duration, load=smooth(beat/.88);
      const moveBody=smooth(beat/.70);
      bodyTurn=THREE.MathUtils.lerp(this.startTurn,attacks[this.attack].turn,moveBody);
      bodyRise=THREE.MathUtils.lerp(this.startRise,attacks[this.attack].rise,moveBody);
      bodyReach=THREE.MathUtils.lerp(this.startReach,this.longCut ? .66 : 0,smooth((beat-.12)/.78));
      this.aim.lerpVectors(this.phaseStart,attacks[this.attack].lift,load);
      transfer=-.68*load;
      if(this.attack>=5&&range<1.5)move.copy(duelMove(-.45,this.stepSide*.60,heading));
      else move.copy(duelMove(clamp((range-1.55)*2.5,-.45,.66),0,heading));
      if(this.elapsed>=duration){
        this.phase='cut';this.elapsed=0;
        this.stats.attacks=++c.aiStrokeId;
      }
    } else if(this.phase==='cut') {
      const {lift,arc,finish,duration,turn,rise}=attacks[this.attack];
      const cutTime=duration*(this.reply ? .90 : 1)+(this.longCut ? .08 : 0);
      const beat=clamp(this.elapsed/cutTime,0,1);
      const drive=smooth(beat/.80);
      bodyTurn=turn*(1-1.87*drive);
      bodyRise=THREE.MathUtils.lerp(rise,rise<0 ? .38 : -.64,drive);
      bodyReach=this.longCut ? .66+.34*smooth(beat/.26)-.43*smooth((beat-.76)/.24)
        : .40*Math.sin(Math.PI*beat);
      const t=smooth((beat-.045)/.92), u=1-t;
      transfer=-.68+1.62*smooth(beat/.74);
      c.aiCutActive=beat>.09;
      this.aim.copy(lift).multiplyScalar(u*u).addScaledVector(arc,2*u*t).addScaledVector(finish,t*t);
      const advance=clamp((range-(this.longCut ? 1.45 : 1.29))*3.0,0,1)*(.40+.65*Math.sin(Math.PI*beat));
      move.copy(duelMove(advance,0,heading));
      if(beat>=1){
        this.lastFinish.copy(finish);
        this.settleStance();
        this.prepareRecovery(range,this.serial%2===0||range<1.18);
      }
    } else {
      const beat=this.elapsed/this.recoveryTime;
      const settle=smooth(beat);
      transfer=this.recoveryTransfer*(1-settle);
      bodyTurn=this.startTurn*(1-settle);bodyRise=this.startRise*(1-settle);
      bodyReach=this.startReach*(1-settle);
      // Let the body take up the remaining motion while the hands briefly
      // finish the gesture, then fold the arms back towards the next stance.
      this.aim.lerpVectors(this.phaseStart,this.restPose,smooth((beat-.16)/.84));
      const retreat=clamp((this.retreatRange-range)*3,0,.92);
      move.copy(duelMove(-retreat,this.stepSide*retreat*.24,heading));
      if(this.elapsed>=this.recoveryTime){
        this.phase='guard';this.elapsed=0;this.wait=.08+(this.serial%3)*.045;
        this.stepSide*=-1;
      }
    }
    const approach = (c.rank==='imperial' ? 1 : .5)*smooth((range-2.30)/2.5);
    const speed = this.phase === 'guard' ? .92+approach : 1.13;
    advancePose({move,heading,orbitCenter:this.phase==='guard'?target.position:null,aim:this.aim,weight:.45,speed,
      transfer,bodyTurn,bodyRise,bodyReach});
  }
}

import * as THREE from '../vendor/three.module.min.js';
import { vec, clamp,freshBladeGesture } from './math.js';

// Closest points on finite line segments, including zero-length capsules.
export function closestSegments(p0,p1,q0,q1) {
  const d1=p1.clone().sub(p0),d2=q1.clone().sub(q0),r=p0.clone().sub(q0);
  const a=d1.lengthSq(),e=d2.lengthSq(),f=d2.dot(r);let s=0,t=0;
  if(a<1e-10&&e<1e-10)return {a:p0.clone(),b:q0.clone(),distance:p0.distanceTo(q0),s:0,t:0};
  if(a<1e-10)t=clamp(f/e,0,1);
  else {const c=d1.dot(r);if(e<1e-10)s=clamp(-c/a,0,1);else {const b=d1.dot(d2),denom=a*e-b*b;s=denom>1e-10?clamp((b*f-c*e)/denom,0,1):0;t=(b*s+f)/e;if(t<0){t=0;s=clamp(-c/a,0,1);}else if(t>1){t=1;s=clamp((b-c)/a,0,1);}}}
  const pa=p0.clone().addScaledVector(d1,s),pb=q0.clone().addScaledVector(d2,t);
  return {a:pa,b:pb,distance:pa.distanceTo(pb),s,t};
}

// Deliberately game rules, not medical injury predictions.
export function injuryFor(zone,speed,excursion=0) {
  // Excursion is measured in normalized aim coordinates. A short flick can
  // move the tip quickly, so contact speed alone cannot grade a full swing.
  const fullSwing = excursion >= .80;
  speed = clamp(speed, 0, Math.min(28, 2.5 + Math.max(0, excursion - .18) * 13));
  const multiplier={head:2.4,neck:2.9,torso:1.15,right_arm:.62,left_arm:.62,right_leg:.72,left_leg:.72}[zone]||1;
  const damage=Math.min(zone.endsWith('_leg')?36:zone.endsWith('_arm')?32:Infinity,(1.6+Math.pow(speed,1.28)*2.1)*multiplier);
  const sever=fullSwing && speed>({head:8.6,right_arm:7.9,left_arm:7.9,right_leg:8.4,left_leg:8.4}[zone]??Infinity);
  const fatal=fullSwing && ((zone==='neck'&&speed>5.8)||(zone==='head'&&speed>7.5)||(zone==='torso'&&speed>10.0));
  return {speed,damage,sever,fatal,severity:clamp(speed/7,.10,2),bleed:sever?2.6:clamp(speed*.11,.08,1.2)};
}

// Net displacement within one recent, continuous sweep. A reversal discards
// its predecessor. A sampled mouse input may arrive several frames ahead of
// the blade spring, so only that window permits a brief held endpoint.
class AimWindow {
  constructor(point) {
    this.last = point.clone();
    this.delta = new THREE.Vector2();
    this.axis = new THREE.Vector2();
    this.samples = [];
    this.lastMotion = -Infinity;
  }
  measure(point, time, dt, blocked, holdTime) {
    this.delta.subVectors(point, this.last);
    const length = this.delta.length();
    if (blocked) {
      this.samples.length = 0;
    } else if (length > Math.max(.0001, dt * .65)) {
      if (this.delta.dot(this.axis) < 0) this.samples.length = 0;
      if (!this.samples.length) this.samples.push({ time: time - dt, point: this.last.clone() });
      this.samples.push({ time, point: point.clone() });
      this.axis.copy(this.delta).divideScalar(length);
      this.lastMotion = time;
    } else if (time - this.lastMotion > holdTime) {
      this.samples.length = 0;
    }
    this.last.copy(point);
    while (this.samples.length && time - this.samples[0].time > .26) this.samples.shift();
    return this.samples.length ? point.distanceTo(this.samples[0].point) : 0;
  }
}

export class DuelCombat {
  constructor(player,enemy,effects,audio,onEvent=()=>{}) {
    this.actors=[player,enemy];this.effects=effects;this.audio=audio;this.onEvent=onEvent;
    this.time=0;this.previous=new Map();this.cooldowns=new Map();this.clashCooldown=0;this.contacts=new Set();
    this.stats={clashes:0,pressures:0,hits:0,severs:0};this.lastEvent=null;
    this.attacks=new Map();
    this.bladesTouching=false;this.bladeContact=null;
  }
  setOpponent(enemy) {
    this.actors[1]=enemy;
    this.previous.clear();this.cooldowns.clear();this.contacts.clear();this.attacks.clear();
    this.clashCooldown=0;this.bladesTouching=false;this.bladeContact=null;this.lastEvent=null;
  }
  reset(enemy=this.actors[1]) {
    this.setOpponent(enemy);
    this.time=0;this.stats={clashes:0,pressures:0,hits:0,severs:0};
  }
  attackState(actor) {
    if(!this.attacks.has(actor))this.attacks.set(actor,{
      spent:false,parried:false,freshQueued:false,controlAt:new THREE.Vector2(),lastHit:-10,quiet:0,axis:new THREE.Vector2(),reversed:0,
      bladeAim:new AimWindow(new THREE.Vector2(actor.aimX.value,actor.aimY.value)),
      control:new AimWindow(actor.controlAim || actor.lastAim),excursion:0,
    });
    return this.attacks.get(actor);
  }
  updateAttack(actor,dt) {
    const state=this.attackState(actor),aim=new THREE.Vector2(actor.aimX.value,actor.aimY.value),motion=new THREE.Vector2(actor.aimX.velocity,actor.aimY.velocity);
    const blocked = actor.isOut || actor.bladeBind || actor.bladePressureTime > 0 || actor.parryTime > 0 || actor.hurtTime > .10 || actor.guardRequest;
    const bladeTravel = state.bladeAim.measure(aim, this.time, dt, blocked, 0);
    const inputTravel = state.control.measure(actor.controlAim || actor.lastAim, this.time, dt, blocked, .22);
    state.excursion = Math.min(bladeTravel, inputTravel);
    const delta = state.bladeAim.delta;
    state.quiet=motion.length()<.35?state.quiet+dt:0;
    if(!state.spent)return;
    if(state.parried) {
      if(actor.aiStrokeId!==undefined){
        // Recoil also moves the AI's aim backwards. Only a newly committed
        // stroke after separation can rearm it, never that automatic motion.
        if(this.bladeContact||blocked)state.parriedStrokeId=actor.aiStrokeId;
        state.freshQueued=actor.aiStrokeId!==state.parriedStrokeId;
      }else{
        const movement=state.control.last.clone().sub(state.controlAt);
        state.freshQueued ||= freshBladeGesture(movement,state.axis);
      }
      // The bounce itself cannot rearm the stopped stroke. A new mouse gesture
      // can be queued during recoil and starts as soon as the short recoil ends.
      if(state.freshQueued&&!this.bladeContact&&!blocked&&this.time-state.lastHit>.12){
        state.parried=false;state.spent=false;state.freshQueued=false;
        if(actor.controlAim)state.control.lastMotion=this.time;
      }
      return;
    }
    if(actor.aiStrokeId!==undefined) {
      if(actor.aiCutActive && actor.aiStrokeId!==state.hitStrokeId && !blocked)state.spent=false;
      return;
    }
    state.reversed+=Math.max(0,-delta.dot(state.axis));
    const elapsed=this.time-state.lastHit;
    const reverse=elapsed>.22&&state.reversed>.32&&motion.length()>.65&&motion.clone().normalize().dot(state.axis)<-.4;
    if(reverse||(elapsed>.42&&state.quiet>.16)){state.spent=false;state.reversed=0;}
  }
  canStrike(actor) {
    return actor.aiCutActive!==false && !this.bladeContact && !actor.isOut && !actor.swordDropped
      && !actor.bladeBind && !actor.guardRequest && actor.bladePressureTime<=0
      && actor.parryTime<=0 && actor.hurtTime<=.10 && !this.attackState(actor).spent;
  }
  snapshot(actor) { return {base:actor.base.clone(),tip:actor.tip.clone(),position:actor.sword.position.clone(),quaternion:actor.sword.quaternion.clone(),volumes:actor.hitVolumes()}; }
  blockStroke(actor) {
    const state=this.attackState(actor);
    state.spent=true;state.parried=true;state.freshQueued=false;state.lastHit=this.time;
    state.parriedStrokeId=actor.aiStrokeId;
    state.controlAt.copy(actor.controlAim || actor.lastAim);
    if(actor.controlAim)state.axis.copy(state.control.axis);
    else state.axis.set(actor.aimX.velocity,actor.aimY.velocity).normalize();
    state.quiet=0;state.reversed=0;
  }
  parry(actor,pose,away,normal,power) {
    const axis=new THREE.Vector2(actor.aimX.velocity,actor.aimY.velocity);
    if(axis.lengthSq()>.01)axis.normalize();
    this.blockStroke(actor);
    actor.react(away,clamp(.14+power*.34,.16,.78),true);actor.bindBlade(pose,axis,away,normal,power);
  }
  emit(event,axis) {this.lastEvent={...event,time:this.time};this.onEvent(this.lastEvent,axis);}

  resolveBlades(previous,snapshots,samples,dt) {
    const [player,enemy]=this.actors;
    if(this.actors.some(a=>a.isOut||a.swordDropped)){this.bladeContact=null;return false;}
    let hit=null,lastClear=null;
    const travel=snapshots.reduce((sum,s,j)=>sum+Math.max(s.base.distanceTo(previous[j].base),s.tip.distanceTo(previous[j].tip)),0);
    const count=Math.max(samples,Math.min(64,Math.ceil(travel/.018)));
    for(let i=0;i<=count;i++) {
      const t=i/count,blades=snapshots.map((s,j)=>({base:previous[j].base.clone().lerp(s.base,t),tip:previous[j].tip.clone().lerp(s.tip,t)}));
      const c=closestSegments(blades[0].base,blades[0].tip,blades[1].base,blades[1].tip);
      if(c.distance<.043){hit={c,t,normal:lastClear?.a.clone().sub(lastClear.b)};break;}
      lastClear=c;
    }
    const end=closestSegments(player.base,player.tip,enemy.base,enemy.tip);
    const maintained=this.bladeContact?.mode==='pressure'&&end.distance<.060;
    if(!hit&&!maintained) {
      if(this.bladeContact){
        this.bladeContact.clearTime=end.distance>.060?this.bladeContact.clearTime+dt:0;
        if(end.distance>.18||this.bladeContact.clearTime>.04)this.bladeContact=null;
      }
      return Boolean(this.bladeContact);
    }
    const c=hit?.c||end,direction=enemy.position.clone().sub(player.position).normalize();
    const velocity=(side,fraction)=>snapshots[side].base.clone().lerp(snapshots[side].tip,fraction).sub(previous[side].base.clone().lerp(previous[side].tip,fraction)).divideScalar(Math.max(.001,dt));
    const relative=velocity(0,c.s).sub(velocity(1,c.t));
    let normal=this.bladeContact?.normal.clone()||hit?.normal||c.a.clone().sub(c.b);
    if(normal.lengthSq()<1e-7) {
      normal=player.tip.clone().sub(player.base).cross(enemy.tip.clone().sub(enemy.base));
      if(normal.lengthSq()<1e-7)normal.copy(direction).negate();
      if(normal.dot(relative.lengthSq()>.0001 ? relative : direction)>0)normal.negate();
    }
    normal.normalize();
    const normalSpeed=relative.dot(normal);
    const closing=Math.max(0,-normalSpeed);
    const sliding=Math.sqrt(Math.max(0,relative.lengthSq()-normalSpeed*normalSpeed));
    const impact=closing+Math.min(sliding,5)*.26;
    // A moving guard can strike steel even with the cursor still. Measure
    // the contact itself; a held bind or its return cannot ring repeatedly.
    const available=this.actors.every(a=>!a.bladeBind)
      && this.actors.some(a=>a.hurtTime<=.1&&!this.attackState(a).spent);
    const newImpact=!this.bladeContact&&hit&&available&&impact>.25&&normalSpeed<.08;
    // Count an incoming cut from either fighter. A still defender does not
    // have to produce a second mouse gesture to make the impact rebound.
    const striking=newImpact && this.actors.some(a=>!this.attackState(a).spent &&
      (a.aiCutActive===true || (a.aiCutActive===undefined && Math.hypot(a.aimX.velocity,a.aimY.velocity)>.75)));
    const strokeImpact=striking && relative.lengthSq()>.80 && impact>.42;
    const power=clamp(impact/4.7,strokeImpact ? .25 : .085,2);
    if(newImpact&&this.clashCooldown<=0){
      this.clashCooldown=.10;this.stats.clashes++;
      const point=c.a.clone().lerp(c.b,.5);
      this.effects.clash(point,normal,power);this.audio.clang(power);
      this.emit({type:'clash',point:point.toArray(),power});
    }
    if(newImpact && (strokeImpact || (closing>.42&&impact>.90))) {
      for(let side=0;side<2;side++) {
        const pose={position:previous[side].position.clone().lerp(snapshots[side].position,hit.t),quaternion:previous[side].quaternion.clone().slerp(snapshots[side].quaternion,hit.t)};
        pose.position.addScaledVector(normal,(side===0?1:-1)*Math.max(.001,(.046-c.distance)*.5));
        this.parry(this.actors[side],pose,side===0?direction.clone().negate():direction.clone(),normal.clone().multiplyScalar(side===0?1:-1),power);
      }
      this.bladeContact={mode:'rebound',normal,clearTime:0};
      return true;
    }
    // Ignore the swept starting point while the existing rebound moves apart.
    if(this.bladeContact?.mode==='rebound'&&end.a.clone().sub(end.b).dot(normal)>.060)return true;
    if(this.bladeContact?.mode!=='pressure') {
      this.stats.pressures++;
      // Rebound can settle directly into pressure. Keep the original
      // gesture for that contact, and consume both strokes on a new one.
      if(!this.bladeContact)for(const actor of this.actors)this.blockStroke(actor);
    }
    this.bladeContact={mode:'pressure',normal,clearTime:0};
    // Non-bouncy positional constraint. Keep the contact side stable, allow
    // tangential sliding, and share the displacement between both held swords.
    for(let i=0;i<12;i++) {
      const closest=closestSegments(player.base,player.tip,enemy.base,enemy.tip);
      const depth=.047-closest.a.clone().sub(closest.b).dot(normal);
      if(depth<=.0002)break;
      player.pushBlade(normal.clone().multiplyScalar(depth*.5));
      enemy.pushBlade(normal.clone().multiplyScalar(-depth*.5));
    }
    player.bladePressureTime=enemy.bladePressureTime=.05;
    return true;
  }

  step(dt, bladesActive=true, updatePlayer=true) {
    this.time+=dt;this.clashCooldown-=dt;
    for(const actor of this.actors) {
      // In a paired wave the other duel shares the player's gesture, wound and sound state.
      if(actor===this.actors[0]&&!updatePlayer)continue;
      if(bladesActive)this.updateAttack(actor,dt);
      for(const wound of actor.wounds) {
        wound.age+=dt;if(wound.age>wound.duration)continue;
        if(!actor.dead)actor.health=Math.max(0,actor.health-wound.bleed*dt);
        wound.emit+=dt;
        if(wound.emit>.055) {
          wound.emit=0;
          const point=wound.bone.localToWorld(wound.local.clone());
          this.effects.bloodBurst(point,vec(0,-1,0),wound.sever?7:2,wound.sever?.7:.15);
        }
      }
      if(actor.health<=0&&!actor.dead)this.kill(actor,vec(),actor.wounds.at(-1)?.zone);
      const silent=actor.isOut||actor.swordDropped||actor.bladeBind||actor.bladePressureTime>0||(!bladesActive&&actor===this.actors[1]);
      this.audio.swoosh(silent?0:actor.swingSpeed,actor.airChannel??actor.team,actor===this.actors[0]?-.2:.25);
    }
    if(!bladesActive)return;
    const previous=this.actors.map(a=>this.previous.get(a)||this.snapshot(a));
    const snapshots=this.actors.map(a=>this.snapshot(a));
    const displacement=Math.max(...this.actors.map((a,i)=>Math.max(a.base.distanceTo(previous[i].base),a.tip.distanceTo(previous[i].tip))));
    const samples=clamp(Math.ceil(displacement/.035),1,24);
    const clashed=this.resolveBlades(previous,snapshots,samples,dt);
    const newContacts=new Set();
    for(let side=0;side<2;side++) {
      const attacker=this.actors[side],defender=this.actors[1-side];
      if(defender.isOut||attacker.isOut)continue;
      const volumes=snapshots[1-side].volumes;
      // Walking up with a stationary mouse can bring the carried blade into
      // a body. It can meet steel, but only a recent gesture can score a hit.
      const carried=attacker.controlAim && this.time-this.attackState(attacker).control.lastMotion>.28;
      if(clashed||carried||!this.canStrike(attacker)){
        // A contact already present during recoil is not a new body hit when
        // the next stroke becomes available. Use the corrected blade pose.
        for(const volume of volumes){
          const contact=closestSegments(attacker.base,attacker.tip,volume.a,volume.b);
          if(contact.distance<volume.radius+.014)newContacts.add(`${side}:${volume.zone}`);
        }
        continue;
      }
      let hit=null;
      for(let i=0;i<=samples&&!hit;i++) {
        const t=i/samples,base=previous[side].base.clone().lerp(snapshots[side].base,t),tip=previous[side].tip.clone().lerp(snapshots[side].tip,t);
        for(const volume of volumes) {
          const old=previous[1-side].volumes?.find(v=>v.zone===volume.zone&&v.bone.name===volume.bone.name)||volume;
          const bodyA=old.a.clone().lerp(volume.a,t),bodyB=old.b.clone().lerp(volume.b,t);
          const contact=closestSegments(base,tip,bodyA,bodyB);
          if(contact.distance<volume.radius+.014) {
            const key=`${side}:${volume.zone}`;
            newContacts.add(key);
            if((this.cooldowns.get(key)||0)>this.time||this.contacts.has(key))continue;
            const oldPoint=previous[side].base.clone().lerp(previous[side].tip,contact.s);
            const newPoint=snapshots[side].base.clone().lerp(snapshots[side].tip,contact.s);
            const bodyOld=old.a.clone().lerp(old.b,contact.t),bodyNew=volume.a.clone().lerp(volume.b,contact.t);
            const velocity=newPoint.clone().sub(oldPoint).sub(bodyNew.sub(bodyOld)).divideScalar(Math.max(.001,dt));
            const armSpeed=Math.max(attacker.localBladeSpeed,attacker.swingSpeed);
            const speed=Math.max(.15,Math.min(velocity.length(),.45+armSpeed*1.5));
            hit={volume,point:contact.a,velocity,speed,key};break;
          }
        }
      }
      if(hit) {this.cooldowns.set(hit.key,this.time+.30);this.strike(attacker,defender,hit.volume,hit.point,hit.velocity,hit.speed);}
    }
    this.contacts=newContacts;
    this.bladesTouching=clashed;
    this.actors.forEach(a=>this.previous.set(a,this.snapshot(a)));
  }
  strike(attacker,defender,volume,point,velocity,speed,excursion=this.attackState(attacker).excursion) {
    if(!this.canStrike(attacker)||defender.isOut||defender.missing.has(volume.zone))return false;
    // One committed gesture resolves at its first body contact, across all zones.
    // Moving on to a different limb during the follow-through is not another hit.
    const attack=this.attackState(attacker);attack.spent=true;attack.lastHit=this.time;attack.quiet=0;attack.reversed=0;
    attack.hitStrokeId=attacker.aiStrokeId;
    attack.axis.set(attacker.aimX.velocity,attacker.aimY.velocity);if(attack.axis.lengthSq()>.01)attack.axis.normalize();
    attacker.aimX.velocity*=.22;attacker.aimY.velocity*=.22;attacker.carry.multiplyScalar(.2);
    const rule=injuryFor(volume.zone,speed,excursion),direction=velocity.lengthSq()>.01?velocity.clone().normalize():defender.position.clone().sub(attacker.position).normalize();
    if(defender.maxHealth>100){
      rule.damage=Math.min(rule.damage,100);
      rule.fatal=false;
      rule.sever=false;
    }
    const familyPresentation=globalThis.rebelPlatform?.familyPresentation;
    if(familyPresentation)rule.sever=false;
    else attacker.stainBlade(point,rule.severity);
    defender.health=Math.max(0,defender.health-rule.damage);
    defender.react(direction,rule.severity,false,volume.zone,defender.position.clone().sub(attacker.position));
    if(!familyPresentation)defender.addCut(volume,point,rule.severity);
    if(rule.sever) {
      const detached=defender.sever(volume.zone);
      if(detached){this.effects.addDebris(detached,direction.clone().multiplyScalar(.75+rule.severity*.45).add(vec(0,.65,0)));this.stats.severs++;}
    }
    const woundBone=rule.sever?defender.woundAnchor(volume.zone):volume.bone;
    defender.wounds.push({zone:volume.zone,bone:woundBone,local:rule.sever?vec():woundBone.worldToLocal(point.clone()),age:0,emit:0,duration:rule.sever?9:5+rule.severity*2,severity:rule.severity,bleed:rule.bleed,sever:rule.sever});
    this.effects.bloodBurst(point,direction,rule.sever?320:Math.round(35+rule.severity*65),rule.sever?2:rule.severity);
    this.audio.hit(rule.severity);
    this.stats.hits++;
    const impulse=direction.clone().multiplyScalar(.12+Math.min(1,rule.severity)*.28);
    if(rule.fatal||defender.health<=0)this.kill(defender,impulse,volume.zone);
    else {
      if((rule.sever&&volume.zone.endsWith('_leg'))||(defender.missing.has('left_arm')&&defender.missing.has('right_arm'))){defender.incapacitate(impulse,volume.zone);this.effects.addDebris(defender.dropSword(),impulse.clone().add(vec(0,.16,0)),'sword');}
      this.audio.pain?.(rule.severity,defender.team);
    }
    this.emit({type:rule.sever?'sever':'hit',target:defender.team,zone:volume.zone,speed:rule.speed,damage:rule.damage,fatal:defender.dead,incapacitated:defender.incapacitated,point:point.toArray()},attack.bladeAim.axis);
    return true;
  }
  kill(actor,impulse,zone) {if(actor.dead)return;actor.die(impulse,zone);this.audio.death?.(actor.team);this.effects.addDebris(actor.dropSword(),impulse.clone().add(vec(0,.16,0)),'sword');}
}

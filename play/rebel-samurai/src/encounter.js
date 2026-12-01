import { Character } from './character.js';
import { Opponent } from './opponent.js';
import { DuelCombat } from './combat.js';
import { GuardEntrance, reliefDrawDuration } from './guard-entrance.js';
import { GuardDetail } from './guard-detail.js';
import { bladeClear, drawStart } from './duel-intro.js';
import { BladeTrail } from './world.js';
import { constrainToArena } from './bridge-space.js';
import { vec, clamp } from './math.js';

function postsFor(stage, front) {
  if(stage.id==='throne-hall')return [
    vec(-1.02,0,-6.38),vec(2.03,0,-4.32),vec(-2.44,0,-1.87),
    vec(2.26,0,.76),vec(-2.05,0,3.32),vec(1.51,0,5.70),
  ];
  if(stage.rank==='guard')return [
    front.clone().add(vec(-.65,0,0)),vec(3.35,0,3.75),vec(-3.35,0,4.15),
    vec(2.45,0,5.8),vec(-2.45,0,5.8),vec(.72,0,5.95),
  ];
  if(stage.id==='shogun')return [front.clone().add(vec(-1.15,0,.24))];
  if(stage.id==='sakura-garden')return [front.clone().add(vec(-.85,0,0)),vec(-3.65,0,3.2),vec(.45,0,5.25),vec(-2,0,5.8)];
  if(stage.id==='village')return [front.clone().add(vec(-.85,0,0)),vec(2.28,0,4.05),vec(-3.0,0,4.9)];
  return [front,vec(2.28,0,4.05),vec(-3.0,0,4.90)];
}

function separate(a,b,mobileB) {
  const dx=b.position.x-a.position.x,dz=b.position.z-a.position.z;
  const distance=Math.hypot(dx,dz);
  if(distance>=.69)return;
  const offset=(.69-distance)*(mobileB ? .5 : 1);
  const x=distance?dx/distance:1,z=distance?dz/distance:0;
  a.position.x-=x*offset;a.position.z-=z*offset;
  if(mobileB){b.position.x+=x*offset;b.position.z+=z*offset;}
}

export class Encounter {
  constructor(stage, world, player, createAppearance, effects, audio, onEvent=()=>{}) {
    this.stage=stage;
    this.player=player;
    this.audio=audio;
    this.arena=world.arena;
    const posts=postsFor(stage,world.composition.enemy);
    this.guards=Array.from({length:stage.opponents},(_,index)=>{
      const actor=new Character(world.scene,{team:'enemy',rank:stage.rank,maxHealth:stage.health,createAppearance,arena:world.arena});
      const ai=new Opponent(actor);
      actor.airChannel='guard-'+index;
      const duel=new DuelCombat(player,actor,effects,audio,(event,axis)=>{
        if(axis && event.target===actor.team && !actor.isOut)ai.observeHit(player,event.point,axis);
        onEvent(event);
      });
      return {index,actor,post:posts[index],ai,entrance:new GuardEntrance(actor,stage.opponents>3?1/16:1/24,(index*.61)%1),
        detail:stage.opponents>=3?new GuardDetail(actor):null,
        duel,trail:new BladeTrail(world.scene)};
    });
    this.focus=this.guards[0];
  }

  reset() {
    this.wave=0;
    this.active=this.guards.slice(0,this.stage.groupSize);
    this.focus=this.active[0];
    this.manualFocus=false;
    this.stats={clashes:0,pressures:0,hits:0,severs:0};
    for(const g of this.guards){
      g.boutNumber = g.index + 1;
      this.audio.stopDraw(g.actor.airChannel);
      g.ai.reset();
      // Successive challengers open with different phrases along the same route.
      g.ai.serial=(g.index*2)%5;
      // Two guards have distinct opening cuts and stepping rhythms.
      if(g.index%2 && this.stage.groupSize===2){g.ai.serial=2;g.ai.wait+=.23;g.ai.stepSide=-1;g.ai.time=.7;}
      g.duel.reset();g.duel.stats=this.stats;
      g.trail.reset();
      g.entrance.reset(this.player,g.post);
    }
    this.shareGesture();
  }

  shareGesture() {
    // A single swing is spent as soon as it lands or is parried by either guard.
    const state=this.active[0].duel.attackState(this.player);
    for(const g of this.active)g.duel.attacks.set(this.player,state);
  }

  nextTarget() {
    if(this.active.length<2)return;
    this.focus=this.active.find(g=>g!==this.focus);
    this.manualFocus=true;
  }

  trackTarget() {
    if(!this.manualFocus&&this.active.length===2){
      const other=this.active.find(g=>g!==this.focus);
      if(other.actor.position.distanceTo(this.player.position)+.7<this.focus.actor.position.distanceTo(this.player.position))this.focus=other;
    }
    return this.focus.actor;
  }

  openingPose(dt,time,duration,delay) {
    for(const g of this.guards){
      if(g.index<this.stage.groupSize){
        const progress=clamp((time-delay-.07*g.index)/duration,0,1);
        g.entrance.pose(dt,this.player,progress);
      }else g.entrance.update(dt,this.player);
    }
  }

  openFight() {
    for(const g of this.active){g.entrance.phase='active';g.actor.refreshBlade();}
  }

  move(dt,enemyActive) {
    for(const {actor,ai,entrance} of this.guards){
      if(actor.isOut){
        if(actor.ragdoll && actor.ragdoll.age<actor.ragdoll.duration)actor.update(dt,entrance.input);
      }else if(entrance.phase==='active'){
        ai.paused=!enemyActive;
        ai.update(dt,this.player);
      }else entrance.update(dt,this.player);
    }
  }

  fight(dt) {
    const player=this.player;
    for(const g of this.active)separate(player,g.actor,g.entrance.phase==='active');
    if(this.active.length===2)separate(this.active[0].actor,this.active[1].actor,true);
    for(const g of this.guards){
      if(g.entrance.phase!=='waiting')continue;
      separate(player,g.actor,false);
      for(const current of this.active)separate(current.actor,g.actor,false);
    }
    constrainToArena(player.position,player.velocity,this.arena);
    for(const g of this.active)constrainToArena(g.actor.position,g.actor.velocity,this.arena);

    let updatePlayer=true;
    for(const g of this.active){
      g.duel.step(dt,g.entrance.phase==='active',updatePlayer);
      updatePlayer=false;
    }
    if(player.isOut)return 'defeat';
    if(this.active.every(g=>!g.actor.isOut))return;
    for(const g of this.active){
      if(g.actor.isOut){g.entrance.phase='down';this.audio.silenceAir(g.actor.airChannel);}
    }
    this.active=this.active.filter(g=>!g.actor.isOut);
    if(this.active.length){
      this.focus=this.active[0];this.manualFocus=false;
      return;
    }
    const waiting = this.guards.filter(g => g.entrance.phase === 'waiting' && !g.actor.isOut);
    if (!waiting.length) return 'victory';
    waiting.sort((a, b) => a.actor.position.distanceToSquared(player.position)
      - b.actor.position.distanceToSquared(player.position) || a.index - b.index);
    this.wave++;
    this.active=waiting.slice(0,this.stage.groupSize);
    this.focus=this.active[0];this.manualFocus=false;
    this.shareGesture();
    this.active.forEach((g,i)=>{
      g.boutNumber=this.guards.length-waiting.length+i+1;
      g.entrance.begin(i*.07);
    });
    return 'wave';
  }

  drawSounds(openingTime,openingDuration,delay,rate) {
    for(const g of this.active){
      let time=g.entrance.drawTime,duration=reliefDrawDuration;
      if(openingTime!==null){time=openingTime-delay-.07*g.index;duration=openingDuration;}
      else if(g.entrance.phase!=='drawing')continue;
      this.audio.updateDraw(g.actor.airChannel,time-drawStart*duration,(bladeClear-drawStart)*duration,rate);
    }
  }

  setDetail(camera) {
    for(const g of this.guards){
      const passive=!this.active?.includes(g);
      g.detail?.update(passive,camera.position.distanceToSquared(g.actor.position));
    }
  }

  trails(dt,finished) {
    for(const g of this.guards){
      if(!g.trail.samples.length&&g.entrance.phase!=='active')continue;
      const speed=finished||g.entrance.phase!=='active'||g.actor.isOut?0:g.actor.swingSpeed;
      if(!speed&&g.trail.samples.length&&g.trail.samples.every(s=>s.strength===0)){g.trail.reset();continue;}
      g.trail.update(g.actor.base,g.actor.tip,speed,dt);
    }
  }
}

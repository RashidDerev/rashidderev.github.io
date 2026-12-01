import * as THREE from '../vendor/three.module.min.js';
import { createWorld, BladeTrail, addHallFootShadows } from './world.js';
import { Character } from './character.js';
import { DuelIntro, drawStart, bladeClear } from './duel-intro.js';
import { Encounter } from './encounter.js';
import { VictoryCamera, ShogunVictoryCamera } from './result-camera.js?v=shogun-orbit';
import { loadDuelAppearance } from './duel-appearance.js';
import { CombatEffects } from './effects.js';
import { SwordAudio } from './audio.js';
import { vec, clamp, angleDelta, smooth } from './math.js';
import { FacingTurn } from './turn.js';
import { installTouchControls } from './touch-controls.js';
import { duelMove } from './duel-movement.js';
import { LOOK } from './look.js';
import { canonicalStageId, completeStage, nextStageAfter, stageChoices, stageUrl } from './campaign.js';

const $=selector=>document.querySelector(selector);
const movementKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']);

function revealGame() {
  window.rebelPlatform?.loaded();
  const loader=$('#loading');
  loader.style.opacity='0';setTimeout(()=>loader.remove(),450);
}

async function openVictoryPreview() {
  const {ImperialSunrise}=await import('./imperial-sunrise.js?v=dawn-reveal');
  const sunrise=new ImperialSunrise($('#game'));
  document.title='Rebel Samurai — Victory';
  $('#game').setAttribute('aria-label','Victory cutscene');
  document.body.dataset.phase='finished';
  document.body.dataset.outcome='victory';
  document.body.dataset.finale='true';
  $('.battle-rail').remove();
  $('.duel-hud').remove();
  $('#combat-message').textContent='';
  $('#duel-result').textContent='Victory';
  $('#start-label').textContent='Fight again';
  $('#stage-select-result').hidden=false;

  let lastFrame, frameId;
  function replay() {
    cancelAnimationFrame(frameId);
    lastFrame=performance.now();
    document.body.dataset.resultVisible='false';
    sunrise.start();
    frameId=requestAnimationFrame(frame);
  }
  function frame(now) {
    const elapsed=Math.max(0,now-lastFrame)/1000;
    lastFrame=now;
    if(!document.hidden && sunrise.update(elapsed) && document.body.dataset.resultVisible!=='true'){
      document.body.dataset.resultVisible='true';
    }
    if(sunrise.animating)frameId=requestAnimationFrame(frame);
  }
  document.addEventListener('visibilitychange',()=>{lastFrame=performance.now();});
  $('#start-duel').addEventListener('click',()=>location.assign('./bridge.html?preview=shogun'));
  const replayButton=$('#replay-sunrise');
  replayButton.hidden=false;
  replayButton.addEventListener('click',replay);
  replay();revealGame();
}

async function openDuel(stage, campaignRun) {
  const stageId=stage.id;
  document.title='Rebel Samurai — '+stage.name;
  $('#game').setAttribute('aria-label','Samurai battle · '+stage.name);
  const sunrise=stageId==='shogun'?new (await import('./imperial-sunrise.js?v=dawn-reveal')).ImperialSunrise($('#game')):null;
  const world=await createWorld($('#game'),stageId);
  const {scene,renderer,camera,cameraView,shadow,arena}=world;
  const createAppearance = await loadDuelAppearance();
  world.setCourtAppearance?.(createAppearance);
  const character = new Character(scene, { createAppearance, arena });
  const playerIntro = new DuelIntro(character);
  const effects=new CombatEffects(scene,arena.surfaceHeight),audio=new SwordAudio();
  let lastContact=null;
  const encounter=new Encounter(stage,world,character,createAppearance,effects,audio,event=>{lastContact=event;});
  const trail=new BladeTrail(scene);
  const facing=new FacingTurn();
  const shadowPairs=[[character,shadow]];
  for(const {actor} of encounter.guards){
    const contactShadow=shadow.clone();contactShadow.material=shadow.material.clone();
    scene.add(contactShadow);shadowPairs.push([actor,contactShadow]);
  }
  const shadowHips=vec(),shadowChest=vec();
  const updateFeet=stageId==='throne-hall'?addHallFootShadows(scene,shadowPairs.map(([actor])=>actor),shadow.material.clone()):null;
  let phase='waiting', drawTime=0;
  let ending=null;
  const restingAim=new THREE.Vector2(0,0);
  const drawDuration=1.65, enemyDrawDelay=.10;
  const slideDuration=(bladeClear-drawStart)*drawDuration;
  let slow=false,active=true,enemyActive=true;
  let cameraYaw=cameraView.yaw,targetHeading=0;
  let lastMouseX=0,lastTime=performance.now(),hudTime=0,sceneTime=0;
  const keys=new Set(),aim=new THREE.Vector2(0,.12),cameraFocus=vec(0,1,0);
  // Mouse travel is measured before the camera-dependent left/right mapping.
  // Changing the view while the cursor is still cannot create a full gesture.
  character.controlAim = aim;
  const canvas=renderer.domElement,cursor=$('#cursor'),help=$('#help'),settings=$('#settings'),pauseMenu=$('#pause-menu');
  const soundControls=document.querySelectorAll('[data-audio]');
  const resultHeading=$('#duel-result');
  const nextStage=$('#stage-select-result').cloneNode(true);
  nextStage.id='next-stage';nextStage.removeAttribute('href');
  const destination=nextStageAfter(stageId);
  if(destination){
    const dot=document.createElement('span');
    dot.className='next-stage-dot';
    dot.setAttribute('aria-hidden','true');
    nextStage.querySelector('span').replaceChildren('Next ',dot,' '+destination.name);
  }
  $('#start-duel').before(nextStage);
  const resultActions=[nextStage,$('#start-duel'),$('#stage-select-result')];
  const gazeScreen=new THREE.Vector2();
  let capturedPointer=null,reanchorMouse=false;
  const arenaTouches=new Set();
  const lastPointerAim=new THREE.Vector2(),resumeOffset=new THREE.Vector2();
  function releasePointerControls() {
    facing.release();arenaTouches.clear();cursor.style.display='none';reanchorMouse=true;
    if(capturedPointer!==null&&canvas.hasPointerCapture(capturedPointer))canvas.releasePointerCapture(capturedPointer);
    capturedPointer=null;
  }
  let platformBreak=false;
  const touch=installTouchControls(()=>phase==='fighting'&&!isPaused()&&!character.isOut,()=>character.jump());
  function isPaused(){return platformBreak||pauseMenu.open||settings.open||help.open||!active||document.hidden;}
  function reportPlayState(){window.rebelPlatform?.playing(!isPaused()&&(phase==='drawing'||phase==='fighting'));}
  function syncPause() {
    const paused=isPaused();
    if(paused){keys.clear();touch.clear();releasePointerControls();}
    audio.setPaused(paused);
    reportPlayState();
    $('#settings-toggle').setAttribute('aria-expanded',String(settings.open));
    const pauseButton=$('#pause-button');
    pauseButton.setAttribute('aria-expanded',String(pauseMenu.open));
    pauseButton.setAttribute('aria-label',pauseMenu.open?'Resume battle':'Pause battle');
    pauseButton.title=pauseMenu.open?'Resume battle (Esc)':'Pause battle (Esc)';
    lastTime=performance.now();
  }
  function openPanel(panel) {
    if(!panel.open)panel.showModal();
    syncPause();
  }
  function closePanel(panel) { panel.close(); syncPause(); }
  function syncAudioControls() {
    for(const button of soundControls){
      const isMusic=button.dataset.audio==='music';
      const on=isMusic?audio.musicOn:!audio.muted;
      button.setAttribute('aria-pressed',String(on));
      button.title=(on?'Mute ':'Unmute ')+(isMusic?'music':'sound effects');
      const value=button.querySelector('[data-value]');
      if(value)value.textContent=on?'On':'Off';
    }
  }
  const readyInput=(heading,pose)=>({move:vec(),heading,aim:new THREE.Vector2(...pose),weight:.45});
  const playerReady=readyInput(0,LOOK.poses.player);
  const enemyEyes=vec();
  function poseIntro(dt) {
    character.update(dt,playerReady);
    playerIntro.update(dt,clamp(drawTime/drawDuration,0,1),encounter.focus.actor.getGazePoint(enemyEyes));
    encounter.openingPose(dt,drawTime,drawDuration,enemyDrawDelay);
  }
  function reset() {
    touch.clear();
    ending?.sunrise?.stop();
    ending=null;
    nextStage.removeAttribute('href');
    delete document.body.dataset.outcome;
    delete document.body.dataset.resultVisible;
    delete document.body.dataset.finale;
    document.body.style.removeProperty('--defeat-fade');
    audio.silenceAir();
    audio.stopDraw('player');
    effects.clear();trail.reset();lastContact=null;
    const spawn=world.composition.player, firstGuard=encounter.guards[0].post;
    targetHeading=Math.atan2(firstGuard.x-spawn.x,firstGuard.z-spawn.z);
    character.reset(spawn,targetHeading);
    encounter.reset();
    playerIntro.alignWaitingStance(encounter.focus.actor.position);
    aim.set(-LOOK.poses.player[0],LOOK.poses.player[1]);resumeOffset.set(0,0);reanchorMouse=true;
    playerReady.heading=targetHeading;facing.reset(targetHeading);releasePointerControls();phase='waiting';drawTime=0;
    character.aimX.reset(playerReady.aim.x);character.aimY.reset(playerReady.aim.y);character.lastAim.copy(playerReady.aim);
    poseIntro(1/120);
    reportPlayState();
    camera.fov=gameplayFov();camera.updateProjectionMatrix();updateCamera(0,true);
    $('#start-duel').hidden=false;$('#start-label').textContent='Start battle';
    $('#duel-result').textContent='';
    updateHud();
  }
  async function start() {
    if(platformBreak)return;
    if(phase==='finished')reset();
    if(phase!=='waiting')return;
    audio.unlock();
    if(window.rebelPlatform){
      platformBreak=true;syncPause();
      document.body.inert=true;
      try {await window.rebelPlatform.beforeDuel();}
      finally {document.body.inert=false;platformBreak=false;syncPause();}
    }
    phase='drawing';$('#start-duel').hidden=true;reportPlayState();updateHud();
  }
  function enterFight() {
    phase='fighting';
    aim.set(-playerReady.aim.x,playerReady.aim.y);
    releasePointerControls();
    character.refreshBlade();encounter.openFight();
  }
  function finishBattle() {
    const won=!character.isOut;
    phase='finished';
    reportPlayState();
    releasePointerControls();
    audio.silenceAir();
    for(const g of encounter.guards)audio.stopDraw(g.actor.airChannel);
    if(won) {
      if(campaignRun)completeStage(stageId);
      if(destination)nextStage.href=stageUrl(destination.id,!campaignRun);
    }
    let shot=null;
    if(won){
      shot=sunrise ? new ShogunVictoryCamera(camera,character,cameraFocus,cameraView.limits)
        : new VictoryCamera(camera,character,encounter.focus.actor);
    }
    ending={
      won,time:0, revealAt:won?4.6:2.1, visible:false,
      title:won?(sunrise||!campaignRun?'Victory':'Stage complete'):'Defeat',
      shot,
      sunrise:null,
      pose:readyInput(character.heading,character.lastAim.toArray()),
    };
    if(won){
      ending.pose.victory=character.beginVictoryHold();
      const horizon=character.getGazePoint(vec());
      horizon.add(vec(12*Math.sin(character.heading),.42,12*Math.cos(character.heading)));
      character.gazeTarget=horizon;
    }
    document.body.dataset.outcome=won?'victory':'defeat';
    if(won&&sunrise)document.body.dataset.finale='closing';
    document.body.dataset.resultVisible='false';
    updateHud();
  }
  function updateEnding(elapsed) {
    const previous=ending.time;
    ending.time+=elapsed;
    const finale=ending.won && sunrise;
    let paintingElapsed=elapsed;
    if(finale && !ending.sunrise && ending.time>=ending.shot.dissolveAt){
      paintingElapsed=ending.time-ending.shot.dissolveAt;
      ending.sunrise=sunrise;
      sunrise.start();
    }
    if(!ending.won && previous<2.85){
      document.body.style.setProperty('--defeat-fade',String(smooth(ending.time/2.85)));
    }
    const visible=finale ? Boolean(ending.sunrise?.update(paintingElapsed)) : ending.time>=ending.revealAt;
    if(ending.shot && ending.sunrise?.fullyVisible){
      ending.shot=null;
      document.body.dataset.finale='true';
    }
    if(visible!==ending.visible){
      ending.visible=visible;
      document.body.dataset.resultVisible=String(visible);
      updateHud();
    }
  }
  function lookAtResult() {
    const readingTime=ending.time-ending.revealAt;
    // Read the heading, then glance down the available choices. A hovered
    // or keyboard-focused action immediately takes precedence.
    const readingOrder=ending.readingOrder ??= [resultHeading,...resultActions.filter(action=>!action.hidden)];
    const readingTarget=readingOrder[Math.floor(readingTime/1.1)] ?? resultHeading;
    const target=resultActions.find(action=>action.matches(':focus-visible'))
      ?? resultActions.find(action=>action.matches(':hover')) ?? readingTarget;

    if(ending.lookElement!==target){
      const box=target.getBoundingClientRect(), view=canvas.getBoundingClientRect();
      if(!view.width || !view.height || !box.width)return;
      gazeScreen.set(2*(box.left+box.width*.5-view.left)/view.width-1,
        1-2*(box.top+box.height*.5-view.top)/view.height);
      ending.lookElement=target;
    }
    ending.shot.gazeAt(gazeScreen,character.gazeTarget);
  }
  function setBones(value) {
    for(const [actor] of shadowPairs)actor.helper.visible=value;
    $('#bones').setAttribute('aria-pressed',String(value));
  }
  function setSlow(value) {slow=value;$('#slow').setAttribute('aria-pressed',String(value));}
  $('#bones').addEventListener('click',()=>setBones(!character.helper.visible));
  $('#settings-toggle').addEventListener('click',()=>openPanel(settings));
  $('#settings-close').addEventListener('click',()=>closePanel(settings));
  $('#slow').addEventListener('click',()=>setSlow(!slow));
  $('#enemy-active').addEventListener('click',()=>{
    enemyActive=!enemyActive;
    $('#enemy-active').setAttribute('aria-pressed',String(enemyActive));
  });
  $('#start-duel').addEventListener('click',start);
  document.addEventListener('click',event=>{
    if(phase!=='waiting'||isPaused()||event.defaultPrevented||event.button!==0)return;
    if(event.target.closest('button, a, input, label, select, textarea, dialog, .battle-rail, #loading, #error'))return;
    start();
  });
  for(const button of soundControls)button.addEventListener('click',()=>{
    if(button.dataset.audio==='music')audio.setMusicOn(!audio.musicOn);
    else audio.toggle();
    syncAudioControls();
  });
  syncAudioControls();
  $('#weight').addEventListener('input',event=>{const n=+event.target.value;$('#weight-value').value=n<.3?'Light':n>.7?'Heavy':'Medium';});
  $('#help-button').addEventListener('click',()=>openPanel(help));
  $('#close-help').addEventListener('click',()=>closePanel(help));
  $('#practice').addEventListener('click',()=>closePanel(help));
  $('#pause-button').addEventListener('click',()=>openPanel(pauseMenu));
  $('#resume').addEventListener('click',()=>closePanel(pauseMenu));
  $('#pause-options').addEventListener('click',()=>openPanel(settings));
  $('#pause-restart').addEventListener('click',()=>{reset();closePanel(pauseMenu);start();});
  for(const panel of [pauseMenu,settings,help]){
    panel.addEventListener('cancel',event=>{event.preventDefault();closePanel(panel);});
  }
  document.addEventListener('keydown',event=>{
    if(platformBreak)return;
    if(event.code==='Escape'){
      event.preventDefault();
      if(!event.repeat){
        const top=[help,settings,pauseMenu].find(panel=>panel.open);
        if(top)closePanel(top);else openPanel(pauseMenu);
      }
      return;
    }
    if(event.target.matches('input,textarea,select'))return;
    if(isPaused())return;
    if((event.code==='Enter'||event.code==='Space')&&event.target.closest('button,a'))return;
    const movement=movementKeys.has(event.code);
    if(movement||event.code==='Space'){event.preventDefault();if(!event.repeat)audio.unlock();}
    if(event.repeat)return;
    // Remember held directions through the draw. Only the fighting phase reads them.
    if(movement)keys.add(event.code);
    if(event.code==='Space'&&phase==='fighting'&&!character.isOut)character.jump();
    if(event.code==='KeyQ'&&phase==='fighting'){encounter.nextTarget();updateHud();}
    if(event.code==='KeyB')setBones(!character.helper.visible);
    if(event.code==='KeyT')setSlow(!slow);
    if(event.code==='KeyR')reset();
    if(event.code==='Enter'&&phase==='waiting'&&!event.target.closest('button'))start();
  });
  document.addEventListener('keyup',event=>keys.delete(event.code));
  window.addEventListener('blur',()=>{active=false;syncPause();});
  window.addEventListener('focus',()=>{active=true;syncPause();});
  window.addEventListener('pagehide',()=>window.rebelPlatform?.playing(false));
  document.addEventListener('visibilitychange',syncPause);
  canvas.addEventListener('contextmenu',event=>event.preventDefault());
  canvas.addEventListener('pointerdown',event=>{
    if(isPaused()||phase==='finished')return;
    audio.unlock();
    if(event.pointerType==='touch')arenaTouches.add(event.pointerId);
    if(capturedPointer===null && (event.button===2 || (event.pointerType==='touch'&&arenaTouches.size===2))){
      facing.begin();lastMouseX=event.clientX;capturedPointer=event.pointerId;canvas.setPointerCapture(event.pointerId);
    }
  });
  function endPointer(event){
    arenaTouches.delete(event.pointerId);
    if(capturedPointer!==event.pointerId)return;
    capturedPointer=null;facing.release();reanchorMouse=true;
    if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,endPointer);
  canvas.addEventListener('pointerleave',()=>cursor.style.display='none');
  canvas.addEventListener('pointermove',event=>{
    if(isPaused())return;
    if(capturedPointer!==null){
      if(event.pointerId===capturedPointer){
        facing.drag(event.clientX-lastMouseX);lastMouseX=event.clientX;
      }
      cursor.style.display='none';return;
    }
    if(phase!=='fighting')return;
    const left=innerWidth*.08;
    const x=clamp(((event.clientX-left)/Math.max(200,innerWidth-left*2))*2-1,-1,1);
    const y=clamp(1-((event.clientY-85)/Math.max(200,innerHeight-165))*2,-1,1);
    // Moving the cursor to the menu must not pull the sword. Blend back to
    // the absolute mapping only as the player deliberately moves each axis.
    if(reanchorMouse){resumeOffset.set(aim.x-x,aim.y-y);reanchorMouse=false;}
    else {
      const dx=.8*Math.abs(x-lastPointerAim.x),dy=.8*Math.abs(y-lastPointerAim.y);
      resumeOffset.x-=clamp(resumeOffset.x,-dx,dx);
      resumeOffset.y-=clamp(resumeOffset.y,-dy,dy);
    }
    lastPointerAim.set(x,y);
    aim.set(clamp(x+resumeOffset.x,-1,1),clamp(y+resumeOffset.y,-1,1));
    cursor.style.display='block';cursor.style.left=`${event.clientX}px`;cursor.style.top=`${event.clientY}px`;
  });
  function followYaw(){
    const lead=facing.manual?clamp(angleDelta(character.heading,facing.target),-.58,.58):0;
    return character.heading+cameraView.yaw+lead;
  }
  function updateCamera(dt,snap=false) {
    const desiredYaw=followYaw();
    if(snap)cameraYaw=desiredYaw;
    else cameraYaw+=angleDelta(cameraYaw,desiredYaw)*(1-Math.exp(-9*dt));
    const {elevation,distance}=cameraView;
    const forward=vec(Math.sin(character.heading),0,Math.cos(character.heading));
    const focusHeight = character.isOut
      ? Math.max(.44, character.pelvis.getWorldPosition(vec()).y + .32)
      : cameraView.focusHeight + character.jumpY * .24;
    const target=character.position.clone().add(vec(0,focusHeight,0))
      .addScaledVector(forward,cameraView.forward);
    if(cameraView.shoulder){
      const offset=cameraView.shoulder*Math.min(1,camera.aspect/1.45);
      target.x+=Math.cos(cameraYaw)*offset;
      target.z-=Math.sin(cameraYaw)*offset;
    }
    if(snap)cameraFocus.copy(target);else cameraFocus.lerp(target,1-Math.exp(-6*dt));
    camera.position.copy(cameraFocus).add(vec(Math.sin(cameraYaw)*Math.cos(elevation),Math.sin(elevation),Math.cos(cameraYaw)*Math.cos(elevation)).multiplyScalar(distance));
    if(cameraView.limits){
      const [side,back,front]=cameraView.limits;
      const dx=camera.position.x-cameraFocus.x,dz=camera.position.z-cameraFocus.z;
      let t=1;
      if(Math.abs(dx)>.001)t=Math.min(t,((dx>0?side:-side)-cameraFocus.x)/dx);
      if(Math.abs(dz)>.001)t=Math.min(t,((dz>0?front:back)-cameraFocus.z)/dz);
      if(t<1){
        camera.position.lerp(cameraFocus,1-clamp(t,0,1));
        camera.position.y+=.75*(1-clamp(t,0,1));
      }
    }
    if(!arena.hasRails)camera.position.y=Math.max(.23,camera.position.y);
    if (arena.hasRails) {
      if(camera.position.y<.30)camera.position.lerp(cameraFocus,(.30-camera.position.y)/(cameraFocus.y-camera.position.y));
      // Shorten a low orbit before a side railing can fill the lens.
      const side=Math.sign(camera.position.x),limit=arena.walkX+.20;
      if(side*camera.position.x>limit && side*cameraFocus.x<limit){
        const t=(side*limit-cameraFocus.x)/(camera.position.x-cameraFocus.x);
        const railY=THREE.MathUtils.lerp(cameraFocus.y,camera.position.y,t);
        const railZ=THREE.MathUtils.lerp(cameraFocus.z,camera.position.z,t);
        if(Math.abs(railZ)<arena.halfLength+.25 && railY<1.72){
          const clearance=1-smooth((railY-1.30)/.42);
          camera.position.lerp(cameraFocus,(1-t)*clearance);
        }
      }
    }
    camera.lookAt(cameraFocus);
    if(!world.fixedSunTarget){
      world.sun.position.copy(character.position).add(world.sunOffset);
      world.sun.target.position.copy(character.position);world.sun.target.updateMatrixWorld();
    }
  }
  function gameplayFov(){return innerWidth<760?47:cameraView.fov;}
  function resize(){
    camera.aspect=innerWidth/innerHeight;
    if(ending?.shot){
      ending.lookElement=null;
      ending.shot.update(ending.time);
    }else camera.fov=gameplayFov();
    camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);
    if(isPaused()&&!document.hidden)renderWorld();
  }
  window.addEventListener('resize',resize);resize();
  function updateHud() {
    const current=encounter.focus,enemy=current.actor;
    const name={samurai:'Opponent',guard:'Guard',imperial:'Palace guard',emperor:stage.name}[stage.rank];
    $('#enemy-name').textContent=stage.opponents>1?name+' '+current.boutNumber+'/'+stage.opponents:name;
    $('#player-health').style.transform=`scaleX(${character.health/character.maxHealth})`;$('#enemy-health').style.transform=`scaleX(${enemy.health/enemy.maxHealth})`;
    $('#player-health-value').textContent=Math.ceil(character.health);$('#enemy-health-value').textContent=Math.ceil(enemy.health);
    const partner=encounter.active.find(g=>g!==current);
    $('#other-guard').hidden=!partner;
    if(partner){
      $('#other-name').textContent=name+' '+partner.boutNumber+'/'+stage.opponents;
      $('#other-health-value').textContent=Math.ceil(partner.actor.health);
      $('#other-health').style.transform='scaleX('+partner.actor.health/partner.actor.maxHealth+')';
    }
    $('#speed').textContent=character.swingSpeed.toFixed(1);$('#swing-meter').style.transform=`scaleX(${Math.min(1,character.swingSpeed/12)})`;
    $('#state').textContent=phase==='waiting'?'Ready':phase==='drawing'?'Drawing':character.isOut?'Defeated':character.bladeBind?'Parry':character.bladePressureTime>0?'Blade contact':character.hurtTime>.1?'Wounded':character.stun>.1?'Recovering':character.airborne?'Jumping':character.swingSpeed>3?'Swinging':character.velocity.length()>.1?'Moving':'In guard';
    document.body.dataset.phase=phase;
    const showResult=ending?.visible===true;
    const title=showResult?ending.title:'';
    if($('#duel-result').textContent!==title)$('#duel-result').textContent=title;
    $('#stage-select-result').hidden=!showResult;
    nextStage.hidden=!showResult || !nextStage.hasAttribute('href');
    $('#start-duel').hidden=phase!=='waiting'&&!showResult;
    if(showResult && $('#start-label').textContent!=='Fight again')$('#start-label').textContent='Fight again';
    let message='';
    if(phase==='waiting')message=matchMedia('(pointer: coarse)').matches?'Swipe to swing. Use the left stick to move.':'Click anywhere to start the battle.';
    const feedback=$('#combat-message');
    if(feedback.textContent!==message)feedback.textContent=message;
  }
  function simulate(dt) {
    const steps=Math.max(1,Math.ceil(dt/(1/100))),h=dt/steps;
    for(let i=0;i<steps;i++) {
      if(phase==='finished'){
        const victory=ending.pose.victory;
        if(victory && !ending.pose.restingGrip){
          victory.elapsed+=h;
          victory.blend=smooth((victory.elapsed-.10)/1.35);
          ending.pose.aim.lerp(restingAim,1-Math.exp(-3.5*h));
        }
        character.update(h,ending.pose);
        if(victory && !ending.pose.restingGrip && victory.elapsed>=2.8 &&
          character.hurtTime===0 && !character.airborne){
          ending.pose.aim.copy(restingAim);
          ending.pose.restingGrip = character.captureRestingGrip();
        }
        encounter.move(h,enemyActive);
        continue;
      }
      if(phase!=='fighting'){
        playerReady.heading=facing.update(h);
        const endDraw=drawDuration+enemyDrawDelay+(stage.groupSize-1)*.07;
        if(phase==='drawing')drawTime=Math.min(endDraw,drawTime+h);
        poseIntro(h);
        if(drawTime>=endDraw)enterFight();
        continue;
      }
      const enemy=encounter.trackTarget();
      const bearing = enemy.isOut?null:Math.atan2(enemy.position.x-character.position.x,enemy.position.z-character.position.z);
      targetHeading = facing.update(h, bearing);
      const focus = !facing.manual && bearing!==null ? enemy.position : null;
      const advance = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
      const strafe = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
      const move = duelMove(clamp(advance+touch.direction.forward,-1,1),clamp(strafe+touch.direction.side,-1,1),focus?bearing:character.heading);
      character.update(h,{move,heading:targetHeading,orbitCenter:focus,dueling:true,running:keys.has('ShiftLeft')||keys.has('ShiftRight'),aim:new THREE.Vector2(-aim.x,aim.y),weight:+$('#weight').value});
      encounter.move(h,enemyActive);
      const outcome=encounter.fight(h);
      if(outcome==='wave'){if(!facing.dragging)facing.reset(character.heading);updateHud();}
      else if(outcome)finishBattle();
    }
    effects.update(dt);
    sceneTime+=dt;world.update(dt,sceneTime);
    if(phase==='fighting'||phase==='finished'){
      trail.update(character.base,character.tip,ending?0:character.swingSpeed,dt);
      encounter.trails(dt,Boolean(ending));
    }
    for(const [actor,s] of shadowPairs){
      s.position.x=actor.position.x;s.position.z=actor.position.z;
      s.material.opacity=1-actor.jumpY*.65;s.scale.setScalar(1+actor.jumpY*.3);s.rotation.z=0;
      if(actor.isOut){
        actor.pelvis.getWorldPosition(shadowHips);actor.chest.getWorldPosition(shadowChest);
        const settle=clamp((.78-shadowHips.y)/.60,0,1);
        const dx=shadowChest.x-shadowHips.x,dz=shadowChest.z-shadowHips.z;
        s.position.x+=(shadowHips.x+.35*dx-s.position.x)*settle;
        s.position.z+=(shadowHips.z+.35*dz-s.position.z)*settle;
        s.rotation.z=Math.atan2(-dz,dx);
        s.scale.x+=.30*settle;s.scale.y-=.35*settle;
      }
    }
  }
  function renderWorld() {
    if(ending?.sunrise?.fullyVisible)return;
    updateFeet?.();
    encounter.setDetail(camera);
    const fighters=encounter.active?.length?encounter.active:[encounter.focus];
    world.render([character,...fighters.map(g=>g.actor)]);
  }
  function frame(now) {
    requestAnimationFrame(frame);if(isPaused())return;
    const elapsed=(now-lastTime)/1000, realDt=clamp(elapsed,0,.05);lastTime=now;
    if(!realDt)return;
    const alreadyFinished=phase==='finished';
    const dt=realDt*(slow && !alreadyFinished ? .3 : 1);
    if(!ending?.sunrise?.fullyVisible)simulate(dt);
    if(ending)updateEnding(alreadyFinished?elapsed:0);
    if(phase==='drawing'){
      const slideTime=drawTime-drawStart*drawDuration;
      audio.updateDraw('player',slideTime,slideDuration,dt/elapsed);
    }
    if(phase==='fighting'||phase==='drawing')encounter.drawSounds(phase==='drawing'?drawTime:null,drawDuration,enemyDrawDelay,dt/elapsed);
    hudTime+=realDt;if(hudTime>.075){hudTime=0;updateHud();}
    if(ending?.shot){
      ending.shot.update(ending.time);
      if(ending.visible)lookAtResult();
    }else if(!ending?.sunrise)updateCamera(realDt);
    renderWorld();
  }
  reset();renderWorld();
  revealGame();requestAnimationFrame(frame);
  function fighterStatus(actor) {
    return {...actor.debug,health:actor.health,maxHealth:actor.maxHealth,dead:actor.dead,incapacitated:actor.incapacitated,
      isOut:actor.isOut,bladeBound:Boolean(actor.bladeBind),missing:[...actor.missing],position:actor.position.toArray()};
  }
  window.katana={get diagnostics(){
    const {actor,ai}=encounter.focus;
    return {...fighterStatus(character),bladeSpeed:character.bladeSpeed,bladeTipViewport:character.tip.clone().project(camera).toArray(),
      enemy:{...fighterStatus(actor),phase:ai.phase,ai:{...ai.stats}},
      encounter:{stage:stageId,wave:encounter.wave+1,focused:encounter.focus.index+1,guards:encounter.guards.map(g=>({health:g.actor.health,phase:g.entrance.phase,isOut:g.actor.isOut}))},
      combat:{...encounter.stats,lastEvent:lastContact,started:phase==='fighting'||phase==='finished',phase,paused:isPaused(),sceneTime},
      effects:{...effects.stats},audio:{enabled:audio.enabled,muted:audio.muted,musicOn:audio.musicOn,...audio.stats},
      camera:{yaw:cameraYaw,targetYaw:followYaw(),viewOffset:cameraView.yaw,elevation:cameraView.elevation},targetHeading,mouseAim:aim.toArray()};
  }};
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();$('#error').hidden=false;$('#error').textContent='The graphics context was lost. Reload the page to return to the arena.';});
}

const params=new URLSearchParams(location.search);
const campaignId=params.get('stage');
const localPreview=['localhost','127.0.0.1','[::1]'].includes(location.hostname)?params.get('preview'):null;
const preview=campaignId===null && localPreview!==null;
const requestedStage=canonicalStageId(campaignId??localPreview??'road');
const stage=stageChoices().find(s=>s.id===requestedStage);
try {
  if(campaignId===null && localPreview==='victory') {
    await openVictoryPreview();
  } else if(stage?.scene && (preview||stage.unlocked)) {
    await openDuel(stage,!preview);
  } else {
    window.location.replace('./index.html');
  }
} catch(error) {
  console.error(error);
  $('#loading').hidden=true;
  $('#loading').style.display='none';
  $('#error').hidden=false;
  $('#error').textContent='The arena could not load. Run START.bat and open the game in a browser with WebGL 2. '+error.message;
}

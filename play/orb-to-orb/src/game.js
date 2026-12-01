// Based on approved Orb to Orb two-level prototype.
// CRITICAL: Do not change physics/aim/sounds without explicit user approval; see AGENTS.md.
(()=>{
  const root=document.getElementById('orb-app-full-v1');
  if(!root||root.dataset.running)return;
  root.dataset.running='1';
  const canvas=root.querySelector('canvas');
  const playfield=root.querySelector('.playfield');
  const ctx=canvas.getContext('2d');
  if(!ctx)return;

  const W=420,H=710,R=19,PHYS_STEP=1/120,TOTAL_LEVELS=window.ORB_TOTAL_LEVELS;
  const hint=root.querySelector('.hint');
  // One interactive effects switch on the cover; there is no music control.
  const soundBtn={x:148,y:612,w:124,h:58};
  const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches===true;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

  const levels=window.ORB_LEVELS;
  const hazardMotion=window.ORB_HAZARD_MOTION;
  let settingsUi=null,settingsOpen=false;
  const completedLevels=new Set();
  // Optional private-editor preview. The normal game never sets this flag.
  const previewNumber=null;
  const campaign=window.ORB_CAMPAIGN;
  const run=new campaign.Run(previewNumber??1);

  const winImage=new Image();
  winImage.src='assets/screens/victory-overlay.png';
  const lossImage=new Image();
  lossImage.src='assets/screens/out-of-shots-overlay.png';
  const hazardHitImage=new Image();
  hazardHitImage.src='assets/screens/saw-hit-overlay.png';
  const menuImage=new Image();
  menuImage.src='assets/screens/menu-overlay.png';
  const sawImage=new Image();
  sawImage.src='assets/hazards/flat-saw.svg';
  const checkpointImage=new Image();
  checkpointImage.src='assets/screens/checkpoint-overlay.png';

  let audioCtx=null,soundEnabled=true,lastSoundTime=-1;
  try{soundEnabled=localStorage.getItem('orb-to-orb-effects')!=='off'}catch(_){ }
  function updateSoundLabel(){root.dataset.sound=soundEnabled?'on':'off';settingsUi?.refresh(settingsState());}
  updateSoundLabel();
  function unlockAudio(){
    if(!soundEnabled)return;
    try{
      if(!audioCtx){
        const AC=window.AudioContext||window.webkitAudioContext;
        if(!AC)return;
        audioCtx=new AC();
      }
      if(audioCtx.state==='suspended'||audioCtx.state==='interrupted')audioCtx.resume().catch(()=>{});
    }catch(_){ }
  }
  function playSfx(kind,velocity=300){
    if(!soundEnabled||!audioCtx||audioCtx.state!=='running')return;
    const t=audioCtx.currentTime;
    if(kind!=='win'&&t-lastSoundTime<0.065)return;
    lastSoundTime=t;
    const win=kind==='win', platform=kind==='platform';
    const f1=win?1000:platform?820:585;
    const f2=win?1240:platform?570:420;
    const duration=win?0.30:platform?0.17:0.12;
    const power=win?1:clamp(velocity/500,0.36,1);
    try{
      const osc=audioCtx.createOscillator();
      const gain=audioCtx.createGain();
      osc.type=win?'sine':platform?'triangle':'sine';
      osc.frequency.setValueAtTime(f1,t);
      osc.frequency.exponentialRampToValueAtTime(f2,t+duration);
      gain.gain.setValueAtTime(0.0001,t);
      gain.gain.exponentialRampToValueAtTime((win?0.12:0.085)*power,t+0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001,t+duration);
      osc.connect(gain);gain.connect(audioCtx.destination);
      osc.start(t);osc.stop(t+duration+0.015);
      osc.onended=()=>{try{osc.disconnect();gain.disconnect()}catch(_){ }};
    }catch(_){ }
  }
  function toggleSound(){
    soundEnabled=!soundEnabled;
    updateSoundLabel();
    try{localStorage.setItem('orb-to-orb-effects',soundEnabled?'on':'off')}catch(_){ }
    if(soundEnabled){unlockAudio();if(audioCtx?.state==='running')playSfx('platform',350)}
  }


  let screen='menu'; // menu, level, transition, checkpoint, lose, win
  let currentLevel=0;
  let mode='ready'; // ready, aim, flight, stopped, transition
  let ball={x:0,y:0,vx:0,vy:0};
  let aim={x:0,y:0};
  let pointerId=null;
  let throwsLeft=3;
  let acc=0,lastFrame=0,nowTime=0;
  let hazardTime=0,hazardPreviousTime=0;
  let sparks=[];
  let transition=null;
  let failureCause='shots';
  let playBtn=null,restartBtn=null,againBtn=null,continueBtn=null;
  let assetsReady=false,pageFocused=true;
  let screenTime=0,soundKnob=soundEnabled?1:0;
  const saveStore=window.ORB_SAVE.create(levels,{disabled:!!previewNumber});
  let saveClock=0,stateDirty=false,stepping=false,restoring=false;
  const screenImages=[menuImage,winImage,hazardHitImage,lossImage,sawImage,checkpointImage];

  function checkAssets(){
    assetsReady=screenImages.every(image=>image.complete&&image.naturalWidth>0);
    settingsUi?.setVisible(assetsReady&&screen!=='menu');
    if(assetsReady){
      status(sceneMessage());
    }
    else if(screenImages.some(image=>image.complete&&!image.naturalWidth)){
      status('Could not load game artwork. Please reload.');
    }else status('Loading game artwork…');
  }

  function isPaused(){return document.hidden||!pageFocused||settingsOpen;}
  function updateActivity(){
    lastFrame=0;
    acc=0;
    if(!isPaused())return;
    // A cancelled gesture must never consume a shot.
    const capturedPointer=pointerId;
    pointerId=null;
    if(mode==='aim'){
      mode='ready';
      status('Drag the ball in the launch direction, then release.');
    }
    if(capturedPointer!==null){try{canvas.releasePointerCapture(capturedPointer)}catch(_){ }}
    if(audioCtx?.state==='running')audioCtx.suspend().catch(()=>{});
    saveProgress(true);
  }
  document.addEventListener('visibilitychange',updateActivity);
  window.addEventListener('blur',()=>{pageFocused=false;updateActivity();});
  window.addEventListener('focus',()=>{pageFocused=true;updateActivity();});
  window.addEventListener('pagehide',()=>{pageFocused=false;updateActivity();saveProgress(true);});
  window.addEventListener('pageshow',()=>{pageFocused=true;updateActivity();});
  // iOS can require a release gesture after an interruption to resume Web Audio.
  canvas.addEventListener('touchend',unlockAudio,{passive:true});

  function status(msg){
    hint.textContent=msg+(saveStore.available?'':' Progress cannot be saved in this browser.');
    saveProgress(true);
  }

  function sceneMessage(){
    if(screen==='menu')return 'Press PLAY to start.';
    if(screen==='checkpoint')return 'Checkpoint '+run.checkpoint+'! Press CONTINUE.';
    if(screen==='transition')return 'Opening the next level…';
    if(screen==='win')return previewNumber?'Test level completed! Press PLAY AGAIN.':'Campaign completed! Press PLAY AGAIN.';
    if(screen==='lose')return (failureCause==='star'?'Saw hit. ':'Out of shots. ')+run.hearts+' hearts left. Press RESTART.';
    return mode==='flight'?'Reach the star. Shots left: '+throwsLeft+'.':'Drag the ball in the launch direction, then release.';
  }
  function saveProgress(force=false,delta=0){
    stateDirty=stateDirty||force;saveClock+=delta;
    if(previewNumber||restoring||stepping||!assetsReady||screen==='menu'||!stateDirty&&saveClock<0.25)return;
    const wave=transition?{time:transition.time,nextLevel:transition.nextLevel,swapped:transition.swapped,checkpointPending:!!transition.checkpointPending}:null;
    const saved=saveStore.write({screen,currentLevel,mode:mode==='aim'?'ready':mode,throwsLeft,
      ball:{...ball},hazardTime,acc:screen==='level'?Math.max(0,acc):0,screenTime:Math.min(screenTime,0.42),transition:wave,failureCause,
      run:{number:run.number,checkpoint:run.checkpoint,shotsPerLevel:run.shotsPerLevel,maxHearts:run.maxHearts,hearts:run.hearts,announced:[...run.announced]},
      completed:[...completedLevels]});
    root.dataset.save=saved?'saved':'unavailable';stateDirty=false;saveClock=0;
    if(!saved&&!saveStore.available&&!hint.textContent.includes('cannot be saved'))hint.textContent+=' Progress cannot be saved in this browser.';
  }
  function restoreProgress(){
    const saved=saveStore.load();
    if(!saved)return;
    restoring=true;
    currentLevel=saved.currentLevel;screen=saved.screen;mode=saved.mode;throwsLeft=saved.throwsLeft;
    ball={...saved.ball};aim={x:ball.x,y:ball.y};pointerId=null;
    hazardTime=hazardPreviousTime=saved.hazardTime;acc=saved.acc;screenTime=saved.screenTime;
    transition=saved.transition;failureCause=saved.failureCause;lastFrame=0;sparks=[];
    for(const key of ['number','checkpoint','shotsPerLevel','maxHearts','hearts'])run[key]=saved.run[key];
    run.announced=new Set(saved.run.announced);
    completedLevels.clear();for(const number of saved.completed)completedLevels.add(number);
    root.dataset.save='saved';status(sceneMessage());restoring=false;
  }

  function currentConfig(){return levels[currentLevel]}
  function levelNumber(levelIndex=currentLevel){return previewNumber??(levelIndex+1);}
  function prepareLevelEntry(){const notice=run.enter(levelNumber());throwsLeft=run.shotsPerLevel;return notice;}
  function showCheckpoint(){
    screen='checkpoint';screenTime=0;mode='ready';pointerId=null;acc=0;
    status('Checkpoint '+run.checkpoint+'! '+run.shotsPerLevel+' shots and '+run.maxHearts+' hearts. Press CONTINUE.');
  }
  function continueCheckpoint(){screen='level';mode='ready';acc=0;lastFrame=0;status('Drag the ball in the launch direction, then release.');}
  function setBallToStart(){
    hazardTime=hazardPreviousTime=0;
    const s=currentConfig().start;
    ball={x:s.x,y:s.y,vx:0,vy:0};
    aim={x:s.x,y:s.y};
  }
  function resetLevel(levelIndex=currentLevel){
    currentLevel=levelIndex;
    mode='ready';
    pointerId=null;
    const notice=prepareLevelEntry();
    failureCause='shots';
    acc=0;
    sparks=[];
    transition=null;
    setBallToStart();
    screen='level';
    status('Drag the ball in the launch direction, then release.');
    if(notice)showCheckpoint();
  }
  function startGame(){
    completedLevels.clear();
    run.reset(previewNumber??1);
    unlockAudio();
    resetLevel(0);
  }
  function goMenu(){
    screen='menu';
    screenTime=0;
    mode='ready';
    pointerId=null;
    throwsLeft=run.shotsPerLevel;
    sparks=[];
    transition=null;
    setBallToStart();
    status('Press PLAY to start.');
  }

  function impact(x,y,nx,ny,type='hit',surface='wall'){
    sparks.push({x,y,nx,ny,life:type==='win'?0.65:0.18,type});
    if(sparks.length>12)sparks.shift();
    playSfx(type==='win'?'win':surface,Math.hypot(ball.vx,ball.vy));
  }

  function beginTransition(){
    recordCompletion();
    const oldGoal=currentConfig().goal;
    const nextIndex=currentLevel+1;
    const nextGoal=levels[nextIndex].goal;
    transition={
      time:0,
      fromGoal:{x:oldGoal.x,y:oldGoal.y},
      toGoal:{x:nextGoal.x,y:nextGoal.y},
      nextLevel:nextIndex,
      swapped:false,
      colorReveal:false,
    };
    screen='transition';
    mode='transition';
    ball.vx=0;ball.vy=0;ball.x=oldGoal.x;ball.y=oldGoal.y;
    status('Opening the next level…');
  }

  function loseGame(reason='shots'){
    if(screen!=='level')return;
    run.lose();
    const capturedPointer=pointerId;
    failureCause=reason;
    screen='lose';
    screenTime=0;
    mode='ready';
    pointerId=null;
    if(capturedPointer!==null){try{canvas.releasePointerCapture(capturedPointer)}catch(_){ }}
    const destination=run.hearts>0?'Retry this level.':previewNumber?'Restart this test.':'Return to checkpoint '+run.checkpoint+'.';
    status((reason==='star'?'Saw hit. ':'Out of shots. ')+run.hearts+' hearts left. '+destination+' Press RESTART.');
  }

  function restartAfterLoss(){
    const retry=run.retry();
    if(retry.checkpointReset)for(const n of completedLevels)if(n>=retry.number)completedLevels.delete(n);
    resetLevel(previewNumber?0:retry.number-1);
  }

  function winGame(){
    recordCompletion();
    screen='win';
    screenTime=0;
    mode='ready';
    pointerId=null;
    status(previewNumber?'Test level completed! Press PLAY AGAIN.':levels.length===TOTAL_LEVELS?'You completed all 30 levels! Press PLAY AGAIN.':'Prototype completed! Press PLAY AGAIN.');
  }

  function recordCompletion(){completedLevels.add(previewNumber??(currentLevel+1));}
  function settingsState(){
    return {sound:soundEnabled,total:TOTAL_LEVELS,current:levelNumber(),completed:[...completedLevels],bg:currentConfig().bg,
      canRetry:!['menu','checkpoint','transition'].includes(screen),preview:!!previewNumber,checkpoint:run.checkpoint,hearts:run.hearts,maxHearts:run.maxHearts,
      retryLabel:screen==='lose'&&run.hearts===0?(previewNumber?'RESTART TEST':'RESTART CHECKPOINT'):'RETRY LEVEL'};
  }
  settingsUi=window.ORB_SETTINGS_UI.create(root,{
    onOpen(){settingsOpen=true;updateActivity();return settingsState();},
    onClose(){settingsOpen=false;updateActivity();if(!document.hidden&&pageFocused)unlockAudio();},
    onToggleSound(){toggleSound();},
    onRetry(){if(screen==='checkpoint'||screen==='transition')return;if(screen==='lose')restartAfterLoss();else resetLevel(currentLevel);},
    onStartOver(){startGame();}
  });

  function pos(e){
    const r=canvas.getBoundingClientRect();
    return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height};
  }
  function pointInRect(p,rect){
    return rect && p.x>=rect.x && p.x<=rect.x+rect.w && p.y>=rect.y && p.y<=rect.y+rect.h;
  }

  canvas.addEventListener('pointerdown',e=>{
    if(e.isPrimary===false||e.pointerType==='mouse'&&e.button!==0)return;
    if(!assetsReady||isPaused())return;
    const p=pos(e);
    unlockAudio();

    if(screen==='menu'){
      if(pointInRect(p,soundBtn)){toggleSound();return;}
      if(pointInRect(p,playBtn)){ startGame(); }
      return;
    }
    if(screen==='lose'){
      if(pointInRect(p,restartBtn)){ restartAfterLoss(); }
      return;
    }
    if(screen==='checkpoint'){
      if(pointInRect(p,continueBtn))continueCheckpoint();
      return;
    }
    if(screen==='win'){
      if(pointInRect(p,againBtn)){ startGame(); }
      return;
    }
    if(screen!=='level')return;
    if(mode!=='ready'&&mode!=='stopped')return;
    if(throwsLeft<=0)return;
    if(Math.hypot(p.x-ball.x,p.y-ball.y)>44)return;
    e.preventDefault();
    pointerId=e.pointerId;
    mode='aim';
    aim=p;
    status('The dotted line shows direction. Drag farther for more power.');
    try{canvas.setPointerCapture(e.pointerId)}catch(_){ }
  },{passive:false});
  canvas.addEventListener('pointermove',e=>{
    if(screen==='level'&&mode==='aim'&&e.pointerId===pointerId){
      e.preventDefault();
      aim=pos(e);
    }
  },{passive:false});
  function finishAim(e){
    unlockAudio();
    if(screen!=='level'||mode!=='aim'||e.pointerId!==pointerId)return;
    e.preventDefault();
    aim=pos(e);
    pointerId=null;
    try{canvas.releasePointerCapture(e.pointerId)}catch(_){ }
    const dx=aim.x-ball.x,dy=aim.y-ball.y,dist=Math.hypot(dx,dy);
    if(dist<10){
      mode='ready';
      status('Drag a little farther to launch the ball.');
      return;
    }
    const multiplier=Math.min(1,190/(dist||1));
    ball.vx=dx*multiplier*3.8;
    ball.vy=dy*multiplier*3.8;
    throwsLeft--;
    mode='flight';
    status('Reach the star. Shots left: '+throwsLeft+'.');
  }
  canvas.addEventListener('pointerup',finishAim,{passive:false});
  function cancelPointer(e){
    if(e.pointerId!==pointerId)return;
    pointerId=null;mode='ready';
    try{canvas.releasePointerCapture(e.pointerId)}catch(_){ }
    status('Try again.');
  }
  canvas.addEventListener('pointercancel',cancelPointer);
  canvas.addEventListener('lostpointercapture',cancelPointer);
  canvas.addEventListener('contextmenu',e=>e.preventDefault());

  function wallCheck(){
    if(ball.x<R){ ball.x=R; if(ball.vx<0){ ball.vx=-ball.vx*0.86; impact(0,ball.y,1,0);} }
    else if(ball.x>W-R){ ball.x=W-R; if(ball.vx>0){ ball.vx=-ball.vx*0.86; impact(W,ball.y,-1,0);} }
    if(ball.y<R){ ball.y=R; if(ball.vy<0){ ball.vy=-ball.vy*0.86; impact(ball.x,0,0,1);} }
    else if(ball.y>H-R){ ball.y=H-R; if(ball.vy>0){ ball.vy=-ball.vy*0.86; impact(ball.x,H,0,-1);} }
  }
  function collideCapsule(p){
    const sx=p.x2-p.x1,sy=p.y2-p.y1,den=sx*sx+sy*sy;
    const t=clamp(((ball.x-p.x1)*sx+(ball.y-p.y1)*sy)/den,0,1);
    const cx=p.x1+sx*t,cy=p.y1+sy*t;
    let dx=ball.x-cx,dy=ball.y-cy,dist=Math.hypot(dx,dy);
    const minDist=R+p.r;
    if(dist>=minDist)return;
    if(dist<0.0001){dx=-sy/Math.sqrt(den);dy=sx/Math.sqrt(den);dist=1;}
    const nx=dx/dist,ny=dy/dist;
    ball.x+=nx*(minDist-dist+0.12);
    ball.y+=ny*(minDist-dist+0.12);
    const dot=ball.vx*nx+ball.vy*ny;
    if(dot<-0.1){
      const restitution=0.89;
      ball.vx-=(1+restitution)*dot*nx;
      ball.vy-=(1+restitution)*dot*ny;
      impact(cx+nx*p.r,cy+ny*p.r,nx,ny,'hit','platform');
    }
  }
  function segmentTouchesCircle(x1,y1,x2,y2,cx,cy,r){
    const dx=x2-x1,dy=y2-y1,l2=dx*dx+dy*dy;
    const t=l2?clamp(((cx-x1)*dx+(cy-y1)*dy)/l2,0,1):0;
    return Math.hypot(cx-(x1+t*dx),cy-(y1+t*dy))<=r;
  }
  function checkDanger(prevX,prevY,movingOnly=false){
    const dangers=currentConfig().hazards||[];
    for(const h of dangers){
      if(movingOnly&&!h.motion)continue;
      const touched=h.motion
        ?hazardMotion.touchesBall(h,{x:prevX,y:prevY},ball,hazardPreviousTime,hazardTime,R)
        :segmentTouchesCircle(prevX,prevY,ball.x,ball.y,h.x,h.y,R+h.hitR);
      if(touched){
        impact(ball.x,ball.y,0,-1,'hit','wall');
        ball.vx=ball.vy=0;
        loseGame('star');
        return true;
      }
    }
    return false;
  }
  function checkGoal(prevX,prevY){
    const goal=currentConfig().goal;
    const dx=ball.x-prevX,dy=ball.y-prevY,len2=dx*dx+dy*dy;
    let t=0;
    if(len2>0)t=clamp(((goal.x-prevX)*dx+(goal.y-prevY)*dy)/len2,0,1);
    const nx=prevX+dx*t,ny=prevY+dy*t;
    const d=Math.hypot(goal.x-nx,goal.y-ny);
    if(d<=goal.r+R){
      ball.vx=0;ball.vy=0;ball.x=goal.x;ball.y=goal.y;
      impact(goal.x,goal.y,0,-1,'win');
      if(currentLevel<levels.length-1)beginTransition();
      else winGame();
      return true;
    }
    return false;
  }
  function physicsUpdate(dt){
    if(screen!=='level'||mode!=='flight')return;
    const prevX=ball.x,prevY=ball.y;
    ball.x+=ball.vx*dt; ball.y+=ball.vy*dt;
    for(const o of currentConfig().obstacles)collideCapsule(o);
    wallCheck();
    if(checkDanger(prevX,prevY))return;
    if(checkGoal(prevX,prevY))return;
    const damp=Math.exp(-0.56*dt);
    ball.vx*=damp; ball.vy*=damp;
    if(Math.hypot(ball.vx,ball.vy)<12){
      ball.vx=0;ball.vy=0;
      if(throwsLeft===0)loseGame();
      else { mode='stopped'; status('Ball stopped. Shots left: '+throwsLeft+'.'); }
    }
  }

  function updateTransition(dt){
    if(screen!=='transition'||!transition)return;
    transition.time+=dt;
    if(transition.time>=0.58&&!transition.swapped){
      transition.swapped=true;
      currentLevel=transition.nextLevel;
      transition.checkpointPending=prepareLevelEntry();
      setBallToStart();
      sparks=[];
      acc=0;
      status('LEVEL '+levelNumber()+' / '+TOTAL_LEVELS+'. Reach the star in '+throwsLeft+' shots.');
    }
    if(transition.time>=1.06){
      const notice=transition.checkpointPending;
      transition=null;
      screen='level';
      mode='ready';
      if(notice)showCheckpoint();
    }
  }

  function theme(levelIndex=currentLevel){
    const bg=levels[levelIndex].bg;
    const g=ctx.createRadialGradient(W*0.51,H*0.46,18,W*0.50,H*0.44,H*0.72);
    g.addColorStop(0,bg[0]); g.addColorStop(0.65,bg[1]); g.addColorStop(1,bg[2]);
    return g;
  }
  function fillBackground(levelIndex=currentLevel){
    ctx.fillStyle=theme(levelIndex);
    ctx.fillRect(0,0,W,H);
  }

  function drawShadowCapsule(x1,y1,x2,y2,r){
    ctx.save();
    ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(x1+2,y1+5);ctx.lineTo(x2+2,y2+5);
    ctx.lineWidth=r*2;ctx.strokeStyle='rgba(128,11,54,0.58)';ctx.stroke();
    ctx.restore();
  }
  function drawObstacle(o){
    drawShadowCapsule(o.x1,o.y1,o.x2,o.y2,o.r);
    ctx.save();
    ctx.lineCap='round';
    const grad=ctx.createLinearGradient(o.x1,o.y1,o.x2,o.y2);
    grad.addColorStop(0,'#fffdf3'); grad.addColorStop(1,'#ffe8d7');
    ctx.beginPath();ctx.moveTo(o.x1,o.y1);ctx.lineTo(o.x2,o.y2);
    ctx.lineWidth=o.r*2;ctx.strokeStyle=grad;ctx.stroke();
    ctx.restore();
  }
  function drawGoal(levelIndex=currentLevel){
    const goal=levels[levelIndex].goal;
    const t=(Math.sin(nowTime*0.0026)+1)/2;
    const pulseR=goal.r+15+t*8;
    ctx.save();
    ctx.strokeStyle=`rgba(255,248,238,${0.34-0.17*t})`;
    ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(goal.x,goal.y,pulseR,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.arc(goal.x,goal.y,pulseR+8,0,Math.PI*2);ctx.strokeStyle=`rgba(255,248,238,${0.17-0.10*t})`;ctx.stroke();
    ctx.beginPath();ctx.arc(goal.x+2,goal.y+5,goal.r+9,0,Math.PI*2);ctx.strokeStyle='rgba(128,11,54,0.54)';ctx.lineWidth=6;ctx.stroke();
    // Same background, one flat darker tone inside the cream rim; no inner shadow.
    ctx.beginPath();ctx.arc(goal.x,goal.y,goal.r+9,0,Math.PI*2);
    ctx.fillStyle=theme(levelIndex);ctx.fill();
    ctx.fillStyle='rgba(0,0,0,0.20)';ctx.fill();
    ctx.beginPath();ctx.arc(goal.x,goal.y,goal.r+9,0,Math.PI*2);ctx.strokeStyle='#fff5e8';ctx.lineWidth=6;ctx.stroke();
    const grad=ctx.createLinearGradient(goal.x-goal.r,goal.y-goal.r,goal.x+goal.r,goal.y+goal.r);
    grad.addColorStop(0,'#fffef5');grad.addColorStop(1,'#ffe9d8');
    ctx.beginPath();
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5-Math.PI/2;
      const rr=i%2?goal.r*0.45:goal.r*0.95;
      const px=goal.x+Math.cos(a)*rr;
      const py=goal.y+Math.sin(a)*rr;
      if(i===0)ctx.moveTo(px,py); else ctx.lineTo(px,py);
    }
    ctx.closePath();ctx.fillStyle=grad;ctx.fill();
    ctx.restore();
  }
  function drawHazards(levelIndex=currentLevel){
    const hazards=levels[levelIndex].hazards||[];
    for(const h of hazards){
      const p=h.motion?hazardMotion.positionAt(h,hazardTime):h;
      ctx.save();
      ctx.translate(p.x,p.y);
      ctx.rotate(nowTime/1000*h.angularSpeed);
      // Canvas shadows stay in bitmap axes, so scale the 2px/5px offset for DPR.
      ctx.shadowColor='rgba(26,20,32,0.3)';
      ctx.shadowBlur=0;
      ctx.shadowOffsetX=2*canvas.width/W;
      ctx.shadowOffsetY=5*canvas.height/H;
      const half=h.r*30/29; // SVG viewBox ±30, tooth tips at radius 29.
      ctx.drawImage(sawImage,-half,-half,half*2,half*2);
      ctx.restore();
    }
  }
  function drawHeader(levelIndex=currentLevel){
    campaign.drawHud(ctx,{number:levelNumber(levelIndex),total:TOTAL_LEVELS,hearts:run.hearts,maxHearts:run.maxHearts,shotsLeft:throwsLeft,shotsPerLevel:run.shotsPerLevel});
  }
  function drawAim(){
    if(screen!=='level'||mode!=='aim')return;
    const dx=aim.x-ball.x,dy=aim.y-ball.y,l=Math.hypot(dx,dy);
    const s=Math.min(1,190/(l||1));
    const endX=ball.x+dx*s,endY=ball.y+dy*s;
    if(l<2)return;
    ctx.save();
    ctx.strokeStyle='#fff9ed';ctx.lineCap='round';ctx.lineWidth=5;ctx.setLineDash([6,12]);
    ctx.beginPath();ctx.moveTo(ball.x,ball.y);ctx.lineTo(endX,endY);ctx.stroke();
    ctx.setLineDash([]);ctx.lineWidth=3;ctx.strokeStyle='rgba(255,250,238,.96)';
    ctx.beginPath();ctx.arc(endX,endY,13,0,Math.PI*2);ctx.stroke();
    ctx.globalAlpha=0.62;ctx.beginPath();ctx.arc(endX,endY,22,0,Math.PI*2);ctx.stroke();
    ctx.restore();
  }
  function drawSparks(){
    for(const s of sparks){
      const max=s.type==='win'?0.65:0.18;
      const f=s.life/max;
      ctx.save();
      ctx.strokeStyle=`rgba(255,251,238,${f*0.92})`;
      ctx.lineWidth=s.type==='win'?4:3.6;
      ctx.lineCap='round';
      if(s.type==='win'){
        for(let i=0;i<8;i++){
          const a=i*Math.PI/4;
          const near=18+(1-f)*6,far=near+14*f;
          ctx.beginPath();
          ctx.moveTo(s.x+Math.cos(a)*near,s.y+Math.sin(a)*near);
          ctx.lineTo(s.x+Math.cos(a)*far,s.y+Math.sin(a)*far);
          ctx.stroke();
        }
      }else{
        const base=Math.atan2(s.ny,s.nx);
        for(let i=-1;i<=1;i++){
          const a=base+i*0.68;
          const near=7+(1-f)*6,far=near+12*f;
          ctx.beginPath();
          ctx.moveTo(s.x+Math.cos(a)*near,s.y+Math.sin(a)*near);
          ctx.lineTo(s.x+Math.cos(a)*far,s.y+Math.sin(a)*far);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }
  function drawBall(){
    if((screen==='level'&&(mode==='ready'||mode==='stopped')) || screen==='transition'){
      ctx.strokeStyle=`rgba(255,250,239,${0.10+0.055*Math.sin(nowTime*0.004)})`;
      ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(ball.x,ball.y,R+11,0,Math.PI*2);ctx.stroke();
    }
    ctx.fillStyle='rgba(128,11,54,0.56)';
    ctx.beginPath();ctx.arc(ball.x+2,ball.y+5,R,0,Math.PI*2);ctx.fill();
    const g=ctx.createLinearGradient(ball.x-R,ball.y-R,ball.x+R,ball.y+R);
    g.addColorStop(0,'#ffffff');g.addColorStop(1,'#ffe9d9');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(ball.x,ball.y,R,0,Math.PI*2);ctx.fill();
  }
  function drawScreenArt(art,scale=1,offsetY=0){
    const w=W*scale,h=w*art.naturalHeight/art.naturalWidth;
    const frame={x:(W-w)/2,y:(H-h)/2+offsetY,w,h};
    ctx.drawImage(art,frame.x,frame.y,frame.w,frame.h);
    return frame;
  }
  function artworkButton(frame,rect,sourceW=941,sourceH=1672){
    // Hit areas use the same source dimensions and transform as the artwork.
    return {x:frame.x+rect.x/sourceW*frame.w,y:frame.y+rect.y/sourceH*frame.h,
      w:rect.w/sourceW*frame.w,h:rect.h/sourceH*frame.h};
  }
  function screenEntrance(){
    return reducedMotion?1:1-Math.pow(1-clamp(screenTime/0.42,0,1),3);
  }
  function drawSoundSwitch(){
    ctx.save();
    ctx.fillStyle='#fff4e8';ctx.strokeStyle='rgba(255,244,232,0.8)';ctx.lineWidth=2.5;
    ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();ctx.moveTo(160,636);ctx.lineTo(168,636);ctx.lineTo(178,628);
    ctx.lineTo(178,653);ctx.lineTo(168,645);ctx.lineTo(160,645);ctx.closePath();ctx.fill();
    if(soundEnabled){
      for(const radius of [8,14]){ctx.beginPath();ctx.arc(180,640.5,radius,-Math.PI/3,Math.PI/3);ctx.stroke();}
    }else{
      ctx.beginPath();ctx.moveTo(185,636);ctx.lineTo(193,645);
      ctx.moveTo(193,636);ctx.lineTo(185,645);ctx.stroke();
    }
    ctx.fillStyle=soundEnabled?'rgba(255,244,232,0.19)':'rgba(255,244,232,0.05)';
    ctx.beginPath();ctx.roundRect(201,627,56,28,14);ctx.fill();ctx.stroke();
    ctx.fillStyle='#fff4e8';ctx.beginPath();ctx.arc(215+28*soundKnob,641,10,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }
  function menuBackground(){
    // Cover and its goal interior use the exact live Level 1 radial gradient.
    return theme(0);
  }
  function drawMenuHand(x,y,alpha){
    // Simple cream pointing hand; the tip follows the same forward drag as play.
    ctx.save();ctx.globalAlpha*=alpha;ctx.translate(x,y);ctx.rotate(-0.42);
    ctx.beginPath();ctx.moveTo(-6,32);ctx.lineTo(-6,3);
    ctx.bezierCurveTo(-6,-5,5,-5,5,3);ctx.lineTo(5,20);
    ctx.bezierCurveTo(5,12,15,12,15,21);
    ctx.bezierCurveTo(15,15,25,17,25,25);
    ctx.bezierCurveTo(26,20,34,23,34,31);ctx.lineTo(34,43);
    ctx.bezierCurveTo(34,59,26,67,14,67);
    ctx.bezierCurveTo(4,67,0,62,-5,56);ctx.lineTo(-16,43);
    ctx.bezierCurveTo(-22,36,-15,29,-9,35);ctx.lineTo(-6,39);ctx.closePath();
    ctx.fillStyle='#fff4e8';ctx.fill();
    ctx.strokeStyle='rgba(68,36,56,0.45)';ctx.lineWidth=1.5;ctx.lineJoin='round';ctx.stroke();
    ctx.restore();
  }
  function drawMenuTutorial(){
    // Decorative animation only: no physics, shots, campaign state or audio events.
    const t=reducedMotion?1.75:screenTime%5.8;
    const smooth=value=>{const p=clamp(value,0,1);return p*p*(3-2*p);};
    const start={x:117,y:423},goal={x:302,y:273};
    const drag=smooth((t-0.65)/1.5);
    const finger={x:start.x+104*drag,y:start.y-84*drag};
    const flight=clamp((t-2.55)/0.72,0,1);
    const travel=1-Math.pow(1-flight,2);
    const hit=clamp((t-3.27)/0.7,0,1);
    ctx.save();
    // Same cream ring/star and flat darker interior as the actual goal.
    ctx.lineWidth=6;
    ctx.beginPath();ctx.arc(goal.x+2,goal.y+5,26,0,Math.PI*2);
    ctx.strokeStyle='rgba(44,27,48,0.22)';ctx.stroke();
    ctx.beginPath();ctx.arc(goal.x,goal.y,26,0,Math.PI*2);
    ctx.fillStyle=menuBackground();ctx.fill();ctx.fillStyle='rgba(0,0,0,0.20)';ctx.fill();
    ctx.strokeStyle='#fff5e8';ctx.stroke();
    const cream=ctx.createLinearGradient(goal.x-17,goal.y-17,goal.x+17,goal.y+17);
    cream.addColorStop(0,'#fffef5');cream.addColorStop(1,'#ffe9d8');
    ctx.beginPath();
    for(let i=0;i<10;i++){
      const angle=i*Math.PI/5-Math.PI/2,radius=i%2?17*0.45:17*0.95;
      const x=goal.x+Math.cos(angle)*radius,y=goal.y+Math.sin(angle)*radius;
      if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.closePath();ctx.fillStyle=cream;ctx.fill();
    if(t>=3.27&&hit<1){
      ctx.strokeStyle=`rgba(255,249,237,${(1-hit)*0.85})`;ctx.lineWidth=3;ctx.lineCap='round';
      for(let i=0;i<5;i++){
        const a=i*Math.PI*2/5-Math.PI/2,near=36+hit*7,far=near+9*(1-hit);
        ctx.beginPath();ctx.moveTo(goal.x+Math.cos(a)*near,goal.y+Math.sin(a)*near);
        ctx.lineTo(goal.x+Math.cos(a)*far,goal.y+Math.sin(a)*far);ctx.stroke();
      }
    }
    if(t<2.55&&drag>0){
      ctx.save();ctx.globalAlpha*=smooth((t-0.65)/0.3);
      ctx.strokeStyle='#fff9ed';ctx.lineCap='round';ctx.lineWidth=5;ctx.setLineDash([6,12]);
      ctx.beginPath();ctx.moveTo(start.x,start.y);ctx.lineTo(finger.x,finger.y);ctx.stroke();ctx.setLineDash([]);
      ctx.lineWidth=3;ctx.beginPath();ctx.arc(finger.x,finger.y,13,0,Math.PI*2);ctx.stroke();
      ctx.globalAlpha*=0.62;ctx.beginPath();ctx.arc(finger.x,finger.y,22,0,Math.PI*2);ctx.stroke();ctx.restore();
    }
    if(t<3.27||t>5){
      const appear=t>5?smooth((t-5)/0.45):1;
      const absorb=1-smooth((flight-0.78)/0.22);
      const x=t>5?start.x:start.x+(goal.x-start.x)*travel;
      const y=t>5?start.y:start.y+(goal.y-start.y)*travel;
      ctx.save();ctx.globalAlpha*=appear*(t>5?1:absorb);
      ctx.fillStyle='rgba(44,27,48,0.24)';ctx.beginPath();ctx.arc(x+2,y+5,R,0,Math.PI*2);ctx.fill();
      const ballCream=ctx.createLinearGradient(x-R,y-R,x+R,y+R);
      ballCream.addColorStop(0,'#ffffff');ballCream.addColorStop(1,'#ffe9d9');
      ctx.fillStyle=ballCream;ctx.beginPath();ctx.arc(x,y,R,0,Math.PI*2);ctx.fill();ctx.restore();
    }
    if(t<2.6)drawMenuHand(finger.x,finger.y,smooth((t-0.2)/0.4)*(1-smooth((t-2.3)/0.3)));
    ctx.restore();
  }
  function drawMenu(){
    ctx.fillStyle=menuBackground();ctx.fillRect(0,0,W,H);
    ctx.save();ctx.globalAlpha=screenEntrance();
    // Two flat image sprites retain the custom logo/PLAY lettering. Their live
    // background shows through the cutout letters; middle artwork is animated.
    ctx.save();ctx.shadowColor='rgba(44,27,48,0.22)';ctx.shadowBlur=0;
    ctx.shadowOffsetX=2*canvas.width/W;ctx.shadowOffsetY=4*canvas.height/H;
    ctx.drawImage(menuImage,114,80,748,270,53,54,314,113);
    ctx.drawImage(menuImage,224,1252,532,188,102,526,216,80);
    ctx.restore();
    playBtn={x:107,y:531,w:206,h:70};
    drawMenuTutorial();
    drawSoundSwitch();
    ctx.restore();
  }
  function drawLevel(){
    fillBackground(currentLevel);
    drawHeader(currentLevel);
    for(const o of currentConfig().obstacles)drawObstacle(o);
    drawGoal(currentLevel);
    drawHazards(currentLevel);
    drawAim();
    drawSparks();
    drawBall();
  }
  function drawTransition(){
    fillBackground(currentLevel===0?0:currentLevel);
    drawHeader(transition.swapped?currentLevel:currentLevel);
    const levelIdx=transition.swapped?currentLevel:(transition.nextLevel-1);
    for(const o of levels[levelIdx].obstacles)drawObstacle(o);
    drawGoal(levelIdx);
    drawHazards(levelIdx);
    if(!transition.swapped)drawBall();
    const maxRadius=Math.max(
      Math.hypot(transition.fromGoal.x,transition.fromGoal.y),
      Math.hypot(W-transition.fromGoal.x,transition.fromGoal.y),
      Math.hypot(transition.fromGoal.x,H-transition.fromGoal.y),
      Math.hypot(W-transition.fromGoal.x,H-transition.fromGoal.y)
    )+6;
    const whiteT=clamp(transition.time/0.52,0,1);
    const whiteEase=1-Math.pow(1-whiteT,3);
    ctx.save();ctx.fillStyle='#ffffff';ctx.beginPath();ctx.arc(transition.fromGoal.x,transition.fromGoal.y,maxRadius*whiteEase,0,Math.PI*2);ctx.fill();ctx.restore();
    if(transition.time>=0.58){
      const revealProgress=clamp((transition.time-0.58)/0.36,0,1);
      const revealRadius=Math.max(
        Math.hypot(transition.toGoal.x,transition.toGoal.y),
        Math.hypot(W-transition.toGoal.x,transition.toGoal.y),
        Math.hypot(transition.toGoal.x,H-transition.toGoal.y),
        Math.hypot(W-transition.toGoal.x,H-transition.toGoal.y)
      )+6;
      const revealEase=1-Math.pow(1-revealProgress,3);
      ctx.save();
      ctx.beginPath();ctx.arc(transition.toGoal.x,transition.toGoal.y,revealRadius*revealEase,0,Math.PI*2);ctx.clip();
      fillBackground(transition.nextLevel);
      drawHeader(transition.nextLevel);
      for(const o of levels[transition.nextLevel].obstacles)drawObstacle(o);
      drawGoal(transition.nextLevel);
      drawHazards(transition.nextLevel);
      if(transition.swapped)drawBall();
      ctx.restore();
    }
  }
  function drawResultArt(art){
    const ease=screenEntrance();
    ctx.save();ctx.globalAlpha=ease;
    const frame=drawScreenArt(art,0.985+0.015*ease,(1-ease)*12);
    ctx.restore();
    return frame;
  }
  function drawLose(){
    // Real level gradient stays underneath the transparent image on every level.
    fillBackground(currentLevel);
    const art=failureCause==='star'?hazardHitImage:lossImage;
    const ease=screenEntrance(),scale=0.985+0.015*ease;
    const w=W*scale,h=w*art.naturalHeight/art.naturalWidth;
    const frame={x:(W-w)/2,y:(H-h)/2+(1-ease)*12,w,h};
    // The transparent gap separates the original emblem/title and button.
    // Draw these two image regions apart without editing or redrawing the art.
    const splitY=1135,pixelScale=w/art.naturalWidth,buttonOffset=26*scale;
    ctx.save();ctx.globalAlpha=ease;
    ctx.drawImage(art,0,0,art.naturalWidth,splitY,
      frame.x,frame.y-26*scale,w,splitY*pixelScale);
    ctx.drawImage(art,0,splitY,art.naturalWidth,art.naturalHeight-splitY,
      frame.x,frame.y+splitY*pixelScale+buttonOffset,w,(art.naturalHeight-splitY)*pixelScale);
    ctx.restore();
    ctx.save();ctx.globalAlpha=screenEntrance();ctx.translate(frame.x,frame.y);ctx.scale(frame.w/W,frame.w/W);
    campaign.drawHearts(ctx,{remaining:run.hearts,max:run.maxHearts,y:1096/941*W+6,size:1.3,gap:34});
    ctx.fillStyle='#fff4e8';ctx.textAlign='center';ctx.font='700 17px system-ui,Arial,sans-serif';
    const caption=run.hearts>0?run.hearts+(run.hearts===1?' HEART LEFT':' HEARTS LEFT'):previewNumber?'0 LEFT · RESTART TEST':'0 LEFT · CHECKPOINT '+run.checkpoint;
    ctx.fillText(caption,W/2,1160/941*W+10,340);ctx.restore();
    restartBtn=artworkButton(frame,{x:115,y:1190,w:710,h:182});
    restartBtn.y+=buttonOffset;
  }
  function drawCheckpoint(){
    fillBackground(currentLevel);
    ctx.save();ctx.globalAlpha=screenEntrance();ctx.fillStyle='rgba(255,244,232,.08)';
    const x=W/2,y=H*.25,r=H*2;
    for(let i=0;i<18;i++){
      const a=i*Math.PI/9,b=a+Math.PI/18;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r);ctx.lineTo(x+Math.cos(b)*r,y+Math.sin(b)*r);ctx.closePath();ctx.fill();
    }
    ctx.restore();
    const frame=drawResultArt(checkpointImage);
    continueBtn=artworkButton(frame,{x:128,y:1239,w:685,h:184},checkpointImage.naturalWidth,checkpointImage.naturalHeight);
  }
  function drawWin(){
    fillBackground(currentLevel);
    const frame=drawResultArt(winImage);
    againBtn=artworkButton(frame,{x:132,y:1241,w:677,h:180});
  }
  function drawScene(){
    ctx.clearRect(0,0,W,H);
    playBtn=restartBtn=againBtn=continueBtn=null;
    settingsUi.setVisible(screen!=='menu');
    if(screen==='menu')drawMenu();
    else if(screen==='level')drawLevel();
    else if(screen==='transition')drawTransition();
    else if(screen==='lose')drawLose();
    else if(screen==='checkpoint')drawCheckpoint();
    else if(screen==='win')drawWin();
  }

  function loop(ms){
    if(!assetsReady||isPaused()){
      lastFrame=0;
      if(root.isConnected)requestAnimationFrame(loop);
      return;
    }
    nowTime=ms;
    const delta=lastFrame?Math.min((ms-lastFrame)/1000,0.05):0;
    lastFrame=ms;

    if(screen==='level'&&(mode==='flight'||currentConfig().hazards?.some(h=>h.motion))){
      acc+=delta;
      let loops=0;
      stepping=true;
      while(acc>=PHYS_STEP&&loops++<7&&screen==='level'){
        hazardPreviousTime=hazardTime;
        hazardTime+=PHYS_STEP;
        if(mode==='flight')physicsUpdate(PHYS_STEP);
        else checkDanger(ball.x,ball.y,true);
        acc-=PHYS_STEP;
      }
      stepping=false;
    }else acc=0;

    if(screen==='transition')updateTransition(delta);

    if(screen==='menu'||screen==='lose'||screen==='win'||screen==='checkpoint')screenTime+=delta;
    const soundTarget=soundEnabled?1:0;
    soundKnob=reducedMotion?soundTarget:soundKnob+(soundTarget-soundKnob)*(1-Math.exp(-20*delta));

    sparks.forEach(s=>s.life-=delta);
    sparks=sparks.filter(s=>s.life>0);
    saveProgress(false,delta);

    drawScene();

    if(root.isConnected)requestAnimationFrame(loop);
  }

  function sizeCanvas(){
    // Fit the iframe in both axes; logical coordinates and physics stay 420 × 710.
    const area=playfield.getBoundingClientRect();
    const displayWidth=Math.max(1,Math.min(430,area.width,area.height*W/H));
    canvas.style.width=displayWidth+'px';
    canvas.style.height=(displayWidth*H/W)+'px';
    const ratio=clamp(window.devicePixelRatio||1,1,2.5);
    const pixelWidth=Math.round(W*ratio),pixelHeight=Math.round(H*ratio);
    if(canvas.width!==pixelWidth)canvas.width=pixelWidth;
    if(canvas.height!==pixelHeight)canvas.height=pixelHeight;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    settingsUi.fitToCanvas();
    // Resizing resets a Canvas bitmap. Restore the frozen scene even when
    // focus/options pause the simulation; never advance physics or timers here.
    if(assetsReady)drawScene();
  }
  sizeCanvas();
  window.addEventListener('resize',sizeCanvas);
  window.visualViewport?.addEventListener('resize',sizeCanvas);

  setBallToStart();
  goMenu();
  if(previewNumber)resetLevel(0);
  else restoreProgress();
  for(const image of screenImages){
    image.addEventListener('load',checkAssets);
    image.addEventListener('error',checkAssets);
  }
  checkAssets();
  requestAnimationFrame(loop);
})();

// Local single-device resume. Editor previews never read or write this slot.
(()=>{
  'use strict';
  const KEY='orb-to-orb-progress-v1',VERSION=1;
  const finite=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
  const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
  function revision(levels){
    let hash=2166136261;
    for(const char of JSON.stringify(levels)){hash^=char.charCodeAt(0);hash=Math.imul(hash,16777619);}
    return (hash>>>0).toString(16);
  }
  function create(levels,{disabled=false}={}){
    const campaign=revision(levels);
    let available=true,lastWritten=null;
    function validate(value){
      if(!value||value.version!==VERSION||value.campaign!==campaign)return null;
      const {screen,currentLevel,mode,throwsLeft,ball,run,completed,transition}=value;
      if(!['level','transition','checkpoint','lose','win'].includes(screen)||!integer(currentLevel,0,levels.length-1))return null;
      if(!['ready','stopped','flight','transition'].includes(mode)||!['shots','star'].includes(value.failureCause))return null;
      if(!ball||!finite(ball.x,0,420)||!finite(ball.y,0,710)||!finite(ball.vx,-2000,2000)||!finite(ball.vy,-2000,2000))return null;
      if(!finite(value.hazardTime,0,1e9)||!finite(value.acc,0,1/120+1e-9)||!finite(value.screenTime,0,0.42))return null;
      const number=currentLevel+1,stage=window.ORB_CAMPAIGN.stageFor(number);
      const announced=[1,10,20].filter(n=>n<=stage.checkpoint);
      if(!run||run.number!==number||run.checkpoint!==stage.checkpoint||run.shotsPerLevel!==stage.shots||run.maxHearts!==stage.hearts||!integer(run.hearts,0,stage.hearts))return null;
      if(!Array.isArray(run.announced)||JSON.stringify([...run.announced].sort((a,b)=>a-b))!==JSON.stringify(announced))return null;
      if(!integer(throwsLeft,0,stage.shots)||!Array.isArray(completed)||completed.length>levels.length)return null;
      let wave=null;
      if(screen==='transition'){
        if(mode!=='transition'||!transition||!finite(transition.time,0,1.06)||!integer(transition.nextLevel,1,levels.length-1)||typeof transition.swapped!=='boolean'||typeof transition.checkpointPending!=='boolean')return null;
        if(transition.time>=1.06||transition.swapped!==(transition.time>=0.58)||currentLevel!==transition.nextLevel-(transition.swapped?0:1))return null;
        if(transition.checkpointPending&&(!transition.swapped||![10,20].includes(number)))return null;
        const from=levels[transition.nextLevel-1].goal,to=levels[transition.nextLevel].goal;
        wave={time:transition.time,nextLevel:transition.nextLevel,swapped:transition.swapped,
          checkpointPending:transition.checkpointPending,colorReveal:false,fromGoal:{x:from.x,y:from.y},toGoal:{x:to.x,y:to.y}};
      }else if(transition!==null||mode==='transition')return null;
      const completionCount=currentLevel+(screen==='win'||screen==='transition'&&!wave.swapped?1:0);
      // Retrying the final level from options keeps its already-earned star.
      const finalRetry=currentLevel===levels.length-1&&['level','lose'].includes(screen)&&completed.length===currentLevel+1;
      if(completed.length!==completionCount&&!finalRetry||JSON.stringify([...completed].sort((a,b)=>a-b))!==JSON.stringify(Array.from({length:completed.length},(_,i)=>i+1)))return null;
      if(screen==='level'&&(run.hearts===0||!['ready','stopped','flight'].includes(mode)||throwsLeft===0&&mode!=='flight'))return null;
      if(screen!=='level'&&screen!=='transition'&&mode!=='ready')return null;
      if(screen!=='lose'&&run.hearts===0)return null;
      if(screen==='lose'&&value.failureCause==='shots'&&throwsLeft!==0)return null;
      if(screen==='checkpoint'&&(![10,20].includes(number)||throwsLeft!==stage.shots||run.hearts!==stage.hearts))return null;
      if(screen==='win'&&currentLevel!==levels.length-1)return null;
      return {version:VERSION,campaign,screen,currentLevel,mode,throwsLeft,
        ball:{x:ball.x,y:ball.y,vx:ball.vx,vy:ball.vy},hazardTime:value.hazardTime,acc:value.acc,screenTime:value.screenTime,
        run:{number,checkpoint:stage.checkpoint,shotsPerLevel:stage.shots,maxHearts:stage.hearts,hearts:run.hearts,announced},
        completed:[...completed],transition:wave,failureCause:value.failureCause};
    }
    return {
      get available(){return available;},
      load(){
        if(disabled)return null;
        let raw;
        try{raw=localStorage.getItem(KEY);}catch(_){available=false;return null;}
        if(!raw||raw.length>16000)return null;
        try{const value=validate(JSON.parse(raw));if(value)lastWritten=JSON.stringify(value);return value;}catch(_){return null;}
      },
      write(state){
        if(disabled)return true;
        if(!available)return false;
        const value=validate({version:VERSION,campaign,...state});
        if(!value)return false;
        const raw=JSON.stringify(value);
        if(raw===lastWritten)return true;
        try{localStorage.setItem(KEY,raw);lastWritten=raw;return true;}catch(_){available=false;return false;}
      }
    };
  }
  window.ORB_SAVE=Object.freeze({KEY,create});
})();

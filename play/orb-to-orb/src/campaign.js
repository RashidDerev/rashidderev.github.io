// User-approved hearts/checkpoints and their compact HUD. No ball physics here.
(()=>{
  'use strict';
  const CHECKPOINTS=Object.freeze([1,10,20]);
  function stageFor(number){
    if(!Number.isInteger(number)||number<1||number>30)throw RangeError('Level number must be 1–30.');
    const checkpoint=number>=20?20:number>=10?10:1,capacity=checkpoint===20?5:checkpoint===10?4:3;
    return {checkpoint,shots:capacity,hearts:capacity};
  }
  class Run{
    constructor(number=1){this.reset(number);}
    reset(number=1){
      const stage=stageFor(number);
      this.number=number;this.checkpoint=stage.checkpoint;this.shotsPerLevel=stage.shots;
      this.maxHearts=stage.hearts;this.hearts=stage.hearts;this.announced=new Set([1]);
    }
    enter(number){
      const stage=stageFor(number);
      this.number=number;this.shotsPerLevel=stage.shots;this.maxHearts=stage.hearts;
      if((number===10||number===20)&&!this.announced.has(number)){
        this.checkpoint=number;this.hearts=stage.hearts;this.announced.add(number);return true;
      }
      this.hearts=Math.min(this.hearts,this.maxHearts);return false;
    }
    lose(){this.hearts=Math.max(0,this.hearts-1);return this.hearts;}
    retry(){
      const checkpointReset=this.hearts===0,number=checkpointReset?this.checkpoint:this.number;
      if(checkpointReset){const stage=stageFor(number);this.hearts=stage.hearts;this.maxHearts=stage.hearts;this.shotsPerLevel=stage.shots;}
      return {number,checkpointReset};
    }
  }
  function heartPath(ctx,x,y,size=.84){
    ctx.beginPath();ctx.moveTo(x,y+7*size);
    ctx.bezierCurveTo(x-14*size,y-2*size,x-8*size,y-12*size,x,y-5*size);
    ctx.bezierCurveTo(x+8*size,y-12*size,x+14*size,y-2*size,x,y+7*size);ctx.closePath();
  }
  function drawHearts(ctx,{remaining,max,x=210,y=34,size=.84,gap=20}){
    ctx.save();
    for(let i=0;i<max;i++){
      heartPath(ctx,x+(i-(max-1)/2)*gap,y,size);
      if(i<remaining){ctx.fillStyle='#fff4e8';ctx.fill();}
      else{ctx.strokeStyle='rgba(255,244,232,.32)';ctx.lineWidth=1.2;ctx.stroke();}
    }
    ctx.restore();
  }
  function drawHud(ctx,{number,total=30,hearts,maxHearts,shotsLeft,shotsPerLevel}){
    ctx.save();ctx.fillStyle='rgba(255,249,237,.96)';ctx.textBaseline='alphabetic';ctx.textAlign='left';ctx.font='700 14px system-ui,Arial,sans-serif';
    ctx.fillText(`LEVEL ${number} / ${total}`,20,39,120);
    drawHearts(ctx,{remaining:hearts,max:maxHearts});
    for(let i=0;i<shotsLeft;i++){
      ctx.beginPath();ctx.arc(396-(shotsPerLevel-1-i)*18,34,7,0,Math.PI*2);ctx.fillStyle='#fff6eb';ctx.fill();
    }
    ctx.restore();
  }
  window.ORB_CAMPAIGN=Object.freeze({CHECKPOINTS,stageFor,Run,drawHearts,drawHud});
})();

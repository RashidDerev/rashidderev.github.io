// Optional linear A -> B -> A saw motion. Shared geometry; no ball physics here.
(()=>{
  'use strict';
  function positionAt(h,seconds){
    if(!h.motion)return {x:h.x,y:h.y};
    const dx=h.motion.to.x-h.x,dy=h.motion.to.y-h.y,length=Math.hypot(dx,dy);
    if(!length)return {x:h.x,y:h.y};
    const distance=Math.max(0,seconds)*h.motion.speed%(2*length);
    const t=distance<=length?distance/length:2-distance/length;
    return {x:h.x+dx*t,y:h.y+dy*t};
  }
  function relativeHit(a,b,c,d,r){
    const x=a.x-c.x,y=a.y-c.y,dx=(b.x-d.x)-x,dy=(b.y-d.y)-y;
    const t=Math.max(0,Math.min(1,-(x*dx+y*dy)/(dx*dx+dy*dy||1)));
    return Math.hypot(x+dx*t,y+dy*t)<=r;
  }
  function touchesBall(h,from,to,start,end,ballRadius){
    if(!h.motion)return relativeHit(from,to,h,h,ballRadius+h.hitR);
    const leg=Math.hypot(h.motion.to.x-h.x,h.motion.to.y-h.y)/h.motion.speed;
    if(!(leg>0)||end<=start)return relativeHit(from,to,positionAt(h,start),positionAt(h,end),ballRadius+h.hitR);
    // Split at turnarounds so a hit on the outward leg cannot disappear on return.
    const ballAt=t=>({x:from.x+(to.x-from.x)*(t-start)/(end-start),y:from.y+(to.y-from.y)*(t-start)/(end-start)});
    let a=start;
    while(a<end){
      const turn=(Math.floor(a/leg+1e-9)+1)*leg;
      const b=Math.min(end,turn);
      if(relativeHit(ballAt(a),ballAt(b),positionAt(h,a),positionAt(h,b),ballRadius+h.hitR))return true;
      if(b<=a)break;
      a=b;
    }
    return false;
  }
  window.ORB_HAZARD_MOTION=Object.freeze({positionAt,touchesBall});
})();

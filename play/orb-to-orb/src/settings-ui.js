// Accessible, local game options. Progress is display-only; no level unlocking.
(()=>{
  'use strict';
  function create(root,callbacks){
    const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
    const button=(cls,label,handler)=>{const b=el('button',cls,label);b.type='button';b.addEventListener('click',handler);return b;};
    let opened=false,visible=false;
    const launcher=button('orb-settings-launcher','',open);
    launcher.setAttribute('aria-label','Open options');launcher.setAttribute('title','Options');launcher.setAttribute('aria-expanded','false');
    let gear='';
    for(let i=0;i<48;i++){
      const a=i*Math.PI/24-Math.PI/2,r=[8.3,8.3,11,11,8.3,8.3][i%6];
      gear+=(i?'L':'M')+(12+Math.cos(a)*r).toFixed(2)+' '+(12+Math.sin(a)*r).toFixed(2)+' ';
    }
    launcher.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="'+gear+'Z M15.5 12 A3.5 3.5 0 1 0 8.5 12 A3.5 3.5 0 1 0 15.5 12Z"/></svg>';
    const overlay=el('div','orb-settings-overlay');overlay.hidden=true;
    const panel=el('section','orb-settings-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','orb-settings-heading');
    const header=el('div','orb-settings-header'),heading=el('h2',null,'OPTIONS');heading.id='orb-settings-heading';
    const closeButton=button('orb-settings-close','×',close);closeButton.setAttribute('aria-label','Close options');
    header.append(heading,closeButton);
    const soundButton=button('orb-settings-sound','',()=>callbacks.onToggleSound());soundButton.setAttribute('role','switch');soundButton.setAttribute('aria-label','Sound effects');
    const soundText=el('span',null,'SOUND'),switchTrack=el('span','orb-settings-switch');switchTrack.setAttribute('aria-hidden','true');
    switchTrack.append(el('span','orb-settings-knob'));soundButton.append(soundText,switchTrack);
    const journey=el('div','orb-settings-journey'),caption=el('div','orb-settings-caption'),journeyTitle=el('span',null,'YOUR JOURNEY'),count=el('span');caption.append(journeyTitle,count);
    const grid=el('ol','orb-settings-grid');grid.setAttribute('aria-label','Level progress');
    const runInfo=el('p','orb-settings-run-info');
    journey.append(caption,grid,runInfo);
    const actions=el('div','orb-settings-actions');
    const continueButton=button('orb-settings-continue','CONTINUE',close);
    const retryButton=button('orb-settings-secondary','RETRY LEVEL',()=>{callbacks.onRetry();close();});
    const startButton=button('orb-settings-secondary','START OVER',()=>{callbacks.onStartOver();close();});
    const credits=el('footer','orb-settings-credits');
    const contact=el('p','orb-settings-contact','Game inquiries:');
    contact.append(el('span','orb-settings-email','rashidderev@gmail.com'));
    credits.append(el('p',null,'Created by Rashid Derev'),contact);
    const surface=el('div','orb-settings-surface');
    actions.append(continueButton,retryButton,startButton);panel.append(header,soundButton,journey,actions,credits);overlay.append(panel);surface.append(launcher,overlay);root.append(surface);
    launcher.hidden=true;
    function refresh(state){
      soundButton.setAttribute('aria-checked',String(state.sound));
      soundButton.dataset.on=String(state.sound);
      retryButton.disabled=!state.canRetry;
      retryButton.textContent=state.retryLabel||'RETRY LEVEL';
      const completed=new Set(state.completed);
      journeyTitle.textContent=state.preview?'LEVEL TEST':'YOUR JOURNEY';
      count.textContent=completed.size+' / '+state.total;
      runInfo.textContent=Number.isInteger(state.hearts)?(state.preview?'LEVEL TEST':'CHECKPOINT '+state.checkpoint)+' · HEARTS '+state.hearts+' / '+state.maxHearts:'';
      panel.style.background='linear-gradient(rgba(18,12,24,.46),rgba(18,12,24,.46)),linear-gradient(145deg,'+state.bg[0]+','+state.bg[2]+')';
      grid.replaceChildren();
      for(let n=1;n<=state.total;n++){
        const done=completed.has(n),current=n===state.current;
        const node=el('li','orb-journey-node',done?'★':current?String(n):'');
        node.dataset.level=String(n);node.dataset.status=done?'completed':current?'current':'remaining';node.dataset.current=String(current);
        const checkpoint=[1,10,20].includes(n);node.dataset.checkpoint=String(checkpoint);
        node.setAttribute('aria-label','Level '+n+': '+(done?'completed':current?'current':'remaining')+(checkpoint?', checkpoint':'')+(n===state.checkpoint?', active checkpoint':''));
        if(current)node.setAttribute('aria-current','step');
        if(checkpoint){
          const flag=el('span','orb-checkpoint-flag');flag.setAttribute('aria-hidden','true');flag.dataset.active=String(n===(state.checkpoint??1));
          flag.innerHTML='<svg viewBox="0 0 12 16"><path d="M2 15V2M2 2C5-1 7 5 11 2V9C7 12 5 6 2 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
          node.append(flag);
        }
        grid.append(node);
      }
    }
    function open(){
      if(opened||!visible)return;
      opened=true;refresh(callbacks.onOpen());overlay.hidden=false;launcher.hidden=true;launcher.setAttribute('aria-expanded','true');closeButton.focus({preventScroll:true});
    }
    function close(){
      if(!opened)return;
      opened=false;overlay.hidden=true;launcher.hidden=!visible;launcher.setAttribute('aria-expanded','false');callbacks.onClose();launcher.focus({preventScroll:true});
    }
    overlay.addEventListener('click',e=>{if(e.target===overlay)close();});
    overlay.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
      if(e.key==='Tab'){
        const focusable=[closeButton,soundButton,continueButton,retryButton,startButton].filter(b=>!b.disabled);
        const first=focusable[0],last=focusable.at(-1);
        if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
        else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
      }
    });
    function fitToCanvas(){
      const canvas=root.querySelector('canvas'),box=canvas.getBoundingClientRect(),parent=root.getBoundingClientRect();
      Object.assign(surface.style,{left:(box.left-parent.left)+'px',top:(box.top-parent.top)+'px',width:box.width+'px',height:box.height+'px'});
    }
    return {open,close,refresh,fitToCanvas,setVisible(value){visible=value;launcher.hidden=!visible||opened;}};
  }
  window.ORB_SETTINGS_UI=Object.freeze({create});
})();

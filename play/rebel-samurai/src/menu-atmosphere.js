import { sakuraPetalPaths } from './sakura-petal.js';

// All positions refer to the painted gate so the effects stay on the lamps
// and branches when the artwork is scaled or cropped.
const width = 1672, height = 941;
const twigs = [[35,181], [76,103], [137,160], [198,201], [243,220],
  [255,93], [319,134], [391,124], [439,47], [487,34]];
const garden = [[731,385], [754,397], [779,407], [909,401], [940,380]];
const lamps = [[244,380,63], [588,278,45], [1085,278,45], [1476,380,63],
  [735,428,16], [940,428,16], [775,427,8], [898,427,8]];
const pinks = ['#ffe1e5', '#ffbfce', '#fda1b9', '#ffd1db'];
const between = (a, b) => a + Math.random() * (b-a);
const choose = items => items[Math.floor(Math.random() * items.length)];

function petal(distant, gust, initial) {
  const [x,y] = choose(distant ? garden : twigs);
  const life = distant ? between(3.6,6.2) : between(6.5,10.2);
  return { x, y, distant, gust, life, age: initial ? between(0,life) : 0,
    size: distant ? between(1.2,2.1) : between(3.4,6.8),
    wind: distant ? between(3,11) : gust ? between(78,108) : between(28,61),
    fall: distant ? between(4,7) : between(29,52),
    sway: distant ? between(2,5) : between(9,24),
    frequency: between(1.25,2.05), phase: between(0,Math.PI*2), tint: choose(pinks) };
}

function lampGlow() {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 96;
  const brush = sprite.getContext('2d');
  const glow = brush.createRadialGradient(48,48,0,48,48,48);
  glow.addColorStop(0, 'rgba(255,242,174,.92)');
  glow.addColorStop(.22, 'rgba(255,199,91,.70)');
  glow.addColorStop(.54, 'rgba(255,143,54,.24)');
  glow.addColorStop(1, 'rgba(255,127,39,0)');
  brush.fillStyle = glow;
  brush.fillRect(0,0,96,96);
  return sprite;
}

export function animateGate(canvas) {
  const ctx = canvas?.getContext('2d');
  if (!ctx) return () => {};
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const glow = lampGlow();
  const { shape, fold } = sakuraPetalPaths();
  const petals = Array.from({length:19}, (_,i) => petal(i >= 14, i < 2, true));
  let scale = 1, originX = 0, originY = 0, frame = 0, previous = null, time = 0;
  let active = false, away = false, disposed = false;

  function clear() {
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,canvas.width,canvas.height);
  }

  function render(delta) {
    clear();
    ctx.setTransform(scale,0,0,scale,originX,originY);
    for (const [i,[x,y,radius]] of lamps.entries()) {
      const t = time*(.92+i*.052) + i*4.1;
      ctx.globalAlpha = .16 + .046*Math.sin(t*2.9) + .024*Math.sin(t*6.3+1.8) + .012*Math.sin(t*10.7);
      ctx.drawImage(glow,x-radius,y-radius,radius*2,radius*2);
    }
    for (let i = 0; i < petals.length; i++) {
      let p = petals[i];
      p.age += delta;
      if (p.age > p.life) p = petals[i] = petal(p.distant, p.gust, false);
      // A short sway at the twig precedes the free drift.
      const flight = Math.max(0,p.age-.45);
      const travel = flight - .65*(1-Math.exp(-flight/.65));
      const tilt = p.phase + p.frequency*p.age;
      const swing = Math.sin(tilt) - Math.sin(p.phase);
      const x = p.x + p.wind*travel + p.sway*swing*Math.min(1,.1+travel);
      const y = p.y + p.fall*travel + p.sway*.18*(Math.cos(tilt)-Math.cos(p.phase));
      const feather = Math.min(1,p.age/.45,Math.max(0,(p.life-p.age)/(p.life*.24)));
      ctx.save();
      ctx.globalAlpha = feather * (p.distant ? .60 : .88);
      ctx.translate(x,y);
      ctx.rotate(-.65 + .62*Math.sin(tilt) + .26*Math.sin(.63*tilt));
      ctx.scale(p.size * (.23+.77*Math.abs(Math.cos(.86*tilt))), p.size);
      ctx.fillStyle = p.tint;
      ctx.fill(shape);
      if (!p.distant) {
        ctx.fillStyle = '#f395b1';
        ctx.fill(fold);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function resize() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5, 1800/box.width, 1200/box.height);
    canvas.width = Math.max(1,Math.round(box.width*ratio));
    canvas.height = Math.max(1,Math.round(box.height*ratio));
    scale = Math.max(canvas.width/width, canvas.height/height);
    originX = (canvas.width-width*scale)/2;
    originY = (canvas.height-height*scale)/2;
    if (active) render(0);
  }

  function tick(now) {
    if (!active) return;
    if (previous === null || now-previous >= 32) {
      const delta = previous === null ? 0 : Math.min(.10,(now-previous)/1000);
      previous = now;
      time += delta;
      render(delta);
    }
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    active = !disposed && !away && !document.hidden && !reduced.matches;
    cancelAnimationFrame(frame);
    previous = null;
    if (active) frame = requestAnimationFrame(tick);
    else if (reduced.matches) clear();
  }
  function onHide(e) { away = true; if (e.persisted) sync(); else dispose(); }
  function onShow() { away = false; sync(); }
  const observer = new ResizeObserver(resize);
  function dispose() {
    disposed = true;
    sync();
    observer.disconnect();
    reduced.removeEventListener('change',sync);
    document.removeEventListener('visibilitychange',sync);
    window.removeEventListener('pagehide',onHide);
    window.removeEventListener('pageshow',onShow);
    clear();
  }
  resize();
  observer.observe(canvas);
  reduced.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('pagehide',onHide);
  window.addEventListener('pageshow',onShow);
  sync();
  return dispose;
}

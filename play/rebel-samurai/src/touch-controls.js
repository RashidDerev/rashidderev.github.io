export function installTouchControls(canMove, jump) {
  const pad = document.querySelector('#move-pad');
  const knob = pad.firstElementChild;
  const direction = {forward:0, side:0};
  let pointer = null;
  function clear() {
    pointer = null;
    direction.forward = direction.side = 0;
    knob.style.transform = '';
  }
  function move(event) {
    if (pointer !== event.pointerId) return;
    if (!canMove()) {clear();return;}
    const bounds = pad.getBoundingClientRect();
    const radius = bounds.width * .31;
    const x = (event.clientX - bounds.left - bounds.width / 2) / radius;
    const y = (event.clientY - bounds.top - bounds.height / 2) / radius;
    const limit = Math.max(1, Math.hypot(x,y));
    direction.side = x / limit;
    direction.forward = -y / limit;
    knob.style.transform = 'translate('+direction.side*radius+'px,'+(-direction.forward*radius)+'px)';
  }
  pad.addEventListener('pointerdown', event => {
    if (pointer !== null || !canMove()) return;
    pointer = event.pointerId;
    pad.setPointerCapture(pointer);
    move(event);
  });
  pad.addEventListener('pointermove', move);
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    pad.addEventListener(type, event => { if (pointer === event.pointerId) clear(); });
  }
  document.querySelector('#touch-jump').addEventListener('pointerdown', () => {if (canMove()) jump();});
  return {direction,clear};
}

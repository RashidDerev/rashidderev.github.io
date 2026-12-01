// All changing numbers share one short-lived animation loop.
// Gameplay and persistence always use the exact model values.
const activeCounters = new Map();
let counterFrame = null;

function tickCounters() {
  counterFrame = null;
  const now = performance.now();
  for (const [key, animation] of activeCounters) {
    // Start when the first frame actually executes. A shader compile/board
    // rebuild must not consume the whole count-up before any digit is painted.
    if (animation.lastTick !== null) animation.elapsed += Math.min(50, Math.max(0, now - animation.lastTick));
    animation.lastTick = now;
    const progress = Math.min(1, animation.elapsed / animation.duration);
    const distance = animation.to - animation.from;
    const value = animation.from + Math.sign(distance) * Math.floor(Math.abs(distance) * progress);
    animation.draw(progress === 1 ? animation.to : value);
    if (progress === 1) activeCounters.delete(key);
  }
  if (activeCounters.size) counterFrame = requestAnimationFrame(tickCounters);
}

function stopIfIdle() {
  if (!activeCounters.size && counterFrame !== null) {
    cancelAnimationFrame(counterFrame);
    counterFrame = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  for (const animation of activeCounters.values()) animation.draw(animation.to);
  activeCounters.clear();
  stopIfIdle();
});

export function createNumberAnimator(render, reducedMotion = false) {
  const key = {};
  let displayed = null, target = null;
  function draw(value) {
    if (value === displayed) return;
    displayed = value;
    render(value);
  }
  function animate(value, { immediate = false } = {}) {
    const next = Math.round(value);
    if (!Number.isFinite(next) || (next === target && !immediate)) return;
    target = next;
    activeCounters.delete(key);
    if (displayed === null || next === displayed || immediate || reducedMotion || document.hidden) {
      draw(next);
      stopIfIdle();
      return;
    }
    activeCounters.set(key, { from: displayed, to: next, elapsed: 0, lastTick: null, duration: Math.min(620, 180 + Math.abs(next - displayed) * 55), draw });
    if (counterFrame === null) counterFrame = requestAnimationFrame(tickCounters);
  }
  animate.finish = () => {
    activeCounters.delete(key);
    if (target !== null) draw(target);
    stopIfIdle();
  };
  return animate;
}

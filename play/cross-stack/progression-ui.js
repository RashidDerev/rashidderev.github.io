import { CUBE_COLORS, COLOR_CHARGE_GOAL, levelForScore, nextLevelScore } from './game-state.js';
import { createNumberAnimator } from './number-animation.js';

function createPrismAnimator(fill, left, right, top, reducedMotion) {
  let displayedFraction = null;
  let targetFraction = null;
  let fillFrame;
  function draw(fraction) {
    displayedFraction = fraction;
    const rise = fraction * 56;
    const side = 93 - rise, front = 120 - rise, back = 66 - rise;
    left.setAttribute('d', `M13 ${side} 60 ${front}V120L13 93Z`);
    right.setAttribute('d', `M60 ${front} 107 ${side}V93L60 120Z`);
    top.setAttribute('d', `M60 ${back} 107 ${side} 60 ${front} 13 ${side}Z`);
    fill.setAttribute('opacity', fraction > .00001 ? '1' : '0');
  }
  return fraction => {
    if (fraction === targetFraction) return;
    targetFraction = fraction;
    cancelAnimationFrame(fillFrame);
    if (displayedFraction === null || reducedMotion || document.hidden) { draw(fraction); return; }
    const from = displayedFraction;
    let elapsed = 0, lastTick = null;
    function step(now) {
      if (lastTick !== null) elapsed += Math.min(50, Math.max(0, now - lastTick));
      lastTick = now;
      const t = Math.min(1, elapsed / 550);
      draw(from + (fraction - from) * t * t * (3 - 2 * t));
      if (t < 1) fillFrame = requestAnimationFrame(step);
    }
    fillFrame = requestAnimationFrame(step);
  };
}

export function createProgressionUI(model, audio) {
  const level = document.querySelector('#level-number');
  const score = document.querySelector('.score');
  const scoreboard = document.querySelector('.scoreboard');
  const remainingPoints = document.querySelector('#points-remaining');
  const pointsUnit = document.querySelector('#points-unit');
  const progressbar = document.querySelector('#level-progress');
  const fill = document.querySelector('#progress-cube-fill');
  const fillLeft = document.querySelector('#progress-fill-left');
  const fillRight = document.querySelector('#progress-fill-right');
  const fillTop = document.querySelector('#progress-fill-top');
  const announcement = document.querySelector('#level-announcement');
  const unlocks = document.createElement('div');
  unlocks.className = 'announcement-unlocks';
  unlocks.hidden = true;
  announcement.append(unlocks);
  let previousLevel = model.level;
  let previousScore = model.score;
  let timer;
  const format = value => value.toLocaleString('en-US');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animateFill = createPrismAnimator(fill, fillLeft, fillRight, fillTop, reducedMotion);
  const animateScore = createNumberAnimator(value => {
    const shownLevel = levelForScore(value);
    const remaining = Math.max(0, nextLevelScore(shownLevel) - value);
    score.textContent = format(value);
    level.textContent = String(shownLevel);
    remainingPoints.textContent = format(remaining);
    pointsUnit.textContent = remaining === 1 ? 'point' : 'points';
  }, reducedMotion);
  const scoreAnnouncement = document.querySelector('#score-announcement');
  const chargeStyle = {
    blue: ['Blue', '#a4e3ff', '#428eea', '#123f99'],
    green: ['Green', '#e3f5a2', '#97c93b', '#3b6616'],
    gold: ['Yellow', '#fff1b5', '#e9bd57', '#8e631e'],
    red: ['Red', '#ffc6b9', '#e86a58', '#943237'],
    violet: ['Violet', '#eed1ff', '#b685e2', '#644086'],
  };
  const chargeContainer = document.querySelector('#color-charges');
  const chargeMeters = CUBE_COLORS.map(color => {
    const [name, light, middle, dark] = chargeStyle[color];
    const meter = document.createElement('div');
    meter.className = 'color-charge';
    meter.dataset.color = color;
    meter.setAttribute('role', 'progressbar');
    meter.setAttribute('aria-label', `${name} clear charge`);
    meter.setAttribute('aria-valuemin', '0');
    meter.setAttribute('aria-valuemax', String(COLOR_CHARGE_GOAL));
    meter.innerHTML = `
      <svg class="charge-cube" viewBox="0 0 120 132" aria-hidden="true">
        <defs>
          <linearGradient id="charge-${color}-top" x2=".8" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${middle}"/></linearGradient>
          <linearGradient id="charge-${color}-left" x2="1" y2="1"><stop stop-color="${middle}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
          <linearGradient id="charge-${color}-right" x2="1" y2="1"><stop stop-color="${middle}"/><stop offset="1" stop-color="${dark}" stop-opacity=".75"/></linearGradient>
        </defs>
        <path d="M60 10 107 37V93L60 120 13 93V37Z" fill="#1c2938" fill-opacity=".6" stroke="${middle}" stroke-opacity=".45" stroke-width="1.4"/>
        <path d="M13 93 60 66 107 93M60 66V10" fill="none" stroke="${light}" stroke-opacity=".15" stroke-width="1"/>
        <g class="charge-fill" opacity="0" stroke="${middle}" stroke-width="1" stroke-linejoin="round">
          <path class="charge-left" fill="url(#charge-${color}-left)"/>
          <path class="charge-right" fill="url(#charge-${color}-right)"/>
          <path class="charge-top" fill="url(#charge-${color}-top)" stroke="${light}" stroke-width="1.3"/>
        </g>
        <path d="M60 10 107 37V93L60 120 13 93V37ZM13 37 60 64 107 37M60 64V120" fill="none" stroke="${light}" stroke-opacity=".36" stroke-width="1"/>
      </svg>
      <div class="charge-copy"><span class="charge-name">${name}</span><span class="charge-value"><strong>0</strong><span> / ${COLOR_CHARGE_GOAL}</span></span></div>`;
    chargeContainer.append(meter);
    const count = meter.querySelector('.charge-value strong');
    return { color, name, meter, animateCount: createNumberAnimator(value => { count.textContent = String(value); }, reducedMotion),
      animate: createPrismAnimator(meter.querySelector('.charge-fill'), meter.querySelector('.charge-left'), meter.querySelector('.charge-right'), meter.querySelector('.charge-top'), reducedMotion) };
  });

  const tools = scoreboard.querySelector('.tools');
  function updateChargeLayout() {
    const style = getComputedStyle(chargeContainer);
    const cubeSize = parseFloat(style.getPropertyValue('--charge-column-size'));
    const rowGap = parseFloat(style.getPropertyValue('--charge-column-gap'));
    // Measure the preferred column independently of the current layout, so a
    // resize never cycles through an intermediate grid or oscillates at its edge.
    // Each SVG has a 120 x 132 viewBox; its copy is shorter than the cube.
    const columnHeight = chargeMeters.length * cubeSize * 132 / 120 + (chargeMeters.length - 1) * rowGap;
    const available = scoreboard.getBoundingClientRect().bottom - tools.getBoundingClientRect().height - chargeContainer.getBoundingClientRect().top;
    chargeContainer.classList.toggle('is-horizontal', columnHeight > available - 2);
  }
  const chargeLayoutObserver = new ResizeObserver(updateChargeLayout);
  chargeLayoutObserver.observe(scoreboard);
  updateChargeLayout();

  function announce(current, oldLevel) {
    clearTimeout(timer);
    announcement.querySelector('.announcement-title').textContent = `LEVEL ${current}`;
    const events = [];
    if (oldLevel < 4 && current >= 4) events.push({ type: 'color', color: 'red', title: 'NEW COLOR', value: 'Red', note: 'Now joins the queues' });
    if (oldLevel < 5 && current >= 5) events.push(
      { type: 'color', color: 'violet', title: 'NEW COLOR', value: 'Violet', note: 'Five colors in play' },
      { type: 'board', title: 'BOARD EXPANDS', value: '3 × 3 → 5 × 5', note: 'More room to build' },
      { type: 'wild', title: 'WILD CUBES', value: 'Match any color', note: 'Create one with a line of 4+' },
    );
    announcement.querySelector('.announcement-detail').textContent = events.length ? 'New possibilities unlocked' : `Next target · ${format(model.nextGoal)} points`;
    unlocks.hidden = !events.length;
    unlocks.innerHTML = events.map(event => `<div class="unlock-card"><span class="unlock-icon ${event.type} ${event.color ?? ''}" aria-hidden="true">${event.type === 'wild' ? '✦' : event.type === 'board' ? '▦' : '◆'}</span><small>${event.title}</small><strong>${event.value}</strong><span class="unlock-note">${event.note}</span></div>`).join('');
    announcement.classList.add('show');
    timer = setTimeout(() => announcement.classList.remove('show'), events.length ? 7000 : 3400);
    audio.levelUp(current);
  }

  return {
    update() {
      const current = model.level;
      const target = model.nextGoal;
      const remaining = Math.max(0, target - model.score);
      const reset = model.score < previousScore;
      // The cube shows total progress; its caption shows only points still needed.
      const fraction = Math.max(0, Math.min(1, model.score / target));
      animateScore(model.score, { immediate: reset });
      const spokenScore = `Score ${format(model.score)}`;
      if (scoreAnnouncement.textContent !== spokenScore) scoreAnnouncement.textContent = spokenScore;
      animateFill(fraction);
      progressbar.setAttribute('aria-valuemin', '0');
      progressbar.setAttribute('aria-valuemax', String(target));
      progressbar.setAttribute('aria-valuenow', String(model.score));
      progressbar.setAttribute('aria-valuetext', `${remaining} ${remaining === 1 ? 'point' : 'points'} to next level`);
      scoreboard.setAttribute('aria-label', `Level ${current}. Score ${model.score}. ${remaining} points to next level.`);
      for (const chip of document.querySelectorAll('.color-track [data-color]')) {
        chip.classList.toggle('locked', !model.availableColors.includes(chip.dataset.color));
      }
      const charges = model.colorCharges;
      for (const { color, name, meter, animateCount, animate } of chargeMeters) {
        const value = charges[color];
        const unlocked = model.availableColors.includes(color);
        const unlockLevel = color === 'red' ? 4 : color === 'violet' ? 5 : 1;
        animateCount(value, { immediate: reset });
        animate(value / COLOR_CHARGE_GOAL);
        meter.classList.toggle('is-locked', !unlocked);
        meter.classList.toggle('is-ready', value >= COLOR_CHARGE_GOAL);
        meter.setAttribute('aria-valuenow', String(value));
        meter.setAttribute('aria-valuetext', unlocked ? `${value} of ${COLOR_CHARGE_GOAL}. Clears all active ${name.toLowerCase()} cubes when full.` : `Unlocks at Level ${unlockLevel}`);
        meter.title = unlocked ? `${name}: ${value} / ${COLOR_CHARGE_GOAL} · Color clear` : `${name} · Level ${unlockLevel}`;
      }
      if (current > previousLevel) announce(current, previousLevel);
      else if (current < previousLevel) { clearTimeout(timer); announcement.classList.remove('show'); }
      previousLevel = current;
      previousScore = model.score;
    },
  };
}

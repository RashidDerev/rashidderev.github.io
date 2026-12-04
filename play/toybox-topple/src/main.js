import { aimPlaneZ, aimToward, initialAim, launchFor, levels, shotsPerLevel, timeStep } from './level.js';
import { initPhysics, ToyPhysics } from './physics.js';
import { ToyAudio } from './audio.js';
import { ToyView } from './view.js';
import { VictoryPetals } from './victory-petals.js';

const id = (name) => document.getElementById(name);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const game = id('game');
const stage = id('stage');
const status = id('status');
const sound = id('sound');
const result = id('result');
const levelMenu = id('level-menu');
const rulesMenu = id('rules-menu');
const progressKey = 'toybox-topple-campaign-v1';
const finaleArt = 'assets/campaign-window-blank.webp';
const starsFor = (shots) => 3 - Math.floor((shots - 1) / 2);
const ammo = document.querySelector('.ammo-balls');
const balls = [...document.querySelectorAll('.ammo-balls i')];
const audio = new ToyAudio();

function lossReason(figures) {
  const leader = figures.find(({ spec }) => spec.role === 'king' || spec.role === 'miller');
  const guards = figures.length - Number(Boolean(leader));
  if (leader && !guards) return `The ${leader.spec.role} still needs to be toppled.`;
  const guardLabel = guards === 1 ? 'one guard' : `${guards} guards`;
  if (leader) return `The ${leader.spec.role} and ${guardLabel} still need to be toppled.`;
  return guards === 1 ? 'One guard still needs to be toppled.' : `${guards} guards still need to be toppled.`;
}

function loadProgress() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(progressKey)); } catch { /* A fresh or private session has no saved trail. */ }
  return levels.map((_, i) => Number.isInteger(saved?.[i]) && saved[i] > 0 && saved[i] <= shotsPerLevel ? saved[i] : 0);
}

function confetti() {
  const colors = ['#ffe39e', '#f4a999', '#b0c7ff', '#ffc8d5', '#b3e2d5', '#cbb9fc'];
  const layers = [
    { count: 13, size: 5, blur: 1.3, opacity: .55, time: 7.5, className: 'distant' },
    { count: 23, size: 9, blur: 0, opacity: .94, time: 5.8, className: 'middle' },
    { count: 5, size: 16, blur: 2.4, opacity: .69, time: 4.6, className: 'near' },
  ];
  const pieces = layers.flatMap(({ count, size, blur, opacity, time, className }) => Array.from({ length: count }, (_, i) => {
    const piece = document.createElement('i');
    const life = time + Math.random() * 2;
    const flutter = (i % 2 ? 1 : -1) * (20 + Math.random() * 95);
    const spread = (i + Math.random()) / count;
    const width = size * (.8 + Math.random() * .6);
    piece.className = className;
    piece.style.setProperty('--x', `${spread * 100}%`);
    piece.style.setProperty('--size', `${width}px`);
    piece.style.setProperty('--paint', colors[i % colors.length]);
    piece.style.setProperty('--blur', `${blur}px`);
    piece.style.setProperty('--opacity', opacity);
    piece.style.setProperty('--sway', `${flutter}px`);
    piece.style.setProperty('--back-sway', `${flutter * -.44}px`);
    piece.style.setProperty('--turn', `${i % 2 ? 52 : -52}deg`);
    piece.style.setProperty('--duration', `${life}s`);
    piece.style.setProperty('--delay', `${Math.random() * 1.1}s`);
    return piece;
  }));
  id('confetti').replaceChildren(...pieces);
}

export async function startGame(reportLoading, platform) {
  reportLoading(28, 'Waking up the toys…');
  await initPhysics();
  reportLoading(48, 'Setting up the room…');
  const view = new ToyView(stage, (fraction) => reportLoading(Math.round(48 + fraction * 42), 'Setting up the room…'));
  let victoryPetals;
  const progress = loadProgress();
  const firstUncleared = () => {
    const first = progress.indexOf(0);
    return first < 0 ? levels.length - 1 : first;
  };
  let currentLevel = firstUncleared();
  let physics;
  let aim;
  let available;
  let shot;
  let verdict;
  let lossDetail;
  let resultDelay;
  let dirty;
  let pressed;
  let previous = performance.now();
  let accumulator = 0;
  let simulated = 0;
  let shownToppled = -1;
  let playerStarted = false;
  let adRunning = false;

  function menusOpen() { return levelMenu.open || rulesMenu.open || adRunning; }

  function resumeGameplay() {
    if (playerStarted && !verdict && !menusOpen() && !document.hidden) platform?.gameplayStart();
  }

  async function continueRound(changeLevel) {
    if (adRunning) return;
    if (platform) {
      adRunning = true;
      platform.gameplayStop();
      const soundEnabled = audio.enabled;
      audio.setEnabled(false);
      try { await platform.commercialBreak(); } finally {
        audio.setEnabled(soundEnabled);
        adRunning = false;
      }
    }
    changeLevel();
    playerStarted = true;
    resumeGameplay();
  }

  function updateAmmo() {
    id('shots-left').textContent = String(available);
    ammo.setAttribute('aria-label', `Shots left: ${available}`);
    balls.forEach((ball, i) => ball.classList.toggle('spent', i >= available));
  }

  function canShoot() {
    return available > 0 && !shot && !verdict && !menusOpen();
  }

  function setAim(values) {
    if (!canShoot()) return;
    aim = {
      ...aim,
      pitch: clamp(values.pitch ?? aim.pitch, -4, 43),
      yaw: clamp(values.yaw ?? aim.yaw, -29, 29),
    };
    dirty = true;
  }

  const effects = {
    add: (entity) => view.add(entity),
    remove: (entity) => view.remove(entity),
    impact: (p, kind, strength, ball) => {
      if (strength > 1.3) view.burst(p, kind, strength);
      if (strength > 1.45) view.noteImpact(ball, p, kind);
      audio.impact(kind, strength, p);
    },
    settle: (p, kind, strength) => audio.impact(kind, strength, p),
  };

  function updateToppledCount() {
    if (physics.figuresToppled === shownToppled) return;
    shownToppled = physics.figuresToppled;
    id('figure-count').textContent = `${shownToppled} / ${physics.figures.length} toppled`;
  }

  function reset() {
    victoryPetals?.stop();
    audio.stopVictory();
    if (result.open) result.close();
    view.clearEffects();
    physics?.dispose();
    const layout = levels[currentLevel];
    if (currentLevel === levels.length - 1) id('victory-image').src = finaleArt;
    physics = new ToyPhysics(effects, layout);
    aim = { ...initialAim, ...aimToward({ x: 0, y: .92, z: aimPlaneZ }) };
    if (currentLevel === levels.length - 1) aim = { ...initialAim, ...aimToward({ x: 0, y: .72, z: aimPlaneZ }) };
    available = shotsPerLevel;
    shot = null;
    verdict = null;
    lossDetail = '';
    resultDelay = 0;
    dirty = true;
    pressed = null;
    simulated = 0;
    accumulator = 0;
    status.textContent = '';
    game.classList.toggle('is-reviewing', false);
    id('level-number').textContent = `Level ${currentLevel + 1} / ${levels.length}`;
    id('level-title').textContent = layout.name;
    game.setAttribute('aria-label', `Toybox Topple, level ${currentLevel + 1}, ${layout.name}`);
    id('objective-title').textContent = layout.objective;
    shownToppled = -1;
    updateToppledCount();
    id('confetti').replaceChildren();
    updateAmmo();
  }

  function enterLevel(index) {
    if (index < 0 || index >= levels.length || index > firstUncleared()) return;
    currentLevel = index;
    if (levelMenu.open) levelMenu.close();
    reset();
    resumeGameplay();
  }

  function showLevelMenu() {
    const shades = ['#537ac7', '#5b9a77', '#ce5c53', '#8060ac', '#456fb8'];
    id('menu-progress').textContent = `${progress.filter(Boolean).length} of ${levels.length} levels cleared`;
    const accessible = firstUncleared();
    id('level-grid').replaceChildren(...levels.map(({ name }, i) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'level-card';
      card.style.setProperty('--tile', shades[i % shades.length]);
      card.disabled = i > accessible;
      if (i === currentLevel) card.setAttribute('aria-current', 'true');
      const number = document.createElement('b');
      number.className = 'tile-number';
      number.textContent = i + 1;
      const title = document.createElement('span');
      title.className = 'tile-title';
      title.textContent = name;
      const state = document.createElement('span');
      state.className = 'tile-state';
      const stars = progress[i] ? starsFor(progress[i]) : 0;
      state.textContent = card.disabled ? 'Locked' : stars ? '★'.repeat(stars) : 'Play';
      if (stars) state.setAttribute('aria-label', `${stars} ${stars === 1 ? 'star' : 'stars'}`);
      card.append(number, title, state);
      card.addEventListener('click', () => enterLevel(i));
      return card;
    }));
    levelMenu.showModal();
    platform?.gameplayStop();
  }

  function shoot() {
    if (!canShoot()) return;
    playerStarted = true;
    resumeGameplay();
    audio.unlock();
    const launch = physics.shoot(aim);
    available--;
    shot = { ball: launch.ball, firedAt: simulated, returnAt: null };
    audio.fire();
    view.fired(launch.ball, launch.origin);
    status.textContent = available ? 'Cannonball in flight…' : 'Last shot…';
    updateAmmo();
  }

  function decided(won) {
    verdict = won ? 'win' : 'loss';
    platform?.gameplayStop();
    if (won) {
      status.textContent = 'All figures down!';
      resultDelay = 1.90;
      const used = shotsPerLevel - available;
      progress[currentLevel] = Math.min(used, progress[currentLevel] || shotsPerLevel);
      try { localStorage.setItem(progressKey, JSON.stringify(progress)); } catch { /* The current session still keeps its progress. */ }
      const positions = physics.figures.map(({ body }) => body.translation());
      const center = positions.reduce((p, point) => ({ x: p.x + point.x, y: p.y + point.y, z: p.z + point.z }), { x: 0, y: 0, z: 0 });
      view.burst({ x: center.x / positions.length, y: center.y / positions.length + .26, z: center.z / positions.length + .4 }, 'win');
    } else {
      const figures = physics.untoppledFigures;
      const figure = figures.find(({ spec }) => spec.role === 'king') ?? figures[0];
      lossDetail = lossReason(figures);
      status.textContent = lossReason([figure]);
      game.classList.toggle('is-reviewing', true);
      view.revealFigure(figure, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      resultDelay = 2.25;
    }
  }

  function showResult() {
    const won = verdict === 'win';
    const final = won && currentLevel === levels.length - 1;
    const used = shotsPerLevel - available;
    const shots = used === 1 ? '1 shot' : `${used} shots`;
    const levelWin = won && !final;
    result.classList.toggle('is-win', won);
    result.classList.toggle('is-level-win', levelWin);
    result.classList.toggle('is-loss', !won);
    result.classList.toggle('is-final', final);
    id('result-art').hidden = !won;
    const image = id('victory-image');
    image.src = final ? finaleArt : 'assets/level-victory.webp';
    image.alt = final ? 'A wooden guard raises his hand in front of the toy cannon in the sunlit playroom' : 'Colorful toppled toy blocks and a little crown';
    id('result-tag').hidden = !levelWin;
    const title = final ? 'You Win!' : won ? 'POW!' : 'Try Again!';
    id('result-title').textContent = title;
    if (!won) id('retry-title-text').textContent = title;
    id('result-detail').textContent = final ? `All ${levels.length} levels cleared` : won
      ? `All figures are down. Cleared in ${shots}.` : lossDetail;
    const tip = id('retry-tip');
    tip.hidden = won || currentLevel === levels.length - 1;
    tip.textContent = tip.hidden ? '' : levels[currentLevel].hint;
    const stars = id('result-stars');
    stars.hidden = !levelWin;
    if (levelWin) {
      const earned = starsFor(used);
      stars.setAttribute('aria-label', `${earned} out of 3 stars`);
      stars.replaceChildren(...Array.from({ length: 3 }, (_, i) => {
        const star = document.createElement('i');
        star.className = i < earned ? 'earned' : '';
        return star;
      }));
    }
    id('result-primary').textContent = final ? 'Play again' : won ? 'Next Level' : 'Retry';
    id('result-replay').hidden = !won;
    id('result-replay').textContent = final ? 'Replay finale' : 'Replay level';
    status.textContent = '';
    game.classList.toggle('is-reviewing', false);
    audio.finish(won);
    if (levelWin) confetti();
    result.showModal();
    if (!won) id('result-primary').focus({ preventScroll: true });
    if (final) {
      id('result-title').focus({ preventScroll: true });
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const canvas = id('finale-petals');
        try {
          victoryPetals ??= new VictoryPetals(canvas);
          victoryPetals.start();
        } catch (error) {
          canvas.hidden = true;
          console.warn('Victory petals could not start', error);
        }
      }
    }
  }

  function advance() {
    simulated += timeStep;
    if (verdict !== 'loss') physics.step();

    if (verdict) {
      if (resultDelay > 0) {
        resultDelay -= timeStep;
        if (verdict === 'win' && resultDelay < .72) view.returnToCannon();
        if (resultDelay <= 0) {
          if (verdict === 'win') view.parkCamera();
          showResult();
        }
      }
      return;
    }
    updateToppledCount();
    if (available < shotsPerLevel && physics.figuresToppled === physics.figures.length) {
      decided(true);
      return;
    }

    if (shot) {
      const elapsed = simulated - shot.firedAt;
      const p = shot.ball.body.translation();
      const v = shot.ball.body.linvel();
      const quiet = p.y < .42 && Math.hypot(v.x, v.y, v.z) < 1.75;
      if (shot.returnAt !== null && simulated >= shot.returnAt) {
        if (!available && elapsed < 7 && physics.structureInMotion()) return;
        shot = null;
        if (available) {
          view.parkCamera();
          status.textContent = '';
        } else decided(false);
      } else if (shot.returnAt === null && (elapsed > (available ? 2.72 : 3.70) || (available && elapsed > 2.20 && quiet))) {
        shot.returnAt = simulated + .72;
        if (available) view.returnToCannon();
      }
    }
  }

  function frame(now) {
    const delta = Math.min((now - previous) / 1000, .075);
    previous = now;
    accumulator = menusOpen() ? 0 : accumulator + delta;
    while (accumulator >= timeStep) {
      advance();
      accumulator -= timeStep;
    }
    if (dirty) {
      view.aimCannon(launchFor(aim).direction, aim.yaw);
      dirty = false;
    }
    view.render(delta, now / 1000);
    victoryPetals?.render(delta);
    requestAnimationFrame(frame);
  }

  const pointCannon = (event) => setAim(view.aimAt(event.clientX, event.clientY));
  stage.addEventListener('pointermove', (event) => {
    if (!event.isPrimary || !canShoot()) return;
    if (event.pointerType === 'mouse' || pressed === event.pointerId) pointCannon(event);
  });
  stage.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || !canShoot()) return;
    pressed = event.pointerId;
    stage.setPointerCapture(pressed);
    pointCannon(event);
  });
  stage.addEventListener('pointerup', (event) => {
    if (pressed !== event.pointerId) return;
    pressed = null;
    const { left, top, right, bottom } = stage.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) return;
    pointCannon(event);
    shoot();
  });
  stage.addEventListener('lostpointercapture', () => { pressed = null; });
  sound.addEventListener('click', () => {
    if (adRunning) return;
    audio.setEnabled(!audio.enabled);
    sound.setAttribute('aria-pressed', String(audio.enabled));
    sound.title = audio.enabled ? 'Mute sound' : 'Unmute sound';
    audio.unlock();
  });
  id('restart').addEventListener('click', reset);
  id('result-replay').addEventListener('click', () => { void continueRound(reset); });
  id('result-primary').addEventListener('click', () => {
    const nextLevel = verdict === 'win' ? (currentLevel + 1) % levels.length : currentLevel;
    void continueRound(() => enterLevel(nextLevel));
  });
  result.addEventListener('cancel', (event) => { event.preventDefault(); if (!adRunning) reset(); });
  id('open-levels').addEventListener('click', showLevelMenu);
  id('close-levels').addEventListener('click', () => levelMenu.close());
  id('open-rules').addEventListener('click', () => { rulesMenu.showModal(); platform?.gameplayStop(); });
  id('close-rules').addEventListener('click', () => rulesMenu.close());
  id('rules-done').addEventListener('click', () => rulesMenu.close());
  if (platform) {
    levelMenu.addEventListener('close', resumeGameplay);
    rulesMenu.addEventListener('close', resumeGameplay);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) platform.gameplayStop();
      else resumeGameplay();
    });
  }

  window.addEventListener('keydown', (event) => {
    if (game.inert || event.ctrlKey || event.altKey || event.metaKey) return;
    if (menusOpen()) return;
    const { code, target } = event;
    if (code === 'KeyR') {
      if (!event.repeat) reset();
      return;
    }
    if (result.open) return;
    if (code === 'Space' && !(target instanceof HTMLButtonElement)) {
      event.preventDefault();
      if (!event.repeat) shoot();
    }
    const adjustment = { ArrowLeft: { yaw: aim.yaw - 1 }, ArrowRight: { yaw: aim.yaw + 1 },
      ArrowUp: { pitch: aim.pitch + 1 }, ArrowDown: { pitch: aim.pitch - 1 } }[code];
    if (adjustment) {
      event.preventDefault();
      setAim(adjustment);
    }
  });

  reset();
  await view.ready;
  reportLoading(94, 'Putting the toys in place…');
  await new Promise((resolve, reject) => requestAnimationFrame((now) => {
    try {
      previous = now;
      frame(now);
      resolve();
    } catch (error) { reject(error); }
  }));
}

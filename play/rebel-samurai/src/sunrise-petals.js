import { sakuraPetalPaths } from './sakura-petal.js';

// Positions on the original sunrise painting. The overlay shares its cover crop.
const width = 1938, height = 811;
const overhead = [[43,76], [111,111], [180,74], [263,42], [323,51], [393,25]];
const grove = [[22,310], [92,305], [143,328], [201,346], [254,375], [302,405], [321,447]];
const between = (min, max) => min + Math.random() * (max - min);
const tau = 2 * Math.PI;

function petalSprite(paths, sunlit) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 64;
  const ink = sprite.getContext('2d');
  ink.setTransform(29, 0, 0, 29, 32, 32);
  const wash = ink.createLinearGradient(-.7, -.85, .5, .83);
  wash.addColorStop(0, sunlit ? '#fff3d6' : '#ffd3cf');
  wash.addColorStop(.45, sunlit ? '#ffdad0' : '#e9a0af');
  wash.addColorStop(1, sunlit ? '#eaa0a1' : '#ab657d');
  ink.fillStyle = wash;
  ink.fill(paths.shape);
  ink.fillStyle = sunlit ? '#fff1d3b8' : '#ffccd19c';
  ink.fill(paths.fold);
  return sprite;
}

function release(depth, inFlight) {
  const branch = Math.random() < .24 + .62 * depth ? overhead : grove;
  const [x, y] = branch[Math.floor(Math.random() * branch.length)];
  const life = between(11, 16) - 3.2 * depth;
  return {
    x: x + between(-9, 9), y: y + between(-5, 5), depth, life,
    age: inFlight ? between(0, life) : 0,
    distance: between(980, 1550) * (.78 + .30 * depth),
    drop: between(190, 400) * (.78 + .28 * depth),
    size: 2.2 + 7.6 * depth * depth + between(0, 1.7),
    phase: between(0, tau), roll: between(0, tau),
    swayRate: between(.73, 1.39), rollRate: between(.75, 1.65),
    tilt: between(-.8, .6)
  };
}

export function createSunrisePetals() {
  const canvas = document.createElement('canvas');
  canvas.className = 'finale-art finale-petals';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const paths = sakuraPetalPaths();
  const rose = petalSprite(paths, false), gold = petalSprite(paths, true);
  // Draw from back to front. Only a handful pass close to the lens.
  const petals = Array.from({ length: 29 }, (_, i) => release((i + .5) / 29, true));
  let time = 0, sinceDraw = 0;

  return {
    canvas,
    update(delta, approach) {
      sinceDraw += Math.min(delta, .12);
      if (sinceDraw < 1 / 36) return;
      const dt = sinceDraw;
      sinceDraw = 0;
      time += dt;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const breeze = Math.sin(time * .54);
      for (let i = 0; i < petals.length; i++) {
        let p = petals[i];
        p.age += dt;
        if (p.age >= p.life) p = petals[i] = release(p.depth, false);
        const t = p.age / p.life;
        const swing = p.phase + p.swayRate * p.age;
        const gust = breeze - Math.sin((time - p.age) * .54);
        const x = p.x + p.distance * t + 23 * gust + (12 + 14 * p.depth) * (Math.sin(swing) - Math.sin(p.phase));
        const y = p.y + p.drop * t + (6 + 12 * p.depth) * (Math.cos(swing) - Math.cos(p.phase));
        const zoom = 1 + .10 * approach * p.depth;
        const screenX = .41 * width + (x - .41 * width) * zoom + 24 * approach * p.depth;
        const screenY = .48 * height + (y - .48 * height) * zoom;
        const roll = Math.cos(p.roll + p.age * p.rollRate + .31 * Math.sin(swing));
        const radius = p.size * zoom;
        const fade = Math.max(0, Math.min(1, t / .075, (1 - t) / .30));
        const alpha = fade * fade * (3 - 2 * fade) * (.56 + .37 * p.depth);

        ctx.setTransform(1, 0, 0, 1, screenX, screenY);
        ctx.rotate(p.tilt + .72 * Math.sin(swing) + .19 * Math.sin(swing * .63));
        ctx.scale(radius * (.17 + .72 * Math.abs(roll)), radius);
        ctx.globalAlpha = alpha;
        ctx.drawImage(rose, -1, -1, 2, 2);
        // Sunlight rolls across the curled face as it turns towards the left.
        const light = .5 + .5 * roll;
        ctx.globalAlpha = alpha * light * light * (.93 - .25 * t);
        ctx.drawImage(gold, -1, -1, 2, 2);
      }
    }
  };
}

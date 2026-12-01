import { createSunriseParallax } from './sunrise-parallax.js';
import { createSunrisePetals } from './sunrise-petals.js';

const paintingUrl = new URL('../assets/finale/castle-sunrise-still.png', import.meta.url).href;
const originalUrl = new URL('../assets/finale/castle-painting.png', import.meta.url).href;

export class ImperialSunrise {
  constructor(host) {
    this.host = host;
    this.frame = document.createElement('div');
    this.frame.className = 'finale-still';
    this.image = new Image();
    this.image.className = 'finale-art';
    this.image.alt = 'Sunrise over the Shogun’s castle and cherry gardens.';
    this.frame.append(this.image);

    this.ready = false;
    this.parallax = null;
    this.petals = null;
    this.image.onload = async () => {
      // Keep a decoded copy under the moving layer throughout the dissolve.
      try { await this.image.decode(); } catch { /* The loaded image can still be painted. */ }
      this.ready = true;
    };
    this.image.onerror = () => {
      if (this.image.src === paintingUrl) this.image.src = originalUrl;
      else this.ready = true; // Keep the menu accessible if both images are missing.
    };
    this.image.src = paintingUrl;
  }

  start() {
    this.time = 0;
    this.fullyVisible = false;
    this.settled = false;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) this.releaseParallax();
    this.fadeDuration = reduceMotion ? 0 : 1.65;
    this.revealAt = reduceMotion ? 0 : 3.4;
    this.duration = reduceMotion ? 0 : 8.5;
    this.prepareParallax = !reduceMotion && !this.parallax;
    if (this.parallax) this.parallax.canvas.style.opacity = '1';
    this.petals?.canvas.remove();
    this.petals = reduceMotion ? null : createSunrisePetals();
    if (this.petals) this.frame.append(this.petals.canvas);
    this.frame.style.opacity = '0';
    this.host.append(this.frame);
  }

  update(delta) {
    if (!this.ready) return false;
    if (this.settled) {
      // The previous frame was composited entirely from the decoded image.
      if (this.parallax) this.releaseParallax();
      this.petals?.update(delta, 0);
      return true;
    }
    if (this.prepareParallax) {
      this.prepareParallax = false;
      try {
        if (this.image.naturalWidth) this.parallax = createSunriseParallax(this.image);
      } catch {
        // The original painting and result buttons also work without a graphics context.
      }
      if (this.parallax) this.image.after(this.parallax.canvas);
      else this.duration = this.revealAt;
    }
    this.time = Math.min(this.time + delta, this.duration);
    if (!this.fullyVisible) {
      const progress = this.fadeDuration ? Math.min(1, this.time / this.fadeDuration) : 1;
      this.frame.style.opacity = String(progress * progress * (3 - 2 * progress));
      this.fullyVisible = progress === 1;
    }
    let approach = 0;
    if (this.parallax) {
      const t = this.time / this.duration;
      approach = (1 - t) ** 2 * (1 + .55 * t);
      this.parallax.draw(approach);
      // The last second is a dissolve at rest. The still is already on screen
      // underneath before the browser releases the WebGL surface.
      const remaining = Math.min(1, (this.duration - this.time) / 1.1);
      this.parallax.canvas.style.opacity = String(remaining * remaining * (3 - 2 * remaining));
    }
    this.settled = this.time >= this.duration;
    this.petals?.update(delta, approach);
    return this.time >= this.revealAt;
  }

  get animating() {
    return !this.settled || this.parallax !== null || this.petals !== null;
  }

  releaseParallax() {
    this.parallax?.dispose();
    this.parallax = null;
  }

  stop() {
    this.releaseParallax();
    this.petals?.canvas.remove();
    this.petals = null;
    this.frame.remove();
  }
}

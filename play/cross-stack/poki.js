// Enabled only by the Poki build. Other distributions never load the SDK.
// Reference: https://developers.poki.com/guide/sdk-html5
export function createPokiIntegration() {
  const active = document.documentElement.dataset.distribution === 'poki';
  if (!active) return {
    active: false, paused: false, inputBlocked: false,
    firstInput() {}, loadingFinished() {}, setAudioHandler() {}, setPauseHandler() {},
    continueGameplay(action) { action(); },
  };

  const reasons = new Set(document.hidden ? ['hidden'] : []);
  let sdk = null, loaded = false, loadingReported = false;
  let interacted = false, playing = false, adPending = false;
  let audioHandler = () => {}, pauseHandler = () => {};
  let lastPaused = false, lastAudioPaused = true;

  const paused = () => adPending || reasons.size > 0;
  function notify() {
    const nextPaused = paused();
    const nextAudioPaused = nextPaused || !interacted;
    if (nextPaused !== lastPaused) { lastPaused = nextPaused; pauseHandler(nextPaused); }
    if (nextAudioPaused !== lastAudioPaused) { lastAudioPaused = nextAudioPaused; audioHandler(nextAudioPaused); }
  }
  function report(name) {
    try { sdk[name](); }
    catch (error) { console.warn(`Poki ${name} unavailable`, error); }
  }
  function sync() {
    notify();
    // An ad owns the SDK until its promise settles, even if focus/visibility changes.
    if (!sdk || adPending) return;
    if (loaded && !loadingReported) { loadingReported = true; report('gameLoadingFinished'); }
    const shouldPlay = loaded && interacted && !paused();
    if (shouldPlay === playing) return;
    playing = shouldPlay;
    report(playing ? 'gameplayStart' : 'gameplayStop');
  }
  function setReason(reason, value) {
    if (value) reasons.add(reason);
    else reasons.delete(reason);
    sync();
  }
  function syncDialogs() { setReason('dialog', Boolean(document.querySelector('dialog[open]'))); }
  const observer = new MutationObserver(syncDialogs);
  observer.observe(document.querySelector('#experience'), { attributes: true, attributeFilter: ['open'], subtree: true });
  syncDialogs();
  document.addEventListener('visibilitychange', () => setReason('hidden', document.hidden));
  window.addEventListener('pagehide', () => setReason('hidden', true));
  window.addEventListener('pageshow', () => setReason('hidden', document.hidden));
  window.addEventListener('blur', () => setReason('blur', true));
  window.addEventListener('focus', () => setReason('blur', false));

  // Register before the audio capture handlers. No input, audio unlocks or
  // additional SDK events may be triggered by interacting behind an ad.
  for (const name of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend', 'keydown', 'keyup', 'wheel']) {
    document.addEventListener(name, event => {
      if (!adPending) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, { capture: true, passive: false });
  }
  document.addEventListener('keydown', event => {
    if (!event.target.closest?.('dialog') && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(event.key)) event.preventDefault();
  });
  document.addEventListener('wheel', event => {
    if (!event.target.closest?.('dialog')) event.preventDefault();
  }, { passive: false });

  async function initialize() {
    let timeout;
    try {
      const initialized = (async () => {
        if (!window.PokiSDK) {
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js';
            script.async = true;
            script.onload = resolve;
            script.onerror = () => reject(new Error('Poki SDK could not be loaded'));
            document.head.append(script);
          });
        }
        const candidate = window.PokiSDK;
        await candidate.init();
        return candidate;
      })();
      sdk = await Promise.race([
        initialized,
        new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Poki SDK initialization timed out')), 6000); }),
      ]);
      sync();
    } catch (error) {
      // Ad blockers and unavailable platform services must never block play.
      console.warn('Poki SDK unavailable; continuing the game.', error);
    } finally { clearTimeout(timeout); }
  }
  void initialize();

  return {
    active,
    get paused() { return paused(); },
    get inputBlocked() { return adPending; },
    setAudioHandler(handler) { audioHandler = handler; handler(lastAudioPaused); },
    setPauseHandler(handler) { pauseHandler = handler; handler(paused()); },
    loadingFinished() { loaded = true; sync(); },
    firstInput() {
      if (paused()) return;
      interacted = true;
      sync();
    },
    async continueGameplay(action) {
      if (adPending) return;
      // Stop before entering an ad. Never place an ad before the first play.
      setReason('transition', true);
      adPending = true;
      notify();
      try {
        if (sdk && loadingReported && interacted) {
          try { await sdk.commercialBreak(() => {}); }
          catch (error) { console.warn('Poki commercial break unavailable; continuing.', error); }
        }
        action();
      } finally {
        adPending = false;
        reasons.delete('transition');
        syncDialogs();
      }
    },
  };
}

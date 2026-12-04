const sdkURL = 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js';

function deadline(operation, milliseconds) {
  let timer;
  return Promise.race([
    operation,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Poki SDK timed out')), milliseconds); }),
  ]).finally(() => clearTimeout(timer));
}

export async function connectPoki() {
  let script;
  try {
    if (!window.PokiSDK) {
      script = document.createElement('script');
      script.async = true;
      script.src = sdkURL;
      await deadline(new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      }), 3500);
    }
    const sdk = window.PokiSDK;
    await deadline(Promise.resolve(sdk.init()), 3500);
    let playing = false;
    const signal = (method) => { try { sdk[method](); } catch { /* Gameplay can continue without telemetry. */ } };

    return {
      loadingFinished: () => signal('gameLoadingFinished'),
      gameplayStart() {
        if (playing) return;
        playing = true;
        signal('gameplayStart');
      },
      gameplayStop() {
        if (!playing) return;
        playing = false;
        signal('gameplayStop');
      },
      async commercialBreak() {
        try { await sdk.commercialBreak(); } catch { /* Ads are optional to the player. */ }
      },
    };
  } catch {
    script?.remove();
    return null;
  }
}

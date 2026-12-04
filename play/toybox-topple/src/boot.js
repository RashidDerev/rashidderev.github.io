const screen = document.getElementById('loading-screen');
const meter = document.getElementById('loading-meter');
const progress = document.getElementById('loading-progress');
const percent = document.getElementById('loading-percent');
const action = document.getElementById('loading-action');
const onPoki = document.documentElement?.dataset.portal === 'poki';

function updateLoading(value, label) {
  progress.value = Math.max(progress.value, value);
  percent.textContent = `${progress.value}%`;
  progress.setAttribute('aria-valuetext', `${progress.value}%. ${label}`);
}

async function boot() {
  updateLoading(8, 'Opening the toybox…');
  try {
    const [game, platform] = await Promise.all([
      import('./main.js'),
      onPoki ? import('./poki.js').then(({ connectPoki }) => connectPoki()) : null,
    ]);
    await game.startGame(updateLoading, platform);
    updateLoading(100, 'Ready to play');
    document.getElementById('game').inert = false;
    screen.hidden = true;
    platform?.loadingFinished();
  } catch (error) {
    console.error(error);
    meter.hidden = true;
    const detail = document.getElementById('loading-error');
    detail.textContent = 'The game could not start. Reload or try a browser with WebGL 2.';
    detail.hidden = false;
    action.textContent = 'Reload game';
    action.href = location.href;
    action.hidden = false;
  }
}

if (!onPoki && new URLSearchParams(location.search).get('preview') === 'loading') {
  updateLoading(68, 'Setting up the room…');
  action.hidden = false;
} else {
  void boot();
}

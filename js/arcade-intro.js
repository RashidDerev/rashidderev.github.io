(() => {
  const sessionKey = 'rashid-arcade-intro-v2';
  const replay = new URLSearchParams(location.search).get('intro') === '1';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || (!replay && location.hash)) return;

  try {
    if (!replay && sessionStorage.getItem(sessionKey)) return;
  } catch {
    // The intro can still play with browser storage disabled.
  }

  const root = document.documentElement;
  root.dataset.arcadeIntro = 'playing';

  document.addEventListener('DOMContentLoaded', () => {
    const logo = document.querySelector('.arcade-intro img');
    if (!logo) {
      delete root.dataset.arcadeIntro;
      return;
    }
    const blocked = document.querySelectorAll('.page-shell, .skip-link');
    const duration = 4800;
    const fadeDuration = 360;
    let finished = false;
    let timer;

    function finish() {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      root.dataset.arcadeIntro = 'leaving';
      setTimeout(() => {
        delete root.dataset.arcadeIntro;
        logo.removeAttribute('src');
        for (const element of blocked) element.inert = false;
      }, fadeDuration);
    }

    for (const element of blocked) element.inert = true;
    logo.addEventListener('load', () => {
      if (finished) return;
      clearTimeout(timer);
      try {
        sessionStorage.setItem(sessionKey, 'seen');
      } catch {
        // Playback doesn't depend on persisting the visit.
      }
      timer = setTimeout(finish, duration);
    }, { once: true });
    logo.addEventListener('error', finish, { once: true });
    timer = setTimeout(finish, 1600);
    logo.src = logo.dataset.src;
  }, { once: true });
})();

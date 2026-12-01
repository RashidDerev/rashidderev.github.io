const addressLink = document.querySelector('.email');
const copyButton = document.querySelector('#copy-email');
const copyStatus = document.querySelector('#copy-status');
let resetCopyLabel;

if (navigator.clipboard?.writeText) {
  copyButton.hidden = false;
  copyButton.addEventListener('click', async () => {
    clearTimeout(resetCopyLabel);
    try {
      await navigator.clipboard.writeText(addressLink.textContent.trim());
      copyButton.textContent = 'Copied';
      copyStatus.textContent = 'Email address copied.';
    } catch {
      copyButton.textContent = 'Copy email';
      copyStatus.textContent = 'Use the email link to open your mail app.';
      addressLink.focus();
    }
    resetCopyLabel = setTimeout(() => {
      copyButton.textContent = 'Copy email';
      copyStatus.textContent = '';
    }, 2200);
  });
}

const navLinks = [...document.querySelectorAll('.site-header nav a')];
const sections = navLinks.map(link => document.querySelector(link.hash));
const stickyHeader = document.querySelector('.site-header[data-sticky-nav]');
let scrollFrame = 0;

function updateNavigation() {
  scrollFrame = 0;
  const atEnd = scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 3;
  const band = stickyHeader ? stickyHeader.getBoundingClientRect().bottom + 12 : innerHeight * .35;
  const section = atEnd ? sections.at(-1) :
    sections.findLast(item => item.getBoundingClientRect().top < band) ?? sections[0];
  for (const link of navLinks) {
    if (link.hash === '#' + section.id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
function scheduleNavigation() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateNavigation);
}
window.addEventListener('scroll', scheduleNavigation, { passive: true });
window.addEventListener('resize', scheduleNavigation);
window.addEventListener('hashchange', scheduleNavigation);
if (stickyHeader) {
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--header-height', stickyHeader.offsetHeight + 'px');
    scheduleNavigation();
  }).observe(stickyHeader);
}
scheduleNavigation();

function startIntro() {
  const intro = document.querySelector('#brand-intro');
  if (!intro || location.hash || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  try {
    if (sessionStorage.getItem('rashid-sketch-intro')) return;
    sessionStorage.setItem('rashid-sketch-intro', 'seen');
  } catch {
    // Playback also works when session storage is disabled.
  }

  const movie = intro.querySelector('#brand-video');
  const skip = intro.querySelector('#skip-intro');
  const content = [...document.querySelectorAll('body > :not(#brand-intro):not(script)')];
  let finished = false;
  let timeout;

  function closeIntro() {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    const hadFocus = intro.contains(document.activeElement);
    document.removeEventListener('keydown', escapeIntro);
    movie.pause();
    intro.classList.add('is-leaving');
    intro.inert = true;
    for (const element of content) element.inert = false;
    if (hadFocus) document.querySelector('.wordmark').focus({ preventScroll: true });
    setTimeout(() => { intro.hidden = true; }, 450);
  }
  function escapeIntro(event) {
    if (event.key === 'Escape') closeIntro();
  }
  movie.addEventListener('playing', () => {
    if (finished) return;
    clearTimeout(timeout);
    intro.hidden = false;
    for (const element of content) element.inert = true;
    skip.focus({ preventScroll: true });
    timeout = setTimeout(closeIntro, 6500);
  }, { once: true });
  movie.addEventListener('error', closeIntro, { once: true });
  movie.addEventListener('ended', closeIntro, { once: true });
  skip.addEventListener('click', closeIntro, { once: true });
  document.addEventListener('keydown', escapeIntro);
  movie.src = new URL('../assets/brand/rashid-derev-intro.mp4', import.meta.url).href;
  movie.muted = true;
  timeout = setTimeout(closeIntro, 1300);
  movie.play().catch(closeIntro);
}

startIntro();

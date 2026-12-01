const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

for (const card of document.querySelectorAll('.game-card[data-frames]')) {
  const media = card.querySelector('.game-media');
  const sources = card.dataset.frames.split(/\s+/);
  const deck = document.createElement('div');
  deck.className = 'preview-deck';
  deck.setAttribute('aria-hidden', 'true');

  const progress = document.createElement('div');
  progress.className = 'preview-progress';
  const frames = sources.map(() => {
    const frame = new Image();
    frame.alt = '';
    frame.className = 'preview-frame';
    deck.append(frame);
    return frame;
  });
  const dots = sources.map(() => progress.appendChild(document.createElement('span')));
  deck.append(progress);
  media.append(deck);

  let pointerOver = false;
  let keyboardFocus = false;
  let running = false;
  let sequence = 0;
  let timer;

  async function showFrame(index, ticket) {
    try {
      await frames[index].decode();
    } catch {
      // Keep the previous picture if an individual frame cannot be loaded.
      if (ticket === sequence && !reducedMotion.matches) {
        timer = setTimeout(() => showFrame((index + 1) % frames.length, ticket), 1800);
      }
      return;
    }
    if (ticket !== sequence) return;

    frames.forEach((frame, position) => frame.classList.toggle('is-current', position === index));
    dots.forEach((dot, position) => dot.classList.toggle('is-current', position === index));
    card.classList.add('is-previewing');
    if (!reducedMotion.matches) {
      timer = setTimeout(() => showFrame((index + 1) % frames.length, ticket), 2200);
    }
  }

  function updatePreview() {
    const shouldRun = pointerOver || keyboardFocus;
    if (running === shouldRun) return;
    running = shouldRun;
    const ticket = ++sequence;
    clearTimeout(timer);
    if (!running) {
      card.classList.remove('is-previewing');
      return;
    }
    frames.forEach((frame, index) => {
      if (!frame.hasAttribute('src')) frame.src = sources[index];
    });
    timer = setTimeout(() => showFrame(0, ticket), 180);
  }

  card.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch') return;
    pointerOver = true;
    updatePreview();
  });
  card.addEventListener('pointerleave', () => {
    pointerOver = false;
    updatePreview();
  });
  card.addEventListener('focus', () => {
    keyboardFocus = card.matches(':focus-visible');
    updatePreview();
  });
  card.addEventListener('blur', () => {
    keyboardFocus = false;
    updatePreview();
  });
}

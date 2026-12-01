import { stageChoices, stageUrl } from './campaign.js';
import { animateGate } from './menu-atmosphere.js';

const menu = document.querySelector('#campaign');
const shelf = document.querySelector('#stage-list');
const template = document.querySelector('#stage-card-template');
const start = document.querySelector('#start-stage');
const loader = document.querySelector('#loading');
const cards = new Map();
let selectedId;
let selectedWasComplete = false;

function selectStage(choices, stage) {
  selectedId = stage.id;
  selectedWasComplete = stage.completed;
  for (const [id, card] of cards) card.setAttribute('aria-pressed', String(id === selectedId));
  document.querySelector('#stage-number').textContent = 'Stage ' + (choices.indexOf(stage) + 1);
  document.querySelector('#stage-name').textContent = stage.name;
  document.querySelector('#stage-description').textContent = stage.description;
  const duels = stage.groupSize > 1 ? stage.waves + ' waves of two' : stage.duels === 1 ? '1 duel' : stage.duels + ' duels';
  const opponents = stage.opponents === 1 ? '1 opponent' : stage.opponents + ' opponents';
  document.querySelector('#stage-length').textContent = duels + ' · ' + opponents;
  start.href = stageUrl(stage.id);
  const verb = stage.completed ? 'Replay' : choices.some(choice => choice.completed) ? 'Continue' : 'Start';
  start.querySelector('span').textContent = verb;
  start.setAttribute('aria-label', verb + ' ' + stage.name);
}

function refreshStages() {
  const choices = stageChoices();
  for (const [i, stage] of choices.entries()) {
    let card = cards.get(stage.id);
    if (!card) {
      card = template.content.firstElementChild.cloneNode(true);
      card.dataset.stage = stage.id;
      card.style.setProperty('--tile-x', (i % 4) * 100 / 3 + '%');
      card.style.setProperty('--tile-y', Math.floor(i / 4) * 100 + '%');
      card.querySelector('.card-name').textContent = stage.name;
      shelf.append(card);
      cards.set(stage.id, card);
    }
    card.disabled = !stage.unlocked;
    card.classList.toggle('is-complete', stage.completed);
    card.setAttribute('aria-label', stage.name + (stage.completed ? ', completed' : stage.unlocked ? '' : ', locked'));
  }
  const selected = choices.find(stage => stage.unlocked && stage.id === selectedId && (selectedWasComplete || !stage.completed))
    ?? choices.find(stage => stage.unlocked && !stage.completed)
    ?? choices.find(stage => stage.unlocked);
  selectStage(choices, selected);
}

shelf.addEventListener('click', event => {
  const card = event.target.closest('button[data-stage]');
  if (!card || card.disabled) return;
  const choices = stageChoices();
  const stage = choices.find(choice => choice.id === card.dataset.stage && choice.unlocked);
  if (stage) selectStage(choices, stage);
});
window.addEventListener('storage', refreshStages);
window.addEventListener('pageshow', event => {
  if (event.persisted) refreshStages();
});

async function playStudioIntro(menuReady) {
  if (!document.documentElement.dataset.studioIntro) return menuReady;
  const intro = document.querySelector('#studio-intro');
  const image = intro.querySelector('img');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  await new Promise(resolve => {
    let timer, finished = false;
    const finish = () => { finished = true; clearTimeout(timer); resolve(); };
    intro.addEventListener('click', finish, { once: true });
    image.addEventListener('load', () => {
      if (finished) return;
      clearTimeout(timer);
      timer = setTimeout(finish, reduced ? 750 : 5770);
    }, { once: true });
    image.addEventListener('error', finish, { once: true });
    timer = setTimeout(finish, 10000);
    image.src = reduced ? './assets/menu/rashid-derev-mark.png' : './assets/menu/rashid-derev-cinematic.png';
  });
  await menuReady;
  try { sessionStorage.setItem('rebel-samurai.arcade-intro', '1'); } catch {}
  intro.classList.add('is-leaving');
  if (!reduced) await new Promise(resolve => setTimeout(resolve, 470));
  intro.remove();
  delete document.documentElement.dataset.studioIntro;
}

refreshStages();
animateGate(document.querySelector('#gate-atmosphere'));
const thumbnails = new Image();
thumbnails.src = './assets/menu/stages.png';
const menuReady = Promise.allSettled(
  [thumbnails, document.querySelector('#gate-image'), loader.querySelector('img')].map(image => image.decode())
).then(() => {
  loader.style.pointerEvents = 'none';
  loader.setAttribute('aria-hidden', 'true');
  loader.style.opacity = '0';
  setTimeout(() => { loader.hidden = true; }, 360);
});
await playStudioIntro(menuReady);
menu.inert = false;
window.rebelPlatform?.loaded();

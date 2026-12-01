function stage(id, name, description, waves, groupSize=1, rank='samurai', health=100) {
  return {id,name,description,waves,groupSize,rank,health,duels:waves,opponents:waves*groupSize,scene:'./bridge.html'};
}

export const stages = [
  stage('road','Road','The beginning of a long journey.\nOne of the Shogun’s warriors blocks the path.',1),
  stage('bridge','Bridge','Two of the Shogun’s guards hold the bridge.\nFace them one at a time to reach the village.',2),
  stage('village','Village','Three retainers wait along the market street.\nEach will step forward to bar your way.',3),
  stage('sakura-garden','Sakura Garden','Petals drift across the koi pond.\nFour challengers await their turn at the water’s edge.',4),
  stage('castle-gates','Castle Gates','Lanterns light the gate to the Shogun’s palace.\nFour armored guards challenge you in turn.',4,1,'guard',150),
  stage('palace-courtyard','Shogun’s Palace','Night falls over the palace courtyard.\nFace five guards outside the armory, one by one.',5,1,'guard',150),
  stage('throne-hall','Throne Hall','The Shogun watches from behind the rail.\nSix of his personal guards step forward in turn.',6,1,'imperial',200),
  stage('shogun','Shogun','First light reaches the hall.\nThe Shogun draws his blade to face you.',1,1,'emperor',300),
];

// One key per victory allows different tabs to finish levels independently.
const savePrefix = 'rebel-samurai.campaign.v1.';
const unsaved = new Set();

// Keep bookmarks and victories from before the final stage was renamed.
export function canonicalStageId(id) {
  return id === 'emperor' ? 'shogun' : id;
}
function victoryKey(id) {
  return savePrefix + (id === 'shogun' ? 'emperor' : id);
}

function hasVictory(id) {
  if (unsaved.has(id)) return true;
  for (const storage of ['localStorage', 'sessionStorage']) {
    try {
      if (globalThis[storage]?.getItem(victoryKey(id)) === '1') return true;
    } catch { /* Storage can be disabled in private or embedded windows. */ }
  }
  return false;
}

export function stageChoices() {
  const victories = stages.map(stage => hasVictory(stage.id));
  return stages.map((stage, i) => ({
    ...stage,
    completed: victories[i],
    unlocked: Boolean(stage.scene) && (i === 0 || victories[i] || victories[i - 1]),
  }));
}

export function stageUrl(id, preview = false) {
  const stage = stages.find(choice => choice.id === canonicalStageId(id));
  if (!stage?.scene) return null;
  return stage.scene + (preview ? '?preview=' : '?stage=') + encodeURIComponent(stage.id);
}

export function nextStageAfter(id) {
  const i = stages.findIndex(stage => stage.id === canonicalStageId(id));
  return i >= 0 ? stages[i + 1] ?? null : null;
}

export function nextStageUrl(id) {
  const next = nextStageAfter(id);
  return next ? stageUrl(next.id) : null;
}

export function completeStage(id) {
  id = canonicalStageId(id);
  const stage = stageChoices().find(choice => choice.id === id);
  if (!stage?.unlocked || stage.completed) return;
  for (const storage of ['localStorage', 'sessionStorage']) {
    try {
      const target = globalThis[storage];
      if (target) {
        target.setItem(victoryKey(id), '1');
        return;
      }
    } catch { /* Try the next available storage. */ }
  }
  unsaved.add(id);
}

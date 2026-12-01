import { createGameModel, CUBE_COLORS, levelForScore, MAX_LAYERS } from './game-state.js';

const GAME_KEY = 'cross-stack.save.v1';
const SETTINGS_KEY = 'cross-stack.settings.v1';

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
}
function write(key, value) {
  // Disabled storage, private-mode quotas or corrupt old data must not stop play.
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { return false; }
}

function finishPendingMove(model, move) {
  if (!move || !Number.isInteger(move.startLevel) || move.startLevel < 1 || move.startLevel > model.level ||
    !CUBE_COLORS.includes(move.color) || typeof move.placed !== 'boolean' || typeof move.refilled !== 'boolean' ||
    (move.refilled && !move.placed) || !Array.isArray(move.sourceIds) || move.sourceIds.length < 2 || move.sourceIds.length > model.lanes.length ||
    new Set(move.sourceIds).size !== move.sourceIds.length || !move.sourceIds.includes(move.primaryId) ||
    !Array.isArray(move.targets) || !move.targets.length || move.targets.length > model.size) return false;
  const sources = move.sourceIds.map(id => model.lanes.find(lane => lane.id === id));
  if (sources.some(lane => !lane)) return false;
  if (move.advancedSourceIds != null && !Array.isArray(move.advancedSourceIds)) return false;
  const advancedSourceIds = new Set(move.advancedSourceIds ?? move.sourceIds);
  if (advancedSourceIds.size > model.lanes.length || [...advancedSourceIds].some(id => !model.lanes.some(lane => lane.id === id))) return false;
  const cells = new Set();
  for (const target of move.targets) {
    if (!target || !Number.isInteger(target.row) || !Number.isInteger(target.column) || !Number.isInteger(target.level) ||
      target.row < 0 || target.row >= model.size || target.column < 0 || target.column >= model.size || target.level < 0 || target.level >= MAX_LAYERS) return false;
    const key = `${target.row}-${target.column}`;
    if (cells.has(key) || (!move.placed && model.board[target.row][target.column].length !== target.level)) return false;
    cells.add(key);
  }
  let causes = move.causes ?? move.targets;
  if (!Array.isArray(causes) || causes.length > model.size * model.size * MAX_LAYERS || causes.some(cell => !cell ||
    !Number.isInteger(cell.row) || !Number.isInteger(cell.column) || !Number.isInteger(cell.level) ||
    cell.row < 0 || cell.row >= model.size || cell.column < 0 || cell.column >= model.size || cell.level < 0 || cell.level >= MAX_LAYERS)) return false;
  // Checkpoint flags are saved together with the model in one localStorage item.
  // Complete only the remaining logical steps; do not replay visuals or sounds.
  if (!move.placed) model.place(move);
  if (!move.refilled) for (const lane of sources) model.advance(lane);
  for (let wave = model.nextResolutionWave(causes); wave.kind === 'color-burst' || wave.matches.length; wave = model.nextResolutionWave(causes)) {
    const result = model.resolveWave(wave);
    causes = result.drops;
    for (const id of result.refilledSourceIds) advancedSourceIds.add(id);
  }
  model.introduceUnlockedColors([...advancedSourceIds].map(id => model.lanes.find(lane => lane.id === id)), move.startLevel);
  return true;
}

export function createGamePersistence(gameKey = GAME_KEY) {
  return {
    restore(model) {
      const saved = read(gameKey);
      if (!saved || ![1, 2, 3].includes(saved.version)) return false;
      // A disposable model keeps an invalid or incomplete save away from play.
      const restored = createGameModel();
      if (!restored.restore(saved.state)) return false;
      let pending = saved.pending;
      if (saved.version === 1 && pending) {
        const oldStartScore = pending.startLevel <= 1 ? 0 : 10 * 2 ** (pending.startLevel - 2);
        pending = { ...pending, startLevel: levelForScore(Math.min(restored.score, oldStartScore)) };
      }
      if (pending !== null && !finishPendingMove(restored, pending)) return false;
      if (restored.needsExpansion) restored.expandBoard();
      return model.restore(restored.snapshot());
    },
    save(model, pending = null) {
      return write(gameKey, { version: 3, state: model.snapshot(), pending });
    },
    readSettings() {
      const saved = read(SETTINGS_KEY);
      const view = saved?.view;
      return {
        soundEnabled: saved?.soundEnabled !== false,
        view: Number.isFinite(view?.yaw) && Number.isFinite(view?.elevation) ? { yaw: view.yaw, elevation: view.elevation } : null,
      };
    },
    saveSettings(settings) { return write(SETTINGS_KEY, settings); },
  };
}

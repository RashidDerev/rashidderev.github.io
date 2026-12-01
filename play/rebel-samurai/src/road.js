import { buildRoadGround } from './road-ground.js';
import { buildRoadFlora } from './road-flora.js';
import { buildRoadVista } from './road-vista.js';

export { roadArena } from './road-ground.js';

export function buildRoad(scene) {
  const ground = buildRoadGround(scene);
  const vista = buildRoadVista(scene);
  const updatePines = buildRoadFlora(scene);
  return {
    updateView: updatePines,
    update(dt, time) {
      ground.update(dt, time);
      vista.update(dt, time);
    },
  };
}

import { MathUtils } from '../vendor/three.module.min.js';

function identifyPanels(geometry) {
  const { position } = geometry.attributes;
  const parent = Int32Array.from({ length: position.count }, (_, i) => i);
  function panel(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  // The cotton mesh contains the base and both overlapping lapels. Its UV
  // islands and hard edges split vertices within each of those sewn pieces.
  const shared = new Map();
  let widest = 0;
  for (let i = 0; i < position.count; i++) {
    const key = position.getX(i) + ',' + position.getY(i) + ',' + position.getZ(i);
    const same = shared.get(key);
    if (same === undefined) shared.set(key, i);
    else parent[i] = same;
    if (position.getX(i) > position.getX(widest)) widest = i;
  }
  const index = geometry.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const root = panel(index[i]);
    parent[panel(index[i + 1])] = root;
    parent[panel(index[i + 2])] = root;
  }
  const base = panel(widest);
  let lowerHem = Infinity, outer = -1;
  for (let i = 0; i < position.count; i++) {
    parent[i] = panel(i);
    if (parent[i] !== base && position.getY(i) < lowerHem) {
      lowerHem = position.getY(i);
      outer = parent[i];
    }
  }
  return { pieces: parent, base, outer };
}

// The back panels already have folded edges and receive light and shadows in
// the scene. Their baked vertex occlusion adds dark, triangle-shaped marks
// along those folds. Use a clean cotton tint across the back and blend into
// the original bake over the shoulder crest and side seams.
export function cleanKimonoBack(surfaces) {
  const { source } = surfaces.find(({ source }) => source.name === 'Cross-wrapped_upper_kimono_1');
  const { position, color } = source.geometry.attributes;
  const { pieces, base, outer } = identifyPanels(source.geometry);
  for (let i = 0; i < position.count; i++) {
    const front = MathUtils.smoothstep(position.getZ(i), -.035, .025);
    if (front === 1) continue;
    // Distinguish the long outer fold from the shorter tucked fold without
    // painting an extra stripe across either patch of fabric.
    const cotton = pieces[i] === base ? .96 : pieces[i] === outer ? .995 : .89;
    color.setXYZ(i,
      MathUtils.lerp(cotton, color.getX(i), front),
      MathUtils.lerp(cotton, color.getY(i), front),
      MathUtils.lerp(cotton, color.getZ(i), front));
  }
  color.needsUpdate = true;
}

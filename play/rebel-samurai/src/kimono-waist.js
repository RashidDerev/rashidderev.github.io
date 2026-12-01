// Shape the imported wrap in its bind pose. All three overlapping cotton
// panels use the same fold so the lapels stay against the body of the jacket.
function blouseOverObi(geometry) {
  const { position, normal } = geometry.attributes;
  const waist = 1.067, centreZ = .018;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i) - centreZ;
    const span = y < waist ? .026 : .082;
    const t = (y - waist) / span;
    if (Math.abs(t) >= 1) continue;
    const fold = .5 + .5 * Math.cos(Math.PI * t);
    const slope = -.5 * Math.PI * Math.sin(Math.PI * t) / span;
    const side = 1 + .075 * fold, depth = 1 + .063 * fold;
    const drop = .008;
    position.setXYZ(i, x * side, y - drop * fold, centreZ + z * depth);

    // Transport the authored cloth normals around the rolled lower edge.
    const nx = normal.getX(i) / side, nz = normal.getZ(i) / depth;
    const ny = (normal.getY(i) - slope * (.075 * x * nx + .063 * z * nz)) / (1 - drop * slope);
    const length = Math.hypot(nx, ny, nz);
    normal.setXYZ(i, nx / length, ny / length, nz / length);
  }
}

function shortenFreeEnd(geometry) {
  const { position, normal } = geometry.attributes;
  // Take 3 cm out of the free-hanging section. Keep the shaped tips, the
  // different lengths and the part that comes out of the knot intact.
  const start = .78, end = .57, takeUp = .030;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y >= start) continue;
    const t = Math.min(1, (start - y) / (start - end));
    position.setY(i, y + takeUp * t * t * (3 - 2 * t));
    const scaleY = 1 - takeUp * 6 * t * (1 - t) / (start - end);
    const nx = normal.getX(i), ny = normal.getY(i) / scaleY, nz = normal.getZ(i);
    const length = Math.hypot(nx, ny, nz);
    normal.setXYZ(i, nx / length, ny / length, nz / length);
  }
}

export function fitKimonoWaist(surfaces) {
  for (const { source } of surfaces) {
    const geometry = source.geometry;
    if (/^Cross-wrapped_upper_kimono_[12]$/.test(source.name)) blouseOverObi(geometry);
    else if (/^Hanging_obi_end[LR]$/.test(source.name)) shortenFreeEnd(geometry);
    else continue;
    geometry.attributes.position.needsUpdate = geometry.attributes.normal.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
}

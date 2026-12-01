// One shared bowl profile for the visible lathed vessel and its X–Y collisions.
// Coordinates are relative to the top of the editor's finish platform.
export function bowlFor(finish, radius, wall = Infinity) {
  if (!finish) return null;
  const innerRadius = Math.max(1.12, radius * 2.15 + .28);
  const thickness = .14;
  const rimY = Math.max(1.62, radius * 2.6 + .5);
  const floorY = .42;
  const floorRadius = Math.max(.61, radius + .23);
  const x = Math.max(-wall + innerRadius + thickness + .08,
    Math.min(wall - innerRadius - thickness - .08, finish.x));
  const outer = [[.46, .22], [floorRadius + .12, .32], [floorRadius + .24, .52],
    [innerRadius - .06, rimY - .3], [innerRadius + thickness, rimY - .09],
    [innerRadius + thickness, rimY]];
  const inner = [[innerRadius, rimY], [innerRadius - .08, rimY - .27],
    [floorRadius + .08, floorY + .12], [floorRadius, floorY], [0, floorY]];
  const profile = [[0, .22], ...outer, ...inner];
  const segments = [];
  // Both cross-sections are solid walls, with a real open mouth between them.
  for (const sign of [-1, 1]) {
    const contour = [...outer, ...inner];
    for (let i = 1; i < contour.length; i++) segments.push({
      ax: x + sign * contour[i - 1][0], ay: finish.y + contour[i - 1][1],
      bx: x + sign * contour[i][0], by: finish.y + contour[i][1]
    });
  }
  const support = { id: "bowl:" + finish.id, x, y: finish.y + floorY, width: floorRadius * 2, kind: "bowl" };
  return { x, y: finish.y, innerRadius, thickness, rimY: finish.y + rimY,
    floorY: support.y, floorRadius, height: rimY, profile, segments, support };
}

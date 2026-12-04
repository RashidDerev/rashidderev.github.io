export const gravity = -9.81;
export const timeStep = 1 / 120;
export const shotsPerLevel = 5;
export const ballRadius = 0.205;
export const cannonPivot = { x: -0.42, y: 0.83, z: 6.48 };
export const barrelLength = 1.28;
export const initialAim = { pitch: 12, yaw: -3.6, power: 67 };
export const aimPlaneZ = -4.62;
export const roomBounds = { left: -7.2, right: 11.4, back: -12.4, front: 16.5, ceiling: 8.8 };

const barrelReach = barrelLength + ballRadius;
const shotSpeed = (power) => 6.5 + power * .111;

export function aimToward(point) {
  const x = point.x - cannonPivot.x;
  const y = point.y - cannonPivot.y;
  const z = cannonPivot.z - point.z;
  const distance = Math.hypot(x, z);
  const speed = shotSpeed(initialAim.power);
  let pitch = Math.atan2(y, distance);
  // Calibrate the cursor at normal power. Higher and lower settings still change the arc.
  for (let i = 0; i < 4; i++) {
    const cos = Math.cos(pitch);
    const flight = (distance - barrelReach * cos) / (speed * cos);
    pitch = Math.atan2(y - gravity * flight ** 2 / 2, distance);
  }
  return { pitch: pitch * 180 / Math.PI, yaw: Math.atan2(x, z) * 180 / Math.PI };
}

export function launchFor({ pitch, yaw, power }) {
  const elevation = pitch * Math.PI / 180;
  const bearing = yaw * Math.PI / 180;
  const direction = {
    x: Math.sin(bearing) * Math.cos(elevation),
    y: Math.sin(elevation),
    z: -Math.cos(bearing) * Math.cos(elevation),
  };
  const speed = shotSpeed(power);
  return {
    direction,
    origin: {
      x: cannonPivot.x + direction.x * barrelReach,
      y: cannonPivot.y + direction.y * barrelReach,
      z: cannonPivot.z + direction.z * barrelReach,
    },
    velocity: { x: direction.x * speed, y: direction.y * speed, z: direction.z * speed },
  };
}

const brick = (x, y, z, w, h, d, color = 'wood', extra = {}) => ({ type: 'box', color, x, y, z, w, h, d, ...extra });

const roomToys = [
  brick(-5.41, .40, -3.84, 1.29, .80, .52, 'red', { toy: 'engine', turn: -.075 }),
  brick(-6.46, .31, -3.92, .70, .62, .51, 'blue', { toy: 'wagon', turn: -.075 }),
  brick(-3.42, .35, 3.70, .69, .70, .66, 'jade', { turn: -.22 }),
  brick(-4.16, .31, 3.19, .73, .62, .70, 'red', { turn: .18 }),
  brick(-4.33, .245, .96, .48, .49, .49, 'amber', { turn: .23 }),
  brick(4.11, .43, 2.28, .87, .86, .85, 'blue', { badge: true, turn: -.18 }),
  brick(4.78, .265, .20, .61, .53, .62, 'violet', { turn: .29 }),
  brick(5.51, .23, -.30, .51, .46, .53, 'wood', { turn: -.36 }),
];

const cupboardToys = {
  tree: brick(6.17, .57, -3.20, .92, 1.14, .92, 'jade', { toy: 'tree', turn: .18 }),
  horse: brick(5.66, .47, -1.60, 1.12, .94, .49, 'wood', { toy: 'horse', turn: -.28 }),
  rings: brick(6.15, .39, -.73, .69, .78, .69, 'yellow', { toy: 'rings', turn: .09 }),
};

const towerZ = -5.30;
// Keep the ground-level doorway in view beside the cannon.
const millOffset = 1.16;
const pairs = [-1, 1];
const shelf = { wakeOnSupportLoss: true };

function block(x, base, w, h, d, color = 'wood', extra = {}) {
  return brick(x, base + h / 2, towerZ, w, h, d, color, extra);
}

function cylinder(x, base, radius, h, color = 'wood', extra = {}) {
  return { type: 'column', color, x, y: base + h / 2, z: towerZ, radius, h, ...extra };
}

function cone(x, base, radius, h, flagged = false) {
  return { ...cylinder(x, base, radius, h, 'blue'), type: 'cone', flag: flagged };
}

function gable(x, base, w, h, d, extra = {}) {
  return { ...block(x, base, w, h, d, 'red', extra), type: 'gable' };
}

function arch(x, base, w, h, d, radius, extra = {}) {
  return { ...block(x, base, w, h, d, 'wood', { ...shelf, ...extra }), type: 'arch', radius };
}

function barrel(x, base, radius, h, z = towerZ) {
  return cylinder(x, base, radius, h, 'umber', { z, barrel: true });
}

function figure(role, x, base, z = towerZ + .07) {
  return { type: 'figure', role, color: 'blue', x, y: base + .54, z };
}

function deeper(part, depth = .64) {
  return { ...part, d: part.d + depth, z: part.z - depth / 2 };
}

function rearPier(x, height, width, { offset = -.92, color = 'wood' } = {}) {
  const rows = Math.ceil(height / .66);
  const rise = height / rows;
  return Array.from({ length: rows }, (_, row) =>
    block(x, rise * row, width + (row === 0 ? .12 : 0), rise, .62,
      row === 0 ? color : 'wood', { z: towerZ + offset }));
}

function frontButtress(x, face, width = .66) {
  return [
    block(x, 0, width, .31, .65, 'blue', { z: towerZ + face }),
    gable(x, .31, width * .92, .42, .57, { z: towerZ + face, color: 'wood', peak: x < 0 ? .36 : -.36 }),
  ];
}

function guardWall(x, base, { z = towerZ, color = 'wood', width = .90, front = false } = {}) {
  return [
    block(x, base, width, .53, .26, color, { z: z - .57 }),
    block(x, base + .53, width, .40, .26, 'wood', { z: z - .57 }),
    ...(front ? [block(x, base, width * .86, .48, .24, 'limestone', { z: z + .64, plated: true })] : []),
  ];
}

function roofedPost(x, base, { color = 'wood', roof = 'red', flag = true, depth = 1.62, front = false, occupied = true } = {}) {
  return [
    block(x, base, 1.83, .30, depth, color, shelf),
    ...pairs.map((side) => block(x + side * .70, base + .30, .28, 1.30, depth * .78)),
    gable(x, base + 1.60, 2.00, 1.04, depth + .10, { color: roof, flag, plankRoof: true, ...shelf }),
    ...(occupied ? [figure('guard', x, base + .30)] : []),
    ...(occupied ? guardWall(x, base + .30, { front }) : []),
  ];
}

function sidePost(x, height, { z = towerZ, color = 'blue', front = false } = {}) {
  return [
    block(x, 0, .97, .34, 1.34, color, { z }),
    ...pairs.map((side) => block(x, .34, .73, height - .34, .58,
      side > 0 ? 'wood' : 'blue', { z: z + side * .31 })),
    block(x, height, 1.13, .23, 1.67, 'wood', { z, ...shelf }),
    ...guardWall(x, height + .23, { z, front }),
    figure('guard', x, height + .23, z + .07),
  ];
}

function blueLookout(x, height) {
  return [
    block(x, height, 1.19, .23, 1.55, 'wood', shelf),
    ...pairs.map((side) => block(x + side * .445, height + .23, .20, 1.18, .70)),
    ...guardWall(x, height + .23, { color: 'umber', width: .64 }),
    block(x, height + 1.41, 1.10, .16, .93, 'blue', shelf),
    cone(x, height + 1.57, .58, .79, true),
    figure('guard', x, height + .23),
  ];
}

function watchtower(reinforced) {
  return [
    block(-.76, 0, .57, .92, 1.01),
    block(.76, 0, .57, .92, 1.01),
    arch(0, .92, 2.08, .69, reinforced ? 1.75 : 1.48, .49, { z: towerZ - .24 }),
    ...pairs.flatMap((side) => rearPier(side * .76, .92, .49, { offset: -.83, color: reinforced ? 'blue' : 'wood' })),
    block(0, 1.61, 1.83, .35, 1.68, 'wood', { z: towerZ - .18, ...shelf }),
    ...roofedPost(0, 1.96, { flag: !reinforced }),
    ...(reinforced ? pairs.flatMap((side) => [
      block(side * 1.44, 0, .79, .72, 1.04, 'blue'),
      gable(side * 1.44, .72, .79, 1.02, 1.04, { color: 'wood', peak: -side * .5 }),
    ]) : []),
  ];
}

const windmill = [
  ...pairs.flatMap((side) => [
    block(side * 1.32, 0, .64, .53, 1.10, 'moss'),
    block(side * .75, 0, .47, 1.12, 1.10),
    block(side * 1.17, .53, .35, .59, 1.10),
    block(side * 1.035, 1.12, .35, .49, 1.10, 'blue'),
  ]),
  arch(0, 1.12, 1.71, .49, 1.10, .43),
  block(0, 0, 1.92, 1.65, .34, 'umber', { z: towerZ - .70 }),
  ...pairs.flatMap((side) => rearPier(side * .97, 1.61, .60, { offset: -1.17 })),
  block(0, 1.61, 2.40, .53, .70, 'wood', { z: towerZ - .93 }),
  block(0, 2.14, 2.40, .53, .70, 'wood', { z: towerZ - .93 }),
  ...[1.61, 2.14].flatMap((base, row) => {
    const widths = row ? [.81, .80, .79] : [.62, .56, .60, .62];
    let left = -1.20;
    return widths.map((width) => {
      const brick = block(left + width / 2, base, width - .012, .53, 1.10);
      left += width;
      return brick;
    });
  }),
  gable(0, 2.67, 3.03, 1.72, 1.88, { z: towerZ - .34, mill: true, plankRoof: true, ...shelf }),
  figure('miller', 0, 0, towerZ + .25),
];

const storehouse = [
  ...pairs.flatMap((side) => [
    block(side * 1.61, 0, 1.80, .25, 1.48, 'moss'),
    ...[1.11, 2.10].map((x) => cylinder(side * x, .25, .27, 1.22)),
    barrel(side * 1.60, .25, .30, .74, towerZ + .29),
    ...roofedPost(side * 1.61, 1.47),
    block(side * .55, 0, .25, 1.47, 1.0, 'wood'),
    block(side * 2.62, 0, .42, .46, .85, 'stone'),
  ]),
  arch(0, 1.47, 1.36, .49, 1.0, .37),
  crossBrace(0, 1.96, 1.10, .48, .63),
];

const blueTurrets = [
  ...pairs.flatMap((side) => [
    block(side * 1.83, 0, .89, .52, 1.21),
    block(side * 1.81, .52, .82, .72, 1.10, 'red'),
    block(side * 1.81, 1.24, .82, .69, 1.10, 'blue'),
    cylinder(side * 1.81, 1.93, .392, .78),
    ...blueLookout(side * 1.81, 2.71),
    block(side * 1.22, 0, .34, 1.97, .94),
    ...rearPier(side * 1.23, 1.97, .48, { color: 'blue' }),
    ...frontButtress(side * 1.83, .96),
  ]),
  deeper(arch(0, 1.97, 2.78, .76, 1.07, .6678)),
  ...roofedPost(0, 2.73, { color: 'yellow', occupied: false }),
];

const doubleArch = [
  ...pairs.flatMap((side) => [
    block(side * .53, 0, .31, 1.14, .86),
    block(side * 2.87, 0, .50, .29, .94, 'yellow'),
    block(side * 2.87, .29, .47, .48, .91, 'red'),
    gable(side * 2.82, .77, .63, .56, .83, { color: 'blue', peak: -side * .38 }),
  ]),
  arch(0, 1.14, 1.38, .55, .96, .42, { battlements: 3 }),
  block(-1.66, 0, 1.74, .29, 1.34, 'stone'),
  ...[1.12, 2.18].map((x) => block(-x, .29, .43, 1.06, 1.11)),
  ...roofedPost(-1.66, 1.35),
  ...balanceBridge(1.66),
  ...[.81, 2.51].flatMap((x) => [
    block(x, 0, .22, .58, .95, 'stone'),
    block(x, .58, .22, 1.92, .79),
  ]),
  gable(1.66, 2.50, 1.98, .97, 1.13, { flag: true, plankRoof: true }),
];

function balanceBridge(x) {
  const z = towerZ + .21;
  return [
    block(x, 0, 1.06, .47, 1.28, 'yellow', { z }),
    block(x, .47, .63, .49, .72, 'blue', { z, id: 'bridge-stand' }),
    block(x, .96, 1.40, .22, 1.73, 'red', {
      z, pivot: { parent: 'bridge-stand', y: .245, axis: { x: 1, y: 0, z: 0 }, limit: .61 },
    }),
    figure('guard', x, 1.18, z),
  ];
}

function beam(from, to, thickness, depth, z = 0) {
  const [x1, y1] = from;
  const [x2, y2] = to;
  return { x: (x1 + x2) / 2, y: (y1 + y2) / 2, z, w: Math.hypot(x2 - x1, y2 - y1), h: thickness, d: depth,
    angle: Math.atan2(y2 - y1, x2 - x1) };
}

function crossBrace(x, base, w, h, d, extra = {}) {
  const left = -w / 2 + .09;
  const right = -left;
  const bottom = -h / 2;
  const top = -bottom;
  return {
    ...block(x, base, w, h, d, 'wood', extra),
    type: 'frame',
    members: [
      ...[left, right].map((end) => beam([end, bottom], [end, top], .17, d)),
      beam([left, bottom + .10], [right, top - .10], .15, d * .37, d * .18),
      beam([right, bottom + .10], [left, top - .10], .15, d * .37, -d * .18),
    ],
  };
}

const crane = [
  ...[[-.73, 'red'], [0, 'yellow'], [.73, 'stone'], [1.46, 'blue']].map(([x, color]) =>
    block(x, 0, .70, .56, 1.18, color)),
  block(-.55, .56, .68, .57, 1.18),
  block(.14, .56, .68, .57, 1.18),
  block(1.23, .56, .67, .57, 1.18),
  ...[[-.52, 'blue'], [.12, 'red'], [.76, 'blue'], [1.38, 'red']].map(([x, color]) =>
    block(x, 1.13, .62, .59, 1.14, color)),
  ...rearPier(.57, 1.72, 1.51, { offset: -1.01, color: 'stone' }),
  {
    ...block(.56, 1.72, 1.67, 1.41, 1.06),
    type: 'frame', id: 'crane',
    members: [
      beam([-.66, -.705], [-.66, .705], .23, 1.02),
      beam([.66, -.705], [.66, .705], .23, 1.02),
      beam([0, -.705], [0, .705], .42, .39, -.83),
      beam([-.62, -.58], [.62, .58], .22, .31, .23),
      beam([.62, -.58], [-.62, .58], .22, .31, .00),
      beam([-.62, .22], [-2.60, 1.39], .29, .37, -.49),
    ],
  },
  block(-1.97, 1.96, .81, .75, .75, 'umber', {
    z: towerZ - .49, crate: true,
    suspension: { parent: 'crane', anchor: { x: -2.53, y: 1.22, z: -.49 }, rise: .39 },
  }),
  ...roofedPost(.56, 3.13, { front: true }),
  ...sidePost(-2.08, .84, { z: towerZ + .67, color: 'yellow' }),
  ...sidePost(2.64, 1.42, { z: towerZ - .23, front: true }),
];

const barrelGate = [
  block(0, 0, 1.47, .21, 1.18, 'moss'),
  {
    ...barrel(0, .31, .28, .68, towerZ + .26),
    suspension: { parent: 'barrel-arch', anchor: { x: 0, y: .19, z: .58 }, rise: .34 },
  },
  ...pairs.flatMap((side) => [
    block(side * .86, 0, .39, 1.08, 1.05, side > 0 ? 'yellow' : 'wood'),
    block(side * 2.06, 0, .69, .56, 1.16, 'blue'),
    gable(side * 2.06, .56, .69, .78, 1.14, { color: 'wood', peak: -side * .5 }),
    block(side * 1.62, 1.34, 1.10, .28, 1.10, 'wood', shelf),
    block(side * 1.48, 1.62, .60, .59, 1.06, 'red'),
    block(side * 1.95, 1.62, .34, .59, 1.06, 'yellow'),
    cylinder(side * 1.66, 2.21, .393, .68, 'wood', { window: true }),
    ...blueLookout(side * 1.66, 2.89),
    block(side * .80, 1.68, .53, .64, .99),
    gable(side * 1.06, 2.32, .37, .51, 1.02, { color: 'yellow', peak: -side * .5 }),
    ...rearPier(side * .85, 1.08, .36, { color: 'stone' }),
    ...frontButtress(side * 1.96, .96, .52),
  ]),
  deeper(arch(0, 1.08, 2.13, .60, 1.10, .49, { id: 'barrel-arch' })),
  arch(0, 2.32, 1.74, .57, 1.04, .44),
  ...roofedPost(0, 2.89, { front: true }),
];

const hangingBridge = [
  ...guardBay(-1.93, { stone: true }),
  block(-1.93, 2.02, 1.53, .98, 1.07, 'glass', { windowGrid: true }),
  ...roofedPost(-1.93, 3.00, { roof: 'blue' }),
  block(1.86, 0, 1.69, .39, 1.22, 'limestone'),
  crossBrace(1.86, .39, 1.52, 1.41, .93),
  ...roofedPost(1.86, 2.02),
  block(-.03, 1.80, 4.14, .22, 1.03, 'wood', { ...shelf, id: 'hanging-bridge' }),
  crossBrace(-.02, 2.02, 1.76, .47, .52),
  block(-.01, .74, .62, .58, .64, 'umber', {
    crate: true, suspension: { parent: 'hanging-bridge', anchor: { x: .01, y: -.10, z: .09 }, rise: .30 },
    z: towerZ + .09,
  }),
  barrel(1.55, 0, .25, .64, towerZ + .78),
  barrel(2.18, 0, .23, .52, towerZ + .77),
];

function royalChamber(base, roofColor, battlements = false, dome = false) {
  const chamber = [
    ...pairs.map((side) => block(side * .63, base, .40, 1.05, 1.30, battlements ? 'limestone' : 'wood')),
    ...guardWall(0, base, { color: 'stone', width: .82, front: true }),
    figure('king', 0, base, towerZ + .12),
    arch(0, base + 1.05, 1.69, .42, 1.36, .40, { color: battlements ? 'limestone' : 'wood' }),
  ];
  if (!battlements) return [...chamber, gable(0, base + 1.47, 1.84, .89, 1.09, { color: roofColor, flag: true, plankRoof: true })];
  return [
    ...chamber,
    block(0, base + 1.47, 1.88, .31, 1.13, 'wood', { ...shelf, battlements: 5 }),
    dome ? { ...cylinder(0, base + 1.78, .97, 1.03, roofColor, { flag: true }), type: 'dome' }
      : gable(0, base + 1.78, 1.72, 1.11, 1.08, { color: roofColor, flag: true, plankRoof: true }),
  ];
}

function palaceTurret(side) {
  const x = side * 2.23;
  return [
    cylinder(x, 0, .75, .34, 'blue', { curvedBlocks: true }),
    cylinder(x, .34, .70, .50, 'limestone', { curvedBlocks: true }),
    cylinder(x, .84, .70, .60, 'limestone', { curvedBlocks: true }),
    cylinder(x, 1.44, .70, .65, 'limestone', { curvedBlocks: true }),
    ...rearPier(x, 2.09, .95, { offset: -1.15, color: 'limestone' }),
    deeper(block(x, 2.09, 1.68, .32, 1.66, 'wood', { ...shelf, battlements: 4, crownBanner: true }), .44),
    ...pairs.map((hand) => block(x + hand * .49, 2.41, .31, 1.10, .88, 'limestone')),
    ...guardWall(x, 2.41, { color: 'umber', width: .62, front: true }),
    figure('guard', x, 2.41, towerZ + .14),
    arch(x, 3.51, 1.42, .39, .93, .36, { color: 'limestone' }),
    block(x, 3.90, 1.58, .28, 1.14, 'wood', { ...shelf, battlements: 4 }),
    cone(x, 4.18, .70, 1.11, true),
  ];
}

const palace = [
  ...pairs.flatMap((side) => [
    ...palaceTurret(side),
    block(side * 1.29, 0, .37, .50, 1.12, 'limestone'),
    block(side * 1.29, .50, .37, .52, 1.12),
    block(side * 1.32, 1.02, .40, .51, 1.12),
    block(side * 1.32, 1.53, .40, .34, 1.12, 'blue'),
    block(side * 1.31, 1.87, .39, .31, 1.12),
    block(side * .65, 1.87, .49, .51, 1.12),
    block(side * 1.15, 2.18, .43, .48, 1.12),
    block(side * 1.19, 2.66, .38, .34, 1.10, 'blue'),
    ...frontButtress(side * 2.53, 1.03, .73),
  ]),
  ...pairs.map((side) => block(side * .95, 0, .31, 1.02, 1.04, 'limestone')),
  ...pairs.flatMap((side) => rearPier(side * .96, 1.02, .39, { offset: -.92, color: 'limestone' })),
  deeper(arch(0, 1.02, 2.21, .85, 1.14, .79, { ashlar: true })),
  { ...block(0, 0, 1.45, 1.75, .47, 'umber', { z: towerZ - .05, door: true }), type: 'round-top' },
  block(0, 1.87, .75, .51, 1.08, 'red', { window: true }),
  block(0, 2.38, 1.81, .28, 1.13, 'wood', shelf),
  block(0, 2.66, 1.99, .34, 1.78, 'wood', shelf),
  ...royalChamber(3.00, 'blue', true),
];

function guardBay(x, { stone = false, banner = false } = {}) {
  const material = stone ? 'limestone' : 'wood';
  return [
    block(x, 0, 1.68, .20, 1.38, material),
    ...pairs.map((side) => block(x + side * .63, .20, .35, 1.18, 1.10, material)),
    arch(x, 1.38, 1.69, .42, 1.14, .33, { color: material, crownBanner: banner }),
    figure('guard', x, .20, towerZ + .37),
  ];
}

function centerGate({ closed = false, material = 'wood' } = {}) {
  return [
    ...pairs.flatMap((side) => [
      block(side * .91, 0, .49, .46, 1.13, 'limestone', { jambSide: closed ? side : 0 }),
      block(side * .91, .46, .43, .66, 1.11, material, { jambSide: closed ? side : 0 }),
    ]),
    arch(0, 1.12, 2.29, .78, 1.22, .64, { ashlar: closed ? 'doorway' : true, color: material }),
    ...(closed ? [{
      ...block(0, 0, 1.21, 1.72, .43, 'umber', { z: towerZ - .02, door: 'double' }), type: 'round-top',
    }] : []),
  ];
}

function stoneLookout(x, base) {
  return [
    block(x, base, 1.67, .25, 1.44, 'wood', { ...shelf, crownBanner: true }),
    ...pairs.map((side) => block(x + side * .54, base + .25, .34, 1.10, .88, 'limestone')),
    figure('guard', x, base + .25, towerZ + .22),
    arch(x, base + 1.35, 1.55, .38, .92, .30, { color: 'limestone' }),
    block(x, base + 1.73, 1.67, .24, 1.08, 'yellow', { ...shelf, battlements: 4 }),
    cone(x, base + 1.97, .72, .94, true),
  ];
}

const timberGate = [
  ...centerGate(),
  ...pairs.flatMap((side) => {
    const x = side * 2.20;
    return [
      ...guardBay(x, { banner: true }),
      crossBrace(x, 1.80, 1.64, .57, 1.10),
      ...roofedPost(x, 2.37, { roof: 'blue' }),
      gable(side * 3.28, 0, .43, 1.03, .86, { color: 'wood', peak: -side * .42 }),
    ];
  }),
  crossBrace(0, 1.90, 2.17, .49, .91),
  block(0, 2.39, 2.28, .24, 1.12, 'wood', { ...shelf, battlements: 5 }),
];

const glassKeep = [
  ...centerGate({ material: 'limestone' }),
  ...pairs.flatMap((side) => {
    const x = side * 2.15;
    return [...guardBay(x, { stone: true }), ...stoneLookout(x, 1.80)];
  }),
  block(0, 1.90, 2.22, .25, 1.28, 'blue', shelf),
  block(0, 2.15, 1.98, 1.49, 1.20, 'glass', { windowGrid: 'framed' }),
  block(0, 3.64, 2.09, .20, 1.25, 'wood', shelf),
  { ...block(0, 3.84, 2.14, 1.21, 1.12, 'glass', { windowGrid: 'fanlight', flag: true }), type: 'round-top' },
];

const timberRamps = [
  ...pairs.flatMap((side) => {
    const x = side * 2.18;
    const bracing = side < 0 ? .44 : .98;
    return [
      ...guardBay(x),
      block(x, 1.80, 1.63, .20, 1.20, 'blue', shelf),
      crossBrace(x, 2.00, 1.62, bracing, 1.07),
      ...roofedPost(x, 2.00 + bracing),
    ];
  }),
  crossBrace(0, 0, 2.44, 2.44, .88, { z: towerZ - .29 }),
  block(0, 2.44, 2.42, .24, .96, 'wood', { z: towerZ - .29, ...shelf }),
  block(-.62, 2.68, .67, .60, .65, 'umber', { z: towerZ - .27, crate: true }),
  block(.47, 2.68, .78, .72, .73, 'umber', { z: towerZ - .26, crate: true }),
  barrel(-.35, 0, .26, .65, towerZ + .49),
  barrel(.28, 0, .29, .74, towerZ + .45),
];

const lanternBastion = [
  ...centerGate({ material: 'limestone' }),
  ...pairs.flatMap((side) => {
    const x = side * 2.23;
    const [deck, ...post] = roofedPost(x, 2.13, { roof: 'blue' });
    return [
      ...guardBay(x, { stone: true }),
      crossBrace(x, 1.80, 1.59, .33, .90),
      { ...deck, lanternSide: side },
      ...post,
      gable(side * 3.38, 0, .46, 1.42, 1.18, { color: 'limestone', peak: -side * .42 }),
      block(side * 3.40, 0, .47, .24, .44, 'stone', { z: towerZ + .90 }),
    ];
  }),
  block(0, 1.90, 2.24, .29, 1.20, 'wood', { ...shelf, crownBanner: true }),
  block(0, 2.19, 1.82, .91, 1.09, 'glass', { windowGrid: true }),
  ...roofedPost(0, 3.10, { depth: 1.22, occupied: false }),
];

const royalCitadel = [
  ...centerGate({ closed: true, material: 'limestone' }),
  ...pairs.flatMap((side) => {
    const x = side * 2.25;
    return [
      ...guardBay(x, { stone: true }),
      block(x, 1.80, 1.71, .57, 1.40, 'limestone', { battlements: 4 }),
      ...stoneLookout(x, 2.37),
      block(side * 3.12, 0, .40, .37, 1.25, 'limestone'),
      cylinder(side * 1.18, 0, .14, 1.15, 'stone', { z: towerZ + .80, gateLantern: true }),
    ];
  }),
  block(0, 1.90, 2.24, .34, 1.30, 'wood', shelf),
  block(0, 2.24, 1.91, .42, 1.36, 'stone'),
  block(0, 2.66, 2.18, .30, 1.82, 'wood', { ...shelf, crownBanner: true }),
  ...royalChamber(2.96, 'blue', true, true),
];

function campaign(name, hint, parts, toys = []) {
  const figures = parts.filter((part) => part.type === 'figure');
  const leader = figures.find(({ role }) => role !== 'guard');
  const objective = leader?.role === 'king' ? 'Topple the king and his guards!'
    : leader?.role === 'miller' ? 'Topple the miller!'
    : figures.length === 1 ? 'Topple the guard!' : 'Topple all the guards!';
  return { name, hint, objective, parts: [...parts, ...roomToys, ...toys.map((toy) => cupboardToys[toy])], figures: figures.length };
}

export const levels = [
  campaign('First Watch', 'Try the wooden blocks just beneath the guard.', watchtower(false), ['tree', 'horse']),
  campaign('The Toll Gate', 'The wooden wedges brace the sides of the gate.', watchtower(true)),
  campaign('Windmill Hill', 'The miller is in the doorway.',
    windmill.map((part) => ({ ...part, x: part.x + millOffset })), ['horse', 'rings']),
  campaign('The Storehouse', 'Try the round wooden pillars beneath the crates.', storehouse, ['tree']),
  campaign('Blue Turrets', 'Try the wooden platforms just beneath each guard.', blueTurrets, ['tree', 'rings']),
  campaign('Twin Watch', 'A shot into the edge of the tilting platform can unsettle its guard.', doubleArch, ['horse']),
  campaign('The Crane Tower', 'The crane rests on the stack of colored blocks.', crane),
  campaign('The Barrel Gate', 'The barrel swings when you strike it or the arch above it.', barrelGate, ['tree', 'horse']),
  campaign('The Hanging Bridge', 'The crate hangs from the beam between the two towers.', hangingBridge),
  campaign("The King's Tower", 'Topple the king and all his guards to win.', palace, ['tree', 'rings']),
  campaign('Timber Gate', 'Watch the two lower doorways as well as the upper platforms.', timberGate, ['horse']),
  campaign('Glass Keep', 'There is a guard above and below each blue roof.', glassKeep, ['tree', 'rings']),
  campaign('The Timber Ramps', 'The wooden braces carry the upper platforms.', timberRamps, ['horse']),
  campaign('Lantern Bastion', 'Look for the open bays above and below the lanterns.', lanternBastion, ['tree']),
  campaign('Royal Citadel', 'Topple the king and all four of his guards.', royalCitadel, ['tree', 'rings']),
];

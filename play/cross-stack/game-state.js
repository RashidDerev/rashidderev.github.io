export const CUBE_COLORS = ['blue', 'green', 'gold', 'red', 'violet'];
export const GRID_STEP = 1.6;
export const BOARD_BOTTOM = .385;
export const STACK_STEP = .925;
export const QUEUE_LENGTH = 9;
export const MAX_LAYERS = 3;
export const MAX_LANES = 20;
export const WILD_COLOR = 'wild';
export const COLOR_CHARGE_GOAL = 30;
const LEVEL_TARGETS = [90, 300, 600, 1000, 1500];
export const gridCoordinate = (index, size) => (index - (size - 1) / 2) * GRID_STEP;
export const levelForScore = score => score >= 1500 ? 6 + Math.floor((score - 1500) / 500) : 1 + LEVEL_TARGETS.filter(target => score >= target).length;
export const nextLevelScore = level => level <= 5 ? LEVEL_TARGETS[level - 1] : 1500 + (level - 5) * 500;
export const colorsForLevel = level => CUBE_COLORS.slice(0, level >= 5 ? 5 : level >= 4 ? 4 : 3);
export function boardLayout(size) {
  const extra = (size - 3) * GRID_STEP / 2;
  return { plateSize: size * GRID_STEP + .42, sideLength: size * GRID_STEP - .17, sideX: 4.65 + extra, northZ: -4.8 - extra, southZ: 4.5 + extra, beamLimit: size * GRID_STEP / 2 + .15 };
}

export function queuePosition(lane, index) {
  const distance = 1.45 + index * .6;
  return { x: lane.x - lane.dx * distance, y: .11, z: lane.z - lane.dz * distance };
}

export function createGameModel(random = Math.random) {
  let size = 3;
  let score = 0;
  const lanes = [];
  const board = [];
  const colorCharges = Object.fromEntries(CUBE_COLORS.map(color => [color, 0]));
  const pickColor = () => {
    const colors = colorsForLevel(levelForScore(score));
    return colors[Math.floor(random() * colors.length)];
  };
  function shuffledAxis() {
    const colors = [...colorsForLevel(levelForScore(score))];
    while (colors.length < size * 2) colors.push(pickColor());
    for (let i = colors.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [colors[i], colors[j]] = [colors[j], colors[i]];
    }
    return colors;
  }
  // Every initial color has both a horizontal and vertical source. The next
  // colors are real queues and are never rerolled after the player sees them.
  const sides = [
    { side: 'north', axis: 'column', dx: 0, dz: 1, position: i => ({ x: gridCoordinate(i, size), z: boardLayout(size).northZ }) },
    { side: 'south', axis: 'column', dx: 0, dz: -1, position: i => ({ x: gridCoordinate(i, size), z: boardLayout(size).southZ }) },
    { side: 'west', axis: 'row', dx: 1, dz: 0, position: i => ({ x: -boardLayout(size).sideX, z: gridCoordinate(i, size) }) },
    { side: 'east', axis: 'row', dx: -1, dz: 0, position: i => ({ x: boardLayout(size).sideX, z: gridCoordinate(i, size) }) },
  ];
  function makeLane(spec, index, id = `${spec.side}-${index}`) {
    return {
      id, side: spec.side, axis: spec.axis, index, count: size,
      dx: spec.dx, dz: spec.dz, ...spec.position(index),
      color: pickColor(), queue: Array.from({ length: QUEUE_LENGTH }, pickColor),
    };
  }
  function selection(laneId) {
    const primary = lanes.find(lane => lane.id === laneId);
    if (!primary) return null;
    const matches = lanes.filter(lane => lane !== primary && lane.color === primary.color);
    const targetsByCell = new Map();
    for (const lane of matches) {
      if (lane.axis === primary.axis) continue;
      const row = primary.axis === 'row' ? primary.index : lane.index;
      const column = primary.axis === 'column' ? primary.index : lane.index;
      const level = board[row][column].length;
      if (level >= MAX_LAYERS) continue;
      const key = `${row}-${column}`;
      if (!targetsByCell.has(key)) targetsByCell.set(key, { row, column, level, sources: [primary] });
      targetsByCell.get(key).sources.push(lane);
    }
    let mode = 'cross';
    // The directly opposing source intersects the primary as well, even when
    // perpendicular crossings exist. All paths into one cell share one cube.
    const opposite = matches.find(lane => lane.axis === primary.axis && lane.index === primary.index && lane.side !== primary.side);
    const row = primary.axis === 'row' ? primary.index : (size - 1) / 2;
    const column = primary.axis === 'column' ? primary.index : (size - 1) / 2;
    const level = board[row][column].length;
    if (opposite && level < MAX_LAYERS) {
      mode = targetsByCell.size ? 'mixed' : 'opposed';
      const key = `${row}-${column}`;
      if (!targetsByCell.has(key)) targetsByCell.set(key, { row, column, level, sources: [primary] });
      const center = targetsByCell.get(key);
      center.sources.push(opposite);
      center.opposed = true;
    }
    const targets = [...targetsByCell.values()];
    const participants = [...new Set(targets.flatMap(target => target.sources))];
    return { primary, color: primary.color, mode, targets, participants, sources: participants.length ? participants : [primary] };
  }
  function reset() {
    score = 0;
    size = 3;
    for (const color of CUBE_COLORS) colorCharges[color] = 0;
    lanes.length = 0;
    for (const spec of sides) for (let index = 0; index < size; index++) lanes.push(makeLane(spec, index));
    const vertical = shuffledAxis();
    const horizontal = shuffledAxis();
    for (const lane of lanes) {
      lane.color = (lane.axis === 'column' ? vertical : horizontal).shift();
    }
    board.splice(0, board.length, ...Array.from({ length: size }, () => Array.from({ length: size }, () => [])));
  }
  function expandBoard() {
    if (size !== 3 || levelForScore(score) < 5) return false;
    const oldBoard = board.map(row => [...row]);
    size = 5;
    const expanded = Array.from({ length: size }, () => Array.from({ length: size }, () => []));
    for (let row = 0; row < 3; row++) for (let column = 0; column < 3; column++) expanded[row + 1][column + 1] = oldBoard[row][column];
    board.splice(0, board.length, ...expanded);
    const ordered = [];
    for (const spec of sides) {
      const existing = lanes.filter(lane => lane.side === spec.side);
      for (const lane of existing) { lane.index++; lane.count = size; Object.assign(lane, spec.position(lane.index)); }
      const first = makeLane(spec, 0, `${spec.side}-outer-0`);
      const last = makeLane(spec, 4, `${spec.side}-outer-4`);
      // New lanes can introduce the newly unlocked violet immediately; the
      // twelve existing sources and every already shown queue are preserved.
      if (spec.side === 'north' || spec.side === 'west') first.color = 'violet';
      ordered.push(first, ...existing, last);
    }
    lanes.splice(0, lanes.length, ...ordered);
    return true;
  }
  function introduceUnlockedColors(advancedLanes, previousLevel) {
    const previous = colorsForLevel(previousLevel);
    const unlocked = colorsForLevel(levelForScore(score)).filter(color => !previous.includes(color));
    for (const color of unlocked) for (const axis of ['row', 'column']) {
      const lane = advancedLanes.find(item => item.axis === axis);
      // Only this move's freshly appended, still unrevealed last entry changes.
      if (lane) lane.queue[QUEUE_LENGTH - 1] = color;
    }
  }
  function findMatchWave(causes = []) {
    const matched = new Map();
    const lines = [];
    function line(cells) {
      const colorAt = cell => board[cell.row][cell.column][cell.level];
      // A wild bridges one color at a time: blue / wild / green is not a match.
      // All-wild runs also clear, while intersecting color runs count cubes once.
      for (const color of [...CUBE_COLORS, WILD_COLOR]) {
        let start = 0;
        const accepts = cell => colorAt(cell) === color || colorAt(cell) === WILD_COLOR;
        while (start < cells.length) {
          if (!accepts(cells[start])) { start++; continue; }
          let end = start + 1;
          while (end < cells.length && accepts(cells[end])) end++;
          const run = cells.slice(start, end);
          if (run.length >= 3 && run.some(cell => colorAt(cell) === color)) {
            lines.push(run);
            for (const cell of run) matched.set(`${cell.row}-${cell.column}-${cell.level}`, { ...cell, color: colorAt(cell) });
          }
          start = end;
        }
      }
    }
    for (let level = 0; level < MAX_LAYERS; level++) {
      for (let row = 0; row < size; row++) line(Array.from({ length: size }, (_, column) => ({ row, column, level })));
      for (let column = 0; column < size; column++) line(Array.from({ length: size }, (_, row) => ({ row, column, level })));
    }
    for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
      line([0, 1, 2].map(level => ({ row, column, level })));
    }
    const rewards = new Map();
    if (size === 5) for (const run of lines) {
      if (run.length <= 3) continue;
      // Each long line rewards its newly placed (or newly fallen) normal cube.
      // A shared trigger creates one wild, never one per overlapping axis.
      const trigger = causes.find(cause => run.some(cell => cell.row === cause.row && cell.column === cause.column && cell.level === cause.level) &&
        board[cause.row][cause.column][cause.level] !== WILD_COLOR);
      if (trigger) rewards.set(`${trigger.row}-${trigger.column}-${trigger.level}`, { row: trigger.row, column: trigger.column, level: trigger.level });
    }
    return { matches: [...matched.values()], rewards: [...rewards.values()] };
  }
  function findMatches() { return findMatchWave().matches; }
  function resolveMatchWave({ matches, rewards = [], chargeColors = true }) {
    const keys = new Set(matches.map(cell => `${cell.row}-${cell.column}-${cell.level}`));
    const rewardKeys = new Set(rewards.map(cell => `${cell.row}-${cell.column}-${cell.level}`));
    const created = [];
    const drops = [];
    let removed = 0;
    for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
      const cell = board[row][column];
      const survivors = [];
      cell.forEach((color, level) => {
        const key = `${row}-${column}-${level}`;
        if (keys.has(key)) {
          removed++;
          if (chargeColors && CUBE_COLORS.includes(color)) colorCharges[color] = Math.min(COLOR_CHARGE_GOAL, colorCharges[color] + 1);
          if (rewardKeys.has(key)) {
            created.push({ row, column, level: survivors.length });
            survivors.push(WILD_COLOR);
          }
        } else {
          if (level !== survivors.length) drops.push({ row, column, level: survivors.length, fromLevel: level });
          survivors.push(color);
        }
      });
      cell.splice(0, cell.length, ...survivors);
    }
    // Every original matched cube disappears and earns one point. A newly born
    // wild is a separate reward and earns no placement points.
    score += removed;
    return { removed, rewards: created, drops };
  }
  function advance(lane) {
    lane.color = lane.queue.shift();
    lane.queue.push(pickColor());
    return lane.color;
  }
  function nextResolutionWave(causes = []) {
    const color = CUBE_COLORS.find(item => colorCharges[item] >= COLOR_CHARGE_GOAL);
    if (!color) return { kind: 'match', ...findMatchWave(causes), sourceIds: [] };
    const matches = [];
    for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
      board[row][column].forEach((item, level) => { if (item === color) matches.push({ row, column, level, color }); });
    }
    // Freeze the currently active sources. Queued colors are never part of a wipe.
    return { kind: 'color-burst', color, matches, rewards: [], sourceIds: lanes.filter(lane => lane.color === color).map(lane => lane.id) };
  }
  function resolveWave(wave) {
    if (wave.kind !== 'color-burst') return { ...resolveMatchWave(wave), refilledSourceIds: [] };
    colorCharges[wave.color] = 0;
    // The wipe earns global points but never recharges its own freshly reset meter.
    const result = resolveMatchWave({ matches: wave.matches, chargeColors: false });
    const sources = wave.sourceIds.map(id => lanes.find(lane => lane.id === id)).filter(lane => lane?.color === wave.color);
    score += sources.length;
    for (const lane of sources) advance(lane);
    return { ...result, removed: result.removed + sources.length, refilledSourceIds: sources.map(lane => lane.id) };
  }
  function clearMatches(matches) { return resolveMatchWave({ matches }).removed; }
  function snapshot() {
    return {
      size, score, colorCharges: { ...colorCharges },
      board: board.map(row => row.map(cell => [...cell])),
      lanes: lanes.map(({ side, index, color, queue }) => ({ side, index, color, queue: [...queue] })),
    };
  }
  function restore(saved) {
    if (!saved || ![3, 5].includes(saved.size) || !Number.isSafeInteger(saved.score) || saved.score < 0) return false;
    if (saved.size === 5 && levelForScore(saved.score) < 5) return false;
    const restoredCharges = saved.colorCharges ?? Object.fromEntries(CUBE_COLORS.map(color => [color, 0]));
    if (typeof restoredCharges !== 'object' || CUBE_COLORS.some(color => !Number.isInteger(restoredCharges[color]) || restoredCharges[color] < 0 || restoredCharges[color] > COLOR_CHARGE_GOAL)) return false;
    // Keep colors already visible in saves made under the earlier level rules.
    const validColor = color => CUBE_COLORS.includes(color);
    if (!Array.isArray(saved.board) || saved.board.length !== saved.size || saved.board.some(row =>
      !Array.isArray(row) || row.length !== saved.size || row.some(cell =>
        !Array.isArray(cell) || cell.length > MAX_LAYERS || !cell.every(color => validColor(color) || color === WILD_COLOR)))) return false;
    if (!Array.isArray(saved.lanes) || saved.lanes.length !== saved.size * 4) return false;
    const byPosition = new Map();
    for (const lane of saved.lanes) {
      if (!lane || !sides.some(spec => spec.side === lane.side) || !Number.isInteger(lane.index) || lane.index < 0 || lane.index >= saved.size ||
        !validColor(lane.color) || !Array.isArray(lane.queue) || lane.queue.length !== QUEUE_LENGTH || !lane.queue.every(validColor)) return false;
      const key = `${lane.side}-${lane.index}`;
      if (byPosition.has(key)) return false;
      byPosition.set(key, lane);
    }
    // Validate the entire save before touching the live model. Coordinates and
    // stable source ids are rebuilt from the board size rather than trusted JSON.
    size = saved.size;
    score = saved.score;
    for (const color of CUBE_COLORS) colorCharges[color] = restoredCharges[color];
    board.splice(0, board.length, ...saved.board.map(row => row.map(cell => [...cell])));
    const restoredLanes = [];
    for (const spec of sides) for (let index = 0; index < size; index++) {
      const lane = byPosition.get(`${spec.side}-${index}`);
      const id = size === 3 ? `${spec.side}-${index}` : index === 0 || index === 4 ? `${spec.side}-outer-${index}` : `${spec.side}-${index - 1}`;
      restoredLanes.push({ id, side: spec.side, axis: spec.axis, index, count: size, dx: spec.dx, dz: spec.dz, ...spec.position(index), color: lane.color, queue: [...lane.queue] });
    }
    lanes.splice(0, lanes.length, ...restoredLanes);
    return true;
  }
  reset();
  return {
    lanes, board, selection, reset, findMatches, findMatchWave, resolveMatchWave, nextResolutionWave, resolveWave, clearMatches, expandBoard, introduceUnlockedColors, snapshot, restore, advance,
    get size() { return size; },
    get level() { return levelForScore(score); },
    get nextGoal() { return nextLevelScore(levelForScore(score)); },
    get availableColors() { return colorsForLevel(levelForScore(score)); },
    get needsExpansion() { return size === 3 && levelForScore(score) >= 5; },
    hasMoves() { return lanes.some(lane => selection(lane.id).targets.length > 0); },
    get score() { return score; },
    get colorCharges() { return { ...colorCharges }; },
    place(action) {
      for (const target of action.targets) {
        const cell = board[target.row][target.column];
        if (cell.length >= MAX_LAYERS) continue;
        cell.push(action.color);
      }
    },
  };
}

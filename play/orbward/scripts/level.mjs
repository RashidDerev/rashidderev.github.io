export const PROJECT_FORMAT = "ascent-level";
export const PROJECT_VERSION = 1;
export const DRAFT_KEY = "jump-up-editor-draft";
export const PREVIEW_KEY = "jump-up-editor-preview";
export const APPLIED_KEY = "jump-up-editor-applied";
export const RANDOM_KEY = "jump-up-random-level";
export const PHONE_PREVIEW_KEY = "jump-up-phone-preview-level";
export const MODE_KEY = "jump-up-layout-mode";
const TAU = Math.PI * 2;
const finite = (value, min, max, label) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${label} must be between ${min} and ${max}.`);
  return n;
};

export function normalizeProject(input) {
  if (!input || input.format !== PROJECT_FORMAT || input.version !== PROJECT_VERSION) throw new Error("This is not an Ascent level project (version 1).");
  if (!Array.isArray(input.blocks) || input.blocks.length < 1 || input.blocks.length > 1000) throw new Error("A project needs 1–1000 blocks.");
  const wall = finite(input.wall ?? 6.1, 3, 20, "Half-width");
  const physics = {
    gravity: finite(input.physics?.gravity ?? 9, 3, 25, "Gravity"),
    speed: finite(input.physics?.speed ?? 15, 4, 30, "Jump speed"),
    radius: finite(input.physics?.radius ?? .41, .15, 1.2, "Ball radius"),
    restitution: finite(input.physics?.restitution ?? .96, .1, 1.2, "Bounce"),
    azimuth: finite(input.physics?.azimuth ?? 0, -30, 30, "Camera angle")
  };
  const ids = new Set();
  const blocks = input.blocks.map((item, index) => {
    const id = String(item.id ?? `block-${index}`).slice(0, 80);
    if (!id || ids.has(id)) throw new Error("Each block needs a unique ID.");
    ids.add(id);
    const width = finite(item.width, .35, wall * 2 - .1, `Block ${index + 1} width`);
    const limit = wall - width / 2;
    const block = {
      id, material: item.material === "marble" ? "marble" : "wood",
      x: finite(item.x, -limit, limit, `Block ${index + 1} X`),
      y: finite(item.y, .5, 2000, `Block ${index + 1} height`),
      width, height: finite(item.height, .12, 8, `Block ${index + 1} thickness`)
    };
    if (item.motion?.enabled) block.motion = {
      enabled: true,
      toX: finite(item.motion.toX, -limit, limit, `Block ${index + 1} target X`),
      toY: finite(item.motion.toY, .5, 2000, `Block ${index + 1} target height`),
      period: finite(item.motion.period ?? 5, .8, 120, "Movement round trip"),
      phase: finite(item.motion.phase ?? 0, -TAU * 100, TAU * 100, "Movement phase")
    };
    if (block.motion && Math.hypot(block.motion.toX - block.x, block.motion.toY - block.y) * Math.PI / block.motion.period > 60) {
      throw new Error("Increase the round trip time for this long movement path.");
    }
    return block;
  });
  const finishId = String(input.finishId ?? "");
  const finish = blocks.find((block) => block.id === finishId);
  if (!finish || finish.material !== "wood") throw new Error("Choose a wooden block as the finish platform.");
  if (finish.motion) throw new Error("The finish platform must be stationary.");
  return {
    format: PROJECT_FORMAT, version: PROJECT_VERSION,
    name: String(input.name ?? "Temple Ascent").trim().slice(0, 100) || "Temple Ascent",
    wall, physics,
    scene: {
      groundFraction: finite(input.scene?.groundFraction ?? .95, .7, .98, "Start position"),
      frescoOpacity: finite(input.scene?.frescoOpacity ?? .2, 0, .5, "Fresco opacity")
    },
    finishId, blocks
  };
}

export function createDefaultProject() {
  const WALL = 6.1;
  let seed = 0x37d4a91b;
  const random = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  const round = (value) => Math.round(value * 100) / 100;
  const platforms = [{ x: 3.35, y: 4.2, width: 2.1, height: .56 }];
  let y = 10.7;
  while (y < 294) {
    const width = round(1.65 + random() * .65);
    const limit = WALL - width / 2 - 1.15;
    const previous = platforms.at(-1).x;
    const requiredShift = Math.min(3.2 + random() * 1.1, limit + Math.abs(previous) - .25);
    let x = 0;
    for (let attempt = 0; attempt < 80; attempt++) {
      x = round((random() * 2 - 1) * limit);
      const earlier = platforms.at(-2)?.x;
      if (Math.abs(x - previous) >= requiredShift && (earlier === undefined || Math.abs(x - earlier) > .8)) break;
    }
    if (Math.abs(x - previous) < requiredShift) x = round(previous >= 0 ? -limit : limit);
    platforms.push({ x, y: round(y), width, height: round(.32 + random() * .78) });
    y += 6.2 + random() * 1.15;
  }
  if (300 - platforms.at(-1).y > 8.2) {
    const last = platforms.at(-1);
    platforms.push({ x: last.x >= 0 ? -3.4 : 3.4, y: round((last.y + 300) / 2), width: 1.9, height: .65 });
  }
  platforms.push({ x: -.15, y: 300, width: 2.6, height: .85, kind: "finish" });
  const marble = [];
  for (let index = 3; index < platforms.length - 2; index += 4) {
    const base = platforms[index], next = platforms[index + 1];
    const moving = index % 12 === 7;
    const upright = !moving && index % 8 === 3;
    const width = upright ? .42 : round(.95 + random() * .5);
    const amplitude = moving ? round(1.05 + random() * .6) : 0;
    const limit = WALL - width / 2 - amplitude - 1.2;
    const x = round(Math.max(-limit, Math.min(limit, (base.x + next.x) / 2 + (random() * 2 - 1) * 1.25)));
    const box = { x, y: round(base.y + (next.y - base.y) * .55), width,
      height: upright ? round(1.65 + random() * .65) : round(.28 + random() * .45) };
    if (moving) Object.assign(box, { amplitude, period: round(4.2 + random() * 1.6), phase: random() * TAU });
    marble.push(box);
  }
  const blocks = [...platforms.map((p, index) => ({ ...p, id: `wood-${index}`, material: "wood" })),
    ...marble.map((p, index) => ({ ...p, id: `marble-${index}`, material: "marble" }))].map((block) => {
      if (block.amplitude) return { ...block, x: block.x - block.amplitude,
        motion: { enabled: true, toX: block.x + block.amplitude, toY: block.y, period: block.period, phase: block.phase + Math.PI / 2 } };
      return block;
    });
  return normalizeProject({ format: PROJECT_FORMAT, version: 1, name: "Temple Ascent", wall: WALL,
    physics: { gravity: 9, speed: 15, radius: .41, restitution: .96, azimuth: 0 },
    scene: { groundFraction: .95, frescoOpacity: .2 }, finishId: `wood-${platforms.length - 1}`, blocks });
}

export function projectFingerprint(project) {
  const data = JSON.stringify({ wall: project.wall, physics: project.physics, finishId: project.finishId, blocks: project.blocks });
  let hash = 2166136261;
  for (let i = 0; i < data.length; i++) hash = Math.imul(hash ^ data.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

export function routeIdFor(project) {
  const hash = projectFingerprint(project);
  return hash === projectFingerprint(createDefaultProject()) ? "greek-300-v2" : `custom-${hash}`;
}

export function toGameBoxes(project) {
  return project.blocks.map((block) => ({ ...block,
    kind: block.id === project.finishId ? "finish" : block.material === "marble" ? "marble" : undefined }));
}

function motionFactor(box, time) {
  return TAU * time / box.motion.period + box.motion.phase;
}
export function boxX(box, time = 0) {
  if (!box?.motion) return box?.x ?? 0;
  return box.x + (box.motion.toX - box.x) * (.5 - .5 * Math.cos(motionFactor(box, time)));
}
export function boxY(box, time = 0) {
  if (!box?.motion) return box?.y ?? 0;
  return box.y + (box.motion.toY - box.y) * (.5 - .5 * Math.cos(motionFactor(box, time)));
}
export function boxVx(box, time = 0) {
  if (!box?.motion) return 0;
  return (box.motion.toX - box.x) * Math.PI / box.motion.period * Math.sin(motionFactor(box, time));
}
export function boxVy(box, time = 0) {
  if (!box?.motion) return 0;
  return (box.motion.toY - box.y) * Math.PI / box.motion.period * Math.sin(motionFactor(box, time));
}

async function loadAppliedProject() {
  try {
    const response = await fetch("./level.custom.json", { cache: "no-store" });
    if (response.ok) {
      const project = normalizeProject(await response.json());
      return project;
    }
  } catch { /* A local editor server may provide the project through its API. */ }
  try {
    const response = await fetch("./api/level", { cache: "no-store" });
    if (response.ok) {
      const data = await response.json();
      const project = normalizeProject(data.project);
      return project;
    }
  } catch { /* Fall back to the built-in course. */ }
  try {
    const saved = localStorage.getItem(APPLIED_KEY);
    if (saved) {
      const project = normalizeProject(JSON.parse(saved));
      return project;
    }
  } catch { /* Storage is optional. */ }
  return createDefaultProject();
}

export async function loadGameProject(preview = false, random = false, phonePreview = false) {
  if (phonePreview) {
    const baseProject = await loadAppliedProject();
    try {
      const saved = JSON.parse(sessionStorage.getItem(PHONE_PREVIEW_KEY));
      if (saved?.baseId === projectFingerprint(baseProject)) {
        const project = normalizeProject(saved.project);
        return { project, baseProject, routeId: `phone-${projectFingerprint(project)}`, isRandom: true };
      }
    } catch { /* The phone demo starts from the applied course. */ }
    return { project: baseProject, baseProject, routeId: `phone-${projectFingerprint(baseProject)}`, isRandom: false };
  }
  if (preview) {
    try {
      const project = normalizeProject(JSON.parse(localStorage.getItem(PREVIEW_KEY)));
      return { project, baseProject: project, routeId: `preview-${projectFingerprint(project)}` };
    } catch { /* An empty preview uses the applied level. */ }
  }
  const baseProject = await loadAppliedProject();
  let mode = "default";
  if (!preview) {
    try {
      mode = localStorage.getItem(MODE_KEY) ?? (random ? "random" : "default");
    } catch { mode = random ? "random" : "default"; }
  }
  if (!preview && mode === "random") {
    try {
      const saved = JSON.parse(localStorage.getItem(RANDOM_KEY));
      if (saved?.baseId === projectFingerprint(baseProject)) {
        const project = normalizeProject(saved.project);
        project.scene = { ...baseProject.scene };
        try { localStorage.setItem(MODE_KEY, "random"); } catch { /* The cached route is still readable. */ }
        return { project, baseProject, routeId: routeIdFor(project), isRandom: true };
      }
    } catch { /* A missing or obsolete random route leaves the applied project intact. */ }
  }
  if (!preview) { try { localStorage.setItem(MODE_KEY, "default"); } catch { /* Saving is optional. */ } }
  return { project: baseProject, baseProject, routeId: routeIdFor(baseProject), isRandom: false };
}

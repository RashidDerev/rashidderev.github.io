import * as THREE from './vendor/three.module.js';
import { BOARD_BOTTOM, STACK_STEP, QUEUE_LENGTH, MAX_LAYERS, queuePosition, gridCoordinate, boardLayout } from './game-state.js';
import { createMatchEffects } from './match-effects.js';
import { createNumberAnimator } from './number-animation.js';

const ease = t => t * t * (3 - 2 * t);
const clamp01 = t => THREE.MathUtils.clamp(t, 0, 1);
const MERGE_AT = .54;
const REFILL_AT = .74;
const REFILL_DURATION = .52;

export function createGameplay({ scene, world, camera, model, sources, boardTiles, cubeGeometry, queueGeometry, palette, softGlow, createBoardCube, removeBoardCube, setSourceColor, setStackAppearance, atmosphere, audio, pixelRatio, onScoreChange, onCheckpoint }) {
  const boardSize = model.size;
  const coordinate = index => gridCoordinate(index, boardSize);
  const layout = boardLayout(boardSize);
  const sourceMap = new Map(sources.map(cube => [cube.lane.id, cube]));
  const root = new THREE.Group();
  root.name = 'gameplay-light-and-preview';
  world.add(root);
  const matchEffects = createMatchEffects({ world, palette, pixelRatio });
  const timeUniform = { value: 0 };
  const lightColors = Object.fromEntries(Object.entries(palette).map(([name, colors]) => [name, new THREE.Color(colors.glow)]));
  const edgeColors = Object.fromEntries(Object.entries(palette).map(([name, colors]) => [name, new THREE.Color(colors.edge)]));
  const queues = new Map();
  const queueItems = [];
  const queueFade = new Float32Array(model.lanes.length * QUEUE_LENGTH);
  queueGeometry.setAttribute('instanceQueueFade', new THREE.InstancedBufferAttribute(queueFade, 1));
  const queueMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .43, metalness: .12, envMapIntensity: .35, transparent: true, depthWrite: true });
  queueMaterial.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float instanceQueueFade;varying float vQueueFade;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvQueueFade=instanceQueueFade;');
    shader.fragmentShader = 'varying float vQueueFade;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a*=vQueueFade;');
  };
  queueMaterial.customProgramCacheKey = () => 'instanced-preview-queues-v31';
  const queueBatch = new THREE.InstancedMesh(queueGeometry, queueMaterial, queueFade.length);
  queueBatch.name = 'all-upcoming-cubes';
  queueBatch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  queueBatch.frustumCulled = false;
  world.add(queueBatch);
  let queuesDirty = true;
  function syncQueueInstances() {
    if (!queuesDirty) return;
    for (const item of queueItems) {
      item.scale.setScalar(item.visible ? 1 : 0);
      item.updateMatrix();
      queueBatch.setMatrixAt(item.userData.slot, item.matrix);
    }
    queueBatch.instanceMatrix.needsUpdate = true;
    if (queueBatch.instanceColor) queueBatch.instanceColor.needsUpdate = true;
    queuesDirty = false;
  }
  function refreshQueue(lane) {
    const meshes = queues.get(lane.id);
    meshes.forEach((mesh, index) => {
      const p = queuePosition(lane, index);
      mesh.position.set(p.x, p.y, p.z);
      const fade = Math.pow(1 - index / (QUEUE_LENGTH + .2), 1.55);
      queueBatch.setColorAt(mesh.userData.slot, new THREE.Color(palette[lane.queue[index]].body).multiplyScalar(.40 + .20 * fade));
      mesh.visible = true;
    });
    queuesDirty = true;
  }
  for (const lane of model.lanes) {
    const meshes = Array.from({ length: QUEUE_LENGTH }, (_, index) => {
      const mesh = new THREE.Object3D();
      mesh.userData.slot = queueItems.length;
      queueFade[queueItems.length] = Math.pow(1 - index / (QUEUE_LENGTH + .2), 1.55) * .92;
      queueItems.push(mesh);
      return mesh;
    });
    queues.set(lane.id, meshes);
    refreshQueue(lane);
  }
  syncQueueInstances();

  function lightMaterial(strength, color, volume) {
    return new THREE.ShaderMaterial({
      uniforms: { uStrength: strength, uColor: color, uTime: timeUniform, uVolume: { value: volume } },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `
        uniform float uStrength,uTime,uVolume;uniform vec3 uColor;varying vec2 vUv;
        void main(){
          float across=abs(vUv.y-.5)*2.;
          float soft=exp(-pow(across*2.20,2.));
          float core=exp(-pow(across*6.0,2.));
          float endFade=1.-smoothstep(.80,1.02,vUv.x);
          float startFade=smoothstep(0.,.045,vUv.x);
          float flow=.97+.03*sin(vUv.x*14.-uTime*.9);
          float distanceFade=1.-.84*pow(clamp(vUv.x,0.,1.),1.15);
          float alpha=(soft*.080+core*.016)*distanceFade*endFade*startFade*flow*uStrength*uVolume;
          gl_FragColor=vec4(uColor*1.3,alpha);
        }
      `,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      side: THREE.DoubleSide, toneMapped: false,
    });
  }
  const beams = model.lanes.map(lane => {
    const start = new THREE.Vector3(lane.x, .49, lane.z);
    const end = new THREE.Vector3(lane.dx ? lane.dx * layout.beamLimit : lane.x, .49, lane.dz ? lane.dz * layout.beamLimit : lane.z);
    const group = new THREE.Group();
    group.position.copy(start).add(end).multiplyScalar(.5);
    group.rotation.y = Math.atan2(-lane.dz, lane.dx);
    const length = start.distanceTo(end);
    const strength = { value: 0 };
    const color = { value: new THREE.Color(palette[lane.color].glow) };
    const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), lightMaterial(strength, color, .45));
    ribbon.rotation.x = -Math.PI / 2;
    ribbon.scale.set(length, 1.64, 1);
    group.add(ribbon);
    // Spread the same peak light across a thicker cross section, so the beam
    // reads as a soft volume from every orbit angle without a brighter stripe.
    const volumeMaterial = lightMaterial(strength, color, .20);
    const volumeGeometry = new THREE.PlaneGeometry(1, 1);
    for (const tilt of [0, Math.PI / 3, -Math.PI / 3]) {
      const volume = new THREE.Mesh(volumeGeometry, volumeMaterial);
      volume.scale.set(length, 1.24, 1);
      volume.rotation.x = tilt;
      volume.position.y = .38;
      group.add(volume);
    }
    root.add(group);
    // Actual light falls across the surfaces; the tiles never turn emissive.
    const spot = new THREE.SpotLight(palette[lane.color].glow, 0, 10, .19, .85, 1.25);
    spot.position.set(lane.x, .92, lane.z);
    spot.target.position.set(lane.dx ? 0 : lane.x, .28, lane.dz ? 0 : lane.z);
    spot.castShadow = false;
    // A fixed light pool below illuminates active lanes. Zero-intensity lights
    // would still expand the lighting shader for every surface in the scene.
    return { lane, group, start, end, baseLength: length, strength, color: color.value, spot };
  });
  const lightPool = Array.from({ length: Math.min(6, model.lanes.length) }, () => {
    const light = new THREE.SpotLight('#ffffff', 0, 10, .19, .85, 1.25);
    root.add(light, light.target);
    return light;
  });

  function markerTexture(cross) {
    const image = document.createElement('canvas');
    image.width = image.height = 256;
    const context = image.getContext('2d');
    context.fillStyle = '#ffffff';
    if (cross) {
      context.strokeStyle = '#ffffff';
      context.lineWidth = 24;
      context.lineCap = 'round';
      context.beginPath();
      context.moveTo(52, 52); context.lineTo(204, 204);
      context.moveTo(204, 52); context.lineTo(52, 204);
      context.stroke();
    } else {
      // A rotation-symmetric II stays legible when the camera goes around it.
      context.fillRect(77, 48, 27, 160);
      context.fillRect(152, 48, 27, 160);
    }
    const texture = new THREE.CanvasTexture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  const secondLayerTexture = markerTexture(false);
  const cappedTexture = markerTexture(true);
  const markerGeometry = new THREE.PlaneGeometry(.58, .58);
  const markers = Array.from({ length: boardSize * boardSize }, () => {
    const marker = new THREE.Mesh(markerGeometry, new THREE.MeshBasicMaterial({
      map: secondLayerTexture, transparent: true, opacity: .78, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    marker.rotation.x = -Math.PI / 2;
    marker.position.y = .462;
    marker.visible = false;
    return marker;
  });
  const placedCubes = [];
  const boardCubes = Array.from({ length: boardSize }, () => Array.from({ length: boardSize }, () => []));
  function markTop(target, cube) {
    const marker = markers[target.row * boardSize + target.column];
    const height = model.board[target.row][target.column].length;
    const map = height >= MAX_LAYERS ? cappedTexture : secondLayerTexture;
    if (marker.material.map !== map) { marker.material.map = map; marker.material.needsUpdate = true; }
    marker.material.color.set(palette[cube.color].top).multiplyScalar(.62);
    cube.group.add(marker);
    marker.visible = height >= 2;
  }
  function syncBoardAppearance() {
    for (const marker of markers) { marker.removeFromParent(); marker.visible = false; }
    for (let row = 0; row < boardSize; row++) for (let column = 0; column < boardSize; column++) {
      const cell = boardCubes[row][column];
      cell.forEach((cube, level) => {
        setStackAppearance(cube, level, cell.length);
        cube.surfacePool.position.y = BOARD_BOTTOM + level * STACK_STEP + .002;
        cube.body.castShadow = true;
      });
      if (cell.length) markTop({ row, column }, cell[cell.length - 1]);
    }
  }

  const ghostEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.015, .89, 1.015));
  const ghosts = [];
  const flashes = [];
  for (let row = 0; row < boardSize; row++) for (let column = 0; column < boardSize; column++) {
    const uniforms = {
      uColor: { value: new THREE.Color(palette.gold.edge) },
      uStrength: { value: 0 }, uTime: timeUniform,
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `varying vec3 vWorld,vNormalWorld,vLocal;void main(){vLocal=position;vec4 p=modelMatrix*vec4(position,1.);vWorld=p.xyz;vNormalWorld=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*p;}`,
      fragmentShader: `
        uniform vec3 uColor;uniform float uStrength,uTime;
        varying vec3 vWorld,vNormalWorld,vLocal;
        void main(){
          vec3 normalWorld=normalize(vNormalWorld);
          float facing=clamp(1.-abs(dot(normalWorld,normalize(cameraPosition-vWorld))),0.,1.);
          float rim=facing*facing;
          float bottomFace=smoothstep(.55,.95,-normalWorld.y);
          float footBand=1.-smoothstep(-.455,-.27,vLocal.y);
          float scan=.5+.5*sin(vLocal.y*48.-uTime*1.4);
          vec3 color=uColor*(.9+rim*.35)*mix(1.,.86,footBand);
          color=mix(color,uColor*.42,bottomFace);
          // The base has constant opacity; only the upper hologram scans.
          float alpha=mix(.085+rim*.20+scan*.018,.28,bottomFace)*uStrength;
          gl_FragColor=vec4(color,alpha);
        }
      `,
      transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
    });
    const group = new THREE.Group();
    group.add(new THREE.Mesh(cubeGeometry, material));
    const edgeMaterial = new THREE.LineBasicMaterial({ color: palette.gold.glow, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    group.add(new THREE.LineSegments(ghostEdges, edgeMaterial));
    group.visible = false;
    root.add(group);
    ghosts.push({ row, column, group, uniforms, edgeMaterial, strength: 0 });
    const flashMaterial = new THREE.MeshBasicMaterial({ map: softGlow, color: '#ffe8b0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const flash = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), flashMaterial);
    flash.rotation.x = -Math.PI / 2;
    flash.position.set(coordinate(column), BOARD_BOTTOM + .01, coordinate(row));
    root.add(flash);
    flashes.push({ row, column, mesh: flash });
  }
  const flashLight = new THREE.PointLight('#ffdc75', 0, 5, 2);
  flashLight.position.set(0, 1.9, 0);
  scene.add(flashLight);
  function flightPosition(flight, progress, output) {
    output.lerpVectors(flight.from, flight.to, ease(progress));
    output.y += Math.sin(progress * Math.PI) * .08;
    return output;
  }
  let selectedLaneId = null;
  let action = null;
  let resolution = null;
  let highlighted = null;
  let ended = false;
  let shadowsDirty = true;
  const gameOverDialog = document.querySelector('#game-over-dialog');
  const finalScore = document.querySelector('#final-score');
  const animateFinalScore = createNumberAnimator(value => { finalScore.textContent = value.toLocaleString('en-US'); }, matchMedia('(prefers-reduced-motion: reduce)').matches);
  const preventGameOverClose = event => event.preventDefault();
  gameOverDialog.addEventListener('cancel', preventGameOverClose);

  function checkpoint() {
    onCheckpoint(action ? {
      primaryId: action.primary.id, color: action.color, startLevel: action.startLevel,
      targets: action.targets.map(({ row, column, level }) => ({ row, column, level })),
      causes: action.causes,
      advancedSourceIds: [...action.advancedSourceIds],
      sourceIds: action.sources.map(lane => lane.id), placed: action.placed, refilled: action.refilling,
    } : null);
  }
  function checkGameOver() {
    if (!model.needsExpansion && !model.hasMoves()) {
      ended = true;
      if (!gameOverDialog.open) {
        const shownScore = Number(document.querySelector('.score').textContent.replace(/,/g, ''));
        animateFinalScore(Number.isFinite(shownScore) ? shownScore : model.score, { immediate: true });
        animateFinalScore(model.score);
        finalScore.setAttribute('aria-label', model.score.toLocaleString('en-US'));
        gameOverDialog.showModal();
      }
    }
  }

  function setSelection(laneId) {
    if (action || ended) return;
    if (laneId === selectedLaneId) return;
    selectedLaneId = laneId;
    highlighted = laneId ? model.selection(laneId) : null;
  }
  function commit(laneId) {
    if (action || ended) return false;
    const lane = model.lanes.find(item => item.id === laneId);
    if (!lane) return false;
    const selection = model.selection(lane.id);
    if (!selection.targets.length) return false;
    selectedLaneId = lane.id;
    highlighted = selection;
    const flights = [];
    for (const target of selection.targets) {
      const to = new THREE.Vector3(coordinate(target.column), BOARD_BOTTOM + .455 + target.level * STACK_STEP, coordinate(target.row));
      for (const sourceLane of target.sources) {
        const source = sourceMap.get(sourceLane.id);
        // Lightweight light pulses replace the flock of full-sized solid cubes.
        const sprites = Array.from({ length: 5 }, (_, index) => {
          const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: softGlow, color: palette[selection.color][index === 0 ? 'edge' : 'glow'], transparent: true,
            opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
          }));
          root.add(sprite);
          return sprite;
        });
        const [head, smear, ...trails] = sprites;
        flights.push({ head, smear, trails, from: source.group.position.clone(), to: to.clone(), behind: new THREE.Vector3(), projectedHead: new THREE.Vector3(), projectedTail: new THREE.Vector3(), delay: .035 + flights.length % 3 * .012 });
      }
    }
    action = { ...selection, startLevel: model.level, sources: selection.participants, elapsed: 0, flights, placed: false, refilling: false, refillSettled: false, arrivals: [],
      advancedSourceIds: new Set(selection.participants.map(lane => lane.id)),
      causes: selection.targets.map(({ row, column, level }) => ({ row, column, level })) };
    checkpoint();
    audio.launch(selection.primary);
    return true;
  }
  function placeAction() {
    model.place(action);
    for (const target of action.targets) {
      const cube = createBoardCube(coordinate(target.column), coordinate(target.row), action.color, BOARD_BOTTOM + target.level * STACK_STEP);
      cube.group.scale.setScalar(.94);
      placedCubes.push(cube);
      boardCubes[target.row][target.column].push(cube);
      action.arrivals.push(cube);
    }
    syncBoardAppearance();
    resolution = { phase: 'waiting', age: 0, chain: 0 };
    flashLight.color.set(palette[action.color].glow);
    const center = action.targets.reduce((v, target) => v.add(new THREE.Vector3(coordinate(target.column), 0, coordinate(target.row))), new THREE.Vector3()).multiplyScalar(1 / action.targets.length);
    flashLight.position.set(center.x, 1.8, center.z);
    action.placed = true;
    checkpoint();
    audio.merge(action.primary, action.targets.length);
  }
  function startClearWave() {
    const wave = model.nextResolutionWave(action.causes);
    const matches = wave.matches;
    if (!matches.length && wave.kind !== 'color-burst') {
      resolution.phase = 'done';
      syncBoardAppearance();
      return;
    }
    resolution.phase = 'clearing';
    resolution.age = 0;
    resolution.chain++;
    resolution.matches = matches;
    resolution.rewards = wave.rewards;
    resolution.wave = wave;
    resolution.sourceLanes = wave.sourceIds.map(id => model.lanes.find(lane => lane.id === id));
    resolution.cubes = [...matches.map(cell => boardCubes[cell.row][cell.column][cell.level]), ...resolution.sourceLanes.map(lane => sourceMap.get(lane.id))];
    for (const match of matches) {
      const marker = markers[match.row * boardSize + match.column];
      marker.removeFromParent(); marker.visible = false;
    }
    for (const cube of resolution.cubes) {
      cube.surfacePool.visible = false;
      cube.body.castShadow = false;
    }
    if (resolution.cubes.length) {
      matchEffects.burst(resolution.cubes);
      audio.match(resolution.cubes.map(cube => ({ color: cube.color })), resolution.chain);
    }
    shadowsDirty = true;
  }
  function clearMatchedCubes() {
    const keys = new Set(resolution.matches.map(cell => `${cell.row}-${cell.column}-${cell.level}`));
    const result = model.resolveWave(resolution.wave);
    for (const id of result.refilledSourceIds) action.advancedSourceIds.add(id);
    action.causes = result.drops.map(({ row, column, level }) => ({ row, column, level }));
    const drops = [];
    const births = [];
    for (let row = 0; row < boardSize; row++) for (let column = 0; column < boardSize; column++) {
      const cell = boardCubes[row][column];
      const survivors = [];
      cell.forEach((cube, level) => {
        if (keys.has(`${row}-${column}-${level}`)) {
          removeBoardCube(cube);
          const index = placedCubes.indexOf(cube);
          if (index >= 0) placedCubes.splice(index, 1);
        } else survivors.push(cube);
      });
      cell.splice(0, cell.length, ...survivors);
      for (const reward of result.rewards.filter(item => item.row === row && item.column === column)) {
        const cube = createBoardCube(coordinate(column), coordinate(row), 'wild', BOARD_BOTTOM + reward.level * STACK_STEP);
        cube.group.scale.setScalar(.78);
        placedCubes.push(cube);
        births.push(cube);
        action.arrivals.push(cube);
        cell.splice(reward.level, 0, cube);
      }
      cell.forEach((cube, level) => {
        const to = BOARD_BOTTOM + .455 + level * STACK_STEP;
        if (Math.abs(cube.group.position.y - to) > .001) {
          drops.push({ cube, from: cube.group.position.y, to });
          cube.surfacePool.visible = false;
        }
      });
    }
    resolution.phase = 'falling';
    resolution.age = 0;
    resolution.drops = drops;
    resolution.births = births;
    resolution.refillLanes = result.refilledSourceIds.map(id => model.lanes.find(lane => lane.id === id));
    prepareSourceRefill(resolution.refillLanes);
    resolution.fallDuration = resolution.refillLanes.length ? REFILL_DURATION : drops.length || births.length ? .48 : .12;
    shadowsDirty = true;
    onScoreChange();
    checkpoint();
  }
  function updateResolution(delta) {
    if (!resolution || resolution.phase === 'done') return;
    resolution.age += delta;
    if (resolution.phase === 'waiting') {
      if (resolution.age >= .23) startClearWave();
    } else if (resolution.phase === 'clearing') {
      resolution.cubes.forEach((cube, index) => {
        const progress = clamp01((resolution.age - index % 3 * .035) / .90);
        cube.visualUniforms.dissolve.value = ease(progress);
        cube.aura.material.opacity = cube.baseAura * (1 - progress) * .7;
      });
      for (const lane of resolution.sourceLanes) sourceMap.get(lane.id).visualWeight = 1 - ease(clamp01(resolution.age / .90));
      if (resolution.age >= 1.03) clearMatchedCubes();
    } else if (resolution.phase === 'falling') {
      const progress = ease(clamp01(resolution.age / resolution.fallDuration));
      for (const drop of resolution.drops) drop.cube.group.position.y = THREE.MathUtils.lerp(drop.from, drop.to, progress);
      for (const cube of resolution.births) cube.group.scale.setScalar(THREE.MathUtils.lerp(.78, 1, progress));
      animateSourceRefill(resolution.refillLanes, progress);
      if (resolution.age >= resolution.fallDuration) {
        settleSourceRefill(resolution.refillLanes);
        syncBoardAppearance();
        startClearWave();
      }
    }
  }
  function prepareSourceRefill(lanes) {
    for (const lane of lanes) {
      const cube = sourceMap.get(lane.id);
      setSourceColor(cube, lane.color);
      cube.visualUniforms.dissolve.value = 0;
      cube.body.castShadow = true;
      cube.group.visible = true;
      cube.visualWeight = 0;
      cube.surfacePool.visible = true;
      queues.get(lane.id)[0].visible = false;
    }
    animateSourceRefill(lanes, 0);
  }
  function animateSourceRefill(lanes, progress) {
    queuesDirty = true;
    for (const lane of lanes) {
      const cube = sourceMap.get(lane.id);
      const from = queuePosition(lane, 0);
      const scale = THREE.MathUtils.lerp(.36, 1, progress);
      const bottom = THREE.MathUtils.lerp(.015, .34, ease(clamp01(progress / .45)));
      cube.group.scale.setScalar(scale);
      cube.group.position.set(THREE.MathUtils.lerp(from.x, lane.x, progress), bottom + .455 * scale + Math.sin(progress * Math.PI) * .10, THREE.MathUtils.lerp(from.z, lane.z, progress));
      cube.visualWeight = progress;
      queues.get(lane.id).forEach((mesh, index) => {
        if (index === 0) return;
        const old = queuePosition(lane, index);
        const next = queuePosition(lane, index - 1);
        mesh.position.set(THREE.MathUtils.lerp(old.x, next.x, progress), .11, THREE.MathUtils.lerp(old.z, next.z, progress));
      });
    }
  }
  function startRefill() {
    for (const lane of action.sources) model.advance(lane);
    prepareSourceRefill(action.sources);
    action.refilling = true;
    checkpoint();
  }
  function settleSourceRefill(lanes) {
    for (const lane of lanes) {
      const cube = sourceMap.get(lane.id);
      cube.group.position.set(lane.x, .795, lane.z);
      cube.group.scale.setScalar(1);
      cube.group.visible = true;
      cube.visualWeight = 1;
      cube.visualUniforms.dissolve.value = 0;
      cube.body.castShadow = true;
      refreshQueue(lane);
    }
  }
  function finishAction() {
    const advancedLanes = [...action.advancedSourceIds].map(id => model.lanes.find(lane => lane.id === id));
    model.introduceUnlockedColors(advancedLanes, action.startLevel);
    settleSourceRefill(advancedLanes);
    for (const cube of action.arrivals) if (cube.group.parent) cube.group.scale.setScalar(1);
    for (const flight of action.flights) {
      for (const sprite of [flight.head, flight.smear, ...flight.trails]) { sprite.removeFromParent(); sprite.material.dispose(); }
    }
    for (const flash of flashes) flash.mesh.material.opacity = 0;
    flashLight.intensity = 0;
    action = null;
    resolution = null;
    selectedLaneId = null;
    highlighted = null;
    checkpoint();
    checkGameOver();
  }
  function animateAction(delta) {
    if (!action) return;
    action.elapsed += delta;
    const time = action.elapsed;
    if (!action.refilling) {
      const departure = ease(clamp01(time / .20));
      for (const lane of action.sources) {
        const cube = sourceMap.get(lane.id);
        cube.visualUniforms.dissolve.value = departure;
        cube.visualWeight = 1 - departure;
        cube.group.visible = time < .22;
        cube.body.castShadow = time < .16;
      }
    }
    camera.updateMatrixWorld();
    for (const flight of action.flights) {
      const progress = clamp01((time - flight.delay) / (MERGE_AT - flight.delay));
      const inFlight = time >= flight.delay && time < MERGE_AT;
      const envelope = inFlight ? Math.sin(progress * Math.PI) : 0;
      flightPosition(flight, progress, flight.head.position);
      flightPosition(flight, Math.max(0, progress - .12), flight.behind);
      flight.head.material.opacity = envelope * .36;
      flight.head.scale.setScalar(.44 + envelope * .07);
      flight.smear.position.copy(flight.head.position).add(flight.behind).multiplyScalar(.5);
      flight.projectedHead.copy(flight.head.position).project(camera);
      flight.projectedTail.copy(flight.behind).project(camera);
      const screenX = (flight.projectedHead.x - flight.projectedTail.x) * camera.aspect;
      const screenY = flight.projectedHead.y - flight.projectedTail.y;
      const worldPerScreenUnit = flight.head.position.distanceTo(camera.position) * Math.tan(THREE.MathUtils.degToRad(camera.fov) * .5);
      const blurLength = .35 + Math.hypot(screenX, screenY) * worldPerScreenUnit * 1.8;
      flight.smear.scale.set(blurLength, .32, 1);
      flight.smear.material.rotation = Math.atan2(screenY, screenX);
      flight.smear.material.opacity = envelope * .23;
      flight.trails.forEach((trail, index) => {
        flightPosition(flight, Math.max(0, progress - .05 * (index + 1)), trail.position);
        trail.material.opacity = envelope * .09 * (1 - index * .25);
        trail.scale.setScalar(.32 - index * .04);
      });
    }
    if (time >= MERGE_AT && !action.placed) placeAction();
    if (action.placed) {
      const growth = ease(clamp01((time - MERGE_AT) / .20));
      const scale = THREE.MathUtils.lerp(.94, 1, growth);
      if (resolution?.phase === 'waiting') for (const cube of action.arrivals) cube.group.scale.setScalar(scale);
      const flashTime = clamp01((time - MERGE_AT) / .30);
      flashLight.intensity = Math.pow(1 - flashTime, 2) * .65;
      for (const flash of flashes) {
        const target = action.targets.find(item => item.row === flash.row && item.column === flash.column);
        flash.mesh.material.color.set(palette[action.color].glow).multiplyScalar(2.2);
        flash.mesh.material.opacity = target ? Math.pow(1 - flashTime, 2) * .28 : 0;
        flash.mesh.scale.setScalar(.6 + flashTime * 1.3);
        if (target) flash.mesh.position.y = BOARD_BOTTOM + target.level * STACK_STEP + .012;
      }
    }
    if (time >= REFILL_AT && !action.refilling) startRefill();
    if (action.refilling && !action.refillSettled) {
      const progress = ease(clamp01((time - REFILL_AT) / REFILL_DURATION));
      animateSourceRefill(action.sources, progress);
      if (progress >= 1) { settleSourceRefill(action.sources); action.refillSettled = true; }
    }
  }
  function update(time, delta) {
    timeUniform.value = time;
    animateAction(delta);
    updateResolution(delta);
    matchEffects.update(delta);
    if (action && action.elapsed >= REFILL_AT + REFILL_DURATION && resolution?.phase === 'done') finishAction();
    const selected = action ?? highlighted;
    const fading = action ? 1 - ease(clamp01((action.elapsed - MERGE_AT + .10) / .30)) : 1;
    const activeIds = new Set(selected?.sources.map(lane => lane.id) ?? []);
    const blend = 1 - Math.exp(-delta * 7);
    for (const beam of beams) {
      const target = activeIds.has(beam.lane.id) ? fading : 0;
      beam.strength.value = THREE.MathUtils.lerp(beam.strength.value, target, blend);
      if (target > 0) {
        beam.color.lerp(lightColors[selected.color], blend);
        const laneTargets = selected.targets.filter(item => item.sources.includes(beam.lane));
        if (laneTargets.length) {
          // A secondary beam ends where it meets the primary road. It cannot
          // draw crossings with unrelated, parallel sources beyond that point.
          const farthest = laneTargets.reduce((best, item) => {
            const distance = (coordinate(item.column) - beam.start.x) * beam.lane.dx + (coordinate(item.row) - beam.start.z) * beam.lane.dz;
            return !best || distance > best.distance ? { item, distance } : best;
          }, null).item;
          const extension = farthest.opposed && beam.lane.axis === selected.primary.axis ? 0 : .42;
          const endX = coordinate(farthest.column) + beam.lane.dx * extension;
          const endZ = coordinate(farthest.row) + beam.lane.dz * extension;
          beam.end.x = THREE.MathUtils.lerp(beam.end.x, endX, blend);
          beam.end.z = THREE.MathUtils.lerp(beam.end.z, endZ, blend);
          beam.group.position.copy(beam.start).add(beam.end).multiplyScalar(.5);
          beam.group.scale.x = beam.start.distanceTo(beam.end) / beam.baseLength;
          beam.spot.target.position.set(endX, .28, endZ);
          beam.spot.distance = Math.min(boardSize > 3 ? 14 : 10, beam.start.distanceTo(beam.end) + .9);
        }
      }
      beam.group.visible = beam.strength.value > .005;
      beam.spot.color.copy(beam.color);
      beam.spot.intensity = beam.strength.value * 10;
    }
    atmosphere.setLaneBeams(beams);
    const litBeams = beams.filter(beam => beam.strength.value > .005).sort((a, b) =>
      Number(b.lane === selected?.primary) - Number(a.lane === selected?.primary) || b.strength.value - a.strength.value);
    lightPool.forEach((light, index) => {
      const beam = litBeams[index];
      light.intensity = beam ? beam.spot.intensity : 0;
      if (beam) {
        light.position.copy(beam.spot.position); light.target.position.copy(beam.spot.target.position);
        light.color.copy(beam.color); light.distance = beam.spot.distance;
      }
    });
    syncQueueInstances();
    for (const tile of boardTiles) {
      tile.material.emissiveIntensity = 0;
    }
    for (const ghost of ghosts) {
      const target = selected?.targets.find(item => item.row === ghost.row && item.column === ghost.column);
      const desired = target ? fading : 0;
      ghost.strength = THREE.MathUtils.lerp(ghost.strength, desired, blend);
      ghost.group.visible = ghost.strength > .005;
      ghost.uniforms.uStrength.value = ghost.strength;
      ghost.edgeMaterial.opacity = ghost.strength * .40;
      if (target) {
        ghost.uniforms.uColor.value.lerp(edgeColors[selected.color], blend);
        ghost.edgeMaterial.color.copy(ghost.uniforms.uColor.value).multiplyScalar(1.35);
        // Keep the base clear of the tile/stack. Vertical bobbing used to put
        // the lower face inside the tile for part of every animation cycle.
        ghost.group.position.set(coordinate(ghost.column), BOARD_BOTTOM + .455 + target.level * STACK_STEP, coordinate(ghost.row));
      }
    }
  }
  function dispose() {
    animateFinalScore.finish();
    gameOverDialog.removeEventListener('cancel', preventGameOverClose);
    matchEffects.reset();
    for (const marker of markers) marker.removeFromParent();
    for (const cube of placedCubes) removeBoardCube(cube);
    const geometries = new Set([queueGeometry, markerGeometry]);
    const materials = new Set([queueMaterial]);
    for (const marker of markers) materials.add(marker.material);
    root.traverse(object => {
      if (object.geometry && object.geometry !== cubeGeometry) geometries.add(object.geometry);
      if (object.material) materials.add(object.material);
    });
    queueBatch.removeFromParent();
    queueBatch.dispose();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    secondLayerTexture.dispose(); cappedTexture.dispose();
    root.removeFromParent(); flashLight.removeFromParent();
  }
  // Rebuild the visual board from the persistent model after a size transition.
  for (let row = 0; row < boardSize; row++) for (let column = 0; column < boardSize; column++) {
    model.board[row][column].forEach((color, level) => {
      const cube = createBoardCube(coordinate(column), coordinate(row), color, BOARD_BOTTOM + level * STACK_STEP);
      placedCubes.push(cube); boardCubes[row][column].push(cube);
    });
  }
  syncBoardAppearance();
  onScoreChange();
  checkGameOver();
  return {
    setSelection, commit, update, dispose,
    consumeShadowUpdate() { const dirty = shadowsDirty; shadowsDirty = false; return dirty; },
    isLaneActive(laneId) { return (!action || action.elapsed < MERGE_AT) && Boolean((action ?? highlighted)?.sources.some(lane => lane.id === laneId)); },
    get busy() { return Boolean(action); },
    get over() { return ended; },
  };
}

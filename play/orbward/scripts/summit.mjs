import * as THREE from "../vendor/three.module.js";
import { bowlFor } from "./goal.mjs";
import { createOlympusLandscape } from "./landscape.mjs";

// Lit temple geometry stands in front of a layered, painted Olympus panorama.
export function addSummit(scene, { finish, radius, wall, back, marble, gold, relief,
  textures, roundedBlock, leafGeometry, canvasTexture, reducedMotion = false, loadingManager }) {
  const bowl = bowlFor(finish, radius, wall);
  const vessel = new THREE.Group();
  vessel.name = "roman-finish-bowl";
  vessel.position.set(bowl.x, bowl.y, 0);
  scene.add(vessel);
  const ceramic = marble.clone();
  ceramic.color.set("#efe5ce");
  ceramic.roughness = .38;
  ceramic.clearcoat = .22;
  const patina = gold.clone();
  patina.color.set("#b49864"); patina.roughness = .55; patina.metalness = .3;
  function mesh(parent, geometry, material, x = 0, y = 0, z = 0, name = "") {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z); object.name = name;
    object.castShadow = object.receiveShadow = true;
    parent.add(object); return object;
  }
  mesh(vessel, new THREE.CylinderGeometry(.46, .57, .13, 72), ceramic, 0, .065, 0, "bowl-foot");
  mesh(vessel, new THREE.CylinderGeometry(.27, .39, .17, 64), ceramic, 0, .19, 0, "bowl-stem");
  // The profile goes over the rim and down the INSIDE to the closed floor.
  mesh(vessel, new THREE.LatheGeometry(bowl.profile.map(([r, y]) => new THREE.Vector2(r, y)), 128),
    ceramic, 0, 0, 0, "hollow-marble-bowl");
  function ring(r, y, thickness, material = patina) {
    const object = mesh(vessel, new THREE.TorusGeometry(r, thickness, 10, 128), material, 0, y);
    object.rotation.x = Math.PI / 2; return object;
  }
  ring(.51, .13, .025);
  ring(bowl.innerRadius + bowl.thickness / 2, bowl.height - .025, .062, ceramic);
  ring(bowl.innerRadius + bowl.thickness + .005, bowl.height - .14, .026);
  ring(bowl.innerRadius - .02, bowl.height - .34, .018);
  // Raised flutes and laurel leaves wrap around the exterior, casting small shadows.
  const leaf = leafGeometry(), transform = new THREE.Object3D();
  const leaves = new THREE.InstancedMesh(leaf, ceramic, 48);
  leaves.name = "bowl-laurel-reliefs"; leaves.castShadow = leaves.receiveShadow = true;
  for (let i = 0; i < 48; i++) {
    const a = Math.floor(i / 2) / 24 * Math.PI * 2;
    const y = bowl.height - .65;
    const r = bowl.innerRadius - .18;
    transform.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    transform.rotation.set(0, a, i % 2 ? .55 : -.55);
    transform.rotateX(.28);
    transform.scale.set(.32, .34, .6); transform.updateMatrix();
    leaves.setMatrixAt(i, transform.matrix);
  }
  vessel.add(leaves);
  const grooveMaterial = relief.clone(); grooveMaterial.color.set("#c6b595");
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * Math.PI * 2;
    const points = [[bowl.floorRadius + .245, .52], [bowl.innerRadius - .14, bowl.height - .64],
      [bowl.innerRadius - .04, bowl.height - .34]].map(([r, y]) => new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r));
    mesh(vessel, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 12, .015, 5, false), grooveMaterial);
  }

  // A shallow plaster relief explains the goal without a floating UI marker.
  // It follows the bowl even when the finish is moved in the editor/random route.
  const goalRelief = new THREE.Group();
  goalRelief.name = "bowl-goal-wall-relief";
  goalRelief.position.set(bowl.x, bowl.rimY + 3.85, -back - .01);
  goalRelief.scale.setScalar(1.22);
  scene.add(goalRelief);
  const plaster = relief.clone();
  plaster.color.set("#e3dcd0");
  plaster.roughness = .96;
  plaster.bumpScale = .009;
  plaster.side = THREE.DoubleSide;
  // A real front hemisphere, with its circular base flush against the wall.
  const reliefBallGeometry = new THREE.SphereGeometry(.48, 48, 32, 0, Math.PI * 2, 0, Math.PI / 2);
  reliefBallGeometry.rotateX(Math.PI / 2);
  mesh(goalRelief, reliefBallGeometry, plaster, 0, 0, 0, "goal-ball-relief").scale.z = .52;

  const wreathRadius = 1.12, pairsPerSide = 9;
  const wreathLeaves = new THREE.InstancedMesh(leaf, plaster, pairsPerSide * 4);
  wreathLeaves.name = "goal-laurel-relief";
  wreathLeaves.castShadow = wreathLeaves.receiveShadow = true;
  const wreathPose = new THREE.Object3D();
  let wreathIndex = 0;
  for (const side of [-1, 1]) {
    const stem = [];
    for (let i = 0; i <= 32; i++) {
      // Leave the two branches open at the bottom instead of joining them.
      const a = .36 + i / 32 * (2.55 - .36);
      stem.push(new THREE.Vector3(side * Math.sin(a) * wreathRadius, -Math.cos(a) * wreathRadius, .012));
    }
    mesh(goalRelief, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stem), 40, .023, 6, false),
      plaster, 0, 0, 0, "goal-laurel-stem");
    for (let i = 0; i < pairsPerSide; i++) {
      const a = .4 + i / (pairsPerSide - 1) * 2.07;
      const tangent = Math.atan2(Math.sin(a), side * Math.cos(a)) - Math.PI / 2;
      for (const lean of [-1, 1]) {
        wreathPose.position.set(side * Math.sin(a) * wreathRadius, -Math.cos(a) * wreathRadius, .012);
        wreathPose.rotation.set(0, 0, tangent + lean * .65);
        wreathPose.scale.set(.38, .39, .36);
        wreathPose.updateMatrix();
        wreathLeaves.setMatrixAt(wreathIndex++, wreathPose.matrix);
      }
    }
  }
  goalRelief.add(wreathLeaves);
  const downArrow = new THREE.Shape();
  downArrow.moveTo(0, 0);
  for (const [x, y] of [[-.4, .53], [-.11, .53], [-.11, 1.3], [.11, 1.3], [.11, .53], [.4, .53]]) {
    downArrow.lineTo(x, y);
  }
  downArrow.closePath();
  mesh(goalRelief, new THREE.ExtrudeGeometry(downArrow, { depth: .045, bevelEnabled: true,
    bevelSize: .025, bevelThickness: .022, bevelSegments: 3, steps: 1 }), plaster,
    0, -2.52, 0, "goal-down-arrow-relief");

  const roofY = finish.y + 10.7;
  const half = wall + 1.18, rise = 2.95;
  const temple = new THREE.Group(); temple.name = "summit-temple-pediment";
  scene.add(temple);
  // Three layered cornices and dentils replace the old low crossbar.
  for (const [w, h, y, depth] of [[half * 2 + .4, .23, roofY - .45, 2.5],
    [half * 2, .62, roofY - .06, 2.05], [half * 2 + .6, .22, roofY + .34, 2.75]]) {
    mesh(temple, roundedBlock(w, h, depth, .035), marble, 0, y, -.22, "temple-cornice");
  }
  const dentilGeometry = roundedBlock(.17, .17, .29, .016);
  const count = Math.floor(half * 2 / .39);
  for (let i = 0; i <= count; i++) mesh(temple, dentilGeometry, marble,
    -half + i / count * half * 2, roofY + .14, .91, "temple-dentil");
  const pediment = new THREE.Shape();
  pediment.moveTo(-half, 0); pediment.lineTo(0, rise); pediment.lineTo(half, 0); pediment.closePath();
  const faceMaterial = marble.clone(); faceMaterial.color.set("#e7decc"); faceMaterial.roughness = .72;
  mesh(temple, new THREE.ExtrudeGeometry(pediment, { depth: 1.75, bevelEnabled: true,
    bevelSize: .035, bevelThickness: .035, bevelSegments: 2 }), faceMaterial, 0, roofY + .48, -.98, "temple-tympanum");
  function slope(x1, y1, x2, y2, thickness, depth, material) {
    const beam = mesh(temple, roundedBlock(Math.hypot(x2 - x1, y2 - y1), thickness, depth, .025),
      material, (x1 + x2) / 2, (y1 + y2) / 2, .14, "raking-cornice");
    beam.rotation.z = Math.atan2(y2 - y1, x2 - x1);
  }
  for (const side of [-1, 1]) {
    slope(side * (half + .24), roofY + .47, 0, roofY + rise + .59, .24, 2.55, marble);
    slope(side * (half - .45), roofY + .67, 0, roofY + rise + .28, .055, 2.04, relief);
  }
  // Restrained real relief medallions at the corners of the tympanum.
  for (const side of [-1, 1]) {
    const cx = side * half * .64, cy = roofY + .96;
    mesh(temple, new THREE.TorusGeometry(.22, .024, 8, 48), relief, cx, cy, .84, "pediment-rosette");
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      const petal = mesh(temple, new THREE.SphereGeometry(1, 12, 8), marble,
        cx + Math.cos(a) * .13, cy + Math.sin(a) * .13, .85);
      petal.scale.set(.1, .045, .028); petal.rotation.z = a;
    }
  }
  const titleMap = canvasTexture(1536, 384, (ctx, w, h) => {
    const text = "ORBWARD", spacing = 27;
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.font = '140px "Palatino Linotype", "Book Antiqua", Georgia, serif';
    const lengths = [...text].map((letter) => ctx.measureText(letter).width);
    let x = (w - lengths.reduce((a, b) => a + b, 0) - spacing * (text.length - 1)) / 2;
    for (const [i, letter] of [...text].entries()) {
      ctx.fillStyle = "#fff9e9"; ctx.fillText(letter, x + 1, h / 2 + 2);
      ctx.fillStyle = "#89724d"; ctx.fillText(letter, x, h / 2);
      x += lengths[i] + spacing;
    }
    ctx.strokeStyle = "#ac95646b"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(w * .29, h * .78); ctx.lineTo(w * .71, h * .78); ctx.stroke();
    ctx.font = '52px "Palatino Linotype", "Book Antiqua", Georgia, serif';
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff9e9";
    ctx.fillText("Created by Rashid Derev", w / 2 + 1, h * .88 + 1);
    ctx.fillStyle = "#806d4d";
    ctx.fillText("Created by Rashid Derev", w / 2, h * .88);
  });
  const titleMaterial = new THREE.MeshStandardMaterial({ map: titleMap, transparent: true,
    depthWrite: false, roughness: .85, polygonOffset: true, polygonOffsetFactor: -2 });
  const titleWidth = Math.min(8.4, half * 1.25);
  mesh(temple, new THREE.PlaneGeometry(titleWidth, titleWidth / 4), titleMaterial,
    0, roofY + 1.5, .815, "orbward-carved-inscription").castShadow = false;

  const landscape = createOlympusLandscape(scene, { finishY: finish.y, skyFallback: textures.sky, reducedMotion, loadingManager });
  return { bowl: vessel, roofY, landscape };
}

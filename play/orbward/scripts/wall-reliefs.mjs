import * as THREE from "../vendor/three.module.js";
import { ROMAN_GLYPHS } from "./roman-glyphs.mjs";

// Famous Roman rulers, chronologically. Caesar predates the imperial office.
// Use inscription capitals: I for J, V for U; the names retain their Latin forms.
const RULERS = [
  { id: "julius-caesar", height: 25, lines: ["GAIVS IVLIVS", "CAESAR"] },
  { id: "augustus", height: 50, lines: ["IMPERATOR CAESAR", "DIVI FILIVS AVGVSTVS"] },
  { id: "tiberius", height: 75, lines: ["IMPERATOR TIBERIVS", "CAESAR AVGVSTVS"] },
  { id: "claudius", height: 100, lines: ["TIBERIVS CLAVDIVS", "CAESAR AVGVSTVS", "GERMANICVS"] },
  { id: "nero", height: 125, lines: ["NERO CLAVDIVS", "CAESAR AVGVSTVS", "GERMANICVS"] },
  { id: "trajan", height: 150, lines: ["IMPERATOR CAESAR", "NERVA TRAIANVS", "AVGVSTVS"] },
  { id: "hadrian", height: 175, lines: ["IMPERATOR CAESAR", "TRAIANVS HADRIANVS", "AVGVSTVS"] },
  { id: "marcus-aurelius", height: 200, lines: ["IMPERATOR CAESAR", "MARCVS AVRELIVS", "ANTONINVS AVGVSTVS"] },
  { id: "diocletian", height: 225, lines: ["GAIVS AVRELIVS", "VALERIVS DIOCLETIANVS"] },
  { id: "constantine", height: 250, lines: ["FLAVIVS VALERIVS", "CONSTANTINVS"] }
];

function inscriptionShapes(text) {
  const spacing = .12;
  const width = [...text].reduce((sum, letter) => sum + (letter === " " ? .42 : ROMAN_GLYPHS[letter].width), 0)
    + spacing * (text.length - 1);
  const shapes = [];
  let cursor = -width / 2;
  for (const letter of text) {
    if (letter === " ") { cursor += .42 + spacing; continue; }
    const glyph = ROMAN_GLYPHS[letter], path = new THREE.ShapePath();
    for (const [command, ...p] of glyph.commands) {
      if (command === "M") path.moveTo(cursor + p[0], p[1]);
      else if (command === "L") path.lineTo(cursor + p[0], p[1]);
      else if (command === "C") path.bezierCurveTo(cursor + p[0], p[1], cursor + p[2], p[3], cursor + p[4], p[5]);
      else if (command === "Z") path.currentPath.closePath();
    }
    // Preserve the counters in letters such as A, B, D, O and R.
    const outer = path.subPaths.reduce((largest, contour) =>
      Math.abs(THREE.ShapeUtils.area(contour.getPoints(12))) > Math.abs(THREE.ShapeUtils.area(largest.getPoints(12))) ? contour : largest);
    shapes.push(...path.toShapes(!THREE.ShapeUtils.isClockWise(outer.getPoints(12))));
    cursor += glyph.width + spacing;
  }
  return { shapes, width };
}

export function addWallReliefs(scene, { finishY, back, material }) {
  const plaster = material.clone();
  plaster.color.set("#e3dcd0"); plaster.roughness = .96;
  plaster.bumpScale = .009; plaster.side = THREE.DoubleSide;
  const wallFace = -back - .01;
  function mesh(parent, geometry, x = 0, y = 0, z = 0, name = "") {
    const object = new THREE.Mesh(geometry, plaster);
    object.position.set(x, y, z); object.name = name;
    object.castShadow = object.receiveShadow = true;
    parent.add(object); return object;
  }
  // One shared cap height and line spacing for every ruler; no per-name shrinking.
  // The last name is at 250; the actual finish at 300 keeps its ball/wreath sign.
  const capHeight = .52, lineSpacing = .8;
  for (const ruler of RULERS) {
    if (ruler.height >= finishY - 3) continue;
    const inscription = new THREE.Group();
    inscription.name = "ruler-" + ruler.id;
    inscription.position.set(0, ruler.height, wallFace);
    inscription.userData.height = ruler.height;
    inscription.userData.inscription = ruler.lines.join(" ");
    for (const [index, line] of ruler.lines.entries()) {
      const { shapes } = inscriptionShapes(line);
      const text = mesh(inscription, new THREE.ExtrudeGeometry(shapes, { depth: .025, bevelEnabled: true,
        bevelSize: .008, bevelThickness: .009, bevelSegments: 3, curveSegments: 12, steps: 1 }),
      0, ((ruler.lines.length - 1) / 2 - index) * lineSpacing, 0, ruler.id + "-line-" + (index + 1));
      text.scale.set(capHeight, capHeight, 1);
    }
    scene.add(inscription);
  }

  // Complete, softly rounded cups, without the old circular plaque/ring.
  const profile = [[0, -.85], [.46, -.85], [.46, -.72], [.16, -.59], [.13, -.3],
    [.32, -.24], [.65, -.03], [.86, .38], [.9, .6], [.82, .6], [.78, .41], [.55, .06], [.22, -.12], [0, -.12]];
  const cupGeometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 64);
  const handleGeometry = new THREE.TorusGeometry(.27, .035, 8, 40);
  const rimGeometry = new THREE.TorusGeometry(.86, .025, 8, 72);
  rimGeometry.rotateX(Math.PI / 2);
  for (const y of [37.5, 87.5, 137.5, 187.5, 237.5, 275]) {
    if (y >= finishY - 7) continue;
    const cup = new THREE.Group(); cup.name = "wall-cup-" + y;
    cup.position.set(0, y + .175, wallFace);
    cup.scale.set(1.4, 1.4, .12); cup.userData.height = y;
    mesh(cup, cupGeometry, 0, 0, 0, "cup-body");
    for (const side of [-1, 1]) mesh(cup, handleGeometry, side * .91, .28, .33, "cup-handle");
    mesh(cup, rimGeometry, 0, .59, 0, "cup-rim");
    scene.add(cup);
  }
}

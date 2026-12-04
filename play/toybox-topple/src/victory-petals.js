import {
  Color, DirectionalLight, DoubleSide, Float32BufferAttribute, HemisphereLight,
  InstancedMesh, MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Scene, WebGLRenderer,
} from '../vendor/three.module.js';

const colors = ['#ffcf55', '#ef705d', '#74bfff', '#eb8fbd', '#75d7a7', '#b29bf2'];
const layers = [
  { count: 15, depth: -3, width: .095, duration: 9 },
  { count: 26, depth: 0, width: .142, duration: 7.4 },
  { count: 8, depth: 2.4, width: .205, duration: 6.5 },
];
const fieldOfView = 37;
const halfField = Math.tan(fieldOfView * Math.PI / 360);

function paperGeometry() {
  const geometry = new PlaneGeometry(1, 1, 14, 4);
  const vertices = geometry.attributes.position;
  const tones = [];
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i);
    const y = vertices.getY(i);
    const u = x + .5;
    const taper = .045 + .43 * Math.pow(Math.sin(u * Math.PI), .65);
    const curl = Math.cos((u + .08) * Math.PI * 2);
    const tint = .83 + .16 * u + .055 * Math.sin(u * Math.PI * 4 + y);
    vertices.setXYZ(i, x, y * taper + .105 * Math.sin(u * 5), .20 * curl + .18 * x * y + .08 * y * y);
    tones.push(tint, tint, tint);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(tones, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export class VictoryPetals {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    this.renderer.setClearColor(0, 0);
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(fieldOfView, 1, .1, 26);
    this.camera.position.z = 9;
    this.pose = new Object3D();
    this.scene.add(new HemisphereLight(0xfff0dc, 0xc6a4d0, 1.38));
    const sun = new DirectionalLight(0xffeed7, 1.62);
    sun.position.set(-3.5, 6, 5);
    this.scene.add(sun);

    this.pieces = layers.flatMap(({ count, depth, width, duration }) => Array.from({ length: count }, (_, i) => {
      const spread = (i + Math.random()) / count;
      return {
        spread, progress: spread, duration: duration * (.82 + .36 * Math.random()),
        depth: depth + (Math.random() - .5) * .75,
        width: width * (.76 + .55 * Math.random()),
        lane: depth > 1 ? (i % 2 ? .54 : -.91) + Math.random() * .37 : spread * 1.91 - .96,
        turn: Math.random() * Math.PI * 2,
        spin: (i % 2 ? 1 : -1) * (1.32 + Math.random() * 1.7),
      };
    }));
    const paper = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: .68 });
    this.mesh = new InstancedMesh(paperGeometry(), paper, this.pieces.length);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < this.pieces.length; i++) this.mesh.setColorAt(i, new Color(colors[i % colors.length]));
    this.scene.add(this.mesh);
  }

  start() {
    this.canvas.hidden = false;
    this.time = 0;
    for (const piece of this.pieces) piece.progress = piece.spread;
    this.render(0);
  }

  stop() {
    this.canvas.hidden = true;
  }

  render(delta) {
    if (this.canvas.hidden) return;
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    if (this.width !== width || this.height !== height) {
      this.width = width;
      this.height = height;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.renderer.setSize(width, height, false);
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }
    this.time += delta;
    const pose = this.pose;
    for (const [index, piece] of this.pieces.entries()) {
      piece.progress = (piece.progress + delta / piece.duration) % 1;
      const t = piece.turn + this.time;
      const z = piece.depth + .34 * Math.sin(t * 1.42);
      const halfHeight = (this.camera.position.z - z) * halfField;
      pose.position.set(
        halfHeight * this.camera.aspect * piece.lane + .23 * Math.sin(t * 1.14) + .085 * Math.sin(t * 2.3),
        halfHeight * (1.19 - 2.38 * piece.progress) + .04 * Math.cos(t * 2.4),
        z,
      );
      pose.rotation.set(.7 * Math.sin(t * 1.67), t * piece.spin, piece.turn + .52 * Math.sin(t * 1.2));
      pose.scale.setScalar(piece.width);
      pose.updateMatrix();
      this.mesh.setMatrixAt(index, pose.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }
}

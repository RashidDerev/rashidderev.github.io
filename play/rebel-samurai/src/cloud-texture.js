import * as THREE from '../vendor/three.module.min.js';

// The clouds are painted in silhouette on transparent billboards, including
// a pearl-lit face, a mauve undershelf and long tapered edges.
export function cloudTexture(variant) {
  const canvas=document.createElement('canvas');canvas.width=704;canvas.height=192;
  const ctx=canvas.getContext('2d');ctx.scale(2,2);
  const profiles=[
    'M3 79 Q27 77 42 72 Q53 65 73 65 Q82 43 104 46 Q114 30 134 37 C144 35 150 37 158 44 C160 13 190 4 209 21 Q223 30 226 45 Q246 40 256 56 Q272 53 280 68 Q306 67 317 73 Q335 74 349 79 Q217 84 121 82Z',
    'M2 77 Q28 75 41 69 Q56 64 71 65 Q84 47 105 51 Q126 20 150 30 Q165 34 174 47 Q188 36 204 41 Q216 45 223 58 Q247 58 260 68 Q281 65 301 73 Q324 73 350 78 Q265 81 165 80Z',
    'M4 80 Q24 75 46 73 Q63 56 85 60 Q98 39 113 40 Q129 11 156 21 Q175 25 183 42 C194 36 216 40 224 57 Q246 53 258 65 Q278 63 291 72 Q317 72 348 81 Q247 85 143 83Z'
  ];
  const outline=new Path2D(profiles[variant]);
  ctx.save();ctx.clip(outline);
  const wash=ctx.createLinearGradient(0,16,0,84);
  wash.addColorStop(0,'#fff5e8');wash.addColorStop(.63,'#fff3ed');wash.addColorStop(1,'#f1e8ee');
  ctx.fillStyle=wash;ctx.fillRect(0,0,352,96);
  ctx.fillStyle='#e7dfec';
  ctx.fill(new Path2D('M0 90V75 Q42 72 66 62 Q84 54 97 62 Q103 49 120 45 Q111 57 119 64 Q137 74 171 71 Q175 59 193 56 Q184 67 198 71 Q230 76 248 71 Q278 68 306 76 L352 80V96Z'));
  ctx.fillStyle='#f5ebf0';
  ctx.fill(new Path2D('M0 77 Q57 75 100 78 T224 79 Q272 79 352 76 V96 H0Z'));
  ctx.restore();
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
  return texture;
}

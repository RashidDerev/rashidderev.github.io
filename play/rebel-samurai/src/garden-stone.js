import * as T from '../vendor/three.module.min.js';
import { randomSource } from './art.js';

let granite;
function stoneMaterial(){
  if(granite)return granite;
  const size=384,canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d'),rng=randomSource(39517);
  ctx.fillStyle='#b6b3ab';ctx.fillRect(0,0,size,size);
  // Quartz, mica and soft diagonal bedding. Repeat marks across both seams.
  for(let i=0;i<5600;i++){
    const x=rng()*size,y=rng()*size,r=.34+rng()**3*3.8,tilt=-.55+rng()*.30;
    ctx.fillStyle=i%5===0?'rgba(249,235,210,.46)':i%3?'rgba(87,92,98,.20)':'rgba(224,216,202,.34)';
    for(const u of (x<5?[0,size]:x>size-5?[0,-size]:[0]))
      for(const v of (y<5?[0,size]:y>size-5?[0,-size]:[0])){
        ctx.beginPath();ctx.ellipse(x+u,y+v,r,r*.46,tilt,0,Math.PI*2);ctx.fill();
      }
  }
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=4;
  granite=new T.MeshStandardMaterial({map:texture,vertexColors:true,roughness:.86});
  granite.name='Weathered garden granite';
  return granite;
}

export function gardenBoulder(k,x,y,z,width,height,depth,seed){
  const rng=randomSource(seed),a=rng()*6.28,b=rng()*6.28,geo=new T.IcosahedronGeometry(1,1);
  const pts=geo.attributes.position,uv=geo.attributes.uv,colors=[];
  const stone=new T.Color([0xbcb4b2,0xafaaae,0xaab0b0,0xc4bdaa,0xb1aa99][seed%5]);
  const moss=new T.Color(0x89925c),quartz=new T.Color(0xe3dbcd),tint=new T.Color();
  for(let i=0;i<pts.count;i++){
    const u=pts.getX(i),v=pts.getY(i),w=pts.getZ(i);
    const swell=1+.105*Math.sin(3*u+4*v+a)*Math.cos(3*w+b)+.055*Math.sin(6*w-3*u);
    const yy=v>.52?.52+(v-.52)*.69:v;
    pts.setXYZ(i,(u*swell+.12*v)*width,yy*swell*height,w*swell*depth);
    // One continuous oblique projection gives veins the same direction across facets.
    uv.setXY(i,u*width*.82+w*depth*.38+a,v*height*.94+w*depth*.68+b);
    const vein=Math.sin(8*v+3.8*u+2.4*w+.46*Math.sin(w*5+b)+a);
    tint.copy(stone).lerp(quartz,.12*T.MathUtils.smoothstep(vein,.68,.98));
    if(seed%4!==2)tint.lerp(moss,.55*T.MathUtils.smoothstep(v+.47*Math.sin(3*u+b)*Math.cos(4*w+a),.46,1.05));
    tint.multiplyScalar(.83+.17*T.MathUtils.smoothstep(v,-.50,.40));
    colors.push(tint.r,tint.g,tint.b);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
  const rock=k.mesh(k.root,geo,stoneMaterial(),x,y,z);rock.rotation.y=a;
  return rock;
}


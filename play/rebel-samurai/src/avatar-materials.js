import * as THREE from '../vendor/three.module.min.js';

const cache=new Map();
function texture(name,paint,size=1024) {
  if(cache.has(name))return cache.get(name);
  if(typeof document==='undefined'){
    const t=new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1);t.needsUpdate=true;return t;
  }
  const c=document.createElement('canvas');c.width=c.height=size;paint(c.getContext('2d'),size);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;cache.set(name,t);return t;
}
export function fabricTexture() {
  return texture('fine-silk-cotton',(c,n)=>{
    c.fillStyle='#f9f6f0';c.fillRect(0,0,n,n);
    for(let y=0;y<n;y+=3){c.strokeStyle=y%9?'rgba(119,101,88,.018)':'rgba(255,255,255,.22)';c.lineWidth=.65;c.beginPath();c.moveTo(0,y+.4);c.bezierCurveTo(n*.32,y+.7,n*.66,y-.4,n,y+.2);c.stroke();}
    for(let x=0;x<n;x+=4){c.strokeStyle='rgba(145,124,107,.015)';c.lineWidth=.65;c.beginPath();c.moveTo(x,0);c.lineTo(x,n);c.stroke();}
    const glow=c.createLinearGradient(0,0,n,n);glow.addColorStop(0,'rgba(255,251,235,.025)');glow.addColorStop(.5,'rgba(255,255,255,.08)');glow.addColorStop(1,'rgba(131,110,89,.025)');c.fillStyle=glow;c.fillRect(0,0,n,n);
  });
}
export function hairTexture(bun=false) {
  return texture(bun?'bun-flow':'combed-hair-flow',(c,n)=>{
    c.fillStyle='#f7f1e9';c.fillRect(0,0,n,n);
    const sweep=bun?90:40;
    for(let i=-30;i<300;i++) {
      const x=i*n/256,band=Math.sin(i*1.71)*.5+.5;
      c.strokeStyle=`rgba(80,49,32,${.035+band*.055})`;c.lineWidth=.9+band*2.0;
      c.beginPath();c.moveTo(x-sweep,0);c.bezierCurveTo(x+n*.06,n*.25,x-n*.07,n*.70,x+sweep,n);c.stroke();
      if(i%3===0){c.strokeStyle='rgba(255,255,250,.24)';c.lineWidth=.8;c.beginPath();c.moveTo(x+1-sweep,0);c.bezierCurveTo(x+n*.06+1,n*.25,x-n*.07+1,n*.70,x+1+sweep,n);c.stroke();}
    }
    for(let i=0;i<12;i++) {
      const x=i*n/12,g=c.createLinearGradient(x-16,0,x+24,0);g.addColorStop(0,'rgba(42,29,22,0)');g.addColorStop(.48,'rgba(42,29,22,.055)');g.addColorStop(1,'rgba(255,246,222,.04)');c.fillStyle=g;c.fillRect(x-16,0,40,n);
    }
  },2048);
}
export function sandalTexture() {
  return texture('sandal-straw',(c,n)=>{
    c.fillStyle='#f6efe0';c.fillRect(0,0,n,n);
    for(let y=0;y<n;y+=9){c.strokeStyle='rgba(122,102,75,.12)';c.lineWidth=2;c.beginPath();c.moveTo(0,y);c.lineTo(n,y);c.stroke();}
    for(let x=0;x<n;x+=12){c.strokeStyle='rgba(180,151,108,.065)';c.lineWidth=1;c.beginPath();c.moveTo(x,0);c.lineTo(x,n);c.stroke();}
  },512);
}

export function characterMaterial(color,{fabric=false,hair=false,bun=false,skin=false,vertexColors=false}={}) {
  const m=new THREE.MeshStandardMaterial({color,map:fabric?fabricTexture():hair?hairTexture(bun):null,roughness:skin?.78:hair?.78:.96,metalness:0,vertexColors});
  // Local character shading only: soften the diffuse response into broad,
  // lightly stepped bands while retaining real light directions and shadows.
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float pigment=max(.016,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)));
      float illumination=dot(outgoingLight,vec3(.2126,.7152,.0722))/pigment;
      float band=.48+.22*smoothstep(.18,.47,illumination)+.26*smoothstep(.48,.92,illumination)+.17*smoothstep(.95,1.65,illumination);
      vec3 painted=diffuseColor.rgb*band;
      outgoingLight=mix(outgoingLight,painted,${skin?'0.34':hair?'0.44':'0.56'});
      #include <opaque_fragment>
    `);
  };
  m.customProgramCacheKey=()=>`samurai-painted-${skin?'skin':hair?'hair':'cloth'}-v2`;return m;
}

import * as THREE from './vendor/three.module.js';

export function createMatchEffects({ world, palette, pixelRatio }) {
  const bursts = new Set();
  let seed = 23879;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

  function release(burst) {
    burst.points.removeFromParent();
    burst.points.geometry.dispose();
    burst.points.material.dispose();
    bursts.delete(burst);
  }

  return {
    burst(cubes) {
      const perCube = 88;
      const count = cubes.length * perCube;
      const positions = new Float32Array(count * 3);
      const velocities = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const seeds = new Float32Array(count);
      cubes.forEach((cube, cubeIndex) => {
        const color = new THREE.Color(palette[cube.color].glow).lerp(new THREE.Color(palette[cube.color].edge), .55);
        for (let j = 0; j < perCube; j++) {
          const index = cubeIndex * perCube + j;
          const x = (random() - .5) * 1.01;
          const y = (random() - .5) * .88;
          const z = (random() - .5) * 1.01;
          positions.set([cube.group.position.x + x, cube.group.position.y + y, cube.group.position.z + z], index * 3);
          const angle = random() * Math.PI * 2;
          const speed = .20 + random() * .65;
          velocities.set([Math.cos(angle) * speed + x * .25, .25 + random() * .90, Math.sin(angle) * speed + z * .25], index * 3);
          if (cube.color === 'wild') color.setHSL(j / perCube, .72, .66);
          colors.set([color.r, color.g, color.b], index * 3);
          seeds[index] = random();
        }
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('aVelocity', new THREE.BufferAttribute(velocities, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
      const uniforms = { uAge: { value: 0 }, uDpr: { value: pixelRatio() } };
      const material = new THREE.ShaderMaterial({
        uniforms, vertexColors: true,
        vertexShader: `
          attribute vec3 aVelocity;attribute float aSeed;
          uniform float uAge,uDpr;varying vec3 vTint;varying float vAlpha,vStar;
          void main(){
            float age=max(0.,uAge-aSeed*.40);
            float alive=smoothstep(0.,.10,age)*(1.-smoothstep(.45,1.55,age));
            vec3 p=position+aVelocity*age;
            p.x+=sin(aSeed*43.+age*2.1)*age*.10;
            p.z+=cos(aSeed*31.+age*1.8)*age*.10;
            p.y-=age*age*.10;
            float shimmer=.55+.45*sin(aSeed*91.+age*6.);
            vAlpha=alive*(.28+.42*shimmer);
            vTint=mix(color,vec3(1.),.16)*1.15;
            vStar=step(.91,aSeed);
            vec4 viewPosition=modelViewMatrix*vec4(p,1.);
            float depth=clamp(28./max(2.,-viewPosition.z),.6,1.8);
            gl_PointSize=(1.2+aSeed*aSeed*3.4+vStar*2.)*depth*uDpr;
            gl_Position=projectionMatrix*viewPosition;
          }
        `,
        fragmentShader: `
          varying vec3 vTint;varying float vAlpha,vStar;
          void main(){
            vec2 q=gl_PointCoord-.5;
            float r=dot(q,q);
            float core=exp(-r*22.)*(1.-smoothstep(.15,.25,r));
            float rays=exp(-abs(q.x)*65.-abs(q.y)*8.)+exp(-abs(q.y)*65.-abs(q.x)*8.);
            gl_FragColor=vec4(vTint,(core+rays*vStar*.35)*vAlpha);
          }
        `,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      const points = new THREE.Points(geometry, material);
      points.name = 'match-stardust';
      points.frustumCulled = false;
      world.add(points);
      bursts.add({ points, uniforms, age: 0 });
    },
    update(delta) {
      for (const burst of bursts) {
        burst.age += delta;
        burst.uniforms.uAge.value = burst.age;
        burst.uniforms.uDpr.value = pixelRatio();
        if (burst.age > 2.0) release(burst);
      }
    },
    reset() { for (const burst of bursts) release(burst); },
  };
}

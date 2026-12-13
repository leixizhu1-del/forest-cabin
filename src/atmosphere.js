import * as THREE from 'three';
import { mulberry32 } from './noise.js';
import { heightAt } from './terrain.js';
import { glowTexture } from './textures.js';

export function buildAtmosphere(scene) {
  const rng = mulberry32(9090);
  const group = new THREE.Group();
  group.name = 'atmosphere';

  /* ---------- 炊烟 ---------- */
  const smokeCount = 120;
  const sPos = new Float32Array(smokeCount * 3);
  const sSeed = new Float32Array(smokeCount);
  for (let i = 0; i < smokeCount; i++) {
    sPos[i * 3] = (rng() - 0.5) * 0.5;
    sPos[i * 3 + 1] = rng() * 9;
    sPos[i * 3 + 2] = (rng() - 0.5) * 0.5;
    sSeed[i] = rng();
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  sGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 1));
  const smokeUniforms = {
    uTime: { value: 0 },
    uMap: { value: glowTexture(128, '#b9b3a6') },
    uSize: { value: 120 },
    uColor: { value: new THREE.Color(0xcfc7b8) }
  };
  const smokeMat = new THREE.ShaderMaterial({
    uniforms: smokeUniforms,
    vertexShader: `
      attribute float aSeed;
      uniform float uTime, uSize;
      varying float vFade;
      void main(){
        vec3 p = position;
        float life = mod(uTime * (0.16 + aSeed * 0.1) + aSeed * 7.0, 1.0);
        p.y = life * 9.0;
        p.x += sin(uTime * 0.5 + aSeed * 21.0) * (0.4 + life * 2.6);
        p.z += cos(uTime * 0.42 + aSeed * 17.0) * (0.3 + life * 2.2);
        vFade = sin(life * 3.14159) * 0.55;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * (0.35 + life * 1.5) * (0.6 + aSeed * 0.6) / max(0.001, -mv.z);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap; uniform vec3 uColor; varying float vFade;
      void main(){
        float a = texture2D(uMap, gl_PointCoord).a;
        gl_FragColor = vec4(uColor, a * vFade * 0.42);
      }
    `,
    transparent: true, depthWrite: false
  });
  const smoke = new THREE.Points(sGeo, smokeMat);
  smoke.position.set(-2.35, 4.85, -1.35);
  smoke.frustumCulled = false;
  group.add(smoke);

  /* ---------- 空气中的尘埃 ---------- */
  const moteCount = 700;
  const mPos = new Float32Array(moteCount * 3);
  const mSeed = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const a = rng() * 6.28, r = 2 + Math.pow(rng(), 0.55) * 34;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    mPos[i * 3] = x;
    mPos[i * 3 + 1] = heightAt(x, z) + 0.3 + rng() * 6.5;
    mPos[i * 3 + 2] = z;
    mSeed[i] = rng();
  }
  const mGeo = new THREE.BufferGeometry();
  mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  mGeo.setAttribute('aSeed', new THREE.BufferAttribute(mSeed, 1));
  const moteUniforms = { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xffe0b0) }, uSize: { value: 14 } };
  const moteMat = new THREE.ShaderMaterial({
    uniforms: moteUniforms,
    vertexShader: `
      attribute float aSeed;
      uniform float uTime, uSize;
      varying float vFade;
      void main(){
        vec3 p = position;
        p.x += sin(uTime * 0.24 + aSeed * 30.0) * 1.3;
        p.y += sin(uTime * 0.17 + aSeed * 13.0) * 0.7;
        p.z += cos(uTime * 0.21 + aSeed * 24.0) * 1.3;
        vFade = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 0.9 + aSeed * 44.0));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * (0.4 + aSeed * 0.6) / max(0.001, -mv.z);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor; varying float vFade;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.05, length(c));
        gl_FragColor = vec4(uColor, a * vFade * 0.5);
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const motes = new THREE.Points(mGeo, moteMat);
  motes.frustumCulled = false;
  group.add(motes);

  /* ---------- 飘落的树叶 ---------- */
  const leafGeo = new THREE.PlaneGeometry(0.11, 0.07);
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x8f6b3c, side: THREE.DoubleSide, roughness: 0.95,
    transparent: true, alphaTest: 0.05, vertexColors: false
  });
  const leafCount = 55;
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
  const leafState = [];
  const leafColors = [0xb9762f, 0xd8a33f, 0x8f5b26, 0xc4c07a];
  for (let i = 0; i < leafCount; i++) {
    leafState.push({
      x: (rng() - 0.5) * 46, z: (rng() - 0.5) * 46,
      y: 2.5 + rng() * 5.5, rot: rng() * 6.28,
      spin: 0.4 + rng() * 1.2, fall: 0.22 + rng() * 0.3, ph: rng() * 6.28
    });
    leaves.setColorAt(i, new THREE.Color(leafColors[i % leafColors.length]));
  }
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  group.add(leaves);


  scene.add(group);

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3(1, 1, 1);

  return {
    group, smoke, motes, leaves,
    smokeUniforms, moteUniforms,
    update(t, dt, sunDir, nightAmount, camPos) {
      smokeUniforms.uTime.value = t;
      moteUniforms.uTime.value = t;
      // 落叶
      for (let i = 0; i < leafCount; i++) {
        const st = leafState[i];
        st.y -= st.fall * dt;
        st.rot += st.spin * dt;
        st.x += Math.sin(t * 0.6 + st.ph) * dt * 0.7;
        st.z += Math.cos(t * 0.5 + st.ph) * dt * 0.5;
        const ground = heightAt(st.x, st.z);
        if (st.y < ground + 0.05) {
          st.y = ground + 0.05;
          st.y += 0.0;
          st.x = (rng() - 0.5) * 46;
          st.z = (rng() - 0.5) * 46;
          st.y = heightAt(st.x, st.z) + 3 + rng() * 4;
        }
        e.set(st.rot * 0.6, st.rot, st.rot * 0.35 + Math.sin(t + st.ph) * 0.4);
        q.setFromEuler(e);
        v.set(st.x, st.y, st.z);
        m4.compose(v, q, s);
        leaves.setMatrixAt(i, m4);
      }
      leaves.instanceMatrix.needsUpdate = true;
    }
  };
}

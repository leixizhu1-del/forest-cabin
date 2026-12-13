import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './noise.js';
import { heightAt, distToPath } from './terrain.js';
import { woodTextures, barkTextures, glowTexture, flowerAlphaTexture, fabricTexture } from './textures.js';

const flameVert = `
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
}
`;

const flameFrag = `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uSeed;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
float n2(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y);
}
float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*n2(p); p*=2.1; a*=0.5; } return s; }
void main(){
  vec2 uv = vUv;
  float t = uTime * 1.5 + uSeed;
  float w = fbm(vec2(uv.x*3.0, uv.y*2.4 - t*0.9));
  float taper = 1.0 - uv.y;
  float shape = smoothstep(0.0, 0.28, taper) * smoothstep(0.0, 0.35, 1.0 - abs(uv.x-0.5)*2.0);
  float flame = smoothstep(0.32, 0.72, w + shape*0.55);
  flame *= smoothstep(0.0, 0.22, uv.y) * (1.0 - smoothstep(0.62, 1.0, uv.y));
  vec3 c = mix(vec3(1.0,0.42,0.06), vec3(1.0,0.88,0.42), clamp(flame*1.25,0.0,1.0));
  c = mix(vec3(0.85,0.18,0.03), c, smoothstep(0.05,0.4,flame));
  float a = flame * (1.0 - uv.y*0.55);
  gl_FragColor = vec4(c, clamp(a,0.0,1.0));
}
`;

export function buildProps(scene, cabin) {
  const rng = mulberry32(777);
  const group = new THREE.Group();
  group.name = 'props';
  const glowTex = glowTexture(256);
  const woodTex = woodTextures({ seed: 41, planks: 4, tone: [118, 86, 56] });
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex.map, normalMap: woodTex.normalMap, roughness: 0.9, color: 0xb9a892 });
  const darkWood = new THREE.MeshStandardMaterial({ map: woodTex.map, normalMap: woodTex.normalMap, roughness: 0.88, color: 0x8c7c68 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.45, metalness: 0.7 });
  const clothTex = fabricTexture('#9c8f76');

  const add = (geo, mat, x, y, z, ry, parent) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (ry) m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true;
    (parent || group).add(m);
    return m;
  };

  /* ---------- 营火 ---------- */
  const fire = new THREE.Group();
  fire.position.set(-3.6, heightAt(-3.6, 7.4), 7.4);
  group.add(fire);
  const stoneGeo = new THREE.IcosahedronGeometry(0.24, 1);
  {
    const p = stoneGeo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      v.multiplyScalar(0.85 + ((i * 37) % 100) / 260);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    stoneGeo.computeVertexNormals();
  }
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6f6c64, roughness: 0.95 });
  const ringGeo = new THREE.TorusGeometry(0.78, 0.2, 7, 14);
  const ring = new THREE.Mesh(ringGeo, stoneMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.12;
  ring.castShadow = true; ring.receiveShadow = true;
  fire.add(ring);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    const s = 0.9 + rng() * 0.4;
    const st = new THREE.Mesh(stoneGeo, stoneMat);
    st.position.set(Math.cos(a) * 0.78 * s, 0.16 + rng() * 0.08, Math.sin(a) * 0.78 * s);
    st.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    st.scale.setScalar(0.8 + rng() * 0.5);
    st.castShadow = true; st.receiveShadow = true;
    fire.add(st);
  }
  // 柴火
  const firewood = new THREE.CylinderGeometry(0.075, 0.085, 1.05, 7, 1);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const log = new THREE.Mesh(firewood, darkWood);
    log.position.set(Math.cos(a) * 0.2, 0.22, Math.sin(a) * 0.2);
    log.rotation.set(Math.PI / 2 - 0.5, a, 0);
    log.castShadow = true;
    fire.add(log);
  }
  // 火焰
  const flameUniforms = { uTime: { value: 0 }, uSeed: { value: 0 } };
  const flameMat = new THREE.ShaderMaterial({
    uniforms: flameUniforms,
    vertexShader: flameVert,
    fragmentShader: flameFrag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  const flames = [];
  for (let i = 0; i < 3; i++) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 1.25), flameMat);
    pl.position.y = 0.62;
    pl.rotation.y = (i / 3) * Math.PI;
    pl.renderOrder = 5;
    fire.add(pl);
    flames.push(pl);
  }
  const fireLight = new THREE.PointLight(0xff7a2a, 6.5, 11, 2.0);
  fireLight.position.set(0, 0.75, 0);
  fire.add(fireLight);
  const fireGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xff9a42, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false
  }));
  fireGlow.scale.setScalar(3.2);
  fireGlow.position.y = 0.5;
  fire.add(fireGlow);
  // 三脚架与铁壶
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 2.1, 6, 1), ironMat);
    pole.position.set(Math.cos(a) * 0.75, 1.05, Math.sin(a) * 0.75);
    pole.rotation.set(Math.sin(a) * 0.36, 0, -Math.cos(a) * 0.36);
    pole.castShadow = true;
    fire.add(pole);
  }
  const kettle = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), ironMat);
  kettle.position.set(0, 0.78, 0);
  kettle.scale.set(1, 0.85, 1);
  kettle.castShadow = true;
  fire.add(kettle);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.01, 6, 12), ironMat);
  hook.position.set(0, 1.0, 0);
  fire.add(hook);

  // 火星
  const emberCount = 90;
  const emberPos = new Float32Array(emberCount * 3);
  const emberSeed = new Float32Array(emberCount);
  for (let i = 0; i < emberCount; i++) {
    emberPos[i * 3] = (rng() - 0.5) * 0.5;
    emberPos[i * 3 + 1] = rng() * 2.6;
    emberPos[i * 3 + 2] = (rng() - 0.5) * 0.5;
    emberSeed[i] = rng();
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  emberGeo.setAttribute('aSeed', new THREE.BufferAttribute(emberSeed, 1));
  const emberUniforms = { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xffb257) }, uSize: { value: 26 } };
  const emberMat = new THREE.ShaderMaterial({
    uniforms: emberUniforms,
    vertexShader: `
      attribute float aSeed;
      uniform float uTime; uniform float uSize;
      varying float vFade;
      void main(){
        vec3 p = position;
        float life = mod(uTime * (0.28 + aSeed*0.3) + aSeed*10.0, 3.0);
        p.y = mod(p.y + uTime*0.55*(0.6+aSeed*0.8), 2.8);
        p.x += sin(uTime*1.4 + aSeed*30.0)*0.28 + life*0.12;
        p.z += cos(uTime*1.1 + aSeed*22.0)*0.28;
        vFade = 1.0 - life/3.0;
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * (0.4 + aSeed*0.6) / max(0.001, -mv.z);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor; varying float vFade;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float a = smoothstep(0.5, 0.0, d) * vFade;
        gl_FragColor = vec4(uColor, a*0.9);
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.position.copy(fire.position);
  group.add(embers);

  /* ---------- 小径石板 ---------- */
  const stoneMat2 = new THREE.MeshStandardMaterial({ color: 0x8d8a80, roughness: 0.93 });
  for (let i = 0; i < 46; i++) {
    const t = i / 46;
    const ang = Math.sin(t * 3.1) * 0.4;
    const px = Math.sin(t * 2.6) * 1.7 + 0.2;
    const pz = 7.2 + t * 42;
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.26 + rng() * 0.12, 0.3 + rng() * 0.12, 0.09, 7, 1), stoneMat2);
    st.position.set(px + (rng() - 0.5) * 0.4, heightAt(px, pz) + 0.03, pz);
    st.rotation.set((rng() - 0.5) * 0.2, rng() * 3, (rng() - 0.5) * 0.2);
    st.scale.set(1, 1, 0.72 + rng() * 0.5);
    st.receiveShadow = true;
    st.castShadow = true;
    group.add(st);
  }

  /* ---------- 灯柱 ---------- */
  const lanternGlows = [];
  for (const t of [0.18, 0.42, 0.66, 0.88]) {
    const px = Math.sin(t * 2.6) * 1.9 + 1.35;
    const pz = 7.2 + t * 42;
    const g = new THREE.Group();
    g.position.set(px, heightAt(px, pz), pz);
    g.rotation.y = rng() * 3;
    group.add(g);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 2.35, 8, 1), darkWood);
    post.position.y = 1.17;
    post.castShadow = true;
    g.add(post);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.06), darkWood);
    arm.position.set(0.18, 2.3, 0);
    g.add(arm);
    const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.24, 6, 1), new THREE.MeshStandardMaterial({
      color: 0x3a3226, roughness: 0.1, transparent: true, opacity: 0.62, emissive: 0xffb066, emissiveIntensity: 2.4
    }));
    lampBody.position.set(0.36, 2.14, 0);
    g.add(lampBody);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.12, 6), ironMat);
    cap.position.set(0.36, 2.31, 0);
    g.add(cap);
    const pl = new THREE.PointLight(0xffb877, 3.2, 6.5, 2.0);
    pl.position.set(0.36, 2.12, 0);
    g.add(pl);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffc27a, transparent: true, opacity: 0.45,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    sp.position.set(0.36, 2.14, 0);
    sp.scale.setScalar(1.4);
    g.add(sp);
    lanternGlows.push(sp);
  }

  /* ---------- 篱笆 ---------- */
  {
    const postGeo = new THREE.CylinderGeometry(0.075, 0.095, 1.15, 7, 1);
    const railGeo = new THREE.BoxGeometry(1.55, 0.08, 0.05);
    const n = 26;
    for (let i = 0; i < n; i++) {
      const a = -0.75 + (i / (n - 1)) * 4.0;
      const r = 11.6 + Math.sin(i * 0.8) * 0.5;
      const px = Math.cos(a) * r, pz = Math.sin(a) * r * 0.78 + 1.2;
      if (Math.hypot(px, pz) < 9) continue;
      const p = new THREE.Mesh(postGeo, darkWood);
      p.position.set(px, heightAt(px, pz) + 0.52, pz);
      p.rotation.y = a;
      p.castShadow = true;
      group.add(p);
      if (i < n - 1) {
        const a2 = -0.75 + ((i + 1) / (n - 1)) * 4.0;
        const r2 = 11.6 + Math.sin((i + 1) * 0.8) * 0.5;
        const qx = Math.cos(a2) * r2, qz = Math.sin(a2) * r2 * 0.78 + 1.2;
        const len = Math.hypot(qx - px, qz - pz);
        for (const ry of [0.72, 0.34]) {
          const rail = new THREE.Mesh(railGeo, darkWood);
          rail.position.set((px + qx) / 2, heightAt(px, pz) + ry, (pz + qz) / 2);
          rail.rotation.y = -Math.atan2(qz - pz, qx - px);
          rail.scale.x = len / 1.55;
          rail.castShadow = true;
          group.add(rail);
        }
      }
    }
  }

  /* ---------- 晾衣绳 ---------- */
  {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 3.6, 6, 1), new THREE.MeshStandardMaterial({ color: 0x9a8a6c, roughness: 1 }));
    rope.rotation.z = Math.PI / 2;
    rope.position.set(6.8, 1.65, 5.4);
    rope.rotation.y = 0.5;
    group.add(rope);
    const clothMats = ['#a8b3bd', '#b5927a', '#8f9c7a'].map((c) => new THREE.MeshStandardMaterial({ map: fabricTexture(c).map, side: THREE.DoubleSide, roughness: 0.96 }));
    for (let i = 0; i < 3; i++) {
      const w = 0.62 + rng() * 0.2, h = 0.8 + rng() * 0.35;
      const cl = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 6, 6), clothMats[i]);
      cl.position.set(6.8 + Math.cos(0.5) * (-1.3 + i * 1.2), 1.65 - h / 2 - 0.04, 5.4 + Math.sin(0.5) * (-1.3 + i * 1.2) * -1);
      cl.rotation.y = 0.5;
      cl.userData.phase = i * 1.7;
      cl.userData.base = cl.position.clone();
      group.add(cl);
    }
  }

  /* ---------- 鸟屋 ---------- */
  {
    const bh = new THREE.Group();
    bh.position.set(-4.9, 2.55, -2.6);
    group.add(bh);
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.5, 0.36, 1, 0.03), woodMat);
    bh.add(body);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.24, 4), darkWood);
    roof.position.y = 0.36;
    roof.rotation.y = Math.PI / 4;
    bh.add(roof);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.075, 12), new THREE.MeshBasicMaterial({ color: 0x0b0a08 }));
    hole.position.set(0, 0.02, 0.181);
    bh.add(hole);
    const perch = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 6, 1), darkWood);
    perch.rotation.z = Math.PI / 2;
    perch.position.set(0, -0.16, 0.19);
    bh.add(perch);
  }

  /* ---------- 吊绳秋千 ---------- */
  {
    const sw = new THREE.Group();
    sw.position.set(8.6, heightAt(8.6, 8.4), 8.4);
    group.add(sw);
    const seat = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.08, 0.24, 1, 0.02), woodMat);
    seat.position.y = 0.55;
    seat.castShadow = true;
    sw.add(seat);
    for (const rx of [-0.28, 0.28]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.5, 5, 1), new THREE.MeshStandardMaterial({ color: 0x9a8a6c, roughness: 1 }));
      r.position.set(rx, 1.3, 0);
      r.rotation.z = -rx * 0.16;
      sw.add(r);
    }
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 2.4, 7, 1), darkWood);
    branch.rotation.z = Math.PI / 2 + 0.12;
    branch.position.y = 2.05;
    branch.castShadow = true;
    sw.add(branch);
    sw.userData.swing = true;
  }

  /* ---------- 手推车 ---------- */
  {
    const cart = new THREE.Group();
    cart.position.set(5.6, heightAt(5.6, 4.2), 4.2);
    cart.rotation.y = -0.7;
    group.add(cart);
    const bed = new THREE.Mesh(new RoundedBoxGeometry(1.25, 0.42, 0.85, 1, 0.03), woodMat);
    bed.position.y = 0.55;
    bed.castShadow = true;
    cart.add(bed);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.3, 6, 1), darkWood);
    handle.rotation.set(0, 0, Math.PI / 2 - 0.28);
    handle.position.set(0.2, 0.82, 0.36);
    cart.add(handle);
    const handle2 = handle.clone();
    handle2.position.z = -0.36;
    cart.add(handle2);
    for (const [wx, wz] of [[-0.35, 0.46], [-0.35, -0.46]]) {
      const wheel = new THREE.Group();
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.055, 8, 18), darkWood);
      rim.rotation.y = Math.PI / 2;
      wheel.add(rim);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 8), darkWood);
      hub.rotation.z = Math.PI / 2;
      wheel.add(hub);
      for (let s = 0; s < 8; s++) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.028, 0.028), darkWood);
        sp.rotation.x = (s / 8) * Math.PI;
        wheel.add(sp);
      }
      wheel.position.set(wx, 0.33, wz);
      wheel.castShadow = true;
      cart.add(wheel);
    }
  }

  /* ---------- 长凳 ---------- */
  {
    const bench = new THREE.Group();
    bench.position.set(4.9, heightAt(4.9, 3.4), 3.4);
    bench.rotation.y = -0.5;
    group.add(bench);
    const seat = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.08, 0.42, 1, 0.02), woodMat);
    seat.position.y = 0.46;
    seat.castShadow = true;
    bench.add(seat);
    const back = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.4, 0.06, 1, 0.02), woodMat);
    back.position.set(0, 0.72, -0.2);
    back.rotation.x = -0.18;
    bench.add(back);
    for (const lx of [-0.72, 0.72]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.46, 0.36), darkWood);
      leg.position.set(lx, 0.23, 0);
      leg.castShadow = true;
      bench.add(leg);
    }
  }

  /* ---------- 树桩与斧子 ---------- */
  {
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.72, 12, 1), darkWood);
    stump.position.set(3.55, heightAt(3.55, 1.8) + 0.3, 1.8);
    stump.castShadow = true; stump.receiveShadow = true;
    group.add(stump);
    const axe = new THREE.Group();
    axe.position.set(3.55, heightAt(3.55, 1.8) + 0.62, 1.8);
    axe.rotation.set(0, 0.4, -1.1);
    group.add(axe);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.62, 6, 1), woodMat);
    axe.add(handle);
    const head = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.16, 0.2, 1, 0.02), ironMat);
    head.position.y = 0.3;
    axe.add(head);
  }

  /* ---------- 花丛 ---------- */
  {
    const flowerTex = flowerAlphaTexture(128);
    const flowerMat = new THREE.MeshStandardMaterial({ map: flowerTex, color: 0x9c9689, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.95 });
    const patches = [[3.9, 2.6], [-4.6, 5.2], [5.6, 6.4], [-2.2, 10.2], [7.4, -1.2], [-6.8, 1.4]];
    for (const [fx, fz] of patches) {
      const count = 12 + Math.floor(rng() * 14);
      const geo = new THREE.PlaneGeometry(0.26, 0.26);
      const im = new THREE.InstancedMesh(geo, flowerMat, count);
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < count; i++) {
        const a = rng() * 6.28, r = rng() * 1.5;
        const px = fx + Math.cos(a) * r, pz = fz + Math.sin(a) * r;
        m4.makeRotationY(rng() * 3.14);
        m4.setPosition(px, heightAt(px, pz) + 0.24 + rng() * 0.16, pz);
        im.setMatrixAt(i, m4);
      }
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = false;
      group.add(im);
    }
  }

  scene.add(group);

  return {
    group, fire, fireLight, flames, flameUniforms, emberUniforms, emberMat,
    lanternGlows, fireGlow,
    firePos: fire.position.clone()
  };
}

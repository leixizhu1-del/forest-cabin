import * as THREE from 'three';
import { mulberry32 } from './noise.js';
import { heightAt } from './terrain.js';
import { glowTexture } from './textures.js';

export function buildWildlife(scene) {
  const rng = mulberry32(31337);
  const group = new THREE.Group();
  group.name = 'wildlife';

  /* ---------- 鹿 ---------- */
  const deer = new THREE.Group();
  const deerMat = new THREE.MeshStandardMaterial({ color: 0x8a6544, roughness: 0.88 });
  const deerLight = new THREE.MeshStandardMaterial({ color: 0xd9c7ae, roughness: 0.9 });
  const bodyGeo = new THREE.CapsuleGeometry(0.32, 0.86, 6, 12);
  bodyGeo.rotateZ(Math.PI / 2);
  const body = new THREE.Mesh(bodyGeo, deerMat);
  body.position.y = 1.06;
  body.scale.set(1, 1, 0.82);
  body.castShadow = true;
  deer.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.62, 8, 1), deerMat);
  neck.position.set(0, 1.42, 0.52);
  neck.rotation.x = 0.72;
  neck.castShadow = true;
  deer.add(neck);
  const head = new THREE.Group();
  head.position.set(0, 1.66, 0.78);
  deer.add(head);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.2, 0.36), deerMat);
  skull.castShadow = true;
  head.add(skull);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.18), deerLight);
  snout.position.set(0, -0.04, 0.24);
  head.add(snout);
  for (const ex of [-0.11, 0.11]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.19, 6), deerMat);
    ear.position.set(ex, 0.16, -0.05);
    ear.rotation.set(-0.3, 0, ex > 0 ? -0.5 : 0.5);
    head.add(ear);
  }
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x120d08, roughness: 0.25 });
  for (const ex of [-0.09, 0.09]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMat);
    eye.position.set(ex, 0.03, 0.14);
    head.add(eye);
  }
  const legGeo = new THREE.CylinderGeometry(0.055, 0.04, 0.95, 6, 1);
  const legs = [];
  for (const [lx, lz] of [[-0.2, 0.26], [0.2, 0.26], [-0.2, -0.3], [0.2, -0.3]]) {
    const leg = new THREE.Mesh(legGeo, deerMat);
    leg.position.set(lx, 0.48, lz);
    leg.castShadow = true;
    deer.add(leg);
    legs.push(leg);
  }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 6), deerLight);
  tail.position.set(0, 1.22, -0.5);
  tail.rotation.x = -0.9;
  deer.add(tail);
  // 鹿角
  const antlerMat = new THREE.MeshStandardMaterial({ color: 0x6b563e, roughness: 0.9 });
  for (const ax of [-0.09, 0.09]) {
    const a = new THREE.Group();
    a.position.set(ax, 0.14, -0.02);
    head.add(a);
    const main = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, 0.52, 5, 1), antlerMat);
    main.position.set(ax > 0 ? 0.06 : -0.06, 0.26, -0.05);
    main.rotation.z = ax > 0 ? -0.45 : 0.45;
    a.add(main);
    for (let i = 0; i < 2; i++) {
      const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.26, 5, 1), antlerMat);
      tine.position.set(ax > 0 ? 0.1 : -0.1, 0.34 + i * 0.12, 0.02);
      tine.rotation.z = ax > 0 ? -0.9 : 0.9;
      a.add(tine);
    }
  }
  const deerStart = new THREE.Vector3(-9.5, 0, -6.5);
  deer.position.set(deerStart.x, heightAt(deerStart.x, deerStart.z), deerStart.z);
  deer.rotation.y = 0.8;
  group.add(deer);

  /* ---------- 鸟群 ---------- */
  const birds = new THREE.Group();
  const birdMat = new THREE.MeshStandardMaterial({ color: 0x2e2a26, roughness: 0.8, side: THREE.DoubleSide });
  const birdsList = [];
  for (let i = 0; i < 14; i++) {
    const b = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), birdMat);
    body.scale.set(1.6, 0.8, 0.8);
    b.add(body);
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      0, 0, 0, 0.34, 0, -0.08, 0, 0, 0.26
    ]), 3));
    wingGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    const wl = new THREE.Mesh(wingGeo, birdMat);
    const wr = new THREE.Mesh(wingGeo.clone(), birdMat);
    wr.scale.x = -1;
    b.add(wl, wr);
    b.userData = { wl, wr, phase: rng() * 6.28, speed: 0.16 + rng() * 0.1, radius: 16 + rng() * 26, height: 14 + rng() * 12, offset: rng() * 6.28 };
    birds.add(b);
    birdsList.push(b);
  }
  group.add(birds);

  /* ---------- 蝴蝶 ---------- */
  const butterflyMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, side: THREE.DoubleSide, transparent: true, opacity: 0.92 });
  const butterflies = [];
  for (let i = 0; i < 10; i++) {
    const b = new THREE.Group();
    const wg = new THREE.PlaneGeometry(0.13, 0.1);
    wg.translate(0.065, 0, 0);
    const l = new THREE.Mesh(wg, butterflyMat);
    const r = new THREE.Mesh(wg.clone(), butterflyMat);
    r.scale.x = -1;
    b.add(l, r);
    b.userData = {
      l, r, phase: rng() * 6.28,
      cx: 2 + rng() * 7, cz: -1 + rng() * 9,
      radius: 0.7 + rng() * 1.6, speed: 0.5 + rng() * 0.7, y: 0.7 + rng() * 1.1
    };
    group.add(b);
    butterflies.push(b);
  }

  /* ---------- 萤火虫 ---------- */
  const fireflyCount = 320;
  const ffPos = new Float32Array(fireflyCount * 3);
  const ffSeed = new Float32Array(fireflyCount);
  for (let i = 0; i < fireflyCount; i++) {
    const a = rng() * 6.28, r = 3 + Math.pow(rng(), 0.6) * 40;
    ffPos[i * 3] = Math.cos(a) * r;
    ffPos[i * 3 + 1] = heightAt(ffPos[i * 3], ffPos[i * 3 + 2]) + 0.4 + rng() * 2.6;
    ffPos[i * 3 + 2] = Math.sin(a) * r;
    ffSeed[i] = rng();
  }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  ffGeo.setAttribute('aSeed', new THREE.BufferAttribute(ffSeed, 1));
  const ffUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uSize: { value: 42 },
    uCam: { value: new THREE.Vector3() }
  };
  const ffMat = new THREE.ShaderMaterial({
    uniforms: ffUniforms,
    vertexShader: `
      attribute float aSeed;
      uniform float uTime; uniform float uSize; uniform vec3 uCam;
      varying float vGlow;
      void main(){
        vec3 p = position;
        float s = aSeed * 6.2831;
        p.x += sin(uTime*0.42 + s)*1.6 + sin(uTime*1.13 + s*2.0)*0.5;
        p.y += sin(uTime*0.66 + s*1.7)*0.55;
        p.z += cos(uTime*0.37 + s*0.9)*1.6 + cos(uTime*0.97 + s)*0.45;
        float dist = distance(p, uCam);
        float near = 1.0 - smoothstep(2.0, 9.0, dist);
        float pulse = 0.45 + 0.55*sin(uTime*2.1 + aSeed*30.0);
        vGlow = pulse * (0.5 + near*0.9);
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * (0.55 + aSeed*0.5) * (1.0 + near) / max(0.001, -mv.z);
      }
    `,
    fragmentShader: `
      varying float vGlow;
      uniform float uNight;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float core = smoothstep(0.22, 0.0, d);
        float halo = smoothstep(0.5, 0.05, d) * 0.4;
        vec3 col = mix(vec3(0.75,1.0,0.55), vec3(1.0,0.92,0.6), core);
        float a = (core + halo) * vGlow * uNight;
        if(a < 0.01) discard;
        gl_FragColor = vec4(col * (1.0 + core*1.4), a);
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const fireflies = new THREE.Points(ffGeo, ffMat);
  group.add(fireflies);

  scene.add(group);

  const deerState = { waypoints: [], target: new THREE.Vector3(), wait: 0, phase: 'graze' };
  const wp = [[-9.5, -6.5], [-13, -2], [-8, 3], [-3, 6.5], [4, 9], [8, 4], [2, -4]];
  for (const [x, z] of wp) deerState.waypoints.push(new THREE.Vector3(x, heightAt(x, z), z));

  return {
    group, deer, deerHead: head, deerLegs: legs, deerState, birdsList, butterflies,
    fireflies, ffUniforms, ffMat,
    update(t, dt, camera, nightAmount) {
      // 鹿：简单状态机
      deerState.wait -= dt;
      if (deerState.wait <= 0) {
        deerState.wait = 3.5 + Math.random() * 5;
        deerState.phase = Math.random() < 0.45 ? 'graze' : 'walk';
        if (deerState.phase === 'walk') {
          const i = Math.floor(Math.random() * deerState.waypoints.length);
          deerState.target.copy(deerState.waypoints[i]);
        }
      }
      const dp = deer.position;
      const to = deerState.target.clone().sub(dp);
      to.y = 0;
      const d = to.length();
      if (deerState.phase === 'walk' && d > 0.6) {
        to.normalize();
        dp.addScaledVector(to, dt * 1.05);
        const want = Math.atan2(to.x, to.z);
        let diff = want - deer.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        deer.rotation.y += diff * dt * 2.2;
        for (let i = 0; i < 4; i++) {
          legs[i].rotation.x = Math.sin(t * 5.5 + i * 1.7) * 0.42;
        }
        deer.position.y = heightAt(dp.x, dp.z);
      } else {
        for (let i = 0; i < 4; i++) legs[i].rotation.x *= 0.9;
        if (deerState.phase === 'graze') {
          head.rotation.x = 0.55 + Math.sin(t * 0.9) * 0.12;
          neck.rotation.x = 0.72 + Math.sin(t * 0.9) * 0.06;
        } else {
          head.rotation.x *= 0.94;
          neck.rotation.x = 0.72;
        }
        // 玩家靠近时抬头
        const dist = camera.position.distanceTo(deer.position);
        if (dist < 9) {
          const look = camera.position.clone().sub(deer.position);
          deer.rotation.y = Math.atan2(look.x, look.z);
          head.rotation.x = -0.12;
        }
      }
      // 鸟群
      for (const b of birdsList) {
        const u = b.userData;
        const a = u.offset + t * u.speed;
        b.position.set(Math.cos(a) * u.radius, u.height + Math.sin(a * 2.3) * 1.2, Math.sin(a) * u.radius);
        b.rotation.y = -a;
        const flap = Math.sin(t * 11 + u.phase);
        u.wl.rotation.z = flap * 0.85;
        u.wr.rotation.z = -flap * 0.85;
        u.wl.rotation.y = flap > 0 ? -0.25 : 0.15;
        u.wr.rotation.y = flap > 0 ? 0.25 : -0.15;
      }
      // 蝴蝶
      for (const b of butterflies) {
        const u = b.userData;
        const a = t * u.speed + u.phase;
        const x = u.cx + Math.cos(a * 1.3) * u.radius;
        const z = u.cz + Math.sin(a) * u.radius;
        b.position.set(x, heightAt(x, z) + u.y + Math.sin(a * 2.1) * 0.22, z);
        b.rotation.y = -a * 1.3 - Math.PI / 2;
        const flap = Math.sin(t * 16 + u.phase);
        u.l.rotation.y = flap * 1.1;
        u.r.rotation.y = -flap * 1.1;
      }
      ffUniforms.uTime.value = t;
      ffUniforms.uNight.value = nightAmount;
      ffUniforms.uCam.value.copy(camera.position);
    }
  };
}

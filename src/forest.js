import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, fbm2, clamp } from './noise.js';
import { heightAt, distToPath } from './terrain.js';
import { barkTextures, bladeAlphaTexture, fernAlphaTexture } from './textures.js';
import { applyWind } from './wind.js';

export const treeColliders = [];

function displacedIco(radius, detail, amp, seed, colorTop, colorBottom) {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  const colors = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(colorTop), cBot = new THREE.Color(colorBottom);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = fbm2(v.x * 1.5 + seed * 13, v.z * 1.5 + v.y * 0.8, 3, seed * 7 + 3);
    const n2 = fbm2(v.x * 4.2 + seed, v.z * 4.2 + v.y * 2.1, 2, seed * 3 + 11);
    const scale = 1 + (n - 0.5) * amp + (n2 - 0.5) * amp * 0.35;
    v.multiplyScalar(scale);
    pos.setXYZ(i, v.x, v.y, v.z);
    const t = clamp((v.y / radius) * 0.5 + 0.5, 0, 1);
    tmp.copy(cBot).lerp(cTop, Math.pow(t, 0.8));
    const shade = 0.82 + n * 0.36;
    colors[i * 3] = tmp.r * shade; colors[i * 3 + 1] = tmp.g * shade; colors[i * 3 + 2] = tmp.b * shade;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function tintGeometry(geo, top, bottom, seed) {
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(top), cBot = new THREE.Color(bottom);
  const tmp = new THREE.Color();
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); if (y < minY) minY = y; if (y > maxY) maxY = y; }
  for (let i = 0; i < pos.count; i++) {
    const t = clamp((pos.getY(i) - minY) / Math.max(0.0001, maxY - minY), 0, 1);
    tmp.copy(cBot).lerp(cTop, Math.pow(t, 0.75));
    const n = 0.85 + fbm2(pos.getX(i) * 2.2 + seed, pos.getZ(i) * 2.2, 2, seed) * 0.4;
    colors[i * 3] = tmp.r * n; colors[i * 3 + 1] = tmp.g * n; colors[i * 3 + 2] = tmp.b * n;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function crossedQuads(w, h, count = 3) {
  const parts = [];
  for (let k = 0; k < count; k++) {
    const g = new THREE.PlaneGeometry(w, h, 1, 1);
    g.translate(0, h / 2, 0);
    g.rotateY((k / count) * Math.PI);
    parts.push(g);
  }
  const merged = mergeGeometries(parts);
  merged.userData.height = h;
  return merged;
}

// 初始机位：需要一块干净的视野
export const START_VIEW = { x: -6.4, z: 16.4 };

export function buildForest(scene, quality) {
  const rng = mulberry32(20240613);
  const blocked = (x, z, r) => Math.hypot(x - START_VIEW.x, z - START_VIEW.z) < r;
  const bark = barkTextures(512);
  bark.map.repeat.set(2, 3);
  bark.normalMap.repeat.set(2, 3);

  const barkMat = new THREE.MeshStandardMaterial({
    map: bark.map, normalMap: bark.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.94, metalness: 0.0, color: 0xa89b8c
  });
  const birchBark = barkTextures(512);
  birchBark.map.repeat.set(1.6, 3.4);
  const birchMat = new THREE.MeshStandardMaterial({
    map: birchBark.map, normalMap: birchBark.normalMap,
    roughness: 0.78, metalness: 0.0, color: 0xe6e2d8
  });

  /* ---------- 布点 ---------- */
  const spots = [];
  const cell = 4.2;
  const grid = new Map();
  const key = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
  let tries = 0;
  while (spots.length < quality.trees && tries < quality.trees * 26) {
    tries++;
    const ang = rng() * Math.PI * 2;
    const rad = 16 + Math.pow(rng(), 0.62) * 74;
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
    if (distToPath(x, z) < 4.4) continue;
    const dc = Math.hypot(x, z);
    if (dc < 15.5) continue;
    let ok = true;
    for (let ox = -1; ox <= 1 && ok; ox++) {
      for (let oz = -1; oz <= 1 && ok; oz++) {
        const arr = grid.get(Math.floor(x / cell) + ox + ',' + Math.floor(z / cell) + oz);
        if (!arr) continue;
        for (const s of arr) {
          const d = Math.hypot(s.x - x, s.z - z);
          if (d < s.gap) { ok = false; break; }
        }
      }
    }
    if (!ok) continue;
    const density = clamp((rad - 15) / 50, 0, 1);
    const r = rng();
    let type, scale, gap;
    if (r < 0.46) { type = 'pine'; scale = 0.85 + rng() * 0.75; gap = 3.4; }
    else if (r < 0.66) { type = 'birch'; scale = 0.8 + rng() * 0.5; gap = 2.9; }
    else if (r < 0.78) { type = 'snag'; scale = 0.7 + rng() * 0.6; gap = 3.2; }
    else { type = 'broad'; scale = 0.9 + rng() * 0.7; gap = 4.3; }
    const spot = { x, z, type, scale, rot: rng() * Math.PI * 2, gap, density };
    spots.push(spot);
    const k = key(x, z);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(spot);
  }

  /* ---------- 树几何 ---------- */
  const pineCanopy = [];
  for (let v = 0; v < 3; v++) {
    const parts = [];
    const tiers = 6;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const r = 2.5 * (1 - t * 0.78) * (v ? 1.12 : 1);
      const h = 2.5 * (v ? 1.08 : 1);
      const g = new THREE.ConeGeometry(r, h, 9, 1);
      g.translate(0, 1.8 + t * 8.4, 0);
      g.rotateY(i * 0.7 + v);
      parts.push(g);
    }
    const merged = mergeGeometries(parts);
    pineCanopy.push(tintGeometry(merged, 0x4c7a45, 0x1d3a22, 11 + v));
    merged.userData.tilt = 0.02 + v * 0.015;
  }
  const pineTrunk = new THREE.CylinderGeometry(0.13, 0.34, 11.5, 8, 1);
  pineTrunk.translate(0, 5.6, 0);

  const broadCanopy = [];
  for (let v = 0; v < 4; v++) {
    const parts = [];
    const blobs = 4 + (v % 3);
    for (let i = 0; i < blobs; i++) {
      const a = (i / blobs) * Math.PI * 2 + v * 1.3;
      const rad = 1.5 + (i % 2) * 0.55;
      const g = displacedIco(rad, 1, 0.44, 40 + v * 9 + i * 3, 0x6f9a4e, 0x27401f);
      const dist = 1.0 + (i % 2) * 0.55;
      g.translate(Math.cos(a) * dist, 0.1 + (i % 3) * 0.42, Math.sin(a) * dist);
      parts.push(g);
    }
    const merged = mergeGeometries(parts);
    broadCanopy.push(tintGeometry(merged, 0x7aa24f, 0x24391d, 30 + v));
  }
  const broadTrunkParts = [];
  {
    const t = new THREE.CylinderGeometry(0.19, 0.42, 7.2, 9, 1);
    t.translate(0, 3.6, 0);
    broadTrunkParts.push(t);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.7;
      const b = new THREE.CylinderGeometry(0.07, 0.14, 3.0, 6, 1);
      b.rotateZ(0.55);
      b.rotateY(a);
      b.translate(Math.cos(a) * 1.1, 6.4, Math.sin(a) * 1.1);
      broadTrunkParts.push(b);
    }
  }
  const broadTrunk = mergeGeometries(broadTrunkParts);

  const birchCanopy = [];
  for (let v = 0; v < 2; v++) {
    const parts = [];
    for (let i = 0; i < 3; i++) {
      const g = displacedIco(1.25 + (i % 2) * 0.4, 1, 0.5, 70 + v * 5 + i, 0x9dbb63, 0x3a5426);
      const a = (i / 3) * Math.PI * 2 + v;
      g.translate(Math.cos(a) * 0.85, i * 0.45, Math.sin(a) * 0.85);
      parts.push(g);
    }
    const merged = mergeGeometries(parts);
    birchCanopy.push(tintGeometry(merged, 0xa3c06a, 0x3e5a28, 51 + v));
  }
  const birchTrunk = new THREE.CylinderGeometry(0.11, 0.22, 9.4, 7, 1);
  birchTrunk.translate(0, 4.7, 0);

  const needleMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.88, metalness: 0.0,
    side: THREE.DoubleSide, flatShading: false
  });
  applyWind(needleMat, { strength: 0.045, heightScale: 0.16, freq: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.82, metalness: 0.0, side: THREE.DoubleSide
  });
  applyWind(leafMat, { strength: 0.05, heightScale: 0.22, freq: 0.75 });

  const buckets = {
    pine: { canopy: pineCanopy, trunk: pineTrunk, canopyMat: needleMat, trunkMat: barkMat, variants: 3 },
    broad: { canopy: broadCanopy, trunk: broadTrunk, canopyMat: leafMat, trunkMat: barkMat, variants: 4 },
    birch: { canopy: birchCanopy, trunk: birchTrunk, canopyMat: leafMat, trunkMat: birchMat, variants: 2 }
  };

  const group = new THREE.Group();
  group.name = 'forest';
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const vpos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  for (const keyName of Object.keys(buckets)) {
    const b = buckets[keyName];
    for (let v = 0; v < b.variants; v++) {
      const list = spots.filter((s) => s.type === keyName).filter((_, i) => i % b.variants === v);
      if (!list.length) continue;
      const canopyMesh = new THREE.InstancedMesh(b.canopy[v], b.canopyMat, list.length);
      const trunkMesh = new THREE.InstancedMesh(b.trunk, b.trunkMat, list.length);
      canopyMesh.castShadow = true; canopyMesh.receiveShadow = true;
      trunkMesh.castShadow = true; trunkMesh.receiveShadow = true;
      const cTmp = new THREE.Color();
      list.forEach((s, i) => {
        const y = heightAt(s.x, s.z);
        vpos.set(s.x, y - 0.2, s.z);
        const tilt = keyName === 'pine' ? 0.035 : 0.018;
        q.setFromEuler(new THREE.Euler(
          Math.sin(s.rot * 2.3) * tilt,
          s.rot,
          Math.cos(s.rot * 1.7) * tilt
        ));
        const sc = s.scale * (0.92 + (i % 5) * 0.04);
        scl.set(sc * (0.95 + (i % 3) * 0.03), sc, sc * (0.95 + (i % 4) * 0.03));
        m4.compose(vpos, q, scl);
        canopyMesh.setMatrixAt(i, m4);
        trunkMesh.setMatrixAt(i, m4);
        cTmp.setHSL(0.24 + ((i * 37) % 100) / 400, 0.30 + ((i * 53) % 100) / 340, 0.42 + ((i * 29) % 100) / 360);
        canopyMesh.setColorAt(i, cTmp);
        if (keyName === 'birch') trunkMesh.setColorAt(i, new THREE.Color(0xffffff));
        else trunkMesh.setColorAt(i, new THREE.Color(0xffffff));
      });
      canopyMesh.instanceMatrix.needsUpdate = true;
      trunkMesh.instanceMatrix.needsUpdate = true;
      if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
      group.add(canopyMesh, trunkMesh);
    }
  }

  /* ---------- 枯木与树桩 ---------- */
  const snagMat = new THREE.MeshStandardMaterial({ map: bark.map, normalMap: bark.normalMap, roughness: 0.95, color: 0x9a8b7a });
  const snagGeo = new THREE.CylinderGeometry(0.12, 0.3, 8.2, 7, 1);
  snagGeo.translate(0, 4.1, 0);
  const snags = spots.filter((s) => s.type === 'snag');
  if (snags.length) {
    const m = new THREE.InstancedMesh(snagGeo, snagMat, snags.length);
    snags.forEach((s, i) => {
      vpos.set(s.x, heightAt(s.x, s.z) - 0.1, s.z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.rot);
      scl.set(s.scale * 0.8, s.scale, s.scale * 0.8);
      m4.compose(vpos, q, scl);
      m.setMatrixAt(i, m4);
    });
    m.castShadow = true; m.receiveShadow = true;
    m.instanceMatrix.needsUpdate = true;
    group.add(m);
  }

  /* ---------- 灌丛 ---------- */
  const bushGeo = displacedIco(1.0, 1, 0.5, 120, 0x587f3f, 0x243a1c);
  const bushMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  applyWind(bushMat, { strength: 0.03, heightScale: 0.5, freq: 1.1 });
  const bushCount = quality.bushes;
  const bushes = new THREE.InstancedMesh(bushGeo, bushMat, bushCount);
  bushes.castShadow = true; bushes.receiveShadow = true;
  {
    let n = 0, guard = 0;
    while (n < bushCount && guard < bushCount * 12) {
      guard++;
      const ang = rng() * Math.PI * 2;
      const rad = 8 + Math.pow(rng(), 0.7) * 70;
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      if (distToPath(x, z) < 2.6) continue;
      if (Math.hypot(x, z) < 7.5) continue;
      if (blocked(x, z, 4.2)) continue;
      vpos.set(x, heightAt(x, z) + 0.28, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * 6.28);
      const sc = 0.55 + rng() * 1.15;
      scl.set(sc, sc * (0.72 + rng() * 0.5), sc);
      m4.compose(vpos, q, scl);
      bushes.setMatrixAt(n, m4);
      const c = new THREE.Color().setHSL(0.22 + rng() * 0.08, 0.34 + rng() * 0.18, 0.26 + rng() * 0.16);
      bushes.setColorAt(n, c);
      n++;
    }
    bushes.count = n;
  }
  bushes.instanceMatrix.needsUpdate = true;
  if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  group.add(bushes);

  /* ---------- 蕨类 ---------- */
  const fernTex = fernAlphaTexture(256);
  const fernGeo = crossedQuads(1.5, 1.25, 2);
  const fernMat = new THREE.MeshStandardMaterial({
    map: fernTex, alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.85,
    color: 0x9fbf7a, depthWrite: true
  });
  applyWind(fernMat, { strength: 0.09, heightScale: 0.9, freq: 1.0 });
  const fernCount = quality.ferns;
  const ferns = new THREE.InstancedMesh(fernGeo, fernMat, fernCount);
  ferns.receiveShadow = true;
  {
    let n = 0, guard = 0;
    while (n < fernCount && guard < fernCount * 12) {
      guard++;
      const ang = rng() * Math.PI * 2;
      const rad = 6 + Math.pow(rng(), 0.75) * 62;
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      if (distToPath(x, z) < 1.9) continue;
      if (Math.hypot(x, z) < 5.5) continue;
      if (blocked(x, z, 3.4)) continue;
      vpos.set(x, heightAt(x, z) - 0.04, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * 6.28);
      const sc = 0.65 + rng() * 0.85;
      scl.set(sc, sc * (0.8 + rng() * 0.5), sc);
      m4.compose(vpos, q, scl);
      ferns.setMatrixAt(n, m4);
      ferns.setColorAt(n, new THREE.Color().setHSL(0.23 + rng() * 0.06, 0.36 + rng() * 0.18, 0.19 + rng() * 0.12));
      n++;
    }
    ferns.count = n;
  }
  ferns.instanceMatrix.needsUpdate = true;
  if (ferns.instanceColor) ferns.instanceColor.needsUpdate = true;
  group.add(ferns);

  /* ---------- 草丛 ---------- */
  const bladeTex = bladeAlphaTexture(256);
  const grassGeo = crossedQuads(0.8, 0.62, 3);
  const grassMat = new THREE.MeshStandardMaterial({
    map: bladeTex, alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.9,
    color: 0xffffff
  });
  applyWind(grassMat, { strength: 0.16, heightScale: 1.0, freq: 1.35 });
  const grassCount = quality.grass;
  const grass = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
  grass.receiveShadow = true;
  {
    let n = 0, guard = 0;
    while (n < grassCount && guard < grassCount * 9) {
      guard++;
      const ang = rng() * Math.PI * 2;
      const rad = 3.2 + Math.pow(rng(), 0.55) * 68;
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      const dp = distToPath(x, z);
      if (dp < 1.1) continue;
      if (blocked(x, z, 2.2)) continue;
      vpos.set(x, heightAt(x, z) - 0.05, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * 6.28);
      const sc = 0.55 + rng() * 1.0;
      scl.set(sc, sc * (0.7 + rng() * 0.8), sc);
      m4.compose(vpos, q, scl);
      grass.setMatrixAt(n, m4);
      const l = 0.15 + rng() * 0.13;
      grass.setColorAt(n, new THREE.Color().setHSL(0.22 + rng() * 0.05, 0.32 + rng() * 0.18, l));
      n++;
    }
    grass.count = n;
  }
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  group.add(grass);

  /* ---------- 石头与倒木 ---------- */
  const rockGeo = displacedIco(0.55, 1, 0.42, 210, 0x8d8b83, 0x53514b);
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, quality.rocks);
  {
    let n = 0, guard = 0;
    while (n < quality.rocks && guard < quality.rocks * 14) {
      guard++;
      const ang = rng() * Math.PI * 2;
      const rad = 5 + Math.pow(rng(), 0.7) * 66;
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      if (distToPath(x, z) < 1.6) continue;
      if (blocked(x, z, 3.0)) continue;
      vpos.set(x, heightAt(x, z) + 0.05, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * 6.28);
      const sc = 0.35 + rng() * 1.3;
      scl.set(sc, sc * (0.5 + rng() * 0.4), sc);
      m4.compose(vpos, q, scl);
      rocks.setMatrixAt(n, m4);
      rocks.setColorAt(n, new THREE.Color().setHSL(0.1, 0.06 + rng() * 0.06, 0.42 + rng() * 0.25));
      n++;
    }
    rocks.count = n;
  }
  rocks.castShadow = true; rocks.receiveShadow = true;
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  group.add(rocks);

  const logGeo = new THREE.CylinderGeometry(0.34, 0.4, 5.2, 9, 1);
  logGeo.rotateZ(Math.PI / 2);
  const logMat = new THREE.MeshStandardMaterial({ map: bark.map, normalMap: bark.normalMap, roughness: 0.95, color: 0x8e8272 });
  const logs = new THREE.InstancedMesh(logGeo, logMat, 16);
  for (let i = 0; i < 16; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 9 + rng() * 58;
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
    vpos.set(x, heightAt(x, z) + 0.32, z);
    q.setFromEuler(new THREE.Euler(rng() * 0.16 - 0.08, rng() * 6.28, rng() * 0.16 - 0.08));
    const sc = 0.7 + rng() * 0.8;
    scl.set(sc, sc, sc);
    m4.compose(vpos, q, scl);
    logs.setMatrixAt(i, m4);
  }
  logs.castShadow = true; logs.receiveShadow = true;
  logs.instanceMatrix.needsUpdate = true;
  group.add(logs);

  /* ---------- 树桩 ---------- */
  const stumpGeo = new THREE.CylinderGeometry(0.55, 0.68, 1.1, 10, 1);
  stumpGeo.translate(0, 0.55, 0);
  const stumpMat = new THREE.MeshStandardMaterial({ map: bark.map, normalMap: bark.normalMap, roughness: 0.95, color: 0x8a7c6a });
  const stumps = new THREE.InstancedMesh(stumpGeo, stumpMat, 12);
  for (let i = 0; i < 12; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 8 + rng() * 52;
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
    vpos.set(x, heightAt(x, z) - 0.05, z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * 6.28);
    scl.setScalar(0.8 + rng() * 0.8);
    m4.compose(vpos, q, scl);
    stumps.setMatrixAt(i, m4);
  }
  stumps.castShadow = true; stumps.receiveShadow = true;
  stumps.instanceMatrix.needsUpdate = true;
  group.add(stumps);

  /* ---------- 蘑菇 ---------- */
  const mushroomParts = [];
  {
    const cap = new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
    cap.scale(1, 0.75, 1);
    cap.translate(0, 0.2, 0);
    const stem = new THREE.CylinderGeometry(0.035, 0.05, 0.22, 7, 1);
    stem.translate(0, 0.11, 0);
    mushroomParts.push(cap, stem);
  }
  const mushroomGeo = mergeGeometries(mushroomParts);
  const mushroomMat = new THREE.MeshStandardMaterial({ color: 0x8a6249, roughness: 0.86 });
  const mushrooms = new THREE.InstancedMesh(mushroomGeo, mushroomMat, 70);
  {
    let n = 0, guard = 0;
    while (n < 70 && guard < 1400) {
      guard++;
      const ang = rng() * Math.PI * 2;
      const rad = 5 + Math.pow(rng(), 0.8) * 48;
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      if (distToPath(x, z) < 1.4) continue;
      if (blocked(x, z, 2.6)) continue;
      vpos.set(x, heightAt(x, z), z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * 6.28);
      const sc = 0.6 + rng() * 1.1;
      scl.set(sc, sc * (0.8 + rng() * 0.5), sc);
      m4.compose(vpos, q, scl);
      mushrooms.setMatrixAt(n, m4);
      n++;
    }
    mushrooms.count = n;
  }
  mushrooms.castShadow = true;
  mushrooms.instanceMatrix.needsUpdate = true;
  group.add(mushrooms);

  /* ---------- 碰撞体 ---------- */
  for (const s of spots) {
    treeColliders.push({ x: s.x, z: s.z, r: s.type === 'pine' ? 0.55 * s.scale : 0.45 * s.scale });
  }

  scene.add(group);
  return { group, spots };
}

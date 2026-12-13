import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { woodTextures, stoneTextures, shingleTextures, signTexture, glowTexture } from './textures.js';
import { heightAt } from './terrain.js';

const DEG = Math.PI / 180;

// 将带洞口的墙面切成矩形面板
function panelsFor(W, H, holes) {
  const xs = new Set([0, W]);
  holes.forEach((h) => { xs.add(h.x); xs.add(h.x + h.w); });
  const xb = Array.from(xs).sort((a, b) => a - b);
  const panels = [];
  for (let i = 0; i < xb.length - 1; i++) {
    const x0 = xb[i], x1 = xb[i + 1];
    const mid = (x0 + x1) / 2;
    const cover = holes.filter((h) => h.x < mid && h.x + h.w > mid);
    if (!cover.length) { panels.push({ x: x0, y: 0, w: x1 - x0, h: H }); continue; }
    const ys = new Set([0, H]);
    cover.forEach((h) => { ys.add(h.y); ys.add(h.y + h.h); });
    const yb = Array.from(ys).sort((a, b) => a - b);
    for (let j = 0; j < yb.length - 1; j++) {
      const y0 = yb[j], y1 = yb[j + 1];
      const ym = (y0 + y1) / 2;
      const blocked = cover.some((h) => h.y < ym && h.y + h.h > ym);
      if (!blocked) panels.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
  }
  return panels;
}

export function buildCabin(scene) {
  const group = new THREE.Group();
  group.name = 'cabin';

  const W = 7.4, D = 5.8, WALL_H = 2.95, T = 0.2;
  const FRONT_Z = D / 2;          // +Z 为门廊正立面
  const RIDGE_H = 4.62;
  const baseY = heightAt(0, 0);

  const wallTex = woodTextures({ seed: 3, planks: 7, tone: [132, 96, 62] });
  const trimTex = woodTextures({ seed: 15, planks: 2, tone: [96, 68, 46] });
  const floorTex = woodTextures({ seed: 22, planks: 9, tone: [120, 88, 58] });
  const stoneTex = stoneTextures(512);
  const roofTex = shingleTextures(512);

  wallTex.map.repeat.set(2.2, 1.3);
  wallTex.normalMap.repeat.set(2.2, 1.3);
  trimTex.map.repeat.set(1.4, 1.4);
  floorTex.map.repeat.set(2.4, 2.0);
  stoneTex.map.repeat.set(3.2, 1.1);
  stoneTex.normalMap.repeat.set(3.2, 1.1);
  roofTex.map.repeat.set(3.0, 2.4);
  roofTex.normalMap.repeat.set(3.0, 2.4);

  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex.map, normalMap: wallTex.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.88, metalness: 0.0, color: 0xc9b8a2
  });
  const trimMat = new THREE.MeshStandardMaterial({
    map: trimTex.map, normalMap: trimTex.normalMap, roughness: 0.8, color: 0xb8a894
  });
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex.map, normalMap: floorTex.normalMap, roughness: 0.72, color: 0xc0ab90
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex.map, normalMap: stoneTex.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.94, color: 0xb9b6ac
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofTex.map, normalMap: roofTex.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.9, color: 0xa8a29c
  });

  const add = (geo, mat, x, y, z, ry) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (ry) m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    return m;
  };

  /* ---------- 基座 ---------- */
  add(new RoundedBoxGeometry(W + 0.55, 0.62, D + 0.55, 2, 0.05), stoneMat, 0, 0.24, 0);
  add(new THREE.BoxGeometry(W + 0.2, 0.18, D + 0.2), floorMat, 0, 0.55, 0);

  /* ---------- 墙体 ---------- */
  // 正面（+Z）：门 + 两扇窗
  const frontHoles = [
    { x: 2.62, y: 0, w: 1.12, h: 2.16 },   // 门洞
    { x: 0.72, y: 1.06, w: 1.28, h: 1.24 }, // 左窗
    { x: 4.38, y: 1.06, w: 1.28, h: 1.24 }  // 右窗
  ];
  for (const p of panelsFor(W, WALL_H, frontHoles)) {
    add(new THREE.BoxGeometry(p.w, p.h, T), wallMat, p.x + p.w / 2 - W / 2, p.y + p.h / 2 + 0.62, FRONT_Z);
  }
  // 背面（-Z）：一扇窗
  const backHoles = [{ x: 2.6, y: 1.1, w: 1.3, h: 1.2 }];
  for (const p of panelsFor(W, WALL_H, backHoles)) {
    add(new THREE.BoxGeometry(p.w, p.h, T), wallMat, p.x + p.w / 2 - W / 2, p.y + p.h / 2 + 0.62, -FRONT_Z);
  }
  // 两侧（±X）：各一扇窗
  for (const side of [1, -1]) {
    const holes = [{ x: 2.0, y: 1.08, w: 1.2, h: 1.2 }];
    for (const p of panelsFor(D, WALL_H, holes)) {
      const g = new THREE.BoxGeometry(T, p.h, p.w);
      add(g, wallMat, side * W / 2, p.y + p.h / 2 + 0.62, -(p.x + p.w / 2) + D / 2);
    }
  }

  /* ---------- 山墙 ---------- */
  for (const side of [1, -1]) {
    const shape = new THREE.Shape();
    shape.moveTo(-D / 2, 0);
    shape.lineTo(D / 2, 0);
    shape.lineTo(0, RIDGE_H - WALL_H - 0.62);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false });
    g.translate(0, 0, -T / 2);
    const m = add(g, wallMat, side * W / 2, WALL_H + 0.62, 0);
    m.rotation.y = Math.PI / 2;
  }

  /* ---------- 屋顶 ---------- */
  const roofAngle = Math.atan2(RIDGE_H - WALL_H - 0.62, D / 2);
  const slopeLen = Math.hypot(D / 2 + 0.5, RIDGE_H - WALL_H - 0.62);
  for (const side of [1, -1]) {
    const g = new THREE.BoxGeometry(W + 1.0, 0.16, slopeLen);
    const m = add(g, roofMat, 0, 0, 0);
    const midY = (WALL_H + 0.62 + RIDGE_H) / 2 + 0.1;
    const midZ = side * (D / 4 + 0.14);
    m.position.set(0, midY, midZ);
    m.rotation.x = side * roofAngle;
  }
  // 屋脊
  add(new RoundedBoxGeometry(W + 1.1, 0.2, 0.36, 2, 0.06), roofMat, 0, RIDGE_H + 0.16, 0);
  // 封檐板
  for (const side of [1, -1]) {
    add(new THREE.BoxGeometry(W + 1.02, 0.26, 0.12), trimMat, 0, WALL_H + 0.56, side * (D / 2 + 0.5));
  }
  // 椽尾
  const rafterGeo = new THREE.BoxGeometry(0.12, 0.14, 0.9);
  for (let i = 0; i < 11; i++) {
    const x = -W / 2 + 0.35 + (i / 10) * (W - 0.7);
    for (const side of [1, -1]) {
      const m = add(rafterGeo, trimMat, x, WALL_H + 0.5, side * (D / 2 + 0.34));
      m.rotation.x = side * roofAngle;
    }
  }

  /* ---------- 烟囱 ---------- */
  const chim = new THREE.Group();
  chim.position.set(-2.35, 0, -1.35);
  group.add(chim);
  add(new THREE.BoxGeometry(1.05, 3.2, 0.95), stoneMat, -2.35, 2.6, -1.35);
  add(new THREE.BoxGeometry(1.26, 0.22, 1.16), stoneMat, -2.35, 4.3, -1.35);
  add(new THREE.BoxGeometry(0.95, 0.28, 0.85), stoneMat, -2.35, 4.55, -1.35);
  const smokeOrigin = new THREE.Object3D();
  smokeOrigin.position.set(-2.35, 4.8, -1.35);
  group.add(smokeOrigin);

  /* ---------- 门廊 ---------- */
  const porchZ0 = FRONT_Z, porchZ1 = FRONT_Z + 2.35, porchW = 4.9;
  const deckPlanks = new THREE.BoxGeometry(porchW, 0.1, 0.3);
  const deckCount = Math.floor((porchZ1 - porchZ0) / 0.34);
  for (let i = 0; i < deckCount; i++) {
    add(deckPlanks, floorMat, 0.35, 0.66, porchZ0 + 0.2 + i * 0.34);
  }
  add(new THREE.BoxGeometry(porchW + 0.1, 0.16, 0.14), trimMat, 0.35, 0.54, porchZ1);
  // 台阶
  for (let i = 0; i < 3; i++) {
    add(new RoundedBoxGeometry(2.3 - i * 0.16, 0.14, 0.34, 1, 0.03), floorMat, 0.35, 0.60 - i * 0.16, porchZ1 + 0.2 + i * 0.34);
  }
  // 廊柱
  const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 2.55, 9, 1);
  const postPos = [[-1.95, porchZ1 - 0.15], [2.65, porchZ1 - 0.15], [-1.95, porchZ0 + 0.42], [2.65, porchZ0 + 0.42]];
  for (const [px, pz] of postPos) {
    add(postGeo, trimMat, px, 1.9, pz);
  }
  // 廊横梁与门廊顶
  add(new THREE.BoxGeometry(porchW + 0.5, 0.2, 0.16), trimMat, 0.35, 3.18, porchZ1 - 0.15);
  add(new THREE.BoxGeometry(porchW + 0.5, 0.2, 0.16), trimMat, 0.35, 3.18, porchZ0 + 0.42);
  const porchRoof = new THREE.BoxGeometry(porchW + 0.7, 0.14, porchZ1 - porchZ0 + 0.6);
  const prm = add(porchRoof, roofMat, 0.35, 3.34, (porchZ0 + porchZ1) / 2 + 0.1);
  prm.rotation.x = -7 * DEG;
  add(new THREE.BoxGeometry(porchW + 0.8, 0.22, 0.1), trimMat, 0.35, 3.22, porchZ1 + 0.28);

  /* ---------- 门 ---------- */
  const doorPivot = new THREE.Group();
  doorPivot.position.set(2.62 - W / 2 + 0.02, 0.62, FRONT_Z + 0.06);
  group.add(doorPivot);
  const doorMesh = new THREE.Mesh(new RoundedBoxGeometry(1.1, 2.12, 0.08, 2, 0.02), wallMat);
  doorMesh.position.set(0.55, 1.06, 0);
  doorMesh.castShadow = true; doorMesh.receiveShadow = true;
  doorPivot.add(doorMesh);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), new THREE.MeshStandardMaterial({ color: 0xb08d4e, metalness: 0.85, roughness: 0.3 }));
  knob.position.set(0.98, 1.02, 0.09);
  doorPivot.add(knob);
  // 门框
  add(new THREE.BoxGeometry(0.14, 2.3, 0.26), trimMat, 2.62 - W / 2 - 0.06, 0.62 + 1.15, FRONT_Z);
  add(new THREE.BoxGeometry(0.14, 2.3, 0.26), trimMat, 2.62 + 1.12 - W / 2 + 0.06, 0.62 + 1.15, FRONT_Z);
  add(new THREE.BoxGeometry(1.4, 0.16, 0.26), trimMat, 2.62 + 0.56 - W / 2, 0.62 + 2.24, FRONT_Z);
  // 门内暗影
  const doorHole = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 2.14),
    new THREE.MeshBasicMaterial({ color: 0x0a0806 })
  );
  doorHole.position.set(2.62 + 0.56 - W / 2, 0.62 + 1.07, FRONT_Z - 0.12);
  group.add(doorHole);

  /* ---------- 窗 ---------- */
  const glowTex = glowTexture(256);
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x2a2a26, roughness: 0.12, metalness: 0.0,
    transparent: true, opacity: 0.42, emissive: 0xffb066, emissiveIntensity: 1.5,
    emissiveMap: glowTex, side: THREE.DoubleSide
  });
  const frameMat = trimMat;
  const windowDefs = [
    { x: 0.72, y: 1.06, z: FRONT_Z, ry: 0, w: 1.28, h: 1.24 },
    { x: 4.38, y: 1.06, z: FRONT_Z, ry: 0, w: 1.28, h: 1.24 },
    { x: 2.6, y: 1.1, z: -FRONT_Z, ry: Math.PI, w: 1.3, h: 1.2 },
    { x: W / 2, y: 1.08, z: 0, ry: Math.PI / 2, w: 1.2, h: 1.2 },
    { x: -W / 2, y: 1.08, z: 0, ry: -Math.PI / 2, w: 1.2, h: 1.2 }
  ];
  const windowGlows = [];
  for (const wd of windowDefs) {
    const cx = wd.ry === 0 ? wd.x - W / 2 : wd.x;
    const cz = wd.ry === Math.PI ? -FRONT_Z : wd.ry === 0 ? FRONT_Z : wd.z;
    const y = wd.y + 0.62;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(wd.w, wd.h), glassMat);
    glass.position.set(cx, y, cz);
    glass.rotation.y = wd.ry;
    group.add(glass);
    // 窗框
    const bar = 0.1;
    const fr = [
      [0, wd.h / 2 + bar / 2, wd.w + bar * 2, bar],
      [0, -wd.h / 2 - bar / 2, wd.w + bar * 2, bar],
      [-wd.w / 2 - bar / 2, 0, bar, wd.h + bar * 2],
      [wd.w / 2 + bar / 2, 0, bar, wd.h + bar * 2]
    ];
    for (const [bx, by, bw, bh] of fr) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.12), frameMat);
      m.position.set(cx + Math.cos(wd.ry) * bx, y + by, cz - Math.sin(wd.ry) * bx);
      m.rotation.y = wd.ry;
      m.castShadow = true;
      group.add(m);
    }
    // 窗棂
    const mull = new THREE.Mesh(new THREE.BoxGeometry(0.055, wd.h, 0.09), frameMat);
    mull.position.set(cx, y, cz); mull.rotation.y = wd.ry; group.add(mull);
    const mull2 = new THREE.Mesh(new THREE.BoxGeometry(wd.w, 0.055, 0.09), frameMat);
    mull2.position.set(cx, y, cz); mull2.rotation.y = wd.ry; group.add(mull2);
    // 窗台
    const sill = new THREE.Mesh(new RoundedBoxGeometry(wd.w + 0.34, 0.1, 0.3, 1, 0.03), trimMat);
    sill.position.set(cx + Math.sin(wd.ry) * 0.1, y - wd.h / 2 - 0.1, cz + Math.cos(wd.ry) * 0.1);
    sill.rotation.y = wd.ry;
    sill.castShadow = true;
    group.add(sill);
    // 窗外光晕
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffc27a, transparent: true, opacity: 0.42,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    glow.position.set(cx + Math.sin(wd.ry) * 0.2, y, cz + Math.cos(wd.ry) * 0.2);
    glow.scale.setScalar(wd.w * 2.3);
    group.add(glow);
    windowGlows.push(glow);
  }

  /* ---------- 室内 ---------- */
  const interior = new THREE.Group();
  group.add(interior);
  const warmLight = new THREE.PointLight(0xffb570, 9.0, 14, 1.9);
  warmLight.position.set(0.35, 2.0, 0.2);
  interior.add(warmLight);
  const hearthLight = new THREE.PointLight(0xff7a2e, 5.5, 8, 2.2);
  hearthLight.position.set(-2.3, 1.0, -0.6);
  interior.add(hearthLight);
  // 地板
  add(new THREE.BoxGeometry(W - 0.3, 0.08, D - 0.3), floorMat, 0, 0.66, 0);
  // 壁炉
  add(new THREE.BoxGeometry(1.5, 1.15, 0.5), stoneMat, -2.3, 1.2, -1.9);
  const fireGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), new THREE.MeshBasicMaterial({ color: 0xff7b2c, transparent: true, opacity: 0.85 }));
  fireGlow.position.set(-2.3, 0.95, -1.62);
  interior.add(fireGlow);
  // 木桌
  add(new RoundedBoxGeometry(1.5, 0.09, 0.85, 1, 0.02), floorMat, 1.4, 1.05, -0.6);
  for (const [lx, lz] of [[0.8, -0.95], [2.0, -0.95], [0.8, -0.25], [2.0, -0.25]]) {
    add(new THREE.CylinderGeometry(0.045, 0.055, 0.72, 8, 1), trimMat, lx, 0.75, lz);
  }
  // 桌上器物
  const mugMat = new THREE.MeshStandardMaterial({ color: 0xd8cdb6, roughness: 0.35 });
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.1, 12, 1), mugMat);
  mug.position.set(1.2, 1.14, -0.55);
  interior.add(mug);
  const bookMat = new THREE.MeshStandardMaterial({ color: 0x6b4a3a, roughness: 0.8 });
  const book = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.16), bookMat);
  book.position.set(1.65, 1.13, -0.62);
  book.rotation.y = 0.3;
  interior.add(book);
  // 油灯
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.22, 10, 1), new THREE.MeshStandardMaterial({ color: 0x3a3026, roughness: 0.5, metalness: 0.3 }));
  lamp.position.set(1.9, 1.2, -0.5);
  interior.add(lamp);
  const lampGlass = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffd79a }));
  lampGlass.position.set(1.9, 1.32, -0.5);
  interior.add(lampGlass);
  // 床
  add(new RoundedBoxGeometry(1.9, 0.42, 1.15, 1, 0.06), trimMat, -1.6, 0.9, 1.4);
  const blanket = new THREE.Mesh(new RoundedBoxGeometry(1.85, 0.14, 1.0, 1, 0.05), new THREE.MeshStandardMaterial({ color: 0x7a5a4a, roughness: 0.95 }));
  blanket.position.set(-1.55, 1.14, 1.35);
  interior.add(blanket);
  const pillow = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.13, 0.32, 1, 0.05), new THREE.MeshStandardMaterial({ color: 0xd8cfbc, roughness: 0.95 }));
  pillow.position.set(-2.35, 1.16, 1.4);
  interior.add(pillow);
  // 挂毯
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.15), new THREE.MeshStandardMaterial({ color: 0x6d4f3a, roughness: 0.98 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0.6, 0.71, 0.4);
  interior.add(rug);

  /* ---------- 门廊附属 ---------- */
  // 悬挂木牌
  const signMat = new THREE.MeshStandardMaterial({ map: signTexture('森林小屋', 'FOREST CABIN'), roughness: 0.8, side: THREE.DoubleSide });
  const signPivot = new THREE.Group();
  signPivot.position.set(0.35, 3.05, porchZ0 + 0.85);
  group.add(signPivot);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.5, 0.05), signMat);
  sign.position.y = -0.42;
  sign.castShadow = true;
  signPivot.add(sign);
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x8a7a5c, roughness: 0.95 });
  for (const rx of [-0.45, 0.45]) {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 5, 1), ropeMat);
    rope.position.set(rx, -0.1, 0);
    signPivot.add(rope);
  }
  // 门廊灯
  const lanternMat = new THREE.MeshStandardMaterial({ color: 0x2c2a24, roughness: 0.42, metalness: 0.65 });
  const lanternGlass = new THREE.MeshStandardMaterial({
    color: 0x3a3226, roughness: 0.1, transparent: true, opacity: 0.6,
    emissive: 0xffc078, emissiveIntensity: 2.2
  });
  const lantern = new THREE.Group();
  lantern.position.set(2.0, 2.9, porchZ0 + 0.5);
  group.add(lantern);
  const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.26, 8, 1), lanternGlass);
  lantern.add(lampBody);
  const lampCap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.12, 8), lanternMat);
  lampCap.position.y = 0.18;
  lantern.add(lampCap);
  const lampHook = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.01, 6, 12), lanternMat);
  lampHook.position.y = 0.26;
  lampHook.rotation.x = Math.PI / 2;
  lantern.add(lampHook);
  const porchLight = new THREE.PointLight(0xffb877, 4.2, 7.5, 2.0);
  porchLight.position.set(0, -0.05, 0);
  lantern.add(porchLight);
  const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffc27a, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false
  }));
  lampGlow.scale.setScalar(1.5);
  lamp.add(lampGlow);

  // 门廊摇椅
  const chairMat = trimMat;
  const rocker = new THREE.Group();
  rocker.position.set(-1.35, 0, porchZ0 + 1.5);
  rocker.rotation.y = 0.45;
  group.add(rocker);
  const seat = new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.07, 0.66, 1, 0.02), chairMat);
  seat.position.y = 0.62;
  rocker.add(seat);
  const backRest = new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.62, 0.06, 1, 0.02), chairMat);
  backRest.position.set(0, 0.95, -0.3);
  backRest.rotation.x = -0.16;
  rocker.add(backRest);
  for (const [lx, lz] of [[-0.3, -0.26], [0.3, -0.26], [-0.3, 0.26], [0.3, 0.26]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.58, 0.07), chairMat);
    leg.position.set(lx, 0.3, lz);
    rocker.add(leg);
  }
  const rockerRunners = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.86), chairMat);
  rockerRunners.position.set(-0.32, 0.04, 0);
  rocker.add(rockerRunners);
  const rockerRunners2 = rockerRunners.clone();
  rockerRunners2.position.x = 0.32;
  rocker.add(rockerRunners2);

  // 柴堆
  const logGeo2 = new THREE.CylinderGeometry(0.11, 0.12, 1.05, 8, 1);
  logGeo2.rotateZ(Math.PI / 2);
  const logMat2 = new THREE.MeshStandardMaterial({ map: wallTex.map, normalMap: wallTex.normalMap, roughness: 0.95, color: 0x8a7a64 });
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 5 - row; i++) {
      const m = new THREE.Mesh(logGeo2, logMat2);
      m.position.set(-2.6 + (i - (4 - row) / 2) * 0.25, 0.78 + row * 0.2, -FRONT_Z - 0.32);
      m.rotation.y = (i % 2) * 0.06;
      m.castShadow = true; m.receiveShadow = true;
      group.add(m);
    }
  }
  // 水桶
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.72, 12, 1), trimMat);
  barrel.position.set(3.1, 1.0, FRONT_Z + 0.35);
  barrel.castShadow = true;
  group.add(barrel);
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.022, 6, 16), lanternMat);
  hoop.position.set(3.1, 1.22, FRONT_Z + 0.35);
  hoop.rotation.x = Math.PI / 2;
  group.add(hoop);
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.22, 10, 1, true), lanternMat);
  bucket.position.set(2.7, 0.8, FRONT_Z + 0.5);
  bucket.castShadow = true;
  group.add(bucket);
  // 门前地垫
  const mat0 = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.62), new THREE.MeshStandardMaterial({ color: 0x6b5a42, roughness: 0.98 }));
  mat0.rotation.x = -Math.PI / 2;
  mat0.position.set(2.62 + 0.56 - W / 2, 0.72, FRONT_Z + 0.55);
  mat0.receiveShadow = true;
  group.add(mat0);

  group.position.y = baseY;
  scene.add(group);

  return {
    group, doorPivot, signPivot, lantern, porchLight, warmLight, hearthLight,
    smokeOrigin, windowGlows, glassMat, baseY,
    doorOpen: false, lanternOn: true,
    toggleDoor() {
      this.doorOpen = !this.doorOpen;
      return this.doorOpen;
    },
    toggleLantern() {
      this.lanternOn = !this.lanternOn;
      return this.lanternOn;
    }
  };
}

import * as THREE from 'three';
import { fbm2, smoothstep, mix, clamp } from './noise.js';
import { grassTextures, dirtTextures } from './textures.js';

export const TERRAIN_SIZE = 200;
export const TERRAIN_SEG = 190;

// 从门口延伸进林中的小径
const PATH_PTS = [
  new THREE.Vector3(0, 0, 7.0),
  new THREE.Vector3(1.9, 0, 12.5),
  new THREE.Vector3(-0.8, 0, 19.0),
  new THREE.Vector3(2.6, 0, 26.5),
  new THREE.Vector3(-0.4, 0, 34.0),
  new THREE.Vector3(1.6, 0, 42.0),
  new THREE.Vector3(-0.6, 0, 52.0)
];
const pathCurve = new THREE.CatmullRomCurve3(PATH_PTS, false, 'catmullrom', 0.4);
const pathSamples = [];
for (let i = 0; i <= 160; i++) {
  const p = pathCurve.getPoint(i / 160);
  pathSamples.push(new THREE.Vector2(p.x, p.z));
}

export function distToPath(x, z) {
  let best = Infinity;
  for (let i = 0; i < pathSamples.length; i++) {
    const p = pathSamples[i];
    const dx = x - p.x, dz = z - p.y;
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

export function rawHeight(x, z) {
  const big = fbm2(x * 0.0115 + 40, z * 0.0115, 5, 7) * 30;
  const mid = fbm2(x * 0.048, z * 0.048, 3, 21) * 2.6;
  const fine = fbm2(x * 0.16, z * 0.16, 2, 55) * 0.55;
  return big + mid + fine - 11.5;
}

export function heightAt(x, z) {
  let h = rawHeight(x, z);
  const dc = Math.hypot(x, z);
  const clearing = smoothstep(19, 9.5, dc);
  h = mix(h, 0.0, clearing * 0.94);
  const dp = distToPath(x, z);
  const pm = smoothstep(3.6, 1.1, dp);
  h = mix(h, rawHeight(x, z) - 0.45, pm * 0.9);
  return h;
}

export function buildTerrain(scene) {
  const gtex = grassTextures(512);
  const dtex = dirtTextures(512);
  const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEG, TERRAIN_SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const grassCol = new THREE.Color(0x7d9268);
  const grassDry = new THREE.Color(0xb0a468);
  const mossCol = new THREE.Color(0x53764a);
  const dirtCol = new THREE.Color(0x6b563e);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const n = fbm2(x * 0.09, z * 0.09, 3, 313);
    const n2 = fbm2(x * 0.021, z * 0.021, 3, 97);
    tmp.copy(grassCol).lerp(grassDry, clamp(n2 * 0.9, 0, 1) * 0.55).lerp(mossCol, clamp(n * 1.25 - 0.25, 0, 1) * 0.5);
    const dp = distToPath(x, z);
    const pm = smoothstep(3.4, 1.0, dp);
    tmp.lerp(dirtCol, pm * 0.92);
    const dc = Math.hypot(x, z);
    tmp.lerp(new THREE.Color(0xa89b74), smoothstep(13, 7, dc) * 0.34);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: gtex.map,
    normalMap: gtex.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.0,
    dithering: true
  });
  gtex.map.repeat.set(42, 42);
  gtex.normalMap.repeat.set(42, 42);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  scene.add(mesh);

  // 远处的山脊剪影，制造纵深
  const ridgeMat = new THREE.MeshBasicMaterial({ color: 0x44564d, fog: true, side: THREE.DoubleSide });
  const ridge = new THREE.Group();
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + 0.1;
    const r = 112 + Math.sin(i * 1.7) * 12;
    const w = 62 + Math.sin(i * 2.3) * 22;
    const h = 9 + Math.abs(Math.sin(i * 1.1)) * 11;
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, 0);
    shape.lineTo(-w / 4, h * 0.62);
    shape.lineTo(0, h);
    shape.lineTo(w / 4, h * 0.5);
    shape.lineTo(w / 2, 0);
    shape.closePath();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), ridgeMat);
    m.position.set(Math.cos(a) * r, -4, Math.sin(a) * r);
    m.lookAt(0, -4, 0);
    ridge.add(m);
  }
  scene.add(ridge);

  return { mesh, gtex, dtex };
}

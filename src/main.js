import * as THREE from 'three';
import { SkyDome, sampleTime } from './sky.js';
import { buildTerrain } from './terrain.js';
import { buildForest } from './forest.js';
import { buildCabin } from './cabin.js';
import { buildProps } from './props.js';
import { buildWildlife } from './wildlife.js';
import { buildAtmosphere } from './atmosphere.js';
import { createComposer } from './post.js';
import { CameraRig } from './camera.js';
import { windUniforms } from './wind.js';
import { initUI } from './ui.js';
import { AudioEngine } from './audio.js';

const QUALITY = {
  low:    { trees: 110, bushes: 140, ferns: 300, grass: 1500, rocks: 70,  shadowMap: 0,    pixelRatio: 1.0, msaa: 0, shadow: false },
  medium: { trees: 200, bushes: 280, ferns: 760, grass: 4600, rocks: 150, shadowMap: 1024, pixelRatio: 1.4, msaa: 0, shadow: true },
  high:   { trees: 320, bushes: 430, ferns: 1500, grass: 9200, rocks: 240, shadowMap: 2048, pixelRatio: 2.0, msaa: 4, shadow: true },
  ultra:  { trees: 430, bushes: 640, ferns: 2300, grass: 14000, rocks: 330, shadowMap: 4096, pixelRatio: 2.0, msaa: 4, shadow: true }
};

const canvas = document.getElementById('scene');
const loader = document.getElementById('loader');
const loaderFill = document.getElementById('loaderFill');
const loaderTip = document.getElementById('loaderTip');

const state = {
  quality: 'high', exposure: 1.05, bloom: 0.46, rays: 0.62, fog: 0.78,
  vignette: 0.85, grain: 0.035, letterbox: 0, wind: 1.0,
  hour: 18.2, fov: 52, orbitDistance: 16, autoRotate: false, autoTour: false,
  shadows: true, audio: false, volume: 0.55, speed: 2.7
};

function detectQuality() {
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  const dpr = window.devicePixelRatio || 1;
  if (mem <= 4 || cores <= 4) return 'medium';
  if (cores >= 12 && mem >= 8 && dpr <= 2) return 'ultra';
  return 'high';
}
state.quality = detectQuality();
// 允许通过 URL 参数指定画质：?q=low|medium|high|ultra
try {
  const q = new URLSearchParams(location.search).get('q');
  if (q && QUALITY[q]) state.quality = q;
} catch (e) { /* ignore */ }

/* ---------- 渲染器 ---------- */
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: false, powerPreference: 'high-performance', stencil: false
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY[state.quality].pixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xb98a63, 0.014);

const camera = new THREE.PerspectiveCamera(state.fov, window.innerWidth / window.innerHeight, 0.08, 600);
camera.position.set(6.5, 1.7, 22);

/* ---------- 灯光 ---------- */
const sun = new THREE.DirectionalLight(0xffd9a8, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(QUALITY[state.quality].shadowMap || 1024, QUALITY[state.quality].shadowMap || 1024);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 190;
sun.shadow.camera.left = -42;
sun.shadow.camera.right = 42;
sun.shadow.camera.top = 42;
sun.shadow.camera.bottom = -42;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.035;
scene.add(sun);
scene.add(sun.target);

const hemi = new THREE.HemisphereLight(0x9fc0e8, 0x3a3428, 0.35);
scene.add(hemi);
const ambient = new THREE.AmbientLight(0xffffff, 0.06);
scene.add(ambient);

/* ---------- 天空 ---------- */
const sky = new SkyDome();
scene.add(sky.mesh);

/* ---------- 场景内容 ---------- */
let terrain, forest, cabin, props, wildlife, atmosphere;
let post = null;
let rig = null;
let ui = null;
const audio = new AudioEngine();

const setProgress = (p, tip) => {
  loaderFill.style.width = Math.round(p * 100) + '%';
  if (tip) loaderTip.textContent = tip;
};
const tick = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

async function buildScene() {
  setProgress(0.06, '正在塑造地形…');
  await tick();
  terrain = buildTerrain(scene);

  setProgress(0.2, '正在种下整片森林…');
  await tick();
  forest = buildForest(scene, QUALITY[state.quality]);

  setProgress(0.5, '正在搭建林间小屋…');
  await tick();
  cabin = buildCabin(scene);

  setProgress(0.66, '正在摆放营火与杂物…');
  await tick();
  props = buildProps(scene, cabin);

  setProgress(0.8, '正在放入鹿群与飞鸟…');
  await tick();
  wildlife = buildWildlife(scene);

  setProgress(0.9, '正在点亮空气中的尘埃…');
  await tick();
  atmosphere = buildAtmosphere(scene);

  setProgress(0.96, '正在调校胶片…');
  await tick();
  post = createComposer(renderer, scene, camera, QUALITY[state.quality]);
  rig = new CameraRig(camera, canvas);
  rig.setFov(state.fov);
  rig.speed = state.speed;

  // 收集需要摆动的物件
  swinging = [];
  props.group.traverse((o) => {
    if (o.userData && o.userData.base) swinging.push(o);
    if (o.userData && o.userData.swing) swingRig = o;
  });

  ui = initUI({ state, rig, onState: applyState, onQuality: setQuality, onMode: setMode, onScreenshot: takeScreenshot });
  applyState();
  setProgress(1, '完成');
}

let swinging = [];
let swingRig = null;

/* ---------- 状态应用 ---------- */
function applyState() {
  if (!post) return;
  post.bloom.strength = state.bloom;
  post.godPass.uniforms.uStrength.value = state.rays;
  post.gradePass.uniforms.uVignette.value = state.vignette;
  post.gradePass.uniforms.uGrain.value = state.grain;
  post.gradePass.uniforms.uLetterbox.value = state.letterbox;
  windUniforms.uWindStrength.value = state.wind;
  renderer.shadowMap.enabled = state.shadows && QUALITY[state.quality].shadow;
  sun.castShadow = renderer.shadowMap.enabled;
  audio.setVolume(state.volume);
  if (state.audio) audio.setEnabled(true);
}

function setQuality(q) {
  state.quality = q;
  const qd = QUALITY[q];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qd.pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (post) {
    post.composer.dispose();
    post = createComposer(renderer, scene, camera, qd);
    applyState();
  }
  if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  const s = qd.shadowMap || 1024;
  sun.shadow.mapSize.set(s, s);
  applyState();
}

function setMode(mode) {
  if (!rig) return;
  rig.setMode(mode);
  ui.setModeUI(mode);
  const names = { fps: '第一人称漫游', orbit: '自由环绕镜头', shot: '电影机位运镜' };
  ui.toast(names[mode] + (mode === 'fps' ? '：点击画面开始' : ''));
}

/* ---------- 交互 ---------- */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let hoverTarget = null;

function pick(ndc) {
  raycaster.setFromCamera(ndc, camera);
  const targets = [cabin.doorPivot, cabin.lantern, props.fire];
  const hits = raycaster.intersectObjects(targets, true);
  if (!hits.length) return null;
  let o = hits[0].object;
  while (o) {
    if (o === cabin.doorPivot) return { type: 'door', obj: o };
    if (o === cabin.lantern) return { type: 'lantern', obj: o };
    if (o === props.fire) return { type: 'fire', obj: o };
    o = o.parent;
  }
  return null;
}

function interact(hit) {
  if (!hit) return;
  if (hit.type === 'door') {
    const open = cabin.toggleDoor();
    ui.toast(open ? '木门吱呀打开' : '木门轻轻合上');
  } else if (hit.type === 'lantern') {
    const on = cabin.toggleLantern();
    ui.toast(on ? '门廊灯亮起' : '门廊灯熄灭');
  } else if (hit.type === 'fire') {
    fireLit = !fireLit;
    ui.toast(fireLit ? '篝火被拨旺' : '篝火渐弱');
  }
}

let downX = 0, downY = 0;
canvas.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; });
canvas.addEventListener('pointerup', (e) => {
  const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
  if (moved > 6) return;
  if (rig.mode === 'fps') {
    if (!rig.locked) return;
    interact(pick(new THREE.Vector2(0, 0)));
  } else {
    pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    interact(pick(pointer));
  }
});

/* ---------- 截图 ---------- */
function takeScreenshot() {
  const w = window.innerWidth, h = window.innerHeight;
  const pr = renderer.getPixelRatio();
  const scale = Math.min(2.4, 4096 / Math.max(w, h) * 2);
  renderer.setPixelRatio(1);
  renderer.setSize(Math.round(w * scale), Math.round(h * scale), false);
  post.composer.setSize(Math.round(w * scale), Math.round(h * scale));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderFrame();
  const out = document.createElement('canvas');
  out.width = renderer.domElement.width;
  out.height = renderer.domElement.height;
  out.getContext('2d').drawImage(renderer.domElement, 0, 0);
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  post.composer.setSize(w, h);
  camera.updateProjectionMatrix();
  const link = document.createElement('a');
  link.download = 'forest-cabin-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '') + '.png';
  link.href = out.toDataURL('image/png');
  link.click();
  ui.toast('已保存截图：' + link.download);
}

/* ---------- 循环 ---------- */
const clock = new THREE.Clock();
let time = 0;
let curHour = state.hour;
let fireLit = true;
const sunWorld = new THREE.Vector3();
const camDir = new THREE.Vector3();
const fireBase = 6.5;
let fpsAcc = 0, fpsCount = 0, fps = 60;
let lastStatus = '';

function renderFrame() {
  post.composer.render();
}

// 调试/自动化用：渲染一帧并返回画布数据
window.__capture = () => { renderFrame(); return renderer.domElement.toDataURL('image/png'); };
window.__state = () => ({ mode: rig.mode, hour: curHour, fps });
window.__app = { get rig() { return rig; }, state, setMode, applyState, takeScreenshot };

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  time += dt;

  fpsAcc += dt; fpsCount++;
  if (fpsAcc > 0.5) { fps = Math.round(fpsCount / fpsAcc); fpsAcc = 0; fpsCount = 0; }

  // 时间推进
  curHour += (state.hour - curHour) * Math.min(1, dt * 2.2);
  const p = sampleTime(curHour);
  const nightAmount = p.isNight ? 1 : Math.max(0, 1 - Math.max(0, p.sunDir.y) * 6);

  sky.update(p, time);
  sun.position.copy(p.sunDir).multiplyScalar(80).add(new THREE.Vector3(0, 0, 0));
  sun.target.position.set(0, 0, 0);
  sun.target.updateMatrixWorld();
  sun.color.copy(p.lightColor);
  sun.intensity = p.lightIntensity * (state.shadows ? 1 : 0.75);
  hemi.color.copy(p.zenith).lerp(p.horizon, 0.35);
  hemi.groundColor.copy(p.ground);
  hemi.intensity = p.ambient * 1.02;
  ambient.intensity = 0.02 + p.ambient * 0.035;
  scene.fog.color.copy(p.fogColor);
  scene.fog.density = p.fogDensity * state.fog;
  renderer.toneMappingExposure = p.exposure * state.exposure;

  // 体积光束跟随太阳
  sunWorld.copy(p.sunDir).multiplyScalar(320).add(camera.position);
  const proj = sunWorld.clone().project(camera);
  const sunUV = new THREE.Vector2(proj.x * 0.5 + 0.5, proj.y * 0.5 + 0.5);
  camera.getWorldDirection(camDir);
  const facing = p.sunDir.dot(camDir);
  const onScreen = proj.z < 1 && sunUV.x > -0.35 && sunUV.x < 1.35 && sunUV.y > -0.35 && sunUV.y < 1.35;
  post.godPass.uniforms.uSunPos.value.copy(sunUV);
  post.godPass.uniforms.uSunColor.value.copy(p.sunColor);
  post.godPass.uniforms.uStrength.value = onScreen ? state.rays * Math.max(0, Math.min(1, facing * 2.2)) : 0;
  post.gradePass.uniforms.uTime.value = time;

  // 火焰与灯光
  props.flameUniforms.uTime.value = time;
  props.emberUniforms.uTime.value = time;
  const flick = 0.78 + 0.22 * Math.sin(time * 12.5) + 0.12 * Math.sin(time * 27.3);
  props.fireLight.intensity = fireLit ? fireBase * flick : 0.6;
  props.fireLight.distance = 11 + flick * 1.6;
  for (const pl of props.flames) pl.visible = fireLit;
  props.fireGlow.material.opacity = fireLit ? 0.5 * flick : 0.06;

  // 门与灯
  const doorTarget = cabin.doorOpen ? -1.75 : 0;
  cabin.doorPivot.rotation.y += (doorTarget - cabin.doorPivot.rotation.y) * Math.min(1, dt * 3.2);
  cabin.signPivot.rotation.z = Math.sin(time * 1.15) * 0.045;
  cabin.signPivot.rotation.x = Math.sin(time * 0.78) * 0.03;
  const lampOn = cabin.lanternOn;
  cabin.porchLight.intensity += ((lampOn ? 4.2 : 0) - cabin.porchLight.intensity) * Math.min(1, dt * 6);
  cabin.glassMat.emissiveIntensity = 0.85 + nightAmount * 1.3;
  for (const g of cabin.windowGlows) g.material.opacity = 0.16 + nightAmount * 0.34;
  for (const g of props.lanternGlows) g.material.opacity = 0.12 + nightAmount * 0.36;

  // 摆动的布料与秋千
  for (const o of swinging) {
    const ph = o.userData.phase;
    o.rotation.z = Math.sin(time * 1.6 + ph) * 0.09;
    o.rotation.x = Math.sin(time * 1.15 + ph) * 0.06;
  }
  if (swingRig) swingRig.children[0].rotation.x = Math.sin(time * 0.9) * 0.05;

  wildlife.update(time, dt, camera, nightAmount);
  atmosphere.update(time, dt, p.sunDir, nightAmount, camera.position);
  windUniforms.uTime.value = time;

  rig.update(dt, time);

  // 准星反馈
  if (rig.mode === 'fps' && rig.locked) {
    const hit = pick(new THREE.Vector2(0, 0));
    document.getElementById('reticle').classList.toggle('hot', !!hit);
  }

  audio.update(dt, camera.position, props.firePos, nightAmount);

  renderFrame();

  // 状态条
  const hh = String(Math.floor(curHour)).padStart(2, '0');
  const mm = String(Math.floor((curHour % 1) * 60)).padStart(2, '0');
  const statusLine = hh + ':' + mm + ' &nbsp;·&nbsp; ' + fps + ' FPS &nbsp;·&nbsp; ' +
    (rig.mode === 'fps' ? '第一人称' : rig.mode === 'orbit' ? '环绕' : '机位');
  if (statusLine !== lastStatus) { lastStatus = statusLine; ui.setStatus(statusLine); }
}

/* ---------- 启动 ---------- */
buildScene().then(() => {
  loader.classList.add('done');
  setTimeout(() => { loader.style.display = 'none'; }, 950);
  animate();
  setTimeout(() => ui.toast('点击画面进入第一人称漫游 · Tab 打开设置 · P 截图'), 1400);
}).catch((err) => {
  console.error(err);
  loaderTip.textContent = '加载失败：' + (err && err.message ? err.message : err);
});

/* ---------- 窗口尺寸 ---------- */
window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  if (post) post.composer.setSize(w, h);
});

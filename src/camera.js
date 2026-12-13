import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { heightAt } from './terrain.js';
import { treeColliders } from './forest.js';

export const SHOTS = [
  { name: '破晓', desc: '低机位仰望小屋', pos: [-9.6, 1.35, 13.6], target: [0.4, 2.5, 1.2], fov: 44, dolly: [1.6, 0.15, -2.4], dur: 16 },
  { name: '归途', desc: '篝火前景 · 窗光', pos: [-4.4, 1.45, 11.6], target: [1.2, 1.9, 1.2], fov: 38, dolly: [1.1, -0.08, -2.0], dur: 15 },
  { name: '窗前', desc: '门廊与木牌', pos: [-3.4, 1.5, 8.2], target: [-0.4, 2.4, 3.5], fov: 33, dolly: [1.2, 0.04, -1.6], dur: 13 },
  { name: '林间', desc: '穿过树林的光束', pos: [-7.4, 1.25, -6.6], target: [3.4, 2.8, 6.4], fov: 48, dolly: [0.9, 0.22, 1.6], dur: 18 },
  { name: '俯瞰', desc: '高机位全景', pos: [13.5, 9.8, 17.2], target: [0.2, 1.3, 1.0], fov: 42, dolly: [-2.0, -1.4, -3.0], dur: 20 }
];

const CABIN_BOXES = [
  { x0: -4.1, x1: -1.25, z0: -3.4, z1: 3.4 },
  { x0: 0.2, x1: 4.1, z0: -3.4, z1: 3.4 }
];
const PORCH = { x0: -2.2, x1: 2.95, z0: 3.3, z1: 5.3, y: 0.66 };

function smooth(t) { return t * t * (3 - 2 * t); }

export class CameraRig {
  constructor(camera, dom) {
    this.camera = camera;
    this.dom = dom;
    this.mode = 'fps';
    this.enabled = true;
    this.fov = 52;
    this.orbitDistance = 16;
    this.autoRotate = false;
    this.autoTour = false;
    this.shotIndex = 0;
    this.shotTime = 0;
    this.eyeHeight = 1.66;
    this.crouch = 0;
    this.speed = 2.7;
    this.runMul = 1.95;
    this.keys = {};
    this.vel = new THREE.Vector3();
    this.bob = 0;
    this.transition = null;
    this.locked = false;
    this.onInteract = null;

    this.pl = new PointerLockControls(camera, dom);
    this.pl.addEventListener('lock', () => { this.locked = true; });
    this.pl.addEventListener('unlock', () => { this.locked = false; });

    this.orbit = new OrbitControls(camera, dom);
    this.orbit.enabled = false;
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.06;
    this.orbit.minDistance = 3.2;
    this.orbit.maxDistance = 62;
    this.orbit.maxPolarAngle = Math.PI * 0.495;
    this.orbit.target.set(0, 1.9, 0);
    this.orbit.autoRotateSpeed = 0.35;

    this.camera.position.set(-6.4, heightAt(-6.4, 16.4) + this.eyeHeight, 16.4);
    this.camera.lookAt(-0.2, 2.35, 0);

    this._bindInput();
  }

  _bindInput() {
    const onKey = (e, down) => {
      const k = e.code;
      this.keys[k] = down;
      if (down && k === 'KeyC') this.crouch = this.crouch > 0.5 ? 0 : 1;
      if (down && (k === 'Space')) e.preventDefault();
    };
    window.addEventListener('keydown', (e) => onKey(e, true));
    window.addEventListener('keyup', (e) => onKey(e, false));
    window.addEventListener('blur', () => { this.keys = {}; });
    this.dom.addEventListener('click', () => {
      if (this.mode === 'fps' && this.enabled && !this.locked && !this.transition) {
        this.pl.lock();
      }
    });
  }

  groundHeight(x, z) {
    if (x > PORCH.x0 && x < PORCH.x1 && z > PORCH.z0 && z < PORCH.z1) return PORCH.y;
    return heightAt(x, z);
  }

  collide(p) {
    for (const b of CABIN_BOXES) {
      if (p.x > b.x0 - 0.32 && p.x < b.x1 + 0.32 && p.z > b.z0 - 0.32 && p.z < b.z1 + 0.32) {
        const dxL = Math.abs(p.x - (b.x0 - 0.32)), dxR = Math.abs(p.x - (b.x1 + 0.32));
        const dzL = Math.abs(p.z - (b.z0 - 0.32)), dzR = Math.abs(p.z - (b.z1 + 0.32));
        const m = Math.min(dxL, dxR, dzL, dzR);
        if (m === dxL) p.x = b.x0 - 0.32;
        else if (m === dxR) p.x = b.x1 + 0.32;
        else if (m === dzL) p.z = b.z0 - 0.32;
        else p.z = b.z1 + 0.32;
      }
    }
    for (const c of treeColliders) {
      const dx = p.x - c.x, dz = p.z - c.z;
      const d = Math.hypot(dx, dz);
      const min = c.r + 0.34;
      if (d < min && d > 0.0001) {
        p.x = c.x + (dx / d) * min;
        p.z = c.z + (dz / d) * min;
      }
    }
    const rad = Math.hypot(p.x, p.z);
    if (rad > 86) { p.x = p.x / rad * 86; p.z = p.z / rad * 86; }
  }

  setMode(mode, instant) {
    if (mode === this.mode && !instant) return;
    this.mode = mode;
    this.pl.enabled = false;
    this.orbit.enabled = false;
    if (this.locked && mode !== 'fps') this.pl.unlock();
    const cam = this.camera;
    const fromPos = cam.position.clone();
    const fromQuat = cam.quaternion.clone();
    let toPos, toQuat;
    const lookAt = (pos, target) => {
      const m = new THREE.Matrix4().lookAt(pos, new THREE.Vector3().fromArray(target), new THREE.Vector3(0, 1, 0));
      const q = new THREE.Quaternion().setFromRotationMatrix(m);
      return q;
    };
    if (mode === 'fps') {
      const g = this.groundHeight(fromPos.x, fromPos.z);
      toPos = new THREE.Vector3(fromPos.x, g + this.eyeHeight, fromPos.z);
      toQuat = fromQuat.clone();
      this.pl.enabled = true;
    } else if (mode === 'orbit') {
      toPos = new THREE.Vector3(11.5, 5.2, 12.5);
      toQuat = lookAt(toPos, [0, 1.9, 0]);
      this.orbit.enabled = true;
      this.orbit.target.set(0, 1.9, 0);
      this.orbit.object.position.copy(toPos);
    } else {
      const s = SHOTS[this.shotIndex];
      toPos = new THREE.Vector3().fromArray(s.pos);
      toQuat = lookAt(toPos, s.target);
      this.shotTime = 0;
    }
    if (instant) {
      cam.position.copy(toPos);
      cam.quaternion.copy(toQuat);
      this.transition = null;
      return;
    }
    this.transition = { t: 0, dur: 1.35, fromPos, fromQuat, toPos, toQuat };
  }

  setFov(v) {
    this.fov = v;
    this.camera.fov = v;
    this.camera.updateProjectionMatrix();
  }

  setOrbitDistance(v) {
    this.orbitDistance = v;
    if (this.mode === 'orbit') {
      const dir = this.camera.position.clone().sub(this.orbit.target).normalize();
      this.camera.position.copy(this.orbit.target).addScaledVector(dir, v);
    }
  }

  setAutoRotate(b) {
    this.autoRotate = b;
    this.orbit.autoRotate = b;
  }

  selectShot(i) {
    this.shotIndex = ((i % SHOTS.length) + SHOTS.length) % SHOTS.length;
    this.shotTime = 0;
    if (this.mode === 'shot') {
      const s = SHOTS[this.shotIndex];
      const pos = new THREE.Vector3().fromArray(s.pos);
      const m = new THREE.Matrix4().lookAt(pos, new THREE.Vector3().fromArray(s.target), new THREE.Vector3(0, 1, 0));
      this.transition = {
        t: 0, dur: 1.6,
        fromPos: this.camera.position.clone(),
        fromQuat: this.camera.quaternion.clone(),
        toPos: pos,
        toQuat: new THREE.Quaternion().setFromRotationMatrix(m)
      };
    }
    return this.shotIndex;
  }

  nextShot() {
    return this.selectShot(this.shotIndex + 1);
  }

  update(dt, t) {
    const cam = this.camera;
    if (this.transition) {
      const tr = this.transition;
      tr.t += dt;
      const k = smooth(Math.min(1, tr.t / tr.dur));
      cam.position.lerpVectors(tr.fromPos, tr.toPos, k);
      cam.quaternion.slerpQuaternions(tr.fromQuat, tr.toQuat, k);
      if (tr.t >= tr.dur) this.transition = null;
      return;
    }

    if (this.mode === 'fps') {
      const fwd = (this.keys['KeyW'] ? 1 : 0) - (this.keys['KeyS'] ? 1 : 0);
      const str = (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0);
      const running = this.keys['ShiftLeft'] || this.keys['ShiftRight'];
      const crouchSpeed = this.crouch > 0.5 ? 1.25 : 1;
      const targetSpeed = this.speed * (running ? this.runMul : 1) * crouchSpeed;
      const desired = new THREE.Vector3();
      if (this.locked || true) {
        if (fwd) { const v = new THREE.Vector3(); cam.getWorldDirection(v); v.y = 0; v.normalize(); desired.addScaledVector(v, fwd); }
        if (str) { const v = new THREE.Vector3(); cam.getWorldDirection(v); v.y = 0; v.normalize(); const r = new THREE.Vector3(v.z, 0, -v.x); desired.addScaledVector(r, str); }
      }
      if (desired.lengthSq() > 0) desired.normalize().multiplyScalar(targetSpeed);
      this.vel.lerp(desired, 1 - Math.pow(0.0009, dt));
      const p = cam.position.clone();
      p.addScaledVector(this.vel, dt);
      this.collide(p);
      const gy = this.groundHeight(p.x, p.z);
      const targetEye = this.eyeHeight - this.crouch * 0.62;
      cam.position.x = p.x;
      cam.position.z = p.z;
      const moving = this.vel.length();
      this.bob += dt * (running ? 11 : 8) * (moving > 0.3 ? 1 : 0);
      const amp = Math.min(1, moving / 3);
      const bobY = Math.sin(this.bob) * 0.032 * amp;
      const bobX = Math.cos(this.bob * 0.5) * 0.02 * amp;
      cam.position.y += (gy + targetEye + bobY - cam.position.y) * Math.min(1, dt * 12);
      cam.rotation.z = -bobX * 0.9;
    } else if (this.mode === 'orbit') {
      this.orbit.update();
    } else if (this.mode === 'shot') {
      const s = SHOTS[this.shotIndex];
      this.shotTime += dt;
      const k = Math.min(1, this.shotTime / s.dur);
      const ease = k * k * (3 - 2 * k);
      const pos = new THREE.Vector3().fromArray(s.pos).add(new THREE.Vector3().fromArray(s.dolly).multiplyScalar(ease));
      const tgt = new THREE.Vector3().fromArray(s.target);
      tgt.x += Math.sin(this.shotTime * 0.12) * 0.35;
      tgt.y += Math.sin(this.shotTime * 0.17) * 0.12;
      cam.position.copy(pos);
      cam.lookAt(tgt);
      if (this.autoTour && this.shotTime > s.dur) this.nextShot();
    }
  }
}

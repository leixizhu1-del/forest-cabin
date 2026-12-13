import * as THREE from 'three';
import { mulberry32, fbm2, clamp } from './noise.js';

const registry = [];

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h || w;
  c.getContext('2d', { willReadFrequently: true });
  return c;
}

export function canvasTexture(canvas, opts = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(opts.repeat ? opts.repeat[0] : 1, opts.repeat ? opts.repeat[1] : 1);
  t.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.anisotropy = opts.aniso === undefined ? 8 : opts.aniso;
  t.needsUpdate = true;
  registry.push(t);
  return t;
}

// 由灰度高度图推导法线贴图
export function normalFromHeight(heightCanvas, strength = 2.2) {
  const w = heightCanvas.width, h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const out = makeCanvas(w, h);
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(w, h);
  const at = (x, y) => {
    x = (x + w) % w; y = (y + h) % h;
    return src[(y * w + x) * 4] / 255;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const nx = -dx, ny = -dy, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * w + x) * 4;
      img.data[i] = (nx / len * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny / len * 0.5 + 0.5) * 255;
      img.data[i + 2] = (nz / len * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

function grain(ctx, w, h, amount, seed) {
  const rnd = mulberry32(seed);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * amount;
    d[i] = clamp(d[i] + n, 0, 255);
    d[i + 1] = clamp(d[i + 1] + n, 0, 255);
    d[i + 2] = clamp(d[i + 2] + n, 0, 255);
  }
  ctx.putImageData(img, 0, 0);
}

/* ---------------- 草地 / 林地 ---------------- */
export function grassTextures(size = 512) {
  const col = makeCanvas(size, size);
  const ctx = col.getContext('2d');
  const hgt = makeCanvas(size, size);
  const hctx = hgt.getContext('2d');
  const img = ctx.createImageData(size, size);
  const himg = hctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const n = fbm2(u * 7, v * 7, 5, 11);
      const n2 = fbm2(u * 26, v * 26, 3, 91);
      const damp = fbm2(u * 2.4, v * 2.4, 3, 303);
      let r = 82 + n * 44 + n2 * 18;
      let g = 104 + n * 58 + n2 * 24 - damp * 18;
      let b = 58 + n * 30 + n2 * 12 - damp * 10;
      const moss = Math.pow(fbm2(u * 12 + 5, v * 12, 4, 77), 3) * 2.4;
      r += moss * 22; g += moss * 32; b += moss * 8;
      const dry = Math.pow(fbm2(u * 4 + 9, v * 4, 3, 401), 5) * 3.2;
      r += dry * 52; g += dry * 38; b += dry * 10;
      const i = (y * size + x) * 4;
      img.data[i] = clamp(r, 0, 255); img.data[i + 1] = clamp(g, 0, 255);
      img.data[i + 2] = clamp(b, 0, 255); img.data[i + 3] = 255;
      const hv = clamp(120 + (n2 - 0.5) * 150 + (n - 0.5) * 60, 0, 255);
      himg.data[i] = himg.data[i + 1] = himg.data[i + 2] = hv; himg.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  hctx.putImageData(himg, 0, 0);
  // 草叶笔触
  const rnd = mulberry32(2024);
  ctx.lineWidth = 1;
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * size, y = rnd() * size;
    const len = 2 + rnd() * 5, ang = -Math.PI / 2 + (rnd() - 0.5) * 1.1;
    const bright = rnd();
    ctx.strokeStyle = 'rgba(' + Math.round(92 + bright * 70) + ',' + Math.round(128 + bright * 78) + ',' + Math.round(62 + bright * 38) + ',0.45)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  grain(ctx, size, size, 16, 5);
  return {
    map: canvasTexture(col, { repeat: [26, 26] }),
    normalMap: canvasTexture(normalFromHeight(hgt, 1.4), { repeat: [26, 26], srgb: false })
  };
}

/* ---------------- 木板 ---------------- */
export function woodTextures(opts = {}) {
  const size = opts.size || 512;
  const planks = opts.planks || 6;
  const seed = opts.seed || 3;
  const tone = opts.tone || [126, 92, 60];
  const rnd = mulberry32(seed);
  const col = makeCanvas(size, size);
  const ctx = col.getContext('2d');
  const hgt = makeCanvas(size, size);
  const hctx = hgt.getContext('2d');
  const ph = size / planks;
  ctx.fillStyle = 'rgb(' + tone.join(',') + ')';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = 'rgb(150,150,150)';
  hctx.fillRect(0, 0, size, size);

  for (let p = 0; p < planks; p++) {
    const y0 = p * ph;
    const v = 0.82 + rnd() * 0.36;
    const cc = [tone[0] * v, tone[1] * v * 1.02, tone[2] * v * 0.98];
    ctx.fillStyle = 'rgb(' + cc.map((n) => Math.round(clamp(n, 0, 255))).join(',') + ')';
    ctx.fillRect(0, y0, size, ph);
    // 木纹
    const lines = 26 + Math.floor(rnd() * 14);
    for (let i = 0; i < lines; i++) {
      const yy = y0 + rnd() * ph;
      const dark = rnd() * 0.5 + 0.25;
      ctx.strokeStyle = 'rgba(' + Math.round(tone[0] * 0.45) + ',' + Math.round(tone[1] * 0.42) + ',' + Math.round(tone[2] * 0.38) + ',' + dark.toFixed(2) + ')';
      ctx.lineWidth = 0.6 + rnd() * 1.5;
      ctx.beginPath();
      ctx.moveTo(-10, yy);
      for (let x = 0; x <= size + 10; x += 24) {
        const w1 = (fbm2(x * 0.02, yy * 0.3, 3, seed + p * 17) - 0.5) * 7;
        ctx.lineTo(x, yy + w1);
      }
      ctx.stroke();
      hctx.strokeStyle = 'rgba(' + Math.round(90 - dark * 40) + ',' + Math.round(90 - dark * 40) + ',' + Math.round(90 - dark * 40) + ',0.55)';
      hctx.lineWidth = ctx.lineWidth;
      hctx.beginPath();
      hctx.moveTo(-10, yy);
      for (let x = 0; x <= size + 10; x += 24) {
        const w1 = (fbm2(x * 0.02, yy * 0.3, 3, seed + p * 17) - 0.5) * 7;
        hctx.lineTo(x, yy + w1);
      }
      hctx.stroke();
    }
    // 木节
    const knots = rnd() < 0.55 ? 1 + Math.floor(rnd() * 2) : 0;
    for (let k = 0; k < knots; k++) {
      const kx = rnd() * size, ky = y0 + ph * (0.25 + rnd() * 0.5), kr = 4 + rnd() * 7;
      for (let r = kr * 2.6; r > 0; r -= 1.6) {
        ctx.strokeStyle = 'rgba(' + Math.round(tone[0] * 0.5) + ',' + Math.round(tone[1] * 0.45) + ',' + Math.round(tone[2] * 0.4) + ',' + (0.06 + 0.5 * (1 - r / (kr * 2.6))).toFixed(2) + ')';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(kx, ky, r * 1.5, r, 0.2, 0, Math.PI * 2);
        ctx.stroke();
      }
      hctx.fillStyle = 'rgba(70,70,70,0.75)';
      hctx.beginPath(); hctx.ellipse(kx, ky, kr * 1.5, kr, 0.2, 0, Math.PI * 2); hctx.fill();
    }
    // 板缝
    ctx.fillStyle = 'rgba(28,18,12,0.72)';
    ctx.fillRect(0, y0, size, 2.2);
    hctx.fillStyle = 'rgb(40,40,40)';
    hctx.fillRect(0, y0, size, 2.2);
    // 倒角高光
    const g = ctx.createLinearGradient(0, y0, 0, y0 + 6);
    g.addColorStop(0, 'rgba(255,235,200,0.18)');
    g.addColorStop(1, 'rgba(255,235,200,0)');
    ctx.fillStyle = g; ctx.fillRect(0, y0, size, 6);
    const hg = hctx.createLinearGradient(0, y0, 0, y0 + 6);
    hg.addColorStop(0, 'rgba(235,235,235,0.55)');
    hg.addColorStop(1, 'rgba(150,150,150,0)');
    hctx.fillStyle = hg; hctx.fillRect(0, y0, size, 6);
  }
  grain(ctx, size, size, 14, seed + 1);
  grain(hctx, size, size, 26, seed + 2);
  return {
    map: canvasTexture(col, { repeat: [1, 1] }),
    normalMap: canvasTexture(normalFromHeight(hgt, 1.1), { srgb: false })
  };
}

/* ---------------- 树皮 ---------------- */
export function barkTextures(size = 512) {
  const col = makeCanvas(size, size);
  const ctx = col.getContext('2d');
  const hgt = makeCanvas(size, size);
  const hctx = hgt.getContext('2d');
  ctx.fillStyle = 'rgb(74,58,46)';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = 'rgb(150,150,150)';
  hctx.fillRect(0, 0, size, size);
  const rnd = mulberry32(808);
  // 纵向裂纹
  for (let i = 0; i < 420; i++) {
    const x = rnd() * size;
    const w = 1 + rnd() * 6;
    const dark = 0.35 + rnd() * 0.55;
    const shade = rnd() < 0.5 ? 'rgb(46,36,28)' : 'rgb(104,86,68)';
    ctx.fillStyle = shade;
    ctx.globalAlpha = dark * 0.6;
    let px = x;
    for (let y = 0; y < size; y += 12) {
      px += (rnd() - 0.5) * 7;
      ctx.fillRect(px, y, w, 14);
    }
    ctx.globalAlpha = 1;
    hctx.fillStyle = 'rgba(60,60,60,0.6)';
    hctx.fillRect(px - 2, 0, w + 4, size);
  }
  // 苔藓斑块
  for (let i = 0; i < 90; i++) {
    const x = rnd() * size, y = rnd() * size, r = 6 + rnd() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(88,108,64,0.42)');
    g.addColorStop(1, 'rgba(88,108,64,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  grain(ctx, size, size, 20, 4);
  grain(hctx, size, size, 40, 6);
  return {
    map: canvasTexture(col, { repeat: [1, 1] }),
    normalMap: canvasTexture(normalFromHeight(hgt, 2.4), { srgb: false })
  };
}

/* ---------------- 石墙 ---------------- */
export function stoneTextures(size = 512) {
  const col = makeCanvas(size, size);
  const ctx = col.getContext('2d');
  const hgt = makeCanvas(size, size);
  const hctx = hgt.getContext('2d');
  ctx.fillStyle = 'rgb(58,56,52)';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = 'rgb(40,40,40)';
  hctx.fillRect(0, 0, size, size);
  const rnd = mulberry32(555);
  const rows = 6;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * 60;
    while (x < size) {
      const w = 34 + rnd() * 70;
      const h = rh * (0.72 + rnd() * 0.26);
      const y = r * rh + (rh - h) * 0.5 + (rnd() - 0.5) * 4;
      const v = 0.74 + rnd() * 0.5;
      const base = [124 * v, 120 * v, 112 * v];
      ctx.fillStyle = 'rgb(' + base.map((n) => Math.round(clamp(n, 0, 255))).join(',') + ')';
      ctx.beginPath();
      const rr = 3 + rnd() * 4;
      ctx.moveTo(x + rr, y);
      ctx.lineTo(x + w - rr, y + (rnd() - 0.5) * 3);
      ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
      ctx.lineTo(x + w, y + h - rr);
      ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
      ctx.lineTo(x + rr, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
      ctx.lineTo(x, y + rr);
      ctx.quadraticCurveTo(x, y, x + rr, y);
      ctx.fill();
      const gg = ctx.createLinearGradient(x, y, x, y + h);
      gg.addColorStop(0, 'rgba(255,255,255,0.16)');
      gg.addColorStop(0.5, 'rgba(255,255,255,0)');
      gg.addColorStop(1, 'rgba(0,0,0,0.28)');
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill();
      hctx.fillStyle = 'rgb(' + Math.round(120 + rnd() * 70) + ',' + Math.round(120 + rnd() * 70) + ',' + Math.round(120 + rnd() * 70) + ')';
      hctx.beginPath(); hctx.ellipse(x + w / 2, y + h / 2, w / 2 - 1, h / 2 - 1, 0, 0, Math.PI * 2); hctx.fill();
      x += w + 3 + rnd() * 4;
    }
  }
  // 苔藓
  for (let i = 0; i < 70; i++) {
    const x = rnd() * size, y = rnd() * size, r = 5 + rnd() * 22;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(74,92,58,0.4)');
    g.addColorStop(1, 'rgba(74,92,58,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  grain(ctx, size, size, 16, 9);
  return {
    map: canvasTexture(col, { repeat: [1, 1] }),
    normalMap: canvasTexture(normalFromHeight(hgt, 2.0), { srgb: false })
  };
}

/* ---------------- 屋瓦 ---------------- */
export function shingleTextures(size = 512) {
  const col = makeCanvas(size, size);
  const ctx = col.getContext('2d');
  const hgt = makeCanvas(size, size);
  const hctx = hgt.getContext('2d');
  ctx.fillStyle = 'rgb(52,48,46)';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = 'rgb(60,60,60)';
  hctx.fillRect(0, 0, size, size);
  const rnd = mulberry32(1717);
  const rows = 9, rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 11, cw = size / cols;
    const off = (r % 2) * cw * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + off;
      const y = r * rh;
      const v = 0.7 + rnd() * 0.6;
      const base = [92 * v, 84 * v, 80 * v];
      ctx.fillStyle = 'rgb(' + base.map((n) => Math.round(clamp(n, 0, 255))).join(',') + ')';
      ctx.beginPath();
      ctx.moveTo(x + 1, y);
      ctx.lineTo(x + cw - 1, y);
      ctx.lineTo(x + cw - 1, y + rh * 0.82);
      ctx.quadraticCurveTo(x + cw / 2, y + rh * 1.02, x + 1, y + rh * 0.82);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(22,18,16,0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      hctx.fillStyle = 'rgb(' + Math.round(140 + rnd() * 60) + ',140,140)';
      hctx.beginPath();
      hctx.moveTo(x + 1, y); hctx.lineTo(x + cw - 1, y);
      hctx.lineTo(x + cw - 1, y + rh * 0.8);
      hctx.quadraticCurveTo(x + cw / 2, y + rh, x + 1, y + rh * 0.8);
      hctx.closePath(); hctx.fill();
    }
  }
  for (let i = 0; i < 60; i++) {
    const x = rnd() * size, y = rnd() * size, r = 6 + rnd() * 18;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(86,104,66,0.38)');
    g.addColorStop(1, 'rgba(86,104,66,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  grain(ctx, size, size, 14, 12);
  return {
    map: canvasTexture(col, { repeat: [1, 1] }),
    normalMap: canvasTexture(normalFromHeight(hgt, 1.7), { srgb: false })
  };
}

/* ---------------- 泥土小径 ---------------- */
export function dirtTextures(size = 512) {
  const col = makeCanvas(size, size);
  const ctx = col.getContext('2d');
  const hgt = makeCanvas(size, size);
  const hctx = hgt.getContext('2d');
  const img = ctx.createImageData(size, size);
  const himg = hctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const n = fbm2(u * 9, v * 9, 4, 321);
      const p = fbm2(u * 30, v * 30, 3, 77);
      const i = (y * size + x) * 4;
      img.data[i] = clamp(88 + n * 52 + p * 22, 0, 255);
      img.data[i + 1] = clamp(70 + n * 40 + p * 18, 0, 255);
      img.data[i + 2] = clamp(52 + n * 28 + p * 12, 0, 255);
      img.data[i + 3] = 255;
      const hv = clamp(128 + (p - 0.5) * 120 + (n - 0.5) * 60, 0, 255);
      himg.data[i] = himg.data[i + 1] = himg.data[i + 2] = hv; himg.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  hctx.putImageData(himg, 0, 0);
  const rnd = mulberry32(999);
  for (let i = 0; i < 900; i++) {
    const x = rnd() * size, y = rnd() * size, r = 0.6 + rnd() * 2.2;
    ctx.fillStyle = 'rgba(' + Math.round(120 + rnd() * 70) + ',' + Math.round(116 + rnd() * 60) + ',' + Math.round(108 + rnd() * 50) + ',' + (0.25 + rnd() * 0.4) + ')';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  grain(ctx, size, size, 18, 15);
  return {
    map: canvasTexture(col, { repeat: [1, 1] }),
    normalMap: canvasTexture(normalFromHeight(hgt, 1.2), { srgb: false })
  };
}

/* ---------------- 布料 ---------------- */
export function fabricTexture(hex = '#b8a98d', size = 256) {
  const col = makeCanvas(size, size);
  const ctx = col.getContext('2d');
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, size, size);
  const rnd = mulberry32(31);
  ctx.globalAlpha = 0.12;
  for (let i = 0; i < size; i += 3) {
    ctx.fillStyle = i % 6 === 0 ? '#000' : '#fff';
    ctx.fillRect(i, 0, 1.4, size);
    ctx.fillRect(0, i, size, 1.4);
  }
  ctx.globalAlpha = 0.16;
  for (let i = 0; i < 120; i++) {
    const x = rnd() * size, y = rnd() * size;
    ctx.fillStyle = rnd() < 0.5 ? '#2b241c' : '#e8dfd0';
    ctx.fillRect(x, y, 1 + rnd() * 3, 1 + rnd() * 3);
  }
  ctx.globalAlpha = 1;
  grain(ctx, size, size, 22, 17);
  return { map: canvasTexture(col, { repeat: [1, 1] }) };
}

/* ---------------- 植被剪影（alpha 贴图） ---------------- */
export function bladeAlphaTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rnd = mulberry32(4242);
  const blades = 22;
  for (let i = 0; i < blades; i++) {
    const x = (i + 0.5) * (size / blades) + (rnd() - 0.5) * 6;
    const h = size * (0.55 + rnd() * 0.42);
    const w = 3 + rnd() * 4;
    const bend = (rnd() - 0.5) * size * 0.22;
    const g = ctx.createLinearGradient(0, size, 0, size - h);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, size);
    ctx.quadraticCurveTo(x - w / 2 + bend * 0.5, size - h * 0.55, x + bend, size - h);
    ctx.quadraticCurveTo(x + w / 2 + bend * 0.5, size - h * 0.55, x + w / 2, size);
    ctx.closePath();
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  registry.push(t);
  return t;
}

export function fernAlphaTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rnd = mulberry32(6161);
  for (let f = 0; f < 9; f++) {
    const bx = size * (0.12 + rnd() * 0.76);
    const dir = rnd() < 0.5 ? -1 : 1;
    const len = size * (0.55 + rnd() * 0.42);
    const segs = 13;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(bx, size);
    ctx.quadraticCurveTo(bx + dir * len * 0.22, size - len * 0.55, bx + dir * len * 0.36, size - len);
    ctx.stroke();
    for (let s = 1; s <= segs; s++) {
      const t = s / segs;
      const px = bx + dir * len * 0.36 * t * t + dir * len * 0.12 * t * (1 - t);
      const py = size - len * t;
      const ll = (1 - t) * size * 0.14 + 3;
      ctx.lineWidth = 1.5 * (1 - t * 0.6);
      for (const s2 of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo(px + s2 * ll * 0.6, py - ll * 0.35, px + s2 * ll, py - ll * 0.62);
        ctx.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  registry.push(t);
  return t;
}

export function flowerAlphaTexture(size = 128) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rnd = mulberry32(818);
  for (let i = 0; i < 14; i++) {
    const x = size * (0.1 + rnd() * 0.8), y = size * (0.15 + rnd() * 0.75);
    const r = 4 + rnd() * 6;
    const hue = 30 + rnd() * 220;
    ctx.fillStyle = 'hsl(' + hue + ',' + (48 + rnd() * 30) + '%,' + (42 + rnd() * 18) + '%)';
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.52, r * 0.36, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'hsl(46,85%,62%)';
    ctx.beginPath(); ctx.arc(x, y, r * 0.28, 0, Math.PI * 2); ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  registry.push(t);
  return t;
}

/* ---------------- 木牌 ---------------- */
export function signTexture(title = '森林小屋', sub = 'WELCOME', w = 512, h = 192) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(3141);
  ctx.fillStyle = '#7d5a3c';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    ctx.strokeStyle = 'rgba(' + Math.round(60 + rnd() * 60) + ',' + Math.round(44 + rnd() * 40) + ',' + Math.round(30 + rnd() * 26) + ',' + (0.06 + rnd() * 0.18) + ')';
    ctx.lineWidth = 0.6 + rnd() * 1.6;
    const y = rnd() * h;
    ctx.beginPath(); ctx.moveTo(0, y);
    for (let x = 0; x <= w; x += 32) ctx.lineTo(x, y + (rnd() - 0.5) * 6);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(40,28,20,0.55)';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, w - 16, h - 16);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f0e2c4';
  ctx.font = '600 58px "Songti SC","Noto Serif SC",Georgia,serif';
  ctx.fillText(title, w / 2, h / 2 - 12);
  ctx.font = '300 20px Georgia,serif';
  ctx.fillStyle = 'rgba(240,226,196,0.62)';
  ctx.fillText(sub, w / 2, h - 34);
  grain(ctx, w, h, 12, 6);
  return canvasTexture(c, { repeat: [1, 1] });
}

/* ---------------- 窗内暖光贴图 ---------------- */
export function glowTexture(size = 256, color = '#ffca7a') {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, color);
  g.addColorStop(0.35, 'rgba(255,190,110,0.45)');
  g.addColorStop(1, 'rgba(255,170,90,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  registry.push(t);
  return t;
}

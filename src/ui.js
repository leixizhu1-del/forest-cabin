import { SHOTS } from './camera.js';

function el(tag, cls, parent) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (parent) parent.appendChild(e);
  return e;
}

export function initUI(app) {
  const { state, rig } = app;
  const body = document.getElementById('panelBody');
  const panel = document.getElementById('panel');
  const toastEl = document.getElementById('toast');
  const statusText = document.getElementById('statusText');
  const flash = document.getElementById('flash');
  const reticle = document.getElementById('reticle');
  let toastTimer = null;

  const toast = (msg) => {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  };

  const group = (title) => {
    const g = el('div', 'grp', body);
    const t = el('div', 'grp-title', g);
    t.textContent = title;
    return g;
  };

  const slider = (parent, label, min, max, step, value, fmt, onInput) => {
    const row = el('div', 'row', parent);
    const head = el('div', 'row-head', row);
    const l = el('label', null, head);
    l.textContent = label;
    const v = el('span', null, head);
    const input = el('input', null, row);
    input.type = 'range';
    input.min = min; input.max = max; input.step = step; input.value = value;
    const render = (val) => { v.textContent = fmt(val); };
    render(value);
    input.addEventListener('input', () => {
      const val = parseFloat(input.value);
      render(val);
      onInput(val);
    });
    return { input, render };
  };

  const segment = (parent, label, options, active, onChange) => {
    const row = el('div', 'row', parent);
    if (label) {
      const head = el('div', 'row-head', row);
      const l = el('label', null, head);
      l.textContent = label;
    }
    const seg = el('div', 'seg', row);
    const btns = [];
    options.forEach((o) => {
      const b = el('button', o.value === active ? 'on' : '', seg);
      b.textContent = o.label;
      b.addEventListener('click', () => {
        btns.forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        onChange(o.value);
      });
      btns.push(b);
    });
    return { seg, btns };
  };

  const toggle = (parent, label, value, onChange) => {
    const row = el('div', 'toggle', parent);
    const l = el('label', null, row);
    l.textContent = label;
    const sw = el('div', 'switch' + (value ? ' on' : ''), row);
    sw.addEventListener('click', () => {
      const on = !sw.classList.contains('on');
      sw.classList.toggle('on', on);
      onChange(on);
    });
    return sw;
  };

  /* ---------- 画面 ---------- */
  {
    const g = group('画面 / RENDERING');
    segment(g, '画质', [
      { label: '流畅', value: 'low' }, { label: '均衡', value: 'medium' },
      { label: '精细', value: 'high' }, { label: '极致', value: 'ultra' }
    ], state.quality, (v) => { state.quality = v; app.onQuality(v); toast('画质：' + v); });
    slider(g, '曝光', 0.5, 2.0, 0.01, state.exposure, (v) => v.toFixed(2), (v) => { state.exposure = v; app.onState(); });
    slider(g, '泛光', 0, 1.2, 0.01, state.bloom, (v) => v.toFixed(2), (v) => { state.bloom = v; app.onState(); });
    slider(g, '体积光束', 0, 1.4, 0.01, state.rays, (v) => v.toFixed(2), (v) => { state.rays = v; app.onState(); });
    slider(g, '雾气浓度', 0.2, 2.4, 0.01, state.fog, (v) => v.toFixed(2), (v) => { state.fog = v; app.onState(); });
    slider(g, '暗角', 0, 1.5, 0.01, state.vignette, (v) => v.toFixed(2), (v) => { state.vignette = v; app.onState(); });
    slider(g, '胶片颗粒', 0, 0.12, 0.002, state.grain, (v) => v.toFixed(3), (v) => { state.grain = v; app.onState(); });
    slider(g, '风强度', 0, 2.2, 0.01, state.wind, (v) => v.toFixed(2), (v) => { state.wind = v; app.onState(); });
    toggle(g, '电影遮幅 2.39:1', false, (v) => { state.letterbox = v ? 0.11 : 0; app.onState(); });
    toggle(g, '阴影', true, (v) => { state.shadows = v; app.onState(); });
  }

  /* ---------- 时间 ---------- */
  {
    const g = group('时间 / TIME OF DAY');
    const hourFmt = (v) => {
      const h = Math.floor(v), m = Math.round((v - h) * 60);
      return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
    };
    slider(g, '时刻', 0, 24, 0.05, state.hour, hourFmt, (v) => { state.hour = v; app.onState(); });
    segment(g, '', [
      { label: '黎明', value: 6.3 }, { label: '正午', value: 12.6 },
      { label: '黄金时刻', value: 17.9 }, { label: '黄昏', value: 19.6 }, { label: '夜晚', value: 22.5 }
    ], null, (v) => { state.hour = v; app.onState(); toast('时间 ' + hourFmt(v)); });
  }

  /* ---------- 视角 ---------- */
  {
    const g = group('视角 / CAMERA');
    slider(g, '视野 FOV（远近）', 24, 82, 0.5, state.fov, (v) => v.toFixed(0) + '°', (v) => { state.fov = v; rig.setFov(v); });
    slider(g, '镜头距离', 3.5, 55, 0.2, state.orbitDistance, (v) => v.toFixed(1) + 'm', (v) => { state.orbitDistance = v; rig.setOrbitDistance(v); });
    slider(g, '移动速度', 1.2, 6.5, 0.1, state.speed, (v) => v.toFixed(1), (v) => { state.speed = v; rig.speed = v; });
    toggle(g, '环绕自动旋转', false, (v) => { state.autoRotate = v; rig.setAutoRotate(v); });
    toggle(g, '机位自动巡览', false, (v) => { state.autoTour = v; rig.autoTour = v; });
    const shotList = el('div', 'shot-list', g);
    SHOTS.forEach((s, i) => {
      const item = el('div', 'shot-item', shotList);
      const ic = el('i', null, item); ic.textContent = String(i + 1);
      const sp = el('span', null, item); sp.textContent = s.name;
      const em = el('em', null, item); em.textContent = s.desc;
      item.addEventListener('click', () => {
        rig.selectShot(i);
        if (rig.mode !== 'shot') app.onMode('shot');
        toast('机位：' + s.name);
      });
    });
  }

  /* ---------- 声音 ---------- */
  {
    const g = group('声音 / AMBIENCE');
    toggle(g, '环境音', false, (v) => { state.audio = v; app.onState(); });
    slider(g, '音量', 0, 1, 0.01, state.volume, (v) => Math.round(v * 100) + '%', (v) => { state.volume = v; app.onState(); });
  }

  /* ---------- 面板开关 ---------- */
  const btnPanel = document.getElementById('btnPanel');
  btnPanel.addEventListener('click', () => panel.classList.toggle('open'));
  document.getElementById('panelClose').addEventListener('click', () => panel.classList.remove('open'));

  /* ---------- 模式按钮 ---------- */
  const modeButtons = Array.from(document.querySelectorAll('#modeButtons .mb-btn'));
  modeButtons.forEach((b) => {
    b.addEventListener('click', () => app.onMode(b.dataset.mode));
  });
  const setModeUI = (mode) => {
    modeButtons.forEach((b) => b.classList.toggle('is-active', b.dataset.mode === mode));
    reticle.style.display = mode === 'fps' ? '' : 'none';
  };

  /* ---------- 截图 ---------- */
  const btnShot = document.getElementById('btnShot');
  const doShot = () => {
    flash.classList.remove('on');
    void flash.offsetWidth;
    flash.classList.add('on');
    app.onScreenshot();
  };
  btnShot.addEventListener('click', doShot);

  /* ---------- 隐藏界面 ---------- */
  const btnHide = document.getElementById('btnHide');
  const toggleUI = () => {
    document.body.classList.toggle('ui-hidden');
    toast(document.body.classList.contains('ui-hidden') ? '界面已隐藏，按 H 恢复' : '界面已恢复');
  };
  btnHide.addEventListener('click', toggleUI);

  /* ---------- 键盘 ---------- */
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyH') toggleUI();
    if (e.code === 'KeyP') doShot();
    if (e.code === 'Tab') { e.preventDefault(); panel.classList.toggle('open'); }
    if (e.code === 'Digit1') app.onMode('fps');
    if (e.code === 'Digit2') app.onMode('orbit');
    if (e.code === 'Digit3') app.onMode('shot');
    if (e.code === 'KeyN') { rig.nextShot(); toast('机位：' + SHOTS[rig.shotIndex].name); }
  });

  return { toast, setModeUI, statusText, setStatus: (s) => { statusText.innerHTML = s; } };
}

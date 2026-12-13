// 程序化环境音：风、鸟鸣、蟋蟀、篝火 —— 全部用 WebAudio 合成，无音频文件
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.master = null;
    this.volume = 0.55;
    this._birdTimer = 0;
    this._crackTimer = 0;
    this._start = 0;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.ctx.destination);

    // 风：白噪声 → 低通 → 缓慢起伏
    const len = this.ctx.sampleRate * 3;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    this.noiseBuf = buf;

    const src = this.ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.6;
    const g = this.ctx.createGain(); g.gain.value = 0.42;
    src.connect(lp).connect(g).connect(this.master);
    src.start();

    // 风的缓慢脉动
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lfoGain = this.ctx.createGain(); lfoGain.gain.value = 0.22;
    lfo.connect(lfoGain).connect(g.gain);
    lfo.start();

    // 篝火：带通噪声
    const fsrc = this.ctx.createBufferSource();
    fsrc.buffer = buf; fsrc.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.8;
    this.fireGain = this.ctx.createGain(); this.fireGain.gain.value = 0;
    fsrc.connect(bp).connect(this.fireGain).connect(this.master);
    fsrc.start();

    this._start = this.ctx.currentTime;
  }

  setEnabled(on) {
    this.enabled = on;
    if (on) {
      this.init();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    }
    if (this.master) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.linearRampToValueAtTime(on ? this.volume : 0, this.ctx.currentTime + 0.6);
    }
  }

  setVolume(v) {
    this.volume = v;
    if (this.master && this.enabled) {
      this.master.gain.linearRampToValueAtTime(v, this.ctx.currentTime + 0.2);
    }
  }

  chirp(night) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = night ? 'triangle' : 'sine';
    const base = night ? 3200 + Math.random() * 900 : 1700 + Math.random() * 1100;
    osc.frequency.setValueAtTime(base, t0);
    osc.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.7), t0 + 0.06);
    osc.frequency.exponentialRampToValueAtTime(base * 0.75, t0 + 0.18);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.09, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.26);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + 0.3);
  }

  cricket() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 4300 + Math.random() * 400;
      const st = t0 + i * 0.09;
      g.gain.setValueAtTime(0, st);
      g.gain.linearRampToValueAtTime(0.035, st + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0005, st + 0.05);
      osc.connect(g).connect(this.master);
      osc.start(st);
      osc.stop(st + 0.07);
    }
  }

  crackle() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const n = Math.random();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(400 + n * 1800, t0);
    osc.frequency.exponentialRampToValueAtTime(120, t0 + 0.09);
    g.gain.setValueAtTime(0.05 + Math.random() * 0.05, t0);
    g.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.12);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + 0.14);
  }

  update(dt, cameraPos, firePos, nightAmount) {
    if (!this.ctx || !this.enabled) return;
    const d = cameraPos.distanceTo(firePos);
    if (this.fireGain) {
      const target = Math.max(0, 1 - d / 9) * 0.16;
      this.fireGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
    }
    this._birdTimer -= dt;
    if (this._birdTimer <= 0) {
      this._birdTimer = nightAmount > 0.6 ? 1.2 + Math.random() * 2.2 : 2.6 + Math.random() * 6.5;
      if (Math.random() < 0.6) this.chirp(nightAmount > 0.6);
    }
    if (nightAmount > 0.55) {
      this._crackTimer -= dt;
      if (this._crackTimer <= 0) {
        this._crackTimer = 0.8 + Math.random() * 2.4;
        this.cricket();
      }
    }
    if (d < 9) {
      this._crackTimer -= dt * 0.02;
      if (this._crackTimer <= 0) {
        this._crackTimer = 0.12 + Math.random() * 0.5;
        this.crackle();
      }
    }
  }
}

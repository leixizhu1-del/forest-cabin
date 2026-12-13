import * as THREE from 'three';

// 统一的时间轴：0 点为午夜，12.5 点为正午
const KEYS = [
  { h: 0.0,  zenith: 0x050a16, horizon: 0x0b1626, ground: 0x060b12, sun: 0xcfe0ff, glow: 0.30, star: 1.0,  cloud: 0.30, light: 0x8fa8d8, lightI: 0.16, amb: 0.12, fog: 0x0b1622, fogD: 0.0125, exp: 0.95 },
  { h: 4.6,  zenith: 0x0b1428, horizon: 0x3a3352, ground: 0x0d1018, sun: 0xb9c6e8, glow: 0.35, star: 0.55, cloud: 0.40, light: 0x9fb0d0, lightI: 0.22, amb: 0.16, fog: 0x1b2438, fogD: 0.0135, exp: 1.0 },
  { h: 6.4,  zenith: 0x2c4368, horizon: 0xe0925f, ground: 0x2a2a26, sun: 0xffb070, glow: 1.05, star: 0.10, cloud: 0.52, light: 0xffb47a, lightI: 1.45, amb: 0.30, fog: 0xb98a63, fogD: 0.0165, exp: 1.02 },
  { h: 9.0,  zenith: 0x3a6aa6, horizon: 0xcfd8cd, ground: 0x39412f, sun: 0xfff0cd, glow: 0.72, star: 0.0,  cloud: 0.42, light: 0xffe6b8, lightI: 2.35, amb: 0.42, fog: 0xc3c9bd, fogD: 0.0115, exp: 1.0 },
  { h: 12.6, zenith: 0x2c66b4, horizon: 0xcfe0e6, ground: 0x3d4632, sun: 0xfff7e2, glow: 0.55, star: 0.0,  cloud: 0.36, light: 0xfff5e2, lightI: 2.75, amb: 0.50, fog: 0xc6d3d6, fogD: 0.0095, exp: 0.98 },
  { h: 16.8, zenith: 0x3a6a9c, horizon: 0xe4c38c, ground: 0x44442f, sun: 0xffe0a8, glow: 0.86, star: 0.0,  cloud: 0.44, light: 0xffd79a, lightI: 2.6, amb: 0.44, fog: 0xd0b98d, fogD: 0.0115, exp: 1.0 },
  { h: 18.4, zenith: 0x2c4670, horizon: 0xe89a58, ground: 0x3a3527, sun: 0xffab55, glow: 1.02, star: 0.04, cloud: 0.50, light: 0xffa459, lightI: 2.65, amb: 0.34, fog: 0xca9268, fogD: 0.0150, exp: 1.04 },
  { h: 19.8, zenith: 0x16223e, horizon: 0xb05a40, ground: 0x26241f, sun: 0xff7a3c, glow: 1.08, star: 0.18, cloud: 0.55, light: 0xe8763c, lightI: 1.15, amb: 0.26, fog: 0x74504a, fogD: 0.0165, exp: 1.06 },
  { h: 21.2, zenith: 0x070c1c, horizon: 0x2b3350, ground: 0x101410, sun: 0xc2d2f0, glow: 0.55, star: 0.70, cloud: 0.38, light: 0x8fa4cc, lightI: 0.45, amb: 0.16, fog: 0x1a2436, fogD: 0.0135, exp: 0.98 },
  { h: 24.0, zenith: 0x050a16, horizon: 0x0b1626, ground: 0x060b12, sun: 0xcfe0ff, glow: 0.30, star: 1.0,  cloud: 0.30, light: 0x8fa8d8, lightI: 0.16, amb: 0.12, fog: 0x0b1622, fogD: 0.0125, exp: 0.95 }
];

const c1 = new THREE.Color(), c2 = new THREE.Color();

export function sampleTime(hour) {
  hour = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].h <= hour) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = THREE.MathUtils.clamp((hour - a.h) / (b.h - a.h), 0, 1);
  const mixC = (ka, kb) => {
    c1.setHex(ka); c2.setHex(kb);
    return c1.clone().lerp(c2, t);
  };
  const lerp = (x, y) => x + (y - x) * t;
  const desat = (col, k) => {
    const hsl = { h: 0, s: 0, l: 0 };
    col.getHSL(hsl);
    col.setHSL(hsl.h, hsl.s * (1 - k), hsl.l);
    return col;
  };
  // 太阳 / 月亮方位
  const dayFrac = (hour - 5.4) / 14.2 * Math.PI;
  let elev = Math.sin(dayFrac) * 1.05;
  let azim = -(hour - 12.6) * 0.235;
  if (hour > 12.6) azim -= 0.92 * Math.min(1, (hour - 12.6) / 3.0);
  const isNight = elev < -0.10;
  if (isNight) {
    elev = -elev * 0.62;
    azim = azim + Math.PI * 0.95;
  }
  const lightElev = Math.max(0.035, elev);
  const sunDir = new THREE.Vector3(
    Math.cos(azim) * Math.cos(lightElev),
    Math.sin(lightElev),
    Math.sin(azim) * Math.cos(lightElev)
  ).normalize();
  return {
    hour, isNight,
    zenith: mixC(a.zenith, b.zenith),
    horizon: mixC(a.horizon, b.horizon),
    ground: mixC(a.ground, b.ground),
    sunColor: mixC(a.sun, b.sun),
    cloudLight: mixC(a.horizon, b.horizon).multiplyScalar(1.18),
    cloudDark: mixC(a.zenith, b.zenith).multiplyScalar(1.1),
    glow: lerp(a.glow, b.glow),
    star: lerp(a.star, b.star),
    cloud: lerp(a.cloud, b.cloud),
    lightColor: mixC(a.light, b.light),
    lightIntensity: lerp(a.lightI, b.lightI),
    ambient: lerp(a.amb, b.amb) * 1.25,
    fogColor: desat(mixC(a.fog, b.fog), 0.42),
    fogDensity: lerp(a.fogD, b.fogD) * 0.76,
    exposure: lerp(a.exp, b.exp) * 0.96,
    sunDir
  };
}

const vert = `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w;
}
`;

const frag = `
precision highp float;
varying vec3 vDir;
uniform vec3 uZenith, uHorizon, uGround, uSunColor, uCloudLight, uCloudDark;
uniform vec3 uSunDir;
uniform float uGlow, uStars, uCloud, uTime;

float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  float a = h21(i), b = h21(i+vec2(1.0,0.0));
  float c = h21(i+vec2(0.0,1.0)), d = h21(i+vec2(1.0,1.0));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  for(int i=0;i<5;i++){ s += a*vnoise(p); p *= 2.03; a *= 0.5; }
  return s;
}

void main() {
  vec3 d = normalize(vDir);
  float up = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(up, 0.42));
  col = mix(col, uGround, smoothstep(0.0, -0.14, d.y));

  float cd = dot(d, uSunDir);
  float disc = smoothstep(0.9995, 0.99975, cd);
  float halo = pow(max(cd, 0.0), 340.0) * 1.2 + pow(max(cd, 0.0), 14.0) * 0.14 + pow(max(cd, 0.0), 3.0) * 0.03;
  col += uSunColor * (disc * 4.2 + halo * uGlow);

  if(d.y > 0.008){
    vec2 p = d.xz / (d.y + 0.14);
    float n = fbm(p * 1.35 + vec2(uTime * 0.0035, uTime * 0.0018));
    float n2 = fbm(p * 3.1 - vec2(uTime * 0.0022, 0.0));
    float cl = smoothstep(0.50, 0.82, n * 0.75 + n2 * 0.25) * uCloud * smoothstep(0.0, 0.30, d.y);
    float edge = smoothstep(0.50, 0.70, n);
    vec3 cc = mix(uCloudDark, uCloudLight, edge);
    cc += uSunColor * pow(max(cd, 0.0), 8.0) * 0.28 * edge;
    col = mix(col, cc, cl * 0.88);
  }

  if(uStars > 0.01){
    vec3 sp = floor(d * 420.0);
    float s = h21(sp.xy + sp.z * 7.1);
    float tw = step(0.9975, s) * (0.55 + 0.45 * sin(uTime * 2.2 + s * 61.0));
    col += vec3(tw) * uStars * smoothstep(0.02, 0.32, d.y) * 1.4;
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

export class SkyDome {
  constructor() {
    this.uniforms = {
      uZenith: { value: new THREE.Color(0x2c66b4) },
      uHorizon: { value: new THREE.Color(0xcfe0e6) },
      uGround: { value: new THREE.Color(0x3d4632) },
      uSunColor: { value: new THREE.Color(0xfff7e2) },
      uCloudLight: { value: new THREE.Color(0xffffff) },
      uCloudDark: { value: new THREE.Color(0x8090a8) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.6) },
      uGlow: { value: 0.6 },
      uStars: { value: 0.0 },
      uCloud: { value: 0.4 },
      uTime: { value: 0 }
    };
    const geo = new THREE.SphereGeometry(1, 48, 32);
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: vert,
      fragmentShader: frag,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.scale.setScalar(600);
    this.mesh.renderOrder = -1000;
    this.mesh.frustumCulled = false;
  }
  update(p, time) {
    const u = this.uniforms;
    u.uZenith.value.copy(p.zenith);
    u.uHorizon.value.copy(p.horizon);
    u.uGround.value.copy(p.ground);
    u.uSunColor.value.copy(p.sunColor);
    u.uCloudLight.value.copy(p.cloudLight);
    u.uCloudDark.value.copy(p.cloudDark);
    u.uSunDir.value.copy(p.sunDir);
    u.uGlow.value = p.glow;
    u.uStars.value = p.star;
    u.uCloud.value = p.cloud;
    u.uTime.value = time;
  }
}

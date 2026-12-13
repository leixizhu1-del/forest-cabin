import * as THREE from 'three';

export const windUniforms = {
  uTime: { value: 0 },
  uWindStrength: { value: 1.0 }
};

// 给材质注入风动顶点位移：草叶与树冠共用同一时钟
export function applyWind(material, opts = {}) {
  const strength = opts.strength === undefined ? 0.12 : opts.strength;
  const heightScale = opts.heightScale === undefined ? 1.0 : opts.heightScale;
  const freq = opts.freq === undefined ? 1.0 : opts.freq;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uWindAmount = { value: strength };
    shader.uniforms.uHeightScale = { value: heightScale };
    shader.uniforms.uFreq = { value: freq };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWindStrength;\nuniform float uWindAmount;\nuniform float uHeightScale;\nuniform float uFreq;')
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'float wPhase = 0.0;',
        '#ifdef USE_INSTANCING',
        '  wPhase = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.24;',
        '#endif',
        'float wH = clamp(position.y * uHeightScale, 0.0, 1.0);',
        'float sway = sin(uTime * uFreq * 1.15 + wPhase) * 0.62 + sin(uTime * uFreq * 2.37 + wPhase * 1.7) * 0.38;',
        'float gust = 0.72 + 0.28 * sin(uTime * 0.21 + wPhase * 0.3);',
        'transformed.x += sway * uWindAmount * uWindStrength * wH * wH * gust;',
        'transformed.z += sway * uWindAmount * uWindStrength * 0.55 * wH * wH * gust;'
      ].join('\n'));
  };
  material.customProgramCacheKey = () => 'wind' + strength + '_' + heightScale + '_' + freq;
  return material;
}

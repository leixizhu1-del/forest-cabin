import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const GodRayShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSunPos: { value: new THREE.Vector2(0.5, 0.9) },
    uSunColor: { value: new THREE.Color(0xffcf9a) },
    uStrength: { value: 0.55 },
    uThreshold: { value: 0.72 },
    uWeight: { value: 0.055 },
    uDecay: { value: 0.965 },
    uExposure: { value: 0.34 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform vec2 uSunPos;
    uniform vec3 uSunColor;
    uniform float uStrength, uThreshold, uWeight, uDecay, uExposure;
    varying vec2 vUv;
    const int SAMPLES = 42;
    void main(){
      vec4 base = texture2D(tDiffuse, vUv);
      if(uStrength < 0.005){ gl_FragColor = base; return; }
      vec2 coord = vUv;
      vec2 dir = (uSunPos - coord) / float(SAMPLES);
      float illum = 1.0;
      vec3 acc = vec3(0.0);
      for(int i = 0; i < SAMPLES; i++){
        coord += dir;
        vec3 s = texture2D(tDiffuse, clamp(coord, 0.0, 1.0)).rgb;
        s = max(s - uThreshold, 0.0);
        acc += s * illum * uWeight;
        illum *= uDecay;
      }
      vec3 col = base.rgb + acc * uExposure * uSunColor * uStrength;
      gl_FragColor = vec4(col, base.a);
    }
  `
};

export const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.78 },
    uGrain: { value: 0.032 },
    uTime: { value: 0 },
    uAberration: { value: 0.0022 },
    uLetterbox: { value: 0.0 },
    uSaturation: { value: 1.12 },
    uContrast: { value: 1.12 },
    uLift: { value: 0.12 },
    uWarm: { value: 0.14 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uVignette, uGrain, uTime, uAberration, uLetterbox, uSaturation, uContrast, uLift, uWarm;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec2 d = uv - 0.5;
      float r = texture2D(tDiffuse, uv + d * uAberration).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - d * uAberration).b;
      vec3 col = vec3(r, g, b);
      col = (col - 0.5) * uContrast + 0.5;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSaturation);
      col += uLift * vec3(0.018, 0.014, 0.008);
      col.r *= 1.0 + uWarm * 0.12;
      col.b *= 1.0 - uWarm * 0.12;
      float v = smoothstep(1.02, 0.30, length(d) * 1.42);
      col *= mix(1.0, v, uVignette);
      float n = hash(uv * vec2(1024.0, 768.0) + fract(uTime) * 91.7);
      col += (n - 0.5) * uGrain;
      if(uLetterbox > 0.001 && (uv.y < uLetterbox || uv.y > 1.0 - uLetterbox)) col = vec3(0.0);
      gl_FragColor = vec4(col, 1.0);
    }
  `
};

export function createComposer(renderer, scene, camera, quality) {
  const size = renderer.getSize(new THREE.Vector2());
  const dpr = renderer.getPixelRatio();
  const rt = new THREE.WebGLRenderTarget(size.x * dpr, size.y * dpr, {
    type: THREE.HalfFloatType,
    samples: quality.msaa
  });
  const composer = new EffectComposer(renderer, rt);
  composer.setSize(size.x, size.y);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const godPass = new ShaderPass(GodRayShader);
  composer.addPass(godPass);

  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.42, 0.72, 0.86);
  composer.addPass(bloom);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const gradePass = new ShaderPass(GradeShader);
  composer.addPass(gradePass);

  return { composer, renderPass, godPass, bloom, outputPass, gradePass };
}

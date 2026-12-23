import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 霜脉天幕：深冷蓝灰三段渐变 + 远处低角度冷白侧逆光晕 + 破晓淡金辉光。
 *
 * 破晓不是闪光事件：同一球壳上，暖金辉光只随破晓包络从 0 平滑升到稳定值，
 * 没有光柱、没有耀斑；晶体着色器读取同一方向与强度，让透射 / 反射 / 折射
 * 与天幕同步变暖。
 */

export interface FrostSkyPalette {
  top: string;
  mid: string;
  horizon: string;
  coldGlow: string;
  warm: string;
}

export const DEFAULT_FROST_SKY_PALETTE: FrostSkyPalette = {
  top: '#060d17',
  mid: '#12233a',
  horizon: '#2d4a68',
  coldGlow: '#d2e9ff',
  warm: '#f2d5a0',
};

export interface FrostSkyOptions extends Partial<FrostSkyPalette> {
  radius?: number;
  /** 暖光来向（世界空间，指向光源） */
  warmDirection?: [number, number, number];
  /** 冷侧逆光来向（世界空间，指向光源） */
  keyDirection?: [number, number, number];
  name?: string;
}

export interface FrostSkyLayer extends EffectLayer<THREE.Mesh> {
  setDawn(dawn: number): void;
  setPalette(palette: Partial<FrostSkyPalette>): void;
}

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uColdGlow;
  uniform vec3 uWarm;
  uniform vec3 uColdDir;
  uniform vec3 uWarmDir;
  uniform float uDawn;
  uniform float uColdEnergy;
  varying vec3 vDir;

  float skyHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;
    vec3 col = h > 0.0
      ? mix(uMid, uTop, smoothstep(0.0, 0.8, h))
      : mix(uMid, uHorizon, smoothstep(0.0, 0.55, -h));
    // 低处压暗，让冷光晕与暖金成为唯一亮区（影调分层）
    col *= mix(0.62, 1.0, smoothstep(-0.7, 0.15, h));

    // 远处冷白侧逆光晕：紧光核 + 宽散射两层，只给出「光从哪来」，不制造光束
    float coldDot = max(dot(dir, normalize(uColdDir)), 0.0);
    float coldTight = pow(coldDot, 14.0);
    float coldWide = pow(coldDot, 2.6);
    col += uColdGlow * (0.55 * coldTight + 0.2 * coldWide) * uColdEnergy;

    // 破晓：远处低角度极淡暖金辉光，只收束在暖光来向附近的一小条天区；
    // 视角正对暖光来向，指数必须高、强度必须低，否则整片天幕被染成暖黄洗屏
    float warmDot = max(dot(dir, normalize(uWarmDir)), 0.0);
    float warmHalo = pow(warmDot, 110.0);
    vec2 flatDir = normalize(vec2(dir.x, dir.z) + vec2(1e-5));
    vec2 flatWarm = normalize(vec2(uWarmDir.x, uWarmDir.z) + vec2(1e-5));
    float band = exp(-pow((h - 0.04) / 0.07, 2.0)) * pow(smoothstep(0.82, 0.995, dot(flatDir, flatWarm)), 6.0);
    col += uWarm * uDawn * (0.2 * warmHalo + 0.018 * band);

    // 极轻的抖动，避免大面积暗部渐变在 8bit 下起带
    float dither = (skyHash(gl_FragCoord.xy) - 0.5) * 0.0025;
    col += dither;

    gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
  }
`;

export function createFrostSky(options: FrostSkyOptions = {}): FrostSkyLayer {
  const palette: FrostSkyPalette = { ...DEFAULT_FROST_SKY_PALETTE, ...options };
  const radius = options.radius ?? 80;
  const geometry = new THREE.SphereGeometry(radius, 48, 32);
  const uniforms = {
    uTop: { value: new THREE.Color(palette.top) },
    uMid: { value: new THREE.Color(palette.mid) },
    uHorizon: { value: new THREE.Color(palette.horizon) },
    uColdGlow: { value: new THREE.Color(palette.coldGlow) },
    uWarm: { value: new THREE.Color(palette.warm) },
    uColdDir: { value: new THREE.Vector3(...(options.keyDirection ?? [-0.55, 0.48, -0.42])).normalize() },
    uWarmDir: { value: new THREE.Vector3(...(options.warmDirection ?? [0.35, 0.06, -0.93])).normalize() },
    uDawn: { value: 0 },
    uColdEnergy: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'frost-sky';
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  return {
    object: mesh,
    update({ energy }) {
      uniforms.uColdEnergy.value = energy ?? 1;
    },
    setDawn(dawn) {
      uniforms.uDawn.value = Math.max(0, Math.min(1, dawn));
    },
    setPalette(next) {
      Object.assign(palette, next);
      uniforms.uTop.value.set(palette.top);
      uniforms.uMid.value.set(palette.mid);
      uniforms.uHorizon.value.set(palette.horizon);
      uniforms.uColdGlow.value.set(palette.coldGlow);
      uniforms.uWarm.value.set(palette.warm);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

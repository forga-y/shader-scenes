import * as THREE from 'three';
import { WIND_GLSL } from '../../subjects/flora/maple/shaders';
import { displayColor } from '../../subjects/flora/shared/display';
import { getTileNoiseTexture } from '../../subjects/flora/shared/tileNoise';
import { getBreezeTexture } from '../../subjects/flora/shared/windField';
import type { EffectLayer } from '../types';

/**
 * 远海海面：多尺度解析波浪 + 菲涅尔天空反射 + 云隙光下的破碎金色浪尖高光。
 *
 * 波浪相位取闭环相位的整数倍频，噪声细纹用圆周漂移；高光由光落点周围的
 * 椭圆光池 × 波面法线镜面项 × 噪声破碎阈值共同决定，随波峰移动、光退场时
 * 同步消失，不是固定亮带。
 */
export interface CoastSeaPalette {
  deep: string;
  shallow: string;
  skyReflect: string;
  glint: string;
  haze: string;
}

export const DEFAULT_COAST_SEA_PALETTE: CoastSeaPalette = {
  deep: '#2c3d4a',
  shallow: '#46586a',
  skyReflect: '#5a6a78',
  glint: '#f2c98a',
  haze: '#a9b6bd',
};

const VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uSkyReflect;
  uniform vec3 uGlint;
  uniform vec3 uHaze;
  uniform vec3 uLightDir;
  uniform vec2 uLightTarget;
  uniform float uLightEnergy;
  uniform float uLightRadius;
  uniform float uPhase;
  uniform float uWave;
  uniform sampler2D uNoiseMap;
  varying vec3 vWorld;
  ${WIND_GLSL}

  float seaWave(vec2 p, float ph) {
    float h = 0.0;
    h += sin(dot(p, vec2(0.19, 0.16)) + ph) * 0.4;
    h += sin(dot(p, vec2(-0.25, 0.29)) + ph * 2.0 + 1.3) * 0.28;
    h += sin(dot(p, vec2(0.41, -0.17)) + ph * 3.0 + 2.4) * 0.17;
    h += sin(dot(p, vec2(-0.35, -0.44)) + ph * 4.0 + 0.7) * 0.1;
    return h;
  }

  void main() {
    vec2 p = vWorld.xz;
    float ph = uPhase;
    float e = 0.6;
    float h0 = seaWave(p, ph);
    float hx = seaWave(p + vec2(e, 0.0), ph);
    float hz = seaWave(p + vec2(0.0, e), ph);

    // 细纹：两层不同尺度的无缝噪声，圆周漂移保证首尾同帧
    vec2 q = p * 0.017 + vec2(cos(ph), sin(ph)) * 0.035;
    vec2 q2 = p * 0.045 + vec2(cos(ph * 2.0 + 1.1), sin(ph * 2.0 + 1.1)) * 0.05;
    float n0 = texture2D(uNoiseMap, q).r;
    float nx = texture2D(uNoiseMap, q + vec2(0.014, 0.0)).r;
    float nz = texture2D(uNoiseMap, q + vec2(0.0, 0.014)).r;
    float m0 = texture2D(uNoiseMap, q2).g;
    float mx = texture2D(uNoiseMap, q2 + vec2(0.03, 0.0)).g;
    float mz = texture2D(uNoiseMap, q2 + vec2(0.0, 0.03)).g;

    float slope = uWave;
    float dx = ((hx - h0) / e) * 0.72 * slope + (nx - n0) * 2.0 + (mx - m0) * 1.0;
    float dz = ((hz - h0) / e) * 0.72 * slope + (nz - n0) * 2.0 + (mz - m0) * 1.0;
    vec3 N = normalize(vec3(-dx * 1.5, 1.0, -dz * 1.5));
    vec3 V = normalize(cameraPosition - vWorld);
    float ndv = max(dot(N, V), 0.0);
    float fres = pow(1.0 - ndv, 4.0);

    float dist = length(vWorld - cameraPosition);
    float farT = smoothstep(190.0, 340.0, dist);
    // 岸线随 x 蜿蜒（与 coastMeadow.shoreZ 同一公式），近岸浅水色带跟着海岸线走，不出现笔直亮带
    float shoreLine = -21.0 + 2.6 * wmN2(vec2(vWorld.x * 0.045 + 4.1, 1.7)) + 1.0 * sin(vWorld.x * 0.11 + 0.6);
    float shoreT = 1.0 - smoothstep(shoreLine - 25.0, shoreLine - 9.0, vWorld.z);
    vec3 base = mix(uDeep, uShallow, clamp(0.2 + 0.5 * fres + shoreT * 0.35, 0.0, 1.0));
    vec3 col = mix(base, uSkyReflect, clamp(fres * 1.15, 0.0, 1.0));
    col += uSkyReflect * smoothstep(0.35, 1.0, h0 * 0.5 + 0.5) * 0.045;

    // 云隙光：镜面高光 × 光池 × 高频破碎（细碎浪尖闪点，不是整片暖带）
    vec3 L = normalize(uLightDir);
    vec3 H = normalize(L + V);
    float ndh = max(dot(N, H), 0.0);
    float spec = pow(ndh, 70.0);
    vec2 d = p - uLightTarget;
    float r2 = max(uLightRadius * uLightRadius, 1.0);
    float pool = exp(-(d.x * d.x) / (r2 * 2.4) - (d.y * d.y) / (r2 * 0.9));
    float sparkleA = texture2D(uNoiseMap, p * 0.19 + vec2(cos(ph * 3.0), sin(ph * 3.0)) * 0.09).b;
    float sparkleB = texture2D(uNoiseMap, p * 0.068 + vec2(sin(ph * 2.0 + 1.3), cos(ph * 2.0 + 1.3)) * 0.06).r;
    // 第三层高频噪声把浪脊上连续的镜面亮带打碎成点状闪点
    float sparkleC = texture2D(uNoiseMap, p * 0.47 + vec2(cos(ph * 3.0 + 2.1), sin(ph * 3.0 + 2.1)) * 0.12).b;
    float breakUp = smoothstep(0.5, 0.78, sparkleA * 0.5 + sparkleB * 0.3 + sparkleC * 0.34);
    float raw = (spec * 1.9 + pow(ndh, 24.0) * 0.05 + pow(ndh, 9.0) * 0.03) * breakUp * pool * uLightEnergy;
    // 窄阈值几乎二值化：浪尖要么是亮金闪点，要么不亮（中低亮度暖色叠在蓝海上会发绿）
    float glint = smoothstep(0.4, 0.47, raw) * (1.0 - farT * 0.6);
    // 高光色往暖白拉一点：纯暖金加法在 R 通道先饱和，剩下的 G 会把亮点染成黄绿
    col += mix(uGlint, vec3(1.0), 0.3) * glint * 0.78;

    col = mix(col, mix(uHaze, uSkyReflect, 0.5), clamp(farT * 0.62, 0.0, 1.0));
    // 矩形海面侧边渐隐到雾色：斜角下不会看到硬直的平面边界
    float sideFade = 1.0 - smoothstep(250.0, 375.0, abs(vWorld.x));
    col = mix(mix(uHaze, uSkyReflect, 0.5), col, sideFade);
    gl_FragColor = vec4(wmDisplay(col), 1.0);
  }
`;

export interface CoastSeaLayer extends EffectLayer<THREE.Mesh> {
  setPalette(palette: Partial<CoastSeaPalette>): void;
  setLight(target: readonly [number, number], energy: number, radius: number): void;
  setLightDirection(direction: THREE.Vector3): void;
  setWave(wave: number): void;
}

export interface CoastSeaOptions extends Partial<CoastSeaPalette> {
  name?: string;
}

export function createCoastSea(options: CoastSeaOptions = {}): CoastSeaLayer {
  const palette: CoastSeaPalette = { ...DEFAULT_COAST_SEA_PALETTE, ...options };
  const uniforms = {
    uDeep: { value: displayColor(palette.deep) },
    uShallow: { value: displayColor(palette.shallow) },
    uSkyReflect: { value: displayColor(palette.skyReflect) },
    uGlint: { value: displayColor(palette.glint) },
    uHaze: { value: displayColor(palette.haze) },
    uLightDir: { value: new THREE.Vector3(0.2, 0.9, -0.35).normalize() },
    uLightTarget: { value: new THREE.Vector2(0, -40) },
    uLightEnergy: { value: 0 },
    uLightRadius: { value: 8 },
    uPhase: { value: 0 },
    uWave: { value: 1 },
    uNoiseMap: { value: getTileNoiseTexture() },
    uWindMap: { value: getBreezeTexture() },
  };
  // 远海：近边铺到 z=+50（覆盖草甸近端沉入水下的地形，杜绝草海之间的黑色空档），
  // 远边到 z=-394（相机 far=400 之前）；宽度 760 覆盖斜角视野
  const geometry = new THREE.PlaneGeometry(760, 444, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    fog: false,
    depthWrite: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'coast-sea';
  // 中心 z=-172：几何 z 范围 [-394, +50]
  mesh.position.set(0, 0, -172);
  mesh.renderOrder = -2;
  mesh.frustumCulled = false;

  return {
    object: mesh,
    update(frame) {
      uniforms.uPhase.value = frame.progress * Math.PI * 2 * 3;
    },
    setPalette(next) {
      Object.assign(palette, next);
      displayColor(palette.deep, uniforms.uDeep.value);
      displayColor(palette.shallow, uniforms.uShallow.value);
      displayColor(palette.skyReflect, uniforms.uSkyReflect.value);
      displayColor(palette.glint, uniforms.uGlint.value);
      displayColor(palette.haze, uniforms.uHaze.value);
    },
    setLight(target, energy, radius) {
      uniforms.uLightTarget.value.set(target[0], target[1]);
      uniforms.uLightEnergy.value = energy;
      uniforms.uLightRadius.value = radius;
    },
    setLightDirection(direction) {
      uniforms.uLightDir.value.copy(direction).normalize();
    },
    setWave(wave) {
      uniforms.uWave.value = wave;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

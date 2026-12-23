import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 渐变天幕层：一只内向的大球壳，自上而下三段渐变 + 地平线一线辉光，
 * 并可选承载球面环境大气（月晕散射、云隙月光束、低空雾环）。
 *
 * 纯色背景会让夜空读成一张贴纸：没有「天顶更深、地平线稍亮」的纵深，
 * 也没有一条把空间压住的水平线。月光薄雾、光束与低雾同样属于天空环境本身——
 * 它们在这里按**视线方向 vDir** 求值画在球壳上（update 传入 camera 时球心跟随相机，
 * 等价于无限远天幕），360° 连续、无 UV 接缝、无矩形硬边，自由环绕与拉远缩放都不会穿帮。
 * 场景里固定位置的 billboard 柔光片只用于灯芯、火舌等具体局部光源。
 *
 * 它不认识任何主体：只接收颜色、辉光与环境大气能量参数。
 */

export interface GradientDomePalette {
  topColor: string;
  midColor: string;
  bottomColor: string;
  horizonGlow: string;
}

/** 球面环境大气（全部默认关闭：能量为 0 时对应项完全不计算，老场景画面逐像素不变） */
export interface GradientDomeAtmosphere {
  /** 指向月光源的球面方向（自动归一化） */
  moonDir: [number, number, number];
  /** 月晕 / 薄云散射色 */
  moonColor: string;
  /** 月光束色 */
  shaftColor: string;
  /** 低空雾环色 */
  mistColor: string;
  /** 月晕薄雾能量，0 关闭 */
  hazeEnergy: number;
  /** 月光束能量，0 关闭 */
  shaftEnergy: number;
  /** 地平线雾环能量，0 关闭 */
  mistEnergy: number;
  /** 雾环中心的方向 y（-0.05 ~ 0.05 对应眼平附近低空），默认 -0.02 */
  mistHeight: number;
}

export interface GradientDomeOptions extends Partial<GradientDomePalette> {
  /** 球壳半径（世界单位），默认 120 */
  radius?: number;
  /** 地平线辉光强度 0..1，默认 0.35 */
  glow?: number;
  /** 地平线辉光的垂直宽度（方向 y 的高斯半径），默认 0.05 */
  glowWidth?: number;
  atmosphere?: Partial<GradientDomeAtmosphere>;
  name?: string;
}

export interface GradientDomeLayer extends EffectLayer<THREE.Mesh> {
  setPalette(palette: Partial<GradientDomePalette>): void;
  setAtmosphere(atmosphere: Partial<GradientDomeAtmosphere>): void;
}

const DEFAULT_PALETTE: GradientDomePalette = {
  topColor: '#05070f',
  midColor: '#0d1830',
  bottomColor: '#070b16',
  horizonGlow: '#1b3a5c',
};

const DEFAULT_ATMOSPHERE: GradientDomeAtmosphere = {
  moonDir: [0.36, 0.62, -0.7],
  moonColor: '#7fa8d8',
  shaftColor: '#9cc2e8',
  mistColor: '#6f94c2',
  hazeEnergy: 0,
  shaftEnergy: 0,
  mistEnergy: 0,
  mistHeight: -0.02,
};

const VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uMid;
  uniform vec3 uBottom;
  uniform vec3 uGlow;
  uniform float uGlowEnergy;
  uniform float uGlowWidth;

  uniform vec3 uMoonDir;
  uniform vec3 uMoonColor;
  uniform vec3 uShaftColor;
  uniform vec3 uMistColor;
  uniform float uHazeEnergy;
  uniform float uShaftEnergy;
  uniform float uMistEnergy;
  uniform float uMistHeight;
  uniform float uTime;

  varying vec3 vDir;

  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), f.x),
          mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
      mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x),
          mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
      f.z);
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;
    vec3 col = h > 0.0
      ? mix(uMid, uTop, smoothstep(0.0, 0.6, h))
      : mix(uMid, uBottom, smoothstep(0.0, 0.35, -h));
    // 地平线一线极淡辉光：把空间压住，不让主体悬在纯色里
    float band = exp(-pow(h / max(1e-4, uGlowWidth), 2.0));
    col += uGlow * band * uGlowEnergy;

    // ---- 球面环境大气：按视线方向计算，任何环绕角与缩放距离下都没有面片边界 ----
    if (uHazeEnergy > 0.0 || uShaftEnergy > 0.0 || uMistEnergy > 0.0) {
      float mu = clamp(dot(dir, uMoonDir), -1.0, 1.0);
      float theta = acos(mu);
      float above = smoothstep(-0.18, 0.12, h);

      // 1) 月晕 / 月光薄雾：宽中窄三尺度角向散射 + 薄云噪声，无圆盘硬芯
      if (uHazeEnergy > 0.0) {
        vec3 np = dir * 3.2 + vec3(uTime * 0.04, uTime * 0.025, -uTime * 0.03);
        float cloud = noise3(np) * 0.62 + noise3(np * 2.3 + 7.1) * 0.38;
        float broad = exp(-theta * theta * 2.2) * 0.5 * (0.6 + 0.4 * cloud);
        float halo = exp(-theta * theta * 26.0) * 0.62 * (0.55 + 0.45 * cloud);
        float inner = exp(-theta * theta * 120.0) * 0.35;
        col += uMoonColor * (broad + halo + inner) * uHazeEnergy * above;
      }

      // 2) 月光束：绕月源方位角（整数频率保证 ±π 处闭合）发散的扇形光束，随角距离自然消散
      if (uShaftEnergy > 0.0) {
        vec3 upRef = abs(uMoonDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        vec3 axU = normalize(cross(upRef, uMoonDir));
        vec3 axV = cross(uMoonDir, axU);
        float az = atan(dot(dir, axV), dot(dir, axU));
        float rays =
          pow(0.5 + 0.5 * sin(az * 9.0 + 0.6 + sin(az * 2.0) * 0.8), 6.0) * 0.55 +
          pow(0.5 + 0.5 * sin(az * 17.0 + 2.1), 10.0) * 0.32 +
          pow(0.5 + 0.5 * sin(az * 5.0 - 1.2), 4.0) * 0.28;
        float radial = smoothstep(0.10, 0.44, theta) * exp(-theta * theta * 2.3);
        float shaftAbove = smoothstep(0.0, 0.24, h);
        float drift = 0.85 + 0.15 * noise3(vec3(az * 2.5, theta * 3.0, uTime * 0.06));
        col += uShaftColor * rays * radial * shaftAbove * drift * uShaftEnergy;
      }

      // 3) 低空雾环：绕地平线整圈的连续雾带，方位起伏由球面噪声给出
      if (uMistEnergy > 0.0) {
        float n = noise3(vec3(dir.x * 2.6, h * 6.0 + uTime * 0.03, dir.z * 2.6));
        float center = uMistHeight + (n - 0.5) * 0.05;
        float mistBand = exp(-pow((h - center) / 0.085, 2.0));
        float lit = 0.68 + 0.32 * max(mu, 0.0);
        col += uMistColor * mistBand * (0.55 + 0.45 * n) * lit * uMistEnergy;
      }
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createGradientDome(options: GradientDomeOptions = {}): GradientDomeLayer {
  const palette: GradientDomePalette = { ...DEFAULT_PALETTE, ...options };
  const atmosphere: GradientDomeAtmosphere = { ...DEFAULT_ATMOSPHERE, ...options.atmosphere };
  const geometry = new THREE.SphereGeometry(options.radius ?? 120, 48, 32);
  const uniforms = {
    uTop: { value: new THREE.Color(palette.topColor) },
    uMid: { value: new THREE.Color(palette.midColor) },
    uBottom: { value: new THREE.Color(palette.bottomColor) },
    uGlow: { value: new THREE.Color(palette.horizonGlow) },
    uGlowEnergy: { value: options.glow ?? 0.35 },
    uGlowWidth: { value: options.glowWidth ?? 0.05 },
    uMoonDir: { value: new THREE.Vector3(...atmosphere.moonDir).normalize() },
    uMoonColor: { value: new THREE.Color(atmosphere.moonColor) },
    uShaftColor: { value: new THREE.Color(atmosphere.shaftColor) },
    uMistColor: { value: new THREE.Color(atmosphere.mistColor) },
    uHazeEnergy: { value: atmosphere.hazeEnergy },
    uShaftEnergy: { value: atmosphere.shaftEnergy },
    uMistEnergy: { value: atmosphere.mistEnergy },
    uMistHeight: { value: atmosphere.mistHeight },
    uTime: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'gradient-dome';
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  const applyAtmosphere = (next: Partial<GradientDomeAtmosphere>): void => {
    Object.assign(atmosphere, next);
    uniforms.uMoonDir.value.set(...atmosphere.moonDir).normalize();
    uniforms.uMoonColor.value.set(atmosphere.moonColor);
    uniforms.uShaftColor.value.set(atmosphere.shaftColor);
    uniforms.uMistColor.value.set(atmosphere.mistColor);
    uniforms.uHazeEnergy.value = atmosphere.hazeEnergy;
    uniforms.uShaftEnergy.value = atmosphere.shaftEnergy;
    uniforms.uMistEnergy.value = atmosphere.mistEnergy;
    uniforms.uMistHeight.value = atmosphere.mistHeight;
  };
  if (options.atmosphere) applyAtmosphere(options.atmosphere);

  return {
    object: mesh,
    update({ elapsed, energy, camera }) {
      uniforms.uGlowEnergy.value = (options.glow ?? 0.35) * (energy ?? 1);
      uniforms.uTime.value = elapsed;
      // 球心跟随相机：局部 vDir 不变，等价于无限远环境天幕，拉远缩放不产生球壳视差
      if (camera) mesh.position.copy(camera.position);
    },
    setPalette(next) {
      Object.assign(palette, next);
      uniforms.uTop.value.set(palette.topColor);
      uniforms.uMid.value.set(palette.midColor);
      uniforms.uBottom.value.set(palette.bottomColor);
      uniforms.uGlow.value.set(palette.horizonGlow);
    },
    setAtmosphere: applyAtmosphere,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

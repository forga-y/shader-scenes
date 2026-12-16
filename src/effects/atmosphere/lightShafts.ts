import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 方向光束层：置于主体之后的背景面片，给出"光从哪里来"。
 *
 * 对自定义加法着色器来说真实灯光无效（它们不参与 PBR 受光），所以方向感只能画出来：
 * - 几道宽而极淡的斜向光束（不是探照灯）；
 * - 右上角一团被薄云柔化的月晕——给光束一个可见的"源"；
 * - 全部用 `progress` 的整数倍频做缓慢呼吸/漂移，循环无缝、seek 不跳。
 *
 * 可复用于任何夜景（月光、晨雾、室内窗光），只要换颜色、位置与强度。
 */

export interface LightShaftsOptions {
  color: number | string;
  /** 基础强度：建议 0.03–0.08（加法层，过高会抢主体） */
  energy?: number;
  /** 面片位置（世界坐标），默认右上后方 */
  position?: [number, number, number];
  /** 面片尺寸（世界单位宽高），默认 34 × 24 */
  scale?: [number, number];
  /** 光束斜度：uv.x = uv.y * slope + offset，默认 0.42 */
  slope?: number;
  /** 是否绘制月晕，默认 true */
  halo?: boolean;
  name?: string;
}

export interface LightShaftsUniforms extends Record<string, THREE.IUniform> {
  uColor: THREE.IUniform<THREE.Color>;
  uEnergy: THREE.IUniform<number>;
  uProgress: THREE.IUniform<number>;
  uSlope: THREE.IUniform<number>;
  uHalo: THREE.IUniform<number>;
}

const SHAFT_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHAFT_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEnergy;
  uniform float uProgress;
  uniform float uSlope;
  uniform float uHalo;
  varying vec2 vUv;

  void main() {
    // 漂移用整数倍频正弦：循环首尾相接，不会在回绕时抖一下
    float drift = sin(uProgress * 6.2831 + vUv.x * 3.0) * 0.035;
    float base = vUv.x - vUv.y * uSlope;
    float d1 = abs(base - 0.62 - drift);
    float d2 = abs(base - 0.40 + drift * 0.7);
    float d3 = abs(base - 0.80 - drift * 0.5);
    float band = exp(-pow(d1 / 0.085, 2.0)) * 0.62
               + exp(-pow(d2 / 0.050, 2.0)) * 0.38
               + exp(-pow(d3 / 0.120, 2.0)) * 0.24;
    // 上下端淡出，避免条带撞到画幅边缘时硬切
    band *= smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.6, vUv.y);

    // 月晕：右上角一团被薄云柔化的冷光，给光束一个可见的"源"
    vec2 hp = (vUv - vec2(0.80, 0.84)) * vec2(1.0, 1.35);
    float d2h = dot(hp, hp);
    float halo = exp(-d2h / 0.018);
    float haze = exp(-d2h / 0.12) * 0.25;
    float h = (halo * 0.55 + haze * 0.35) * uHalo;

    float a = (band * 0.55 + h) * uEnergy;
    gl_FragColor = vec4(uColor * (1.0 + halo * 0.4), a);
  }
`;

export function createLightShafts(options: LightShaftsOptions): EffectLayer<THREE.Mesh> {
  const uniforms: LightShaftsUniforms = {
    uColor: { value: new THREE.Color(options.color) },
    uEnergy: { value: options.energy ?? 0.05 },
    uProgress: { value: 0 },
    uSlope: { value: options.slope ?? 0.42 },
    uHalo: { value: options.halo === false ? 0 : 1 },
  };
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SHAFT_VERTEX,
    fragmentShader: SHAFT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'light-shafts';
  const [w, h] = options.scale ?? [34, 24];
  mesh.scale.set(w, h, 1);
  const [px, py, pz] = options.position ?? [7, 5, -13];
  mesh.position.set(px, py, pz);
  mesh.renderOrder = -2;
  mesh.frustumCulled = false;
  const baseEnergy = options.energy ?? 0.05;

  return {
    object: mesh,
    update({ progress, energy }) {
      uniforms.uProgress.value = progress;
      uniforms.uEnergy.value = baseEnergy * (energy ?? 1);
    },
    setColor(color) {
      uniforms.uColor.value.set(color as THREE.ColorRepresentation);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

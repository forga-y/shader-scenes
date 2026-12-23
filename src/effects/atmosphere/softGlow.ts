import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 柔光晕层：一张始终面向相机的加法混合面片。
 *
 * 用法是在"没有实体地面"的场主体脚下铺一块横向拉长的柔光，承担两件事：
 *   1. 开场时它就是画面焦点——发光体所在的那一小片空气被照亮；
 *   2. 把主体脚部与地面之间的暗部轻轻托起，画面不再像模型悬浮在虚空。
 *
 * 面片每帧对齐相机四元数，所以低机位仰拍时也不会侧过来变薄。
 * 只负责柔光，不画"地平线"——地平线属于真实水平面片（`waterSurface`）。
 */

export interface SoftGlowOptions {
  color: number | string;
  /** 面片尺寸（世界单位宽高），默认 8.6 × 3.6 */
  scale?: [number, number];
  /** 面片中心（世界坐标），默认 [0, 0.2, -0.5] */
  position?: [number, number, number];
  /** 柔光横向拉伸比：越大越扁，默认 1.45 */
  flatten?: number;
  /** 核心衰减：越大核心越集中，默认 3.4 */
  coreFalloff?: number;
  /**
   * 是否做深度测试，默认 true。
   * 面片穿过实体地面（小岛、石台）时，深度裁剪会在主体表面切出一条硬边；
   * 贴在主体身上、本就该"盖在它上面"的光晕应设 false。
   */
  depthTest?: boolean;
  /** 圆形径向淡出（默认 false 用矩形 max 淡出）；贴在不规则主体上怕露出方形边时开启 */
  radialEdge?: boolean;
  name?: string;
}

export interface SoftGlowUniforms extends Record<string, THREE.IUniform> {
  uColor: THREE.IUniform<THREE.Color>;
  uEnergy: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uFlatten: THREE.IUniform<number>;
  uCoreFalloff: THREE.IUniform<number>;
}

const GLOW_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GLOW_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEnergy;
  uniform float uTime;
  uniform float uFlatten;
  uniform float uCoreFalloff;
  uniform float uRadialEdge;
  varying vec2 vUv;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(vec2(p.x, p.y * uFlatten));
    float core = exp(-r * r * uCoreFalloff);
    float n = valueNoise(vec2(p.x * 2.2 + uTime * 0.05, p.y * 3.0 - uTime * 0.04)) * 0.6
            + valueNoise(vec2(p.x * 4.6 - uTime * 0.045, p.y * 5.2 + uTime * 0.03)) * 0.4;
    float mist = smoothstep(0.95, 0.1, r) * (0.55 + 0.45 * n);
    float edgeRect = smoothstep(1.0, 0.62, max(abs(p.x), abs(p.y)));
    float edgeRadial = smoothstep(1.0, 0.45, r);
    float edge = mix(edgeRect, edgeRadial, uRadialEdge);
    float a = (core * 0.26 + mist * 0.18) * edge * uEnergy;
    gl_FragColor = vec4(uColor * (0.45 + core * 0.55), a);
  }
`;

export function createSoftGlow(options: SoftGlowOptions): EffectLayer<THREE.Mesh> {
  const uniforms: SoftGlowUniforms = {
    uColor: { value: new THREE.Color(options.color) },
    uEnergy: { value: 0.4 },
    uTime: { value: 0 },
    uFlatten: { value: options.flatten ?? 1.45 },
    uCoreFalloff: { value: options.coreFalloff ?? 3.4 },
    uRadialEdge: { value: options.radialEdge ? 1 : 0 },
  };
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: GLOW_VERTEX,
    fragmentShader: GLOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: options.depthTest ?? true,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'soft-glow';
  const [w, h] = options.scale ?? [8.6, 3.6];
  mesh.scale.set(w, h, 1);
  const [px, py, pz] = options.position ?? [0, 0.2, -0.5];
  mesh.position.set(px, py, pz);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;

  return {
    object: mesh,
    update({ elapsed, energy, camera }) {
      uniforms.uTime.value = elapsed;
      uniforms.uEnergy.value = energy ?? 1;
      if (camera) mesh.quaternion.copy(camera.quaternion);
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

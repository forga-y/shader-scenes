import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 低空薄雾层：贴着水面 / 地面的水平雾带。
 *
 * 夜景里"空气有厚度"最便宜的来源不是更多粒子，而是一张躺在水面上的
 * 低频值噪声面片：两层反向漂移的雾互相错开，聚成不规则的雾带，
 * 在主体脚下形成一条柔和的分层线，让倒影与水面读成"有湿度的空气"。
 *
 * 漂移用 `progress` 的圆周相位（`cos / sin` 作为噪声域偏移），
 * 因此循环首尾严格相接，拖动时间轴也不会跳变。
 */

export interface MistBankOptions {
  color: number | string;
  /** 雾面高度（世界 y），通常在水面略上方 */
  y: number;
  /** 雾面半径（世界单位），默认 16 */
  radius?: number;
  /** 密度：建议 0.12–0.3（加法层，过高会糊掉倒影） */
  density?: number;
  /** 雾带集中程度：越大越贴近中心，默认 0.055 */
  beltFalloff?: number;
  /** 横向拉长（>1 沿 x 拉长），默认 1 */
  stretch?: number;
  name?: string;
}

export interface MistBankUniforms extends Record<string, THREE.IUniform> {
  uColor: THREE.IUniform<THREE.Color>;
  uEnergy: THREE.IUniform<number>;
  uProgress: THREE.IUniform<number>;
  uRadius: THREE.IUniform<number>;
  uDensity: THREE.IUniform<number>;
  uBeltFalloff: THREE.IUniform<number>;
  uStretch: THREE.IUniform<number>;
}

const MIST_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const MIST_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEnergy;
  uniform float uProgress;
  uniform float uRadius;
  uniform float uDensity;
  uniform float uBeltFalloff;
  uniform float uStretch;
  varying vec3 vWorld;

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

  float fbm(vec2 p) {
    return valueNoise(p) * 0.55 + valueNoise(p * 2.1 + 3.7) * 0.28 + valueNoise(p * 4.3 - 1.9) * 0.17;
  }

  void main() {
    vec2 p = vWorld.xz;
    float r = length(p);
    float edge = smoothstep(uRadius, uRadius * 0.35, r);
    // 圆周相位：progress 走完一圈，噪声采样点也正好绕回起点
    float phase = uProgress * 6.2831;
    vec2 q = vec2(p.x * 0.22 * uStretch, p.y * 0.55);
    vec2 o1 = vec2(cos(phase), sin(phase)) * 0.9;
    vec2 o2 = vec2(cos(phase + 2.1), sin(phase + 2.1)) * 0.7;
    float m1 = fbm(q + o1);
    float m2 = fbm(q * 1.7 + o2 + 2.3);
    float mist = smoothstep(0.40, 0.86, m1 * 0.62 + m2 * 0.38);
    // 集中在主体脚下，远处化进夜色
    float belt = exp(-r * r * uBeltFalloff);
    // 贴近镜头的一小片雾淡出：竖屏微距机位里，镜头脚下的雾面会在画幅角落
    // 糊出一块边缘生硬的亮斑（远景机位不受影响）
    float nearFade = smoothstep(1.0, 3.6, distance(cameraPosition, vWorld));
    float a = mist * belt * edge * uDensity * uEnergy * nearFade;
    gl_FragColor = vec4(uColor * 0.5, a);
  }
`;

export function createMistBank(options: MistBankOptions): EffectLayer<THREE.Mesh> {
  const radius = options.radius ?? 16;
  const uniforms: MistBankUniforms = {
    uColor: { value: new THREE.Color(options.color) },
    uEnergy: { value: 1 },
    uProgress: { value: 0 },
    uRadius: { value: radius },
    uDensity: { value: options.density ?? 0.2 },
    uBeltFalloff: { value: options.beltFalloff ?? 0.055 },
    uStretch: { value: options.stretch ?? 1 },
  };
  const geometry = new THREE.CircleGeometry(radius, 56);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: MIST_VERTEX,
    fragmentShader: MIST_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'mist-bank';
  mesh.position.y = options.y;
  mesh.renderOrder = 0;
  mesh.frustumCulled = false;

  return {
    object: mesh,
    update({ progress, energy }) {
      uniforms.uProgress.value = progress;
      uniforms.uEnergy.value = energy ?? 1;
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

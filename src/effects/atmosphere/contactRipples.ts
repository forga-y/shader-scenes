import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 接触水纹层：给漂在水面上的物体一圈吃水线亮边 + 两圈缓慢向外扩散的涟漪。
 *
 * 为什么需要它：水面是加法混合、不写深度的面片，漂浮物放在上面时没有任何"接触"的
 * 证据——瓶子读成悬在黑里的一块发光体。真实水面上，物体边缘会有一圈被表面张力
 * 拉亮的水线，涟漪从那里一圈圈荡开。
 *
 * 每个漂浮物一张贴水的小面片（按物体朝向旋转），涟漪是 `elapsed / period` 的解析相位，
 * `period` 取循环时长的整数分之一时循环无缝（30s 循环 → period 3s）。
 *
 * 不认识任何具体物体：瓶子、荷叶、浮灯都可以用；物体本体在 `subjects/`，倒影在 `waterMirror`。
 */

export interface ContactRippleSite {
  x: number;
  z: number;
  /** 物体朝向（绕 Y 轴，弧度）：涟漪是沿物体长轴拉长的椭圆 */
  yaw?: number;
  /** 物体在水面上的半长（沿朝向）与半宽（垂直朝向），世界单位 */
  halfLength: number;
  halfWidth: number;
  /** 每个漂浮物错开相位，避免所有涟漪同步 */
  seed?: number;
}

export interface ContactRipplesOptions {
  waterY: number;
  color: number | string;
  sites: ContactRippleSite[];
  /** 涟漪周期（秒），默认 3 */
  period?: number;
  /** 面片边长（世界单位），默认 1.7 */
  size?: number;
  name?: string;
}

export interface ContactRipplesLayer extends EffectLayer<THREE.Group> {
  setColor(color: number | string): void;
}

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEnergy;
  uniform float uTime;
  uniform float uPeriod;
  uniform float uSeed;
  uniform float uSize;
  uniform vec2 uHalf;

  varying vec2 vUv;

  void main() {
    vec2 q = (vUv - 0.5) * 2.0;
    float edge = smoothstep(1.0, 0.72, length(q));
    if (edge <= 0.0) discard;
    // 以物体足迹（长轴 / 短轴）为单位的椭圆距离：e = 1 正好是吃水线
    vec2 w = q * uSize * 0.5;
    float e = length(w / uHalf);

    // 吃水线：紧贴物体边缘的一圈亮边（略向外偏，物体自身挡住最里面那部分）
    float contact = exp(-pow((e - 1.12) / 0.11, 2.0));

    // 两圈向外扩散的涟漪：解析相位，环宽随扩散变宽、亮度随扩散衰减
    float rings = 0.0;
    for (int i = 0; i < 2; i++) {
      float phase = fract(uTime / uPeriod + float(i) * 0.5 + uSeed);
      float r = 1.25 + phase * 2.4;
      float width = 0.10 + 0.30 * phase;
      rings += exp(-pow((e - r) / width, 2.0)) * pow(1.0 - phase, 1.5) * smoothstep(0.0, 0.1, phase);
    }

    float a = (contact * 0.50 + rings * 0.34) * uEnergy * edge;
    if (a < 0.002) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

export function createContactRipples(options: ContactRipplesOptions): ContactRipplesLayer {
  const size = options.size ?? 1.7;
  const period = options.period ?? 3;
  const group = new THREE.Group();
  group.name = options.name ?? 'contact-ripples';

  const geometry = new THREE.PlaneGeometry(size, size);
  geometry.rotateX(-Math.PI / 2);

  const colorUniform: THREE.IUniform<THREE.Color> = { value: new THREE.Color(options.color) };
  const energyUniform: THREE.IUniform<number> = { value: 1 };
  const timeUniform: THREE.IUniform<number> = { value: 0 };
  const materials: THREE.ShaderMaterial[] = [];

  for (const site of options.sites) {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: colorUniform,
        uEnergy: energyUniform,
        uTime: timeUniform,
        uPeriod: { value: period },
        uSeed: { value: site.seed ?? 0 },
        uSize: { value: size },
        uHalf: { value: new THREE.Vector2(site.halfLength, site.halfWidth) },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    materials.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(site.x, options.waterY + 0.004, site.z);
    mesh.rotation.y = site.yaw ?? 0;
    mesh.renderOrder = 0;
    group.add(mesh);
  }

  return {
    object: group,
    update({ elapsed, energy }) {
      timeUniform.value = elapsed;
      energyUniform.value = energy ?? 1;
    },
    setColor(color) {
      colorUniform.value.set(color as THREE.ColorRepresentation);
    },
    dispose() {
      geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}

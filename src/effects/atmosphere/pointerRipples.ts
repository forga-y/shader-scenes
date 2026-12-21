import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 指针涟漪层：鼠标轻拂水面时，在真实世界坐标上展开一圈很淡的同心水波。
 *
 * 与 `contactRipples` 的区别：
 * - contactRipples 是漂浮物的固定接触痕迹，解析相位随 elapsed 循环；
 * - pointerRipples 是事件驱动的短生命周期波前，位置来自射线与水平面的交点。
 *
 * 它不认识具体作品：记忆树、梅雨、荷叶水面都可以复用。生命周期用真实时钟推进，
 * 因此时间轴暂停时指针仍然能得到反馈，seek 也不会影响已经激起的波纹。
 */

export interface PointerRipplesOptions {
  waterY: number;
  color: number | string;
  /** 同时存在的波纹数量，默认 8 */
  count?: number;
  /** 单张面片边长（世界单位），默认 6 */
  size?: number;
  name?: string;
}

export interface PointerRipplesLayer extends EffectLayer<THREE.Mesh> {
  /** 在世界坐标 (x,z) 激起一圈波纹；strength 0..1 */
  spawn(x: number, z: number, strength?: number): void;
  setColor(color: number | string): void;
}

interface RippleSlot {
  x: number;
  z: number;
  age: number;
  strength: number;
}

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = (count: number) => /* glsl */ `
  #define RIPPLE_COUNT ${count}

  uniform vec3 uColor;
  uniform float uEnergy;
  uniform vec4 uRipples[RIPPLE_COUNT]; // x = world x, y = world z, z = age, w = strength

  varying vec2 vUv;
  varying vec3 vWorld;

  void main() {
    vec2 p = vWorld.xz;
    float sum = 0.0;

    for (int i = 0; i < RIPPLE_COUNT; i++) {
      vec4 ripple = uRipples[i];
      if (ripple.z >= 0.0 && ripple.w > 0.0) {
        float d = length(p - ripple.xy);
        float radius = 0.12 + ripple.z * 1.65;
        float width = 0.07 + 0.24 * ripple.z;
        float outer = exp(-pow((d - radius) / width, 2.0));
        float inner = exp(-pow((d - radius * 0.58) / (width * 1.8), 2.0)) * 0.18;
        float fade = pow(1.0 - ripple.z, 1.7) * smoothstep(0.0, 0.07, ripple.z);
        sum += (outer + inner) * fade * ripple.w;
      }
    }

    // 面片边缘柔和收口；近相机处淡出，避免低机位前景糊成亮带。
    float edge = smoothstep(1.0, 0.72, length((vUv - 0.5) * 2.0));
    float nearFade = smoothstep(1.6, 4.0, distance(cameraPosition, vWorld));
    float a = sum * uEnergy * edge * nearFade;
    if (a < 0.002) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

export function createPointerRipples(options: PointerRipplesOptions): PointerRipplesLayer {
  const count = Math.max(1, options.count ?? 8);
  const size = options.size ?? 6;
  const slots: RippleSlot[] = Array.from({ length: count }, () => ({
    x: 0,
    z: 0,
    age: -1,
    strength: 0,
  }));
  const rippleVecs = slots.map(() => new THREE.Vector4(0, 0, -1, 0));
  let nextIndex = 0;

  const uniforms = {
    uColor: { value: new THREE.Color(options.color) },
    uEnergy: { value: 1 },
    uRipples: { value: rippleVecs },
  };

  const geometry = new THREE.PlaneGeometry(size, size);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT(count),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'pointer-ripples';
  mesh.position.y = options.waterY + 0.006;
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;

  let lastTime = performance.now();

  return {
    object: mesh,
    spawn(x, z, strength = 1) {
      const slot = slots[nextIndex];
      slot.x = x;
      slot.z = z;
      slot.age = 0;
      slot.strength = Math.max(0, Math.min(1, strength));
      nextIndex = (nextIndex + 1) % count;
    },
    update({ energy }) {
      const now = performance.now();
      const delta = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      uniforms.uEnergy.value = energy ?? 1;

      for (let i = 0; i < count; i += 1) {
        const slot = slots[i];
        if (slot.age < 0) continue;
        slot.age += delta * 0.72;
        if (slot.age >= 1) {
          slot.age = -1;
          rippleVecs[i].set(0, 0, -1, 0);
        } else {
          rippleVecs[i].set(slot.x, slot.z, slot.age, slot.strength);
        }
      }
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

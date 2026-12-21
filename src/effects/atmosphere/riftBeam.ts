import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 云隙体积光：从云隙后方斜射到地面 / 海面的窄光束。
 *
 * 若干片朝向相机的加法窄带沿同一光轴叠成锥形（上窄下宽、边缘柔和、内部有
 * 缓慢漂移的明暗条纹），光轴两端由 `setOrigin / setTarget` 驱动，宽度由
 * `setNarrow` 随云隙收窄，能量由 `setEnergy` 随光包络出现与退场。
 */
const VERTEX = /* glsl */ `
  uniform vec3 uOrigin;
  uniform vec3 uTarget;
  uniform float uWidthTop;
  uniform float uWidthBottom;
  uniform float uRoll;
  uniform float uOffset;
  varying vec2 vUv;
  varying float vNear;
  void main() {
    vUv = uv;
    vec3 axis = uTarget - uOrigin;
    vec3 dir = normalize(axis);
    vec3 mid = mix(uOrigin, uTarget, uv.y);
    vec3 camDir = normalize(cameraPosition - mid);
    vec3 right = normalize(cross(dir, camDir));
    vec3 up = normalize(cross(right, dir));
    float w = mix(uWidthTop, uWidthBottom, pow(uv.y, 0.85));
    vec3 rr = right * cos(uRoll) + up * sin(uRoll);
    // 每片光带相对光轴横向错开：几条并行光柱合起来才是一束光，而不是单一圆锥
    vec3 world = mid + rr * ((uv.x - 0.5) * w) + right * uOffset * (0.22 + 0.78 * uv.y);
    // 贴镜头的一段淡出，避免光带扫过镜头时糊成一大片
    vNear = smoothstep(10.0, 52.0, distance(world, cameraPosition));
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEnergy;
  uniform float uPhase;
  uniform float uSeed;
  uniform float uOpacity;
  varying vec2 vUv;
  varying float vNear;

  float rbHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float rbNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(rbHash(i), rbHash(i + vec2(1.0, 0.0)), u.x),
               mix(rbHash(i + vec2(0.0, 1.0)), rbHash(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  void main() {
    float x = (vUv.x - 0.5) * 2.0;
    // 横向平滑收边（无硬边）+ 上端在云隙里渐显、下端在落点处淡出
    float edge = pow(max(0.0, 1.0 - x * x), 2.4);
    float fade = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.93, 1.0, vUv.y));
    fade = pow(fade, 1.2) * mix(0.95, 0.62, vUv.y);
    // 内部条纹与颗粒缓慢呼吸（圆周相位保证闭环）
    float drift = sin(uPhase + uSeed) * 0.7;
    float streak = 0.46 + 0.54 * rbNoise(vec2(vUv.x * 2.4 + uSeed, vUv.y * 3.6 + drift));
    float grain = 0.8 + 0.2 * rbNoise(vec2(vUv.x * 9.0 + uSeed * 2.0, vUv.y * 19.0 + cos(uPhase * 2.0 + uSeed)));
    float alpha = edge * fade * streak * grain * vNear * uOpacity * uEnergy;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

export interface RiftBeamLayer extends EffectLayer<THREE.Group> {
  setEnergy(energy: number): void;
  /** 光束宽度倍率：随云隙张开/收窄变化，约 0.35–1 */
  setNarrow(narrow: number): void;
  setOrigin(origin: THREE.Vector3): void;
  setTarget(target: THREE.Vector3): void;
  setColor(color: string): void;
}

export interface RiftBeamOptions {
  color?: string;
  ribbons?: number;
  origin?: THREE.Vector3;
  target?: THREE.Vector3;
  opacity?: number;
}

export function createRiftBeam(options: RiftBeamOptions = {}): RiftBeamLayer {
  const color = options.color ?? '#f2c98a';
  const count = options.ribbons ?? 5;
  const group = new THREE.Group();
  group.name = 'rift-beam';
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.ShaderMaterial[] = [];
  const uniformsList: {
    uEnergy: { value: number };
    uWidthTop: { value: number };
    uWidthBottom: { value: number };
    uOffset: { value: number };
    top: number;
    bottom: number;
    offset: number;
  }[] = [];
  const origin = (options.origin ?? new THREE.Vector3(12.6, 50.4, -203.5)).clone();
  const target = (options.target ?? new THREE.Vector3(0, 0.5, -36)).clone();
  let narrow = 1;
  let energy = 0;

  for (let i = 0; i < count; i += 1) {
    const center = count > 1 ? (i - (count - 1) / 2) / ((count - 1) / 2) : 0;
    // 靠近光轴的光柱更宽更亮，外侧更窄更淡
    const core = 1 - Math.min(1, Math.abs(center));
    const top = 3.6 + 1.4 * core;
    const bottom = 6.4 + 2.6 * core;
    const offset = center * 3.4;
    const uniforms = {
      uColor: { value: new THREE.Color(color) },
      uEnergy: { value: 0 },
      uPhase: { value: 0 },
      uSeed: { value: i * 3.17 + 1.3 },
      uOpacity: { value: (options.opacity ?? 0.2) * (0.5 + 0.5 * core) },
      uOrigin: { value: origin.clone() },
      uTarget: { value: target.clone() },
      uWidthTop: { value: top },
      uWidthBottom: { value: bottom },
      uRoll: { value: center * 0.12 },
      uOffset: { value: offset },
    };
    const geometry = new THREE.PlaneGeometry(1, 1);
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    group.add(mesh);
    geometries.push(geometry);
    materials.push(material);
    uniformsList.push({
      uEnergy: uniforms.uEnergy,
      uWidthTop: uniforms.uWidthTop,
      uWidthBottom: uniforms.uWidthBottom,
      uOffset: uniforms.uOffset,
      top,
      bottom,
      offset,
    });
    void uniforms.uOrigin;
    void uniforms.uTarget;
  }

  const updateAxis = (): void => {
    for (const material of materials) {
      (material.uniforms.uOrigin.value as THREE.Vector3).copy(origin);
      (material.uniforms.uTarget.value as THREE.Vector3).copy(target);
    }
  };
  updateAxis();

  return {
    object: group,
    update(frame) {
      const phase = frame.progress * Math.PI * 2 * 3;
      for (const material of materials) {
        material.uniforms.uPhase.value = phase;
      }
      for (const item of uniformsList) {
        item.uEnergy.value = energy;
        item.uWidthTop.value = item.top * narrow;
        item.uWidthBottom.value = item.bottom * narrow;
        item.uOffset.value = item.offset * narrow;
      }
    },
    setEnergy(value) {
      energy = Math.max(0, Math.min(1.4, value));
    },
    setNarrow(value) {
      narrow = Math.max(0.25, Math.min(1.2, value));
    },
    setOrigin(next) {
      origin.copy(next);
      updateAxis();
    },
    setTarget(next) {
      target.copy(next);
      updateAxis();
    },
    setColor(next) {
      for (const material of materials) material.uniforms.uColor.value.set(next);
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      group.clear();
    },
  };
}

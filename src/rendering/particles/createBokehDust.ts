import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../utils/random';

export interface BokehDustOptions {
  count?: number;
  /** 粒子分布的内外半径 */
  radius?: [number, number];
  /** 粒子分布的高度范围 */
  height?: [number, number];
  /** 对焦距离（世界单位）：越偏离这个距离的粒子越虚 */
  focus?: number;
  /** 光圈：越大虚化越强 */
  aperture?: number;
  /** 未虚化时微粒的基础像素尺寸 */
  baseSize?: number;
  /** 主色 */
  color?: string;
  /** 冷色补色：与主色随机混合，打破单一色调 */
  coolColor?: string;
  intensity?: number;
  seed?: number;
  /** 循环周期（秒）：位移使用整数周期，保证时间轴首尾无缝衔接 */
  duration?: number;
}

export interface BokehDustSystem {
  points: THREE.Points;
  setColor: (hex: string) => void;
  /**
   * 设置对焦距离（世界单位）。
   *
   * 对焦平面必须落在主体上，而主体的相机距离会随画幅比例 / 机位变化
   * （竖屏时相机后退很多）。写死对焦距离会让整个尘埃场在竖屏下全部失焦，
   * 变成铺满画面的大圆斑。每帧用相机到主体的距离调用本方法。
   */
  setFocus: (distance: number) => void;
  update: (elapsed: number, intensity?: number) => void;
  dispose: () => void;
}

/**
 * 景深虚化尘埃：让空气里有东西。
 *
 * 氛围感的一半来自“画面里存在被虚化的东西”。一丛全部清晰的小光点读起来像噪点；
 * 同一丛光点里一部分在焦内（细小锐利）、一部分在焦外（大而柔的圆斑），读起来就是
 * “镜头前有灰尘在光里飘”。
 *
 * 关键在于用**真实的光学模型**而不是随机放大尺寸：
 *
 * - 弥散圆半径 ∝ |1/对焦距离 − 1/粒子距离| × 光圈；
 * - 能量守恒：圆斑越大越暗（亮度 ∝ 1/面积），否则大圆斑会变成一堆发光的气球。
 *
 * 该原语与具体作品无关，任何暗调作品都可以复用。
 */
export function createBokehDust(options: BokehDustOptions = {}): BokehDustSystem {
  const {
    count = 260,
    radius = [0.6, 5.2],
    height = [-2.2, 3.4],
    focus = 4.6,
    aperture = 1.6,
    baseSize = 7,
    color = '#fda4af',
    coolColor = '#9ec5ff',
    intensity = 1,
    seed = 99173,
    duration = 12,
  } = options;

  const rng = createSeededRandom(seed);
  const geometry = new THREE.BufferGeometry();

  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const phases = new Float32Array(count);
  const tints = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    // 面积均匀分布，而不是半径均匀：否则粒子会挤在中心
    const r = Math.sqrt(randRange(rng, radius[0] * radius[0], radius[1] * radius[1]));
    const angle = randRange(rng, 0, Math.PI * 2);
    positions[i * 3] = Math.cos(angle) * r;
    positions[i * 3 + 1] = randRange(rng, height[0], height[1]);
    positions[i * 3 + 2] = Math.sin(angle) * r;
    scales[i] = randRange(rng, 0.5, 1.9);
    phases[i] = randRange(rng, 0, Math.PI * 2);
    tints[i] = rng();
  }

  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aTint', new THREE.BufferAttribute(tints, 1));
  geometry.computeBoundingSphere();

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uCycle: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.65) },
      uColor: { value: new THREE.Color(color) },
      uCoolColor: { value: new THREE.Color(coolColor) },
      uIntensity: { value: intensity },
      uFocus: { value: focus },
      uAperture: { value: aperture },
      uBaseSize: { value: baseSize },
    },
    vertexShader: `
      attribute float aScale;
      attribute float aPhase;
      attribute float aTint;
      uniform float uCycle;
      uniform float uPixelRatio;
      uniform float uFocus;
      uniform float uAperture;
      uniform float uBaseSize;
      varying float vAlpha;
      varying float vSoft;
      varying float vTint;

      void main() {
        // 整数周期轨道巡航：时间轴循环或拖拽时零跳变
        vec3 pos = position;
        pos.x += sin(uCycle + aPhase) * 0.34;
        pos.z += cos(uCycle + aPhase) * 0.34;
        pos.y += sin(uCycle * 2.0 + aPhase * 1.7) * 0.42;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(0.4, -mvPosition.z);

        // 弥散圆：偏离对焦平面越远越虚
        float coc = abs(1.0 / uFocus - 1.0 / dist) * uAperture;
        float size = (uBaseSize * aScale + coc * 185.0) * uPixelRatio;
        // 上限压低：过大的圆斑会读成“平铺的圆圈图案”，而不是空气中的尘埃
        gl_PointSize = clamp(size, 1.5, 128.0);
        gl_Position = projectionMatrix * mvPosition;

        // 能量守恒：圆斑越大越暗，否则大圆斑会变成一堆发光的气球
        float energy = (uBaseSize * aScale * uPixelRatio) / max(size, 1.0);
        float twinkle = 0.55 + 0.45 * sin(uCycle * 3.0 + aPhase * 3.0);
        // 上限压到 0.6：焦内微粒在长焦机位下会全部落进焦平面，满亮度会读成雪点
        vAlpha = min(energy * energy * 1.35, 0.45) * twinkle;
        vSoft = clamp(coc * 5.0, 0.0, 1.0);
        vTint = aTint;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uCoolColor;
      uniform float uIntensity;
      varying float vAlpha;
      varying float vSoft;
      varying float vTint;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv) * 2.0;
        if (d > 1.0) discard;

        // 焦内：柔和的核；焦外：边缘略亮的圆斑（真实镜头的散景特征）
        float sharp = pow(1.0 - d, 2.2);
        float disc = smoothstep(1.0, 0.84, d);
        float rim = smoothstep(0.6, 0.95, d) * disc;
        float bokeh = disc * (0.5 + 0.5 * rim);

        float shape = mix(sharp, bokeh, vSoft);
        // 少数颗粒偏暖（被主光直接照亮的尘埃），其余偏冷，避免整片圆斑同一色调
        vec3 tint = mix(uColor, uCoolColor, smoothstep(0.45, 1.0, vTint) * 0.82);

        gl_FragColor = vec4(tint * uIntensity, shape * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'BokehDust';
  points.frustumCulled = false;

  return {
    points,
    setColor: (hex: string) => {
      material.uniforms.uColor.value.set(hex);
    },
    setFocus: (distance: number) => {
      material.uniforms.uFocus.value = Math.max(0.5, distance);
    },
    update: (elapsed: number, nextIntensity = 1) => {
      material.uniforms.uCycle.value = (elapsed / duration) * Math.PI * 2;
      material.uniforms.uIntensity.value = nextIntensity;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

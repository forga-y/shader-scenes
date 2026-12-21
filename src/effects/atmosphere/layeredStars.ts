import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../utils/random';
import type { EffectLayer, EffectLayerFrame } from '../types';

/**
 * 分层星空（远 / 中 / 近）。
 *
 * 均匀大小、均匀清晰度的星点会贴成一张"背景贴图"。分成三层后空间立刻拉开：
 *   · 远层：小而暗，静止，落在很远的球壳上，几乎不随镜头视差移动；
 *   · 中层：中等大小，每颗按自己的相位微闪；
 *   · 近层：稀疏几颗，位于主体与相机之间，按弥散圆虚化成柔边光斑。
 *
 * 这是**效果**而非作品：它只接收层数 / 颜色 / 对焦点，不认识画面里的主体。
 */
export interface LayeredStarsOptions {
  farCount?: number;
  midCount?: number;
  nearCount?: number;
  /** 远层球壳半径（世界单位）；中、近层按 0.62 / 0.12 比例取 */
  radius?: number;
  seed?: number;
  farColor?: string;
  midColor?: string;
  nearColor?: string;
  /** 对焦点（世界坐标）：近层的弥散圆按相机到该点的距离计算 */
  focus?: [number, number, number];
}

export interface LayeredStars extends EffectLayer<THREE.Group> {
  setColor(color: string): void;
}

const STAR_VERTEX = /* glsl */ `
  attribute float aPhase;
  attribute float aTint;
  uniform float uTime;
  uniform float uSize;
  uniform float uOpacity;
  uniform float uPixelRatio;
  uniform float uTwinkle;
  uniform float uFocus;
  uniform float uAperture;
  uniform float uSoft;
  varying float vAlpha;
  varying float vSoft;
  varying float vTint;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.4, -mv.z);
    float coc = abs(1.0 / uFocus - 1.0 / dist) * uAperture;
    float size = uSize + (uSoft > 0.5 ? coc * 175.0 : 0.0);
    gl_PointSize = clamp(size * uPixelRatio, 1.0, 96.0);
    gl_Position = projectionMatrix * mv;

    // 能量守恒：虚化的光斑越大越暗，否则会变成一串发光气球
    float energy = uSize / max(size, 1.0);
    float flicker = mix(1.0, 0.72 + 0.28 * sin(uTime * 1.4 + aPhase * 23.0), uTwinkle);
    vAlpha = uOpacity * flicker * mix(1.0, min(energy * 1.15, 0.5), uSoft);
    vSoft = uSoft;
    vTint = aTint;
  }
`;

const STAR_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCool;
  varying float vAlpha;
  varying float vSoft;
  varying float vTint;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    float sharp = pow(1.0 - d, 2.4);
    float disc = smoothstep(1.0, 0.78, d);
    float rim = smoothstep(0.55, 0.96, d) * disc;
    float bokeh = disc * (0.42 + 0.58 * rim);
    float shape = mix(sharp, bokeh, vSoft);
    vec3 col = mix(uColor, uCool, vTint * 0.55);
    gl_FragColor = vec4(col, shape * vAlpha);
  }
`;

export function createLayeredStars(options: LayeredStarsOptions = {}): LayeredStars {
  const radius = options.radius ?? 38;
  const random = createSeededRandom(options.seed ?? 7331);
  const focusPoint = new THREE.Vector3(...(options.focus ?? [0, 0, 0]));
  const group = new THREE.Group();
  group.name = 'layered-stars';
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const cool = new THREE.Color(0x9fb6ff);

  interface Layer {
    points: THREE.Points;
    material: THREE.ShaderMaterial;
    baseOpacity: number;
  }
  const layers: Layer[] = [];

  const addLayer = (
    count: number,
    color: string,
    config: {
      size: number;
      opacity: number;
      twinkle: number;
      soft: number;
      aperture: number;
      place: (i: number) => [number, number, number];
    },
  ): void => {
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const tints = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      const [x, y, z] = config.place(i);
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      phases[i] = random();
      tints[i] = random();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aTint', new THREE.BufferAttribute(tints, 1));
    geometry.computeBoundingSphere();

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uCool: { value: cool.clone() },
        uTime: { value: 0 },
        uSize: { value: config.size },
        uOpacity: { value: config.opacity },
        uPixelRatio: { value: pixelRatio },
        uTwinkle: { value: config.twinkle },
        uFocus: { value: radius * 0.22 },
        uAperture: { value: config.aperture },
        uSoft: { value: config.soft },
      },
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    group.add(points);
    layers.push({ points, material, baseOpacity: config.opacity });
  };

  // 远层：真正"天幕"上的星，半径大、尺寸小、无闪烁，视差几乎为零
  addLayer(options.farCount ?? 520, options.farColor ?? '#c7d2f0', {
    size: 1.25,
    opacity: 0.5,
    twinkle: 0,
    soft: 0,
    aperture: 0,
    place: () => {
      const theta = random() * Math.PI * 2;
      const phi = Math.acos(2 * random() - 1);
      const r = radius * randRange(random, 0.92, 1.0);
      return [r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta)];
    },
  });

  // 中层：每颗按自己的相位微闪，数量少一半、尺寸略大
  addLayer(options.midCount ?? 200, options.midColor ?? '#ffe7bd', {
    size: 1.9,
    opacity: 0.62,
    twinkle: 1,
    soft: 0,
    aperture: 0,
    place: () => {
      const theta = random() * Math.PI * 2;
      const phi = Math.acos(2 * random() - 1);
      const r = radius * randRange(random, 0.58, 0.76);
      return [r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta)];
    },
  });

  // 近层：只在主体前方（+Z）放稀疏几颗，按真实弥散圆虚化，会有几颗从脸前飘过
  addLayer(options.nearCount ?? 34, options.nearColor ?? '#ffdba6', {
    size: 2.6,
    opacity: 0.5,
    twinkle: 0.3,
    soft: 1,
    aperture: 0.35,
    place: () => [
      randRange(random, -0.62, 0.62) * radius * 0.28,
      randRange(random, -0.5, 0.55) * radius * 0.24,
      randRange(random, 0.12, 0.36) * radius,
    ],
  });

  return {
    object: group,
    update(frame: EffectLayerFrame) {
      layers[1].material.uniforms.uTime.value = frame.elapsed;
      layers[2].material.uniforms.uTime.value = frame.elapsed;
      const camera = frame.camera;
      if (camera) {
        const distance = camera.position.distanceTo(focusPoint);
        for (const layer of layers) {
          layer.material.uniforms.uFocus.value = Math.max(0.5, distance);
        }
      }
      // 光落下来时星点才被"照见"一点；主体暗下去时星层也退回去
      const energy = frame.energy ?? 1;
      layers[0].material.uniforms.uOpacity.value = layers[0].baseOpacity * (0.72 + 0.28 * energy);
      layers[1].material.uniforms.uOpacity.value = layers[1].baseOpacity * (0.7 + 0.3 * energy);
      layers[2].material.uniforms.uOpacity.value = layers[2].baseOpacity * (0.55 + 0.45 * energy);
    },
    setColor(color: string) {
      layers[0].material.uniforms.uColor.value.set(color);
      layers[1].material.uniforms.uColor.value.set(color);
      layers[2].material.uniforms.uColor.value.set(color);
    },
    dispose() {
      for (const layer of layers) {
        group.remove(layer.points);
        layer.points.geometry.dispose();
        layer.material.dispose();
      }
    },
  };
}

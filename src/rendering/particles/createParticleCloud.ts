import * as THREE from 'three';
import { createSeededRandom } from '../../utils/random';

const vertexShader = /* glsl */ `
  attribute vec3 aColor;
  attribute vec3 aDirection;
  attribute float aSeed;

  uniform float uTime;
  uniform float uEnergy;
  uniform float uScatter;
  uniform float uMotion;
  uniform float uPointSize;
  uniform float uPixelRatio;
  uniform vec3 uPrimaryTint;
  uniform vec3 uSecondaryTint;
  uniform float uTintMix;
  uniform float uScanY;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 p = position;

    // 1. 螺旋涡流离散/聚能变换：让时间轴粒子汇聚呈现真实 3D 星云卷绕感
    float swirlAngle = uScatter * (1.35 + aSeed * 1.45);
    float s = sin(swirlAngle);
    float c = cos(swirlAngle);
    vec2 spun = vec2(p.x * c - p.z * s, p.x * s + p.z * c);
    p.x = mix(p.x, spun.x, min(1.0, uScatter * 1.15));
    p.z = mix(p.z, spun.y, min(1.0, uScatter * 1.15));
    p += aDirection * (uScatter * (0.6 + aSeed * 1.9));

    // 2. 低频三维呼吸扰动
    float wave = sin(uTime * 0.78 + aSeed * 11.0) * 0.032 * uMotion;
    p += vec3(
      sin(uTime * 0.42 + aSeed * 17.0),
      cos(uTime * 0.55 + aSeed * 9.0),
      sin(uTime * 0.37 + aSeed * 19.0)
    ) * wave;

    // 3. 纵向全息扫描能量波：沿雕塑表面扫过时点亮并微凸粒子
    float scanBand = exp(-pow((position.y - uScanY) * 1.85, 2.0));
    p.z += scanBand * 0.14;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = uPointSize * uPixelRatio * (0.58 + aSeed * 0.65 + scanBand * 0.3)
      * (1.0 / max(0.55, -mvPosition.z * 0.12));

    // 基于空间纵深与随机种子融合双色主题渐变
    float depthBlend = clamp((position.z + 1.1) / 2.4 * 0.65 + aSeed * 0.35, 0.0, 1.0);
    vec3 themedColor = mix(uPrimaryTint, uSecondaryTint, depthBlend);
    vec3 baseCol = mix(aColor, themedColor * (0.72 + 0.42 * aColor.g), uTintMix);

    float shimmer = 0.85 + 0.22 * sin(uTime * 1.45 + aSeed * 22.0);
    vColor = (baseCol * shimmer + uSecondaryTint * scanBand * 0.55) * uEnergy;
    vAlpha = clamp((0.52 + 0.3 * sin(uTime * 0.8 + aSeed * 14.0)) * (1.0 - uScatter * 0.25) + scanBand * 0.24, 0.14, 0.92);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;

    // 锐利高亮微粒内核 + 收敛型光晕，确保密集笔画依然粒粒分明、色彩饱和
    float core = 1.0 - smoothstep(0.0, 0.24, d);
    float halo = exp(-d * 13.0) * 0.24;
    gl_FragColor = vec4(vColor * (0.42 + core * 0.92 + halo), (core * 0.78 + halo) * vAlpha * 0.78);
  }
`;

export interface ParticleCloudHandle {
  points: THREE.Points;
  update: (
    time: number,
    energy: number,
    motion: number,
    scatter: number,
    scanY?: number,
  ) => void;
  setPointSize: (size: number) => void;
  setPaletteTint: (primaryHex: number | string, secondaryHex: number | string, mix?: number) => void;
}

/**
 * 通用发光点云渲染原语：
 * 支持三维螺旋涡流聚散、全息扫描能量波、双色纵深配色重定向与软核光晕着色。
 */
export function createParticleCloud(
  positions: Float32Array,
  colors: Float32Array,
  options: {
    size?: number;
    seed?: number;
    energy?: number;
    motion?: number;
    primaryTint?: number | string;
    secondaryTint?: number | string;
    tintMix?: number;
  } = {},
): ParticleCloudHandle {
  const count = positions.length / 3;
  const directions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const random = createSeededRandom(options.seed ?? 21);

  for (let i = 0; i < count; i += 1) {
    const theta = random() * Math.PI * 2;
    const z = random() * 2 - 1;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    directions[i * 3] = Math.cos(theta) * r;
    directions[i * 3 + 1] = z;
    directions[i * 3 + 2] = Math.sin(theta) * r;
    seeds[i] = random();
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aDirection', new THREE.BufferAttribute(directions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.computeBoundingSphere();

  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uEnergy: { value: options.energy ?? 0.8 },
      uScatter: { value: 0 },
      uMotion: { value: options.motion ?? 0.6 },
      uPointSize: { value: options.size ?? 3.0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.65) },
      uPrimaryTint: { value: new THREE.Color(options.primaryTint ?? 0x4ddbd3) },
      uSecondaryTint: { value: new THREE.Color(options.secondaryTint ?? 0xf0b96b) },
      uTintMix: { value: options.tintMix ?? 0.0 },
      uScanY: { value: -20.0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  return {
    points,
    update: (
      time: number,
      energy: number,
      motion: number,
      scatter: number,
      scanY = -20.0,
    ) => {
      material.uniforms.uTime.value = time;
      material.uniforms.uEnergy.value = energy;
      material.uniforms.uMotion.value = motion;
      material.uniforms.uScatter.value = scatter;
      material.uniforms.uScanY.value = scanY;
    },
    setPointSize: (size: number) => {
      material.uniforms.uPointSize.value = size;
    },
    setPaletteTint: (primaryHex: number | string, secondaryHex: number | string, mix = 0.85) => {
      material.uniforms.uPrimaryTint.value.set(primaryHex);
      material.uniforms.uSecondaryTint.value.set(secondaryHex);
      material.uniforms.uTintMix.value = mix;
    },
  };
}

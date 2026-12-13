import * as THREE from 'three';
import { GLSL_CURL_NOISE_3D } from '../shaders/glslNoise';

export interface SparkleParticleData {
  /** 发射起点或空间基准坐标 (count * 3) */
  positions: Float32Array;
  /** 初始抛射速度向量 (count * 3) */
  velocities: Float32Array;
  /** RGB 基础颜色 (count * 3) */
  colors: Float32Array;
  /** vec4(phaseOffset, cyclesPerLoop, seed, sizeScale) (count * 4) */
  meta: Float32Array;
}

export interface SparkleSystemOptions {
  baseSize?: number;
  gravity?: number;
  turbulence?: number;
  power?: number;
  sparkleIntensity?: number;
  focalDistance?: number;
  dofRange?: number;
  dofStrength?: number;
  primaryTint?: number | string;
  secondaryTint?: number | string;
  tintMix?: number;
}

export interface SparkleParticleHandle {
  points: THREE.Points;
  update: (params: {
    elapsed: number;
    power?: number;
    turbulence?: number;
    sparkleIntensity?: number;
    energy?: number;
    focalDistance?: number;
    burst?: number;
    motion?: number;
  }) => void;
  setPaletteTint: (
    primaryHex: number | string,
    secondaryHex: number | string,
    mix?: number,
  ) => void;
}

const vertexShader = /* glsl */ `
  ${GLSL_CURL_NOISE_3D}

  attribute vec3 aVelocity;
  attribute vec3 aColor;
  attribute vec4 aMeta; // x: phaseOffset, y: cyclesPerLoop, z: seed, w: sizeScale

  uniform float uTime;
  uniform float uPower;
  uniform float uGravity;
  uniform float uTurbulence;
  uniform float uSparkle;
  uniform float uEnergy;
  uniform float uBurst;
  uniform float uMotion;
  uniform float uBaseSize;
  uniform float uPixelRatio;
  uniform float uFocalDist;
  uniform float uDofRange;
  uniform float uDofStrength;
  uniform vec3 uPrimaryTint;
  uniform vec3 uSecondaryTint;
  uniform float uTintMix;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;
  varying float vBokeh;

  void main() {
    float phaseOffset = aMeta.x;
    float cyclesPerLoop = aMeta.y;
    float seed = aMeta.z;
    float sizeScale = aMeta.w;

    // 基于 12s 主时间轴的确定性循环生命周期，支持暂停、倍速与任意进度条拖拽
    float rate = cyclesPerLoop / 12.0;
    float life = fract(uTime * rate + phaseOffset);

    // 抛体喷泉动力学：初速度 + 重力加速度 + 阶段爆发增益
    vec3 vel = aVelocity * (uPower * (1.0 + uBurst * 0.28));
    vec3 p = position + vel * life + vec3(0.0, -0.5 * uGravity * life * life, 0.0);

    // Curl Noise 无散度湍流扰动（随飞行时间渐强）
    vec3 curl = curlNoise3D(p * 0.42 + vec3(0.0, -uTime * 0.24, seed * 6.0));
    p += curl * (uTurbulence * uMotion * pow(life, 1.15));

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float viewDepth = max(0.35, -mvPosition.z);
    // Depth & Parallax：计算相对焦平面的离焦强度，驱动散景放大与柔化
    float dofBlur = smoothstep(0.4, max(0.5, uDofRange), abs(viewDepth - uFocalDist)) * uDofStrength;
    vBokeh = clamp(dofBlur, 0.0, 1.0);

    // 高频闪耀火花调制（仅随机部分粒子在特定瞬间爆出十字星芒）
    float twinkleRaw = sin(uTime * (4.2 + seed * 7.5) * uMotion + seed * 57.0);
    float spike = pow(max(0.0, twinkleRaw), 6.0);
    vSparkle = spike * uSparkle;

    float lifeFade = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.76, 1.0, life));
    float perspectiveScale = clamp(4.8 / viewDepth, 0.38, 2.35);

    gl_PointSize = uBaseSize * sizeScale * uPixelRatio * perspectiveScale
      * (1.0 + vSparkle * 0.95 + vBokeh * 1.55);

    vec3 themed = mix(uPrimaryTint, uSecondaryTint, clamp(seed * 0.75 + life * 0.35, 0.0, 1.0));
    vec3 baseCol = mix(aColor, themed, uTintMix);

    vColor = baseCol * (0.85 + vSparkle * 1.45) * uEnergy;
    vAlpha = lifeFade * mix(0.88, 0.36, vBokeh) * (0.65 + 0.35 * sin(seed * 19.0 + uTime * 1.6));
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;
  varying float vBokeh;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;

    // 1. 聚焦状态：锐利高亮内核 + 十字光学衍射星芒 (Sparkle / Glitter)
    float core = exp(-d * 10.5);
    float spikeH = exp(-abs(uv.y) * 34.0) * exp(-abs(uv.x) * 4.8);
    float spikeV = exp(-abs(uv.x) * 34.0) * exp(-abs(uv.y) * 4.8);
    float star = (spikeH + spikeV) * vSparkle * 0.95;
    float focusedPattern = core + star;

    // 2. 离焦散景状态：柔边镜头光斑 (Depth Bokeh)
    float disc = 1.0 - smoothstep(0.24, 0.49, d);
    float ringBoost = smoothstep(0.14, 0.34, d) * (1.0 - smoothstep(0.34, 0.49, d));
    float bokehPattern = disc * 0.45 + ringBoost * 0.35;

    float intensity = mix(focusedPattern, bokehPattern, vBokeh * 0.85);
    gl_FragColor = vec4(vColor * (0.55 + intensity * 1.15), clamp(intensity * vAlpha, 0.0, 1.0));
  }
`;

/**
 * 通用闪耀星芒与景深散景粒子渲染原语（Sparkle + Curl Noise + Depth Bokeh）：
 * 全 GPU 着色器驱动抛体运动、三维 Curl 湍流、四芒星高光闪烁以及相机距离散景虚化，
 * 避免后处理 BokehPass 对加色混合粒子失效的问题。
 */
export function createSparkleParticleSystem(
  data: SparkleParticleData,
  options: SparkleSystemOptions = {},
): SparkleParticleHandle {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geometry.setAttribute('aVelocity', new THREE.BufferAttribute(data.velocities, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(data.colors, 3));
  geometry.setAttribute('aMeta', new THREE.BufferAttribute(data.meta, 4));
  geometry.computeBoundingSphere();

  const uniforms = {
    uTime: { value: 0 },
    uPower: { value: options.power ?? 1.0 },
    uGravity: { value: options.gravity ?? 2.8 },
    uTurbulence: { value: options.turbulence ?? 0.36 },
    uSparkle: { value: options.sparkleIntensity ?? 1.0 },
    uEnergy: { value: 1.0 },
    uBurst: { value: 0.0 },
    uMotion: { value: 1.0 },
    uBaseSize: { value: options.baseSize ?? 12.0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.65) },
    uFocalDist: { value: options.focalDistance ?? 7.5 },
    uDofRange: { value: options.dofRange ?? 4.2 },
    uDofStrength: { value: options.dofStrength ?? 0.85 },
    uPrimaryTint: { value: new THREE.Color(options.primaryTint ?? 0x7dd3fc) },
    uSecondaryTint: { value: new THREE.Color(options.secondaryTint ?? 0xfef08a) },
    uTintMix: { value: options.tintMix ?? 0.72 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  return {
    points,
    update: (params) => {
      uniforms.uTime.value = params.elapsed;
      if (params.power !== undefined) uniforms.uPower.value = params.power;
      if (params.turbulence !== undefined) uniforms.uTurbulence.value = params.turbulence;
      if (params.sparkleIntensity !== undefined) uniforms.uSparkle.value = params.sparkleIntensity;
      if (params.energy !== undefined) uniforms.uEnergy.value = params.energy;
      if (params.focalDistance !== undefined) uniforms.uFocalDist.value = params.focalDistance;
      if (params.burst !== undefined) uniforms.uBurst.value = params.burst;
      if (params.motion !== undefined) uniforms.uMotion.value = params.motion;
    },
    setPaletteTint: (primaryHex, secondaryHex, mix = 0.78) => {
      uniforms.uPrimaryTint.value.set(primaryHex);
      uniforms.uSecondaryTint.value.set(secondaryHex);
      uniforms.uTintMix.value = mix;
    },
  };
}

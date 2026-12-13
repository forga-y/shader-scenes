import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../../utils/random';

export interface PollenMotesOptions {
  count?: number;
  color?: string;
  /** 光点分布的径向区间 */
  radius?: [number, number];
  /** 光点分布的高度区间 */
  height?: [number, number];
  /** 轨道角速度系数：位移基于整数周期角，保证时间轴首尾无缝衔接 */
  seed?: number;
}

export interface PollenMotes {
  points: THREE.Points;
  setColor: (hex: string) => void;
  update: (elapsed: number, glowIntensity: number, duration?: number) => void;
  dispose: () => void;
}

/**
 * 花粉 / 浮尘光点系统（物种无关）。
 *
 * 花心四周缓慢螺旋上升的散景孢子与微晶光点：
 * 顶点位移基于周期正弦/余弦角（`duration` 的整数倍）计算，
 * 因此时间轴循环或拖拽 seek 时首尾无缝衔接，不会出现跳变。
 *
 * 与 `rendering/particles/createBokehDust` 的分工：
 * 那个是**镜头景深**里的尘埃（全场景、按 CoC 虚化）；
 * 这个是**主体附近**的花粉（跟着花心走、参与主体构图）。
 */
export function createPollenMotes(options: PollenMotesOptions = {}): PollenMotes {
  const {
    count = 220,
    color: initialColor = '#fda4af',
    radius: radiusRange = [0.75, 4.6],
    height: heightRange = [-1.5, 3.2],
    seed = 99173,
  } = options;
  const rng = createSeededRandom(seed);
  const geometry = new THREE.BufferGeometry();

  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const phases = new Float32Array(count);
  const radii = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const radius = randRange(rng, radiusRange[0], radiusRange[1]);
    const angle = randRange(rng, 0, Math.PI * 2);
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = randRange(rng, heightRange[0], heightRange[1]);
    positions[i * 3 + 2] = Math.sin(angle) * radius;
    radii[i] = radius;
    scales[i] = randRange(rng, 0.45, 2.0);
    phases[i] = randRange(rng, 0, Math.PI * 2);
  }

  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));
  geometry.computeBoundingSphere();

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uCycle: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.65) },
      uColor: { value: new THREE.Color(initialColor) },
      uIntensity: { value: 1.0 },
    },
    vertexShader: `
      attribute float aScale;
      attribute float aPhase;
      attribute float aRadius;
      uniform float uCycle;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vCoreSharp;

      void main() {
        // 围绕花心做整数周期轨道巡航，确保时间轴循环或拖拽零跳变
        float orbitAngle = uCycle + aPhase;
        vec3 pos = position;
        pos.x += sin(orbitAngle) * 0.34;
        pos.z += cos(orbitAngle) * 0.34;
        pos.y += sin(uCycle * 2.0 + aPhase * 1.7) * 0.42;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = (20.0 * aScale * uPixelRatio) / max(1.0, -mvPosition.z);
        gl_Position = projectionMatrix * mvPosition;

        float twinkle = 0.4 + 0.6 * sin(uCycle * 4.0 + aPhase * 3.0);
        float radialFade = smoothstep(0.6, 1.4, aRadius) * (1.0 - smoothstep(3.8, 4.7, aRadius));
        vAlpha = twinkle * (0.45 + 0.55 * radialFade);
        vCoreSharp = smoothstep(0.9, 1.8, aScale);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying float vAlpha;
      varying float vCoreSharp;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;

        // 柔和散景光斑 + 轻微星芒十字核
        float halo = pow(smoothstep(0.5, 0.02, d), 2.3);
        float starCross = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 7.0)
          + exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 7.0);
        float intensity = halo + starCross * 0.35 * vCoreSharp;

        vec3 tint = mix(uColor, vec3(1.0, 0.94, 0.88), vCoreSharp * 0.45);
        gl_FragColor = vec4(tint * (0.88 * uIntensity), intensity * vAlpha * 0.58);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'PollenMotes';
  points.frustumCulled = false;

  return {
    points,
    setColor: (hex: string) => {
      material.uniforms.uColor.value.set(hex);
    },
    update: (elapsed: number, glowIntensity: number, duration = 12) => {
      material.uniforms.uCycle.value = (elapsed / duration) * Math.PI * 2;
      material.uniforms.uIntensity.value = Math.max(0.35, glowIntensity);
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

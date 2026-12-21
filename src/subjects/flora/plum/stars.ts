import * as THREE from 'three';
import { clamp } from '../../../utils/math';
import type { PlumBlossomTiming } from './arrangement';
import type { PlumAnchor } from './morphology';
import { DEFAULT_PLUM_PALETTE, type PlumFlowerPalette } from './palette';

/**
 * 落花在水里的名字：星。
 *
 * 每一颗星占据「那朵花在枝上时，它的倒影在水面的位置」——
 * 由当前相机位置与花位解析求出（`computeStarRest`）。
 * 于是：
 * - 花落水后仍浮在自己正下方的水面，星是它在倒影里的光，两者同生同灭；
 * - 无论机位怎么动，星群始终落在水面倒影的枝上，星枝永远是「一株梅」；
 * - 108 颗星与 108 朵花一一对应，数量守恒。
 *
 * 每颗星的可见性、出生闪亮、呼吸、归枝熄灭全部由进度解析求值。
 */

export interface PlumStarsOptions {
  anchors: PlumAnchor[];
  palette?: PlumFlowerPalette;
  timings: PlumBlossomTiming[];
}

export interface PlumStarsEnv {
  starBranch: number;
  starGlow: number;
}

export interface PlumStars {
  object: THREE.Points;
  /**
   * 每帧更新：按当前相机重算 108 颗星的倒影位置、更新可见性/亮度/大小。
   * 返回星位数组 (x, y, z) * n（调试 / 扩展用；花本体不依赖星位）。
   */
  update: (
    progress: number,
    cameraPos: THREE.Vector3,
    fallSpeed: number,
    env: PlumStarsEnv,
    viewportHeightPx: number,
    fovDeg: number,
  ) => Float32Array;
  /** fallSpeed 变化后刷新每颗星的落水时刻 */
  refreshSchedule: (fallSpeed: number) => void;
  applyPalette: (palette: PlumFlowerPalette) => void;
  dispose: () => void;
}

/** 花位 (x,y,z) 的镜像点 (x,-y,z) 在当前相机视线下落到水面的位置 */
export function computeStarRest(
  anchor: PlumAnchor,
  cameraPos: THREE.Vector3,
  out: THREE.Vector3,
): void {
  const cy = Math.max(0.2, cameraPos.y);
  const t = clamp(cy / (cy + anchor.position.y), 0, 0.94);
  out.set(
    cameraPos.x + (anchor.position.x - cameraPos.x) * t,
    0.022,
    cameraPos.z + (anchor.position.z - cameraPos.z) * t,
  );
}

export function createPlumStars(options: PlumStarsOptions): PlumStars {
  const anchors = options.anchors;
  const count = anchors.length;
  const timings = options.timings;
  const palette = options.palette ?? DEFAULT_PLUM_PALETTE;

  const positions = new Float32Array(count * 3);
  const landAt = new Float32Array(count);
  const returnStart = new Float32Array(count);
  const returnEnd = new Float32Array(count);
  const phases = new Float32Array(count);
  const warms = new Float32Array(count);
  const sizes = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    phases[i] = anchors[i].phase;
    warms[i] = anchors[i].warm;
    // 星的屏幕尺寸倍率与花的大小相关（1 世界单位的点精灵基准）
    sizes[i] = 0.62 + anchors[i].size * 2.2 + (anchors[i].warm - 0.5) * 0.18;
  }

  const refreshSchedule = (fallSpeed: number): void => {
    const speed = Math.max(0.25, fallSpeed);
    for (let i = 0; i < count; i += 1) {
      landAt[i] = timings[i].releaseAt + timings[i].baseFallDur / speed;
      returnStart[i] = timings[i].returnStart;
      returnEnd[i] = timings[i].returnStart + timings[i].riseDur;
    }
    landAttr.needsUpdate = true;
    returnAttr.needsUpdate = true;
    endAttr.needsUpdate = true;
  };

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  const landAttr = new THREE.BufferAttribute(landAt, 1);
  const returnAttr = new THREE.BufferAttribute(returnStart, 1);
  const endAttr = new THREE.BufferAttribute(returnEnd, 1);
  geometry.setAttribute('aLandAt', landAttr);
  geometry.setAttribute('aReturnStart', returnAttr);
  geometry.setAttribute('aReturnEnd', endAttr);
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aWarm', new THREE.BufferAttribute(warms, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 3.5), 6);

  const uniforms = {
    uProgress: { value: 0 },
    uStarGlow: { value: 1 },
    uStarBranch: { value: 0 },
    uSizeScale: { value: 1400 },
    uStar: { value: new THREE.Color(palette.star) },
    uStarCore: { value: new THREE.Color(palette.starCore) },
    uStarWarm: { value: new THREE.Color(palette.petalBlush) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aLandAt;
      attribute float aReturnStart;
      attribute float aReturnEnd;
      attribute float aPhase;
      attribute float aWarm;
      attribute float aSize;
      uniform float uProgress;
      uniform float uStarGlow;
      uniform float uStarBranch;
      uniform float uSizeScale;
      varying float vAlpha;
      varying float vWarm;
      varying float vBranch;

      void main() {
        float p = uProgress;
        float appear = smoothstep(aLandAt, aLandAt + 0.006, p);
        float leave = smoothstep(aReturnStart, aReturnStart + 0.008, p);
        float vis = appear * (1.0 - leave);
        float birth = exp(-pow((p - aLandAt) / 0.011, 2.0)) * step(aLandAt, p);
        float twinkle = 0.86 + 0.14 * sin(p * 6.2831853 * 22.0 + aPhase * 31.0);
        float size = aSize * (0.82 + 0.18 * vis) * (1.0 + 0.7 * uStarBranch) * (1.0 + 0.4 * birth);
        vec3 pos = position;
        pos.y += 0.004 * sin(p * 6.2831853 * 9.0 + aPhase * 12.0);
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        // 星是光点不是圆盘：屏幕尺寸近似恒定，只按距离略作衰减
        float atten = clamp(4.8 / max(2.6, -mv.z), 0.55, 1.0);
        gl_PointSize = clamp(size * uSizeScale * atten, 1.5, 22.0);
        gl_Position = projectionMatrix * mv;
        vAlpha = min(vis * (0.72 + 0.28 * twinkle) * (1.0 + 0.45 * birth + 0.55 * uStarBranch) * uStarGlow, 1.25);
        vWarm = aWarm;
        vBranch = uStarBranch;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uStar;
      uniform vec3 uStarCore;
      uniform vec3 uStarWarm;
      varying float vAlpha;
      varying float vWarm;
      varying float vBranch;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv) * 2.0;
        if (d > 1.0) discard;
        float core = exp(-d * d * 26.0);
        float halo = exp(-d * d * 5.2) * 0.34;
        float rayH = exp(-abs(uv.y) * 52.0) * exp(-abs(uv.x) * 6.5);
        float rayV = exp(-abs(uv.x) * 52.0) * exp(-abs(uv.y) * 6.5);
        float rays = (rayH + rayV) * (0.18 + 0.26 * vBranch);
        float shape = core + halo + rays;
        vec3 col = mix(uStar, uStarCore, clamp(core * 1.5, 0.0, 1.0));
        col = mix(col, uStarWarm, vWarm * 0.22);
        gl_FragColor = vec4(col, clamp(shape * vAlpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'plum-stars';
  points.frustumCulled = false;
  points.renderOrder = 4;

  refreshSchedule(1);

  const rest = new THREE.Vector3();

  const update = (
    progress: number,
    cameraPos: THREE.Vector3,
    fallSpeed: number,
    env: PlumStarsEnv,
    viewportHeightPx: number,
    fovDeg: number,
  ): Float32Array => {
    void fallSpeed;
    void fovDeg;
    const p = clamp(progress, 0, 1);
    uniforms.uProgress.value = p;
    uniforms.uStarBranch.value = env.starBranch;
    uniforms.uStarGlow.value = env.starGlow;
    uniforms.uSizeScale.value = viewportHeightPx / 110;

    for (let i = 0; i < count; i += 1) {
      computeStarRest(anchors[i], cameraPos, rest);
      positions[i * 3] = rest.x;
      positions[i * 3 + 1] = rest.y;
      positions[i * 3 + 2] = rest.z;
    }
    posAttr.needsUpdate = true;
    return positions;
  };

  const applyPalette = (next: PlumFlowerPalette): void => {
    uniforms.uStar.value.set(next.star);
    uniforms.uStarCore.value.set(next.starCore);
    uniforms.uStarWarm.value.set(next.petalBlush);
  };

  const dispose = (): void => {
    geometry.dispose();
    material.dispose();
  };

  return { object: points, update, refreshSchedule, applyPalette, dispose };
}

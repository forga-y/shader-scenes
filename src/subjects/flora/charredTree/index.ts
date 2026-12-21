import * as THREE from 'three';
import { TAU } from '../../../utils/math';
import { createSeededRandom, randRange } from '../../../utils/random';
import {
  buildBurntTreeSkeleton,
  buildCrackSamples,
  createTaperedTubeGeometry,
  type TreeTube,
} from './geometry';

export {
  buildBurntTreeSkeleton,
  buildCrackSamples,
  createTaperedTubeGeometry,
  type CrackSample,
  type TreeTube,
} from './geometry';
export { createAshGroundSubject, type AshGroundSubject } from './ground';

/**
 * 焦树 Subject（物理主体）：火之后的证人。
 *
 * - 主干 + 六条主枝 + 十八条细枝，全部连续渐细管，不发光、不摇动；
 * - 树皮是程序化炭化层：纵向裂沟 + 鳞片 + 细颗粒，由 `(周向弧长, 沿枝弧长)` 驱动，
 *   冷光下读作近黑褐焦皮，裂纹处露出 `crack` 色；灰入树皮时裂纹沿缝透出暖光；
 * - 六处旧银芽（暖色短线 + 柔光点）首尾都在，回响瞬间亮一档后收敛；
 * - `sampleCrackWorld(432)` 把当前裂纹采样成世界坐标，供场效果层把「灰」读成「花」。
 */
export interface CharredTreePalette {
  bark: string;
  crack: string;
  ash: string;
  silver: string;
  warm: string;
  bud: string;
}

export const DEFAULT_CHARRED_TREE_PALETTE: CharredTreePalette = {
  bark: '#1b1714',
  crack: '#5b4a3e',
  ash: '#d8e4ea',
  silver: '#f4f7ff',
  warm: '#ffd9a0',
  bud: '#ffcf98',
};

export interface CharredTreeState {
  /** 归一化进度，只用于旧芽的整数倍频呼吸 */
  progress: number;
  /** 旧暖芽亮度 0..1.4 */
  budEnergy: number;
  /** 裂纹受暖亮度 0..1 */
  crackEnergy: number;
  /** 画布绘制缓冲高度（像素） */
  viewportHeight: number;
}

export interface CharredTreeSubject {
  object: THREE.Group;
  update(state: CharredTreeState): void;
  applyPalette(palette: Partial<CharredTreePalette>): void;
  sampleCrackWorld(count: number, target?: Float32Array): Float32Array;
  dispose(): void;
}

const BARK_FRAGMENT_HEAD = /* glsl */ `
  uniform float uCrackEnergy;
  uniform vec3 uWarm;
  uniform vec3 uCharColor;
  uniform vec3 uPlateColor;
  uniform vec3 uCrackColor;
  varying vec2 vBarkUv;

  float cbHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float cbNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = cbHash(i);
    float b = cbHash(i + vec2(1.0, 0.0));
    float c = cbHash(i + vec2(0.0, 1.0));
    float d = cbHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float cbFbm(vec2 p) {
    float value = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      value += amp * cbNoise(p);
      p = p * 2.03 + vec2(17.3, 9.1);
      amp *= 0.5;
    }
    return value;
  }
`;

const BARK_PATTERN = /* glsl */ `
  vec2 barkSt = vBarkUv;
  float barkWarp = cbFbm(barkSt * vec2(2.6, 1.3)) - 0.5;
  // 主裂沟：沿枝向走的窄缝（正弦等值线 + 噪声扰动），线宽由阈值直接控制，
  // 只占枝面约 5%，不会把焦皮读成木纹条带
  float seamA = abs(sin(barkSt.x * 22.0 + barkWarp * 4.2 + sin(barkSt.y * 2.6) * 0.9));
  float seamB = abs(sin(barkSt.x * 47.0 + barkWarp * 6.0 + sin(barkSt.y * 5.4 + 1.3) * 1.2));
  float brk = smoothstep(0.3, 0.56, cbFbm(vec2(barkSt.x * 4.5, barkSt.y * 2.2) + 7.0));
  float fissure = 1.0 - smoothstep(0.0, 0.15, seamA);
  float fine = 1.0 - smoothstep(0.0, 0.12, seamB);
  float crackMask = clamp(fissure + fine * 0.55, 0.0, 1.0) * mix(0.3, 1.0, brk);
  // 炭化层：去饱和的近黑褐 + 大块鳞片起伏 + 细颗粒
  vec3 charcoal = mix(uCharColor, vec3(dot(uCharColor, vec3(0.3333))), 0.5);
  float plate = cbFbm(barkSt * vec2(4.2, 1.6) + 3.7);
  float grain = cbNoise(vec2(barkSt.x * 52.0, barkSt.y * 20.0));
  float plateMix = smoothstep(0.38, 0.72, plate) * (0.55 + 0.45 * grain);
  vec3 barkColor = mix(charcoal, uPlateColor, plateMix * 0.78);
  barkColor *= 0.66 + 0.5 * grain;
  barkColor = mix(barkColor, uCrackColor * 0.6, crackMask * 0.85);
`;

const BUD_VERTEX = /* glsl */ `
  attribute float aSeed;
  attribute float aSize;
  uniform float uEnergy;
  uniform float uPxScale;
  varying float vAlpha;
  varying float vTint;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.6, -mv.z);
    float breathe = 0.88 + 0.12 * sin(uEnergy * 6.2831853 + aSeed * 12.0);
    float size = aSize * uPxScale / dist * (0.72 + 0.34 * uEnergy) * breathe;
    gl_PointSize = clamp(size, 1.6, 30.0);
    gl_Position = projectionMatrix * mv;
    vAlpha = (0.34 + 0.66 * uEnergy) * (0.7 + 0.3 * aSeed);
    vTint = aSeed;
  }
`;

const BUD_FRAGMENT = /* glsl */ `
  uniform vec3 uBud;
  uniform vec3 uWarm;
  varying float vAlpha;
  varying float vTint;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    if (d > 1.0) discard;
    float core = pow(1.0 - d, 2.4);
    vec3 col = mix(uBud, uWarm, vTint * 0.35);
    gl_FragColor = vec4(col, core * vAlpha * 0.85);
  }
`;

interface BudAnchor {
  position: THREE.Vector3;
  direction: THREE.Vector3;
}

/** 六处旧银芽：每条主枝靠近梢头的一小段，暖色短线 + 柔光点。 */
function buildBudAnchors(tubes: TreeTube[], count: number): BudAnchor[] {
  const mainBranches = tubes.filter((tube) => tube.main).slice(1);
  const anchors: BudAnchor[] = [];
  for (let i = 0; i < count; i += 1) {
    const tube = mainBranches[i % mainBranches.length];
    const t = Math.min(0.95, 0.82 + (i % 3) * 0.045);
    const frames = tube.curve.computeFrenetFrames(42, false);
    const frameIndex = Math.min(42, Math.round(t * 42));
    const point = tube.curve.getPointAt(t);
    const radius = tube.radiusStart + (tube.radiusEnd - tube.radiusStart) * t;
    const angle = i * 1.9 + 0.6;
    const normal = frames.normals[frameIndex]
      .clone()
      .multiplyScalar(Math.cos(angle))
      .addScaledVector(frames.binormals[frameIndex], Math.sin(angle))
      .normalize();
    anchors.push({
      position: point.clone().addScaledVector(normal, radius * 1.08),
      direction: tube.curve.getTangentAt(t).normalize(),
    });
  }
  return anchors;
}

export function createCharredTreeSubject(
  options: { palette?: Partial<CharredTreePalette>; seed?: number } = {},
): CharredTreeSubject {
  const palette: CharredTreePalette = { ...DEFAULT_CHARRED_TREE_PALETTE, ...options.palette };
  const object = new THREE.Group();
  object.name = 'charred-tree';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const tubes = buildBurntTreeSkeleton();

  // ---- 树皮：程序化炭化层（冷光下近黑褐，裂纹露 crack 色，受暖沿缝透光） ----
  const barkUniforms = {
    uCrackEnergy: { value: 0 },
    uWarm: { value: new THREE.Color(palette.warm) },
    uCharColor: { value: new THREE.Color(palette.bark) },
    uPlateColor: { value: new THREE.Color(palette.bark).lerp(new THREE.Color(palette.crack), 0.24) },
    uCrackColor: { value: new THREE.Color(palette.crack) },
  };
  const barkMaterial = new THREE.MeshStandardMaterial({
    color: palette.bark,
    roughness: 0.95,
    metalness: 0.0,
    // 共享摄影棚环境贴图很亮：焦皮只借一点冷环境，否则炭黑会被洗成浅褐
    envMapIntensity: 0.12,
  });
  barkMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uCrackEnergy = barkUniforms.uCrackEnergy;
    shader.uniforms.uWarm = barkUniforms.uWarm;
    shader.uniforms.uCharColor = barkUniforms.uCharColor;
    shader.uniforms.uPlateColor = barkUniforms.uPlateColor;
    shader.uniforms.uCrackColor = barkUniforms.uCrackColor;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aArc;
        attribute float aRadius;
        varying vec2 vBarkUv;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // 细枝半径很小：给周向坐标设下限，避免细枝整圈落进同一个噪声格子
        vBarkUv = vec2(uv.x * 6.2831853 * max(aRadius, 0.032), aArc);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${BARK_FRAGMENT_HEAD}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n${BARK_PATTERN}\n  diffuseColor.rgb = barkColor;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = 0.96 - 0.08 * plateMix - 0.05 * crackMask;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // 焦树本身不发光：只有裂纹细线在「灰入树皮」时透暖，回响峰值最亮后收敛
        totalEmissiveRadiance += uWarm * crackMask * (0.025 + 0.36 * uCrackEnergy);`,
      );
  };
  barkMaterial.customProgramCacheKey = () => 'charred-bark-v3';
  materials.push(barkMaterial);

  for (const tube of tubes) {
    const geometry = createTaperedTubeGeometry(tube, tube.main ? 42 : 24);
    const mesh = new THREE.Mesh(geometry, barkMaterial);
    mesh.name = tube.main ? 'charred-branch' : 'charred-twig';
    object.add(mesh);
    geometries.push(geometry);
  }

  // ---- 六处旧银芽：暖色短线 + 柔光点，首尾都在，回响瞬间亮一档 ----
  const budCount = 6;
  const budAnchors = buildBudAnchors(tubes, budCount);
  const budPositions = new Float32Array(budCount * 3);
  const budSeeds = new Float32Array(budCount);
  const budSizes = new Float32Array(budCount);
  const budLinePositions = new Float32Array(budCount * 6);
  const random = createSeededRandom(options.seed ?? 20261221);
  budAnchors.forEach((anchor, i) => {
    budPositions[i * 3] = anchor.position.x;
    budPositions[i * 3 + 1] = anchor.position.y;
    budPositions[i * 3 + 2] = anchor.position.z;
    budSeeds[i] = random();
    budSizes[i] = randRange(random, 38, 64);
    const start = anchor.position.clone().addScaledVector(anchor.direction, -0.028);
    const end = anchor.position.clone().addScaledVector(anchor.direction, 0.062);
    budLinePositions.set([start.x, start.y, start.z, end.x, end.y, end.z], i * 6);
  });
  const budGeometry = new THREE.BufferGeometry();
  budGeometry.setAttribute('position', new THREE.BufferAttribute(budPositions, 3));
  budGeometry.setAttribute('aSeed', new THREE.BufferAttribute(budSeeds, 1));
  budGeometry.setAttribute('aSize', new THREE.BufferAttribute(budSizes, 1));
  budGeometry.computeBoundingSphere();
  const budMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uBud: { value: new THREE.Color(palette.bud) },
      uWarm: { value: new THREE.Color(palette.warm) },
      uEnergy: { value: 0.18 },
      uPxScale: { value: 1 },
    },
    vertexShader: BUD_VERTEX,
    fragmentShader: BUD_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const buds = new THREE.Points(budGeometry, budMaterial);
  buds.name = 'old-silver-buds';
  buds.frustumCulled = false;
  buds.renderOrder = 7;
  object.add(buds);
  geometries.push(budGeometry);
  materials.push(budMaterial);

  const budLineGeometry = new THREE.BufferGeometry();
  budLineGeometry.setAttribute('position', new THREE.BufferAttribute(budLinePositions, 3));
  const budLineMaterial = new THREE.LineBasicMaterial({
    color: palette.bud,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const budLines = new THREE.LineSegments(budLineGeometry, budLineMaterial);
  budLines.name = 'old-silver-bud-lines';
  budLines.renderOrder = 7;
  object.add(budLines);
  geometries.push(budLineGeometry);
  materials.push(budLineMaterial);

  const crackSamples = buildCrackSamples(432, options.seed ?? 20261221);
  const localPoint = new THREE.Vector3();

  return {
    object,

    update(state: CharredTreeState): void {
      const energy = Math.max(0, Math.min(1.4, state.budEnergy));
      const crack = Math.max(0, Math.min(1, state.crackEnergy));
      budMaterial.uniforms.uEnergy.value = energy;
      budMaterial.uniforms.uPxScale.value = Math.max(0.7, Math.min(2.4, (state.viewportHeight || 1080) / 860));
      budLineMaterial.opacity = 0.2 + 0.55 * Math.min(1, energy);
      barkUniforms.uCrackEnergy.value = crack;
      // 树不动；保留解析接口便于校验首尾
      object.rotation.z = Math.sin(state.progress * TAU * 2) * 0.0;
      object.updateMatrixWorld(true);
    },

    applyPalette(next: Partial<CharredTreePalette>): void {
      Object.assign(palette, next);
      barkMaterial.color.set(palette.bark);
      barkUniforms.uCharColor.value.set(palette.bark);
      barkUniforms.uPlateColor.value.set(palette.bark).lerp(new THREE.Color(palette.crack), 0.24);
      barkUniforms.uCrackColor.value.set(palette.crack);
      barkUniforms.uWarm.value.set(palette.warm);
      budMaterial.uniforms.uBud.value.set(palette.bud);
      budMaterial.uniforms.uWarm.value.set(palette.warm);
      budLineMaterial.color.set(palette.bud);
    },

    sampleCrackWorld(count: number, target?: Float32Array): Float32Array {
      const result = target && target.length >= count * 3 ? target : new Float32Array(count * 3);
      object.updateMatrixWorld(true);
      for (let i = 0; i < count; i += 1) {
        const sample = crackSamples[i % crackSamples.length];
        localPoint.copy(sample.position);
        object.localToWorld(localPoint);
        result[i * 3] = localPoint.x;
        result[i * 3 + 1] = localPoint.y;
        result[i * 3 + 2] = localPoint.z;
      }
      return result;
    },

    dispose(): void {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      object.clear();
    },
  };
}

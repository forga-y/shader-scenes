import * as THREE from 'three';
import { TAU } from '../../../utils/math';
import { AERIAL_GLSL, WIND_GLSL } from '../maple/shaders';
import { loadSurfacesAtlas, type SurfacesAtlas } from '../shared/surfaces';
import { getBreezeTexture } from '../shared/windField';
import { displayColor } from '../shared/display';
import {
  createLcg,
  floorY,
  hash2,
  noise2,
  sat,
  smoothstep,
  terrainNormal,
} from '../shared/terrain';

/**
 * 林间空地（物理主体 + 场层草浪）。
 *
 * 复刻参考 `wind-maple/meadow.js`：起伏地形（floorY）、苔藓花岗岩、十块手工
 * 定位的主石、成簇的高草（细叶、向风倒伏、尖部枯金）、以及树下的红色落叶毯。
 * 草浪用参考 `bendGrass` 的同一套风场（根部采样阵风、刚度/延迟/扭转），
 * 时间取闭环相位，首尾逐项相等。
 */

export interface MeadowPalette {
  soil: string;
  litter: string;
  moss: string;
  grassRoot: string;
  grassTip: string;
  stone: string;
  sun: string;
  fog: string;
  /**
   * 草叶显示域乘色（[r,g,b]，默认 [1,1,1]）。草叶颜色是构建期烘焙的顶点色，
   * 不随 grassRoot / grassTip 实时重算；氛围层要整体压暗 / 偏冷草叶时走这个槽。
   */
  grassTint?: [number, number, number];
}

export const DEFAULT_MEADOW_PALETTE: MeadowPalette = {
  soil: '#5a4a38',
  litter: '#8a3d24',
  moss: '#4d5a2c',
  grassRoot: '#5d6b34',
  grassTip: '#c2a45c',
  stone: '#8f8a80',
  sun: '#ffd2a0',
  fog: '#9fb6bd',
};

/** 地面位移场：由 scene 提供的 wakeField 数据，subjects 不依赖 effects */
export interface MeadowWakeInput {
  texture: THREE.Texture;
  origin: readonly [number, number];
  span: number;
}

export interface MeadowState {
  phase: number;
  wind: number;
  sunDirection: THREE.Vector3;
  reducedMotion: boolean;
  /** 可选：指针在草面留下的尾迹位移场 */
  wake?: MeadowWakeInput;
}

export interface MeadowSubject {
  object: THREE.Group;
  update(state: MeadowState): void;
  applyPalette(palette: Partial<MeadowPalette>): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// 参考 grow.js 的地面/落叶调色：响应曲线 + 地面受光
// ---------------------------------------------------------------------------
function responseCurve(x: number): number {
  const a = Math.max(0, x - 0.018);
  return a < 0.67 ? a : 0.67 + (a - 0.67) / (1 + (a - 0.67) * 2.65);
}

function finishColor(r: number, g: number, b: number): [number, number, number] {
  const l = 0.24 * r + 0.67 * g + 0.09 * b;
  const satScale = 0.918 - 0.095 * sat((Math.max(r, g, b) - Math.min(r, g, b)) * 0.95);
  const cool = sat((0.32 - l) * 3.6);
  return [
    responseCurve((l + satScale * (r - l)) * 1.052 + 0.013),
    responseCurve((l + satScale * (g - l)) * 1.039 + 0.014 + 0.005 * cool),
    responseCurve((l + satScale * (b - l)) * 1.029 + 0.019 + 0.007 * cool),
  ];
}

function diffuseAt(x: number, z: number): number {
  return 0.716 + 0.042 * noise2(x * 0.92 + 31, z * 0.98);
}

/** 参考 meadow.js 的 meadowLight：外圈草甸的受光包络 */
function meadowLight(x: number, z: number): number {
  return (
    0.84 +
    0.245 * noise2(x * 0.24 + 15, z * 0.25) +
    0.147 * noise2(x * 0.83, z * 0.78) +
    0.12 * noise2(x * 2.31, z * 2.15)
  );
}

function groundGrade(r: number, g: number, b: number, x: number, z: number, straw = 0): [number, number, number] {
  const haze = sat((x * x + z * z - 79) / 920);
  const light = (0.378 + 0.072 * noise2(0.72 * x, 0.68 * z)) * (1 - haze);
  const v = (0.714 + 0.776 * light) * (1 - 0.19 * haze);
  const falloff = haze * 0.78;
  return finishColor(
    r * v * (0.917 + 0.172 * light + straw) + 0.071 * falloff,
    g * v * (0.94 + 0.07 * light) + 0.106 * falloff,
    b * v * (1.09 - 0.232 * light) + 0.017 * (1 - light) + 0.071 * falloff,
  );
}

// ---------------------------------------------------------------------------
// 石块：参考 meadow.js 的 10 块主石 + 小石 + 外圈石，程序化变形 + 苔藓顶点色
// ---------------------------------------------------------------------------
interface StoneSpec {
  x: number;
  z: number;
  r: number;
  h: number;
  key: boolean;
}

function buildStoneSpecs(): StoneSpec[] {
  const rng = createLcg(-936051348);
  const stones: StoneSpec[] = [
    [-1.4, 0.12, 0.55, 0.34],
    [-1.91, 0.26, 0.33, 0.21],
    [-1.18, 0.52, 0.25, 0.16],
    [1.52, -0.19, 0.36, 0.24],
    [1.94, -0.26, 0.21, 0.13],
    [-3.45, -0.45, 0.79, 0.51],
    [-2.89, -0.18, 0.34, 0.28],
    [3.62, 1.17, 0.61, 0.39],
    [3.18, 1.55, 0.31, 0.18],
    [0.56, 0.92, 0.19, 0.11],
  ].map(([x, z, r, h], i) => ({ x, z, r, h, key: i < 5 }));

  for (let j = 0; j < 288; j += 1) {
    const x = rng.rnd() * 6;
    const z = rng.rnd() * 6;
    if (x * x + z * z < 1 || x * x + z * z > 34) continue;
    const r = 0.039 + 0.24 * rng.rand() ** 3;
    stones.push({ x, z, r, h: r * rng.between(0.48, 0.93), key: false });
  }
  const stoneRng = rng.seed;
  rng.seed = 3025 + 883;
  for (let j = 0; j < 58; j += 1) {
    const a = rng.rand() * TAU;
    const r = rng.between(7.6, 19.1);
    const x = r * Math.cos(a);
    const z = r * Math.sin(a);
    const s = rng.between(0.15, 0.59);
    stones.push({ x, z, r: s, h: s * rng.between(0.37, 0.77), key: false });
  }
  rng.seed = stoneRng;
  return stones;
}

// 参考 meadow.js 的接触遮蔽栅格：小植物避让石头、草根被石块压暗
const CONTACT_GRID = 1792;
const CONTACT_TEXELS = 44;
function buildContactGrid(stones: StoneSpec[]): (x: number, z: number) => number {
  const grid = new Uint8Array(CONTACT_GRID * CONTACT_GRID);
  for (const s of stones) {
    const R = Math.ceil((s.r * 1.65 + s.h) * CONTACT_TEXELS);
    const cx = Math.round(CONTACT_GRID / 2 + s.x * CONTACT_TEXELS);
    const cz = Math.round(CONTACT_GRID / 2 + s.z * CONTACT_TEXELS);
    const j0 = Math.max(0, cz - R);
    const j1 = Math.min(CONTACT_GRID, cz + R);
    const i0 = Math.max(0, cx - R);
    const i1 = Math.min(CONTACT_GRID, cx + R);
    for (let j = j0; j < j1; j += 1) {
      for (let i = i0; i < i1; i += 1) {
        const dx = ((i + 0.5 - CONTACT_GRID / 2) / CONTACT_TEXELS - s.x) / s.r;
        const dz = ((j + 0.5 - CONTACT_GRID / 2) / CONTACT_TEXELS - s.z) / s.r;
        const edge = sat((1.36 - Math.sqrt(dx * dx + 1.41 * dz * dz)) * 1.72);
        const k = i + CONTACT_GRID * j;
        const v = edge * 255;
        if (v > grid[k]) grid[k] = v;
      }
    }
  }
  return (x: number, z: number): number => {
    const i = Math.floor(CONTACT_GRID / 2 + x * CONTACT_TEXELS);
    const j = Math.floor(CONTACT_GRID / 2 + z * CONTACT_TEXELS);
    return i >= 0 && j >= 0 && i < CONTACT_GRID && j < CONTACT_GRID
      ? grid[j * CONTACT_GRID + i] / 255
      : 0;
  };
}

function buildStoneGeometry(stones: StoneSpec[]): THREE.BufferGeometry {
  const template = new THREE.IcosahedronGeometry(1, 2);
  const basePos = template.getAttribute('position') as THREE.BufferAttribute;
  const count = basePos.count;
  const positions = new Float32Array(count * stones.length * 3);
  const colors = new Float32Array(count * stones.length * 3);
  const rng = createLcg(8811);
  const c = new THREE.Color();
  let o = 0;
  for (let s = 0; s < stones.length; s += 1) {
    const st = stones[s];
    const ground = floorY(st.x, st.z);
    const seed = rng.rand() * 40;
    const yaw = rng.rand() * TAU;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const tone = 0.82 + rng.rand() * 0.3;
    for (let i = 0; i < count; i += 1) {
      const nx = basePos.getX(i);
      const ny = basePos.getY(i);
      const nz = basePos.getZ(i);
      const lump =
        1 +
        0.3 * noise2(nx * 1.7 + seed, nz * 1.5 + ny * 1.3) +
        0.13 * noise2(nx * 4.1 - seed, ny * 3.7 + nz * 3.9);
      const lx = nx * st.r * lump;
      const lz = nz * st.r * 0.84 * lump;
      const px = st.x + lx * cy - lz * sy;
      const pz = st.z + lx * sy + lz * cy;
      const py = ground + st.h * (0.32 + 0.56 * ny * lump);
      positions[o] = px;
      positions[o + 1] = py;
      positions[o + 2] = pz;
      // 花岗岩灰 + 顶部与阴面苔藓（显示域配色取自参考 meadow.js 的 stone/green/moss）
      const up = sat(ny * 0.5 + 0.5);
      const grain = noise2(px * 9.1 + seed, pz * 8.7 + py * 6.3);
      const band = noise2(py * 23 + px * 3, pz * 21 - py * 5);
      const flake = noise2(px * 14.3 + py * 11.1 + seed, pz * 13.7 - py * 9.3);
      const vein = sat(1 - Math.abs(noise2(px * 6.1 + py * 4.3, pz * 5.7 - py * 3.1)) * 14);
      const crown = noise2(px * 2.3 + seed, pz * 2.1) + 0.48 * noise2(px * 7.1, pz * 8.2 + py * 5.4);
      const mossMask = sat((up * 0.74 + 0.46 * crown + 0.12 * ny - 0.8) * 3.6);
      const lichen = sat((grain + 0.55 * crown - 0.61) * 4);
      const ambient = (0.64 + 0.36 * up) * (0.74 + 0.26 * up) * (0.72 + 0.28 * sat(lump - 0.72));
      const stone =
        (0.33 + 0.06 * band + 0.062 * grain + 0.085 * flake + 0.14 * vein + 0.11 * lichen) *
        ambient *
        (0.82 + 0.22 * tone) *
        0.62;
      const green = (0.2 + 0.06 * flake + 0.065 * crown + 0.05 * grain) * ambient * 0.42;
      c.setRGB(
        stone * 1.035 * (1 - mossMask) + green * 0.745 * mossMask,
        (stone + 0.016 * lichen) * (1 - mossMask) + green * mossMask,
        stone * 0.966 * (1 - mossMask) + green * 0.355 * mossMask,
      ).convertSRGBToLinear();
      colors[o] = c.r;
      colors[o + 1] = c.g;
      colors[o + 2] = c.b;
      o += 3;
    }
  }
  template.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

// ---------------------------------------------------------------------------
// 草叶实例几何：每片草叶 7 顶点 5 三角（三段弯曲中心线 + 渐细叶尖）
// ---------------------------------------------------------------------------
interface BladeSpec {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  width: number;
  height: number;
  lean: number;
  out: number;
  bow: number;
  rootR: number;
  rootG: number;
  rootB: number;
  tipR: number;
  tipG: number;
  tipB: number;
}

const BLADE_VERTEX = /* glsl */ `
  attribute vec3 aRoot;
  attribute vec2 aDir;
  attribute float aWidth;
  attribute float aHeight;
  attribute float aLean;
  attribute float aOut;
  attribute float aBow;
  attribute vec3 aColorRoot;
  attribute vec3 aColorTip;
  uniform float uWind;
  uniform float uPhase;
  uniform float uSunBoost;
  uniform sampler2D uWakeMap;
  uniform vec2 uWakeOrigin;
  uniform float uWakeSpan;
  varying vec3 vColor;
  varying vec3 vWorld;
  varying float vT;
  varying float vAlong;
  varying float vDapple;
  ${WIND_GLSL}
  ${AERIAL_GLSL}

  void main() {
    float t = uv.y;
    float u = (uv.x - 0.5) * 2.0;
    // 静止中心线：沿叶面朝向 (aDir) 外弯 + 整体倾斜；侧向宽度沿叶尖收窄
    float along = aHeight * (t * aLean + t * aOut + aBow * t * t);
    float up = aHeight * t * (1.0 - 0.59 * aBow * t);
    float taper = 1.0 - 0.86 * t * t;
    float side = u * aWidth * 0.5 * taper;
    vec3 local = vec3(aDir.x * along - aDir.y * side, up, aDir.y * along + aDir.x * side);

    float drive;
    vec2 bend = wmGrassBend(aRoot.xz, uPhase, uWind, drive);
    // 指针尾迹：把地面弹簧位移叠加到草叶曲率，根部固定。
    // 9.4 对齐参考 storm-meadow/wind.js 的 pressed.mul(9.4)；
    // 被压住的草同时失去原有风摆，避免尾迹被全局风淹没。
    vec2 wakeUv = (aRoot.xz - uWakeOrigin) / uWakeSpan;
    vec2 wake = vec2(0.0);
    if (wakeUv.x >= 0.0 && wakeUv.x <= 1.0 && wakeUv.y >= 0.0 && wakeUv.y <= 1.0) {
      wake = (texture2D(uWakeMap, wakeUv).rg - vec2(128.0 / 255.0)) * (255.0 / 127.0);
    }
    float wakeFlat = min(length(wake) * 3.0, 1.0);
    // wake 场存世界 x/z，先投影到风向/侧风坐标系再叠加曲率。
    vec2 windDir = normalize(vec2(0.978, 0.21));
    vec2 sideDir = vec2(-windDir.y, windDir.x);
    vec2 curveXZ = windDir * (bend.x + dot(wake, windDir) * 9.4)
                 + sideDir * (bend.y + dot(wake, sideDir) * 9.4);
    curveXZ *= 1.0 - wakeFlat * 0.92;

    // 参考 createGrassModifier：沿叶高的弧长积分，而不是整根刚性旋转。
    // 切向旋转到 1.46rad 后继续直行，叶根保持固定、叶长不由平移凭空拉长。
    float curveLength = length(curveXZ);
    float curvature = curveLength * 2.2;
    vec2 way = curveXZ / max(curveLength, 1e-4);
    float arc = aHeight * t;
    float angle = min(curvature * arc, 1.46);
    float invCurvature = 1.0 / max(curvature, 1e-4);
    float straight = max(0.0, arc - angle * invCurvature);
    float slide = (1.0 - cos(angle)) * invCurvature + straight * sin(angle);
    float rise = sin(angle) * invCurvature + straight * cos(angle);
    vec3 world = aRoot + local + vec3(way.x * slide, rise - arc, way.y * slide);

    vT = t;
    vAlong = angle;
    vColor = mix(aColorRoot, aColorTip, smoothstep(0.0, 1.0, t));
    float reach = length(aRoot.xz);
    float crown = 1.0 - smoothstep(3.2, 7.8, reach);
    float dapple = wmNoise(aRoot.xz * 0.63 + vec2(cos(uPhase), sin(uPhase)) * 0.7);
    vDapple = (1.0 - crown * smoothstep(0.32, 0.8, dapple) * 0.24) * (1.0 - wakeFlat * 0.62);
    vWorld = world;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const BLADE_FRAGMENT = /* glsl */ `
  uniform vec3 uSunColor;
  uniform vec3 uHazeColor;
  uniform vec3 uGrassTint;
  uniform float uSunBoost;
  varying vec3 vColor;
  varying vec3 vWorld;
  varying float vT;
  varying float vAlong;
  varying float vDapple;
  ${WIND_GLSL}
  ${AERIAL_GLSL}

  void main() {
    // vColor 是参考 meadow.js 的显示域草色（根→尖）；受光增益复刻参考 sunlight.js surface()
    vec3 col = vColor * uGrassTint;
    // 树冠在地面的投影中心（太阳自 +x、−z 方向斜射）：中心暗、外缘受光
    vec2 shadowC = vec2(-0.91, 0.60) * 3.1;
    float sh = smoothstep(5.6, 1.4, length(vWorld.xz - shadowC));
    float light = mix(1.0, 0.22, sh * 0.95);
    float low = 1.0 - smoothstep(0.4, 1.5, vWorld.y);
    float gain = light * (low * 0.509 + 0.246) - (low * 0.394 + 0.117);
    col *= 1.0 + vec3(1.0, 0.89, 0.69) * gain;
    col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 1.1);
    // 参考 sunlight.js composite()：受光面叠一层暖色直射，阴影里只剩环境光
    col += (vec3(1.0, 0.883, 0.682) - col * 0.73) * mix(0.015, 0.25, light);
    col *= (1.0 + vAlong * 0.05) * vDapple;
    // 受光草尖的薄边透光
    col += vColor * uSunColor * pow(vT, 3.0) * 0.08 * light;
    col = wmAerialDisplay(col, vWorld, cameraPosition, uHazeColor);
    gl_FragColor = vec4(wmDisplay(col), 1.0);
  }
`;

function buildBladeGeometry(blades: BladeSpec[]): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  // 7 顶点：4 排（根部宽 → 尖端单点），uv.x = 横向 0..1，uv.y = 沿叶高 0..1
  const positions = new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.5, 0.36, 0, 0.5, 0.36, 0, -0.5, 0.72, 0, 0.5, 0.72, 0, 0, 1, 0]);
  const uvs = new Float32Array([0, 0, 1, 0, 0, 0.36, 1, 0.36, 0, 0.72, 1, 0.72, 0.5, 1]);
  const indices = new Uint16Array([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));

  const n = blades.length;
  const roots = new Float32Array(n * 3);
  const dirs = new Float32Array(n * 2);
  const widths = new Float32Array(n);
  const heights = new Float32Array(n);
  const leans = new Float32Array(n);
  const outs = new Float32Array(n);
  const bows = new Float32Array(n);
  const rootCols = new Float32Array(n * 3);
  const tipCols = new Float32Array(n * 3);
  blades.forEach((b, i) => {
    roots.set([b.x, b.y, b.z], i * 3);
    dirs.set([b.dirX, b.dirZ], i * 2);
    widths[i] = b.width;
    heights[i] = b.height;
    leans[i] = b.lean;
    outs[i] = b.out;
    bows[i] = b.bow;
    rootCols.set([b.rootR, b.rootG, b.rootB], i * 3);
    tipCols.set([b.tipR, b.tipG, b.tipB], i * 3);
  });
  geometry.setAttribute('aRoot', new THREE.InstancedBufferAttribute(roots, 3));
  geometry.setAttribute('aDir', new THREE.InstancedBufferAttribute(dirs, 2));
  geometry.setAttribute('aWidth', new THREE.InstancedBufferAttribute(widths, 1));
  geometry.setAttribute('aHeight', new THREE.InstancedBufferAttribute(heights, 1));
  geometry.setAttribute('aLean', new THREE.InstancedBufferAttribute(leans, 1));
  geometry.setAttribute('aOut', new THREE.InstancedBufferAttribute(outs, 1));
  geometry.setAttribute('aBow', new THREE.InstancedBufferAttribute(bows, 1));
  geometry.setAttribute('aColorRoot', new THREE.InstancedBufferAttribute(rootCols, 3));
  geometry.setAttribute('aColorTip', new THREE.InstancedBufferAttribute(tipCols, 3));
  geometry.instanceCount = n;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 44);
  return geometry;
}

function pushBlade(
  blades: BladeSpec[],
  x: number,
  y: number,
  z: number,
  dirX: number,
  dirZ: number,
  width: number,
  height: number,
  lean: number,
  outK: number,
  bow: number,
  root: readonly [number, number, number],
  tip: readonly [number, number, number],
): void {
  // 参考 grow.js：草在显示域先过地面调色（groundGrade，含 finishColor 响应曲线）
  const straw = 0.145 * noise2(0.78 * x, 0.76 * z);
  const [cr, cg, cb] = groundGrade(root[0], root[1], root[2], x, z, straw);
  const [tr, tg, tb] = groundGrade(tip[0], tip[1], tip[2], x, z, straw);
  blades.push({
    x,
    y,
    z,
    dirX,
    dirZ,
    width,
    height,
    lean,
    out: outK,
    bow,
    rootR: cr,
    rootG: cg,
    rootB: cb,
    tipR: tr,
    tipG: tg,
    tipB: tb,
  });
}

function buildBlades(detail: number, contact: (x: number, z: number) => number): BladeSpec[] {
  const blades: BladeSpec[] = [];
  const density = detail >= 0.99 ? 1 : 0.3;

  // ---- 空地内的成簇高草（近树更密、更高）：参考 meadow.js seed+4471 ----
  const rng = createLcg(3025 + 4471);
  const clearingTufts = Math.round(5300 * density);
  for (let i = 0; i < clearingTufts; i += 1) {
    const angle = rng.rand() * TAU;
    const r = rng.between(0.59, 7.69);
    const x = r * Math.cos(angle);
    const z = r * Math.sin(angle);
    const area = noise2(x * 1.58, z * 1.31) + 0.58 * noise2(x * 4.55, z * 4.55);
    if (area < -0.39 || contact(x, z) > 0.85 || (Math.abs(x) < 1.16 && z > 0 && rng.rand() < 0.73)) continue;
    const close = r < 3.55;
    const near = r < 2.46 && z > -0.99;
    const l = rng.between(0.042, 0.169) * (0.81 + 0.42 * area) * (z < -0.5 ? 1.23 : 1);
    const lit = diffuseAt(x, z);
    const brightness = (0.53 + 0.51 * lit) * rng.between(0.64, 1.13);
    const straw = rng.rand() ** 4;
    const spread = rng.between(0.042, 0.105);
    const lean = 0.24 * noise2(x * 2, z * 2);
    const n = near ? 23 : close ? 18 : 14;
    for (let j = 0; j < n; j += 1) {
      const a = rng.rand() * TAU;
      const b = rng.rand();
      const h = l * rng.between(0.44, 1.2);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const dx = x + spread * b * ca;
      const dz = z + spread * b * sa;
      const rootY = floorY(dx, dz) + 0.011;
      const shade = contact(dx, dz);
      if (shade > 0.89) continue;
      const f = brightness * rng.between(0.225, 0.486) * (1 + 0.23 * ca) * (1 - 0.51 * shade);
      const width = rng.between(0.0075, 0.0135);
      const dry = sat(straw + 0.18 * rng.rnd() + 0.075);
      const hue = rng.rnd() * 0.09;
      const bow = b * rng.between(0.43, 1.04);
      // 参考 stroke() 的根部/尖端配色：v = f·(0.34 + tip·0.91)
      const v0 = f * 0.34;
      const v1 = f * 1.25;
      const root: [number, number, number] = [
        v0 * (0.71 + 0.42 * dry + hue),
        v0 * (1 - 0.036 * dry),
        v0 * 0.365,
      ];
      const tip: [number, number, number] = [
        v1 * (0.71 + 0.42 * dry + hue + 0.165),
        v1 * (1 - 0.036 * dry),
        v1 * (0.365 + 0.28 * dry + 0.095),
      ];
      pushBlade(blades, dx, rootY, dz, ca, sa, width, h, lean, b * 0.21, bow, root, tip);
    }
  }

  // ---- 外圈草甸：更高、更疏、更宽，远处融成一片金绿：参考 seed+837 ----
  const outerRng = createLcg(3025 + 837);
  // 参考为 11,600 丛；本项目多边形草叶比参考的高斯泼溅更窄，外圈加密到 17,000 丛补足覆盖
  const outerTufts = Math.round(17000 * density);
  for (let i = 0; i < outerTufts; i += 1) {
    const a = outerRng.rand() * TAU;
    const r = 5.15 + 20.4 * outerRng.rand() ** 1.18;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const grove = noise2(x * 0.38, z * 0.4) + 0.55 * noise2(x * 1.61, z * 1.41);
    if (contact(x, z) > 0.78 || grove < -0.48 || (r < 7.65 && outerRng.rand() > (r - 5.15) * 0.4)) continue;
    const wide = sat((r - 6) / 13);
    const h = outerRng.between(0.11, 0.288) * (1 + 0.4 * grove + 0.42 * wide);
    const gold = sat(0.37 + 0.42 * noise2(z * 0.71, x * 0.77) + 0.32 * outerRng.rnd());
    const light = meadowLight(x, z) * outerRng.between(0.64, 1.31);
    const n = Math.ceil(7 - 3 * wide);
    const spread = 0.121 + wide * 0.18;
    for (let k = 0; k < n; k += 1) {
      const angle = outerRng.rand() * TAU;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const f = outerRng.between(0.12, 1);
      const length = h * outerRng.between(0.4, 1.18);
      const X = x + dx * f * spread;
      const Z = z + dz * f * spread;
      const Y = floorY(X, Z) + 0.005;
      const width = outerRng.between(0.0075, 0.016) * (1 + 0.8 * wide);
      const v = light * outerRng.between(0.26, 0.46);
      const col: [number, number, number] = [v * (0.8 + 0.53 * gold), v, v * (0.36 + 0.16 * gold)];
      // 参考 stroke：末端水平偏移 length·f·0.66、竖直 length·(1−0.35f)
      pushBlade(blades, X, Y, Z, dx, dz, width, length, 0.0668 * f, 0, 0.5932 * f, col, col);
    }
  }

  // ---- 草丛之间的矮草扇：填满空地，保持单株根点：参考 seed+2347 ----
  const fillerRng = createLcg(3025 + 2347);
  const fillerTufts = Math.round(50000 * density);
  for (let i = 0; i < fillerTufts; i += 1) {
    const a = fillerRng.rand() * TAU;
    const r = 0.58 + fillerRng.rand() ** 0.864 * 13.55;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const clump = noise2(x * 1.06, z * 1.17) + 0.48 * noise2(x * 3.21, z * 3.45);
    if (contact(x, z) > 0.68 || clump < -0.79 || (r < 1.44 && fillerRng.rand() < 0.37)) continue;
    const far = sat((r - 3) / 10);
    const dry = fillerRng.rand() ** 4;
    const length = fillerRng.between(0.066, 0.185) * (1 + 0.36 * clump + 0.48 * far);
    const v = fillerRng.between(0.165, 0.39) * (0.68 + 0.39 * diffuseAt(x, z)) * (0.9 + 0.22 * clump);
    const lean = 0.21 * noise2(x * 1.4, z * 1.4);
    const n = Math.max(1, Math.floor(fillerRng.between(5, 10) - 1.7 * far));
    for (let j = 0; j < n; j += 1) {
      const b = fillerRng.rand() * TAU;
      const ca = Math.cos(b);
      const sa = Math.sin(b);
      const spread = fillerRng.rand();
      const X = x + 0.084 * ca * spread;
      const Z = z + 0.084 * sa * spread;
      const Y = floorY(X, Z) + 0.009;
      const h = length * fillerRng.between(0.53, 1.28);
      const c = v * fillerRng.between(0.66, 1.38) * (1 + 0.16 * ca);
      const width = fillerRng.between(0.005, 0.0095) * (1 + 1.0 * far);
      const col: [number, number, number] = [c * (0.77 + 0.48 * dry + 0.13 * spread), c, c * (0.37 + 0.22 * dry)];
      // 参考 stroke：末端水平 h·(lean + ca·spread·0.81)、竖直 h·(1 − 0.48·spread)
      pushBlade(
        blades,
        X,
        Y,
        Z,
        ca,
        sa,
        width,
        h,
        lean,
        spread * (ca * 0.81 - 0.8136),
        0.8136 * spread,
        col,
        col,
      );
    }
  }

  // ---- 滴线以外的草甸（被雾吃掉的远景）：参考 seed+7910 ----
  const farRng = createLcg(3025 + 7910);
  const farTufts = Math.round(21000 * density);
  for (let i = 0; i < farTufts; i += 1) {
    const a = farRng.rand() * TAU;
    const r = 3.16 + farRng.rand() ** 1.67 * 23;
    const x = r * Math.cos(a);
    const z = r * Math.sin(a);
    const mass = noise2(x * 0.45, z * 0.43) + 0.37 * noise2(x * 1.77, z * 1.77);
    if (mass < -0.46 || contact(x, z) > 0.66) continue;
    const far = sat((r - 7) / 26);
    const l = farRng.between(0.08, 0.22) * (1 + 0.44 * mass + 1.73 * far);
    const v = farRng.between(0.14, 0.39) * (0.82 + 0.23 * mass) * (0.68 + 0.35 * diffuseAt(x, z));
    const straw = farRng.rand() ** 3;
    const n = Math.ceil(5 - 2 * far);
    for (let j = 0; j < n; j += 1) {
      const phi = farRng.rand() * TAU;
      const p = Math.cos(phi);
      const b = Math.sin(phi);
      const f = farRng.rand();
      const X = x + 0.13 * p * f;
      const Z = z + 0.13 * b * f;
      const Y = floorY(X, Z);
      const h = l * farRng.between(0.42, 1.21);
      const w = farRng.between(0.007, 0.013) * (1 + 1.8 * far);
      const g = v * farRng.between(0.62, 1.21);
      const col: [number, number, number] = [g * (0.83 + 0.51 * straw), g, g * (0.43 + 0.19 * straw)];
      // 参考 stroke：末端水平 h·f·0.64、竖直 h·(1 − 0.5f)
      pushBlade(blades, X, Y, Z, p, b, w, h, 0, -0.2075 * f, 0.8475 * f, col, col);
    }
  }
  return blades;
}

// ---------------------------------------------------------------------------
// 地上落叶：五裂叶平铺在草面（参考 meadow.js 的 27,800 + 22,900 片落叶抽样）
// ---------------------------------------------------------------------------
interface LitterSpec {
  x: number;
  y: number;
  z: number;
  right: THREE.Vector3;
  up: THREE.Vector3;
  normal: THREE.Vector3;
  size: number;
  color: THREE.Color;
}

function buildLitter(
  detail: number,
  contact: (x: number, z: number) => number,
): LitterSpec[] {
  const out: LitterSpec[] = [];
  const push = (x: number, y: number, z: number, a: number, size: number, hue: number, rndV: number, dry: boolean): void => {
    // 参考 model.blade(dropped=true) 上色
    const pigment = (0.72 + 0.22 * rndV) * 1.04;
    const autumn = sat(hue + 0.24 * rndV + 0.125 * (y - 3.7) + 0.056 * x - 0.08);
    const gold = sat(0.56 * autumn + 0.12 + 0.42 * noise2(x * 0.89 + z * 0.67, y * 1.47)) ** 2;
    let r = (0.715 + rndV * 0.21) * pigment;
    let g = (0.125 + 0.263 * gold + rndV * 0.068) * pigment;
    let b = (0.073 + rndV * 0.051) * pigment;
    // 地面落叶的提亮（grow.js litterStart..litterEnd）
    r *= 1.12;
    g *= 1.11;
    const [cr, cg, cb] = groundGrade(r, g, b, x, z, dry ? 0.145 * noise2(0.78 * x, 0.76 * z) : 0);
    const right = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const up = new THREE.Vector3(-Math.sin(a) * 0.85, 0.52, Math.cos(a) * 0.85).normalize();
    const normal = new THREE.Vector3().crossVectors(up, right).normalize();
    if (normal.y < 0) normal.negate();
    out.push({ x, y, z, right, up, normal, size, color: new THREE.Color(cr, cg, cb) });
  };
  const pushTrail = (x: number, y: number, z: number, a: number, size: number, col: [number, number, number]): void => {
    const right = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const up = new THREE.Vector3(-Math.sin(a) * 0.85, 0.52, Math.cos(a) * 0.85).normalize();
    const normal = new THREE.Vector3().crossVectors(up, right).normalize();
    if (normal.y < 0) normal.negate();
    out.push({ x, y, z, right, up, normal, size, color: new THREE.Color(col[0], col[1], col[2]) });
  };

  const rng = createLcg(-717008988);
  // 树下红毯（参考 27,800 次尝试）
  const carpet = Math.round(27800 * (detail >= 0.99 ? 1 : 0.45));
  for (let i = 0; i < carpet; i += 1) {
    const x = rng.rnd() * 6;
    const z = rng.rnd() * 6;
    if (x * x + z * z > 33 || noise2(x * 1.51, z * 1.38) + rng.rand() * 0.69 < 0.215) continue;
    if (contact(x, z) > 0.85) continue;
    const y = floorY(x, z) + 0.032 + rng.rand() * 0.043;
    push(x, y, z, rng.rand() * TAU, rng.between(0.037, 0.094), rng.rand(), rng.rand(), true);
  }
  // 外圈断续的枯叶带（参考 22,900 次尝试，抽稀为 4,500 次以匹配四边形叶片的可读面积）
  const trails = Math.round(4500 * (detail >= 0.99 ? 1 : 0.45));
  for (let i = 0; i < trails; i += 1) {
    const a = rng.rand() * TAU;
    const r = 5.88 + rng.rand() ** 1.43 * 14.9;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const bank = noise2(x * 0.66, z * 0.63) + 0.58 * noise2(x * 2, z * 2);
    if (bank + 0.48 * rng.rand() < 0.06 || contact(x, z) > 0.78) continue;
    const v = meadowLight(x, z) * rng.between(0.21, 0.68);
    const t = rng.rand();
    const s = rng.between(0.011, 0.034) * (1 + 0.043 * (r - 5));
    const red = rng.rand() < 0.66 - 0.035 * (r - 6);
    // 参考此处再取三个 rnd 组方向向量；本实现用平面叶朝向，只保留随机序列消耗
    rng.rnd();
    rng.rnd();
    rng.rnd();
    const y = floorY(x, z) + 0.041 + rng.rand() * 0.018;
    pushTrail(x, y, z, rng.rand() * TAU, s * 0.62, [
      v * (red ? 0.91 : 0.87),
      v * (red ? 0.28 + 0.33 * t : 0.65 + 0.28 * t),
      v * (0.11 + 0.24 * t),
    ]);
  }
  return out;
}

const LITTER_VERTEX = /* glsl */ `
  attribute vec3 aCenter;
  attribute vec3 aRight;
  attribute vec3 aUp;
  attribute vec3 aNormal;
  attribute vec3 aColor;
  attribute float aSize;
  varying vec2 vLocal;
  varying vec3 vColor;
  varying vec3 vNormal;
  varying vec3 vWorld;

  void main() {
    float s = (uv.x - 0.5) * 1.24;
    float d = uv.y * 1.18 - 0.06;
    vec3 world = aCenter + aRight * (s * aSize) + aUp * ((d - 0.51) * aSize);
    vLocal = vec2(s, d);
    vColor = aColor;
    vNormal = aNormal;
    vWorld = world;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const LITTER_FRAGMENT = /* glsl */ `
  uniform vec3 uHazeColor;
  varying vec2 vLocal;
  varying vec3 vColor;
  varying vec3 vNormal;
  varying vec3 vWorld;
  ${WIND_GLSL}
  ${AERIAL_GLSL}

  void main() {
    if (wmMapleMask(vLocal) < 0.5) discard;
    float veins = wmMapleVeins(vLocal);
    vec3 col = vColor * (1.0 - veins * 0.12) * 0.82;
    // 树冠投影下的落叶只留环境光，投影外叠一层暖色直射（参考 sunlight.js composite）
    vec2 shadowC = vec2(-0.91, 0.60) * 3.1;
    float sh = smoothstep(6.6, 1.6, length(vWorld.xz - shadowC));
    col += (vec3(1.0, 0.883, 0.682) - col * 0.73) * mix(0.015, 0.2, 1.0 - sh * 0.95);
    col = wmAerialDisplay(col, vWorld, cameraPosition, uHazeColor);
    gl_FragColor = vec4(wmDisplay(col), 1.0);
  }
`;

function buildLitterGeometry(items: LitterSpec[]): THREE.InstancedBufferGeometry {
  const base = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute('position', base.attributes.position);
  geometry.setAttribute('uv', base.attributes.uv);
  const n = items.length;
  const centers = new Float32Array(n * 3);
  const rights = new Float32Array(n * 3);
  const ups = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const sizes = new Float32Array(n);
  items.forEach((it, i) => {
    centers.set([it.x, it.y, it.z], i * 3);
    rights.set([it.right.x, it.right.y, it.right.z], i * 3);
    ups.set([it.up.x, it.up.y, it.up.z], i * 3);
    normals.set([it.normal.x, it.normal.y, it.normal.z], i * 3);
    colors.set([it.color.r, it.color.g, it.color.b], i * 3);
    sizes[i] = it.size;
  });
  geometry.setAttribute('aCenter', new THREE.InstancedBufferAttribute(centers, 3));
  geometry.setAttribute('aRight', new THREE.InstancedBufferAttribute(rights, 3));
  geometry.setAttribute('aUp', new THREE.InstancedBufferAttribute(ups, 3));
  geometry.setAttribute('aNormal', new THREE.InstancedBufferAttribute(normals, 3));
  geometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.InstancedBufferAttribute(sizes, 1));
  geometry.instanceCount = n;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 30);
  return geometry;
}

// ---------------------------------------------------------------------------
// 地面：参考 floorY 的极坐标网格（中心密、外缘疏）
// ---------------------------------------------------------------------------
function buildTerrainGeometry(radius = 46): THREE.BufferGeometry {
  const rings: number[] = [0];
  let r = 0;
  while (r < radius) {
    r += 0.42 + 0.055 * r;
    rings.push(Math.min(radius, r));
  }
  const segments = 168;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const nrm = { x: 0, y: 1, z: 0 };
  for (let ri = 0; ri < rings.length; ri += 1) {
    const rr = rings[ri];
    const count = ri === 0 ? 1 : segments;
    for (let si = 0; si < count; si += 1) {
      const a = (si / segments) * TAU;
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      const y = floorY(x, z) - 0.008;
      positions.push(x, y, z);
      terrainNormal(x, z, 0.18, nrm);
      normals.push(nrm.x, nrm.y, nrm.z);
      uvs.push(x, z);
    }
  }
  for (let ri = 1; ri < rings.length; ri += 1) {
    const cur = 1 + (ri - 1) * segments;
    if (ri === 1) {
      for (let si = 0; si < segments; si += 1) {
        const a = cur + si;
        const b = cur + ((si + 1) % segments);
        indices.push(0, b, a);
      }
      continue;
    }
    const prev = 1 + (ri - 2) * segments;
    for (let si = 0; si < segments; si += 1) {
      const a0 = prev + si;
      const a1 = prev + ((si + 1) % segments);
      const b0 = cur + si;
      const b1 = cur + ((si + 1) % segments);
      indices.push(a0, a1, b0, a1, b1, b0);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

const SOIL_HEAD = /* glsl */ `
  uniform float uPhase;
  uniform vec3 uSoilColor;
  uniform vec3 uLitterColor;
  uniform vec3 uMossColor;
  uniform vec3 uSoilTint;
  uniform sampler2D uHumusMap;
  uniform sampler2D uLitterMap;
  uniform sampler2D uWakeMap;
  uniform vec2 uWakeOrigin;
  uniform float uWakeSpan;
  varying vec2 vGroundUv;
  ${WIND_GLSL}
  float wmSoilWake(vec2 p) {
    vec2 uv = (p - uWakeOrigin) / uWakeSpan;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
    vec2 w = (texture2D(uWakeMap, uv).rg - vec2(128.0 / 255.0)) * (255.0 / 127.0);
    return min(length(w) * 3.0, 1.0);
  }
`;

// 逐项移植参考 meadow.js 的 earth()：落叶层/腐殖土图集双采样 + 受光/雾化调色
const SOIL_PATTERN = /* glsl */ `
  vec2 gp = vGroundUv;
  float gr = length(gp);
  float bank = wmN2(vec2(gp.x * 0.46, gp.y * 0.39)) + 0.32 * wmN2(vec2(gp.x * 1.97, gp.y * 1.78));
  float sky = clamp(0.5 + 0.72 * wmN2(vec2(gp.x * 0.32 + 2.0, gp.y * 0.32)) + 0.17 * wmN2(vec2(gp.x * 0.97, gp.y * 0.97)), 0.0, 1.0);
  float lit = 0.716 + 0.042 * wmN2(vec2(gp.x * 0.92 + 31.0, gp.y * 0.98));
  float ambient = lit * (0.42 + 0.58 * sky) * 0.69;
  float v = sqrt((0.139 + 0.71 * ambient) * (0.8 + 0.27 * clamp((gr - 2.83) / 2.1, 0.0, 1.0)));
  float u = 0.29 * gp.x - 0.12 * gp.y + 0.16 * wmN2(vec2(gp.x * 0.29, gp.y * 0.29));
  float w = 0.12 * gp.x + 0.29 * gp.y + 0.16 * wmN2(vec2(gp.x * 0.27 + 31.0, gp.y * 0.27));
  float f = clamp(0.47 + bank * 1.35 + 0.2 * clamp(gr / 8.0, 0.0, 1.0), 0.0, 1.0);
  vec3 litterTex = texture2D(uLitterMap, vec2(u, w)).rgb;
  vec3 humusTex = texture2D(uHumusMap, vec2(u * 1.49 + w * 0.19, w * 1.49 + u * 0.19)).rgb;
  float fog = clamp((gr - 12.0 + 3.7 * wmN2(vec2(gp.x * 0.09, gp.y * 0.087))) / 57.0, 0.0, 1.0);
  float base = (0.396 + 0.128 * bank + 0.061 * wmN2(vec2(gp.x * 2.0, gp.y * 2.0))) * v;
  vec3 soil;
  soil.r = mix(litterTex.r, humusTex.r, f) * v * (0.93 + 0.12 * ambient);
  soil.g = mix(litterTex.g, humusTex.g, f) * v * (0.98 + 0.08 * bank);
  soil.b = mix(litterTex.b, humusTex.b, f) * v * (1.06 - 0.09 * ambient);
  soil = mix(soil, vec3(base * 0.97, base, base * 0.69), 0.0);
  soil = mix(soil, vec3(0.114, 0.171, 0.143), fog);
  // 参考地面是显示域直出；本项目 PBR 受光后偏亮，这里压一档让草根之间保持深色腐殖土。
  // 细线草叶在画面里占像素很少，地面跟着尾迹轻压一档才能读出被扫过的路径。
  diffuseColor.rgb = wmToLinear(soil) * uSoilTint * 0.58 * (1.0 - wmSoilWake(gp) * 0.16);
`;

const DEFAULT_SOIL = new THREE.Color('#5a4a38');

/**
 * 林间空地（物理主体 + 场层草浪）：地面是交接的另一极，草是风的第一读数。
 */
export async function createMeadowSubject(
  options: { palette?: Partial<MeadowPalette>; seed?: number; detail?: number; surfaces?: SurfacesAtlas } = {},
): Promise<MeadowSubject> {
  const palette: MeadowPalette = { ...DEFAULT_MEADOW_PALETTE, ...options.palette };
  const detail = options.detail ?? 1;
  const surfaces = options.surfaces ?? (await loadSurfacesAtlas());
  const windMap = getBreezeTexture();
  const object = new THREE.Group();
  object.name = 'wind-maple-meadow';
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const shared = { wind: { value: 0 }, phase: { value: 0 }, windMap: { value: windMap } };
  // 无尾迹时的中性纹理：rg = 128/255，解码后位移为 0
  const neutralWake = new THREE.DataTexture(new Uint8Array([128, 128]), 1, 1, THREE.RGFormat);
  neutralWake.unpackAlignment = 1;
  neutralWake.needsUpdate = true;
  const wakeUniforms = {
    uWakeMap: { value: neutralWake as THREE.Texture },
    uWakeOrigin: { value: new THREE.Vector2(0, 0) },
    uWakeSpan: { value: 1 },
  };

  // ---- 地面 ----
  const soilUniforms = {
    uPhase: shared.phase,
    uSoilColor: { value: new THREE.Color(palette.soil) },
    uLitterColor: { value: new THREE.Color(palette.litter) },
    uMossColor: { value: new THREE.Color(palette.moss) },
    uSoilTint: { value: new THREE.Vector3(1, 1, 1) },
    uHumusMap: { value: surfaces.humusMap },
    uLitterMap: { value: surfaces.litterMap },
    ...wakeUniforms,
  };
  function updateSoilTint(): void {
    const c = new THREE.Color(palette.soil);
    soilUniforms.uSoilTint.value.set(
      Math.min(1.6, c.r / Math.max(0.001, DEFAULT_SOIL.r)),
      Math.min(1.6, c.g / Math.max(0.001, DEFAULT_SOIL.g)),
      Math.min(1.6, c.b / Math.max(0.001, DEFAULT_SOIL.b)),
    );
  }
  updateSoilTint();
  const soilMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.98,
    metalness: 0,
    envMapIntensity: 0.08,
  });
  soilMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uPhase = shared.phase;
    shader.uniforms.uWindMap = shared.windMap;
    shader.uniforms.uSoilColor = soilUniforms.uSoilColor;
    shader.uniforms.uLitterColor = soilUniforms.uLitterColor;
    shader.uniforms.uMossColor = soilUniforms.uMossColor;
    shader.uniforms.uSoilTint = soilUniforms.uSoilTint;
    shader.uniforms.uHumusMap = soilUniforms.uHumusMap;
    shader.uniforms.uLitterMap = soilUniforms.uLitterMap;
    shader.uniforms.uWakeMap = wakeUniforms.uWakeMap;
    shader.uniforms.uWakeOrigin = wakeUniforms.uWakeOrigin;
    shader.uniforms.uWakeSpan = wakeUniforms.uWakeSpan;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGroundUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGroundUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SOIL_HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${SOIL_PATTERN}`);
  };
  soilMaterial.customProgramCacheKey = () => 'wind-maple-soil-v5';
  materials.push(soilMaterial);

  const groundGeometry = buildTerrainGeometry(30);
  const ground = new THREE.Mesh(groundGeometry, soilMaterial);
  ground.name = 'autumn-forest-floor';
  ground.receiveShadow = true;
  object.add(ground);
  geometries.push(groundGeometry);

  // ---- 石块 ----
  const stones = buildStoneSpecs();
  const contact = buildContactGrid(stones);
  const stoneGeometry = buildStoneGeometry(stones);
  const stoneMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0,
    envMapIntensity: 0.1,
    flatShading: true,
  });
  const stoneMesh = new THREE.Mesh(stoneGeometry, stoneMaterial);
  stoneMesh.name = 'mossy-stones';
  stoneMesh.castShadow = true;
  stoneMesh.receiveShadow = true;
  object.add(stoneMesh);
  geometries.push(stoneGeometry);
  materials.push(stoneMaterial);

  // ---- 草叶 ----
  const grassUniforms = {
    uWind: shared.wind,
    uPhase: shared.phase,
    uWindMap: shared.windMap,
    uSunColor: { value: displayColor(palette.sun) },
    uHazeColor: { value: displayColor(palette.fog) },
    uGrassTint: { value: new THREE.Vector3(...(palette.grassTint ?? [1, 1, 1])) },
    uSunBoost: { value: 0.68 },
    ...wakeUniforms,
  };
  const grassMaterial = new THREE.ShaderMaterial({
    uniforms: grassUniforms,
    vertexShader: BLADE_VERTEX,
    fragmentShader: BLADE_FRAGMENT,
    side: THREE.DoubleSide,
    fog: false,
  });
  const blades = buildBlades(detail, contact);
  const grassGeometry = buildBladeGeometry(blades);
  const grass = new THREE.Mesh(grassGeometry, grassMaterial);
  grass.name = 'wind-maple-grass';
  grass.frustumCulled = false;
  grass.renderOrder = 1;
  object.add(grass);
  geometries.push(grassGeometry);
  materials.push(grassMaterial);

  // ---- 地上落叶 ----
  const litterItems = buildLitter(detail, contact);
  const litterGeometry = buildLitterGeometry(litterItems);
  const litterUniforms = {
    uWindMap: shared.windMap,
    uHazeColor: { value: displayColor(palette.fog) },
  };
  const litterMaterial = new THREE.ShaderMaterial({
    uniforms: litterUniforms,
    vertexShader: LITTER_VERTEX,
    fragmentShader: LITTER_FRAGMENT,
    side: THREE.DoubleSide,
    fog: false,
  });
  const litter = new THREE.Mesh(litterGeometry, litterMaterial);
  litter.name = 'fallen-leaf-carpet';
  litter.frustumCulled = false;
  litter.renderOrder = 2;
  object.add(litter);
  geometries.push(litterGeometry);
  materials.push(litterMaterial);

  return {
    object,
    update(state: MeadowState): void {
      shared.wind.value = state.reducedMotion ? state.wind * 0.52 : state.wind;
      shared.phase.value = state.phase;
      grassUniforms.uSunBoost.value = 0.42 + 0.42 * Math.max(0, state.sunDirection.y);
      const wake = state.wake;
      wakeUniforms.uWakeMap.value = wake?.texture ?? neutralWake;
      if (wake) {
        wakeUniforms.uWakeOrigin.value.set(wake.origin[0], wake.origin[1]);
        wakeUniforms.uWakeSpan.value = wake.span;
      }
    },
    applyPalette(next: Partial<MeadowPalette>): void {
      Object.assign(palette, next);
      soilUniforms.uSoilColor.value.set(palette.soil);
      soilUniforms.uLitterColor.value.set(palette.litter);
      soilUniforms.uMossColor.value.set(palette.moss);
      updateSoilTint();
      displayColor(palette.sun, grassUniforms.uSunColor.value);
      displayColor(palette.fog, grassUniforms.uHazeColor.value);
      displayColor(palette.fog, litterUniforms.uHazeColor.value);
      if (next.grassTint) grassUniforms.uGrassTint.value.set(...next.grassTint);
    },
    dispose(): void {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      neutralWake.dispose();
      object.clear();
    },
  };
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU } from '../../../utils/math';
import { createSeededRandom, randRange } from '../../../utils/random';
import {
  buildTubeGeometry,
  buildVeinGLSL,
  createVeinSegments,
  createWingGeometry,
  mainVeinCurve,
  wingPoint,
  wingVeins,
  type WingKind,
  type WingSide,
} from './geometry';

export {
  buildTubeGeometry,
  buildVeinGLSL,
  buildVeinStarSegments,
  buildVeinStarSlots,
  createWingGeometry,
  mainVeinCurve,
  wingPoint,
  wingVeins,
  type VeinPath,
  type VeinPoint,
  type VeinStarSlot,
  type WingKind,
  type WingSide,
} from './geometry';

/**
 * 霜蝶 Subject（物理主体，v2.0 生物结构重建）：真实蛱蝶四翅、Comstock-Needham 脉序、
 * 贴脉霜晶、一条旧暖线，以及完整解剖的蝶身（头/胸/腹/复眼/弯曲棒状触角/六足/翅基关节/口器）。
 *
 * 它是「翅纹变成路，路再把翅纹还回来」的源头与终点：
 * - 翅膜是半透薄蜡，有真实杯曲、鳞粉微观与脉处厚度，不是对称贴纸；
 * - 霜晶贴在真实脉上，暖沿脉心向外推进时霜从脉心解体；
 * - 旧暖线是右前翅的一条主干，首尾都在，证明这一夜不是第一次；
 * - `sampleVeinWorld()` 把当前翅脉采样成世界坐标，供星图场粒子把「翅纹」读成槽位。
 *
 * 主体只接收状态，不认识时间轴；所有运动都由场景按归一化进度解析求值。
 */
export interface FrostButterflyPalette {
  membrane: string;
  frost: string;
  vein: string;
  oldWarm: string;
  body: string;
}

export const DEFAULT_FROST_BUTTERFLY_PALETTE: FrostButterflyPalette = {
  membrane: '#cfe4ee',
  frost: '#eaf7ff',
  vein: '#8fa8b4',
  oldWarm: '#ffd9a0',
  body: '#435663',
};

export interface FrostButterflyState {
  /** 归一化进度，只用于整数倍频的触角微摆，保证首尾相等 */
  progress: number;
  position: [number, number, number];
  /** 弧度：绕 Y 轴朝向 */
  yaw: number;
  /** 弧度：俯仰 */
  pitch: number;
  /** 弧度：滚转 */
  roll: number;
  /** 0 合翅 / 1 展翅 */
  wingOpen: number;
  /** 振翅相位增量（弧度） */
  flap: number;
  /** 霜覆盖 0..1 */
  frost: number;
  /** 暖沿脉推进的归一化距离 0..1 */
  warm: number;
  /** 旧暖线亮度 0..1 */
  oldLine: number;
  /** 画布绘制缓冲高度（像素），用于霜晶点尺寸 */
  viewportHeight: number;
}

export interface FrostButterflySubject {
  object: THREE.Group;
  update(state: FrostButterflyState): void;
  applyPalette(palette: Partial<FrostButterflyPalette>): void;
  /** 把当前翅脉采样成世界坐标，数量固定；星图据此把霜读成路。 */
  sampleVeinWorld(count: number, target?: Float32Array): Float32Array;
  dispose(): void;
}

const MEMBRANE_VERTEX = /* glsl */ `
  attribute float aU;
  attribute float aV;
  varying float vU;
  varying float vV;
  varying vec3 vNormalW;
  varying vec3 vViewW;

  void main() {
    vU = aU;
    vV = aV;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewW = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

/** 翅膜：真实脉序距离场 + 鳞粉瓦状微纹 + 薄蜡半透 + 暖融淡影 */
function membraneFragment(veinGLSL: string): string {
  return /* glsl */ `
  uniform vec3 uMembrane;
  uniform vec3 uFrostColor;
  uniform vec3 uVein;
  uniform float uFrost;
  uniform float uWarm;
  varying float vU;
  varying float vV;
  varying vec3 vNormalW;
  varying vec3 vViewW;

  float segDist(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / max(1e-6, dot(ba, ba)), 0.0, 1.0);
    return length(pa - ba * h);
  }
  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  void main() {
    // 真实脉序距离场（vV=角向 v, vU=径向 u），与霜晶 / 星图同源
    vec2 uv = vec2(vV, vU);
    float d = 1e3;
    ${veinGLSL}
    float vein = smoothstep(1.0, 0.18, d);
    float veinSoft = smoothstep(2.2, 0.4, d) * 0.25;
    // 前缘加厚（costa）：vV 接近 1 的前缘带略厚略亮
    float costa = smoothstep(0.84, 0.98, vV) * smoothstep(0.04, 0.25, vU);

    // 鳞粉瓦状微观：细密低对比，避免洗成白片
    float scaleRow = floor(vU * 150.0);
    float scaleCell = hash21(vec2(floor(vV * 96.0) + mod(scaleRow, 2.0) * 0.5, scaleRow));
    float scales = 0.9 + 0.14 * scaleCell;
    // 薄蜡纤维：低频丝纹，只在霜下显形
    float fiber = 0.5 + 0.5 * sin(vU * 44.0 + sin(vV * 11.0) * 1.5);
    float ice = smoothstep(0.55, 0.92, fiber * 0.55 + (vein + veinSoft) * 0.45) * uFrost;
    float ndv = abs(dot(normalize(vNormalW), normalize(vViewW)));
    float edge = pow(1.0 - ndv, 2.0);

    vec3 col = uMembrane * (0.40 + 0.22 * fiber) * scales;
    col = mix(col, uVein * 0.85, clamp(vein + veinSoft, 0.0, 1.0) * 0.42);
    col += uFrostColor * (ice * 0.42 + costa * 0.1);
    col += uFrostColor * edge * (0.12 + 0.2 * uFrost);

    // 暖融过的脉附近留下极淡的暖影，但不把翅面变成灯带
    float thaw = smoothstep(uWarm + 0.08, uWarm - 0.08, vU);
    col += vec3(0.09, 0.055, 0.025) * thaw * (1.0 - uFrost);

    float alpha = mix(0.1, 0.34, uFrost) + 0.06 * ice + 0.08 * edge
      + clamp(vein + veinSoft, 0.0, 1.0) * 0.12 + costa * 0.06;
    gl_FragColor = vec4(col, clamp(alpha, 0.04, 0.6));
  }
`;
}

const FROST_VERTEX = /* glsl */ `
  attribute float aFlow;
  attribute float aSeed;
  attribute float aSize;
  uniform float uFrost;
  uniform float uWarm;
  uniform float uPxScale;
  varying float vAlpha;
  varying float vTint;

  void main() {
    // 暖从脉心向外推进：aFlow < uWarm 的霜晶已经化掉
    float melted = smoothstep(uWarm - 0.09, uWarm + 0.09, aFlow);
    float visible = (1.0 - melted) * uFrost;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.6, -mv.z);
    float size = aSize * uPxScale / dist * (0.55 + 0.45 * visible);
    gl_PointSize = clamp(size, 0.0, 18.0);
    gl_Position = projectionMatrix * mv;
    vAlpha = visible * (0.32 + 0.68 * aSeed);
    vTint = aSeed;
  }
`;

const FROST_FRAGMENT = /* glsl */ `
  uniform vec3 uFrostColor;
  varying float vAlpha;
  varying float vTint;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    if (d > 1.0) discard;
    float core = pow(1.0 - d, 2.2);
    // 细微六角霜花棱：让近景霜晶不止是圆点
    float ang = atan(p.y, p.x);
    float facet = 0.86 + 0.14 * cos(ang * 6.0);
    vec3 col = uFrostColor * (0.72 + 0.28 * vTint);
    gl_FragColor = vec4(col, core * facet * vAlpha * 0.72);
  }
`;

/** 蝶身部位标签（aPart）：0 胸 / 1 头 / 2 腹 / 3 复眼 / 4 触角 / 5 足 / 6 翅基关节、口器 */
const BODY_VERT = /* glsl */ `
  attribute float aPart;
  varying vec3 vN;
  varying vec3 vV;
  varying float vPart;
  varying float vY;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - w.xyz);
    vPart = aPart;
    vY = position.y;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

/** 蝶身冷调着色：暗夜下胸腹可读、腹分节、复眼收敛柔光，不依赖场景灯 */
const BODY_FRAG = /* glsl */ `
  uniform vec3 uBody;
  uniform vec3 uFrost;
  uniform vec3 uWarm;
  uniform float uWarmFlow;
  varying vec3 vN;
  varying vec3 vV;
  varying float vPart;
  varying float vY;
  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(vV);
    float ndv = abs(dot(N, V));
    float rim = pow(1.0 - ndv, 2.2);
    float part = floor(vPart + 0.5);
    // 固定冷月顶光 + 灯侧微暖，保证夜色里蝶身有体积而不发白
    vec3 L = normalize(vec3(-0.35, 0.72, 0.6));
    float diff = 0.35 + 0.65 * max(dot(N, L), 0.0);
    float shade = 0.85;
    float gloss = 0.0;
    if (part < 0.5) {        // 胸：绒毛感
      shade = 0.82 + 0.18 * diff;
    } else if (part < 1.5) { // 头
      shade = 0.78 + 0.22 * diff;
    } else if (part < 2.5) { // 腹：分节明暗
      shade = 0.86 + 0.14 * sin(vY * 90.0) * 0.25 + 0.1 * diff;
    } else if (part < 3.5) { // 复眼：深冷玻璃光泽，高光收敛为柔反光
      shade = 0.6 + 0.4 * diff;
      gloss = pow(max(dot(reflect(-V, N), L), 0.0), 34.0);
    } else if (part < 4.5) { // 触角：略压暗，避免在冷边光下读成两根白线
      shade = 0.72;
    } else if (part < 5.5) { // 足
      shade = 0.72;
    } else {                 // 翅基关节 / 口器
      shade = 0.85;
    }
    vec3 base = part > 2.5 && part < 3.5 ? mix(uBody * 0.55, uFrost, 0.16) : uBody;
    vec3 col = base * shade * (0.62 + 0.38 * diff) + uFrost * rim * 0.32;
    col += uFrost * gloss * 0.18;
    // 靠近灯时蝶身迎灯侧透出极淡暖，和旧暖线同源
    col += uWarm * uWarmFlow * rim * 0.16;
    gl_FragColor = vec4(col, 1.0);
  }
`;

function tagPart(geo: THREE.BufferGeometry, part: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  }
  const n = g.attributes.position.count;
  const a = new Float32Array(n);
  a.fill(part);
  g.setAttribute('aPart', new THREE.BufferAttribute(a, 1));
  return g;
}

/** 蝶身解剖：中胸 + 头 + 10 节渐细腹 + 两侧复眼 + 弯曲棒状触角 + 三对足 + 翅基关节 + 口器 */
function buildBodyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (geo: THREE.BufferGeometry, part: number) => parts.push(tagPart(geo, part));

  // 中胸：粗壮、略带绒毛（aPart=0）
  const thorax = new THREE.SphereGeometry(0.042, 16, 12);
  thorax.scale(0.96, 1.24, 0.92);
  add(thorax, 0);

  // 头（aPart=1）与两侧大复眼（aPart=3）
  const head = new THREE.SphereGeometry(0.029, 14, 10);
  head.translate(0, 0.068, 0.006);
  add(head, 1);
  for (const side of [1, -1] as WingSide[]) {
    const eye = new THREE.SphereGeometry(0.013, 12, 9);
    eye.scale(0.92, 1.06, 0.95);
    eye.translate(0.021 * side, 0.070, 0.013);
    add(eye, 3);
  }

  // 腹部：10 节渐细，末端收尖（aPart=2）
  add(
    buildTubeGeometry(
      [
        new THREE.Vector3(0, -0.02, 0),
        new THREE.Vector3(0, -0.075, 0),
        new THREE.Vector3(0, -0.135, 0),
        new THREE.Vector3(0, -0.19, 0),
      ],
      (s) => 0.03 * (1 - 0.62 * s) * (1 + 0.09 * Math.sin(s * Math.PI * 2 * 9)),
      26,
      10,
    ),
    2,
  );

  for (const side of [1, -1] as WingSide[]) {
    // 翅基关节（tegula）：覆在前/后翅根与中胸之间，让四翅「长在胸上」而非贴片
    const tegula = new THREE.SphereGeometry(0.015, 10, 8);
    tegula.scale(1.1, 1.5, 0.7);
    tegula.translate(0.036 * side, 0.026, 0.004);
    add(tegula, 6);

    // 弯曲棒状触角：自头部外弧上扬，末端明显膨大（aPart=4）
    add(
      buildTubeGeometry(
        [
          new THREE.Vector3(0.012 * side, 0.08, 0.008),
          new THREE.Vector3(0.032 * side, 0.125, 0.016),
          new THREE.Vector3(0.056 * side, 0.168, 0.022),
          new THREE.Vector3(0.074 * side, 0.202, 0.026),
          new THREE.Vector3(0.082 * side, 0.218, 0.028),
        ],
        (s) => {
          const shaft = 0.0023 * (1 - 0.24 * s);
          const club = 0.0064 * smoothstep(0.66, 0.94, s) * (1 - 0.3 * smoothstep(0.95, 1, s));
          return shaft + club;
        },
        22,
        7,
      ),
      4,
    );

    // 三对分节足：抓住枯枝（aPart=5）
    for (let i = 0; i < 3; i += 1) {
      const y0 = -0.015 + i * 0.012;
      const z0 = 0.014 - i * 0.012;
      add(
        buildTubeGeometry(
          [
            new THREE.Vector3(0.016 * side, y0, z0),
            new THREE.Vector3(0.042 * side, y0 - 0.046, z0 + 0.016),
            new THREE.Vector3(0.060 * side, y0 - 0.092, z0 + 0.030 - i * 0.016),
          ],
          (s) => 0.0038 * (1 - 0.42 * s),
          10,
          5,
        ),
        5,
      );
    }
  }
  // 虹吸口器（喙，aPart=6）
  add(
    buildTubeGeometry(
      [
        new THREE.Vector3(0, 0.048, 0.018),
        new THREE.Vector3(0, 0.022, 0.030),
        new THREE.Vector3(0.006, 0.008, 0.034),
      ],
      () => 0.0019,
      10,
      5,
    ),
    6,
  );
  return mergeGeometries(parts, false)!;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

interface WingRuntime {
  group: THREE.Group;
  side: WingSide;
  kind: WingKind;
  membraneMaterial: THREE.ShaderMaterial;
  frostMaterial: THREE.ShaderMaterial;
  veinMaterial: THREE.LineBasicMaterial;
}

interface VeinSample {
  side: WingSide;
  kind: WingKind;
  u: number;
  v: number;
}

function buildVeinSamples(): VeinSample[] {
  const samples: VeinSample[] = [];
  const sides: WingSide[] = [1, -1];
  const kinds: WingKind[] = ['fore', 'hind'];
  for (const side of sides) {
    for (const kind of kinds) {
      const paths = wingVeins(kind);
      for (let pathIndex = 0; pathIndex < paths.length; pathIndex += 1) {
        const path = paths[pathIndex];
        const steps = path.main ? 18 : 9;
        for (let i = 1; i <= steps; i += 1) {
          const point = path.points[Math.min(path.points.length - 1, Math.round((i / steps) * (path.points.length - 1)))];
          samples.push({ side, kind, u: point.u, v: point.v });
        }
      }
    }
  }
  return samples;
}

export function createFrostButterflySubject(
  options: { palette?: Partial<FrostButterflyPalette>; seed?: number } = {},
): FrostButterflySubject {
  const palette: FrostButterflyPalette = { ...DEFAULT_FROST_BUTTERFLY_PALETTE, ...options.palette };
  const random = createSeededRandom(options.seed ?? 20261221);
  const object = new THREE.Group();
  object.name = 'frost-butterfly';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const wings: WingRuntime[] = [];
  const wingByKey = new Map<string, THREE.Group>();

  // 蝶身：合并解剖部件，一次绘制，冷调着色器在暗夜下可读
  const bodyGeo = buildBodyGeometry();
  const bodyMat = new THREE.ShaderMaterial({
    uniforms: {
      uBody: { value: new THREE.Color(palette.body) },
      uFrost: { value: new THREE.Color(palette.frost) },
      uWarm: { value: new THREE.Color(palette.oldWarm) },
      uWarmFlow: { value: 0 },
    },
    vertexShader: BODY_VERT,
    fragmentShader: BODY_FRAG,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.renderOrder = 3;
  object.add(body);
  geometries.push(bodyGeo);
  materials.push(bodyMat);

  const sides: WingSide[] = [1, -1];
  const kinds: WingKind[] = ['fore', 'hind'];
  for (const side of sides) {
    for (const kind of kinds) {
      const group = new THREE.Group();
      group.name = `${kind}-wing-${side > 0 ? 'right' : 'left'}`;
      group.position.set(side * 0.028, kind === 'fore' ? 0.018 : -0.022, 0);
      wingByKey.set(`${side}:${kind}`, group);

      const membraneMaterial = new THREE.ShaderMaterial({
        uniforms: {
          uMembrane: { value: new THREE.Color(palette.membrane) },
          uFrostColor: { value: new THREE.Color(palette.frost) },
          uVein: { value: new THREE.Color(palette.vein) },
          uFrost: { value: 1 },
          uWarm: { value: 0 },
        },
        vertexShader: MEMBRANE_VERTEX,
        fragmentShader: membraneFragment(buildVeinGLSL(kind)),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
      });
      const membraneGeometry = createWingGeometry(side, kind);
      const membrane = new THREE.Mesh(membraneGeometry, membraneMaterial);
      membrane.renderOrder = 2;
      group.add(membrane);
      geometries.push(membraneGeometry);
      materials.push(membraneMaterial);

      const veinGeometry = new THREE.BufferGeometry();
      veinGeometry.setAttribute('position', new THREE.BufferAttribute(createVeinSegments(side, kind), 3));
      const veinMaterial = new THREE.LineBasicMaterial({
        color: palette.vein,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      });
      const veins = new THREE.LineSegments(veinGeometry, veinMaterial);
      veins.renderOrder = 3;
      group.add(veins);
      geometries.push(veinGeometry);
      materials.push(veinMaterial);

      // 霜晶贴真实脉生长：每条脉按路径进度采样，aFlow 取该点离翅根的 u（暖沿脉推进）
      const frostPositions: number[] = [];
      const flows: number[] = [];
      const seeds: number[] = [];
      const sizes: number[] = [];
      const point = new THREE.Vector3();
      const paths = wingVeins(kind);
      for (const path of paths) {
        const count = path.main ? 46 : 20;
        for (let i = 0; i < count; i += 1) {
          const s = 0.04 + 0.92 * random();
          const segPos = s * (path.points.length - 1);
          const seg = Math.min(path.points.length - 2, Math.floor(segPos));
          const lt = segPos - seg;
          const a = path.points[seg];
          const b = path.points[seg + 1];
          const u = a.u + (b.u - a.u) * lt;
          const v = a.v + (b.v - a.v) * lt + randRange(random, -0.010, 0.010);
          wingPoint(side, kind, u, v, point);
          frostPositions.push(point.x, point.y, point.z);
          flows.push(u);
          seeds.push(random());
          sizes.push(randRange(random, 12, 26));
        }
      }
      const frostGeometry = new THREE.BufferGeometry();
      frostGeometry.setAttribute('position', new THREE.Float32BufferAttribute(frostPositions, 3));
      frostGeometry.setAttribute('aFlow', new THREE.Float32BufferAttribute(flows, 1));
      frostGeometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
      frostGeometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
      frostGeometry.computeBoundingSphere();
      const frostMaterial = new THREE.ShaderMaterial({
        uniforms: {
          uFrostColor: { value: new THREE.Color(palette.frost) },
          uFrost: { value: 1 },
          uWarm: { value: 0 },
          uPxScale: { value: 1 },
        },
        vertexShader: FROST_VERTEX,
        fragmentShader: FROST_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const frostPoints = new THREE.Points(frostGeometry, frostMaterial);
      frostPoints.renderOrder = 4;
      frostPoints.frustumCulled = false;
      group.add(frostPoints);
      geometries.push(frostGeometry);
      materials.push(frostMaterial);

      object.add(group);
      wings.push({ group, side, kind, membraneMaterial, frostMaterial, veinMaterial });
    }
  }

  // 旧暖线：右前翅主干，首尾都在；回收时星沿这条脉回亮
  const oldLineMaterial = new THREE.MeshBasicMaterial({
    color: palette.oldWarm,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const oldLineGeometry = new THREE.TubeGeometry(mainVeinCurve(1, 'fore'), 48, 0.0034, 6, false);
  const oldLine = new THREE.Mesh(oldLineGeometry, oldLineMaterial);
  oldLine.renderOrder = 5;
  wingByKey.get('1:fore')?.add(oldLine);
  geometries.push(oldLineGeometry);
  materials.push(oldLineMaterial);

  const samples = buildVeinSamples();
  const localPoint = new THREE.Vector3();
  let lastViewportHeight = 1080;

  const subject: FrostButterflySubject = {
    object,

    update(state: FrostButterflyState): void {
      object.position.set(...state.position);
      object.rotation.set(state.pitch, state.yaw, state.roll, 'YXZ');

      bodyMat.uniforms.uWarmFlow.value = Math.min(1, state.warm + state.oldLine * 0.35);

      // 静栖（wingOpen≈0.08）两翼折到约 89° 彼此贴合，真正合翅栖枝；展开（wingOpen=1）仍为 0.18 rad
      const openT = Math.max(0, Math.min(1, (state.wingOpen - 0.08) / 0.92));
      const fold = 1.555 - 1.375 * openT;
      for (const wing of wings) {
        const phase = wing.kind === 'fore' ? 1 : 0.76;
        wing.group.rotation.y = wing.side * (fold + state.flap * phase);
        wing.group.rotation.z = wing.side * (0.02 + 0.035 * state.wingOpen);
        wing.membraneMaterial.uniforms.uFrost.value = state.frost;
        wing.membraneMaterial.uniforms.uWarm.value = state.warm;
        wing.frostMaterial.uniforms.uFrost.value = state.frost;
        wing.frostMaterial.uniforms.uWarm.value = state.warm;
        wing.veinMaterial.opacity = 0.16 + 0.2 * state.frost;
      }

      oldLineMaterial.opacity = 0.08 + 0.92 * state.oldLine;
      lastViewportHeight = state.viewportHeight || 1080;
      const pxScale = Math.max(0.6, Math.min(2, lastViewportHeight / 900));
      for (const wing of wings) wing.frostMaterial.uniforms.uPxScale.value = pxScale;
      object.updateMatrixWorld(true);
    },

    applyPalette(next: Partial<FrostButterflyPalette>): void {
      Object.assign(palette, next);
      bodyMat.uniforms.uBody.value.set(palette.body);
      bodyMat.uniforms.uFrost.value.set(palette.frost);
      bodyMat.uniforms.uWarm.value.set(palette.oldWarm);
      oldLineMaterial.color.set(palette.oldWarm);
      for (const wing of wings) {
        wing.membraneMaterial.uniforms.uMembrane.value.set(palette.membrane);
        wing.membraneMaterial.uniforms.uFrostColor.value.set(palette.frost);
        wing.membraneMaterial.uniforms.uVein.value.set(palette.vein);
        wing.frostMaterial.uniforms.uFrostColor.value.set(palette.frost);
        wing.veinMaterial.color.set(palette.vein);
      }
    },

    sampleVeinWorld(count: number, target?: Float32Array): Float32Array {
      const result = target && target.length >= count * 3 ? target : new Float32Array(count * 3);
      object.updateMatrixWorld(true);
      for (let i = 0; i < count; i += 1) {
        const sample = samples[(i * 7) % samples.length];
        wingPoint(sample.side, sample.kind, sample.u, sample.v, localPoint);
        const group = wingByKey.get(`${sample.side}:${sample.kind}`);
        if (group) group.localToWorld(localPoint);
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

  return subject;
}

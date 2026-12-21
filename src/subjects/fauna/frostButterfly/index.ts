import * as THREE from 'three';
import { TAU } from '../../../utils/math';
import { createSeededRandom, randRange } from '../../../utils/random';
import {
  createVeinSegments,
  createWingGeometry,
  mainVeinCurve,
  wingPoint,
  wingVeins,
  type WingKind,
  type WingSide,
} from './geometry';

export {
  createWingGeometry,
  mainVeinCurve,
  wingPoint,
  wingVeins,
  type VeinPath,
  type VeinPoint,
  type WingKind,
  type WingSide,
} from './geometry';

/**
 * 霜蝶 Subject（物理主体）：四翅、六足、触角、分叉翅脉、贴脉霜晶与一条旧暖线。
 *
 * 它是「翅纹变成路，路再把翅纹还回来」的源头与终点：
 * - 翅膜是半透薄蜡，有真实杯曲与脉处厚度，不是对称贴纸；
 * - 霜晶贴在脉上，暖沿脉心向外推进时霜从脉心解体；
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
  body: '#24313a',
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

const MEMBRANE_FRAGMENT = /* glsl */ `
  uniform vec3 uMembrane;
  uniform vec3 uFrostColor;
  uniform float uFrost;
  uniform float uWarm;
  varying float vU;
  varying float vV;
  varying vec3 vNormalW;
  varying vec3 vViewW;

  void main() {
    // 薄蜡质感：低频纤维 + 极弱的脉间厚度差，不用高频噪声把翅面洗成白片
    float fiber = 0.5 + 0.5 * sin(vU * 41.0 + sin(vV * 9.0) * 1.7);
    float veins = 0.5 + 0.5 * sin(vV * 34.0 + vU * 7.0);
    float ice = smoothstep(0.62, 0.94, fiber * 0.65 + veins * 0.35) * uFrost;
    float ndv = abs(dot(normalize(vNormalW), normalize(vViewW)));
    float edge = pow(1.0 - ndv, 2.0);

    vec3 col = uMembrane * (0.42 + 0.24 * fiber + 0.12 * veins);
    col += uFrostColor * ice * 0.5;
    col += uFrostColor * edge * (0.12 + 0.2 * uFrost);

    // 暖融过的脉附近留下极淡的暖影，但不把翅面变成灯带
    float thaw = smoothstep(uWarm + 0.08, uWarm - 0.08, vU);
    col += vec3(0.09, 0.055, 0.025) * thaw * (1.0 - uFrost);

    float alpha = mix(0.1, 0.34, uFrost) + 0.06 * ice + 0.08 * edge;
    gl_FragColor = vec4(col, clamp(alpha, 0.04, 0.56));
  }
`;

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
    vec3 col = uFrostColor * (0.72 + 0.28 * vTint);
    gl_FragColor = vec4(col, core * vAlpha * 0.72);
  }
`;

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
        const steps = path.main ? 16 : 8;
        for (let i = 1; i <= steps; i += 1) {
          const point = path.points[Math.min(path.points.length - 1, Math.round((i / steps) * (path.points.length - 1)))];
          samples.push({ side, kind, u: point.u, v: point.v });
        }
      }
    }
  }
  return samples;
}

function createTube(points: THREE.Vector3[], radius: number, material: THREE.Material): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
  const geometry = new THREE.TubeGeometry(curve, 20, radius, 6, false);
  return new THREE.Mesh(geometry, material);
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

  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: palette.body,
    emissive: palette.body,
    emissiveIntensity: 0.18,
    roughness: 0.72,
    metalness: 0.05,
  });
  materials.push(bodyMaterial);

  const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.042, 18, 12), bodyMaterial);
  thorax.scale.set(1, 1.25, 0.9);
  const abdomen = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.09, 4, 10), bodyMaterial);
  abdomen.position.y = -0.082;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), bodyMaterial);
  head.position.y = 0.052;
  object.add(thorax, abdomen, head);
  geometries.push(thorax.geometry, abdomen.geometry, head.geometry);

  // 六足：抓枝的细弯管，不是两根装饰线
  for (const side of [1, -1] as WingSide[]) {
    for (let i = 0; i < 3; i += 1) {
      const y = 0.012 - i * 0.035;
      const spread = 0.05 + i * 0.012;
      const leg = createTube(
        [
          new THREE.Vector3(side * 0.018, y, 0),
          new THREE.Vector3(side * spread, y - 0.018, 0.018),
          new THREE.Vector3(side * (spread + 0.028), y - 0.052, 0.01),
        ],
        0.0022,
        bodyMaterial,
      );
      object.add(leg);
      geometries.push(leg.geometry);
    }
  }

  // 触角：两根细管末端微珠，微摆由整数倍频解析求值
  const antennae: THREE.Group[] = [];
  for (const side of [1, -1] as WingSide[]) {
    const antenna = new THREE.Group();
    const stalk = createTube(
      [
        new THREE.Vector3(side * 0.012, 0.07, 0),
        new THREE.Vector3(side * 0.028, 0.12, 0.012),
        new THREE.Vector3(side * 0.052, 0.155, 0.02),
      ],
      0.0019,
      bodyMaterial,
    );
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 8), bodyMaterial);
    tip.position.set(side * 0.052, 0.155, 0.02);
    antenna.add(stalk, tip);
    object.add(antenna);
    antennae.push(antenna);
    geometries.push(stalk.geometry, tip.geometry);
  }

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
          uFrost: { value: 1 },
          uWarm: { value: 0 },
        },
        vertexShader: MEMBRANE_VERTEX,
        fragmentShader: MEMBRANE_FRAGMENT,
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

      // 霜晶贴脉生长：每条脉采样若干颗，aFlow 是离翅根的归一化距离
      const frostPositions: number[] = [];
      const flows: number[] = [];
      const seeds: number[] = [];
      const sizes: number[] = [];
      const point = new THREE.Vector3();
      const paths = wingVeins(kind);
      for (const path of paths) {
        const count = path.main ? 44 : 18;
        for (let i = 0; i < count; i += 1) {
          const u = 0.06 + 0.9 * random();
          const seg = Math.min(path.points.length - 2, Math.floor(u * (path.points.length - 1)));
          const a = path.points[seg];
          const b = path.points[seg + 1];
          const t = u * (path.points.length - 1) - seg;
          const v = a.v + (b.v - a.v) * t + randRange(random, -0.012, 0.012);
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
  const oldLineGeometry = new THREE.TubeGeometry(mainVeinCurve(1, 'fore'), 48, 0.0032, 6, false);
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
      object.rotation.set(state.pitch, state.yaw, state.roll);

      const fold = 1.34 - 1.16 * Math.max(0, Math.min(1, state.wingOpen));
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

      oldLineMaterial.opacity = 0.32 + 0.68 * state.oldLine;
      const sway = Math.sin(state.progress * TAU * 2) * 0.035;
      antennae[0].rotation.z = sway;
      antennae[1].rotation.z = -sway;

      lastViewportHeight = state.viewportHeight || 1080;
      const pxScale = Math.max(0.6, Math.min(2, lastViewportHeight / 900));
      for (const wing of wings) wing.frostMaterial.uniforms.uPxScale.value = pxScale;
      object.updateMatrixWorld(true);
    },

    applyPalette(next: Partial<FrostButterflyPalette>): void {
      Object.assign(palette, next);
      bodyMaterial.color.set(palette.body);
      bodyMaterial.emissive.set(palette.body);
      oldLineMaterial.color.set(palette.oldWarm);
      for (const wing of wings) {
        wing.membraneMaterial.uniforms.uMembrane.value.set(palette.membrane);
        wing.membraneMaterial.uniforms.uFrostColor.value.set(palette.frost);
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

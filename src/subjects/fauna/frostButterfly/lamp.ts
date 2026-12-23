import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 将熄的小油灯与栖枝（物理主体配角）。
 *
 * v3.0「饲灯成星」：
 * - 灯杯放大为可信的小油灯尺度（托盘 + 灯杯 + 芯管），灯芯位置导出供火焰层、暖流终点与点光共用；
 * - 枯枝外多一层枝头霜壳管（随灯周清霜圈融化退缩）与 26 枚冰凌；
 * - 灯自身柔光球改为中心向四周衰减的 ndv 幂次，避免球轮廓 Fresnel「肥皂泡圈」。
 */

export interface NightLampPalette {
  wick: string;
  branch: string;
  holder: string;
  frost?: string;
}

export const DEFAULT_NIGHT_LAMP_PALETTE: NightLampPalette = {
  wick: '#ffb46b',
  branch: '#232a31',
  holder: '#3b3128',
  frost: '#cfe8f8',
};

export const LAMP_BASE_POS = new THREE.Vector3(0.58, 0.913, 0.075);
export const LAMP_WICK_POS = new THREE.Vector3(0.58, 1.03, 0.075);
export const LAMP_FLAME_POS = new THREE.Vector3(0.58, 1.032, 0.075);
export const LAMP_LIGHT_POS = new THREE.Vector3(0.58, 1.15, 0.075);

const BRANCH_POINTS = [
  new THREE.Vector3(-0.92, 0.82, -0.04),
  new THREE.Vector3(-0.42, 0.865, 0.01),
  new THREE.Vector3(0.08, 0.88, 0.02),
  new THREE.Vector3(0.54, 0.915, 0.07),
  new THREE.Vector3(0.96, 0.89, 0.1),
];
const BRANCH_LENGTH = 1.88;
/** 灯在枝曲线上的大致参数 u */
const LAMP_BRANCH_U = 0.72;

export interface NightLampSubject {
  object: THREE.Group;
  /** energy 灯温；frost 枝头霜量（0..1）；clearRadius 灯周围融霜裸圈半径（世界米） */
  update(energy: number, frost?: number, clearRadius?: number): void;
  applyPalette(next: Partial<NightLampPalette>): void;
  dispose(): void;
}

const HALO_VERTEX = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewW;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewW = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const HALO_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEnergy;
  varying vec3 vNormalW;
  varying vec3 vViewW;
  void main() {
    float ndv = abs(dot(normalize(vNormalW), normalize(vViewW)));
    float core = pow(ndv, 2.6);
    float a = core * uEnergy * 0.24;
    gl_FragColor = vec4(uColor * (0.8 + 0.2 * core), a);
  }
`;

const SHEATH_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  void main() {
    vUv = uv;
    // 沿法线做不规则毛边起伏，破掉完美圆筒的「塑料管」廓形
    float bump = hash21(vec2(floor(uv.x * 220.0), floor(uv.y * 28.0))) - 0.5;
    vec3 p = position + normalize(normal) * bump * 0.0028;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const SHEATH_FRAGMENT = /* glsl */ `
  uniform float uFrost;
  uniform float uClearU;
  uniform float uLampU;
  uniform float uWarm;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorld;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  void main() {
    // 两端渐隐，露出暗枯枝端头，不再出现「白色封帽」
    float ends = smoothstep(0.005, 0.085, vUv.x) * smoothstep(0.995, 0.915, vUv.x);
    float reach = uFrost * 0.74;
    // 左段从枝根往灯爬；右端在灯后方少量结霜
    float leftFront = (1.0 - smoothstep(reach - 0.06, reach + 0.06, vUv.x)) * step(vUv.x, uLampU - 0.015);
    float rightBack = smoothstep(0.90 - reach * 0.06, 0.97 - reach * 0.06, vUv.x) * 0.55;
    float body = max(leftFront, rightBack) * ends;

    // 灯周围被暖化开的裸圈（带噪声毛边）
    float distU = abs(vUv.x - uLampU);
    float clear = smoothstep(uClearU * 0.72, uClearU * 1.28 + 0.012, distU);

    // 斑驳挂霜：低频片 + 高频霜粒，留出暗枯枝透出的缝隙，而不是整管均一白
    float crust = noise(vec2(vUv.x * 48.0, vUv.y * 8.0)) * 0.52
      + noise(vec2(vUv.x * 145.0, vUv.y * 20.0)) * 0.32
      + noise(vec2(vUv.x * 340.0, vUv.y * 44.0)) * 0.16;
    float grain = hash(floor(vec2(vUv.x * 460.0, vUv.y * 64.0)));
    vec3 N = normalize(vNormalW + vec3(1e-6));
    // 霜主要挂在枝的上/迎风面，下侧露出暗枯枝，破掉「整根套管」的读感
    float upFace = smoothstep(-0.35, 0.55, N.y);
    float mask = body * clear * (0.28 + 0.72 * upFace) * (0.5 + 0.68 * crust) - 0.30 + (grain - 0.5) * 0.12;
    if (mask < 0.0 || uFrost < 0.05) discard;

    vec3 moonDir = normalize(vec3(-0.4, 0.85, 0.45));
    // 哑光冷蓝灰枝霜：压到远低于 Bloom 阈值，只比枯枝略亮，靠明暗与颗粒读「挂霜」而非「发光管」
    float diff = max(0.0, dot(N, moonDir)) * 0.18 + 0.08;
    vec3 toLamp = vec3(0.58, 1.05, 0.075) - vWorld;
    float lampDist = length(toLamp);
    float warmDiff = max(0.0, dot(N, normalize(toLamp + vec3(1e-6)))) * uWarm / (1.0 + lampDist * lampDist * 9.0);
    vec3 col = uColor * diff * (0.72 + 0.56 * crust) + vec3(1.0, 0.62, 0.3) * warmDiff * 0.42;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createNightLampSubject(
  options: { palette?: Partial<NightLampPalette> } = {},
): NightLampSubject {
  const palette: NightLampPalette = { ...DEFAULT_NIGHT_LAMP_PALETTE, ...options.palette };
  const object = new THREE.Group();
  object.name = 'night-lamp-and-perch';
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const branchMaterial = new THREE.MeshStandardMaterial({
    color: palette.branch,
    roughness: 0.9,
    metalness: 0.0,
  });
  const branchCurve = new THREE.CatmullRomCurve3(BRANCH_POINTS, false, 'catmullrom', 0.4);
  const branchGeometry = new THREE.TubeGeometry(branchCurve, 64, 0.024, 10, false);
  const branch = new THREE.Mesh(branchGeometry, branchMaterial);
  object.add(branch);
  geometries.push(branchGeometry);
  materials.push(branchMaterial);

  // 枝头霜壳：稍大一圈，alphaTest 噪声裁边，不依赖透明排序
  const sheathUniforms = {
    uFrost: { value: 0.72 },
    uClearU: { value: 0.04 / BRANCH_LENGTH },
    uLampU: { value: LAMP_BRANCH_U },
    uWarm: { value: 0 },
    uColor: { value: new THREE.Color(palette.frost ?? '#cfe8f8') },
  };
  const sheathMaterial = new THREE.ShaderMaterial({
    uniforms: sheathUniforms,
    vertexShader: SHEATH_VERTEX,
    fragmentShader: SHEATH_FRAGMENT,
    transparent: false,
    side: THREE.FrontSide,
  });
  const sheathGeometry = new THREE.TubeGeometry(branchCurve, 96, 0.0268, 10, false);
  const sheath = new THREE.Mesh(sheathGeometry, sheathMaterial);
  sheath.renderOrder = 0;
  object.add(sheath);
  geometries.push(sheathGeometry);
  materials.push(sheathMaterial);

  // 冰凌：26 枚倒挂小锥，合并一次绘制，顶点按 uIcicle 从锚点伸缩
  const icicleGeos: THREE.BufferGeometry[] = [];
  let icicleSeed = 17;
  const nextRand = () => {
    icicleSeed = (Math.imul(icicleSeed, 1664525) + 1013904223) >>> 0;
    return icicleSeed / 4294967296;
  };
  for (let i = 0; i < 26; i += 1) {
    const t = 0.06 + (i / 25) * 0.88 + (nextRand() - 0.5) * 0.04;
    if (Math.abs(t - LAMP_BRANCH_U) < 0.075) continue; // 灯周融霜裸圈不挂冰凌
    const p = branchCurve.getPointAt(Math.min(0.98, Math.max(0.02, t)));
    const len = 0.012 + nextRand() * 0.034;
    const rad = 0.0018 + nextRand() * 0.0016;
    const cone = new THREE.ConeGeometry(rad, len, 5, 1);
    cone.rotateX(Math.PI); // 尖端朝下
    const anchorY = p.y - 0.018;
    cone.translate(p.x, anchorY - len * 0.5, p.z);
    const count = cone.attributes.position.count;
    const anchors = new Float32Array(count);
    anchors.fill(anchorY);
    cone.setAttribute('aAnchorY', new THREE.BufferAttribute(anchors, 1));
    icicleGeos.push(cone.toNonIndexed());
  }
  // 统一为非索引且仅保留 position/normal/aAnchorY，避免 mergeGeometries 属性不一致
  const cleanIcicles = icicleGeos.map((g) => {
    const c = new THREE.BufferGeometry();
    c.setAttribute('position', g.attributes.position);
    c.setAttribute('normal', g.attributes.normal);
    c.setAttribute('aAnchorY', g.attributes.aAnchorY);
    return c;
  });
  const icicleGeometry = mergeGeometries(cleanIcicles, false) as THREE.BufferGeometry;
  icicleGeos.forEach((g) => g.dispose());
  cleanIcicles.forEach((g) => g.dispose());

  const icicleUniforms = {
    uIcicle: { value: 1 },
    uColor: { value: new THREE.Color(palette.frost ?? '#cfe8f8') },
  };
  const icicleMaterial = new THREE.ShaderMaterial({
    uniforms: icicleUniforms,
    vertexShader: /* glsl */ `
      attribute float aAnchorY;
      uniform float uIcicle;
      varying vec3 vN;
      varying float vY;
      void main() {
        vec3 p = position;
        p.y = aAnchorY + (position.y - aAnchorY) * uIcicle;
        vN = normalize(mat3(modelMatrix) * normal);
        vY = p.y - aAnchorY;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec3 vN;
      varying float vY;
      void main() {
        if (length(vY) < 0.001) discard;
        float d = max(0.0, dot(normalize(vN + vec3(1e-6)), normalize(vec3(-0.4, 0.8, 0.5)))) * 0.35 + 0.28;
        gl_FragColor = vec4(uColor * d * 0.38, 1.0);
      }
    `,
  });
  const icicles = new THREE.Mesh(icicleGeometry, icicleMaterial);
  object.add(icicles);
  geometries.push(icicleGeometry);
  materials.push(icicleMaterial);

  // 小油灯：托盘 + 灯杯 + 芯管，杯底落在枝面上
  const holderMaterial = new THREE.MeshStandardMaterial({
    color: palette.holder,
    roughness: 0.62,
    metalness: 0.38,
    side: THREE.DoubleSide,
  });
  const saucerGeometry = new THREE.CylinderGeometry(0.095, 0.075, 0.014, 24);
  const saucer = new THREE.Mesh(saucerGeometry, holderMaterial);
  saucer.position.set(0.58, 0.92, 0.075);
  object.add(saucer);
  geometries.push(saucerGeometry);

  const holderGeometry = new THREE.CylinderGeometry(0.062, 0.082, 0.105, 24, 1, true);
  const holder = new THREE.Mesh(holderGeometry, holderMaterial);
  holder.position.set(0.58, 0.965, 0.075);
  object.add(holder);
  geometries.push(holderGeometry);

  // 灯杯底座封口与芯管
  const baseGeo = new THREE.CylinderGeometry(0.082, 0.084, 0.01, 24);
  const baseMesh = new THREE.Mesh(baseGeo, holderMaterial);
  baseMesh.position.set(0.58, 0.913, 0.075);
  object.add(baseMesh);
  geometries.push(baseGeo);

  const nozzleGeo = new THREE.CylinderGeometry(0.016, 0.022, 0.02, 14);
  const nozzle = new THREE.Mesh(nozzleGeo, holderMaterial);
  nozzle.position.set(0.58, 1.021, 0.075);
  object.add(nozzle);
  geometries.push(nozzleGeo);
  materials.push(holderMaterial);

  // 灯芯暖核：即使低能量也保持一点暗红余烬可见
  const wickMaterial = new THREE.MeshBasicMaterial({
    color: palette.wick,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const wickGeometry = new THREE.SphereGeometry(0.015, 14, 10);
  const wick = new THREE.Mesh(wickGeometry, wickMaterial);
  wick.position.copy(LAMP_WICK_POS);
  object.add(wick);
  geometries.push(wickGeometry);
  materials.push(wickMaterial);

  const haloMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(palette.wick) },
      uEnergy: { value: 0 },
    },
    vertexShader: HALO_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const haloGeometry = new THREE.SphereGeometry(0.11, 18, 14);
  const halo = new THREE.Mesh(haloGeometry, haloMaterial);
  halo.position.copy(LAMP_WICK_POS);
  halo.renderOrder = 1;
  object.add(halo);
  geometries.push(haloGeometry);
  materials.push(haloMaterial);

  return {
    object,

    update(energy: number, frost = 0.72, clearRadius = 0.04): void {
      const e = Math.max(0, Math.min(1.4, energy));
      wickMaterial.opacity = Math.min(1, 0.35 * e + 0.5 * Math.min(1, e * 4));
      wick.scale.setScalar(0.65 + 0.4 * Math.min(1.4, e));
      haloMaterial.uniforms.uEnergy.value = e * 0.8;

      sheathUniforms.uFrost.value = Math.max(0, Math.min(1, frost));
      sheathUniforms.uClearU.value = clearRadius / BRANCH_LENGTH;
      sheathUniforms.uWarm.value = e;
      icicleUniforms.uIcicle.value = Math.max(0, Math.min(1, (frost - 0.15) / 0.6));
    },

    applyPalette(next: Partial<NightLampPalette>): void {
      Object.assign(palette, next);
      branchMaterial.color.set(palette.branch);
      holderMaterial.color.set(palette.holder);
      wickMaterial.color.set(palette.wick);
      haloMaterial.uniforms.uColor.value.set(palette.wick);
      if (next.frost) {
        sheathUniforms.uColor.value.set(next.frost);
        icicleUniforms.uColor.value.set(next.frost);
      }
    },

    dispose(): void {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      object.clear();
    },
  };
}

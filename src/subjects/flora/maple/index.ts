import * as THREE from 'three';
import { TAU } from '../../../utils/math';
import {
  buildMapleSkeleton,
  buildMapleWoodGeometry,
  canopyFlex,
  type MapleLeafAnchor,
  type MapleSkeleton,
} from './geometry';
import { AERIAL_GLSL, WIND_GLSL } from './shaders';
import { loadSurfacesAtlas, type SurfacesAtlas } from '../shared/surfaces';
import { getBreezeTexture } from '../shared/windField';
import { displayColor } from '../shared/display';

export {
  buildMapleSkeleton,
  buildMapleWoodGeometry,
  canopyFlex,
  type MapleLeafAnchor,
  type MapleLimb,
  type MapleShoot,
  type MapleSkeleton,
  type MapleSkeletonOptions,
  type MapleWoodGeometry,
} from './geometry';

/** 红枫配色：树皮三色、秋叶三色（调色用）、太阳与雾；暖色只属于叶面与透光叶背。 */
export interface MaplePalette {
  bark: string;
  plate: string;
  crack: string;
  leaves: [string, string, string];
  sun: string;
  fog: string;
  /** 可选叶色偏移（默认配色为空，保持参考调色原色） */
  leafTint?: string;
  leafTintAmount?: number;
}

export const DEFAULT_MAPLE_PALETTE: MaplePalette = {
  bark: '#4d4038',
  plate: '#6d5b4c',
  crack: '#2a211b',
  leaves: ['#b32b1f', '#d94f2a', '#e8913c'],
  sun: '#ffd2a0',
  fog: '#9fb6bd',
};

export interface MapleState {
  /** 闭环风相位：p·2π·3 */
  phase: number;
  /** 风力包络 0..1.6 */
  wind: number;
  /** 表面 → 太阳方向（世界空间，已归一化） */
  sunDirection: THREE.Vector3;
  reducedMotion: boolean;
}

export interface MapleSubject {
  object: THREE.Group;
  update(state: MapleState): void;
  applyPalette(palette: Partial<MaplePalette>): void;
  /** 树冠叶锚点（世界坐标副本），供落叶场把「离枝」接到这棵树上 */
  getLeafAnchors(): MapleLeafAnchor[];
  stats: { limbs: number; shoots: number; leaves: number; twigs: number };
  dispose(): void;
}

// ---------------------------------------------------------------------------
// 树皮着色（MeshStandardMaterial + onBeforeCompile）：复刻参考 wood.js 的
// 纵向沟槽、块面裂纹、节疤年轮、地衣与近地苔藓；调色只改色槽不改纹样。
// ---------------------------------------------------------------------------
const BARK_VERTEX_HEAD = /* glsl */ `
  uniform float uWind;
  uniform float uPhase;
  attribute float aArc;
  attribute float aT;
  attribute float aRadius;
  attribute float aBole;
  attribute float aYoung;
  attribute float aSeed;
  varying float vTheta;
  varying float vArc;
  varying float vT;
  varying float vRadius;
  varying float vBole;
  varying float vYoung;
  varying float vSeed;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  ${WIND_GLSL}
`;

const BARK_FRAGMENT_HEAD = /* glsl */ `
  uniform vec3 uBarkColor;
  uniform vec3 uPlateColor;
  uniform vec3 uCrackColor;
  uniform vec3 uBarkTint;
  uniform sampler2D uBarkMap;
  varying float vTheta;
  varying float vArc;
  varying float vT;
  varying float vRadius;
  varying float vBole;
  varying float vYoung;
  varying float vSeed;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  ${WIND_GLSL}
  float bSat(float x) { return clamp(x, 0.0, 1.0); }
`;

// 逐行移植参考 wood.js 的树皮着色：采样真实树皮图集（uBarkMap）+ 裂隙/块面/节疤/地衣/苔藓
const BARK_FRAGMENT = /* glsl */ `
  float theta = vTheta;
  float d = vArc;
  float r = max(vRadius, 0.0015);
  float t = vT;
  float seed = vSeed;
  float fine = bSat((0.037 - r) / 0.027);
  float major = bSat((r - 0.065) * 9.0);
  float root = (vWorldPos.y < 0.5 && vBole < 0.5) ? 1.0 : 0.0;
  float fork = vBole > 0.5 ? bSat(1.0 - abs(vWorldPos.y - 2.22) / 1.22) : 0.0;
  float delta = ((root > 0.5 ? 0.0067 : mix(0.0084, 0.00314, major)) * (1.0 - 0.15 * fine)) / (1.0 + 0.32 * fork);
  float repeats = max(1.0, floor(6.2831853 * r / 0.85 + 0.5));
  float twist = theta + 0.22 * d + 0.069 * sin(theta * 3.0 - d * 2.0 + seed) + 0.045 * sin(d * 4.0 + theta * 6.0);
  float warp = wmN2(vec2(13.0 * cos(theta) + d, 13.0 * sin(theta) + d * 3.0));
  float rib = sin(theta * 5.0 + 0.48 * sin(3.0 * theta + 2.0 * d) + d * 0.78 + seed);
  float ridge = pow(bSat(0.56 + 0.48 * rib), 3.0);
  float collar = exp(-pow(d - 1.34, 2.0) * 12.0);
  float buttress = vBole > 0.5
    ? (ridge - 0.28) * (0.38 * exp(-t * 9.0) + 0.107 + 0.137 * collar)
    : 0.029 * ridge;
  float dxw = theta - 3.61 + 0.89 * (d - 1.041);
  float scar = vBole > 0.5 ? sqrt(pow((d - 1.041) * 10.55, 2.0) + pow(sin(dxw * 0.5) * 6.14, 2.0)) : 8.0;
  float knot = exp(-scar * scar * 1.48);
  float lip = scar - 0.83 - 0.066 * warp - 0.047 * sin(24.0 * dxw + 19.0 * d);
  float ring = exp(-lip * lip * 19.0);
  float wound = bSat((-lip - 0.19) * 12.0);

  float y = vWorldPos.y;
  float ny = normalize(vWorldNormal).y;
  float u = (twist / 6.2831853) * repeats + seed + warp * 0.006 + 0.092 * knot * sin(dxw);
  float v = d * 0.78 + seed + 0.014 * sin(7.0 * theta) + 0.055 * knot;
  float tex = texture2D(uBarkMap, vec2(u, v)).r;
  float grain = wmN2(vec2(u * 142.0, v * 31.0)) + 0.62 * wmN2(vec2(u * 319.0, v * 69.0));
  float plate = wmN2(vec2(39.0 * u + 0.28 * grain, 9.0 * v + 0.22 * warp));
  float channel = wmN2(vec2(u * 29.0 + plate * 0.34, v * 3.9)) + grain * 0.073;
  float fissure = bSat(1.0 - abs(channel) * 5.8) * (0.67 + 0.33 * plate);
  float edge = bSat(1.0 - abs(channel - 0.205) * 7.0);
  float seam = pow(bSat(1.0 - abs(wmN2(vec2(u * 43.0, v * 7.0)) + 0.092 * grain) * 6.5), 2.0);
  float crack = bSat(pow(bSat(1.45 - tex * 3.22), 2.0) + 0.47 * seam + 0.97 * knot + 0.95 * fissure);
  float chips = wmN2(vec2(u * 156.0, v * 171.0));
  float sky = bSat(0.32 + 0.52 * ny);
  float ao = (1.0 - 0.67 * crack) * (0.59 + 0.41 * bSat((y - 0.02) * 6.0));
  float patchN = wmN2(vec2(vWorldPos.x * 6.0 + vWorldPos.z * 3.0, y * 5.0))
    + 0.48 * wmN2(vec2(vWorldPos.z * 21.0 - vWorldPos.x * 13.0, y * 19.0))
    + 0.35 * wmN2(vec2(vWorldPos.x * 58.0, y * 59.0 + vWorldPos.z * 31.0))
    + 0.2 * chips;
  float lichen = bSat((patchN + 0.29 * ny + 0.15 * warp - 0.765) * 4.0) * bSat(1.0 - crack);
  float rnd = wmHash(vec2(theta * 97.0 + d * 31.0, seed * 13.0));
  float moss = bSat((0.497 - y + patchN * 0.278 + ny * 0.29 + 0.094 * rnd + 0.165 * ridge) * 3.8);
  float val = (0.135 + 0.547 * tex + 0.034 * grain + 0.041 * chips + 0.051 * warp + 0.047 * rnd
    + 0.054 * ring + 0.086 * edge + 0.062 * plate) * ao;
  float light = 0.65 + 0.49 * sky;
  float fibre = abs(wmN2(vec2(u * 24.0 + 0.24 * plate, v * 3.8 + 0.11 * grain)));
  float split = pow(bSat(1.0 - fibre * 6.7), 2.0);
  float rim = bSat(1.0 - abs(fibre - 0.168) * 11.0);
  float fold = 1.0 - 0.85 * split + 0.33 * rim + 0.16 * plate;
  float cut = (0.253 + 0.034 * sin(scar * 56.0) + 0.053 * chips + 0.06 * grain) * 0.71;
  float barkValue = val * light * fold;
  float b0 = mix(mix(barkValue, 0.178 * light + 0.046 * tex, fine * 0.41), cut, wound);
  float g0 = (0.135 + 0.224 * rnd + 0.12 * patchN) * ao * light;
  float red = mix(b0 * (1.0 + wound * 0.24) + lichen * 0.138, g0 * 0.84, moss);
  float green = mix(b0 * 0.874 + lichen * 0.157, g0, moss);
  float blue = mix(b0 * (0.785 - 0.21 * wound) + lichen * 0.152, g0 * 0.44, moss);
  vec3 barkCol = vec3(red, green, blue);
  // 当年生小枝：参考 crown.js 的红褐嫩枝
  barkCol = mix(barkCol, vec3(0.30, 0.16, 0.075) * (0.55 + 0.55 * tex), vYoung * 0.5);
  // 参考树皮是显示域直出；本项目走 PBR 受光后整体偏亮偏暖，这里压一档并略去饱和
  float barkLuma = dot(barkCol, vec3(0.30, 0.59, 0.11));
  barkCol = mix(vec3(barkLuma), barkCol, 0.68) * 0.62;
  barkCol *= uBarkTint;
  diffuseColor.rgb = wmToLinear(barkCol);
`;

// ---------------------------------------------------------------------------
// 树冠叶片：每片叶一张五裂卡片，绕叶基在自身平面翻动；受光由曝光属性门控。
// ---------------------------------------------------------------------------
const LEAF_VERTEX = /* glsl */ `
  attribute vec3 aStem;
  attribute vec3 aDir;
  attribute vec3 aSpan;
  attribute vec3 aNormal;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  attribute float aExposure;
  uniform float uWind;
  uniform float uPhase;
  varying vec2 vLocal;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying vec3 vWorld;
  varying float vExposure;
  varying float vFlicker;
  ${WIND_GLSL}

  void main() {
    vec3 center = aStem + aDir * (aSize * 0.51);
    float reach = length(center.xz);
    float flex = wmCanopyFlex(reach, center.y);
    float gust, tip;
    vec2 angles;
    vec3 shift = wmCanopyShift(center, uPhase, flex, uWind, gust, tip, angles);
    float angle = wmLeafAngle(aStem, uPhase, tip, gust);
    float ca = cos(angle);
    float sa = sin(angle);
    vec3 dir2 = aDir * ca + aSpan * sa;
    vec3 span2 = aSpan * ca - aDir * sa;
    float s = (uv.x - 0.5) * 1.24;
    float d = uv.y * 1.18 - 0.06;
    vec3 world = center + shift + dir2 * ((d - 0.51) * aSize) + span2 * (s * aSize);
    vLocal = vec2(s, d);
    vNormal = normalize(aNormal);
    vColor = aColor;
    vExposure = aExposure;
    vFlicker = angle * 0.17 + 0.985;
    vWorld = world;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const LEAF_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uHazeColor;
  varying vec2 vLocal;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying vec3 vWorld;
  varying float vExposure;
  varying float vFlicker;
  ${WIND_GLSL}
  ${AERIAL_GLSL}

  void main() {
    if (wmMapleMask(vLocal) < 0.5) discard;
    float veins = wmMapleVeins(vLocal);
    vec3 n = normalize(vNormal);
    vec3 sun = normalize(uSunDir);
    // 参考 sunlight.js surface() 的叶片受光（显示域）：
    // gain = |N·L|·0.57+0.67 乘 (受光 0.84·vExposure+0.55)，再整体乘 1+(1,0.89,0.69)·gain；
    // 受光处另加 0.06 的琥珀透射（加在绿通道）。
    float facing = abs(dot(n, sun));
    float diffuse = facing * 0.57 + 0.67;
    float exposed = vExposure * 0.84 + 0.55;
    float gain = diffuse * exposed - 1.0;
    vec3 col = vColor * vFlicker * (1.0 + vec3(1.0, 0.89, 0.69) * gain) * (1.0 - veins * 0.10);
    col.g += vExposure * vExposure * 0.06;
    // 逆光透射：叶背被太阳照透时偏暖
    float back = max(-dot(n, sun), 0.0);
    col += vColor * vec3(1.0, 0.82, 0.58) * back * (0.06 + 0.14 * vExposure);
    // 参考 sunlight.js composite()：受光面叠一层暖色直射
    col += (vec3(1.0, 0.883, 0.682) - col * 0.73) * (vExposure * 0.3);
    col = wmAerialDisplay(col, vWorld, cameraPosition, uHazeColor);
    gl_FragColor = vec4(wmDisplay(col), 1.0);
  }
`;

// 引入 AERIAL_GLSL（和 WIND_GLSL 同在 shaders.ts）

function buildLeafGeometry(anchors: MapleLeafAnchor[]): THREE.InstancedBufferGeometry {
  const base = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute('position', base.attributes.position);
  geometry.setAttribute('uv', base.attributes.uv);

  const count = anchors.length;
  const stems = new Float32Array(count * 3);
  const dirs = new Float32Array(count * 3);
  const spans = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const exposures = new Float32Array(count).fill(0.7);

  anchors.forEach((a, i) => {
    stems.set([a.stem.x, a.stem.y, a.stem.z], i * 3);
    dirs.set([a.dir.x, a.dir.y, a.dir.z], i * 3);
    spans.set([a.span.x, a.span.y, a.span.z], i * 3);
    normals.set([a.normal.x, a.normal.y, a.normal.z], i * 3);
    colors.set([a.color.r, a.color.g, a.color.b], i * 3);
    sizes[i] = a.size;
    phases[i] = a.phase;
  });

  geometry.setAttribute('aStem', new THREE.InstancedBufferAttribute(stems, 3));
  geometry.setAttribute('aDir', new THREE.InstancedBufferAttribute(dirs, 3));
  geometry.setAttribute('aSpan', new THREE.InstancedBufferAttribute(spans, 3));
  geometry.setAttribute('aNormal', new THREE.InstancedBufferAttribute(normals, 3));
  geometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.InstancedBufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  geometry.setAttribute('aExposure', new THREE.InstancedBufferAttribute(exposures, 1));
  geometry.instanceCount = count;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.1, 3.6, 0), 8.5);
  return geometry;
}

/**
 * 叶片受光曝光：把树冠叶片体素化为密度格，沿太阳方向做粗光线步进，
 * 得到每片叶「能被太阳直射多少」——树冠内部暗、外层与受光侧亮，
 * 太阳高度角变化时重算一次。
 */
function computeLeafExposure(
  anchors: MapleLeafAnchor[],
  sunDir: THREE.Vector3,
  out: Float32Array,
): void {
  const cell = 0.36;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const a of anchors) {
    const p = a.position;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.z < minZ) minZ = p.z;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (p.z > maxZ) maxZ = p.z;
  }
  minX -= cell; minY -= cell; minZ -= cell;
  const nx = Math.ceil((maxX - minX) / cell) + 1;
  const ny = Math.ceil((maxY - minY) / cell) + 1;
  const nz = Math.ceil((maxZ - minZ) / cell) + 1;
  const counts = new Uint16Array(nx * ny * nz);
  const idxOf = (x: number, y: number, z: number): number => {
    const ix = Math.floor((x - minX) / cell);
    const iy = Math.floor((y - minY) / cell);
    const iz = Math.floor((z - minZ) / cell);
    if (ix < 0 || iy < 0 || iz < 0 || ix >= nx || iy >= ny || iz >= nz) return -1;
    return ix + nx * (iy + ny * iz);
  };
  for (const a of anchors) {
    const idx = idxOf(a.position.x, a.position.y, a.position.z);
    if (idx >= 0) counts[idx] += 1;
  }
  const sx = sunDir.x;
  const sy = sunDir.y;
  const sz = sunDir.z;
  const step = 0.19;
  for (let i = 0; i < anchors.length; i += 1) {
    const p = anchors[i].position;
    let px = p.x + sx * 0.09;
    let py = p.y + sy * 0.09;
    let pz = p.z + sz * 0.09;
    let acc = 0;
    for (let s = 0; s < 17; s += 1) {
      const idx = idxOf(px, py, pz);
      if (idx >= 0) acc += counts[idx];
      px += sx * step;
      py += sy * step;
      pz += sz * step;
    }
    const e = Math.exp(-acc * 0.009);
    out[i] = Math.max(0.16, Math.min(1, e));
  }
}

/**
 * 红枫 Subject（物理主体）：参考 `wind-maple` 的斜倚 S 形主干与分层枝架，
 * 小枝由顶芽/侧芽生长规则抽出，约 5.8 万片五裂叶；风场与参考同构。
 */
export async function createMapleSubject(
  options: { palette?: Partial<MaplePalette>; seed?: number; detail?: number; surfaces?: SurfacesAtlas } = {},
): Promise<MapleSubject> {
  const palette: MaplePalette = { ...DEFAULT_MAPLE_PALETTE, ...options.palette };
  const detail = options.detail ?? 1;
  const surfaces = options.surfaces ?? (await loadSurfacesAtlas());
  const windMap = getBreezeTexture();
  const object = new THREE.Group();
  object.name = 'maple-tree';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const skeleton: MapleSkeleton = buildMapleSkeleton({ detail });
  const wood = buildMapleWoodGeometry(skeleton, detail);
  const shared = {
    wind: { value: 0 },
    phase: { value: 0 },
    windMap: { value: windMap },
  };

  const DEFAULT_BARK = new THREE.Color('#4d4038');
  const barkUniforms = {
    uBarkColor: { value: new THREE.Color(palette.bark) },
    uPlateColor: { value: new THREE.Color(palette.plate) },
    uCrackColor: { value: new THREE.Color(palette.crack) },
    uBarkTint: { value: new THREE.Vector3(1, 1, 1) },
    uBarkMap: { value: surfaces.barkMap },
  };
  function updateBarkTint(): void {
    const c = new THREE.Color(palette.bark);
    barkUniforms.uBarkTint.value.set(
      Math.min(1.6, c.r / Math.max(0.001, DEFAULT_BARK.r)),
      Math.min(1.6, c.g / Math.max(0.001, DEFAULT_BARK.g)),
      Math.min(1.6, c.b / Math.max(0.001, DEFAULT_BARK.b)),
    );
  }
  updateBarkTint();
  const barkMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0,
    envMapIntensity: 0.16,
  });
  barkMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = shared.wind;
    shader.uniforms.uPhase = shared.phase;
    shader.uniforms.uWindMap = shared.windMap;
    shader.uniforms.uBarkColor = barkUniforms.uBarkColor;
    shader.uniforms.uPlateColor = barkUniforms.uPlateColor;
    shader.uniforms.uCrackColor = barkUniforms.uCrackColor;
    shader.uniforms.uBarkTint = barkUniforms.uBarkTint;
    shader.uniforms.uBarkMap = barkUniforms.uBarkMap;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${BARK_VERTEX_HEAD}`)
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        float wmReach = length(position.xz);
        float wmFlex = wmCanopyFlex(wmReach, position.y);
        float wmGust, wmTip;
        vec2 wmAngles;
        vec3 wmShift = wmCanopyShift(position, uPhase, wmFlex, uWind, wmGust, wmTip, wmAngles);
        float wmSa = sin(wmAngles.x), wmCa = cos(wmAngles.x);
        float wmSb = sin(wmAngles.y), wmCb = cos(wmAngles.y);
        objectNormal = vec3(wmCa * objectNormal.x + wmSa * objectNormal.y, -wmSa * objectNormal.x + wmCa * objectNormal.y, objectNormal.z);
        objectNormal = vec3(wmCb * objectNormal.x - wmSb * objectNormal.z, objectNormal.y, wmSb * objectNormal.x + wmCb * objectNormal.z);`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed += wmShift;
        vTheta = uv.x;
        vArc = uv.y;
        vT = aT;
        vRadius = aRadius;
        vBole = aBole;
        vYoung = aYoung;
        vSeed = aSeed;
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${BARK_FRAGMENT_HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${BARK_FRAGMENT}`)
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>\n  roughnessFactor = 0.95 - 0.06 * edge + 0.04 * vYoung;`,
      );
  };
  barkMaterial.customProgramCacheKey = () => 'wind-maple-bark-v2';
  materials.push(barkMaterial);

  const woodMesh = new THREE.Mesh(wood.geometry, barkMaterial);
  woodMesh.name = 'maple-wood';
  woodMesh.castShadow = true;
  woodMesh.receiveShadow = true;
  object.add(woodMesh);
  geometries.push(wood.geometry);

  const anchors = skeleton.anchors;
  const leafGeometry = buildLeafGeometry(anchors);
  const leafUniforms = {
    uWind: shared.wind,
    uPhase: shared.phase,
    uWindMap: shared.windMap,
    uSunDir: { value: new THREE.Vector3(0.614, 0.676, -0.408).normalize() },
    uSunColor: { value: displayColor(palette.sun) },
    uHazeColor: { value: displayColor(palette.fog) },
  };
  const leafMaterial = new THREE.ShaderMaterial({
    uniforms: leafUniforms,
    vertexShader: LEAF_VERTEX,
    fragmentShader: LEAF_FRAGMENT,
    side: THREE.DoubleSide,
    fog: false,
  });
  const leaves = new THREE.Mesh(leafGeometry, leafMaterial);
  leaves.name = 'maple-crown-leaves';
  leaves.frustumCulled = false;
  leaves.castShadow = true;
  object.add(leaves);
  geometries.push(leafGeometry);
  materials.push(leafMaterial);

  const exposureAttr = leafGeometry.getAttribute('aExposure') as THREE.InstancedBufferAttribute;
  const exposureArray = exposureAttr.array as Float32Array;
  const sunDir = leafUniforms.uSunDir.value;
  computeLeafExposure(anchors, sunDir, exposureArray);
  exposureAttr.needsUpdate = true;
  let lastSunY = sunDir.y;

  // 配色偏移：默认配色保持参考原色（tintAmount = 0）
  const baseColors = anchors.map((a) => a.color.clone());
  const colorAttr = leafGeometry.getAttribute('aColor') as THREE.InstancedBufferAttribute;
  function recolorLeaves(): void {
    const tint = palette.leafTint ? displayColor(palette.leafTint) : null;
    const amount = tint ? Math.max(0, Math.min(1, palette.leafTintAmount ?? 0)) : 0;
    const c = new THREE.Color();
    const tr = tint ? tint.r : 0;
    const tg = tint ? tint.g : 0;
    const tb = tint ? tint.b : 0;
    for (let i = 0; i < anchors.length; i += 1) {
      c.copy(baseColors[i]);
      if (tint && amount > 0) {
        const l = 0.24 * c.r + 0.67 * c.g + 0.09 * c.b;
        const k = 0.55 + 0.9 * l;
        c.r += (tr * k - c.r) * amount;
        c.g += (tg * k - c.g) * amount;
        c.b += (tb * k - c.b) * amount;
      }
      colorAttr.setXYZ(i, c.r, c.g, c.b);
    }
    colorAttr.needsUpdate = true;
  }

  return {
    object,
    stats: skeleton.stats,

    update(state: MapleState): void {
      const wind = state.reducedMotion ? state.wind * 0.52 : state.wind;
      shared.wind.value = wind;
      shared.phase.value = state.phase;
      const nextSun = state.sunDirection;
      leafUniforms.uSunDir.value.copy(nextSun).normalize();
      // 太阳高度变化超过阈值时重算叶片曝光（方位角固定，只随仰角变）
      if (Math.abs(nextSun.y - lastSunY) > 0.008) {
        lastSunY = nextSun.y;
        computeLeafExposure(anchors, sunDir, exposureArray);
        exposureAttr.needsUpdate = true;
      }
    },

    applyPalette(next: Partial<MaplePalette>): void {
      Object.assign(palette, next);
      barkUniforms.uBarkColor.value.set(palette.bark);
      barkUniforms.uPlateColor.value.set(palette.plate);
      barkUniforms.uCrackColor.value.set(palette.crack);
      updateBarkTint();
      displayColor(palette.sun, leafUniforms.uSunColor.value);
      displayColor(palette.fog, leafUniforms.uHazeColor.value);
      recolorLeaves();
    },

    getLeafAnchors(): MapleLeafAnchor[] {
      return anchors.map((anchor) => ({
        position: anchor.position.clone(),
        stem: anchor.stem.clone(),
        dir: anchor.dir.clone(),
        span: anchor.span.clone(),
        normal: anchor.normal.clone(),
        size: anchor.size,
        phase: anchor.phase,
        color: anchor.color.clone(),
        flex: anchor.flex,
        hue: anchor.hue,
      }));
    },

    dispose(): void {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      object.clear();
    },
  };
}

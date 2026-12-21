import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../utils/random';
import type { MapleLeafAnchor, MaplePalette } from '../../subjects/flora/maple';
import { AERIAL_GLSL, WIND_GLSL } from '../../subjects/flora/maple/shaders';
import { floorY } from '../../subjects/flora/shared/terrain';
import { getBreezeTexture } from '../../subjects/flora/shared/windField';
import { displayColor } from '../../subjects/flora/shared/display';
import type { EffectLayer } from '../types';

/**
 * 离枝叶与光柱浮尘（场层）。
 *
 * 落叶不是新粒子：起点直接取树冠叶锚点（同一组五裂叶、同一组颜色），
 * 数量守恒，按归一化进度解析求值；每片的飞行相位是整数圈，p=0 与 p=1
 * 严格同一帧。风停时 uFlight 归零，叶片缩到不可见，不在闭环边界留下瞬态。
 */
export interface MapleFallState {
  progress: number;
  phase: number;
  wind: number;
  flight: number;
  light: number;
  sunDirection: THREE.Vector3;
  viewportHeight: number;
  reducedMotion: boolean;
}

export interface MapleFallLayer extends EffectLayer<THREE.Group> {
  setState(state: MapleFallState): void;
  setPalette(palette: Partial<MaplePalette>): void;
}

const LEAF_VERTEX = /* glsl */ `
  attribute vec3 aStart;
  attribute vec3 aLanding;
  attribute vec3 aDir;
  attribute vec3 aSpan;
  attribute vec3 aNormal;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  attribute float aTurns;
  attribute float aDrift;
  uniform float uProgress;
  uniform float uFlight;
  uniform float uWind;
  varying vec2 vLocal;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying vec3 vWorld;
  ${WIND_GLSL}

  void main() {
    float age = fract(aPhase + uProgress * aTurns);
    float rise = sin(age * 3.14159265);
    float eased = smoothstep(0.0, 1.0, age);
    vec2 windDir = normalize(vec2(0.978, 0.21));
    vec2 sideDir = vec2(-windDir.y, windDir.x);
    vec3 pos = mix(aStart, aLanding, eased);
    float sway = sin(age * 12.0 + aPhase * 6.2831853) * 0.3 * rise;
    pos.xz += windDir * (age * aDrift * (0.55 + 0.85 * uWind)) + sideDir * sway;
    pos.y += sin(age * 9.0 + aPhase * 6.2831853) * 0.13 * rise + rise * 0.2;

    // 翻滚：绕垂直于长轴的水平轴滚转，始终朝镜头铺开（与 3DGS 视对齐椭圆同理）
    float roll = age * 6.2831853 * aTurns + aPhase * 6.2831853 + sin(age * 17.0) * 0.6;
    float cr = cos(roll);
    float sr = sin(roll);
    vec3 hAxis = normalize(cross(aDir, vec3(0.0, 1.0, 0.0)) + vec3(0.0001, 0.0, 0.0));
    vec3 dirR = aDir * cr + cross(hAxis, aDir) * sr + hAxis * dot(hAxis, aDir) * (1.0 - cr);
    vec3 spanR = aSpan * cr + cross(hAxis, aSpan) * sr + hAxis * dot(hAxis, aSpan) * (1.0 - cr);

    vec3 viewDir = normalize(cameraPosition - pos);
    vec3 d2 = dirR - viewDir * dot(dirR, viewDir) + spanR * 0.001;
    d2 = normalize(d2);
    vec3 s2 = normalize(cross(viewDir, d2));
    vec3 normalR = normalize(cross(d2, s2));
    if (dot(normalR, aNormal) < 0.0) normalR = -normalR;

    float scale = aSize * (0.28 + 0.82 * rise) * uFlight;
    float s = (uv.x - 0.5) * 1.24;
    float d = uv.y * 1.18 - 0.06;
    vec3 world = pos + d2 * ((d - 0.51) * scale) + s2 * (s * scale);
    vLocal = vec2(s, d);
    vNormal = normalize(mix(normalR, viewDir, 0.35));
    vColor = aColor;
    vWorld = world;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const LEAF_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uHazeColor;
  uniform float uLight;
  varying vec2 vLocal;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying vec3 vWorld;
  ${WIND_GLSL}
  ${AERIAL_GLSL}

  void main() {
    if (wmMapleMask(vLocal) < 0.5) discard;
    float veins = wmMapleVeins(vLocal);
    vec3 n = normalize(vNormal);
    vec3 sun = normalize(uSunDir);
    // 参考 sunlight.js surface() 的叶片受光：显示域增益 + 受光琥珀透射
    float facing = abs(dot(n, sun));
    float diffuse = facing * 0.57 + 0.67;
    float exposed = uLight * 0.84 + 0.55;
    float gain = diffuse * exposed - 1.0;
    vec3 col = vColor * (1.0 + vec3(1.0, 0.89, 0.69) * gain) * (1.0 - veins * 0.1);
    col.g += uLight * uLight * 0.06;
    float back = max(-dot(n, sun), 0.0);
    col += vColor * uSunColor * back * 0.12 * uLight;
    col = wmAerialDisplay(col, vWorld, cameraPosition, uHazeColor);
    gl_FragColor = vec4(wmDisplay(col), 1.0);
  }
`;

const DUST_VERTEX = /* glsl */ `
  attribute float aSeed;
  attribute float aSize;
  uniform float uPhase;
  uniform float uWind;
  uniform float uLight;
  uniform float uPxScale;
  varying float vAlpha;
  ${WIND_GLSL}

  void main() {
    vec3 p = position;
    float a = uPhase + aSeed * 6.2831853;
    p.x += sin(a) * 0.32 + uWind * 0.7 * fract(aSeed * 3.17);
    p.y += cos(a * 0.67) * 0.18;
    p.z += sin(a * 0.53) * 0.26;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float dist = max(0.5, -mv.z);
    gl_PointSize = clamp(aSize * uPxScale * 2.0 / dist, 1.0, 8.0);
    gl_Position = projectionMatrix * mv;
    float glint = sin(a * 2.0) * 0.5 + 0.5;
    // 只在光柱附近的尘埃被照亮（靠近树冠右侧与斜束落点）
    float beam = 0.35 + 0.65 * smoothstep(4.5, 0.5, length(p.xz - vec2(0.8, -0.4)));
    vAlpha = (0.14 + 0.86 * glint * glint) * uLight * (0.4 + 0.6 * aSeed) * beam;
  }
`;

const DUST_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    if (d > 1.0) discard;
    float core = pow(1.0 - d, 2.2);
    gl_FragColor = vec4(uColor * core, core * vAlpha);
  }
`;

function buildFallingGeometry(
  anchors: MapleLeafAnchor[],
  count: number,
): {
  geometry: THREE.InstancedBufferGeometry;
  colors: THREE.InstancedBufferAttribute;
  baseColors: Float32Array;
} {
  const base = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute('position', base.attributes.position);
  geometry.setAttribute('uv', base.attributes.uv);

  const random = createSeededRandom(0x1eaf1);
  const starts = new Float32Array(count * 3);
  const landings = new Float32Array(count * 3);
  const dirs = new Float32Array(count * 3);
  const spans = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const turns = new Float32Array(count);
  const drifts = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    const anchor = anchors[Math.floor(random() * anchors.length) % anchors.length];
    starts.set([anchor.position.x, anchor.position.y, anchor.position.z], i * 3);
    dirs.set([anchor.dir.x, anchor.dir.y, anchor.dir.z], i * 3);
    spans.set([anchor.span.x, anchor.span.y, anchor.span.z], i * 3);
    normals.set([anchor.normal.x, anchor.normal.y, anchor.normal.z], i * 3);
    const landingAngle = Math.atan2(anchor.position.z, anchor.position.x) + randRange(random, -0.6, 0.9);
    const landingRadius = randRange(random, 2.0, 7.0);
    const lx = Math.cos(landingAngle) * landingRadius;
    const lz = Math.sin(landingAngle) * landingRadius;
    landings.set([lx, floorY(lx, lz) + 0.06, lz], i * 3);
    sizes[i] = anchor.size * randRange(random, 0.95, 1.35);
    phases[i] = random();
    turns[i] = random() < 0.55 ? 1 : 2;
    drifts[i] = randRange(random, 0.5, 1.7);
    const k = randRange(random, 0.92, 1.12);
    colors.set([anchor.color.r * k, anchor.color.g * k, anchor.color.b * k], i * 3);
  }

  geometry.setAttribute('aStart', new THREE.InstancedBufferAttribute(starts, 3));
  geometry.setAttribute('aLanding', new THREE.InstancedBufferAttribute(landings, 3));
  geometry.setAttribute('aDir', new THREE.InstancedBufferAttribute(dirs, 3));
  geometry.setAttribute('aSpan', new THREE.InstancedBufferAttribute(spans, 3));
  geometry.setAttribute('aNormal', new THREE.InstancedBufferAttribute(normals, 3));
  geometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.InstancedBufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  geometry.setAttribute('aTurns', new THREE.InstancedBufferAttribute(turns, 1));
  geometry.setAttribute('aDrift', new THREE.InstancedBufferAttribute(drifts, 1));
  geometry.instanceCount = count;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 16);
  const colorAttribute = geometry.getAttribute('aColor') as THREE.InstancedBufferAttribute;
  return { geometry, colors: colorAttribute, baseColors: colors.slice() };
}

export function createMapleFall(
  options: { anchors: MapleLeafAnchor[]; palette: MaplePalette; leafCount?: number; dustCount?: number },
): MapleFallLayer {
  const group = new THREE.Group();
  group.name = 'maple-leaf-fall';
  const palette: MaplePalette = { ...options.palette };
  const count = options.leafCount ?? 560;
  const { geometry, colors, baseColors } = buildFallingGeometry(options.anchors, count);
  const windMap = getBreezeTexture();
  const leafUniforms = {
    uProgress: { value: 0 },
    uFlight: { value: 0 },
    uWind: { value: 0 },
    uWindMap: { value: windMap },
    uLight: { value: 0.7 },
    uSunDir: { value: new THREE.Vector3(0.614, 0.676, -0.408).normalize() },
    uSunColor: { value: displayColor(palette.sun) },
    uHazeColor: { value: displayColor(palette.fog) },
  };
  const leafMaterial = new THREE.ShaderMaterial({
    uniforms: leafUniforms,
    vertexShader: LEAF_VERTEX,
    fragmentShader: LEAF_FRAGMENT,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const leaves = new THREE.Mesh(geometry, leafMaterial);
  leaves.name = 'falling-maple-leaves';
  leaves.frustumCulled = false;
  leaves.renderOrder = 4;
  group.add(leaves);

  const dustCount = options.dustCount ?? 300;
  const random = createSeededRandom(0xd057);
  const positions = new Float32Array(dustCount * 3);
  const seeds = new Float32Array(dustCount);
  const sizes = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i += 1) {
    const radius = randRange(random, 0.8, 7.2);
    const angle = random() * Math.PI * 2;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = randRange(random, 0.9, 5.4);
    positions[i * 3 + 2] = Math.sin(angle) * radius;
    seeds[i] = random();
    sizes[i] = randRange(random, 0.6, 1.6);
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  dustGeometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  dustGeometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  dustGeometry.computeBoundingSphere();
  const dustUniforms = {
    uPhase: { value: 0 },
    uWind: { value: 0 },
    uWindMap: { value: windMap },
    uLight: { value: 0 },
    uPxScale: { value: 1 },
    uColor: { value: new THREE.Color(palette.sun) },
  };
  const dustMaterial = new THREE.ShaderMaterial({
    uniforms: dustUniforms,
    vertexShader: DUST_VERTEX,
    fragmentShader: DUST_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  dust.name = 'maple-sun-dust';
  dust.frustumCulled = false;
  dust.renderOrder = 6;
  group.add(dust);

  return {
    object: group,
    update(frame) {
      // 场景通过 setState 写入完整状态；这里只保留 EffectLayer 契约
      void frame;
    },
    setState(state) {
      leafUniforms.uProgress.value = state.progress;
      leafUniforms.uFlight.value = state.reducedMotion ? state.flight * 0.5 : state.flight;
      leafUniforms.uWind.value = state.wind;
      leafUniforms.uLight.value = state.light;
      leafUniforms.uSunDir.value.copy(state.sunDirection).normalize();
      dustUniforms.uPhase.value = state.phase;
      dustUniforms.uWind.value = state.wind;
      dustUniforms.uLight.value = state.light * (state.reducedMotion ? 0.6 : 1);
      dustUniforms.uPxScale.value = Math.max(0.7, Math.min(2.4, state.viewportHeight / 860));
    },
    setPalette(next) {
      Object.assign(palette, next);
      if (next.leaves || next.leafTint) {
        const tint = palette.leafTint ? displayColor(palette.leafTint) : null;
        const amount = tint ? Math.max(0, Math.min(1, palette.leafTintAmount ?? 0)) : 0;
        const attr = colors.array as Float32Array;
        for (let i = 0; i < count; i += 1) {
          let r = baseColors[i * 3];
          let g = baseColors[i * 3 + 1];
          let b = baseColors[i * 3 + 2];
          if (tint && amount > 0) {
            const l = 0.24 * r + 0.67 * g + 0.09 * b;
            const k = 0.55 + 0.9 * l;
            r += (tint.r * k - r) * amount;
            g += (tint.g * k - g) * amount;
            b += (tint.b * k - b) * amount;
          }
          attr[i * 3] = r;
          attr[i * 3 + 1] = g;
          attr[i * 3 + 2] = b;
        }
        colors.needsUpdate = true;
      }
      if (next.sun) {
        displayColor(palette.sun, leafUniforms.uSunColor.value);
        dustUniforms.uColor.value.set(palette.sun);
      }
      if (next.fog) displayColor(palette.fog, leafUniforms.uHazeColor.value);
    },
    dispose() {
      geometry.dispose();
      dustGeometry.dispose();
      leafMaterial.dispose();
      dustMaterial.dispose();
      group.clear();
    },
  };
}

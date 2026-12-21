import * as THREE from 'three';
import { TAU } from '../../utils/math';
import { createSeededRandom, randRange } from '../../utils/random';
import type { EffectLayer, EffectLayerFrame } from '../types';

/**
 * 烟花 / 银灰 / 银花层（Fire Ash Bloom）：同一批 432 颗粒子的三形态。
 *
 * 因果：火升空炸开 → 银灰从火里落到裂纹 → 灰沿裂纹长成银花 → 花谢化灰 → 灰入树皮。
 * 粒子来源每帧由焦树主体按裂纹采样传入，所以花永远长在疤上，不是贴纸。
 * 全部位置在顶点着色器里按归一化进度解析求值，seek / 暂停 / 循环落在同一帧。
 */
export interface FireAshPalette {
  ash: string;
  silver: string;
  warm: string;
  core: string;
}

export interface FireAshOptions {
  count?: number;
  clusters?: number;
  seed?: number;
  /** 爆点中心高度，默认 4.2 */
  burstY?: number;
  palette?: Partial<FireAshPalette>;
}

export interface FireAshFrame extends EffectLayerFrame {
  /** 焦树裂纹世界坐标（长度至少 count * 3），由场景每帧采样 */
  sources: Float32Array;
  /** 整体亮度 */
  energy?: number;
  /** 可见比例 0..1（固定序号裁剪） */
  density?: number;
  /** 花簇大小倍率（默认 1），只缩放沿裂纹生长的花簇，不改变落点 */
  flowerScale?: number;
  /** 指针轻拂：最近一簇银花轻微呼吸 0..1（真实时钟衰减） */
  boost?: number;
  /** 粒子飘摆速率倍率（reduced-motion 传 0.4） */
  motion?: number;
  viewportHeight: number;
  focusDistance: number;
  aperture?: number;
}

export interface FireAshLayer extends EffectLayer<THREE.Points> {
  update(frame: FireAshFrame): void;
  setPalette(palette: Partial<FireAshPalette>): void;
  readonly count: number;
}

const DEFAULT_PALETTE: FireAshPalette = {
  ash: '#d8e4ea',
  silver: '#f4f7ff',
  warm: '#ffd9a0',
  core: '#fff1d0',
};

const VERTEX = /* glsl */ `
  attribute vec3 aCenter;   // 爆点槽位（环上一点，y=0）
  attribute vec3 aBurst;    // 爆开末态相对爆心的偏移（壳层沿射线分层，暖核紧聚中心）
  attribute vec3 aFlower;   // 银花相对裂纹采样点的偏移
  attribute vec4 aTiming;   // launchAt, burstAt, fallAt, returnOrder
  attribute vec4 aSeed;     // phase, size, tint, rank
  attribute float aCore;    // 1 = 爆心暖粒，0 = 外缘银白壳层

  uniform float uBurstY;
  uniform float uProgress;
  uniform float uEnergy;
  uniform float uDensity;
  uniform float uFlowerScale;
  uniform float uBoost;
  uniform float uMotion;
  uniform float uViewportHeight;
  uniform float uFocus;
  uniform float uAperture;
  uniform vec3 uAsh;
  uniform vec3 uSilver;
  uniform vec3 uWarm;
  uniform vec3 uCore;

  varying float vAlpha;
  varying float vSoft;
  varying vec3 vColor;

  const float PI = 3.14159265;
  const float FALL_SECONDS = 0.105;
  const float BLOOM_SECONDS = 0.075;

  void main() {
    vec3 source = position;
    vec3 burstCenter = vec3(aCenter.x, uBurstY, aCenter.z);
    vec3 flower = aFlower * uFlowerScale;

    // ---- 1. 引线升空：同一簇从爆点正下方的地面升到爆心，聚成一颗上升的暖核 ----
    float riseU = clamp((uProgress - aTiming.x) / max(1e-4, aTiming.y - aTiming.x), 0.0, 1.0);
    float riseEase = 1.0 - pow(1.0 - riseU, 2.4);
    vec3 launch = vec3(burstCenter.x, 0.02, burstCenter.z);
    vec3 apex = burstCenter + aBurst * 0.06;
    vec3 pRise = mix(launch, apex, riseEase);
    float ph = aSeed.x * 6.2831853;
    pRise.x += sin(uProgress * 46.0 * uMotion + ph) * 0.022 * (1.0 - riseEase);
    pRise.z += cos(uProgress * 39.0 * uMotion + ph * 1.3) * 0.018 * (1.0 - riseEase);

    // ---- 2. 炸开：壳层沿射线炸到末态，暖核留在爆心附近，整体带一点重力 ----
    float burstU = clamp((uProgress - aTiming.y) / 0.075, 0.0, 1.0);
    float burstEase = 1.0 - pow(1.0 - burstU, 2.8);
    vec3 pBurst = burstCenter + aBurst * (0.06 + 0.94 * burstEase);
    pBurst.y -= 0.26 * (1.0 - 0.55 * aCore) * burstU * burstU;
    vec3 pBurstEnd = burstCenter + aBurst + vec3(0.0, -0.26 * (1.0 - 0.55 * aCore), 0.0);

    // ---- 3. 落灰：从爆开末态慢速飘向自己的裂纹采样点，贴枝入缝 ----
    float fallU = clamp((uProgress - aTiming.z) / FALL_SECONDS, 0.0, 1.0);
    float fallEase = fallU * fallU * (3.0 - 2.0 * fallU);
    vec3 pFall = mix(pBurstEnd, source + flower * 0.3, fallEase);
    float sway = 1.0 - fallEase;
    pFall.x += sin(uProgress * 26.0 * uMotion + ph) * 0.075 * sway;
    pFall.z += cos(uProgress * 21.0 * uMotion + ph * 1.3) * 0.06 * sway;

    // ---- 4. 银花：灰落定后沿裂纹长成花簇；花是灰的读数，不是新对象 ----
    float landAt = aTiming.z + FALL_SECONDS;
    float bloomU = smoothstep(landAt, landAt + BLOOM_SECONDS, uProgress);
    vec3 pFlower = mix(source, source + flower, bloomU);

    // ---- 5. 花谢化灰（外缘先谢） → 灰沉入树皮（进缝透暖） ----
    float witherStart = 0.645 + (1.0 - aTiming.w) * 0.03;
    float witherU = smoothstep(witherStart, witherStart + 0.07, uProgress);
    vec3 pWither = mix(pFlower, source + flower * 0.1, witherU);
    float enterU = smoothstep(0.755, 0.815, uProgress);
    vec3 pEnter = mix(pWither, source - flower * 0.16, enterU);

    // 阶段选择：平滑权重而不是硬切，避免跳帧；落灰与银花在同一时刻交接
    float riseW = 1.0 - smoothstep(aTiming.y - 0.010, aTiming.y + 0.012, uProgress);
    float burstW = smoothstep(aTiming.y - 0.010, aTiming.y + 0.012, uProgress) * (1.0 - smoothstep(aTiming.z - 0.008, aTiming.z + 0.020, uProgress));
    float landBlend = smoothstep(landAt - 0.012, landAt + 0.012, uProgress);
    float fallW = smoothstep(aTiming.z - 0.008, aTiming.z + 0.020, uProgress) * (1.0 - landBlend);
    float flowerW = landBlend * (1.0 - smoothstep(0.645, 0.71, uProgress));
    float witherW = smoothstep(0.645, 0.71, uProgress) * (1.0 - smoothstep(0.76, 0.815, uProgress));
    float enterW = smoothstep(0.76, 0.815, uProgress);
    float total = max(1e-4, riseW + burstW + fallW + flowerW + witherW + enterW);
    vec3 p = (pRise * riseW + pBurst * burstW + pFall * fallW + pFlower * flowerW + pWither * witherW + pEnter * enterW) / total;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float dist = max(0.6, -mv.z);
    // 指针轻拂：银花轻微呼吸（只改尺寸与亮度，不改位置）；炸开时外缘略大
    float breath = 1.0 + flowerW * 0.16 * uBoost;
    float sizePx = aSeed.y * (1.0 + aCore * 0.35) * uViewportHeight / dist * breath * (1.0 + 0.2 * burstW);
    float coc = abs(1.0 / uFocus - 1.0 / dist) * uAperture * 700.0;
    float size = sizePx + coc;
    gl_PointSize = clamp(size, 1.0, 26.0);
    gl_Position = projectionMatrix * mv;

    float conserve = clamp(pow(sizePx / max(size, 1e-3), 1.25), 0.05, 1.0);

    // 色槽按阶段加权：引线暖橙 → 爆心暖核 / 外缘银白 → 落灰冷白 → 银花亮白 → 化灰淡银 → 入皮透暖
    vec3 colRise = mix(uWarm, uCore, 0.3 + 0.5 * aCore);
    vec3 colBurst = mix(uSilver, uCore, aCore * 0.95);
    vec3 colFall = mix(uAsh, uSilver, aSeed.z * 0.35);
    vec3 colFlower = mix(uSilver, uAsh, aSeed.z * 0.22);
    vec3 colWither = mix(uSilver, uAsh, 0.65);
    vec3 colEnter = mix(uAsh, uWarm, 0.55);
    vec3 col = (colRise * riseW + colBurst * burstW + colFall * fallW + colFlower * flowerW
      + colWither * witherW + colEnter * enterW) / total;

    // 亮度同样按阶段加权：炸开最亮，银花次之，落灰与化灰收一档
    float bright = riseW * 0.58 + burstW * (1.18 + 0.42 * aCore) + fallW * 0.62
      + flowerW * (1.12 + 0.22 * uBoost) + witherW * 0.58 + enterW * 0.78;
    float inten = bright * uEnergy;
    inten = 1.25 * inten / (1.0 + 0.62 * inten);

    float alive = smoothstep(0.115, 0.15, uProgress) * (1.0 - smoothstep(0.795, 0.822, uProgress));
    float visible = step(aSeed.w, uDensity);
    vAlpha = inten * conserve * alive * visible;
    vSoft = clamp(coc / max(size, 1e-3), 0.0, 1.0);
    vColor = col;
  }
`;

const FRAGMENT = /* glsl */ `
  varying float vAlpha;
  varying float vSoft;
  varying vec3 vColor;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    if (d > 1.0) discard;
    float sharp = pow(1.0 - d, 2.6);
    float disc = smoothstep(1.0, 0.72, d);
    float rim = smoothstep(0.5, 0.94, d) * disc;
    float bokeh = disc * (0.36 + 0.64 * rim);
    float shape = mix(sharp, bokeh, vSoft);
    gl_FragColor = vec4(vColor, shape * vAlpha * 0.78);
  }
`;

export function createFireAshBloom(options: FireAshOptions = {}): FireAshLayer {
  const count = options.count ?? 432;
  const clusters = options.clusters ?? 12;
  const burstY = options.burstY ?? 4.2;
  const palette: FireAshPalette = { ...DEFAULT_PALETTE, ...options.palette };
  const random = createSeededRandom(options.seed ?? 20261221);

  const positions = new Float32Array(count * 3);
  const centers = new Float32Array(count * 3);
  const bursts = new Float32Array(count * 3);
  const flowers = new Float32Array(count * 3);
  const timings = new Float32Array(count * 4);
  const seeds = new Float32Array(count * 4);
  const cores = new Float32Array(count);

  // 每簇连续排列：第 c 簇的粒子落向裂纹采样的第 c 段（同一枝段上的一簇花）
  const perCluster = Math.max(1, Math.floor(count / clusters));
  const coreCount = Math.max(2, Math.round(perCluster * 0.17));
  const shellCount = Math.max(1, perCluster - coreCount);
  // 外缘壳层沿 8 条射线分层排布：同一簇的壳层粒子共用一组射线方向，
  // 炸开时读作放射状的银白烟花，而不是一团等距散点
  const rayCount = 8;
  for (let i = 0; i < count; i += 1) {
    const cluster = Math.min(clusters - 1, Math.floor(i / perCluster));
    const local = i % perCluster;
    const isCore = local < coreCount;
    const angle = (cluster / clusters) * TAU + (cluster % 2 === 0 ? -0.1 : 0.12);
    // 十二簇绕树顶成环（环半径 2.0–2.4），簇与簇之间留出空隙，读作十二朵并排的烟花
    const ringRadius = 2.0 + 0.4 * (((cluster * 5) % 4) / 3);
    const cx = Math.cos(angle) * ringRadius;
    const cz = Math.sin(angle) * ringRadius;

    let bx: number;
    let by: number;
    let bz: number;
    if (isCore) {
      // 爆心暖粒：紧聚在爆心附近，只轻微外移
      const theta = randRange(random, 0, TAU);
      const phi = Math.acos(randRange(random, -1, 1));
      const rr = randRange(random, 0.015, 0.1);
      bx = Math.sin(phi) * Math.cos(theta) * rr;
      by = Math.cos(phi) * rr * 0.8;
      bz = Math.sin(phi) * Math.sin(theta) * rr;
    } else {
      // 外缘银白壳层：每条射线一个方向（略偏上半球），沿射线分 3–4 层（0.12–0.39）
      const shellLocal = local - coreCount;
      const ray = shellLocal % rayCount;
      const layer = Math.floor(shellLocal / rayCount);
      const rayTheta =
        (ray / rayCount) * TAU + ((cluster * 0.37) % TAU) + randRange(random, -0.06, 0.06);
      const rayHeight = ((ray * 3 + cluster * 2) % rayCount) / (rayCount - 1);
      const rayPhi = Math.acos(0.95 - 1.02 * rayHeight);
      const shellR = 0.12 + layer * 0.09 + randRange(random, -0.02, 0.02);
      bx = Math.sin(rayPhi) * Math.cos(rayTheta) * shellR;
      by = Math.cos(rayPhi) * shellR;
      bz = Math.sin(rayPhi) * Math.sin(rayTheta) * shellR;
    }
    centers[i * 3] = cx;
    centers[i * 3 + 1] = 0;
    centers[i * 3 + 2] = cz;
    bursts[i * 3] = bx;
    bursts[i * 3 + 1] = by;
    bursts[i * 3 + 2] = bz;

    // 银花：贴着裂纹采样点长出来，半径收在 0.06 内，不漂浮成球
    const fa = random() * TAU;
    const fr = 0.01 + 0.05 * Math.pow(random(), 1.6);
    flowers[i * 3] = Math.cos(fa) * fr;
    flowers[i * 3 + 1] = 0.004 + 0.042 * random() + fr * 0.25;
    flowers[i * 3 + 2] = Math.sin(fa) * fr;

    timings[i * 4] = 0.125 + (cluster / clusters) * 0.055 + random() * 0.012;
    timings[i * 4 + 1] = 0.25 + (cluster / clusters) * 0.035 + random() * 0.006;
    timings[i * 4 + 2] = timings[i * 4 + 1] + 0.04 + random() * 0.01;
    timings[i * 4 + 3] = (fr - 0.01) / 0.05;

    seeds[i * 4] = random();
    seeds[i * 4 + 1] = isCore ? randRange(random, 0.04, 0.062) : randRange(random, 0.024, 0.04);
    seeds[i * 4 + 2] = random();
    seeds[i * 4 + 3] = random();
    cores[i] = isCore ? 1 : 0;
  }

  const geometry = new THREE.BufferGeometry();
  const sourceAttribute = new THREE.BufferAttribute(positions, 3);
  sourceAttribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', sourceAttribute);
  geometry.setAttribute('aCenter', new THREE.BufferAttribute(centers, 3));
  geometry.setAttribute('aBurst', new THREE.BufferAttribute(bursts, 3));
  geometry.setAttribute('aFlower', new THREE.BufferAttribute(flowers, 3));
  geometry.setAttribute('aTiming', new THREE.BufferAttribute(timings, 4));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.setAttribute('aCore', new THREE.BufferAttribute(cores, 1));
  geometry.computeBoundingSphere();

  const uniforms = {
    uBurstY: { value: burstY },
    uProgress: { value: 0 },
    uEnergy: { value: 1 },
    uDensity: { value: 1 },
    uFlowerScale: { value: 1 },
    uBoost: { value: 0 },
    uMotion: { value: 1 },
    uViewportHeight: { value: 1080 },
    uFocus: { value: 8 },
    uAperture: { value: 0.25 },
    uAsh: { value: new THREE.Color(palette.ash) },
    uSilver: { value: new THREE.Color(palette.silver) },
    uWarm: { value: new THREE.Color(palette.warm) },
    uCore: { value: new THREE.Color(palette.core) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'fire-ash-bloom';
  points.frustumCulled = false;
  points.renderOrder = 6;

  return {
    object: points,
    count,

    update(frame: FireAshFrame): void {
      if (frame.sources && frame.sources.length >= count * 3) {
        positions.set(frame.sources.subarray(0, count * 3));
        sourceAttribute.needsUpdate = true;
      }
      uniforms.uProgress.value = frame.progress;
      uniforms.uEnergy.value = frame.energy ?? 1;
      uniforms.uDensity.value = frame.density ?? 1;
      uniforms.uFlowerScale.value = frame.flowerScale ?? 1;
      uniforms.uBoost.value = frame.boost ?? 0;
      uniforms.uMotion.value = frame.motion ?? 1;
      uniforms.uViewportHeight.value = frame.viewportHeight || 1080;
      uniforms.uFocus.value = Math.max(0.5, frame.focusDistance || 8);
      uniforms.uAperture.value = frame.aperture ?? 0.25;
    },

    setPalette(next: Partial<FireAshPalette>): void {
      Object.assign(palette, next);
      uniforms.uAsh.value.set(palette.ash);
      uniforms.uSilver.value.set(palette.silver);
      uniforms.uWarm.value.set(palette.warm);
      uniforms.uCore.value.set(palette.core);
    },

    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}

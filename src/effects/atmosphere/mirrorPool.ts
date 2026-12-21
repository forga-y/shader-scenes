import * as THREE from 'three';
import { clamp } from '../../utils/math';

/**
 * 墨色镜池（Mirror Pool）：一张半透的墨色水面 + 一套解析涟漪。
 *
 * 它不是「水面效果 + 倒影效果」两份东西：倒影是主体材质的镜像副本（由场景挂在
 * `y = 0` 以下，`scale.y = -1`），本层只负责三件事：
 *
 * 1. **墨镜**：半透墨青水面盖在倒影之上，近处深、远处映天光稍亮，边缘融进夜色；
 * 2. **涟漪数组**：写入一份与主体材质**共用引用**的 `uRipples[18]`——
 *    - 槽 0–11：落花涟漪（解析求值：按落水时刻在各自的水面落点扩散，最多 12 圈）；
 *    - 槽 12–17：互动涟漪（点击 / 轻拂，真实时钟老化，时间轴暂停时仍可互动）；
 *    主体镜像的顶点着色器读取同一个数组，在涟漪经过处把倒影水平错位、撕碎；
 * 3. **雨纹**：网格分布的小雨圈（片元内程序化生成，强度随雨量包络生灭）。
 *
 * 所有自动涟漪都由 `progress` 解析求值，不存状态；seek / 循环 / 暂停得到同一帧。
 * 本层不认识「梅」「花」：它只知道「有一些落点（水面位置 + 落水时刻 + 强度）」。
 */

export const MIRROR_POOL_RIPPLES = 18;
export const MIRROR_POOL_FLOWER_SLOTS = 12;
export const MIRROR_POOL_INTERACTIVE_SLOTS = 6;

/** 落花涟漪的寿命（秒，30s 时间轴下 0.1167 进度） */
const FLOWER_RIPPLE_LIFE_SECONDS = 3.5;
/** 互动涟漪寿命（秒） */
const INTERACTIVE_RIPPLE_LIFE_SECONDS = 2.6;

export interface MirrorPoolDrop {
  /** 落点（水面上的世界坐标，固定不随机位变化） */
  landing: THREE.Vector3;
  /** 离枝进度 0..1 */
  releaseAt: number;
  /** fallSpeed = 1 时的下落时长（进度） */
  baseFallDur: number;
  /** 涟漪强度（默认 1） */
  strength?: number;
}

export interface MirrorPoolPalette {
  deepColor: string;
  farColor: string;
  skyColor: string;
  rippleColor: string;
}

export interface MirrorPoolOptions extends MirrorPoolPalette {
  /** 与主体材质共用的涟漪数组 uniform（长度必须为 18） */
  ripples: THREE.IUniform<THREE.Vector4[]>;
  drops: MirrorPoolDrop[];
  waterY?: number;
  size?: number;
  /** 时间轴总时长（秒），用于把涟漪寿命换算成进度 */
  duration?: number;
  /** 可选：planarMirror 捕获的离轴反射纹理（线性空间，镜面局部 UV） */
  reflection?: THREE.Texture;
  /** (centerX, centerZ, width, height)，默认 [0, 0, size, size] */
  reflectionRect?: readonly [number, number, number, number];
  /** 反射混入强度；无 reflection 时自动为 0 */
  reflectionStrength?: number;
  name?: string;
}

export interface MirrorPoolFrame {
  progress: number;
  delta: number;
  elapsed: number;
  fallSpeed: number;
  /** 雨量 0..1（含参数后的实际雨量） */
  rain: number;
  /** 涟漪光感（参数） */
  rippleEnergy: number;
  /** 水镜清浊 0..1：越高水面越透、越像镜 */
  clarity: number;
  /** 倒影安定度 0..1：越低水面越碎 */
  stability: number;
}

export interface MirrorPoolLayer {
  object: THREE.Mesh;
  updateFrame(frame: MirrorPoolFrame): void;
  /** 在世界坐标 (x, z) 激起一圈互动涟漪 */
  spawn(x: number, z: number, strength?: number): void;
  /** 从指针屏幕坐标射线求交水面并激起涟漪 */
  raycastAndSpawnRipple(
    clientX: number,
    clientY: number,
    camera: THREE.Camera,
    domElement: HTMLElement,
    strength?: number,
  ): boolean;
  setPalette(palette: MirrorPoolPalette): void;
  dispose(): void;
}

interface InteractiveSlot {
  x: number;
  z: number;
  age: number;
  strength: number;
  active: boolean;
}

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _hit = new THREE.Vector3();

const VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = (slots: number) => /* glsl */ `
  uniform vec3 uDeep;
  uniform vec3 uFar;
  uniform vec3 uSky;
  uniform vec3 uRipple;
  uniform float uProgress;
  uniform float uElapsed;
  uniform float uRain;
  uniform float uRippleEnergy;
  uniform float uClarity;
  uniform float uStability;
  uniform float uHalfSize;
  uniform float uWaterY;
  uniform sampler2D uReflection;
  uniform float uReflectionStrength;
  uniform vec4 uReflectionRect;
  uniform vec4 uRipples[${slots}];
  varying vec3 vWorld;

  float poolHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float poolNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = poolHash(i);
    float b = poolHash(i + vec2(1.0, 0.0));
    float c = poolHash(i + vec2(0.0, 1.0));
    float d = poolHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float poolFbm(vec2 p) {
    return poolNoise(p) * 0.56 + poolNoise(p * 2.07 + 3.1) * 0.28 + poolNoise(p * 4.13 - 1.7) * 0.16;
  }

  void main() {
    vec2 p = vWorld.xz;
    float camDist = distance(cameraPosition, vWorld);
    vec3 V = normalize(cameraPosition - vWorld);
    float grazing = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.0);

    // 极慢的低频水纹（圆周相位，循环无缝）
    float ph = uProgress * 6.2831853;
    vec2 q = p * 0.52;
    float n1 = poolFbm(q + vec2(cos(ph), sin(ph)) * 0.32);
    float n2 = poolFbm(q * 2.1 - vec2(sin(ph), cos(ph)) * 0.26 + 4.3);
    float wob = n1 * 0.6 + n2 * 0.4 - 0.5;

    // 墨镜底色：近深远亮，掠射角映出天光
    float radial = length(p - vec2(0.25, 0.0));
    vec3 col = mix(uDeep, uFar, clamp(smoothstep(1.2, 12.0, radial) * 0.8 + grazing * 0.3, 0.0, 1.0));
    col = mix(col, uSky, grazing * 0.4);
    col *= 1.0 + wob * (0.14 + 0.3 * (1.0 - uStability));

    // 离轴反射：把水面世界坐标映射回镜面局部 UV，涟漪只轻微扰动 UV。
    // u 取反对应参考实现的 repeat.x = -1；v 沿世界 -z 增大，与捕获相机 up 一致。
    if (uReflectionStrength > 0.001) {
      vec2 reflUv = vec2(
        (p.x - uReflectionRect.x) / uReflectionRect.z + 0.5,
        (uReflectionRect.y - p.y) / uReflectionRect.w + 0.5
      );
      reflUv.x = 1.0 - reflUv.x;
      vec2 reflWob = vec2(wob, poolFbm(p * 1.7 + vec2(cos(ph), sin(ph)) * 0.12) - 0.5);
      reflUv += reflWob * (0.004 + 0.018 * (1.0 - uStability));
      float inside = step(0.0, reflUv.x) * step(reflUv.x, 1.0)
                   * step(0.0, reflUv.y) * step(reflUv.y, 1.0);
      vec3 reflection = texture2D(uReflection, clamp(reflUv, vec2(0.001), vec2(0.999))).rgb;
      col = mix(col, reflection, uReflectionStrength * inside * (0.28 + 0.72 * grazing) * uClarity);
    }

    // ---- 解析涟漪：落花涟漪（0–11）+ 互动涟漪（12–17）----
    // 细而碎的银线：环很窄、带一点周向断续，多圈相遇直接相加
    float ring = 0.0;
    for (int i = 0; i < ${slots}; i++) {
      vec4 r = uRipples[i];
      if (r.w > 0.0 && r.z >= 0.0 && r.z < 1.0) {
        vec2 dv = p - r.xy;
        float d = length(dv) + 1e-4;
        float rad = 0.045 + r.z * 0.92;
        float wid = 0.012 + 0.036 * r.z;
        float xo = (d - rad) / wid;
        float outer = exp(-xo * xo);
        float xi = (d - rad * 0.56) / (wid * 1.8);
        float inner = exp(-xi * xi) * 0.28;
        float ang = atan(dv.y, dv.x);
        float breakup = 0.68 + 0.32 * sin(ang * 6.0 + r.z * 11.0 + r.x * 3.1);
        float fade = pow(1.0 - r.z, 1.5) * smoothstep(0.0, 0.025, r.z);
        // 触水一瞬：落点一个小小的亮点，随后才散成环
        float splash = exp(-(d * d) / 0.0016) * (1.0 - smoothstep(0.0, 0.085, r.z));
        ring += ((outer * breakup + inner) * fade + splash * 0.75) * r.w;
      }
    }

    // ---- 雨点雨纹：细密的小雨圈 + 触水亮点，各自随机相位，随雨量生灭 ----
    float rain = 0.0;
    if (uRain > 0.001) {
      float cell = 0.26;
      vec2 g = p / cell;
      vec2 base = floor(g);
      float cycles = 60.0;
      for (int ox = -1; ox <= 1; ox++) {
        for (int oy = -1; oy <= 1; oy++) {
          vec2 c = base + vec2(float(ox), float(oy));
          float gate = poolHash(c + 3.7);
          if (gate < uRain * 0.9) {
            vec2 center = c + vec2(poolHash(c + 17.3), poolHash(c + 41.7)) * 0.86 + 0.07;
            float phase = poolHash(c + 7.1);
            float age = fract(uProgress * cycles + phase);
            float rad = 0.004 + age * 0.032;
            float wid = 0.0035 + age * 0.008;
            float d = length(g - center) * cell;
            float rr = (d - rad) / wid;
            float ringA = exp(-rr * rr);
            // 落点水花：雨点触水的最初一刻是一个小亮点，再散成一圈小纹
            float splash = exp(-(d * d) / 0.00007) * (1.0 - smoothstep(0.0, 0.2, age));
            float life = (1.0 - age) * (1.0 - age);
            float amp = 0.45 + 0.55 * poolHash(c + 5.9);
            rain += (ringA * 0.5 * life + splash * 1.25) * amp;
          }
        }
      }
      rain = min(rain, 1.6);
    }

    // 涟漪把水面「提亮」成细银线；同时打散底色的均匀。
    // 近镜头处按距离压低：多圈涟漪在镜头脚下叠加时不能糊成一块白斑。
    ring = min(ring, 1.2);
    float lineAtten = clamp(4.5 / max(1.8, camDist), 0.3, 1.0);
    // 雨点是很小的细节：远处融进夜色，不能在天边读成一圈圈「浮着的圆环」
    float detailFade = (1.0 - smoothstep(5.0, 12.0, camDist)) * smoothstep(0.5, 1.4, camDist);
    float lines = (ring * uRippleEnergy * 0.17 + rain * detailFade * (0.12 + 0.08 * uRippleEnergy)) * lineAtten;
    col += uRipple * lines * 0.85;
    col *= 1.0 + ring * 0.03;

    // 远处融进夜雾，近镜头处淡出
    float horizonFade = smoothstep(8.0, 20.0, length(p - cameraPosition.xz));
    col = mix(col, uSky, horizonFade * 0.72);
    float nearFade = smoothstep(0.08, 0.45, camDist);
    float edge = smoothstep(uHalfSize, uHalfSize * 0.7, max(abs(p.x), abs(p.y)));

    float alpha = mix(0.88, 0.44, clamp(uClarity, 0.0, 1.0));
    alpha *= mix(1.0, 0.66, grazing);
    alpha = clamp(alpha + lines * 0.14, 0.0, 0.96);
    alpha *= nearFade * edge * (1.0 - horizonFade * 0.45);
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createMirrorPool(options: MirrorPoolOptions): MirrorPoolLayer {
  const waterY = options.waterY ?? 0;
  const size = options.size ?? 46;
  const duration = options.duration ?? 30;
  const drops = options.drops;
  const dropCount = drops.length;
  const lifeP = FLOWER_RIPPLE_LIFE_SECONDS / duration;

  const slots = options.ripples.value;
  if (slots.length < MIRROR_POOL_RIPPLES) {
    throw new Error(`mirrorPool requires ${MIRROR_POOL_RIPPLES} ripple slots, got ${slots.length}`);
  }

  const neutralReflection = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  neutralReflection.needsUpdate = true;
  const reflectionRect = options.reflectionRect ?? [0, 0, size, size];
  const uniforms = {
    uDeep: { value: new THREE.Color(options.deepColor) },
    uFar: { value: new THREE.Color(options.farColor) },
    uSky: { value: new THREE.Color(options.skyColor) },
    uRipple: { value: new THREE.Color(options.rippleColor) },
    uProgress: { value: 0 },
    uElapsed: { value: 0 },
    uRain: { value: 0 },
    uRippleEnergy: { value: 1 },
    uClarity: { value: 0.7 },
    uStability: { value: 0.86 },
    uHalfSize: { value: size * 0.5 },
    uWaterY: { value: waterY },
    uReflection: { value: options.reflection ?? neutralReflection },
    uReflectionStrength: {
      value: options.reflection ? (options.reflectionStrength ?? 0.32) : 0,
    },
    uReflectionRect: {
      value: new THREE.Vector4(
        reflectionRect[0],
        reflectionRect[1],
        reflectionRect[2],
        reflectionRect[3],
      ),
    },
    uRipples: options.ripples,
  };

  const geometry = new THREE.PlaneGeometry(size, size);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT(MIRROR_POOL_RIPPLES),
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'mirror-pool';
  mesh.position.y = waterY;
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;

  // 互动涟漪槽（12..17），真实时钟老化
  const interactive: InteractiveSlot[] = Array.from({ length: MIRROR_POOL_INTERACTIVE_SLOTS }, () => ({
    x: 0,
    z: 0,
    age: 0,
    strength: 0,
    active: false,
  }));
  let nextInteractive = 0;

  // 落花涟漪的排序缓冲：按落水时刻升序
  const activeOrder: { index: number; landAt: number; age: number }[] = [];

  const spawn = (x: number, z: number, strength = 1): void => {
    const slot = interactive[nextInteractive];
    slot.x = x;
    slot.z = z;
    slot.age = 0;
    slot.strength = clamp(strength, 0, 1.6);
    slot.active = true;
    nextInteractive = (nextInteractive + 1) % MIRROR_POOL_INTERACTIVE_SLOTS;
  };

  const updateFrame = (frame: MirrorPoolFrame): void => {
    const p = clamp(frame.progress, 0, 1);
    const speed = Math.max(0.25, frame.fallSpeed);
    const delta = Math.min(0.1, Math.max(0, frame.delta));

    uniforms.uProgress.value = p;
    uniforms.uElapsed.value = frame.elapsed;
    uniforms.uRain.value = clamp(frame.rain, 0, 1.5);
    uniforms.uRippleEnergy.value = frame.rippleEnergy;
    uniforms.uClarity.value = clamp(frame.clarity, 0, 1);
    uniforms.uStability.value = clamp(frame.stability, 0, 1);

    // 清空所有槽
    for (let i = 0; i < MIRROR_POOL_RIPPLES; i += 1) {
      slots[i].set(0, 0, -1, 0);
    }

    // ---- 落花涟漪：解析求值，取最近落水的 12 朵 ----
    activeOrder.length = 0;
    for (let i = 0; i < dropCount; i += 1) {
      const drop = drops[i];
      const landAt = drop.releaseAt + drop.baseFallDur / speed;
      const age = (p - landAt) / lifeP;
      if (age >= 0 && age < 1) {
        activeOrder.push({ index: i, landAt, age });
      }
    }
    if (activeOrder.length > 1) {
      activeOrder.sort((a, b) => a.landAt - b.landAt);
    }
    const start = Math.max(0, activeOrder.length - MIRROR_POOL_FLOWER_SLOTS);
    let write = 0;
    for (let k = start; k < activeOrder.length && write < MIRROR_POOL_FLOWER_SLOTS; k += 1) {
      const entry = activeOrder[k];
      const drop = drops[entry.index];
      slots[write].set(drop.landing.x, drop.landing.z, entry.age, drop.strength ?? 1);
      write += 1;
    }

    // ---- 互动涟漪：真实时钟老化（暂停时仍可互动） ----
    for (let i = 0; i < MIRROR_POOL_INTERACTIVE_SLOTS; i += 1) {
      const slot = interactive[i];
      if (!slot.active) continue;
      slot.age += delta / INTERACTIVE_RIPPLE_LIFE_SECONDS;
      if (slot.age >= 1) {
        slot.active = false;
        continue;
      }
      slots[MIRROR_POOL_FLOWER_SLOTS + i].set(slot.x, slot.z, slot.age, slot.strength);
    }
  };

  const raycastAndSpawnRipple = (
    clientX: number,
    clientY: number,
    camera: THREE.Camera,
    domElement: HTMLElement,
    strength = 1,
  ): boolean => {
    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    _ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    _raycaster.setFromCamera(_ndc, camera);
    const ray = _raycaster.ray;
    if (Math.abs(ray.direction.y) < 1e-4) return false;
    const t = (waterY - ray.origin.y) / ray.direction.y;
    if (t <= 0) return false;
    _hit.copy(ray.origin).addScaledVector(ray.direction, t);
    const limit = size * 0.36;
    if (Math.abs(_hit.x) > limit || Math.abs(_hit.z) > limit) return false;
    spawn(_hit.x, _hit.z, strength);
    return true;
  };

  const setPalette = (palette: MirrorPoolPalette): void => {
    uniforms.uDeep.value.set(palette.deepColor);
    uniforms.uFar.value.set(palette.farColor);
    uniforms.uSky.value.set(palette.skyColor);
    uniforms.uRipple.value.set(palette.rippleColor);
  };

  const dispose = (): void => {
    geometry.dispose();
    material.dispose();
    neutralReflection.dispose();
  };

  return {
    object: mesh,
    updateFrame,
    spawn,
    raycastAndSpawnRipple,
    setPalette,
    dispose,
  };
}

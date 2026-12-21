import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 墨色水面层（《淤泥与天光》的水面着色器契约）。
 *
 * 负责一张不透明的水平水面，逐项实现脚本第四节的水面规格：
 * - **方向性墨纹法线**：沿 x 拉伸的低频墨纹 + 值噪声，让暗水面不是一块死黑；
 * - **多层涟漪折射**：解析涟漪源（主涟漪 + 两次露珠偏心微澜），
 *   每个源由进度解析求值（出生 → 扩散 → 衰减），求高度场梯度做水面法线扰动；
 *   法线真正参与受光池调制与天光镜面反射，所以涟漪是可见的明暗环；
 * - **花托遮罩**：花脚周围的压暗 + 一圈毛细弯月面细亮弧；
 * - **双层焦散细丝**：两层 ridged noise 叠出的水下细丝，被涟漪梯度打碎重组，
 *   由 `uCausticGrow` 驱动「由散点聚成细丝」，只出现在受光池与花脚近旁；
 * - **水下倒影残线**：花体在水面下的淡青倒影柱，被涟漪法线拉长、错位；
 * - **露珠微光**：涟漪波峰上的瞬时星点（hash 闪烁），只在受光区域出现；
 * - **水下视见（淤泥世界）**：《淤泥与天光》故事的另一半。视线穿过近处水面时被涟漪法线
 *   折射，继续向下与泥面（水面下 `uMudDepth`）相交，在该坐标上绘制淤泥床（沿 x 拉长的
 *   沉积垄 + 沉积斑 + 细砂）、藕节主链与两条侧节（节间收腰）、五条细根、泥雾与沉积微粒；
 *   泥面受光 = 水下焦散细丝 + 涟漪波峰聚光亮环 + 泥的琥珀底暖（`uMudPulse`，常驻呼吸）
 *   + 泥醒（`uMudWake`，涟漪传到泥里后藕节与根被点亮）。近清远浊、天光越强看得越清。
 *   写成水面着色器的一部分而不是透明层：与涟漪、焦散、受光池共用同一份梯度与包络，
 *   也不会和加法雾 / 光束产生透明排序问题。
 *
 * 循环约定：所有运动都由 `progress` 或整数倍频正弦驱动，seek / 循环无跳变。
 * 本层不认识莲花或场景：涟漪事件、花脚、受光池、光向都通过参数传入。
 */

export const INK_WATER_MAX_RIPPLES = 4;

export interface InkWaterRippleEvent {
  /** 世界 x */
  x: number;
  /** 世界 z */
  z: number;
  /** 归一化出生进度（0..1） */
  birth: number;
  /** 振幅（世界单位量级，建议 0.3–1.0） */
  amplitude: number;
  /** 传播速度（世界单位 / 秒），默认 0.62 */
  speed?: number;
  /** 波包宽度（世界单位），默认 0.16 */
  width?: number;
  /** 寿命（秒），默认 6.5 */
  life?: number;
}

export interface InkWaterOptions {
  waterY: number;
  radius?: number;
  /** 深水墨色 */
  deepColor: string;
  /** 近处反光色（略亮） */
  shallowColor: string;
  /** 远处天光倒影色 */
  skyColor: string;
  /** 焦散细丝色 */
  causticColor: string;
  /** 天光/光束在水面的反光色 */
  beamColor: string;
  /** 暖芯在水面的反光色 */
  coreColor: string;
  /** 表面 → 天光光源方向（世界空间）；受光池调制与镜面高光用它 */
  lightDirection?: [number, number, number];
  /** 花脚（莲蓬入水处） */
  foot: { x: number; z: number; radius: number };
  /** 天光落在水面的受光池（中心 xz 与横向半宽） */
  lightPool: { x: number; z: number; halfWidth: number };
  /** 涟漪事件（最多 4 个） */
  ripples: InkWaterRippleEvent[];
  /** 时间轴总时长（秒），用于把进度换算成涟漪年龄 */
  duration: number;
  /** 水下淤泥世界配色（省略时用内置墨褐默认值） */
  mud?: InkWaterMudPalette;
  name?: string;
}

/** 水下淤泥世界配色：淤泥 / 沉积垄 / 藕节 / 根须 / 泥的暖光 */
export interface InkWaterMudPalette {
  mudDeepColor?: string;
  siltColor?: string;
  rhizomeColor?: string;
  rootColor?: string;
  amberColor?: string;
  /** 荷梗水下段颜色（一般取花的 pod 色） */
  stalkColor?: string;
}

export interface InkWaterPalette extends InkWaterMudPalette {
  deepColor?: string;
  shallowColor?: string;
  skyColor?: string;
  causticColor?: string;
  beamColor?: string;
  coreColor?: string;
}

export interface InkWaterLayer extends EffectLayer<THREE.Mesh> {
  setBeamEnergy(value: number): void;
  setCoreEnergy(value: number): void;
  setRippleGain(value: number): void;
  setCausticGrow(value: number): void;
  setReflectionGain(value: number): void;
  /** 泥的底暖：常驻、缓慢呼吸（0..1） */
  setMudPulse(value: number): void;
  /** 泥醒：涟漪传到泥里后藕节与根被点亮（0..1） */
  setMudWake(value: number): void;
  /** 水下视见清晰度倍率（0..1，默认 1） */
  setMudClarity(value: number): void;
  setPalette(colors: InkWaterPalette): void;
}

const WATER_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const WATER_FRAGMENT = /* glsl */ `
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyColor;
  uniform vec3 uCausticColor;
  uniform vec3 uBeamColor;
  uniform vec3 uCoreColor;
  uniform vec3 uLightDir;
  uniform float uBeamEnergy;
  uniform float uCoreEnergy;
  uniform float uRippleGain;
  uniform float uCausticGrow;
  uniform float uReflectionGain;
  uniform float uTime;
  uniform float uProgress;
  uniform float uDuration;
  uniform float uRadius;
  uniform vec3 uFoot;       // x, z, radius
  uniform vec3 uLightPool;  // x, z, halfWidth
  uniform vec4 uRipples[${INK_WATER_MAX_RIPPLES}]; // x, z, birth, amplitude
  uniform vec4 uRippleShape; // speed, width, life, unused
  // 水下淤泥世界
  uniform vec3 uMudDeep;
  uniform vec3 uMudSilt;
  uniform vec3 uRhizomeColor;
  uniform vec3 uRootColor;
  uniform vec3 uMudAmber;
  uniform vec3 uStalkColor;
  uniform float uMudWake;
  uniform float uMudPulse;
  uniform float uMudDepth;
  uniform float uMudClarity;

  varying vec3 vWorld;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    return valueNoise(p) * 0.56
         + valueNoise(p * 2.07 + 3.1) * 0.28
         + valueNoise(p * 4.13 - 1.7) * 0.16;
  }

  // 解析涟漪高度场：每个事件从出生进度开始扩散，按寿命衰减。
  // crest 输出波峰强度（高光与露珠微光用）。
  float rippleHeight(vec2 p, out float crest) {
    float h = 0.0;
    crest = 0.0;
    for (int i = 0; i < ${INK_WATER_MAX_RIPPLES}; i++) {
      vec4 r = uRipples[i];
      float amp = r.w * uRippleGain;
      if (amp <= 0.0001) continue;
      float age = fract(uProgress - r.z) * uDuration;
      float life = uRippleShape.z;
      if (age < 0.0 || age > life) continue;
      float radius = age * uRippleShape.x;
      float width = uRippleShape.y * (1.0 + age * 0.1);
      vec2 rel = p - r.xy;
      float dist = length(rel);
      float ring = dist - radius;
      // 出生淡入 + 指数衰减 + 寿命末段收掉（保证循环边界前完全归零）
      float env = smoothstep(0.0, 0.22, age) * exp(-age * 0.52)
                * (1.0 - smoothstep(life * 0.72, life, age));
      float gauss = exp(-(ring * ring) / max(width * width, 1e-4));
      // 波包：主峰 + 尾随的次级峰，读成真实水波而不是一条线
      float wave = gauss * cos(ring * 15.0) + 0.42 * exp(-pow((ring + width * 1.4) / (width * 1.25), 2.0)) * cos((ring + width * 1.4) * 15.0);
      h += wave * amp * env;
      crest += exp(-(ring * ring) / max(width * width * 0.32, 1e-4)) * amp * env;
    }
    return h;
  }

  // 方向性墨纹：沿 x 拉长的低频条纹 + 细碎水皮
  float inkVeins(vec2 p) {
    float drift = uProgress * 6.2831853;
    vec2 q = vec2(p.x * 0.42 + sin(drift) * 0.3, p.y * 1.9);
    float n = fbm(q + vec2(fbm(q * 0.6) * 0.8, 0.0));
    float veins = smoothstep(0.46, 0.78, n);
    float fine = valueNoise(vec2(p.x * 3.1 - sin(drift) * 0.2, p.y * 7.4 + cos(drift) * 0.25));
    return veins * 0.72 + fine * 0.28;
  }

  // 双层焦散细丝：ridged noise，输入坐标被涟漪梯度扰动 → 碎裂重组
  float causticFilaments(vec2 p, float t) {
    vec2 q1 = p * 4.4 + vec2(t * 0.085, -t * 0.055);
    float n1 = valueNoise(q1) + 0.5 * valueNoise(q1 * 2.07 + 7.3);
    float r1 = pow(clamp(1.0 - abs(2.0 * n1 - 1.0), 0.0, 1.0), 8.0);
    vec2 q2 = p * 6.2 - vec2(t * 0.07, t * 0.1);
    float n2 = valueNoise(q2 + 3.7) + 0.5 * valueNoise(q2 * 1.87 - 4.1);
    float r2 = pow(clamp(1.0 - abs(2.0 * n2 - 1.0), 0.0, 1.0), 11.0);
    return r1 * 0.62 + r2 * 0.5;
  }

  // ---- 水下淤泥世界：在泥面（世界 xz）上绘制淤泥、藕节与根 ----
  float sdSegment(vec2 p, vec2 a, vec2 b, out float t) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    t = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
    return length(pa - ba * t);
  }

  // 一段藕节：沿 a→b 的胖节链，节间收腰。返回实体遮罩；shade 圆柱明暗；rim 节缘。
  float rhizomeChain(vec2 q, vec2 a, vec2 b, float baseR, float nodes, out float shade, out float rim) {
    float t;
    float d = sdSegment(q, a, b, t);
    float seg = fract(t * nodes);
    float r = baseR * (0.56 + 0.44 * pow(max(sin(seg * 3.14159265), 0.0), 0.55)) * (0.86 + 0.14 * sin(t * 6.0 + 1.0));
    float body = smoothstep(r, r * 0.66, d);
    float k = clamp(d / max(r, 1e-3), 0.0, 1.0);
    shade = body * (0.40 + 0.60 * sqrt(max(0.0, 1.0 - k * k)));
    rim = exp(-pow((d - r) / max(r * 0.2, 1e-3), 2.0));
    return body;
  }

  // 五条细根：从主节链各节出发，朝镜头方向（+z）蜿蜒；泥醒时才被琥珀光描出来。
  float siltRoots(vec2 q, float t) {
    float acc = 0.0;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float ox = -0.56 + fi * 0.28 + 0.03 * sin(fi * 2.3);
      float oz = 0.37 - 0.444 * (ox + 0.82);
      float len = 0.56 + 0.16 * sin(fi * 1.7 + 0.5);
      float dz = q.y - oz;
      float drift = 0.14 * sin(fi * 1.9 + 0.3);
      float wave = 0.05 * sin(dz * 8.5 + fi * 2.1 + t * 0.22);
      float d = abs(q.x - (ox + drift * dz + wave));
      float fade = smoothstep(0.0, 0.07, dz) * (1.0 - smoothstep(len * 0.55, len, dz));
      acc += smoothstep(0.018, 0.004, d) * fade;
    }
    return clamp(acc, 0.0, 1.0);
  }

  // 荷梗的水下延伸：水线以下、泥面以上的竖直茎（与视线做圆柱求交）。
  // 返回遮罩；along 为沿茎的深度（0 = 泥里，1 = 水线）。
  float underwaterStalk(vec3 ro, vec3 rd, out float along, out float shade) {
    along = 0.0;
    shade = 0.0;
    float s0 = -dot(ro.xz, rd.xz) / max(dot(rd.xz, rd.xz), 1e-5);
    if (s0 <= 0.0) return 0.0;
    float depth = -rd.y * s0;
    if (depth < -0.03 || depth > uMudDepth + 0.03) return 0.0;
    vec2 hit = ro.xz + rd.xz * s0;
    float d = length(hit);
    along = clamp(depth / uMudDepth, 0.0, 1.0);
    float r = mix(0.062, 0.074, along);
    float mask = smoothstep(r, r * 0.55, d);
    float k = clamp(d / max(r, 1e-3), 0.0, 1.0);
    shade = sqrt(max(0.0, 1.0 - k * k));
    return mask;
  }

  // 水下视见：mp 为视线与泥面交点（世界 xz）；crest 为涟漪波峰强度；grad 为涟漪梯度；
  // ro / rd 为水面交点与折射后的视线（用来求荷梗的水下段）。
  // 输出 uwCol（经水体吸收后的泥下画面）与 amberOut（透水而出的琥珀暖光）。
  void underwaterView(vec2 mp, float clarity, float crest, vec2 grad, vec3 ro, vec3 rd, out vec3 uwCol, out vec3 amberOut) {
    // 淤泥床：沿 x 拉长的沉积垄 + 沉积斑 + 细砂（暗、哑、只在受光面透出暖赭）
    float dune = fbm(vec2(mp.x * 0.42 + 2.3, mp.y * 1.55));
    float ridge = dune + 0.2 * sin(mp.y * 2.4 + dune * 6.5 + mp.x * 0.8) + 0.07 * sin(mp.y * 9.5 + dune * 11.0);
    float crestMask = smoothstep(0.40, 0.78, ridge);
    float patchN = fbm(mp * 0.9 + 7.1);
    vec3 mud = mix(uMudDeep, uMudSilt, crestMask * (0.26 + 0.34 * patchN));
    float sand = valueNoise(mp * 38.0);
    mud *= 0.80 + 0.32 * sand;
    // 没有天光时泥是暗的（只留底暖）
    float beamLit = clamp(uBeamEnergy, 0.0, 1.0);
    mud *= 0.42 + 0.58 * beamLit;

    // 藕节：主节链穿过荷梗入泥点 (0,0)，两条侧节（画胖，抵消掠射角透视压缩）
    float sA; float rA;
    float sB; float rB;
    float sC; float rC;
    float bodyA = rhizomeChain(mp, vec2(-0.82, 0.37), vec2(0.98, -0.43), 0.24, 4.0, sA, rA);
    float bodyB = rhizomeChain(mp, vec2(-0.30, 0.13), vec2(-0.80, -0.34), 0.155, 3.0, sB, rB);
    float bodyC = rhizomeChain(mp, vec2(0.48, -0.21), vec2(0.86, 0.23), 0.15, 3.0, sC, rC);
    float body = max(bodyA, max(bodyB, bodyC));
    float shade = max(sA, max(sB, sC));
    float rim = max(rA, max(rB, rC));

    // 根须
    float roots = siltRoots(mp, uTime);

    // 焦散落到泥面：与水面同一套细丝，被涟漪梯度扰动（只落在泥面受光池内）
    float fil = causticFilaments(mp * 0.85 + grad * 0.6 + 11.0, uTime);
    float poolMud = exp(-pow((mp.x - 0.05) / 1.5, 2.0)) * exp(-pow(mp.y / 1.15, 2.0));
    float causticMud = fil * uCausticGrow * (0.25 + 0.75 * beamLit) * (0.22 + 0.78 * poolMud);

    // 泥的暖：底暖常驻，泥醒时沿节身扩散；没有天光时藕节靠泥的暖微微可见
    float warm = uMudPulse * 0.55 + uMudWake * 0.95;
    float amberNear = max(shade, max(rim * 0.8, roots * 0.5));
    float lit = 0.08 + 0.42 * beamLit * (0.35 + 0.65 * clarity) + 0.44 * warm;

    // 沉积烟（泥醒时被涟漪搅起）与细砂微粒
    float plume = smoothstep(0.46, 0.86, fbm(mp * 1.35 + vec2(uTime * 0.035, 0.0)));
    float motes = smoothstep(0.95, 0.998, valueNoise(mp * 26.0 + vec2(uTime * 0.05, -uTime * 0.03)));

    vec3 col = mud;
    // 藕节：赭石底 + 圆柱明暗 + 细砂质感（受光才亮；混一点泥色，避免读成发光的黄棒）
    vec3 rhiz = mix(uMudSilt, uRhizomeColor, 0.78) * (0.26 + 0.58 * shade) * (0.72 + 0.28 * sand) * lit;
    col = mix(col, rhiz, body * 0.92);
    // 根须
    col = mix(col, uRootColor * (0.5 + 0.32 * sand) * lit, roots * 0.68);
    // 泥雾：偏灰的沉积烟，不是橙色雾
    col = mix(col, mix(uMudSilt, uMudAmber, 0.16) * (0.5 + 0.45 * plume) * (0.4 + 0.6 * beamLit), plume * (0.05 + 0.13 * uMudWake));
    // 水下焦散落在泥与藕上
    col += uCausticColor * causticMud * (0.12 + 0.32 * body + 0.16 * roots);
    // 涟漪波峰把天光聚成亮环，扫过泥面与藕节
    float ring = crest * (0.16 + 1.05 * body + 0.32 * rim + 0.32 * roots);
    col += mix(uBeamColor, uMudAmber, 0.3) * ring * (0.2 + 0.8 * uMudWake);
    // 沉积微粒
    col += mix(uMudAmber, uBeamColor, 0.55) * motes * (0.3 + 0.7 * uMudWake) * 0.5;
    // 藕节周围泥面的一圈极淡暖晕
    float halo = exp(-length(mp - vec2(0.08, 0.02)) * 1.5);
    col += uMudAmber * halo * 0.045 * warm;

    // 荷梗的水下段：从水线继续向下、没入泥里的藕节（与视线做圆柱求交）
    float stalkAlong; float stalkShade;
    float stalk = underwaterStalk(ro, rd, stalkAlong, stalkShade);
    if (stalk > 0.001) {
      vec3 stalkCol = mix(uStalkColor * 0.20, uStalkColor * 0.46, 1.0 - stalkAlong) * (0.5 + 0.5 * stalkShade) * (0.5 + 0.5 * lit);
      // 泥的暖沿梗往上爬；水线上的冷光从上面来
      stalkCol += uMudAmber * (1.0 - stalkAlong) * warm * 0.07;
      stalkCol += uBeamColor * (0.02 + 0.05 * stalkAlong) * beamLit;
      col = mix(col, stalkCol, stalk * 0.96);
    }

    // 琥珀暖光：从藕节与泥里透出来（由 main 叠加到水面之上，不被水体吸收吃掉）
    amberOut = uMudAmber * (amberNear * 0.11 + 0.012 + crest * 0.12 + halo * 0.012) * warm;

    // 水的吸收：越浑越偏冷暗
    vec3 absorb = mix(vec3(0.34, 0.46, 0.54), vec3(0.92, 0.95, 1.0), clarity);
    uwCol = col * absorb;
  }

  void main() {
    vec2 p = vWorld.xz;
    float camDist = length(vWorld - cameraPosition);
    vec3 V = normalize(cameraPosition - vWorld);

    // ---- 涟漪高度场与梯度（有限差分）----
    float crest = 0.0;
    float hC = rippleHeight(p, crest);
    float cR = 0.0;
    float cL = 0.0;
    float cU = 0.0;
    float cD = 0.0;
    float eps = 0.035;
    float hR = rippleHeight(p + vec2(eps, 0.0), cR);
    float hL = rippleHeight(p - vec2(eps, 0.0), cL);
    float hU = rippleHeight(p + vec2(0.0, eps), cU);
    float hD = rippleHeight(p - vec2(0.0, eps), cD);
    vec2 grad = vec2(hR - hL, hU - hD) / (2.0 * eps);
    crest = max(crest, max(max(cR, cL), max(cU, cD)));

    // 水面法线：涟漪梯度 + 墨纹微扰
    float veins = inkVeins(p);
    vec2 veinGrad = vec2(veins - inkVeins(p + vec2(eps, 0.0)), veins - inkVeins(p + vec2(0.0, eps))) / eps;
    vec2 surfGrad = grad * 0.42 + veinGrad * 0.006;
    vec3 N = normalize(vec3(-surfGrad.x, 1.0, -surfGrad.y));

    // ---- 基础墨色：近处浓墨、远处沉雾暗蓝 ----
    float far = smoothstep(6.0, 34.0, camDist);
    vec3 base = mix(uDeepColor, uShallowColor, veins * 0.4 + far * 0.22);
    // 方向性墨纹的明暗层次（不抢主体，只让暗部有呼吸）
    base *= 0.6 + 0.52 * veins;

    // ---- 掠射反光：视线越贴水面越亮，远处接住天幕的冷灰蓝；法线扰动出波光 ----
    float grazing = pow(1.0 - clamp(V.y, 0.0, 1.0), 4.0);
    float reflRipple = 0.5 + 0.5 * fbm(p * 1.4 + vec2(veins * 2.0, 0.0));
    float nShade = clamp(1.0 + dot(N.xz, vec2(0.85, 0.45)) * 1.5, 0.25, 1.9);
    vec3 skyRefl = mix(uShallowColor * 1.1, uSkyColor, smoothstep(0.0, 0.85, far));
    base = mix(base, skyRefl, clamp(grazing * reflRipple * nShade * 0.68, 0.0, 0.75));

    // ---- 天光受光池：冷青反光沿光束方向落在水面，被涟漪法线切成明暗带 ----
    float poolMask = exp(-pow((p.x - uLightPool.x) / max(uLightPool.z, 0.05), 2.0));
    poolMask *= exp(-pow((p.y - uLightPool.z) / 2.6, 2.0));
    float poolBroken = poolMask * (0.3 + 0.7 * smoothstep(0.25, 0.85, fbm(p * vec2(2.2, 1.1) + vec2(sin(uProgress * 6.2831853) * 0.4, 0.0))));
    float poolMod = clamp(0.55 + dot(N.xz, vec2(-0.75, -0.35)) * 2.6, 0.1, 1.9);
    vec3 col = base;
    col += uBeamColor * poolBroken * poolMod * (0.05 + 0.2 * uBeamEnergy);

    // ---- 水下视见：透过近处水面看见淤泥床、藕节与根（近清远浊、天光越强越清）----
    float clarity = (1.0 - smoothstep(2.7, 6.6, camDist)) * uMudClarity;
    float uwVis = clarity * (0.32 + 0.68 * clamp(uBeamEnergy, 0.0, 1.0));
    if (uwVis > 0.003) {
      // 视线被涟漪法线折射后继续向下，与泥面 y = -uMudDepth 相交
      vec3 rd = normalize(-V + vec3(N.x, 0.0, N.z) * 0.85);
      float tHit = uMudDepth / max(-rd.y, 0.05);
      vec2 mp = vWorld.xz + rd.xz * min(tHit, 18.0);
      vec3 uwCol;
      vec3 amberOut;
      underwaterView(mp, clarity, crest, grad, vWorld, rd, uwCol, amberOut);
      // 留一点水面的墨色透在上面：水下画面不是贴图，是隔着水看见的
      col = mix(col, uwCol, clamp(uwVis * 0.86, 0.0, 0.86));
      // 泥的暖光透水而出：即使清晰度很低（墨寂段），琥珀微光也能被看见
      col += amberOut * (0.40 + 0.60 * clarity);
    }

    // ---- 天光镜面：波面朝向半程向量时闪出冷青高光（涟漪波峰的主要可读线索）----
    vec3 L = normalize(uLightDir);
    vec3 Hh = normalize(L + V);
    float nh = max(dot(N, Hh), 0.0);
    float specTight = pow(nh, 30.0);
    float specBroad = pow(nh, 7.0);
    col += uBeamColor * (specTight * 0.75 + specBroad * 0.12) * (0.15 + 0.85 * uBeamEnergy) * (0.3 + 0.7 * poolMask);

    // ---- 水下倒影残线：花体在水面下的淡青倒影柱，被涟漪拉长错位 ----
    vec2 rp = p - uFoot.xy;
    float towardCam = rp.y; // 世界 z 越大越靠近镜头
    float wobble = grad.x * 4.2 + (fbm(vec2(p.y * 1.6 + uTime * 0.05, 1.7)) - 0.5) * 0.5;
    float reflX = rp.x + wobble;
    float column = exp(-pow(reflX / 0.5, 2.0));
    float along = smoothstep(-0.1, 0.35, towardCam) * exp(-max(towardCam, 0.0) * 0.62);
    // 竖向残线：被水纹切成断续的丝
    float strand = smoothstep(0.32, 0.72, fbm(vec2(reflX * 9.0, towardCam * 1.3 - uTime * 0.04)));
    float reflection = column * along * (0.35 + 0.65 * strand);
    // 水下倒影残线：花体在水面下的淡青倒影柱（现在水下有真实荷梗，压淡一点让梗读出来）
    col += mix(uBeamColor, uCoreColor, 0.22) * reflection * uReflectionGain * (0.2 + 0.8 * uBeamEnergy) * 0.28;

    // ---- 花托遮罩 + 毛细弯月面 ----
    float footDist = length(rp);
    float footR = uFoot.z;
    // 花脚下方被花体挡住的水面压暗（遮罩）
    float footMask = smoothstep(footR * 0.62, footR * 1.15, footDist);
    col *= mix(0.3, 1.0, footMask);
    // 弯月面：贴花脚的一圈细亮弧，被水纹与涟漪打散，朝向天光的一侧更亮
    float menRing = footDist - footR * 1.04;
    float men = exp(-(menRing * menRing) / 0.0012);
    float menWave = 0.4 + 0.6 * smoothstep(0.2, 0.85, fbm(p * 5.5 + 2.3));
    float menFacing = 0.3 + 0.7 * smoothstep(-0.2, 0.9, -normalize(rp + vec2(1e-4)).x * 0.5 + 0.5);
    col += mix(uBeamColor, vec3(1.0), 0.3) * men * menWave * menFacing * (0.1 + 0.55 * uBeamEnergy) * (0.55 + 0.45 * crest);

    // ---- 双层焦散细丝：散点 → 细丝，被涟漪打碎重组；只落在受光池与花脚近旁 ----
    float poolCaustic = exp(-pow((p.x - uLightPool.x) / 1.9, 2.0)) * exp(-pow((p.y - uLightPool.z) / 1.6, 2.0));
    float footCaustic = exp(-footDist * 1.05) * 0.85;
    float causticMask = clamp(poolCaustic + footCaustic, 0.0, 1.0);
    // 涟漪梯度扰动采样坐标 → 细丝随波碎裂、重组
    vec2 cp = p + grad * 1.6;
    float filaments = causticFilaments(cp, uTime);
    // 早期是散点，随 uCausticGrow 聚成细丝
    float dots = pow(valueNoise(p * 9.0 + vec2(uTime * 0.07, -uTime * 0.05)), 6.0) * 1.8;
    float caustic = mix(dots, filaments, smoothstep(0.0, 1.0, uCausticGrow));
    // 涟漪波谷处焦散断开
    caustic *= smoothstep(-0.3, 0.3, hC);
    col += uCausticColor * caustic * causticMask * (0.08 + 0.34 * uBeamEnergy) * (0.3 + 0.7 * uCausticGrow) * 0.9;

    // ---- 涟漪波峰高光 + 露珠微光（瞬时星点）----
    float crestEnv = clamp(crest * 2.4, 0.0, 1.6);
    col += uBeamColor * crestEnv * (0.03 + 0.16 * uBeamEnergy) * (0.35 + 0.65 * poolMask);
    // 露珠微光：连续的软噪点闪烁（不用离散格点，避免近景出现方块）
    float tw = valueNoise(p * 11.0 + vec2(floor(uTime * 4.0) * 0.61, floor(uTime * 4.0) * 0.37));
    float twinkle = smoothstep(0.82, 0.99, tw) * (0.6 + 0.4 * sin(uTime * 7.0 + p.x * 13.0));
    float glint = twinkle * crestEnv * (0.35 + 0.65 * poolMask) * uBeamEnergy;
    col += mix(uBeamColor, vec3(1.0), 0.4) * glint * 0.9;

    // ---- 暖芯在水面的微弱反光（克制，只在花脚附近）----
    float corePool = exp(-footDist * 2.2) * (0.6 + 0.4 * veins);
    col += uCoreColor * corePool * uCoreEnergy * 0.07;

    // ---- 远处融进天幕雾色（地平线处不出现硬边）----
    float horizon = smoothstep(22.0, 52.0, camDist);
    col = mix(col, uSkyColor, horizon * 0.88);

    // 圆盘边缘淡出到天幕色（水面半径之外不露黑）
    float edge = smoothstep(uRadius, uRadius * 0.82, length(p));
    col = mix(uSkyColor, col, edge);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createInkWater(options: InkWaterOptions): InkWaterLayer {
  const radius = options.radius ?? 70;
  const ripples: THREE.Vector4[] = [];
  for (let i = 0; i < INK_WATER_MAX_RIPPLES; i += 1) {
    const ev = options.ripples[i];
    ripples.push(
      ev ? new THREE.Vector4(ev.x, ev.z, ev.birth, ev.amplitude) : new THREE.Vector4(0, 0, 0, 0),
    );
  }
  const shape = new THREE.Vector4(
    options.ripples[0]?.speed ?? 0.62,
    options.ripples[0]?.width ?? 0.16,
    options.ripples[0]?.life ?? 6.5,
    0,
  );
  const light = options.lightDirection ?? [-0.53, 0.848, -0.14];
  const mud = options.mud ?? {};

  const uniforms = {
    uDeepColor: { value: new THREE.Color(options.deepColor) },
    uShallowColor: { value: new THREE.Color(options.shallowColor) },
    uSkyColor: { value: new THREE.Color(options.skyColor) },
    uCausticColor: { value: new THREE.Color(options.causticColor) },
    uBeamColor: { value: new THREE.Color(options.beamColor) },
    uCoreColor: { value: new THREE.Color(options.coreColor) },
    uLightDir: { value: new THREE.Vector3(light[0], light[1], light[2]).normalize() },
    uBeamEnergy: { value: 0.3 },
    uCoreEnergy: { value: 0.3 },
    uRippleGain: { value: 1 },
    uCausticGrow: { value: 0 },
    uReflectionGain: { value: 0 },
    uTime: { value: 0 },
    uProgress: { value: 0 },
    uDuration: { value: options.duration },
    uRadius: { value: radius },
    uFoot: { value: new THREE.Vector3(options.foot.x, options.foot.z, options.foot.radius) },
    uLightPool: {
      value: new THREE.Vector3(options.lightPool.x, options.lightPool.z, options.lightPool.halfWidth),
    },
    uRipples: { value: ripples },
    uRippleShape: { value: shape },
    // 水下淤泥世界：默认墨褐 + 赭石藕节 + 琥珀暖
    uMudDeep: { value: new THREE.Color(mud.mudDeepColor ?? '#0a0f10') },
    uMudSilt: { value: new THREE.Color(mud.siltColor ?? '#2b2a22') },
    uRhizomeColor: { value: new THREE.Color(mud.rhizomeColor ?? '#b98a5e') },
    uRootColor: { value: new THREE.Color(mud.rootColor ?? '#7a6248') },
    uMudAmber: { value: new THREE.Color(mud.amberColor ?? '#ffb66c') },
    uStalkColor: { value: new THREE.Color(mud.stalkColor ?? '#607a6c') },
    uMudWake: { value: 0 },
    uMudPulse: { value: 0.3 },
    uMudDepth: { value: 0.95 },
    uMudClarity: { value: 1 },
  };

  const geometry = new THREE.CircleGeometry(radius, 96);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'ink-water';
  mesh.position.y = options.waterY;
  mesh.frustumCulled = false;

  return {
    object: mesh,
    update({ elapsed, progress }) {
      // 天光/暖芯/涟漪强度由场景通过 setter 驱动（各有独立包络），这里只推进时间
      uniforms.uTime.value = elapsed;
      uniforms.uProgress.value = progress;
    },
    setBeamEnergy(value) {
      uniforms.uBeamEnergy.value = value;
    },
    setCoreEnergy(value) {
      uniforms.uCoreEnergy.value = value;
    },
    setRippleGain(value) {
      uniforms.uRippleGain.value = value;
    },
    setCausticGrow(value) {
      uniforms.uCausticGrow.value = value;
    },
    setReflectionGain(value) {
      uniforms.uReflectionGain.value = value;
    },
    setMudPulse(value) {
      uniforms.uMudPulse.value = value;
    },
    setMudWake(value) {
      uniforms.uMudWake.value = value;
    },
    setMudClarity(value) {
      uniforms.uMudClarity.value = value;
    },
    setPalette(colors) {
      if (colors.deepColor) uniforms.uDeepColor.value.set(colors.deepColor);
      if (colors.shallowColor) uniforms.uShallowColor.value.set(colors.shallowColor);
      if (colors.skyColor) uniforms.uSkyColor.value.set(colors.skyColor);
      if (colors.causticColor) uniforms.uCausticColor.value.set(colors.causticColor);
      if (colors.beamColor) uniforms.uBeamColor.value.set(colors.beamColor);
      if (colors.coreColor) uniforms.uCoreColor.value.set(colors.coreColor);
      if (colors.mudDeepColor) uniforms.uMudDeep.value.set(colors.mudDeepColor);
      if (colors.siltColor) uniforms.uMudSilt.value.set(colors.siltColor);
      if (colors.rhizomeColor) uniforms.uRhizomeColor.value.set(colors.rhizomeColor);
      if (colors.rootColor) uniforms.uRootColor.value.set(colors.rootColor);
      if (colors.amberColor) uniforms.uMudAmber.value.set(colors.amberColor);
      if (colors.stalkColor) uniforms.uStalkColor.value.set(colors.stalkColor);
    },
    setColor(color) {
      uniforms.uSkyColor.value.set(color as THREE.ColorRepresentation);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

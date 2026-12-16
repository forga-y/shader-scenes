import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 水面层：一张水平放置的圆形面片 + 低频涟漪高光 + 周期扩散的涟漪环。
 *
 * 它只负责三件事：
 *   1. 给画面一条符合透视的地平线（水平面片在远处自然收成柔和界线）；
 *   2. 在 `poolCenter` 周围铺一层极淡的池光与细碎波纹（静水可读）；
 *   3. 以 `progress` 驱动同心涟漪环（整数倍频，循环无缝、seek 不跳）。
 *
 * 可选的两层"水平面"读法（v5 加入，默认关闭，旧调用方行为不变）：
 *   - `shore`：贴着主体岸线的一圈柔光（水线外亮、往外散），让"主体坐在水上"成立；
 *   - `sheen`：掠射光泽——视线越贴近水面越亮，远处水面像镜子一样接住夜色，
 *     水平面由此在低机位远景里可读。
 *
 * 倒影不在这里：镜像倒影是 `waterMirror` 图层的事。
 * 水面层不认识主体，可以被任何"有水的夜景"复用（牡丹水盆、梅雨水面、记忆之树）。
 */

export interface WaterShoreOptions {
  /** 岸线基准半径（世界单位） */
  radius: number;
  /** 环岸光晕向外衰减的宽度，默认 0.85 */
  width?: number;
  /**
   * 是否叠加与 `scenes/memory-tree/ground.ts` 同系数的岸线起伏
   * （三个谐波：3/5/9 次，幅度 0.13/0.08/0.05），让光晕贴住不规则洲岸。
   * 默认 false：光晕按正圆计算。
   */
  wobble?: boolean;
}

export interface WaterSurfaceOptions {
  color: number | string;
  /** 水面世界高度 */
  waterY: number;
  /** 水面圆盘半径（世界单位） */
  radius?: number;
  /** 涟漪环数量（0 关闭），默认 3 */
  ripples?: number;
  /** 池光中心（世界 xz），默认原点（主体脚下） */
  poolCenter?: [number, number];
  /** 池光衰减：越大越集中，默认 0.22 */
  poolFalloff?: number;
  /** 水面波纹的横向拉伸：>1 沿 x 拉长，默认 1 */
  stretch?: number;
  /** 环岸光晕（默认关闭） */
  shore?: WaterShoreOptions;
  /** 掠射光泽强度 0..1（默认 0） */
  sheen?: number;
  name?: string;
}

export interface WaterSurfaceUniforms extends Record<string, THREE.IUniform> {
  uColor: THREE.IUniform<THREE.Color>;
  uEnergy: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uProgress: THREE.IUniform<number>;
  uRadius: THREE.IUniform<number>;
  uRipples: THREE.IUniform<number>;
  uPool: THREE.IUniform<THREE.Vector2>;
  uPoolFalloff: THREE.IUniform<number>;
  uStretch: THREE.IUniform<number>;
  /** x = 岸线半径（0 = 关闭环岸光晕），y = 光晕宽度，z = 岸线起伏开关（0/1） */
  uShore: THREE.IUniform<THREE.Vector3>;
  uSheen: THREE.IUniform<number>;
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
  uniform vec3 uColor;
  uniform float uEnergy;
  uniform float uTime;
  uniform float uProgress;
  uniform float uRadius;
  uniform float uRipples;
  uniform vec2 uPool;
  uniform float uPoolFalloff;
  uniform float uStretch;
  uniform vec3 uShore;
  uniform float uSheen;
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

  // 周期涟漪环：每圈沿 progress 以整数倍频扩散，环半径与透明度随相位衰减。
  // 用解析相位而不是累加状态，所以拖时间轴 / 循环回绕都不会跳。
  float rippleRings(vec2 p) {
    float sum = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      if (fi >= uRipples) break;
      vec2 c = uPool + vec2(cos(fi * 2.1 + 0.7), sin(fi * 2.1 + 0.7)) * (0.55 + 0.4 * fi);
      float phase = fract(uProgress * 2.0 + fi * 0.37);
      float rr = phase * 3.6;
      float d = length(p - c) - rr;
      float ring = exp(-pow(d / 0.12, 2.0)) + 0.5 * exp(-pow((d + 0.24) / 0.16, 2.0));
      sum += ring * pow(1.0 - phase, 1.7) * smoothstep(0.0, 0.08, phase);
    }
    return sum;
  }

  void main() {
    // p.x = 世界 x，p.y = 世界 z（水平面）；z 方向压缩即沿 x 拉长水纹
    vec2 p = vWorld.xz;
    vec2 rel = p - uPool;
    float r = length(rel);
    float edge = smoothstep(uRadius, uRadius * 0.45, length(p));
    // 主体脚下一汪冷色微光
    float pool = exp(-r * r * uPoolFalloff);

    // 低频横向水纹：两层值噪声叠出细碎高光（先算，环岸光晕与掠射光泽都要被它打散）
    float n1 = valueNoise(vec2(p.x * 0.9, p.y * 2.8 * uStretch + uTime * 0.16));
    float n2 = valueNoise(vec2(p.x * 2.4 + 11.3, p.y * 6.1 * uStretch - uTime * 0.11));
    float ripple = n1 * 0.62 + n2 * 0.38;
    // 水纹起伏：0..1，光晕/光泽都乘它，才像随波明灭的水光而不是一圈均匀的霓虹
    float waveMod = smoothstep(0.28, 0.86, ripple);

    // 环岸光晕：贴着岸线的一圈柔光，水线外最亮、向外衰减。
    // 岸线起伏与 ground.ts 的 shoreline 同系数（三谐波），光晕才贴得住不规则洲岸。
    float halo = 0.0;
    if (uShore.x > 0.0) {
      float a = atan(rel.y, rel.x);
      float wobble = mix(
        1.0,
        1.0 + 0.13 * sin(a * 3.0 + 0.7) + 0.08 * sin(a * 5.0 + 2.1) + 0.05 * sin(a * 9.0 + 4.0),
        uShore.z
      );
      float shoreR = uShore.x * wobble;
      float d = r - shoreR;
      // 岸线以内（d < 0）快速收掉：那片水面本来就被洲体挡住
      halo = exp(-max(d, 0.0) / max(uShore.y, 0.001)) * smoothstep(-0.30, 0.04, d);
      // 被水纹打散 + 向洲后方（-z 远侧）略偏重：光从远处来，洲前的水面只是余波
      halo *= (0.42 + 0.58 * waveMod) * (0.72 + 0.28 * smoothstep(0.6, -0.6, normalize(rel + vec2(1e-4)).y));
      // 贴近镜头的水线淡出：这是"看过去"的一层水光，不是岸边装了一圈霓虹灯管。
      // 微距机位里岸线离镜头不到 2 个单位，不淡出就会在画幅角落切出一块亮青色楔形。
      halo *= smoothstep(1.4, 3.6, distance(cameraPosition, vWorld));
    }

    // 掠射光泽：视线越贴近水面越亮，远处水面像镜子一样接住夜色（水平面由此可读）。
    // 同样被水纹打散、并随距离衰减，低机位时不会把整片远水刷成一面平墙。
    vec3 V = normalize(cameraPosition - vWorld);
    float grazing = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.5);
    float sheen = grazing * uSheen * (0.22 + 0.78 * smoothstep(1.6, 6.5, r)) * (0.45 + 0.55 * waveMod);

    float glints = smoothstep(0.58, 0.93, ripple) * exp(-r * 0.26);
    // 涟漪环被水纹打碎：真实水面的波纹只在迎光的一侧反光，
    // 一整圈均匀的亮线在俯视机位下会读成"画上去的椭圆"。
    float ringGlint = 0.40 + 0.60 * waveMod;
    float rings = rippleRings(p) * exp(-r * 0.36) * uRipples * 0.30 * ringGlint;

    float light = pool * 0.24 + halo * 0.34 + glints * 0.28 + rings * 0.15 + sheen * 0.18;
    // 镜头脚下的一小片水：掠射光泽与池光在这里只会变成画幅角落的一块亮斑
    // （竖屏微距机位最明显），按距离压到几乎不可见。
    float nearFade = smoothstep(1.5, 4.2, distance(cameraPosition, vWorld));
    float a = light * edge * uEnergy * nearFade;
    vec3 sheenTint = mix(uColor, vec3(0.50, 0.68, 0.78), 0.35);
    vec3 col = uColor * (0.40 + 0.20 * halo + 0.18 * pool)
             + vec3(0.05, 0.08, 0.11) * glints
             + uColor * rings * 0.55
             + sheenTint * sheen * 0.34;
    gl_FragColor = vec4(col, a);
  }
`;

export function createWaterSurface(options: WaterSurfaceOptions): EffectLayer<THREE.Mesh> {
  const radius = options.radius ?? 16;
  const shore = options.shore;
  const uniforms: WaterSurfaceUniforms = {
    uColor: { value: new THREE.Color(options.color) },
    uEnergy: { value: 1 },
    uTime: { value: 0 },
    uProgress: { value: 0 },
    uRadius: { value: radius },
    uRipples: { value: options.ripples ?? 3 },
    uPool: { value: new THREE.Vector2(...(options.poolCenter ?? [0, 0])) },
    uPoolFalloff: { value: options.poolFalloff ?? 0.22 },
    uStretch: { value: options.stretch ?? 1 },
    uShore: {
      value: new THREE.Vector3(
        shore ? shore.radius : 0,
        shore?.width ?? 0.85,
        shore?.wobble ? 1 : 0,
      ),
    },
    uSheen: { value: options.sheen ?? 0 },
  };
  const geometry = new THREE.CircleGeometry(radius, 72);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'water-surface';
  mesh.position.y = options.waterY;
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;

  return {
    object: mesh,
    update({ elapsed, progress, energy }) {
      uniforms.uTime.value = elapsed;
      uniforms.uProgress.value = progress;
      uniforms.uEnergy.value = energy ?? 1;
    },
    setColor(color) {
      uniforms.uColor.value.set(color as THREE.ColorRepresentation);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

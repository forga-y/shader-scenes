import * as THREE from 'three';

/**
 * 冻面（冷玻璃）着色器：深蓝玻璃底 + 成簇冷凝水珠 + 从冷边 / 划痕羽化推进的凝华膜。
 *
 * 关键约束：
 * - 凝华前缘是羽状、受噪声打断的实心渐显，绝不画平滑等值圆环（会被读成水渍 / 地形图）；
 * - 中央与主体霜枝附近留通透区，让贴面晶膜衬在深冷玻璃上，而不是被霜膜糊住；
 * - 水珠沿冷边与成核点成簇，不撒成均匀星空；
 * - 霜针 / 晶粒按像素足迹淡出，微距清晰、拉远不闪烁。
 * 全部颜色在线性工作空间计算。
 */

export interface FrostPanePalette {
  ice: string;
  silver: string;
  frost: string;
  deep: string;
  mist: string;
  warm: string;
}

export interface FrostPaneUniforms extends Record<string, THREE.IUniform> {
  uProgress: THREE.IUniform<number>;
  uDawn: THREE.IUniform<number>;
  uFrostAmt: THREE.IUniform<number>;
  uRadius: THREE.IUniform<number>;
  uFogDensity: THREE.IUniform<number>;
  uHero: THREE.IUniform<THREE.Vector2>;
  uSeeds: THREE.IUniform<THREE.Vector4[]>;
  uSeedCount: THREE.IUniform<number>;
  uKeyDir: THREE.IUniform<THREE.Vector3>;
  uWarmDir: THREE.IUniform<THREE.Vector3>;
  uIce: THREE.IUniform<THREE.Color>;
  uSilver: THREE.IUniform<THREE.Color>;
  uFrost: THREE.IUniform<THREE.Color>;
  uDeep: THREE.IUniform<THREE.Color>;
  uMist: THREE.IUniform<THREE.Color>;
  uWarm: THREE.IUniform<THREE.Color>;
}

export const PANE_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vPlane;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPos = world.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vPlane = world.xy;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const PANE_FRAGMENT = /* glsl */ `
  uniform float uProgress;
  uniform float uDawn;
  uniform float uFrostAmt;
  uniform float uRadius;
  uniform float uFogDensity;
  uniform vec2 uHero;
  uniform vec4 uSeeds[12];
  uniform float uSeedCount;
  uniform vec3 uKeyDir;
  uniform vec3 uWarmDir;
  uniform vec3 uIce;
  uniform vec3 uSilver;
  uniform vec3 uFrost;
  uniform vec3 uDeep;
  uniform vec3 uMist;
  uniform vec3 uWarm;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vPlane;

  float fpHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float fpNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = fpHash(i);
    float b = fpHash(i + vec2(1.0, 0.0));
    float c = fpHash(i + vec2(0.0, 1.0));
    float d = fpHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fpFbm(vec2 p) {
    return fpNoise(p) * 0.52
      + fpNoise(p * 2.03 + 3.7) * 0.28
      + fpNoise(p * 4.11 - 1.9) * 0.14
      + fpNoise(p * 8.3 + 5.3) * 0.06;
  }

  /** 冷边与成核点附近的成簇权重（避免水珠均匀撒满全屏） */
  float coldCluster(vec2 p) {
    float edge = smoothstep(1.1, 4.8, length(p));
    float seedBias = 0.0;
    for (int i = 0; i < 12; i++) {
      if (float(i) >= uSeedCount) break;
      vec2 d = p - uSeeds[i].xy;
      seedBias = max(seedBias, exp(-dot(d, d) / 0.9));
    }
    float cluster = smoothstep(0.4, 0.68, fpNoise(p * 2.2 + vec2(1.9, 4.3)));
    return clamp(cluster * (0.25 + 0.75 * edge + 0.45 * seedBias), 0.0, 1.0);
  }

  /** 一层冷凝水珠：返回 (珠体遮罩, 高光, 下缘折射亮边) */
  vec3 beadLayer(vec2 p, float cell, float scale, float px, float threshold, float seed) {
    float vis = 1.0 - smoothstep(0.02, 0.08, px / cell);
    if (vis <= 0.001) return vec3(0.0);
    vec2 g = p / cell;
    vec2 id = floor(g);
    vec2 f = fract(g);
    float exist = step(threshold, fpHash(id + seed));
    if (exist < 0.5) return vec3(0.0);
    vec2 c = vec2(0.3 + 0.4 * fpHash(id + seed + 1.7), 0.3 + 0.4 * fpHash(id + seed + 5.1));
    float r = (0.09 + 0.1 * fpHash(id + seed + 9.7)) * scale;
    vec2 d = f - c;
    float dist = length(d);
    float aa = max(px / cell, 0.0015);
    float mask = smoothstep(r + aa, r - aa, dist) * vis;
    if (mask <= 0.001) return vec3(0.0);
    mask *= coldCluster(p);
    if (mask <= 0.001) return vec3(0.0);
    vec2 hp = d - vec2(-0.34, -0.38) * r;
    float hl = exp(-dot(hp, hp) / max(r * r * 0.026, 1e-6));
    float rimB = smoothstep(r * 0.55, r * 0.92, dist) * smoothstep(r, r * 0.9, dist);
    return vec3(mask, hl * mask, rimB * mask);
  }

  /** 稀疏的短直划痕：每格一条随机取向的线段，绝不用 noise 等值线（等值线会闭合成等高线环） */
  float scratchLayer(vec2 p, float cell, float px) {
    vec2 g = p / cell;
    vec2 id = floor(g);
    float h = fpHash(id + vec2(9.0, 1.0));
    if (h < 0.86) return 0.0;
    vec2 f = fract(g);
    float ang = (fpHash(id + vec2(2.1, 6.7)) - 0.5) * 1.7 + 0.35;
    vec2 dir = vec2(cos(ang), sin(ang));
    vec2 rel = f - vec2(
      0.2 + 0.6 * fpHash(id + vec2(4.3, 1.9)),
      0.2 + 0.6 * fpHash(id + vec2(7.1, 3.3))
    );
    float along = dot(rel, dir);
    float across = dot(rel, vec2(-dir.y, dir.x));
    float halfLen = 0.14 + 0.22 * fpHash(id + vec2(5.7, 8.1));
    float w = max(px / cell, 0.0035);
    float line = (1.0 - smoothstep(0.0, w, abs(across)))
      * (1.0 - smoothstep(halfLen * 0.65, halfLen, abs(along)));
    return line;
  }

  /**
   * 基底凝华场：冷边 / 划痕种子按各自出生时刻向内羽化推进。
   * 前缘用强噪声域扭曲 + 宽软化，绝无平滑等值圆环（会被读成水渍 / 等高线）。
   */
  float substrateFrost(vec2 p, float px) {
    float field = 0.0;
    // 全局域扭曲：把同心距离场打散成有机霜斑，破坏任何环状轮廓
    vec2 warp = vec2(
      fpFbm(p * 1.1 + vec2(2.3, 7.1)),
      fpFbm(p * 1.1 + vec2(8.7, 1.9))
    ) - 0.5;
    vec2 q = p + warp * 1.35;
    for (int i = 0; i < 12; i++) {
      if (float(i) >= uSeedCount) break;
      vec4 s = uSeeds[i];
      vec2 v = q - s.xy;
      float r = length(v);
      float a = atan(v.y, v.x);
      float phase = s.w * 1.7 + float(i) * 0.83;
      float span = 0.28 + 0.07 * s.w;
      float age = clamp((uProgress - s.z) / span, 0.0, 1.0);
      if (age <= 0.0) continue;
      // 六向指状前缘 + 高频噪声打断，过渡带很宽，读成羽状霜斑而非环
      float ray = 0.55 + 0.45 * pow(abs(cos(3.0 * a + phase)), 5.0);
      float breakup = 0.62 + 0.62 * fpFbm(vec2(a * 4.0 + phase, r * 3.2));
      float front = s.w * age * ray * breakup;
      float inside = smoothstep(front + 0.35, front - 0.65, r);
      float veinNoise = fpNoise(vec2(r * 44.0, a * 11.0 + phase));
      float vein = smoothstep(0.5, 0.88, veinNoise) * (1.0 - smoothstep(0.2, 0.7, px * 44.0));
      field = max(field, inside * (0.3 + 0.7 * vein));
    }
    return clamp(field, 0.0, 1.0);
  }

  void main() {
    vec2 p = vPlane;
    float px = max(length(dFdx(p)), length(dFdy(p)));
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float rim = pow(1.0 - ndv, 2.2);

    // 深蓝冷玻璃底 + 低频内部云状杂质 + 主体附近的冷光池
    float cloud = fpFbm(p * 0.55 + vec2(3.0, 7.0));
    float medium = fpFbm(p * 1.6 + vec2(-1.4, 2.2));
    vec3 base = mix(uDeep * (0.28 + 0.24 * cloud), uIce * 0.07, 0.08 + 0.24 * medium);
    base += uDeep * 0.12 * medium;
    float pool = exp(-dot(p - uHero, p - uHero) / 6.5);
    base += uIce * (0.025 + 0.03 * medium) * pool;
    float focus = exp(-dot(p - uHero, p - uHero) / 3.2);

    // 极细的霜晶微粒：微距实焦区可见，拉远按像素足迹淡出，不做等距网格
    float micro = fpNoise(p * 220.0 + vec2(1.7, 5.3));
    float microFade = 1.0 - smoothstep(0.2, 0.7, px * 220.0);
    float sparkle = smoothstep(0.86, 0.99, micro) * microFade * (0.3 + 0.7 * focus);

    // 细霜晶粒：高频稀疏颗粒，只在凝华区域内出现；绝不用 1-abs(2n-1) 脊线（会闭合成等高线环）
    float grainA = smoothstep(0.62, 0.9, fpNoise(p * 28.0 + vec2(1.3, 4.1)));
    float grainB = smoothstep(0.7, 0.95, fpNoise(p * 62.0 + vec2(2.7, 0.4)));
    float grainFade = 1.0 - smoothstep(0.15, 0.55, px * 28.0);
    float frostRegion = smoothstep(0.6, 0.9, fpFbm(p * 0.85 + vec2(8.0, 1.5)));
    float frost = (grainA * 0.55 + grainB * 0.45) * frostRegion * grainFade * (0.35 + 0.65 * uProgress);

    vec3 col = base;
    col = mix(col, uFrost * 0.6, clamp(frost * 0.42 * uFrostAmt, 0.0, 0.42));
    col += uFrost * sparkle * 0.08 * uFrostAmt;

    // 凝华场：中央通透窗（主体附近留清晰玻璃），霜膜从冷边向内铺开
    float growth = substrateFrost(p, px);
    float clearWindow = 1.0 - 0.72 * exp(-dot(p - uHero, p - uHero) / 4.2);
    float film = growth * clearWindow;
    // 冷边霜凇：域扭曲的不规则羽化前缘沿玻璃边缘向内推进，带结晶颗粒与细霜针（非等值线）
    vec2 rimeWarp = vec2(
      fpFbm(p * 0.9 + vec2(2.7, 8.3)),
      fpFbm(p * 0.9 + vec2(9.1, 1.4))
    ) - 0.5;
    vec2 rp = p + rimeWarp * 1.6;
    float rimeFront = 2.4 + 1.7 * fpFbm(rp * 0.75 + vec2(3.1, 6.4))
      + 0.6 * fpFbm(rp * 1.9 - vec2(1.7, 4.9)) + 0.35 * rp.y;
    float edgeRime = smoothstep(rimeFront - 0.5, rimeFront + 1.15, length(rp))
      * smoothstep(0.12, 0.72, uProgress);
    float rimeMottle = fpFbm(p * 3.2 + vec2(5.2, 2.8));
    float rimeGrain = smoothstep(0.5, 0.92, fpNoise(p * 30.0 + vec2(5.2, 2.8)));
    float rimeNeedle = smoothstep(0.72, 0.97, fpNoise(vec2(
      dot(p, vec2(0.86, 0.51)) * 26.0, dot(p, vec2(-0.51, 0.86)) * 6.0)));
    float rimeTex = 0.42 + 0.3 * rimeMottle + 0.18 * rimeGrain + 0.1 * rimeNeedle;
    float condensation = clamp(film * 0.9 + edgeRime * 0.8, 0.0, 1.0);
    col = mix(col, uFrost * (0.24 + 0.18 * cloud), condensation * 0.42 * uFrostAmt);
    col += uFrost * condensation * (frost * 0.16 + sparkle * 0.12) * uFrostAmt;

    // 内部微裂：稀疏的短直划痕，不做 noise 等值线（等值线会闭合成等高线环）
    float crack = clamp(scratchLayer(p, 0.55, px) + scratchLayer(p + vec2(3.7, 1.9), 0.9, px) * 0.65, 0.0, 1.0);
    col *= 1.0 - 0.16 * crack;
    col += uSilver * crack * 0.05 * (0.4 + 0.6 * cloud);

    // 冷侧逆光
    float keyLambert = max(dot(N, uKeyDir), 0.0);
    col += uSilver * rim * 0.12;
    col += uFrost * (0.015 + 0.04 * keyLambert) * (0.4 + 0.6 * cloud);

    // 冷凝水珠：大珠 + 细珠两层，沿冷边与成核点成簇
    vec3 big = beadLayer(p, 0.072, 0.84, px, 0.78, 11.0);
    vec3 small = beadLayer(p, 0.036, 0.8, px, 0.82, 47.0);
    float beadMask = clamp(big.x + small.x * 0.65, 0.0, 1.0);
    float beadHi = clamp(big.y + small.y * 0.6, 0.0, 1.0);
    float beadRim = clamp(big.z + small.z * 0.55, 0.0, 1.0);
    vec3 beadCol = mix(uDeep * 0.68, uIce * 0.45, 0.28 + 0.3 * cloud);
    beadCol += uSilver * beadHi * 2.0;
    beadCol += uSilver * beadRim * 0.36;
    col = mix(col, beadCol, beadMask * 0.86);
    col += uSilver * beadHi * 0.2;

    // 破晓：淡金只落在迎光珠面高光与少量霜面上
    float warmLambert = max(dot(N, uWarmDir), 0.0);
    col += uWarm * uDawn * (0.016 * warmLambert + 0.05 * frost + 0.18 * beadHi + 0.04 * beadRim);

    // 边缘压暗（压暗基底，但不压掉冷边霜凇——否则「结霜的玻璃」边缘会消失）
    float radial = length(p) / max(uRadius, 0.001);
    col *= mix(1.0, 0.64, smoothstep(0.28, 0.95, radial));
    col += uFrost * edgeRime * rimeTex * 0.15 * uFrostAmt;

    // 空气透视
    float dist = distance(cameraPosition, vWorldPos);
    float fogF = 1.0 - exp(-dist * uFogDensity * 1.6);
    col = mix(col, uMist, fogF * 0.42);

    // 透明度：通透窗处更透，边缘渐隐让天幕与雾透出；霜凇带在渐隐区内仍保留可见度
    float vign = 1.0 - smoothstep(0.2, 0.96, radial);
    float alpha = 0.46 + 0.16 * frost + 0.03 * cloud + 0.26 * beadMask
      + 0.16 * condensation + 0.03 * sparkle * focus;
    alpha *= mix(1.0, 0.72, 1.0 - clearWindow);
    alpha *= vign;
    alpha = max(alpha, edgeRime * rimeTex * 0.42 * (1.0 - smoothstep(0.86, 1.0, radial)));
    alpha = clamp(alpha, 0.0, 0.9);

    gl_FragColor = vec4(col, alpha);
  }
`;

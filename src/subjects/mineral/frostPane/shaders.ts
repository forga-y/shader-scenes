import * as THREE from 'three';

/**
 * 冻面（霜化冰板）着色器：深蓝玻璃底、稀疏霜脉、内部裂纹与成簇冷凝水珠。
 *
 * 水珠与霜针用 `fwidth` 计算像素足迹：微距下清晰成珠，拉远后高频自动淡出到
 * 均值，避免远景出现闪烁的像素噪点；整体透明度在边缘渐隐，不留硬六角轮廓。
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
    float r = (0.1 + 0.1 * fpHash(id + seed + 9.7)) * scale;
    vec2 d = f - c;
    float dist = length(d);
    float aa = max(px / cell, 0.0015);
    float mask = smoothstep(r + aa, r - aa, dist) * vis;
    if (mask <= 0.001) return vec3(0.0);
    // 成簇：低处密、高处疏
    float cluster = smoothstep(0.36, 0.62, fpNoise(p * 2.4 + vec2(seed * 0.7, 3.0)));
    mask *= cluster;
    // 左上偏移的高光点：收紧到锐利小点，避免整珠泛白糊成光斑
    vec2 hp = d - vec2(-0.34, -0.38) * r;
    float hl = exp(-dot(hp, hp) / max(r * r * 0.028, 1e-6));
    // 下缘折射亮边 + 内侧暗折射，让水珠读成凸透镜而非软圆点
    float rimB = smoothstep(r * 0.55, r * 0.92, dist) * smoothstep(r, r * 0.9, dist);
    return vec3(mask, hl * mask, rimB * mask);
  }

  vec2 rotate2(vec2 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  }

  /** 一族细长霜针：等距晶纹 + 低频弯折 + 分段，像素足迹控制线宽与淡出 */
  float needleFamily(vec2 p, float px, float angle, float freq, float seed) {
    vec2 r = rotate2(p, angle);
    float phase = r.y * freq + 0.9 * fpNoise(r * 7.0 + seed);
    float w = max(px * freq, 0.04);
    float line = 1.0 - smoothstep(w * 0.35, w * 1.15, abs(sin(phase)));
    float seg = smoothstep(0.55, 0.84, fpNoise(vec2(r.x * 18.0 + seed, r.y * 2.5)));
    float fade = 1.0 - smoothstep(0.22, 0.8, px * freq);
    return line * seg * fade;
  }

  /** 微距霜晶细节：三向锐利霜针 + 细晶粒；不是低频噪声块，避免被读成失焦 */
  float macroFrost(vec2 p, float px) {
    vec2 warp = vec2(
      fpFbm(p * 9.0 + vec2(3.1, 7.4)),
      fpFbm(p * 9.0 + vec2(9.2, 1.3))
    );
    vec2 q = p + (warp - 0.5) * 0.018;
    float a = needleFamily(q, px, 0.0, 168.0, 0.0);
    float b = needleFamily(q, px, 1.12, 152.0, 7.3);
    float c = needleFamily(q, px, 2.36, 184.0, 13.7);
    float needles = max(a, b) * 0.82 + c * 0.22 + (a + b) * 0.05;
    float grain = fpNoise(p * 320.0 + vec2(1.7, 5.3));
    float gFade = 1.0 - smoothstep(0.25, 0.75, px * 320.0);
    float sparkle = smoothstep(0.84, 0.99, grain) * gFade;
    return clamp(needles * 0.82 + sparkle * 0.3, 0.0, 1.0);
  }

  /** 基底凝华场：多个冷边 / 划痕种子按各自出生时刻向外推进，六向指状前缘 + 细霜脉 */
  float substrateFrost(vec2 p, float px) {
    float field = 0.0;
    for (int i = 0; i < 12; i++) {
      if (float(i) >= uSeedCount) break;
      vec4 s = uSeeds[i];
      vec2 v = p - s.xy;
      float r = length(v);
      float a = atan(v.y, v.x);
      float phase = s.w * 1.7 + float(i) * 0.83;
      float span = 0.2 + 0.055 * s.w;
      float age = clamp((uProgress - s.z) / span, 0.0, 1.0);
      if (age <= 0.0) continue;
      // 六向指状前缘：不是宽软星芒，而是受噪声打断的窄生长舌
      float ray = 0.58 + 0.42 * pow(abs(cos(3.0 * a + phase)), 8.0);
      float front = s.w * age * ray;
      float edge = 1.0 - smoothstep(front - 0.14, front + 0.02, r);
      float inner = smoothstep(0.02, 0.15, r);
      float veinNoise = fpNoise(vec2(r * 40.0, a * 9.0 + phase));
      float vein = smoothstep(0.56, 0.86, veinNoise) * (1.0 - smoothstep(0.25, 0.75, px * 40.0));
      field = max(field, edge * inner * (0.32 + 0.68 * vein));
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

    // 深蓝玻璃底 + 低频内部云状杂质 + 主体后方的冷光池（把视线聚到画面中心偏左）
    float cloud = fpFbm(p * 0.55 + vec2(3.0, 7.0));
    float medium = fpFbm(p * 1.6 + vec2(-1.4, 2.2));
    vec3 base = mix(uDeep * (0.3 + 0.26 * cloud), uIce * 0.075, 0.08 + 0.26 * medium);
    base += uDeep * 0.14 * medium;
    float pool = exp(-dot(p - uHero, p - uHero) / 7.5);
    base += uIce * (0.03 + 0.035 * medium) * pool;
    // 焦点只控制清晰霜晶的密度；周围保留低频雾感，但不再画宽软星芒
    float focus = exp(-dot(p - uHero, p - uHero) / 1.35);

    // 霜脉：高频脊状噪声形成细长羽状霜脉，只长在部分区域（稀疏、不铺满）
    float ridgeA = 1.0 - abs(2.0 * fpNoise(p * 9.5 + vec2(1.3, 4.1)) - 1.0);
    float ridgeB = 1.0 - abs(2.0 * fpNoise(p * 19.0 + vec2(2.7, 0.4)) - 1.0);
    float rid = ridgeA * 0.66 + ridgeB * 0.34;
    float ridgeFade = 1.0 - smoothstep(0.2, 0.6, px * 9.5);
    float frostRegion = smoothstep(0.58, 0.88, fpFbm(p * 0.85 + vec2(8.0, 1.5)));
    float frost = smoothstep(0.74, 0.97, rid) * frostRegion * mix(0.35, 1.0, ridgeFade);
    frost *= 0.5 + 0.5 * uProgress;

    // 微距霜针：高频，拉远后按像素足迹淡出
    float needle = fpFbm(p * 28.0 + vec2(9.0, 2.0));
    float needleFade = 1.0 - smoothstep(0.16, 0.46, px * 28.0);
    float needles = smoothstep(0.62, 0.86, needle) * needleFade * (0.3 + 0.7 * frostRegion);

    vec3 col = base;
    col = mix(col, uFrost * 0.72, clamp(frost * 0.5 * uFrostAmt, 0.0, 0.5));
    col += uFrost * needles * 0.1 * uFrostAmt;
    // 微距锋利层：焦点内是清晰霜针与晶粒，外围只留低对比雾感
    float macro = macroFrost(p, px) * max(frostRegion, 0.35 * focus) * (0.18 + 0.82 * focus);
    col += uFrost * macro * (0.07 + 0.18 * focus) * uFrostAmt;
    col += uSilver * macro * (0.012 + 0.04 * focus) * uFrostAmt;
    // 基底凝华场：雾膜在晶体之间不均匀铺开，细霜脉只落在推进过的前缘内
    float growth = substrateFrost(p, px);
    col = mix(col, uFrost * (0.19 + 0.14 * cloud), growth * 0.18 * uFrostAmt);
    col += uFrost * growth * macro * 0.06 * uFrostAmt;

    // 内部裂纹：极细暗线带一点银边（只在高分辨率下可见）
    float crackField = abs(fpNoise(p * 1.9 + vec2(9.0, 1.0)) - 0.5);
    float crackFade = 1.0 - smoothstep(0.08, 0.3, px * 1.9);
    float crack = (1.0 - smoothstep(0.0, 0.012, crackField)) * crackFade;
    col *= 1.0 - 0.3 * crack;
    col += uSilver * crack * 0.08 * (0.4 + 0.6 * cloud);

    // 冷侧逆光
    float keyLambert = max(dot(N, uKeyDir), 0.0);
    col += uSilver * rim * 0.16;
    col += uFrost * (0.02 + 0.05 * keyLambert) * (0.4 + 0.6 * cloud);

    // 冷凝水珠：大珠 + 细珠两层，成簇分布
    vec3 big = beadLayer(p, 0.062, 0.86, px, 0.72, 11.0);
    vec3 small = beadLayer(p, 0.028, 0.82, px, 0.76, 47.0);
    float beadMask = clamp(big.x + small.x * 0.7, 0.0, 1.0);
    float beadHi = clamp(big.y + small.y * 0.65, 0.0, 1.0);
    float beadRim = clamp(big.z + small.z * 0.6, 0.0, 1.0);
    vec3 beadCol = mix(uDeep * 0.7, uIce * 0.5, 0.3 + 0.3 * cloud);
    beadCol += uSilver * beadHi * 2.2;
    beadCol += uSilver * beadRim * 0.4;
    col = mix(col, beadCol, beadMask * 0.88);
    col += uSilver * beadHi * 0.25;

    // 破晓：淡金只落在霜面与珠面高光上
    float warmLambert = max(dot(N, uWarmDir), 0.0);
    float dawnMask = 0.35 + 0.4 * cloud + 0.25 * warmLambert;
    col += uWarm * uDawn * (0.03 * dawnMask + 0.1 * frost + 0.22 * beadHi + 0.06 * beadRim);

    // 边缘压暗：把冻面四周沉入深蓝，中心冷光池与霜脉成为亮区
    float radial = length(p) / max(uRadius, 0.001);
    col *= mix(1.0, 0.62, smoothstep(0.28, 0.95, radial));

    // 空气透视
    float dist = distance(cameraPosition, vWorldPos);
    float fogF = 1.0 - exp(-dist * uFogDensity * 1.6);
    col = mix(col, uMist, fogF * 0.45);

    // 透明度：霜化半透明，边缘渐隐让天幕与雾透出（不留硬六角轮廓）
    float vign = 1.0 - smoothstep(0.2, 0.92, radial);
    float alpha = 0.52 + 0.26 * frost + 0.04 * cloud + 0.28 * beadMask
      + 0.045 * macro * focus + 0.09 * growth;
    alpha *= vign;
    alpha = clamp(alpha, 0.0, 0.92);

    gl_FragColor = vec4(col, alpha);
  }
`;

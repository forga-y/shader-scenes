import { WIND_DRIFT_GLSL, WIND_FIELD_GLSL, WIND_STRENGTH } from '../shared/windField';

/**
 * 红枫 / 草地 / 落叶共享的闭环风场与叶形 GLSL。
 *
 * 风场贴图 `uWindMap` 直接复用参考实现 `wind-maple/wind.js` 的 256² 四通道
 * breezeMap（见 `flora/shared/windField.ts`），采样入口 `wmField(p)` 与参考的
 * `field(p)` 完全一致。时间参数 `t` 是闭环相位：场景把归一化进度映射为
 * t = p·2π·3（30 秒三个整数周期），所有随 t 振荡的项取整数倍频或圆周漂移，
 * 因此 p=0 与 p=1 逐项相等。
 */
const WIND_STRENGTH_GLSL = WIND_STRENGTH.toFixed(2);

export const WIND_GLSL = /* glsl */ `
  ${WIND_FIELD_GLSL}
  ${WIND_DRIFT_GLSL}

  // 参考实现的颜色是显示域（sRGB）数值；本项目在线性工作空间合成，这里做一次解码
  vec3 wmToLinear(vec3 c) {
    return pow(max(c, vec3(0.0)), vec3(2.2));
  }

  vec3 wmSrgbToLinear(vec3 c) {
    vec3 lo = c / 12.92;
    vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
    return mix(lo, hi, step(vec3(0.04045), c));
  }

  // ACESFilmic RRT+ODT 的解析逆（逐通道）。用于把「参考显示色」反解回场景线性值。
  float wmInvRrt(float y) {
    y = clamp(y, 0.0, 0.999);
    float A = 0.983729 * y - 1.0;
    float B = 0.432951 * y - 0.0245786;
    float C = 0.238081 * y + 0.000090537;
    float disc = sqrt(max(B * B - 4.0 * A * C, 0.0));
    float v = (-B - disc) / (2.0 * A - 1e-6);
    if (v < 0.0) v = (-B + disc) / (2.0 * A + 1e-6);
    return max(v, 0.0);
  }

  // 参考 wind-maple 是显示域直出（无色调映射）；本项目统一经过 ACESFilmic
  // (exposure = 1.0) + sRGB 编码。这里把目标显示色 D 反解成场景线性值，
  // 经过 OutputPass 后正好落回 D。用于叶、草、落叶、天空等直接复用参考公式的着色。
  vec3 wmDisplay(vec3 d) {
    d = clamp(d, 0.0, 0.985);
    vec3 lin = wmSrgbToLinear(d);
    vec3 y = vec3(
      dot(lin, vec3(0.64304, 0.31119, 0.04578)),
      dot(lin, vec3(0.05927, 0.93144, 0.00929)),
      dot(lin, vec3(0.00596, 0.06393, 0.93012))
    );
    vec3 v = vec3(wmInvRrt(y.r), wmInvRrt(y.g), wmInvRrt(y.b));
    vec3 x = vec3(
      dot(v, vec3(1.76474, -0.67578, -0.08896)),
      dot(v, vec3(-0.14703, 1.16025, -0.01322)),
      dot(v, vec3(-0.03634, -0.16244, 1.19877))
    );
    return max(x, vec3(0.0)) * 0.6;
  }

  float wmHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // [0,1] 值噪声（树皮纹理细节用）
  float wmNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = wmHash(i);
    float b = wmHash(i + vec2(1.0, 0.0));
    float c = wmHash(i + vec2(0.0, 1.0));
    float d = wmHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  // [-1,1] 值噪声
  float wmN2(vec2 p) {
    return wmNoise(p) * 2.0 - 1.0;
  }

  // 树冠柔度：低枝看水平伸展，高枝看高度（参考 canopyFlex）
  float wmCanopyFlex(float reach, float y) {
    float low = smoothstep(1.08, 4.24, reach) * smoothstep(0.94, 1.7, y);
    float high = smoothstep(2.32, 5.94, y);
    return max(low, high);
  }

  // 树冠位移：绕 (x=-0.08, y=1.8) 在风平面内倾倒 + 较小侧风滚转。
  // 公式与参考 canopyMotion 一致（倍频取整以闭环）；输出 gust 与 tip 供叶片翻动。
  vec3 wmCanopyShift(vec3 p, float t, float flex, float wind, out float gustOut, out float tipOut, out vec2 angles) {
    float phase = t - p.x * 0.135 - p.z * 0.085 - p.y * 0.066;
    vec4 air = wmBreeze(p.xz, t - p.y * 0.066);
    float front = air.x * 1.13 + air.z * 0.46;
    float gust = (front * 0.27 + 0.67 + sin(t - p.z * 0.27) * 0.12) * wind * ${WIND_STRENGTH_GLSL};
    float wave = sin(phase * 3.0 + air.y * 0.94 - flex * 0.29 + p.z * 0.35);
    float tip = sin(phase * 8.0 + p.y * 2.14 - p.z * 1.59);
    float bend = gust * flex;
    float lean = bend * (wave * 0.016 + 0.046 + tip * flex * 0.003);
    float rollSide = bend * sin(phase * 2.0 + p.y * 0.24) * 0.021;
    float dy = p.y - 1.8;
    float dx = p.x + 0.08;
    float a = sin(lean);
    float b = sin(rollSide);
    float ca = cos(lean);
    float cb = cos(rollSide);
    float lifted = dy * ca - dx * a;
    gustOut = gust;
    tipOut = tip;
    angles = vec2(lean, rollSide);
    return vec3(
      dx * (ca - 1.0) + dy * a,
      lifted * cb - p.z * b - dy,
      p.z * (cb - 1.0) + lifted * b
    );
  }

  // 叶片绕叶基在自身平面内的翻动角（参考 leafAngle，倍频取整）
  float wmLeafAngle(vec3 stem, float t, float tip, float gust) {
    float a = stem.x * 23.74 + stem.z * 31.46 + stem.y * 17.0;
    float flip = sin(t * 8.0 + a + tip) + 0.42 * sin(t * 11.0 - a * 2.02);
    return flip * min(gust, 2.3) * 0.278;
  }

  // 草叶倒伏：根部不动，倒伏角按根部风场求值，整根草共用同一组刚度/延迟（参考 bendGrass）
  // 返回 (绕侧轴倒伏角, 横向扭转角)，并输出根部阵风强度供着色使用
  vec2 wmGrassBend(vec2 root, float t, float wind, out float driveOut) {
    vec4 trait = wmField(root * 46.31);
    float time = t - trait.z * 0.079;
    vec4 air = wmBreeze(root, time);
    vec4 swirl = wmField(
      root * vec2(1.37, 2.31) + vec2(cos(2.0 * time), sin(2.0 * time)) * 1.35 + air.yw * 0.73
    );
    vec4 flutter = wmField(
      root * 7.6 + vec2(cos(5.0 * time), sin(5.0 * time)) * 0.95 + trait.xy * 0.69
    );
    float flexion = trait.x * 0.38 + 1.0;
    float exposure = max(0.015, air.x * 0.25 + air.z * 0.092 + 0.202);
    float drive = exposure * wind * ${WIND_STRENGTH_GLSL};
    float wake = swirl.x * 0.45 + flutter.y * 0.235 + 1.0;
    float bend = drive * wake * flexion;
    float angle = bend / (abs(bend) * 0.69 + 1.0);
    float cross = clamp(
      drive * (air.y * 0.33 + swirl.z * 0.44 + flutter.x * 0.18 + trait.w * 0.21 + 0.114),
      -0.42,
      0.42
    );
    driveOut = drive;
    return vec2(angle, cross);
  }

  // 五裂叶（掌状深裂）轮廓：5 枚细长裂片从叶基放射，深裂窦、裂片向尖端收窄。
  // q 是叶面局部坐标（单位 = 叶片尺寸）：x 横向 [-0.62,0.62]，y 沿中裂片 [-0.06,1.12]。
  float wmMapleMask(vec2 q) {
    float m = 0.0;
    for (int k = -2; k <= 2; k++) {
      float j = float(k);
      float l = k == 0 ? 1.0 : (abs(k) == 1 ? 0.81 : 0.526);
      float a = j * 0.574;
      vec2 dirj = vec2(sin(a), cos(a));
      vec2 perp = vec2(cos(a), -sin(a));
      vec2 rel = q - dirj * (l * 0.51);
      float u = dot(rel, dirj) / (l * 0.345);
      float v = dot(rel, perp) / (0.128 - 0.026 * abs(j));
      // 裂片尖端略收窄，基部略宽
      float w = 1.0 - 0.30 * smoothstep(-0.1, 1.0, u) + 0.12 * smoothstep(0.2, -0.8, u);
      float d2 = u * u + (v * v) / (w * w);
      m = max(m, 1.0 - smoothstep(0.58, 1.0, d2));
    }
    return m;
  }

  // 叶脉：中脉 + 四道侧脉，低频只压暗一档
  float wmMapleVeins(vec2 q) {
    float v = 0.0;
    float mid = 1.0 - smoothstep(0.012, 0.045, abs(q.x));
    v = max(v, mid * smoothstep(0.95, 0.1, q.y) * step(0.02, q.y));
    for (int k = -2; k <= 2; k++) {
      if (k == 0) continue;
      float j = float(k);
      float a = j * 0.574;
      vec2 dirj = vec2(sin(a), cos(a));
      float along = dot(q, dirj);
      float across = abs(dot(q, vec2(cos(a), -sin(a))));
      float ray = (1.0 - smoothstep(0.008, 0.03, across)) * smoothstep(0.0, 0.08, along) * (1.0 - smoothstep(0.38, 0.46, along));
      v = max(v, ray * 0.7);
    }
    return clamp(v, 0.0, 1.0);
  }
`;

/** 参考实现的大气透视：距离平方消光 + 近地更浓的雾 + 远端隐入林缘 */
export const AERIAL_GLSL = /* glsl */ `
  vec3 wmAerial(vec3 col, vec3 worldPos, vec3 camPos, vec3 haze) {
    float dist = length(worldPos - camPos);
    float depth = max(0.0, dist - 6.0);
    float low = 1.0 - smoothstep(0.05, 3.9, worldPos.y);
    float optical = depth * depth * (low * 0.00134 + 0.00088);
    float tau = optical / (optical * 2.26 + 1.0);
    float mist = tau / (tau + 1.0);
    return mix(col, haze, mist);
  }

  // 显示域版本：参考在显示空间混入雾色；这里混完再交给 wmDisplay() 反解。
  vec3 wmAerialDisplay(vec3 col, vec3 worldPos, vec3 camPos, vec3 hazeDisplay) {
    float dist = length(worldPos - camPos);
    float depth = max(0.0, dist - 6.0);
    float low = 1.0 - smoothstep(0.05, 3.9, worldPos.y);
    float optical = depth * depth * (low * 0.00134 + 0.00088);
    float tau = optical / (optical * 2.26 + 1.0);
    float mist = tau / (tau + 1.0);
    return mix(col, hazeDisplay, mist);
  }
`;

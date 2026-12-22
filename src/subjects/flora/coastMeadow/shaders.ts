import { AERIAL_GLSL, WIND_GLSL } from '../maple/shaders';

/**
 * 海岸草甸的草叶与地表着色（显示域配色 → wmDisplay 反解回线性）。
 *
 * 草叶：根部风场求值 + 沿世界 z 延后的波前（远海先动、前景后动），沿弧长弯曲；
 * 叶尖受云隙暖光点亮并逆光透射，前景部分叶片带露珠，只在受光时短暂高光。
 */

export const COAST_BLADE_VERTEX = /* glsl */ `
  attribute vec3 aRoot;
  attribute vec2 aDir;
  attribute float aWidth;
  attribute float aHeight;
  attribute float aLean;
  attribute float aBow;
  attribute float aTone;
  attribute float aDry;
  attribute float aDew;
  uniform float uWind;
  uniform float uPhase;
  uniform float uFrontZ;
  uniform vec3 uGrassRoot;
  uniform vec3 uGrassTip;
  uniform vec3 uGrassDry;
  uniform sampler2D uWakeMap;
  uniform vec2 uWakeOrigin;
  uniform float uWakeSpan;
  varying vec3 vColor;
  varying vec3 vWorld;
  varying float vT;
  varying float vU;
  varying float vAlong;
  varying float vDew;
  ${WIND_GLSL}

  void main() {
    float t = uv.y;
    float u = (uv.x - 0.5) * 2.0;
    // 静止中心线：向叶面朝向倾斜 + 弯弧，叶尖收窄成一点
    float along = aHeight * (t * aLean + aBow * t * t);
    float up = aHeight * t * (1.0 - 0.56 * aBow * t);
    float taper = 1.0 - 0.9 * t * t;
    float side = u * aWidth * 0.5 * taper;
    vec3 local = vec3(aDir.x * along - aDir.y * side, up, aDir.y * along + aDir.x * side);

    // 风从远海（-z）向草甸（+z）传播：frontZ 扫过的根才完全响应
    float arrival = clamp((uFrontZ - aRoot.z) / 8.0, 0.0, 1.0);
    float localWind = uWind * arrival;
    // 波前向 +z 推进：时间参数按世界 z 延后（整数周期相位保证首尾同帧）
    float drive;
    vec2 bend = wmGrassBend(aRoot.xz, uPhase - (aRoot.z + 30.0) * 0.055, localWind, drive);

    vec2 wakeUv = (aRoot.xz - uWakeOrigin) / uWakeSpan;
    vec2 wake = vec2(0.0);
    if (wakeUv.x >= 0.0 && wakeUv.x <= 1.0 && wakeUv.y >= 0.0 && wakeUv.y <= 1.0) {
      wake = (texture2D(uWakeMap, wakeUv).rg - vec2(128.0 / 255.0)) * (255.0 / 127.0);
    }
    float wakeFlat = min(length(wake) * 3.0, 1.0);
    vec2 windDir = normalize(vec2(0.22, 0.975));
    vec2 sideDir = vec2(-windDir.y, windDir.x);
    vec2 curveXZ = windDir * (bend.x + dot(wake, windDir) * 9.4)
                 + sideDir * (bend.y + dot(wake, sideDir) * 9.4);
    curveXZ *= 1.0 - wakeFlat * 0.92;

    // 沿叶高弧长积分：叶根固定、叶长不变，超过 1.46rad 后直行
    float curveLength = length(curveXZ);
    float curvature = curveLength * 2.1;
    vec2 way = curveXZ / max(curveLength, 1e-4);
    float arc = aHeight * t;
    float angle = min(curvature * arc, 1.46);
    float invCurvature = 1.0 / max(curvature, 1e-4);
    float straight = max(0.0, arc - angle * invCurvature);
    float slide = (1.0 - cos(angle)) * invCurvature + straight * sin(angle);
    float rise = sin(angle) * invCurvature + straight * cos(angle);
    vec3 world = aRoot + local + vec3(way.x * slide, rise - arc, way.y * slide);

    vec3 cTip = mix(uGrassTip, uGrassDry, aDry);
    vColor = mix(uGrassRoot, cTip, smoothstep(0.0, 1.0, t)) * aTone;
    vT = t;
    vU = u;
    vAlong = angle;
    vDew = aDew;
    vWorld = world;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

export const COAST_BLADE_FRAGMENT = /* glsl */ `
  uniform vec3 uAmbient;
  uniform vec3 uLightColor;
  uniform vec2 uLightTarget;
  uniform float uLightRadius;
  uniform float uLightEnergy;
  uniform vec3 uHazeColor;
  varying vec3 vColor;
  varying vec3 vWorld;
  varying float vT;
  varying float vU;
  varying float vAlong;
  varying float vDew;
  ${WIND_GLSL}
  ${AERIAL_GLSL}

  void main() {
    vec3 col = vColor * uAmbient;
    // 云隙光束在地面的暖光池：中心亮、边缘柔，叶尖比根部吃光更多
    vec2 dl = vWorld.xz - uLightTarget;
    float r2 = max(uLightRadius * uLightRadius, 1.0);
    float pool = exp(-dot(dl, dl) / r2) * uLightEnergy;
    float wide = exp(-dot(dl, dl) / (r2 * 7.0)) * uLightEnergy;
    float tip = smoothstep(0.1, 1.0, vT);
    col += vColor * uLightColor * pool * (0.35 + 1.1 * tip) * 0.75;
    // 逆光薄边透射：叶尖与叶缘被柔和金色勾出
    col += uLightColor * pow(vT, 2.6) * pool * (0.5 + 0.5 * (1.0 - abs(vU))) * 0.22;
    col += uLightColor * wide * 0.03 * tip;
    // 露珠：冷色微光，光经过时短暂高光，不成串闪烁
    float dew = vDew > 0.0 ? exp(-pow((vT - vDew) / 0.055, 2.0) - pow(vU / 0.55, 2.0)) : 0.0;
    col += vec3(0.6, 0.72, 0.82) * dew * (0.05 + 0.5 * pool);
    col *= 1.0 + vAlong * 0.05;
    col = wmAerialDisplay(col, vWorld, cameraPosition, uHazeColor);
    gl_FragColor = vec4(wmDisplay(col), 1.0);
  }
`;

export const COAST_SOIL_HEAD = /* glsl */ `
  varying vec2 vCoastXZ;
  varying float vCoastY;
  float chHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float chNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(chHash(i), chHash(i + vec2(1.0, 0.0)), u.x),
               mix(chHash(i + vec2(0.0, 1.0)), chHash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
`;

/** 地表细节：低频斑块 + 细颗粒 + 近岸湿润压暗，避免规则纹理与重复感 */
export const COAST_SOIL_PATTERN = /* glsl */ `
  vec2 sp = vCoastXZ;
  // 屏幕空间像素足迹：世界坐标每像素跨多大，用来给高频噪声做反锯齿淡出
  float chPx = max(fwidth(sp.x), fwidth(sp.y));
  float chBank = chNoise(sp * 0.23 + 3.1) * 0.62 + chNoise(sp * 0.71 - 1.7) * 0.38;
  // 细颗粒最高频从 11.0 降到 4.6（波长 0.22m），再按像素足迹淡出：
  // 斜视近景一个像素跨多个噪声周期时收敛到均值 0.5，不再逐帧闪烁
  float grainFine = chNoise(sp * 4.6 - 4.3);
  float grainFade = 1.0 - smoothstep(0.05, 0.22, chPx * 4.6);
  float chGrain = chNoise(sp * 1.9 + 9.2) * 0.55 + mix(0.5, grainFine, grainFade) * 0.45;
  // 卵石同样降频 + 按像素足迹淡出到 0（不在远处留下随机暗点）
  float pebbleRaw = chNoise(sp * 3.1 + 12.0);
  float pebbleFade = 1.0 - smoothstep(0.04, 0.18, chPx * 3.1);
  float chPebble = smoothstep(0.78, 0.92, pebbleRaw) * pebbleFade;
  float chWet = 1.0 - smoothstep(0.0, 0.34, vCoastY);
  float chTone = (0.8 + 0.34 * chBank) * (0.88 + 0.2 * chGrain) * (1.0 - 0.12 * chPebble);
  // 湿润压暗只作用在潮线附近（vCoastY 已转为高于海平面的米数），不把整片低地压成黑崖
  diffuseColor.rgb *= chTone * (1.0 - chWet * 0.22);
  diffuseColor.rgb += vec3(0.010, 0.011, 0.012) * chPebble * (1.0 - chWet);
`;

import * as THREE from 'three';

/**
 * 羽状霜枝晶膜着色器（线性工作空间，由后期统一 ACES + sRGB 编码）。
 *
 * 真实窗霜是贴附在玻璃上的一层薄冰，靠棱脊与羽刺的逆光发亮，而不是实心塑料杆。
 * 因此枝身近乎透明、只留深蓝折射与极淡体色，银白高光集中在中央棱脊与菲涅尔
 * 边缘；三级微刺随焦内外淡出，配合冻面焦平面做出微距浅景深。
 *
 * 生长完全在顶点着色器里按实例的出生 / 时长展开，片元只读结果；
 * 任意进度都是同一份几何的确定性切片，不重建、不重跑随机。
 */

export interface FrostCrystalPalette {
  ice: string;
  silver: string;
  frost: string;
  deep: string;
  mist: string;
  warm: string;
}

export const DEFAULT_FROST_CRYSTAL_PALETTE: FrostCrystalPalette = {
  ice: '#8fc4e8',
  silver: '#f4faff',
  frost: '#dcecf6',
  deep: '#081726',
  mist: '#7d9ab6',
  warm: '#f2d4a0',
};

export interface FrostCrystalUniforms extends Record<string, THREE.IUniform> {
  uProgress: THREE.IUniform<number>;
  uDawn: THREE.IUniform<number>;
  uFrostAmt: THREE.IUniform<number>;
  uFogDensity: THREE.IUniform<number>;
  uKeyDir: THREE.IUniform<THREE.Vector3>;
  uWarmDir: THREE.IUniform<THREE.Vector3>;
  uFocusCenter: THREE.IUniform<THREE.Vector2>;
  uFocusRadius: THREE.IUniform<number>;
  uIce: THREE.IUniform<THREE.Color>;
  uSilver: THREE.IUniform<THREE.Color>;
  uFrost: THREE.IUniform<THREE.Color>;
  uDeep: THREE.IUniform<THREE.Color>;
  uMist: THREE.IUniform<THREE.Color>;
  uWarm: THREE.IUniform<THREE.Color>;
}

export const CRYSTAL_VERTEX = /* glsl */ `
  attribute vec3 aOrigin;
  attribute vec3 aAxis;
  attribute vec3 aSide;
  attribute vec4 aDims;
  attribute vec4 aGrow;
  attribute vec4 aExtra;
  attribute float aDepth;
  attribute vec3 aBend;
  uniform float uProgress;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vAxisDir;
  varying vec3 vLocal;
  varying float vAlong;
  varying float vGrowth;
  varying float vTone;
  varying float vBranchDepth;
  varying float vMat;
  varying float vFrost;
  varying float vHaze;

  void main() {
    float crystalP = clamp((uProgress - aDims.z) / max(aDims.w, 0.0001), 0.0, 1.0);
    float g = clamp((crystalP - aGrow.x) / max(aGrow.y, 0.0001), 0.0, 1.0);
    float gEase = 1.0 - (1.0 - g) * (1.0 - g);
    float live = step(0.0005, g);

    // 沿弧长的归一化位置 t：整条晶膜带随 gEase 从核端连续生长，无短段接缝
    float t = position.z * gEase;
    float len = aDims.x;
    vec3 up = normalize(cross(aAxis, aSide));

    // 面内蜿蜒（与 habits.ts 的 pointOn 严格同式）
    float amp = aBend.x;
    float freq = aBend.y;
    float phase = aBend.z;
    float off = amp * sin(t * freq + phase) * t * len;
    float slope = amp * (freq * cos(t * freq + phase) * t + sin(t * freq + phase));
    vec3 tangent = normalize(aAxis + aSide * slope);
    vec3 nSide = normalize(aSide - aAxis * slope);

    // 柳叶包络：基部略窄、中段最丰、尖端收细到近零；面内霜膜带宽、法向仍极薄
    float leaf = pow(max(0.0, 1.0 - t), 0.65) * (0.58 + 0.42 * sin(3.14159265 * t));
    float rad = aDims.y * 2.1 * leaf * (0.24 + 0.76 * smoothstep(0.0, 0.22, g));

    vec3 center = aOrigin + aAxis * (t * len) + aSide * off;
    vec3 local = center
      + nSide * (position.x * rad)
      + up * (position.y * rad * aExtra.y * 0.48);
    vec3 world = mix(aOrigin, local, live);

    vec3 n = normalize(normal);
    vec3 worldNormal = normalize(nSide * n.x + up * n.y + tangent * n.z);

    vWorldPos = world;
    vWorldNormal = worldNormal;
    vAxisDir = tangent;
    vLocal = position;
    vAlong = position.z;
    vGrowth = g;
    vTone = aGrow.w;
    vBranchDepth = aDepth;
    vMat = aExtra.x;
    vFrost = aExtra.z;
    vHaze = aExtra.w;

    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

export const CRYSTAL_FRAGMENT = /* glsl */ `
  uniform float uDawn;
  uniform float uFrostAmt;
  uniform float uFogDensity;
  uniform vec3 uKeyDir;
  uniform vec3 uWarmDir;
  uniform vec2 uFocusCenter;
  uniform float uFocusRadius;
  uniform vec3 uIce;
  uniform vec3 uSilver;
  uniform vec3 uFrost;
  uniform vec3 uDeep;
  uniform vec3 uMist;
  uniform vec3 uWarm;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vAxisDir;
  varying vec3 vLocal;
  varying float vAlong;
  varying float vGrowth;
  varying float vTone;
  varying float vBranchDepth;
  varying float vMat;
  varying float vFrost;
  varying float vHaze;

  float fcHash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.11, 0.27, 0.43));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float fcNoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = fcHash(i);
    float n100 = fcHash(i + vec3(1.0, 0.0, 0.0));
    float n010 = fcHash(i + vec3(0.0, 1.0, 0.0));
    float n110 = fcHash(i + vec3(1.0, 1.0, 0.0));
    float n001 = fcHash(i + vec3(0.0, 0.0, 1.0));
    float n101 = fcHash(i + vec3(1.0, 0.0, 1.0));
    float n011 = fcHash(i + vec3(0.0, 1.0, 1.0));
    float n111 = fcHash(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  float fcFbm(vec3 p) {
    return fcNoise(p) * 0.55 + fcNoise(p * 2.03 + 7.1) * 0.28 + fcNoise(p * 4.11 - 3.3) * 0.17;
  }

  void main() {
    // 像素足迹：微距下保留细密微晶，拉远后淡出到均值，避免闪烁
    float px = max(length(dFdx(vWorldPos)), length(dFdy(vWorldPos)));
    float microVis = 1.0 - smoothstep(0.004, 0.022, px);

    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float rim = pow(1.0 - ndv, 2.6);

    // 微距浅景深：焦平面在玻璃平面上，离焦中心的晶膜柔化、降对比、退入冷雾
    vec2 dFocus = vWorldPos.xy - uFocusCenter;
    float focus = exp(-dot(dFocus, dFocus) / max(uFocusRadius * uFocusRadius, 0.01));
    float sharp = mix(0.28, 1.0, focus);

    float cloud = fcFbm(vWorldPos * 1.6 + vAxisDir * 2.7 + vTone * 13.0);
    float grain = fcFbm(vWorldPos * 24.0 + vTone * 5.0);
    float crystalGrain = fcNoise(vWorldPos * 120.0 + vTone * 9.0);

    // 脊线与棱缘：柳叶晶膜中央脊线（法线偏转）与薄刃菲涅尔共同给出银白反光
    vec3 R = reflect(-V, N);
    float spec = pow(max(dot(R, uKeyDir), 0.0), 42.0);
    float ridge = pow(max(dot(N, normalize(uKeyDir + V)), 0.0), 8.0);
    float keyLambert = max(dot(N, uKeyDir), 0.0);
    float warmLambert = max(dot(N, uWarmDir), 0.0);

    // 三级微刺比主轴更细，但靠足够的棱缘亮度读成蓬松羽状，而不是消失
    float depthFade = vBranchDepth < 0.5 ? 0.92 : vBranchDepth < 1.5 ? 1.0 : 0.88;

    // 晶膜带宽而法向极薄：整片薄刃是带蓝影的半透明白霜，银白脊线收在中央，边缘菲涅尔发亮
    float edge = abs(vLocal.x);
    float spine = 1.0 - smoothstep(0.0, 0.42, edge);
    float blade = 1.0 - smoothstep(0.72, 1.0, edge);

    vec3 body = mix(uDeep * (0.55 + 0.2 * cloud), uFrost * 0.72, 0.55 + 0.35 * keyLambert);
    vec3 col = body * (0.65 + 0.35 * blade);
    col += uSilver * (spec * 0.9 * spine + ridge * 0.72 * spine + rim * 0.62) * depthFade;
    col += uFrost * grain * 0.12 * blade * depthFade;
    col += uIce * keyLambert * 0.14 * depthFade;
    // 霜粒：仅在实焦与生长前沿附近可见
    float sparkle = smoothstep(0.78, 0.98, crystalGrain) * microVis * sharp;
    col += uSilver * sparkle * 0.34 * (0.4 + 0.6 * keyLambert);

    // 正在生长的枝端微亮（锋面），长成后消失
    float growing = step(0.0005, vGrowth) * (1.0 - smoothstep(0.96, 0.999, vGrowth));
    float front = smoothstep(0.7, 0.99, vAlong) * growing;
    col += uSilver * front * 0.42 * depthFade;

    // 材质身份微调：0 透明冰 / 1 霜化冰 / 2 霜晶结构 / 3 前景剪影
    if (vMat > 0.5 && vMat < 1.5) {
      col = mix(col, uFrost * (0.18 + 0.22 * grain), 0.24);
    } else if (vMat > 1.5 && vMat < 2.5) {
      col = mix(col, uFrost * 0.12, 0.3);
    } else if (vMat > 2.5) {
      // 前景剪影：暗蓝薄枝，只留银棱，框住中景
      col = uDeep * (0.38 + 0.22 * cloud) + uSilver * (ridge * 0.26 + rim * 0.34) * depthFade;
    }

    float frostMask = vFrost * uFrostAmt * smoothstep(0.42, 0.85, grain) * (0.35 + 0.65 * keyLambert);
    col = mix(col, uFrost * (0.45 + 0.2 * cloud), frostMask * 0.24 * sharp);

    // 破晓：一缕窄暖光只擦过迎光棱缘与晶脊，强度克制，绝不洗屏
    col += uWarm * uDawn * (
      0.05 * warmLambert
      + 0.2 * rim * smoothstep(0.2, 0.85, warmLambert)
      + 0.09 * spec * warmLambert
      + 0.06 * ridge * warmLambert
    );

    // 空气透视与焦外柔化：离焦的枝退向冷雾，成为柔和的浅景深背景
    float dist = distance(cameraPosition, vWorldPos);
    float fogF = 1.0 - exp(-dist * uFogDensity);
    float haze = clamp(fogF + vHaze, 0.0, 1.0);
    float defocus = 1.0 - focus;
    col *= mix(1.0, 0.78 + 0.22 * sharp, defocus * 0.38);
    col = mix(col, uMist * (0.52 + 0.16 * focus), clamp(haze * 0.4 + defocus * 0.16, 0.0, 0.62));

    float alpha = (0.34 * blade + 0.22 * spine + rim * 0.3 + spec * 0.34 + front * 0.16) * depthFade;
    alpha += frostMask * 0.1;
    alpha *= mix(1.0, 0.74, defocus);
    alpha *= mix(1.0, 0.7, haze);
    alpha = clamp(alpha, 0.0, 0.94);

    gl_FragColor = vec4(col, alpha);
  }
`;

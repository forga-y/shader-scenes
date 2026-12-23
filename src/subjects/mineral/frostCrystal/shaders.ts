import * as THREE from 'three';

/**
 * 冰晶材质着色器（线性工作空间，由后期统一 ACES + sRGB 编码）。
 *
 * 三种材质身份共用一份着色器，由每实例 `aExtra.x` 选择：
 * - 0 透明冰：厚度折射深蓝、冷银反射、菲涅尔棱缘高光、内部不均匀云纹；
 * - 1 霜化冰：乳白漫反射、柔反射、霜粒；
 * - 2 霜晶结构：沿枝轴的细密针状微结构，亮度随受光与视角变化。
 *
 * 生长完全在顶点着色器里按实例的出生 / 时长展开，片元只读结果；
 * 因此任意进度都是同一份几何的确定性切片，不重建、不重跑随机。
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
  attribute float aHabit;
  uniform float uProgress;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vAxisDir;
  varying vec3 vLocal;
  varying float vAlong;
  varying float vGrowth;
  varying float vTone;
  varying float vDepth;
  varying float vMat;
  varying float vFrost;
  varying float vHaze;
  varying float vHabit;

  void main() {
    float crystalP = clamp((uProgress - aDims.z) / max(aDims.w, 0.0001), 0.0, 1.0);
    float g = clamp((crystalP - aGrow.x) / max(aGrow.y, 0.0001), 0.0, 1.0);
    // 起速略快、末段收稳
    float gEase = 1.0 - (1.0 - g) * (1.0 - g);
    float live = step(0.0005, g);

    vec3 up = normalize(cross(aAxis, aSide));
    float len = aDims.x * gEase;
    // 晶片（depth < -0.5）保持六角柱不锥化；枝段向尖端收细到 30%
    float taper = aGrow.z < -0.5 ? 1.0 : mix(1.0, 0.3, position.z);
    float rad = aDims.y * (0.16 + 0.84 * smoothstep(0.0, 0.28, g)) * taper;

    vec3 local = aOrigin
      + aAxis * (position.z * len)
      + aSide * (position.x * rad)
      + up * (position.y * rad * aExtra.y);
    // 未出生的枝段收成一点：零面积，不产生片元
    vec3 world = mix(aOrigin, local, live);

    vec3 n = normalize(normal);
    vec3 worldNormal = normalize(aSide * n.x + up * n.y + aAxis * n.z);

    vWorldPos = world;
    vWorldNormal = worldNormal;
    vAxisDir = aAxis;
    vLocal = position;
    vAlong = position.z;
    vGrowth = g;
    vTone = aGrow.w;
    vDepth = aGrow.z;
    vMat = aExtra.x;
    vFrost = aExtra.z;
    vHaze = aExtra.w;
    vHabit = aHabit;

    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

export const CRYSTAL_FRAGMENT = /* glsl */ `
  uniform float uDawn;
  uniform float uFrostAmt;
  uniform float uFogDensity;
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
  varying vec3 vAxisDir;
  varying vec3 vLocal;
  varying float vAlong;
  varying float vGrowth;
  varying float vTone;
  varying float vDepth;
  varying float vMat;
  varying float vFrost;
  varying float vHaze;
  varying float vHabit;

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
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float rim = pow(1.0 - ndv, 2.4);

    // 内部不均匀：世界坐标低频云纹 + 枝面细粒
    float cloud = fcFbm(vWorldPos * 1.35 + vAxisDir * 2.7 + vTone * 13.0);
    float grain = fcFbm(vWorldPos * 9.0 + vTone * 5.0);
    // 晶型决定微结构密度：针 / 蕨叶更密，板 / 雾凇更钝
    float habitDetail = vHabit < 0.5 ? 0.45 : vHabit < 1.5 ? 1.35 : vHabit < 2.5 ? 1.0 : vHabit < 3.5 ? 1.75 : 0.65;

    // 反射：冷天幕渐变 + 冷侧逆光高光
    vec3 R = reflect(-V, N);
    vec3 skyRef = mix(uDeep * 0.55, uIce * 1.2, smoothstep(-0.35, 0.8, R.y));
    skyRef += uSilver * 0.15 * cloud;
    float spec = pow(max(dot(R, uKeyDir), 0.0), 34.0);

    // 折射：穿过晶体后看到深蓝与背景，破晓时偏向淡暖
    vec3 T = refract(-V, N, 1.0 / 1.31);
    float ty = T.y * 0.5 + 0.5;
    vec3 refr = mix(uDeep, uIce * 0.95, smoothstep(0.15, 0.85, ty));
    refr = mix(refr, uWarm * 1.05, uDawn * 0.42 * smoothstep(0.25, 0.9, ty));

    // 透射：细枝被侧逆光穿透，视线朝向光源时更亮
    float thin = exp(-vDepth * 0.55);
    float through = pow(max(dot(V, -uKeyDir), 0.0), 2.2);
    float trans = thin * (0.35 + 0.65 * through);

    // 生长前沿：正在生长的枝在末端亮起（晶片 vDepth = -1 不参与，避免整片发白）
    float growing = step(0.0005, vGrowth) * (1.0 - smoothstep(0.97, 0.9995, vGrowth)) * step(0.0, vDepth);
    float front = smoothstep(0.76, 0.995, vAlong) * growing;

    // 霜晶结构：沿枝轴的细密针状纹
    float needle = fcFbm(vec3(vAlong * (18.0 + 10.0 * habitDetail) + vTone * 7.0, vLocal.x * 3.0, vLocal.y * 3.0 + vTone * 4.0));
    needle = smoothstep(0.32, 0.72, needle);

    float keyLambert = max(dot(N, uKeyDir), 0.0);
    float warmLambert = max(dot(N, uWarmDir), 0.0);

    vec3 col;
    float alpha;

    if (vMat < 0.5) {
      // 0 透明冰：深蓝厚度折射 + 冷银反射 + 棱缘菲涅尔高光
      // 受光面偏冰蓝、背光面沉入深蓝，避免整枝读成白纸
      vec3 body = mix(uDeep * (0.55 + 0.35 * cloud), uIce * 0.42, 0.12 + 0.58 * keyLambert + 0.2 * cloud);
      col = mix(body, skyRef * 0.52, 0.24);
      col += uIce * keyLambert * 0.1;
      col += uSilver * spec * 1.35;
      col += uSilver * rim * (0.62 + 0.34 * cloud);
      col += uIce * trans * (0.34 + 0.16 * cloud);
      // 内部细纹：沿枝轴的冰裂纹理
      float stri = smoothstep(0.56, 0.86, fcFbm(vec3(vAlong * (24.0 + 12.0 * habitDetail) + vTone * 5.0, vLocal.x * 5.0, vTone * 7.0)));
      col += uSilver * stri * 0.18 * (0.4 + 0.6 * keyLambert);
      col += uSilver * front * 0.72;
      alpha = 0.5 + rim * 0.38 + spec * 0.45 + front * 0.3;
      // 晶核薄片更透亮：不把自己压成一块不透明宝石
      if (vDepth < -0.5) {
        alpha *= 0.62;
        col = mix(col, uIce * 0.58 + uSilver * rim * 0.5, 0.22);
      }
    } else if (vMat < 1.5) {
      // 1 霜化冰：乳白漫反射 + 柔反射 + 霜粒
      vec3 milk = uFrost * (0.18 + 0.28 * keyLambert + 0.16 * cloud);
      col = mix(mix(uDeep * 0.66, uIce * 0.4, 0.42), milk, 0.48);
      col += uSilver * spec * 0.5;
      col += uFrost * rim * (0.28 + 0.3 * grain);
      col += uSilver * front * 0.8;
      alpha = 0.5 + rim * 0.3 + front * 0.2;
    } else if (vMat < 2.5) {
      // 2 霜晶结构：微结构亮度随受光与视角变化
      float ang = 0.5 + 0.5 * dot(N, normalize(uKeyDir + V));
      col = uDeep * 0.45 + uFrost * (0.05 + 0.42 * needle * (0.4 + 0.6 * ang));
      col += uIce * 0.18 * (0.4 + 0.6 * cloud) * ang;
      col += uSilver * rim * 0.42;
      col += uSilver * front * 0.7;
      alpha = 0.4 + 0.32 * needle + rim * 0.22 + front * 0.2;
    } else {
      // 3 前景剪影冰枝：贴镜头的暗蓝大枝，只留棱缘银边与极淡霜粒，
      // 与中景透亮枝晶拉开影调层次（近暗远亮，形成框景）
      vec3 body = uDeep * (0.5 + 0.36 * cloud) + uIce * (0.045 + 0.05 * keyLambert);
      col = body;
      col += uSilver * rim * (0.62 + 0.3 * keyLambert) * (0.75 + 0.25 * grain);
      col += uIce * keyLambert * 0.08;
      col += uFrost * 0.07 * smoothstep(0.58, 0.92, grain);
      col += uSilver * front * 0.6;
      alpha = 0.86 + rim * 0.1;
    }

    // 枝面细霜：霜量随参数与受光变化
    float frostMask = vFrost * uFrostAmt * smoothstep(0.35, 0.8, grain) * (0.4 + 0.6 * keyLambert);
    col = mix(col, uFrost * (0.62 + 0.25 * cloud), frostMask * 0.38);
    alpha += frostMask * 0.12;

    // 破晓：淡金只落在朝向远处暖光的表面与棱缘，透射也微偏暖；整体仍以冷调为主
    col += uWarm * uDawn * (
      0.05 * warmLambert
      + 0.16 * rim * (0.35 + 0.65 * warmLambert)
      + 0.05 * trans
    );

    // 空气透视与冷雾
    float dist = distance(cameraPosition, vWorldPos);
    float fogF = 1.0 - exp(-dist * uFogDensity);
    float haze = clamp(fogF + vHaze, 0.0, 1.0);
    col = mix(col, uMist, haze * 0.82);
    alpha *= mix(1.0, 0.42, haze);
    alpha = clamp(alpha, 0.0, 0.95);

    gl_FragColor = vec4(col, alpha);
  }
`;

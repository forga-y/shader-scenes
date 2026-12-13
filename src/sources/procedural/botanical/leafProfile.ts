import * as THREE from 'three';

/**
 * 小叶（leaflet）几何参数模型。
 *
 * 与花瓣同理：叶形由参数决定，而不是由物种枚举决定。
 * 牡丹的小叶通常呈卵状披针形并带少数深裂，莲与梅的叶则是另外一组参数。
 *
 * 关键设计原则：**叶片必须有横截面曲率**。
 * 只靠轮廓 + 纵向下垂的叶片在渲染里必然读成“剪纸”，
 * 因为它无法产生沿中脉的明暗交界线，也无法在受光时出现高光带。
 */
export interface LeafProfile {
  length: number;
  width: number;
  /** 0 = 披针形（最宽处靠基部），1 = 卵形（最宽处靠中部） */
  ovateness: number;
  /** 叶尖收束的锐度：越小越尖，1 = 线性收束 */
  tipFalloff: number;
  /** 叶缘锯齿幅度（相对半宽） */
  serration: number;
  /** 锯齿频率（沿长度的周期数） */
  serrationFreq: number;
  /** 深裂数量（0 = 不分裂） */
  lobeCount: number;
  /** 深裂深度（相对半宽） */
  lobeDepth: number;
  /** 深裂的高斯半宽（沿长度的归一化宽度）；过窄会因采样不足变成尖刺 */
  lobeWidth: number;
  /** 深裂起始位置（沿长度） */
  lobeStart: number;
  /** 深裂覆盖的区间长度（沿长度） */
  lobeSpan: number;
  /** 中脉折角斜率：两半叶片沿中脉向上折成 V 形 */
  midribCrease: number;
  /** 半叶鼓起：每半片叶在主脉与叶缘之间向上隆起 */
  bladeBulge: number;
  /** 叶缘下卷 */
  marginCurl: number;
  /** 沿长度的拱起（先升后降），让叶片不是一块平板 */
  bladeArch: number;
  /** 叶尖下垂 */
  droop: number;
  /** 叶缘波状起伏幅度（相对半宽） */
  waveAmp: number;
  /** 叶缘波状起伏频率 */
  waveFreq: number;
  /** 沿长度的扭转（弧度） */
  twist: number;
}

export const DEFAULT_LEAF_PROFILE: LeafProfile = {
  length: 1.2,
  width: 0.5,
  ovateness: 0.45,
  tipFalloff: 0.8,
  serration: 0.02,
  serrationFreq: 9,
  lobeCount: 0,
  lobeDepth: 0,
  lobeWidth: 0.085,
  lobeStart: 0.25,
  lobeSpan: 0.55,
  midribCrease: 0.34,
  bladeBulge: 0.14,
  marginCurl: 0.2,
  bladeArch: 0.09,
  droop: 0.3,
  waveAmp: 0.04,
  waveFreq: 1.5,
  twist: 0.1,
};

export function createLeafProfile(overrides: Partial<LeafProfile>): LeafProfile {
  return { ...DEFAULT_LEAF_PROFILE, ...overrides };
}

/** 轮廓下限：叶基与叶尖永远保留一点宽度，避免网格塌成一点而产生垃圾法线 */
const MIN_OUTLINE = 0.05;

/**
 * 构建小叶曲面。
 * 叶片基部固定在 (0, 0, 0)，沿 +Y 伸展，+Z 为叶面法向。
 */
export function createLeafGeometryFromProfile(
  profile: LeafProfile,
  uSegments = 18,
  vSegments = 40,
): THREE.BufferGeometry {
  const cols = Math.max(4, Math.floor(uSegments)) + 1;
  const rows = Math.max(4, Math.floor(vSegments)) + 1;

  const positions = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices: number[] = [];

  let p3 = 0;
  let p2 = 0;

  for (let iy = 0; iy < rows; iy++) {
    const v = iy / (rows - 1);

    // 轮廓：最宽处位置由 ovateness 连续控制
    const peak = 0.3 + 0.35 * profile.ovateness;
    const rise = Math.sin(Math.min(1, v / peak) * Math.PI * 0.5);
    const fall = Math.pow(
      Math.max(0, 1 - Math.max(0, (v - peak) / (1 - peak))),
      profile.tipFalloff,
    );
    const baseOutline = Math.pow(rise, 0.8) * fall;

    // 锯齿只在中段生效，避免叶尖与叶基出现尖角
    const midWindow = Math.sin(v * Math.PI);
    const serration =
      1 + profile.serration * Math.sin(v * Math.PI * 2 * profile.serrationFreq) * midWindow;

    // 深裂：少数几个高斯凹口，比正弦锯齿更像真实的羽状裂
    let lobe = 1;
    if (profile.lobeCount > 0 && profile.lobeDepth > 0) {
      for (let i = 0; i < profile.lobeCount; i++) {
        const center =
          profile.lobeStart + ((i + 0.5) / profile.lobeCount) * profile.lobeSpan;
        const d = (v - center) / Math.max(0.02, profile.lobeWidth);
        lobe -= profile.lobeDepth * Math.exp(-d * d) * midWindow;
      }
    }

    const outline = Math.max(MIN_OUTLINE, baseOutline * serration * lobe);
    const halfWidth = profile.width * 0.5 * outline;

    // 纵向：拱起 + 叶尖下垂
    const longitudinal =
      profile.bladeArch * Math.sin(v * Math.PI) * profile.length -
      profile.droop * Math.pow(v, 1.8) * profile.length;

    // 沿长度的扭转：绕叶轴旋转横截面
    const twistAngle = profile.twist * (v - 0.3);
    const cosT = Math.cos(twistAngle);
    const sinT = Math.sin(twistAngle);

    for (let ix = 0; ix < cols; ix++) {
      const uNorm = ix / (cols - 1);
      const u = uNorm * 2 - 1;
      const absU = Math.abs(u);
      const side = u < 0 ? -1 : 1;

      // 横截面：V 形中脉折角 + 半叶鼓起 - 叶缘下卷 + 叶缘波状起伏
      const margin = Math.max(0, (absU - 0.55) / 0.45);
      const crossSection =
        halfWidth *
        (profile.midribCrease * absU +
          profile.bladeBulge * Math.sin(absU * Math.PI) -
          profile.marginCurl * margin * margin +
          profile.waveAmp *
            Math.pow(absU, 1.5) *
            Math.sin(v * Math.PI * 2 * profile.waveFreq + side * 1.3));

      const localX = u * halfWidth;
      const localZ = crossSection;

      positions[p3++] = localX * cosT + localZ * sinT;
      positions[p3++] = v * profile.length;
      positions[p3++] = longitudinal - localX * sinT + localZ * cosT;
      uvs[p2++] = uNorm;
      uvs[p2++] = v;
    }
  }

  for (let iy = 0; iy < rows - 1; iy++) {
    for (let ix = 0; ix < cols - 1; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

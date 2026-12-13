import * as THREE from 'three';
import {
  createLeafGeometryFromProfile,
  createLeafProfile,
  type LeafProfile,
} from './botanical/leafProfile';
import {
  createPetalGeometryFromProfile,
  createPetalProfile,
  evaluatePetalPoint as evaluateProfilePoint,
  evaluatePetalSurface as evaluateProfileSurface,
  type PetalProfile,
} from './botanical/petalProfile';
import { createCurvedFilamentGeometry as createFilament } from './botanical/buildFlower';

/**
 * 兼容层：旧的 `PetalShapeParams` 形状参数。
 *
 * 真正的曲面模型已经迁移到 `botanical/petalProfile.ts`，
 * 这里只把旧字段翻译成新的参数族，保证琉璃莲华等既有效果不需要改动。
 * 新作品请直接使用 `PetalProfile`。
 */
export interface PetalShapeParams {
  width: number;
  length: number;
  cupDepth: number;
  edgeCurl: number;
  tipRecurve: number;
  ruffleFreq: number;
  ruffleAmp: number;
  phaseOffset: number;
  /** 'peony' 生成宽圆丰润的牡丹瓣；默认 'lotus' 保持尖瓣形态 */
  shapeStyle?: 'peony' | 'lotus';
}

/** 两种经典轮廓的预设：新代码应优先直接给出 PetalProfile */
const OUTLINE_PRESETS: Record<'peony' | 'lotus', Partial<PetalProfile>> = {
  peony: {
    clawWidth: 0.14,
    bellyPosition: 0.68,
    bellySharpness: 0.72,
    apexTaper: 0.14,
    shoulder: 0.22,
    shoulderPower: 2.6,
    notchCount: 2,
    notchDepth: 0.05,
    marginWave: 0.02,
    marginWaveFreq: 1.4,
    asymmetry: 0.045,
    cupBias: 0.32,
  },
  lotus: {
    clawWidth: 0.13,
    bellyPosition: 0.42,
    bellySharpness: 0.76,
    apexTaper: 0.86,
    shoulder: 0.08,
    shoulderPower: 2.0,
    notchCount: 0,
    notchDepth: 0,
    marginWave: 0,
    marginWaveFreq: 1,
    asymmetry: 0.04,
    cupBias: 0.2,
  },
};

/** 把旧的形状参数翻译成新的花瓣曲面参数 */
export function toPetalProfile(params: PetalShapeParams): PetalProfile {
  const outline = OUTLINE_PRESETS[params.shapeStyle ?? 'lotus'];
  return createPetalProfile({
    ...outline,
    width: params.width,
    length: params.length,
    cupDepth: params.cupDepth,
    edgeCurl: params.edgeCurl,
    tipRecurve: params.tipRecurve,
    ruffleFreq: params.ruffleFreq,
    ruffleAmp: params.ruffleAmp,
    phase: params.phaseOffset,
  });
}

/** @deprecated 新代码请使用 `PetalProfile` 与 `evaluatePetalPoint(profile)` */
export function evaluatePetalPoint(
  u: number,
  v: number,
  params: PetalShapeParams,
  out: THREE.Vector3,
): THREE.Vector3 {
  return evaluateProfilePoint(u, v, toPetalProfile(params), out);
}

/** @deprecated 新代码请使用 `PetalProfile` 与 `evaluatePetalSurface(profile)` */
export function evaluatePetalSurface(
  u: number,
  v: number,
  params: PetalShapeParams,
  outPos: THREE.Vector3,
  outNormal: THREE.Vector3,
): void {
  evaluateProfileSurface(u, v, toPetalProfile(params), outPos, outNormal);
}

/** @deprecated 新代码请使用 `createPetalGeometryFromProfile` */
export function createPetalGeometry(
  params: PetalShapeParams,
  uSegments = 34,
  vSegments = 38,
  thickness = 0,
): THREE.BufferGeometry {
  return createPetalGeometryFromProfile(toPetalProfile(params), {
    uSegments,
    vSegments,
    thickness,
  });
}

export const createCurvedFilamentGeometry = createFilament;

/** @deprecated 新代码请使用 `createLeafGeometryFromProfile` */
export function createPeonyLeafGeometry(length = 1.25, width = 0.56): THREE.BufferGeometry {
  const profile: LeafProfile = createLeafProfile({ length, width });
  return createLeafGeometryFromProfile(profile);
}

export type { LeafProfile, PetalProfile };

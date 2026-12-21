import * as THREE from 'three';
import { TAU } from '../../utils/math';

/** 所有包络都是归一化进度的解析函数：暂停、回帧、循环落在同一帧。 */
function ramp(p: number, from: number, to: number): number {
  if (to <= from) return p >= to ? 1 : 0;
  const t = Math.max(0, Math.min(1, (p - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function pulse(p: number, a: number, b: number, c: number, d: number): number {
  return ramp(p, a, b) * (1 - ramp(p, c, d));
}

/** 风：两阵主风 + 一段余风；p=0/1 都只有极轻的底噪，闭环逐项相等。 */
export function windEnvelope(p: number): number {
  const first = pulse(p, 0.11, 0.19, 0.32, 0.47);
  const second = pulse(p, 0.42, 0.5, 0.62, 0.74) * 0.92;
  const echo = pulse(p, 0.76, 0.8, 0.86, 0.93) * 0.3;
  return 0.02 + first + second + echo;
}

/** 草浪领先树冠约 1 秒；用环绕相位取样，首尾仍相等。 */
export function grassWindEnvelope(p: number): number {
  return windEnvelope((p + 0.035) % 1);
}

/** 离枝：叶柄超过临界角后才开始，高潮前后达到峰值，归幕前退场。 */
export function shedEnvelope(p: number): number {
  const main = pulse(p, 0.245, 0.29, 0.66, 0.76) * 0.92;
  const echo = pulse(p, 0.775, 0.8, 0.86, 0.905) * 0.13;
  return main + echo;
}

/** 云隙：开场已有低位斜阳，高潮打开一道光柱，归幕回到开场读数。 */
export function lightEnvelope(p: number): number {
  return 0.42 + 0.58 * pulse(p, 0.48, 0.53, 0.62, 0.73);
}

/** 雾：阵风把雾拉斜一档，余风后回到开场的厚度。 */
export function mistEnvelope(p: number): number {
  return 0.46 + 0.16 * pulse(p, 0.12, 0.18, 0.34, 0.46);
}

/** 闭环风相位：30 秒内三个整数周期，所有 sin/cos 频率也取整数倍。 */
export function windPhase(p: number): number {
  return p * TAU * 3;
}

const AZIMUTH = (56.4 * Math.PI) / 180;

export function sunDirection(elevationDeg: number, target = new THREE.Vector3()): THREE.Vector3 {
  const elevation = (elevationDeg * Math.PI) / 180;
  return target
    .set(
      Math.sin(AZIMUTH) * Math.cos(elevation),
      Math.sin(elevation),
      -Math.cos(AZIMUTH) * Math.cos(elevation),
    )
    .normalize();
}

export interface WindMapleFrame {
  progress: number;
  wind: number;
  grassWind: number;
  shed: number;
  light: number;
  mist: number;
  phase: number;
  sunDirection: THREE.Vector3;
}

export function evaluateWindMaple(progress: number, sunAngle: number, windScale: number): WindMapleFrame {
  return {
    progress,
    wind: windEnvelope(progress) * windScale,
    grassWind: grassWindEnvelope(progress) * windScale,
    shed: shedEnvelope(progress),
    light: lightEnvelope(progress),
    mist: mistEnvelope(progress),
    phase: windPhase(progress),
    sunDirection: sunDirection(sunAngle),
  };
}

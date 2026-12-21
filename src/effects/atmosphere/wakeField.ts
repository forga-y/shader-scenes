import * as THREE from 'three';

/**
 * 局部更新的阻尼耦合弹簧场（尾迹场）。
 *
 * 移植自参考实现 `storm-meadow/wake.js`：在地面网格上维护两分量弹簧位移与速度，
 * 指针笔画给局部单元施加推力，弹簧带着阻尼回弹并把扰动传给邻居。
 * 只有被触碰的矩形及其邻域参与每帧积分，静止单元自动归零退出，避免全图更新。
 *
 * 输出是一张 RG8 纹理：rg = 128 + 127 * lean，GLSL 采样后按
 * `(tex.rg - 128/255) * 255/127` 解回 [-1,1] 的位移方向。
 */

export interface WakeHit {
  x: number;
  z: number;
  /** 命中点到相机的距离，决定笔画半径（远处的笔更宽） */
  distance: number;
}

export interface WakeField {
  /** 一次笔画：把 a→b 段按弧长步进压入弹簧场 */
  comb(a: WakeHit, b: WakeHit, firm: number): void;
  /** 指针停在一点时的持续按压 */
  press(point: WakeHit, dt: number): void;
  /** 推进弹簧积分，dt 为秒 */
  update(dt: number): void;
  /** 供 GLSL 使用的采样纹理，随场更新 */
  readonly texture: THREE.DataTexture;
  /** 纹理覆盖的世界范围：uv = (xz - origin) / span */
  readonly origin: readonly [number, number];
  readonly span: number;
  /** 是否有仍在运动的单元（无扰动时场景可完全跳过该层） */
  readonly active: boolean;
  dispose(): void;
}

export interface WakeFieldOptions {
  /** 场中心的世界坐标 */
  pivot: readonly [number, number];
  /** 覆盖半径（米），实际边长为 2*shore + margin */
  shore?: number;
  /** 网格分辨率（米/格），默认 0.16 */
  cell?: number;
}

const { hypot, exp, min, max, floor, ceil, round } = Math;

export function createWakeField(options: WakeFieldOptions): WakeField {
  const { pivot } = options;
  const shore = options.shore ?? 9;
  const margin = 16;
  const cell = options.cell ?? 0.16;
  const span = 2 * shore + margin;
  const size = round(span / cell);
  const x0 = pivot[0] - span / 2;
  const z0 = pivot[1] - span / 2;
  const row = 2 * size;

  const lean = new Float32Array(row * size);
  const speed = new Float32Array(row * size);
  const pixels = new Uint8Array(row * size).fill(128);
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;

  let left = size;
  let right = 0;
  let top = size;
  let bottom = 0;

  function include(i: number, j: number, radius: number): void {
    left = max(1, min(left, i - radius));
    right = min(size - 2, max(right, i + radius));
    top = max(1, min(top, j - radius));
    bottom = min(size - 2, max(bottom, j + radius));
  }

  function press(
    x: number,
    z: number,
    radius: number,
    rate: number,
    firm: number,
    dx: number,
    dz: number,
  ): void {
    const u = (x - x0) / cell;
    const v = (z - z0) / cell;
    const reach = ceil((1.6 * radius) / cell);
    include(floor(u), floor(v), reach);
    for (let j = max(top, floor(v) - reach); j <= min(bottom, floor(v) + reach); j += 1) {
      for (let i = max(left, floor(u) - reach); i <= min(right, floor(u) + reach); i += 1) {
        const ox = ((i + 0.5 - u) * cell) / radius;
        const oz = ((j + 0.5 - v) * cell) / radius;
        const falloff = 1 - (ox * ox + oz * oz) / 2.25;
        if (falloff <= 0) continue;
        const pull = 1 - exp(-rate * falloff * falloff);
        // 去掉径向推力中沿笔画前进的分量，避免把草压成一条直线
        const along = ox * dx + oz * dz;
        const sx = ox - along * dx;
        const sz = oz - along * dz;
        const spread = 0.88 / max(0.38, hypot(sx, sz));
        const k = 2 * i + j * row;
        lean[k] += ((0.72 * dx + sx * spread) * firm - lean[k]) * pull;
        lean[k + 1] += ((0.72 * dz + sz * spread) * firm - lean[k + 1]) * pull;
        speed[k] *= 1 - pull;
        speed[k + 1] *= 1 - pull;
        texture.needsUpdate = true;
      }
    }
  }

  return {
    comb(a, b, firm) {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = hypot(dx, dz);
      // 相邻两条射线可能命中山谷两侧，间距过大时不连笔
      const distance = min(a.distance, b.distance);
      if (!length || length > 0.35 * distance) return;
      const radius = max(0.34, 0.062 * distance);
      const steps = ceil(length / radius);
      const rate = (1.65 * length) / (radius * steps);
      for (let i = 0; i < steps; i += 1) {
        const t = (i + 0.5) / steps;
        press(a.x + dx * t, a.z + dz * t, radius, rate, firm, dx / length, dz / length);
      }
    },

    press(point, dt) {
      press(point.x, point.z, 0.088 * point.distance, 18 * dt, 1, 0, 0);
    },

    update(dt) {
      if (right < left) return;
      const damping = exp(-3.8 * dt);
      const coupling = (0.85 / cell) ** 2;
      for (let j = top; j <= bottom; j += 1) {
        for (let k = j * row + 2 * left; k < j * row + 2 * (right + 1); k += 1) {
          const laplace =
            lean[k - 2] + lean[k + 2] + lean[k - row] + lean[k + row] - 4 * lean[k];
          speed[k] = (speed[k] + dt * (coupling * laplace - 14 * lean[k])) * damping;
        }
      }
      const x1 = left;
      const x2 = right;
      const z1 = top;
      const z2 = bottom;
      left = top = size;
      right = bottom = 0;
      for (let j = z1; j <= z2; j += 1) {
        for (let i = x1; i <= x2; i += 1) {
          const first = j * row + 2 * i;
          for (let k = first; k <= first + 1; k += 1) {
            lean[k] += dt * speed[k];
            if (lean[k] ** 2 + (speed[k] * 0.15) ** 2 < 0.00001) {
              lean[k] = speed[k] = 0;
            } else {
              include(i, j, 1);
            }
            pixels[k] = 128 + round(127 * max(-1, min(1, lean[k])));
          }
        }
      }
      texture.needsUpdate = true;
    },

    get active() {
      return right >= left;
    },
    texture,
    origin: [x0, z0] as const,
    span,
    dispose() {
      texture.dispose();
    },
  };
}

/** GLSL 采样片段：`wmWake(p)` 返回 [-1,1] 的两分量地面位移方向 */
export const WAKE_GLSL = /* glsl */ `
  uniform sampler2D uWakeMap;
  uniform vec2 uWakeOrigin;
  uniform float uWakeSpan;
  vec2 wmWake(vec2 p) {
    vec2 uv = (p - uWakeOrigin) / uWakeSpan;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec2(0.0);
    return (texture2D(uWakeMap, uv).rg - vec2(128.0 / 255.0)) * (255.0 / 127.0);
  }
`;

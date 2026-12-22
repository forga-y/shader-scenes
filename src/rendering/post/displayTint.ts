/**
 * 显示域色板变换：氛围层 `look` 的公共原语。
 *
 * 在显示域（成片 sRGB 数值）里做「按 luma 饱和拉伸 → 乘亮度 → 通道偏移」，
 * 再编码回 `#rrggbb`。`sat=1 / gain=1 / shift=[1,1,1]` 时逐项恒等，因此
 * `natural` 可以直接复用同一套 transformPalette 而得到原始色板。
 *
 * 为什么在显示域而不是线性域：色板槽最终要么直接写进显示域直出的着色器
 * （wind-maple 的 `wmDisplay()` 坐标），要么由 three 的 sRGB→线性转换进灯光；
 * 在显示域调色才能让「压暗偏青 / 提纯偏金」在成片上可预期。
 */
export type DisplayTintShift = readonly [number, number, number];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function tintDisplayColor(
  hex: string,
  sat: number,
  gain: number,
  shift: DisplayTintShift,
): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const rr = clamp01((l + (r - l) * sat) * gain * shift[0]);
  const gg = clamp01((l + (g - l) * sat) * gain * shift[1]);
  const bb = clamp01((l + (b - l) * sat) * gain * shift[2]);
  const to = (v: number): string => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${to(rr)}${to(gg)}${to(bb)}`;
}

import * as THREE from 'three';

/**
 * 显示域颜色工具。
 *
 * 参考 `wind-maple` 是显示域直出（无色调映射、无线性光照）：它的所有公式产出的
 * 都是最终屏幕上的 sRGB 数值。本项目在线性工作空间合成、最后统一经过 ACESFilmic
 * 与 sRGB 编码，所以直接复用参考公式的着色器需要：
 *   1. 在显示域里完成配色与调色（与参考逐行一致）；
 *   2. 把结果交给 GLSL `wmDisplay()` 反解成场景线性值（见 maple/shaders.ts）。
 * 传给这些着色器的 uniform / 顶点色也必须保持显示域原始数值，不能用 THREE.Color
 * 默认的 sRGB→线性转换。`displayColor()` 就是为此准备的。
 */

/** 把 '#rrggbb' 解析为显示域原始数值（不做 sRGB→线性转换） */
export function displayColor(hex: string, out = new THREE.Color()): THREE.Color {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return out.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
}

/** 显示域数值写进颜色（不做空间转换） */
export function setDisplayRGB(out: THREE.Color, r: number, g: number, b: number): THREE.Color {
  return out.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
}

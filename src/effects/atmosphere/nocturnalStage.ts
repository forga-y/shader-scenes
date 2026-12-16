import * as THREE from 'three';
import { createStudioBackdrop } from '../../rendering/backdrop/createStudioBackdrop';
import { createLightVeil } from '../../rendering/atmosphere/createLightVeil';
import { createBokehDust, type BokehDustSystem } from '../../rendering/particles/createBokehDust';
import type { BloomConfig } from '../../types/scene';
import type { GradeConfig } from '../../rendering/post/createGradePass';
import type { Effect, EffectContext, EffectFrameState } from '../types';

export interface NocturnalStageOptions {
  /** 主体背后的光池颜色；通常取与主体成对比的冷色 */
  poolColor: string;
  /** 画面边缘 / 地面暗部颜色 */
  outerColor: string;
  /** 画面上方受光墙面的颜色 */
  topColor: string;
  /** 光池亮度：太低主体会糊进黑底，太高会变成“打光板” */
  poolIntensity: number;
  poolRadius: number;
  /** 主光在空气中形成的斜向洗亮强度 */
  keyWash: number;

  /** 前景空气光颜色：应当比主体更冷，制造冷暖分离 */
  veilColor: string;
  veilIntensity: number;
  veilCone: number;
  hazeBand: number;
  hazeHeight: number;

  /** 景深尘埃 */
  dustCount: number;
  dustRadius: [number, number];
  dustHeight: [number, number];
  dustFocus: number;
  dustAperture: number;
  dustBaseSize: number;
  dustIntensity: number;
  dustCoolColor: string;
  /** 对焦主体（世界坐标）：尘埃对焦距离每帧按相机到该点的距离计算，默认原点 */
  focusTarget?: [number, number, number];

  /** 后处理：暗调古典的典型配方 */
  bloom: Partial<BloomConfig>;
  exposure: number;
  fog: { color: string; density: number };
  grade: GradeConfig;
}

/**
 * 夜景舞台效果。
 *
 * 这是从 `peony-glow` 里抽出来的第一个**效果**，因为它是“效果维度缺失”最典型的受害者：
 * 背景光池 + 空气光幕 + 景深尘埃 + 暗调调色 + 主光跟随相机，
 * 这五件事没有一件与牡丹有关，却在原来的场景文件里占了 60 行。
 * 第二个夜景作品想复用只能复制粘贴——复制出来的东西迟早会漂移。
 *
 * 现在它是一段可插拔的视觉行为：
 * 换个 `poolColor` / `veilColor` / `grade`，同一套光学逻辑就能服务别的夜景。
 */
export interface NocturnalStage extends Effect {
  /** 尘埃主色随场景配色切换 */
  setColor(hex: string): void;
  /** 尘埃亮度驱动：传入主体的当前辉度，让颗粒随光浪一起明灭 */
  setParam(key: 'dustLevel', value: number): void;
}

export function createNocturnalStage(options: NocturnalStageOptions): NocturnalStage {
  let context: EffectContext | null = null;
  let backdrop: THREE.Mesh | null = null;
  let veil: THREE.Mesh | null = null;
  let dust: BokehDustSystem | null = null;

  const keyView = new THREE.Vector3();
  const focusPoint = new THREE.Vector3(...(options.focusTarget ?? [0, 0, 0]));
  // 尘埃亮度由场景的“主体光强”驱动：光浪上来时空气里的颗粒也跟着亮一下。
  // 默认 1 对应“主体处于基准辉度”，场景每帧用 setParam('dustLevel', v) 更新。
  let dustLevel = 1;

  return {
    id: 'nocturnal-stage',

    attach(ctx) {
      context = ctx;

      backdrop = createStudioBackdrop({
        innerColor: options.poolColor,
        outerColor: options.outerColor,
        topColor: options.topColor,
        floorColor: options.outerColor,
        intensity: options.poolIntensity,
        radius: options.poolRadius,
        keyWash: options.keyWash,
        dither: 0.02,
      });
      ctx.scene.add(backdrop);

      veil = createLightVeil({
        color: options.veilColor,
        intensity: options.veilIntensity,
        cone: options.veilCone,
        hazeBand: options.hazeBand,
        hazeHeight: options.hazeHeight,
      });
      ctx.scene.add(veil);

      dust = createBokehDust({
        count: options.dustCount,
        radius: options.dustRadius,
        height: options.dustHeight,
        focus: options.dustFocus,
        aperture: options.dustAperture,
        baseSize: options.dustBaseSize,
        color: options.veilColor,
        coolColor: options.dustCoolColor,
        intensity: options.dustIntensity,
      });
      ctx.scene.add(dust.points);

      // 后处理收口：舞台效果自己决定这套夜景的曝光、雾、泛光与调色
      ctx.post.setBloom({ enabled: true, ...options.bloom });
      ctx.post.setExposure(options.exposure);
      ctx.post.setFog(options.fog.color, options.fog.density);
      ctx.post.setGrade(options.grade);
    },

    update(state: EffectFrameState) {
      const ctx = context;
      if (!ctx) return;

      dust?.update(state.elapsed, 0.75 + dustLevel * 0.35);
      // 对焦平面跟随主体：相机因画幅/机位后退时，尘埃不会整场失焦成大圆斑
      dust?.setFocus(ctx.camera.position.distanceTo(focusPoint));

      // 把主光方向投影到屏幕空间：背景与光幕是屏幕空间图层，
      // 但“光从哪边来”取决于相机；写死方向会在镜头转过去时出错。
      keyView.copy(ctx.keyDirection).transformDirection(ctx.camera.matrixWorldInverse);
      const planar = Math.hypot(keyView.x, keyView.y);
      if (planar < 1e-3) return;

      const dirX = keyView.x / planar;
      const dirY = keyView.y / planar;
      // 视图空间 -Z 是画面深处：光在主体背后时空气散射最强
      const backlit = THREE.MathUtils.clamp(0.5 - keyView.z * 0.5, 0, 1);

      if (backdrop) {
        const u = (backdrop.material as THREE.ShaderMaterial).uniforms;
        (u.uKeyDir.value as THREE.Vector2).set(dirX, dirY);
        u.uKeyWash.value = 0.2 + 0.3 * backlit;
        u.uTime.value = state.elapsed;
      }

      if (veil) {
        const u = (veil.material as THREE.ShaderMaterial).uniforms;
        (u.uKeyDir.value as THREE.Vector2).set(dirX, dirY);
        u.uCone.value = 0.45 + 0.75 * backlit;
        u.uTime.value = state.elapsed;
      }
    },

    setParam(key: string, value: number | boolean | string) {
      if (key === 'dustLevel' && typeof value === 'number') dustLevel = value;
    },

    setColor(hex: string) {
      dust?.setColor(hex);
    },

    dispose() {
      if (context) {
        if (backdrop) context.scene.remove(backdrop);
        if (veil) context.scene.remove(veil);
        if (dust) {
          context.scene.remove(dust.points);
          dust.dispose();
        }
      }
      backdrop?.geometry.dispose();
      (backdrop?.material as THREE.Material | undefined)?.dispose();
      veil?.geometry.dispose();
      (veil?.material as THREE.Material | undefined)?.dispose();
      backdrop = null;
      veil = null;
      dust = null;
      context = null;
    },
  };
}

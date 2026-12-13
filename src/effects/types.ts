import type * as THREE from 'three';
import type { BloomConfig } from '../types/scene';
import type { GradeConfig } from '../rendering/post/createGradePass';

/**
 * 效果（Effect）契约。
 *
 * 三个维度的分工：
 *
 * ```
 * 物体 subjects/   东西是什么   —— 形态、材质、身份（牡丹、蝶群、瓶）
 * 效果 effects/    怎么被看见   —— 可复用的视觉处理（夜舞台、花期动效、露水凝结）
 * 场景 scenes/     这一件作品   —— 把若干物体 + 若干效果 + 时间轴 + 相机组合起来
 * ```
 *
 * 效果是**可插拔的视觉行为**，不是一件作品：
 * 它不知道画面里有几朵花、镜头在哪、时间轴有几幕。
 * 它只知道“给我一个场景上下文，我在里面负责一段视觉表现，并且能被逐帧驱动”。
 *
 * 判据：
 * - 能被两个不同场景以不同参数复用 → 效果
 * - 只在某一个场景里成立 → 那是场景的一部分，不该单独成模块
 */
export interface EffectFrameState {
  /** 时间轴当前秒数 */
  elapsed: number;
  /** 步进间隔 */
  delta: number;
  /** 归一化进度 0..1（时间轴循环或拖拽 seek 后都保证连续） */
  progress: number;
  /** 系统减弱动态偏好；效果应据此收束振幅 */
  reducedMotion: boolean;
}

/**
 * 效果可以写入的后处理通道。
 *
 * 舞台类效果（背景光池 / 空气光 / 调色）天然需要调整泛光与色调，
 * 否则“夜景”只能是一堆 3D 图层而没有统一的光学收口。
 * 场景把自己的上下文以结构类型传进来即可，不需要额外适配器。
 */
export interface EffectPostSink {
  setBloom(config: Partial<BloomConfig>): void;
  setExposure(exposure: number): void;
  setGrade(config: GradeConfig): void;
  setFog(color: string | null, density?: number): void;
}

/** 效果可读取的场景上下文（只读；效果不允许反向改动场景状态） */
export interface EffectContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  isSoftwareGl: boolean;
  /** 世界空间主光方向快照，用于屏幕空间氛围层跟随相机 */
  keyDirection: THREE.Vector3;
  /** 后处理通道 */
  post: EffectPostSink;
}

export interface Effect {
  readonly id: string;
  /** 挂载到场景后调用一次，用于创建图层并加入 scene */
  attach(context: EffectContext): void;
  update(state: EffectFrameState): void;
  /** 参数变更；效果自己决定认识哪些 key */
  setParam?(key: string, value: number | boolean | string): void;
  /** 配色变更；只接收它需要的字段 */
  setColor?(hex: string): void;
  dispose(): void;
}

/** 效果工厂：让场景声明“我要哪种效果、什么参数”，而不是自己搭细节 */
export type EffectFactory<E extends Effect = Effect> = () => E;

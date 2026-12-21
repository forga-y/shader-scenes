import * as THREE from 'three';
import { createDewMaterial } from '../shared/dewMaterial';

/**
 * 莲瓣尖端的露珠系统。
 *
 * 脚本里只有两颗「达到临界质量」的主露珠，分两次坠落：
 * - 右前外轮瓣尖：8–12s 聚亮 → 12.8s 脱离 → 13.4s 落水（偏心微澜 A）；
 * - 左前外轮瓣尖：16–21s 凝出 → 21.2s 脱离 → 21.7s 落水（偏心微澜 B）。
 *
 * 所有状态都由归一化进度 `progress` 解析求值（可 seek、可循环、不存状态）：
 * 凝出（贴在瓣尖、半径长大）→ 坠落（向落点加速下落）→ 落水后隐藏。
 * 露珠的几何位置不在物体库算：瓣尖世界坐标由莲花主体每帧给出，
 * 这样花瓣开合时露珠始终贴在瓣尖上。
 */

export interface LotusDewEventSpec {
  id: string;
  /** 开始凝出的进度 */
  condenseStart: number;
  /** 脱离瓣尖的进度 */
  detachAt: number;
  /** 落水的进度（与水面涟漪的出生时刻一致） */
  impactAt: number;
  /** 落点（水面世界坐标 xz） */
  impactXZ: [number, number];
  /** 露珠半径（世界单位） */
  radius: number;
}

export interface LotusDewSystem {
  group: THREE.Group;
  /** 水珠材质（静态微珠可复用同一份） */
  material: THREE.MeshPhysicalMaterial;
  /** 逐帧求值；getTipWorld 返回瓣尖当前世界坐标 */
  update(progress: number, getTipWorld: (id: string) => THREE.Vector3): void;
  dispose(): void;
}

const _tip = new THREE.Vector3();
const _impact = new THREE.Vector3();

export function createLotusDewSystem(options: {
  events: LotusDewEventSpec[];
  isSoftwareGl: boolean;
  envMap: THREE.Texture;
}): LotusDewSystem {
  const group = new THREE.Group();
  group.name = 'lotus-dew';
  const material = createDewMaterial(options.isSoftwareGl, options.envMap);
  const geometry = new THREE.SphereGeometry(1, 16, 12);

  interface DropRef {
    spec: LotusDewEventSpec;
    mesh: THREE.Mesh;
  }

  const drops: DropRef[] = options.events.map((spec) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `lotus-dew-${spec.id}`;
    mesh.visible = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    return { spec, mesh };
  });

  return {
    group,
    material,
    update(progress, getTipWorld) {
      for (const { spec, mesh } of drops) {
        // 落水之后到本轮结束都不再出现
        if (progress >= spec.impactAt || progress < spec.condenseStart) {
          mesh.visible = false;
          continue;
        }

        _tip.copy(getTipWorld(spec.id));

        if (progress < spec.detachAt) {
          // ---- 凝出：贴在瓣尖，半径按 smoothstep 长大，带一点将坠未坠的形变 ----
          const t = (progress - spec.condenseStart) / Math.max(1e-4, spec.detachAt - spec.condenseStart);
          const grow = THREE.MathUtils.smoothstep(t, 0, 1);
          const settle = 1 + Math.sin(t * Math.PI * 5) * 0.035 * (1 - t);
          const radius = spec.radius * grow * settle;
          mesh.visible = radius > 0.002;
          mesh.position.copy(_tip);
          // 略微垂在瓣尖下方，像挂在尖端的水珠
          mesh.position.y -= radius * 0.55;
          mesh.scale.set(radius * 0.94, radius * 1.06, radius * 0.94);
        } else {
          // ---- 坠落：y 自由落体（1 - t²），水平向落点线性靠拢 ----
          const t = (progress - spec.detachAt) / Math.max(1e-4, spec.impactAt - spec.detachAt);
          const startY = _tip.y - spec.radius * 0.4;
          _impact.set(spec.impactXZ[0], 0, spec.impactXZ[1]);
          const x = THREE.MathUtils.lerp(_tip.x, _impact.x, t);
          const z = THREE.MathUtils.lerp(_tip.z, _impact.z, t);
          const y = startY * (1 - t * t);
          mesh.visible = true;
          mesh.position.set(x, Math.max(y, 0), z);
          // 下落越快沿竖直方向略微拉长
          const stretch = 1 + t * 0.22;
          mesh.scale.set(spec.radius / Math.sqrt(stretch), spec.radius * stretch, spec.radius / Math.sqrt(stretch));
        }
      }
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * 虎首配色：四个色素位。
 *
 * 物体的"身份色"与场景的"展示色"分开：
 * 物体只声明毛色 / 白毛 / 条纹 / 光束 / 虹膜这五个槽位，
 * 场景层再补上 swatch 之类的展示字段（见 `scenes/tiger-awakening/config.ts`）。
 * 依赖方向是效果继承物体，绝不反向。
 */
export interface TigerPalette {
  id: string;
  name: string;
  /** 主体毛色（受光面） */
  fur: string;
  /** 白毛区：吻周、下颌、眼下颊斑 */
  furLight: string;
  /** 条纹压暗后残留的色（不是纯黑，否则条纹会变成"洞"） */
  stripe: string;
  /** 光束色：光柱、扫描线、被光束照亮的粒子 */
  beam: string;
  /** 虹膜 */
  eye: string;
}

export const DEFAULT_TIGER_PALETTE: TigerPalette = {
  id: 'ice-cyan-gold',
  name: '冰青古金',
  fur: '#35c9c2',
  furLight: '#e6fffb',
  stripe: '#082a30',
  beam: '#9ff7ef',
  eye: '#ffcb52',
};

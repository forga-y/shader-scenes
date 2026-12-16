import type { SceneRegistryEntry } from '../types/scene';
import { SCENE_DETAILS } from './sceneDetails';
import {
  PEONY_CAMERA_PRESETS,
  PEONY_PALETTES,
  PEONY_PARAMS,
  toScenePalettes,
} from '../scenes/peony-glow/config';
import {
  SILK_CAMERA_PRESETS,
  SILK_PALETTES,
  SILK_PARAMS,
} from '../scenes/silk-wave/config';
import {
  LOTUS_CAMERA_PRESETS,
  LOTUS_PALETTES,
  LOTUS_PARAMS,
} from '../scenes/crystal-lotus/config';
import {
  TIGER_CAMERA_PRESETS,
  TIGER_PALETTES,
  TIGER_PARAMS,
} from '../scenes/tiger-awakening/config';
import {
  VESPER_CAMERA_PRESETS,
  VESPER_PALETTES,
  VESPER_PARAMS,
} from '../scenes/vesper-bloom/config';
import {
  TREE_CAMERA_PRESETS,
  TREE_PALETTES,
  TREE_PARAMS,
} from '../scenes/memory-tree/config';
import {
  PLUM_CAMERA_PRESETS,
  PLUM_PALETTES,
  PLUM_PARAMS,
} from '../scenes/plum-rain/config';
import {
  FOUNTAIN_CAMERA_PRESETS,
  FOUNTAIN_PALETTES,
  FOUNTAIN_PARAMS,
} from '../scenes/particle-fountain/config';
import {
  WINGS_CAMERA_PRESETS,
  WINGS_PALETTES,
  WINGS_PARAMS,
} from '../scenes/nocturnal-wings/config';
import {
  GARDEN_CAMERA_PRESETS,
  GARDEN_PALETTES,
  GARDEN_PARAMS,
} from '../scenes/garden-of-light/config';

/**
 * Central Effect Registry — Single Source of Truth for the Homepage Portal.
 * Adding a new 3D / Shader experiment only requires creating a folder under
 * src/effects/<id>/ and registering its metadata + lazy loader below.
 */
export const SCENES_REGISTRY: SceneRegistryEntry[] = [
  {
    id: 'peony-glow',
    indexLabel: '01',
    title: '微光牡丹与晨露',
    subtitle: 'Peony Glow & Crystal Dew',
    category: 'botanical',
    categoryLabel: '程序化植物学',
    year: '2026',
    techStack: ['Three.js', 'GLSL onBeforeCompile', 'InstancedMesh', 'UnrealBloom'],
    // 封面取自该场景真实渲染帧（1440×1080，4:3 与画廊卡一致），
    // 不再使用矢量重绘——矢量无法承载丝绒花瓣、曲面水珠与泛光的真实质感。
    coverImage: '/assets/images/effect_peony_glow_cover.jpg',
    coverCaption: '50 片程序化花瓣 · 曲面锚定折射露珠',
    description:
      '基于黄金角叶序构建 5 层 50 片非对称丝绸花瓣，并补齐主茎、可见叶柄、五出复叶、侧生花苞与顶生花冠的完整植株结构。结合 GLSL 微晶丝绒闪烁、极光光浪脉络、曲面锚定折射露珠、共享风场与叶片弹簧阻尼，辅以 HDR 半浮点 UnrealBloom 泛光管线。',
    highlights: [
      '非对称三频丝绸褶皱花瓣 + 牡丹五出复叶与可见叶柄',
      'GLSL 微晶丝绒星点闪烁 + 径向极光脉冲扫掠',
      'InstancedMesh 曲面锚定水珠（跟随时间轴花瓣开合联动）',
      '12 秒四幕时间轴编排 + 螺旋光脉丝带与星芒花粉场',
      '形态定义驱动：五层花瓣轮、叶节点与侧生花苞数据化',
      '茎叶共享风场 + 弹簧阻尼，花瓣按层错峰开合',
      '花冠 / 植株双取景边界：相机自适应画布，不缩放物体',
    ],
    detail: SCENE_DETAILS['peony-glow'],
    palettes: toScenePalettes(PEONY_PALETTES),
    defaultPaletteId: PEONY_PALETTES[0].id,
    params: PEONY_PARAMS,
    defaultCameraPresetId: PEONY_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/peony-glow');
      return mod.createPeonyGlowEffect();
    },
  },
  {
    id: 'silk-wave',
    indexLabel: '02',
    title: '虹彩流体绸带',
    subtitle: 'Iridescent Silk Wave',
    category: 'shader',
    categoryLabel: '薄膜干涉着色器',
    year: '2026',
    techStack: ['Three.js', 'Thin-Film Iridescence', 'Vertex Wave', 'Fresnel'],
    coverImage: '/assets/images/effect_silk_wave.svg',
    description:
      '高密度双面参数绸带网格结合顶点多频谐波扰动与物理薄膜干涉（Iridescence），在暗夜摄影棚反射环境中呈现珍珠母贝般的边缘流光。',
    highlights: [
      '复用共享 EngineHost 与 StudioLighting 环境贴图',
      'GLSL 多频驻波顶点变形与边缘菲涅尔发光',
      '物理薄膜干涉（IOR 1.42）+ Sheen 天鹅绒高光',
    ],
    detail: SCENE_DETAILS['silk-wave'],
    palettes: SILK_PALETTES,
    defaultPaletteId: SILK_PALETTES[0].id,
    params: SILK_PARAMS,
    defaultCameraPresetId: SILK_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/silk-wave');
      return mod.createSilkWaveEffect();
    },
  },
  {
    id: 'crystal-lotus',
    indexLabel: '03',
    title: '琉璃光核莲华',
    subtitle: 'Optical Crystal Lotus',
    category: 'optics',
    categoryLabel: '光学折射与焦散',
    year: '2026',
    techStack: ['Three.js', 'Optical Transmission', 'PMREM IBL', 'ACESFilmic'],
    coverImage: '/assets/images/effect_crystal_lotus.svg',
    description:
      '复用植物学花瓣几何生成器构造三层光学玻璃莲瓣（IOR 1.54），内部嵌套脉冲自发光星核与暗金拉丝底座，呈现高对比冷暖折射质感。',
    highlights: [
      '跨效果复用共享 createPetalGeometry 参数化几何引擎',
      'Transmission 折射透光与衰减色散效果',
      '软件光栅自动降级兼容（zero-stall fallback）',
    ],
    detail: SCENE_DETAILS['crystal-lotus'],
    palettes: LOTUS_PALETTES,
    defaultPaletteId: LOTUS_PALETTES[0].id,
    params: LOTUS_PARAMS,
    defaultCameraPresetId: LOTUS_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/crystal-lotus');
      return mod.createCrystalLotusEffect();
    },
  },
  {
    id: 'tiger-awakening',
    indexLabel: '04',
    title: '光之觉醒 · 全息虎首',
    subtitle: 'The Awakening · 3D Holographic Tiger Sculpture',
    category: 'particles',
    categoryLabel: '图像粒子雕刻',
    year: '2026',
    techStack: ['SDF Surface Nets', 'Additive Point Cloud', 'Beam Sculpture', 'Nocturnal Stage'],
    coverImage: '/assets/images/effect_tiger_awakening.svg',
    description:
      '以轮廓拟合的 SDF 虎首为形体，经 Surface Nets 提取表面后按投影面积采样 30 万枚金色光点，并叠一层正常混合的全息壳体承载体色与明暗；扫描光带自上而下显形、双眸随后点燃，背景是退到主体之后的淡金光柱与浮尘，尾声化作余烬上浮飘散，配 12 秒循环运镜。',
    highlights: [
      '轮廓拟合 SDF 虎首（IoU 0.92）+ Surface Nets 提取，侧视角仍是完整体积',
      '30 万枚加法光点负责纹理、正常混合壳体负责体色：金毛不再被背景染紫',
      '扫描显形 → 鎏金双眸点燃 → 余烬上浮的 12 秒叙事，含推近凝视的长镜头',
      '默认鎏金配色，另有寒蓝鎏金 / 星渊紫晶可切换',
    ],
    detail: SCENE_DETAILS['tiger-awakening'],
    palettes: TIGER_PALETTES,
    defaultPaletteId: TIGER_PALETTES[0].id,
    params: TIGER_PARAMS,
    defaultCameraPresetId: TIGER_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/tiger-awakening');
      return mod.createTigerAwakeningEffect();
    },
  },
  {
    id: 'vesper-bloom',
    indexLabel: '05',
    title: '暮光绽放 · 维管光花',
    subtitle: 'Vesper Bloom · Bioluminescent Flora',
    category: 'botanical',
    categoryLabel: '程序化植物学',
    year: '2026',
    techStack: ['Vascular Petal', 'mergeGeometries', 'InstancedMesh', 'TubeGeometry'],
    coverImage: '/assets/images/effect_vesper_bloom.svg',
    description:
      '构建带脉络通道的参数化植物花瓣，每片花瓣内嵌合并式 TubeGeometry 发光微管脉络，搭配 38 根弧形花蕊与可调开合呼吸动画，再现生物发光夜花的静谧生命力。',
    highlights: [
      '复用 src/sources/procedural/createVascularPetalGeometry 参数花瓣',
      'mergeGeometries 合并脉络微管显著降低 Draw Call',
      '支持花瓣开合角度实时驱动与三套暮光配色切换',
    ],
    detail: SCENE_DETAILS['vesper-bloom'],
    palettes: VESPER_PALETTES,
    defaultPaletteId: VESPER_PALETTES[0].id,
    params: VESPER_PARAMS,
    defaultCameraPresetId: VESPER_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/vesper-bloom');
      return mod.createVesperBloomEffect();
    },
  },
  {
    id: 'memory-tree',
    indexLabel: '06',
    title: '记忆之树 · 根脉光流',
    subtitle: 'Roots of Memory · Generative Tree',
    category: 'botanical',
    categoryLabel: '生成树与粒子光流',
    year: '2026',
    techStack: ['Field Subject', 'Willow Contour Field', 'Additive Filaments', 'Ignition Wavefront', 'Island & Water Plane', 'Effects Layer Library', '8-Shot Camera Cuts'],
    coverImage: '/assets/images/effect_memory_tree.svg',
    description:
      '场主体：6 级递归柳枝是能量拓扑，能量丝按圆管截面受光（N·V 亮芯 + 定向高光脊）。30 秒演一次「唤醒」：开场整棵树沉在黑暗里，画面里只有洲顶那一点火种与它照亮的暖光池；火种先亮一下把能量送出去，炽金波前自根颈沿主干快速上冲、火种在身后逐渐熄灭，波前掠过主枝直抵冠梢，光叶自下而上燃起，整棵树炽亮如金，最后在水镜里映出倒影、熄灭、回到只有火种的黑夜。树长在一座低矮平顶岩洲上（洲顶 −0.10、水线 −0.38、半径 2.0），根系是平滑的根颈—板根—侧根系统（连续管、根颈处截面椭圆化的“肋”、侧根与根须、末段扎进土里），火种落在离全部根段最远的空地上；树皮带沿管轴延伸的纵向纤维纹理，洲面有土粒、小石子与干裂纹；水面带与洲岸同起伏的环岸柔光与掠射光泽，近相机渐隐。8 镜头硬切分镜——静水定场、火种微距、根脉上行、枝桠穿行、冠下仰望、冠层共鸣、英雄全景、俯视水镜；水面涟漪、镜像倒影、月光束与月晕、贴水薄雾、柔光晕、氛围雾、萤火与飘落光粒全部来自可复用的 src/effects 图层库。',
    highlights: [
      '「只有火种 → 上行波前 → 逐步点亮」的完整叙事：已点亮区域由波前位置截断（litGate），头前全黑、头后留亮，波前不经过根系；光叶等波前抵达枝梢后才自下而上燃起',
      '高对比 HDR 亮部：点亮态枝干、波前、光叶与冠层雾抬到 HDR 量级，由 ACES + Bloom 压出白热管芯与琥珀边缘，同时压低雾、光幕、柔光与尘埃让黑场保持干净',
      '真实形态的根系与树皮纹理：根颈外扩 + 连续管板根（截面椭圆化读成“肋”）+ 侧根 / 根须 + 末段入土、根尖收细闭合，不再是折线分段管；周向坐标 aAngle 驱动纵向树皮纤维与局部裂纹，洲面有土粒 / 小石子 / 干裂纹',
      '低矮平顶岩洲 + 火种暖光池：根贴洲面、末段埋入不透明洲体；洲面只留月光岸线、水线湿边与火种紧支撑暖光三层光，微距下读作湖心礁而非沙丘',
      '突出的水平面：与洲岸同系数的环岸柔光、被水纹打碎的周期涟漪、掠射光泽与近相机渐隐，让水线在低机位远景里可读',
      '30 秒 8 镜头剪辑：每镜 3.75s 与音乐小节对齐，镜头内起停有度、镜间硬切；S2 是压在火种上的真正微距，推拉、环绕、升降、变焦、滚转全部按真实几何校核',
      '氛围层来自 src/effects 图层库（EffectLayer 契约）：水面涟漪 + shore/sheen、镜像倒影、月光束、薄雾、柔光晕（可选 depthTest）、氛围雾、萤火、飘落光粒，其它场景可直接复用',
    ],
    detail: SCENE_DETAILS['memory-tree'],
    palettes: TREE_PALETTES,
    defaultPaletteId: TREE_PALETTES[0].id,
    params: TREE_PARAMS,
    defaultCameraPresetId: TREE_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/memory-tree');
      return mod.createMemoryTreeEffect();
    },
  },
  {
    id: 'plum-rain',
    indexLabel: '07',
    title: '夜梅微雨 · 落花星雨',
    subtitle: 'Nocturnal Plum & Starry Rain',
    category: 'botanical',
    categoryLabel: '东方意境粒子',
    year: '2026',
    techStack: ['Three.js', 'Lathe Porcelain', 'GLSL Water Ripples', 'Raycaster'],
    coverImage: '/assets/images/effect_plum_rain.svg',
    description:
      '融汇东方留白夜韵与星雨涟漪意象：以车削玉瓷花瓶、6 支弯曲梅枝与 108 朵实例化五瓣梅花构筑三维主体，落花拖尾触水瞬间精准触发 GLSL 多重同心涟漪，并支持点击或轻拂水面实时惊澜。',
    highlights: [
      'LatheGeometry 东方玉瓷瓶身 + GLSL 菲涅尔白描光边与瓶口光环',
      'CatmullRom 梅枝曲线精确锚定 108 朵五瓣梅花与确定性星雨尾迹',
      '18 槽位 GLSL 镜面水池，支持时间轴回溯与点击/轻拂水面互动涟漪',
      '三套东方夜色配色（藏青夜梅 / 青瓷霜雪 / 朱砂墨韵）',
    ],
    detail: SCENE_DETAILS['plum-rain'],
    palettes: PLUM_PALETTES,
    defaultPaletteId: PLUM_PALETTES[0].id,
    params: PLUM_PARAMS,
    defaultCameraPresetId: PLUM_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/plum-rain');
      return mod.createPlumRainEffect();
    },
  },
  {
    id: 'particle-fountain',
    indexLabel: '08',
    title: '闪耀粒子喷泉 · 星屑琉璃瓶',
    subtitle: 'Sparkling Particle Fountain',
    category: 'particles',
    categoryLabel: '实时粒子特效',
    year: '2026',
    techStack: ['Ribbon Trails', 'Curl Noise', 'Sparkle Bokeh', 'Crystal Vessel'],
    coverImage: '/assets/images/effect_particle_fountain.svg',
    description:
      '基于升级后粒子特效骨架构建的旗舰示例：透明折射琉璃瓶中喷涌出 76 束面向相机的体积丝带拖尾，叠加 2,200 颗受三维 Curl Noise 扰动的四芒星闪耀火花与 360 颗前后景深度散景（Depth Bokeh）微粒。',
    highlights: [
      'Volumetric Ribbon Trails：单 DrawCall 相机面向丝带拖尾（支持时间轴双向回溯）',
      'GPU Curl Noise + 4-Point Sparkle 衍射星芒 + 距离散景 DOF 着色器',
      '透明折射琉璃瓶身（IOR 1.48）+ 独立场景灯光/雾效隔离，无暖粉偏色',
      '三套星穹夜色主题（星穹蔚蓝 / 香槟金雨 / 紫晶幻昼）',
    ],
    detail: SCENE_DETAILS['particle-fountain'],
    palettes: FOUNTAIN_PALETTES,
    defaultPaletteId: FOUNTAIN_PALETTES[0].id,
    params: FOUNTAIN_PARAMS,
    defaultCameraPresetId: FOUNTAIN_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/particle-fountain');
      return mod.createParticleFountainEffect();
    },
  },
  {
    id: 'nocturnal-wings',
    indexLabel: '09',
    title: '蝶影',
    subtitle: 'Nocturnal Wings',
    category: 'particles',
    categoryLabel: '未来主义艺术雕塑',
    year: '2026',
    techStack: ['Mechanical Rigging', 'InstancedMesh Swarm', 'Chromium Metal', 'Rim Lighting'],
    coverImage: '/assets/images/effect_nocturnal_wings.svg',
    description:
      '黑暗中的几何生命演变。以极简黑色空间、极细银色金属线、多边形几何切面机械蝶翼与 180 只巨大球形蝶群风暴，完整演绎从结构诞生、振翅、分裂到秩序重构解体的 12 秒未来主义艺术雕塑。',
    highlights: [
      'F01-F04：极细银线生成、机械骨架向两侧展开与多关节翅翼微动',
      'F05-F07：180 只机械蝴蝶沿多层椭圆轨道构成的宏大球形蝶群风暴',
      'F08：秩序重构与几何结构向中心解体消散的诗意闭环',
      '钛灰铬金与黑曜棱镜材质 + 狭长轮廓光与半浮点 UnrealBloom 泛光',
    ],
    detail: SCENE_DETAILS['nocturnal-wings'],
    palettes: WINGS_PALETTES,
    defaultPaletteId: WINGS_PALETTES[0].id,
    params: WINGS_PARAMS,
    defaultCameraPresetId: WINGS_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/nocturnal-wings');
      return mod.createNocturnalWingsEffect();
    },
  },
  {
    id: 'garden-of-light',
    indexLabel: '10',
    title: '万物生蝶',
    subtitle: 'The Garden of Light',
    category: 'botanical',
    categoryLabel: '超现实微观自然',
    year: '2026',
    techStack: ['Translucent Petals', 'Instanced Butterfly Swarm', 'Morning Mist Fog', 'Morning SunBeam'],
    coverImage: '/assets/images/effect_garden_of_light.svg',
    description:
      '沉睡的花园逐渐苏醒。以深蓝灰墨绿晨雾、半透明白色渐变花瓣逐层绽放、淡金色花蕊与 300 只珍珠粉紫微观蝴蝶的共舞，完整演绎 15 秒超现实自然主义微观梦境。',
    highlights: [
      'F01-F04：静谧晨雾空间、柔和金色逆光穿透与乳白色花苞的逐层自然绽放',
      'F05-F07：300 只珍珠粉紫半透明蝴蝶在花粉流与晨光中苏醒并形成螺旋舞动带',
      'F08：蝴蝶向远方飞去，花园回归宁静并支持无缝自然循环',
      '晨曦微露、翡翠梦境与金色呢喃三套自然主义配色方案',
    ],
    detail: SCENE_DETAILS['garden-of-light'],
    palettes: GARDEN_PALETTES,
    defaultPaletteId: GARDEN_PALETTES[0].id,
    params: GARDEN_PARAMS,
    defaultCameraPresetId: GARDEN_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/garden-of-light');
      return mod.createGardenOfLightEffect();
    },
  },
];

export function getSceneById(id: string): SceneRegistryEntry | undefined {
  return SCENES_REGISTRY.find((item) => item.id === id);
}

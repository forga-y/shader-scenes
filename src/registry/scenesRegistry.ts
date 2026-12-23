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
  SKYLIGHT_CAMERA_PRESETS,
  SKYLIGHT_PALETTES,
  SKYLIGHT_PARAMS,
} from '../scenes/mud-and-skylight/config';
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
  BUTTERFLY_CAMERA_PRESETS,
  BUTTERFLY_PALETTES,
  BUTTERFLY_PARAMS,
} from '../scenes/butterfly-starmap/config';
import {
  FIRE_BLOOM_CAMERA_PRESETS,
  FIRE_BLOOM_PALETTES,
  FIRE_BLOOM_PARAMS,
} from '../scenes/fire-silver-bloom/config';
import {
  WIND_MAPLE_CAMERA_PRESETS,
  WIND_MAPLE_PARAMS,
  WIND_MAPLE_PALETTES,
  toWindMapleScenePalettes,
} from '../scenes/wind-maple/config';
import {
  CLOUD_RIFT_CAMERA_PRESETS,
  CLOUD_RIFT_PALETTES,
  CLOUD_RIFT_PARAMS,
  toCloudRiftScenePalettes,
} from '../scenes/cloud-rift/config';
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
import {
  FROSTBORN_CAMERA_PRESETS,
  FROSTBORN_PALETTES,
  FROSTBORN_PARAMS,
  FROSTBORN_SCENE_PALETTES,
} from '../scenes/frostborn/config';
import {
  CHRYSALIS_CAMERA_PRESETS,
  CHRYSALIS_PALETTES,
  CHRYSALIS_PARAMS,
  CHRYSALIS_SCENE_PALETTES,
} from '../scenes/chrysalis/config';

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
    cursor: 'petal',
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
    cursor: 'wave',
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
    id: 'mud-and-skylight',
    indexLabel: '03',
    title: '淤泥与天光',
    subtitle: 'Mud & Skylight · Ink Lotus',
    category: 'optics',
    categoryLabel: '天光、焦散与水墨',
    year: '2026',
    techStack: [
      'Physical Lotus Subject',
      'Ink-Wash Petal Shader',
      'Underwater Silt & Rhizome View',
      'Analytic Ripple Field',
      'Double-Layer Caustics',
      'Tyndall Gauze Shafts',
      'Low Water Mist',
      'Layered Withered Silhouettes',
      '8-Shot Loop Camera',
    ],
    coverImage: '/assets/images/effect_mud_and_skylight_cover.jpg',
    cursor: 'ripple',
    description:
      '泥与天光之间的一次交换：泥给了莲暖，光给了莲亮，莲把亮还给了泥。画面是竖直三层——水下是透过近处水面可见的淤泥世界：墨褐的沉积垄、横卧的赭石藕节主链（4 节、节间收腰）与两条侧节、五条细根、泥雾与沉积微粒，泥的琥珀底暖常驻呼吸；荷梗穿过水线继续向下没入泥里的藕节。水面是墨色的膜：墨纹法线、解析涟漪、花脚遮罩与毛细弯月面、双层 ridged 焦散细丝、被涟漪拉长错位的倒影残线、波峰高光与软噪点露珠微光。水上：一朵半开素白淡青、瓣尖微绯的莲，三层共 30 片带厚度的薄壳花瓣（外 12 / 中 10 / 内 8），竖向纤维与叶脉、逆光叶脉挡光、冷青菲涅尔边、琥珀暖蜡内芯，没有塑料高光与彩虹干涉。低机位水面切分构图：下约 55% 墨青水面、上约 45% 沉雾青黛天幕，主体偏右三分线、留白 65–80%，后方 4 层极淡的残荷、枯苇与水草剪影。30 秒八幕无缝闭环：泥中·未明（近乎墨黑，先见水下藕节琥珀底暖，再见莲的半开剪影）→ 天光·落缝（左上云隙裂开，薄纱斜切穿雾，浮尘入光，剪影渐显，泥面焦散由散点聚成细丝）→ 莲开·承光（光束沿花轴横向扫掠，外瓣外张，右瓣尖露珠 A 凝出）→ 露成·初坠（主涟漪出生，露 A 坠落触发偏心微澜 A 与主涟漪干涉，莲心第一轮呼吸峰值，波前扫过泥面）→ 泥应·悬停（花瓣悬停，左瓣凝出露 B；泥醒：琥珀沿藕节与根扩散、泥雾被搅起）→ 露落·泥明（侧逆低机位，露 B 坠落触发微澜 B，低雾被推成白气环，泥醒达峰——藕节与根最亮，水底第一次比水面更亮）→ 光收·花合（镜头回退，天光与暖芯收暗，花瓣按余弦回合，涟漪与泥醒衰减）→ 归泥·待明（一切回到初始底噪，只余泥的底暖，首尾导数一致可无限循环）。后处理：高阈值柔光只抓最亮边缘、露珠与藕节琥珀高光，径向色差、梯度抖动防色带、随光强呼吸的暗角。8 镜头硬切分镜，3 个机位预设，6 个实时参数与 4 套克制配色（青黛·月白 / 苍蓝·霜白 / 残照·灰金 / 绯莲·粉霞）；露珠落水瞬间向声音层发出 cue。',
    highlights: [
      '故事母本：`docs/creative/mud-and-skylight.md`（v2.0）——「泥给了莲暖，光给了莲亮，莲把亮还给了泥」，水下淤泥世界是故事的另一半；高潮在 23.4s 的「泥明」而非莲开最大处',
      '物理主体轨道：莲花独立于效果层，`src/subjects/flora/lotus` 提供形态数据、水墨纤维花瓣着色器、莲蓬与雄蕊环、出水荷梗、两滴主露珠、4 层残荷枯苇剪影；场景只做编排',
      '水下淤泥世界（水面着色器内的视见绘制）：视线被涟漪法线折射后与泥面相交，绘制沉积垄淤泥、节间收腰的藕节主链与侧节、五条细根、泥雾与沉积微粒；近清远浊、天光越强越清；荷梗水下段用视线-圆柱求交接回藕节',
      '泥的因果：底暖常驻呼吸（开场即有、归寂仍在）+ 泥醒包络（露 A 涟漪传到泥里后 0.447 起，露 B 落水后 0.78 达峰）；泥面受光 = 水下焦散细丝 + 涟漪波峰聚光亮环 + 琥珀底暖 + 泥醒',
      '因果联动：天光轴线只有一处事实来源（SKYLIGHT_BEAM），天幕裂隙、丁达尔薄纱、浮尘受光与花瓣受光共用同一方向；光束横向扫掠同时驱动花瓣、尘埃与水面受光池',
      '解析涟漪：主涟漪（花脚）与两次露珠偏心微澜由进度解析求值（出生淡入、指数衰减、寿命末段归零），水面法线、波峰高光、低雾推挤、白气环与泥面聚光亮环全部读同一组事件，循环无缝、seek 不跳',
      '墨色水面着色器：方向性墨纹法线、花托遮罩与毛细弯月面、双层 ridged 焦散细丝（由散点聚成细丝、被涟漪打碎重组）、被涟漪拉长错位的水下倒影残线、波峰瞬时露珠微光',
      '丁达尔体积光束：沿光束轴线的多层加法薄纱面片，指数羽化 + 噪声撕边 + 云隙遮罩条纹缓动 + 视角防穿帮淡出 + 亮度上限，不是硬边圆锥',
      '贴水低雾：0–0.4m 指数衰减的多层雾面，近厚远散、屏幕空间抖动防色带，受涟漪推挤并在花脚外侧形成白气环',
      '后处理：高阈值 Bloom 只抓最亮边缘、露珠与藕节琥珀高光；GradePass 径向色差与三角抖动；暗角随天光/暖芯呼吸微幅收拢',
      '30 秒八幕闭环分镜与无缝循环：所有动画由归一化进度驱动，F0001 与 F1800 机位、光束、低雾、花瓣姿态、涟漪与泥醒完全一致；露珠落水跨过进度时触发 dew 声音提示',
    ],
    detail: SCENE_DETAILS['mud-and-skylight'],
    palettes: SKYLIGHT_PALETTES,
    defaultPaletteId: SKYLIGHT_PALETTES[0].id,
    params: SKYLIGHT_PARAMS,
    defaultCameraPresetId: SKYLIGHT_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/mud-and-skylight');
      return mod.createMudAndSkylightEffect();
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
    techStack: ['SDF Surface Nets', 'Additive Point Cloud', 'Beam Sculpture', 'Rim Light', 'Layered Stars', 'Nocturnal Stage'],
    coverImage: '/assets/images/effect_tiger_awakening_cover.jpg',
    cursor: 'spark',
    description:
      '以轮廓拟合的 SDF 虎首为形体，经 Surface Nets 提取表面后按投影面积采样 30 万枚金色光点，并叠一层正常混合的全息壳体承载体色与明暗；一束暖金主光从左上斜穿虎首、一束窄弱辅光自右上落下，丁达尔噪声柔化光柱，耳沿与颊侧亮起菲涅尔轮廓光；扫描显形、双眸点燃、余烬上浮，配 12 秒循环运镜。',
    highlights: [
      '轮廓拟合 SDF 虎首（IoU 0.92）+ Surface Nets 提取，侧视角仍是完整体积',
      '30 万枚加法光点负责纹理、正常混合壳体负责体色：金毛不再被背景染紫',
      '不对称斜射聚光 + 丁达尔噪声柔光柱，照亮虎首的耳沿 / 颊侧轮廓光与空气尘埃',
      '远中近三层星空（近层景深虚化）+ 虎首下方暗蓝星云承托，统一胶片颗粒',
      '扫描显形 → 双眸点燃并眨眼 → 余烬回流后睁眼定格；柔边竖瞳随鼠标扫视、点击眨眼（停止后仍有效）',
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
    cursor: 'petal',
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
    techStack: ['Field Subject', 'Extracted Skeleton Tree', 'Additive Filaments', 'Macro Trunk Occluder', 'Ignition Wavefront', 'Procedural Root System', 'Island & Water Plane', 'Effects Layer Library', '8-Shot Camera Cuts'],
    coverImage: '/assets/images/effect_memory_tree_cover.jpg',
    cursor: 'ember',
    description:
      '场主体：树形来自参考剪影自动采集的骨架（正面骨架去投影 + 绕主干 ±120° 径向外扩枝 + 3D 补充分叉；折线统一圆角化并等弧长重采样，主干链合并成一条从根颈到分叉的连续管），能量丝按圆管截面受光（N·V 亮芯 + 定向高光脊 + 管径门：细枝不承载波前与高光脊，只留暗骨架）。30 秒演一次「唤醒」：开场整棵树沉在黑暗里，画面里只有洲顶那一点火种与它照亮的暖光池；火种先亮一下把能量送出去，炽金波前自根颈沿主干快速上冲、火种在身后逐渐熄灭，波前掠过主枝直抵冠梢，光叶自下而上燃起，整棵树炽亮如金，最后在水镜里映出倒影，定格在整树燃尽的金色终帧（默认单次播放，演完停在最终效果；循环可选）。树长在一座低矮平顶岩洲上（洲顶 −0.10、水线 −0.38、半径 2.0），根系是共享模块程序化生成的根颈—板根—侧根系统（连续管、根颈处截面椭圆化的“肋”、侧根与根须、末段扎进土里），火种落在离全部根段最远的空地上；微距（S2）里主干由共用同一份几何的不透明近黑遮挡体读成实体，火种点光只照亮靠近它的那一段。水面带与洲岸同起伏的环岸柔光与掠射光泽，近相机渐隐；远处有夜的地平线、远岸山脊、月轮与星壳。8 镜头硬切分镜——静水定场、火种微距、根脉上行、枝桠穿行、冠下仰望、冠层共鸣、英雄全景、俯视水镜；水面涟漪、镜像倒影、月光束与月晕、贴水薄雾、柔光晕、氛围雾、萤火与飘落光粒全部来自可复用的 src/effects 图层库。',
    highlights: [
      '「只有火种 → 上行波前 → 逐步点亮」的完整叙事：已点亮区域由波前位置截断（litGate），头前全黑、头后留亮，波前不经过根系；光叶等波前抵达枝梢后才自下而上燃起',
      '高对比 HDR 亮部：点亮态枝干、波前、光叶与冠层雾抬到 HDR 量级，由 ACES + Bloom 压出白热管芯与琥珀边缘，同时压低雾、光幕、柔光与尘埃让黑场保持干净',
      '真实形态的根系：共享根系模块程序化生成的根颈外扩 + 连续管板根（截面椭圆化读成“肋”）+ 侧根 / 根须 + 末段入土、根尖收细闭合，不再是折线分段管；火种落点按全部贴地枝段求解',
      '参考剪影骨架 + 圆角化建管（v7.3）：Chaikin 圆角 / 两点贝塞尔缓弧 + 等弧长重采样 + 主干链合并连续管，径向段数按半径加密（10 / 16 / 22 边），近景不再有长直“铁丝”与竹节折点',
      '微距主干遮挡体 + 管径门（v7.3 / v7.4）：主干实体只在相机中心距 < 4.9 时出现、可见性与 litGate 同源；细枝的波前 / 电流 / 高光按管径衰减，S3 里不再有横穿画面的细亮“划痕”',
      '低矮平顶岩洲 + 火种暖光池：根贴洲面、末段埋入不透明洲体；洲面只留月光岸线、水线湿边与火种紧支撑暖光三层光，微距下读作湖心礁而非沙丘',
      '突出的水平面与夜的纵深：与洲岸同系数的环岸柔光、被水纹打碎的周期涟漪、掠射光泽与近相机渐隐，加上地平线、远岸山脊、月轮与星壳，低机位远景里水线可读',
      '30 秒 8 镜头剪辑：每镜 3.75s 与音乐小节对齐，镜头内起停有度、镜间硬切；S2 是压在火种上的真正微距，推拉、环绕、升降、变焦、滚转全部按真实几何校核',
      '氛围层来自 src/effects 图层库（EffectLayer 契约）：水面涟漪 + shore/sheen、镜像倒影、月光束、薄雾、柔光晕（可选 depthTest）、氛围雾、萤火、飘落光粒、夜景地平线，其它场景可直接复用',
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
    techStack: [
      'Three.js',
      'Instanced Blossoms',
      'Off-axis Planar Reflection',
      'GLSL Mirror Water',
      'Analytic Ripples',
    ],
    coverImage: '/assets/images/effect_plum_rain_cover.jpg',
    cursor: 'ripple',
    description:
      '瓶中一枝梅，把 108 朵花交给夜雨：花整朵翻转落在自己正下方的水面，一直平躺浮着、随水流缓缓漂散而不消失；它的光在倒影处亮成一颗星，星子沿倒影连成一株发光的星枝。雨歇后星光收回，浮花从水面沿原路归枝。30 秒八幕、首尾闭环，落花、涟漪、星枝与运镜全部由时间轴解析求值。',
    highlights: [
      '108 朵实例化五瓣梅：薄瓣双面透光、淡绯瓣缘、暖金花蕊，整朵翻转离枝、落水后一直漂浮并从水面归位',
      '落点与星位分离：花落在枝位正下方的水面并随水流漂散，星亮在按当前机位算出的镜像落点，108 颗星自然排成枝形',
      '离轴平面镜捕获 + GLSL 镜面水池：镜面矩形作为反射相机近平面，倒影按水面世界坐标贴合物体；18 槽位解析涟漪从真实落点撕碎倒影，雨纹小如溅点并随距离淡出',
      '可复用氛围层（离轴平面镜 / 镜面水池 / 雨丝 / 阴夜天幕）与四套配色（藏青夜梅 / 青瓷霜雪 / 朱砂墨韵 / 月白素影）',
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
    title: '星屑琉璃瓶 · 倒出一片星海',
    subtitle: 'Stardust Vessel · A Galaxy Poured Out',
    category: 'particles',
    categoryLabel: '实时粒子特效',
    year: '2026',
    techStack: ['Analytic Particles', 'GLSL Light Plume', 'Lathe Glass', 'UnrealBloom'],
    // 封面取自该场景真实渲染帧（1440×1080，与画廊卡一致）；旧矢量 SVG 无法承载粒子与泛光的质感
    coverImage: '/assets/images/effect_particle_fountain_cover.jpg',
    cursor: 'spark',
    coverCaption: '约 26,000 颗同一批粒子 · 涌泉 / 星海 / 漏斗三形态',
    description:
      '一只琉璃瓶里养着一汪会发光的星屑：光海涨到瓶口、涌出来，先是一束泉，再是一团悬停的雾，最后旋成一片有核球与两条旋臂的星海——瓶子空了，星海满了；随后星海被瓶口吸回成一道漏斗，瓶里重新盈满。瓶内液面高度始终是「还剩多少光」的读数，约 26,000 颗粒子的涌泉 / 星海 / 漏斗是同一批粒子的三种形态，全部按归一化进度解析求值。',
    highlights: [
      '同一批约 26,000 颗粒子的三种形态：涌泉（指数阻力升腾）→ 星海（槽位展开）→ 漏斗（内旋回收）',
      '平滑轮廓的有壁厚琉璃瓶（前后两层玻璃 + 真实光向高光 + 细口沿厚度环）+ 瓶内深蓝半透光海 + 瓶脚薄砚石台（近黑青灰、倒角、径向冷蓝焦散）：体积液体 / 软边弯月面 / 内嵌暖白光核 / 悬浮星屑，液面高度即读数',
      '倾斜星海盘面：核球 + 两条对数旋臂 + 盘面散点，内快外慢自转（角速度 ∝ 1/√r）',
      '30 秒八幕无缝闭环：所有运动按进度解析求值，拖动 / 暂停 / 循环落在同一帧',
      '粒子着色器内完成弥散圆散景（能量守恒：越虚越暗），不依赖后处理 Bokeh',
      '四套配色（星穹蔚蓝 / 香槟金雨 / 紫晶幻昼 / 霜白月海）与 6 个实时参数',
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
    cursor: 'spark',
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
    cursor: 'petal',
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
  {
    id: 'butterfly-starmap',
    indexLabel: '11',
    title: '霜蝶 · 翅上的星图',
    subtitle: 'Frost Butterfly · A Map Written on Its Wings',
    category: 'particles',
    categoryLabel: '夜色叙事粒子',
    year: '2026',
    techStack: ['Nymphalid Anatomy & Veins', '30-Vein Star Topology', 'Fire Flame & Warm Stream', 'Analytic Ignition Path', 'Atmosphere Look & Moonlight Medium', 'UnrealBloom'],
    // 封面取自该场景真实渲染帧（逐星点亮 F1261，进度 0.70，默认雪夜炉火 look）
    coverImage: '/assets/images/effect_butterfly_starmap_cover.jpg',
    cursor: 'petal',
    coverCaption: '320 颗星点 · 四脉 30 脉星图 / 雪夜炉火光路',
    description:
      '寒夜风雪里，一只翅上结霜的蛱蝶栖在将熄的油灯旁。它三次短促扑翼跳到灯左，把翅上仅存的暖一股股扇进灯芯，霜晶成片崩落，灯仍被寒潮吹灭；蝶点亮右前翅那条旧暖线俯身深扇，灯复燃成双层泪滴火舌，火焰卷起火星柱把 320 颗星托成四脉星图。蝶沿弧形星路把途经的星与连线逐段点成金琥珀，再接住一粒火种飞回原枝收翅，把暖留在旧暖线上。',
    highlights: [
      '「饲灯成星」双向救援因果链：扇暖融霜 → 寒潮压灭 → 旧暖线救火 → 火升成星 → 逐星点亮 → 衔火种归翅，每一次变亮都有可见上游动作',
      '真实飞行物理：YXZ 偏航-俯仰-滚转、速度切线朝向、84 整周期大振幅振翅与身体沉浮耦合、三次短跳而非平飘',
      '多层可见叙事介质：双层泪滴火舌 + 180 螺旋火星 + 900 粒扇翅暖流 + 800 粒融霜崩落 + 横向风偏风雪 + 枝头霜壳与 26 枚冰凌',
      '320 颗星由灯焰火星源云升起成形、回收隐入火光；30 条真实脉四根分离，蝶沿 3D 弧线飞到哪颗星、哪颗星与连线就同步变金',
      '30 秒八幕连续无硬切 Hermite 运镜 + 4 机位预设 / 可见镜头栏 / 数字键 1–4 / 宽范围自由滚轮：F1801 ≡ F0001',
      '默认「雪夜炉火」氛围胶片（右上月光薄雾 / 斜向月光束 / 枝下低雾 / 冰尘，可关为 natural 基线）+ 四套配色与 1 开关 6 滑杆',
    ],
    detail: SCENE_DETAILS['butterfly-starmap'],
    palettes: BUTTERFLY_PALETTES,
    defaultPaletteId: BUTTERFLY_PALETTES[0].id,
    params: BUTTERFLY_PARAMS,
    defaultCameraPresetId: BUTTERFLY_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/butterfly-starmap');
      return mod.createButterflyStarmapEffect();
    },
  },
  {
    id: 'fire-silver-bloom',
    indexLabel: '12',
    title: '火树银花 · 灰烬里的春',
    subtitle: 'Fire Tree, Silver Bloom · Spring Inside the Ashes',
    category: 'particles',
    categoryLabel: '夜色叙事粒子',
    year: '2026',
    techStack: ['Charred Bark Subject', 'Crack-Sampled Field', 'Analytic Firework / Ash / Bloom', 'UnrealBloom'],
    // 封面取自该场景真实渲染帧（高潮 F1013，进度 0.5625）
    coverImage: '/assets/images/effect_fire_silver_bloom_cover.jpg',
    cursor: 'ember',
    coverCaption: '432 颗粒子 · 烟花 / 银灰 / 银花三形态 · 12 簇与焦树同框',
    description:
      '一场大火过后，树只剩焦枝与裂纹，枝上还留着上一夜的几点银芽。元宵夜，烟花在它头顶炸开，银灰像雪一样落进裂纹；焦枝开出银花，又在天亮前谢成灰，灰渗进树皮，芽亮了一档——火没有毁掉它，只是把春天烧进了骨头里。',
    highlights: [
      '同一批 432 颗粒子的三种形态：升空炸开的烟花 → 贴枝飘降的银灰 → 沿裂纹生长的银花，全部按归一化进度解析求值',
      '物理主体焦树：主干 + 六主枝 + 十二细枝的连续渐细管，树皮裂纹是银花的落点与灰的入口，六处旧银芽首尾都在',
      '花长在疤上：粒子来源每帧由焦树裂纹采样传入，花是灰的读数，不是新对象，也不遮住伤痕',
      '花谢后灰不消失，沿裂纹渗回树皮；F1463 旧芽比开场亮一档，随后收敛回开场值',
      '30 秒八幕无缝闭环：焦枝余烬 → 引线升空 → 炸开银花 → 落灰栖枝 → 焦枝银花 → 花谢化灰 → 灰入芽醒 → 夜尽待明；F1801 ≡ F0001',
      '四套配色（烛暖纸白 / 香槟金雨 / 霜白月海 / 紫晶幻昼）与 6 个实时参数（烟花亮度 / 银灰密度 / 花簇大小 / 旧芽亮度 / 散景强度 / 泛光强度）',
    ],
    detail: SCENE_DETAILS['fire-silver-bloom'],
    palettes: FIRE_BLOOM_PALETTES,
    defaultPaletteId: FIRE_BLOOM_PALETTES[0].id,
    params: FIRE_BLOOM_PARAMS,
    defaultCameraPresetId: FIRE_BLOOM_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/fire-silver-bloom');
      return mod.createFireSilverBloomEffect();
    },
  },
  {
    id: 'wind-maple',
    indexLabel: '13',
    title: '风过枫林',
    subtitle: 'Maple in the Wind',
    category: 'botanical',
    categoryLabel: '程序化植物学',
    year: '2026',
    techStack: ['Reference-ported Maple Subject', 'Shared Breeze Field', 'Hover Wake Field', 'Display-Space Lighting', 'Instanced Leaves & Grass', 'Atmosphere Look (cinematic / natural)'],
    coverImage: '/assets/images/effect_wind_maple_cover.jpg',
    cursor: 'petal',
    coverCaption: '红枫 · 草浪 · 落叶：颜色从枝头交给地面，再被光读回天空',
    description:
      '秋日林间空地，一棵红枫把一整个季节交给地面。风从远林来，草浪先动、树冠后动，叶柄一片片松开；斜阳穿过倾斜的树冠，把空中的红与地上的红读成同一个颜色。风停时树空了一角、地多了一层红，余风再把红色轻轻翻起。',
    highlights: [
      '直接移植参考 wind-maple 的树皮、抽枝、五裂叶、四层草与风场公式，两张真实素材图集复用',
      '可复用枫树主体：中脊 + 六主枝 + 二十一细枝、约 58,000 片五裂叶；枝梢先动、主干不动',
      '同一份 256² breezeMap 贯穿草浪、树冠与落叶：波从右缘经草面传到树干，比树冠早一拍；悬停尾迹按屏幕距离插值逐段压过草面，快速掠过也不跳笔',
      '离枝叶来自同一组树冠锚点，数量守恒；飞行相位取整数圈，F0001 ≡ F1801',
      '参考显示域颜色经 ACES 逆映射进入线性管线：红叶、金草、雾天不被色调映射洗暗',
      '低角度斜阳与 11 条窄光柱：高潮时地上红点与空中叶带同框，红色被读回天空',
      '氛围调色（暮色胶片，默认开）：冷色槽把天空 / 远林 / 雾 / 草压进暮蓝，暖色槽把枫叶提成唯一暖源，光柱加粗、暗角与分离色调收拢视线；开关一关回到写实原样',
      '30 秒八幕无缝闭环：静林 → 风起 → 离枝 → 漫天 → 掠光 → 归根 → 余响 → 归',
      '四套配色、6 个实时参数（风力 / 落叶密度 / 阳光角度 / 薄雾 / 浮尘 / 泛光）与氛围调色开关',
    ],
    detail: SCENE_DETAILS['wind-maple'],
    palettes: toWindMapleScenePalettes(WIND_MAPLE_PALETTES),
    defaultPaletteId: WIND_MAPLE_PALETTES[0].id,
    params: WIND_MAPLE_PARAMS,
    defaultCameraPresetId: WIND_MAPLE_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/wind-maple');
      return mod.createWindMapleEffect();
    },
  },
  {
    id: 'cloud-rift',
    indexLabel: '14',
    title: '云隙 · 天光呼吸之处',
    subtitle: 'Where the Sky Breathes',
    category: 'shader',
    categoryLabel: '天光、云隙与海岸',
    year: '2026',
    techStack: ['Coast Meadow Subject', 'Storm Sky & Cloud Rift', 'Volumetric Rift Beam', 'Spectral Ocean Glints', 'Hover Wake Field', 'Display-Space Lighting'],
    // 封面取自该场景真实渲染帧（高潮 F1231，进度 0.6833）
    coverImage: '/assets/images/effect_cloud_rift_cover.jpg',
    cursor: 'wave',
    coverCaption: '24 万片草叶 · 三层体积云与云隙 · 一线主光掠过草甸与远海，余辉留守',
    description:
      '风暴来临前，风先于雨抵达海岸。草甸从远处开始伏倒，整片大地出现连续的波浪；低云向两侧错开一道窄缝，暖金主光穿过湿润空气，依次照亮雾、沙丘、草尖与远海的浪尖。主光最终被重新合拢的云收回，世界回到湿冷的灰蓝，但远海到岸线的光路上仍留一道极弱暖白余辉，草仍朝风的方向轻轻偏着——万物用姿态记住了那一瞬。',
    highlights: [
      '海岸草甸物理主体：沙丘 0–2.4m 向海下降成海岸线与浅海底，约 24 万片三节草叶分前景 / 中景 / 远景 / 沙丘外缘 / 背面 / 侧翼六层，叶尖枯金、逆光薄边、前景露珠只在受光时短暂高光',
      '风是第一个角色：统一风向的风场带空间传播前沿，草浪由远及近约 3 秒扫过草甸，雾被推向一侧、海面波纹同步增强，不是全场同步摆动',
      '云隙来自云体错开：三层体积云不同速度漂移，低层两片暗云向两侧退让露出暖金天空，云隙边缘叠暖色逆光轮廓，不是局部透明遮罩',
      '一线体积光按进度扫掠：远海 → 海岸线 → 远处沙丘 → 中景草尖 → 近景露珠 → 转向远海，光池决定草叶高光、沙丘受光与浪尖金色反射',
      '远海多尺度波浪 + 菲涅尔天空反射：浪尖高光由镜面项 × 光池 × 噪声破碎决定，随波峰移动、破碎、收缩，海面主光反射先于环境暗下',
      '常驻海天光廊：云隙方位的天幕余辉、远海碎金、雾中暖白散射与草叶余辉共用同一条光路，主光退场后仍把地平线、海面、潮线与小岛连在一起，不做第二个亮点',
      '30 秒八幕无缝闭环：寂静之前 → 风的来信 → 天幕低垂 → 云隙初现 → 光经过大地 → 海的回应（高潮）→ 光的离去 → 风仍记得；F1801 ≡ F0001',
      '四套配色（风暴前 / 雨后初晴 / 暮色压境 / 薄雪将至）与 5 个实时参数（风力 / 光强 / 雾浓度 / 浪高 / 泛光强度）',
    ],
    detail: SCENE_DETAILS['cloud-rift'],
    palettes: toCloudRiftScenePalettes(CLOUD_RIFT_PALETTES),
    defaultPaletteId: CLOUD_RIFT_PALETTES[0].id,
    params: CLOUD_RIFT_PARAMS,
    defaultCameraPresetId: CLOUD_RIFT_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/cloud-rift');
      return mod.createCloudRiftEffect();
    },
  },
  {
    id: 'frostborn',
    indexLabel: '15',
    title: '霜脉 · 冰晶森林',
    subtitle: 'Frostborn',
    category: 'shader',
    categoryLabel: '程序化冰晶与冷光',
    year: '2026',
    techStack: ['Multi-Habit Frost Grammar', 'Substrate-Bound Dendrites', 'Instanced Ice Prisms', 'Four Ice Materials', 'Frosted Pane & Condensation', 'Cold Backlight & Frost Dust', 'Scroll Narrative (180s)', 'Dawn Ambient Light'],
    // 封面取自该场景真实渲染帧（冰境高潮，进度 0.7333）
    coverImage: '/assets/images/effect_frostborn_cover.jpg',
    cursor: 'spark',
    coverCaption: '多晶型霜花 · 贴面生长 · 冷雾与破晓淡金：一颗晶核长成一片森林',
    interaction: 'scroll',
    scrollTitle: 'FROSTBORN',
    description:
      '一块寒冷的六角冻面，几颗冷凝水珠。一颗微小晶核在静默里出现，贴着冻面长出有主导方向的蕨叶霜枝；板、针、星状枝晶与粒状雾凇在冷边和划痕上依次醒来，侧枝按母枝到达的时间逐级分叉，直到霜花由一株长成一片森林。远处渗来极淡的暖金，透射、反射与折射一起变暖，生长放缓、停止，机位停稳——微小的秩序在静默中诞生，并最终成为一个可以被观看的世界。',
    highlights: [
      '真实霜花多晶型：板 / 针 / 星状枝晶 / 蕨叶 / 粒状雾凇五类 habit 按固定种子分配；蕨叶用 2–3 条主导枝 + 高密度 ±60° 羽状侧枝，贴附冻面生长，不再是悬浮六臂雪花',
      '生长有因果：侧枝出生时刻由母枝尖端到达该处的时间推导，二次枝再从侧枝到达时间推导；每段枝一次生成，顶点着色器按全局进度展开，滚动回退与任意 seek 同帧',
      '四种冰材质共用一份着色器：透明冰（厚度折射深蓝 / 冷银反射 / 棱缘菲涅尔）、霜化冰（乳白漫反射 / 霜粒）、霜晶结构（沿枝轴针状微结构随视角变化）、前景剪影冰枝（暗蓝大枝只留银棱）',
      '氛围层：深蓝冷玻璃冻面 + 主体后方冷光池、冷侧逆光晕、逆光散射的十二层冷雾、约 1300 粒悬浮霜尘与近镜失焦光斑、蓝调暗部与冰白高光的电影化调色',
      '冻面微距：三向锐利霜针、内部裂纹、两层冷凝水珠，以及十枚冷边 / 划痕种子驱动的凝华场；前缘向外推进、中心留清晰区，开场 0–24s 的冷面与水珠可读',
      '早生板 / 针 / 雾凇微晶在第一次高潮前出现，九颗侧晶依次醒来，三株前景冰枝从画幅边缘入画，十余株远晶剪影隐入冷雾；冰境一幕五层空间完整同框',
      '破晓只给淡金环境光：天幕远处低角度暖辉、雾被染成暖白、晶体透射 / 反射 / 折射同步变暖，无闪白、无光柱、无耀斑',
      '180 秒（三分钟）单次叙事（终帧定格）：静默 → 诞生 → 枝晶生长 → 蔓延 → 冰境 → 破晓 → 凝定；单程导演运镜，168s 后机位完全停稳',
      '滚轮叙事入口：滚轮 / 触控板 / 触摸驱动时间轴，约 7200px 走完全片，慢滚细看、快滚浏览、停止定格；方向键与 PageUp / PageDown 步进；空格自动播放共用同一时间轴；左下角极简提示 FROSTBORN · 00:18 / 03:00',
      '四套配色（霜银 / 冰川深蓝 / 破晓金 / 灰霜）与 4 个实时参数（辉光强度 / 冷雾浓度 / 破晓暖光 / 霜面细节）',
    ],
    detail: SCENE_DETAILS['frostborn'],
    palettes: FROSTBORN_SCENE_PALETTES,
    defaultPaletteId: FROSTBORN_PALETTES[0].id,
    params: FROSTBORN_PARAMS,
    defaultCameraPresetId: FROSTBORN_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/frostborn');
      return mod.createFrostbornEffect();
    },
  },
  {
    id: 'chrysalis',
    indexLabel: '16',
    title: '化蛹 · 化不开的那一粒',
    subtitle: 'Chrysalis · The One Grain That Would Not Dissolve',
    category: 'shader',
    categoryLabel: '半透生物主体与细胞光尘',
    year: '2026',
    techStack: ['Translucent Amber Shell (custom half-transparent shader)', 'Analytic 1200-cell Dust Migration', 'Parametric Wings + Eyespot', 'Wet-to-Dry Wing Inflation', 'Y-Seam Crack Light', 'Display-Space Look (amber / natural)'],
    // 封面取自该场景真实渲染帧（高潮峰值 F1013，进度 0.5625）
    coverImage: '/assets/images/effect_chrysalis_cover.jpg',
    cursor: 'petal',
    coverCaption: '半透琥珀蛹 · 1200 粒光尘沿翅脉归位 · 旧斑落成眼斑瞳孔',
    description:
      '叶背悬着一枚逆光的琥珀色蛹，里面一条虫影蜷着，胸节里亮着 4 处淡青翅原基，腹中有一粒幼虫时吞下、消化不了的树脂小粒。虫影从尾到头化成一滩旋转的光尘，唯独 4 处翅原基与那粒旧斑不化；翅脉从原基向外抽出，光尘被骨架收拢、先脉后鳞沿脉就位，旧斑被流带进后翅，正好停在眼斑的中心。蛹壳沿一条亮缝裂开，湿翅充气展开、晾干定色；蝶飞走，起飞下压的翅风把松脱的空壳带落，旧丝上又挂起一条新的幼虫，化成同一枚琥珀色的蛹。',
    highlights: [
      '半透琥珀蛹壳：旋转剖面 5 节腹环 + 内壁薄层，自定义半透着色器（逆光透射 / 厚度差 / 菲涅尔边光 / 壳内暖光），不用 transmission，壳内物体先画、壳后画，无排序翻转',
      '虫影与 4 处翅原基：蜷曲 8 腹节 + 3 胸节 + 头，溶解波前自尾向头逐节崩散；胸节里 4 处淡青翅原基（成虫盘）不参与溶解，翅脉从原基抽出，不是溶解后凭空长骨架',
      '1200 粒细胞光尘：前翅 2×280 + 后翅 2×200 + 身体/触角/足 240，单次绘制；每粒带固定槽位（按折拢翅面与翅脉采样）、释放阈值、到达顺序，顶点着色器解析走完「贴附虫体 → 绕旧斑漩涡 → 沿翅脉先脉后鳞 → 成翅」，不增不减、可任意 seek',
      '旧斑只有 1 粒：直径 0.03 的琥珀核 + 暖边，腹中起点被流带沿后翅主脉带进眼斑中心，成为瞳核（外圈 0.06 暗环包成视觉瞳孔），此后作为成蝶子节点随蝶离画',
      '成蝶四翅：参数化前/后翅轮廓 + 分叉翅脉 + 眼斑同心环（直径 0.22 / 0.15 / 0.09 / 0.06，收敛角向噪声 + 鳞粉点阵）；三态解析混合——壳内折拢贴壁 → 出壳湿翅皱缩 35% → 泵体液展开 100%，再晾干定色',
      '裂壳有因果：翅占满壳内撑紧 → 胸背 Y 形缝亮起窄光（宽 ≤ 1.5% 蛹长）→ 壳沿背缝向两侧张开、下半壳淡出只剩上半壳挂丝 → 蝶挂在裂口下缘展翅',
      '空壳坠落有前因：蝶首振起飞下压的翅风让丝柄松脱，空壳先打转再脱丝坠落出画；旧丝垫始终留在叶背，新幼虫沿同一根丝挂下、J 形、硬化成新蛹，姿态与开场逐项相等',
      'Act 8 延时摄影：叶影 0.6s 一周期快速扫过叶背与蛹壳、光转冷青，读作时间流逝而不是天气变化；F1801 ≡ F0001',
      '氛围调色（琥珀暮色，默认开）：冷色槽把叶背/天幕压进青墨绿，暖色槽把壳/亮缝/光尘/眼斑提纯偏琥珀，泛光阈值 0.72 只抓光尘核、亮缝与旧斑；开关一关回到写实基线（natural 逐项恒等）',
      '30 秒八幕无缝闭环：悬蛹·静 → 起溶·尾先化 → 化尽·只余一粒 → 成脉·归位 → 空壳·有翅（高潮）→ 裂壳·羽化 → 晾翅·试飞 → 新蛹·归',
      '四套配色（琥珀叶背 / 月白纸茧 / 铜绿苔影 / 紫晶幻昼）与 6 个实时参数（溶解速度 / 光尘密度 / 壳透光度 / 旧斑亮度 / 泛光强度 / 氛围调色）',
    ],
    detail: SCENE_DETAILS['chrysalis'],
    palettes: CHRYSALIS_SCENE_PALETTES,
    defaultPaletteId: CHRYSALIS_PALETTES[0].id,
    params: CHRYSALIS_PARAMS,
    defaultCameraPresetId: CHRYSALIS_CAMERA_PRESETS[0].id,
    load: async () => {
      const mod = await import('../scenes/chrysalis');
      return mod.createChrysalisEffect();
    },
  },
];

export function getSceneById(id: string): SceneRegistryEntry | undefined {
  return SCENES_REGISTRY.find((item) => item.id === id);
}

# 31 · 场景指针语言（v8.4）

## 判断

用户问：

> 不同场景是不是需要不同的鼠标效果才能更加高级合理？

答案是「需要，但必须克制」。指针不是装饰层，它应该复述作品的一个材质/运动语义：

- 记忆之树是火种与能量传播 → 暖金火种环
- 牡丹 / 维管光花 / 花园是花瓣 → 缓慢旋转的花瓣环
- 莲华 / 夜梅是折射与涟漪 → 扩散水波环
- 虎首 / 粒子喷泉 / 蝶影是星屑 → 细十字星芒
- 虹彩绸带是波带 → 双线干涉波

## 实现

### 契约

`SceneRegistryEntry` 新增可选字段 `cursor?: SceneCursorVariant`，
取值 `ember | petal | ripple | spark | wave`。注册表仍是唯一事实来源。

### 组件

新增 `src/components/viewport/SceneCursor.tsx`：

- 只用 DOM 叠层，不进入 WebGL 场景，不参与拾取；
- `pointer-events-none`，不会拦截相机拖拽或 UI 点击；
- 位置由 `pointermove` 直接写 DOM transform，不触发 React 每帧重渲染；
- 全局记录最后指针位置，切场景后指针无需重新移动也能正确显示；
- `pointerdown` 时环轻微放大；`prefers-reduced-motion` 下关闭旋转/扩散动画。

### 激活边界

`SceneViewport` 只在 `mountRef`（WebGL 画布）上激活专属指针：

- 画布上：系统箭头隐藏，显示场景指针；
- HUD（顶栏 / 播放条 / 设置抽屉 / 字幕）上：恢复系统箭头，专属指针淡出；
- 聚焦模式静止_idle 时：两者都隐藏。

这条边界很重要：自定义指针只服务于「观看画面」，不能干扰「操作控件」。

## 验证

- `npm run typecheck` / `npm run build`：通过。
- 5 个场景实测：
  - memory-tree → `ember`
  - peony-glow → `petal`
  - plum-rain → `ripple`
  - tiger-awakening → `spark`
  - silk-wave → `wave`
- 画布上 `rootCursor=none`、指针 opacity=1；移动到 HUD 后 `rootCursor=auto`、opacity=0。
- 截图：`D:/tmp/luminaria-v85/`。

## 规则

场景指针只取一个语义，不做粒子尾迹表演；越靠近作品主体，越要安静。
如果指针需要用户「注意到它」，说明它已经抢戏了。

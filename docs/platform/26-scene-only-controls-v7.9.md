# 26 · 场景专属控制收敛（v7.9）

## 问题

用户指出首页顶栏上的「配乐」和「源码 ZIP」两个按钮不合理：

> 这两个不能存在这里，只能是某个场景进去后才显示吧，不能放在其它页面。

截图里的按钮来自全站 `SiteHeader`，因此首页、作品详情页、工程说明页和 404 页都会看到它们。
这与信息架构冲突：站点级导航只应回答「去哪个页面」，而配乐与源码导出是**进入某个实时场景之后**
才发生的操作。

## 范围判定

严格按「只有进入某个场景后才显示」执行：

- 首页 `#/`、详情页 `#/effects/<id>`、工程说明 `#/studio`、404：不出现两个按钮；
- 实时视口 `#/effect/<id>`：保留全部场景操作；
  - 当前曲目行在视口顶栏展签（点按换曲）；
  - 静音 / 音量在底部播放条（媒体播放器惯例）；
  - 源码 ZIP 在右上幽灵工具条；
- 工程说明页里 `ArchitectureAudit` 的「打包下载此架构 (.zip)」也一并移除：
  它不是视口内操作，不应借工程说明页重新出现。

## 实现

### 1. 顶栏只保留站点导航

`src/components/SiteHeader.tsx` 删除音频与 ZIP 按钮及对应 props，只保留品牌、作品、工程说明导航。
右侧保留一个占位宽度，避免导航在宽屏下左右跳动。

### 2. 非视口组件不再接收场景 props

- `HomePortal()`：无 props；
- `NotFoundPage()`：无 props；
- `SceneDetailPage` 只接收 `entry`；
- `StudioPage()`：无 props；
- `ArchitectureAudit()`：无 props，删除 ZIP 下载按钮；
- `App.tsx`：只有 `SceneViewport` 仍接收 `onDownloadZip` / `isExporting`。

### 3. 配乐只在视口发声

仅仅隐藏按钮还不够：如果保留了上次开启状态，首页首次点击仍会启动 AudioContext，
用户却看不到任何静音入口。因此 `AmbientAudioProvider` 增加 `active` 参数：

```tsx
<AmbientAudioProvider entry={routeEffect} active={route.view === 'viewport'}>
  {content}
</AmbientAudioProvider>
```

- `active === false`：不创建 AudioContext；若已有引擎则 `disable()`；
- `active === true`：恢复既有 `enabled` / `volume` / 曲目偏好，等待首次手势启动；
- `toggle()` / `selectTrack()` 在非视口不操作引擎，但仍可持久化偏好；
- Provider 仍全站挂载，因此切路由不会打断状态与已记住的曲目。

### 4. 工程说明文案同步

`studioContent.ts` 的目录快照把 `SiteHeader.tsx` 从「全站路由导航与源码导出」改为
「全站路由导航（场景内操作不在此处）」，避免文档与行为不一致。

## 验证

- `npm run typecheck`：通过；
- `npm run build`：通过（仅保留既有的大包体积警告）；
- 浏览器实拍（1440×900，保存在 `D:/tmp/luminaria-v79/`）：

| 路由 | 可见「配乐 / 静音 / 音量 / 源码 / ZIP」控件 | 结果 |
| :-- | :-- | :-- |
| `#/` | 无 | 通过 |
| `#/effects/memory-tree` | 无 | 通过 |
| `#/studio` | 无 | 通过 |
| `#/does-not-exist` | 无 | 通过 |
| `#/effect/memory-tree` | `切换配乐，下一首` / `导出源码 ZIP` / `取消静音` | 通过 |

详情页提示词正文和工程说明目录树中仍会出现「配乐」字样，但那是内容文本，不是可操作控件；
浏览器检查确认这四页没有任何匹配控件按钮。

## 规则

站点级顶栏只做导航。任何与当前作品、当前时间轴、当前渲染内核相关的操作，
都必须在 `#/effect/<id>` 视口内出现；离开视口时不仅隐藏 UI，也要停止声音。

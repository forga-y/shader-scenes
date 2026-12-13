# 实验原型隔离区（Experiments Sandbox）

此目录用于存放尚未定型的外部技术复现、新 Shader 思路测试或一次性视觉原型。

## 准入与升级规则
1. **禁止正式代码反向依赖此目录**：`src/engine/`、`src/effects/` 与 `src/registry/` 不得引用 `src/experiments/` 中的文件。
2. **成熟后提炼归位**：当实验效果确认需要保留到首页画廊时，应将通用数据源迁入 `src/sources/`、可复用着色原语迁入 `src/rendering/`，再在 `src/effects/<effect-id>/` 下封装标准 `EffectModule` 并注册。

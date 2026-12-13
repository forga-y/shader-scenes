# Effect prompt template

Use the same facts as the effect brief. Replace placeholders; do not add claims
that are absent from the implementation.

```md
# <title> · 生成提示词
> <subtitle> · <category> · 提示词版本 <version>

## 摘要
<One sentence: subject + strongest visual/behavioral idea.>

## 创作意图
<Why this exists, emotional register, what should feel quiet.>

## 视觉构图
<Subject placement, silhouette, background, focal hierarchy, intended crop.>

## 物体解剖
<Parts, counts, hierarchy, connections, visible/hidden parts.>

## 材质与光照
<Material zones: petals, leaves, stem, sepals, reproductive parts, dew.
Lighting: key/fill/rim, SSS/transmission, bloom threshold, contact shadows.>

## 物理与动态
<Wind model, spring hierarchy, opening curve, per-whorl delay, collision
approximation, dew/particles, reduced-motion behavior.>

## 取景与性能
<Contain vs macro intent, SubjectFrame, mobile/portrait behavior, draw-call or
particle budget, software-GL fallback.>

## 硬性约束
1. <Procedural/asset rule>
2. <Anatomy/count rule>
3. <Material/lighting rule>
4. <Motion/collision rule>
5. <Framing rule: camera, not object scale>
6. <Performance/resource rule>
```

## Fill rules

- Every number must exist in the code or the brief.
- Every material claim must map to a material zone.
- Every motion claim must map to a rig or shader uniform.
- Every framing claim must map to a `SubjectFrame` or preset.
- Constraints must be testable.
- If a part is intentionally hidden, say so; do not omit it silently.

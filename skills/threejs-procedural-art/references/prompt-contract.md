# Structured generation prompt

## Purpose

The prompt is an engineering artifact, not marketing copy. It must describe the
same object, materials, motion and constraints that the scene actually builds.
If the code changes a count, curve or material, the prompt changes too.

## Contract

```ts
interface ScenePromptSection {
  label: string;
  content: string;
}

interface ScenePromptSpec {
  version: string;
  summary: string;
  sections: ScenePromptSection[];
  constraints: string[];
}
```

The prompt lives in `src/registry/sceneDetails.ts` and is rendered by the detail
page. The copy action serializes it to Markdown.

## Required sections

For a botanical / organic subject:

1. **创作意图** — why the work exists, emotional register.
2. **视觉构图** — subject placement, silhouette, background, focal hierarchy.
3. **物体解剖** — parts, counts, hierarchy, connections, visible/hidden parts.
4. **材质与光照** — material zones, subsurface/transmission, lighting, bloom.
5. **物理与动态** — wind hierarchy, spring response, opening curve, dew, collisions.
6. **取景与性能** — responsive framing, draw-call/geometry budget, fallbacks.

For a non-organic subject, replace **物体解剖** with **结构分解** and keep the
other sections. Do not omit physical motion if the object moves.

Keep sections to six or fewer. Do not turn the prompt into an implementation
tutorial; it should be a precise brief that an artist or generator can execute.

## Deriving from the brief

| Brief field | Prompt section |
| :--- | :--- |
| intent / mood | 创作意图 + summary |
| composition / framing | 视觉构图 |
| anatomy / parts | 物体解剖 |
| materials / lighting | 材质与光照 |
| physical motion / timeline | 物理与动态 |
| runtime scale / viewport | 取景与性能 |
| hard constraints | constraints |

If a brief field is empty, the prompt must not invent it. Mark it as an open
question or remove the claim.

## Writing rules

1. **Concrete over decorative.** “五层花瓣轮，7/9/11/12/11 片” beats “rich layered
   petals”.
2. **Name the connections.** “花瓣基部固定在花托，叶片通过叶柄连接主茎” beats
   “beautiful botanical detail”.
3. **State the physical model.** “3–4 段弹簧链 + 共享风场” beats “natural wind”.
4. **State the material response.** “叶片有轻微透光与叶脉法线，花茎呈蜡质” beats
   “realistic materials”.
5. **Make constraints testable.** “花瓣数量变化必须重建或使用实例化，不得每帧
   创建几何” is testable.
6. **No keyword soup.** Do not list “cinematic, 8k, octane” without a visual
   consequence.
7. **No prompt-only features.** If the prompt says a part exists, the scene graph
   must contain it.
8. **Version discipline.** Bump `version` when silhouette, anatomy, counts,
   material identity or motion model changes.

## Constraints

Constraints should cover:

- procedural-only or asset policy;
- performance budget (draw calls, particles, texture size);
- software-GL and reduced-motion fallback;
- responsive framing rule (camera, not object scale);
- resource disposal;
- what must not be done (e.g., no external flower model, no flat leaf cards);
- any intentional crop or hidden part.

Aim for 4–8 constraints. More is usually a sign the brief is unclear.

## Markdown output shape

`formatScenePrompt(entry)` in `src/utils/scenePrompt.ts` formats the prompt as:

```md
# <title> · 生成提示词
> <subtitle> · <category> · 提示词版本 <version>

## 摘要
...

## 创作意图
...

## 视觉构图
...

## 物体解剖
...

## 材质与光照
...

## 物理与动态
...

## 取景与性能
...

## 硬性约束
1. ...
```

Use `templates/effect-prompt.md` as the fill-in source.

## Review checklist

- [ ] The summary names the subject and the main visual/behavioral idea.
- [ ] Anatomy lists parts, counts and connections.
- [ ] Materials distinguish petals, leaves, stem and reproductive parts.
- [ ] Motion names the physical model, not just “wind”.
- [ ] Framing names `contain` / `none` intent.
- [ ] Constraints are testable and match the code.
- [ ] The prompt version is bumped when needed.
- [ ] Every claim exists in the scene.

## Anti-patterns

- A prompt that only describes the hero part.
- A prompt that says “full plant” while the camera only shows the flower head.
- A prompt with no anatomy or physics section.
- A prompt that promises caustics, collision or fluid simulation not implemented.
- Rewriting the prompt without updating the code.

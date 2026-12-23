# Skills 索引

本目录是 Shader Scenes 的项目级 Agent Skills（`opencode.jsonc` 配置 `"skills": ["./skills"]`）。每个子目录一个 skill：`SKILL.md` 为运行入口，`references/`、`templates/`、`scripts/` 等按需加载。

## 总览

| Skill | 定位 | 解决的核心问题 | 产出 / 关键文件 | 来源 |
| :--- | :--- | :--- | :--- | :--- |
| `generative-art-director` | 通用生成式艺术导演（上游可选，跨媒介） | 开放主题时的创意发散、艺术方向、导演脚本、技术转译与视觉评审；避免模板化、只堆技术、无证据评审 | 概念清单 / creative brief / director script / visual review；`references/` + `assets/templates/` + `assets/examples/` | 引入自 mSkills（原英文 v1.1.0，本地优化为中文版） |
| `scene-mother-script` | Shader Scenes 创作母本工具 | 场景开写前必须有故事 / 因果链 / 逐帧表 / 锚点 / 验收契约；母本通过后还必须有六维评级与技术转译，避免无故事、无因变化、帧号锚点混乱、脚本无法落地或没有高级感 | `docs/creative/<id>.md`、`docs/scenes/<id>/<中文短名>-技术转译.md`；`scripts/new_script.py`、`random_idea.py`、`check_script.py`、`assets/idea-bank.json` | 自编 repo-local（原 `scene-script`，2026-12-23 更名） |
| `threejs-procedural-art` | 实时 3D 场景实现与评审方法论 | 主体只有主角精细、塑料/发光材质、假风动、竖屏裁切、提示词与实现脱节、凭源码或静帧声称已验证 | 主体解剖、材质光影、物理运动、响应式取景、性能预算、Prompt 契约与 QA 清单；含 `references/scroll-narrative.md` 滚轮叙事、`references/atmosphere-look.md` 现实基准/氛围层、`references/reference-research.md` 参考调研与复用规范 | 自编 repo-local（经牡丹场景 pilot 验证并持续回写实测经验） |
| `contour-driven-subject` | 参考图 → 轮廓 / 树骨架主体管线 | 手调参数无客观形状目标、手写轮廓主观、换主体成本高、包络误用、诊断产物污染源码 | `src/subjects/<kingdom>/<species>/<name>-contour.ts`（及 `<name>-branches.ts`）；`scripts/extract-contour.mjs`、`extract-tree.mjs`；`references/subjects/` | 自编 repo-local（2026-12-14，格式对齐 `threejs-procedural-art`） |

## 何时用哪个

| 场景 | 使用 Skill |
| :--- | :--- |
| 只有开放主题 / 想做灵感发散 / 需要艺术方向、导演脚本或视觉评审 | `generative-art-director` |
| 新建、修订或校验 `docs/creative/<id>.md` 创作母本 | `scene-mother-script` |
| 编写、重构或审查 Three.js 场景、材质光照、物理运动、取景、提示词与 QA；新增滚轮叙事场景 | `threejs-procedural-art` |
| 主体外形需要来自参考图/剪影，或需要重建树的分支骨架 | `contour-driven-subject` |

## 推荐工作流

1. **方向（可选）** — `generative-art-director`：方向未定、需要跨媒介创意发散或独立视觉评审时使用；默认自主选定推荐方向输出完整方案，仅在用户要求先比较方向或关键方向无法推断时停在方向确认 Gate。
2. **母本** — `scene-mother-script`：把方向落成符合仓库契约的创作母本，先 `new_script.py` 脚手架，写完跑 `check_script.py`；母本未通过前不进入实现。
3. **技术转译与评级** — `scene-mother-script/references/technical-translation.md`：母本通过结构校验后，写 `docs/scenes/<id>/<中文短名>-技术转译.md`（导演评审 + 六维评级 + 本地/全网复用调研 + 逐层首选/替代/不建议与风险 + 最小原型 + 性能预算）；总评 ≥ 3.5 且无未解 P0 才能进入原型与实现。
4. **实现与验收** — `threejs-procedural-art`：按母本与技术转译实现 subject / effect / scene、prompt 与 QA 采证；提示词必须与实现一致并按规则 bump 版本。
5. **形体来源（按需插入）** — `contour-driven-subject`：需要从参考图取得客观轮廓或树骨架时，走 `npm run extract` / `extract-tree` → 生成自包含 subject 文件 → 在 `index.ts` 加一行 export。

边界提醒：`contour-driven-subject` 只负责「形状从哪来」，不决定构图、材质、镜头或叙事；`generative-art-director` 与 `scene-mother-script` 相互独立。涉及本仓库时始终以 `AGENTS.md` 与母本契约为准。

## 共同约定

- **单向依赖**：`src/subjects/`（是什么）→ `src/effects/`（如何被看见）→ `src/scenes/`（本作品）；subject 是自包含、可复用的单元。
- **母本先行**：`docs/creative/<id>.md` 是创作事实来源；实现记录写在 `docs/scenes/<id>/`。
- **先查后造**：设计新主体/材质/效果/运动前先查本地已有资产与文档（`src/subjects/`、`src/effects/`、`src/scenes/`、`docs/scenes/`、`docs/research/`、`docs/plan/`），本地无把握时再查公开文档与案例；借鉴机制不照搬风格，核对版本/许可，用最小原型验证并把结论回写场景文档或 skill。
- **现实基准与氛围层分离**：先保证写实基准可信，再设计默认氛围成片；`look` 双档（`natural` 基线恒等 / 默认氛围档）是场景级 opt-in，不默认所有作品都做。
- **Agent Skills 格式**：每个 skill 一个目录，`SKILL.md` frontmatter 的 `name` 用 kebab-case 并与目录名一致；细节拆到参考文献/模板/脚本按需加载。
- **位置**：项目级 skill 固定在 `./skills`（由 `opencode.jsonc` 配置）；需要跨项目使用时在 `~/.agents/skills/` 建 junction，而不是把仓库内 skill 移到隐藏目录。
- **验证**：脚本改动后跑 `check_script.py`；代码改动后跑 `npm run typecheck` 与 `npm run build`；截图/运行验证遵循采证与同条件对比规则。

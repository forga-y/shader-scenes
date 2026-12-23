# Research references

本 Skill 的组织方式参考 Agent Skills 开放格式和渐进式披露实践。以下是设计时参考的公开资料；它们用于格式和方法论参考，不代表本 Skill 已通过任何官方认证。

- Agent Skills overview and format: https://github.com/microsoft/skills/blob/main/.github/docs/skills.md
- Agent Skills specification: https://github.com/Open-Dot-Agents/SKILL.md
- Agent Skills authoring best practices: https://github.com/agentskills/agentskills/blob/main/docs/skill-creation/best-practices.mdx
- Vercel, Agent Skills explained: https://vercel.com/blog/agent-skills-explained-an-faq

设计采纳：
- 一个目录作为一个 Skill；
- `SKILL.md` 作为入口，包含触发描述和执行规则；
- 通过 references / assets 分离详细知识和模板；
- 按任务条件加载资料，避免每次将所有内容塞进上下文；
- 将重复、脆弱且适合确定性执行的工作交给脚本（本版本暂不加入没有明确必要的脚本）。

## 研究主题与落点

| 研究/设计方向 | 采用的既有实践 | 本 Skill 的落点 |
| :--- | :--- | :--- |
| Agent Skills 格式与渐进式披露 | 单目录 Skill、SKILL.md 入口、references/assets 按需加载 | `SKILL.md` 的阶段加载表、`README.md`、本文件 |
| 生成式艺术 / Creative Coding 创作方法 | 先命题后形式、多轴差异化发散、反模板化 | `references/creative-direction-method.md`、`SKILL.md` 核心原则 |
| Three.js / WebGL / GLSL 与实时渲染案例 | 由画面需求倒推技术、风险分级、确定性时间模型 | `references/technical-playbook.md`、`references/time-and-interaction.md` |
| 艺术指导、视觉叙事与分镜方法 | 构图/色彩预算/光影/材质/因果链/镜头目的 | `references/visual-language.md`、`assets/templates/creative-brief.md` |
| 视觉评审与自动化检查、迭代工作流 | 证据采证、评分量表、同条件复拍、优先级排序 | `references/visual-quality-rubric.md`、`references/verification-and-iteration.md` |

本 Skill 自行设计的部分（非直接来自既有资料）：
- 方向确认 Gate 的触发规则与输出约束（按需触发，不替代默认自主完成）；
- 创作脚本 14 节模板与量化字段要求；
- 首选 / 替代 / 需原型验证 / 不建议 四类技术决策与风险等级的组合表达；
- 视觉评审的观察—影响—优先级—建议—验证格式与 P0/P1/P2 排序。

案例（冰晶生长、深海、抽象几何/时间）仅作方法边界说明与测试样例，不是通用视觉模板。

# Generative Art Director

中文名称：生成式艺术导演

一个面向 AI + Vibe Coding 的通用生成式艺术创作 Skill。帮助用户从一句话主题或随机灵感出发，完成创意发散、艺术指导、场景构思、动态叙事、技术转译和视觉质量验收。

## 目录

```text
generative-art-director/
├── SKILL.md
├── README.md
├── REFERENCES.md
├── references/
│   ├── creative-direction-method.md
│   ├── visual-language.md
│   ├── time-and-interaction.md
│   ├── technical-playbook.md
│   ├── visual-quality-rubric.md
│   └── verification-and-iteration.md
├── assets/
│   ├── templates/
│   │   └── creative-brief.md
│   └── examples/
│       └── ice-crystal-growth.md
└── tests/
    └── test-cases.md
```

## 使用

将整个 `generative-art-director` 文件夹放入支持 Agent Skills 的工具所使用的 skills 目录。具体安装位置取决于客户端。

可以直接输入：
- 做一个冰晶生长主题的生成式艺术作品。
- 随机给我构思 6 个有艺术表现力的生成式视觉作品。
- 做一个关于时间流逝的抽象交互艺术作品。
- 帮我把这个想法深化成 60 秒的滚动驱动视觉脚本。

## 设计原则

- 用户一句话即可启动，默认自主选定推荐方向并完成方案；
- 自动选择创作模式；
- 只有用户要求比较方向、或关键方向确实无法从需求推断时，才停在 Gate 等用户选择；
- 缺省参数由 Skill 合理推断并标注；
- 不把题材、时长、交互或技术栈固化；
- 详细知识按需加载；
- 脚本中的关键要求量化成可执行参数，验收项可观察并附验证方式；
- 有真实运行产物时按采证协议验证并迭代，不伪造验证结论；
- 脚本必须能交给编程模型实现。

## 格式

遵循 Agent Skills 的目录式组织：`SKILL.md` 为入口，`references/` 存放按需加载的专业方法，`assets/` 存放模板和示例，`tests/` 存放验证用例，`REFERENCES.md` 记录设计参考与研究落点。

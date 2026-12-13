import type { EffectRegistryEntry } from '../types/effect';

/**
 * 将注册表中的结构化提示词序列化为 Markdown，
 * 便于复制到 Skill、生成式工作流或设计文档中保持一致。
 */
export function formatEffectPrompt(entry: EffectRegistryEntry): string {
  const { prompt } = entry.detail;

  const lines: string[] = [
    `# ${entry.title} · 生成提示词`,
    `> ${entry.subtitle} · ${entry.categoryLabel} · 提示词版本 ${prompt.version}`,
    '',
    '## 摘要',
    prompt.summary,
    '',
  ];

  for (const section of prompt.sections) {
    lines.push(`## ${section.label}`, section.content, '');
  }

  lines.push('## 硬性约束');
  prompt.constraints.forEach((constraint, index) => {
    lines.push(`${index + 1}. ${constraint}`);
  });
  lines.push('');

  return lines.join('\n');
}

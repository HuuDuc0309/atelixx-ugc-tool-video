// buildUserPrompt(ctx) — the user message handed to the agent (contracts/09-agent-mcp-tools.md).
// Pure string assembly from ProjectContextDto; no secrets, no model/prompt internals.
import type { ProjectContextDto } from '@ugc/core';

const NONE = '(không có)';

/**
 * Render the context into the fixed layout from contract 09:
 *   Template, Model video, Thông tin khách, Ghi chú thêm, Ảnh tham chiếu,
 *   Hướng dẫn template, Quy tắc.
 */
export function buildUserPrompt(ctx: ProjectContextDto): string {
  const { template, project, referenceImages, instructions, rules } = ctx;
  const { provider, model, params } = template.video;

  const lines: string[] = [];
  lines.push(`Template: ${template.name} (${template.slug})`);
  lines.push(`Model video: ${provider}/${model}, ${params.durationSec}s, ${params.aspectRatio}`);

  lines.push('Thông tin khách:');
  if (template.inputSchema.textFields.length === 0) {
    lines.push(`- ${NONE}`);
  } else {
    for (const field of template.inputSchema.textFields) {
      const value = (project.inputValues[field.key] ?? '').trim();
      lines.push(`- ${field.label}: ${value || NONE}`);
    }
  }

  lines.push(`Ghi chú thêm của khách: ${project.note.trim() || NONE}`);

  lines.push('Ảnh tham chiếu:');
  if (referenceImages.length === 0) {
    lines.push(`- ${NONE}`);
  } else {
    for (const image of referenceImages) {
      lines.push(`- ${image.id} — ${image.slotLabel} (${image.slot})`);
    }
  }

  lines.push('Hướng dẫn template:');
  lines.push(instructions.trim() || NONE);

  lines.push('Quy tắc:');
  if (rules.length === 0) {
    lines.push(NONE);
  } else {
    for (const rule of rules) {
      lines.push(`### ${rule.name}`);
      lines.push(rule.content.trim());
    }
  }

  return lines.join('\n');
}

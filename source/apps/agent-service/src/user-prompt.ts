// buildUserPrompt(ctx) — the user message handed to the agent (contracts/09-agent-mcp-tools.md).
// Pure string assembly from ProjectContextDto; no secrets, no model/prompt internals.
import type { ProjectContextDto } from '@ugc/core';

const NONE = '(không có)';
/** Vietnam has no DST: Asia/Ho_Chi_Minh is always UTC+7. */
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;
export const TODAY_TIME_ZONE = 'Asia/Ho_Chi_Minh';

/** `YYYY-MM-DD` of `now` in Asia/Ho_Chi_Minh (the date skills pass as `--date`). */
export function todayInVietnam(now: Date = new Date()): string {
  return new Date(now.getTime() + VIETNAM_OFFSET_MS).toISOString().slice(0, 10);
}

/** What the customer chose in a field: a `select` shows "label (value)" so the agent sees both. */
function fieldValue(field: ProjectContextDto['template']['inputSchema']['textFields'][number], raw: string): string {
  const value = raw.trim();
  if (!value) return NONE;
  if (field.type !== 'select') return value;
  const option = field.options?.find((candidate) => candidate.value === value);
  return option && option.label !== value ? `${option.label} (${value})` : value;
}

/**
 * Render the context into the fixed layout from contract 09:
 *   Hôm nay, Template, Model video, Giới hạn, Thông tin khách, Ghi chú thêm, Ảnh tham chiếu,
 *   Ảnh cố định, Hướng dẫn template, Quy tắc.
 */
export function buildUserPrompt(ctx: ProjectContextDto, opts: { now?: Date } = {}): string {
  const { template, project, referenceImages, fixedReferences, videoLimits, instructions, rules } = ctx;
  const { provider, model, params } = template.video;

  const lines: string[] = [];
  lines.push(`Hôm nay: ${todayInVietnam(opts.now)} (${TODAY_TIME_ZONE})`);
  lines.push(`Template: ${template.name} (${template.slug})`);
  lines.push(`Model video: ${provider}/${model}, ${params.durationSec}s, ${params.aspectRatio}`);
  if (videoLimits) {
    lines.push(
      `Giới hạn: prompt tối đa ${videoLimits.maxPromptChars} ký tự (cả phần Negative prompt); tối đa ${videoLimits.maxRefImages} ảnh tham chiếu (ảnh khách + ảnh cố định)`,
    );
  }

  lines.push('Thông tin khách:');
  if (template.inputSchema.textFields.length === 0) {
    lines.push(`- ${NONE}`);
  } else {
    for (const field of template.inputSchema.textFields) {
      lines.push(`- ${field.label}: ${fieldValue(field, project.inputValues[field.key] ?? '')}`);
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

  if (fixedReferences.length > 0) {
    lines.push(
      'Ảnh cố định của template (luôn dùng được; thứ tự id trong referenceImageIds = Image 1..N gửi cho model):',
    );
    for (const ref of fixedReferences) {
      lines.push(`- ${ref.id} — ${ref.role} (${ref.label})`);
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

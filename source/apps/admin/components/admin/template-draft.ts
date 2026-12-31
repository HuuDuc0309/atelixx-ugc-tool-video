// Draft model for the admin template editor (contracts/01-template.md + 05-rest-api-admin.md).
// Pure (no React) so the form, the save flow and the tests can validate a template without a
// browser. Messages are Vietnamese (admin UI), technical details stay in `title`/logs.
import {
  FIELD_KEY_REGEX,
  FixedReferenceSchema,
  REF_IMAGES_HARD_CEILING,
  SELECT_MAX_OPTIONS,
  SELECT_MIN_OPTIONS,
  SLUG_REGEX,
  ShotConfigSchema,
  VOICE_ID_REGEX,
  VoiceConfigSchema,
  checkVideoParams,
  isVoicePlaceholder,
  effectiveMaxRefImages,
  type AdminTemplateDto,
  type AdminVideoModelDto,
  type AspectRatio,
  type FixedReference,
  type ImageSlot,
  type SelectOption,
  type ShotConfig,
  type Template,
  type TextField,
  type VoiceConfig,
  VideoProviderId as VIDEO_PROVIDER_IDS,
  type VideoProviderId,
} from '@ugc/core';

export type TemplateIssue = { path: string; message: string };
/** path → Vietnamese message (first issue wins). */
export type TemplateIssueMap = Record<string, string>;

const PROVIDERS: readonly VideoProviderId[] = VIDEO_PROVIDER_IDS;
const ASPECTS: readonly AspectRatio[] = ['9:16', '16:9'];
const MAX_TEXT_FIELDS = 10;

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}
function int(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback;
}
function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}
function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}
function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function normalizeSelectOption(raw: unknown): SelectOption {
  const r = record(raw);
  return { value: str(r.value), label: str(r.label) };
}

function normalizeTextField(raw: unknown): TextField {
  const r = record(raw);
  const type = str(r.type) === 'select' ? 'select' : 'text';
  return {
    key: str(r.key),
    label: str(r.label),
    type,
    // Options only matter for a select; a text field never carries them.
    ...(type === 'select'
      ? { options: (Array.isArray(r.options) ? r.options : []).map(normalizeSelectOption) }
      : {}),
    placeholder: str(r.placeholder) || undefined,
    required: bool(r.required, false),
    maxLength: int(r.maxLength, 200),
    multiline: bool(r.multiline, false),
  };
}

function normalizeImageSlot(raw: unknown): ImageSlot {
  const r = record(raw);
  return {
    key: str(r.key),
    label: str(r.label),
    hint: str(r.hint) || undefined,
    min: int(r.min, 0),
    max: int(r.max, 1),
    ...(str(r.example) ? { example: str(r.example) } : {}),
  };
}

function normalizeFixedReference(raw: unknown): FixedReference {
  const r = record(raw);
  return { key: str(r.key), file: str(r.file), label: str(r.label), role: str(r.role) };
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** `template.shotConfig` (T-951): all blank = not set; a partial object is kept so the form can flag it. */
export function normalizeShotConfig(raw: unknown): ShotConfig | undefined {
  const r = record(raw);
  const keys = ['minShots', 'maxShots', 'minClaimShots', 'maxClaimShots'] as const;
  const set = keys.filter((k) => optionalNumber(r[k]) !== undefined);
  return set.length > 0 ? (Object.fromEntries(set.map((k) => [k, r[k]])) as ShotConfig) : undefined;
}

/** `template.json › voice` (T-922): absent/not an object = no voice; invalid numbers are kept so the form can flag them. */
function normalizeVoice(raw: unknown): VoiceConfig | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const stability = optionalNumber(r.stability);
  const similarityBoost = optionalNumber(r.similarityBoost);
  const style = optionalNumber(r.style);
  const speed = optionalNumber(r.speed);
  const tempo = optionalNumber(r.tempo);
  return {
    provider: 'elevenlabs',
    voiceId: str(r.voiceId),
    ...(str(r.modelId) ? { modelId: str(r.modelId) } : {}),
    ...(stability !== undefined ? { stability } : {}),
    ...(similarityBoost !== undefined ? { similarityBoost } : {}),
    ...(style !== undefined ? { style } : {}),
    ...(speed !== undefined ? { speed } : {}),
    ...(tempo !== undefined ? { tempo } : {}),
  };
}

/** Fill every default from a raw `template.json` (or a list item), keeping invalid values so the form can flag them. */
export function normalizeTemplateDraft(raw: unknown, fallbackSlug: string): Template {
  const r = record(raw);
  const input = record(r.inputSchema);
  const video = record(r.video);
  const params = record(video.params);
  const provider = str(video.provider);
  const aspectRatio = str(params.aspectRatio);
  const voice = normalizeVoice(r.voice);
  const shotConfig = normalizeShotConfig(r.shotConfig);
  return {
    slug: str(r.slug, fallbackSlug),
    name: str(r.name),
    description: str(r.description),
    cover: str(r.cover) || undefined,
    preview: str(r.preview) || undefined,
    enabled: bool(r.enabled, true),
    order: int(r.order, 0),
    inputSchema: {
      textFields: (Array.isArray(input.textFields) ? input.textFields : []).map(normalizeTextField),
      imageSlots: (Array.isArray(input.imageSlots) ? input.imageSlots : []).map(normalizeImageSlot),
    },
    fixedReferences: (Array.isArray(r.fixedReferences) ? r.fixedReferences : []).map(normalizeFixedReference),
    video: {
      provider: PROVIDERS.includes(provider as VideoProviderId)
        ? (provider as VideoProviderId)
        : 'gemini',
      model: str(video.model),
      params: {
        durationSec: int(params.durationSec, 8),
        aspectRatio: ASPECTS.includes(aspectRatio as AspectRatio)
          ? (aspectRatio as AspectRatio)
          : '9:16',
      },
      ...(str(video.resolution) ? { resolution: str(video.resolution) } : {}),
    },
    agent: { model: str(record(r.agent).model) || null },
    ...(voice ? { voice } : {}),
    ...(shotConfig ? { shotConfig } : {}),
    instructionsFile: str(r.instructionsFile, 'instructions.md'),
    skills: stringList(r.skills),
    rules: stringList(r.rules),
  };
}

/** Draft from a `GET /api/admin/templates` item (valid items carry the full parsed template). */
export function draftFromAdminDto(dto: AdminTemplateDto): Template {
  return normalizeTemplateDraft(dto, dto.slug);
}

/** New template body for the editor (defaults match the two work_space samples). */
export function emptyTemplateDraft(slug: string, name: string): Template {
  return {
    slug,
    name,
    description: '',
    enabled: true,
    order: 0,
    inputSchema: { textFields: [], imageSlots: [{ key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 1 }] },
    fixedReferences: [],
    video: { provider: 'gemini', model: '', params: { durationSec: 8, aspectRatio: '9:16' } },
    agent: { model: null },
    instructionsFile: 'instructions.md',
    skills: [],
    rules: [],
  };
}

/** Stable key order, optional fields omitted. */
function voiceJson(voice: VoiceConfig): VoiceConfig {
  return {
    provider: voice.provider,
    voiceId: voice.voiceId,
    ...(voice.modelId ? { modelId: voice.modelId } : {}),
    ...(voice.stability !== undefined ? { stability: voice.stability } : {}),
    ...(voice.similarityBoost !== undefined ? { similarityBoost: voice.similarityBoost } : {}),
    ...(voice.style !== undefined ? { style: voice.style } : {}),
    ...(voice.speed !== undefined ? { speed: voice.speed } : {}),
    ...(voice.tempo !== undefined ? { tempo: voice.tempo } : {}),
  };
}

/** JSON written to `template.json` (stable key order, optional fields omitted). */
export function toTemplateJson(draft: Template): string {
  const textFields = draft.inputSchema.textFields.map((f) => ({
    key: f.key,
    label: f.label,
    // `text` is the default: only a select writes its type + options (older files stay byte-identical).
    ...(f.type === 'select'
      ? { type: 'select', options: (f.options ?? []).map((o) => ({ value: o.value, label: o.label })) }
      : {}),
    ...(f.placeholder ? { placeholder: f.placeholder } : {}),
    required: f.required,
    maxLength: f.maxLength,
    multiline: f.multiline,
  }));
  const imageSlots = draft.inputSchema.imageSlots.map((s) => ({
    key: s.key,
    label: s.label,
    ...(s.hint ? { hint: s.hint } : {}),
    min: s.min,
    max: s.max,
    ...(s.example ? { example: s.example } : {}),
  }));
  const json = {
    slug: draft.slug,
    name: draft.name,
    description: draft.description,
    ...(draft.cover ? { cover: draft.cover } : {}),
    ...(draft.preview ? { preview: draft.preview } : {}),
    enabled: draft.enabled,
    order: draft.order,
    inputSchema: { textFields, imageSlots },
    ...(draft.fixedReferences.length > 0
      ? {
          fixedReferences: draft.fixedReferences.map((r) => ({
            key: r.key,
            file: r.file,
            label: r.label,
            role: r.role,
          })),
        }
      : {}),
    video: draft.video,
    agent: draft.agent,
    // T-922: only a template with voice-over carries the key (turning it off removes it).
    ...(draft.voice ? { voice: voiceJson(draft.voice) } : {}),
    ...(draft.shotConfig ? { shotConfig: draft.shotConfig } : {}),
    instructionsFile: draft.instructionsFile,
    skills: draft.skills,
    rules: draft.rules,
  };
  return `${JSON.stringify(json, null, 2)}\n`;
}

/** Snapshot used to detect unsaved changes. */
export function draftSignature(draft: Template): string {
  return toTemplateJson(draft);
}

export function findVideoModel(
  models: readonly AdminVideoModelDto[],
  provider: VideoProviderId,
  model: string,
): AdminVideoModelDto | undefined {
  return models.find((m) => m.provider === provider && m.model === model);
}

/** Allowed durations of a model as an explicit list (ranges expanded, capped at the schema max). */
export function durationOptions(model: AdminVideoModelDto | undefined): number[] {
  if (!model) return [];
  if (Array.isArray(model.durations)) return [...model.durations].sort((a, b) => a - b);
  const { min, max } = model.durations;
  const options: number[] = [];
  for (let d = Math.max(1, min); d <= Math.min(30, max); d += 1) options.push(d);
  return options;
}

/** "4, 6, 8 giây" / "3–10 giây" for hints. */
export function durationHint(model: AdminVideoModelDto | undefined): string {
  if (!model) return '';
  if (Array.isArray(model.durations)) return model.durations.join(', ') + ' giây';
  return `${model.durations.min}–${model.durations.max} giây`;
}

function push(issues: TemplateIssue[], path: string, message: string): void {
  issues.push({ path, message });
}

/** Field key check for the inline "thêm mục" rows (Vietnamese, admin only). */
export function newFieldKeyError(key: string, existing: readonly string[]): string | null {
  if (!key) return 'Nhập mã mục.';
  if (!FIELD_KEY_REGEX.test(key)) return 'Bắt đầu bằng chữ, chỉ chữ/số/gạch dưới, tối đa 40 ký tự.';
  if (existing.includes(key)) return 'Mã này đã dùng.';
  return null;
}

/** Vietnamese message for the first problem of a select's options, or null. */
export function selectOptionsIssue(
  field: Pick<TextField, 'maxLength'>,
  options: readonly SelectOption[],
): string | null {
  if (options.length < SELECT_MIN_OPTIONS || options.length > SELECT_MAX_OPTIONS) {
    return `Ô chọn cần từ ${SELECT_MIN_OPTIONS} đến ${SELECT_MAX_OPTIONS} lựa chọn.`;
  }
  const seen = new Set<string>();
  for (const option of options) {
    if (!option.label.trim()) return 'Nhãn lựa chọn không được để trống.';
    if (option.label.length > 80) return 'Nhãn lựa chọn tối đa 80 ký tự.';
    if (!option.value.trim()) return 'Giá trị lựa chọn không được để trống.';
    if (option.value.length > field.maxLength) {
      return `Giá trị lựa chọn dài hơn độ dài tối đa (${field.maxLength}).`;
    }
    if (seen.has(option.value)) return 'Có giá trị lựa chọn bị trùng.';
    seen.add(option.value);
  }
  return null;
}

function checkKey(
  issues: TemplateIssue[],
  seen: Map<string, string>,
  key: string,
  path: string,
): void {
  if (!FIELD_KEY_REGEX.test(key)) {
    push(issues, `${path}.key`, 'Mã mục: bắt đầu bằng chữ, chỉ chữ/số/gạch dưới, tối đa 40 ký tự.');
  } else if (seen.has(key)) {
    push(issues, `${path}.key`, 'Trùng mã với mục khác.');
  }
  if (key && !seen.has(key)) seen.set(key, path);
}

/**
 * Everything the api validates on `PUT template.json` that the form can check client-side
 * (contracts/01-template.md refines + model limits). Empty = save allowed.
 */
export function validateTemplateDraft(
  draft: Template,
  models: readonly AdminVideoModelDto[],
): TemplateIssue[] {
  const issues: TemplateIssue[] = [];

  if (!SLUG_REGEX.test(draft.slug)) {
    push(issues, 'slug', 'Mã mẫu: chữ thường, số, dấu gạch ngang (2–49 ký tự).');
  }
  if (!draft.name.trim()) push(issues, 'name', 'Tên mẫu không được để trống.');
  else if (draft.name.length > 80) push(issues, 'name', 'Tên mẫu tối đa 80 ký tự.');
  if (draft.description.length > 300) push(issues, 'description', 'Mô tả tối đa 300 ký tự.');

  const seen = new Map<string, string>();
  const { textFields, imageSlots } = draft.inputSchema;

  if (textFields.length > MAX_TEXT_FIELDS) {
    push(issues, 'inputSchema.textFields', `Tối đa ${MAX_TEXT_FIELDS} trường chữ.`);
  }
  textFields.forEach((field, index) => {
    const path = `inputSchema.textFields.${index}`;
    checkKey(issues, seen, field.key, path);
    if (!field.label.trim()) push(issues, `${path}.label`, 'Nhãn không được để trống.');
    else if (field.label.length > 80) push(issues, `${path}.label`, 'Nhãn tối đa 80 ký tự.');
    if ((field.placeholder ?? '').length > 120) {
      push(issues, `${path}.placeholder`, 'Gợi ý tối đa 120 ký tự.');
    }
    if (!Number.isInteger(field.maxLength) || field.maxLength < 1 || field.maxLength > 1000) {
      push(issues, `${path}.maxLength`, 'Độ dài tối đa từ 1 đến 1000.');
    }
    if (field.type === 'select') {
      const options = field.options ?? [];
      const problem = selectOptionsIssue(field, options);
      if (problem) push(issues, `${path}.options`, problem);
    }
  });

  // T-944: the image limit is the selected model's; the hard ceiling only covers an unknown model.
  const model = findVideoModel(models, draft.video.provider, draft.video.model);
  const refLimit = model ? effectiveMaxRefImages(model) : REF_IMAGES_HARD_CEILING;

  if (imageSlots.length > refLimit) {
    push(issues, 'inputSchema.imageSlots', `Tối đa ${refLimit} ô ảnh.`);
  }
  imageSlots.forEach((slot, index) => {
    const path = `inputSchema.imageSlots.${index}`;
    checkKey(issues, seen, slot.key, path);
    if (!slot.label.trim()) push(issues, `${path}.label`, 'Nhãn không được để trống.');
    else if (slot.label.length > 80) push(issues, `${path}.label`, 'Nhãn tối đa 80 ký tự.');
    if ((slot.hint ?? '').length > 200) push(issues, `${path}.hint`, 'Gợi ý tối đa 200 ký tự.');
    if (!Number.isInteger(slot.min) || slot.min < 0 || slot.min > refLimit) {
      push(issues, `${path}.min`, `Số ảnh tối thiểu từ 0 đến ${refLimit}.`);
    }
    if (!Number.isInteger(slot.max) || slot.max < 1 || slot.max > refLimit) {
      push(issues, `${path}.max`, `Số ảnh tối đa từ 1 đến ${refLimit}.`);
    }
    if (slot.min > slot.max) {
      push(issues, `${path}.min`, 'Số ảnh tối thiểu phải nhỏ hơn hoặc bằng tối đa.');
    }
  });

  draft.fixedReferences.forEach((ref, index) => {
    const path = `fixedReferences.${index}`;
    checkKey(issues, seen, ref.key, path);
    if (!FixedReferenceSchema.shape.file.safeParse(ref.file).success) {
      push(issues, `${path}.file`, 'Tên file ảnh không hợp lệ (JPG, PNG hoặc WEBP).');
    }
    if (!ref.label.trim()) push(issues, `${path}.label`, 'Tên gọi không được để trống.');
    else if (ref.label.length > 80) push(issues, `${path}.label`, 'Tên gọi tối đa 80 ký tự.');
    if (!ref.role.trim()) push(issues, `${path}.role`, 'Vai trò của ảnh không được để trống.');
    else if (ref.role.length > 300) push(issues, `${path}.role`, 'Vai trò tối đa 300 ký tự.');
  });
  if (draft.fixedReferences.length > refLimit) {
    push(issues, 'fixedReferences', `Tối đa ${refLimit} ảnh cố định.`);
  }

  // Customer images (slots, at most) + template fixed images share the model's image budget.
  const slotsMax = imageSlots.reduce((sum, slot) => sum + slot.max, 0);
  const totalMax = slotsMax + draft.fixedReferences.length;
  if (!model && totalMax > REF_IMAGES_HARD_CEILING) {
    push(issues, 'inputSchema.imageSlots', `Tổng số ảnh tối đa (${totalMax}) vượt giới hạn ${REF_IMAGES_HARD_CEILING}.`);
  }

  if (!model) {
    push(issues, 'video.model', 'Model video không có trong danh sách.');
  } else {
    if (!model.available) {
      push(issues, 'video.model', 'Model video này chưa khả dụng.');
    }
    const resolution = draft.video.resolution;
    for (const problem of checkVideoParams(model, {
      ...draft.video.params,
      ...(resolution ? { resolution } : {}),
    })) {
      // Already reported above as 'Model video này chưa khả dụng.'.
      if (problem.includes(' is not available')) continue;
      if (problem.startsWith('durationSec')) {
        push(
          issues,
          'video.params.durationSec',
          `Thời lượng ${draft.video.params.durationSec} giây không hợp lệ (cho phép: ${durationHint(model)}).`,
        );
      } else if (problem.startsWith('aspectRatio')) {
        push(issues, 'video.params.aspectRatio', 'Tỉ lệ khung không hợp lệ cho model này.');
      } else if (problem.startsWith('resolution')) {
        push(issues, 'video.resolution', 'Độ phân giải không hợp lệ cho model này.');
      } else {
        push(issues, 'video.params', 'Thông số không hợp lệ cho model này.');
      }
    }
    if (totalMax > refLimit) {
      push(
        issues,
        'inputSchema.imageSlots',
        `Model này nhận tối đa ${refLimit} ảnh tham chiếu (gồm ảnh cố định ${draft.fixedReferences.length}, ảnh khách tối đa ${slotsMax}).`,
      );
    } else if (totalMax < model.minRefImages) {
      push(
        issues,
        'inputSchema.imageSlots',
        `Model này cần ít nhất ${model.minRefImages} ảnh: thêm ô ảnh hoặc ảnh cố định.`,
      );
    }
  }

  if (draft.voice) {
    const voice = draft.voice;
    if (isVoicePlaceholder(voice) || !voice.voiceId.trim()) {
      push(issues, 'voice.voiceId', 'Chưa chọn giọng — chọn một giọng (hoặc nhập mã giọng) trước khi lưu.');
    } else if (!VOICE_ID_REGEX.test(voice.voiceId)) {
      push(issues, 'voice.voiceId', 'Mã giọng chỉ gồm chữ, số, gạch ngang, gạch dưới (tối đa 64 ký tự).');
    }
    if (voice.modelId !== undefined && (voice.modelId.length < 1 || voice.modelId.length > 100)) {
      push(issues, 'voice.modelId', 'Tên model giọng từ 1 đến 100 ký tự.');
    }
    const ranges: ReadonlyArray<[keyof VoiceConfig, string, string]> = [
      ['stability', 'Độ ổn định', 'từ 0 đến 1'],
      ['similarityBoost', 'Độ tương đồng', 'từ 0 đến 1'],
      ['style', 'Phong cách', 'từ 0 đến 1'],
      ['speed', 'Tốc độ', 'từ 0.7 đến 1.2'],
      ['tempo', 'Tốc độ giọng', 'từ 1.0 đến 1.5'],
    ];
    for (const [key, label, range] of ranges) {
      const value = voice[key];
      if (value === undefined) continue;
      // The core schema owns the bounds; only the message is ours.
      if (!VoiceConfigSchema.safeParse({ provider: voice.provider, voiceId: 'x', [key]: value }).success) {
        push(issues, `voice.${key}`, `${label} phải ${range}.`);
      }
    }
  }

  if (draft.shotConfig && !ShotConfigSchema.safeParse(draft.shotConfig).success) {
    push(
      issues,
      'shotConfig',
      'Điền đủ 4 ô (hoặc để trống cả 4): số cảnh 4–15, cảnh claim 1–5, “ít nhất” không lớn hơn “nhiều nhất”, cảnh claim không quá số cảnh.',
    );
  }

  if (!draft.instructionsFile.trim()) {
    push(issues, 'instructionsFile', 'Cần tên file hướng dẫn.');
  }

  return issues;
}

/** T-944: the image budget of the selected model and how much of it the draft uses. */
export function refImageLimitHint(
  model: Pick<AdminVideoModelDto, 'maxRefImages' | 'inputs'>,
  draft: Pick<Template, 'inputSchema' | 'fixedReferences'>,
): string {
  const used = draft.inputSchema.imageSlots.reduce((sum, slot) => sum + slot.max, draft.fixedReferences.length);
  return `Model đang chọn nhận tối đa ${effectiveMaxRefImages(model)} ảnh (ảnh khách + ảnh cố định). Đang dùng ${used}.`;
}

/** path → message map for rendering under fields. */
export function issueMap(issues: readonly TemplateIssue[]): TemplateIssueMap {
  const map: TemplateIssueMap = {};
  for (const issue of issues) {
    if (!issue.path) continue;
    map[issue.path] ??= issue.message;
  }
  return map;
}

/** Issues the form cannot place under a field (empty path / unknown path). */
export function generalIssues(issues: readonly TemplateIssue[]): string[] {
  return issues.filter((issue) => !issue.path).map((issue) => issue.message);
}

const TRANSLATIONS: ReadonlyArray<[RegExp, string]> = [
  [/must match pattern/i, 'Sai định dạng.'],
  [/Too small: expected array/i, 'Cần thêm mục.'],
  [/Too big: expected array/i, 'Quá nhiều mục.'],
  [/Too small: expected string/i, 'Không được để trống.'],
  [/Too big: expected string/i, 'Quá dài.'],
  [/min must be <= max/i, 'Số ảnh tối thiểu phải nhỏ hơn hoặc bằng tối đa.'],
  [/duplicate key/i, 'Trùng mã với mục khác.'],
  [/exceeds REF_IMAGES_HARD_CEILING/i, `Tổng số ảnh vượt giới hạn ${REF_IMAGES_HARD_CEILING}.`],
  [/select needs|select option|duplicate select/i, 'Ô chọn chưa hợp lệ: cần 2–12 lựa chọn, giá trị không trùng.'],
  [/reference images exceed/i, 'Tổng số ảnh (cố định + khách) vượt giới hạn của model.'],
  [/reference images below/i, 'Model cần thêm ảnh: thêm ô ảnh hoặc ảnh cố định.'],
  [/is not available/i, 'Model video không khả dụng.'],
  [/not allowed for/i, 'Thông số không hợp lệ cho model đã chọn.'],
  [/does not exist/i, 'Không tìm thấy mục này trong work_space.'],
];

/** Model-level problems come without a field path: pin them under the image section so they show. */
function pathForServerMessage(path: string, message: string): string {
  if (path) return path;
  if (/^reference images/i.test(message)) return 'inputSchema.imageSlots';
  if (/^fixedReferences "/i.test(message)) return 'fixedReferences';
  return path;
}

function translateServerMessage(message: string, path: string): string {
  if (path.endsWith('.slug') || path === 'slug') return 'Mã mẫu không hợp lệ.';
  for (const [pattern, text] of TRANSLATIONS) if (pattern.test(message)) return text;
  return 'Giá trị chưa hợp lệ.';
}

/**
 * `422 TEMPLATE_INVALID` body errors (`"<path>: <zod message>"`) → per-field Vietnamese messages.
 * Technical paths/messages are kept out of the admin UI.
 */
export function issuesFromServerErrors(errors: readonly string[]): TemplateIssue[] {
  return errors.map((raw) => {
    const split = raw.indexOf(': ');
    const rawPath = split === -1 ? '' : raw.slice(0, split);
    const message = split === -1 ? raw : raw.slice(split + 2);
    const path = pathForServerMessage(rawPath, split === -1 ? raw : message);
    return { path, message: translateServerMessage(message, path) };
  });
}

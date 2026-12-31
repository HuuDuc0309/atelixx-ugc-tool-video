import { describe, expect, it } from 'vitest';
import {
  AddCreditReqSchema,
  AdjustCreditReqSchema,
  CreateMediaJobReqSchema,
  CreateProjectReqSchema,
  DeleteTemplateReqSchema,
  DeleteTemplateResSchema,
  DebugEventDtoSchema,
  FinishRunReqSchema,
  HandoffRunReqSchema,
  GetMediaJobResSchema,
  InternalEventReqSchema,
  ListProjectsQuerySchema,
  SubmitProjectReqSchema,
  WorkspacePathQuerySchema,
  isSafeWorkspacePath,
  parseSubmitImageFieldName,
  submitImageFieldName,
  validateSubmission,
} from './dto.js';
import { TemplateSchema } from './template.js';

const UUID_A = '3b241101-e2bb-4255-8caf-4136c566a962';
const UUID_B = '9f1c2b7e-3a4d-4c5e-8f60-71829a0b1c2d';

const inputSchema = TemplateSchema.parse({
  slug: 'counter-promo',
  name: 'x',
  inputSchema: {
    textFields: [
      { key: 'storeName', label: 'Tên cửa hàng', required: true, maxLength: 10 },
      { key: 'deal', label: 'Ưu đãi' },
    ],
    imageSlots: [
      { key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 2 },
      { key: 'store', label: 'Ảnh cửa hàng', min: 0, max: 1 },
    ],
  },
  video: { provider: 'gemini', model: 'm', params: { durationSec: 8 } },
}).inputSchema;

describe('public request schemas', () => {
  it('CreateProjectReq', () => {
    expect(CreateProjectReqSchema.safeParse({ templateSlug: 'counter-promo' }).success).toBe(true);
    expect(CreateProjectReqSchema.safeParse({}).success).toBe(false);
  });

  it('ListProjectsQuery coerces limit and defaults to 20', () => {
    expect(ListProjectsQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(
      ListProjectsQuerySchema.parse({ limit: '5', cursor: '2026-12-17T00:00:00.000Z' }).limit,
    ).toBe(5);
    expect(ListProjectsQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
  });

  it('SubmitProjectReq parses inputValues JSON string from multipart', () => {
    const r = SubmitProjectReqSchema.parse({
      inputValues: '{"storeName":"Sữa Mẹ"}',
      note: 'thêm nhạc vui',
    });
    expect(r).toEqual({ inputValues: { storeName: 'Sữa Mẹ' }, note: 'thêm nhạc vui' });
    expect(SubmitProjectReqSchema.parse({})).toEqual({ inputValues: {}, note: '' });
  });

  it('SubmitProjectReq rejects invalid inputValues and long note', () => {
    expect(SubmitProjectReqSchema.safeParse({ inputValues: 'not json' }).success).toBe(false);
    expect(SubmitProjectReqSchema.safeParse({ inputValues: '{"a":1}' }).success).toBe(false);
    expect(SubmitProjectReqSchema.safeParse({ note: 'x'.repeat(1001) }).success).toBe(false);
  });

  it('image field name helpers round-trip', () => {
    expect(submitImageFieldName('product')).toBe('images[product]');
    expect(parseSubmitImageFieldName('images[product]')).toBe('product');
    expect(parseSubmitImageFieldName('images[../x]')).toBeNull();
    expect(parseSubmitImageFieldName('note')).toBeNull();
  });
});

describe('validateSubmission', () => {
  const okImage = { slot: 'product', mime: 'image/jpeg', size: 1000 };

  it('accepts a valid submission', () => {
    expect(
      validateSubmission(inputSchema, { inputValues: { storeName: 'Shop' }, images: [okImage] }),
    ).toEqual([]);
  });

  it('reports required, maxLength, unknown field', () => {
    const issues = validateSubmission(inputSchema, {
      inputValues: { storeName: '  ', other: 'x' },
      images: [okImage],
    });
    expect(issues.map((i) => i.field)).toEqual(['inputValues.storeName', 'inputValues.other']);
    const tooLong = validateSubmission(inputSchema, {
      inputValues: { storeName: 'x'.repeat(11) },
      images: [okImage],
    });
    expect(tooLong[0]?.field).toBe('inputValues.storeName');
  });

  it('reports slot count, mime, size and unknown slot', () => {
    const issues = validateSubmission(inputSchema, {
      inputValues: { storeName: 'Shop' },
      images: [
        { slot: 'store', mime: 'image/gif', size: 1 },
        { slot: 'store', mime: 'image/png', size: 11 * 1024 * 1024 },
        { slot: 'ghost', mime: 'image/png', size: 1 },
      ],
    });
    const fields = issues.map((i) => i.field);
    expect(fields).toContain('images.product'); // min 1, got 0
    expect(fields.filter((f) => f === 'images.store').length).toBe(3); // >max, bad mime, too big
    expect(fields).toContain('images.ghost');
    expect(issues.every((i) => i.message.length > 0)).toBe(true);
  });
});

describe('admin request schemas', () => {
  it('isSafeWorkspacePath blocks traversal/absolute/bad extensions', () => {
    expect(isSafeWorkspacePath('templates/counter-promo/template.json')).toBe(true);
    expect(isSafeWorkspacePath('.claude/skills/x/SKILL.md')).toBe(true);
    expect(isSafeWorkspacePath('rules/a.md')).toBe(true);
    expect(isSafeWorkspacePath('../secrets.json')).toBe(false);
    expect(isSafeWorkspacePath('templates/../../x.md')).toBe(false);
    expect(isSafeWorkspacePath('/etc/passwd.json')).toBe(false);
    expect(isSafeWorkspacePath('C:/x.json')).toBe(false);
    expect(isSafeWorkspacePath('templates\\x.json')).toBe(false);
    expect(isSafeWorkspacePath('run.sh')).toBe(false);
    expect(isSafeWorkspacePath('templates/counter-promo/preview.mp4')).toBe(true);
    expect(isSafeWorkspacePath('templates/counter-promo/preview.webm')).toBe(true);
    expect(isSafeWorkspacePath('templates/counter-promo/preview.mov')).toBe(false);
    expect(WorkspacePathQuerySchema.safeParse({ path: 'config/agent.json' }).success).toBe(true);
  });

  it('AddCreditReq only accepts a selected user and positive integer amount', () => {
    expect(AddCreditReqSchema.safeParse({ userId: 'u1', amount: 100, note: '' }).success).toBe(true);
    expect(AddCreditReqSchema.safeParse({ userId: 'u1', amount: 1.5, note: '' }).success).toBe(false);
    expect(AddCreditReqSchema.safeParse({ userId: 'u1', amount: 0, note: '' }).success).toBe(false);
    expect(AddCreditReqSchema.safeParse({ userId: 'u1', amount: -1, note: '' }).success).toBe(false);
    expect(AddCreditReqSchema.safeParse({ userId: 'u1', amount: 100 }).success).toBe(true);
  });

  it('AdjustCreditReq', () => {
    expect(
      AdjustCreditReqSchema.safeParse({ accountId: 'default', amount: -500, note: 'test' }).success,
    ).toBe(true);
    expect(
      AdjustCreditReqSchema.safeParse({ accountId: 'user:u1', amount: 1, note: '' }).success,
    ).toBe(true);
    expect(
      AdjustCreditReqSchema.safeParse({ accountId: '', amount: 1, note: '' }).success,
    ).toBe(false);
    expect(
      AdjustCreditReqSchema.safeParse({ accountId: 'default', amount: 0, note: '' }).success,
    ).toBe(false);
  });
});

describe('DeleteTemplate schemas (T-916)', () => {
  it('requires a non-empty confirmSlug', () => {
    expect(DeleteTemplateReqSchema.safeParse({ confirmSlug: 'tmp-x' }).success).toBe(true);
    expect(DeleteTemplateReqSchema.safeParse({ confirmSlug: '' }).success).toBe(false);
    expect(DeleteTemplateReqSchema.safeParse({}).success).toBe(false);
  });

  it('response carries counts and sharedRefs', () => {
    const ok = DeleteTemplateResSchema.safeParse({
      slug: 'tmp-x',
      removedFiles: 3,
      removedBackups: 2,
      sharedRefs: { skills: ['video-prompt-writing'], rules: [] },
    });
    expect(ok.success).toBe(true);
    expect(DeleteTemplateResSchema.safeParse({ slug: 'x', removedFiles: -1, removedBackups: 0, sharedRefs: { skills: [], rules: [] } }).success).toBe(false);
  });
});

describe('internal request schemas', () => {
  const validJob = {
    runId: UUID_A,
    projectId: UUID_B,
    kind: 'video',
    params: { prompt: 'A cheerful shop owner...', referenceImageIds: ['img-1'] },
  };

  it('CreateMediaJobReq accepts a valid body (duration/aspect optional)', () => {
    expect(CreateMediaJobReqSchema.safeParse(validJob).success).toBe(true);
    expect(
      CreateMediaJobReqSchema.safeParse({
        ...validJob,
        params: { ...validJob.params, durationSec: 8, aspectRatio: '16:9' },
      }).success,
    ).toBe(true);
  });

  it('CreateMediaJobReq rejects invalid bodies', () => {
    const bad = (params: object) =>
      CreateMediaJobReqSchema.safeParse({ ...validJob, params: { ...validJob.params, ...params } });
    expect(bad({ prompt: '' }).success).toBe(false);
    expect(bad({ prompt: 'x'.repeat(10_000) }).success).toBe(true);
    expect(bad({ prompt: 'x'.repeat(25_001) }).success).toBe(false);
    expect(bad({ referenceImageIds: [] }).success).toBe(false);
    expect(bad({ referenceImageIds: ['1', '2', '3', '4', '5', '6', '7'] }).success).toBe(true);
    // T-944: the schema only applies the hard ceiling; the model limit is checked by api.
    const ids = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1));
    expect(bad({ referenceImageIds: ids(14) }).success).toBe(true);
    expect(bad({ referenceImageIds: ids(51) }).success).toBe(false);
    expect(bad({ aspectRatio: '1:1' }).success).toBe(false);
    expect(bad({ durationSec: 2.5 }).success).toBe(false);
    expect(CreateMediaJobReqSchema.safeParse({ ...validJob, kind: 'image' }).success).toBe(false);
    expect(CreateMediaJobReqSchema.safeParse({ ...validJob, runId: 'not-a-uuid' }).success).toBe(
      false,
    );
  });

  it('FinishRunReq', () => {
    expect(
      FinishRunReqSchema.safeParse({ status: 'completed', assistantMessage: 'Video đã sẵn sàng.' })
        .success,
    ).toBe(true);
    expect(
      FinishRunReqSchema.safeParse({
        status: 'failed',
        error: { code: 'PROVIDER_ERROR', message: 'Lỗi' },
      }).success,
    ).toBe(true);
    expect(FinishRunReqSchema.safeParse({ status: 'running' }).success).toBe(false);
  });

  it('HandoffRunReq: optional generationId must be a uuid (T-920)', () => {
    expect(HandoffRunReqSchema.safeParse({}).success).toBe(true);
    expect(HandoffRunReqSchema.safeParse({ generationId: UUID_A }).success).toBe(true);
    expect(HandoffRunReqSchema.safeParse({ generationId: 'nope' }).success).toBe(false);
  });

  it('HandoffRunReq.scriptMeta (T-934): ids only; a bad value is dropped instead of failing the hand-off', () => {
    const meta = { template: 'A', chain: ['open_rush'], claims: ['d3_k2'], lineIds: ['1a2b3c4d'], seed: 7 };
    expect(HandoffRunReqSchema.parse({ generationId: UUID_A, scriptMeta: meta }).scriptMeta).toEqual(meta);
    // defaults fill a sparse object
    expect(HandoffRunReqSchema.parse({ scriptMeta: { chain: ['x'] } }).scriptMeta).toEqual({
      template: '', chain: ['x'], claims: [], lineIds: [], seed: null,
    });
    for (const bad of [{ chain: ['Chị ơi lấy giúp em một lốc nhé'] }, { chain: 'x' }, 'garbage', 42, { seed: 1.5 }, { chain: Array(41).fill('a') }]) {
      const parsed = HandoffRunReqSchema.safeParse({ generationId: UUID_A, scriptMeta: bad });
      expect(parsed.success).toBe(true);
      expect(parsed.success && parsed.data.scriptMeta).toBeUndefined();
    }
  });

  it('InternalEventReq only allows status / assistant.message', () => {
    expect(
      InternalEventReqSchema.safeParse({
        projectId: UUID_B,
        runId: UUID_A,
        type: 'status',
        payload: { step: 'prompt', state: 'running', message: 'x' },
      }).success,
    ).toBe(true);
    expect(
      InternalEventReqSchema.safeParse({
        projectId: UUID_B,
        runId: UUID_A,
        type: 'assistant.message',
        payload: { text: 'hi' },
      }).success,
    ).toBe(true);
    expect(
      InternalEventReqSchema.safeParse({
        projectId: UUID_B,
        runId: UUID_A,
        type: 'run.completed',
        payload: { runId: UUID_A },
      }).success,
    ).toBe(false);
    expect(
      InternalEventReqSchema.safeParse({
        projectId: UUID_B,
        runId: UUID_A,
        type: 'status',
        payload: { step: 'x' },
      }).success,
    ).toBe(false);
  });

  it('GetMediaJobRes', () => {
    expect(
      GetMediaJobResSchema.safeParse({
        jobId: UUID_A,
        status: 'succeeded',
        result: { videoUrl: '/api/projects/x/video', durationSec: 8 },
        error: null,
      }).success,
    ).toBe(true);
    expect(
      GetMediaJobResSchema.safeParse({
        jobId: UUID_A,
        status: 'failed',
        result: null,
        error: { code: 'RATE_LIMITED', message: 'x', retryAfterSec: 30 },
      }).success,
    ).toBe(true);
  });
});

describe('DebugEventDtoSchema (T-913)', () => {
  const row = {
    id: UUID_A,
    projectId: UUID_B,
    runId: UUID_B,
    seq: 1,
    kind: 'tool_result',
    name: 'Read',
    input: null,
    output: 'x'.repeat(60_000),
    createdAt: '2026-12-21T00:00:00.000Z',
  };

  it('accepts a 60 KB field and defaults toolUseId/isError for rows written before T-913', () => {
    const parsed = DebugEventDtoSchema.parse(row);
    expect(parsed.toolUseId).toBeNull();
    expect(parsed.isError).toBe(false);
    expect(parsed.output).toHaveLength(60_000);
  });

  it('accepts the new kinds and rejects a field above the cap', () => {
    for (const kind of ['thinking', 'session', 'usage'] as const) {
      expect(DebugEventDtoSchema.safeParse({ ...row, kind, output: 'x' }).success).toBe(true);
    }
    expect(DebugEventDtoSchema.safeParse({ ...row, output: 'x'.repeat(65_537) }).success).toBe(false);
  });
});

describe('validateSubmission: select + image budget (T-917)', () => {
  const schema = TemplateSchema.parse({
    slug: 'sel',
    name: 'x',
    inputSchema: {
      textFields: [
        {
          key: 'style',
          label: 'Phong cách',
          type: 'select',
          required: true,
          options: [
            { value: 'warm', label: 'Ấm áp' },
            { value: 'fun', label: 'Vui nhộn' },
          ],
        },
        {
          key: 'tone',
          label: 'Giọng',
          type: 'select',
          options: [
            { value: 'a', label: 'A' },
            { value: 'b', label: 'B' },
          ],
        },
      ],
      imageSlots: [{ key: 'product', label: 'Ảnh sản phẩm', min: 0, max: 4 }],
    },
    video: { provider: 'gemini', model: 'm', params: { durationSec: 8 } },
  }).inputSchema;
  const img = (slot = 'product') => ({ slot, mime: 'image/jpeg', size: 10 });

  it('accepts a listed value and an empty optional select', () => {
    expect(validateSubmission(schema, { inputValues: { style: 'warm' }, images: [] })).toEqual([]);
    expect(validateSubmission(schema, { inputValues: { style: 'fun', tone: '' }, images: [] })).toEqual([]);
  });

  it('asks to choose when a required select is empty', () => {
    const issues = validateSubmission(schema, { inputValues: {}, images: [] });
    expect(issues).toEqual([{ field: 'inputValues.style', message: 'Vui lòng chọn "Phong cách".' }]);
  });

  it('rejects a value that is not an option', () => {
    const issues = validateSubmission(schema, { inputValues: { style: 'warm', tone: 'zzz' }, images: [] });
    expect(issues.map((i) => i.field)).toEqual(['inputValues.tone']);
    expect(issues[0]!.message).toContain('không hợp lệ');
  });

  it('customer images + fixed images must fit the model budget', () => {
    const images = [img(), img(), img()];
    const base = { inputValues: { style: 'warm' }, images };
    expect(validateSubmission(schema, base)).toEqual([]);
    expect(validateSubmission(schema, base, { fixedCount: 2, maxImages: 6 })).toEqual([]);
    const over = validateSubmission(schema, base, { fixedCount: 4, maxImages: 6 });
    expect(over).toEqual([{ field: 'images', message: 'Tối đa 2 ảnh.' }]);
    const none = validateSubmission(schema, base, { fixedCount: 6, maxImages: 6 });
    expect(none[0]?.message).toBe('Mẫu này không nhận thêm ảnh.');
  });
});

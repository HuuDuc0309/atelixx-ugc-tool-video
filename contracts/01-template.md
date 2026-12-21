# 01 — Template & work_space

## Cấu trúc `work_space/`

```
source/apps/agent-service/work_space/
├─ config/agent.json                 # cấu hình agent dùng chung
├─ templates/<slug>/
│  ├─ template.json                  # bắt buộc
│  ├─ instructions.md                # bắt buộc — hướng dẫn agent viết master prompt
│  ├─ cover.jpg|png|webp             # tuỳ chọn — poster trên card (v4: giữ nguyên)
│  └─ preview.mp4|webm               # tuỳ chọn (v4) — video mẫu phát khi hover/mở modal
├─ .claude/skills/<name>/SKILL.md    # skill agent nạp (settingSources: ['project'])
├─ rules/*.md                        # rule chung (nhãn, điều cấm…)
└─ .versions/<ISO-ts>/<path>         # backup tự tạo khi Admin lưu (không commit); xoá template (T-916) dọn luôn phần `templates/<slug>/**` của nó
```

- `slug`: `^[a-z0-9][a-z0-9-]{1,48}$`, trùng tên thư mục.
- Quyền: **api** đọc/ghi (Admin), **agent-service** chỉ đọc (mount `:ro`).
- Mọi path Admin gửi lên phải nằm trong `work_space/` (chặn `..`, path tuyệt đối, symlink) và chỉ cho đuôi `.json`, `.md`, `.jpg`, `.png`, `.webp`, `.mp4`, `.webm` (v4: 2 đuôi video cho `preview`).

## `template.json` (zod: `TemplateSchema`)

```ts
const TextFieldSchema = z.object({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/),
  label: z.string().min(1).max(80),          // tiếng Việt, hiện cho khách
  placeholder: z.string().max(120).optional(),
  required: z.boolean().default(false),
  maxLength: z.number().int().min(1).max(1000).default(200),
  multiline: z.boolean().default(false),
});

const ImageSlotSchema = z.object({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/),
  label: z.string().min(1).max(80),
  hint: z.string().max(200).optional(),       // vd "Chụp rõ mặt trước hộp sữa"
  min: z.number().int().min(0).max(6),
  max: z.number().int().min(1).max(6),
});                                            // refine: min <= max

const TemplateSchema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,48}$/),
  name: z.string().min(1).max(80),
  description: z.string().max(300).default(''),
  cover: z.string().optional(),               // tên file trong thư mục template
  preview: z.string().optional(),             // v4: tên file video (.mp4/.webm) trong thư mục template; thiếu = card chỉ hiện cover
  enabled: z.boolean().default(true),         // false → ẩn khỏi màn khách
  order: z.number().int().default(0),         // sắp xếp hiển thị
  inputSchema: z.object({
    textFields: z.array(TextFieldSchema).max(10).default([]),
    imageSlots: z.array(ImageSlotSchema).min(1).max(6),
  }),
  video: z.object({
    provider: z.enum(VideoProviderId),
    model: z.string().min(1),
    params: z.object({
      durationSec: z.number().int().min(1).max(30),
      aspectRatio: z.enum(AspectRatio).default('9:16'),
    }),
    // v3: tuỳ chọn. Thiếu = mặc định của provider. Admin chọn; agent KHÔNG chọn (không có trong tool generate_video).
    resolution: z.string().min(1).optional(),   // vd '720p'; thuộc VideoModelInfo.output.resolutions
  }),
  agent: z.object({
    model: z.string().nullable().default(null), // tên model/combo trên 9router; null → config/agent.json
  }).default({ model: null }),
  instructionsFile: z.string().default('instructions.md'),
  skills: z.array(z.string()).default([]),     // tên thư mục trong .claude/skills
  rules: z.array(z.string()).default([]),      // tên file trong rules/
});
```

**Refine khi lưu (api trả `422 TEMPLATE_INVALID`):**
- `key` không trùng trong cùng template; tổng `imageSlots[].max` ≤ `MAX_REF_IMAGES`.
- `video.provider/model` có trong catalog, `available=true`; `durationSec`, `aspectRatio` nằm trong giới hạn app của model (`10-video-provider.md`); `resolution` (nếu có) phải thuộc `output.resolutions` khi model khai báo danh sách đó (model `resolutions: null` thì không kiểm tra). Resolution quyết định giá credit (`VIDEO_PRICING.byResolution`). Model catalog-only vẫn hiện Admin nhưng không lưu được vào template chạy thật.
- `instructionsFile` tồn tại; mọi `skills`/`rules` tồn tại.

## Phần khách thấy vs phần nội bộ

| Phần | Field | Trả ra màn khách? |
|---|---|---|
| Hiển thị | `slug`, `name`, `description`, `cover`, `preview`, `inputSchema` | ✅ (`PublicTemplateDto`) |
| Nội bộ | `video`, `agent`, `instructionsFile`, `skills`, `rules`, `enabled`, `order` | ❌ chỉ Admin + agent |

```ts
type PublicTemplateDto = {
  slug: string; name: string; description: string;
  coverUrl: string | null;                    // /api/templates/:slug/cover
  previewUrl: string | null;                  // v4: /api/templates/:slug/preview (HTTP Range) — null nếu không có preview
  previewDurationSec: number | null;          // v4: = video.params.durationSec, chỉ có khi có preview (badge "0:08" trên card)
  inputSchema: Template['inputSchema'];
};
```

## `config/agent.json` (zod: `AgentConfigSchema`)

```ts
const AgentConfigSchema = z.object({
  defaultModel: z.string().min(1),            // tên model/combo trên 9router
  maxTurns: z.number().int().min(1).max(50).default(20),
  extraSystemPrompt: z.string().max(4000).default(''),  // Thiện bổ sung luật chung
});
```

## Thứ tự chọn agent model

`template.agent.model` → `config/agent.json.defaultModel` → env `AGENT_MODEL`.

## Template version

- `templateVersion` = ISO timestamp lần lưu gần nhất của bất kỳ file nào trong thư mục template (lấy `mtime` lớn nhất), dạng string.
- Ghi vào `projects.templateVersion` lúc submit và `generations.templateVersion`.

## Ví dụ tối thiểu

Xem `source/apps/agent-service/work_space/templates/counter-promo/` (tạo ở **T-010**).

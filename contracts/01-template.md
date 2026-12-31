# 01 — Template & work_space

## Cấu trúc `work_space/`

```
source/apps/agent-service/work_space/
├─ config/agent.json                 # cấu hình agent dùng chung
├─ templates/<slug>/
│  ├─ template.json                  # bắt buộc
│  ├─ instructions.md                # bắt buộc — hướng dẫn agent viết master prompt
│  ├─ cover.jpg|png|webp             # tuỳ chọn — poster trên card (v4: giữ nguyên)
│  ├─ ref-<key>.jpg|png|webp         # tuỳ chọn (v7) — ảnh cố định, khai báo trong `fixedReferences`
│  ├─ example-<slotKey>.jpg|png|webp  # tuỳ chọn (v14) — ảnh ví dụ của 1 ô ảnh, khai báo ở `imageSlots[].example`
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
  type: z.enum(['text', 'select']).default('text'),   // v7: 'select' = khách chọn 1 trong `options`
  options: z.array(z.object({
    value: z.string().min(1).max(1000),      // gửi cho agent / lưu trong inputValues
    label: z.string().min(1).max(80),        // tiếng Việt, hiện cho khách
  })).max(12).optional(),                    // v7: bắt buộc cho select (2–12), value ≤ maxLength, không trùng
  placeholder: z.string().max(120).optional(),   // select: chữ của lựa chọn rỗng ("Chọn…")
  required: z.boolean().default(false),
  maxLength: z.number().int().min(1).max(1000).default(200),
  multiline: z.boolean().default(false),
});

const ImageSlotSchema = z.object({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/),
  label: z.string().min(1).max(80),
  hint: z.string().max(200).optional(),       // vd "Chụp rõ mặt trước hộp sữa"
  min: z.number().int().min(0).max(10),       // v16: trần an toàn REF_IMAGES_HARD_CEILING (50); giới hạn thật theo model
  max: z.number().int().min(1).max(10),
  // v14 (T-936): ảnh ví dụ khách xem cạnh ô tải ảnh ("cần tải ảnh trông thế nào"). Chỉ để hiển thị.
  example: z.string().regex(/^example-[A-Za-z0-9_-]{1,80}\.(jpg|png|webp)$/i).optional(),
});                                            // refine: min <= max

// v7 — ảnh cố định: gửi kèm cho model ở MỌI lần chạy, khách không thấy.
const FixedReferenceSchema = z.object({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/),     // id cho agent = `fixed:<key>`
  file: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,98}\.(jpg|png|webp)$/i), // tên file trong thư mục template (không có "/")
  label: z.string().min(1).max(80),          // tiếng Việt, chỉ Admin thấy
  role: z.string().min(1).max(300),          // tiếng Anh, cho agent: vd "size reference: the 4-pack held in a real adult hand"
});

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
    imageSlots: z.array(ImageSlotSchema).max(10),   // v7: được rỗng (template chỉ có ảnh cố định)
  }),
  fixedReferences: z.array(FixedReferenceSchema).max(10).default([]),   // v7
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
  // v10 (T-922): template giọng đọc (VO). Có `voice` ⇒ agent phải gọi `generate_voice`; không có ⇒ luồng cũ. Admin chọn giọng; agent không chọn; khách không thấy.
  voice: z.object({
    provider: z.literal('elevenlabs'),
    voiceId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),   // placeholder hợp lệ: 'CHON_GIONG_O_ADMIN' (api từ chối đọc với placeholder: TEMPLATE_INVALID)
    modelId: z.string().min(1).max(100).optional(),       // thiếu = api tự chọn theo giọng (14); cuối cùng ELEVENLABS_DEFAULT_MODEL → 'eleven_v4'
    stability: z.number().min(0).max(1).optional(),
    similarityBoost: z.number().min(0).max(1).optional(),
    style: z.number().min(0).max(1).optional(),
    speed: z.number().min(0.7).max(1.2).optional(),       // thông số ElevenLabs; model v4 gần như bỏ qua
    // v15 (T-939): tốc độ phát giọng trong video (giữ cao độ; video-service áp `atempo`). Thiếu = 1.3 (VOICE_TEMPO_DEFAULT); 1.0 = tự nhiên.
    tempo: z.number().min(1).max(1.5).optional(),
  }).optional(),
  // v18 (T-951): số shot / số shot claim của kịch bản (script skill đọc qua `shot_config.json`). Thiếu = mặc định của skill. Khách không thấy.
  shotConfig: z.object({
    minShots: z.number().int().min(4).max(15),
    maxShots: z.number().int().min(4).max(15),             // ≥ minShots
    minClaimShots: z.number().int().min(1).max(5),
    maxClaimShots: z.number().int().min(1).max(5),         // ≥ minClaimShots, ≤ maxShots
  }).optional(),
});
```

**Refine khi lưu (api trả `422 TEMPLATE_INVALID`):**
- `key` không trùng trong cùng template (gộp `textFields` + `imageSlots` + `fixedReferences`); tổng `imageSlots[].max` + `fixedReferences.length` ≤ `REF_IMAGES_HARD_CEILING` (50, v16); giới hạn thật theo model (refine theo model bên dưới).
- **v7 ô chọn:** `type: 'select'` cần `options` 2–12, `value` không trống/không trùng/≤ `maxLength`. Khi submit giá trị phải thuộc `options` (rỗng chỉ được khi không `required`).
- **v14 ảnh ví dụ:** `imageSlots[].example` là tên trơn bắt đầu `example-` (không có "/"), không được trùng với `fixedReferences[].file`. **Không** kiểm tra file tồn tại (giống `cover`): thiếu file thì khách chỉ không thấy ảnh ví dụ. Ảnh ví dụ **không bao giờ** là đầu vào của agent/model video: api bỏ field `example` khỏi context của agent; tiền tố `example-` (mã ô không có dấu `-`) nên không trùng ảnh mẫu chạy thử `<slotKey>.<ext>`.
- **v7 ảnh:** mỗi `fixedReferences[].file` tồn tại trong thư mục template. Tổng ảnh tối đa (`imageSlots[].max` + ảnh cố định) ≤ `effectiveMaxRefImages(model)` = `min(maxRefImages, inputs.images.maxCount, REF_IMAGES_HARD_CEILING)` (v16: theo model, không còn trần 10) và ≥ `model.minRefImages` (template chỉ có ảnh cố định vẫn hợp lệ nếu đủ). Khi submit: ảnh khách + ảnh cố định ≤ cùng giới hạn.
- `video.provider/model` có trong catalog, `available=true`; `durationSec`, `aspectRatio` nằm trong giới hạn app của model (`10-video-provider.md`); `resolution` (nếu có) phải thuộc `output.resolutions` khi model khai báo danh sách đó (model `resolutions: null` thì không kiểm tra). Resolution quyết định giá credit (`VIDEO_PRICING.byResolution`). Model catalog-only vẫn hiện Admin nhưng không lưu được vào template chạy thật.
- `instructionsFile` tồn tại; mọi `skills`/`rules` tồn tại.

## Phần khách thấy vs phần nội bộ

| Phần | Field | Trả ra màn khách? |
|---|---|---|
| Hiển thị | `slug`, `name`, `description`, `cover`, `preview`, `inputSchema` (gồm `type`/`options` của ô chọn; v14: `imageSlots[].example` được đổi thành `exampleUrl`) | ✅ (`PublicTemplateDto`) |
| Nội bộ | `fixedReferences` (v7), `video`, `agent`, `instructionsFile`, `skills`, `rules`, `enabled`, `order` | ❌ chỉ Admin + agent |

```ts
type PublicTemplateDto = {
  slug: string; name: string; description: string;
  coverUrl: string | null;                    // /api/templates/:slug/cover
  previewUrl: string | null;                  // v4: /api/templates/:slug/preview (HTTP Range) — null nếu không có preview
  previewDurationSec: number | null;          // v4: = video.params.durationSec, chỉ có khi có preview (badge "0:08" trên card)
  inputSchema: {
    textFields: Template['inputSchema']['textFields'];
    // v14: mỗi ô ảnh KHÔNG có `example` (tên file), thay bằng URL do api tạo.
    imageSlots: (Omit<ImageSlot, 'example'> & {
      exampleUrl?: string | null;             // /api/templates/:slug/slots/:slotKey/example?v=<mtime-size> — null nếu không có ảnh/file
    })[];
  };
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

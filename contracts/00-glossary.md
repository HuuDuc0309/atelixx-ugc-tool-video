# 00 — Glossary, enums, hằng số, mã lỗi

## Thuật ngữ

| Thuật ngữ | Nghĩa |
|---|---|
| **Template** | Mẫu video khách chọn. Gồm phần hiển thị + `inputSchema` + cấu hình agent/model video. Bắt buộc. |
| **Project** | 1 lần khách làm 1 video từ 1 template. Khoá sau khi có kết quả. |
| **Run** | 1 lượt chạy agent cho project (M1: mỗi project đúng 1 run, trigger `create`). |
| **Master prompt** | Prompt cuối cùng agent viết để gửi cho model video. |
| **Reference image** | Ảnh tham chiếu khách upload theo slot của template. |
| **Generation** | 1 lần gọi model video (master prompt + ảnh tham chiếu → video). M1: mỗi run tối đa 1 generation. |
| **Agent model** | Model LLM (tên model/combo trên 9router) dùng để viết master prompt. |
| **Video model** | Model sinh video (`provider` + `model`). |
| **work_space** | Thư mục cấu hình agent (`source/apps/agent-service/work_space`), Admin sửa, agent chỉ đọc. |

## Enums

```ts
export const CONTRACT_VERSION = 3;

export const ProjectStatus    = ['draft', 'running', 'completed', 'failed'] as const;
export const RunTrigger       = ['create'] as const;
export const RunStatus        = ['queued', 'running', 'completed', 'failed'] as const;
export const GenerationStatus = ['queued', 'running', 'succeeded', 'failed'] as const;
export const MessageRole      = ['user', 'assistant', 'system'] as const;
export const LedgerType       = ['reserve', 'deduct', 'refund'] as const;
export const VideoProviderId  = ['gemini', 'higgsfield', 'tein', 'rapidstory'] as const;
export const AspectRatio      = ['9:16', '16:9'] as const;
export const StatusStep       = ['agent', 'prompt', 'video'] as const;
export const StatusState      = ['running', 'done', 'error'] as const;
// v10 (T-922)
export const VoiceProviderId  = ['elevenlabs'] as const;
export const VoiceClipStatus  = ['succeeded', 'failed'] as const;
export const ComposeStatus    = ['pending', 'succeeded', 'failed', 'skipped'] as const;     // generations.compose.status
export const ComposeResultStatus = ['succeeded', 'failed'] as const;                          // video.compose.result.status
export const ComposeFitMode   = ['trim-silence'] as const;
export const GenerationWarningCode = ['VOICE_FAILED', 'COMPOSE_FAILED'] as const;           // admin/debug only
```

## Hằng số (giá trị mặc định, override bằng env khi có)

| Tên | Giá trị | Ghi chú |
|---|---|---|
| `MAX_PROMPT_CHARS` | 25000 | v7: **trần toàn cục** của master prompt; giới hạn thật theo model (`VideoModelInfo.prompt.maxChars`, `null` → `DEFAULT_MODEL_PROMPT_CHARS`). env `MAX_PROMPT_CHARS` (chưa dùng) |
| `DEFAULT_MODEL_PROMPT_CHARS` | 20000 | v7: giới hạn prompt khi model không công bố |
| `REF_IMAGES_HARD_CEILING` | 50 | v16 (thay `MAX_REF_IMAGES` = 10): **trần an toàn** số ảnh tham chiếu/video (ảnh khách + ảnh cố định) cho nơi không biết model (schema, job, multipart); không được thấp hơn giới hạn lớn nhất trong catalog. Giới hạn thật = theo model (`effectiveMaxRefImages`) |
| `FIXED_REFERENCE_ID_PREFIX` | `fixed:` | v7: id ảnh cố định trong `referenceImageIds` = `fixed:<key>` |
| `SELECT_MIN_OPTIONS` / `SELECT_MAX_OPTIONS` | 2 / 12 | v7: số lựa chọn của ô `select` |
| `MAX_IMAGE_BYTES` | 10 MB | mỗi ảnh upload |
| `ALLOWED_IMAGE_MIME` | `image/jpeg`, `image/png`, `image/webp` | |
| `MAX_NOTE_CHARS` | 1000 | ghi chú khách gõ thêm |
| `MEDIA_POLL_INTERVAL_MS` | 2000 | (v8) agent không poll nữa; giữ làm hằng cho công cụ/script chờ job |
| `MEDIA_JOB_TIMEOUT_MS` | 900000 (15') | (v8) như trên; không còn trần của phiên agent |
| `RUN_COMPLETED_MESSAGE` | `Video của bạn đã sẵn sàng.` | v8: tin nhắn assistant mặc định worker `media.video` lưu khi chốt run thành công |
| `MEDIA_VIDEO_QUEUE_PREFIX` | `media.video` | v9: queue per model = `media.video.<provider>.<model>` (`mediaVideoQueueName`); `QUEUE_MEDIA_VIDEO` (`media.video`) chỉ còn để thoát hàng cũ |
| `VIDEO_LIMIT_BUFFER` | 1 | v9: giới hạn dùng thật = `max(1, giới hạn nhà cung cấp − 1)` |
| `MEDIA_RATE_LIMIT_MIN/MAX/DEFAULT_DELAY_MS` | 1000 / 600000 / 30000 | v9: khoảng kẹp `Retry-After` và mặc định khi 429 trước submit không có header |
| `VIDEO_TOTAL_CONCURRENCY_WARN` | 20 | v9: api log cảnh báo khi tổng concurrency các worker video vượt ngưỡng |
| `VOICE_SEGMENTS_MIN/MAX`, `VOICE_SEGMENT_MAX_CHARS`, `VOICE_PAUSE_MAX_SEC` | 1 / 20, 500, 5 | v10: giới hạn đầu vào `generate_voice` |
| `VOICE_MAX_INVALID_PARAMS_ATTEMPTS`, `VOICE_MAX_CLIPS_PER_RUN` | 3, 1 | v10: gọi lại `generate_voice` sau `INVALID_PARAMS`; clip tối đa/run |
| `VOICE_ID_REGEX`, `VOICE_ID_PLACEHOLDER` | `^[A-Za-z0-9_-]{1,64}$`, `CHON_GIONG_O_ADMIN` | v10: `template.voice.voiceId` |
| `ELEVENLABS_DEFAULT_MODEL_ID`, `DEFAULT_ELEVENLABS_USD_PER_1K_CHARS`, `DEFAULT_ELEVENLABS_MAX_RETRIES` | `eleven_multilingual_v2`, 0.22, 3 | v10: mặc định của env `ELEVENLABS_*` |
| `QUEUE_VIDEO_COMPOSE`, `QUEUE_VIDEO_COMPOSE_RESULT` | `video.compose`, `video.compose.result` | v10: api ↔ video-service |
| `VIDEO_COMPOSE_MIX_DEFAULTS`, `FIT_AUDIO_DEFAULTS` | 1 / 0.3 / 1 ; -35 dB, 0.15 s, 0.12 s, ×1.5 (v18) | v10: gain trộn + tham số `fitAudio` |
| `VOICE_WAIT_AFTER_VIDEO_MS`, `COMPOSE_STALE_MS` | 120000, 600000 | v10: mặc định gợi ý cho join / watchdog compose |
| `SESSION_COOKIE_NAME`, `OAUTH_COOKIE_NAME`, `OAUTH_COOKIE_TTL_SEC` | `ugc_sid` / `ugc_admin_sid`, `ugc_oauth`, 600 | v12: cookie đăng nhập (web / admin tách tên) và cookie trạng thái OAuth |
| `DEFAULT_SESSION_TTL_DAYS`, `DEFAULT_NEW_USER_CREDIT` | 14, 5000 | v12: mặc định env `SESSION_TTL_DAYS`, `NEW_USER_CREDIT` |
| `SSE_HEARTBEAT_MS` | 15000 | |
| `AGENT_MAX_TURNS` | 20 | |

## Mã lỗi

```ts
export const ErrorCode = [
  'INVALID_PARAMS',        // 400 – body/params sai schema
  'UNAUTHORIZED',          // 401 – thiếu/sai X-Service-Token; chưa đăng nhập / phiên hết hạn (v12)
  'FORBIDDEN',             // 403 – đã đăng nhập nhưng không có quyền (không phải admin, Origin lạ) (v12)
  'NOT_FOUND',             // 404
  'PROJECT_LOCKED',        // 409 – project không ở draft (đã chạy/đã xong)
  'RUN_NOT_ACTIVE',        // 409 – run không ở trạng thái running
  'GENERATION_EXISTS',     // 409 – run đã có generation (chỉ được gọi 1 lần)
  'INSUFFICIENT_CREDIT',   // 402
  'RATE_LIMITED',          // 429 – kèm retryAfterSec
  'TEMPLATE_INVALID',      // 422 – template.json sai schema
  'PROVIDER_ERROR',        // 502 – model video lỗi
  'TIMEOUT',               // 504
  'INTERNAL',              // 500
] as const;
```

Body lỗi chuẩn cho **mọi** endpoint HTTP:

```json
{ "error": { "code": "RATE_LIMITED", "message": "Mô tả ngắn", "retryAfterSec": 30 } }
```

`message` gửi cho khách bằng tiếng Việt; chi tiết kỹ thuật chỉ ghi log.

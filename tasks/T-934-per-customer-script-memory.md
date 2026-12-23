---
id: T-934
title: "Contract-change: nhớ ngắn hạn theo từng khách để video retailer-v2 của cùng một khách không lặp cảnh / câu / claim"
phase: P2
track: backend
type: contract-change
status: review
assignee: subagent (opus)
depends_on: [T-930, T-933]
contracts: [02-data-model, 06-internal-api, 09-agent-mcp-tools, 11-env-and-compose, README]
estimate: 8h
started: 2026-12-23
completed: null
---

## Mục tiêu
Yêu cầu đã chốt: "Nhớ ngắn hạn thôi, nhớ theo từng khách, và reset sau một thời gian hoặc hết vòng theo khách."
- Nhớ theo `(userId, templateSlug)`. Mặc định nhớ **5** video gần nhất, quên sau **7 ngày**. `SCRIPT_MEMORY_SIZE=0` tắt hẳn.
- Chỉ ghi khi video **thật sự được nhận** (`generate_video` accepted) và project không phải stub/debug của admin, khách có đăng nhập (`project.userId`).
- Chỉ lưu id/băm (chain, claims, line ids, template key, seed, runId, thời điểm): **không lưu lời thoại** hay dữ liệu cá nhân khác.
- Áp cho template dùng `compose.py` (retailer-v2 hiện tại). Khoá theo `templateSlug` nên template khác dùng được sau; không sửa skill/template khác.

## Thiết kế đã chọn
- **Dữ liệu:** collection `script_usages` `{ userId, templateSlug, runId, generationId, meta:{template, chain[], claims[], lineIds[], seed}, createdAt }`. Schema `ScriptMetaSchema` / `ScriptUsageSchema` (`@ugc/core`; id khớp `^[A-Za-z0-9_.:-]{1,64}$` nên một câu thoại không thể lọt vào). Repo `scriptUsages`: `record` (idempotent theo `runId`, unique index) và `recent(userId, templateSlug, {limit, since})`.
- **TTL (vì sao):** Mongo không đổi `expireAfterSeconds` của TTL index nếu không `collMod`, nên TTL index để **cố định 90 ngày** (chỉ dọn rác) còn hạn nhớ thật (`SCRIPT_MEMORY_TTL_DAYS`) và số video (`SCRIPT_MEMORY_SIZE`) áp **lúc đọc** (`createdAt >= now - TTL`, `limit N`). Đổi env có hiệu lực ngay, không đụng index. `SCRIPT_MEMORY_TTL_DAYS` tối đa 90.
- **Cách gửi meta về api: thêm trường tuỳ chọn `scriptMeta` vào body `handoffRun`** (không thêm route): worker đã gọi handoff đúng lúc `generate_video` accepted, nên 1 request thay vì 2. `scriptMeta` sai định dạng bị bỏ (zod `.optional().catch(undefined)`), lỗi ghi Mongo chỉ log: **không bao giờ làm hỏng handoff**. api lấy chủ (`userId`) và `templateSlug` từ run → project trong DB, không tin body; ghi chỉ khi memory bật, project có `userId`, không debug/stub, run có generation không stub của đúng project, và `generationId` (nếu gửi) khớp generation đó.
- **Đọc:** `getProjectContext` trả thêm `recentScripts: ScriptMeta[]` (mới nhất trước; `[]` khi tắt / không `userId` / debug / stub / lỗi đọc).
- **agent-service:** (a) worker ghi `recent.json` vào scratch (qua `sandbox.writeScratch`) dạng `[{template, chain, claims, lines:[lineId]}]` đúng cái `compose.py --recent @recent.json` đọc, **không** đưa vào prompt; (b) `sandbox.runScript` bắt dòng `META:` **cuối** của stdout mỗi lần `compose.py` chạy xong exit 0 (rút còn id, bỏ text; nhiều biến thể → biến thể cuối; chạy lỗi giữ ứng viên cũ; chạy xong mà không có META thì xoá ứng viên) → worker gửi kèm handoff khi `mediaJobId != null`. Model không tự khai gì.
- **`@file` trong sandbox (kiểm chứng):** `run_script` chạy với `cwd = scratch` và `TMPDIR/TEMP/TMP = scratch`, nên `@recent.json` (tên trần, không bị coi là đường dẫn) vốn đã phân giải đúng về scratch qua thư mục tạm OS. Dù vậy sửa `compose.py` cho chắc: `find_recent_file()` tìm tên trần ở **cwd trước**, rồi thư mục tạm OS; vẫn chặn `..`, thư mục con, symlink thoát; tương thích ngược; `--seed` tái lập không đổi. File không có thì chỉ cảnh báo `--recent ignored` và vẫn soạn.
- **"Hết vòng" (xác nhận):** nhóm nào đã dùng hết (vd cả 8 cảnh `open`, hay 7 claim) thì `compose.py` tự bỏ tránh cho nhóm đó, không lỗi. Có test thật: nhớ mọi cảnh + mọi claim ×5 video vẫn ra kịch bản đủ (`script-meta.test.ts`). Hệ quả cần biết: chỉ có 7 claim nên với N=5 claim sẽ lặp lại sớm (đã đo ở T-930: 68% → 27%), cảnh và câu thì tránh được gần như tuyệt đối.
- **Tắt / an toàn:** `SCRIPT_MEMORY_SIZE=0`, `AUTH_REQUIRED=false` hoặc project legacy không `userId` ⇒ không đọc, không ghi, không lỗi. Admin: không làm UI; console debug có step `script_memory` `{recentUsed, captured, stored:false}` (project debug không bao giờ được nhớ).
- Thêm 1 dòng chỉ dẫn vào `SKILL.md` (Step 2) và `instructions.md` (Bước 1.4) của retailer-v2: "có `recent.json` thì thêm `--recent @recent.json`, không đọc file".
- Phụ: `run_script` thêm cờ `-B` (không ghi `__pycache__` vào thư mục skill; chạy test thật trước đó đã để lại `compose.cpython-311.pyc`).

## Phạm vi
`packages/core` (models, dto, constants), `packages/db` (collection, index, repo), `packages/shared` (config), `apps/api` (services/runs, routes/internal/index), `apps/agent-service/src` (script-meta, script-sandbox, script-runner, worker + test), skill `retailer-v2` (SKILL.md 1 dòng, `scripts/compose.py`), template `retailer-tu-van-quay-v2/instructions.md` (1 dòng), `contracts/` (README v13, 02, 06, 09, 11), `env/api.env.example`, `docs/retailer-v2-variation/parts/02-*.md` (chỉ thêm mục).

## Definition of Done
- [x] `script_usages` + index + repo + zod schema; `CONTRACT_VERSION` 12 → 13.
- [x] api: `recentScripts` trong context; `scriptMeta` trong handoff; idempotent; bỏ qua legacy/debug/stub; chặn run/generation của người khác; size + TTL áp lúc đọc; lỗi không làm hỏng context/handoff.
- [x] agent-service: ghi `recent.json`, bắt META cuối từ stdout thật, gửi khi accepted, lỗi gửi không làm hỏng run; recent không vào prompt.
- [x] `@recent.json` chắc chắn phân giải đúng trong sandbox (đã chạy compose.py thật qua `createScriptSandbox`); tránh trùng và "hết vòng" được kiểm bằng test thật.
- [x] Env `SCRIPT_MEMORY_SIZE` / `SCRIPT_MEMORY_TTL_DAYS` (config zod + `env/api.env.example` + contracts/11).
- [x] Cập nhật contracts 02, 06, 09, 11, README (changelog v13).
- [x] Doc cho anh Thiện: mục "Nhớ gần đây theo khách" cuối `docs/retailer-v2-variation/parts/02-*.md`.
- [x] Build + typecheck + test pass cho core, db, shared, api, agent-service (xem Log).
- [ ] Đức duyệt contract-change (để trống, chờ duyệt).

## Cách test thủ công
1. Đặt trong `env/api.env`: `SCRIPT_MEMORY_SIZE=5`, `SCRIPT_MEMORY_TTL_DAYS=7` (mặc định đã vậy); build lại image **api + agent-service**; đăng nhập Google ở web.
2. Làm 3 video liên tiếp bằng template "Retailer V2 - Tư vấn tại quầy" (cùng tài khoản). Sau mỗi video: `db.script_usages.find({userId:<id>}).sort({createdAt:-1})` phải có thêm 1 dòng, chỉ có id (không có chữ lời thoại).
3. Video thứ 2, 3: log agent-service có `recent.json` được ghi (không có log lỗi); kịch bản mới ít/không lặp cảnh, câu so với video trước (so cột "Hành động" và cột VO của `script.md` trong debug console).
4. Tắt: `SCRIPT_MEMORY_SIZE=0` + restart api → `recentScripts` rỗng, không dòng nào được ghi thêm. Đăng nhập tài khoản khác → không thấy gì của tài khoản trước.
5. Chạy thử của admin (debug/stub) không tạo dòng nào; console có step `script_memory` với `stored:false`.
6. Python (không cần hệ thống): trong một thư mục tạm, `recent.json` = 3 `META` gần nhất (`lines` = mảng id), rồi `python -B -X utf8 -I <skill>/scripts/compose.py --duration 15 --format 4pack --date 2026-12-23 --seed 4 --recent @recent.json` (cwd = thư mục đó): `chain` mới không trùng cảnh nào trong `recent.json`.

## Biến env mới
| Biến | Service | Mặc định | Ý nghĩa |
|---|---|---|---|
| `SCRIPT_MEMORY_SIZE` | api | `5` | số video gần nhất của mỗi khách (theo template) được tránh lặp; `0` = tắt hẳn; 0–20 |
| `SCRIPT_MEMORY_TTL_DAYS` | api | `7` | quên video cũ hơn N ngày; 1–90 (TTL index cứng 90 ngày chỉ để dọn rác) |

agent-service không cần env mới.

## Chưa chắc / lưu ý
- Chưa chạy với Mongo / Redis / 9router / LLM thật: repo test bằng double, route test bằng Fastify + repo giả; phần Python chạy thật. Test Mongo thật (`index.test.ts`: block "script usages") được viết nhưng bị skip vì không có Mongo trên máy. PM nên chạy 1 lần thật theo "Cách test thủ công".
- Nếu agent chạy `compose.py --variants 3` thì chỉ biết biến thể in **cuối** (không biết agent chọn biến thể nào); template hiện tại chạy 1 biến thể.
- Id câu mềm (hook, season, proof, cta) lưu là id của câu **do compose chọn**, không phải câu agent viết lại (T-931). Vẫn có ích (compose bớt chọn lại cùng câu gốc), nhưng không chống lặp câu agent đã viết lại; chain và claim (luật cứng) mới là phần chắc.
- Ca không có META (kịch bản case A: ghi chú khách làm thẳng VO, không compose) thì không ghi gì.
- `meta.lineIds` ≤ 24, `chain` ≤ 40, `claims` ≤ 10: một META vượt trần bị bỏ (không ghi) thay vì cắt.
- Đã có sẵn trong working tree (không phải của task này): `scripts/__pycache__/pace.cpython-311.pyc`, `season.cpython-311.pyc` đang ở trạng thái staged; nên bỏ khỏi commit.
- Ảnh hưởng hiệu năng: context +1 truy vấn có index (≤ 5 dòng nhỏ); mỗi run +1 file nhỏ vào scratch; handoff +3 đọc (run, project, generation) + 1 insert, đều best-effort sau khi video đã nhận (khách không chờ). `compose.py` không đổi chi phí.
- Cần build lại image **api và agent-service** (core/db/shared dùng chung; web, admin, video-service không đổi).

## Log
- 23/12/2026 (subagent): xong, `status: review`.
  - core: `ScriptMetaSchema`, `ScriptUsageSchema`, `Collections.scriptUsages`, hằng `SCRIPT_MEMORY_*` / `SCRIPT_USAGE_RETENTION_DAYS` / `SCRIPT_META_MAX_*`, `ProjectContextDto.recentScripts`, `HandoffRunReq.scriptMeta`, `CONTRACT_VERSION` 13.
  - db: collection, indexes (unique runId, `(userId, templateSlug, createdAt)`, TTL 90 ngày), repo `scriptUsages` (`record`, `recent`).
  - shared: `SCRIPT_MEMORY_SIZE`, `SCRIPT_MEMORY_TTL_DAYS` (config api).
  - api: `services/runs.ts` (`loadRecentScripts`, `recordScriptMeta`, `scriptMemory` dep), `routes/internal/index.ts` (nối config).
  - agent-service: `script-meta.ts` (mới), `script-sandbox.ts` (`scriptMeta()`), `worker.ts` (recent.json, gửi kèm handoff, step debug), `script-runner.ts` (`-B`).
  - skill retailer-v2: `compose.py` `find_recent_file`, 1 dòng SKILL.md, 1 dòng instructions.md.
  - Test mới: core +1 (dto), db +3 (in-memory) +2 (Mongo, skip), shared +1 (config), api +13 (service) +4 (route), agent-service +11 (`script-meta.test.ts`, gồm 5 ca compose.py thật qua sandbox) +8 (worker); sửa mock ctx/sandbox ở 5 test cũ.
  - Kết quả: core 167, db 62 (+Mongo skip), shared 41 (+4 skip), api 493 (+1 skip), agent-service 277: đều pass; typecheck pass cả 5. **Chưa chạy:** `apps/web`, `apps/admin`, `apps/video-service` (không đụng), `pnpm -r` toàn bộ, build api.

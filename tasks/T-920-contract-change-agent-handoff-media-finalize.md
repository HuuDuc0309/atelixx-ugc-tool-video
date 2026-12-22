---
id: T-920
title: "Contract-change: agent kết thúc ngay khi gọi generate_video; worker video chốt run/project/tin nhắn"
phase: P1
track: backend
type: contract-change
status: review
assignee: subagent (opus)
depends_on: [T-911, T-913, T-918]
contracts: [06-internal-api, 07-queue-jobs, 09-agent-mcp-tools, 05-rest-api-admin]
estimate: 8h
started: 2026-12-22
---

## Vấn đề
Tool `generate_video` poll job mỗi 2s tới 15 phút (`mcp-tools.ts`), giữ phiên agent và worker `agent.run` (concurrency 1) suốt thời gian gen video → cả hàng đợi agent nghẽn. Hiện **agent chốt run/project**: `agent-service/src/worker.ts` gọi `finishRun` trong `finally` (completed nếu thấy generation succeeded), `api/services/runs.ts finishRun` đặt trạng thái project, lưu tin nhắn cuối của agent, phát `run.completed` + `run.locked`. Worker video chỉ cập nhật generation + phát `status video`/`artifact.created`.

## Thiết kế (PM chốt, subagent chi tiết hoá)
1. **`generate_video` trả ngay** `{ ok: true, accepted: true, jobId }` sau khi api nhận job (đã kiểm tra đầu vào, giữ credit, enqueue). Không poll. Lỗi đồng bộ (INVALID_PARAMS prompt quá dài/id sai, rate limit, credit…) vẫn trả `{ error }` cho agent như hiện nay, kể cả cơ chế cho gọi lại tối đa `MAX_INVALID_PARAMS_ATTEMPTS`. Vẫn "đúng 1 lần".
2. **Dừng phiên agent ngay sau tool** bằng hook SDK `PostToolUse` cho `mcp__app__generate_video` (đầu ra hook `continue: false` + `stopReason`; kiểu có trong `sdk.d.ts` `SyncHookJSONOutput`) khi kết quả là `accepted`; **không** cho model chạy thêm lượt. Hãy kiểm chứng hành vi thật như T-918 đã làm (chạy CLI thật với server Anthropic giả); nếu `continue:false` không cắt được thì dùng cơ chế khác tương đương (abort controller sau tool result) — ghi rõ cách chọn. Cập nhật system prompt/skill hướng dẫn: sau khi tool trả accepted không viết thêm gì.
3. **Bàn giao run (handoff):** khi agent kết thúc mà đã có job được nhận → `agent-service` gọi `finish` với kiểu bàn giao (đề xuất body `FinishRunReq` có `handoff: true`, hoặc endpoint riêng — chọn gọn, giữ idempotent): api **không** đóng run; chỉ ghi `agentFinishedAt`; project và run vẫn `running`; không phát `run.completed`. Agent lỗi/không tạo job → `finish failed` như cũ.
4. **Worker `media.video` chốt run:** khi generation kết thúc **cuối cùng** (succeeded hoặc failed không retry, kể cả nhánh `UnrecoverableError` và hoàn credit), worker gọi hàm dùng chung (tách từ `runs.finishRun`, idempotent bằng `repos.runs.finish` điều kiện) để: đặt run `completed|failed`, project `setStatus(expectedStatus:'running')`, **lưu tin nhắn assistant mặc định tiếng Việt** (hằng trong `@ugc/core`, vd thành công "Video của bạn đã sẵn sàng." / lỗi dùng message lỗi chuẩn), phát `run.completed` hoặc `run.error` rồi `run.locked`. Thứ tự sự kiện: `status video done` → `artifact.created` → `run.completed` → `run.locked`. Nếu run đã đóng (watchdog thắng) → no-op, không phát lại. Xử lý race: job xong trước khi agent kịp gọi handoff → handoff trở thành no-op (run đã đóng).
5. **Debug:** run debug phải vẫn thấy toàn bộ: chuyển phát `media_job_created` (nếu cần giữ) và `media_job_status` (queued→running→succeeded/failed, kèm stub, durationSec, `providerCost`/cost, lỗi) sang **worker video** (ghi `debug_events` + Redis `debug:<runId>` cho project debug, dùng cùng repo/publisher như agent-service's `/internal/events` — worker nằm trong api nên gọi trực tiếp repo). Thêm event kết thúc cuối cùng (vd `step` `media_finished` / `run_finished` với trạng thái cuối) để console biết dừng. Console admin (`apps/admin` debug) **không được đóng stream khi agent xong**: giữ SSE tới event kết thúc cuối cùng (hoặc tới khi generation terminal), và panel trạng thái/ video player hoạt động như hiện nay.
6. **Watchdog** (`RUN_STALE_MS` 20 phút) vẫn đóng run treo + fail generation + hoàn credit: kiểm tra vẫn đúng với run đã handoff; thêm test. Không đổi `MEDIA_JOB_TIMEOUT_MS`.
7. **Khách:** web/SSE không đổi hành vi nhìn thấy (status video, artifact, run.completed/locked); kiểm tra `use-project-events` không phụ thuộc tin nhắn assistant. Không đổi UI.
8. Contract 06/07/09 (+05 nếu debug route đổi), changelog, `CONTRACT_VERSION` +1. Tương thích ngược: `GenerateVideoToolOutput` giữ nhánh cũ `{ok:true, videoUrl}` cho test/fake hoặc loại bỏ có chủ đích — ghi rõ.

## Phạm vi
`contracts/**`, `source/packages/core/src/**` (+ test), `source/apps/agent-service/src/**` (+ test), `source/apps/api/src/{services/runs.ts,workers/**,routes/internal/**,routes/admin/debug.ts,services/admin-debug.ts,bootstrap.ts}` (+ test), `source/packages/db/src/**` nếu cần field (`agentFinishedAt`), `source/apps/admin/app/debug/**` + `components/admin/debug/**` (giữ stream/dừng đúng lúc), `docker/**` không đổi.

## Definition of Done
- [x] Agent kết thúc trong vài giây sau khi nhận job; worker `agent.run` được giải phóng (test `worker.test.ts`: 2 run liên tiếp đều handoff khi "video" còn chưa xong; `getMediaJob` không bao giờ được gọi; test CLI thật: 0 lượt model sau tool).
- [x] Worker video chốt run/project/tin nhắn/sự kiện đúng thứ tự cho cả thành công và thất bại (kèm hoàn credit); race handoff/worker/watchdog an toàn (test dùng hàm chốt thật).
- [x] Run debug thấy đủ bước media + video + cost; console không dừng sớm (`hasRunFinished` + 2,5 s yên lặng).
- [x] Watchdog vẫn đóng run treo đã handoff (test mới, gồm race với worker + debug).
- [x] Giữ "đúng 1 lần gen" và cơ chế sửa INVALID_PARAMS (test giữ nguyên; hook không cắt khi job chưa được nhận).
- [x] build + typecheck + test pass (core 95, db 5 chạy + 32 integration Mongo bị skip, api 287, agent-service 242, admin 79). Web không đụng.
- [ ] Đức duyệt contract-change.

## Ghi chú
- Chỉ 1 subagent; không commit; không đụng `CLAUDE.md`, `.gitignore`, `work_space/**`. Không đọc/sửa `env/*.env`. KHÔNG docker compose up/restart. Giữ line ending LF (file CRLF giữ CRLF). Không kill hàng loạt tiến trình. Không gọi provider trả tiền.
- T-921 (hàng đợi video theo model + giới hạn) làm sau task này; tránh đụng cấu hình queue ngoài phạm vi cần thiết.

## Log
- 2026-12-22 · subagent (opus): làm xong, chuyển `review`. `CONTRACT_VERSION` 7 → 8; contract 00/02/05/06/07/08/09 + README changelog.
  - **Luồng mới:** web → api submit → `agent.run` → agent đọc template, viết prompt → `generate_video` (api nhận job: kiểm tra, giữ credit, enqueue) trả ngay `{ ok, accepted, jobId }` → hook `PostToolUse` `continue:false` cắt phiên → agent-service gọi `POST /internal/runs/:id/handoff` (run/project vẫn `running`, chỉ ghi `runs.agentFinishedAt`) → job `agent.run` xong sau vài giây → worker `media.video` làm video → chốt run bằng `createRunFinalizer` (cùng hàm với `finishRun`): `status video done` → `artifact.created` → `run.completed` → `run.locked` (lỗi: hoàn credit → `status video error` → `run.error` → `run.locked`), lưu tin nhắn mặc định. Không có job → agent `finish failed` như cũ.
  - **Cắt phiên:** `continue:false` hoạt động với CLI thật 2.1.351 (test `sdk.stop.test.ts`, server Anthropic giả): không có request thứ 2 tới model, `result success`/`stop_reason: tool_use`; test đối chứng không hook thì có lượt 2. Không cần abort controller. Test tự skip nếu máy không có binary CLI.
  - **Quyết định:** endpoint riêng `handoff` (không nhồi vào `FinishRunReq`); handoff cả khi phiên lỗi sau khi job đã nhận (tránh `failed` giả); worker chốt run cả khi credit/event lỗi sau khi video đã giao; `agent_finished` (agent) vs `run_finished` (worker/watchdog hoặc agent khi không có job) để console biết dừng; `queryTimeoutMs` agent 10' (trước 17' vì chờ video).
  - **Chưa kiểm chứng:** test integration Mongo (`markAgentFinished`, filter `agentFinishedAt: null` khớp field thiếu) không chạy được trên máy này (không có Mongo) — cần chạy `pnpm --filter @ugc/db test` khi có Mongo.
  - **Lưu ý triển khai:** deploy `api` trước hoặc cùng lúc `agent-service` (agent mới + api cũ → không ai chốt run tới khi watchdog 20').

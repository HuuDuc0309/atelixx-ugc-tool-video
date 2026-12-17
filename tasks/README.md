# Tasks — M1

Mỗi task là 1 file `T-xxx-<slug>.md`. Frontmatter là nguồn sự thật về trạng thái.

## Frontmatter

```yaml
id: T-012
title: Public REST API
phase: P1            # P0 nền | P1 core | P2 tích hợp | P3 QA/demo
track: backend       # infra | core | backend | media | agent | content | web | qa
status: todo         # todo | in_progress | review | blocked | done
assignee: null
depends_on: [T-011]  # phải done hết mới được nhận
contracts: [04-rest-api-public]
estimate: 2h
started: null
completed: null
```

## Quy tắc

- Chỉ nhận task `todo` có mọi `depends_on` = `done` (`/next-task`, `/start-task T-xxx`).
- Chỉ sửa file trong mục **Phạm vi**. Không sửa `contracts/`.
- Xong DoD → `review`; Đức review → `done`. Bị chặn → `blocked` + lý do trong **Ghi chú**.
- Thêm 1 dòng vào **Log** mỗi lần cập nhật.
- Task đổi contract: `T-9xx-contract-change-*.md` (xem `contracts/README.md`).

## Bảng task

| ID | Task | Phase | Track | Depends on |
|---|---|---|---|---|
| T-001 | Monorepo scaffold | P0 | infra | – |
| T-002 | `@ugc/core` theo contract | P0 | core | T-001 |
| T-003 | Compose hạ tầng + env examples | P0 | infra | T-001 |
| T-004 | 9router setup + spike Agent SDK | P0 | agent | T-003 |
| T-005 | `@ugc/db` Mongo | P0 | infra | T-002 |
| T-006 | `@ugc/shared` | P0 | infra | T-002, T-005 |
| T-010 | work_space mẫu (template #1) | P1 | content | T-002 |
| T-011 | API skeleton + workspace loader | P1 | backend | T-005, T-006 |
| T-012 | Public REST API | P1 | backend | T-011 |
| T-013 | SSE gateway | P1 | backend | T-011 |
| T-014 | Internal API (context, runs, events) | P1 | backend | T-011 |
| T-015 | Internal media jobs + credit + rate limit | P1 | backend | T-014, T-030 |
| T-016 | Media worker `media.video` | P2 | media | T-015, T-031 |
| T-017 | Admin API | P1 | backend | T-011, T-030 |
| T-018 | Watchdog run treo | P2 | backend | T-014 |
| T-020 | Agent worker + SDK wrapper | P1 | agent | T-002, T-004 |
| T-021 | MCP tools + system prompt | P1 | agent | T-020 |
| T-025 | Dockerfiles + app services | P2 | infra | T-003, T-011, T-020, T-040 |
| T-030 | `@ugc/providers` khung | P0 | media | T-002 |
| T-031 | Adapter Gemini Omni | P1 | media | T-030 |
| T-032 | Adapter Higgsfield Wan 3 | P1 | media | T-030 |
| T-040 | Web scaffold + API client + SSE hook | P1 | web | T-002 |
| T-041 | Trang chủ: template + lịch sử | P1 | web | T-040 |
| T-042 | Trang project (form → video) | P1 | web | T-040 |
| T-043 | Admin: template & file editor | P1 | web | T-040 |
| T-044 | Admin: model, log, credit | P1 | web | T-040 |
| T-050 | E2E full luồng | P3 | qa | T-010, T-012, T-013, T-016, T-018, T-021, T-025, T-041, T-042 |
| T-051 | Error paths | P3 | qa | T-050 |
| T-052 | So sánh model + máy sạch + demo | P3 | qa | T-050, T-032, T-043, T-044 |

## Đồ thị & song song

```
T-001 ─┬─ T-002 ─┬─ T-005 ─ T-006 ─ T-011 ─┬─ T-012 ─────────────┐
       │         │                         ├─ T-013 ─────────────┤
       │         │                         ├─ T-014 ─┬─ T-015 ─ T-016 ─┤
       │         │                         │         └─ T-018 ───┤
       │         │                         └─ T-017              │
       │         ├─ T-010 ───────────────────────────────────────┤
       │         ├─ T-030 ─┬─ T-031 ──(T-016)                    │
       │         │         └─ T-032                              ├─ T-050 ─┬─ T-051
       │         ├─ T-040 ─┬─ T-041 / T-042 ─────────────────────┤         └─ T-052
       │         │         └─ T-043 / T-044                      │
       └─ T-003 ─┴─ T-004 ─ T-020 ─ T-021 ───────────────────────┤
                 T-025 (sau T-011, T-020, T-040) ────────────────┘
```

**Làn song song sau khi T-002 xong:** infra (T-005→T-006) · content (T-010) · media (T-030→T-031/T-032) · web (T-040→T-041..T-044) · agent (T-004→T-020→T-021).
**Sau T-011:** backend chia T-012, T-013, T-014, T-017 chạy song song.
**Đường găng:** T-001 → T-002 → T-005 → T-006 → T-011 → T-014 → T-015 → T-016 → T-050.

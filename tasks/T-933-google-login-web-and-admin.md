---
id: T-933
title: "Contract-change: đăng nhập bằng Gmail (Google OAuth 2.0) cho web khách + admin, ví credit riêng mỗi người"
phase: P2
track: backend+web
type: contract-change
status: review
assignee: subagent (opus)
depends_on: []
contracts: [00-glossary, 02-data-model, 04-rest-api-public, 05-rest-api-admin, 11-env-and-compose, 12-repo-layout, 13-ui-ux, README]
estimate: 12h
started: 2026-12-23
completed: null
---

## Mục tiêu
Cả web khách (cổng 3000) và admin (cổng 3001) đăng nhập bằng Google. Web: mọi tài khoản Google vào được (tự tạo tài khoản + ví riêng). Admin: chỉ email trong `ADMIN_EMAILS`. Mọi route khách/admin cần phiên; dữ liệu khách lọc theo chủ sở hữu. `/internal/*` (agent-service ↔ api) **không đổi**.

## Quyết định (đã chốt với người dùng)
1. Áp dụng cho cả web và admin.
2. Web: mọi Google account; admin: allow-list `ADMIN_EMAILS` (không phân biệt hoa thường, khớp nguyên địa chỉ); ngoài danh sách → trang "không có quyền", **không** tạo user/ví/phiên.
3. Mỗi người một ví (`credit_accounts._id = user:<userId>`), khởi tạo `NEW_USER_CREDIT` (mặc định 5000 ≈ 3 video). Dữ liệu cũ (project không có `userId`, ví `default`) = "legacy": khách không thấy, admin vẫn thấy (generations log, ví `default`). Không thêm màn quản lý ví người dùng (chỉ đã nới `AdjustCreditReq.accountId` để admin API chỉnh được ví `user:<id>`).
4. Credential Google do PM ghi ở `env/api.env` (không đọc, không ghi lại ở đâu cả).

## Thiết kế đã chọn

### Luồng đăng nhập (server-side, Authorization Code + PKCE)
- `GET /api/auth/google?app=web|admin&returnTo=` → sinh `state`, `nonce`, PKCE verifier (đều 256-bit ngẫu nhiên), lưu trong cookie `ugc_oauth` **ký HMAC** (`HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=600`), 302 sang Google (scope `openid email profile`, `code_challenge_method=S256`, `prompt=select_account`).
- `GET /api/auth/google/callback` → kiểm cookie (chữ ký + ≤10 phút) và `state` (so sánh hằng thời gian) → đổi `code` + `code_verifier` ở token endpoint (timeout 10 s) → **xác minh id_token bằng `jose`** với JWKS của Google (`createRemoteJWKSet`): chỉ `RS256`, `iss` ∈ {accounts.google.com, https://accounts.google.com}, `aud` = client id, `exp`/`iat`/`sub` bắt buộc, `clockTolerance` 30 s; rồi `nonce` khớp và `email_verified = true`. → (admin: kiểm allow-list **trước** mọi ghi) → upsert user theo `googleSub` → tạo phiên → 302 về frontend.
- `returnTo`: `safeReturnTo` (core) — đúng 1 `/` đầu, không `//`, `\`, scheme, `..`, ký tự điều khiển/khoảng trắng, kể cả dạng mã hoá (`%2F`, `%5C`, `%2e%2e`); sai → `/`. Kiểm lại lần nữa lúc redirect. `app` ngoài web|admin → 400.
- Lỗi chỉ ra ngoài bằng `?error=denied|failed|forbidden|unavailable|busy` (FE map sang 1 câu tiếng Việt chung); lý do thật chỉ ở log (không log token/code/state/cookie/secret — có test).
- Thư viện: **`jose@6.3.1`** (thêm vào `apps/api`, lý do: thư viện chuẩn, nhỏ, không phụ thuộc, tự xử lý JWKS cache + kiểm chữ ký/claims; tự viết kiểm JWT là rủi ro). `google-auth-library` đã có ở providers nhưng khó giả lập mạng trong test và kéo thêm gaxios. Cookie tự viết (≈40 dòng, charset giá trị chặt) để khỏi thêm `@fastify/cookie`.

### Phiên
- Token ngẫu nhiên 256-bit trong cookie httpOnly `SameSite=Lax`, `Path=/`, không `Domain`; **tên khác nhau**: `ugc_sid` (web), `ugc_admin_sid` (admin); `COOKIE_SECURE=true` → thêm `Secure` + tiền tố `__Host-`.
- Server-side: collection `sessions`, `_id = HMAC-SHA256(SESSION_SECRET, "session:"+token)` (DB lộ không dùng lại được phiên), TTL index `expiresAt`, mỗi phiên có `app` ⇒ cookie web đổi tên thành cookie admin vẫn bị từ chối (có test). Thời hạn cố định `SESSION_TTL_DAYS` (không gia hạn trượt). `POST /api/auth/logout?app=` xoá phiên thật + xoá cookie. Mỗi lần đăng nhập đổi token mới (chống session fixation).
- Role không lưu: admin = email ∈ `ADMIN_EMAILS` — kiểm lúc đăng nhập admin **và mỗi request** (`requireAdmin`: không còn trong danh sách → 403 ngay).

### Bảo vệ route
- Khách: `GET /api/templates*` (thư viện mẫu) công khai; còn lại (`projects*`, SSE `/projects/:id/events`, `credit`) qua `requireUser` (`onRequest`). Project của người khác / legacy → **404** (kể cả submit/video/ảnh/SSE; submit kiểm chủ **trước** khi parse upload). Project mới gắn `userId` + `creditAccountId` của người đăng nhập → generation/credit/watchdog/compose tự dùng ví đó (đã dùng `project.creditAccountId`, không đổi).
- Admin: mọi `/api/admin/*` qua `requireAdmin` (`onRequest`, trước khi đọc body/upload). Thêm `GET /api/admin/credit` vì phiên admin không gọi được `/api/credit`.
- `/internal/*`: token nội bộ như cũ, không đọc cookie (có test).
- **CSRF:** `SameSite=Lax` + kiểm `Origin` (rồi `Referer`, rồi `Sec-Fetch-Site: cross-site`) trên POST/PUT/PATCH/DELETE `/api/*`; chọn cách này thay vì token vì SPA không phải giữ gì thêm và cookie Lax không đi cùng POST cross-site. `Origin: null` bị từ chối.
- **CORS:** `credentials: true`, origin cụ thể (WEB + ADMIN + FRONTEND_URL + ADMIN_FRONTEND_URL), không `*`.
- **Rate limit** `/api/auth/google` + callback: 20 lần/phút/IP (Redis INCR, fail-open khi Redis lỗi để không khoá đăng nhập).
- `AUTH_REQUIRED` (mặc định **true**): `false` = không đăng nhập, mọi request là admin trên ví `default` — chỉ để test nội bộ; config **từ chối `false` khi `NODE_ENV=production`**; mọi test cũ của api chạy với `false`.
- Config: `SESSION_SECRET` ≥ 32 ký tự bắt buộc khi production (cùng `GOOGLE_*`); dev thiếu → sinh ngẫu nhiên mỗi lần chạy + cảnh báo log. `COOKIE_SECURE=false` ở production → cảnh báo log.

### Dữ liệu (core + db)
- core: module `auth.ts` (DTO `AuthMeRes`, `AuthGoogleQuery`, hằng cookie/TTL/credit, `safeReturnTo`, `parseAdminEmails`, `isAdminEmail`, `AuthLoginError`), `UserSchema`, `SessionSchema`, `Collections.users/sessions`, `ProjectSchema.userId?`, `ErrorCode` thêm `FORBIDDEN` (403), `GetCreditRes.accountId`/`AdjustCreditReq.accountId` → `string`. `CONTRACT_VERSION` 11 → 12.
- db: repo `users` (`upsertFromGoogle`: `googleSub` unique ⇒ chỉ một người thắng khi hai callback cùng lúc; ví tạo bằng `$setOnInsert` upsert nên **không cộng thêm** khi gọi lại/đồng thời, ledger `refund` "Tặng credit khi đăng ký" chỉ do người tạo được ví ghi; lần đăng nhập sau tự vá ví nếu thiếu), repo `sessions`, index (`users.googleSub` unique, `users.emailLower` unique, `sessions.expiresAt` TTL, `projects.{userId,createdAt}`), `projects.create/list` nhận `userId`.

### UI (tối giản, theo `contracts/13-ui-ux.md`)
- Web: `lib/auth.ts` (fetch `/me`, logout, URL đăng nhập), `components/auth/{auth-provider,login-screen,user-menu}.tsx`, `components/layout/app-shell.tsx` (gate: `/login` trần; chưa đăng nhập → `/login?returnTo=`; đang kiểm tra = spinner; lỗi mạng = "Thử lại"), `app/login/page.tsx`. Rail: số lượt = ví của chính người dùng (từ `/api/auth/me`, tải lại khi chuyển trang) + menu avatar → "Đăng xuất". Mọi fetch `credentials: 'include'`, `EventSource` `withCredentials`, 401 từ bất kỳ API → về `/login`. Mock mode (`NEXT_PUBLIC_USE_MOCK=1`) bỏ qua đăng nhập.
- Admin: tương tự (`components/auth/*`, `components/admin/admin-shell.tsx`, `app/login`), thêm trang 403 "Tài khoản này không có quyền vào trang quản trị." + "Đăng xuất"; header có tên + "Đăng xuất"; `getCredit` đổi sang `/api/admin/credit`.
- Để agent làm đẹp sau: mọi style nằm trong các file trên, logic tách ở `lib/auth.ts` + `auth-provider.tsx`.

## Phạm vi (đã sửa)
`contracts/{00,02,04,05,11,12,13,README}.md`, `source/packages/core/src/{auth.ts,auth.test.ts,errors*.ts,models.ts,dto.ts,dto.test.ts,constants.ts,index*.ts}`, `source/packages/db/src/{collections,indexes}.ts` + `repositories/{users,sessions,projects,index}.ts` (+ `users.test.ts`), `source/packages/shared/src/config.ts` (+ test), `source/apps/api/{package.json,src/auth/**,src/server.ts,src/bootstrap.ts,src/routes/{public,admin}/**,src/sse/index.ts,src/services/{projects,workspace-admin}.ts}` (+ test: thêm `AUTH_REQUIRED: false` vào config giả của 9 file test cũ), `source/apps/web/**` (chỉ các file auth/layout/api ở trên), `source/apps/admin/**` (idem), `env/{api,web,admin}.env.example`, `pnpm-lock.yaml` (jose).

## Definition of Done
- [x] Đăng nhập Google PKCE + state + nonce, xác minh id_token (chữ ký, iss, aud, exp, nonce, email_verified); user + ví riêng + credit khởi tạo đúng một lần (kể cả đồng thời); user cũ đăng nhập lại không cộng credit.
- [x] Admin chỉ cho `ADMIN_EMAILS` (hoa/thường, khớp nguyên địa chỉ); ngoài danh sách không tạo phiên; role kiểm lại mỗi request.
- [x] Mọi route khách/admin/SSE cần phiên; project người khác/legacy → 404; `/internal` không đổi.
- [x] Cookie httpOnly + SameSite=Lax (+Secure/__Host- theo env), tên web/admin khác nhau; đăng xuất vô hiệu phiên thật; CSRF Origin; CORS credentials; rate limit auth.
- [x] Chặn open redirect (`returnTo`), `app` ngoài web|admin → 400; log/lỗi không lộ token/code/secret.
- [x] Web + admin: `/login`, guard, menu đăng xuất, credit của chính mình, 403 admin.
- [x] Test vitest (Google giả): core 166+, db, shared, api (auth 46 test), web 88, admin; build + typecheck sạch (số liệu ở mục Kết quả).
- [ ] Đức duyệt contract-change.

## Cách test thủ công (người dùng làm)
1. Google Cloud Console → APIs & Services → Credentials → OAuth client đã dùng cho `GOOGLE_CLIENT_ID` → mục **Authorized redirect URIs** thêm đúng `http://localhost:4000/api/auth/google/callback` (hiện client đang dùng cho ứng dụng khác, URI đang đăng ký là `http://localhost:8080/api/oauth2Callback/google`; muốn tách hẳn thì tạo OAuth client mới cho ứng dụng này và ghi lại `GOOGLE_CLIENT_ID/SECRET` trong `env/api.env`). Lưu rồi chờ vài phút cho Google áp dụng.
2. OAuth consent screen đang ở chế độ **Testing** ⇒ phải thêm từng email thử vào **Test users** (kể cả email admin), nếu không Google báo "access blocked".
3. `env/api.env` đặt thêm: `SESSION_SECRET` (≥ 32 ký tự ngẫu nhiên, ví dụ `openssl rand -base64 48`), `ADMIN_EMAILS=email.cua.anh.Thien@gmail.com,email.cua.ban@gmail.com`, và (đã có) `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL=http://localhost:4000/api/auth/google/callback`, `FRONTEND_URL=http://localhost:3000`. Tuỳ chọn: `ADMIN_FRONTEND_URL=http://localhost:3001`, `NEW_USER_CREDIT=5000`, `SESSION_TTL_DAYS=14`, `COOKIE_SECURE=false` (http), `AUTH_REQUIRED=true`.
4. Build lại image **api, web, admin** (core/db/shared đổi) rồi `docker compose -f docker/docker-compose.yml --env-file env/infra.env up -d --build`. Lần đầu api khởi động tự tạo index mới (`users`, `sessions`, `projects.userId`).
5. Mở `http://localhost:3000` → tự chuyển `/login` → "Đăng nhập bằng Google" → chọn tài khoản → về trang chủ; góc trái dưới thấy avatar + số lượt = 5000 (ví mới). Đăng xuất từ menu avatar → quay `/login`.
6. Đăng nhập bằng **tài khoản thứ hai** → lượt = 5000 riêng; "Video của tôi" trống (không thấy video của tài khoản 1 và dữ liệu cũ). Dán link `/project/<id>` của người khác → "không tìm thấy".
7. Mở `http://localhost:3001` → `/login` → đăng nhập bằng email thuộc `ADMIN_EMAILS` → vào được; bằng email khác → thấy "Tài khoản này không có quyền vào trang quản trị." và không vào được. Gỡ email khỏi `ADMIN_EMAILS` + restart api → lần gọi kế tiếp 403.
8. Dev trên máy host (không docker): web/api cùng `localhost` nên cookie dùng chung được; nếu dùng 127.0.0.1 cho một bên và localhost cho bên kia thì cookie KHÔNG qua (khác host) — dùng thống nhất `localhost`.

## Chưa chắc / lưu ý
- **Chưa chạy với Google/Mongo/Redis thật** (cần trình duyệt của người dùng): id_token, JWKS, token endpoint đều được giả trong test; luồng thật nên được thử tay theo mục trên. `users.upsertFromGoogle` và index unique được test bằng double in-memory (db test với Mongo thật bị skip như các test khác).
- Cookie dựa vào **cùng site** (localhost:3000/3001/4000 hoặc `app.x.com`/`api.x.com`). Khác domain gốc cần `SameSite=None; Secure` (chưa hỗ trợ) hoặc proxy chung domain.
- `SESSION_SECRET` đổi/mất ⇒ mọi phiên mất (đăng nhập lại), chạy nhiều api với dev-secret ngẫu nhiên sẽ lệch phiên (production bắt buộc đặt).
- Rate limit dùng `req.ip` mà api đang `trustProxy: false`: sau reverse proxy mọi người chung 1 bucket (20/phút) — nếu deploy sau proxy cần bật `trustProxy` đúng cách (ngoài phạm vi).
- Email của Google có thể đổi (Workspace): định danh là `googleSub`; nếu email mới trùng email tài khoản khác thì giữ email cũ (không lỗi). Admin allow-list so khớp **email hiện tại** trong id_token.
- Chưa có "đăng xuất mọi nơi", chưa gia hạn phiên trượt, chưa màn quản lý user/ví (admin chỉnh ví user qua `POST /api/admin/credit/adjust` với `accountId: "user:<id>"`).
- Ví `default` vẫn được dùng cho lượt Chạy thử của admin (như trước, `stub` không trừ) và dữ liệu legacy; project legacy không còn truy cập được từ web khách.
- Hai tab/hai người cùng máy: cookie web và admin tách tên nên đăng nhập web không đăng nhập admin và ngược lại.
- Test cũ của api buộc phải thêm `AUTH_REQUIRED: false` vào config giả (fail-closed là mặc định); route mới/ngoại lệ quên guard sẽ bị test `auth.test.ts` (danh sách route khách) bắt.

## Kết quả kiểm thử
- Lệnh: `pnpm --filter @ugc/core build` → `@ugc/db build` → `@ugc/shared build` rồi `pnpm --filter <pkg> test` / `npx tsc -p tsconfig.json --noEmit` trong từng package/app (máy đang thiếu RAM nên chạy `npx vitest run --config ../../../vitest.config.ts --maxWorkers=2`).
- core 166 pass (có `auth.test.ts` 27 test), db 57 pass (Mongo thật skip), shared 41 pass + 4 skip (thêm 9 test cấu hình đăng nhập), **api 475 pass + 1 skip** (thêm `auth/auth.test.ts` 46 test; 1 lần `public.test.ts` quá 5 s do máy quá tải, chạy lại riêng 35/35 pass), web 88 pass, admin 76 pass.
- Typecheck sạch: core, db, shared, providers, api, agent-service, video-service, web, admin. ESLint sạch trên file mới (còn 3 warning cũ ở `admin.test.ts`).
- Chưa chạy `next build` web/admin và `pnpm -r build` toàn bộ (máy thiếu RAM, `next/font/google` cần mạng); typecheck web/admin đã sạch.

## Log
- 2026-12-23: subagent hoàn thành, chuyển `review`.

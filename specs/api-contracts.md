# API Contracts
Base URL: `/api`

## Health check

| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/health` | Kiểm tra trạng thái backend và database |

## Xác thực

| Method | Endpoint | Mô tả |
|---|---|---|
| POST | `/auth/register` | Đăng ký tài khoản |
| POST | `/auth/register/verify` | Xác thực OTP đăng ký |
| POST | `/auth/register/resend` | Gửi lại OTP đăng ký |
| POST | `/auth/login` | Đăng nhập bằng email và mật khẩu |
| POST | `/auth/google` | Đăng nhập bằng Google |
| POST | `/auth/refresh` | Làm mới access token |
| POST | `/auth/logout` | Đăng xuất |
| GET | `/auth/me` | Lấy thông tin người dùng hiện tại |
| POST | `/auth/password-reset/request` | Yêu cầu đặt lại mật khẩu |
| POST | `/auth/password-reset/verify` | Xác thực OTP đặt lại mật khẩu |
| POST | `/auth/password-reset/confirm` | Đặt mật khẩu mới |

## Cây gia phả

| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/trees` | Danh sách cây gia phả |
| POST | `/trees` | Tạo cây gia phả |
| GET | `/trees/{treeId}` | Chi tiết cây gia phả |
| PATCH | `/trees/{treeId}` | Cập nhật cây gia phả |
| DELETE | `/trees/{treeId}` | Xóa cây gia phả |
| GET | `/trees/{treeId}/graph` | Dữ liệu sơ đồ gia phả |

## Thành viên và quan hệ

| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/trees/{treeId}/persons` | Danh sách thành viên |
| POST | `/trees/{treeId}/persons` | Thêm thành viên |
| GET | `/trees/{treeId}/persons/{personId}` | Chi tiết thành viên |
| PATCH | `/trees/{treeId}/persons/{personId}` | Cập nhật thành viên. `biographyAiGenerated: true` khi lưu bản nháp AI, `false` khi người sửa được hồ sơ xác nhận đã kiểm tra; xóa trắng `biography` thì tự về `false` (LMS-015). Sau khi gộp extended-features, hồ sơ người khác sửa qua bản nháp (`/trees/{treeId}/draft/persons/{personId}`), trường này đi theo bản nháp và chỉ ghi khi xuất bản/duyệt |
| DELETE | `/trees/{treeId}/persons/{personId}` | Xóa thành viên |
| GET | `/trees/{treeId}/relationships` | Danh sách quan hệ |
| POST | `/trees/{treeId}/relationships` | Thêm quan hệ |
| DELETE | `/trees/{treeId}/relationships/{relId}` | Xóa quan hệ |
| GET | `/trees/{treeId}/relationship-finder?from={id}&to={id}` | Tìm quan hệ giữa hai người |

## Hồ sơ, tệp và timeline

| Method | Endpoint | Mô tả |
|---|---|---|
| POST | `/trees/{treeId}/uploads` | Tạo presigned upload URL |
| GET | `/trees/{treeId}/persons/{personId}/attachments` | Danh sách tệp đính kèm |
| POST | `/trees/{treeId}/persons/{personId}/attachments` | Thêm tệp đính kèm |
| DELETE | `/trees/{treeId}/persons/{personId}/attachments/{id}` | Xóa tệp đính kèm |
| GET | `/trees/{treeId}/timeline` | Timeline cây gia phả |
| GET | `/trees/{treeId}/persons/{personId}/timeline` | Timeline thành viên |
| POST | `/trees/{treeId}/persons/{personId}/life-events` | Thêm sự kiện cuộc đời |
| PATCH | `/trees/{treeId}/persons/{personId}/life-events/{id}` | Cập nhật sự kiện cuộc đời |
| DELETE | `/trees/{treeId}/persons/{personId}/life-events/{id}` | Xóa sự kiện cuộc đời |
| GET | `/trees/{treeId}/stats` | Thống kê cây gia phả |

## Cộng tác

| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/trees/{treeId}/members` | Danh sách cộng tác viên (chỉ Admin). Mỗi người có `isCreator` (người tạo gia phả) |
| PATCH | `/trees/{treeId}/members/{userId}` | Admin đổi vai trò `{ role }`, trả `{ userId, role }`. Hiện chỉ `ADMIN` ↔ `VIEWER`; `EDITOR` trả `400 ROLE_NOT_AVAILABLE` cho tới khi có LMS-011. `400 CANNOT_DEMOTE_CREATOR` (người tạo luôn là Admin), `400 LAST_ADMIN`, `403 TREE_ADMIN_REQUIRED`, `404 MEMBER_NOT_FOUND`. Admin tự rút về Viewer được nếu còn Admin khác (LMS-010) |
| DELETE | `/trees/{treeId}/members/{userId}` | Xóa cộng tác viên. Admin xóa người khác, hoặc tự rời gia phả. Không xóa được Admin |
| GET | `/trees/{treeId}/invitations` | Danh sách link mời kèm trạng thái (chỉ Admin) |
| POST | `/trees/{treeId}/invitations` | Tạo lời mời `{ expiresInDays?: 1–30 (mặc định 7), maxUses?, email?, personId? }`. Không có `email`: link chung, trả `token` **một lần duy nhất**. Có `email`: gửi email, dùng một lần, trả `token: null`, thu hồi lời mời cũ cùng email. `personId` chỉ dùng kèm `email`. Email đã là thành viên: `409 ALREADY_MEMBER`, trừ khi kèm `personId` và tài khoản chưa gắn hồ sơ (để gắn hồ sơ cho người đã vào bằng link chung); đã gắn hồ sơ khác thì `409 MEMBER_ALREADY_LINKED` |
| DELETE | `/trees/{treeId}/invitations/{id}` | Thu hồi link mời. Người đã vào vẫn giữ quyền |
| GET | `/invitations/{token}` | Xem trước lời mời, **không cần đăng nhập**. Chỉ trả tên gia phả, vai trò, người mời, trạng thái |
| POST | `/invitations/{token}/accept` | Chấp nhận lời mời. Đã là thành viên thì trả `alreadyMember: true` và giữ nguyên vai trò. Lời mời email: tài khoản phải đúng email và đã xác minh, sai thì `403` |
| GET | `/trees/{treeId}/change-requests?status=PENDING` | Danh sách yêu cầu thay đổi |
| GET | `/trees/{treeId}/change-requests/{id}` | Chi tiết yêu cầu thay đổi |
| POST | `/trees/{treeId}/change-requests/{id}/approve` | Duyệt yêu cầu thay đổi |
| POST | `/trees/{treeId}/change-requests/{id}/reject` | Từ chối yêu cầu thay đổi |
| GET | `/trees/{treeId}/audit-logs` | Nhật ký thay đổi |
| GET | `/trees/{treeId}/persons/{personId}/comments` | Danh sách bình luận |
| POST | `/trees/{treeId}/persons/{personId}/comments` | Thêm bình luận |
| DELETE | `/trees/{treeId}/comments/{id}` | Xóa bình luận |
| GET | `/notifications` | Danh sách thông báo |
| PATCH | `/notifications/{id}/read` | Đánh dấu thông báo đã đọc |
| WS | `/ws` | Kết nối realtime |

## Kỷ niệm, sự kiện và AI

| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/trees/{treeId}/persons/{personId}/memories` | Danh sách kỷ niệm |
| POST | `/trees/{treeId}/persons/{personId}/memories` | Thêm kỷ niệm |
| DELETE | `/trees/{treeId}/memories/{id}` | Xóa kỷ niệm |
| GET | `/trees/{treeId}/events` | Danh sách sự kiện dòng họ |
| POST | `/trees/{treeId}/events` | Thêm sự kiện dòng họ |
| PATCH | `/trees/{treeId}/events/{id}` | Cập nhật sự kiện dòng họ |
| DELETE | `/trees/{treeId}/events/{id}` | Xóa sự kiện dòng họ |
| POST | `/trees/{treeId}/persons/{personId}/biography/generate` | Tạo bản nháp tiểu sử |
| GET | `/trees/{treeId}/chat` | Thông tin màn hình chat: tên gia phả, `available` (máy chủ đã cấu hình LLM chưa), `ai` (`{ enabled, enabledAt, shareLivingDetails, canManage }`, LMS-023), `me` (hồ sơ gắn với tài khoản, null nếu chưa gắn), câu hỏi gợi ý, hạn mức `{ questionMaxLength, dailyQuestions, remainingToday, imageMaxBytes, dailyImages, remainingImagesToday }` (`dailyImages = 0`: máy chủ tắt gửi ảnh). Chỉ thành viên gia phả, người ngoài nhận `404` |
| POST | `/trees/{treeId}/chat` | Hỏi chatbot `{ question: 1–500 ký tự, history?: [{ role: "user" \| "assistant", text }], image?: { mimeType: "image/jpeg" \| "image/png" \| "image/webp", data: base64 } }`. Tối đa 1 ảnh ≤ 1.5 MB, body ≤ 3 MB, ảnh không được lưu (LMS-019). Trả **SSE** (`text/event-stream`), mỗi khung `data:` là JSON `ChatStreamEvent`: `tool` (đang gọi tool, kèm `label`), `delta` (đoạn chữ), `discard` (bỏ phần chữ đã stream của vòng này), `done` (`answer` bản cuối đã kiểm tra link, `persons` được nhắc, `usage`), `error` (`code`, `message`). Lỗi trước khi mở luồng trả JSON như mọi API: `400` câu hỏi không hợp lệ hoặc `INVALID_IMAGE` (ảnh hỏng, sai định dạng, quá lớn, `mimeType` không khớp nội dung), `413 PAYLOAD_TOO_LARGE`, `403 AI_CONSENT_REQUIRED` (trưởng họ chưa bật AI cho gia phả, LMS-023), `404 TREE_NOT_FOUND`, `429 AI_QUOTA_EXCEEDED` (hết hạn mức ngày), `AI_IMAGE_QUOTA_EXCEEDED` (hết lượt ảnh trong ngày) hoặc `RATE_LIMITED` (quá 10 câu/phút), `503 AI_NOT_CONFIGURED`. "Tôi" lấy từ Membership của tài khoản, client không truyền được |
| POST | ~~`/trees/{treeId}/persons/{personId}/biography/draft`~~ | **Bỏ khi gộp extended-features (02/12):** dùng `POST /ai/assist` với `field: "biography"`, `person`, `style?: "STORY" \| "PHA_KY"`; ô tiểu sử trả thêm `warnings?` (năm/tên không có trong dữ liệu đã gửi) và `detailsHidden?`. Mô tả cũ: AI viết bản nháp tiểu sử `{ style: "STORY" \| "PHA_KY" }` (LMS-015), **không lưu**. Trả `{ style, text, warnings: [{ kind: "YEAR" \| "NAME", text }], detailsHidden, remainingToday }`: `warnings` là năm/tên riêng trong bản nháp không có trong dữ liệu gửi cho AI. Chỉ Admin (`403 TREE_WRITE_FORBIDDEN`), người ngoài `404 TREE_NOT_FOUND`, người không thuộc gia phả `404 PERSON_NOT_FOUND`, `400` kiểu sai, `403 AI_CONSENT_REQUIRED` khi gia phả chưa bật AI (không trừ lượt), `429 AI_QUOTA_EXCEEDED` (mặc định 20 bản/ngày) hoặc `RATE_LIMITED` (10/phút), `502`/`429` khi Gemini lỗi, `503 AI_NOT_CONFIGURED` |
| PUT | `/trees/{treeId}/chat/settings` | Trưởng họ (`OWNER`) bật/tắt trợ lý AI cho gia phả `{ enabled: boolean, shareLivingDetails?: boolean }`, trả `AiSettings`. Bật là đồng ý gửi dữ liệu gia phả sang Gemini (lưu thời điểm và người bật). `shareLivingDetails = false` (mặc định): ẩn nghề nghiệp, chức danh, nơi sinh, liên hệ, ghi chú, tiểu sử, ngày sinh cụ thể của người còn sống với AI. Tắt thì xóa embedding của gia phả. Đổi cài đặt ghi nhật ký `AI_SETTINGS_UPDATED`. `403 AI_SETTINGS_FORBIDDEN` nếu không phải trưởng họ, `404` nếu không phải thành viên (ADR-0008). `GET /trees/{treeId}/chat` trả kèm `ai: AiSettings` (`canManage` = người xem là trưởng họ). Chưa bật thì `POST /ai/assist` (khi có `person`/`tree`/`event`), `POST /trees/{treeId}/ai/branch-summary` và `POST /trees/{treeId}/ai/extract` cũng trả `403 AI_CONSENT_REQUIRED`, không trừ lượt |

# LMS-015: AI viết tiểu sử

- **Trạng thái:** In Progress
- **Owner:** Nhật
- **Sprint:** Sprint 04
- **Spec liên quan:** `specs/features.md` (C2), `specs/api-contracts.md`, ADR-0008

## User story
Là người nhập liệu, tôi muốn AI viết bản nháp tiểu sử từ dữ liệu có sẵn để đỡ công nhập tay.

## Tiêu chí chấp nhận
- [x] Sinh bản nháp từ các trường hồ sơ, cha mẹ, vợ chồng, các con và tiểu sử có sẵn, văn phong tự nhiên (chưa có "sự kiện cuộc đời": bảng life-events chưa làm)
- [x] Không bịa thông tin không có trong dữ liệu: model chỉ nhận bộ dữ kiện JSON, prompt cấm suy diễn; `checkDraft` đánh dấu năm/tên lạ để người dùng xem lại
- [x] Người dùng sửa rồi mới lưu; lưu qua `PATCH` person (Editor sẽ tự qua luồng duyệt khi có LMS-011; hiện chỉ Admin)
- [x] Tiểu sử có phần do AI viết được **gắn nhãn "AI tạo"** trên hồ sơ cho tới khi người duyệt xác nhận (nhận xét tiến độ, mục 5)
- [x] Chế độ **phả ký**: đoạn ngắn theo lối gia phả truyền thống (tên húy/tự nếu có, con thứ mấy của ai, vợ/chồng, các con, ngày giỗ, nơi an táng), chỉ dùng dữ liệu có sẵn
- [x] Chỉ chạy khi gia phả đã bật AI; người còn sống mà gia phả không chia sẻ chi tiết thì AI chỉ thấy phần đã ẩn (LMS-023, ADR-0008)
- [x] Đánh giá: 13 bản nháp trên 12 hồ sơ mẫu, đếm câu sai và chấm văn phong 1–5, ghi `docs/ai/eval-results/2026-11-28-biography-gemini-3.5-flash.md`
- [ ] Đạt mục tiêu 0 câu bịa: lần cuối còn 2/13 bản có một câu suy diễn nhỏ ("sinh tại" lấy từ quê quán, "con nuôi thứ 3"), cả 13 bản do model dự phòng viết. Chạy lại `npm run ai:biography-eval` khi `gemini-3.5-flash` có quota

## Phân việc
### AI – Nhật
- Prompt template, endpoint `biography/generate` trong module `ai`
- Nút "AI viết tiểu sử" trên trang hồ sơ → xem trước → chỉnh sửa → lưu
- Bộ ≥ 10 hồ sơ mẫu để so sánh chất lượng prompt

## Ghi chú kỹ thuật
- Dùng chung LLM client và cơ chế chống bịa với chatbot (LMS-016), cổng đồng ý và `snapshotForAi` (LMS-023).
- Kiểm tra chống bịa tự động: mọi năm, địa danh, tên người trong bản nháp phải có trong dữ liệu đầu vào; nếu không thì đánh dấu để người dùng xem lại.
- Trang hồ sơ thuộc phần của Quân: thêm nút qua component riêng trong `features/biography/`, Quân review PR.
- Code: backend `modules/ai/biography.ts` (`biographyFacts`, prompt, `checkDraft`, `generateBiographyText`), `biography.service.ts`, `biography.controller.ts`, `cli/biography-eval.ts`; cột `Person.biographyAiGenerated` (migration `20261129090000_person_biography_ai`). Frontend `features/biography/` (`BiographyAi.tsx`: nút, hộp thoại, nhãn "AI tạo"), gắn vào mục "Tiểu sử và ghi chú" của `PersonDetailPage.tsx` và thanh bên `PersonSidebar.tsx`.
- Test: `biography.test.ts` (19), `ai-privacy.test.ts` thêm trường bị ẩn, `features/biography/warnings.test.ts`.
- Kiểm thử 2026-11-29 (DB Docker, Gemini thật, Playwright): Viewer gọi API → 403, kiểu sai → 400, người không có → 404. Admin mở hồ sơ ông Lê Đình Dũng → nút "AI viết tiểu sử" → chọn Phả ký → bản nháp sau 13 s → sửa tay → Lưu → hiện nhãn "AI tạo · chưa kiểm tra", API có `biographyAiGenerated = true`. Viewer thấy nhãn (cả ở thanh bên trang cây), không thấy nút AI hay nút xác nhận. Admin xác nhận → nhãn mất. Đang chỉnh sửa hồ sơ thì ẩn nút. Hộp thoại không làm tràn ngang ở 390 px (trang hồ sơ vốn tràn do breadcrumb, giống trang Dòng thời gian). Không có lỗi JS. Đã trả tiểu sử gốc sau khi thử.
- Model chính `gemini-3.5-flash` hay treo khi gọi không stream: quá hạn thì chuyển ngay sang model dự phòng thay vì thử lại 3 lần (lần đầu mất 94 s).

## Gộp vào extended-features (2026-12-02)

Extended-features đã có "AI viết giúp" cho ô tiểu sử (Task 15–16 của Sơn): soạn từ dữ liệu gia phả theo quyền xem, viết lại, rút gọn, sửa chính tả. Giữ luồng đó, thêm phần LMS-015 còn thiếu thay vì mang `biography.service.ts` sang:

- Kiểu **phả ký**: `style: "PHA_KY"` trong `AiAssistRequest`, mục "Soạn mục phả ký" trong menu AI viết giúp của ô tiểu sử.
- **Cảnh báo năm/tên lạ**: `biography-check.ts` (`checkDraft` cũ, so với dữ liệu gia phả + thông tin trên trang + nội dung hiện có), trả `warnings` và `detailsHidden`; giao diện hiện "Cần kiểm tra: …".
- **Nhãn "AI tạo"**: cột `Person.biographyAiGenerated` (migration giữ nguyên tên `20261129090000_person_biography_ai`), đi qua bản nháp (`PROFILE_FIELDS`, `normalizeProfileChanges`) và ghi khi xuất bản/duyệt; hồ sơ của chính mình ghi thẳng vào các Person đã liên kết. Hiện trên trang hồ sơ và thanh bên trang cây; lịch sử thay đổi có nhãn "Nhãn AI tạo của tiểu sử".
- "Admin xác nhận" → **người sửa được hồ sơ** (chính chủ nếu đã liên kết, không thì trưởng họ / người quản lý nhánh) bấm "Xác nhận đã kiểm tra". Tài khoản cần duyệt thì xác nhận vào hàng chờ, trưởng họ duyệt.
- Chưa chuyển: `ai:biography-eval` (viết cho `biography.ts` cũ), hạn mức riêng `AI_DAILY_BIOGRAPHY_LIMIT` (giờ dùng chung hạn mức hỏi AI). Tạo người mới bằng bản AI chưa gắn nhãn (AI viết tiểu sử cần hồ sơ đã có).
- Test: `assist.test.ts` (phả ký, cảnh báo, detailsHidden), `biography-check.test.ts`, `profile/biography-ai-flag.test.ts`. Chưa kiểm thử lại trên DB thật và trình duyệt sau khi gộp.

# ADR-0008: Đồng ý gửi dữ liệu sang AI và ẩn chi tiết người còn sống

- **Trạng thái:** Proposed
- **Ngày:** 2026-11-28
- **Task:** LMS-023
- **Cập nhật 2026-12-02:** chuyển sang mô hình quyền OWNER/MEMBER/GUEST và chatbot của nhánh extended-features (xem mục "Cập nhật" cuối file).

## Bối cảnh

- Nhận xét tiến độ đồ án (mục 1.9 và mục 5) yêu cầu: dữ liệu người còn sống mặc định riêng tư, **phải có sự đồng ý trước khi gửi dữ liệu sang dịch vụ AI**, nội dung AI tạo phải được gắn nhãn và duyệt.
- Chatbot (ADR-0004, ADR-0005) đang gửi kết quả tool lên Gemini cho mọi gia phả, không hỏi ai. Kết quả tool gồm tên, ngày sinh, nghề nghiệp, nơi ở, tiểu sử của cả người còn sống, và văn bản tiểu sử được embed bằng Gemini.
- ADR-0005 đã ghi rủi ro: free tier của Gemini có thể dùng dữ liệu để cải thiện sản phẩm, "trước khi demo bằng dữ liệu gia đình thật thì phải chuyển sang gói trả phí hoặc xin đồng ý".
- Luật Bảo vệ dữ liệu cá nhân (Nghị định 13/2023/NĐ-CP) yêu cầu chủ thể dữ liệu đồng ý trước khi xử lý và chuyển dữ liệu cho bên thứ ba.

## Quyết định

1. **AI tắt theo mặc định cho từng gia phả.** Trưởng họ (`OWNER`) bật trên trang Hỏi đáp AI sau khi đọc dữ liệu nào được gửi. Lưu `FamilyTree.aiEnabledAt` và `aiEnabledById` làm bằng chứng đồng ý. Gia phả chưa bật thì mọi API AI trả `403 AI_CONSENT_REQUIRED` **trước khi** tải dữ liệu hay gọi Gemini, và không trừ hạn mức.
2. **Ẩn chi tiết người còn sống theo mặc định** (`aiShareLivingDetails = false`). Với người chưa mất, trước khi dữ liệu vào bất kỳ tool nào:
   - bỏ nghề nghiệp, tiểu sử, nơi sinh, chức danh, số điện thoại, email, địa chỉ, ghi chú;
   - rút ngày sinh về năm (bỏ tháng, ngày);
   - giữ tên, giới tính, năm sinh, quê quán và quan hệ, đủ cho câu hỏi quan hệ, xưng hô và thống kê.

   Ngoại lệ: hồ sơ của **chính người đang hỏi** giữ nguyên, vì họ tự hỏi về mình.
3. **Ẩn ở tầng dữ liệu, không ở prompt.** `snapshotForAi()` (`ai-privacy.ts`) chạy trên snapshot trước khi dựng `FamilyGraph`, nên tool, kết quả `search_content` và văn bản đem embed đều chỉ thấy bản đã ẩn. Prompt chỉ thêm một luật để model nói "thông tin được ẩn theo cài đặt riêng tư" thay vì "gia phả chưa có".
4. **Liên hệ và ghi chú** (số điện thoại, email, địa chỉ, ghi chú) chỉ tới AI khi đủ cả ba điều kiện: trưởng họ đã chọn chia sẻ chi tiết người còn sống (hoặc người đó đã mất, hoặc là chính người hỏi), **và** người hỏi được xem trường đó theo cài đặt Riêng tư của hồ sơ (`access/person-privacy`). Nhóm máu, mã định danh không có trong ảnh chụp, không bao giờ gửi.
5. **Rút lại đồng ý:** trưởng họ tắt AI thì xóa `PersonEmbedding` của mọi người trong gia phả (dữ liệu dẫn xuất từ văn bản đã gửi đi).
6. Mọi tính năng AI đọc dữ liệu một gia phả phải đi qua cùng cổng đồng ý (`ChatService.requireAiEnabled`) và `snapshotForAi`: chatbot, AI viết giúp khi đọc dữ liệu người / dòng họ / sự kiện (gồm tiểu sử LMS-015), tóm tắt nhánh, đọc ảnh/PDF gia phả để nhập người; sau này gợi ý câu hỏi LMS-024, chép lời kể LMS-025…

## Các phương án đã cân nhắc

- **Đồng ý theo từng người** (mỗi thành viên tự cho phép gửi hồ sơ của mình): đúng tinh thần luật hơn, nhưng phần lớn người trong gia phả không có tài khoản (đã mất, trẻ em, người lớn tuổi). Để lại cho phần phân quyền theo chi (mục 1.8), có thể thêm cờ riêng từng hồ sơ sau.
- **Ẩn hết người còn sống, chỉ dùng mã thay tên:** chatbot không trả lời được "Bác Phúc là gì của tôi?", mất giá trị chính của C1.
- **Chỉ ghi điều khoản trong trang đăng ký:** không có bằng chứng ai đồng ý cho gia phả nào, không rút lại được.
- **Chuyển sang gói Gemini trả phí:** giảm rủi ro dùng dữ liệu để huấn luyện, nhưng không thay được bước đồng ý. Vẫn nên làm trước khi dùng dữ liệu thật.

## Hệ quả

- (+) Trả lời được câu hỏi của hội đồng: dữ liệu gì đi ra ngoài, ai cho phép, lúc nào, tắt thế nào.
- (+) Mặc định an toàn: gia phả mới hoặc gia phả có sẵn đều chưa gửi gì cho tới khi trưởng họ bật.
- (−) Câu hỏi về nghề nghiệp, nơi ở của người còn sống ("Ai làm bác sĩ?") không trả lời được khi để mặc định. Dữ liệu mẫu (hư cấu) bật `aiShareLivingDetails` để `ai:eval` giữ nguyên.
- (−) Một người thuộc nhiều gia phả có cài đặt khác nhau thì embedding bị tạo lại khi đổi gia phả hỏi (hash văn bản đổi). Chấp nhận được vì hiếm.
- (!) Migration `20261128090000_ai_privacy_consent`: gia phả có sẵn trên máy chủ sẽ tắt AI cho tới khi trưởng họ bật. Chạy lại `npm run db:seed` để bật cho dữ liệu mẫu.

## Cập nhật 2026-12-02: gộp nhánh extended-features

Nhánh extended-features đổi vai trò trong gia phả thành `OWNER` (trưởng họ, duy nhất) / `MEMBER` / `GUEST` kèm quyền quản lý nhánh, và viết lại chatbot (lịch sử hội thoại, nhiều tool hơn, AI viết giúp, đọc ảnh gia phả). Khi gộp:

- "Admin bật/tắt AI" thành **chỉ `OWNER`** (`403 AI_SETTINGS_FORBIDDEN` với người khác). Mỗi lần đổi ghi nhật ký `AI_SETTINGS_UPDATED`.
- Ảnh chụp của chatbot mới có thêm số điện thoại, email, địa chỉ, ghi chú và đã lọc theo cài đặt Riêng tư của từng hồ sơ. Mục 4 sửa lại cho khớp: không cấm hẳn các trường này nữa mà xếp vào nhóm bị ẩn với người còn sống ở chế độ mặc định.
- Cổng đồng ý áp dụng cho mọi tính năng AI đọc dữ liệu gia phả (mục 6). AI viết giúp cho các ô không gắn với gia phả nào (chỉ gửi chữ người dùng đang gõ) không qua cổng vì không có gia phả để kiểm.

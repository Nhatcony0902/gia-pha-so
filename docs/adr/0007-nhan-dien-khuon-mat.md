# ADR-0007: Nhận diện khuôn mặt bằng dịch vụ InsightFace riêng

Trạng thái: đã chấp nhận (12/2026). Số 0004–0006 đã được dùng trong comment của code (chatbot, Gemini, ảnh gửi kèm câu hỏi).

## Bối cảnh

Cần tìm khuôn mặt trong ảnh của gia phả, gom ảnh theo từng người trong cây (như mục "Người" của Google Photos), và cho chatbot trả lời "đây là ai" khi người dùng gửi ảnh.

Gemini không làm được việc này: không trả embedding khuôn mặt, không đảm bảo cùng một người cho kết quả giống nhau giữa các ảnh, và hạn mức free tier dành cho chatbot. Google cũng không có API so khớp khuôn mặt.

## Quyết định

- **Dịch vụ Python riêng** `src/face-service` (FastAPI + InsightFace, bộ model `buffalo_l`, ONNX Runtime CPU) chạy trong Docker. `POST /detect` nhận bytes ảnh, trả khung mặt (tỉ lệ 0..1), điểm phát hiện và embedding 512 chiều đã chuẩn hóa. Dịch vụ không tự tải ảnh: backend tải (chỉ từ Cloudinary, Wikimedia) và gửi bytes, nên dịch vụ không cần ra Internet.
- **Embedding lưu trong PostgreSQL** (pgvector, cột `vector(512)` của `FaceDetection`), theo cặp (ảnh, gia phả). Không dùng index HNSW: so khớp luôn lọc theo gia phả và chỉ trên mặt đã xác nhận, quét tuần tự chính xác hơn và đủ nhanh ở quy mô một dòng họ.
- **Nhóm là một người trong cây.** Một mặt thuộc tối đa một người; trong một ảnh mỗi người tối đa một mặt.
- **Không tự gắn người.** Chỉ mặt trưởng họ xác nhận làm mẫu. Từ ngưỡng gợi ý (mặc định 0,35) thì gợi ý người giống nhất, thấp hơn là chưa xác định; cả hai đều chờ trưởng họ xác nhận. Ngưỡng chọn bằng `npm run faces:eval` trên 81 ảnh có đáp án: không gợi ý sai lần nào, tìm được 48/50 người; mặt người lạ giống mẫu nhất chỉ đạt 0,29. Ngưỡng chắc chắn (0,50, hơn người thứ hai ít nhất 0,05) chỉ dùng để chatbot nói "là" thay cho "có thể là".
- **Gom nhóm lúc đọc:** các mặt chưa xác nhận giống nhau (từ 0,45) hoặc cùng được gợi ý một người thành một nhóm, để trưởng họ xác nhận một lần.
- **Luôn bật**, chỉ ảnh mới, chỉ ảnh công khai trong gia phả (kho, sự kiện, hồ sơ đang hiện), qua hàng đợi `FaceJob` và worker trong tiến trình API (mẫu `MailOutbox`). Không quét lại ảnh cũ. Không có cấu hình theo gia phả; thiếu `FACE_SERVICE_URL` thì tắt cho cả máy chủ.
- **Quyền:** mọi người xem được gia phả xem được các nhóm khuôn mặt; chỉ trưởng họ xác nhận, bỏ gợi ý, bỏ qua, bỏ ảnh khỏi người đã xác nhận. Bỏ ảnh đưa mặt về chưa duyệt và so khớp lại ngay với các mẫu còn lại (có thể lại được gợi ý người cũ, nhưng không tự xác nhận). Mọi truy vấn đọc lọc theo quyền xem tư liệu của kho.
- **Chatbot:** tool `identify_face` không tham số (ảnh lấy từ câu hỏi, model không truyền ảnh). Embedding của ảnh hỏi chỉ nằm trong bộ nhớ. Ảnh minh họa (mặt đã xác nhận) đi kênh riêng (`photos` của sự kiện `done`), không qua model; lịch sử chỉ lưu `{ assetId, personId }` và tính lại quyền xem khi mở lại.

## Hệ quả

- Thêm một container (~2,7 GB) và một biến `FACE_SERVICE_URL`. Thiếu thì tính năng tắt, phần còn lại chạy bình thường.
- CPU mất khoảng 0,3–1 giây mỗi ảnh; chạy nền nên không làm chậm việc tải ảnh.
- Model `buffalo_l` chỉ cho dùng phi thương mại (mã nguồn InsightFace dùng giấy phép MIT).
- Trưởng họ phải xác nhận mọi khuôn mặt; ứng dụng chỉ gợi ý và gom nhóm để việc này nhanh hơn.

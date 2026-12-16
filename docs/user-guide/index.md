# Hướng dẫn sử dụng Gia Phả Số

Mỗi bài hướng dẫn một việc. Chatbot "Hỏi đáp AI" đọc các bài này (công cụ `get_help`) để trả lời câu hỏi về cách dùng ứng dụng.

Cách thêm bài mới:

1. Tạo file `.md` trong thư mục này, đầu file có phần mô tả:
   ```
   ---
   id: ten-file-khong-duoi
   title: Tiêu đề bài
   keywords: [từ khóa, người dùng hay gõ, khi hỏi]
   roles: [OWNER, MEMBER, GUEST]
   page: /trees/{treeId}/overview
   ---
   ```
   - `id` trùng tên file (không có `.md`).
   - `roles`: vai trò làm được việc chính trong bài. OWNER là trưởng họ, MEMBER là thành viên đã liên kết hồ sơ, GUEST là khách chưa liên kết hồ sơ, ADMIN là quản trị viên hệ thống. Quyền chi tiết hơn (quản lý nhánh, tạo sự kiện…) ghi trong mục "Ai làm được" của bài.
   - `page` (không bắt buộc): trang chính của việc này. `{treeId}` được thay bằng gia phả đang mở.
2. Thêm một dòng vào mục lục dưới đây: `- [Tiêu đề](ten-file.md): tóm tắt một câu.`
3. Chạy `npm test` trong `src/backend`: test báo lỗi nếu bài thiếu trong mục lục, mục lục trỏ tới file không có, hoặc bài quá dài.

## Tài khoản

- [Tài khoản: đăng ký, đăng nhập, quên mật khẩu](tai-khoan.md): tạo tài khoản bằng email hoặc Google, xác thực email, lấy lại mật khẩu, đăng xuất.
- [Thông tin cá nhân và hồ sơ đã liên kết](thong-tin-ca-nhan.md): sửa thông tin của mình một lần cho mọi gia phả, xem các gia phả mình tham gia, gỡ liên kết hồ sơ.
- [Thông báo](thong-bao.md): chuông thông báo, đọc và tìm thông báo về lời mời, sự kiện, thay đổi trong gia phả.
- [Cài đặt: theme màu, đổi mật khẩu, xóa tài khoản](cai-dat.md): chọn theme màu đi theo tài khoản, đổi mật khẩu khi đang đăng nhập và đăng xuất các thiết bị khác, tự xóa tài khoản vĩnh viễn.

## Gia phả

- [Tạo gia phả và chuyển giữa các gia phả](tao-gia-pha.md): tạo dòng họ mới, xem danh sách gia phả, chọn gia phả đang làm việc.
- [Trang Tổng quan: thông tin dòng họ, thống kê, xóa gia phả](tong-quan.md): sửa tên, quê gốc, vị trí, giới thiệu, nguồn gốc, quy ước dòng họ; xem số liệu và ngày giỗ sắp tới; rời hoặc xóa gia phả.
- [Xem cây gia phả](cay-gia-pha.md): tìm người, lọc, đổi kiểu sơ đồ, màu sắc, góc nhìn của tôi, thu gọn nhánh, xuất ảnh sơ đồ.
- [Bảng Thành viên và Quan hệ](danh-sach.md): xem gia phả dạng bảng, chọn cột, lọc, sắp xếp, xuất Excel, mã số thành viên.
- [Quy tắc gia phả](quy-tac.md): các quy tắc kiểm tra dữ liệu (tuổi thọ, khoảng cách tuổi bố mẹ và con…) và mức Áp dụng, Cảnh báo, Tắt.
- [Cách xưng hô](cach-xung-ho.md): đổi từ gọi (bố/mẹ, ba/má…) cho tài khoản của mình, tạo bộ xưng hô riêng.

## Thành viên trong cây

- [Thêm thành viên và quan hệ](them-thanh-vien.md): thêm con, vợ/chồng, bố/mẹ; nhờ AI đọc người từ ảnh, PDF gia phả rồi lưu vào cây; nối quan hệ giữa hai người có sẵn.
- [Xem hồ sơ một người](xem-ho-so.md): cách mở hồ sơ, các phần của trang (thông tin, người thân, cách bạn gọi, ảnh, lịch sử thay đổi), mỗi vai trò thấy gì.
- [Sửa hồ sơ, Riêng tư và Công khai, ngày mất và ngày giỗ](sua-ho-so.md): sửa thông tin một người, ẩn từng trường, nhập ngày mất âm lịch, ảnh và tài liệu của hồ sơ.
- [Xóa thành viên hoặc quan hệ](xoa-thanh-vien.md): xóa một người hay một quan hệ, xử lý những người bị tách khỏi cây.
- [Bản nháp, xuất bản và trưởng họ duyệt](ban-nhap.md): thay đổi vào bản nháp trước, xem Bản gốc/Bản nháp, xuất bản hoặc gửi duyệt, xung đột, trưởng họ duyệt hay từ chối.

## Mời và phân quyền

- [Mời người thân vào gia phả](moi-thanh-vien.md): gửi lời mời qua email, liên kết với hồ sơ, chấp nhận hoặc từ chối lời mời.
- [Vai trò và phân quyền](phan-quyen.md): trưởng họ, thành viên, khách; quản lý nhánh; chế độ cần trưởng họ duyệt; quyền tạo sự kiện và đóng góp kho; gỡ khỏi gia phả; lịch sử phân quyền.
- [Lịch sử thay đổi gia phả](lich-su-thay-doi.md): ai thêm, sửa, xóa thành viên và quan hệ, khi nào, giá trị trước và sau.
- [Công khai hoặc riêng tư gia phả](cong-khai.md): cho người ngoài xem (chỉ xem) tổng quan, cây, thành viên, quan hệ, dòng thời gian và kho lưu trữ qua đường dẫn, hoặc chỉ thành viên xem.

## Sự kiện, tư liệu, cuốn gia phả

- [Dòng thời gian và sự kiện](su-kien.md): xem lịch, tạo sự kiện (giỗ họ, họp mặt…), mời người tham gia, tải ảnh sự kiện.
- [Bình luận và cảm xúc trong sự kiện](binh-luan-su-kien.md): viết và trả lời bình luận, nhắc tên thành viên, đính kèm ảnh và tệp, bày tỏ cảm xúc, xóa bình luận.
- [Kho lưu trữ và album](kho-luu-tru.md): tải ảnh, video, tài liệu, liên kết; tìm, lọc, tải về; tạo và chuyển album; dung lượng và định dạng tệp; ai sửa, xóa được tư liệu.
- [Nhận diện khuôn mặt trong ảnh](nhan-dien-khuon-mat.md): khuôn mặt chưa xác định và đã xác nhận trong Kho lưu trữ, trưởng họ xác nhận khuôn mặt của từng người, ảnh có người này, hỏi chatbot "đây là ai".
- [Xuất cuốn gia phả (PDF)](xuat-gia-pha.md): tạo cuốn gia phả in được, chọn khổ giấy và các phần, tải các bản đã tạo.

## Trợ lý AI

- [Hỏi đáp AI](hoi-dap-ai.md): hỏi về dòng họ, gửi kèm ảnh hoặc tệp PDF, Word, TXT, lịch sử trò chuyện, giới hạn câu hỏi mỗi ngày.

## Quản trị hệ thống

- [Trang quản trị hệ thống](quan-tri.md): dành cho quản trị viên: số liệu toàn hệ thống, khóa và mở khóa tài khoản, gia phả, cấp và thu hồi quyền quản trị viên, nhật ký hệ thống.

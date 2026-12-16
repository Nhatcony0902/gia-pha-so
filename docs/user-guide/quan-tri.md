---
id: quan-tri
title: Trang quản trị hệ thống
keywords: [quản trị, quản trị viên, quản trị hệ thống, trang quản trị, khóa tài khoản, mở khóa tài khoản, tài khoản bị khóa, khóa gia phả, mở khóa gia phả, gia phả bị khóa, cấp quyền quản trị, thu hồi quyền quản trị, nhật ký hệ thống, số liệu hệ thống, admin]
roles: [ADMIN]
page: /admin
---
# Trang quản trị hệ thống

## Ai làm được
Chỉ quản trị viên hệ thống. Đây là vai trò của tài khoản, tách riêng với vai trò trong gia phả (trưởng họ, thành viên, khách). Quản trị viên đầu tiên được tạo khi khởi tạo hệ thống. Sau đó quản trị viên cấp và thu hồi quyền cho nhau.

Người khác không thấy nhóm **Quản trị hệ thống** trên menu. Gõ đường dẫn /admin thì thấy trang "Không tìm thấy trang".

## Menu
Nhóm **Quản trị hệ thống** gồm **Tổng quan hệ thống**, **Người dùng**, **Quản lý gia phả**, **Nhật ký hệ thống**.

## Tổng quan hệ thống
- Thẻ số liệu: **Người trong các gia phả**, **Tư liệu đã tải lên** (dung lượng, số tư liệu), **Câu hỏi AI hôm nay** (kèm số câu trong 30 ngày), **Câu trả lời AI lỗi (30 ngày)**, **Đánh giá câu trả lời AI (30 ngày)** (tỉ lệ hữu ích), **Nhận diện khuôn mặt** (số ảnh chờ, ảnh lỗi).
- Biểu đồ tròn: **Tài khoản theo trạng thái**, **Gia phả theo trạng thái** (riêng tư, công khai, bị khóa), **Dung lượng theo loại** (ảnh, video, tài liệu, liên kết).
- **Xu hướng**: **Tài khoản mới**, **Gia phả mới**, **Câu trả lời AI** (thành công, lỗi, bị dừng), **Dung lượng tải lên**. Chọn khoảng: **7 ngày**, **30 ngày** (theo ngày), **3 tháng** (theo tuần), **12 tháng** (theo tháng), **Tất cả** (theo năm).

## Người dùng
Tìm theo email hoặc tên, lọc **Mọi trạng thái**, **Đang hoạt động**, **Đang bị khóa**. Mỗi trang 50 dòng. Cột: **Tài khoản**, **Trạng thái** (tài khoản bị khóa hiện thời điểm và lý do), **Vai trò** (**Quản trị viên** hoặc **Người dùng**), **Gia phả** (số sở hữu, số tham gia), **Hoạt động gần nhất**, **Ngày tạo**, **Đăng nhập** (Mật khẩu, Google), **Thao tác**.

Nút ở cột **Thao tác**:
- Tài khoản thường đang hoạt động: **Khóa** và **Cấp quản trị**.
- Tài khoản đang bị khóa: **Mở khóa**.
- Quản trị viên khác: **Thu hồi quản trị**.
- Dòng của bạn (nhãn **Bạn**): không có nút. Bạn không tự khóa, mở khóa hay đổi vai trò của mình.

Quy tắc:
- Không khóa được quản trị viên. Muốn khóa thì thu hồi quyền trước.
- Không cấp quyền cho tài khoản đang bị khóa. Mở khóa trước.
- Hệ thống phải còn ít nhất một quản trị viên.

Khóa tài khoản: người đó bị đăng xuất trên mọi thiết bị, không đăng nhập được (kể cả bằng Google). Khi đăng nhập, họ thấy "Tài khoản của bạn đang bị quản trị viên tạm khóa. Vui lòng kiểm tra email để biết lý do." Dữ liệu và các gia phả của họ giữ nguyên.

Cấp quyền: người đó vào được trang quản trị nhưng không xem được nội dung gia phả. Thu hồi quyền có hiệu lực ngay; tài khoản và gia phả của họ vẫn dùng bình thường.

## Quản lý gia phả
Tìm theo tên gia phả, tên hoặc email trưởng họ. Lọc trạng thái (**Mọi trạng thái**, **Đang hoạt động**, **Đang bị khóa**) và chế độ xem (**Công khai và riêng tư**, **Công khai**, **Riêng tư**). Cột: **Gia phả**, **Trưởng họ**, **Trạng thái**, **Dữ liệu** (số người, tài khoản, tư liệu, dung lượng), **Ngày tạo**, **Thao tác** (**Khóa** hoặc **Mở khóa**). Tên gia phả công khai đang hoạt động là liên kết mở trang công khai.

Khi gia phả bị khóa:
- Không ai mở hay sửa được, kể cả trưởng họ và người xem trang công khai. Mở gia phả thì thấy "Gia phả đang bị tạm khóa".
- Gia phả vẫn có trong danh sách của thành viên, kèm nhãn **Đang bị tạm khóa**.
- Không nhận lời mời vào gia phả đó được.
- Ngừng gửi nhắc sinh nhật, ngày giỗ của gia phả đó.
- Dữ liệu giữ nguyên. Mở khóa thì mọi người dùng lại như trước.

## Hộp lý do
Mọi thao tác khóa, mở khóa, cấp, thu hồi quyền đều mở hộp nhập **Lý do** (bắt buộc, 10 đến 500 ký tự). Bấm nút xác nhận hoặc **Hủy**. Lý do được ghi vào nhật ký và gửi kèm thông báo trong ứng dụng và email:
- Tài khoản: gửi cho chính người đó.
- Gia phả: chỉ gửi cho trưởng họ. Thành viên khác không nhận.

## Nhật ký hệ thống
Ghi các việc: **Khóa tài khoản**, **Mở khóa tài khoản**, **Cấp quyền quản trị viên**, **Thu hồi quyền quản trị viên**, **Khóa gia phả**, **Mở khóa gia phả**, **Tài khoản tự xóa**. Không ghi thay đổi bên trong gia phả.

Lọc theo hành động và khoảng ngày (**Từ**, **đến**), bấm **Xóa bộ lọc** để bỏ lọc. Cột: **Thời gian**, **Hành động**, **Người thực hiện**, **Đối tượng**, **Lý do**. Chưa có chức năng xuất nhật ký.

## Lưu ý
- Quản trị viên không xóa được tài khoản hay gia phả của người khác, chỉ khóa.
- Quản trị viên chỉ thấy số liệu (tên, trưởng họ, số lượng, dung lượng), không mở được nội dung gia phả nếu không phải thành viên.
- Tài khoản quản trị viên không tự xóa được.

---
id: ban-nhap
title: Bản nháp, xuất bản và trưởng họ duyệt
keywords: [bản nháp, bản gốc, xuất bản, ghi vào gia phả, gửi duyệt, chờ duyệt, trưởng họ duyệt, duyệt thay đổi, từ chối, rút lại, hủy bản nháp, xung đột, không còn ghi được, yêu cầu chỉnh sửa, chế độ cần duyệt, thay đổi chưa hiện, sửa rồi mà không thấy]
roles: [OWNER, MEMBER]
page: /trees/{treeId}/tree
---
# Bản nháp, xuất bản và trưởng họ duyệt

## Mọi thay đổi vào bản nháp trước
Thêm, sửa, xóa người và quan hệ (kể cả nhập từ ảnh, PDF) không ghi thẳng vào gia phả mà vào **bản nháp** của riêng bạn. Người khác chưa thấy gì cho tới khi bản nháp được ghi vào gia phả. Mỗi tài khoản có một bản nháp cho mỗi gia phả, gồm nhiều thay đổi.

Không cần bản nháp: sửa hồ sơ của chính mình (đã liên kết tài khoản), phần **Ảnh và tài liệu** của hồ sơ, sự kiện, kho lưu trữ, phân quyền và lời mời.

## Xem bản nháp
Ở trang **Cây gia phả**, **Thành viên** và **Quan hệ**, thanh phía trên có nút **Bản gốc** / **Bản nháp**:
- **Bản gốc**: gia phả hiện tại.
- **Bản nháp**: gia phả khi đã cộng các thay đổi của bạn. Người và quan hệ có nhãn **Mới**, **Đã sửa** hoặc **Sẽ xóa**; hồ sơ đã sửa hiện giá trị cũ bên cạnh.

Bấm **Xem thay đổi** để xem danh sách. Bấm dấu × ở một dòng để bỏ riêng thay đổi đó. **Hủy bản nháp** bỏ tất cả.

Người mới thêm trong bản nháp chưa có mã số và chưa tải ảnh được. Sơ đồ hình quạt và tròn đồng tâm không hiện nhãn thay đổi.

## Ghi vào gia phả
- Tài khoản bình thường (kể cả trưởng họ): bấm **Xuất bản**, ghi chú nếu muốn, rồi bấm **Ghi N thay đổi vào gia phả**.
- Tài khoản đang ở **chế độ cần trưởng họ duyệt**: bấm **Gửi duyệt**. Bản nháp bị khóa và hiện **Đang chờ trưởng họ duyệt**. Muốn sửa tiếp thì bấm **Rút lại để sửa**.

Ứng dụng kiểm tra lại cả bản nháp theo **Quy tắc gia phả** trước khi ghi. Mức Cảnh báo thì hỏi lại, mức Áp dụng thì không ghi được.

## Xung đột với người khác
Trong lúc bạn soạn, người khác có thể đã ghi thay đổi vào gia phả:
- **Xung đột**: người khác đã sửa cùng trường. Bảng so sánh hiện **Lúc soạn**, **Hiện tại** và **Đề xuất**. Khi ghi, ứng dụng hỏi **Vẫn ghi đè** hay **Quay lại xem**.
- **Lỗi** (không còn ghi được): ví dụ người đó đã bị xóa. Phải bỏ các thay đổi này (nút **Bỏ N thay đổi không còn ghi được**) mới ghi được phần còn lại.

## Trưởng họ duyệt
Trưởng họ mở **Yêu cầu chỉnh sửa** trên menu (có thông báo khi có yêu cầu mới; mục menu hiện số yêu cầu đang chờ duyệt). Các yêu cầu nằm ở đầu trang, phía trên lịch sử thay đổi, mỗi yêu cầu hiện luôn người gửi, ghi chú, danh sách thay đổi (giá trị trước → sau) và nút duyệt. Bấm tên người để mở hồ sơ. Nếu nhiều bản nháp cùng sửa một người, ứng dụng ghi "Còn N bản nháp khác cùng sửa". Bấm biểu tượng dấu tích (**Duyệt**) cạnh tên người gửi rồi xác nhận, hoặc dấu ✕ (**Từ chối**) rồi nhập lý do (không bắt buộc) trong hộp xác nhận. Trưởng họ duyệt hoặc từ chối cả bản nháp, không chọn từng thay đổi.

Yêu cầu giao, thu hồi nhánh, bật/tắt chế độ duyệt và lời mời liên kết tài khoản không nằm ở đây mà ở thẻ **Yêu cầu phân quyền** đầu trang **Phân quyền & liên kết**.

Bị từ chối thì bản nháp trở lại cho người gửi, kèm lý do, để sửa rồi gửi lại. Thay đổi đã duyệt hiện trong **Lịch sử thay đổi** với dòng "Trưởng họ … đã duyệt thay đổi của …".

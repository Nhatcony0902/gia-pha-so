---
id: cong-khai
title: Công khai hoặc riêng tư gia phả
keywords: [công khai, riêng tư, chế độ xem, chia sẻ đường dẫn, link công khai, sao chép đường dẫn, người ngoài xem, không cần đăng nhập, trang công khai, ẩn gia phả, chỉ xem]
roles: [OWNER]
page: /trees/{treeId}/permissions
---
# Công khai hoặc riêng tư gia phả

## Ai làm được
Chỉ **Trưởng họ**. Người khác không thấy phần chọn chế độ xem.

## Hai chế độ
- **Riêng tư** (mặc định khi tạo gia phả): chỉ tài khoản trong gia phả xem được.
- **Công khai**: ai có đường dẫn cũng xem được, kể cả người chưa đăng nhập. Người ngoài chỉ xem, không sửa được gì.

## Đổi chế độ
1. Mở **Phân quyền** ở thanh menu bên trái, tab **Phân quyền**.
2. Ở đầu tab có hai thẻ **Riêng tư** và **Công khai**; thẻ đang dùng có dấu tích. Bấm thẻ còn lại.
3. Xác nhận ở hộp thoại "Công khai gia phả?" hoặc "Chuyển về riêng tư?".
4. Ứng dụng báo "Gia phả đã được công khai" hoặc "Gia phả đã chuyển về riêng tư".
5. Khi đã công khai, dưới hai thẻ hiện đường dẫn công khai (dạng `…/public/trees/…`). Bấm **Sao chép** để gửi cho người khác. Trình duyệt chặn sao chép thì bôi đen đường dẫn và sao chép thủ công.

Mở đường dẫn này là vào trang **Tổng quan** của gia phả. Khi gia phả đang công khai, đường dẫn thường của các trang xem (như `/trees/…/tree`) cũng mở được cho người ngoài.

Các thành viên khác nhận thông báo trong ứng dụng khi chế độ đổi. Việc đổi chế độ không ghi vào lịch sử phân quyền.

Chuyển về Riêng tư thì đường dẫn công khai ngừng hoạt động ngay. Người ngoài mở lại sẽ thấy gia phả không tồn tại; người chưa đăng nhập được đưa tới trang đăng nhập.

## Người ngoài thấy gì
Người ngoài (chưa đăng nhập, hoặc đã đăng nhập nhưng không phải thành viên) chỉ thấy các mục menu sau:
- **Tổng quan**, **Cây gia phả**, **Thành viên**, **Quan hệ**: chỉ các trường hồ sơ Công khai. Người còn sống chưa liên kết tài khoản chỉ hiện năm sinh. Email không hiện. Thẻ **Cuốn gia phả** ở trang Tổng quan bị ẩn.
- **Dòng thời gian**: sự kiện, ảnh không Riêng tư và bình luận. Không bày tỏ cảm xúc, không bình luận, không thấy khách mời.
- **Kho lưu trữ**: tư liệu không đánh dấu Riêng tư. Không có mục Khuôn mặt.
- Trang hồ sơ một người và trang chi tiết sự kiện, chỉ xem.

Người ngoài không thấy: Lịch sử thay đổi, Yêu cầu chỉnh sửa, Quy tắc gia phả, Xuất gia phả, Phân quyền, Hỏi đáp AI, bản nháp và mọi nút thêm, sửa, xóa, xuất Excel, xuất ảnh. Cài đặt sơ đồ của người chưa đăng nhập không được lưu.

Người chưa đăng nhập thấy nút **Đăng nhập** và **Đăng ký** ở thanh menu. Muốn người thân sửa được gia phả thì mời họ vào gia phả (bài "Mời người thân vào gia phả").

Trên trang chủ, gia phả đang công khai có biểu tượng quả địa cầu cạnh tên.

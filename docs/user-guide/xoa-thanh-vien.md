---
id: xoa-thanh-vien
title: Xóa thành viên hoặc quan hệ
keywords: [xóa thành viên, xóa người, xóa hồ sơ, xóa quan hệ, xóa nhầm, xóa cùng, giữ lại, tách nhánh, không xóa được]
roles: [OWNER, MEMBER]
page: /trees/{treeId}/members
---
# Xóa thành viên hoặc quan hệ

## Ai xóa được
- **Trưởng họ**: xóa được mọi người, trừ người đã liên kết với một tài khoản trong gia phả này.
- **Người quản lý nhánh**: xóa được người trong nhánh của mình, trừ người gốc của nhánh và người đã liên kết tài khoản.
- Người đã liên kết tài khoản không xóa được. Muốn xóa thì trưởng họ phải gỡ liên kết hồ sơ trước (trang **Phân quyền & liên kết**).

## Xóa một người
1. Chọn người trên cây rồi bấm **Xóa** ở bảng thông tin bên phải, hoặc mở hồ sơ rồi bấm **Xóa**.
2. Đọc hộp thoại **Xóa thành viên** và xác nhận.

Nếu xóa người này làm một số người khác không còn nối với cây (ví dụ con cháu chỉ nối qua người này), hộp thoại cho chọn:
- **Xóa và giữ lại họ**: những người đó vẫn ở lại thành một nhánh riêng.
- **Xóa cùng**: xóa luôn những người đó. Không chọn được nếu trong số họ có người đã liên kết tài khoản.

## Xóa một quan hệ
Bấm vào đường nối trên cây rồi chọn **Xóa** (hoặc **Xóa bố/mẹ**), hoặc bấm **Xóa** ở trang **Quan hệ**. Hộp thoại **Xóa quan hệ** cũng hỏi như trên nếu có người bị tách khỏi cây.

## Lưu ý
- Việc xóa vào bản nháp trước: người và quan hệ hiện nhãn **Sẽ xóa** ở chế độ **Bản nháp**, chỉ thật sự bị xóa khi bạn **Xuất bản** hoặc trưởng họ duyệt. Trước đó có thể bỏ thay đổi này khỏi bản nháp. Xem bài "Bản nháp, xuất bản và trưởng họ duyệt".
- Đã ghi vào gia phả thì không hoàn tác được. Hồ sơ có trong cả gia phả khác thì chỉ bị bỏ khỏi gia phả này.
- Mỗi lần xóa người hay quan hệ được ghi vào trang **Lịch sử thay đổi**.

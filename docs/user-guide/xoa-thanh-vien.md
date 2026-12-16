---
id: xoa-thanh-vien
title: Xóa thành viên hoặc quan hệ
keywords: [xóa thành viên, xóa người, xóa hồ sơ, xóa quan hệ, xóa nhầm, xóa cùng, giữ lại, tách nhánh, không xóa được, xóa bố, xóa mẹ, nút xóa không hiện]
roles: [OWNER, MEMBER]
page: /trees/{treeId}/members
---
# Xóa thành viên hoặc quan hệ

## Ai xóa được
- **Trưởng họ**: xóa được mọi người, trừ người đã liên kết với một tài khoản trong gia phả này.
- **Người quản lý nhánh**: xóa được người trong nhánh của mình (kể cả vợ/chồng), trừ người gốc của nhánh, người đã liên kết tài khoản, và dâu/rể còn bố mẹ trong cây (họ thuộc nhánh bên kia).
- Không có quyền xóa thì nút **Xóa** không hiện.
- Người đã liên kết tài khoản không xóa được, ứng dụng báo "Người này đã liên kết với một tài khoản. Hãy gỡ liên kết trước khi xóa". Trưởng họ gỡ ở trang **Phân quyền & liên kết**: bấm biểu tượng bút chì (**Chỉnh sửa quyền**) ở tài khoản đó, chọn **Gỡ liên kết hồ sơ**.

## Xóa một người
1. Chọn người trên cây (hoặc ở trang **Thành viên**) rồi bấm **Xóa** ở bảng thông tin bên phải, hoặc mở hồ sơ rồi bấm **Xóa**.
2. Hộp **Xóa thành viên** hỏi "Xóa … và các quan hệ liên quan?". Xác nhận để thêm việc xóa vào bản nháp.

Nếu xóa người này làm một số người khác không còn nối với cây (ví dụ con cháu chỉ nối qua người này), hộp thoại liệt kê họ và cho chọn:
- **Xóa và giữ lại họ**: những người đó vẫn ở lại thành một nhánh riêng, sau này nối lại bằng cách thêm quan hệ. Người quản lý nhánh có thể mất quyền quản lý họ vì họ không còn thuộc nhánh của mình (hộp thoại báo trước).
- **Xóa cùng**: xóa luôn những người đó. Không chọn được nếu trong số họ có người đã liên kết tài khoản.

## Xóa một quan hệ
Bấm vào đường nối trên cây rồi chọn **Xóa** (con có cả bố và mẹ: **Xóa bố** hoặc **Xóa mẹ**), hoặc bấm **Xóa** ở trang **Quan hệ**. Hộp **Xóa quan hệ** cũng hỏi như trên nếu có người bị tách khỏi cây.

## Lưu ý
- Việc xóa vào bản nháp trước: người và quan hệ hiện nhãn **Sẽ xóa** ở chế độ **Bản nháp**, chỉ thật sự bị xóa khi bạn **Xuất bản** hoặc trưởng họ duyệt. Trước đó có thể bỏ thay đổi này khỏi bản nháp (dấu × ở dòng đó). Xem bài "Bản nháp, xuất bản và trưởng họ duyệt".
- Đang có bản nháp mà xem **Bản gốc** thì không xóa được: ứng dụng báo "Đang xem bản gốc. Chuyển sang Bản nháp để sửa."
- Không xóa nhiều người cùng lúc được, mỗi lần xóa một người hoặc một quan hệ.
- Đã ghi vào gia phả thì không hoàn tác được. Hồ sơ có trong cả gia phả khác thì chỉ bị bỏ khỏi gia phả này.
- Mỗi lần xóa người hay quan hệ được ghi vào thẻ **Lịch sử thay đổi** (mục **Yêu cầu chỉnh sửa** trên menu) và lịch sử phân quyền của trưởng họ.

---
id: phan-quyen
title: Phân quyền và giao quản lý nhánh
keywords: [phân quyền, giao quyền, quản lý nhánh, giao nhánh, thu hồi quyền, thu hồi nhánh, quyền tạo sự kiện, quyền đóng góp kho, cần trưởng họ duyệt, gỡ khỏi gia phả, gỡ liên kết, chỉ xem, vai trò]
roles: [OWNER, MEMBER]
page: /trees/{treeId}/permissions
---
Mở **Phân quyền** ở thanh bên trái. Trang này chỉ hiện với **trưởng họ** và người đang **quản lý nhánh**.

## Các mức quyền

- **Trưởng họ**: mọi quyền trong gia phả.
- **Quản lý nhánh**: trong nhánh được giao (một người và toàn bộ con cháu của họ) thì thêm người, nối quan hệ, sửa và xóa hồ sơ chưa liên kết tài khoản, mời người vào nhánh và giao tiếp quyền trong nhánh đó. Hồ sơ đã liên kết tài khoản chỉ chính người đó sửa được.
- **Chỉ xem**: xem gia phả, sửa được hồ sơ của chính mình nếu đã liên kết.

Ngoài ra có các quyền riêng: **Được tạo sự kiện**, đóng góp **Kho** lưu trữ, và chế độ **Thay đổi phải được trưởng họ duyệt**.

## Giao quản lý nhánh

1. Trong danh sách **Tài khoản**, tìm người cần giao (tìm theo tên, email, hồ sơ, nhánh).
2. Bấm **Chỉnh sửa quyền** ở người đó.
3. Bấm **Giao thêm nhánh**, chọn người đứng đầu nhánh (ví dụ bố của em trai, hoặc chính em trai nếu chỉ giao phần con cháu của em).
4. Bật hoặc tắt **Được tạo sự kiện**, đóng góp kho, **Thay đổi phải được trưởng họ duyệt** nếu cần.
5. Lưu.

Người quản lý nhánh cũng giao tiếp được nhánh con cho người khác; khi đó yêu cầu có thể phải chờ trưởng họ duyệt.

## Thu hồi và gỡ

- **Bỏ nhánh** trong phần sửa quyền để thu hồi quản lý nhánh. Các quyền người đó đã giao tiếp cho người khác trong nhánh cũng bị thu hồi theo.
- **Gỡ liên kết** hồ sơ: tài khoản không còn gắn với hồ sơ đó (hồ sơ vẫn còn).
- **Gỡ khỏi gia phả**: tài khoản không còn xem được gia phả.

Người được mời phải đăng nhập và chấp nhận lời mời trước thì mới hiện trong danh sách để giao quyền (xem bài "Mời người thân tham gia").

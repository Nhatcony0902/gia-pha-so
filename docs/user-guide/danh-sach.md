---
id: danh-sach
title: Bảng Thành viên và Quan hệ
keywords: [danh sách thành viên, bảng thành viên, danh sách quan hệ, chọn cột, lọc cột, sắp xếp, xóa bộ lọc, mã số, mã thành viên, ngoài phạm vi, xuất Excel, tải Excel, xlsx, quyền xuất dữ liệu]
roles: [OWNER, MEMBER, GUEST]
page: /trees/{treeId}/members
---
# Bảng Thành viên và Quan hệ

## Trang Thành viên
Mở **Thành viên** ở thanh menu bên trái. Bảng liệt kê mọi người trong gia phả với các cột như **Họ và tên**, **Bạn gọi là**, **Tên thường gọi**, **Giới tính**, **Ngày sinh**, **Nơi sinh**, **Trạng thái**, **Ngày mất**, **Nơi mất**, **Quê quán**, **Chức danh**, **Nghề nghiệp**, **Điện thoại**, **Địa chỉ**.

- **Chọn cột**: bật tắt các cột muốn xem.
- Bấm vào tiêu đề một cột để **Sắp xếp** (Tăng dần / Giảm dần) hoặc **Lọc** (Có chứa, Để trống, Không để trống), rồi bấm **Áp dụng**. **Đặt lại** để bỏ lọc cột đó.
- **Xóa bộ lọc** bỏ mọi bộ lọc đang dùng.
- Bấm vào tên để mở hồ sơ.

Ô của trường Riêng tư mà bạn không được xem sẽ để trống.

## Trang Quan hệ
Mở **Quan hệ** ở thanh menu bên trái. Mỗi dòng là một quan hệ bố/mẹ – con hoặc vợ chồng, với **Loại quan hệ**, **Thành viên thứ nhất**, **Thành viên thứ hai**, **Trạng thái**, **Con thứ**, **Lần kết hôn**.

- Cột **Thao tác** có **Sửa** và **Xóa** cho quan hệ bạn được sửa.
- Quan hệ bạn không có quyền sửa hiện chữ **Ngoài phạm vi**.

## Xuất Excel
Nút **Xuất Excel** ở đầu trang Thành viên và trang Quan hệ tải một file .xlsx gồm hai sheet: **Thành viên** và **Quan hệ**. Nút chỉ hiện với trưởng họ và tài khoản được bật quyền **Được xuất dữ liệu** (xem bài "Vai trò và phân quyền"). Không hiện khi đang xem bản nháp.

- Sheet của trang đang mở chỉ có các cột bạn đã bật ở **Chọn cột**. Sheet còn lại dùng các cột mặc định.
- File luôn có tất cả thành viên và tất cả quan hệ, kể cả khi bạn đang lọc.
- Sheet Thành viên có thêm cột **Mã số** và không có cột **Bạn gọi là**. Sheet Quan hệ ghi người kèm mã số, ví dụ #8 Nguyễn Văn A. Cột **Thao tác** và nhãn **Ngoài phạm vi** không có trong file.
- Ô của trường Riêng tư mà bạn không được xem để trống, giống như trên bảng.

## Mã số thành viên
Mỗi người có một mã số trong gia phả (ghi là "Mã số trong gia phả: #N" trên hồ sơ). Ô tìm kiếm trên cây và trong bảng nhận cả mã số, ví dụ gõ `#12` hoặc `12`.

Các nút **Thêm thành viên** và **Thêm quan hệ** ở đầu trang: xem bài "Thêm thành viên và quan hệ".

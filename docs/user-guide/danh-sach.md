---
id: danh-sach
title: Bảng Thành viên và Quan hệ
keywords: [danh sách thành viên, bảng thành viên, danh sách quan hệ, bảng quan hệ, chọn cột, ẩn cột, lọc cột, sắp xếp, xóa bộ lọc, mã số, mã thành viên, ngoài phạm vi, xuất Excel, tải Excel, xlsx, quyền xuất dữ liệu]
roles: [OWNER, MEMBER, GUEST]
page: /trees/{treeId}/members
---
# Bảng Thành viên và Quan hệ

Mọi tài khoản trong gia phả xem được hai bảng này. Gia phả Công khai thì người ngoài cũng xem được (chỉ xem). Cả hai bảng hiện hết các dòng trên một trang, không chia trang.

## Trang Thành viên
Mở **Thành viên** ở thanh menu bên trái (trang "Danh sách thành viên"). Bảng có cột **STT** và các cột: **Họ và tên**, **Bạn gọi là**, **Tên thường gọi**, **Giới tính**, **Ngày sinh**, **Trạng thái**, **Ngày mất (âm lịch)**, **Ngày mất (dương lịch)**, **Quê quán**, **Nghề nghiệp**, **Chức danh**, **Điện thoại**, **Email**, **Địa chỉ**, **Nơi sinh**, **Nơi mất**.

- Cột **Bạn gọi là** chỉ có khi tài khoản của bạn đã liên kết với một hồ sơ trong gia phả.
- **Ngày mất (dương lịch)** ẩn sẵn; các cột khác hiện sẵn.
- Người đã mất có dòng nền sọc mờ. Trước tên có mã số, ví dụ #12.
- Bấm vào một dòng để mở bảng thông tin của người đó ở bên phải.

## Trang Quan hệ
Mở **Quan hệ** ở thanh menu bên trái (trang "Danh sách quan hệ"). Mỗi dòng là một quan hệ bố/mẹ – con hoặc vợ chồng, với các cột **Thành viên thứ nhất**, **Thành viên thứ hai**, **Loại quan hệ**, **Trạng thái** (ruột/nuôi hoặc tình trạng hôn nhân), **Con thứ**, **Lần kết hôn**, **Thao tác**.

- Bấm vào tên một người để mở bảng thông tin của người đó.
- Cột **Thao tác** có **Sửa** và **Xóa** cho quan hệ bạn được sửa. Quan hệ ngoài nhánh bạn quản lý hiện chữ **Ngoài phạm vi**.
- Cột **Thao tác** không hiện nếu bạn không có quyền sửa quan hệ nào, khi xem gia phả công khai, hoặc khi đang xem **Bản gốc** mà gia phả có bản nháp.
- Sửa, xóa quan hệ được ghi vào bản nháp (bài "Bản nháp, xuất bản và trưởng họ duyệt").

## Chọn cột, lọc, sắp xếp
Cách dùng giống nhau ở cả hai bảng:
- Nút **Cột (x/y)**: tick hoặc bỏ tick để hiện, ẩn cột, có **Chọn tất cả**. Áp dụng ngay. Không ẩn được **Họ và tên** (bảng Thành viên) và **Thành viên thứ nhất**, **Thành viên thứ hai**, **Loại quan hệ** (bảng Quan hệ). Ẩn cột thì bộ lọc của cột đó cũng bị bỏ.
- Bấm biểu tượng lọc cạnh tên cột để mở bảng nhỏ:
  - **Sắp xếp**: **Tăng dần** hoặc **Giảm dần**. Mỗi lần chỉ sắp theo một cột; bấm lại nút đang chọn để bỏ. Ô trống luôn nằm cuối. Cột ngày sắp theo ngày thật.
  - **Lọc**: cột có sẵn giá trị (Giới tính, Trạng thái, Loại quan hệ) thì tick các giá trị muốn xem. Cột khác chọn **Điều kiện lọc**: **Có chứa** (gõ chữ, không cần dấu), **Trống** hoặc **Có giá trị**.
  - Mọi thay đổi áp dụng ngay, không có nút xác nhận.
- **Xóa bộ lọc (N)** bỏ mọi bộ lọc và sắp xếp đang dùng (N là số cột đang lọc).
- Lọc mà không còn dòng nào: "Không có thành viên phù hợp với bộ lọc." hoặc "Không có quan hệ phù hợp với bộ lọc."

Chọn cột, lọc và sắp xếp không được lưu: tải lại trang là về mặc định. Bảng không có ô tìm kiếm; muốn tìm theo mã số thì dùng ô tìm trên **Cây gia phả**.

Ô của trường Riêng tư mà bạn không được xem để trống (hiện "—").

## Xuất Excel
Nút **Xuất Excel** ở đầu trang Thành viên và trang Quan hệ tải file `{tên gia phả} - thành viên và quan hệ.xlsx` gồm hai sheet: **Thành viên** và **Quan hệ**. Nút chỉ hiện với trưởng họ và tài khoản được bật quyền **Xuất dữ liệu** (xem bài "Vai trò và phân quyền"). Không hiện khi đang xem bản nháp. Gia phả chưa có ai thì nút bị mờ.

- Sheet của trang đang mở chỉ có các cột bạn đang bật ở nút **Cột**. Sheet còn lại dùng các cột mặc định.
- File luôn có tất cả thành viên và tất cả quan hệ, kể cả khi bạn đang lọc.
- Sheet Thành viên có thêm cột **Mã số** và không có cột **Bạn gọi là**. Sheet Quan hệ ghi người kèm mã số, ví dụ #8 Nguyễn Văn A. Cột **Thao tác** và nhãn **Ngoài phạm vi** không có trong file.
- Ô của trường Riêng tư mà bạn không được xem để trống, giống như trên bảng.

## Mã số thành viên
Mỗi người có một mã số trong gia phả (ghi là "Mã số trong gia phả: #N" trên hồ sơ). Ô tìm trên cây và ô chọn người trong các hộp thoại nhận cả mã số, ví dụ gõ `#12` hoặc `12`.

## Thêm người và quan hệ
- Trang Thành viên có nút **Nhập từ ảnh, PDF** và **Thêm thành viên**. Trang Quan hệ có nút **Thêm quan hệ** (cần ít nhất hai thành viên).
- Các nút chỉ hiện với trưởng họ và người có quyền thêm người, sửa quan hệ trong một nhánh. Xem bài "Thêm thành viên và quan hệ".

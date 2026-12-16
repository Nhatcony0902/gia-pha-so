---
id: xem-ho-so
title: Xem hồ sơ một người
keywords: [xem hồ sơ, trang hồ sơ, hồ sơ thành viên, thông tin một người, mã số, người thân, hồ sơ ở gia phả khác, chưa gắn tài khoản, mở hồ sơ, xem chi tiết, chưa liên kết tài khoản, đây là hồ sơ của bạn, không tìm thấy thành viên]
roles: [OWNER, MEMBER, GUEST]
page: /trees/{treeId}/members
---
# Xem hồ sơ một người

## Ai xem được
Mọi tài khoản trong gia phả xem được hồ sơ của mọi người trong cây. Gia phả Công khai thì người ngoài cũng xem được (chỉ xem). Trường Riêng tư chỉ người sửa được hồ sơ đó thấy.

## Mở hồ sơ
- **Cây gia phả**: bấm vào người đó (hoặc tìm ở ô **Tìm tên hoặc #mã…**), rồi bấm **Xem chi tiết** ở bảng thông tin bên phải.
- **Thành viên**: bấm một dòng, rồi bấm **Xem chi tiết**.
- Bấm tên người ở **Lịch sử thay đổi**, **Dòng thời gian**, dòng **Hồ sơ** khi xem ảnh trong **Kho lưu trữ**, hoặc ở dòng **Hồ sơ liên quan:** dưới câu trả lời của chatbot.
- Hồ sơ của mình: ở **Thông tin cá nhân** bấm **Xem trong …** (tên gia phả).

Địa chỉ trang: `/trees/{mã gia phả}/persons/{mã người}`.

## Các phần của trang
Trang có tiêu đề **Hồ sơ thành viên**. Cột trái:
- **Thẻ đầu hồ sơ**: ảnh đại diện, họ tên, "Mã số trong gia phả: #N" và email (hoặc "Chưa có email"). Hồ sơ chưa ai nhận có nhãn **Chưa liên kết tài khoản** (rê chuột: "Hồ sơ này chưa gắn với tài khoản nào"). Khi đó trưởng họ hoặc người quản lý nhánh sửa được hồ sơ. Ai xem cũng thấy nhãn này.
- Dưới tên: "Đây là tôi" ở hồ sơ của bạn, hoặc "Bạn gọi là …" nếu tài khoản của bạn đã liên kết hồ sơ trong gia phả. Từ gọi theo bài "Cách xưng hô".
- **Người thân**: bố mẹ, vợ/chồng, con trong gia phả này, kèm vai trò. Bấm một người để mở hồ sơ của họ. **Xem trên cây** mở cây tại người này. Không có ai thì ghi "Chưa có người thân trong gia phả này."
- **Liên hệ**: **Số điện thoại**, Email, **Địa chỉ** (kèm bản đồ và chỉ đường nếu đã ghim vị trí).

Cột phải: **Thông tin cơ bản**, **Thông tin khi đã mất** (chỉ với người Đã mất: Ngày mất, Nơi mất, Nơi an táng), **Tiểu sử và ghi chú**.

Bên dưới:
- **Ảnh có người này**: ảnh đã xác nhận có mặt người này, chỉ hiện khi có ảnh. Xem bài "Nhận diện khuôn mặt trong ảnh".
- **Ảnh và tài liệu**: tư liệu của hồ sơ theo ngày tải lên ("Chưa có ảnh hoặc tài liệu." nếu trống). Người không sửa được hồ sơ chỉ thấy mục Công khai. Hồ sơ đã liên kết còn hiện tư liệu Công khai trên trang cá nhân của chủ tài khoản.
- **Lịch sử thay đổi**: các thay đổi của người này, **Xem thêm** để tải tiếp, **Cả gia phả** mở trang lịch sử chung. Xem bài "Lịch sử thay đổi gia phả".

Trang không liệt kê các gia phả khác có hồ sơ này. Chỉ khi chỉnh sửa mới có dòng "Hồ sơ này cũng có trong N gia phả khác…".

## Nút trên đầu trang
- **Chỉnh sửa**: chỉ người sửa được hồ sơ thấy. Nút bị mờ khi bạn có bản nháp mà đang xem Bản gốc, trừ hồ sơ của chính mình. Cách sửa: bài "Sửa hồ sơ, Riêng tư và Công khai, ngày mất và ngày giỗ".
- **Xóa**: trưởng họ, hoặc người quản lý nhánh với người trong nhánh (trừ người đứng đầu nhánh). Hồ sơ đã liên kết tài khoản không có nút này. Xem bài "Xóa thành viên hoặc quan hệ".
- **Bản nháp** / **Bản gốc**: có khi bạn có bản nháp.

Trang hồ sơ không có nút **Hỏi AI** (nút này ở bảng thông tin của Cây gia phả và Thành viên).

## Mỗi vai trò thấy gì
- **Trưởng họ**: mọi trường của hồ sơ chưa liên kết, có **Chỉnh sửa**, **Xóa**.
- **Người quản lý nhánh**: như trưởng họ với người trong nhánh (kể cả vợ/chồng của họ), ngoài nhánh thì chỉ xem.
- **Chủ hồ sơ** (tài khoản liên kết với hồ sơ): thấy mọi trường và dòng "Đây là hồ sơ của bạn. …", có **Chỉnh sửa**, không có **Xóa**.
- Hồ sơ đã liên kết với tài khoản khác: mọi người khác (kể cả trưởng họ) thấy dòng "Bạn không có quyền sửa hồ sơ đã liên kết với tài khoản khác." và không thấy trường Riêng tư.
- **Thành viên**, **khách** không quản lý người đó: chỉ thấy trường và tư liệu Công khai, không có nút.
- **Người ngoài** xem gia phả Công khai: không có nút, không có **Lịch sử thay đổi**, không thấy email. Người còn sống chưa liên kết tài khoản chỉ hiện năm sinh.

Người sửa được hồ sơ thấy nhãn **Riêng tư** / **Công khai** cạnh từng trường. Trường Riêng tư bạn không được xem hiện là ô trống, giống trường chưa nhập.

## Bản nháp
- Ở chế độ Bản nháp, hồ sơ có nhãn **Mới**, **Đã sửa** hoặc **Sẽ xóa**. Với **Đã sửa**, các trường đã sửa ghi giá trị cũ (gạch) → giá trị mới.
- Người mới chỉ có trong bản nháp: thay cho mã số là dòng "Thành viên mới trong bản nháp, có mã số khi được ghi vào gia phả". Chưa có **Ảnh có người này**, **Ảnh và tài liệu**, **Lịch sử thay đổi**, và **Người thân** còn trống. Xem bài "Bản nháp, xuất bản và trưởng họ duyệt".

## Không mở được hồ sơ
Trang ghi "Không tìm thấy thành viên hoặc bạn không có quyền xem." khi người đó đã bị xóa khỏi gia phả, đường dẫn sai, bạn không thuộc gia phả (và gia phả không Công khai), hoặc người mới đã bị bỏ khỏi bản nháp.

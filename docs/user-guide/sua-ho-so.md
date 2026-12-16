---
id: sua-ho-so
title: Sửa hồ sơ, Riêng tư và Công khai, ngày mất và ngày giỗ
keywords: [sửa hồ sơ, chỉnh sửa thông tin, đổi tên, AI viết giúp, viết tiểu sử, soạn tiểu sử, viết nháp, tóm tắt nhánh, ngày sinh, nơi sinh, quê quán, nghề nghiệp, chức danh, số điện thoại, địa chỉ, tiểu sử, ghi chú, riêng tư, công khai, ẩn thông tin, đã mất, ngày mất, âm lịch, tháng nhuận, ngày giỗ, nơi an táng, ảnh đại diện, ảnh hồ sơ, tài liệu hồ sơ, nhắc giỗ, còn sống]
roles: [OWNER, MEMBER]
page: /trees/{treeId}/members
---
# Sửa hồ sơ, Riêng tư và Công khai, ngày mất và ngày giỗ

## Ai sửa được hồ sơ
- Hồ sơ **đã liên kết với một tài khoản**: chỉ chính chủ tài khoản đó sửa được. Kể cả trưởng họ cũng không sửa được và không thấy các trường Riêng tư. Hồ sơ đó hiện dòng "Bạn không có quyền sửa hồ sơ đã liên kết với tài khoản khác."
- Hồ sơ **chưa liên kết**: trưởng họ, hoặc người quản lý nhánh có người đó (kể cả vợ/chồng của người trong nhánh).
- Người không có quyền thì không thấy nút **Chỉnh sửa**.

Hồ sơ của chính mình cũng sửa được ở **Thông tin cá nhân** (cập nhật mọi gia phả cùng lúc).

## Sửa hồ sơ
1. Mở hồ sơ: chọn người trên cây hoặc ở trang **Thành viên**, rồi bấm **Xem chi tiết** ở bảng bên phải.
2. Bấm **Chỉnh sửa**.
3. Sửa các phần:
   - **Thông tin cơ bản**: **Họ và tên**, **Tên thường gọi** (tối đa 200 ký tự), **Giới tính** (Nam, Nữ, Khác), **Trạng thái** (Còn sống, Đã mất), **Ngày sinh**, **Nơi sinh**, **Quê quán**, **Chức danh**, **Nghề nghiệp**. Họ và tên, giới tính, trạng thái là bắt buộc. Ngày sinh nhập lần lượt Năm, Tháng, Ngày; không nhớ đủ thì chỉ nhập năm, hoặc tháng và năm.
   - **Thông tin khi đã mất** (khi chọn Đã mất): **Ngày mất**, **Nơi mất**, **Nơi an táng**.
   - **Liên hệ**: **Số điện thoại**, Email, **Địa chỉ** (gõ để tìm rồi ghim trên bản đồ; bỏ ghim là bỏ địa chỉ). Hồ sơ của mình thì Email là email tài khoản, không sửa ở đây.
   - **Tiểu sử và ghi chú**.
4. Bấm **Lưu thay đổi** (hoặc **Hủy**).

Đổi ảnh đại diện: bấm biểu tượng máy ảnh trên ảnh (**Đổi ảnh đại diện**), chọn ảnh rồi bấm **Lưu thay đổi**.

Sửa hồ sơ của người khác vào bản nháp trước (nhãn **Đã sửa**), chỉ có hiệu lực khi bạn **Xuất bản** hoặc trưởng họ duyệt. Sửa hồ sơ của chính mình thì lưu ngay. Xem bài "Bản nháp, xuất bản và trưởng họ duyệt".

## AI viết giúp tiểu sử, ghi chú
Khi đang chỉnh sửa, ô **Tiểu sử** và **Ghi chú** có nút **AI** (AI viết giúp). Chọn **Viết nháp từ thông tin trên trang** (ô trống), hoặc **Viết lại cho hay hơn**, **Rút gọn**, **Sửa chính tả**. Ô Tiểu sử có **Soạn tiểu sử từ dữ liệu gia phả**: AI dùng thêm cha mẹ, anh chị em, vợ chồng, con cháu và sự kiện của người đó (chỉ những gì bạn được xem). Có thể gõ **Yêu cầu** (tối đa 300 ký tự) rồi bấm nút gửi. Chỗ thiếu thông tin AI ghi [...] để bạn tự điền. Xem bản AI viết rồi bấm **Chấp nhận** (hoặc **Thử lại**), sau đó vẫn phải bấm **Lưu thay đổi**. Mỗi lần dùng trừ một lượt hỏi AI trong ngày (chung với Hỏi đáp AI).

## Ngày mất âm lịch và ngày giỗ
Ô **Ngày mất** mặc định **Âm** (âm lịch), bấm **Dương** để nhập dương lịch. Tháng nhuận thì đánh dấu **Tháng N nhuận** (chỉ hiện khi năm đó có tháng nhuận ấy). Nhập đủ ngày thì ứng dụng hiện ngày ở lịch còn lại và **Ngày giỗ** hằng năm. Ngày giỗ hiện ở thẻ **Ngày giỗ sắp tới** (trang Tổng quan), chatbot trả lời được "sắp tới giỗ ai". Ngày mất đủ ngày, tháng, năm hiện trên **Dòng thời gian**. Nếu Ngày mất Công khai và đủ ngày, tháng, năm, mọi thành viên nhận thông báo nhắc giỗ đúng ngày (từ 7 giờ sáng, không gửi email).

Chuyển một người từ Đã mất về Còn sống thì ứng dụng hỏi "Chuyển về Còn sống?" và xóa ngày mất, nơi mất, nơi an táng khi lưu.

## Riêng tư và Công khai
Khi chỉnh sửa, cạnh các trường ngày sinh, nơi sinh, quê quán, chức danh, nghề nghiệp, ngày mất, nơi mất, nơi an táng, số điện thoại, địa chỉ, tiểu sử, ghi chú có nút **Riêng tư** / **Công khai**:
- **Công khai**: mọi thành viên của gia phả đều thấy.
- **Riêng tư**: chỉ người sửa được hồ sơ thấy.

Ảnh đại diện, họ tên, tên thường gọi, giới tính, trạng thái và email luôn công khai. Hồ sơ mới mặc định để Riêng tư số điện thoại và địa chỉ. Ngày giỗ theo cài đặt của Ngày mất.

Trường Riêng tư không được in vào cuốn gia phả, không hiện ở trang công khai và chatbot không đọc được (trừ khi người hỏi sửa được hồ sơ đó).

## Ảnh và tài liệu của hồ sơ
Phần **Ảnh và tài liệu** trên hồ sơ: người sửa được hồ sơ bấm **Thêm** để tải lên (ảnh, tài liệu tối đa 10 MB, video tối đa 20 MB). Tích chọn nhiều mục rồi bấm biểu tượng thùng rác để xóa (xóa vĩnh viễn). Mục mới mặc định Riêng tư; chuyển sang Công khai thì hiện cả trong **Kho lưu trữ** của gia phả. Người mới còn ở bản nháp chưa có phần này.

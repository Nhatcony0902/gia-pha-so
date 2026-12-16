---
id: quy-tac
title: Quy tắc gia phả
keywords: [quy tắc, kiểm tra dữ liệu, tuổi thọ tối đa, tuổi bố mẹ, khoảng cách tuổi, anh chị em, cảnh báo, áp dụng, tắt, dữ liệu bất thường, không lưu được, vi phạm quy tắc, kết hôn cận huyết, đặt lại mặc định, quy tắc cố định, dâu rể]
roles: [OWNER]
page: /trees/{treeId}/rules
---
# Quy tắc gia phả

Quy tắc giúp phát hiện dữ liệu nhập sai, ví dụ con sinh trước bố mẹ hay người sống quá 120 tuổi. Mở **Quy tắc gia phả** ở thanh menu bên trái.

## Ai làm được
Mọi tài khoản trong gia phả (kể cả khách) xem được các quy tắc. Chỉ **Trưởng họ** đổi được; người khác thấy các ô bị khóa và không có nút **Lưu**. Người ngoài xem gia phả công khai không mở được trang này.

## Ba mức của mỗi quy tắc
- **Áp dụng**: không lưu được dữ liệu vi phạm quy tắc. Ứng dụng báo lỗi kèm từng chỗ vi phạm, ví dụ "Nguyễn Văn A (#3) sinh sau người con Nguyễn Văn B (#5)".
- **Cảnh báo**: khi dữ liệu vi phạm, ứng dụng hỏi lại ("Dữ liệu có điểm bất thường"). Người sửa chọn **Vẫn lưu** hoặc **Quay lại sửa**.
- **Tắt**: không kiểm tra quy tắc này.

Mặc định mọi quy tắc ở mức **Áp dụng**. Ứng dụng chỉ báo những vi phạm mới do lần sửa này gây ra; dữ liệu sai có từ trước vẫn sửa được chỗ khác.

## Quy tắc tùy chỉnh
Đổi được mức và con số (chỉ nhận số nguyên trong khoảng cho phép):
- Tuổi thọ tối đa: mặc định 120 tuổi (80–150).
- Ngày sinh của bố/mẹ trước ngày sinh của con tối thiểu: mặc định 15 năm (0–30). Tính cả bố mẹ nuôi.
- Ngày sinh của bố/mẹ trước ngày sinh của con tối đa: mặc định 70 năm (35–100). Chỉ tính bố mẹ ruột.
- Ngày mất của bố trước ngày sinh của con tối đa: mặc định 10 tháng (0–24). Chỉ tính bố ruột.
- Ngày sinh của anh/chị ruột trước ngày sinh của em ruột tối thiểu: mặc định 9 tháng (0–24). Không tính anh chị em sinh cùng ngày.
- Không kết hôn giữa người trực hệ hoặc anh chị em ruột.
- Không kết hôn với nhiều người cùng lúc (tối đa một quan hệ đang kết hôn với người còn sống).

Một con số áp dụng chung cho cả bố và mẹ. Nhập ngoài khoảng thì ô báo "Nhập số nguyên từ … đến …" và nút **Lưu** bị mờ.

## Quy tắc cố định
Luôn ở mức Áp dụng, không đổi được. Trang liệt kê:
- Trong một gia phả, mỗi tài khoản liên kết với tối đa 1 thành viên.
- Phải gỡ liên kết tài khoản trước khi xóa thành viên khỏi gia phả.
- Không tạo quan hệ với chính mình.
- Giữa 2 thành viên có tối đa 1 quan hệ.
- Một người có nhiều nhất 1 bố và 1 mẹ (tính cả ruột và nuôi).
- Không thêm tổ tiên hoặc vợ/chồng khác cho dâu/rể.
- Ngày mất của mẹ không trước ngày sinh của con.

Ngoài ra ngày sinh, ngày mất không được ở tương lai và ngày mất không được trước ngày sinh.

## Đổi quy tắc
1. Chọn **Áp dụng**, **Cảnh báo** hoặc **Tắt** và nhập con số cho quy tắc muốn đổi.
2. Bấm **Lưu**. Lưu xong, ứng dụng báo "Đã lưu cài đặt quy tắc".

**Hủy** (chỉ hiện khi có thay đổi chưa lưu) để quay về cài đặt đã lưu. **Đặt lại mặc định** đưa mọi quy tắc về mức và con số ban đầu; bấm **Đặt lại** để xác nhận, rồi vẫn phải bấm **Lưu**.

Muốn chuyển một quy tắc sang **Áp dụng**, hoặc đổi con số của quy tắc đang Áp dụng, thì trong cây không được còn dữ liệu vi phạm. Nếu còn, ứng dụng báo "Chưa lưu được" và liệt kê dưới quy tắc các chỗ vi phạm (tối đa 50), mỗi dòng có **Mở hồ sơ** để sửa. Bạn cũng có thể để quy tắc ở mức **Cảnh báo**.

Quy tắc được kiểm tra khi thêm, sửa người và quan hệ, khi lưu vào bản nháp, gửi duyệt, xuất bản và khi trưởng họ duyệt. Mỗi lần đổi quy tắc được ghi vào tab **Lịch sử** ở trang **Phân quyền** (chỉ trưởng họ xem), không ghi vào Lịch sử thay đổi gia phả.

---
id: ban-nhap
title: Bản nháp, xuất bản và trưởng họ duyệt
keywords: [bản nháp, bản gốc, xuất bản, ghi vào gia phả, gửi duyệt, chờ duyệt, trưởng họ duyệt, duyệt thay đổi, từ chối, rút lại, hủy bản nháp, xung đột, không còn ghi được, yêu cầu chỉnh sửa, chế độ cần duyệt, thay đổi chưa hiện, sửa rồi mà không thấy, thay đổi bị lỗi, đang xem bản gốc]
roles: [OWNER, MEMBER]
page: /trees/{treeId}/tree
---
# Bản nháp, xuất bản và trưởng họ duyệt

## Mọi thay đổi vào bản nháp trước
Thêm, sửa, xóa người và quan hệ (kể cả nhập từ ảnh, PDF) không ghi thẳng vào gia phả mà vào **bản nháp** của riêng bạn. Người khác chưa thấy gì cho tới khi bản nháp được ghi vào gia phả. Mỗi tài khoản có một bản nháp cho mỗi gia phả, tối đa 300 thay đổi. Bản nháp không tự hết hạn.

Không cần bản nháp: sửa hồ sơ của chính mình (đã liên kết tài khoản), phần **Ảnh và tài liệu** của hồ sơ, thông tin dòng họ ở **Tổng quan**, **Quy tắc gia phả**, sự kiện, kho lưu trữ, phân quyền và lời mời.

## Xem bản nháp
Khi đã có bản nháp, trên đầu trang **Cây gia phả**, **Thành viên**, **Quan hệ** và trang hồ sơ có nút nhỏ **Bản nháp** (hoặc **Bản gốc**). Bấm vào để mở bảng bản nháp, chuyển giữa:
- **Bản gốc**: gia phả hiện tại. Khi đang có bản nháp, ở Bản gốc không sửa được ("Đang xem bản gốc. Chuyển sang Bản nháp để sửa."), trừ hồ sơ của chính mình.
- **Bản nháp**: gia phả khi đã cộng các thay đổi của bạn. Người và quan hệ có nhãn **Mới**, **Đã sửa** hoặc **Sẽ xóa**; trong hồ sơ, giá trị cũ bị gạch bên cạnh giá trị mới.

Ở chế độ Bản nháp, bảng liệt kê "N thay đổi". Bấm dấu × (**Bỏ thay đổi này**) ở một dòng để bỏ riêng thay đổi đó; thay đổi dựa trên nó (ví dụ quan hệ của người mới) bị bỏ theo. **Hủy bản nháp** bỏ tất cả, sau khi hỏi lại ("Hủy bản nháp" hoặc "Giữ lại").

Người mới thêm trong bản nháp chưa có mã số và chưa tải ảnh được. Sơ đồ hình quạt và tròn đồng tâm không hiện nhãn thay đổi.

## Ghi vào gia phả
- Tài khoản bình thường (kể cả trưởng họ): bấm **Xuất bản**, ghi chú nếu muốn (tối đa 1000 ký tự), rồi bấm **Xuất bản** lần nữa. Ứng dụng báo "Đã ghi N thay đổi vào gia phả".
- Tài khoản đang ở **chế độ cần trưởng họ duyệt**: bấm **Gửi duyệt**, có thể nhập lời nhắn cho trưởng họ, rồi bấm **Gửi duyệt**. Bản nháp bị khóa và hiện **Đang chờ trưởng họ duyệt** (nhãn **Chờ duyệt**). Muốn sửa tiếp thì bấm **Rút lại để sửa**.

Ứng dụng kiểm tra lại cả bản nháp theo **Quy tắc gia phả** trước khi ghi. Mức Áp dụng thì không ghi được, không gửi duyệt được. Mức Cảnh báo thì hỏi lại khi xuất bản ("Vẫn lưu" hoặc "Quay lại sửa"); bản gửi duyệt thì trưởng họ được hỏi lúc duyệt.

## Xung đột với người khác
Trong lúc bạn soạn, người khác có thể đã ghi thay đổi vào gia phả:
- **Xung đột**: người khác đã sửa cùng trường. Bảng so sánh hiện **Lúc soạn**, **Hiện tại** và **Đề xuất**. Khi ghi, ứng dụng hỏi "Có trường đã được người khác sửa": chọn **Vẫn ghi đè** hay **Quay lại xem**.
- **Lỗi** (không còn ghi được): ví dụ người đó đã bị xóa. Nút **Xuất bản** bị khóa ("Bỏ các thay đổi bị lỗi trước"). Bấm **Bỏ N thay đổi bị lỗi** rồi mới ghi được phần còn lại.

## Trưởng họ duyệt
Trưởng họ nhận thông báo "… gửi N thay đổi chờ duyệt". Mở **Yêu cầu chỉnh sửa** trên menu (mục này hiện số yêu cầu đang chờ cho trưởng họ; thành viên khác chỉ thấy lịch sử thay đổi ở đây). Các yêu cầu nằm ở thẻ **Yêu cầu chỉnh sửa** đầu trang, phía trên **Lịch sử thay đổi**. Mỗi yêu cầu hiện người gửi, lời nhắn, danh sách thay đổi (giá trị trước → sau). Bấm tên người để mở hồ sơ. Nếu nhiều bản nháp cùng sửa một người, ứng dụng ghi "Còn N bản nháp khác cùng sửa".

Bấm biểu tượng dấu tích (**Duyệt**) ở cuối dòng người gửi rồi xác nhận, hoặc dấu ✕ (**Từ chối**) rồi nhập lý do (không bắt buộc, tối đa 1000 ký tự). Yêu cầu có thay đổi không còn ghi được thì chỉ từ chối được. Trưởng họ duyệt hoặc từ chối cả bản nháp, không chọn từng thay đổi.

Yêu cầu giao, thu hồi nhánh, bật/tắt chế độ duyệt và lời mời liên kết tài khoản không nằm ở đây mà ở thẻ **Yêu cầu phân quyền** đầu trang **Phân quyền & liên kết**.

Duyệt thì người gửi nhận thông báo "Trưởng họ đã duyệt thay đổi của bạn". Từ chối thì bản nháp trở lại cho người gửi để sửa rồi gửi lại; người gửi nhận thông báo và email kèm lý do, bảng bản nháp hiện "Bị từ chối: …". Thay đổi đã duyệt hiện trong **Lịch sử thay đổi** với dòng "Trưởng họ … đã duyệt thay đổi của …".

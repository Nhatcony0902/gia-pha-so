---
id: phan-quyen
title: Vai trò và phân quyền
keywords: [phân quyền, quyền, vai trò, trưởng họ, chủ gia phả, thành viên, khách, quản lý nhánh, giao nhánh, giao quyền, thu hồi quyền, quyền tạo sự kiện, quyền đóng góp kho, quyền xuất dữ liệu, xuất Excel, xuất ảnh, gỡ khỏi gia phả, gỡ liên kết hồ sơ, lịch sử phân quyền, nhật ký, ai sửa được, chuyển trưởng họ, cần duyệt, chế độ duyệt, trưởng họ duyệt, yêu cầu phân quyền, rút lại yêu cầu, chỉnh sửa quyền]
roles: [OWNER, MEMBER]
page: /trees/{treeId}/permissions
---
# Vai trò và phân quyền

## Ba vai trò
- **Trưởng họ**: người tạo gia phả, có mọi quyền. Ngoại lệ: không sửa được và không thấy trường Riêng tư của hồ sơ đã liên kết với tài khoản khác.
- **Thành viên**: tài khoản đã liên kết với một hồ sơ trong cây. Mặc định sửa được hồ sơ của chính mình và đóng góp kho lưu trữ. Muốn sửa gia phả thì cần được giao quản lý một nhánh.
- **Khách**: được mời nhưng chưa liên kết hồ sơ. Mặc định chỉ xem và đóng góp kho lưu trữ.

Quyền tạo sự kiện và xuất dữ liệu mặc định tắt.

## Nhánh và người quản lý nhánh
Một nhánh gồm người gốc, toàn bộ con cháu của người đó và vợ/chồng của họ. Người quản lý nhánh được:
- Sửa hồ sơ chưa liên kết tài khoản trong nhánh, và thấy trường Riêng tư của các hồ sơ đó.
- Thêm con, vợ/chồng cho người cùng huyết thống trong nhánh; thêm, sửa bố/mẹ cho họ (trừ người gốc); sửa quan hệ vợ chồng.
- Xóa người trong nhánh (trừ người gốc, người đã liên kết tài khoản, dâu/rể còn bố mẹ trong cây).
- Mời người thân ứng với hồ sơ chưa liên kết trong nhánh.
- Giao tiếp nhánh con cho người đã liên kết trong nhánh hoặc người mình đã mời; chỉ thu hồi được quyền do mình giao.

## Ai mở được trang Phân quyền & liên kết
Trưởng họ và người đang quản lý ít nhất một nhánh. Người khác không thấy mục **Phân quyền** trên menu.

## Sửa quyền của một tài khoản
1. Mở **Phân quyền** trên menu. Tab **Phân quyền** liệt kê mọi tài khoản (trưởng họ) hoặc những người bạn giao quyền được. Có ô tìm "Tìm theo tên, email, hồ sơ, nhánh…" và ô lọc vai trò (chỉ trưởng họ).
   Mỗi dòng hiện vai trò, email, hồ sơ đã liên kết, nhánh đang quản lý và bốn quyền: tạo sự kiện, đóng góp kho lưu trữ, xuất dữ liệu, cần trưởng họ duyệt. Quyền đang tắt có icon mờ, gạch chéo.
2. Bấm biểu tượng bút chì (**Chỉnh sửa quyền**) để mở **Chỉnh sửa quyền** (trừ dòng trưởng họ và của bạn):
   - **Quản lý nhánh**: chọn người gốc ở **Giao thêm nhánh…**, hoặc bấm ✕ (**Bỏ nhánh**) ở nhánh đã giao.
   - **Quyền khác**:
     - **Tạo sự kiện**, **Đóng góp kho lưu trữ**, **Xuất dữ liệu**: chỉ trưởng họ đổi được. Tắt đóng góp kho thì người đó vẫn tải được ảnh hồ sơ của mình và ảnh sự kiện. Bật xuất dữ liệu thì người đó thấy nút **Xuất Excel** ở trang Thành viên, Quan hệ và **Xuất ảnh** ở trang Cây gia phả; trường Riêng tư vẫn để trống.
     - **Cần trưởng họ duyệt** (xem mục dưới).
   - **Tài khoản** (chỉ trưởng họ): **Gỡ liên kết hồ sơ** (thành Khách, vẫn giữ các nhánh; nếu là liên kết cuối của hồ sơ, dữ liệu trường Riêng tư bị xóa) hoặc **Gỡ khỏi gia phả** (không xem được nữa, mất mọi quyền, nhận email báo).
3. Bấm **Lưu thay đổi**. Người được sửa nhận thông báo.

Thu hồi một nhánh thì các nhánh con người đó đã giao tiếp cho người khác cũng bị thu hồi theo. Gỡ một tài khoản khỏi gia phả thì các nhánh người đó đã giao tiếp vẫn giữ nguyên.

## Chế độ cần trưởng họ duyệt
Bật cho một tài khoản thì thay đổi của người đó chỉ có hiệu lực khi trưởng họ duyệt:
- Sửa cây: người đó **Gửi duyệt** bản nháp thay vì **Xuất bản**. Xem bài "Bản nháp, xuất bản và trưởng họ duyệt".
- Giao, thu hồi nhánh, bật/tắt chế độ duyệt của người khác và lời mời: nút đổi thành **Gửi trưởng họ duyệt**. Chưa đổi quyền, chưa gửi email cho tới khi trưởng họ duyệt ở thẻ **Yêu cầu phân quyền** đầu trang này (bấm dấu tích **Duyệt và đổi quyền**, **Duyệt và gửi lời mời** rồi xác nhận, hoặc ✕ **Từ chối** kèm lý do nếu muốn). Hạn lời mời tính từ lúc duyệt. Mỗi tài khoản có tối đa 50 yêu cầu đang chờ.

Người đó vẫn tự sửa được hồ sơ của chính mình. Các nhánh và lời mời họ đã giao trước đó không bị ảnh hưởng.

Ai bật/tắt được: trưởng họ, hoặc người đã giao nhánh cho tài khoản đó (nếu chính người này cũng đang cần duyệt thì việc bật/tắt thành yêu cầu chờ trưởng họ duyệt). Thẻ **Yêu cầu của bạn** đầu trang liệt kê các yêu cầu đã gửi; bấm **Rút lại** khi còn chờ.

## Lịch sử phân quyền
Tab **Lịch sử** (chỉ trưởng họ, cạnh tab **Phân quyền**) ghi việc giao, thu hồi nhánh, đổi quyền, bật/tắt chế độ duyệt, các yêu cầu duyệt, từ chối bản nháp, tham gia, rời, liên kết, gỡ hồ sơ, lời mời, xóa thành viên, xóa quan hệ, đổi quy tắc. Mỗi dòng là một câu ngắn, ví dụ "Giao nhánh #12 Lê Văn A cho #5 Lê Thị B". Gắn, gỡ khuôn mặt và đổi chế độ xem không ghi vào đây. Thay đổi nội dung gia phả (thêm, sửa hồ sơ, quan hệ) xem ở trang **Yêu cầu chỉnh sửa**.

## Lưu ý
- Chưa có chức năng chuyển vai trò trưởng họ. Trưởng họ không rời được; người khác rời ở trang **Tổng quan**.
- Hỏi chatbot "Tôi có những quyền gì?" để biết quyền của mình.

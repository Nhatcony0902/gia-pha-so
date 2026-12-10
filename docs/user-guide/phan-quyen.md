---
id: phan-quyen
title: Vai trò và phân quyền
keywords: [phân quyền, quyền, vai trò, trưởng họ, chủ gia phả, thành viên, khách, quản lý nhánh, giao nhánh, giao quyền, thu hồi quyền, quyền tạo sự kiện, quyền đóng góp kho, quyền xuất dữ liệu, xuất Excel, xuất ảnh, gỡ khỏi gia phả, gỡ liên kết hồ sơ, lịch sử phân quyền, nhật ký, ai sửa được, chuyển trưởng họ, cần duyệt, chế độ duyệt, trưởng họ duyệt, yêu cầu phân quyền, rút lại yêu cầu]
roles: [OWNER, MEMBER]
page: /trees/{treeId}/permissions
---
# Vai trò và phân quyền

## Ba vai trò
- **Trưởng họ**: người tạo gia phả, có mọi quyền. Ngoại lệ: không sửa được và không thấy trường Riêng tư của hồ sơ đã liên kết với tài khoản khác.
- **Thành viên**: tài khoản đã liên kết với một hồ sơ trong cây. Mặc định chỉ xem và sửa được hồ sơ của chính mình. Muốn sửa gia phả thì cần được giao quản lý một nhánh.
- **Khách**: được mời nhưng chưa liên kết hồ sơ. Mặc định chỉ xem.

## Nhánh và người quản lý nhánh
Một nhánh gồm người gốc, toàn bộ con cháu của người đó và vợ/chồng của họ. Người quản lý nhánh được:
- Sửa hồ sơ chưa liên kết tài khoản trong nhánh, và thấy trường Riêng tư của các hồ sơ đó.
- Thêm con, vợ/chồng, bố/mẹ và sửa quan hệ trong nhánh.
- Xóa người trong nhánh (trừ người gốc và người đã liên kết tài khoản).
- Mời người thân ứng với hồ sơ chưa liên kết trong nhánh.
- Giao tiếp các nhánh con nằm trong nhánh của mình cho người khác.

## Ai mở được trang Phân quyền & liên kết
Trưởng họ và người đang quản lý ít nhất một nhánh. Người khác không thấy mục **Phân quyền** trên menu.

## Sửa quyền của một tài khoản
1. Mở **Phân quyền** trên menu. Tab **Phân quyền** liệt kê mọi tài khoản (trưởng họ) hoặc những người trong nhánh của bạn. Ngay trên danh sách có ô tìm "Tìm theo tên, email, hồ sơ, nhánh…" và ô lọc vai trò (chỉ trưởng họ).
   Mỗi dòng hiện vai trò, email, hồ sơ đã liên kết, các nhánh đang quản lý và bốn icon quyền: tạo sự kiện, đóng góp kho lưu trữ, xuất dữ liệu, cần trưởng họ duyệt. Icon tô màu là đang bật, icon mờ có gạch chéo là đang tắt. Trưởng họ hiện **Mọi quyền**.
2. Bấm **Sửa quyền** để mở **Chỉnh sửa quyền**:
   - **Quản lý nhánh**: chọn người gốc ở **Giao thêm nhánh…**, hoặc bỏ một nhánh đã giao.
   - **Quyền khác**:
     - **Tạo sự kiện** (chỉ trưởng họ đổi được).
     - **Đóng góp kho lưu trữ** (chỉ trưởng họ đổi được). Tắt thì người đó vẫn tải được ảnh hồ sơ của mình và ảnh sự kiện họ quản lý.
     - **Xuất dữ liệu** (chỉ trưởng họ đổi được, mặc định tắt). Bật thì người đó thấy nút **Xuất Excel** ở trang Thành viên, Quan hệ và nút **Xuất ảnh** ở trang Cây gia phả. File chỉ chứa dữ liệu người đó đang được xem, trường Riêng tư vẫn để trống.
     - **Cần trưởng họ duyệt** (xem mục dưới).
   - **Tài khoản** (chỉ trưởng họ): **Gỡ liên kết hồ sơ** (người đó không còn là chủ hồ sơ, vẫn giữ các nhánh đã được giao) hoặc **Gỡ khỏi gia phả** (không xem được gia phả nữa, mất mọi quyền).
3. Bấm **Lưu thay đổi**.

Thu hồi một nhánh thì các nhánh con người đó đã giao tiếp cho người khác cũng bị thu hồi theo.

Gỡ một tài khoản khỏi gia phả thì các nhánh người đó đã giao tiếp vẫn giữ nguyên.

Liên kết tài khoản với hồ sơ không tự giao nhánh nào. Muốn người đó sửa gia phả thì giao nhánh cho họ.

## Chế độ cần trưởng họ duyệt
Bật cho một tài khoản thì mọi thay đổi của người đó chỉ có hiệu lực sau khi trưởng họ duyệt:
- Sửa cây (thêm, sửa, xóa người và quan hệ, sửa hồ sơ chưa liên kết trong nhánh): người đó **Gửi duyệt** bản nháp thay vì **Xuất bản**. Xem bài "Bản nháp, xuất bản và trưởng họ duyệt".
- Giao, thu hồi nhánh, bật/tắt chế độ duyệt của người khác và lời mời: nút đổi thành **Gửi trưởng họ duyệt**. Chưa đổi quyền, chưa gửi email cho tới khi trưởng họ duyệt ở thẻ **Yêu cầu phân quyền** đầu trang này (bấm **Duyệt và đổi quyền**, **Duyệt và gửi lời mời** hoặc **Từ chối**, rồi xác nhận). Hạn lời mời tính từ lúc duyệt.

Người đó vẫn tự sửa được hồ sơ của chính mình. Các nhánh và lời mời họ đã giao trước đó không bị ảnh hưởng.

Ai bật/tắt được: trưởng họ, hoặc người đã giao nhánh cho tài khoản đó (nếu chính người này cũng đang cần duyệt thì việc bật/tắt thành yêu cầu chờ trưởng họ duyệt). Thẻ **Yêu cầu của bạn** đầu trang Phân quyền & liên kết liệt kê các yêu cầu đã gửi; bấm **Rút lại** khi còn chờ.

## Lịch sử phân quyền
Tab **Lịch sử** (chỉ trưởng họ, cạnh tab **Phân quyền** trong thẻ thứ hai của trang) ghi lại việc giao và thu hồi nhánh, đổi quyền, bật/tắt chế độ duyệt, gửi, duyệt, từ chối yêu cầu, liên kết và gỡ hồ sơ, gửi lời mời, xóa thành viên, xóa quan hệ, đổi quy tắc. Mỗi dòng là một câu ngắn, ví dụ "Giao nhánh #12 Lê Văn A cho #5 Lê Thị B". Gắn, gỡ khuôn mặt và đổi chế độ xem không ghi vào đây. Bấm tên người để mở hồ sơ. Thay đổi nội dung gia phả (thêm, sửa hồ sơ, quan hệ) xem ở trang **Yêu cầu chỉnh sửa**.

## Lưu ý
- Ứng dụng chưa có chức năng chuyển vai trò trưởng họ cho người khác.
- Muốn biết mình đang có quyền gì, có thể hỏi chatbot "Tôi có những quyền gì trong gia phả này?".

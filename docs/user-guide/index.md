# Hướng dẫn sử dụng Gia Phả Số

Mỗi bài là một việc người dùng hay làm. Chatbot (tool `get_help`) tìm bài theo từ khóa trong phần đầu mỗi file, rồi trả lời theo đúng nội dung bài. Định dạng một bài:

```
---
id: ten-file-khong-duoi
title: Tiêu đề, trùng với dòng trong mục lục
keywords: [cụm từ người dùng hay hỏi, ...]
roles: [OWNER, MEMBER, GUEST]
page: /trees/{treeId}/tree
---
Nội dung, tối đa 4.500 ký tự.
```

`roles`: OWNER là trưởng họ, MEMBER là thành viên đã liên kết hồ sơ, GUEST là người được mời chỉ để xem. `page` là trang chính của việc đó (không bắt buộc). Thêm bài mới thì thêm cả một dòng vào mục lục dưới đây; test `user-guide.test.ts` kiểm tra định dạng và các câu hỏi thường gặp.

## Tài khoản

- [Đăng ký, đăng nhập và quên mật khẩu](tai-khoan.md): tạo tài khoản bằng email hoặc Google, xác thực email, đặt lại mật khẩu.
- [Đổi cách xưng hô](cach-xung-ho.md): chọn bộ từ gọi như Bố / mẹ, Ba / má hoặc tự đặt từng từ.

## Gia phả và thành viên

- [Tạo gia phả mới](tao-gia-pha.md): tạo gia phả cho dòng họ, sửa tên, quê gốc, lời giới thiệu.
- [Xem và tùy chỉnh cây gia phả](cay-gia-pha.md): đổi kiểu sơ đồ, tìm người, lọc, tô màu, xuất ảnh sơ đồ.
- [Thêm thành viên vào gia phả](them-thanh-vien.md): thêm con, vợ chồng, cha mẹ hoặc liên kết hồ sơ từ gia phả khác.
- [Sửa hồ sơ thành viên](sua-ho-so.md): sửa thông tin, ngày mất và ngày giỗ âm lịch, ẩn thông tin riêng tư.
- [Thêm và sửa quan hệ](quan-he.md): nối cha mẹ – con, vợ chồng, con nuôi giữa hai người đã có.
- [Xóa thành viên hoặc quan hệ](xoa-thanh-vien.md): xóa người, xóa quan hệ và lý do không xóa được.
- [Đọc gia phả giấy bằng AI](doc-gia-pha-giay.md): chụp ảnh hoặc dùng bản PDF gia phả cũ để AI liệt kê người và quan hệ.

## Duyệt và theo dõi thay đổi

- [Bản nháp, gửi duyệt và xuất bản](ban-nhap.md): mọi thay đổi vào bản nháp trước, rồi xuất bản hoặc gửi trưởng họ duyệt.
- [Duyệt yêu cầu chỉnh sửa](duyet-yeu-cau.md): trưởng họ duyệt hoặc từ chối thay đổi người khác gửi lên.
- [Xem lịch sử thay đổi](lich-su.md): ai đã sửa gì, lúc nào trong gia phả.
- [Quy tắc gia phả](quy-tac.md): kiểm tra tuổi, năm sinh, năm mất hợp lý khi nhập dữ liệu.

## Chia sẻ và phân quyền

- [Mời người thân tham gia](moi-thanh-vien.md): gửi lời mời qua email, liên kết người được mời với hồ sơ của họ.
- [Phân quyền và giao quản lý nhánh](phan-quyen.md): giao nhánh, quyền tạo sự kiện, quyền đóng góp kho, chế độ cần duyệt.
- [Công khai gia phả cho người ngoài xem](cong-khai.md): bật đường dẫn công khai hoặc chuyển về riêng tư.

## Sự kiện và tư liệu

- [Tạo sự kiện, giỗ họ, họp họ](su-kien.md): tạo sự kiện, mời khách, chấp nhận hoặc từ chối lời mời.
- [Dòng thời gian và lịch](dong-thoi-gian.md): xem ngày sinh, ngày mất, sự kiện theo thời gian và trên lịch.
- [Kho lưu trữ ảnh, tài liệu và album](kho-luu-tru.md): thêm tư liệu, tạo album, tìm và lọc tư liệu.

## Xuất bản và AI

- [Xuất cuốn gia phả PDF](xuat-gia-pha.md): tạo cuốn gia phả để in, chọn khổ giấy và các phần cần in.
- [Hỏi đáp AI](hoi-dap-ai.md): hỏi trợ lý về dòng họ, gửi ảnh, nói thay vì gõ, số câu hỏi mỗi ngày.
- [Bật trợ lý AI cho gia phả](bat-tro-ly-ai.md): trưởng họ đồng ý gửi dữ liệu sang AI, ẩn chi tiết người còn sống.
- [AI viết giúp tiểu sử](ai-viet-tieu-su.md): AI soạn tiểu sử, phả ký và nhãn "AI tạo".

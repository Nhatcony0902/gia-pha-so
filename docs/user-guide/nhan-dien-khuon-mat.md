---
id: nhan-dien-khuon-mat
title: Nhận diện khuôn mặt trong ảnh
keywords: [nhận diện khuôn mặt, khuôn mặt, gương mặt, nhận ra người, đây là ai, ai trong ảnh, người trong ảnh là ai, gắn người vào ảnh, nhóm khuôn mặt, ảnh có người này, chưa xác định, đã xác nhận, hủy nhận diện]
roles: [OWNER, MEMBER, GUEST]
page: /trees/{treeId}/archive
---
# Nhận diện khuôn mặt trong ảnh
Ứng dụng tìm khuôn mặt trong ảnh của gia phả và gom ảnh theo từng người, giống mục "Người" của Google Photos. Mỗi người trong cây là một nhóm. Một ảnh nhiều người thì nằm trong nhóm của từng người, còn một khuôn mặt chỉ thuộc một người.
## Ai làm được
- Mọi người trong gia phả xem được các nhóm khuôn mặt, mục **Ảnh có người này** trên trang hồ sơ, tên người trên ảnh và hỏi chatbot "đây là ai", trong phạm vi các ảnh mình được xem.
- Chỉ **Trưởng họ** xác nhận khuôn mặt là của ai, hoặc bỏ ảnh nhận diện nhầm.
## Ảnh nào được nhận diện
- Ảnh tải lên sau khi máy chủ có dịch vụ nhận diện: ảnh trong **Kho lưu trữ**, ảnh sự kiện và ảnh hồ sơ đang **hiện**. Ảnh cũ không được quét lại.
- Không nhận diện video, tài liệu và ảnh hồ sơ đang ẩn. Ẩn một ảnh hồ sơ thì dữ liệu khuôn mặt của ảnh đó bị xóa.
## Xem khuôn mặt
Mở **Kho lưu trữ**, ở cột trái mục **Khuôn mặt**:
- **Chưa xác định**: các khuôn mặt chưa được xác nhận, khuôn mặt giống nhau được gom thành một nhóm. Nhóm giống người đã xác nhận thì có sẵn tên gợi ý. Bấm vào khuôn mặt để xem ảnh, khuôn mặt đó được đánh dấu bằng một ô vuông.
- **Đã xác nhận**: danh sách người đã có khuôn mặt, tìm theo tên hoặc mã ở ô **Tìm người** (cột trái). Bấm vào một người để xem các ảnh có người đó; bấm tên người ở đầu trang để sang trang hồ sơ.
- Ảnh đã xác nhận có một người cũng nằm trong album **Hồ sơ** của người đó trong Kho lưu trữ.
## Xác nhận khuôn mặt (trưởng họ)
Ứng dụng không tự gắn tên cho khuôn mặt nào. Mọi khuôn mặt đều chờ trưởng họ xác nhận.
- Ở **Chưa xác định**, kiểm tra tên gợi ý hoặc chọn người ở ô **Chọn người**, rồi bấm dấu tích để xác nhận cả nhóm.
- Bấm dấu X: nhóm có tên gợi ý thì bỏ gợi ý đó (gợi ý sai); nhóm chưa có tên thì bỏ qua nhóm (người ngoài họ).
- Nhận diện nhầm: rê chuột vào ảnh, bấm X rồi bấm **Bỏ ảnh** (làm được cả ở mục **Ảnh có người này** trên hồ sơ). Khuôn mặt đó được nhận diện lại và chuyển vào **Chưa xác định**, có thể vẫn kèm tên gợi ý cũ; nó chỉ về lại người đó khi bạn bấm dấu tích.
- Xác nhận càng nhiều khuôn mặt cho một người thì gợi ý cho ảnh sau càng đúng.
## Hỏi chatbot "đây là ai"
Ở **Hỏi đáp AI**, gửi kèm một ảnh và hỏi "Đây là ai?". Chatbot so khuôn mặt với các khuôn mặt đã xác nhận, trả lời tên (hoặc "có thể là" khi chưa chắc) và hiện vài ảnh có người đó. Ảnh gửi kèm không được lưu.
## Quyền riêng tư
- Ảnh hiện ra (trong Kho lưu trữ, trên trang hồ sơ, trong chatbot) chỉ gồm ảnh người xem được phép xem. Thông tin Riêng tư của hồ sơ vẫn ẩn như bình thường.
- Trang công khai của gia phả không hiện dữ liệu khuôn mặt.

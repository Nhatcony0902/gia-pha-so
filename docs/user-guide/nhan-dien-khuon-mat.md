---
id: nhan-dien-khuon-mat
title: Nhận diện khuôn mặt trong ảnh
keywords: [nhận diện khuôn mặt, khuôn mặt, gương mặt, nhận ra người, đây là ai, ai trong ảnh, người trong ảnh là ai, gắn người vào ảnh, nhóm khuôn mặt, ảnh có người này, chưa xác định, đã xác nhận, hủy nhận diện, xác nhận khuôn mặt, gắn tên khuôn mặt, bỏ ảnh, bỏ qua khuôn mặt, nhận diện nhầm]
roles: [OWNER, MEMBER, GUEST]
page: /trees/{treeId}/faces
---
# Nhận diện khuôn mặt trong ảnh
Ứng dụng tìm khuôn mặt trong ảnh của gia phả và gom ảnh theo từng người, giống mục "Người" của Google Photos. Mỗi người trong cây là một nhóm. Một ảnh nhiều người thì nằm trong nhóm của từng người, còn một khuôn mặt chỉ thuộc một người.
## Ai làm được
- Mọi người trong gia phả xem được các nhóm khuôn mặt, mục **Ảnh có người này** trên trang hồ sơ, tên người trên ảnh và hỏi chatbot "đây là ai", trong phạm vi các ảnh mình được xem. Người không phải trưởng họ chỉ thấy tên gợi ý, không có nút.
- Chỉ **Trưởng họ** xác nhận khuôn mặt là của ai, bỏ gợi ý sai, bỏ qua nhóm, hoặc bỏ ảnh nhận diện nhầm.
## Ảnh nào được nhận diện
- Ảnh tải lên khi máy chủ đã bật dịch vụ nhận diện: ảnh trong **Kho lưu trữ**, ảnh sự kiện và ảnh hồ sơ đang **Công khai**. Ảnh tải lên trước đó không được quét lại. Máy chủ chưa bật thì không có mục **Khuôn mặt**.
- Nhận diện chạy nền sau khi tải lên, nên khuôn mặt hiện sau một lúc. Mặt quá nhỏ (cạnh dưới 36 điểm ảnh) hoặc quá mờ thì bỏ qua.
- Không nhận diện video, tài liệu và ảnh hồ sơ **Riêng tư**. Chuyển ảnh hồ sơ sang Riêng tư thì dữ liệu khuôn mặt của ảnh đó bị xóa (cả các xác nhận cũ); chuyển lại Công khai thì ảnh được nhận diện lại.
## Xem khuôn mặt
Mở **Kho lưu trữ**, ở cột trái mục **Khuôn mặt**:
- **Chưa xác định**: các khuôn mặt chưa được xác nhận, khuôn mặt giống nhau được gom thành một nhóm (hiện tối đa 8 mặt, còn lại ghi +N). Nhóm giống người đã xác nhận thì có sẵn tên gợi ý và nằm trước. Bấm vào khuôn mặt để xem ảnh, khuôn mặt đó được đánh dấu bằng một ô vuông.
- **Đã xác nhận**: danh sách người đã có khuôn mặt, kèm số ảnh. Tìm theo tên hoặc mã ở ô **Tìm người** (cột trái). Bấm vào một người để xem các ảnh có người đó; bấm tên người ở đầu trang để sang trang hồ sơ, **Quay lại** để về danh sách.
- Khi xem ảnh trong kho, mặt đã xác nhận có khung kèm tên, bấm vào để mở hồ sơ.
- Ảnh đã xác nhận có một người cũng nằm trong album **Hồ sơ** của người đó trong Kho lưu trữ.
## Xác nhận khuôn mặt (trưởng họ)
Ứng dụng không tự gắn tên cho khuôn mặt nào. Mọi khuôn mặt đều chờ trưởng họ xác nhận.
- Ở **Chưa xác định**, kiểm tra tên gợi ý hoặc chọn người ở ô **Chọn người**, rồi bấm dấu tích (**Xác nhận**) để xác nhận cả nhóm. Ảnh đã có người đó được xác nhận thì mặt trong ảnh ấy được bỏ qua.
- Bấm dấu X: nhóm có tên gợi ý thì là **Không phải** (bỏ gợi ý; các mặt vẫn ở Chưa xác định, không được tự gợi ý lại, bạn phải tự chọn người); nhóm chưa có tên thì là **Bỏ qua** (người ngoài họ, nhóm biến mất và chưa có cách hoàn tác).
- Nhận diện nhầm: ở **Đã xác nhận** hoặc mục **Ảnh có người này** trên hồ sơ, rê chuột vào ảnh, bấm X rồi bấm **Bỏ ảnh**. Khuôn mặt đó được nhận diện lại và chuyển vào **Chưa xác định**, có thể vẫn kèm tên gợi ý cũ; nó chỉ về lại người đó khi bạn bấm dấu tích.
- Xác nhận càng nhiều khuôn mặt cho một người thì gợi ý cho ảnh sau càng đúng.
## Hỏi chatbot "đây là ai"
Ở **Hỏi đáp AI**, bấm nút kẹp giấy (**Đính kèm file**) để gửi một ảnh và hỏi "Đây là ai?". Chatbot so tối đa 5 khuôn mặt rõ nhất với các khuôn mặt đã xác nhận, trả lời tên (hoặc "có thể là" khi chưa chắc) và hiện tối đa 6 ảnh có người đó. Ảnh gửi kèm không được lưu và trừ vào số ảnh được gửi mỗi ngày (bài "Hỏi đáp AI"). Máy chủ chưa bật nhận diện thì chatbot không đoán người trong ảnh.
## Quyền riêng tư
- Ảnh hiện ra (trong Kho lưu trữ, trên trang hồ sơ, trong chatbot) chỉ gồm ảnh người xem được phép xem. Thông tin Riêng tư của hồ sơ vẫn ẩn như bình thường.
- Người ngoài xem trang công khai của gia phả không thấy mục **Khuôn mặt** (Chưa xác định, Đã xác nhận). Họ vẫn thấy khung tên trên ảnh đã xác nhận và mục **Ảnh có người này** trên hồ sơ.

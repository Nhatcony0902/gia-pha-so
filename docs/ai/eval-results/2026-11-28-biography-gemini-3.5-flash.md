# Đánh giá AI viết tiểu sử (LMS-015) – 2026-11-28 17:47 UTC

- Model: `gemini-3.5-flash`, dự phòng `gemini-3.5-flash-lite`
- Dòng họ mẫu Lê Đình (`seed-tree-le-dinh-an-phu`), 13 bản nháp trên 12 hồ sơ, viết được 13.
- Cột "Cảnh báo tự động": năm hoặc tên riêng trong bản nháp không có trong dữ kiện gửi cho AI (`checkDraft`).
- Cột "Câu bịa" và "Văn phong (1–5)": chấm tay sau khi so từng bản nháp với dữ kiện của hồ sơ.

| # | Người | Kiểu | Chế độ | Lý do chọn | Thời gian | Cảnh báo tự động | Câu bịa | Văn phong (1–5) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Lê Đình Khang | Phả ký | chia sẻ | Cụ tổ, có tên gọi khác, hai vợ, 5 con | 1.9s (gemini-3.5-flash-lite) | 0 | 0 | 3 ("là thầy đồ, làm nghề thầy đồ" lặp) |
| 2 | Lê Đình Khang | Tiểu sử | chia sẻ | Cùng người, kiểu tiểu sử | 14.3s (gemini-3.5-flash-lite) | 0 | 1: "sinh … tại Làng An Phú" (dữ liệu chỉ có quê quán) | 4 |
| 3 | Phạm Thị Lụa | Phả ký | chia sẻ | Vợ cả, ít dữ kiện, ngày sinh chỉ có năm | 1.6s (gemini-3.5-flash-lite) | 0 | 0 | 4 |
| 4 | Đỗ Thị Hiền | Tiểu sử | chia sẻ | Vợ kế, có tiểu sử sẵn | 1.3s (gemini-3.5-flash-lite) | 0 | 0 | 4 (bỏ sót chi tiết chợ Rồng) |
| 5 | Lê Đình Phúc | Phả ký | chia sẻ | Con trưởng, giữ việc họ | 1.3s (gemini-3.5-flash-lite) | 0 | 0 | 4 |
| 6 | Lê Thị Mai | Tiểu sử | chia sẻ | Con gái lấy chồng họ khác | 1.7s (gemini-3.5-flash-lite) | 0 | 0 | 4 (bỏ sót làng Cổ Lễ) |
| 7 | Lê Đình Lộc | Tiểu sử | chia sẻ | Hai lần kết hôn, có con nuôi | 1.7s (gemini-3.5-flash-lite) | 0 | 0 | 4 |
| 8 | Lê Đình Dũng | Phả ký | chia sẻ | Liệt sĩ mất trẻ, không vợ con | 1.2s (gemini-3.5-flash-lite) | 0 | 0 | 5 |
| 9 | Đinh Văn Kiên | Tiểu sử | chia sẻ | Con rể đã mất | 1.1s (gemini-3.5-flash-lite) | 0 | 0 | 4 |
| 10 | Lê Đình Thọ | Tiểu sử | chia sẻ | Còn sống, gia phả chia sẻ chi tiết | 31.9s (gemini-3.5-flash-lite) | 0 | 0 | 4 |
| 11 | Lê Đình An | Phả ký | chia sẻ | Con nuôi, còn sống | 1.3s (gemini-3.5-flash-lite) | 0 | 1: "con nuôi thứ 3" (dữ liệu: con thứ 3 trong nhà, là con nuôi) | 3 |
| 12 | Lê Đình Hùng | Tiểu sử | ẩn người còn sống | Còn sống, gia phả ẩn chi tiết (ADR-0008) | 1s (gemini-3.5-flash-lite) | 0 | 0 | 4 |
| 13 | Lê Thị Hương | Phả ký | ẩn người còn sống | Còn sống, bị ẩn, có tiểu sử sẵn | 1s (gemini-3.5-flash-lite) | 0 | 0 | 5 |

## Kết quả (Claude chấm khi soạn LMS-015, 2026-11-29; nhóm cần đọc lại)

- **Câu sai so với dữ liệu: 2/13 bản nháp** (mục tiêu 0, **chưa đạt**). Cả hai là suy diễn nhỏ: lấy quê quán làm nơi sinh, và gộp "con thứ 3" với "con nuôi" thành "con nuôi thứ 3". Không có năm, tên người, nghề nghiệp hay sự kiện bịa; `checkDraft` không có cảnh báo nào và cũng không bắt được hai lỗi này (không phải năm hay tên riêng).
- **Văn phong trung bình: 4,0/5.** Lỗi hay gặp: lặp từ, bỏ sót một chi tiết của tiểu sử có sẵn.
- **Chế độ ẩn người còn sống (#12, #13):** không lộ nghề nghiệp, nơi ở, tiểu sử; bản nháp chỉ có tên, năm sinh, đời và quan hệ.
- **Model:** cả 13 bản do `gemini-3.5-flash-lite` (dự phòng) viết vì `gemini-3.5-flash` hết quota ngày (429) hoặc treo quá 30 s. Nên chạy lại khi model chính có quota.

### Các lần chỉnh prompt trong ngày

| Lần | Thay đổi | Câu sai | Ghi chú |
| --- | --- | --- | --- |
| 1 | Prompt đầu, temperature 0,4 | 2 | "sinh tại" từ quê quán (×2); chép nguyên câu tiểu sử cũ, "làm nghề Thợ dệt" |
| 2 | Giải thích nghĩa từng trường (quê quán ≠ nơi sinh, cha/mẹ nuôi), cấm chép nguyên câu | 6 | Hết chép nguyên văn nhưng tự thêm hoàn cảnh: "ở vậy nuôi con", "cùng chồng nuôi dạy các con", "con chung và riêng", "con nuôi thứ ba" |
| 3 | Cấm suy diễn hoàn cảnh/quan hệ, phả ký ghi "quê ở…", temperature 0,2 | 2 | Bảng trên |

Vì vậy giao diện bắt người dùng đọc và sửa trước khi lưu, và tiểu sử lưu từ AI mang nhãn "AI tạo" cho tới khi Admin xác nhận.

## Bản nháp

### 1. Lê Đình Khang – Phả ký

> Cụ Lê Đình Khang, tên gọi khác Cụ Đồ Khang, thuộc đời 1, sinh ngày 12 tháng 3 năm 1905, quê ở Làng An Phú, Nam Định. Cụ là thầy đồ, làm nghề thầy đồ dạy chữ Nho cho trẻ con trong làng An Phú từ năm 1925, năm 1932 cùng các cụ trong làng góp công dựng nhà thờ họ Lê Đình, và sau năm 1954 chuyển sang dạy chữ quốc ngữ ở lớp bình dân học vụ. Cụ từ trần vào ngày 4 tháng 11 năm 1988, hưởng thọ 83 tuổi, an táng tại Nghĩa trang làng An Phú. Các đời vợ của cụ gồm có bà Phạm Thị Lụa và bà Đỗ Thị Hiền. Cụ sinh hạ các con lần lượt là Lê Đình Phúc, Lê Thị Mai, Lê Đình Lộc, Lê Đình Thọ và Lê Thị Hạnh.

### 2. Lê Đình Khang – Tiểu sử

> Lê Đình Khang, còn gọi là Cụ Đồ Khang, sinh ngày 12 tháng 3 năm 1905 tại Làng An Phú, Nam Định, thuộc đời thứ nhất của dòng họ. Ông làm nghề thầy đồ, bắt đầu dạy chữ Nho cho trẻ con trong làng An Phú từ năm 1925. Đến năm 1932, ông cùng các cụ trong làng góp công dựng nhà thờ họ Lê Đình, rồi sau năm 1954 chuyển sang dạy chữ quốc ngữ ở lớp bình dân học vụ. Ông lần lượt gắn bó gia đình với người vợ Phạm Thị Lụa và người vợ Đỗ Thị Hiền. Các con của ông gồm có Lê Đình Phúc là con thứ nhất, Lê Thị Mai là con thứ hai, Lê Đình Lộc là con thứ ba, Lê Đình Thọ là con thứ tư và Lê Thị Hạnh là con thứ năm.
> 
> Ông qua đời ngày 4 tháng 11 năm 1988, hưởng thọ 83 tuổi, và an nghỉ tại Nghĩa trang làng An Phú.

### 3. Phạm Thị Lụa – Phả ký

> Cụ bà Phạm Thị Lụa thuộc đời thứ 1, sinh năm 1908, làm nghề thợ dệt vải. Cụ là vợ cả của ông Lê Đình Khang. Cụ qua đời vào ngày 21 tháng 7 năm 1940, hưởng dương 32 tuổi, nguyên nhân mất vì bệnh thương hàn. Cụ sinh được các con theo thứ tự: con trai cả Lê Đình Phúc, con gái thứ hai Lê Thị Mai.

### 4. Đỗ Thị Hiền – Tiểu sử

> Cụ bà Đỗ Thị Hiền sinh ngày 10 tháng 2 năm 1915 và qua đời ngày 15 tháng 8 năm 2009 ở tuổi 94, thuộc đời thứ 1 trong dòng họ. Sinh thời, cụ làm nghề buôn bán vải. 
> 
> Từ năm 1941, cụ là vợ kế của ông Lê Đình Khang. Cụ là mẹ của Lê Đình Lộc là con thứ ba, Lê Đình Thọ là con thứ tư, và Lê Thị Hạnh là con thứ năm trong nhà.

### 5. Lê Đình Phúc – Phả ký

> Cụ ông Lê Đình Phúc thuộc đời thứ 2, là con trưởng của cụ Lê Đình Khang và cụ Phạm Thị Lụa, sinh ngày 20 tháng 5 năm 1928, quê ở làng An Phú, Nam Định. Cụ làm nghề nông dân, từng đi dân công hỏa tuyến thời kháng chiến chống Pháp, giữ việc trưởng họ từ năm 1988 và cả đời trông nom nhà thờ họ. Cụ từ trần vào ngày 2 tháng 10 năm 2010, hưởng thọ 82 tuổi. Vợ cụ là bà Vũ Thị Tâm. Các con của cụ theo thứ tự là Lê Đình Hùng, Lê Thị Lan, Lê Đình Dũng.

### 6. Lê Thị Mai – Tiểu sử

> Bà Lê Thị Mai sinh ngày 9 tháng 9 năm 1931, là con thứ hai trong gia đình của cha là Lê Đình Khang và mẹ là Phạm Thị Lụa, thuộc đời thứ 2 trong dòng họ. Trong cuộc đời mình, bà làm nghề thợ may và gắn bó với người chồng là Nguyễn Văn Bảo. 
> 
> Vợ chồng bà sinh được hai người con là Nguyễn Thị Thu sinh năm 1956 và Nguyễn Văn Tài sinh năm 1960. Bà Mai đã qua đời vào ngày 3 tháng 3 năm 2015, hưởng thọ 83 tuổi.

### 7. Lê Đình Lộc – Tiểu sử

> Ông Lê Đình Lộc, còn được gọi là Ông giáo Lộc, thuộc đời thứ 2 trong dòng họ, sinh ngày 17 tháng 8 năm 1942, là con thứ 3 của cụ Lê Đình Khang và cụ Đỗ Thị Hiền. Ông qua đời ngày 25 tháng 1 năm 2019, hưởng thọ 76 tuổi. Sinh thời, ông làm nghề giáo viên Toán và đã dạy môn này ở trường cấp ba Nam Trực hơn ba mươi năm.
> 
> Ông từng kết hôn với bà Trần Thị Nga và ly hôn vào năm 1975, sau đó ông kết hôn với bà Hoàng Thị Yến vào năm 1978. Ông có các con là Lê Đình Toàn là con thứ nhất, Lê Thị Ngọc là con thứ 2, và Lê Đình An là con thứ 3 (con nuôi, được hai vợ chồng nhận nuôi vào năm 1986).

### 8. Lê Đình Dũng – Phả ký

> Ông Lê Đình Dũng thuộc đời thứ 3, là con thứ 3 của cụ Lê Đình Phúc và cụ Vũ Thị Tâm, sinh ngày 14 tháng 2 năm 1958. Ông là bộ đội, nhập ngũ năm 1976. Ông đã hy sinh ngày 17 tháng 2 năm 1979, hưởng dương 21 tuổi, khi bảo vệ biên giới phía Bắc ở Hà Giang, được công nhận là liệt sĩ và an táng tại Nghĩa trang liệt sĩ Vị Xuyên, Hà Giang.

### 9. Đinh Văn Kiên – Tiểu sử

> Ông Đinh Văn Kiên sinh năm 1947, thuộc đời thứ 2 trong dòng họ, qua đời vào ngày 30 tháng 6 năm 2020 ở tuổi 73. Sinh thời, ông làm nghề thuyền trưởng tàu biển chạy tuyến Hải Phòng – Hồng Kông.
> 
> Ông gắn bó vợ chồng với bà Lê Thị Hạnh. Tổ ấm của ông bà có hai người con là Đinh Thị Hà sinh năm 1975 là con thứ nhất và Đinh Văn Long sinh năm 1977 là con thứ hai.

### 10. Lê Đình Thọ – Tiểu sử

> Ông Lê Đình Thọ sinh ngày 15 tháng 1 năm 1945, thuộc đời thứ 2 trong dòng họ, là người con thứ 4 của cha Lê Đình Khang và mẹ Đỗ Thị Hiền. Ông hiện đang sinh sống tại làng An Phú, Nam Định. Ông có vợ là Bùi Thị Hoa và các con gồm Lê Đình Minh (con thứ 1), Lê Đình Quang (con thứ 2), và Lê Thị Thảo (con thứ 3).
> 
> Ông làm nghề kỹ sư thủy lợi (đã nghỉ hưu). Trong công việc, ông từng tham gia xây dựng hệ thống đê sông Đào và đã nghỉ hưu vào năm 2005. Sau khi về quê lo việc họ, ông đã chép lại cuốn gia phả chữ Nho sang chữ quốc ngữ vào năm 2012.

### 11. Lê Đình An – Phả ký

> Ông Lê Đình An thuộc đời thứ 3, là con nuôi thứ 3 của ông Lê Đình Lộc và bà Hoàng Thị Yến, sinh năm 1985. Ông được ông Lộc và bà Yến nhận làm con nuôi vào năm 1986. Hiện nay ông làm nghề lập trình viên và đang sinh sống tại Đà Nẵng.

### 12. Lê Đình Hùng – Tiểu sử (ẩn chi tiết người còn sống)

> Ông Lê Đình Hùng sinh năm 1952, thuộc đời thứ 3 trong dòng họ, là con trưởng trong gia đình có cha là ông Lê Đình Phúc và mẹ là bà Vũ Thị Tâm. 
> 
> Ông kết hôn cùng bà Phan Thị Dung. Vợ chồng ông sinh được hai người con là anh Lê Đình Tuấn sinh năm 1980 và chị Lê Thị Hương sinh năm 1983.

### 13. Lê Thị Hương – Phả ký (ẩn chi tiết người còn sống)

> Bà Lê Thị Hương là người đời thứ 4, sinh năm 1983, là con thứ hai của ông Lê Đình Hùng và bà Phan Thị Dung. Bà kết hôn với ông Mai Văn Trí và sinh được một người con gái là Mai Thị Ngân.

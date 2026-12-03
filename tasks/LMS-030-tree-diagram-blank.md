# LMS-030: Sơ đồ cây gia phả trống khi không có bản nháp

- **Trạng thái:** In Progress
- **Owner:** Nhật
- **Sprint:** Sprint 08
- **Liên quan:** commit `0ab8e72` (Sơn), PR #22, `src/frontend/src/pages/FamilyTreePage.tsx`

## Lỗi
Trang Cây gia phả (và tab Thành viên, Quan hệ) hiện header "54 thành viên, 86 quan hệ" nhưng vùng sơ đồ trống. Gặp với mọi tài khoản, trên mọi gia phả, khi người xem không có bản nháp.

## Nguyên nhân
`<main>` dùng lưới 3 hàng `auto auto minmax(0,1fr)` cho: thanh breadcrumb, `DraftBar`, khung nội dung. `DraftBar` trả `null` khi không có bản nháp, nên khung nội dung tự xếp vào hàng `auto` thứ hai và cao 0px. React Flow báo "The parent container needs a width and a height".

## Sửa
Ghim khung nội dung vào hàng 3 (`row-start-3`). Không có bản nháp thì hàng 2 rỗng, cao 0.

## Tiêu chí chấp nhận
- [x] Sơ đồ hiện khi không có bản nháp (đã kiểm tra bằng trình duyệt headless, gia phả Lê Đình)
- [x] Tab Thành viên, Quan hệ có chiều cao đầy đủ
- [ ] Kiểm tra lại trên web khi có bản nháp (thanh bản nháp hiện ở hàng 2, sơ đồ bên dưới)

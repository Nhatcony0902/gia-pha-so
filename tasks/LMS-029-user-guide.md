# LMS-029: Viết lại bộ hướng dẫn sử dụng cho chatbot (docs/user-guide)

- **Trạng thái:** In Progress
- **Owner:** Nhật
- **Sprint:** Sprint 08
- **Liên quan:** commit `0ab8e72` (Sơn, "Improve AI"), PR #22, `src/backend/src/modules/ai/user-guide.ts`

## Bối cảnh
Commit "Improve AI" thêm tool `get_help` cho chatbot, đọc hướng dẫn sử dụng từ `docs/user-guide/`, nhưng thư mục này chưa từng được commit. Sau khi merge PR #22:
- 5 test trong `user-guide.test.ts` fail (ENOENT `docs/user-guide`).
- Chatbot chạy không có `get_help`, không trả lời được câu hỏi "làm sao để…".

## Tiêu chí chấp nhận
- [x] `docs/user-guide/index.md` (mục lục theo nhóm) và 23 bài, đúng định dạng `buildGuide` yêu cầu (front matter `id`, `title`, `keywords`, `roles`, `page`; tối đa 4.500 ký tự mỗi bài)
- [x] Nội dung theo giao diện hiện tại: đúng tên trang, tên nút, ai làm được việc gì
- [x] Đủ 13 bài mà test câu hỏi thường gặp cần (`moi-thanh-vien`, `cach-xung-ho`, `xuat-gia-pha`, `sua-ho-so`, `cong-khai`, `them-thanh-vien`, `tai-khoan`, `xoa-thanh-vien`, `kho-luu-tru`, `su-kien`, `cay-gia-pha`, `phan-quyen`, `hoi-dap-ai`)
- [x] Câu hỏi về việc ứng dụng không có (nhập GEDCOM) không khớp bài nào
- [x] `npm test -w @family-tree/api` qua hết
- [ ] Hỏi thử chatbot vài câu "làm sao để…" trên web

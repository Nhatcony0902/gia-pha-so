# Gia Phả Số

Ứng dụng web số hóa gia phả: hồ sơ thành viên, sơ đồ phả hệ, sự kiện và kho tư liệu, nhiều người cùng đóng góp có phân quyền, xuất cuốn gia phả PDF, và chatbot AI trả lời câu hỏi về gia phả.

## Chạy nhanh

Cần Node.js 22+, npm 10+ và Docker.

```bash
cp src/.env.example src/.env
cp src/backend/.env.example src/backend/.env
docker compose up -d
cd src && npm ci && npm run db:setup && npm run dev
```

Mở http://localhost:5173, đăng nhập `admin@example.com` / `abcd1234`.

Chi tiết (Windows, khóa Gemini / Cloudinary, tài khoản mẫu, lỗi thường gặp): [docs/getting-started.md](docs/getting-started.md).

## Công nghệ

- **Frontend:** React 18, Vite, TypeScript, Tailwind CSS, TanStack Query, React Flow + ELK
- **Backend:** NestJS 11, Prisma 6, PostgreSQL 16 + pgvector
- **Nhận diện khuôn mặt:** dịch vụ Python riêng (FastAPI + InsightFace, chạy CPU trong Docker)
- **Dịch vụ ngoài:** Google Gemini (AI), Cloudinary (lưu file), Google Sign-In

## Cấu trúc

```
docs/
  getting-started.md   Cài đặt và chạy
  adr/                 Ghi lại các quyết định kiến trúc
  user-guide/          Hướng dẫn sử dụng (chatbot đọc các bài này)
src/                   Workspace npm: mọi lệnh npm chạy ở đây
  backend/             API NestJS; prisma/ chứa schema, migration, dữ liệu mẫu
  face-service/        Dịch vụ nhận diện khuôn mặt (Python, Docker)
  frontend/            Ứng dụng React
  shared/              Logic dùng chung (ngày âm lịch, quy tắc gia phả, xưng hô)
```

Test nằm trong thư mục `__tests__/` của từng module.

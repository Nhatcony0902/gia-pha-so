# Gia Phả Số

Ứng dụng web số hóa gia phả: hồ sơ thành viên có ngày giỗ âm lịch, sơ đồ phả hệ, sự kiện, kho tư liệu có nhận diện khuôn mặt; nhiều người đóng góp theo phân quyền nhánh, qua bản nháp, trưởng họ duyệt và lịch sử thay đổi; công khai gia phả, xuất cuốn PDF; AI nhập người từ ảnh hoặc PDF, viết giúp và trả lời câu hỏi về dòng họ.

## Chạy nhanh

Cần Node.js 22+, npm 10+ và Docker.

1. Tạo file cấu hình môi trường từ file mẫu:

   ```bash
   cp src/.env.example src/.env
   cp src/backend/.env.example src/backend/.env
   ```

2. Khởi động PostgreSQL, Mailpit (hộp thư thử nghiệm) và dịch vụ nhận diện khuôn mặt bằng Docker:

   ```bash
   docker compose up -d
   ```

3. Chuyển vào thư mục `src` và cài thư viện:

   ```bash
   cd src
   npm ci
   ```

4. Tạo bảng trong cơ sở dữ liệu và nạp dữ liệu mẫu:

   ```bash
   npm run db:setup
   ```

5. Chạy backend, frontend và Prisma Studio:

   ```bash
   npm run dev
   ```

Mở http://localhost:5173, đăng nhập `admin@example.com` / `abcd1234`.

Email ứng dụng gửi vào Mailpit, xem ở http://localhost:8025.

Xem dữ liệu bằng Prisma Studio ở http://localhost:5555

## Tài khoản mẫu

Seed tạo sẵn nhiều tài khoản và gia phả mẫu:

- Tài khoản `@example.com` (gồm `admin@example.com`, quản trị viên hệ thống): mật khẩu `abcd1234`.
- Tài khoản `@test.vn` của bộ test case (`owner@test.vn`, `member@test.vn`…): mật khẩu `GiaPha2026`.

## Kiểm thử

Chạy trong thư mục `src`:

```bash
npm test          # test của backend, frontend, shared
npm run test:db   # test chạy trên PostgreSQL thật (cần docker compose đang chạy)
```

Test của backend, frontend và shared nằm trong thư mục `__tests__/` cạnh mã nguồn. `npm run test:db` dùng `DATABASE_URL` trong `src/backend/.env`, tự tạo gia phả riêng và xóa sau khi chạy xong.

Test của dịch vụ nhận diện khuôn mặt nằm ở `src/face-service/tests/`, chạy bằng pytest trong container (từ thư mục gốc):

```bash
docker compose exec face-service pytest
```

## Công nghệ

- **Frontend:** React 18, Vite, TypeScript, Tailwind CSS, TanStack Query, React Flow + ELK
- **Backend:** NestJS 11, Prisma 6, PostgreSQL 16 + pgvector
- **Nhận diện khuôn mặt:** dịch vụ Python riêng (FastAPI + InsightFace, chạy CPU trong Docker)
- **Dịch vụ ngoài:** Google Gemini (AI), Cloudinary (lưu file), Google Sign-In

## Cấu trúc

```
docs/
  user-guide/          Hướng dẫn sử dụng
src/                   Workspace npm: mọi lệnh npm chạy ở đây
  backend/             API NestJS; prisma/ chứa schema, migration, dữ liệu mẫu
  face-service/        Dịch vụ nhận diện khuôn mặt (Python, Docker)
  frontend/            Ứng dụng React
  shared/              Logic dùng chung (ngày âm lịch, quy tắc gia phả, xưng hô)
```
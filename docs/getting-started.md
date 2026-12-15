# Chạy dự án

## Cần cài

- Node.js 22+ (có file `.nvmrc`: `nvm use`) và npm 10+. Node 20 không chạy được test.
- Docker Desktop (Windows, macOS) hoặc Docker Engine (Linux).

## Các bước

Tại thư mục gốc repo:

```bash
# Tạo file môi trường (Windows PowerShell: thay cp bằng Copy-Item)
cp src/.env.example src/.env
cp src/backend/.env.example src/backend/.env

# PostgreSQL (cổng 5432), Mailpit (cổng 8025) và dịch vụ nhận diện khuôn mặt (cổng 8001)
docker compose up -d

cd src
npm ci              # cài thư viện, tự sinh Prisma Client
npm run db:setup    # tạo bảng và nạp dữ liệu mẫu
npm run dev         # chạy API, frontend và Prisma Studio, Ctrl+C để dừng
```

| Địa chỉ | |
|---|---|
| http://localhost:5173 | Ứng dụng |
| http://localhost:3000/api/health | Kiểm tra API |
| http://localhost:5555 | Prisma Studio: xem, sửa dữ liệu trong database |
| http://localhost:8025 | Mailpit: mọi email ứng dụng gửi đều vào đây |

## Cấu hình

Giá trị mẫu trong `.env.example` đủ để chạy trên máy cá nhân. Ba chức năng cần khóa riêng, thiếu thì chỉ chức năng đó không chạy:

| Chức năng | Biến |
|---|---|
| Chatbot và các tính năng AI | `GEMINI_API_KEY` trong `src/backend/.env` |
| Tải ảnh, tài liệu, cuốn gia phả PDF | `CLOUDINARY_*` trong `src/backend/.env` |
| Đăng nhập Google | `GOOGLE_CLIENT_ID` (backend) và `VITE_GOOGLE_CLIENT_ID` (`src/.env`) |
| Nhận diện khuôn mặt | `FACE_SERVICE_URL` trong `src/backend/.env`, và dịch vụ `face-service` (xem dưới) |

## Nhận diện khuôn mặt

Dịch vụ Python (InsightFace, chạy CPU) chạy cùng `docker compose up -d`, cổng 8001 chỉ mở trên máy này. Lần đầu build mất vài phút và tải model khoảng 300 MB; image khoảng 2,7 GB.

- `npm run db:seed` thêm ảnh mẫu (URL Wikimedia Commons, không tải lên Cloudinary), bước cuối gọi dịch vụ nhận diện để tạo khuôn mặt cho họ Lê Đình. Dịch vụ chưa chạy thì bước này được bỏ qua; bật lên rồi chạy lại seed. Ảnh đã tải lưu ở `src/backend/.cache/face-images` nên lần sau nhanh hơn.
- Đánh giá ngưỡng trên bộ ảnh mẫu (không ghi DB): `npm run faces:eval -w @family-tree/api`.
- Test của dịch vụ Python: `docker compose run --rm --no-deps face-service python -m pytest -q`.
- Không đặt `FACE_SERVICE_URL` thì ứng dụng tắt nhận diện, các chức năng khác vẫn chạy.

## Tài khoản mẫu

`admin@example.com` (quản trị viên), `truongho.pham@example.com`, `truongho.tran@example.com`… mật khẩu `abcd1234`. Tài khoản `@test.vn` (như `owner@test.vn`) mật khẩu `GiaPha2026`.

`npm run db:seed` đưa dữ liệu mẫu về như ban đầu.

## Lệnh thường dùng

Trong `src/`:

| Lệnh | |
|---|---|
| `npm test` | Test backend và frontend |
| `npm run test:db` | Test cần database (bật Docker trước) |
| `npm run typecheck` | Kiểm tra kiểu |
| `npm run build` | Build frontend |
| `npm run db:migrate` | Áp migration mới sau khi pull; tạo migration khi sửa `schema.prisma` |
| `npm run db:seed` | Nạp lại dữ liệu mẫu, kể cả khuôn mặt họ Lê Đình |

Dừng database: `docker compose down` (thêm `-v` để xóa hẳn dữ liệu).

## Lỗi thường gặp

- **Cổng 5432 đã dùng:** dừng PostgreSQL đang chạy sẵn trên máy.
- **`@prisma/client did not initialize yet`:** chạy `npm run db:generate -w @family-tree/api`.
- **`db:migrate` hỏi reset database:** database lệch migration; reset sẽ xóa dữ liệu, sau đó chạy `npm run db:seed`.
- **Trang "Hỏi đáp AI" báo chưa bật:** thiếu `GEMINI_API_KEY`, bổ sung rồi chạy lại `npm run dev`.
- **Kho lưu trữ không có mục Khuôn mặt:** thiếu `FACE_SERVICE_URL`; sửa rồi chạy lại `npm run dev`. Ảnh mới không được nhận diện thì kiểm tra `docker compose ps` xem `face-service` có đang chạy.

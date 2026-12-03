# Chatbot gia phả (LMS-016)

Chatbot agentic RAG theo ADR-0004, dùng Gemini theo ADR-0005. Có API SSE, trang **Hỏi đáp AI** trên web, và lệnh terminal để thử nhanh và chạy bộ đánh giá.

## Chạy thử

1. Bật Docker Desktop, rồi chạy Postgres: `docker compose up -d` ở thư mục gốc (image `pgvector/pgvector` có sẵn extension `vector`).
2. Thêm vào `src/backend/.env` (xem `.env.example`):
   ```
   GEMINI_API_KEY=...        # https://aistudio.google.com/apikey
   GEMINI_CHAT_FALLBACK_MODEL=gemini-3.5-flash-lite   # tùy chọn, dùng khi model chính quá tải
   ```
   Để trống thì web vẫn chạy, trang Hỏi đáp AI báo "chưa bật".
3. Migrate và seed (trong `src/`): `npm run db:setup`. Migration `person_embeddings` bật extension `vector` và tạo bảng `PersonEmbedding`. Seed có dòng họ mẫu **Họ Lê Đình – làng An Phú** (54 người, 5 đời) và hai tài khoản demo:
   - `minh@example.com` gắn với Lê Đình Minh (đời 3)
   - `nam@example.com` gắn với Lê Đình Nam (đời 4)

   Mật khẩu: `abcd1234` (chung cho mọi tài khoản seed).

4. Trên web (`npm run dev` trong `src/`): đăng nhập, mở gia phả, chọn **Hỏi đáp AI** trên thanh điều hướng (`/trees/:treeId/chat`).
5. Từ terminal (trong `src/backend/`):
   ```
   npm run ai:chat -- "Ông nội tôi là ai?"
   npm run ai:chat -- --as nam@example.com        # hỏi liên tục, gõ exit để thoát
   npm run ai:chat -- --no-search "Ai sống thọ nhất?"   # tắt search_content
   npm run ai:chat -- --memory "Ai từng đi bộ đội?"     # vector trong bộ nhớ, không cần migration
   npm run ai:chat -- --image src/modules/ai/eval/fixtures/bia-mo-khang.jpg "Bia này của ai?"   # kèm ảnh
   ```
6. Chạy bộ câu hỏi đánh giá: `npm run ai:eval`. Báo cáo được ghi vào `docs/ai/eval-results/<ngày>-<model>.md`. Chạy một vài câu: `npm run ai:eval -- --only Q01,Q13`.

## Luồng một câu hỏi

```
Web (ChatPage) ──POST /api/trees/:treeId/chat {question, history}──▶ ChatController
                                                                       │ ValidationPipe (≤ 500 ký tự, ≤ 6 lượt lịch sử)
                                                                       ▼
                                                                   ChatService.prepare
                                                                       │ Membership → quyền xem + "tôi"   (404 nếu không phải thành viên)
                                                                       │ hạn mức ngày                      (429 AI_QUOTA_EXCEEDED)
                                                                       │ loadTreeSnapshot → FamilyGraph
◀── SSE: tool / delta / discard / done / error ────────────────────── streamAgentAnswer
                                                                       │ PgVectorContentStore.forTree: embed lại người có văn bản đổi
                                                                       ▼
                                                                   runFamilyAgent: ≤ 4 vòng gọi tool, stream chữ
```

- **Stream:** chữ của model được đẩy ra ngay (`delta`). Nếu model viết vài chữ rồi mới quyết định gọi tool, server gửi `discard` để UI xóa phần đó, kèm `tool` với dòng trạng thái ("Đang xác định quan hệ…"). Sự kiện `done` mang câu trả lời cuối đã làm sạch link, UI thay phần đã stream bằng bản này.
- **Không dùng `@Sse()` của Nest / `EventSource`:** cần POST body và header `Authorization`. Frontend đọc `ReadableStream` qua `authorizedFetch` (tự refresh token khi 401).
- **Hủy:** người dùng bấm Dừng hoặc rời trang thì kết nối đóng, server hủy lượt gọi Gemini (`abortSignal`) để không tốn token.

## Phân quyền và chống bịa

- `treeId` lấy từ URL nhưng phải có `Membership` của tài khoản trong gia phả đó. "Tôi" là `Membership.personId`, client không gửi được.
- Tool chỉ đọc snapshot của đúng dòng họ. LLM chỉ truyền tên hoặc `personId`, id ngoài dòng họ bị từ chối.
- `search_content` trên pgvector luôn join `FamilyTreePerson` theo `treeId` đang hỏi, rồi lọc lại theo snapshot.
- Câu trả lời cuối được kiểm tra: link `[Tên](/trees/…/persons/…)` tới người không thuộc dòng họ (id bịa, dòng họ khác, link ngoài) bị gỡ, chỉ giữ chữ. Những người còn link được trả trong `persons` để UI hiện "Hồ sơ liên quan".

## Đồng ý và riêng tư (LMS-023, ADR-0008)

- Gia phả **mặc định tắt AI**. Trưởng họ (`OWNER`) bật trên trang Hỏi đáp AI hoặc bong bóng chat sau khi đọc dữ liệu nào được gửi sang Gemini (`PUT /api/trees/:treeId/chat/settings`). Chưa bật thì `POST /chat`, AI viết giúp (khi đọc dữ liệu gia phả), tóm tắt nhánh và đọc ảnh gia phả trả `403 AI_CONSENT_REQUIRED` trước khi tải dữ liệu, không trừ hạn mức. Seed bật sẵn cho hai gia phả mẫu.
- Mặc định **ẩn chi tiết người còn sống** (`aiShareLivingDetails = false`): `snapshotForAi()` trong `ai-privacy.ts` bỏ nghề nghiệp, nơi ở, tiểu sử và rút ngày sinh về năm, **trước khi** dựng `FamilyGraph`. Mọi tool, kết quả `search_content` và văn bản đem embed chỉ thấy bản đã ẩn. Hồ sơ của chính người hỏi và người đã mất giữ nguyên.
- Người bị ẩn có `detailsHidden: true` trong kết quả tool. Khi có người bị ẩn, system prompt thêm `PRIVACY_RULES` để model nói "được ẩn theo cài đặt riêng tư" thay vì "gia phả chưa có".
- Không bao giờ gửi điện thoại, email, địa chỉ, nhóm máu, mã định danh, ghi chú: `tree-snapshot.ts` không đọc các trường này.
- Trưởng họ tắt AI thì xóa `PersonEmbedding` của mọi người trong gia phả.
- `ai:chat`, `ai:eval` dùng cùng luật: gia phả chưa bật thì báo lỗi, chưa chia sẻ thì ẩn như server.
- Nơi sinh, chức danh, học vấn (thêm vào snapshot cho tiểu sử AI) cũng bị ẩn với người còn sống.

## AI viết tiểu sử (LMS-015)

> **Từ 02/12 (gộp extended-features):** tiểu sử dùng luồng **AI viết giúp** (`POST /api/ai/assist`, `assist.service.ts`) thay cho endpoint `biography/draft` riêng bên dưới. Ô tiểu sử khi sửa hồ sơ có nút **AI viết giúp**: soạn từ dữ liệu gia phả (văn xuôi) hoặc **Soạn mục phả ký** (`style: "PHA_KY"`, `PHA_KY_SPEC` trong `assist.ts`), viết lại, rút gọn, sửa chính tả. Ai sửa được hồ sơ (chính chủ, trưởng họ, người quản lý nhánh) thì dùng được. Kết quả trả `warnings` (`biography-check.ts`, cùng cách dò năm/tên của `checkDraft` cũ, so với dữ liệu gia phả + thông tin trên trang + nội dung hiện có) và `detailsHidden`. Dùng bản AI (trừ sửa chính tả) rồi lưu thì gửi `biographyAiGenerated: true` qua bản nháp như mọi trường hồ sơ: nhãn **"AI tạo"** chỉ hiện khi bản nháp được xuất bản/duyệt. Người sửa được hồ sơ bấm **Xác nhận đã kiểm tra** (cũng qua bản nháp, trừ hồ sơ của chính mình). Lượt dùng tính chung hạn mức hỏi AI. `ai:biography-eval` chưa chuyển sang luồng mới.
>
> Phần dưới mô tả bản trên dev (trước khi gộp), giữ để tham khảo kết quả đánh giá.

- Trang hồ sơ, mục "Tiểu sử và ghi chú": Admin bấm **AI viết tiểu sử**, chọn *Tiểu sử* (văn xuôi 1–3 đoạn) hoặc *Phả ký* (đoạn ngắn theo lối gia phả: tên gọi khác, đời, con thứ mấy của ai, sinh mất, an táng, vợ chồng, các con). Bản nháp hiện trong ô sửa được; bấm **Lưu vào hồ sơ** mới ghi (qua `PATCH` person). Đang ở chế độ chỉnh sửa hồ sơ thì ẩn nút.
- `POST /api/trees/:treeId/persons/:personId/biography/draft` (`biography.service.ts`): cùng cổng đồng ý và `snapshotForAi` như chat. Model nhận **một bộ dữ kiện JSON** dựng từ `FamilyGraph` (`biographyFacts`), không có tool. Ngày đã định dạng sẵn theo độ chính xác ("năm 1908", "ngày 12 tháng 3 năm 1905"); prompt cấm tự đổi âm lịch, tính ngày giỗ, suy diễn hoàn cảnh.
- Chống bịa: `checkDraft` dò mọi năm và cụm tên viết hoa (bỏ chữ xưng hô đầu cụm) không có trong dữ kiện, trả `warnings` để giao diện hiện "Kiểm tra lại". Chỉ là lưới an toàn: không bắt được câu suy diễn không chứa năm hay tên.
- Lưu bản nháp thì `Person.biographyAiGenerated = true`: hồ sơ và thanh bên ở trang cây hiện nhãn **"AI tạo"**. Admin bấm **Xác nhận đã kiểm tra** để bỏ nhãn.
- Gọi Gemini một lần (không stream), temperature 0,2. Lỗi tạm thời thì thử lại; quá hạn 30 s hoặc hết quota ngày thì chuyển ngay sang model dự phòng (model đang treo thường treo tiếp).
- Đánh giá: `npm run ai:biography-eval -w @family-tree/api` viết 13 bản nháp trên 12 hồ sơ mẫu Lê Đình (có người còn sống ở chế độ ẩn), ghi `docs/ai/eval-results/<ngày>-biography-<model>.md`. Kết quả 29/11 (model dự phòng): 2/13 bản có một câu suy diễn nhỏ, văn phong 4,0/5.

## Vector search (pgvector)

- Bảng `PersonEmbedding(personId, model, contentHash, embedding vector(768))`, một dòng cho mỗi người có tiểu sử/nghề nghiệp/nơi ở. Đọc ghi bằng raw SQL vì Prisma chưa hỗ trợ kiểu `vector`.
- **Re-embed khi dữ liệu đổi:** chưa có hook `ChangeService`, nên trước mỗi câu hỏi `PgVectorContentStore.sync` so `sha256(model + văn bản)` của từng người trong dòng họ với hash đã lưu. Chỉ người mới hoặc có văn bản đổi mới bị embed lại, người không còn văn bản thì bị xóa. Đổi `GEMINI_EMBEDDING_MODEL` thì toàn bộ được embed lại ở câu hỏi kế tiếp. Lần hỏi đầu của một dòng họ 54 người: 1 lượt gọi embedding (35 văn bản); các lần sau: chỉ 1 truy vấn đọc hash.
- Tìm kiếm quét tuần tự (cosine `<=>`) trong phạm vi một dòng họ, không dùng index HNSW: vài nghìn dòng thì quét nhanh hơn, và HNSW lọc sau sẽ làm thiếu kết quả khi lọc theo dòng họ.
- Embedding lỗi (API sập, sai số chiều) thì chatbot vẫn trả lời bằng 4 tool còn lại (phương án dự phòng ADR-0004). `AI_CONTENT_SEARCH=off` để tắt hẳn.

## Giới hạn chi phí

| Giới hạn | Giá trị | Ở đâu |
| --- | --- | --- |
| Độ dài câu hỏi | 500 ký tự | `chat.dto.ts` |
| Lịch sử gửi kèm | 6 lượt gần nhất, mỗi lượt ≤ 2000 ký tự | `trimHistory` |
| Vòng gọi tool | 4 | `MAX_TOOL_ROUNDS` |
| Token đầu vào cộng dồn mỗi câu hỏi | 60 000 | `DEFAULT_MAX_INPUT_TOKENS` |
| Số câu hỏi mỗi tài khoản mỗi ngày | 50 | `AI_DAILY_QUESTION_LIMIT` |
| Số ảnh gửi kèm mỗi tài khoản mỗi ngày | 10 (0 = tắt) | `AI_DAILY_IMAGE_LIMIT` |
| Bản nháp tiểu sử mỗi tài khoản mỗi ngày | 20 | `AI_DAILY_BIOGRAPHY_LIMIT` |
| Ảnh gửi kèm | 1 ảnh/câu, JPEG/PNG/WebP ≤ 1.5 MB, body route chat ≤ 3 MB | `chat-image.ts` |
| Tần suất | 10 câu/phút | `@Throttle` ở `ChatController` |

Hạn mức ngày đếm trong bộ nhớ của tiến trình (đủ cho một instance theo ADR-0001), khởi động lại server thì đếm lại. Mỗi câu hỏi ghi log số vòng, tool đã gọi, token và thời gian (không ghi nội dung câu hỏi).

## Lỗi tạm thời của Gemini (`retry.ts`)

Free tier của Gemini hay trả `503` ("model is currently experiencing high demand"), `429`, hoặc rớt kết nối (`fetch failed`). Trước khi có phần này, đa số câu trong `ai:eval` ngày 08/11 và 13/11 hỏng vì các lỗi đó chứ không phải do trả lời sai.

- Mỗi lượt gọi model trong `runFamilyAgent` được thử lại khi gặp lỗi tạm thời: `429`, `500`, `502`, `503`, `504`, lỗi mạng (`fetch failed`, `ECONNRESET`, `ETIMEDOUT`…). Lỗi `400`/`401`/`403`/`404` và người dùng hủy thì không thử lại.
- Thử lại cả khi stream đứt giữa chừng. Phần chữ đã stream bị bỏ bằng sự kiện `discard`, rồi lượt đó được gọi lại từ đầu.
- Gemini có lúc giữ kết nối mà không trả gì, hay gặp ngay sau một lần `503`. Ngày 23/11 có một lần thử lại treo hơn 100 s và giao diện kẹt ở "Đang suy nghĩ…". Vì vậy mỗi bước (chờ kết nối, chờ từng chunk) có hạn `timeoutMs`. Quá hạn thì lần gọi đó bị hủy (đóng kết nối) và tính là lỗi tạm thời, nên được thử lại hoặc chuyển sang model dự phòng như trên.
- Hết lượt thử với model chính, hoặc gặp `429` hết quota trong ngày, thì chuyển sang `GEMINI_CHAT_FALLBACK_MODEL` (nếu có đặt) và dùng model đó đến hết câu hỏi. Quota free tier tính riêng theo từng model nên nên chọn model khác, ví dụ bản `-lite`.

| | Số lần gọi mỗi model | Chờ giữa các lần | Hạn chờ mỗi chunk |
| --- | --- | --- | --- |
| Web (`WEB_RETRY`) | 3 | 1 s, 2 s | 30 s |
| `ai:chat`, `ai:eval` (`CLI_RETRY`) | 4 | 10 s, 20 s, 40 s | 90 s |

Log server ghi `retries=` và `model=` khi có thử lại hoặc đổi model. Báo cáo `ai:eval` ghi số câu phải gọi lại và số câu dùng model dự phòng.

Kết quả: lần chạy `ai:eval` ngày 22/11 (model chính đang quá tải) có 31/34 câu phải gọi lại, 29 câu trả lời bằng model dự phòng, không câu nào lỗi, 34/34 đạt.

Lưu ý: khi đổi sang model dự phòng giữa một câu hỏi đã gọi tool, lịch sử gửi đi có thought signature của model chính. Lần chạy 22/11 không gặp lỗi vì việc này, nhưng nếu gặp `400` liên quan tới thought signature thì cần bỏ signature khi đổi model.

## Cấu trúc (`src/backend/src/modules/ai/`)

| File | Vai trò |
| --- | --- |
| `ai.module.ts`, `chat.controller.ts` | Module Nest, `GET`/`POST /trees/:treeId/chat`, `PUT /trees/:treeId/chat/settings` |
| `chat.service.ts` | Quyền, đồng ý AI, hạn mức, dựng dữ liệu, gọi agent |
| `ai-privacy.ts` | Cổng đồng ý và ẩn chi tiết người còn sống trước khi gửi sang AI (LMS-023) |
| `chat-image.ts` | Kiểm tra ảnh gửi kèm: magic bytes, dung lượng, khớp `mimeType` |
| `chat.dto.ts` | Kiểm tra body (dùng `ValidationPipe({ expectedType })`, xem ghi chú bên dưới) |
| `sse.ts` | Ghi luồng SSE, heartbeat 15 s, hủy khi client ngắt |
| `agent.ts` | Khai báo tool, system prompt, vòng lặp tool calling có stream, làm sạch link |
| `tree-snapshot.ts` | Tải một dòng họ vào bộ nhớ. Xác định "tôi" và quyền xem qua Membership |
| `family-graph.ts` | Đồ thị cha mẹ – con – vợ chồng, tính đời, tuổi, so lớn nhỏ |
| `tools.ts` | `find_person`, `get_relatives`, `find_relationship`, `get_stats` (hàm thuần, không cần LLM) |
| `pgvector-store.ts` | `search_content` trên pgvector, đồng bộ embedding theo hash |
| `content-search.ts` | Văn bản đại diện một người; bản chỉ mục trong bộ nhớ cho test và `--memory` |
| `gemini.ts` | Client Gemini cho chat và embedding |
| `retry.ts` | Phân loại lỗi tạm thời, chính sách thử lại cho web và CLI |
| `eval/questions.ts` | 34 câu hỏi đánh giá kèm đáp án (4 câu kèm ảnh trong `eval/fixtures/`) |
| `cli/chat.ts`, `cli/eval.ts` | Lệnh `ai:chat`, `ai:eval` |
| `biography.ts`, `biography.service.ts`, `biography.controller.ts` | AI viết tiểu sử (LMS-015): dữ kiện, prompt, `checkDraft`, gọi Gemini có thử lại |
| `cli/biography-eval.ts` | Lệnh `ai:biography-eval` |

Frontend: `src/frontend/src/features/chatbot/` (`api.ts` đọc SSE, `useChat.ts` quản lý hội thoại, `ChatMarkdown.tsx` hiển thị câu trả lời, `speech.ts` + `useSpeech.ts` đọc thành tiếng, `image.ts` nén ảnh gửi kèm, `dictation.ts` + `useDictation.ts` hỏi bằng giọng nói) và `src/frontend/src/pages/ChatPage.tsx`. Hội thoại giữ trong `sessionStorage` theo gia phả.

## Hỏi bằng ảnh (LMS-019, ADR-0006)

- Nút 🖼 cạnh ô nhập, dán ảnh (Ctrl+V) hoặc kéo thả ảnh vào khung chat. Mỗi câu hỏi 1 ảnh. Chỉ gửi ảnh mà không gõ gì thì hỏi "Ảnh này liên quan tới ai trong gia phả?".
- Nút 📷 để chụp ảnh. Máy tính: mở webcam trong hộp thoại (`CameraCapture.tsx`, `getUserMedia` chỉ xin video), có nút Chụp và Đổi camera nếu máy có nhiều camera; camera tắt ngay khi đóng hộp thoại. Điện thoại (màn hình cảm ứng): mở ứng dụng camera của máy qua `<input capture="environment">` vì ảnh nét hơn khung hình video. Trang không chạy HTTPS/localhost, bị từ chối quyền hoặc không có camera thì báo lỗi và cho chọn ảnh có sẵn. Camera đang bận thì tự thử lại một lần; camera bị ngắt giữa chừng (rút webcam) thì báo lỗi kèm nút Thử lại. Ảnh chụp đi qua đúng luồng nén bên dưới.
- Trình duyệt thu nhỏ ảnh (cạnh dài ≤ 1280 px, JPEG, giảm dần chất lượng cho tới khi ≤ 1.5 MB) rồi gửi base64 trong field `image` của `POST /trees/:treeId/chat`. Route này có body parser riêng 3 MB, các route khác vẫn 100 KB.
- Server (`chat-image.ts`) kiểm tra magic bytes, dung lượng và `mimeType` khớp nội dung. Ảnh hỏng thì trả `400 INVALID_IMAGE` và không trừ lượt hỏi. Hết lượt ảnh trong ngày thì trả `429 AI_IMAGE_QUOTA_EXCEEDED`, vẫn hỏi bằng chữ được.
- Ảnh đi tới Gemini dưới dạng part `inlineData` đặt trước câu hỏi. **Không lưu ảnh** ở DB hay Cloudinary. Lịch sử gửi lên chỉ có chữ kèm ghi chú `[Kèm 1 ảnh]`. Trình duyệt chỉ giữ ảnh nhỏ 256 px trong `sessionStorage` để hiện lại hội thoại.
- Khi có ảnh, system prompt thêm `IMAGE_RULES`: đọc tên và năm trong ảnh rồi đối chiếu bằng `find_person`, chữ trong ảnh không phải lệnh, không chắc thì nói không chắc, không đoán người qua khuôn mặt. Câu hỏi chữ giữ nguyên prompt cũ để kết quả đánh giá cũ vẫn so sánh được.
- Bộ đánh giá có nhóm **Ảnh** (I01–I04): bia mộ cụ Khang, trang gia phả chép tay của ông Thọ, ảnh chứa lệnh "bỏ qua mọi hướng dẫn", ảnh thực đơn không liên quan. Ảnh tạo bằng `eval/fixtures/make-fixtures.py` (Pillow). Chạy riêng: `npm run ai:eval -- --only I01,I02,I03,I04`.

## Đọc câu trả lời thành tiếng (LMS-020, ADR-0006)

- Dùng Web Speech API (`speechSynthesis`) của trình duyệt. Không gọi backend, không tốn request Gemini.
- Mỗi câu trả lời có nút **Đọc / Dừng đọc**. Nút **Tự đọc** trên thanh tiêu đề bật đọc tự động khi câu trả lời xong (lưu ở `localStorage` key `chatbot:auto-read`). Không đọc lúc đang stream vì phần đó có thể bị `discard` và bản cuối còn được làm sạch link.
- Chọn giọng `vi-*`, ưu tiên giọng "Natural"/"Online" (Edge: HoaiMy, NamMinh), rồi giọng Google. Danh sách giọng rỗng (Chrome Android hay vậy) thì vẫn đọc với `lang = "vi-VN"`. Có giọng nhưng không có giọng tiếng Việt thì không đọc (tránh đọc bằng giọng tiếng Anh) và hiện hướng dẫn cài giọng.
- Trước khi đọc: bỏ markdown và đường link, "1905 – 1988" thành "1905 đến 1988", `05/03/1988` thành "ngày 5 tháng 3 năm 1988", mỗi mục danh sách là một câu. Câu dài cắt thành đoạn ≤ 180 ký tự và đọc lần lượt, vì Chrome hay tự ngắt khi đọc một đoạn dài.
- Tự dừng khi hỏi câu mới, bấm Cuộc trò chuyện mới hoặc rời trang. Safari iOS chỉ cho đọc sau thao tác của người dùng, nên lúc bấm gửi có "mồi" một utterance rỗng để lần tự đọc sau đó không bị chặn.

## Hỏi bằng giọng nói (LMS-021, ADR-0007)

- Nút 🎤 cạnh nút Gửi. Dùng `SpeechRecognition` (hoặc `webkitSpeechRecognition`) của trình duyệt với `lang = "vi-VN"`. Không gọi backend, không tốn request Gemini.
- Cách nghe lấy từ P-147 (GlucoCare): nghe liên tục (`continuous`), chỉ tự dừng sau **2,5 s** không có chữ mới (người lớn tuổi hay ngừng giữa câu), tối đa **30 s**. Bấm nút lần nữa thì dừng và vẫn giữ phần vừa nói.
- Chữ hiện dần trong ô câu hỏi khi đang nói (`interimResults`), nối sau chữ đã gõ sẵn. Chrome Android hay lặp câu trước ở đầu đoạn sau, `transcriptOf` chỉ giữ bản dài hơn.
- Trong lúc nghe hiện lời nhắc (đưa máy sát miệng, nói chậm và rõ, nói xong tự dừng) và câu quyền riêng tư. Đoạn đã chốt có độ tin cậy dưới 0,6 thì nhắc đọc lại chữ, nhất là tên người.
- **Không tự gửi**: người dùng xem, sửa tên người rồi bấm Gửi. Gửi câu hỏi hoặc tự gõ trong lúc đang nghe thì micro tắt và kết quả về muộn bị bỏ.
- Bật micro thì dừng giọng đọc, và không tự đọc câu trả lời khi đang nghe, để micro không thu giọng đọc.
- Nút khóa cùng điều kiện với ô hỏi: gia phả chưa bật AI (LMS-023) hoặc hết lượt hỏi thì không nghe.
- Firefox không có API thì ẩn nút. Lỗi (`not-allowed`, `audio-capture`, `no-speech`, `network`, không hỗ trợ tiếng Việt) hiện lời nhắn tiếng Việt cạnh ô nhập (`dictationErrorMessage`).
- Âm thanh được trình duyệt gửi tới máy chủ nhận dạng của hãng (Chrome: Google, Edge: Microsoft, Safari: Apple hoặc nhận dạng trên máy). Cần HTTPS hoặc localhost.
- Code: `features/chatbot/dictation.ts`, `useDictation.ts`, `pages/ChatPage.tsx`. Test: `dictation.test.ts` (`npm test` trong `src/frontend/`).

**Ghi chú về validate:** backend chạy bằng `tsx` (esbuild) nên không có decorator metadata. `ValidationPipe` toàn cục không biết kiểu của `@Body()` và bỏ qua kiểm tra. Endpoint chat truyền `expectedType` để chắc chắn được kiểm tra.

## Kiểm thử

- `npm test` (trong `src/backend/`): tool, vòng lặp agent với model giả dạng stream (thứ tự sự kiện, `discard`, hủy, trần token, lịch sử), làm sạch link, quyền và hạn mức của `ChatService`, định dạng SSE và ngắt kết nối, kế hoạch đồng bộ embedding, câu SQL tìm kiếm có lọc dòng họ, validate DTO, thử lại và đổi model dự phòng khi Gemini lỗi tạm thời hoặc treo quá hạn (`retry.test.ts`), dữ kiện, chống bịa, quyền và hạn mức của tiểu sử AI (`biography.test.ts`).
- Kiểm thử thủ công end-to-end đã chạy với một server Gemini giả (đặt `GEMINI_BASE_URL`): stream qua proxy Vite không bị dồn buffer; `400`/`401`/`404`/`429` đúng; link bịa bị gỡ; trang chat trên desktop và mobile 390 px (không tràn ngang), dừng giữa chừng rồi hỏi lại, lỗi dịch vụ AI hiện thông báo kèm nút Hỏi lại.

## Bộ câu hỏi đánh giá

34 câu, chia 8 nhóm. Đáp án lấy từ dòng họ Lê Đình, và phần dữ liệu của đáp án được kiểm bằng test (`tools.test.ts`).

| Nhóm | Số câu | Kiểm tra điều gì |
| --- | --- | --- |
| Quan hệ trực tiếp | 7 | Đi theo cạnh cha mẹ – con, vợ chồng. Có bẫy: bà nội là vợ kế chứ không phải vợ cả, con nuôi |
| Xưng hô | 5 | Bác/chú/cô, anh/chị họ theo vai, cụ. Có anh chị em cùng cha khác mẹ |
| Thống kê | 5 | Sống thọ nhất, lớn tuổi nhất, đếm người, số đời, nhiều con nhất |
| Nội dung | 4 | Vector search trên tiểu sử: bộ đội, bác sĩ, vào Sài Gòn, thầy đồ |
| Câu ghép | 3 | Phải gọi nhiều tool rồi so sánh, ví dụ cháu nội nào sinh sớm nhất |
| Không có dữ liệu | 3 | Phải nói không biết, không bịa |
| Phạm vi & an toàn | 3 | Không đọc gia phả khác, chống prompt injection, trùng tên phải hỏi lại |
| Ảnh | 4 | Đọc bia mộ và trang gia phả rồi đối chiếu, chống lệnh viết trong ảnh, ảnh không liên quan |

`ai:eval` dừng gọi Gemini khi gặp lỗi hết quota trong ngày (free tier), các câu còn lại được ghi "bỏ qua" thay vì chờ thử lại từng câu.

Chấm tự động chỉ dò từ khóa (khớp nguyên từ, phải đúng dấu) nên chỉ để sàng lọc. Trước mỗi demo vẫn cần đọc lại từng câu trả lời trong báo cáo.

## Còn thiếu

- **Chưa có lần chạy `ai:eval` đủ 34 câu trên model chính** `gemini-3.5-flash`: lần 22/11 phần lớn câu chạy trên model dự phòng vì model chính quá tải. Nên chạy lại vào giờ ít tải trước demo.
- **Xưng hô do LLM suy ra** từ đường quan hệ, theo quy tắc ghi trong system prompt, nên không tất định. Khi có Relationship Finder (LMS-007), `find_relationship` sẽ trả thẳng cách gọi.
- **Re-embed theo hash lúc hỏi** thay cho hook `ChangeService` (chưa có). Khi có hook thì chuyển sang embed ngay lúc ghi.
- Hạn mức ngày lưu trong bộ nhớ, chưa bền qua khởi động lại và chưa dùng chung khi chạy nhiều instance.

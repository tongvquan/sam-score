# Sâm Lốc Score

Website tính điểm sâm lốc (mobile-first), 5 người chơi, tổng điểm ẩn cho đến khi bấm "Kết thúc". Next.js (App Router) cho cả FE và BE, **Drizzle ORM + PostgreSQL**, deploy bằng **Docker Compose**.

## Cách hoạt động

1. Vào app thấy **Sổ phòng**: danh sách phòng trên máy (badge "Đang diễn ra" / "Đã kết thúc") hoặc tạo phòng mới.
2. Tạo phòng: nhập tên 5 người chơi.
3. Phòng đang diễn ra: bấm **＋ Cộng** để mở bảng mức cộng `1–10, 15, 20` và ô nhập số tùy chọn. Bấm **Lưu trận đấu** để ghi vào DB. Trận đang nhập dở được lưu nháp (localStorage) để vào lại không mất.
4. Bấm **Kết thúc** → phòng chuyển trạng thái, chỉ xem được **xếp hạng** (tổng điểm, #1–#5) và **bảng lịch sử cộng điểm** (5 cột tên người, từng hàng là 1 trận, hàng Tổng ở cuối).
5. Không có chức năng xóa phòng trong app — phòng chỉ tồn tại với 2 trạng thái đang diễn ra hoặc đã kết thúc.

### Khôi phục theo thiết bị

Danh sách mã phòng được lưu trong `localStorage` (khóa `sam_room_ids`). Thoát app rồi vào lại trên **cùng máy** → sổ phòng hiện lại, chọn phòng là GET lại toàn bộ dữ liệu từ DB (kèm nháp nếu có). Máy khác mở app → sổ phòng trống, tạo phòng riêng.

## Chạy bằng Docker (khuyến nghị cho server)

```bash
# Copy file env mẫu và đổi mật khẩu
cp .env.example .env

# Build + chạy (app + postgres)
docker compose up --build -d

# Xem log
docker compose logs -f app
```

App chạy ở cổng `3000`. Migration DB tự chạy khi container khởi động (`scripts/migrate.cjs` → `node server.js`).

### Env production

Biến bắt buộc (đặt trong `.env` cạnh `docker-compose.yml`, hoặc qua secrets của orchestrator):

| Biến | Ý nghĩa |
|---|---|
| `POSTGRES_PASSWORD` | Mật khẩu user postgres (**bắt buộc**, tự sinh `DATABASE_URL`) |
| `POSTGRES_USER` | Mặc định `sam` |
| `POSTGRES_DB` | Mặc định `sam_score` |
| `DATABASE_URL` | Chỉ cần khi chạy app trực tiếp ngoài Docker |

Lưu ý production: đặt app sau reverse proxy có HTTPS (nginx/Caddy/Traefik), và không expose cổng 5432 của `db` ra ngoài (compose mặc định đã như vậy).

## Chạy trực tiếp (dev)

```bash
# Cần PostgreSQL đang chạy
npm install
npm run db:migrate   # áp migration Drizzle
npm run dev
```

Các lệnh Drizzle:

```bash
npm run db:generate  # sinh migration mới sau khi sửa db/schema.ts
npm run db:studio    # mở Drizzle Studio xem DB
npm run db:migrate   # áp migration
```

## Cấu trúc

- `db/schema.ts` — schema Drizzle (`rooms`, `players`, `entries`)
- `drizzle/` — migration SQL
- `lib/db.ts`, `lib/queries.ts` — client + truy vấn qua ORM
- `app/api/rooms/...` — REST API
- `app/page.tsx` — UI
- `Dockerfile`, `docker-compose.yml`, `.env.example` — deployment

## API

- `POST /api/rooms` — tạo phòng, body `{ "names": ["A", "B", ...] }`
- `GET /api/rooms/:id` — lấy phòng + người chơi + toàn bộ lịch sử cộng điểm
- `POST /api/rooms/:id/entries` — lưu 1 trận, body `{ "items": [{ "playerId": "...", "points": 10 }] }`
- `POST /api/rooms/:id/finish` — kết thúc phòng, hiện xếp hạng
## Test

```bash
docker compose up -d     # cần stack đang chạy
npm run test:e2e         # 26 assertion: tạo phòng, cộng điểm, validate, kết thúc, xóa
```

## Khắc phục sự cố

**"Lỗi máy chủ" khi tạo phòng sau khi đổi mật khẩu trong `.env`**: Postgres chỉ đọc `POSTGRES_PASSWORD` lần *đầu tiên* tạo volume. Đổi mật khẩu trong `.env` rồi restart thì DB vẫn giữ mật khẩu cũ, app kết nối bị từ chối. Cách xử lý:

```bash
docker compose down -v   # xóa cả volume (mẤt dữ liệu phòng cũ)
docker compose up -d
```

Nếu muốn giữ dữ liệu mà đổi mật khẩu, vào DB đổi:

```bash
docker compose exec db psql -U sam -d sam_score -c "ALTER USER sam WITH PASSWORD 'matkhau-moi';"
```

# prj-module2-api

Backend riêng cho frontend `prj-module2`. Các route khớp `src/services/AppService.js`: trang chủ, khám phá, bảng xếp hạng, tâm trạng, dòng nhạc, chi tiết bài hát/album/playlist/video, tìm kiếm, đăng nhập và lịch sử nghe.

Dữ liệu nằm trong SQLite (`prisma/dev.db`). Audio bài hát là file gốc trên [Internet Archive](https://archive.org/), giấy phép Creative Commons (BY-NC-SA hoặc BY-NC-ND). Ứng dụng chỉ phát từ URL đó, không tải file về máy chủ. Video vẫn nhúng YouTube.

## Chạy

```bash
cp .env.example .env
pnpm install
pnpm exec prisma migrate deploy
pnpm db:seed
pnpm dev
```

API: `http://localhost:4000`. Frontend đọc `VITE_BASE_URL` (đã có mẫu ở `prj-module2/.env.example`).

```bash
cd ../prj-module2
npm run dev
```

Đăng ký tài khoản ngay trên trang login. Catalog được seed sẵn, không có user mẫu.

## Kiểm tra

```bash
pnpm lint
pnpm typecheck
pnpm test
```

Sau khi sửa code, cập nhật graph: `graphify update .`

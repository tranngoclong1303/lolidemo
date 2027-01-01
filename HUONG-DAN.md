# Nhịp: chạy trên máy và triển khai thật

## 1. Chạy trên máy

```bash
npm install
npm run dev
```

Lần chạy đầu app tự tạo database trong thư mục `.data` và nạp shop mẫu. Không cần cài gì thêm.

| Địa chỉ | Nội dung |
| --- | --- |
| http://localhost:5173 | Trang chính, có danh sách shop mẫu |
| http://dang-fashion.localhost:5173 | Shop A, Đăng Fashion |
| http://luna-rental.localhost:5173 | Shop B, Luna Rental |
| http://admin.localhost:5173 | Trang quản trị nền tảng |
| http://moc-studio.localhost:5173 | Shop đang bị khóa |
| http://dang-shop.localhost:5173 | Địa chỉ cũ, tự chuyển sang địa chỉ mới |
| http://khong-co.localhost:5173 | Địa chỉ không tồn tại |

Chrome, Edge và Firefox tự hiểu mọi tên `*.localhost` là máy này. Nếu Safari không mở được, dùng một trong ba trình duyệt trên.

Tài khoản mẫu hiện sẵn dưới ô đăng nhập, bấm vào là điền. Phần này không có ở bản triển khai thật.

- Đưa dữ liệu mẫu về ban đầu: dừng app, chạy `npm run demo:reset`, rồi `npm run dev`. Dữ liệu cũ được đổi tên, không bị xóa.
- Chạy kiểm tra tự động: `npm test`.

### Chuyển dữ liệu của bản cũ

Bản trước lưu dữ liệu trong trình duyệt. Mở http://localhost:5173 bằng đúng trình duyệt đã dùng, bấm "Tải dữ liệu cũ", rồi vào trang quản trị nền tảng, chọn "Tạo shop" và "Từ file sao lưu".

## 2. Hai cấp quản trị

- **Quản trị nền tảng** tạo, khóa, đổi địa chỉ shop và đặt lại mật khẩu Chủ shop. Tài khoản này không nằm trong shop nào và không đọc được dữ liệu kinh doanh.
- **Chủ shop** quản lý nhân viên, quyền, chi nhánh, hàng hóa, booking và cấu hình của riêng shop.

## 3. Đưa bản DEMO lên Vercel

Import thư mục này vào Vercel (qua GitHub), giữ nguyên cấu hình mặc định: Framework Vite, lệnh build `npm run build`, không đổi Output Directory. Không cần khai báo biến nào để chạy thử.

- Địa chỉ `*.vercel.app` không có subdomain cho từng shop, nên bản DEMO đặt shop ở đường dẫn: `/s/dang-fashion`, `/s/luna-rental`, quản trị nền tảng ở `/s/admin`.
- Bản DEMO có shop và tài khoản mẫu ai cũng đăng nhập được. Đừng nhập dữ liệu khách thật.
- Chưa có database thì dữ liệu nằm tạm trong bộ nhớ: có thể mất và người dùng bị đăng xuất bất cứ lúc nào. Muốn giữ dữ liệu, vào Storage trên Vercel, tạo PostgreSQL (ví dụ Neon), nối vào project để có biến `DATABASE_URL`, rồi Redeploy.
- Vercel giới hạn mỗi lần gửi khoảng 4,5 MB, nên file sao lưu lớn không khôi phục được ở đây.
- Khai báo `BASE_DOMAIN` thì app chạy như bản thật: mỗi shop một subdomain, bắt buộc có `DATABASE_URL`, không có tài khoản mẫu.

## 4. Triển khai thật

Cần một máy chủ Linux (2 GB RAM là đủ để bắt đầu), Node 22 trở lên, PostgreSQL 15 trở lên và một tên miền. Thay `tenmiencuatoi.com` bằng tên miền của bạn.

### Bước 1. DNS

Tạo hai bản ghi trỏ về IP máy chủ:

| Loại | Tên | Giá trị |
| --- | --- | --- |
| A | `@` | IP máy chủ |
| A | `*` | IP máy chủ |

Bản ghi `*` làm mọi shop mới dùng được ngay, không phải thêm DNS mỗi lần tạo shop. Kiểm tra bằng `dig +short thu.tenmiencuatoi.com`.

### Bước 2. Database

```bash
sudo -u postgres createuser --createrole --pwprompt nhip
sudo -u postgres createdb --owner nhip nhip
```

Bảng và quyền được tạo khi app khởi động lần đầu. App cần quyền `CREATEROLE` để tạo hai vai trò `nhip_app` và `nhip_platform`. Hai vai trò này là lớp chặn cuối: PostgreSQL tự lọc theo shop, kể cả khi code có lỗi. Đừng dùng tài khoản superuser `postgres` cho app và đừng mở cổng 5432 ra internet.

### Bước 3. Backend

```bash
npm ci
npm run build
cp .env.example .env
```

Điền `.env`, đặt quyền `chmod 600 .env`, rồi tạo dịch vụ `/etc/systemd/system/nhip.service`:

```ini
[Unit]
Description=Nhip
After=network.target postgresql.service

[Service]
User=nhip
WorkingDirectory=/srv/nhip
EnvironmentFile=/srv/nhip/.env
ExecStart=/usr/bin/node dist-server/main.js
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now nhip
```

### Bước 4. HTTPS cho mọi subdomain

Chứng chỉ `*.tenmiencuatoi.com` bắt buộc xác minh qua DNS, nên máy chủ cần một API token của nhà cung cấp DNS. Token chỉ nên có quyền sửa DNS của đúng tên miền này.

**Caddy, tự gia hạn.** Cần bản Caddy có plugin DNS của nhà cung cấp, ví dụ với Cloudflare là `caddy-dns/cloudflare`:

```caddy
tenmiencuatoi.com, *.tenmiencuatoi.com {
    tls {
        dns cloudflare {env.CF_API_TOKEN}
    }
    encode gzip
    reverse_proxy 127.0.0.1:8080 {
        header_up X-Forwarded-For {remote_host}
    }
}
```

**Nginx.** Lấy chứng chỉ bằng certbot với plugin DNS, rồi:

```nginx
server {
    listen 80;
    server_name tenmiencuatoi.com *.tenmiencuatoi.com;
    return 301 https://$host$request_uri;
}
server {
    listen 443 ssl;
    server_name tenmiencuatoi.com *.tenmiencuatoi.com;
    ssl_certificate     /etc/letsencrypt/live/tenmiencuatoi.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/tenmiencuatoi.com/privkey.pem;
    client_max_body_size 30m;
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
    }
}
```

Proxy phải giữ nguyên header `Host`, vì app dựa vào đó để biết đang mở shop nào.

### Bước 5. Tài khoản quản trị nền tảng đầu tiên

Bản thật không có tài khoản sẵn. Chạy trên máy chủ, trong thư mục app:

```bash
read -rp "Email: " PLATFORM_ADMIN_EMAIL; read -rsp "Mật khẩu: " PLATFORM_ADMIN_PASSWORD; export PLATFORM_ADMIN_EMAIL PLATFORM_ADMIN_PASSWORD
set -a; . ./.env; set +a; npm run admin
unset PLATFORM_ADMIN_PASSWORD
```

Mở `https://admin.tenmiencuatoi.com`, đăng nhập và tạo shop đầu tiên. Quên mật khẩu quản trị thì chạy lại lệnh trên.

### Bước 6. Sao lưu

Sao lưu toàn bộ database hằng ngày, chạy bằng tài khoản `postgres` để lấy đủ dữ liệu của mọi shop:

```bash
sudo -u postgres pg_dumpall --roles-only > /srv/backup/roles-$(date +%F).sql
sudo -u postgres pg_dump -Fc nhip > /srv/backup/nhip-$(date +%F).dump
```

- Đưa lệnh vào cron, giữ ít nhất 14 bản và chép một bản sang nơi khác ngoài máy chủ.
- File `roles` chứa các vai trò phân quyền. Khi chuyển sang máy chủ mới, nạp file này trước rồi mới nạp file `.dump`. File có mật khẩu đã băm nên phải cất kín.
- Mỗi tháng thử phục hồi một lần vào database trống: `createdb nhip_thu`, rồi `pg_restore -d nhip_thu file.dump`.
- Chủ shop tự tải được bản sao lưu của riêng shop ở Quản trị, mục Sao lưu dữ liệu.

### Bước 7. Kiểm tra trước khi mở cho khách

1. `https://admin.tenmiencuatoi.com` mở được và có khóa HTTPS.
2. Tạo hai shop thử. Đăng nhập shop này không vào được shop kia.
3. Một địa chỉ bất kỳ chưa cấp hiện "Không có shop ở địa chỉ này".
4. Khóa một shop thì người đang dùng bị đăng xuất.
5. Không thấy tài khoản mẫu ở trang đăng nhập.

## 5. Đăng nhập và bảo mật

- Mật khẩu chỉ lưu bản băm. Mật khẩu tạm phải đổi ở lần đăng nhập đầu.
- Phiên nằm trong cookie mà JavaScript không đọc được, chỉ gửi về đúng subdomain của shop.
- Vai trò và shop luôn lấy từ phiên ở server, bỏ qua mọi giá trị trình duyệt gửi kèm.
- Sai mật khẩu nhiều lần thì bị tạm chặn.
- Chưa có xác thực hai bước và chưa gửi email. Quên mật khẩu thì Chủ shop hoặc quản trị nền tảng đặt lại.

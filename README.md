# Nhịp — quản lý cho thuê quần áo và bán hàng

Ứng dụng web tiếng Việt cho shop cho thuê quần áo: quản lý từng món, booking, giao nhận, cọc, giặt sửa, nhân viên, nhiều shop và nhiều subdomain.

## Chạy local

Yêu cầu Node.js 22 trở lên.

```bash
npm install
npm run dev
```

Mở `http://localhost:5173`. Xem `HUONG-DAN.md` để biết tài khoản demo, các địa chỉ shop local, sao lưu và thao tác nghiệp vụ.

## Build và chạy server

```bash
npm run build
npm start
```

Ở chế độ production, app yêu cầu PostgreSQL và cấu hình `DATABASE_URL` cùng `BASE_DOMAIN`. Xem `.env.example` và phần “Triển khai thật” trong `HUONG-DAN.md`. Không commit file `.env` hoặc thông tin bí mật.

## Triển khai

Repo chứa cả frontend và backend Node/Hono. Chỉ import repo vào dịch vụ static hosting sẽ không đủ để chạy chức năng đăng nhập, booking và dữ liệu nhiều shop. Cần môi trường chạy Node liên tục và PostgreSQL, hoặc phải chuyển đổi backend sang kiến trúc serverless tương thích trước khi dùng Vercel.

## Bảo mật

Bản repo không chứa `node_modules`, build output, `.env` hay file backup JSON. Dữ liệu khách hàng và bản backup không nên commit lên GitHub.

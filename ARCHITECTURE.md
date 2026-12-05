# Kiến trúc MVC của Coffee CRM

Ứng dụng dùng MVC theo mô hình web có giao diện SPA và HTTP API. Luồng xử lý chính:

```text
View (public/ hoặc mobile/www/)
        │ HTTP API
        ▼
Router (src/routes/ + src/core/router.js)
        │ chuyển request tới controller
        ▼
Controller (src/controllers/)
        │ gọi model, nhận dữ liệu và trả kết quả
        ▼
Model (src/models/)
        │ truy vấn và cập nhật dữ liệu
        ▼
Database (PostgreSQL qua src/db/)
```

## Trách nhiệm từng lớp

- **View:** `public/` là giao diện web; `mobile/www/` là giao diện được đóng gói
  trong ứng dụng Android. JavaScript giao diện gọi API, hiển thị dữ liệu và nhận
  thao tác của người dùng.
- **Controller:** các file `src/controllers/*.controller.js` nhận ngữ cảnh request,
  đọc body/query/params, kiểm tra dữ liệu đầu vào ở mức HTTP, gọi model và định
  dạng phản hồi. Các quyền truy cập vẫn được khai báo cùng endpoint.
- **Model:** `src/models/*.model.js` giữ thao tác dữ liệu và quy tắc nghiệp vụ
  gắn với từng nhóm dữ liệu, như khách hàng, đơn hàng, sản phẩm, khảo sát và báo
  cáo. Model làm việc với lớp kết nối trong `src/db/`.
- **Router:** `src/routes/index.js` chỉ tập hợp các Controller vào bộ định tuyến;
  `src/core/router.js` khớp URL, xác thực và thực thi Controller tương ứng.

## Quy ước khi thêm chức năng

1. Tạo/cập nhật giao diện trong `public/` và đồng bộ sang `mobile/www/` nếu chức
   năng đó cũng có trên app.
2. Đặt xử lý request trong Controller; không viết SQL tại Controller.
3. Đặt truy vấn và nghiệp vụ dữ liệu trong Model; không đọc trực tiếp request HTTP
   trong Model.
4. Khai báo URL và quyền truy cập tại Controller registration, sau đó đưa nhóm
   Controller vào `src/routes/index.js`.

Việc tách này giữ nguyên URL API và hợp đồng JSON hiện có; mục tiêu là để vai trò
View, Controller, Model nhìn thấy rõ trong mã nguồn và dễ trình bày khi bảo vệ.

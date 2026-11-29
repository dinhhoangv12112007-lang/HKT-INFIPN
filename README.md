<<<<<<< HEAD
# LOOP — Food Rescue & Circular Community Platform (TP. Đà Nẵng)

Nền tảng Node.js kết nối **thực phẩm dư thừa**, **cửa hàng địa phương tại TP. Đà Nẵng** và **cộng đồng tiêu dùng** (sinh viên, người lao động, người tiêu dùng xanh) thông qua 5 cơ chế cốt lõi và tích hợp trực tiếp **SynapseOne Platform APIs**.

## 5 Cơ chế nổi bật đã triển khai
1. **LOOP AI (`POST /api/store/ai-generate`)**: Chủ cửa hàng chọn/tải ảnh thực phẩm dư thừa → AI gợi ý tên gói, mô tả, danh mục (`Bakery Box`, `Lunch Box`, `Healthy Box`, `Mixed Box`), giá tham khảo, đồng thời phát hiện các trường an toàn còn thiếu và **không tự suy đoán hạn sử dụng hay độ an toàn từ ảnh**.
2. **LOOP Surprise Box (`GET/POST /api/boxes`)**: Gói thực phẩm bất ngờ kèm đầy đủ thông tin giá gốc vs giá cứu, thành phần dị ứng, điều kiện bảo quản, khung giờ nhận và số lượng còn lại.
3. **LOOP Smart Match (`PUT /api/smart-match/profile`)**: Thuật toán chấm điểm 5 tiêu chí — Khoảng cách (25%) · Giá (25%) · Khung giờ nhận (20%) · Loại thực phẩm (20%) · Sở thích/Chế độ ăn (10%) — tự động gửi thông báo **LOOP Match!** khi có gói phù hợp.
4. **LOOP Impact (`GET /api/impact/me`)**: Đo lường gói đã cứu, tiền tiết kiệm (VNĐ), kg thực phẩm chuyển hướng, $CO_2e$ ước tính, huy hiệu (*Food Rescuer*, *Local Explorer*, *Green Streak*, *Đà Nẵng Eco Guardian*), thử thách tháng và bảng xếp hạng theo quận Đà Nẵng.
5. **LOOP Business Intelligence (`GET /api/store/dashboard`, `POST /api/store/bi/assistant`)**: Thống kê tỷ lệ bán thành công, doanh thu thu hồi, khung giờ cao điểm, và Trợ lý AI phân tích dữ liệu thực tế cho cửa hàng.

## Tích hợp SynapseOne Platform
Cấu hình qua `.env` hoặc `h.env` (`SYNAPSEONE_API_KEY`, `SYNAPSEONE_BASE_URL=https://api.synapseone.space`):
- **Inference LLM (`/v1/inference/chat/completions`)**: Hỗ trợ LOOP AI tạo nội dung Surprise Box & LOOP Business Assistant.
- **SynapseBase GIS (`/v1/base/collections/loop_stores_geo/geo/*`)**: Lưu trữ & truy vấn không gian PostGIS cho các cửa hàng tại 6 quận Đà Nẵng (Liên Chiểu, Hải Châu, Thanh Khê, Sơn Trà, Ngũ Hành Sơn, Cẩm Lệ).
- **Synapse Faststore (`/v1/faststore/locks/*`)**: Distributed lock chống đặt trùng gói cuối cùng khi thanh toán.
- **Synapse Warehouse (`/v1/warehouse/datasets/loop_rescue_analytics/rows`)**: Đồng bộ dữ liệu cứu thực phẩm sau khi xác nhận QR giao hàng.
- **Synapse Notifications (`/v1/notifications`)**: Gửi sự kiện cảnh báo Smart Match.

> Tất cả tích hợp SynapseOne đều có cơ chế fallback cục bộ (SQLite `node:sqlite` + Rule Engine) để demo hoạt động ổn định ngay cả khi mất mạng.

## Hướng dẫn chạy
```bash
npm install
npm start
```
Mở trình duyệt tại `http://localhost:3000`.

### Chạy kiểm thử tự động
```bash
npm test
```

### Tài khoản Demo (Mật khẩu: `loop2026`)
- **Người mua (SV ĐH Bách Khoa — Liên Chiểu):** `rescuer@loop.dn`
- **Cửa hàng (Tiệm Bánh Mây — Hòa Khánh):** `store@loop.dn`
- **Quản trị viên (Admin Đà Nẵng):** `admin@loop.dn`
=======
# HKT-INFIPN
>>>>>>> origin/main

# Sổ Tài Chính Cá Nhân — Encrypted Local-First PWA

Ứng dụng **Progressive Web App (PWA)** quản lý dòng tiền thu chi, ngân sách 3 trụ cột, thẻ tín dụng & trả góp, danh mục tích lũy / đầu tư, dự án làm thêm và sổ công nợ với kiến trúc **Zero-Leak & Mã hóa đầu-cuối `AES-256-GCM`**.

## Đặc Điểm Kiến Trúc & Quyền Riêng Tư

- **0% Dữ liệu Cá nhân trên Máy chủ Tĩnh**: Mã nguồn tĩnh chỉ đóng vai trò giao diện ứng dụng chạy trực tiếp trên trình duyệt của thiết bị.
- **Mã hóa Cục bộ & Đám mây (`AES-256-GCM` + `PBKDF2` `SHA-256`)**: Toàn bộ số liệu tài chính được mã hóa bằng **Mật khẩu chủ / Mã PIN** của người dùng trước khi lưu vào `IndexedDB` hoặc đồng bộ lên Google Drive cá nhân.
- **Đa thiết bị (Máy tính, iPhone, Android, iPad) & Offline-first**: Cài đặt trực tiếp ra màn hình chính như ứng dụng gốc, mở tức thì ngay cả khi ngoại tuyến.
- **Đồng bộ 2 chiều về Google Drive cá nhân**: Tích hợp sẵn mẫu `google-apps-script/Code.gs` kết nối riêng về file Google Sheets trong thư mục Drive của riêng bạn kèm **Mã ghép đôi thiết bị đã mã hóa (`TDT1...`)**.

## Lệnh Phát Triển & Kiểm Thử

```bash
npm install
npm test
npm run lint
npm run dev
npm run build
```

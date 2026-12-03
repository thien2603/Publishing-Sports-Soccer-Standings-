# Publishing Sports Soccer Standings

SoccerPulse là ứng dụng frontend mô phỏng quy trình quản lý kết quả và công bố bảng xếp hạng bóng đá. Hệ thống tách dữ liệu hiện hành có thể thay đổi khỏi các snapshot đã công bố, nhờ đó một lần sửa tỷ số không làm mất bảng xếp hạng cũ.

## Chức năng

- 8 đội, hai vòng đấu mẫu và ba trạng thái nghiệp vụ chính: chưa đá, chờ xác nhận, đã xác nhận; trạng thái trực tiếp được bổ sung cho giao diện.
- Chỉnh tỷ số và trạng thái trận đấu; BTC có nút xác nhận riêng.
- Mỗi lần thay đổi tạo revision chứa người sửa, thời gian, lý do và dữ liệu trước/sau.
- Tính P/W/D/L, GF, GA, GD và điểm 3–1–0.
- Tie-break có điều kiện: chỉ dùng mini-table đối đầu khi toàn bộ trận giữa nhóm đồng điểm đã được xác nhận.
- Tạo snapshot tự động sau revision và snapshot thủ công khi BTC công bố.
- Tìm kiếm, xem, so sánh, khôi phục snapshot và xuất PNG.
- Khôi phục lịch sử không xóa phiên bản cũ; thao tác khôi phục tạo revision và snapshot mới.

## Chạy dự án

Yêu cầu Node.js 20.19+ hoặc 22.12+.

```powershell
npm install
npm run dev
```

Mở <http://127.0.0.1:5173>.

## Kiểm tra

```powershell
npm test
npm run build
```

## Luật xếp hạng

1. Tổng điểm giảm dần.
2. Với nhóm đồng điểm, áp dụng điểm/hiệu số/bàn thắng đối đầu nếu tất cả trận tương hỗ đã xác nhận.
3. Nếu đối đầu chưa đủ hoặc vẫn bằng nhau: hiệu số toàn giải, bàn thắng toàn giải, fair-play.
4. Nếu mọi tiêu chí thể thao vẫn bằng nhau, hệ thống đánh dấu `rankingPending`; tên đội chỉ giữ thứ tự hiển thị ổn định.

Trận trực tiếp, chờ xác nhận hoặc chưa đá không được cộng vào bảng chính thức.

## Cấu trúc

```text
src/
├── app.js          # giao diện và workflow
├── data.js         # 8 đội, vòng 3 và vòng 4
├── standings.js    # ranking/tie-break engine
├── revisions.js    # revision và khôi phục trạng thái
├── snapshots.js    # snapshot, checksum, so sánh
└── style.css
tests/
└── sports.test.js
docs/
└── PROBLEM_ANALYSIS.md
```

## Phạm vi hiện tại

Đây là bản demo chạy cục bộ. Dữ liệu được lưu bằng `localStorage`; chưa có backend, đăng nhập, phân quyền thật, khóa đồng thời hoặc lưu trữ nhiều thiết bị. Checksum FNV-1a dùng để phát hiện thay đổi trong demo, không phải chữ ký số pháp lý.

Xem phân tích bài toán, decomposition, pattern, abstraction, use case và flow thực tế tại [docs/PROBLEM_ANALYSIS.md](docs/PROBLEM_ANALYSIS.md).

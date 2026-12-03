# Publishing Sports Standings — Problem Analysis & Computational Thinking

Tài liệu này cập nhật bản phân tích W02/W03 theo đúng chức năng đã triển khai trong SoccerPulse. Các nội dung “dự kiến” trong bản cũ được thay bằng luồng hiện tại, đồng thời sửa thứ tự tie-break và cơ chế publication snapshot.

## Phần 1 — W02: Problem Analysis

### 1. Bối cảnh

Trong quy trình thủ công, ban tổ chức nhập tỷ số vào một file, tự cộng điểm rồi đăng ảnh bảng xếp hạng. Khi trọng tài sửa tỷ số, file bị ghi đè nên bảng đã công bố trước đó không còn tái tạo được. Một kết quả chưa xác nhận hoặc nhóm nhiều đội đồng điểm khiến việc tính tay càng dễ thiếu nhất quán.

Các tác nhân:

- **Ban tổ chức (BTC):** nhập/chỉnh kết quả, xác nhận, công bố và khôi phục lịch sử.
- **Trọng tài:** cung cấp biên bản hoặc yêu cầu correction.
- **Đội bóng/người xem:** xem trận, BXH chính thức và các bản công bố.

### 2. Vấn đề cốt lõi

| Vấn đề | Nguyên nhân | Hệ quả |
|---|---|---|
| Ghi đè lịch sử | Tỷ số cũ bị sửa trực tiếp | Không thể chứng minh BXH đã công bố trước correction |
| Tie-break không nhất quán | Tiêu chí được áp dụng thủ công, đối đầu chưa đủ trận | Thứ hạng có thể sai hoặc thiếu công bằng |
| Trạng thái kết quả mơ hồ | Chưa tách scheduled/live/pending/confirmed | Kết quả tạm thời có thể bị cộng vào BXH chính thức |
| Ảnh công bố không truy vết | Ảnh không gắn với input revision và ruleset | Không biết ảnh được tạo từ dữ liệu nào |
| Khôi phục làm mất thay đổi mới | Không có version chain | Quay về bản cũ có thể phá audit trail |

### 3. Mục tiêu

#### Functional requirements

1. Quản lý tỷ số và trạng thái `scheduled`, `live`, `awaiting_confirmation`, `confirmed`.
2. Chỉ kết quả `confirmed` được cộng vào BXH.
3. Mỗi lần thay đổi tạo một revision append-only với before/after, actor, time và reason.
4. Áp dụng ranking rules xác định và giải thích được.
5. Tạo publication snapshot tự động sau revision và cho phép BTC công bố thủ công.
6. Tìm, xem, so sánh, xuất ảnh và khôi phục snapshot.
7. Khôi phục phải tạo revision/snapshot mới, không sửa hoặc xóa lịch sử cũ.

#### Non-functional requirements

- **Consistency:** cùng input và ruleset luôn cho cùng output.
- **Integrity:** snapshot chứa frozen input, rows, ruleset và checksum.
- **Traceability:** revision và publication tạo thành chuỗi truy vết.
- **Usability:** giao diện giải thích trận bị loại và tiêu chí tie-break.
- **Recoverability:** có thể đưa mutable state về một snapshot mà vẫn giữ lịch sử.

## Phần 2 — W03: Computational Thinking

### 1. Decomposition

#### Module 1 — Match & Score Management

- Hiển thị hai vòng đấu mẫu, tỷ số và trạng thái.
- Chỉnh tỷ số hoặc chuyển trạng thái.
- Nút BTC xác nhận kết quả pending.
- Ghi revision với `from`, `to`, `actor`, `reason`, `changedAt`.
- Khi khôi phục snapshot, mỗi trận thực sự thay đổi nhận một revision phục hồi.

#### Module 2 — Ranking & Tie-Breaker Engine

- Điểm: thắng 3, hòa 1, thua 0.
- Tổng hợp P/W/D/L, GF, GA, GD và points.
- Chia nhóm theo tổng điểm.
- Chỉ tạo mini-table đối đầu khi toàn bộ cặp trong nhóm đã có kết quả confirmed.
- Sau đối đầu, dùng GD toàn giải, GF toàn giải và fair-play.
- Nếu vẫn bằng nhau, đặt `rankingPending=true`; tên đội chỉ là fallback hiển thị.

> Sửa so với bản cũ: thứ tự thực tế không phải “Điểm → GD → GF → Đối đầu”. Đối đầu được xét trước GD/GF toàn giải, nhưng chỉ khi nhóm có đủ trận tương hỗ đã xác nhận.

#### Module 3 — Publishing & Snapshot Management

Mỗi snapshot lưu:

- ID, version, label, note và `publishedAt`;
- ruleset;
- rows đã tính;
- tie-break decisions;
- match/revision IDs được tính;
- các trận bị loại và lý do;
- frozen input;
- publication event, sequence và previous snapshot ID;
- checksum.

Snapshot được tạo khi khởi tạo dữ liệu, sau mỗi revision, khi BTC publish thủ công và sau thao tác restore. PNG luôn được render từ snapshot, không lấy lại bảng live.

#### Module 4 — Historical Retrieval & Audit

- Tìm snapshot theo tên/ngày.
- Xem snapshot và frozen input.
- So sánh position/points giữa snapshot và current standings.
- Khôi phục mutable match state từ frozen input.
- Restore sinh revision và publication mới, do đó lịch sử cũ vẫn bất biến.

### 2. Pattern Recognition

#### Event/state-transition pattern

```text
Nhận thay đổi
  → validate tỷ số/trạng thái
  → append revision
  → tính lại standings
  → append publication snapshot
  → render current state/history
```

#### Hierarchical comparator pattern

```text
Points
  → H2H points / H2H GD / H2H GF (chỉ khi đủ mutual matches)
  → Overall GD
  → Overall GF
  → Fair-play
  → rankingPending + stable display fallback
```

#### Snapshot/version-chain pattern

Mỗi publication lưu `previousSnapshotId`. Phiên bản mới luôn được append; không sửa nội dung phiên bản đã công bố. Restore cũng là một event mới trong chain.

#### Mutable state vs immutable evidence

- **Mutable state:** tỷ số/trạng thái hiện tại của các trận.
- **Immutable evidence:** revision và publication snapshot đã tạo.

Đây là ranh giới quan trọng nhất của bài toán.

### 3. Abstraction

| Entity | Thuộc tính cốt lõi |
|---|---|
| `Team` | id, code, name, fairPlayPenalty |
| `Match` | id, round, teams, score, status, kickoff, history |
| `ResultRevision` | id, matchId, from, to, actor, reason, changedAt |
| `StandingEntry` | position, P/W/D/L, GF/GA/GD, points, rankingPending |
| `TieBreakDecision` | group, points, H2H applied, missing matches, criteria |
| `StandingSnapshot` | id, publishedAt, ruleset, rows, frozenInput, checksum |
| `PublicationEvent` | sequence, previousSnapshotId, type, match/revision/source snapshot |

Màu áo, hình nền và hiệu ứng giao diện không tham gia ranking engine.

## Phần 3 — Use Cases

| ID | Use case | Kết quả |
|---|---|---|
| UC01 | Chỉnh tỷ số/trạng thái | Tạo revision và snapshot tự động |
| UC02 | BTC xác nhận pending result | Status thành confirmed, BXH được tính lại |
| UC03 | Xem BXH vòng 3/vòng 4 | Hiển thị snapshot lịch sử hoặc bảng current |
| UC04 | Publish thủ công | Tạo snapshot có label/note của BTC |
| UC05 | Xem/so sánh lịch sử | Hiển thị thay đổi position và points |
| UC06 | Xuất PNG | Render ảnh từ snapshot bất biến |
| UC07 | Khôi phục snapshot | Phục hồi match state, tạo revision và snapshot mới |

### Use-case view

```mermaid
flowchart LR
  BTC[Ban tổ chức] --> EDIT[Chỉnh kết quả]
  BTC --> CONFIRM[Xác nhận pending result]
  EDIT --> REV[Append revision]
  CONFIRM --> REV
  REV --> RANK[Tính lại BXH]
  RANK --> AUTO[Append snapshot tự động]
  BTC --> MANUAL[Publish thủ công]
  BTC --> HISTORY[Xem và so sánh lịch sử]
  HISTORY --> RESTORE[Khôi phục snapshot]
  RESTORE --> REV
  HISTORY --> PNG[Export PNG từ snapshot]
```

## Phần 4 — Flow thực tế khi trọng tài correction

```mermaid
flowchart TD
  A[Nhận correction 1-0 thành 0-0] --> B{Dữ liệu hợp lệ?}
  B -- Không --> C[Hiển thị lỗi, không đổi state]
  B -- Có --> D[Append ResultRevision: before/after/actor/reason/time]
  D --> E[Cập nhật mutable match state]
  E --> F[Lấy các trận confirmed]
  F --> G[Tính P/W/D/L, GF/GA/GD, points]
  G --> H[Áp dụng tie-break có điều kiện]
  H --> I[Append publication snapshot + checksum + previousSnapshotId]
  I --> J[Cập nhật BXH và lịch sử]
  J --> K[Cho phép xem, so sánh, xuất PNG hoặc restore]
```

## Phần 5 — Trạng thái triển khai

Đã có trong demo:

- ranking/tie-break deterministic;
- revision history;
- pending/confirmed workflow;
- vòng 3 và vòng 4;
- snapshot tự động/thủ công;
- search, compare, PNG, restore;
- automated unit tests.

Chưa thuộc phạm vi demo:

- backend/database và đồng bộ nhiều thiết bị;
- authentication/authorization thật cho BTC và trọng tài;
- optimistic locking khi nhiều người sửa đồng thời;
- chữ ký số hoặc object storage cho ảnh;
- luật hai lượt, trừ điểm, xử thắng và cấu hình ruleset từ UI.

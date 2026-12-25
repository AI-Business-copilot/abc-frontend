# Cảnh báo sắp hết hàng: bảng phân loại thông tin

Bước 1 của việc làm lại thẻ cảnh báo sắp hết hàng (`STOCKOUT_RISK`, `LOW_STOCK`) và modal "Căn cứ của cảnh báo". Bảng này xếp **mọi thông tin đang hiển thị** vào khung mới, để khi dựng lại không mất thông tin nào. Lập ngày 2026-12-18.

## 1. Quy ước

- **Tầng 1 (tóm tắt):**
  - Văn nói, như người bán hàng giải thích cho chủ tiệm.
  - Không dùng thuật ngữ.
  - Mỗi khối tối đa 1–2 câu và một hình nhỏ.
  - Mỗi con số chỉ xuất hiện một lần trong cả tab.
- **Tầng 2 (chi tiết):**
  - Giữ đầy đủ thông tin hiện có, được dùng văn kỹ thuật.
  - Mở bằng **nút icon** (mũi tên ⌄) ở góc phải đầu khối, không có chữ "Xem thêm".
  - Nút có `aria-label`, ví dụ "Xem chi tiết: Vì sao hệ thống báo vậy", và `aria-expanded`.
  - Các khối mở và đóng độc lập với nhau; mặc định đóng.
- **Đổi từ ở tầng 1:**

| Thuật ngữ hiện tại | Tầng 1 nói là |
|---|---|
| Tồn có thể bán | "còn … cái bán được" |
| Tốc độ bán, X sản phẩm/ngày | "mỗi ngày bán khoảng …" |
| Khả năng cao (80%) trong khoảng A–B | "thường sẽ bán từ A đến B" |
| Mức bán thường lệ | "bình thường bán khoảng …" |
| Thời gian nhập (lead time) | "đặt hôm nay thì khoảng … ngày hàng về" |
| Tồn dự phòng | "phần giữ lại phòng khi bán chạy" (chỉ ở tầng 2) |
| Độ chắc chắn / độ tin cậy | "dự đoán này tin được tới đâu" |
| Hệ số, yếu tố tự điều chỉnh | "điều hệ thống học được từ cửa hàng bạn" |

## 2. Khung mới

**Thẻ cảnh báo** (trang Hôm nay) gồm:
- đầu thẻ;
- một câu chính;
- thanh so sánh;
- một dòng "việc cần làm";
- các nút bấm.

**Modal "Căn cứ của cảnh báo"** có đầu modal, hai tab và phần chân.

Tab **"Cảnh báo & xử lý"** có 4 khối:

| Khối | Câu hỏi |
|---|---|
| A1 | Chuyện gì đang xảy ra? |
| A2 | Vì sao hệ thống báo vậy? |
| A3 | Nên làm gì? |
| A4 | Mặt hàng còn vấn đề khác? (chỉ hiện khi có) |

Tab **"Dự báo & AI"** có 5 khối:

| Khối | Câu hỏi |
|---|---|
| F1 | Sắp tới bán được bao nhiêu? |
| F2 | Vì sao dự đoán như vậy? |
| F3 | Dự đoán này tin được tới đâu? |
| F4 | Hệ thống học được gì từ cửa hàng bạn? |
| F5 | Thông tin kỹ thuật (chỉ có tầng 2) |

Ví dụ tầng 1, với một mặt hàng chưa có đơn:

> **A1. Chuyện gì đang xảy ra?**
> Còn **12 cái**, mỗi ngày bán khoảng 3 cái nên tới **khoảng 22/12 là hết**. Đặt hôm nay thì 25/12 hàng mới về, tức là **sẽ trống kệ khoảng 3 ngày**, mất khoảng **1,2 triệu** tiền bán hàng.
> [thanh so sánh: đủ bán tới 22/12 ▬▬▬ | hàng về 25/12 ▬▬▬▬▬]
>
> **A2. Vì sao hệ thống báo vậy?**
> 📦 Kho còn 12 cái · *đọc trực tiếp từ kho*
> 📈 Mỗi ngày bán khoảng 3 cái · *khá đáng tin*
> 🚚 Chưa có đơn nào đang về; đặt hôm nay khoảng 7 ngày hàng về · *ước tính*
>
> **A3. Nên làm gì?**
> Nên **đặt thêm 40 cái** từ Mỹ phẩm Hoa Ban (khoảng 3,2 triệu), **đặt trước 20/12** để không bị trống kệ.
> [Nhập hàng]

## 3. Bảng phân loại

Cột "Xử lý":
- **Giữ:** giữ nguyên nội dung.
- **Viết lại:** viết lại bằng văn nói.
- **Gộp:** gộp vào một mục khác.
- **Chuyển:** đổi chỗ.
- **Bỏ:** bỏ vì trùng, có ghi chỗ đã có.

### 3.1 Thẻ cảnh báo (`finding-card.tsx`)

| # | Thông tin hiện có | Nguồn | Chỗ mới | Tầng | Xử lý |
|---|---|---|---|---|---|
| C1 | Tên sản phẩm, SKU, lô, danh mục | `FindingCard` | Đầu thẻ | 1 | Giữ |
| C2 | Chip "Thông tin cũ" | `item.current` | Đầu thẻ | 1 | Giữ |
| C3 | Mức ưu tiên / chip "Đã đủ hàng" | `SeverityBadge`, `supply.state` | Đầu thẻ | 1 | Giữ |
| C4 | Tiêu đề: Sắp hết hàng / Đã hết hàng / Có thể hết nếu bán tốt hơn dự kiến | `describeFinding().title` | Tiêu đề thẻ | 1 | Giữ |
| C5 | Kết luận "Còn X…, bán Y/ngày → hết ngày Z (sau N ngày)" | `view.conclusion` | Câu chính của thẻ | 1 | Viết lại: thêm số ngày trống kệ; dùng chung câu với A1 |
| C6 | Thanh so sánh "Tồn đủ bán đến … / Hàng về …" và kết luận | `CompareBars` | Thẻ | 1 | Giữ |
| C7 | Ô trạng thái nhập hàng: chip + câu trạng thái | `SupplyPanel compact` | Dòng "việc cần làm" | 1 | Gộp với C8 thành một dòng: "Chưa có đơn · Nên nhập 40 · đặt trước 20/12" |
| C8 | Dòng gợi ý: số lượng, NCC, tạm tính, hạn đặt | `SupplyPanel` | Dòng "việc cần làm" | 1 | Gộp (C7). Bỏ tạm tính và NCC khỏi thẻ, đã có ở A3 |
| C9 | Cảnh báo "Đã trễ…" | `lateOrderNote` | Thẻ | 1 | Viết lại ngắn: "Đặt ngay vẫn có thể trống kệ 3 ngày" |
| C10 | Dấu giờ "Tồn kho và đơn đang về cập nhật lúc… · Dự báo dựa trên…" | `supplyStamp` | Modal, chân A3 | 2 | Chuyển |
| C11 | "Chưa đủ dữ liệu dự báo để gợi ý số lượng nhập." | `noSuggestionNote` | Dòng "việc cần làm" | 1 | Viết lại: "Chưa đủ số liệu để gợi ý số lượng" |
| C12 | Doanh thu có thể bỏ lỡ + chú thích | `valueAtRisk`, `valueNote` | Câu chính (số tiền); chú thích ở A1 | 1 / 2 | Gộp số tiền vào câu chính; chuyển chú thích |
| C13 | Nhắc khi đang ẩn cảnh báo | `hideReminder` | Thẻ | 1 | Giữ |
| C14 | Nút chính (Nhập hàng / Nhập thêm / Xem đơn), "Xem căn cứ", Ẩn | `supplyActions`, `HideControl` | Chân thẻ | 1 | Giữ |

### 3.2 Đầu và chân modal (`product-detail.tsx`)

| # | Thông tin hiện có | Nguồn | Chỗ mới | Tầng | Xử lý |
|---|---|---|---|---|---|
| M1 | Tiêu đề "Căn cứ của cảnh báo", tên, SKU, loại cảnh báo, mức ưu tiên | `DetailFrame` | Đầu modal | 1 | Giữ |
| M2 | Cảnh báo "Thông tin này có thể đã thay đổi…" | `finding.current` | Đầu modal | 1 | Viết lại ngắn: "Số liệu này có thể đã cũ, hãy bấm phân tích lại" |
| M3 | Hai tab | `DETAIL_TABS` | Đầu modal | 1 | Giữ 2 tab; đổi tên tab 2 thành "Dự báo & AI" |
| M4 | Lỗi, nhắc khi đang ẩn, nút Ẩn cảnh báo | `ErrorBox`, `HideControl` | Chân modal | 1 | Giữ |

### 3.3 Tab "Cảnh báo & xử lý" (`stock-detail.tsx`, `stock-evidence.ts`)

| # | Thông tin hiện có | Nguồn | Chỗ mới | Tầng | Xử lý |
|---|---|---|---|---|---|
| T1 | Tiêu đề và kết luận ("Không còn nguy cơ hết hàng" khi đủ hàng) | `view.title/conclusion`, `supplyHeadline` | A1 | 1 | Viết lại, dùng chung câu với C5 |
| T2 | Thanh so sánh | `CompareBars` | A1 | 1 | Giữ |
| T3 | Doanh thu có thể bỏ lỡ | `DetailLine`, `valueNote` | A1 (số tiền nằm trong câu) / chú thích ở tầng 2 | 1 / 2 | Gộp |
| T4 | Biểu đồ tồn kho dự kiến: đường tồn, "nếu nhập theo gợi ý", vạch tồn dự phòng, mốc hết hàng / hàng về / quá hạn, vùng thiếu hàng, ghi chú | `StockChart`, `stock-chart-data` | A1 | 2 | Chuyển |
| T5 | Thông báo đang tính / không tính được / chưa vẽ được tồn kho dự kiến | `StockDetail` | A1 | 2 | Giữ |
| T6 | Ngày phát hiện lần đầu | `firstDetectedAt` | A1 | 2 | Chuyển |
| T7 | Thẻ "Tồn kho": số có thể bán / đã hết / chưa rõ | `stockCard.headline` | A2, dòng 📦 | 1 | Viết lại |
| T8 | Nhãn tin cậy "Số liệu trực tiếp / Có thể đã cũ" | `stockCard.badge` | A2, dòng 📦 | 1 | Giữ |
| T9 | "Khi tính số cần nhập chỉ tính X vì khoảng Y có thể không bán kịp trước hạn" | `stockCard.lines` | A2 | 2 | Giữ |
| T10 | "Đọc từ kho lúc …" / "Số liệu tại lần phân tích ngày …" | `stockCard.lines` | A2 | 2 | Giữ |
| T11 | Thẻ "Tốc độ bán": khoảng X/ngày | `rateCard.headline` | A2, dòng 📈 | 1 | Viết lại |
| T12 | Nguồn của tốc độ bán (dự báo hay trung bình 30 ngày) | `rateCard.lines` | A2 | 2 | Giữ |
| T13 | "N ngày gần nhất bán X" | `rateCard.lines`, `ForecastSummary` | F1, tầng 1 (một lần) | 1 | Bỏ ở tab 1, đã có ở F1 |
| T14 | Khoảng 80% của 7 ngày tới | `rateCard.lines` | F1 | 2 | Bỏ ở tab 1, đã có ở F1 |
| T15 | Lý do tốc độ bán còn hạn chế: dự báo cũ, tin cậy thấp, dùng trung bình, lịch sử ngắn, từng hết hàng | `rateCard` reasons | A2: nhãn và **một** lý do chính ở tầng 1, đủ lý do ở tầng 2 | 1 / 2 | Viết lại |
| T16 | Nhãn "Khá tốt / Còn hạn chế / Chưa có dự báo" | `rateCard.badge` | A2, dòng 📈 | 1 | Viết lại theo một hàm tin cậy dùng chung với F3 |
| T17 | Thẻ "Hàng đang về": số đang về, hoặc "Chưa có đơn" kèm thời gian nhập ước tính và nguồn của ước tính | `incomingCard` | A2, dòng 🚚 | 1 | Viết lại |
| T18 | Danh sách đơn đang về (mã, số, ngày về, quá hạn) và ghi chú đơn quá hạn | `incomingCard.lines`, `incomingLine` | A3 | 2 | Chuyển (cạnh nút "Xem đơn") |
| T19 | "Thời gian nhập chỉ là ước tính, chưa có nghĩa là đã đặt hàng" | `incomingCard.lines` | A2 | 2 | Giữ |
| T20 | Khối "Bán hàng gần đây và dự báo": câu số bán, câu dự kiến 14 ngày kèm độ chắc chắn, cảnh báo dự báo cũ, nút sang tab dự báo | `ForecastSummary` | Bỏ khỏi tab 1; ở tầng 2 của A2 chỉ còn link "Xem dự báo chi tiết →" | 2 | Bỏ (đã có ở F1 và F3) |
| T21 | Câu độ chắc chắn ±% | `confidenceSentence` | F3 | 2 | Bỏ ở tab 1 |
| T22 | "Nên làm: …" theo trạng thái | `supplyTodo` | A3 | 1 | Gộp vào câu chính của A3 |
| T23 | Chip trạng thái và câu trạng thái đơn hàng | `SupplyPanel` | A3 | 1 | Gộp |
| T24 | Gợi ý: số lượng (đã trừ hàng đang về), NCC, tạm tính, hạn đặt | `SupplyPanel` | A3, câu chính | 1 | Viết lại |
| T25 | Cảnh báo đã trễ | `lateOrderNote` | A3: câu ngắn ở tầng 1, đủ ở tầng 2 | 1 / 2 | Viết lại |
| T26 | Dấu giờ cập nhật tồn và dự báo | `supplyStamp` | A3 | 2 | Chuyển |
| T27 | Lý do không có gợi ý số lượng | `noSuggestionNote` | A3 | 1 | Viết lại |
| T28 | Kiểm tra sau khi nhập: tồn cao nhất và thấp nhất đến lần đặt kế tiếp, so với tồn dự phòng | `afterOrderCheck` | A3 | 2 | Giữ |
| T29 | "Vì sao nên nhập X": lý do cần đặt ngay, 3 bước (nhu cầu sau khi hàng về, tồn khi hàng về, cần nhập), câu tồn dự phòng, làm tròn theo điều kiện đặt, phép tính | `quantityExplanation`, `explainReplenishment` | A3 | 2 | Giữ |
| T30 | Nút hành động (Nhập hàng / Nhập thêm / Xem đơn) | `supplyActions` | A3 | 1 | Giữ |
| T31 | Khi không đọc được tồn trực tiếp: ghi chú và nút chính | `StockDetail` (không có supply) | A3 | 1 | Viết lại |
| T32 | Gợi ý đã lưu (đã tạo đơn, đơn nháp cũ, hạn đặt, gợi ý có thể cũ) | `Replenishment` | A3 (khi không có supply) | 1 | Viết lại |
| T33 | Các vấn đề khác của mặt hàng: loại, mức ưu tiên, tóm tắt, thanh so sánh, việc nên làm | `OtherSignals` | A4: tầng 1 là số lượng và tên loại, tầng 2 là các thẻ nhỏ | 1 / 2 | Chuyển |
| T34 | Đang tải / lỗi tải thông tin liên quan | `outlook` | A4 | — | Giữ |

### 3.4 Tab "Dự báo & AI" (`forecast-tab.tsx` và các phần dùng chung)

| # | Thông tin hiện có | Nguồn | Chỗ mới | Tầng | Xử lý |
|---|---|---|---|---|---|
| P1 | "N ngày gần nhất đã bán X (khoảng Y/ngày, chưa trừ hàng trả)" | `DemandPart` | F1 | 1 / 2 | Viết lại ngắn ở tầng 1; "chưa trừ hàng trả" chuyển xuống tầng 2 |
| P2 | Dự kiến 14 ngày tới, so với mức thường lệ | `buildDemandPlan`, `forecastHeadline` | F1, câu chính | 1 | Viết lại |
| P3 | Khoảng khả năng cao 14 ngày | `buildDemandPlan` | F1, câu chính ("thường sẽ bán từ A đến B") | 1 | Viết lại |
| P4 | Bảng 7/14/28 ngày: số dự kiến, khoảng 80%, mức thường lệ, so sánh, ngày nghỉ trong kỳ | `DemandPart` | F1 | 2 | Giữ |
| P5 | Ghi chú cách tính mức thường lệ | `referenceNote` | F1 | 2 | Giữ |
| P6 | Ngày cửa hàng nghỉ và mức bán ngày mở cửa | `DemandPart` | F1: một câu ngắn ở tầng 1 nếu có, đủ ở tầng 2 | 1 / 2 | Viết lại |
| P7 | Biểu đồ bán gần đây, dự báo và mức thường lệ | `DemandChart` | F1 | 1 | Giữ (bản gọn) |
| P8 | Biểu đồ cộng dồn và khoảng | `CumulativeChart` | F1 | 2 | Chuyển |
| P9 | "Chưa đủ dữ liệu bán để dự báo" | `DemandPart` | F1 | 1 | Giữ |
| P10 | Khoảng 80% của 7 và 28 ngày, ghi chú đã chỉnh theo dao động của cửa hàng | `ForecastExplain` | F1 | 2 | Gộp vào bảng P4 |
| P11 | Lý do dùng mức trung bình thay mô hình (`selectionReason`) | `REASONS` | F3: câu ngắn ở tầng 1, đủ ở tầng 2 | 1 / 2 | Viết lại |
| P12 | Các yếu tố tác động: khuyến mãi (mức giảm, số ngày, trùng lễ), lễ và sự kiện, ngày nghỉ | `describeDriver` | F2: tối đa 3 lý do lớn nhất ở tầng 1 | 1 | Viết lại, ví dụ "Có khuyến mãi 20–25/12 nên sẽ bán nhiều hơn khoảng 30%" |
| P13 | Câu chỉnh mức theo các tuần trước | `correctionSentence` | F2 | 2 | Giữ |
| P14 | Câu các hệ số riêng của cửa hàng đã áp | `adjustmentSentence` | F2: thành một lý do ở tầng 1 nếu đáng kể | 1 / 2 | Viết lại |
| P15 | Sự kiện trong 4 tuần tới và ghi chú ảnh hưởng nhỏ | `ForecastExplain` | F2 | 2 | Giữ |
| P16 | "Không có khuyến mãi, ngày lễ… làm dự báo thay đổi" | `ForecastExplain` | F2 | 1 | Viết lại: "Không có gì đặc biệt, bán như bình thường" |
| P17 | Đối chiếu N tuần gần nhất của mặt hàng (cao hơn hay thấp hơn) | `accuracyText` | F3 | 2 | Gộp vào kết luận F3 |
| P18 | Cảnh báo dự báo cũ | `ExplainPart` | F3 | 1 | Giữ |
| P19 | "Dự báo chỉ để tham khảo…" | `ExplainPart` | F3 | 2 | Giữ |
| P20 | Biểu đồ mức tác động của từng yếu tố (%) | `DriverBars` | F2 | 2 | Giữ |
| P21 | Các ngày được chỉnh theo hệ số riêng (×giá trị) | `factorDays` | F2 | 2 | Giữ |
| P22 | Mô hình đang dùng: cách dự báo, độ chắc chắn và độ rộng, số ngày lịch sử, nhóm hàng mô hình hiểu, chỉnh mức | `modelFacts` | F3 (riêng độ chắc chắn nằm ở kết luận tầng 1) | 2 | Chuyển |
| P23 | Chấm điểm các phương pháp trên sản phẩm: tóm tắt, bảng, biểu đồ theo tuần, ghi chú | `MethodScores` | F3 | 2 | Giữ |
| P24 | Đối chiếu dự báo với thực tế: câu kết luận, câu điều chỉnh, biểu đồ, bảng từng tuần, ghi chú | `ForecastCheck` | F3: câu kết luận viết lại ở tầng 1, phần còn lại ở tầng 2 | 1 / 2 | Viết lại |
| P25 | Các yếu tố tự điều chỉnh: giải thích, phản ứng của sản phẩm này, bảng yếu tố và trạng thái | `ForecastFactorsPanel`, `behaviourLines` | F4: 1–3 câu về sản phẩm này ở tầng 1, bảng và giải thích ở tầng 2 | 1 / 2 | Viết lại |
| P26 | So sánh các phương pháp trên toàn cửa hàng | `ForecastMethodsPanel` | F3 | 2 | Chuyển (từ "Bối cảnh cửa hàng") |
| P27 | Thông tin kỹ thuật: ngày dữ liệu, mã cách dự báo, phiên bản, dữ liệu huấn luyện, lý do chọn, cảnh báo của dịch vụ | `technicalFacts` | F5 | 2 | Giữ |

## 4. Trùng lặp sẽ bỏ

| Thông tin | Đang xuất hiện ở | Chỉ giữ ở |
|---|---|---|
| Tốc độ bán | C5, T1, T11, T13, T20, P1 | Thẻ: câu chính. Tab 1: A2. Tab 2: F1 |
| Khoảng 80% | T14, P3, P4, P10, P22 | F1 (câu chính tầng 1 và bảng tầng 2) |
| Độ chắc chắn | T16, T20, T21, P22 | Nhãn ở A2 và kết luận F3, cùng một hàm |
| Đơn đang về | T17, T18, `SupplyPanel`, mốc trên biểu đồ | Câu ở A2, danh sách ở A3 tầng 2, mốc trên biểu đồ ở A1 tầng 2 |
| Việc nên làm và trạng thái đơn | T22, T23, C7 | Câu chính A3; thẻ dùng bản rút gọn |

## 5. Đã quyết (18/12/2026)

1. Biểu đồ tồn kho dự kiến (T4) ở **tầng 2 của A1**; tầng 1 chỉ có câu chuyện và thanh so sánh.
2. Biểu đồ bán hàng và dự báo (P7) ở **tầng 1 của F1**, bản gọn (thấp hơn, chú thích ngắn, không có danh sách khoảng ngày).
3. Tab 2 đổi tên thành "Dự báo & AI"; tab 1 giữ tên "Cảnh báo & xử lý".
4. Các khối mở và đóng độc lập; chi tiết của một khối chỉ được dựng khi mở.

## 6. Điều chỉnh khi triển khai

- Thẻ cảnh báo: chip trạng thái đã nêu tình hình đơn, nên dòng việc cần làm chỉ nói việc cần làm (không lặp "đơn về trễ").
- Câu tầng 1 phân biệt đơn **thiếu số lượng** (về trước ngày hết nhưng chưa đủ) với đơn **về trễ** (về sau ngày hết hoặc quá hẹn).
- Câu "Mới chỉ có N tuần nên chỉ để tham khảo" nằm trong phần giải thích dự báo (tầng 2 của F2); tầng 1 của F3 đã nêu mức lệch của các tuần gần đây.

## 7. Chuẩn hóa câu chữ (theo đề xuất ChatGPT, 18/12/2026)

Đã áp dụng cho thẻ và tab 1:
- Đơn vị "sản phẩm" thay cho "cái"; dùng thống nhất "dự báo"; tiền nói "bỏ lỡ khoảng …".
- Câu kể chuyện: S-1 không còn tốc độ bán (đã có ở căn cứ 📈); S-2 nói hậu quả ("Kệ có thể trống N ngày"), không lặp chip.
- Chip: Chưa đặt hàng / Đơn hàng về trễ / Đơn hàng chưa đủ / Hàng về sát ngày hết / Đã đủ hàng (dùng chung với trang Nhập hàng).
- Thanh so sánh: "Dự kiến hết hàng: dd/mm" và "Dự kiến hàng về: dd/mm".
- Khối tab 1: Tình hình hàng hóa / Căn cứ của cảnh báo / Đề xuất việc cần làm / Mặt hàng còn vấn đề gì khác?
- Nhãn tin cậy: Đáng tin / Cần thận trọng / Chưa đủ dữ liệu / Đang cập nhật.
- Nút sang tab 2: "Xem cách tính dự báo →".

Chưa áp dụng:
- Đổi tên tab 1 thành "Tình hình & cách xử lý" (trái với quyết định §5.3, chờ chủ dự án chọn).
- Tầng 2 của K2 (chi tiết tồn, tốc độ bán, đơn nhập): "lịch sử thay đổi tồn" chưa có dữ liệu.
- Phần K4 trở đi và toàn bộ tab 2 (F1–F5): bản đề xuất bị cắt, chờ phần còn lại.

## 8. Theo đặc tả Tab 1 (thay mục 7)

Nguồn: `abc-backend/tmp/ux ui/ABC_Stockout_Alert_Tab1_Spec.md`. Phạm vi đã chọn: mức A (câu chữ) và B (sửa backend nhỏ). Mục 7 không còn hiệu lực.

- Tên khối: Chuyện gì đang xảy ra? / Vì sao hệ thống cảnh báo? / Nên làm gì? / Mặt hàng này còn vấn đề gì khác? Tên tab giữ nguyên.
- Đơn vị: đơn vị cơ bản của SKU (`ProductUnit.isBase`), không có thì "cái". Dùng cho cả thẻ, tab 1 và tab 2.
- Thẻ cảnh báo dùng cùng câu S-1/S-2/S-3 với K1. Dòng việc cần làm của thẻ là dạng ngắn của các câu A-*.
- Mã câu nằm trong `src/pages/ai-insights/today/stock-summary.ts`.
- Backend thêm:
  - `unitName` trên cảnh báo.
  - `coverDays` (thời gian giao + chu kỳ đặt) cho câu "đủ bán trong N ngày tới".
  - `estimatedArrival` / `partlyReceived` trên từng đơn đang về.
- Chi phí gợi ý nhập (`amount`, `unitCost`) chỉ trả cho người có quyền xem tài chính. Trước đây trường này lộ ra cho mọi người xem cảnh báo.
- Doanh thu bỏ lỡ không có (hoặc bị ẩn theo quyền) thì bỏ hẳn mệnh đề tiền. Chỉ khi bằng 0 mới nói "chưa đủ số liệu để ước tính".
- Mức C: xem mục 9. Bỏ hẳn việc sửa số lượng trong modal (giỏ ở trang Nhập hàng đã làm việc này).
- Chưa có căn cứ nên chưa dùng: S1-07 (không hết hàng trong kỳ) và trạng thái "đang tải" của R1-05.

## 9. Mức C (18/12/2026)

- Mô phỏng thiếu hàng theo ngày (backend, `projectStockLevels` trả thêm `unmet` từng ngày):
  - `supply.shortage.now`: các đợt thiếu nếu không đặt thêm (chỉ đơn đang về).
  - `supply.shortage.ifOrdered`: nếu đặt số gợi ý hôm nay, chỉ phần thiếu trước khi hàng về.
  - Mỗi đợt có ngày đầu/cuối, số ngày thiếu và số bán bị bỏ lỡ. Ngày nghỉ (nhu cầu 0) khi kệ trống không cắt đợt.
- Doanh thu bỏ lỡ (luật hết hàng) giờ cộng số bán hụt từng ngày từ lúc hết đến lúc hàng về: ngày hết hàng chỉ tính phần thiếu, dùng dự báo của từng ngày. Trước đây là `tốc độ TB × số ngày`. Mức độ nghiêm trọng và `gapDays` không đổi.
- Câu S-2 nêu ngày thiếu: "thiếu hàng khoảng 2 ngày (06/12–07/12)". Đơn đang về không đủ thì thêm "Sau đó, nếu không đặt thêm, có thể tiếp tục thiếu hàng từ …". Server cũ thì về câu cũ.
- Thẻ và K1 tầng 1: thanh mốc thời gian (`stock-timeline.tsx`) thay hai thanh so sánh. Xanh là còn hàng, đỏ là thiếu, sọc đỏ là thiếu tiếp nếu không đặt thêm, có mốc hết hàng và mốc hàng về.
- K1 tầng 2: biểu đồ tồn có thêm dải "Thiếu tiếp nếu không đặt thêm". Bảng "Số liệu thiếu hàng" gồm ngày bắt đầu, thời gian, số bán và doanh thu bỏ lỡ, đợt thiếu tiếp và tồn cuối kỳ.
- A-LATE-02 bản rẻ: "Nếu không thể, có thể chọn nhà cung cấp khác ở trang Nhập hàng." Chỉ hiện khi mặt hàng có từ 2 nhà cung cấp đang hoạt động (`supply.supplierCount`).
- Tốc độ bán: tab 1 nói theo `supply.dailyRate14` (trung bình 14 ngày tới của cùng dự báo). Tab 2 ghi thêm "(khoảng X mỗi ngày)" sau tổng 14 ngày, để hai tab cùng một con số.
- Thanh mốc (bản 2): nhãn nằm ngay dưới vị trí mốc (Hôm nay ở đầu thanh, Hết hàng, Hàng về kèm ghi chú "nếu đặt hôm nay"/"theo đơn đã đặt"). Hai mốc quá gần nhau thì nhãn xuống hàng dưới. Có chú giải màu riêng.
- Khối mới "Hàng nhập đến đâu rồi?" (giữa K2 và K3, `order-progress.ts`):
  - Tầng 1: câu tổng (đã đặt / đã nhận / còn chờ, cần đặt thêm), mỗi đơn một dòng có thanh tiến độ và trạng thái, và "Kế hoạch nhập hàng" theo ngày (mỗi đợt hàng về đủ bán đến khi nào).
  - Tầng 2: lịch sử phiếu nhập của từng đơn và liên kết tới đơn.
- Thẻ cảnh báo có thêm một dòng "Nhập hàng: đã nhận 20/50 chai, còn 30 chai chờ về".
- Backend: mỗi đơn đang về có thêm `orderedQty`, `receivedQty`, `orderDate`, `supplierName`, `receipts`. Thêm `recentOrders` (đơn nhận đủ hoặc đóng thiếu trong 14 ngày, không dùng để tính). `unitName` lấy `unitOfMeasure` của mẫu khi không có dòng đơn vị.
- Kịch bản demo MIMI cho các trạng thái nhập hàng: RESEED-PLAN Bước 3b (chưa seed).

## 10. Hoàn thiện tab dự báo (22/12/2026)

- Nhãn độ tin cậy (`forecastTrust` trong `stock-summary.ts`): nếu các tuần kiểm tra lại lệch từ 50% trở lên (`LARGE_ERROR`), nhãn là "Còn hạn chế" với lý do "Các tuần gần đây dự báo còn lệch nhiều so với số bán thực tế (khoảng X%)." Áp cho thẻ, tab 1 và tab 2. Tab 2 đã nêu mức lệch ở dòng kiểm tra nên không lặp lý do này trong ghi chú.
- Câu so sánh (`salesOutlook` trong `forecast-summary.ts`): "Thấp hơn 27% so với mức bán những ngày còn hàng, không khuyến mãi (khoảng 175 cái cho 28 ngày). Số đã bán 94 cái thấp hơn mức này vì có N ngày hết hàng." Câu sau chỉ có khi có ngày hết hàng (`details.stockoutDays28`) và số đã bán thấp hơn.
- Hệ số mức bán vừa đổi mô hình: dòng hệ số và câu điều chỉnh nói "Mô hình dự báo vừa được cập nhật, đang chờ đủ 2 tuần so sánh của mô hình mới" kèm ngày mô hình mới bắt đầu (`correction.modelSince`).
- Tách phần chấm lại các tuần đã qua sang `today/check-metrics.ts` để thẻ và tab dự báo dùng chung.
- Bảng yếu tố trong modal không còn tràn ngang (`minmax(0, 1fr)`, cột cố định, chữ xuống dòng).
- Trang mô phỏng: bảng "Đổi giá bán thì bán được bao nhiêu?" (`list-price-card.tsx`, nhãn "Tăng giá X%" / "Hạ giá X%"); lợi nhuận trong cả hai bảng tính trên số nguyên cái nên khớp kịch bản.

## 11. Ba tab và bốn tầng thông tin (22/12/2026, bản làm trước để chỉnh chữ sau)

- Tab: "Cảnh báo & xử lý" (giữ nguyên) / "Dự báo bán hàng" (đổi từ "Dự báo & AI") / "Điều chỉnh theo cửa hàng" (mới).
- Tab "Dự báo bán hàng": Dự báo bán hàng, Yếu tố ảnh hưởng đến dự báo (chỉ yếu tố mô hình tự tính: khuyến mãi, dịp lễ, nghỉ, đổi giá; kèm một dòng "Dự báo còn được điều chỉnh X% theo những gì hệ thống học được từ cửa hàng" và nút sang tab 3), Độ tin cậy của dự báo (bỏ khối tự điều chỉnh mức bán), Thông tin kỹ thuật.
- Tab "Điều chỉnh theo cửa hàng" (`adjust-tab.tsx`, `adjust-summary.ts`):
  - "Điều chỉnh đang áp dụng": tầng 1 nói dự báo đã được chỉnh bao nhiêu, hoặc có điều chỉnh dùng được nhưng 28 ngày tới chưa có ngày nào cần chỉnh, hoặc vì sao chưa chỉnh mức bán. Tầng 2: các ngày được chỉnh và khối "Tự điều chỉnh mức bán" với 4 điều kiện.
  - "Các điều chỉnh hệ thống theo dõi": tầng 1 đếm theo trạng thái; tầng 2 là bảng đủ các điều chỉnh.
  - "Lịch sử bán của nhóm hàng" (trước là "Đặc điểm bán hàng của cửa hàng"): ghi rõ chỉ để tham khảo, không cộng thẳng vào dự báo; mỗi thẻ nói có điều chỉnh tương ứng đang dùng hay không.
- Tầng 3: giữ nút ⓘ bấm để mở.
- Tầng 4: trang `/app/forecast-guide` "Cách hệ thống dự báo" (mục lục, 11 mục, bảng điều chỉnh, thuật ngữ). Mở trong tab trình duyệt mới từ liên kết cuối tab 2 và tab 3, nhảy đúng mục. Chưa ghi "huấn luyện trên dữ liệu mô phỏng" (chờ chủ dự án quyết định).
- Còn làm sau: nhờ ChatGPT chỉnh chữ từng khối.

### 11.1. Bổ sung theo đề xuất ChatGPT (22/12/2026)

- "Điều chỉnh đang áp dụng" thêm dòng "28 ngày tới: mô hình dự báo X, sau điều chỉnh là Y (±Z%)" (`adjustTotals`): số của mô hình = số đang dùng ÷ hệ số mức bán ÷ hệ số từng ngày (`factorMultipliers`).
- Bảng các điều chỉnh (chỉ trong tab 3) thêm cột "28 ngày tới" (`appliedDays`): tách "đang dùng" với "có áp vào kỳ này". Ngày dịp lễ tính theo cửa sổ trước/trong/sau giống `EVENT_SPECS` của backend; ngày khuyến mãi đọc ra từ hệ số từng ngày. Mỗi dòng có liên kết "Cách tính" tới bài tương ứng.
- Trạng thái chờ đủ dữ liệu nhưng chưa kiểm chứng hiện là "Đang chờ kiểm chứng" (trước ghi chung "Đang chờ dữ liệu").
- Giải thích ⓘ có trường `guide`: hiện liên kết "Đọc thêm trong hướng dẫn" (sai số, khoảng có thể bán, mức bán, so sánh phương pháp).
- Trang hướng dẫn: 5 nhóm, 19 bài; mỗi bài có "Đọc nhanh", "Chi tiết", "Công thức & tham số" (thu gọn, có nút mở tất cả). Tham số lấy từ `FACTOR_RULES`, `EVENT_SPECS`, `CORRECTION`, `BEHAVIOUR_RULES`; đổi ở backend thì sửa trang này theo.
- Không làm: trạng thái "Đang kiểm tra" và "Kết hợp không đạt" tách riêng (backend không có/không lưu riêng), biểu đồ riêng từng hệ số, nút lọc trạng thái.

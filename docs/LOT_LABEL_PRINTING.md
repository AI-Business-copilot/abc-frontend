# In tem mã lô (QR) trên máy in hóa đơn Epson TM-T82III

Tem mã lô là nhãn dán QR gắn lên hàng hóa trong lô, dùng cho F07 (kiểm kê tồn kho) và F08 (lô
hàng & hạn sử dụng, tạo phiếu hủy hàng). Tem có thể in ra bằng máy in tem decal cuộn, tờ decal
A4, hoặc **máy in hóa đơn cuộn 80 mm** như Epson TM-T82III.

Mã QR trong tem chỉ chứa mã lô (ví dụ `LI-2026-00001`). Phần mềm đọc mã này rồi tra cứu phần
còn lại, nên tem vẫn dùng được sau khi dữ liệu hàng hóa thay đổi.

## 1. Cấu hình máy in (một lần)

1. Cài **EPSON Advanced Printer Driver** và tạo hàng đợi máy in tên **`EPSON TM-T82III Receipt`**
   (đúng tên mà `scripts/start-cashier.ps1` kiểm tra).
2. Trong hộp thoại thuộc tính hàng đợi, chọn khổ giấy **Roll paper 80 mm**. Vùng in được của
   TM-T82III rộng **72 mm**, nên tem cuộn 80 mm được canh đúng phần có thể in.
3. Nếu muốn in tem tự động không bật hộp thoại, chạy ứng dụng bằng launcher quầy (Chrome kiosk
   printing). Xem [WINDOWS_RECEIPT_PRINTING.md](./WINDOWS_RECEIPT_PRINTING.md).

## 2. In tem mã lô

1. Vào **Sản phẩm & Tồn kho → Tồn kho → tab "Lô hàng & hạn sử dụng" (F08)**, chọn tab trạng thái
   chứa lô cần in tem.
2. Bấm **"In tem lô"** để mở hộp thoại in tem.
3. Ở cột bên trái, chọn **"Máy in hóa đơn: Cuộn 80mm"**.
4. Chọn bố cục:
   - **1 tem / hàng (Lớn, nét — rộng 72mm)**: QR 62 mm, quét xa tốt, tốn giấy.
   - **2 tem / hàng (Tiết kiệm 50% giấy)**: QR 30 mm, hai tem nằm cạnh nhau.
5. Đặt số lượng tem cho mỗi lô ở mục "Số lượng tem mỗi lô", rồi bấm **"In N con tem ngay"**.
6. Trong hộp thoại in của Chrome, chọn hàng đợi Epson, khổ giấy **Roll paper 80 mm**, tỷ lệ
   **100%**, và **tắt đầu & chân trang** (Headers and footers).
7. Cuộn giấy in ra lần lượt từng tem và máy tự cắt ngay sau tem cuối cùng.

Trong Chrome thường, Print Preview có thể hiện chiều dài cuộn mặc định của driver Epson. Bấm
**In** thì máy vẫn cắt gọn đúng sau tem cuối.

## 3. Quét lại tem

- **F07**: mở đợt kiểm kê → "Thêm dòng kiểm kê" → bấm **"Quét mã lô"** rồi quét QR trên tem.
- **F08**: tab "Cần xử lý" → "Tạo phiếu hủy hàng" → bấm **"Quét tem lot"** rồi quét QR trên tem.

Cả hai luồng dùng đúng mã in trên tem, nên tem in từ bất kỳ khổ nào (cuộn 80 mm, decal
50×30 / 35×22, A4) đều quét được.

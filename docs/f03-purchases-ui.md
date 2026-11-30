# F03 — Giao diện đặt mua và thanh toán NCC

Truy cập **Đơn hàng & thanh toán** ở menu (`/app/orders`), chọn **Mua hàng & thanh toán NCC** (`/purchases`).
Trang chọn nhóm có **Bán lẻ & thanh toán** cho F04: `/sales/new` để bán tại quầy, `/sales` để xem đơn, `/sales/customers` để quản lý khách. Xem thêm [hướng dẫn giao diện F04](f04-sales-ui.md). F03 dùng chung header/tab ngang với Sản phẩm & Tồn kho. Các liên kết chi tiết cũ `/app/orders/...` tự chuyển sang `/purchases/...`.

Các trang F03: `/purchases`, `/purchases/new`, `/purchases/:id`, `/purchases/:id/edit`, `/purchases/receipts`, `/purchases/receipts/:id`, `/purchases/suppliers`. Ô tìm trên header dùng Enter để tra cứu danh sách theo tab hiện tại.
Đây là mua hàng từ NCC; tồn đầu kỳ vẫn ở `/inventory`.

Nút **Tạo đơn đặt mua** mở popup ngay trên danh sách. Popup có nút Đóng/Hủy và phím Esc, chặn đóng khi đang lưu. Lưu thành công sẽ đóng popup, tải lại danh sách và hiện liên kết xem đơn vừa tạo. Đường dẫn `/purchases/new` cũng mở popup trên nền danh sách; sửa đơn vẫn dùng trang riêng.

## Quy cách mua mặc định (30/11/2026)

- Trong sản phẩm NCC, chọn mua lẻ hoặc mua theo thùng/hộp/kiện, nhập số sản phẩm chính xác trong mỗi đơn vị mua và giá cho cả đơn vị đó. Đặt tối thiểu/bội số vẫn tính theo đơn vị tồn kho.
- Excel/CSV chỉ cần thêm cột Số sản phẩm mỗi lô; tên thùng/lô là tùy chọn, mặc định Lô. Chọn rõ giá trong file tính theo 1 sản phẩm (mặc định) hoặc cả thùng/lô; xem trước hiển thị cả hai giá. Ví dụ giá 135000/chai và 20 sản phẩm/lô cho giá 2700000/lô. Đổi cách hiểu giá cần xem trước lại trước khi xác nhận.
- Cả thêm SKU trong đơn và tạo đơn từ SKU đã chọn ở NCC đều điền cùng quy cách mặc định. Lượng mặc định là số thùng/hộp nguyên nhỏ nhất thỏa mức tối thiểu và bội số của NCC.
- Cả tạo đơn và nhận hàng có nút **+ Thêm hàng lẻ** ngay dưới số lượng thùng/lô, mở số lượng lẻ và giá mỗi sản phẩm lẻ. Ví dụ `2 Thùng + 3 Chai lẻ → 43 Chai` nếu mỗi thùng 20 chai. Hệ thống cộng cả hai phần vào tổng tiền và cùng một phiếu nhận. Bỏ phần lẻ không xóa thùng/lô; có thể nhập 0 thùng và lượng lẻ dương.
- Quy cách NCC hiện sẵn thành dòng giải thích, các lựa chọn mua lẻ/quy cách khác nằm trong **Thay đổi quy cách**; không cần đổi qua lại để nhập cả thùng lẫn hàng lẻ. Nhóm kiện trộn nhiều SKU nằm trong phần Nâng cao.
- Chọn Quy cách khác giữ giá hiện tại. Từ mua lẻ, quy cách ban đầu là 1 sản phẩm; nhập tên đơn vị mua và hệ số thực tế để tự quy đổi giá. Từ thùng/hộp đã có, giữ nguyên quy cách và giá cả thùng, tính quy cách mới từ giá gốc chính xác. Khi người dùng tự sửa đơn giá, đổi hệ số sẽ giữ giá thỏa thuận đó. Mở Nâng cao hay nhập nhóm kiện không thay đổi giá.
- Nhận hàng và sửa đơn cũ dùng snapshot quy cách trên chứng từ. Thay danh mục NCC không thay đơn đã lưu. Lô sản xuất và hạn sử dụng độc lập với thùng/hộp.

## Điều kiện

- FE cấu hình `VITE_API_URL` trỏ tới backend có F03, đăng nhập và thuộc cửa hàng.
- Xem F03: `inventory.read` + `finance.read`.
- Tạo NCC, tạo/sửa/hủy/đóng PO, nhận hàng, mở ca, thanh toán và áp dụng đối soát: thêm `inventory.receive`.
- Sửa lượng/giá phiếu nhận: thêm `inventory.adjust`.
- Kiểm đếm xem trước cần backend có `PURCHASE_DRAFT_SECRET` tối thiểu 32 ký tự. Nút **Nhận hàng ngay** dùng API nhận trực tiếp.
- Có SKU đang hoạt động; mở ca của chính người thao tác trước khi trả tiền NCC. Không cần ca nếu trả 0.

## Màn hình và API

| Màn hình | API |
| --- | --- |
| Đơn đặt mua | GET/POST `/purchases/orders`, GET/PATCH `/purchases/orders/:id`, POST `cancel`, `close` |
| Kiểm đếm, nhận hàng trong chi tiết PO | POST `/purchases/orders/:id/receipts`, `receipt-drafts`, `receipt-drafts/confirm` |
| Phiếu nhận và thanh toán | GET `/purchases/receipts`, GET `/purchases/receipts/:id`, PATCH `items`, PATCH `payment`, GET `payments` |
| Ca thanh toán | GET `/purchases/cash-shifts/current`, POST `/purchases/cash-shifts` |
| Nhà cung cấp | GET/POST `/purchases/suppliers`, GET/POST `/purchases/suppliers/:id/debt-reconciliation` |
| Chọn SKU | GET `/inventory/variants?search=...&limit=50` |

Danh sách PO/phiếu nhận có tìm kiếm, trạng thái, khoảng ngày và phân trang. Danh sách NCC có tìm kiếm và phân trang. Khi tạo PO, tìm NCC/SKU theo tên hoặc mã cụ thể nếu chưa có trong kết quả đầu.

Các ô nhập tiền trong luồng mua hàng dùng dấu chấm phân cách hàng nghìn và dấu phẩy cho phần thập phân: `500.000.000`, `1.234,50`. State và payload API giữ chuỗi số thuần tương ứng `500000000`, `1234.50`; các phép tính và giới hạn tiền dùng giá trị này.

## Kiểm tra thủ công với DB thử nghiệm

1. Vào NCC, tạo NCC mới; vào Đơn đặt mua, tạo PO 10 SKU không quản lý lô × 50.000đ. Xác nhận đơn ORDERED, chưa tăng kho/nợ. Sửa giá/ngày khi chưa nhận.
2. Mở chi tiết PO → Nhận hàng → mở ca tiền đầu ca 0 → nhập thực nhận 4, giá 50.000đ, trả ngay 100.000đ → xem trước → xác nhận. PO thành nhận một phần, tồn tăng 4, nợ tăng 100.000đ.
3. Vào phiếu nhận, nhập **tổng đã trả mới 150.000đ**. Xác nhận khoản chi thêm 50.000đ; lịch sử có hai khoản chi, còn nợ 50.000đ.
4. Quay lại PO nhận 6 còn lại, trả 0. PO nhận đủ; tổng tiền nhận 500.000đ, tổng trả 150.000đ, nợ 350.000đ. Tải lại danh sách sản phẩm để đối chiếu tồn.
5. Với SKU quản lý lô: thêm hai dòng cùng SKU, khác lô/HSD. Tổng hai dòng không vượt còn thiếu; để 0 cho dòng chưa giao. Kiểm tra lỗi thiếu lô, sai ngày và nhận vượt số đặt.
6. Dùng PO khác để kiểm tra hủy khi chưa nhận, đóng phần thiếu khi nhận một phần. Đơn đã đóng/hủy/hoàn tất không có nút nhận thêm.
7. Sửa lượng/giá phiếu khi chưa có giao dịch kho tiếp theo. Xác nhận tồn, giá vốn, PO, nợ và ledger được cập nhật. Nếu có giao dịch sau hoặc dữ liệu thay đổi, backend phải từ chối; tải lại trước khi sửa lại.
8. Đối soát NCC: xem nợ đang lưu, nợ theo phiếu nhận, giá trị trả NCC và nợ tính lại. Chỉ áp dụng khi đã kiểm tra cơ sở tính không gồm nợ đầu kỳ/điều chỉnh ngoài chứng từ.
9. Thử tài khoản thiếu `finance.read` hoặc `inventory.read`: không gọi API F03. Chỉ có quyền đọc: không có thao tác ghi. Thiếu `inventory.adjust`: không sửa phiếu.
10. Kiểm tra danh sách rỗng, tìm không thấy, API lỗi và tải lại. Khi mất kết nối lúc lưu PO/nhận hàng, tra cứu mã cũ trước khi gửi lại. Bản xem trước nằm trong bộ nhớ trang và mất khi tải lại/chuyển trang; token hết hạn sau 1 giờ.

Kiểm tra tự động: `node --test tests/purchases.test.mjs`; kiểm tra biên dịch và bundle: `npm run build`.
# Luồng nhận hàng và thanh toán

- Tạo đơn thành công sẽ mở chi tiết đơn, hiển thị ba bước: đặt mua, nhận hàng, thanh toán.
- Nút Nhận hàng mở popup kiểm đếm ngay trên trang đơn. Tiền trả ngay bằng 0 nghĩa là nhận hàng và trả sau; chỉ cần mở ca khi có trả tiền.
- Sau khi kiểm tra phiếu, xác nhận để nhập kho và ghi nhận số tiền trả ngay.
- Kiểm đếm hiện ngay quy cách thùng/lẻ trước số lượng, lấy quy cách và giá từ đơn đã đặt. Giới hạn số thùng được quy đổi theo số còn thiếu; hàng lẻ và các dòng cùng SKU dùng chung giới hạn còn lại, kể cả nhận nhiều đợt.
- Dòng để số lượng 0 không gửi nhận và không bắt nhập giá/quy cách/lô cho dòng đó. Dòng có nhận vẫn bắt buộc dữ liệu lô/HSD nếu SKU quản lý lô. Nút kiểm tra/xác nhận và tổng tiền/công nợ nằm cố định dưới popup; bản xem trước hết hạn không thể xác nhận.
- Mỗi đợt nhận hàng có nút Thanh toán riêng, mở popup thanh toán. Nếu có nhiều phiếu còn nợ, nút Thanh toán trên đơn mở popup chọn phiếu.
- Nhập số tiền trả lần này hoặc chọn Trả hết. Giao diện tự tính tổng đã trả để gửi API, giữ nguyên hợp đồng thanh toán của backend.
- Xác nhận nhận hàng hoặc thanh toán xong sẽ đóng popup và cập nhật trang hiện tại. Phiếu đã trả đủ không hiện nút thanh toán.

## Sản phẩm theo nhà cung cấp

- Trong trang NCC, bấm **Xem sản phẩm / SKU** để mở danh sách cung cấp và hàng đã mua; có tìm kiếm, phân trang, tồn hiện tại, giá chào và liên kết phiếu nhập gần nhất.
- **Thêm SKU cung cấp**: tìm SKU trong danh mục cửa hàng, nhập giá chào và lưu. Có thể cập nhật giá hoặc bỏ cung cấp; lịch sử mua vẫn được giữ.
- **Hàng đã mua** lấy từ phiếu nhận còn hiệu lực, bao gồm SKU ngừng kinh doanh để tra cứu; không tự coi SKU từng nhập là hàng NCC còn cung cấp.
- Chọn SKU đang hoạt động, bấm **Tạo đơn mua từ SKU đã chọn**. Popup điền sẵn NCC và các SKU, số lượng ban đầu 1. Giá ưu tiên giá chào, rồi giá nhập gần nhất, rồi giá vốn hiện tại; người dùng kiểm tra/chỉnh lượng và giá trước khi lưu.
- Đơn mới vẫn khóa mã tự sinh và ngày đặt; ngày giao dự kiến bắt buộc nhập, chỉnh được và không trước ngày đặt. Trường có dấu * và hướng dẫn; bỏ trống khi lưu sẽ hiện thông báo yêu cầu chọn ngày. Sau khi lưu sẽ mở chi tiết đơn để nhận hàng theo luồng hiện có.
- Tài khoản chỉ đọc có thể xem sản phẩm/lịch sử, không thấy thao tác cập nhật hay tạo đơn.
- Cần áp dụng migration `20261103090000_supplier_products` ở backend trước khi dùng màn hình này.

### Bố cục tạo / sửa đơn đặt mua

- Bước 1 **Chọn sản phẩm**: chọn NCC, tìm và chọn/bỏ chọn SKU trong danh mục. Nút **Tiếp theo: Nhập chi tiết** chỉ bật khi đã có NCC và từ 1 đến 500 SKU; chưa yêu cầu ngày giao hay số lượng ở bước này.
- Bộ chọn NCC và tìm hàng nằm cùng hàng trên desktop; SKU đã chọn nằm trong mục mở rộng. Danh mục dùng phần chiều cao còn lại, có chiều cao tối thiểu; màn thấp cuộn nội dung thay vì ép khung hàng còn một dòng, nút Tiếp theo vẫn cố định.
- Bước 2 **Nhập chi tiết**: nhập ngày giao dự kiến, số lượng, đơn giá, hàng lẻ đi kèm, quy cách và nhóm kiện. Vùng trái chỉ chứa SKU đã chọn, vùng phải hiện chi tiết SKU đang chỉnh; danh mục thêm hàng nằm riêng ở bước 1.
- Ở bước 2, mã đơn, NCC và ngày đặt nằm trên thanh thông tin gọn; ngày giao vẫn nhập trực tiếp tại đây. Khung nhập chi tiết chiếm phần lớn chiều rộng, có chiều cao tối thiểu trên desktop để không bị ép nhỏ khi màn thấp.
- Hình thức mua / quy cách hiển thị trực tiếp trước số lượng: mua lẻ, quy cách NCC hoặc thùng / hộp / kiện tự khai báo. Chọn quy cách khác hiện ngay tên đơn vị và hệ số quy đổi; công thức quy đổi và nút thêm hàng lẻ vẫn dùng dữ liệu và cách tính ban đầu. Chỉ nhóm kiện trộn SKU nằm trong mục nâng cao.
- Nút **Quay lại chọn sản phẩm** hoặc **Thêm / đổi sản phẩm** quay về bước 1, giữ nguyên dữ liệu và lịch sử quy đổi giá của các SKU còn trong đơn. Nếu tạo từ SKU đã chọn tại trang NCC hoặc sửa đơn có sẵn, mở thẳng bước 2.
- Hai vùng ở bước 2 cuộn độc lập trên desktop; nút tiếp theo/lưu cố định dưới popup. Màn hình nhỏ xếp hai vùng theo chiều dọc.
- Lưu kiểm tra mọi SKU, kể cả dòng đang ẩn; dòng không hợp lệ tự được chọn để sửa. Xóa SKU đang chọn tự chuyển sang dòng kế bên; đổi NCC xóa danh sách hàng của NCC trước.

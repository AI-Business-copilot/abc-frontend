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


## Đặt lại từ đơn cũ (24/12/2026)

- Tại danh sách đơn mua, chọn **Đặt lại từ đơn cũ** cạnh **Tạo đơn đặt mua**. Mặc định xem 1 tháng gần nhất; có 1 tuần, 1 quý, 6 tháng và 1 năm, tìm mã đơn/NCC/SKU, phân trang, mới nhất trước. Danh sách hiện số lượng đơn gốc còn chờ giao.
- Đây là một lần mua thêm, điền toàn bộ số lượng đã đặt của các SKU còn cung cấp. Người dùng chủ động sửa số lượng theo nhu cầu; không hiểu là mua bù phần thiếu. Chỉ chọn đơn đã duyệt, chưa hủy, của NCC đang hợp tác.
- Trước khi lưu: xem đơn chờ giao cùng NCC; nếu có phải xác nhận vẫn muốn mua thêm. Xem bản nháp đã tạo từ cùng đơn gốc và mở lại bản nháp đó, hoặc đánh dấu chủ động tạo thêm. Danh sách mở tối đa 20 chứng từ gần nhất và hiện tổng số.
- Các SKU ngừng kinh doanh/ngừng cung cấp được liệt kê, bỏ khỏi form và phải xác nhận danh sách bị bỏ trước khi lưu. Không còn SKU hợp lệ thì không tạo đặt lại mới; vẫn có thể mở bản nháp hiện hữu.
- Mỗi SKU hiển thị tồn hiện tại, tổng lượng đang chờ nhập trên đơn đã duyệt của mọi NCC, số lượng đặt ở đơn gốc, giá chào đang lưu và ngày cập nhật. Các con số hỗ trợ quyết định, không tự tăng/giảm số lượng và không tự kiểm chứng báo giá NCC.
- Cùng quy cách: điền giá chào đang lưu đúng quy cách. Khác quy cách, đổi mua lẻ/thùng hoặc kiện trộn nhiều SKU: giữ số lượng/quy cách nguồn nhưng để trống giá, yêu cầu nhập/chọn lại và xác nhận theo từng SKU. Thay quy cách tự khai báo trong form đặt lại sẽ xóa giá để nhập lại; không suy ra báo giá từ tỷ lệ quy đổi. Có thể chọn quy cách NCC đang lưu để dùng trực tiếp giá chào của quy cách đó.
- Có bảng giá cũ/giá chào đang lưu, ngày cập nhật và cảnh báo tối thiểu/bội số. Phải xác nhận đã đối chiếu giá với NCC cho lần mua này. Đổi giá/quy cách sẽ bỏ xác nhận giá trước đó.
- Nút **Cập nhật thông tin đối chiếu** giữ lượng/quy cách/giá đang nhập, cập nhật danh mục/điều kiện/giá tham khảo, bỏ SKU không còn hợp lệ và xóa các xác nhận để xem lại. Nếu dữ liệu mua hàng thay đổi sau lúc mở form, backend từ chối lưu và hướng dẫn cập nhật. Biến động tồn do bán hàng không tự làm hết hiệu lực xác nhận.
- Mã đơn mới, ngày đặt hôm nay và ngày giao mới; lưu DRAFT qua POST /purchases/orders với sourceOrderId + reorderReview, ghi nguồn và các xác nhận trong lịch sử. Chủ cửa hàng duyệt mới; phiếu nhận, khoản trả, công nợ và điều kiện đã duyệt của đơn gốc được giữ nguyên trên đơn gốc.
- API GET /purchases/orders/reorder-candidates?period=month và GET /purchases/orders/:id/reorder-preview, cần inventory.read + finance.read + inventory.receive. Không cần migration mới.
- Theo hướng dẫn người dùng, chưa chạy test, build, máy chủ hoặc kiểm tra giao diện.


## Số lần trả tiền cho nhà cung cấp (24/12/2026)

- Nhãn nhập: **Mỗi phiếu nhận hàng được trả tối đa mấy lần?**. Chọn **Giới hạn số lần trả** thì nhập số nguyên từ **1 đến 12**; lựa chọn **Không giới hạn số lần trả** không cần nhập số lần.
- Giới hạn áp dụng riêng từng phiếu nhận hàng. Ví dụ một đơn giao 2 đợt, tạo 2 phiếu nhận; chọn 3 lần thì mỗi phiếu được trả tối đa 3 lần. Số lần giao hàng và số sản phẩm không quyết định số lần trả.
- Nhập 1 nghĩa là trả hết trong một lần cho mỗi phiếu; có thể để chưa trả khi nhận rồi trả hết sau. Khi trả ngay lúc nhận hàng, khoản trả đó được tính là lần đầu. Lần trả cuối phải tất toán số tiền còn nợ.
- Để trống: nhắc nhập số lần đã thống nhất. Nhập số lẻ, dưới 1 hoặc trên 12: báo lỗi tương ứng và không duyệt/lưu cấu hình. Trên 12 có hướng dẫn chọn Không giới hạn số lần trả nếu không chốt số lần. Tích xác nhận đã kiểm tra hàng không bỏ qua việc chọn cách trả tiền và nhập số lần hợp lệ.
- Áp dụng ở hồ sơ nhà cung cấp và bước duyệt đơn trên cả hai FE. Mặc định NCC cũ trên 12 cần chọn lại khi lưu cấu hình hoặc duyệt đơn mới; không tự hạ về 12. Các đơn đã duyệt tiếp tục nhận hàng/thanh toán theo thỏa thuận đã lưu trên chứng từ.
- Chưa chạy test/build hoặc mở giao diện theo hướng dẫn người dùng.


## Giới hạn đợt nhận hàng của một đơn mua (24/12/2026)

- **Kế hoạch nhận hàng** là mục riêng ở bước duyệt: Không giới hạn số đợt nhận hoặc Giới hạn số đợt nhận từ 1–12. Số đợt nhận áp dụng toàn đơn mua; số lần trả tiền vẫn áp dụng riêng từng phiếu nhận. Hai thiết lập độc lập.
- Một phiếu nhận trạng thái RECEIVED được lưu thành công tính là một đợt, dù phiếu có nhiều SKU/lô. Xem trước kiểm đếm, tải ảnh hoặc thao tác lưu thất bại không tiêu thụ đợt; phiếu bị hủy không được tính.
- Ví dụ đặt 100, giới hạn 2 đợt: nhận 40 rồi 30 thì đơn vẫn **Nhận một phần**, báo **Đã hết 2 đợt nhận, còn thiếu 30 sản phẩm** và chặn nhận đợt 3. Không tự coi là nhận đủ, tự hủy hoặc tự đóng đơn.
- Chủ cửa hàng chọn **Cho nhận thêm đợt**, nhập tổng giới hạn mới (ví dụ tăng từ 2 lên 3), hoặc chuyển không giới hạn nếu chưa chốt số đợt tiếp theo. Bắt buộc lý do, lưu người duyệt/thời gian/giới hạn cũ mới trong lịch sử. Nhân viên không có quyền tự tăng số đợt.
- Nếu NCC không giao nữa, chủ cửa hàng chọn **Đóng phần giao thiếu**, nhập lý do. Hàng đã nhận, chứng từ và khoản nợ vẫn giữ; không phát sinh tiền hàng cho số lượng chưa nhận.
- Nhận đủ 100 ngay ở đợt 1 vẫn thành **Đã nhận đủ**, dù đã chọn tối đa 2 đợt. Không bắt buộc nhận đúng số đợt tối đa. Thanh toán các phiếu còn nợ vẫn tiếp tục được xử lý.
- Chi tiết đơn hiện số đợt đã nhận/được phép, lượng còn thiếu và hướng xử lý. Danh sách đơn có nhãn hết đợt khi còn thiếu. Popup nhận hàng hiện số đợt và cảnh báo khi đang ở đợt cuối. Phiếu xem trước cũ cần xem trước lại nếu chủ cửa hàng đã đổi kế hoạch.
- Các đơn cũ chưa lưu kế hoạch nhận hàng được hiểu là không giới hạn số đợt; không suy số đợt từ giới hạn trả tiền. Đơn đặt lại cần duyệt kế hoạch mới, không tự lấy giới hạn đợt nhận từ đơn nguồn.
- API đọc đơn/summary bổ sung maxReceipts và receiving. Duyệt gửi maxReceipts; POST /purchases/orders/:id/receiving-limit cho phép chủ cửa hàng tăng hoặc bỏ giới hạn. Thiết lập lưu trong lịch sử duyệt hiện có nên không cần migration. Chưa chạy test/build hoặc mở giao diện theo hướng dẫn người dùng.

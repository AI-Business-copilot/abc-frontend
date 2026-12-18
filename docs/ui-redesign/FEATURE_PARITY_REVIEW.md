# Đối chiếu chức năng FE gốc và FE thử nghiệm

> Cập nhật ngày 18/12/2026: bản Odoo đã tích hợp thay đổi từ FE gốc tại `faeb4e5`. Xem [đối chiếu mã nguồn mới nhất](FEATURE_PARITY_UPDATE_2026-12-18.md). Các kết quả test, build và trình duyệt bên dưới thuộc lần rà soát ngày 15/12, không xác nhận bản cập nhật ngày 18/12. Phiên cập nhật mới không chạy test, build hoặc ứng dụng theo `AGENTS.md`.

Ngày kiểm tra: 15/12/2026. FE gốc: `feature/payment-purchase-workflow`, commit `137ffd40071f7b7c4a2e1d8f3c0816a31b2db5bf`. FE thử nghiệm: `experiment/odoo-inspired-ui`, tiếp nối commit thiết kế `1bf7abd`. Checkout gốc đang sạch và không bị sửa.

## Kết luận về phạm vi chức năng

Không phát hiện module nghiệp vụ, route, đích điều hướng hoặc lời gọi API bị loại bỏ so với FE gốc. Bản thử nghiệm tiếp tục dùng các màn hình và luồng nghiệp vụ sẵn có. Những thay đổi chính nằm ở shell, menu, thành phần hiển thị, bảng sản phẩm và bố cục dashboard/form.

Đây là kết luận từ đối chiếu mã nguồn và kiểm thử hồi quy. Chưa xác nhận toàn bộ giao dịch với backend thật, OAuth, PayOS, camera, máy quét hoặc máy in bằng tài khoản phát triển; không coi kết quả này là chứng nhận 100% end-to-end trên môi trường thật.

## Bằng chứng mã nguồn

Script kiểm tra: `node scripts/verify-ui-feature-parity.cjs`. Kết quả có thể chạy lại được lưu tại [FEATURE_PARITY_RESULTS.json](FEATURE_PARITY_RESULTS.json).

| Hạng mục | Kết quả |
|---|---|
| File nguồn gốc | Giữ đủ 347/347 file; không có file bị xóa |
| File cốt lõi trong `api`, `services`, `hooks`, `lib`, `types`, `app` và entry được bảo vệ | 52 file giữ nguyên nội dung, sau chuẩn hóa CRLF/LF |
| Khai báo route, gồm router chính và route con | 97 ở bản gốc, 97 ở bản thử nghiệm; không mất route |
| Lời gọi trực tiếp tới API/service được import | Đối chiếu 570 vị trí; không mất lời gọi nghiệp vụ hoặc thay đổi tham số |
| Thay thế có chủ đích | Đăng xuất trong CatalogHeader chuyển qua WorkspaceHeader → `useAuth().logout()` → service `signOut` nguyên bản; RequireProfile vẫn điều hướng về đăng nhập |
| Đích menu gốc | Các đích tĩnh của AppLayout/CatalogHeader vẫn có trong menu mới hoặc menu tài khoản |
| Contract, schema, xử lý tiền, hook xác thực/phân quyền | Không thay đổi các file cốt lõi tương ứng |

Script dùng TypeScript AST để kiểm tra route và lời gọi API kèm đối số, không chỉ tìm chuỗi bằng regex. Các Promise `.then/.catch` không được tính thành endpoint riêng. Script không thực hiện gọi mạng hay ghi vào cơ sở dữ liệu.

## Danh mục chức năng còn được giữ

| Nhóm | Chức năng hiện có được giữ |
|---|---|
| Xác thực / khởi tạo | Đăng nhập, đăng ký, Google, callback, quên/đổi mật khẩu, tạo doanh nghiệp, chặn phiên hoặc thành viên không hợp lệ |
| Sản phẩm | Danh sách/lưới, tìm và lọc từ server, danh mục, thuộc tính, quy trình 4 bước, SKU/biến thể, đơn vị quy đổi, giá vốn/giá bán theo quyền, ảnh, tạo/sửa/xóa an toàn, Excel, barcode/tem |
| Bán hàng / thu ngân | POS, khách hàng, đơn nháp/chi tiết, kiểm tra ca và tồn kho, tiền khách đưa/tiền thối, tiền mặt, chuyển khoản/PayOS, ngân hàng nhận tiền, in hóa đơn, đổi trả, lịch sử thanh toán và xuất kho |
| Ca tiền mặt | Mở/chốt ca, giao dịch trong ca, tìm/lọc/sắp xếp và báo cáo hiện có |
| Mua hàng | Đơn đặt mua, chỉnh sửa/chi tiết, nhà cung cấp, tra cứu thông tin, sản phẩm/chính sách/điều khoản, nhận hàng, ảnh chứng từ, phiếu nhận/in chứng từ, thanh toán/công nợ, trả nhà cung cấp |
| Kho | Tồn đầu, lô/hạn dùng/FEFO, kệ/tầng/ô, biến động tồn, kiểm kê/phân công/đếm/duyệt, phiếu hủy, cách ly, hồ sơ/ảnh và PDF |
| Khuyến mãi | Danh sách, cấu hình, điều kiện, lựa chọn lô và tích hợp đơn bán |
| Dashboard / báo cáo | Góc nhìn điều hành và nhân viên, kỳ báo cáo, chỉ số gốc, hàng chờ, cảnh báo, báo cáo kinh doanh và phân tích bán hàng |
| AI Copilot | Cảnh báo/evidence, dự báo/cấu hình ngưỡng, gợi ý nhập/review tạo đơn mua, mô phỏng, hỏi đáp/slot/clarification, lịch sử hội thoại, consent, follow-up và widget |
| Nhân sự | Hồ sơ nhân viên/cá nhân, lịch ca, chấm công/camera, tổng hợp công, mẫu lương, lương nhân viên, phụ cấp/giảm trừ, bảng lương/công nợ |
| Doanh nghiệp / quản trị | Hồ sơ, đội ngũ/lời mời, phân quyền, ngân hàng theo chủ doanh nghiệp, bảo mật tài khoản, audit; quản trị nền tảng, doanh nghiệp/tài khoản và forecast health |

Các chức năng nằm trong cùng trang vẫn dùng component/handler hiện có; không tạo endpoint thay thế hoặc dữ liệu giả trong trang production. Không có module chi phí độc lập trong FE gốc để bổ sung; dữ liệu chi phí đang có vẫn nằm trong dashboard/báo cáo.

## Khác biệt UI đã rà soát

- Đường tới chức năng có thể qua launcher và menu module thay vì sidebar. Các đích cũ vẫn tồn tại.
- Bảng sản phẩm là mặc định, vẫn có thể chuyển sang lưới. Kết quả lọc thuộc server; trạng thái tìm/lọc được giữ theo người dùng và doanh nghiệp.
- Ô tìm sản phẩm trùng ở header được bỏ; ô tìm thực tế trên control panel vẫn còn. Các trang kho, danh mục, mua/bán cần header search vẫn giữ callback. Các bước wizard từng có state keyword nhưng không dùng nó vào xử lý dữ liệu; không có tác vụ tìm kiếm nghiệp vụ bị mất tại đó.
- Dashboard đổi cách nhóm các chỉ số nhưng giữ trường dữ liệu gốc. Một số lối tắt AI vốn sai route được sửa tới route đang tồn tại.
- Form sản phẩm thêm xác nhận trước khi hủy hoặc bỏ bản nháp; payload, validation và tự lưu nháp được giữ.
- Icon catalog chuyển từ font ngoài sang SVG cục bộ; tác vụ của nút giữ nguyên.

## Lỗi tìm thấy và sửa trong lượt đối chiếu này

Launcher trước đó chỉ tự đóng khi URL thay đổi. Khi chọn lại module trùng URL hiện tại, hộp chọn vẫn mở. Đã bổ sung đóng launcher ngay khi chọn tile hoặc kết quả tìm kiếm, kể cả khi URL không đổi. Test hồi quy mới xác nhận hành vi này. Không thay đổi logic nghiệp vụ.

## Kiểm thử và giới hạn

Kết quả cuối của lượt rà soát được lưu trong `evidence/feature-parity-*.txt`: **76 file / 648 unit tests đạt; 34 legacy tests đạt; production build và type-check đạt**. Bộ unit trước lượt rà soát có 647 test; bổ sung 1 test cho lỗi launcher. Các kiểm thử cũ về auth, phân quyền, mua hàng, đổi trả, POS/PayOS, tiền, in và AI được giữ nguyên. Không xóa hoặc nới lỏng assertion để bỏ qua lỗi.

Một lượt chạy ban đầu gặp lại timeout biểu đồ ở `sales-results-page.test.tsx` trong máy bận; cùng hiện tượng đã xuất hiện ở baseline trong lượt trước. Kết quả cuối phải dựa trên lần chạy đầy đủ được ghi trong evidence, không tính lượt bị dừng hoặc timeout đó là đã đạt.

Muốn xác nhận tích hợp thực tế, cần chạy các giao dịch với backend phát triển và dữ liệu cô lập. Không thực hiện giao dịch ghi với dữ liệu production trong lượt kiểm tra này. Bản gốc không bị merge, reset, stash hoặc thay đổi.

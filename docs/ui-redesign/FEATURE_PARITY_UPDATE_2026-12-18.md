# Đối chiếu chức năng Odoo sau cập nhật ngày 18/12/2026

## Phạm vi và kết luận

Đã tích hợp các thay đổi từ `abc-frontend`, nhánh `feature/ga07-frontend-updates`, commit `faeb4e51c35fbe71ecf829b4499f3f404d9a5f6d` (GA07 tại `bf0303f` và bản sửa số lượng hủy nullable tại `faeb4e5`) vào `abc-frontend-odoo`, nhánh `experiment/odoo-inspired-ui`. Mốc chung trước thiết kế Odoo là `137ffd40071f7b7c4a2e1d8f3c0816a31b2db5bf`. Backend được dùng để đối chiếu hợp đồng là `feature/backend-updates-20261218`, commit `3b0afc8`.

Qua đối chiếu mã nguồn, không phát hiện chức năng của FE gốc hiện tại bị thiếu trong bản Odoo. Launcher, menu theo quyền, bảng sản phẩm mặc định, bố cục Odoo, icon SVG và các điểm đến hỗ trợ bàn phím được giữ lại. Kết luận này chỉ áp dụng cho mức mã nguồn; chưa xác nhận chạy thực tế hoặc giao dịch đầu cuối với backend.

## Bằng chứng đối chiếu tĩnh

| Hạng mục | Kết quả |
|---|---|
| File trong `src` của FE gốc tại `faeb4e5` | Giữ đủ 358/358, không thiếu file |
| File giống nguyên nội dung sau chuẩn hóa xuống dòng | 273/358 |
| API, services, hooks, lib, types, app/router và entry `App.tsx`, `vite-env.d.ts` | 53/53 file giống FE gốc |
| Khai báo đường dẫn tĩnh trong router chính và router con | 97 ở FE gốc, 97 ở Odoo; không thiếu khai báo theo file và giá trị |
| File bổ sung riêng cho Odoo trong `src` | `workspace-header.tsx`, `workspace-navigation.ts`, `page-header.tsx`, `enterprise.css` |
| Các file nguồn được FE gốc cập nhật từ mốc chung | Sau khi bỏ khác biệt màu chủ đạo và thuộc tính điểm đến bàn phím, giống bản gốc, ngoại trừ trang sản phẩm và nội dung tiếng Việt của bảng xóa tài khoản được mô tả bên dưới |

Các con số trên lấy từ đọc cây Git, so sánh nội dung file và khai báo đường dẫn tĩnh. Không phải kết quả thực thi test hay phân tích khả năng chạy của chương trình. Các khác biệt Odoo có sẵn được giữ bằng cách tích hợp ba chiều từ mốc chung, không thay thế toàn bộ giao diện bằng FE gốc.

Trang sản phẩm tiếp tục có bảng/lưới, lọc và tìm kiếm phía server, quyền truy cập và thao tác hiện có của Odoo. Nút và hộp thoại **Thiết lập giá chung** được ghép vào thanh hành động và tải lại danh sách sau khi lưu. Bảng xóa tài khoản giữ nguyên điều kiện quyền và API của FE gốc; sửa các câu tiếng Việt đã bị thay ký tự bằng dấu `?`.

## Chức năng đã đồng bộ

| Nhóm | Phần được cập nhật / giữ đủ |
|---|---|
| Sản phẩm và giá vốn | Bỏ gửi `costPrice` khi sinh/lưu biến thể; giá vốn bình quân chỉ đọc; diễn giải giá vốn có lịch sử và phân trang; đơn giá tồn đầu nằm trên chứng từ; Excel theo quy tắc tồn đầu mới |
| Giá bán | Thiết lập chung toàn cửa hàng; thiết lập riêng theo SKU và dùng lại thiết lập chung; xem trước và áp dụng giá; kiểm tra dữ liệu số; lịch sử và duyệt đề xuất; đối chiếu giá cũ khi lưu để tránh ghi đè |
| Nhận hàng | Thông tin khoản trả ngay `initialPayment`, ngày thực trả, phương thức, nguồn tiền, tham chiếu và ảnh chứng từ; xem lại đề xuất giá bán; dữ liệu preview/confirm tương ứng FE gốc |
| Thanh toán NCC | Tiền mặt từ ca, tiền mặt ngoài ca và chuyển khoản đã thực hiện; chứng từ ảnh; mức trả tối thiểu; trả từng phần theo quy tắc mới; lịch sử và đảo khoản ghi sai |
| Công nợ và trả NCC | Bảng đối chiếu từng phiếu, tín dụng, bù trừ giữa phiếu, liên kết phiếu trả cũ, lý do và lịch sử; chọn phiếu nhận gốc khi trả NCC |
| Kiểm kê | Ảnh bằng chứng cho mỗi lần đếm; kiểm tra thứ tự ngày lô; chọn kết quả của người đếm khi có xung đột; mang theo ngày lô của kết quả được chọn; phân công lại hai người |
| Hủy hàng | Luồng đếm và xác nhận người đếm thứ hai, nguyên nhân và hồ sơ hủy mới, dữ liệu PDF, khả năng xem phiếu theo phân công; xử lý số lượng nullable trong bảng duyệt |
| Thông báo | Đọc tất cả qua nhiều trang, gửi trạng thái đọc theo nhóm tối đa 100 ID |
| AI và quản trị dự báo | Hợp đồng dữ liệu mới, giải thích dự báo, yếu tố dự báo và trạng thái sức khỏe mô hình tương ứng FE gốc |
| Xác thực | Làm mới hồ sơ sau nhận lời mời, xử lý lời mời khi redirect mất token, quyền xóa tài khoản và trạng thái xóa hoàn tất/đang xử lý |
| Các nhóm còn lại | POS/bán hàng, khách hàng, PayOS/ngân hàng, in chứng từ/barcode, ca tiền mặt, kho/kệ/lô, khuyến mãi, báo cáo, AI hỏi đáp/mô phỏng, nhân sự/lương, doanh nghiệp/phân quyền và quản trị hệ thống tiếp tục dùng các màn hình và dịch vụ gốc |

## Thực thi và giới hạn

Theo `AGENTS.md`, phiên này không chạy test, type-check, build, trình duyệt, UI automation, máy chủ phát triển, migration hay ứng dụng. Các thay đổi test có sẵn từ FE gốc được tích hợp cùng code; chưa thực thi chúng. Checkout FE gốc và backend không bị sửa.

`scripts/verify-ui-feature-parity.cjs` đã đổi baseline mặc định sang `faeb4e5` để các lần chạy được cho phép sau này so với bản gốc mới. Không chạy script đó trong phiên này. `FEATURE_PARITY_RESULTS.json`, `BROWSER_RESULTS.json`, `BROWSER_OFFLINE_RESULTS.json`, ảnh chụp và `evidence/feature-parity-*.txt` vẫn là bằng chứng lịch sử của mốc cũ, không phải bằng chứng cho bản cập nhật này.

Chưa xác nhận luồng thật với database/migration hiện tại, OAuth, PayOS, upload ảnh, camera, máy quét và máy in. Khi triển khai, backend phải có các migration và cấu hình tương ứng với chức năng GA07; so sánh frontend không xác nhận trạng thái môi trường triển khai.

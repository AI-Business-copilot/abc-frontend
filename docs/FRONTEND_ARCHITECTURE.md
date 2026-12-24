# Cấu trúc frontend Odoo

Frontend trong thư mục này dùng React, TypeScript và Vite. Phần giao diện workspace được tổ chức theo mô-đun nghiệp vụ.

## Cấu trúc

```text
src/
  app/
    router.tsx                 # Ghép các nhóm route và boundary PayOS
    providers.tsx              # Auth, confirm dialog và RouterProvider
    routes/
      public.routes.tsx        # Landing, đăng nhập, callback, khôi phục mật khẩu
      products.routes.tsx      # Danh mục, thuộc tính, tạo sản phẩm
      inventory.routes.tsx     # Kho, lô, kệ, kiểm kê, hủy hàng
      purchases.routes.tsx     # Mua hàng, trả nhà cung cấp
      sales.routes.tsx         # Bán hàng, trả hàng, khuyến mãi
      insights.routes.tsx      # Báo cáo, Copilot, mô phỏng
      hr.routes.tsx            # Nhân sự, chấm công, lương
      workspace.routes.tsx     # Dashboard, doanh nghiệp, tài khoản, quản trị
    routing/
      guards.tsx               # Đăng nhập, onboarding, trạng thái doanh nghiệp
      screens.tsx              # Trang đầu, không hoạt động, không tìm thấy
      legacy-redirects.tsx     # Chuyển hướng URL cũ và giữ query/hash
    navigation/
      types.ts                 # Kiểu dữ liệu menu
      modules.ts               # Khai báo mô-đun, liên kết và quyền hiển thị
      model.ts                 # Lọc quyền, xác định mô-đun theo URL
  hooks/
    use-workspace-navigation.ts # Kết hợp menu với tài khoản hiện tại
  components/
    layout/
      workspace-header.tsx     # Thanh điều hướng, tài khoản và trạng thái mở menu
      workspace-launcher.tsx   # Tìm kiếm và hiển thị danh sách ứng dụng
    common/                    # Thành phần dùng chung có hành vi ứng dụng
    ui/                        # Các thành phần UI cơ bản
  pages/
    products/
      products-page.tsx        # Điều phối dữ liệu, bộ lọc và thao tác danh mục
      components/
        catalog-stat-card.tsx  # Thẻ thống kê
        product-card.tsx       # Sản phẩm ở chế độ lưới
        sku-modal.tsx          # Biến thể, ảnh và thao tác in tem
        variant-lots-modal.tsx # Tồn kho theo lô
        quick-category-modal.tsx # Gán/gỡ danh mục
      model/
        catalog-format.ts     # Định dạng tiền, số lượng, vị trí và tồn theo đơn vị
    <nghiep-vu>/               # Màn hình và thành phần theo nghiệp vụ
  api/                         # API và kiểu dữ liệu theo nghiệp vụ
  services/                    # Dịch vụ auth, doanh nghiệp, nhân sự, quản trị
  lib/                         # HTTP client và tiện ích dùng chung
  types/                       # Kiểu dữ liệu chia sẻ giữa nhiều nghiệp vụ
  styles/                      # Style dùng chung
```

## Thêm một màn hình

1. Tạo màn hình trong `src/pages/<nghiep-vu>/`. Đặt component riêng của nghiệp vụ trong `components/`, hook trong `hooks/`, hàm thuần trong `model/` khi cần tách.
2. Thêm route vào file tương ứng trong `src/app/routes/`. Với nghiệp vụ hoàn toàn mới, tạo nhóm route mới rồi ghép vào `router.tsx`.
3. Đặt màn hình cần doanh nghiệp trong `RequireBusiness`; thêm `RequirePermission` khi cần quyền cụ thể. Các nhóm route được ghép dưới `RequireProfile`, trừ nhóm public.
4. Thêm liên kết và quyền hiển thị trong `src/app/navigation/modules.ts`. Menu chỉ điều khiển hiển thị; backend vẫn phải kiểm tra quyền trên mỗi API.
5. Đặt lời gọi API trong `src/api/` hoặc dịch vụ nghiệp vụ phù hợp, tránh đưa HTTP vào thành phần UI cơ bản.

## Nguyên tắc bảo trì

- `router.tsx` chỉ ghép route; không đặt logic phiên đăng nhập hoặc khai báo từng trang ở đây.
- Giữ các import động hiện có. Camera, PDF và các màn hình nặng tiếp tục được tải qua lazy loading ở nơi đã cấu hình; tránh gom chúng vào một file barrel được import sớm.
- Guard, route và menu có trách nhiệm riêng. Khi đổi quyền hoặc URL, cập nhật đúng các lớp liên quan.
- Component chỉ dùng trong một nghiệp vụ ở cùng nghiệp vụ đó. Chuyển vào `src/components/` khi có nhu cầu tái sử dụng thực tế.
- Hàm định dạng của danh mục giữ trong `products/model/`; không ép các màn hình khác dùng chung nếu cách làm tròn hoặc hiển thị khác nhau.
- `components/layout/workspace-navigation.ts` giữ vai trò tái xuất để các import cũ tiếp tục dùng được. Code mới nên import trực tiếp từ `app/navigation/` hoặc hook tương ứng.
- Các đường dẫn trang cũ, public exports, guard và boundary PayOS được giữ khi tách file. Không thay cơ chế gọi API hoặc nghiệp vụ thanh toán trong đợt tổ chức này.

## Phạm vi hiện tại

Đã tách phần định tuyến, cấu hình điều hướng, launcher và các component lớn trong trang sản phẩm. Các nghiệp vụ khác vẫn giữ vị trí hiện có và có thể áp dụng cùng quy ước khi mở rộng. Hai HTTP entry point `lib/api-client.ts` và `services/api.service.ts` hiện có hành vi xử lý phiên/lỗi khác nhau; cần xử lý trong một thay đổi riêng nếu muốn hợp nhất.

Không chạy test, build, kiểm tra UI hoặc khởi động ứng dụng trong lần chỉnh sửa này, theo hướng dẫn của workspace.

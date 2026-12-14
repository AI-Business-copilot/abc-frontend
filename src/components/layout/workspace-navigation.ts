import { BarChart3, Boxes, BriefcaseBusiness, LayoutDashboard, PackageSearch, ShieldCheck, ShoppingCart, Sparkles, Truck, UsersRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";

export interface WorkspaceLink {
  to: string;
  label: string;
  all?: string[];
  any?: string[][];
  ownerOnly?: boolean;
  end?: boolean;
  labelWithout?: { permission: string; label: string };
}
export interface WorkspaceModule {
  id: string;
  label: string;
  icon: LucideIcon;
  tone: "primary" | "teal" | "blue" | "amber";
  platform?: boolean;
  items: WorkspaceLink[];
}

export const workspaceModules: WorkspaceModule[] = [
  { id: "overview", label: "Tổng quan", icon: LayoutDashboard, tone: "primary", items: [
    { to: "/app", label: "Bảng điều khiển", end: true },
  ] },
  { id: "sales", label: "Bán hàng", icon: ShoppingCart, tone: "teal", items: [
    { to: "/sales", label: "Đơn bán hàng", all: ["orders.read"], end: true },
    { to: "/sales/new", label: "POS Bán hàng", all: ["orders.read", "orders.create"] },
    { to: "/sales/customers", label: "Khách hàng", all: ["orders.read"] },
    { to: "/sales/returns", label: "Đổi trả hàng", all: ["orders.read"] },
    { to: "/app/cash-shifts", label: "Ca trực & Tiền mặt", all: ["cash.shift.read"] },
    { to: "/promotions", label: "Chương trình khuyến mãi", all: ["promotions.manage"] },
  ] },
  { id: "products", label: "Sản phẩm", icon: Boxes, tone: "amber", items: [
    { to: "/products", label: "Sản phẩm & Biến thể", all: ["products.read"], end: true },
    { to: "/products/categories", label: "Danh mục", all: ["products.read"] },
    { to: "/products/attributes", label: "Thuộc tính", all: ["products.read"] },
  ] },
  { id: "inventory", label: "Kho hàng", icon: PackageSearch, tone: "blue", items: [
    { to: "/inventory", label: "Quản lý kho & FEFO", all: ["inventory.read"], end: true },
    { to: "/inventory/audit", label: "Kiểm kê tồn kho", all: ["inventory.read"] },
    { to: "/inventory/lots", label: "Lô hàng & hạn sử dụng", all: ["inventory.lot.read"] },
    { to: "/inventory/stock-log", label: "Biến động kho", all: ["inventory.read"] },
    { to: "/inventory/shelves", label: "Kệ, tầng & ô", all: ["inventory.lot.read"] },
    { to: "/inventory/scrap", label: "Phiếu hủy hàng", all: ["inventory.lot.read"] },
  ] },
  { id: "purchases", label: "Mua hàng", icon: Truck, tone: "teal", items: [
    { to: "/purchases", label: "Đơn đặt mua", all: ["inventory.read", "finance.read"], end: true },
    { to: "/purchases/receipts", label: "Nhận hàng & thanh toán", all: ["inventory.read", "finance.read"] },
    { to: "/purchases/suppliers", label: "Nhà cung cấp & công nợ", all: ["inventory.read", "finance.read"] },
    { to: "/purchases/returns", label: "Xuất trả hàng NCC", all: ["inventory.read"] },
    { to: "/app/orders", label: "Đơn hàng & Thanh toán", any: [["orders.read"], ["inventory.read", "finance.read"]] },
  ] },
  { id: "reports", label: "Báo cáo", icon: BarChart3, tone: "blue", items: [
    { to: "/business-data", label: "Báo cáo kinh doanh", any: [["business_data.manage"], ["analytics.read", "finance.read"]] },
    { to: "/app/sales-results", label: "Kết quả bán hàng", all: ["analytics.read", "finance.read"] },
  ] },
  { id: "copilot", label: "AI Copilot", icon: Sparkles, tone: "primary", items: [
    { to: "/app/today", label: "Cảnh báo & ưu tiên", any: [["analytics.read"], ["inventory.lot.read"]], labelWithout: { permission: "analytics.read", label: "Lô hết hạn cần xử lý" } },
    { to: "/app/replenishment", label: "Gợi ý nhập hàng", all: ["analytics.read"] },
    { to: "/app/scenarios", label: "Mô phỏng lợi nhuận", all: ["analytics.read", "finance.read"] },
    { to: "/app/assistant", label: "Hỏi đáp dữ liệu", any: [["analytics.read"], ["inventory.read"], ["products.read"]] },
  ] },
  { id: "hr", label: "Nhân sự", icon: UsersRound, tone: "amber", items: [
    { to: "/hr/employees", label: "Hồ sơ nhân viên", all: ["employees.read"] },
    { to: "/hr/my-profile", label: "Hồ sơ của tôi" },
    { to: "/hr/my-attendance", label: "Lịch ca của tôi" },
    { to: "/hr/attendance", label: "Ca làm & Lịch chấm công", all: ["employees.read"] },
    { to: "/hr/attendance-records", label: "Tổng hợp chấm công", all: ["attendance.manage"] },
    { to: "/hr/salary-templates", label: "Mẫu tính lương", all: ["payroll.read"] },
    { to: "/hr/salaries", label: "Lương nhân viên", all: ["payroll.read"] },
    { to: "/hr/policies", label: "Phụ cấp & Giảm trừ", all: ["payroll.read"] },
    { to: "/hr/payroll", label: "Bảng lương & Công nợ", all: ["payroll.read"] },
  ] },
  { id: "business", label: "Doanh nghiệp", icon: BriefcaseBusiness, tone: "teal", items: [
    { to: "/app/business", label: "Hồ sơ doanh nghiệp", all: ["business.read"], end: true },
    { to: "/app/business/payments", label: "Ngân hàng nhận tiền", ownerOnly: true },
    { to: "/app/team", label: "Nhân viên cửa hàng", all: ["invitations.manage"] },
    { to: "/app/business/roles", label: "Vai trò & Phân quyền", all: ["business.roles.manage"] },
    { to: "/app/activity", label: "Nhật ký kiểm toán", all: ["business.audit.read"] },
  ] },
  { id: "platform", label: "Quản trị hệ thống", icon: ShieldCheck, tone: "primary", platform: true, items: [
    { to: "/app/admin", label: "Dashboard", all: ["platform.users.manage", "platform.businesses.manage"], end: true },
    { to: "/app/admin/businesses", label: "Doanh nghiệp", all: ["platform.businesses.manage"] },
    { to: "/app/admin/users", label: "Tài khoản", all: ["platform.users.manage"] },
    { to: "/app/admin/activity", label: "Audit log", all: ["platform.audit.read"] },
  ] },
];

export function mayNavigate(item: WorkspaceLink, can: (permission: string) => boolean, isOwner: boolean) {
  return (!item.ownerOnly || isOwner) && (!item.all || item.all.every(can)) && (!item.any || item.any.some((group) => group.every(can)));
}

export function useWorkspaceNavigation() {
  const { profile } = useAuth();
  const { can, isOwner, isSystemAdmin } = usePermissions();
  const activeBusiness = profile?.business?.status === "ACTIVE" && profile.business.membershipStatus === "ACTIVE";
  return workspaceModules.flatMap((module) => {
    if (!module.platform && isSystemAdmin && !activeBusiness) return [];
    const items = module.items.filter((item) => mayNavigate(item, can, Boolean(isOwner))).map((item) => ({
      ...item, label: item.labelWithout && !can(item.labelWithout.permission) ? item.labelWithout.label : item.label,
    }));
    return items.length ? [{ ...module, items }] : [];
  });
}

export function currentModule(modules: WorkspaceModule[], pathname: string) {
  // Match the longest known route; root links also identify record/create screens.
  return modules.flatMap((module) => module.items.map((item) => ({ module, item })))
    .filter(({ item }) => item.to === pathname || (item.to !== "/app" && pathname.startsWith(`${item.to}/`)))
    .sort((a, b) => b.item.to.length - a.item.to.length)[0]?.module;
}

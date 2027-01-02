import {
  ArrowUpRight,
  Activity,
  BarChart3,
  Boxes,
  BriefcaseBusiness,
  CalendarDays,
  ClipboardList,
  CircleDollarSign,
  CircleHelp,
  Command,
  CreditCard,
  FileSpreadsheet,
  LayoutDashboard,
  KeyRound,
  LogOut,
  Clock3,
  Wallet,
  PackagePlus,
  PackageSearch,
  ReceiptText,
  RotateCcw,
  Settings2,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Truck,
  UsersRound,
  Menu,
  X,
} from "lucide-react";
import { useState, useEffect, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";

import { Brand } from "@/components/layout/brand";
import { NotificationBell } from "@/components/layout/notification-bell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";

interface NavigationItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  permission?: string;
  permissionGroups?: string[][];
  ownerOnly?: boolean;
  /** The name shown to someone who lacks this permission, when the page is a narrower view for them. */
  labelWithout?: { permission: string; label: string };
}

interface NavigationGroup {
  label: string;
  items: NavigationItem[];
}

const navigation: NavigationGroup[] = [
  {
    label: "Tổng quan",
    items: [{ to: "/app", label: "Bảng điều khiển", icon: LayoutDashboard, end: true }],
  },
  {
    label: "Bán hàng & Thu ngân",
    items: [
      { to: "/sales", label: "POS Bán hàng", icon: ShoppingCart },
      { to: "/app/cash-shifts", label: "Ca trực & Tiền mặt", icon: Wallet, permission: "cash.shift.read" },
      { to: "/app/orders", label: "Đơn hàng & Thanh toán", icon: CreditCard },
      { to: "/sales/returns", label: "Đổi trả hàng", icon: RotateCcw, permission: "orders.read" },
      { to: "/promotions", label: "Chương trình khuyến mãi", icon: Tag, permission: "promotions.manage" },
    ],
  },
  {
    label: "Kho hàng & Lô Date (FEFO)",
    items: [
      { to: "/products", label: "Sản phẩm & Biến thể", icon: Boxes, permission: "products.read" },
      { to: "/inventory", label: "Quản lý kho & FEFO", icon: PackageSearch },
      { to: "/purchases", label: "Mua hàng & Nhập kho NCC", icon: Truck, permissionGroups: [["inventory.read", "finance.read"], ["inventory.read", "inventory.receive"]] },
      { to: "/purchases/returns", label: "Xuất trả hàng NCC", icon: RotateCcw, permission: "inventory.read" },
      {
        to: "/business-data",
        label: "Báo cáo kinh doanh",
        icon: BarChart3,
        permissionGroups: [["business_data.manage"], ["analytics.read", "finance.read"]],
      },
    ],
  },
  {
    label: "Trợ lý kho & kinh doanh",
    items: [
      {
        to: "/app/today",
        label: "Cảnh báo & ưu tiên",
        icon: Activity,
        // Staff see only the expired lots, so the page carries a name that says so.
        permissionGroups: [["analytics.read"], ["inventory.lot.read"]],
        labelWithout: { permission: "analytics.read", label: "Lô hết hạn cần xử lý" },
      },
      { to: "/app/replenishment", label: "Gợi ý nhập hàng", icon: PackagePlus, permission: "analytics.read" },
      { to: "/app/sales-results", label: "Kết quả bán hàng", icon: BarChart3, permissionGroups: [["analytics.read", "finance.read"]] },
      { to: "/app/scenarios", label: "Mô phỏng lợi nhuận", icon: CircleDollarSign, permissionGroups: [["analytics.read", "finance.read"]] },
      { to: "/app/assistant", label: "Hỏi đáp dữ liệu", icon: CircleHelp, permissionGroups: [["analytics.read"], ["inventory.read"], ["products.read"]] },
    ],
  },
  {
    label: "Nhân sự & Chấm công",
    items: [
      { to: "/hr/employees", label: "Hồ sơ nhân viên", icon: UsersRound, permission: "employees.read" },
      { to: "/hr/my-profile", label: "Hồ sơ của tôi", icon: UsersRound },
      { to: "/hr/my-attendance", label: "Lịch ca của tôi", icon: CalendarDays },
      { to: "/hr/attendance", label: "Ca làm & Lịch chấm công", icon: CalendarDays, permission: "employees.read" },
      { to: "/hr/attendance-records", label: "Tổng hợp chấm công", icon: Clock3, permission: "attendance.manage" },
      { to: "/hr/salary-templates", label: "Mẫu tính lương", icon: FileSpreadsheet, permission: "payroll.read" },
      { to: "/hr/salaries", label: "Lương nhân viên", icon: ClipboardList, permission: "payroll.read" },
      { to: "/hr/policies", label: "Phụ cấp & Giảm trừ", icon: ReceiptText, permission: "payroll.read" },
      { to: "/hr/payroll", label: "Bảng lương & Công nợ", icon: CircleDollarSign, permission: "payroll.read" },
    ],
  },
  {
    label: "Doanh nghiệp & Đội ngũ",
    items: [
      { to: "/app/business", label: "Hồ sơ doanh nghiệp", icon: BriefcaseBusiness, permission: "business.read" },
      { to: "/app/business/payments", label: "Ngân hàng nhận tiền", icon: CreditCard, ownerOnly: true },
      { to: "/app/team", label: "Nhân viên cửa hàng", icon: UsersRound, permission: "invitations.manage" },
      { to: "/app/business/roles", label: "Vai trò & Phân quyền", icon: KeyRound, permission: "business.roles.manage" },
      { to: "/app/activity", label: "Nhật ký kiểm toán", icon: ShieldCheck, permission: "business.audit.read" },
    ],
  },
];

function initials(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function AppLayout({ children, contentClassName }: { children?: ReactNode; contentClassName?: string }) {
  const { profile, logout } = useAuth();
  const { can, isSystemAdmin, isOwner } = usePermissions();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);
  const platformItems: NavigationItem[] = [
    { to: "/app/admin", label: "Dashboard", icon: LayoutDashboard, end: true },
    { to: "/app/admin/businesses", label: "Doanh nghiệp", icon: BriefcaseBusiness, permission: "platform.businesses.manage" },
    { to: "/app/admin/users", label: "Tài khoản", icon: UsersRound, permission: "platform.users.manage" },
    { to: "/app/admin/activity", label: "Audit log", icon: Activity, permission: "platform.audit.read" },
  ];
  const visiblePlatformItems = platformItems.filter(
    (item) => item.permission === undefined || can(item.permission),
  );
  const canAccessNavigationItem = (item: NavigationItem) =>
    (!item.ownerOnly || isOwner) && (item.permissionGroups
      ? item.permissionGroups.some((group) => group.every((permission) => can(permission)))
      : item.permission === undefined || can(item.permission));
  const canViewAdminDashboard =
    can("platform.users.manage") && can("platform.businesses.manage");
  const hasActiveBusinessContext =
    profile?.business?.status === "ACTIVE" && profile.business.membershipStatus === "ACTIVE";
  const visibleAdminItems = visiblePlatformItems.filter(
    (item) => item.to !== "/app/admin" || canViewAdminDashboard,
  );
  const displayName = profile?.user.fullName || profile?.user.email || "Người dùng";
  const roleLabel = isSystemAdmin
    ? profile?.canManageSystemAdmins ? "Quản trị viên gốc" : "Quản trị viên hệ thống"
    : profile?.business?.roleName || (profile?.business?.role === "OWNER"
      ? "Chủ doanh nghiệp"
      : "Nhân viên cửa hàng");

  return (
    <div className="app-frame">
      {mobileMenuOpen && (
        <div
          className="app-sidebar-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside className={`app-sidebar${mobileMenuOpen ? " mobile-open" : ""}`}>
        <div className="sidebar-brand">
          <Brand />
          <button
            type="button"
            className="sidebar-mobile-close"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Đóng menu"
          >
            <X size={18} />
          </button>
          <span className="sidebar-collapse"><Command size={14} /></span>
        </div>
        <div className="branch-select">
          <span className="side-caption">{isSystemAdmin ? "Không gian quản trị" : "Cửa hàng đang chọn"}</span>
          <div className="branch-chip">
            <span className="branch-icon">{isSystemAdmin ? <ShieldCheck size={15} /> : <BriefcaseBusiness size={15} />}</span>
            <span className="branch-name">{isSystemAdmin ? "Quản trị nền tảng ABC Copilot" : profile?.business?.name || "Chưa có doanh nghiệp"}</span>
          </div>
        </div>
        <nav className="side-nav" aria-label="Điều hướng chính">
          {navigation.map((group) => {
            if (isSystemAdmin && !hasActiveBusinessContext) return null;
            const visibleItems = group.items.filter(canAccessNavigationItem);
            if (visibleItems.length === 0) return null;
            return (
              <div className="nav-group" key={group.label}>
                <span className="side-caption">{group.label}</span>
                {visibleItems.map(({ to, label: baseLabel, icon: Icon, end, labelWithout }) => {
                  const label = labelWithout && !can(labelWithout.permission) ? labelWithout.label : baseLabel;
                  return (
                    <NavLink aria-label={label} className={({ isActive }) => `side-link${isActive ? " active" : ""}`} end={end} key={to} title={label} to={to}>
                      <Icon size={16} />{label}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
          {visibleAdminItems.length > 0 && (
            <div className="nav-group">
              <span className="side-caption">Quản trị hệ thống</span>
              {visibleAdminItems.map(({ to, label, icon: Icon, end }) => (
                <NavLink aria-label={label} className={({ isActive }) => `side-link${isActive ? " active" : ""}`} end={end} key={to} title={label} to={to}>
                  <Icon size={16} />{label}
                </NavLink>
              ))}
            </div>
          )}
        </nav>
        <div className="sidebar-bottom">
          <Link className="support-link" to="/"><CircleHelp size={16} />Trang giới thiệu<ArrowUpRight size={14} /></Link>
          <button aria-label="Đăng xuất" className="profile-menu" onClick={() => void logout()} title="Đăng xuất" type="button">
            <span className="avatar">{initials(displayName)}</span>
            <span className="profile-label"><strong>{displayName}</strong><small>{roleLabel}</small></span>
            <span className="profile-logout"><LogOut size={15} />Đăng xuất</span>
          </button>
        </div>
      </aside>
      <div className="app-main">
        <header className="app-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="topbar-mobile-menu"
              aria-label="Mở thanh điều hướng"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu size={19} />
            </button>
            <div className="topbar-context"><span className="context-dot" />{isSystemAdmin ? "Quản trị nền tảng" : profile?.business?.name || "Không gian quản trị"}</div>
          </div>
          <div className="topbar-right">
            <NotificationBell />
            <span className="topbar-date">{new Intl.DateTimeFormat("vi-VN", { dateStyle: "full" }).format(new Date())}</span>
            <span className="topbar-divider" />
            <div className="topbar-account"><span className="avatar small">{initials(displayName)}</span><span><strong>{displayName}</strong><small>{roleLabel}</small></span></div>
            <Button asChild className="topbar-logout" size="sm" variant="ghost"><Link to="/app/security"><Settings2 size={15} /> Tài khoản</Link></Button>
          </div>
        </header>
        <main className={`app-content${contentClassName ? ` ${contentClassName}` : ""}`}>{children ?? <Outlet />}</main>
        <footer className="app-footer"><span>© 2026 ABC Copilot</span><span>Thông tin được hiển thị theo vai trò của bạn</span><span><ShieldCheck size={13} /> Kết nối an toàn</span></footer>
      </div>
    </div>
  );
}

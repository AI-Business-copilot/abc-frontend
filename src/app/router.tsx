import { Navigate, Outlet, createBrowserRouter, useLocation } from "react-router-dom";
import { lazy, Suspense, type ReactNode } from "react";

import { LoadingScreen } from "@/components/common/loading-screen";
import { RequirePermission } from "@/components/common/require-permission";
import { AppLayout } from "@/components/layout/app-layout";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import { AdminPage } from "@/pages/admin/admin-page";
import { BusinessPage } from "@/pages/business/business-page";
import { TeamPage } from "@/pages/business/team-page";
import { CallbackPage } from "@/pages/auth/callback-page";
import { ForgotPasswordPage } from "@/pages/auth/forgot-password-page";
import { LoginPage } from "@/pages/auth/login-page";
import { ResetPasswordPage } from "@/pages/auth/reset-password-page";
import { SecurityPage } from "@/pages/auth/security-page";
import { SignupPage } from "@/pages/auth/signup-page";
import { DashboardPage } from "@/pages/dashboard/dashboard-page";
import { CreateBusinessPage } from "@/pages/onboarding/create-business-page";
import { HomePage } from "@/pages/public/home-page";
import CategoriesPage from "@/pages/products/categories-page";
import { OperationsPage } from "@/pages/products/operations-page";
import { ProductCreatePage } from "@/pages/products/product-create-page";
import { ProductAttributesPage } from "@/pages/products/product-attributes-page";
import { ProductVariantsPage } from "@/pages/products/product-variants-page";
import { ProductInventoryPage } from "@/pages/products/product-inventory-page";
import { AttributesPage } from "@/pages/products/attributes-page";
import { AttributeValuePage } from "@/pages/products/attribute-value-page";
import { InventoryPage } from "@/pages/inventory/inventory-page";
import { InventoryCreatePage } from "@/pages/inventory/inventory-create-page";
import { StockLogPage } from "@/pages/inventory/stock-log-page";
import { OrdersOperationsPage } from "@/pages/purchases/orders-operations-page";
import { AuditListPage } from "@/pages/inventory/audit/audit-list-page";
import { AuditCreatePage } from "@/pages/inventory/audit/audit-create-page";
import { AuditItemDetailPage } from "@/pages/inventory/audit/audit-item-detail-page";
import { ShelvesPage } from "@/pages/inventory/shelves-page";
import { ScrapListPage } from "@/pages/inventory/scrap/scrap-list-page";
import { CashShiftsPage } from "@/pages/cash-shifts/cash-shifts-page";
import { PayosReturnBoundary } from "@/pages/sales/payos-return-boundary";
import { BankSettingsPage } from "@/pages/business/bank-settings-page";

// Camera scanners and the PDF renderer belong to their own screens, not POS startup.
const ProductsPage = lazy(() => import("@/pages/products/products-page"));
const AuditDetailPage = lazy(() => import("@/pages/inventory/audit/audit-detail-page").then((module) => ({ default: module.AuditDetailPage })));
const AuditCountPage = lazy(() => import("@/pages/inventory/audit/audit-count-page").then((module) => ({ default: module.AuditCountPage })));
const LotsPage = lazy(() => import("@/pages/inventory/scrap/lots-page").then((module) => ({ default: module.LotsPage })));
const ScrapDetailPage = lazy(() => import("@/pages/inventory/scrap/scrap-detail-page").then((module) => ({ default: module.ScrapDetailPage })));
const PurchasesPage = lazy(() => import("@/pages/purchases/purchases-page").then((module) => ({ default: module.PurchasesPage })));
const SalesPage = lazy(() => import("@/pages/sales/sales-page").then((module) => ({ default: module.SalesPage })));
const PromotionsPage = lazy(() => import("@/pages/promotions/promotions-page").then((module) => ({ default: module.PromotionsPage })));
const BusinessDataPage = lazy(() => import("@/pages/business-data/business-data-page").then((module) => ({ default: module.BusinessDataPage })));
const TodayPage = lazy(() => import("@/pages/ai-insights/today/today-page").then((module) => ({ default: module.TodayPage })));
const ReplenishmentPage = lazy(() => import("@/pages/ai-insights/replenishment/replenishment-page").then((module) => ({ default: module.ReplenishmentPage })));
const SalesResultsPage = lazy(() => import("@/pages/ai-insights/sales/sales-results-page").then((module) => ({ default: module.SalesResultsPage })));
const AssistantPage = lazy(() => import("@/pages/ai-insights/assistant/qa-page").then((module) => ({ default: module.AssistantPage })));
const AssistantWidget = lazy(() => import("@/pages/ai-insights/assistant-widget").then((module) => ({ default: module.AssistantWidget })));
const ForecastGuidePage = lazy(() => import("@/pages/ai-insights/guide/forecast-guide-page").then((module) => ({ default: module.ForecastGuidePage })));
const SimulationPage = lazy(() => import("@/pages/ai-insights/simulation/simulation-page").then((module) => ({ default: module.SimulationPage })));
const CustomerReturnsPage = lazy(() => import("@/pages/returns/customer-returns-page").then((module) => ({ default: module.CustomerReturnsPage })));
const VendorReturnsPage = lazy(() => import("@/pages/returns/vendor-returns-page").then((module) => ({ default: module.VendorReturnsPage })));
const AdminBusinessesPage = lazy(() => import("@/pages/admin/admin-management-page").then((module) => ({ default: module.AdminBusinessesPage })));
const AdminUsersPage = lazy(() => import("@/pages/admin/admin-management-page").then((module) => ({ default: module.AdminUsersPage })));
const AdminAuditPage = lazy(() => import("@/pages/admin/admin-management-page").then((module) => ({ default: module.AdminAuditPage })));
const BusinessActivityPage = lazy(() => import("@/pages/admin/admin-management-page").then((module) => ({ default: module.BusinessActivityPage })));
const BusinessRolesPage = lazy(() => import("@/pages/business/business-roles-page").then((module) => ({ default: module.BusinessRolesPage })));
const EmployeesPage = lazy(() => import("@/pages/hr/employees-page").then((module) => ({ default: module.EmployeesPage })));
const AttendancePage = lazy(() => import("@/pages/hr/attendance-page").then((module) => ({ default: module.AttendancePage })));
const MyAttendancePage = lazy(() => import("@/pages/hr/my-attendance-page").then((module) => ({ default: module.MyAttendancePage })));
const MyEmployeeProfilePage = lazy(() => import("@/pages/hr/my-employee-profile-page").then((module) => ({ default: module.MyEmployeeProfilePage })));
const AttendanceRecordsPage = lazy(() => import("@/pages/hr/attendance-records-page").then((module) => ({ default: module.AttendanceRecordsPage })));
const SalaryTemplatesPage = lazy(() => import("@/pages/hr/salary-templates-page").then((module) => ({ default: module.SalaryTemplatesPage })));
const SalariesPage = lazy(() => import("@/pages/hr/salaries-page").then((module) => ({ default: module.SalariesPage })));
const PoliciesPage = lazy(() => import("@/pages/hr/policies-page").then((module) => ({ default: module.PoliciesPage })));
const PayrollPage = lazy(() => import("@/pages/hr/payroll-page").then((module) => ({ default: module.PayrollPage })));

function LegacyPurchaseRedirect() {
  const location = useLocation();
  return <Navigate replace to={`${location.pathname.replace(/^\/app\/orders/, "/purchases")}${location.search}${location.hash}`} />;
}

// The old performance and movement pages were merged into "Phân tích bán hàng"; period and metric links keep working.
function LegacySalesRedirect({ tab }: { tab: "products" | "why" }) {
  const location = useLocation();
  const query = new URLSearchParams(location.search);
  query.set("tab", tab);
  return <Navigate replace to={`/app/sales-results?${query}${location.hash}`} />;
}

// The old alert and outlook pages were merged into "Cảnh báo & ưu tiên".
function LegacyTodayRedirect() {
  const location = useLocation();
  return <Navigate replace to={`/app/today${location.search}${location.hash}`} />;
}

// The profit simulation became "Mô phỏng lợi nhuận".
function LegacyScenarioRedirect() {
  const location = useLocation();
  return <Navigate replace to={`/app/scenarios${location.search}${location.hash}`} />;
}

function RequireProfile() {
  const { session, profile, loading, profileError, refreshProfile, logout } = useAuth();
  const { can, isOwner } = usePermissions();
  const location = useLocation();
  if (loading) return <LoadingScreen />;
  if (!session) return <Navigate replace state={{ from: location.pathname }} to="/login" />;
  if (profileError) {
    return (
      <main className="callback-error">
        <div className="callback-error-card">
          <span className="eyebrow">KHÔNG THỂ TẢI HỒ SƠ</span>
          <h1>Kết nối không thành công</h1>
          <Alert className="mb-5" variant="destructive">{profileError}</Alert>
          <p className="form-help">Vui lòng thử lại sau. Nếu sự cố tiếp tục, hãy liên hệ người quản lý cửa hàng.</p>
          <div className="flex flex-wrap gap-2"><Button onClick={() => void refreshProfile()}>Thử lại</Button><Button onClick={() => void logout()} variant="outline">Đăng xuất</Button></div>
        </div>
      </main>
    );
  }
  if (!profile) return <LoadingScreen label="Đang đồng bộ hồ sơ tài khoản…" />;
  const business = profile.business;
  const canUseAssistant = !profile.onboardingRequired && business?.status === "ACTIVE" && business.membershipStatus === "ACTIVE"
    && can("analytics.read") && can("finance.read");
  return <><Outlet />{canUseAssistant && <Suspense fallback={null}><AssistantWidget key={`${profile.user.id}:${business.id}`} isOwner={isOwner} /></Suspense>}</>;
}

function RequireOnboarding() {
  const { profile } = useAuth();
  if (!profile?.onboardingRequired) return <Navigate replace to="/app" />;
  return <CreateBusinessPage />;
}

function RequireBusiness({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  if (!profile) return <LoadingScreen />;
  if (profile.onboardingRequired || !profile.business) {
    return <Navigate replace to="/app" />;
  }
  if (profile.business.status !== "ACTIVE" || profile.business.membershipStatus !== "ACTIVE") {
    return <BusinessUnavailable />;
  }
  return <Suspense fallback={<LoadingScreen />}>{children}</Suspense>;
}

function BusinessUnavailable() {
  const { logout } = useAuth();
  return <main className="grid min-h-screen place-items-center bg-slate-50 p-6"><div className="max-w-lg rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-sm"><span className="eyebrow">TRUY CẬP DOANH NGHIỆP</span><h1 className="mt-2 text-2xl font-bold text-slate-900">Không gian doanh nghiệp hiện không hoạt động</h1><p className="mt-3 text-sm text-slate-600">Tài khoản hoặc doanh nghiệp của bạn đang tạm ngưng. Vui lòng liên hệ quản trị viên doanh nghiệp hoặc ABC Copilot để được hỗ trợ.</p><Button className="mt-5" onClick={() => void logout()} variant="outline">Đăng xuất</Button></div></main>;
}

function AppIndex() {
  const { profile } = useAuth();
  if (!profile) return <LoadingScreen />;
  if (profile.onboardingRequired) return <Navigate replace to="/onboarding" />;
  if (profile.platformRoles.some((role) => role.code === "SYSTEM_ADMIN") && !profile.business) {
    return <Navigate replace to="/app/admin" />;
  }
  if (profile.business && (profile.business.status !== "ACTIVE" || profile.business.membershipStatus !== "ACTIVE")) {
    return <BusinessUnavailable />;
  }
  return <DashboardPage />;
}

function NotFoundPage() {
  return <main className="not-found-page"><h1>Trang này không tồn tại.</h1><p>Liên kết có thể đã cũ hoặc không đúng.</p><Button onClick={() => window.location.assign("/")}>Về trang chủ</Button></main>;
}

export const router = createBrowserRouter([
  { element: <PayosReturnBoundary />, children: [
  { path: "/", element: <HomePage /> },
  { path: "/login", element: <LoginPage /> },
  { path: "/signup", element: <SignupPage /> },
  { path: "/forgot-password", element: <ForgotPasswordPage /> },
  { path: "/reset-password", element: <ResetPasswordPage /> },
  { path: "/auth/callback", element: <CallbackPage /> },
  {
    element: <RequireProfile />,
    children: [
      { path: "/onboarding", element: <RequireOnboarding /> },
      {
        path: "/products",
        element: (
          <RequireBusiness>
            <ProductsPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/products/new",
        element: (
          <RequireBusiness>
            <ProductCreatePage />
          </RequireBusiness>
        ),
      },
      {
        path: "/products/new/attributes",
        element: (
          <RequireBusiness>
            <ProductAttributesPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/products/attributes-selection",
        element: (
          <RequireBusiness>
            <ProductAttributesPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/products/new/variants",
        element: (
          <RequireBusiness>
            <ProductVariantsPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/products/new/inventory",
        element: (
          <RequireBusiness>
            <ProductInventoryPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/products/categories",
        element: (
          <RequireBusiness>
            <CategoriesPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/products/attributes",
        element: (
          <RequireBusiness>
            <AttributesPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/products/attributes/:attributeId",
        element: (
          <RequireBusiness>
            <AttributeValuePage />
          </RequireBusiness>
        ),
      },
      {
        path: "/inventory",
        element: (
          <RequireBusiness>
            <InventoryPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/inventory/new",
        element: (
          <RequireBusiness>
            <InventoryCreatePage />
          </RequireBusiness>
        ),
      },
      {
        path: "/inventory/stock-log",
        element: (
          <RequireBusiness>
            <StockLogPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/purchases/returns",
        element: <RequireBusiness><AppLayout><Suspense fallback={<LoadingScreen />}><VendorReturnsPage /></Suspense></AppLayout></RequireBusiness>,
      },
      {
        path: "/purchases/*",
        element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><PurchasesPage /></Suspense></RequireBusiness>,
      },
      { path: "/sales/returns", element: <RequireBusiness><AppLayout><Suspense fallback={<LoadingScreen />}><CustomerReturnsPage /></Suspense></AppLayout></RequireBusiness> },
      { path: "/sales/*", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><SalesPage /></Suspense></RequireBusiness> },
      { path: "/app/business/payments", element: <RequireBusiness><BankSettingsPage /></RequireBusiness> },
      { path: "/promotions", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><PromotionsPage /></Suspense></RequireBusiness> },
      { path: "/business-data", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><BusinessDataPage /></Suspense></RequireBusiness> },
      { path: "/app/today", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><TodayPage /></Suspense></RequireBusiness> },
      { path: "/app/insights", element: <LegacyTodayRedirect /> },
      { path: "/app/replenishment", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><ReplenishmentPage /></Suspense></RequireBusiness> },
      { path: "/app/sales-results", element: <RequireBusiness><RequirePermission permissions={["analytics.read", "finance.read"]}><Suspense fallback={<LoadingScreen />}><SalesResultsPage /></Suspense></RequirePermission></RequireBusiness> },
      { path: "/app/product-performance", element: <LegacySalesRedirect tab="products" /> },
      { path: "/app/business-movement", element: <LegacySalesRedirect tab="why" /> },
      { path: "/app/assistant", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><AssistantPage /></Suspense></RequireBusiness> },
      { path: "/app/forecast-guide", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><ForecastGuidePage /></Suspense></RequireBusiness> },
      { path: "/app/scenarios", element: <RequireBusiness><RequirePermission permissions={["analytics.read", "finance.read"]}><Suspense fallback={<LoadingScreen />}><SimulationPage /></Suspense></RequirePermission></RequireBusiness> },
      { path: "/app/profit-simulation", element: <LegacyScenarioRedirect /> },
      { path: "/app/inventory-outlook", element: <LegacyTodayRedirect /> },
      { path: "/returns/*", element: <Navigate replace to="/sales/returns" /> },
      { path: "/hr/employees", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><EmployeesPage /></Suspense></RequireBusiness> },
      { path: "/hr/attendance", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><AttendancePage /></Suspense></RequireBusiness> },
      { path: "/hr/my-profile", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><MyEmployeeProfilePage /></Suspense></RequireBusiness> },
      { path: "/hr/my-attendance", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><MyAttendancePage /></Suspense></RequireBusiness> },
      { path: "/hr/attendance-records", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><AttendanceRecordsPage /></Suspense></RequireBusiness> },
      { path: "/hr/payroll-settings", element: <Navigate replace to="/hr/salary-templates" /> },
      { path: "/hr/salary-templates", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><SalaryTemplatesPage /></Suspense></RequireBusiness> },
      { path: "/hr/salaries", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><SalariesPage /></Suspense></RequireBusiness> },
      { path: "/hr/policies", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><PoliciesPage /></Suspense></RequireBusiness> },
      { path: "/hr/payroll", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><PayrollPage /></Suspense></RequireBusiness> },
      {
        path: "/inventory/lots",
        element: (
          <RequireBusiness>
            <LotsPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/inventory/shelves",
        element: (
          <RequireBusiness>
            <ShelvesPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/inventory/scrap",
        element: (
          <RequireBusiness>
            <ScrapListPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/inventory/scrap/:orderId",
        element: (
          <RequireBusiness>
            <ScrapDetailPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/inventory/audit",
        element: (
          <RequireBusiness>
            <AuditListPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/inventory/audit/create",
        element: (
          <RequireBusiness>
            <AuditCreatePage />
          </RequireBusiness>
        ),
      },
      {
        path: "/inventory/audit/:auditId",
        element: (
          <RequireBusiness>
            <AuditDetailPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/inventory/audit/:auditId/items/:itemId",
        element: (
          <RequireBusiness>
            <AuditItemDetailPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/inventory/audit/:auditId/count",
        element: (
          <RequireBusiness>
            <AuditCountPage />
          </RequireBusiness>
        ),
      },
      {
        path: "/app",
        children: [
          { index: true, element: <AppIndex /> },
          { path: "products", element: <OperationsPage /> },
          { path: "orders", element: <RequireBusiness><OrdersOperationsPage /></RequireBusiness> },
          { path: "orders/*", element: <RequireBusiness><LegacyPurchaseRedirect /></RequireBusiness> },
          { path: "team", element: <RequireBusiness><TeamPage /></RequireBusiness> },
          { path: "business/roles", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><BusinessRolesPage /></Suspense></RequireBusiness> },
          { path: "business", element: <RequireBusiness><BusinessPage /></RequireBusiness> },
          { path: "security", element: <SecurityPage /> },
          { path: "cash-shifts", element: <CashShiftsPage /> },
          { path: "admin", element: <AdminPage /> },
          { path: "admin/businesses", element: <Suspense fallback={<LoadingScreen />}><AdminBusinessesPage /></Suspense> },
          { path: "admin/users", element: <Suspense fallback={<LoadingScreen />}><AdminUsersPage /></Suspense> },
          { path: "admin/activity", element: <Suspense fallback={<LoadingScreen />}><AdminAuditPage /></Suspense> },
          { path: "activity", element: <RequireBusiness><Suspense fallback={<LoadingScreen />}><BusinessActivityPage /></Suspense></RequireBusiness> },
        ],
      },
    ],
  },
  { path: "*", element: <NotFoundPage /> },
  ] },
]);

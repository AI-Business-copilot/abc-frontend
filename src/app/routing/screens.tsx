import { Navigate } from "react-router-dom";
import { LoadingScreen } from "@/components/common/loading-screen";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { DashboardPage } from "@/pages/dashboard/dashboard-page";

export function BusinessUnavailable() {
  const { logout } = useAuth();
  return <main className="grid min-h-screen place-items-center bg-slate-50 p-6"><div className="max-w-lg rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-sm"><span className="eyebrow">TRUY CẬP DOANH NGHIỆP</span><h1 className="mt-2 text-2xl font-bold text-slate-900">Không gian doanh nghiệp hiện không hoạt động</h1><p className="mt-3 text-sm text-slate-600">Tài khoản hoặc doanh nghiệp của bạn đang tạm ngưng. Vui lòng liên hệ quản trị viên doanh nghiệp hoặc ABC Copilot để được hỗ trợ.</p><Button className="mt-5" onClick={() => void logout()} variant="outline">Đăng xuất</Button></div></main>;
}

export function AppIndex() {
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

export function NotFoundPage() {
  return <main className="not-found-page"><h1>Trang này không tồn tại.</h1><p>Liên kết có thể đã cũ hoặc không đúng.</p><Button onClick={() => window.location.assign("/")}>Về trang chủ</Button></main>;
}

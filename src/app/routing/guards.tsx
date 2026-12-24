import { Navigate, Outlet, useLocation } from "react-router-dom";
import { lazy, Suspense, type ReactNode } from "react";
import { LoadingScreen } from "@/components/common/loading-screen";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import { CreateBusinessPage } from "@/pages/onboarding/create-business-page";
import { BusinessUnavailable } from "@/app/routing/screens";

const AssistantWidget = lazy(() => import("@/pages/ai-insights/assistant-widget").then((module) => ({ default: module.AssistantWidget })));

export function RequireProfile() {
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

export function RequireOnboarding() {
  const { profile } = useAuth();
  if (!profile?.onboardingRequired) return <Navigate replace to="/app" />;
  return <CreateBusinessPage />;
}

export function RequireBusiness({ children }: { children: ReactNode }) {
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

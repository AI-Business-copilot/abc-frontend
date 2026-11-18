import { useCallback, useEffect, useState } from "react";
import {
  Building2,
  LockKeyhole,
  PackageCheck,
  ShieldCheck,
  Store,
  UserCheck,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";

import { dashboardApi } from "@/api/dashboard";
import { AppLayout } from "@/components/layout/app-layout";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import type { OwnerDashboardData, StaffDashboardData } from "@/types/dashboard";

import { OwnerDashboardView } from "./owner-dashboard-view";
import { StaffDashboardView } from "./staff-dashboard-view";

export function DashboardPage() {
  const { profile, profileError, refreshProfile } = useAuth();
  const { isOwner, isSystemAdmin, can } = usePermissions();
  const [searchParams] = useSearchParams();

  const hasExecutiveAccess = isOwner || can("finance.read") || can("analytics.read");

  // Mode: "executive" for owner view, "operational" for staff view
  const [viewMode, setViewMode] = useState<"executive" | "operational">("operational");
  const [period, setPeriod] = useState<string>("30d");

  // Data states
  const [ownerData, setOwnerData] = useState<OwnerDashboardData | null>(null);
  const [staffData, setStaffData] = useState<StaffDashboardData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Initialize view mode once permissions are known
  useEffect(() => {
    if (hasExecutiveAccess) {
      setViewMode("executive");
    } else {
      setViewMode("operational");
    }
  }, [hasExecutiveAccess]);

  const loadDashboardData = useCallback(async () => {
    if (!profile?.business) return;
    setLoading(true);
    setError(null);
    try {
      if (viewMode === "executive" && hasExecutiveAccess) {
        const res = await dashboardApi.getOwnerMetrics(period);
        setOwnerData(res);
      } else {
        const res = await dashboardApi.getStaffMetrics();
        setStaffData(res);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Không thể tải dữ liệu bảng điều khiển.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [profile?.business, viewMode, hasExecutiveAccess, period]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  const roleLabel = isSystemAdmin
    ? "Quản trị viên hệ thống"
    : isOwner
      ? "Chủ doanh nghiệp"
      : "Nhân viên cửa hàng";

  const firstName = profile?.user.fullName?.split(" ").slice(-1)[0] || "bạn";

  return (
    <AppLayout>
      {/* Breadcrumb thoáng đãng */}
      <div className="dashboard-breadcrumb">
        <span>Không gian vận hành</span>
        <span className="text-slate-400">/</span>
        <strong>Bảng điều khiển</strong>
        <span className="breadcrumb-live">
          <i /> Cửa hàng đang hoạt động
        </span>
      </div>

      {profileError && (
        <Alert className="mb-5" variant="destructive">
          {profileError}{" "}
          <button
            className="inline-action ml-2 underline font-semibold"
            onClick={() => void refreshProfile()}
            type="button"
          >
            Thử tải lại
          </button>
        </Alert>
      )}

      {searchParams.get("invitation") === "accepted" && (
        <Alert className="mb-5" variant="success">
          Bạn đã tham gia doanh nghiệp với tư cách nhân viên.
        </Alert>
      )}

      {/* Banner chào mừng & Bộ chuyển đổi góc nhìn cho Chủ/Quản lý */}
      <section className="dashboard-welcome">
        <div>
          <h1>Xin chào, {firstName}.</h1>
          <p>
            {profile?.business ? (
              <>
                Cửa hàng:{" "}
                <strong className="text-slate-800 font-semibold">{profile.business.name}</strong> ·
                Vai trò: <strong className="text-slate-800 font-semibold">{roleLabel}</strong>.
              </>
            ) : (
              "Không gian quản trị tài khoản và hoạt động toàn nền tảng ABC Copilot."
            )}
          </p>
        </div>

        {/* Chuyển đổi góc nhìn: Chỉ hiển thị cho người có quyền quản trị/tài chính */}
        {hasExecutiveAccess && (
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setViewMode("executive")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                viewMode === "executive"
                  ? "bg-white text-[#0f4c3a] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Store size={14} /> Góc nhìn Điều hành (Chủ)
            </button>
            <button
              type="button"
              onClick={() => setViewMode("operational")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                viewMode === "operational"
                  ? "bg-white text-[#0f4c3a] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <UserCheck size={14} /> Góc nhìn Tác nghiệp (Nhân viên)
            </button>
          </div>
        )}
      </section>

      {/* Nội dung bảng điều khiển theo vai trò */}
      {viewMode === "executive" && hasExecutiveAccess ? (
        <OwnerDashboardView
          data={ownerData}
          loading={loading}
          error={error}
          period={period}
          onPeriodChange={setPeriod}
          onRefresh={() => void loadDashboardData()}
        />
      ) : (
        <StaffDashboardView
          data={staffData}
          loading={loading}
          error={error}
          onRefresh={() => void loadDashboardData()}
        />
      )}

      {/* Thẻ định danh & Quyền hạn ở chân trang */}
      <div className="mt-8">
        <Card className="border-slate-200/80 shadow-xs">
          <CardHeader className="py-3 px-4 border-b border-slate-100 flex flex-row items-center justify-between">
            <CardTitle className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Danh tính &amp; Phạm vi bảo mật
            </CardTitle>
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-medium">
              <LockKeyhole size={12} /> RBAC Multi-tenant
            </span>
          </CardHeader>
          <CardContent className="py-3 px-4">
            <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-full bg-slate-100 text-slate-700 font-bold flex items-center justify-center text-xs">
                  {profile?.user.fullName?.slice(0, 1).toUpperCase() || "A"}
                </span>
                <div>
                  <strong className="text-slate-900 block">{profile?.user.fullName || "Người dùng"}</strong>
                  <span className="text-slate-500 text-[11px]">{profile?.user.email}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck size={14} className="text-[#0f4c3a]" /> {roleLabel}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Building2 size={14} className="text-slate-400" />{" "}
                  {profile?.business?.name || "Chưa gán cửa hàng"}
                </span>
                <span className="inline-flex items-center gap-1">
                  <PackageCheck size={14} className="text-slate-400" />{" "}
                  {profile?.permissions.length ?? 0} quyền được cấp
                </span>
              </div>

              <Button asChild size="sm" variant="ghost" className="text-xs text-[#0f4c3a]">
                <Link to="/app/security">Bảo mật tài khoản</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}

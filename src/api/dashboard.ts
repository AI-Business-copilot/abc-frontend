import { apiRequest } from "@/services/api.service";
import type { OwnerDashboardData, StaffDashboardData } from "@/types/dashboard";

const base = "/dashboard";

export const dashboardApi = {
  getOwnerMetrics(period = "30d") {
    const params = new URLSearchParams({ period });
    return apiRequest<OwnerDashboardData>(`${base}/owner?${params.toString()}`);
  },

  getStaffMetrics() {
    return apiRequest<StaffDashboardData>(`${base}/staff`);
  },
};

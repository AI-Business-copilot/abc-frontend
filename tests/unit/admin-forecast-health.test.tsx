import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import type { ForecastHealth, ForecastHealthItem } from "@/services/admin.service";
import { AdminPage } from "@/pages/admin/admin-page";
import { healthSummary, recommendationText } from "@/pages/admin/forecast-health";

const mocks = vi.hoisted(() => ({ dashboard: vi.fn(), health: vi.fn() }));
vi.mock("@/services/admin.service", () => ({ getAdminDashboard: mocks.dashboard, getForecastHealth: mocks.health }));
vi.mock("@/components/layout/app-layout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => true, canManageSystemAdmins: false }) }));

const item = (overrides: Partial<ForecastHealthItem> = {}): ForecastHealthItem => ({
  businessId: "b1", businessName: "Cửa hàng A", level: "RETRAIN", pattern: "SCATTERED", recommendation: "RETRAIN", windows: 28, variants: 8,
  error: 0.34, rawError: 0.41, bias: -0.12, largeShare: 0.5, corrected: 3, measuredAt: "2026-12-05", ...overrides,
});

describe("forecast health text", () => {
  it("tells the error, how it leans, what the correction did and how many products are still far off", () => {
    expect(healthSummary(item())).toBe("Sai số 34% (nếu chưa điều chỉnh: 41%), thường thấp hơn thực bán, 50% sản phẩm còn lệch nhiều. Đã điều chỉnh 3 sản phẩm; đo trên 8 sản phẩm, 28 tuần.");
    expect(healthSummary(item({ rawError: 0.34, bias: 0.01, largeShare: null }))).toBe("Sai số 34%, không lệch hẳn về phía nào. Đã điều chỉnh 3 sản phẩm; đo trên 8 sản phẩm, 28 tuần.");
    expect(healthSummary(item({ rawError: 0.34, bias: 0.01, largeShare: null, chanceError: 0.31 }))).toBe(
      "Sai số 34%, không lệch hẳn về phía nào. Với lượng bán này, riêng dao động ngẫu nhiên đã cho sai số khoảng 31%. Đã điều chỉnh 3 sản phẩm; đo trên 8 sản phẩm, 28 tuần.",
    );
  });

  it("recommends retraining, a correction first, or only watching", () => {
    expect(recommendationText("RETRAIN")).toContain("nên lên kế hoạch huấn luyện lại");
    expect(recommendationText("RETRAIN_AFTER_CORRECTION")).toContain("cùng một chiều");
    expect(recommendationText("WATCH")).toContain("chưa cần huấn luyện lại");
    expect(recommendationText("NONE")).toBe("");
  });
});

describe("admin dashboard forecast quality", () => {
  const render_ = () => render(<MemoryRouter><AdminPage /></MemoryRouter>);
  const totals = { users: 1, activeUsers: 1, suspendedUsers: 0, businesses: 2, activeBusinesses: 2, suspendedBusinesses: 0, newBusinesses30d: 0 };

  it("lists the shops that need a look, the worst first, with what to do", async () => {
    mocks.dashboard.mockResolvedValue({ totals, recentActivity: [] });
    const health: ForecastHealth = { counts: { INSUFFICIENT: 0, OK: 1, WATCH: 1, RETRAIN: 1 }, items: [item(), item({ businessId: "b2", businessName: "Cửa hàng B", level: "WATCH", recommendation: "WATCH" })] };
    mocks.health.mockResolvedValue(health);
    render_();
    const card = within(await screen.findByRole("region", { name: "Chất lượng dự báo" }));
    expect(card.getByText("3 cửa hàng đã được đo: 1 ổn, 1 cần theo dõi, 1 nên huấn luyện lại.")).toBeInTheDocument();
    expect(card.getAllByRole("listitem").map((row) => row.querySelector("strong")?.textContent)).toEqual(["Cửa hàng A", "Cửa hàng B"]);
    expect(card.getByText("Nên huấn luyện lại")).toBeInTheDocument();
    expect(card.getAllByText("đo ngày 05/12/2026")).toHaveLength(2);
  });

  it("says nothing needs attention, and keeps the dashboard when the forecast state cannot be read", async () => {
    mocks.dashboard.mockResolvedValue({ totals, recentActivity: [] });
    mocks.health.mockResolvedValue({ counts: { INSUFFICIENT: 0, OK: 2, WATCH: 0, RETRAIN: 0 }, items: [] });
    const first = render_();
    expect(await screen.findByText("Chưa có cửa hàng nào cần chú ý.")).toBeInTheDocument();
    first.unmount();
    mocks.health.mockRejectedValue(new Error("down"));
    render_();
    expect(await screen.findByText("Dashboard quản trị")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Chất lượng dự báo" })).not.toBeInTheDocument();
  });
});

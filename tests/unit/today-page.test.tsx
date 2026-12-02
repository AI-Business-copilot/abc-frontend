import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";

import type { Insight, InsightSummary } from "@/api/ai-insights";
import { TodayPage } from "@/pages/ai-insights/today/today-page";

const mocks = vi.hoisted(() => ({
  api: { summary: vi.fn(), list: vi.fn(), run: vi.fn(), update: vi.fn(), settings: vi.fn(), saveSettings: vi.fn(), inventoryOutlook: vi.fn(), forecast: vi.fn() },
  permissions: new Set<string>(),
}));
vi.mock("@/api/ai-insights", () => ({ aiInsightsApi: mocks.api }));
vi.mock("@/components/layout/app-layout", () => ({ AppLayout: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/ui/modal", () => ({ Modal: ({ children, open }: { children: ReactNode; open: boolean }) => open ? <div role="dialog">{children}</div> : null }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: (code: string) => mocks.permissions.has(code) }) }));

const emptyGroup = { count: 0, valueAtRisk: 0, bySeverity: {} };
const run = { id: "run", status: "SUCCEEDED", triggerType: "SCHEDULED", dataAsOf: "2026-11-29", startedAt: "2026-11-30T19:00:00Z", finishedAt: "2026-11-30T19:05:00Z", error: null } as const;
const summary: InsightSummary = {
  byType: { STOCKOUT_RISK: 1, EXPIRATION_RISK: 1 }, bySeverity: { HIGH: 2 }, totalActive: 2, valueAtRisk: 1300, stale: false, capital: null, warnings: [], latestRun: run,
  byGroup: {
    out_of_stock: { count: 1, valueAtRisk: 1000, bySeverity: { HIGH: 1 } },
    expiry: { count: 1, valueAtRisk: 300, bySeverity: { HIGH: 1 } },
    excess: emptyGroup, declining: emptyGroup,
  },
};
const stockout: Insight = {
  id: "alert", type: "STOCKOUT_RISK", severity: "HIGH", status: "OPEN", current: true, reasonCode: "STOCKOUT_BEFORE_RESTOCK", suggestedAction: "REORDER",
  metrics: { stockAvailable: 10, dailyRate: 3, stockoutInDays: 3, restockInDays: 5, restockSource: "LEAD_TIME", gapDays: 2, model: "INTERNAL_MODEL", formula: "technical formula" },
  valueAtRisk: 1000, priorityScore: 90, snoozeUntil: null, firstDetectedAt: "2026-11-29T00:00:00Z", lastDetectedAt: "2026-11-30T00:00:00Z",
  variantId: "variant", sku: "DEMO-A", productName: "Áo thử", category: "Áo", lotItemId: null, lotNumber: null, expirationDate: null,
};
const expiring: Insight = {
  ...stockout, id: "lot", type: "EXPIRATION_RISK", reasonCode: "DEMAND_BELOW_STOCK_BEFORE_EXPIRY", suggestedAction: "CLEARANCE", valueAtRisk: 300,
  lotNumber: "L1", variantId: "variant-2", sku: "DEMO-B", productName: "Sữa thử", metrics: { lotQuantity: 60, daysToExpiry: 10, avgDaily30: 2, projectedSellableQty: 20, atRiskQty: 40 },
};

const renderPage = () => render(<MemoryRouter><TodayPage /></MemoryRouter>);

beforeEach(() => {
  mocks.permissions = new Set(["analytics.read", "ai_insights.manage"]);
  mocks.api.summary.mockResolvedValue(summary);
  mocks.api.list.mockResolvedValue({ page: 1, pageSize: 10, total: 2, items: [stockout, expiring] });
  mocks.api.run.mockResolvedValue({ findings: 2, created: 1, resolved: 0, updated: 1 });
  mocks.api.update.mockImplementation(async (_id: string, body: { status: Insight["status"] }) => ({ ...stockout, status: body.status }));
  mocks.api.inventoryOutlook.mockResolvedValue({ state: "NOT_RUN", latestRun: null, page: 1, pageSize: 1, total: null, summary: null, items: null });
  mocks.api.forecast.mockRejectedValue(new Error("Forecast not found."));
});

it("summarizes the day by group and never adds revenue at risk to cost at risk", async () => {
  mocks.api.summary.mockResolvedValue({
    ...summary,
    warnings: [
      { code: "FORECAST_SYNTHETIC_MODEL", message: "Mô hình giả lập" },
      { code: "FORECAST_UNAVAILABLE", message: "Dự báo chưa được cập nhật." },
      { code: "FORECAST_OVERDUE_PO", message: "Có đơn đã quá hạn." },
    ],
  });
  renderPage();
  expect(await screen.findByRole("heading", { name: /Hôm nay có 2 việc cần chú ý: 1 sắp hết hàng, 1 sắp hết hạn/ })).toBeInTheDocument();
  const groups = within(screen.getByRole("group", { name: "Nhóm việc cần chú ý" }));
  expect(groups.getByRole("button", { name: /Sắp hết hàng/ })).toHaveTextContent("Doanh thu có thể bỏ lỡ");
  expect(groups.getByRole("button", { name: /Sắp hết hạn/ })).toHaveTextContent("Giá vốn hàng có nguy cơ");
  expect(screen.queryByText(/1\.300/)).not.toBeInTheDocument();
  expect(screen.getByText("Dự báo chưa được cập nhật.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Có 1 lưu ý về dữ liệu/ })).toBeInTheDocument();
  expect(screen.queryByText(/giả lập/)).not.toBeInTheDocument();
});

it("shows the evidence for a stockout on the card itself", async () => {
  renderPage();
  const card = within((await screen.findByRole("heading", { name: "Sắp hết hàng", level: 3 })).closest("article")!);
  expect(card.getByText("Áo thử")).toBeInTheDocument();
  expect(card.getByText(/Còn 10 sản phẩm có thể bán, dự kiến bán khoảng 3\/ngày\./)).toBeInTheDocument();
  expect(card.getByText("Tồn có thể bán").nextSibling).toHaveTextContent("10");
  expect(card.getByText("Có thể thiếu hàng khoảng 2 ngày")).toBeInTheDocument();
  expect(card.getByText("Doanh thu có thể bỏ lỡ")).toBeInTheDocument();
  expect(card.getByRole("link", { name: "Xem gợi ý nhập" })).toHaveAttribute("href", "/app/replenishment?variant=variant");
  expect(screen.getByRole("heading", { name: "Ưu tiên hôm nay" })).toBeInTheDocument();
});

it("filters by group and clears the filter", async () => {
  renderPage();
  const button = await screen.findByRole("button", { name: /Sắp hết hạn/ });
  fireEvent.click(button);
  await waitFor(() => expect(mocks.api.list).toHaveBeenLastCalledWith(expect.objectContaining({ group: "expiry", page: 1 })));
  expect(screen.getByRole("button", { name: /Sắp hết hạn/, pressed: true })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Ưu tiên hôm nay" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Xóa bộ lọc" }));
  await waitFor(() => expect(mocks.api.list).toHaveBeenLastCalledWith(expect.objectContaining({ group: "", search: "" })));
});

it("lets people with manage permission snooze an alert, and hides the menu from everyone else", async () => {
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: "Nhắc lại sau 7 ngày", hidden: true }))[0]);
  await waitFor(() => expect(mocks.api.update).toHaveBeenCalledWith("alert", { status: "DISMISSED", snoozeDays: 7 }));
  await waitFor(() => expect(mocks.api.summary).toHaveBeenCalledTimes(2));
});

it("hides actions without manage permission", async () => {
  mocks.permissions = new Set(["analytics.read"]);
  renderPage();
  await screen.findByRole("heading", { name: "Sắp hết hàng", level: 3 });
  expect(screen.queryByText("Xử lý ▾")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Phân tích lại" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Cài đặt cảnh báo/ })).not.toBeInTheDocument();
});

it("runs the analysis and reports the result", async () => {
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Phân tích lại" }));
  expect(await screen.findByText(/Đã phân tích xong: 2 cảnh báo \(1 mới, 0 đã hết\)/)).toBeInTheDocument();
  expect(mocks.api.run).toHaveBeenCalledOnce();
});

it("marks older findings instead of presenting them as current", async () => {
  mocks.api.list.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, current: false }] });
  renderPage();
  expect(await screen.findByText("Thông tin cũ")).toBeInTheDocument();
});

it("does not imply an alert-free store after a failed analysis", async () => {
  mocks.api.summary.mockResolvedValue({ ...summary, stale: true, latestRun: { ...run, status: "FAILED", error: "internal error" }, totalActive: 0, byType: {}, bySeverity: {}, byGroup: { out_of_stock: emptyGroup, expiry: emptyGroup, excess: emptyGroup, declining: emptyGroup } });
  mocks.api.list.mockResolvedValue({ page: 1, pageSize: 10, total: 0, items: [] });
  renderPage();
  expect(await screen.findByText(/không thành công/)).toBeInTheDocument();
  expect(screen.queryByText("internal error")).not.toBeInTheDocument();
  expect(await screen.findByText(/Không có cảnh báo không có nghĩa/)).toBeInTheDocument();
});

it("shows unknown counts and a first-run prompt before any analysis", async () => {
  mocks.api.summary.mockResolvedValue({ ...summary, latestRun: null, totalActive: 0, byType: {}, bySeverity: {}, byGroup: { out_of_stock: emptyGroup, expiry: emptyGroup, excess: emptyGroup, declining: emptyGroup } });
  mocks.api.list.mockResolvedValue({ page: 1, pageSize: 10, total: 0, items: [] });
  renderPage();
  expect(await screen.findByText("Chưa có kết quả phân tích để tóm tắt.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Phân tích lần đầu" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Sắp hết hàng/ })).toHaveTextContent("—");
  expect(screen.getByText("Chưa có dữ liệu phân tích")).toBeInTheDocument();
});

it("opens the evidence with the sales chart, related problems and no internal fields", async () => {
  mocks.api.forecast.mockResolvedValue({
    asOf: "2026-11-29", stale: false, status: "OK",
    forecast: { model: "SES", dailyRate: 2, totals: { d7: 14, d14: 28, d28: 56 }, wape: null, confidence: "MEDIUM", seriesDays: 56 },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: index % 3 })),
  });
  mocks.api.inventoryOutlook.mockResolvedValue({
    state: "READY", latestRun: run, ruleFresh: true, forecastReady: true, warnings: [], hasSyntheticSku: false,
    summary: { totalSku: 1, byPriority: { CRITICAL: 0, HIGH: 1, MEDIUM: 0, LOW: 0 }, withoutCurrentPriority: 0 }, page: 1, pageSize: 1, total: 1,
    items: [{
      variantId: "variant", sku: "DEMO-A", productName: "Áo thử", category: "Áo", priority: "HIGH",
      signals: [
        { id: "alert", type: "STOCKOUT_RISK", severity: "HIGH", status: "OPEN", reasonCode: "R", suggestedAction: "REORDER", metrics: {}, lotNumber: null, expirationDate: null, lastDetectedAt: "2026-11-30T00:00:00Z", current: true, dataAsOf: "2026-11-29", finishedAt: null },
        { id: "slow", type: "SLOW_MOVING", severity: "LOW", status: "OPEN", reasonCode: "R", suggestedAction: "PROMOTE", metrics: { daysWithoutSale: 12, sold30: 1, stockAvailable: 10 }, lotNumber: null, expirationDate: null, lastDetectedAt: "2026-11-30T00:00:00Z", current: true, dataAsOf: "2026-11-29", finishedAt: null },
      ],
      replenishment: { id: "p", status: "PENDING", urgency: "HIGH", confidence: "HIGH", suggestedQty: 24, orderByDate: "2026-12-02", stockoutDate: null, supplierName: "Nhà cung cấp A", poCode: null, poStatus: null, details: {}, updatedAt: "2026-11-30T00:00:00Z", current: true, dataAsOf: "2026-11-29", finishedAt: null },
    }],
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: "Xem căn cứ" }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(mocks.api.inventoryOutlook).toHaveBeenCalledWith(expect.objectContaining({ variantId: "variant" }));
  expect(mocks.api.forecast).toHaveBeenCalledWith("variant");
  expect(await dialog.findByRole("img", { name: /28 ngày gần nhất bán 27 sản phẩm, dự báo 7 ngày tới khoảng 14 sản phẩm/ }, { timeout: 5000 })).toBeInTheDocument();
  expect(await dialog.findByText("Bán chậm")).toBeInTheDocument();
  expect(dialog.getByText(/đề xuất cân nhắc nhập 24 sản phẩm/)).toBeInTheDocument();
  fireEvent.click(dialog.getByText("Xem số liệu làm căn cứ"));
  expect(dialog.queryByText("INTERNAL_MODEL")).not.toBeInTheDocument();
  expect(dialog.queryByText("technical formula")).not.toBeInTheDocument();
});

it("still shows the alert when no forecast exists for the product", async () => {
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: "Xem căn cứ" }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText(/Chưa có dữ liệu dự báo cho mặt hàng này/)).toBeInTheDocument();
  expect(dialog.getByText(/Còn 10 sản phẩm có thể bán/)).toBeInTheDocument();
});

it("does not load anything without analytics permission", () => {
  mocks.permissions = new Set();
  renderPage();
  expect(screen.getByRole("alert")).toHaveTextContent("cần quyền");
  expect(mocks.api.summary).not.toHaveBeenCalled();
  expect(mocks.api.list).not.toHaveBeenCalled();
});

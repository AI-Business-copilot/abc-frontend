import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";

import type { Insight, InsightSummary } from "@/api/ai-insights";
import type { LotAttentionItem, LotAttentionResponse } from "@/types/scrap";
import { shopToday } from "@/pages/ai-insights/hide-utils";
import { TodayPage } from "@/pages/ai-insights/today/today-page";

const mocks = vi.hoisted(() => ({
  api: { summary: vi.fn(), list: vi.fn(), listAll: vi.fn(), run: vi.fn(), hide: vi.fn(), unhide: vi.fn(), settings: vi.fn(), saveSettings: vi.fn(), inventoryOutlook: vi.fn(), forecast: vi.fn() },
  scrap: { getLotAttention: vi.fn() },
  permissions: new Set<string>(),
}));
vi.mock("@/api/ai-insights", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/api/ai-insights")>()), aiInsightsApi: mocks.api }));
vi.mock("@/api/scrap", () => ({ scrapApi: mocks.scrap }));
vi.mock("@/components/layout/app-layout", () => ({ AppLayout: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/ui/modal", () => ({ Modal: ({ children, open }: { children: ReactNode; open: boolean }) => open ? <div role="dialog">{children}</div> : null }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: (code: string) => mocks.permissions.has(code) }) }));

const emptyGroup = { count: 0, valueAtRisk: 0, bySeverity: {} };
const run = { id: "run", status: "SUCCEEDED", triggerType: "SCHEDULED", dataAsOf: "2026-11-29", startedAt: "2026-11-30T19:00:00Z", finishedAt: "2026-11-30T19:05:00Z", error: null } as const;
const summary: InsightSummary = {
  byType: { STOCKOUT_RISK: 1, EXPIRATION_RISK: 1 }, bySeverity: { HIGH: 2 }, totalActive: 2, valueAtRisk: 1300, stale: false, capital: null, warnings: [], latestRun: run,
  hidden: { count: 0, bySeverity: {} }, covered: 0,
  byGroup: {
    out_of_stock: { count: 1, valueAtRisk: 1000, bySeverity: { HIGH: 1 } },
    expiry: { count: 1, valueAtRisk: 300, bySeverity: { HIGH: 1 } },
    excess: emptyGroup, declining: emptyGroup,
  },
};
const stockout: Insight = {
  id: "alert", type: "STOCKOUT_RISK", severity: "HIGH", current: true, reasonCode: "STOCKOUT_BEFORE_RESTOCK", suggestedAction: "REORDER",
  metrics: { stockAvailable: 10, dailyRate: 3, stockoutInDays: 3, restockInDays: 5, restockSource: "LEAD_TIME", gapDays: 2, model: "INTERNAL_MODEL", formula: "technical formula" },
  valueAtRisk: 1000, priorityScore: 90, hiddenUntil: null, hideId: null, firstDetectedAt: "2026-11-29T00:00:00Z", lastDetectedAt: "2026-11-30T00:00:00Z",
  variantId: "variant", sku: "DEMO-A", productName: "Áo thử", category: "Áo", lotItemId: null, lotNumber: null, expirationDate: null, supply: null,
};
const expiring: Insight = {
  ...stockout, id: "lot", type: "EXPIRATION_RISK", reasonCode: "DEMAND_BELOW_STOCK_BEFORE_EXPIRY", suggestedAction: "CLEARANCE", valueAtRisk: 300,
  lotNumber: "L1", variantId: "variant-2", sku: "DEMO-B", productName: "Sữa thử", metrics: { lotQuantity: 60, daysToExpiry: 10, avgDaily30: 2, projectedSellableQty: 20, atRiskQty: 40 },
};

const renderPage = () => render(<MemoryRouter><TodayPage /></MemoryRouter>);

const supplyView = (overrides: Record<string, unknown> = {}) => ({
  state: "NEEDS_ORDER", coveredBy: null, severity: "HIGH", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
  stockAvailable: 10, sellableStock: 8, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 3, daysOfCover: 3, stockoutDate: "2026-12-06",
  stockoutInDays: 3, restockInDays: 8, restockSource: "LEAD_TIME", gapDays: 5, suggestion: null, ...overrides,
});

const dayFromToday = (days: number) => new Date(Date.parse(`${shopToday()}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const hiddenFor = (item: Insight, days: number): Insight => ({ ...item, hiddenUntil: dayFromToday(days), hideId: `hide-${item.id}` });

beforeEach(() => {
  window.localStorage.clear();
  mocks.api.hide.mockReset().mockResolvedValue({});
  mocks.api.unhide.mockReset().mockResolvedValue({});
  mocks.scrap.getLotAttention.mockReset();
  mocks.permissions = new Set(["analytics.read", "ai_insights.manage"]);
  mocks.api.summary.mockResolvedValue(summary);
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 2, items: [stockout, expiring] });
  mocks.api.run.mockResolvedValue({ findings: 2, created: 1, resolved: 0, updated: 1 });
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
  expect(card.getByText("Còn 10 sản phẩm có thể bán, bán khoảng 3/ngày → dự kiến hết hàng (sau 3 ngày).")).toBeInTheDocument();
  expect(card.getByText("Có thể thiếu hàng khoảng 2 ngày")).toBeInTheDocument();
  expect(card.getByText("Doanh thu có thể bỏ lỡ")).toBeInTheDocument();
  expect(card.getByRole("link", { name: "Nhập hàng Áo thử" })).toHaveAttribute("href", "/app/replenishment?variant=variant");
  expect(screen.getByRole("heading", { name: "Ưu tiên hôm nay" })).toBeInTheDocument();
});

it("keeps a stock-risk card short: no repeated figures or advice line, only the order button that fits", async () => {
  renderPage();
  const card = within((await screen.findByRole("heading", { name: "Sắp hết hàng", level: 3 })).closest("article")!);
  expect(card.queryByText("Tồn có thể bán")).not.toBeInTheDocument();
  expect(card.queryByText(/Nên cân nhắc/)).not.toBeInTheDocument();
  expect(card.getAllByRole("link")).toHaveLength(1);
  expect(card.getByRole("button", { name: "Xem căn cứ Áo thử" })).toBeInTheDocument();
});

it("places the collapsible capital overview before the alerts", async () => {
  mocks.api.summary.mockResolvedValue({
    ...summary,
    capital: {
      totalCapital: 1000, atRiskCapital: 400, atRiskSharePct: 40,
      byCategory: [], topProducts: [], costBasis: "Giá vốn",
    },
  });
  renderPage();
  const overview = await screen.findByText(/Tổng quan vốn tồn kho/);
  const details = overview.closest("details")!;
  const alerts = screen.getByRole("heading", { name: "Ưu tiên hôm nay" });
  expect(details.compareDocumentPosition(alerts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(details).not.toHaveAttribute("open");
  fireEvent.click(overview);
  expect(details).toHaveAttribute("open");
  fireEvent.click(overview);
  expect(details).not.toHaveAttribute("open");
});

it("filters by group at once, without asking the server again, and clears the filter", async () => {
  renderPage();
  const button = await screen.findByRole("button", { name: /Sắp hết hạn/ });
  expect(mocks.api.listAll).toHaveBeenCalledTimes(1);
  fireEvent.click(button);
  expect(screen.getByRole("button", { name: /Sắp hết hạn/, pressed: true })).toBeInTheDocument();
  expect(screen.getByText("Sữa thử")).toBeInTheDocument();
  expect(screen.queryByText("Áo thử")).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Ưu tiên hôm nay" })).toBeInTheDocument();
  expect(screen.getByText("Những việc nên xem trước, xếp theo mức độ và giá trị bị ảnh hưởng. Hãy kiểm tra thực tế trước khi làm theo gợi ý.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Sắp hết hạn/, pressed: true }));
  expect(screen.getByText("Áo thử")).toBeInTheDocument();
  expect(mocks.api.listAll).toHaveBeenCalledTimes(1);
  expect(mocks.api.list).not.toHaveBeenCalled();
});

it("filters by level and pages through the loaded alerts without waiting or blanking the list", async () => {
  const many = Array.from({ length: 12 }, (_, index) => ({ ...stockout, id: `a${index}`, variantId: `v${index}`, productName: `Mặt hàng ${index}`, severity: index < 3 ? "CRITICAL" : "HIGH" }));
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 12, total: 12, truncated: false, items: many });
  renderPage();
  await screen.findByText("Mặt hàng 0");
  expect(screen.queryByText("Mặt hàng 11")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Trang sau" }));
  expect(screen.getByText("Mặt hàng 11")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Ưu tiên hôm nay" })).toBeInTheDocument();
  expect(screen.queryByText("Đang tải cảnh báo…")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Mức độ"), { target: { value: "CRITICAL" } });
  expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(3);
  expect(screen.getByText(/3 kết quả/)).toBeInTheDocument();
  expect(mocks.api.listAll).toHaveBeenCalledTimes(1);
});

it("searches while typing after a short pause, ignoring accents, and at once on Enter", async () => {
  renderPage();
  await screen.findByText("Áo thử");
  const box = screen.getByLabelText("Tìm sản phẩm hoặc mã hàng");
  fireEvent.change(box, { target: { value: "sua" } });
  expect(screen.getByText("Áo thử")).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByText("Áo thử")).not.toBeInTheDocument());
  expect(screen.getByText("Sữa thử")).toBeInTheDocument();
  fireEvent.change(box, { target: { value: "demo-a" } });
  fireEvent.submit(box.closest("form")!);
  expect(screen.getByText("Áo thử")).toBeInTheDocument();
  expect(screen.queryByText("Sữa thử")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Xóa nội dung tìm kiếm" }));
  expect(screen.getByText("Sữa thử")).toBeInTheDocument();
  expect(mocks.api.listAll).toHaveBeenCalledTimes(1);
});

it("keeps the list on screen while it is read again after hiding an alert", async () => {
  let release: (value: unknown) => void = () => {};
  const first = { page: 1, pageSize: 10, total: 2, truncated: false, items: [stockout, expiring] };
  mocks.api.listAll.mockResolvedValueOnce(first);
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Ẩn cảnh báo Áo thử" }));
  mocks.api.hide.mockResolvedValue({ id: "hide-alert", variantId: "variant", group: "out_of_stock", lotItemId: null, hiddenUntil: dayFromToday(7) });
  mocks.api.listAll.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
  fireEvent.click(screen.getByRole("button", { name: "7 ngày" }));
  // The card changes at once and the list never empties while the new answer is on its way.
  await screen.findByText(/Hiện lại ngày \d{2}\/\d{2} \(còn 7 ngày\)/);
  expect(screen.getByText("Áo thử")).toBeInTheDocument();
  expect(screen.getByText("Sữa thử")).toBeInTheDocument();
  expect(screen.queryByText("Đang tải cảnh báo…")).not.toBeInTheDocument();
  expect(await screen.findByText("Đang cập nhật…")).toBeInTheDocument();
  release({ ...first, items: [hiddenFor(stockout, 7), expiring] });
  await waitFor(() => expect(screen.queryByText("Đang cập nhật…")).not.toBeInTheDocument());
  expect(screen.getByText("Áo thử")).toBeInTheDocument();
});

it("keeps what is on screen and says so when a later read fails", async () => {
  renderPage();
  await screen.findByText("Áo thử");
  mocks.api.listAll.mockRejectedValueOnce(new Error("Mất kết nối"));
  fireEvent.click(await screen.findByRole("button", { name: "Phân tích lại" }));
  expect(await screen.findByText("Chưa cập nhật được, đang hiển thị dữ liệu trước đó.")).toBeInTheDocument();
  expect(screen.getByText("Áo thử")).toBeInTheDocument();
});

it("falls back to asking the server for each filter when there are too many alerts to load at once", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 500, total: 900, truncated: true, items: [] });
  mocks.api.list.mockResolvedValue({ page: 1, pageSize: 10, total: 900, items: [stockout] });
  renderPage();
  await screen.findByText("Áo thử");
  expect(mocks.api.list).toHaveBeenLastCalledWith(expect.objectContaining({ includeHidden: true, page: 1, pageSize: 10 }));
  fireEvent.click(screen.getByRole("button", { name: /Sắp hết hạn/ }));
  await waitFor(() => expect(mocks.api.list).toHaveBeenLastCalledWith(expect.objectContaining({ group: "expiry", page: 1 })));
  expect(screen.getByText("Áo thử")).toBeInTheDocument();
});

it("lets the owner hide an alert for a chosen number of days, then reloads", async () => {
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Ẩn cảnh báo Áo thử" }));
  fireEvent.click(screen.getByRole("button", { name: "7 ngày" }));
  await waitFor(() => expect(mocks.api.hide).toHaveBeenCalledWith({ variantId: "variant", group: "out_of_stock", lotItemId: null, days: 7 }));
  await waitFor(() => expect(mocks.api.summary).toHaveBeenCalledTimes(2));
});

it("accepts a custom number of days only from 1 to 28", async () => {
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Ẩn cảnh báo Áo thử" }));
  const input = screen.getByLabelText("Số ngày khác");
  for (const bad of ["0", "29", "3.5", "abc"]) {
    fireEvent.change(input, { target: { value: bad } });
    expect(screen.getByRole("alert")).toHaveTextContent("từ 1 đến 28");
    expect(screen.getByRole("button", { name: "Ẩn cảnh báo" })).toBeDisabled();
  }
  fireEvent.change(input, { target: { value: "28" } });
  fireEvent.click(screen.getByRole("button", { name: "Ẩn cảnh báo" }));
  await waitFor(() => expect(mocks.api.hide).toHaveBeenCalledWith(expect.objectContaining({ variantId: "variant", days: 28 })));
});

it("dims hidden alerts, keeps them out of the priority list and lets the owner show them again or change the days", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 2, items: [stockout, hiddenFor(expiring, 10)] });
  renderPage();
  const priority = (await screen.findByRole("heading", { name: "Ưu tiên hôm nay" }), document.querySelector(".td-cards")) as HTMLElement;
  expect(within(priority).getByText("Áo thử")).toBeInTheDocument();
  expect(within(priority).queryByText("Sữa thử")).not.toBeInTheDocument();
  const hiddenCard = screen.getByText("Sữa thử").closest("article")!;
  expect(hiddenCard).toHaveClass("is-hidden");
  expect(within(hiddenCard).getByText(/Hiện lại ngày \d{2}\/\d{2} \(còn 10 ngày\)/)).toBeInTheDocument();
  expect(within(hiddenCard).getByRole("button", { name: "Đổi số ngày ẩn Sữa thử" })).toBeInTheDocument();
  fireEvent.click(within(hiddenCard).getByRole("button", { name: "Bỏ ẩn Sữa thử" }));
  await waitFor(() => expect(mocks.api.unhide).toHaveBeenCalledWith("hide-lot"));
});

it("warns on a hidden card when the product is expected to run out before the alert shows again, without un-hiding it", async () => {
  const soon = { ...hiddenFor(stockout, 14), metrics: { ...stockout.metrics, daysOfCover: 3 } };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [soon] });
  renderPage();
  const card = within((await screen.findByRole("heading", { name: "Sắp hết hàng", level: 3 })).closest("article")!);
  expect(card.getByText(/Dự kiến hết hàng ngày \d{2}\/\d{2}, trước ngày cảnh báo hiện lại \(\d{2}\/\d{2}\)/)).toBeInTheDocument();
  expect(card.getByRole("button", { name: "Bỏ ẩn Áo thử" })).toBeInTheDocument();
  expect(mocks.api.unhide).not.toHaveBeenCalled();
});

it("does not warn on a hidden card when the alert shows again before the product runs out", async () => {
  const later = { ...hiddenFor(stockout, 2), metrics: { ...stockout.metrics, daysOfCover: 10 } };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [later] });
  renderPage();
  await screen.findByRole("heading", { name: "Sắp hết hàng", level: 3 });
  expect(screen.queryByText(/trước ngày cảnh báo hiện lại/)).not.toBeInTheDocument();
});

it("tells how many alerts are hidden and lets the owner switch them off at once, remembering the choice", async () => {
  mocks.api.summary.mockResolvedValue({ ...summary, hidden: { count: 1, bySeverity: { CRITICAL: 1 } } });
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 2, truncated: false, items: [stockout, hiddenFor(expiring, 10)] });
  renderPage();
  expect(await screen.findByText(/1 cảnh báo đã ẩn, trong đó 1 khẩn cấp/)).toBeInTheDocument();
  expect(screen.getByText("Sữa thử")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText(/Hiện cảnh báo đã ẩn \(1\)/));
  expect(screen.queryByText("Sữa thử")).not.toBeInTheDocument();
  expect(screen.getByText("Áo thử")).toBeInTheDocument();
  expect(mocks.api.listAll).toHaveBeenCalledTimes(1);
  expect(window.localStorage.getItem("ai-alerts:show-hidden")).toBe("false");
});

it("puts the show-hidden switch with the search, level and page size on the right", async () => {
  mocks.api.summary.mockResolvedValue({ ...summary, hidden: { count: 2, bySeverity: {} } });
  renderPage();
  const toolbar = (await screen.findByLabelText("Tìm sản phẩm hoặc mã hàng")).closest(".td-toolbar-side")!;
  expect(within(toolbar as HTMLElement).getByLabelText(/Hiện cảnh báo đã ẩn \(2\)/)).toBeInTheDocument();
  expect(within(toolbar as HTMLElement).getByLabelText("Mức độ")).toBeInTheDocument();
});

it("shows the alert and the suggestion on one card: the orders on the way, what is still to order and which numbers are live", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{
    ...stockout, supply: supplyView({
      state: "ORDER_PARTIAL", onOrder: 10, incoming: [{ poId: "po-1", poCode: "PO-1", qty: 10, arrivalDate: "2026-12-05", overdue: false }],
      suggestion: { qty: 14, amount: 280000, unitCost: 20000, urgency: "HIGH", confidence: "MEDIUM", orderByDate: "2026-12-04", stockoutDate: "2026-12-06", supplierId: "s", supplierName: "Nhà cung cấp A", leadTimeDays: 5, minOrderQty: 1, orderMultiple: 1 },
    }),
  }] });
  renderPage();
  const card = within((await screen.findByRole("heading", { name: "Sắp hết hàng", level: 3 })).closest("article")!);
  expect(card.getByText("Đã đặt, còn thiếu")).toBeInTheDocument();
  expect(card.getByText("Đã đặt 10 sản phẩm nhưng chưa đủ.")).toBeInTheDocument();
  expect(card.getByText("PO-1: 10 sản phẩm, dự kiến về 05/12/2026")).toBeInTheDocument();
  expect(card.getByText(/Nên nhập thêm 14 sản phẩm/).closest("p")).toHaveTextContent(/\(đã trừ hàng đang về\) · Nhà cung cấp A · tạm tính .*280\.000.* · nên đặt trước 04\/12\/2026/);
  expect(card.getByText(/Tồn kho và đơn đang về cập nhật lúc \d{2}:\d{2}/)).toBeInTheDocument();
  expect(card.queryByText(/Cân nhắc nhập thêm phần còn thiếu/)).not.toBeInTheDocument();
  expect(card.getByText(/Còn 10 sản phẩm có thể bán/)).toHaveTextContent("dự kiến hết hàng ngày 06/12 (sau 3 ngày)");
  expect(card.getByText("Tồn đủ bán đến 06/12")).toBeInTheDocument();
  expect(card.getByText("Hàng về 11/12 (ước tính)")).toBeInTheDocument();
  expect(card.getByRole("link", { name: "Nhập thêm Áo thử" })).toHaveAttribute("href", "/app/replenishment?variant=variant");
});

it("sends the owner to the late or tight order instead of offering to order, and says when there is nothing to suggest", async () => {
  const order = { poId: "po-7", poCode: "PO-7", qty: 40, arrivalDate: "2026-12-09", overdue: true };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 2, items: [
    { ...stockout, supply: supplyView({ state: "ORDER_LATE", onOrder: 40, incoming: [order], suggestion: null }) },
    { ...stockout, id: "alert-2", variantId: "variant-9", productName: "Quần thử", sku: "DEMO-C", supply: supplyView({ state: "NEEDS_ORDER", suggestion: null }) },
  ] });
  renderPage();
  const late = within((await screen.findByText("Áo thử")).closest("article")!);
  expect(late.getByRole("link", { name: "Xem đơn PO-7 Áo thử" })).toHaveAttribute("href", "/purchases/po-7");
  expect(late.queryByRole("link", { name: /Nhập/ })).not.toBeInTheDocument();
  expect(late.getByText("Đã đặt 40 sản phẩm nhưng hàng về sau ngày dự kiến hết hàng. Hãy xác nhận ngày giao với nhà cung cấp.")).toBeInTheDocument();
  const none = within(screen.getByText("Quần thử").closest("article")!);
  expect(none.queryByRole("link")).not.toBeInTheDocument();
  expect(none.getByText("Chưa đủ dữ liệu dự báo để gợi ý số lượng nhập.")).toBeInTheDocument();
  expect(none.getByRole("button", { name: "Xem căn cứ Quần thử" })).toBeInTheDocument();
});

it("keeps an alert that stock or orders now cover out of the priority list, in its own collapsed list", async () => {
  mocks.api.summary.mockResolvedValue({ ...summary, covered: 1 });
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 2, items: [
    expiring,
    { ...stockout, supply: supplyView({ state: "COVERED", coveredBy: "ORDER", severity: null, onOrder: 40, incoming: [{ poId: "po-2", poCode: "PO-2", qty: 40, arrivalDate: "2026-12-04", overdue: false }] }) },
  ] });
  renderPage();
  const summaryLine = await screen.findByText(/Đã có đơn hoặc tồn đủ hàng \(1\)/);
  const group = summaryLine.closest("details")!;
  expect(group).not.toHaveAttribute("open");
  const covered = within(group);
  expect(covered.getByRole("heading", { name: "Không còn nguy cơ hết hàng", level: 3 })).toBeInTheDocument();
  expect(covered.getByText(/Hàng đang về \(40 sản phẩm\) đã đủ cho thời gian tới/)).toBeInTheDocument();
  expect(covered.getByRole("link", { name: "Xem đơn PO-2 Áo thử" })).toHaveAttribute("href", "/purchases/po-2");
  expect(covered.queryByRole("button", { name: /Ẩn cảnh báo/ })).not.toBeInTheDocument();
  const priority = (await screen.findByRole("heading", { name: "Ưu tiên hôm nay" }), document.querySelector(".td-cards")) as HTMLElement;
  expect(within(priority).queryByText("Áo thử")).not.toBeInTheDocument();
  expect(within(priority).getByText("Sữa thử")).toBeInTheDocument();
});

it("hides actions without manage permission", async () => {
  mocks.permissions = new Set(["analytics.read"]);
  renderPage();
  await screen.findByRole("heading", { name: "Sắp hết hàng", level: 3 });
  expect(screen.queryByRole("button", { name: /Ẩn cảnh báo|Bỏ ẩn/ })).not.toBeInTheDocument();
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
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, current: false }] });
  renderPage();
  expect(await screen.findByText("Thông tin cũ")).toBeInTheDocument();
});

it("does not imply an alert-free store after a failed analysis", async () => {
  mocks.api.summary.mockResolvedValue({ ...summary, stale: true, latestRun: { ...run, status: "FAILED", error: "internal error" }, totalActive: 0, byType: {}, bySeverity: {}, byGroup: { out_of_stock: emptyGroup, expiry: emptyGroup, excess: emptyGroup, declining: emptyGroup } });
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 0, items: [] });
  renderPage();
  expect(await screen.findByText(/không thành công/)).toBeInTheDocument();
  expect(screen.queryByText("internal error")).not.toBeInTheDocument();
  expect(await screen.findByText(/Không có cảnh báo không có nghĩa/)).toBeInTheDocument();
});

it("shows unknown counts and a first-run prompt before any analysis", async () => {
  mocks.api.summary.mockResolvedValue({ ...summary, latestRun: null, totalActive: 0, byType: {}, bySeverity: {}, byGroup: { out_of_stock: emptyGroup, expiry: emptyGroup, excess: emptyGroup, declining: emptyGroup } });
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 0, items: [] });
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
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(mocks.api.inventoryOutlook).toHaveBeenCalledWith(expect.objectContaining({ variantId: "variant" }));
  expect(mocks.api.forecast).toHaveBeenCalledWith("variant");
  expect(await dialog.findByRole("img", { name: /28 ngày gần nhất bán 27 sản phẩm, dự báo 7 ngày tới khoảng 14 sản phẩm/ }, { timeout: 5000 })).toBeInTheDocument();
  expect(await dialog.findByText("Bán chậm")).toBeInTheDocument();
  expect(dialog.getByText(/đề xuất cân nhắc nhập 24 sản phẩm/)).toBeInTheDocument();
  expect(dialog.getByRole("heading", { name: "Ba căn cứ" })).toBeInTheDocument();
  expect(dialog.getByText("Dữ liệu bán gần đây hỗ trợ dự báo ở mức vừa phải.")).toBeInTheDocument();
  expect(dialog.getByText(/Phát hiện lần đầu: 29\/11\/2026/)).toBeInTheDocument();
  expect(dialog.queryByText("Cách hệ thống tính")).not.toBeInTheDocument();
  expect(dialog.queryByText("Xem số liệu làm căn cứ")).not.toBeInTheDocument();
  expect(dialog.queryByText("INTERNAL_MODEL")).not.toBeInTheDocument();
  expect(dialog.queryByText("technical formula")).not.toBeInTheDocument();
  expect(dialog.getAllByRole("link", { name: /nhập/i }).filter((link) => link.getAttribute("href")?.startsWith("/app/replenishment"))).toHaveLength(1);
});

it("reads a stock-risk alert in order: conclusion, three grounds, sales and forecast, then what to order and why", async () => {
  const calculation = {
    dailyRate: 3, forecast14: 42, leadTimeDays: 5, leadTimeSource: "SUPPLIER", reviewPeriodDays: 7, protectionDays: 12, safetyStock: 6,
    safetyStockSource: "AUTO_90PCT", unsellableLotUnits: 2, sellableStock: 8, onOrder: 0, position: 8, reorderPoint: 21, target: 30, rawNeed: 22, minOrderQty: 1, orderMultiple: 1,
  };
  const suggestion = { qty: 22, amount: 440000, unitCost: 20000, urgency: "HIGH", confidence: "MEDIUM", orderByDate: "2026-12-04", stockoutDate: "2026-12-06", supplierId: "s", supplierName: "Nhà cung cấp A", leadTimeDays: 5, minOrderQty: 1, orderMultiple: 1, calculation };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView({ suggestion }) }] });
  mocks.api.forecast.mockResolvedValue({
    asOf: "2026-12-02", stale: false, status: "OK",
    forecast: { model: "SES", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 60 },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: 2 })),
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  await dialog.findByText("Dữ liệu bán gần đây hỗ trợ dự báo ở mức vừa phải.");

  const headings = dialog.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent);
  expect(headings).toEqual(["Sắp hết hàng", "Ba căn cứ", "Bán hàng gần đây và dự báo", "Tình hình nhập hàng và số lượng nên nhập"]);
  expect(mocks.api.forecast).toHaveBeenCalledTimes(1);

  const stockCard = within(dialog.getByRole("article", { name: "Tồn kho" }));
  expect(stockCard.getByText("10 sản phẩm có thể bán")).toBeInTheDocument();
  expect(stockCard.getByText(/chỉ tính 8 vì khoảng 2 sản phẩm/)).toBeInTheDocument();
  const rateCard = within(dialog.getByRole("article", { name: "Tốc độ bán" }));
  expect(rateCard.getByText("Khá tốt")).toBeInTheDocument();
  expect(within(dialog.getByRole("article", { name: "Hàng đang về" })).getByText(/Nếu đặt hôm nay, hàng về khoảng 11\/12/)).toBeInTheDocument();

  const why = dialog.getByText("Vì sao dự báo như vậy và độ tin cậy").closest("details")!;
  const quantity = dialog.getByText("Vì sao nên nhập 22 sản phẩm?").closest("details")!;
  expect(why).not.toHaveAttribute("open");
  expect(quantity).not.toHaveAttribute("open");
  expect(within(quantity).getByText("24 + 6 − 8 = 22")).toBeInTheDocument();
  expect(dialog.getByText(/Nên nhập thêm 22 sản phẩm/)).toBeInTheDocument();
  expect(dialog.getAllByRole("link").filter((link) => link.getAttribute("href")?.startsWith("/app/replenishment"))).toHaveLength(1);
});

it("keeps the three grounds when the forecast and the live supply are missing, and says how far each can be trusted", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [stockout] });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText("Chưa có dự báo")).toBeInTheDocument();
  expect(dialog.getAllByText("Có thể đã cũ")).toHaveLength(2);
  expect(dialog.getByRole("heading", { name: "Nhập hàng", level: 4 })).toBeInTheDocument();
  expect(dialog.getByText(/Chưa đọc được tồn kho và đơn đang về lúc này/)).toBeInTheDocument();
  expect(dialog.queryByText(/Vì sao dự báo như vậy/)).not.toBeInTheDocument();
});

it("shows a covered alert as resolved, with the orders that cover it and nothing to order", async () => {
  const order = { poId: "po-2", poCode: "PO-2", qty: 40, arrivalDate: "2026-12-04", overdue: false };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView({ state: "COVERED", coveredBy: "ORDER", severity: null, onOrder: 40, incoming: [order] }) }] });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByRole("heading", { name: "Không còn nguy cơ hết hàng", level: 4 })).toBeInTheDocument();
  expect(within(dialog.getByRole("article", { name: "Hàng đang về" })).getByText("PO-2: 40 sản phẩm, dự kiến về 04/12/2026")).toBeInTheDocument();
  expect(dialog.getByRole("link", { name: "Xem đơn PO-2" })).toHaveAttribute("href", "/purchases/po-2");
  expect(dialog.queryByRole("link", { name: /Nhập/ })).not.toBeInTheDocument();
});

it("offers only the buttons that fit where the orders stand, with no repeated link to the suggestions", async () => {
  const order = { poId: "po-7", poCode: "PO-7", qty: 40, arrivalDate: "2026-12-09", overdue: false };
  const suggestion = { qty: 14, amount: 280000, unitCost: 20000, urgency: "HIGH", confidence: "MEDIUM", orderByDate: null, stockoutDate: null, supplierId: "s", supplierName: "A", leadTimeDays: 5, minOrderQty: 1, orderMultiple: 1 };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView({ state: "ORDER_LATE", onOrder: 40, incoming: [order], suggestion }) }] });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByRole("link", { name: "Xem đơn PO-7" })).toHaveAttribute("href", "/purchases/po-7");
  expect(dialog.getByRole("link", { name: "Nhập thêm" })).toHaveAttribute("href", "/app/replenishment?variant=variant");
  expect(dialog.queryByRole("link", { name: /gợi ý nhập/i })).not.toBeInTheDocument();
  expect(dialog.getAllByRole("link").filter((link) => link.getAttribute("href")?.startsWith("/app/replenishment"))).toHaveLength(1);
});

it("still shows the alert when no forecast exists for the product", async () => {
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText(/Chưa có dữ liệu dự báo cho mặt hàng này/)).toBeInTheDocument();
  expect(dialog.getByText(/Còn 10 sản phẩm có thể bán/)).toBeInTheDocument();
});

it("does not load anything without analytics permission", () => {
  mocks.permissions = new Set();
  renderPage();
  expect(screen.getByRole("alert")).toHaveTextContent("cần quyền");
  expect(mocks.api.summary).not.toHaveBeenCalled();
  expect(mocks.api.listAll).not.toHaveBeenCalled();
  expect(mocks.scrap.getLotAttention).not.toHaveBeenCalled();
});

const attentionItem = (overrides: Partial<LotAttentionItem> = {}): LotAttentionItem => ({
  lotItemId: "li-1", lotId: "lot-1", lotNumber: "L-001", productId: "p1", productName: "Sữa tươi", variantId: "v1", sku: "MILK-1",
  expirationDate: "2026-11-20", daysUntilExpiry: -5, kind: "EXPIRED", quantity: 12, shelfCell: null, handling: "NONE", scrapOrder: null,
  ...overrides,
});
const attention = (items: LotAttentionItem[], summary: Partial<LotAttentionResponse["summary"]> = {}): LotAttentionResponse => ({
  items, total: items.length,
  summary: { expired: items.filter((item) => item.kind === "EXPIRED").length, unsellable: items.filter((item) => item.kind === "UNSELLABLE").length, awaitingApproval: 0, needsAction: items.length, ...summary },
});

it("shows staff only the expired lots, with no analysis or alerts", async () => {
  mocks.permissions = new Set(["inventory.lot.read", "inventory.scrap.create"]);
  mocks.scrap.getLotAttention.mockResolvedValue(attention([
    attentionItem(),
    attentionItem({ lotItemId: "li-2", lotNumber: "L-002", productName: "Bánh mì", kind: "UNSELLABLE", daysUntilExpiry: 3, handling: "PENDING", scrapOrder: { id: "order-9", scrapCode: "SC-9", status: "PENDING" } }),
  ], { awaitingApproval: 1, needsAction: 1 }));
  renderPage();

  expect(await screen.findByRole("heading", { name: "Lô hàng hết hạn cần xử lý", level: 1 })).toBeInTheDocument();
  expect(await screen.findByText(/Có 1 lô đã hết hạn và 1 lô không còn được bán còn tồn trong kho\. 1 lô đã lập phiếu hủy, đang chờ chủ cửa hàng duyệt\./)).toBeInTheDocument();
  expect(screen.getByText("Quá hạn 5 ngày")).toBeInTheDocument();
  expect(screen.getByText("Ngừng bán, kiểm tra và lập phiếu hủy.", { exact: false })).toBeInTheDocument();
  const links = screen.getAllByRole("link", { name: "Xem lô hàng" });
  expect(links[0]).toHaveAttribute("href", "/inventory/lots?focus=li-1");
  expect(links[1]).toHaveAttribute("href", "/inventory/lots?focus=li-2");
  expect(screen.getByRole("link", { name: "Xem phiếu SC-9" })).toHaveAttribute("href", "/inventory/scrap/order-9");
  expect(screen.queryByRole("button", { name: /Phân tích/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("group", { name: "Nhóm việc cần chú ý" })).not.toBeInTheDocument();
  expect(mocks.api.summary).not.toHaveBeenCalled();
  expect(mocks.api.listAll).not.toHaveBeenCalled();
});

it("says so when no lot has expired", async () => {
  mocks.permissions = new Set(["inventory.lot.read"]);
  mocks.scrap.getLotAttention.mockResolvedValue(attention([]));
  renderPage();
  expect(await screen.findByText("Không có lô hàng nào đã hết hạn còn tồn trong kho.")).toBeInTheDocument();
  expect(screen.getByText("Không có lô hàng nào cần xử lý")).toBeInTheDocument();
});

it("keeps the owner on the alert list: expired and expiring lots come from the analysis, with no staff panel", async () => {
  mocks.permissions = new Set(["analytics.read", "inventory.lot.read", "ai_insights.manage"]);
  mocks.api.listAll.mockResolvedValue({
    page: 1, pageSize: 10, total: 1,
    items: [{ ...expiring, lotItemId: "li-9", reasonCode: "EXPIRED_IN_STOCK", metrics: { lotQuantity: 3, daysToExpiry: -2 } }],
  });
  renderPage();

  const card = within((await screen.findByRole("heading", { name: "Đã hết hạn nhưng còn tồn", level: 3 })).closest("article")!);
  expect(card.getByRole("link", { name: "Xem lô hàng Sữa thử" })).toHaveAttribute("href", "/inventory/lots?focus=li-9");
  expect(screen.queryByRole("heading", { name: "Lô hàng đã hết hạn cần xử lý" })).not.toBeInTheDocument();
  expect(mocks.scrap.getLotAttention).not.toHaveBeenCalled();
});

it("tells staff when the lots cannot be loaded", async () => {
  mocks.permissions = new Set(["inventory.lot.read"]);
  mocks.scrap.getLotAttention.mockRejectedValue(new Error("Không tải được"));
  renderPage();
  expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được");
});

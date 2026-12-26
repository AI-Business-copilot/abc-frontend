import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";

import type { Insight, InsightSummary } from "@/api/ai-insights";
import type { LotAttentionItem, LotAttentionResponse } from "@/types/scrap";
import { shopToday } from "@/pages/ai-insights/hide-utils";
import { TodayPage } from "@/pages/ai-insights/today/today-page";

const mocks = vi.hoisted(() => ({
  api: { summary: vi.fn(), list: vi.fn(), listAll: vi.fn(), run: vi.fn(), hide: vi.fn(), unhide: vi.fn(), settings: vi.fn(), saveSettings: vi.fn(), inventoryOutlook: vi.fn(), forecast: vi.fn(), stockProjection: vi.fn(), salesHistory: vi.fn(), skuThreshold: vi.fn(), forecastHistory: vi.fn(), forecastFactors: vi.fn(), forecastMethods: vi.fn() },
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
  lotNumber: "L1", variantId: "variant-2", sku: "DEMO-B", productName: "Sữa thử", metrics: { lotQuantity: 60, daysToExpiry: 10, avgDaily30: 2, projectedSellableQty: 20, atRiskQty: 40, stage: "CLEARANCE" },
};

function Where() { const location = useLocation(); return <output data-testid="where">{location.pathname}</output>; }
const renderPage = () => render(<MemoryRouter initialEntries={["/app/today"]}><TodayPage /><Where /></MemoryRouter>);

const supplyView = (overrides: Record<string, unknown> = {}) => ({
  state: "NEEDS_ORDER", coveredBy: null, severity: "HIGH", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
  stockAvailable: 10, sellableStock: 8, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 3, daysOfCover: 3, stockoutDate: "2026-12-06",
  stockoutInDays: 3, restockInDays: 8, restockSource: "LEAD_TIME", gapDays: 5, suggestion: null, ...overrides,
});

const dayFromToday = (days: number) => new Date(Date.parse(`${shopToday()}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const hiddenFor = (item: Insight, days: number): Insight => ({ ...item, hiddenUntil: dayFromToday(days), hideId: `hide-${item.id}` });

type Scope = ReturnType<typeof within>;
/** One question block of the alert's evidence, by its title. */
const block = (scope: Scope, title: string) => within(scope.getByRole("region", { name: title }));
/** Opens the second layer of a block with its icon and returns the block. */
const openBlock = (scope: Scope, title: string) => {
  fireEvent.click(scope.getByRole("button", { name: `Xem chi tiết: ${title}` }));
  return block(scope, title);
};
/** The whole sentence of a card or block, across its bold parts. */
const sentence = (root: Element, selector: string) => root.querySelector(selector)?.textContent ?? null;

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
  mocks.api.forecastHistory.mockReset().mockResolvedValue(null);
  mocks.api.forecastFactors.mockReset().mockResolvedValue({ measuredBy: null, factors: null });
  mocks.api.forecastMethods.mockReset().mockResolvedValue({ asOf: null, products: 0, weeks: 0, units: 0, methods: [], versusReference: { better: 0, equal: 0, worse: 0 } });
  mocks.api.stockProjection.mockReset().mockResolvedValue({ startDate: null, evaluatedAt: null, forecastAsOf: null, projection: null });
  mocks.api.salesHistory.mockReset().mockResolvedValue({ history: null });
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
  const article = (await screen.findByRole("heading", { name: "Sắp hết hàng", level: 3 })).closest("article")!;
  const card = within(article);
  expect(card.getByText("Áo thử")).toBeInTheDocument();
  expect(sentence(article, ".td-summary")).toBe("Hiện còn 10 cái trong kho, dự kiến bán hết trong 3 ngày. Nếu đặt hàng hôm nay, hàng dự kiến về sau khoảng 5 ngày. Cửa hàng có thể thiếu hàng khoảng 2 ngày, bỏ lỡ khoảng 1.000 đ doanh thu.");
  expect(within(article.querySelector(".td-summary") as HTMLElement).getByText("thiếu hàng khoảng 2 ngày").tagName).toBe("STRONG");
  expect(card.queryByText("Doanh thu có thể bỏ lỡ")).not.toBeInTheDocument();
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

it("tells a stock-risk card in one story and one line on what is still to order, leaving the orders and times to the evidence", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{
    ...stockout, supply: supplyView({
      state: "ORDER_PARTIAL", onOrder: 10, incoming: [{ poId: "po-1", poCode: "PO-1", qty: 10, arrivalDate: "2026-12-05", overdue: false }],
      suggestion: { qty: 14, amount: 280000, unitCost: 20000, urgency: "HIGH", confidence: "MEDIUM", orderByDate: "2026-12-04", stockoutDate: "2026-12-06", supplierId: "s", supplierName: "Nhà cung cấp A", leadTimeDays: 5, minOrderQty: 1, orderMultiple: 1 },
    }),
  }] });
  renderPage();
  const article = (await screen.findByRole("heading", { name: "Sắp hết hàng", level: 3 })).closest("article")!;
  const card = within(article);
  // The order lands before the stock runs out: the gap comes from the quantity, so the story does not call it late.
  expect(sentence(article, ".td-summary")).toBe("Hiện còn 10 cái trong kho, dự kiến đủ bán trong 3 ngày, tức đến ngày 06/12. Hàng đang về chưa đủ đáp ứng số bán dự kiến. Cửa hàng có thể thiếu hàng khoảng 5 ngày, bỏ lỡ khoảng 1.000 đ doanh thu.");
  expect(sentence(article, ".td-todo-line")).toBe("Đơn hàng chưa đủ Nên đặt thêm 14 cái · chậm nhất 04/12");
  expect(card.queryByText(/PO-1/)).not.toBeInTheDocument();
  expect(card.queryByText(/cập nhật lúc/)).not.toBeInTheDocument();
  expect(card.queryByText(/Cân nhắc nhập thêm phần còn thiếu/)).not.toBeInTheDocument();
  expect(card.getByRole("link", { name: "Nhập thêm Áo thử" })).toHaveAttribute("href", "/app/replenishment?variant=variant");
});

it("points an overdue, partly received order to closing the rest short", async () => {
  const order = { poId: "po-8", poCode: "PO-8", qty: 30, orderedQty: 50, receivedQty: 20, partlyReceived: true, arrivalDate: "2026-12-09", overdue: true };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [
    { ...stockout, supply: supplyView({ state: "ORDER_LATE", onOrder: 30, incoming: [order], suggestion: null }) },
  ] });
  renderPage();
  const card = within((await screen.findByText("Áo thử")).closest("article")!);
  expect(card.getByRole("link", { name: "đóng phần giao thiếu của đơn PO-8" })).toHaveAttribute("href", "/purchases/po-8");
  expect(sentence(screen.getByText("Áo thử").closest("article")!, ".td-close-hint")).toBe("Nếu nhà cung cấp không giao tiếp, đóng phần giao thiếu của đơn PO-8 để dự kiến thiếu hàng được tính lại cho đúng.");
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
  expect(sentence(screen.getByText("Áo thử").closest("article")!, ".td-todo-line")).toBe("Đơn hàng về trễ Xác nhận lại ngày giao đơn PO-7");
  expect(sentence(screen.getByText("Áo thử").closest("article")!, ".td-summary")).toMatch(/Đơn PO-7 đã quá ngày hẹn, kiểm tra lại với nhà cung cấp\.$/);
  expect(late.queryByRole("link", { name: /đóng phần giao thiếu/ })).not.toBeInTheDocument();
  const none = within(screen.getByText("Quần thử").closest("article")!);
  expect(none.queryByRole("link")).not.toBeInTheDocument();
  expect(none.getByText("Chưa đủ số liệu để gợi ý số lượng")).toBeInTheDocument();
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
  expect(sentence(group.querySelector("article")!, ".td-summary")).toBe("Hàng trong kho và 40 cái đang về dự kiến đủ đáp ứng nhu cầu bán hàng trong thời gian tới.");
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
  expect(dialog.getByRole("tab", { name: "Cảnh báo & xử lý" })).toHaveAttribute("aria-selected", "true");
  // Each question is answered in plain words; nothing technical shows until a block is opened.
  const what = block(dialog, "Tình hình tồn kho");
  expect(what.getByText("10 cái")).toBeInTheDocument();
  const reasons = within(dialog.getByRole("list", { name: "Các căn cứ" }));
  expect(await reasons.findByText("Chưa đủ dữ liệu")).toBeInTheDocument();
  expect(reasons.getByText("3 cái/ngày")).toBeInTheDocument();
  const others = await dialog.findByRole("region", { name: "Cảnh báo liên quan" });
  expect(others).toHaveTextContent("Mặt hàng này có thêm cảnh báo bán chậm.");
  // One other alert: no detail to open, only the way to it.
  expect(within(others).queryByRole("button", { name: /Xem chi tiết/ })).not.toBeInTheDocument();
  expect(within(others).getByRole("button", { name: "Đi đến cảnh báo →" })).toBeInTheDocument();
  expect(block(dialog, "Đề xuất nhập hàng").getByText(/đề xuất cân nhắc nhập 24 sản phẩm/)).toBeInTheDocument();
  expect(dialog.queryByText(/Cảnh báo lần đầu/)).not.toBeInTheDocument();
  expect(openBlock(dialog, "Tình hình tồn kho").getByText(/Cảnh báo lần đầu: 29\/11\/2026/)).toBeInTheDocument();
  expect(dialog.getByRole("button", { name: "Ẩn chi tiết: Tình hình tồn kho" })).toHaveAttribute("aria-expanded", "true");
  // The blocks open on their own: opening one leaves the others closed.
  expect(dialog.getByRole("button", { name: "Xem chi tiết: Đề xuất nhập hàng" })).toHaveAttribute("aria-expanded", "false");
  expect(dialog.queryByText("INTERNAL_MODEL")).not.toBeInTheDocument();
  expect(dialog.queryByText("technical formula")).not.toBeInTheDocument();
  expect(dialog.getAllByRole("link", { name: /nhập/i }).filter((link) => link.getAttribute("href")?.startsWith("/app/replenishment"))).toHaveLength(1);

  fireEvent.click(openBlock(dialog, "Căn cứ cảnh báo").getByRole("button", { name: "Xem dự báo chi tiết →" }));
  expect(dialog.getByRole("tab", { name: "Dự báo bán hàng" })).toHaveAttribute("aria-selected", "true");
  // The sales chart is in the first layer of the forecast tab, in its compact form.
  const sales = block(dialog, "Dự báo bán hàng");
  expect(await sales.findByRole("img", { name: "Biểu đồ số lượng bán thực tế theo ngày, đơn vị cái." }, { timeout: 15000 })).toBeInTheDocument();
  expect(sales.getByRole("article", { name: "Đã bán trong 28 ngày qua" })).toHaveTextContent("27 cái");
  expect(mocks.api.forecast).toHaveBeenCalledTimes(1); // both tabs read the one forecast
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
  mocks.api.stockProjection.mockResolvedValue({
    startDate: "2026-12-03", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
    projection: {
      basis: "FORECAST", stock: Array.from({ length: 28 }, (_, index) => Math.max(0, 10 - 3 * (index + 1))), demand: Array.from({ length: 28 }, (_, index) => 3 + (index % 2)),
      withOrder: { qty: 22, arrivalOffset: 8, stock: Array.from({ length: 28 }, (_, index) => (index < 8 ? Math.max(0, 10 - 3 * (index + 1)) : 22)) },
      arrivals: [], stockoutOffset: 3, safetyStock: 6, leadTimeDays: 8,
    },
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  await within(dialog.getByRole("list", { name: "Các căn cứ" })).findByText("Chưa đủ dữ liệu");

  expect(dialog.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent)).toEqual(["Tình hình tồn kho", "Căn cứ cảnh báo", "Tình hình nhập hàng", "Đề xuất nhập hàng"]);
  expect(mocks.api.forecast).toHaveBeenCalledTimes(1);
  expect(mocks.api.stockProjection).toHaveBeenCalledWith("alert");
  expect([...dialog.getByRole("region", { name: "Tình hình tồn kho" }).querySelectorAll(".sb-lead")].map((lead) => lead.textContent)).toEqual([
    "Hiện còn 10 cái trong kho, dự kiến bán hết trong 3 ngày, tức vào ngày 06/12.",
    "Nếu đặt hàng hôm nay, hàng dự kiến về ngày 11/12. Cửa hàng có thể thiếu hàng khoảng 5 ngày, bỏ lỡ khoảng 1.000 đ doanh thu.",
  ]);
  expect(sentence(dialog.getByRole("region", { name: "Đề xuất nhập hàng" }), ".sb-lead")).toBe("Nên đặt 22 cái từ Nhà cung cấp A, chi phí dự kiến 440.000 đ. Đặt chậm nhất ngày 04/12 để hạn chế nguy cơ hết hàng.");
  expect(dialog.queryByRole("img", { name: /Biểu đồ tồn kho dự kiến/ })).not.toBeInTheDocument();

  // Second layers: the projected stock, the three grounds in full and how the quantity was counted.
  const what = openBlock(dialog, "Tình hình tồn kho");
  expect(await what.findByRole("img", { name: /Biểu đồ tồn kho dự kiến\. Hôm nay còn 10 cái\. Dự kiến hết hàng ngày 06\/12\./ }, { timeout: 15000 })).toBeInTheDocument();
  expect(within(what.getByRole("list", { name: "Các mốc ngày" })).getByText("nếu đặt hôm nay")).toBeInTheDocument();

  const why = openBlock(dialog, "Căn cứ cảnh báo");
  const stockCard = within(why.getByRole("article", { name: "Tồn kho" }));
  expect(stockCard.getByText("10 cái có thể bán")).toBeInTheDocument();
  expect(stockCard.getByText(/chỉ tính 8 vì khoảng 2 cái/)).toBeInTheDocument();
  expect(within(why.getByRole("article", { name: "Tốc độ bán" })).getByText("Khá tốt")).toBeInTheDocument();
  expect(within(why.getByRole("article", { name: "Hàng đang về" })).getByText(/Nếu đặt hàng hôm nay, dự kiến hàng về ngày 11\/12/)).toBeInTheDocument();

  const todo = openBlock(dialog, "Đề xuất nhập hàng");
  expect(todo.getByRole("heading", { name: "Căn cứ đề xuất nhập hàng", level: 5 })).toBeInTheDocument();
  expect(todo.getByText("24 + 6 − 8 = 22")).toBeInTheDocument();
  expect(dialog.getAllByRole("link").filter((link) => link.getAttribute("href")?.startsWith("/app/replenishment"))).toHaveLength(1);

  fireEvent.click(dialog.getByRole("tab", { name: "Dự báo bán hàng" }));
  const sales = within(await dialog.findByRole("region", { name: "Dự báo bán hàng" }));
  // The blocks of the forecast tab, in their order; the shop's own adjustments are the next tab.
  expect(dialog.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent)).toEqual([
    "Dự báo bán hàng", "Yếu tố ảnh hưởng đến dự báo", "Chất lượng dự báo", "Thông tin kỹ thuật",
  ]);
  expect(dialog.getByRole("link", { name: "Tìm hiểu cách hệ thống dự báo" })).toHaveAttribute("href", "/app/forecast-guide#du-bao");
  expect(sales.getByRole("article", { name: "Đã bán trong 28 ngày qua" })).toHaveTextContent("Đã bán trong 28 ngày qua56 cáiTrung bình: 2 cái/ngày");
  expect(sales.getByRole("article", { name: "Dự kiến bán trong 28 ngày tới" })).toHaveTextContent("Dự kiến bán trong 28 ngày tớiKhoảng 84 cáiTrung bình: 3 cái/ngày");
  expect(sentence(dialog.getByRole("region", { name: "Dự báo bán hàng" }), ".fc-change")).toBe("Tăng 50% so với số lượng bán trong 28 ngày qua.");
  const demandTable = within(await openBlock(dialog, "Dự báo bán hàng").findByRole("table", { name: "Số lượng bán dự kiến theo từng kỳ" }));
  expect(demandTable.getAllByRole("row").slice(1).map((row) => row.querySelector("strong")?.textContent)).toEqual(["21 cái", "42 cái", "84 cái"]);
  // The period sold beside the period ahead, and a third layer under the hard figures, one open at a time.
  const salesDetailBlock = dialog.getByRole("region", { name: "Dự báo bán hàng" });
  const compare = within(within(salesDetailBlock).getByRole("table", { name: "So sánh số lượng đã bán và dự kiến bán" }));
  expect(compare.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
    "Đã bán 28 ngày qua(02/11–29/11/2026)", "Dự kiến bán 28 ngày tới(03/12–30/12/2026)",
  ]);
  expect(compare.getAllByRole("row").slice(1).map((row) => row.textContent)).toEqual(["Tổng số lượng56 cái (trung bình 2 cái/ngày)84 cái (trung bình 3 cái/ngày)"]);
  expect(compare.queryByRole("button")).not.toBeInTheDocument();
  const toggle = within(salesDetailBlock).getByRole("button", { name: "Giải thích: So với 28 ngày qua" });
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(within(salesDetailBlock).getByRole("region", { name: "Giải thích: So với 28 ngày qua" })).toHaveTextContent(/Nếu chênh lệch không quá 10%/);
  fireEvent.click(toggle);
  expect(within(salesDetailBlock).queryByRole("region", { name: "Giải thích: So với 28 ngày qua" })).not.toBeInTheDocument();
});

it("explains a suggestion counted from the day the order lands: the reserve, why it is late and what the stock does afterwards", async () => {
  const calculation = {
    dailyRate: 2.2, forecast14: 31.6, leadTimeDays: 7, leadTimeSource: "SUPPLIER", reviewPeriodDays: 7, protectionDays: 14, safetyStock: 10.6, safetyAuto: 10.6, safetyDemandPart: 10.6,
    safetyLeadTimePart: 0, safetyManualMin: 8, safetyUsedManual: false, safetyWindowDays: 14, safetyMethod: "RANGE", serviceLevelPct: 90, baseServiceLevelPct: 90, importance: "B",
    unsellableLotUnits: 0, sellableStock: 10, onOrder: 0, position: 10, reorderPoint: 30.6, landsInDays: 7, stockWhenLands: 0, landingInPeriod: 0, demandAfterLanding: 11.7,
    target: 22.3, rawNeed: 22.3, minOrderQty: 12, orderMultiple: 12,
  };
  const suggestion = { qty: 24, amount: 3840000, unitCost: 160000, urgency: "CRITICAL", confidence: "HIGH", orderByDate: "2026-12-03", stockoutDate: "2026-12-07", supplierId: "s", supplierName: "Nhà cung cấp A", leadTimeDays: 7, minOrderQty: 12, orderMultiple: 12, calculation };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView({ suggestion, stockoutInDays: 3, gapDays: 4 }) }] });
  mocks.api.forecast.mockResolvedValue({
    asOf: "2026-12-03", stale: false, status: "OK",
    forecast: { model: "LIGHTGBM_V2", dailyRate: 2.16, totals: { d7: 20, d14: 31.6, d28: 60.6 }, wape: null, confidence: "HIGH", seriesDays: 60,
      details: {
        quantiles: { d7: { p05: 9, p10: 11, p25: 15, p50: 19, p75: 23, p90: 28, p95: 32 }, d14: { p05: 18, p10: 20, p25: 24, p50: 29, p75: 36, p90: 42, p95: 45 }, d28: { p05: 36, p10: 39, p25: 47, p50: 57, p75: 66, p90: 75, p95: 80 } },
        drivers: [{ key: "closure", effect: -0.16 }], events: [{ id: "christmas", date: dayFromToday(20), daysFromOrigin: 20 }, { id: "tet", date: dayFromToday(43), daysFromOrigin: 43 }], selectionReason: "MODEL", warnings: [],
        backtest: { count: 4, model: { wape: 0.092, bias: 0.092 }, mean28: { wape: 0.056 } },
        reference: { method: "WEEKDAY_MEAN", daily: [], totals: { d7: 15, d14: 30, d28: 60 } },
      } },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 6).padStart(2, "0")}`, units: 2 })),
    closedRanges: [{ from: "2026-12-15", to: "2026-12-18", note: "Nghỉ kiểm kê kho" }],
  });
  mocks.api.stockProjection.mockResolvedValue({
    startDate: "2026-12-03", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-03",
    projection: {
      basis: "FORECAST", stock: Array.from({ length: 28 }, (_, index) => Math.max(0, 10 - 3 * (index + 1))), demand: Array.from({ length: 28 }, () => 3),
      withOrder: { qty: 24, arrivalOffset: 7, stock: [7, 4, 1, 0, 0, 0, 0, 33, 30, 27, 24, 21, 18, 11, ...Array(14).fill(11)] },
      arrivals: [], stockoutOffset: 3, safetyStock: 10.6, leadTimeDays: 7,
    },
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  await within(dialog.getByRole("list", { name: "Các căn cứ" })).findByText("Cần theo dõi thêm");

  // Ordering today is already late: the first layer says so before any figure behind it.
  expect(sentence(dialog.getByRole("region", { name: "Đề xuất nhập hàng" }), ".sb-lead")).toBe("Nên đặt ngay 24 cái từ Nhà cung cấp A, chi phí dự kiến 3.840.000 đ. Hỏi nhà cung cấp xem có thể giao sớm hơn không.");
  const todo = openBlock(dialog, "Đề xuất nhập hàng");
  expect(todo.getByText(/Đã trễ: tồn chỉ đủ khoảng 3 ngày nhưng hàng mới về sau khoảng 7 ngày, nên dù đặt hôm nay vẫn có thể thiếu hàng khoảng 4 ngày/)).toBeInTheDocument();
  expect(await todo.findByText("Nếu đặt 24 cái hôm nay, dự kiến nhận hàng ngày 10/12. Trong kỳ đánh giá 7 ngày kể từ khi nhận hàng (10/12–16/12), tồn kho cuối ngày dự kiến dao động từ 11 đến 33 cái, luôn cao hơn mức tồn kho dự phòng (10,6 cái).")).toBeInTheDocument();
  const card = (title: string) => todo.getByText(title, { selector: "h6" }).closest("article");
  const calendar = within(todo.getByRole("region", { name: "Lịch nhập hàng dự kiến" }));
  expect(calendar.getAllByRole("listitem").map((item) => [item.querySelector("time")?.textContent, item.querySelector("strong")?.textContent, item.querySelector("span")?.textContent ?? null])).toEqual([
    ["03/12", "Đặt hàng đợt này", "24 cái"], ["10/12", "Dự kiến nhận hàng", "24 cái"], ["23/12", "Đặt hàng đợt sau", "Sau 23/12"],
  ]);
  expect(calendar.getByText(/Đến hết ngày/)).toHaveTextContent("Đến hết ngày 30/12, tồn kho dự kiến vẫn không thấp hơn mức dự phòng. Chưa xác định được thời điểm cần nhận hàng tiếp theo.");
  expect(card("Nhu cầu bán dự kiến")).toHaveTextContent("Dự kiến bán 11,7 cái trong 7 ngày sau khi nhận hàng.");
  expect(card("Nhu cầu bán dự kiến")).toHaveTextContent("Nhu cầu bán dự kiến đã bao gồm số lượng bán trong thời gian chờ nhận hàng đợt sau.");
  expect(todo.getByText(/Tồn hiện tại dự kiến bán hết trước khi hàng về/)).toBeInTheDocument();
  // The reserve, the days it covers and the service level each on their own bullet.
  expect([...card("Số lượng đề xuất nhập")!.querySelectorAll("li")].map((item) => item.textContent)).toEqual([
    "Tồn kho dự phòng: 10,6 cái, giúp hạn chế nguy cơ thiếu hàng khi nhu cầu bán cao hơn dự báo hoặc nhà cung cấp giao hàng trễ.",
    "Mức dự phòng được tính cho 14 ngày (thời gian giao hàng 7 ngày + chu kỳ đặt hàng 7 ngày), không bao gồm nhu cầu bán dự kiến.",
    "Số lượng cần bổ sung: 22,3 cái. Điều chỉnh lên 24 cái theo quy định đặt hàng của nhà cung cấp (tối thiểu 12, đặt theo bội số 12).",
  ]);
  // The service level is a note under the cards, not a line in them.
  expect(todo.getByText(/^Tồn kho dự phòng được tính với mức độ đáp ứng nhu cầu mục tiêu 90%/)).toBeInTheDocument();
  expect(card("Số lượng đề xuất nhập")).toHaveTextContent("Số lượng cần bổ sung: 22,3 cái. Điều chỉnh lên 24 cái theo quy định đặt hàng của nhà cung cấp (tối thiểu 12, đặt theo bội số 12).");
  expect(todo.getByRole("region", { name: "Cách tính số lượng cần nhập" })).toHaveTextContent("11,7Nhu cầu bán dự kiến+10,6Tồn kho dự phòng−0Tồn kho khi hàng về=22,3Số lượng cần bổ sung");
  expect(todo.getByText("24 cái", { selector: ".td-sum-result b" })).toBeInTheDocument();
  // The level the reserve aims at is a side note at the end, after the check.
  expect(todo.getByText(/^Tồn kho dự phòng được tính với mức độ đáp ứng/).compareDocumentPosition(todo.getByText(/^Nếu đặt 24 cái hôm nay/)) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();

  // Trying another quantity: the calendar, the cost and the check follow it; the recommendation itself stays.
  const qtyInput = todo.getByLabelText("Số lượng dự định đặt");
  expect(qtyInput).toHaveValue(24);
  fireEvent.change(qtyInput, { target: { value: "30" } });
  const tried = within(todo.getByRole("region", { name: "Lịch nhập hàng dự kiến" }));
  expect(tried.getByText("Theo số lượng bạn nhập")).toBeInTheDocument();
  expect(tried.getAllByText("30 cái")).toHaveLength(2);
  expect(tried.getByText(/chưa đúng bội số 12/)).toBeInTheDocument();
  expect(todo.getByText(/Chi phí nhập dự kiến cho 30 cái/).closest("p")).toHaveTextContent("4.800.000 đ");
  expect(todo.getByText(/^Nếu đặt 30 cái hôm nay, dự kiến nhận hàng ngày 10\/12\./)).toBeInTheDocument();
  expect(todo.getByText("24 cái", { selector: ".td-sum-result b" })).toBeInTheDocument();
  expect(within(dialog.getByRole("region", { name: "Kế hoạch đặt hàng" })).getByText(/^Đặt 30 cái từ Nhà cung cấp A/)).toBeInTheDocument();
  // The stock chart draws its "if ordered today" line for the quantity being tried.
  const chart = openBlock(dialog, "Tình hình tồn kho");
  expect(await chart.findByText(/Tồn kho dự kiến nếu đặt thêm 30 cái hôm nay/, undefined, { timeout: 15000 })).toBeInTheDocument();
  fireEvent.click(tried.getByRole("button", { name: "Dùng số lượng đề xuất (24 cái)" }));
  expect(qtyInput).toHaveValue(24);
  expect(todo.getByText(/^Nếu đặt 24 cái hôm nay/)).toBeInTheDocument();

  fireEvent.click(dialog.getByRole("tab", { name: "Dự báo bán hàng" }));
  const outlook = within(await dialog.findByRole("region", { name: "Dự báo bán hàng" }));
  expect(sentence(dialog.getByRole("region", { name: "Dự báo bán hàng" }), ".fc-change")).toBe("Gần bằng mức bán ngày thường trong 28 ngày.");
  // A first-time reader can open what the usual level is right where the sentence names it.
  const usualHelp = outlook.getByRole("button", { name: "Giải thích: Mức bán ngày thường" });
  fireEvent.click(usualHelp);
  expect(outlook.getByRole("region", { name: "Giải thích: Mức bán ngày thường" })).toHaveTextContent(/dựa trên mức bán quen thuộc của mặt hàng, khi không có khuyến mãi và có đủ hàng/);
  fireEvent.click(usualHelp);
  expect(outlook.queryByRole("region", { name: "Giải thích: Mức bán ngày thường" })).not.toBeInTheDocument();
  expect(outlook.getByText((_, element) => element?.tagName === "P" && element.textContent === "Số lượng bán có thể dao động trong khoảng 39–75 cái, nếu có đủ hàng để bán.")).toBeInTheDocument();
  expect(outlook.getByText("Dự báo đã tính đến lịch nghỉ của cửa hàng: 15–18/12.")).toBeInTheDocument();
  const factors = within(dialog.getByRole("list", { name: "Yếu tố ảnh hưởng chính" }));
  expect(factors.getAllByRole("listitem").filter((item) => item.classList.contains("fc-effect")).map((item) => item.querySelector(".fc-effect-head")?.textContent)).toEqual(["Lịch nghỉ của cửa hàng−16%"]);
  expect(factors.getByText("Cửa hàng nghỉ 15–18/12, không tính số bán những ngày này.")).toBeInTheDocument();
  const trust = within(dialog.getByRole("region", { name: "Chất lượng dự báo" }));
  expect(trust.getByText("Cần theo dõi thêm")).toHaveClass("td-badge");
  // Four weeks of six: worth watching, and said to be only a hint, though the error is small.
  expect(trust.getByText(/^Kiểm tra 4 tuần/)).toHaveClass("fc-check-period");
  expect(trust.getByText(/^Tỷ lệ sai số khoảng/)).toHaveTextContent("Tỷ lệ sai số khoảng 9% so với số bán thực tế. Tổng lượng dự báo cao hơn số bán thực tế khoảng 9%.");
  expect(trust.getByText("Kết quả mới được kiểm tra trên 4 tuần nên chỉ mang tính tham khảo.")).toBeInTheDocument();
  expect(trust.getByRole("article", { name: "Xu hướng sai lệch (Bias)" })).toHaveTextContent("Tổng lượng dự báo cao hơn tổng số bán thực tế khoảng 9%. Cần lưu ý nguy cơ dự báo thừa nếu tình trạng này tiếp diễn.");

  const table = within(await openBlock(dialog, "Dự báo bán hàng").findByRole("table", { name: "Số lượng bán dự kiến theo từng kỳ" }));
  expect(table.getAllByRole("row").slice(1).map((row) => [row.querySelector("th")?.textContent, row.querySelector("strong")?.textContent, row.querySelectorAll("td")[1].textContent])).toEqual([
    ["7 ngày tới04–10/12", "20 cái", "11–28 cái"], ["14 ngày tới04–17/12 · gồm 3 ngày nghỉ", "31,6 cái", "20–42 cái"], ["28 ngày tới04–31/12 · gồm 4 ngày nghỉ", "60,6 cái", "39–75 cái"],
  ]);
  // The second layer: the method with its reason (no "Lý do lựa chọn" label), and no "Vì sao dự báo như vậy" repeating the
  // range, the factors and the check said elsewhere.
  const explain = openBlock(dialog, "Yếu tố ảnh hưởng đến dự báo");
  expect(explain.queryByText("Lý do lựa chọn")).not.toBeInTheDocument();
  expect(explain.getByRole("link", { name: "Tìm hiểu phương pháp dự báo" })).toHaveAttribute("href", "/app/forecast-guide#mo-hinh");
  expect(explain.queryByRole("region", { name: "Vì sao dự báo như vậy" })).not.toBeInTheDocument();
  expect(explain.queryByText(/Tết Nguyên đán/)).not.toBeInTheDocument();
  expect(dialog.queryByText(/dùng mức bán trung bình sẽ lệch/)).not.toBeInTheDocument();
});

it("keeps the three grounds when the forecast and the live supply are missing, and says how far each can be trusted", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [stockout] });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const reasons = within(dialog.getByRole("list", { name: "Các căn cứ" }));
  expect(await reasons.findByText("Chưa cập nhật")).toBeInTheDocument();
  expect(reasons.getByText("Có thể đã thay đổi")).toBeInTheDocument();
  expect(reasons.getAllByRole("listitem")).toHaveLength(3);
  expect(block(dialog, "Đề xuất nhập hàng").getByText(/Chưa đủ thông tin để gợi ý nhập hàng/)).toBeInTheDocument();
  expect(dialog.queryByText(/Vì sao dự báo như vậy/)).not.toBeInTheDocument();
  expect(await openBlock(dialog, "Tình hình tồn kho").findByText(/Chưa vẽ được tồn kho dự kiến vì mặt hàng chưa có số liệu bán gần đây hoặc chưa có dự báo/)).toBeInTheDocument();
});

it("keeps the rest of the evidence when the stock projection cannot be read", async () => {
  mocks.api.stockProjection.mockRejectedValue(new Error("Không tải được"));
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await openBlock(dialog, "Tình hình tồn kho").findByText(/Chưa tính được tồn kho dự kiến lúc này/)).toBeInTheDocument();
  expect(dialog.getByRole("region", { name: "Căn cứ cảnh báo" })).toBeInTheDocument();
  expect(dialog.queryByRole("img", { name: /Biểu đồ tồn kho dự kiến/ })).not.toBeInTheDocument();
});

it("shows a covered alert as resolved, with the orders that cover it and nothing to order", async () => {
  const order = { poId: "po-2", poCode: "PO-2", qty: 40, arrivalDate: "2026-12-04", overdue: false };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView({ state: "COVERED", coveredBy: "ORDER", severity: null, onOrder: 40, incoming: [order] }) }] });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(sentence(await dialog.findByRole("region", { name: "Tình hình tồn kho" }), ".sb-lead")).toBe("Hàng trong kho và 40 cái đang về dự kiến đủ đáp ứng nhu cầu bán hàng trong thời gian tới.");
  expect(block(dialog, "Đề xuất nhập hàng").getByText(/Chưa cần nhập thêm hàng/)).toBeInTheDocument();
  // The orders are told once, in "Tình hình nhập hàng", not again behind "Đề xuất nhập hàng".
  const action = openBlock(dialog, "Đề xuất nhập hàng");
  expect(action.queryByText(/PO-2: 40/)).not.toBeInTheDocument();
  expect(action.getByText("Hiện chưa cần đặt thêm nên không có phép tính số lượng nhập.")).toBeInTheDocument();
  expect(block(dialog, "Tình hình nhập hàng").getAllByText("PO-2").length).toBeGreaterThan(0);
  expect(dialog.getAllByText(/Tồn kho và đơn đang về cập nhật lúc/)).toHaveLength(1);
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

it("splits the evidence into two tabs that move with the arrow keys, and builds the forecast tab only once it is opened", async () => {
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const alertTab = dialog.getByRole("tab", { name: "Cảnh báo & xử lý" });
  const forecastTab = dialog.getByRole("tab", { name: "Dự báo bán hàng" });
  expect(alertTab).toHaveAttribute("aria-selected", "true");
  expect(alertTab).toHaveAttribute("tabindex", "0");
  expect(forecastTab).toHaveAttribute("tabindex", "-1");
  expect(document.getElementById(forecastTab.getAttribute("aria-controls")!)).not.toBeVisible();
  await dialog.findByRole("region", { name: "Tình hình tồn kho" });
  expect(mocks.api.forecastHistory).not.toHaveBeenCalled();

  alertTab.focus();
  fireEvent.keyDown(alertTab, { key: "ArrowRight" });
  expect(forecastTab).toHaveAttribute("aria-selected", "true");
  expect(forecastTab).toHaveFocus();
  expect(document.getElementById(alertTab.getAttribute("aria-controls")!)).not.toBeVisible();
  await waitFor(() => expect(mocks.api.forecastHistory).toHaveBeenCalledTimes(1));

  fireEvent.keyDown(forecastTab, { key: "Home" });
  expect(alertTab).toHaveFocus();
  fireEvent.keyDown(alertTab, { key: "ArrowLeft" }); // wraps round to the last tab
  expect(dialog.getByRole("tab", { name: "Điều chỉnh theo cửa hàng" })).toHaveAttribute("aria-selected", "true");
  // The forecast was read once for all tabs, and coming back does not read the history again.
  fireEvent.click(alertTab);
  fireEvent.click(forecastTab);
  expect(mocks.api.forecast).toHaveBeenCalledTimes(1);
  expect(mocks.api.forecastHistory).toHaveBeenCalledTimes(1);
});

it("still shows the alert when no forecast exists for the product", async () => {
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await within(dialog.getByRole("list", { name: "Các căn cứ" })).findByText("Chưa cập nhật")).toBeInTheDocument();
  expect(block(dialog, "Tình hình tồn kho").getByText("10 cái")).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("tab", { name: "Dự báo bán hàng" }));
  expect(await dialog.findByText("Chưa có dự báo bán hàng cho mặt hàng này.")).toBeInTheDocument();
  const trust = within(dialog.getByRole("region", { name: "Chất lượng dự báo" }));
  expect(trust.getByText("Chưa có dự báo")).toHaveClass("td-badge");
  expect(trust.getByText("Chưa có dự báo cho mặt hàng này nên chưa thể đánh giá.")).toBeInTheDocument();
  expect(dialog.getByText("Chưa có dự báo để giải thích.")).toBeInTheDocument();
  expect(dialog.getByText("Chưa có thông tin kỹ thuật vì mặt hàng này chưa có dự báo.")).toBeInTheDocument();
});

const declining: Insight = {
  ...stockout, id: "drop", type: "DECLINING_SALES", reasonCode: "DECLINE_POSSIBLY_STOCKOUT", suggestedAction: "INVESTIGATE", valueAtRisk: null,
  metrics: { periodDays: 14, recentUnits: 20, previousUnits: 42, dropPct: 52.4, stockAvailable: 0, possibleStockoutBias: true },
  productName: "Quần thử", sku: "DEMO-Q", variantId: "variant-3", supply: null,
};
const dropHistory = {
  asOf: "2026-12-02", stockAvailable: 0, ageDays: 120, daysSinceLastSale: 2, incoming: [], promotions: [] as Array<Record<string, unknown>>,
  days: Array.from({ length: 60 }, (_, index) => {
    const recent = index - 46;
    return {
      day: new Date(Date.parse("2026-10-04T00:00:00Z") + index * 86_400_000).toISOString().slice(0, 10),
      units: index < 32 ? 1 : index < 46 ? 3 : recent < 8 ? 2 : recent < 12 ? 1 : 0, outOfStock: index >= 58,
    };
  }),
};
const endedSale = { id: "sale", name: "Sale cuối tuần", discountType: "PERCENTAGE", discountValue: 15, scope: "STORE", categoryNames: [], productCount: 0, startsOn: "2026-11-07", endsOn: "2026-11-10", state: "ENDED", usageLimitReached: false };
const inStock = { ...dropHistory, stockAvailable: 8, days: dropHistory.days.map((day) => ({ ...day, outOfStock: false })) };
const salesLink = (variant: string) => `/app/sales-results?tab=products&from=${dayFromToday(-14)}&to=${dayFromToday(-1)}&variant=${variant}`;

it("shows a falling-sales card as one conclusion, the two periods as bars and the main button, with no repeated figures", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [declining] });
  renderPage();
  const card = within((await screen.findByRole("heading", { name: "Số lượng bán giảm", level: 3 })).closest("article")!);
  expect(card.getByText("14 ngày gần đây bán 20, so với 42 ở kỳ trước (giảm 52,4%).")).toBeInTheDocument();
  const bars = within(card.getByRole("group", { name: /Số bán 14 ngày gần đây so với 14 ngày trước đó/ }));
  expect(bars.getByText("20")).toBeInTheDocument();
  expect(bars.getByText("42")).toBeInTheDocument();
  expect(card.getByText("Việc hết hàng có thể ảnh hưởng đến kết quả này.")).toBeInTheDocument();
  expect(card.queryByText("Kỳ này")).not.toBeInTheDocument();
  expect(card.queryByText(/Nên cân nhắc/)).not.toBeInTheDocument();
  expect(card.getAllByRole("link")).toHaveLength(1);
  expect(card.getByRole("link", { name: "Xem phân tích bán hàng Quần thử" })).toHaveAttribute("href", salesLink("variant-3"));
});

it("reads a falling-sales alert in order: conclusion, what may explain it, the days drawn, then what to look at", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [declining] });
  mocks.api.salesHistory.mockResolvedValue({ history: { ...dropHistory, promotions: [endedSale] } });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByRole("img", { name: /Biểu đồ số bán từng ngày hai kỳ\. Kỳ trước \(05\/11–18\/11\) bán 42\. Kỳ này \(19\/11–02\/12\) bán 20, giảm 52,4%\./ }, { timeout: 15000 })).toBeInTheDocument();
  expect(mocks.api.salesHistory).toHaveBeenCalledWith("drop");
  const headings = dialog.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent);
  expect(headings).toEqual(["Số lượng bán giảm", "Ba căn cứ", "Số bán từng ngày", "Nên xem gì tiếp theo", "Dự báo bán hàng"]);
  expect(within(dialog.getByRole("article", { name: "Hai kỳ so sánh" })).getByText("Khớp cảnh báo")).toBeInTheDocument();
  expect(within(dialog.getByRole("article", { name: "Có hết hàng không?" })).getByText("Hết hàng 2/14 ngày kỳ này")).toBeInTheDocument();
  const promotion = within(dialog.getByRole("article", { name: "Đợt khuyến mãi vừa kết thúc?" }));
  expect(promotion.getByText("“Sale cuối tuần”: giảm 15%, toàn cửa hàng, từ 07/11 đến 10/11.")).toBeInTheDocument();
  expect(promotion.getByText("Có thể là lý do")).toBeInTheDocument();
  expect(dialog.getByText(/Nếu số bán giảm vì hết hàng/)).toBeInTheDocument();
  expect(dialog.getByText(/hệ thống chưa chứng minh được nguyên nhân/)).toBeInTheDocument();
  expect(dialog.getByRole("link", { name: "Xem phân tích bán hàng" })).toHaveAttribute("href", salesLink("variant-3"));
  expect(dialog.getByRole("link", { name: "Xem gợi ý nhập" })).toHaveAttribute("href", "/app/replenishment?variant=variant-3");
  // out of stock now: a promotion would not help, so none is suggested
  expect(dialog.queryByRole("link", { name: "Thử giảm giá" })).not.toBeInTheDocument();
  expect(dialog.queryByText(/Hiện chưa có khuyến mãi/)).not.toBeInTheDocument();
});

it("suggests a promotion as a second button when none is running and the product is in stock, with the sales analysis staying the main button", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...declining, reasonCode: "SALES_DROP", metrics: { ...declining.metrics, stockAvailable: 8, possibleStockoutBias: false } }] });
  mocks.api.salesHistory.mockResolvedValue({ history: inStock });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText("Hiện chưa có khuyến mãi cho sản phẩm này. Có thể cân nhắc tạo khuyến mãi để bán nhiều hơn.")).toBeInTheDocument();
  const section = within(dialog.getByRole("heading", { name: "Nên xem gì tiếp theo" }).closest("section")!);
  expect(section.getAllByRole("link").map((link) => link.textContent)).toEqual(["Xem phân tích bán hàng", "Thử giảm giá"]);
  expect(section.getByRole("link", { name: "Thử giảm giá" })).toHaveAttribute("href", "/app/scenarios?variant=variant-3");
  expect(within(dialog.getByRole("article", { name: "Đợt khuyến mãi vừa kết thúc?" })).getByText("Không thấy")).toBeInTheDocument();
});

it("only reports a promotion that is already running instead of suggesting another", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...declining, reasonCode: "SALES_DROP", metrics: { ...declining.metrics, stockAvailable: 8, possibleStockoutBias: false } }] });
  mocks.api.salesHistory.mockResolvedValue({ history: { ...inStock, promotions: [{ ...endedSale, name: "Áo mùa đông", state: "ACTIVE", startsOn: "2026-11-25", endsOn: "2026-12-10" }] } });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText("Đang có khuyến mãi “Áo mùa đông” đến 10/12.")).toBeInTheDocument();
  expect(dialog.queryByRole("link", { name: "Thử giảm giá" })).not.toBeInTheDocument();
});

it("keeps the stored figures and says so when the daily sales of a falling-sales alert cannot be read", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...declining, reasonCode: "SALES_DROP", metrics: { ...declining.metrics, stockAvailable: 8, possibleStockoutBias: false } }] });
  mocks.api.salesHistory.mockRejectedValue(new Error("Không tải được"));
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText(/Chưa đọc được số bán từng ngày lúc này/)).toBeInTheDocument();
  expect(within(dialog.getByRole("article", { name: "Hai kỳ so sánh" })).getByText("Kỳ này 20 · Kỳ trước 42")).toBeInTheDocument();
  expect(dialog.queryByRole("img", { name: /Biểu đồ số bán từng ngày/ })).not.toBeInTheDocument();
  expect(dialog.queryByRole("link", { name: "Xem gợi ý nhập" })).not.toBeInTheDocument();
});

const overstock: Insight = {
  ...stockout, id: "over", type: "OVERSTOCK", reasonCode: "EXCESS_DAYS_OF_COVER", suggestedAction: "STOP_REORDER", valueAtRisk: 4200000,
  metrics: { stockAvailable: 300, avgDaily30: 2, daysOfCover: 150, thresholdDays: 60, targetDays: 45, excessQty: 210, costPrice: 20000, possibleStockoutBias: false },
  productName: "Áo dư", sku: "DEMO-D", variantId: "variant-4", supply: null,
};
const slowFinding: Insight = {
  ...stockout, id: "slow-1", type: "SLOW_MOVING", severity: "MEDIUM", reasonCode: "LOW_SALES", suggestedAction: "CLEARANCE", valueAtRisk: 90000,
  metrics: { stockAvailable: 9, costPrice: 10000, sold30: 1, daysWithoutSale: 40, neverSold: false, ageDays: 120, noSaleDays: 30, maxUnitsInWindow: 2 },
  productName: "Mũ chậm", sku: "DEMO-M", variantId: "variant-5", supply: null,
};
const quietHistory = { ...dropHistory, stockAvailable: 9, days: dropHistory.days.map((day, index) => ({ ...day, units: index === 20 ? 1 : 0, outOfStock: false })) };
const onTheWay = { poId: "po-9", poCode: "PO-9", qty: 100, arrivalDate: "2026-12-10", overdue: false };

it("shows an excess-stock card as one conclusion, the cover against the reasonable level and one price-cut button", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [overstock] });
  renderPage();
  const card = within((await screen.findByRole("heading", { name: "Tồn kho quá nhiều", level: 3 })).closest("article")!);
  expect(card.getByText("Còn 300 sản phẩm, bán khoảng 2/ngày → đủ bán khoảng 150 ngày (ngưỡng báo 60 ngày). Dư khoảng 210 sản phẩm so với mức hợp lý 45 ngày bán.")).toBeInTheDocument();
  const bars = within(card.getByRole("group", { name: /Tồn đủ bán so với Mức hợp lý/ }));
  expect(bars.getByText("150 ngày")).toBeInTheDocument();
  expect(bars.getByText("Nhiều hơn mức hợp lý khoảng 105 ngày bán")).toBeInTheDocument();
  expect(card.queryByText(/Nên cân nhắc/)).not.toBeInTheDocument();
  expect(card.getAllByRole("link")).toHaveLength(1);
  expect(card.getByRole("link", { name: "Thử giảm giá Áo dư" })).toHaveAttribute("href", "/app/scenarios?variant=variant-4");
});

it("reads an excess-stock alert in order and tells the owner to stop ordering when goods are still on the way", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [overstock] });
  mocks.api.salesHistory.mockResolvedValue({ history: { ...dropHistory, stockAvailable: 300, incoming: [onTheWay], promotions: [] } });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByRole("img", { name: /Biểu đồ tồn kho dự kiến nếu bán đều\. Hiện còn 300 sản phẩm, bán khoảng 2\/ngày\./ }, { timeout: 15000 })).toBeInTheDocument();
  expect(mocks.api.salesHistory).toHaveBeenCalledWith("over");
  const headings = dialog.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent);
  expect(headings).toEqual(["Tồn kho quá nhiều", "Ba căn cứ", "Tồn kho nếu bán đều", "Nên làm gì tiếp theo", "Dự báo bán hàng"]);
  const dates = within(dialog.getByRole("list", { name: "Các mốc ngày" }));
  expect(dates.getByText("Hôm nay")).toBeInTheDocument();
  expect(dates.getByText("PO-9")).toBeInTheDocument();
  expect(dates.getByText("Về mức hợp lý")).toBeInTheDocument();
  expect(dates.getByText("Bán hết")).toBeInTheDocument();
  expect(dialog.getByText("Muốn về mức hợp lý trong 60 ngày cần bán khoảng 5,2 sản phẩm/ngày, gấp 2,6 lần hiện nay (2/ngày).")).toBeInTheDocument();
  expect(dialog.queryByText(/Giả định bán đều/)).not.toBeInTheDocument();
  expect(within(dialog.getByRole("article", { name: "Tồn và vốn" })).getByText("300 sản phẩm có thể bán")).toBeInTheDocument();
  expect(within(dialog.getByRole("article", { name: "Tốc độ bán" })).getByText("Khoảng 2 sản phẩm/ngày")).toBeInTheDocument();
  const incoming = within(dialog.getByRole("article", { name: "Hàng đang về" }));
  expect(incoming.getByText("1 đơn, 100 sản phẩm chưa về")).toBeInTheDocument();
  expect(incoming.getByText("Nên tạm dừng nhập")).toBeInTheDocument();
  expect(dialog.getByRole("status")).toHaveTextContent("Tạm dừng nhập thêm.");
  expect(dialog.getByText(/Hiện chưa có khuyến mãi cho sản phẩm này/)).toBeInTheDocument();
  const section = within(dialog.getByRole("heading", { name: "Nên làm gì tiếp theo" }).closest("section")!);
  expect(section.getAllByRole("link").map((link) => link.textContent)).toEqual(["Thử giảm giá", "Xem đơn PO-9"]);
  expect(section.getByRole("link", { name: "Xem đơn PO-9" })).toHaveAttribute("href", "/purchases/po-9");
});

it("shows a never-sold product with only its dates and no chart, asks to check it was offered, and keeps the price-cut button", async () => {
  const never: Insight = { ...slowFinding, reasonCode: "NO_SALES", metrics: { ...slowFinding.metrics, neverSold: true, sold30: 0, daysWithoutSale: 45, ageDays: 45, stockAvailable: 12 } };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [never] });
  mocks.api.salesHistory.mockResolvedValue({ history: { ...quietHistory, stockAvailable: 12, daysSinceLastSale: null, days: quietHistory.days.map((day) => ({ ...day, units: 0 })) } });
  renderPage();
  const card = within((await screen.findByRole("heading", { name: "Chưa ghi nhận lần bán", level: 3 })).closest("article")!);
  expect(card.getByText("Sản phẩm đã có trong hệ thống 45 ngày nhưng chưa ghi nhận lần bán nào. Còn 12 sản phẩm có thể bán.")).toBeInTheDocument();
  fireEvent.click(card.getByRole("button", { name: /Xem căn cứ/ }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText(/Kiểm tra sản phẩm đã được bán tại quầy/)).toBeInTheDocument();
  expect(dialog.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent)).toEqual(["Chưa ghi nhận lần bán", "Ba căn cứ", "Các mốc", "Nên làm gì tiếp theo", "Dự báo bán hàng"]);
  const dates = within(dialog.getByRole("list", { name: "Các mốc ngày" }));
  expect(dates.getByText("Có trong hệ thống")).toBeInTheDocument();
  expect(dates.getByText("Chưa bán sau 45 ngày")).toBeInTheDocument();
  expect(within(dialog.getByRole("article", { name: "Lịch sử bán" })).getByText("Chưa ghi nhận lần bán nào")).toBeInTheDocument();
  expect(dialog.queryByRole("img")).not.toBeInTheDocument();
  expect(dialog.getByRole("link", { name: "Thử giảm giá" })).toHaveAttribute("href", "/app/scenarios?variant=variant-5");
});

it("draws the last sale and the quiet days for a slow product, against the limit the alert used", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [slowFinding] });
  mocks.api.salesHistory.mockResolvedValue({ history: quietHistory });
  renderPage();
  const card = within((await screen.findByRole("heading", { name: "Bán chậm", level: 3 })).closest("article")!);
  expect(card.getByText("Đã 40 ngày chưa bán được (ngưỡng báo 30 ngày). 30 ngày gần nhất bán 1 sản phẩm. Còn 9 sản phẩm có thể bán.")).toBeInTheDocument();
  expect(card.getByText("Vượt ngưỡng báo 10 ngày")).toBeInTheDocument();
  fireEvent.click(card.getByRole("button", { name: /Xem căn cứ/ }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByRole("img", { name: /Lần bán gần nhất ngày 24\/10, đã 39 ngày chưa bán\./ }, { timeout: 15000 })).toBeInTheDocument();
  const dates = within(dialog.getByRole("list", { name: "Các mốc ngày" }));
  expect(dates.getByText("Lần bán gần nhất")).toBeInTheDocument();
  expect(dates.getByText("Bắt đầu bị báo")).toBeInTheDocument();
  expect(dates.getByText("Hôm nay")).toBeInTheDocument();
  expect(dialog.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent)).toEqual(["Bán chậm", "Ba căn cứ", "Số bán từng ngày", "Nên làm gì tiếp theo", "Dự báo bán hàng"]);
  expect(within(dialog.getByRole("article", { name: "Lần bán gần nhất" })).getByText("40 ngày chưa bán được")).toBeInTheDocument();
  expect(within(dialog.getByRole("article", { name: "Hàng đang về" })).getByText("Không có đơn nhập đang về")).toBeInTheDocument();
});

const riskLot: Insight = {
  ...expiring, lotItemId: "li-5", expirationDate: "2026-12-14", valueAtRisk: 400000,
  metrics: { lotQuantity: 60, daysToExpiry: 10, avgDaily30: 2, rateSource: "FORECAST", projectedSellableQty: 20, atRiskQty: 40, costPrice: 10000, stage: "CLEARANCE", discountDays: 90, clearanceDays: 30, sellDays: 0 },
};

// A lot still before its handling mark: it sells for 7 more days, then what is left is returned or quarantined.
const discountLot: Insight = { ...riskLot, metrics: { ...riskLot.metrics, stage: "DISCOUNT", discountDays: 7, clearanceDays: 3, sellDays: 7 } };

it("labels each lot alert with its stage and gives the advice of that stage", async () => {
  const plan: Insight = { ...riskLot, id: "plan", severity: "LOW", productName: "Kem dưỡng", metrics: { ...riskLot.metrics, daysToExpiry: 150, stage: "PLAN", atRiskQty: 40 } };
  const discount: Insight = { ...riskLot, id: "disc", severity: "MEDIUM", productName: "Sữa rửa mặt", metrics: { ...riskLot.metrics, daysToExpiry: 60, stage: "DISCOUNT", sellDays: 30 } };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 3, items: [riskLot, discount, plan] });
  mocks.api.salesHistory.mockResolvedValue({ history: dropHistory });
  renderPage();
  const cards = await screen.findAllByRole("article");
  expect(cards.map((card) => within(card).queryByText(/^(Lên kế hoạch|Nên giảm giá|Đến mốc xử lý|Cần xử lý)$/)?.textContent)).toEqual(["Đến mốc xử lý", "Nên giảm giá", "Lên kế hoạch"]);
  fireEvent.click(within(cards[2]).getByRole("button", { name: /Xem căn cứ/ }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("Lên kế hoạch")).toBeInTheDocument();
  expect(await dialog.findByText(/ngừng nhập thêm sản phẩm này/)).toBeInTheDocument();
  expect(dialog.queryByText(/Nên giảm giá ngay/)).not.toBeInTheDocument();
});

it("tells the owner a lot at its handling mark that the supplier does not take back must be quarantined", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...riskLot, metrics: { ...riskLot.metrics, returnable: false, returnSource: "RECEIPT", supplierName: "NCC A", receiptId: "r-1" } }] });
  mocks.api.salesHistory.mockResolvedValue({ history: dropHistory });
  renderPage();
  const card = within((await screen.findByRole("heading", { name: "Đã đến mốc xử lý: cách ly lô", level: 3 })).closest("article")!);
  const terms = within(card.getByRole("note", { name: "Đổi trả với nhà cung cấp" }));
  expect(terms.getByText("Đã đến mốc xử lý (14/11): cách ly lô")).toBeInTheDocument();
  expect(terms.getByText("Nhà cung cấp NCC A không nhận trả hàng cận date (theo phiếu nhập của lô), nên phần còn lại sẽ cách ly và hủy khi hết hạn.")).toBeInTheDocument();
  expect(terms.getByRole("link", { name: "Xem hoặc sửa điều kiện đổi trả" })).toHaveAttribute("href", "/purchases/receipts/r-1");
  expect(card.getByText(/Đã đến mốc xử lý \(còn 30 ngày trở xuống\): ngừng bán và cách ly lô, hủy khi hết hạn\./)).toBeInTheDocument();
  expect(card.getByRole("link", { name: "Cách ly lô Sữa thử" })).toHaveAttribute("href", "/inventory/lots?focus=li-5");
  fireEvent.click(card.getByRole("button", { name: /Xem căn cứ/ }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText(/Ngừng bán và cách ly lô này/)).toBeInTheDocument();
  expect(dialog.queryByRole("heading", { name: "Các mốc đến ngày hết hạn" })).not.toBeInTheDocument();
  const section = within(dialog.getByRole("heading", { name: "Nên làm gì tiếp theo" }).closest("section")!);
  expect(section.getAllByRole("link").map((link) => link.textContent)).toEqual(["Cách ly lô"]);
  expect(dialog.getByRole("link", { name: "Xem hoặc sửa điều kiện đổi trả" })).toHaveAttribute("href", "/purchases/receipts/r-1");
});

it("sends the owner to a prefilled supplier return when the lot was bought returnable", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...riskLot, metrics: { ...riskLot.metrics, returnable: true, refundPct: 60, returnSource: "CATALOG", supplierName: "NCC A" } }] });
  mocks.api.salesHistory.mockResolvedValue({ history: dropHistory });
  renderPage();
  const card = within((await screen.findByRole("heading", { name: "Đã đến mốc xử lý: trả nhà cung cấp", level: 3 })).closest("article")!);
  expect(card.getByText("Nhà cung cấp NCC A nhận trả hàng cận date, hoàn 60% giá vốn (theo điều kiện trong danh mục của nhà cung cấp).")).toBeInTheDocument();
  expect(card.getByText(/ngừng bán và trả nhà cung cấp \(hoàn 60% giá vốn\)\./)).toBeInTheDocument();
  expect(card.getByRole("link", { name: "Lập phiếu trả nhà cung cấp Sữa thử" })).toHaveAttribute("href", "/purchases/returns?lotItemId=li-5");
});

it("shows an expiring lot as one conclusion with the days, the bars and the price-cut button", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [discountLot] });
  renderPage();
  const card = within((await screen.findByRole("heading", { name: "Có thể không bán hết trước mốc xử lý", level: 3 })).closest("article")!);
  expect(card.getByText("Lô L1 hết hạn ngày 14/12/2026 (còn 10 ngày), còn 60 sản phẩm. Bán khoảng 2/ngày thì đến mốc xử lý chỉ bán được khoảng 20, còn khoảng 40 sẽ phải cách ly lô, hủy khi hết hạn (chưa khai điều kiện đổi trả với nhà cung cấp).")).toBeInTheDocument();
  expect(card.getByRole("group", { name: /Còn đến mốc xử lý so với Cần để bán hết lô/ })).toBeInTheDocument();
  expect(card.queryByText(/Nên cân nhắc/)).not.toBeInTheDocument();
  // No terms were stated for the lot, so the card says it will be quarantined and asks for the terms.
  const terms = within(card.getByRole("note", { name: "Đổi trả với nhà cung cấp" }));
  expect(terms.getByText("Tại mốc xử lý (11/12): cách ly lô")).toBeInTheDocument();
  expect(terms.getByText(/Chưa khai điều kiện đổi trả cận date với nhà cung cấp/)).toBeInTheDocument();
  expect(terms.getByRole("link", { name: "Khai điều kiện đổi trả" })).toHaveAttribute("href", "/purchases/suppliers");
  expect(card.getAllByRole("link")).toHaveLength(2);
  expect(card.getByRole("link", { name: "Mô phỏng khuyến mãi Sữa thử" })).toHaveAttribute("href", "/app/scenarios?lot=li-5");
});

it("tells the owner when the lot already has a promotion and offers to see it instead of creating another", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [discountLot] });
  mocks.api.salesHistory.mockResolvedValue({ history: { ...dropHistory, promotions: [
    { ...endedSale, id: "lot-promo", name: "Giảm lô L1", scope: "LOT", discountValue: 30, state: "ACTIVE", startsOn: "2026-12-01", endsOn: "2026-12-12", lotItemId: "li-5" },
    { ...endedSale, id: "other-lot", name: "Lô khác", scope: "LOT", state: "ACTIVE", startsOn: "2026-12-01", endsOn: "2026-12-12", lotItemId: "li-99" },
  ] } });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText(/Lô này đang có khuyến mãi “Giảm lô L1” giảm 30% đến 12\/12/)).toBeInTheDocument();
  const section = within(dialog.getByRole("heading", { name: "Nên làm gì tiếp theo" }).closest("section")!);
  expect(section.getAllByRole("link").map((link) => link.textContent)).toEqual(["Xem khuyến mãi của lô", "Xem lô hàng"]);
  expect(dialog.queryByRole("link", { name: "Tạo khuyến mãi cho lô" })).not.toBeInTheDocument();
});

it("reads an expiring lot in order, draws what is left until the handling mark and mentions a promotion that already runs", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [discountLot] });
  mocks.api.salesHistory.mockResolvedValue({ history: { ...dropHistory, promotions: [{ ...endedSale, name: "Sữa mùa hè", state: "ACTIVE", startsOn: "2026-12-01", endsOn: "2026-12-12" }] } });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByRole("img", { name: /Biểu đồ số lượng còn lại của lô đến ngày hết hạn\. Lô còn 60 sản phẩm, hết hạn ngày 14\/12\./ }, { timeout: 15000 })).toBeInTheDocument();
  expect(dialog.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent)).toEqual(["Có thể không bán hết trước mốc xử lý", "Ba căn cứ", "Các mốc đến ngày hết hạn", "Nên làm gì tiếp theo", "Dự báo bán hàng"]);
  const dates = within(dialog.getByRole("list", { name: "Các mốc ngày" }));
  expect(dates.getByText("Hôm nay")).toBeInTheDocument();
  expect(dates.getByText("Hết hạn")).toBeInTheDocument();
  expect(dates.getByText("Mốc xử lý")).toBeInTheDocument();
  expect(dates.getAllByText("Còn khoảng 40")).toHaveLength(2);
  expect(within(dialog.getByRole("article", { name: "Tốc độ bán" })).getByText("Khoảng 2 sản phẩm/ngày")).toBeInTheDocument();
  expect(within(dialog.getByRole("article", { name: "Tốc độ bán" })).getByText("Để bán hết lô trước mốc xử lý cần khoảng 8,6 sản phẩm/ngày.")).toBeInTheDocument();
  expect(within(dialog.getByRole("article", { name: "Dự kiến tại mốc xử lý" })).getByText("Còn khoảng 40 sản phẩm chưa bán")).toBeInTheDocument();
  expect(await dialog.findByText(/Đang có khuyến mãi “Sữa mùa hè” đến 12\/12/)).toBeInTheDocument();
  expect(dialog.getByText(/từ mốc xử lý cửa hàng ngừng bán lô này/)).toBeInTheDocument();
  const section = within(dialog.getByRole("heading", { name: "Nên làm gì tiếp theo" }).closest("section")!);
  expect(section.getAllByRole("link").map((link) => link.textContent)).toEqual(["Mô phỏng khuyến mãi", "Xem lô hàng"]);
  expect(section.queryByRole("link", { name: "Tạo khuyến mãi cho lô" })).not.toBeInTheDocument();
  expect(section.getByRole("link", { name: "Xem lô hàng" })).toHaveAttribute("href", "/inventory/lots?focus=li-5");
});

it("says there is no demand for a lot that nothing is expected to sell, instead of drawing a flat chart", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...discountLot, reasonCode: "NO_DEMAND_BEFORE_EXPIRY", metrics: { ...discountLot.metrics, avgDaily30: 0, projectedSellableQty: 0, atRiskQty: 60 } }] });
  mocks.api.salesHistory.mockResolvedValue({ history: dropHistory });
  renderPage();
  const card = within((await screen.findByRole("heading", { name: "Có thể không bán hết trước mốc xử lý", level: 3 })).closest("article")!);
  expect(card.getByText(/Gần đây chưa có nhu cầu bán, khoảng 60 sẽ phải cách ly lô, hủy khi hết hạn/)).toBeInTheDocument();
  fireEvent.click(card.getByRole("button", { name: /Xem căn cứ/ }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText(/chưa vẽ được biểu đồ/)).toBeInTheDocument();
  expect(within(dialog.getByRole("article", { name: "Tốc độ bán" })).getByText("Gần đây chưa có nhu cầu bán")).toBeInTheDocument();
  expect(dialog.queryByRole("img", { name: /Biểu đồ số lượng còn lại/ })).not.toBeInTheDocument();
});

it("shows an expired lot with its days counted from today, no chart and the lot as the only button, and reads nothing extra", async () => {
  const expired: Insight = { ...riskLot, reasonCode: "EXPIRED_IN_STOCK", severity: "CRITICAL", expirationDate: dayFromToday(-5), metrics: { lotQuantity: 3, daysToExpiry: -2, costPrice: 10000 } };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [expired] });
  renderPage();
  const card = within((await screen.findByRole("heading", { name: "Đã hết hạn nhưng còn tồn", level: 3 })).closest("article")!);
  expect(card.getByText(/đã hết hạn ngày .* \(quá 5 ngày\), còn 3 sản phẩm trong kho\./)).toBeInTheDocument();
  expect(card.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/inventory/lots?focus=li-5"]);
  fireEvent.click(card.getByRole("button", { name: /Xem căn cứ/ }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText(/Ngừng bán lô này/)).toBeInTheDocument();
  expect(dialog.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent)).toEqual(["Đã hết hạn nhưng còn tồn", "Ba căn cứ", "Nên làm gì tiếp theo", "Dự báo bán hàng"]);
  expect(within(dialog.getByRole("article", { name: "Vốn đang giữ" })).getByText(/30\.000/)).toBeInTheDocument();
  expect(dialog.queryByRole("img")).not.toBeInTheDocument();
  expect(mocks.api.salesHistory).not.toHaveBeenCalled();
});

it("lets the owner change the thresholds of the product from the alert, and says when the product has its own", async () => {
  const own: Insight = { ...riskLot, metrics: { ...riskLot.metrics, customThresholds: true, planDays: 60, discountDays: 30, clearanceDays: 14 } };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [own] });
  mocks.api.skuThreshold.mockResolvedValue({
    variantId: "variant-2", sku: "DEMO-B", productName: "Sữa thử", override: { planDays: 60, discountDays: 30, clearanceDays: 14 }, effective: { planDays: 60, discountDays: 30, clearanceDays: 14 },
    defaults: { planDays: 180, discountDays: 90, clearanceDays: 30 }, limits: { planDays: { min: 30, max: 365 }, discountDays: { min: 15, max: 364 }, clearanceDays: { min: 8, max: 120 } }, updatedAt: null,
  });
  mocks.api.salesHistory.mockResolvedValue({ history: dropHistory });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("Sản phẩm này dùng mốc riêng: lên kế hoạch ≤60 ngày · giảm giá ≤30 · xử lý ≤14.")).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Chỉnh mốc cho sản phẩm này" }));
  expect(await dialog.findByLabelText("Mốc xử lý khi còn")).toHaveValue("14");
  expect(mocks.api.skuThreshold).toHaveBeenCalledWith("variant-2");
});

it("does not offer to change a product's thresholds to someone who cannot manage the alerts", async () => {
  mocks.permissions = new Set(["analytics.read"]);
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [riskLot] });
  mocks.api.salesHistory.mockResolvedValue({ history: dropHistory });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  await dialog.findByRole("heading", { name: "Nên làm gì tiếp theo" });
  expect(dialog.queryByRole("button", { name: "Chỉnh mốc cho sản phẩm này" })).not.toBeInTheDocument();
});

it("sends someone without analytics or lot permission back to the start page without loading anything", () => {
  mocks.permissions = new Set();
  renderPage();
  expect(screen.getByTestId("where")).toHaveTextContent(/^\/app$/);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading")).not.toBeInTheDocument();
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

  expect(await screen.findByRole("heading", { name: "Lô hàng cận date và hết hạn cần xử lý", level: 1 })).toBeInTheDocument();
  expect(await screen.findByText(/Có 1 lô đã hết hạn còn tồn, 1 lô không còn được bán\. 1 lô đã lập phiếu hủy, đang chờ chủ cửa hàng duyệt\./)).toBeInTheDocument();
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
  expect(await screen.findByText("Không có lô hàng nào đã hết hạn hoặc đến mốc cận date cần xử lý.")).toBeInTheDocument();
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
  expect(screen.queryByRole("heading", { name: "Lô hàng cần xử lý" })).not.toBeInTheDocument();
  expect(mocks.scrap.getLotAttention).not.toHaveBeenCalled();
});

it("tells staff when the lots cannot be loaded", async () => {
  mocks.permissions = new Set(["inventory.lot.read"]);
  mocks.scrap.getLotAttention.mockRejectedValue(new Error("Không tải được"));
  renderPage();
  expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được");
});

it("shows how past forecasts compared with sales, and the correction they led to, on an alert of a product that has them", async () => {
  mocks.api.forecastHistory.mockResolvedValue({ items: [
    { id: "h2", asOf: "2026-11-22", issuedAt: "", finishedAt: null, model: "LIGHTGBM_V2", modelVersion: "v", calibrationScale: 0.7,
      evaluations: [{ days: 7, start: "2026-11-23", end: "2026-11-29", predicted: 7, rawPredicted: 10, actual: 6, absoluteError: 1, status: "COMPARABLE", partialStart: false, stockoutDays: 0, unknownDays: 0 }] },
    { id: "h1", asOf: "2026-11-15", issuedAt: "", finishedAt: null, model: "LIGHTGBM_V2", modelVersion: "v", calibrationScale: 1,
      evaluations: [{ days: 7, start: "2026-11-16", end: "2026-11-22", predicted: 10, rawPredicted: 10, actual: 6, absoluteError: 4, status: "COMPARABLE", partialStart: false, stockoutDays: 0, unknownDays: 0 }] },
  ] });
  mocks.api.forecast.mockResolvedValue({
    asOf: "2026-11-29", stale: false, status: "OK",
    forecast: { model: "LIGHTGBM_V2", dailyRate: 1, totals: { d7: 7, d14: 14, d28: 28 }, wape: null, confidence: "MEDIUM", seriesDays: 56,
      details: { quantiles: null, drivers: [], events: [], selectionReason: "MODEL", backtest: null, warnings: [], correction: { scale: 0.7, reason: "APPLIED", windows: 2, medianRatio: 0.6 } } },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: 1 })),
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("tab", { name: "Dự báo bán hàng" }));
  // The first layer gives the verdict from the weeks already compared; the table is behind the block's icon.
  const trust = within(await dialog.findByRole("region", { name: "Chất lượng dự báo" }));
  expect(await trust.findByText("Kiểm tra 2 tuần · 16/11–29/11/2026")).toHaveClass("fc-check-period");
  expect(trust.getByText(/^Mặt hàng bán trung bình/)).toHaveTextContent("Mặt hàng bán trung bình 6 cái mỗi tuần và dự báo lệch khoảng 2,5 cái mỗi tuần. Tổng lượng dự báo cao hơn số bán thực tế khoảng 42%.");
  // Six sold a week: the high rate is said to come from few sales, not only from a poor forecast.
  expect(trust.getByText(/^Do số bán ít/)).toHaveTextContent("chưa hẳn do dự báo kém");
  expect(trust.getByText("Kết quả mới được kiểm tra trên 2 tuần nên chỉ mang tính tham khảo.")).toBeInTheDocument();
  // The forecast tab only points to the correction; the card is in the tab of the shop's adjustments.
  const factors = within(dialog.getByRole("region", { name: "Yếu tố ảnh hưởng đến dự báo" }));
  expect(factors.getByRole("region", { name: "Điều chỉnh dự báo" })).toHaveTextContent("Điều chỉnh dự báoDự báo được tự điều chỉnh mức bán −30%.Xem phần điều chỉnh →");
  expect(factors.queryByText("Tự điều chỉnh mức bán")).not.toBeInTheDocument();
  const metrics = block(dialog, "Chất lượng dự báo");
  expect(trust.getByRole("article", { name: "Tỷ lệ sai số (WAPE)" })).toHaveTextContent("41,7%");
  expect(trust.getByRole("article", { name: "Mức lệch trung bình (MAE)" })).toHaveTextContent("2,5 cái/tuần");
  // The check names the product it was run on, and each measure opens what it is, what for and how.
  expect(metrics.getByText("Mặt hàng được kiểm tra").nextElementSibling).toHaveTextContent("Áo thử (DEMO-A)");
  expect(metrics.getByText(/^Kết quả này chỉ cho biết dự báo 7 ngày của riêng mặt hàng đang xem/)).toHaveTextContent("không phải đánh giá chức năng dự báo của cả cửa hàng");
  // Which days count is said in bold, and what makes a day count opens behind its icon.
  expect(metrics.getByText(/^Không tính những ngày hết hàng/, { selector: "strong" })).toBeInTheDocument();
  fireEvent.click(metrics.getByRole("button", { name: "Giải thích: Ngày đủ điều kiện" }));
  expect(metrics.getByRole("region", { name: "Giải thích: Ngày đủ điều kiện" })).toHaveTextContent(/cuối ngày mặt hàng vẫn còn hàng/);
  const why = metrics.getByRole("button", { name: "Giải thích: Tỷ lệ sai số (WAPE)" });
  fireEvent.click(why);
  expect(metrics.getByRole("region", { name: "Giải thích: Tỷ lệ sai số (WAPE)" })).toHaveTextContent(/tổng mức lệch 20 cái thì tỷ lệ sai số là 20%/);
  fireEvent.click(metrics.getByRole("button", { name: "Giải thích: Xu hướng sai lệch (Bias)" }));
  expect(metrics.queryByRole("region", { name: "Giải thích: Tỷ lệ sai số (WAPE)" })).not.toBeInTheDocument();
  expect(metrics.getByRole("region", { name: "Giải thích: Xu hướng sai lệch (Bias)" })).toHaveTextContent(/đánh giá nhu cầu quá cao/);
  const section = within(await dialog.findByRole("region", { name: "Đối chiếu dự báo với thực tế" }));
  expect(await section.findByText(/Dự báo hiện tại đã được điều chỉnh giảm khoảng 30% vì 2 tuần gần đây liên tiếp bán thấp hơn dự báo gốc/)).toBeInTheDocument();
  const table = within(section.getByRole("table", { name: /Dự báo 7 ngày và số thực bán của từng tuần/ }));
  expect(table.getAllByRole("row").slice(1).map((row) => [...row.querySelectorAll("th,td")].map((cell) => cell.textContent))).toEqual([
    ["16/11/2026 – 22/11/2026", "10", "6", "cao hơn 67%", ""],
    ["23/11/2026 – 29/11/2026", "7 (gốc 10)", "6", "cao hơn 17%", "Đã điều chỉnh −30%"],
  ]);
  expect(mocks.api.forecastHistory).toHaveBeenCalled();

  fireEvent.click(factors.getByRole("button", { name: "Xem phần điều chỉnh →" }));
  expect(dialog.getByRole("tab", { name: "Điều chỉnh theo cửa hàng" })).toHaveAttribute("aria-selected", "true");
  const applied = within(await dialog.findByRole("region", { name: "Điều chỉnh đang áp dụng" }));
  expect(applied.getByText(/^Tổng số lượng dự kiến bán trong 28 ngày tới/)).toHaveTextContent("Tổng số lượng dự kiến bán trong 28 ngày tới được điều chỉnh giảm 30% so với dự báo gốc.");
  expect(applied.getByText("Tự điều chỉnh mức bán").closest("li")).toHaveTextContent("Tự điều chỉnh mức bán−30%Số lượng bán thực tế thấp hơn dự báo trước đây trong 2 tuần gần đây.");
  expect(dialog.getByRole("link", { name: "Tìm hiểu cách hệ thống tự điều chỉnh" })).toHaveAttribute("href", "/app/forecast-guide#dieu-chinh");
});

it("lists, under the reliability cards, the past weeks they were scored on instead of the forecasts given, when the method was re-run", async () => {
  mocks.api.forecastHistory.mockResolvedValue({ items: [
    { id: "h1", asOf: "2026-11-15", issuedAt: "", finishedAt: null, model: "LIGHTGBM_V2", modelVersion: "v", calibrationScale: 1,
      evaluations: [{ days: 7, start: "2026-11-16", end: "2026-11-22", predicted: 10, rawPredicted: 10, actual: 6, absoluteError: 4, status: "COMPARABLE", partialStart: false, stockoutDays: 0, unknownDays: 0 }] },
  ] });
  mocks.api.forecast.mockResolvedValue({
    asOf: "2026-11-29", stale: false, status: "OK",
    forecast: { model: "LIGHTGBM_V2", dailyRate: 1, totals: { d7: 7, d14: 14, d28: 28 }, wape: null, confidence: "MEDIUM", seriesDays: 56,
      details: { quantiles: null, drivers: [], events: [], selectionReason: "MODEL", warnings: [],
        correction: { scale: 1, reason: "INCONSISTENT", windows: 2, medianRatio: 1, recent: 2, noise: { ratio: 1, low: 0.6, high: 1.6 },
          weeks: [{ from: "2026-11-20", to: "2026-11-26", days: 5, actual: 6, predicted: 4 }, { from: "2026-11-06", to: "2026-11-12", days: 7, actual: 4, predicted: 6 }],
          past: [
            { asOf: "2026-11-28", scale: 1.2, reason: "APPLIED", windows: 2, medianRatio: 1.3, recent: 2, noise: { ratio: 1.3, low: 0.8, high: 1.2 },
              weeks: [{ from: "2026-11-20", to: "2026-11-26", days: 5, actual: 6, predicted: 4 }, { from: "2026-11-13", to: "2026-11-19", days: 7, actual: 5, predicted: 4 }] },
            { asOf: "2026-11-21", scale: 1, reason: "NOT_ENOUGH_WINDOWS" },
          ] },
        backtest: { count: 2, model: { wape: 0.2, bias: 0 }, mean28: { wape: 0.3 }, served: { wape: 0.1, bias: 0 }, weeks: [
          { asOf: "2026-11-28", days: 5, actual: 10, model: 12, mean28: 9, weekday: 10, ses: 10, croston: 10, served: 11 },
          { asOf: "2026-11-21", actual: 10, model: 8, mean28: 9, weekday: 10, ses: 10, croston: 10, served: 9 },
        ] } } },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: 1 })),
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("tab", { name: "Dự báo bán hàng" }));
  await dialog.findByRole("region", { name: "Chất lượng dự báo" });
  const metrics = block(dialog, "Chất lượng dự báo");
  const section = within(metrics.getByRole("region", { name: "Kết quả kiểm tra từng tuần" }));
  const table = within(section.getByRole("table", { name: /Số thực bán, dự báo gốc và dự báo sau điều chỉnh của từng tuần được kiểm tra/ }));
  // Six columns: what sold first, each forecast with how it stood against it under it, then the change all together.
  expect(table.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Tuần kiểm tra", "Số ngày", "Thực bán", "Dự báo gốc", "Sau điều chỉnh", "Tổng mức điều chỉnh"]);
  const weekRows = [
    ["29/11–05/12Bắt đầu tự điều chỉnh mức bán", "5/7", "10", "12Cao hơn 20%", "11Cao hơn 10%", "−8%Tự điều chỉnh mức bán ×1,2Yếu tố của cửa hàng −24%Xem căn cứ"],
    ["22–28/11Đã điều chỉnh từ trước", "7/7", "10", "8Thấp hơn 20%", "9Thấp hơn 10%", "+13%Yếu tố của cửa hàng"], // an older forecast: whole weeks
  ];
  expect(section.getByText("Đơn vị số lượng: cái. Tỷ lệ phần trăm có thể được tính từ giá trị chưa làm tròn.")).toBeInTheDocument();
  expect(await section.findByRole("img", { name: "Biểu đồ so sánh dự báo gốc, dự báo sau điều chỉnh và số thực bán của 2 tuần được kiểm tra." })).toBeInTheDocument();
  expect(table.getAllByRole("row").slice(1).map((row) => [...row.querySelectorAll("th,td")].map((cell) => cell.textContent))).toEqual(weekRows);
  expect(metrics.getByText("Không tính những ngày hết hàng hoặc chưa rõ tồn kho. Chỉ kiểm tra những tuần có ít nhất 4 ngày đủ điều kiện.")).toBeInTheDocument();
  // The weeks show what the adjustments did, so the way on is to the adjustment tab.
  expect(section.queryByRole("link", { name: /lịch sử dự báo/ })).not.toBeInTheDocument();
  expect(section.getByRole("button", { name: "Xem phần điều chỉnh →" })).toBeInTheDocument();
  expect(metrics.queryByRole("region", { name: "Đối chiếu dự báo với thực tế" })).not.toBeInTheDocument();
  expect(metrics.queryByRole("region", { name: "Tự điều chỉnh mức bán" })).not.toBeInTheDocument();
  // Today's decision against its four conditions, the weeks it read and, behind the icon, how it works: in the adjustment tab.
  fireEvent.click(dialog.getByRole("tab", { name: "Điều chỉnh theo cửa hàng" }));
  await dialog.findByRole("region", { name: "Điều chỉnh đang áp dụng" });
  // Forecast adjustment = the level correction + the shop's factors: the tab opens on whether each is in use, said once.
  expect(dialog.getByLabelText("Trạng thái điều chỉnh dự báo")).toHaveTextContent("Tự điều chỉnh mức bán: Chưa áp dụng·Yếu tố của cửa hàng: Chưa áp dụng");
  expect(dialog.queryByRole("region", { name: "Mức bán của mặt hàng" })).not.toBeInTheDocument();
  // The same weeks, open in the adjustment tab, with from which week the forecast was adjusted.
  const weeksBlock = within(dialog.getByRole("region", { name: "Kết quả kiểm tra từng tuần" }));
  expect(weeksBlock.getByText(/^Dự báo đã được điều chỉnh từ trước tuần/)).toHaveTextContent("Dự báo đã được điều chỉnh từ trước tuần 22–28/11. Căn cứ điều chỉnh nằm ở các tuần trước đó.");
  expect(weeksBlock.getByText(/^Trên 2 tuần có điều chỉnh/)).toHaveTextContent("dự báo gốc lệch 20% so với số bán, sau điều chỉnh lệch 10%: sát thực tế hơn.");
  expect(within(weeksBlock.getByRole("table")).getAllByRole("row").slice(1).map((row) => [...row.querySelectorAll("th,td")].map((cell) => cell.textContent))).toEqual(weekRows);
  // A week's basis opens under it: its decision, the four conditions and the earlier weeks it read.
  fireEvent.click(weeksBlock.getByRole("button", { name: "Xem căn cứ" }));
  const basis = within(weeksBlock.getByRole("region", { name: "Căn cứ điều chỉnh tuần 29/11–05/12" }));
  expect(basis.getByText(/^Số bán trong các tuần trước liên tục cao hơn dự báo/)).toHaveTextContent("Dự báo tuần này được tăng thêm 20% (×1,2) theo mức bán của mặt hàng.");
  expect(basis.getByText("Tuần này dự báo được điều chỉnh theo mức bán của mặt hàng và các yếu tố của cửa hàng.")).toBeInTheDocument();
  expect(within(basis.getByRole("list", { name: "Điều kiện tự điều chỉnh" })).getAllByRole("listitem").map((item) => item.querySelector(".fc-check-state")?.textContent))
    .toEqual(["Đạt", "Đạt", "Đạt", "Đạt"]);
  expect(within(basis.getByRole("table")).getAllByRole("row").slice(1).map((row) => [...row.querySelectorAll("th,td")].map((cell) => cell.textContent))).toEqual([
    ["20–26/11", "5/7", "4", "6", "150% — Cao hơn 50%"], ["13–19/11", "7/7", "4", "5", "125% — Cao hơn 25%"],
  ]);
  fireEvent.click(weeksBlock.getByRole("button", { name: "Thu gọn" }));
  expect(weeksBlock.queryByRole("region", { name: /Căn cứ điều chỉnh tuần/ })).not.toBeInTheDocument();
  const level = within(openBlock(dialog, "Điều chỉnh đang áp dụng").getByRole("region", { name: "Tự điều chỉnh mức bán" }));
  expect(level.queryByText(/^Trạng thái trên là quyết định/)).not.toBeInTheDocument();
  expect(level.getByText("Xem điều kiện tự điều chỉnh mức bán")).toBeInTheDocument();
  expect(level.getByText(/^Các tuần gần đây có lúc bán nhiều hơn, có lúc bán ít hơn dự báo/)).toHaveTextContent("chưa điều chỉnh mức bán của mặt hàng.");
  expect(within(level.getByRole("list", { name: "Điều kiện tự điều chỉnh" })).getAllByRole("listitem").map((item) => item.querySelector(".fc-check-state")?.textContent))
    .toEqual(["Đạt", "Chưa đạt", "Chưa xét", "Chưa xét"]);
  const used = within(level.getByRole("table", { name: /Các tuần dùng để quyết định/ }));
  expect(used.getAllByRole("row").slice(1).map((row) => [...row.querySelectorAll("th,td")].map((cell) => cell.textContent))).toEqual([
    ["20/11/2026 – 26/11/2026xét chiều lệch", "5/7", "4", "6", "150%"],
    ["06/11/2026 – 12/11/2026xét chiều lệch", "7/7", "6", "4", "67%"],
  ]);
  fireEvent.click(level.getByRole("button", { name: "Giải thích: Tự điều chỉnh mức bán" }));
  expect(level.getByRole("region", { name: "Giải thích: Tự điều chỉnh mức bán" })).toHaveTextContent(/tránh thay đổi quá mạnh khi còn ít dữ liệu/);
});

it("goes from a related alert to its card in the list and highlights it; several related alerts are listed briefly, each with its own way", async () => {
  const signal = (id: string, type: Insight["type"]) => ({ id, type, severity: "HIGH", status: "OPEN", reasonCode: "R", suggestedAction: "CLEARANCE", metrics: {}, lotNumber: null, expirationDate: null, lastDetectedAt: "2026-11-30T00:00:00Z", current: true, dataAsOf: "2026-11-29", finishedAt: null });
  const outlook = (signals: ReturnType<typeof signal>[]) => ({
    state: "READY", latestRun: run, ruleFresh: true, forecastReady: true, warnings: [], hasSyntheticSku: false,
    summary: { totalSku: 1, byPriority: { CRITICAL: 0, HIGH: 1, MEDIUM: 0, LOW: 0 }, withoutCurrentPriority: 0 }, page: 1, pageSize: 1, total: 1,
    items: [{ variantId: "variant", sku: "DEMO-A", productName: "Áo thử", category: "Áo", priority: "HIGH", signals, replenishment: null }],
  });
  mocks.api.inventoryOutlook.mockResolvedValue(outlook([signal("alert", "STOCKOUT_RISK"), signal("lot", "EXPIRATION_RISK"), signal("slow", "SLOW_MOVING")]));
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  await dialog.findByRole("region", { name: "Cảnh báo liên quan" });
  const list = openBlock(dialog, "Cảnh báo liên quan");
  expect(list.getByRole("heading", { name: "Chi tiết cảnh báo" })).toBeInTheDocument();
  expect(list.getAllByRole("button", { name: "Đi đến cảnh báo →" })).toHaveLength(2);
  expect(list.queryByText(/Khuyến nghị:/)).not.toBeInTheDocument();

  // Going there closes the alert, shows the list the other one is in and points at its card.
  fireEvent.click(list.getAllByRole("button", { name: "Đi đến cảnh báo →" })[0]);
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await waitFor(() => expect(document.querySelector('[data-insight-id="lot"]')).toHaveClass("is-focused"));
  expect(document.querySelector('[data-insight-id="alert"]')).toBeNull();
});

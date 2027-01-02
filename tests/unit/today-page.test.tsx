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

const addDaysIso = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const dayFromToday = (days: number) => new Date(Date.parse(`${shopToday()}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const hiddenFor = (item: Insight, days: number): Insight => ({ ...item, hiddenUntil: dayFromToday(days), hideId: `hide-${item.id}` });

type Scope = ReturnType<typeof within>;
/** One question block of the alert's evidence, by its title. */
const block = (scope: Scope, title: string) => within(scope.getByRole("region", { name: title }));
/** Opens a row that leads to the next layer (its title, then what it shows) and returns its section. */
const openGuide = (scope: Scope, title: string) => {
  fireEvent.click(scope.getByRole("button", { name: new RegExp(`^${title.replace(/[?.*+()]/g, "\\$&")}`) }));
  return within(scope.getByRole("region", { name: title }));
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
  // No forecast for the product: the server answers 404.
  mocks.api.forecast.mockRejectedValue(Object.assign(new Error("Forecast not found."), { status: 404 }));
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
  expect(sentence(article, ".td-summary")).toBe("Hiện còn 10 cái trong kho. Dự kiến hết hàng ngày 06/12 nếu không đặt thêm. Đã tính hàng đang về. Hàng đang về chưa đủ đáp ứng số bán dự kiến. Cửa hàng có thể thiếu hàng khoảng 5 ngày, bỏ lỡ khoảng 1.000 đ doanh thu.");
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
  expect(card.getByRole("link", { name: "xử lý phần giao thiếu của đơn PO-8" })).toHaveAttribute("href", "/purchases/po-8");
  expect(sentence(screen.getByText("Áo thử").closest("article")!, ".td-close-hint")).toBe("Nếu nhà cung cấp xác nhận không giao phần còn lại, hãy xử lý phần giao thiếu của đơn PO-8 để hệ thống tính lại nhu cầu nhập.");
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
  expect(sentence(screen.getByText("Áo thử").closest("article")!, ".td-todo-line")).toBe("Đơn hàng về trễ Xác nhận lại ngày giao của đơn PO-7");
  expect(sentence(screen.getByText("Áo thử").closest("article")!, ".td-summary")).toMatch(/Đơn PO-7 đã quá ngày giao, kiểm tra lại với nhà cung cấp\.$/);
  expect(late.queryByRole("link", { name: /phần giao thiếu/ })).not.toBeInTheDocument();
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
  // Without a live read, the stock is the last analysis' figure and said so once.
  expect(what.getByText("Tồn kho theo lần cập nhật gần nhất")).toBeInTheDocument();
  expect(what.getByText("Số lượng tồn kho có thể đã thay đổi.")).toBeInTheDocument();
  expect(dialog.queryByRole("region", { name: "Căn cứ cảnh báo" })).not.toBeInTheDocument();
  const others = await dialog.findByRole("region", { name: "Cảnh báo khác của mặt hàng" });
  // One other alert: one line seen at once, nothing to open, no advice on the order.
  expect([...others.querySelectorAll(".oa-row")].map((row) => [row.querySelector(".oa-title")?.textContent, row.querySelector(".oa-facts")?.textContent, row.querySelector(".ai-sev")?.textContent])).toEqual([["Bán chậm", "12 ngày chưa ghi nhận số bán", "Thấp"]]);
  expect(within(others).queryByRole("button", { name: /Xem chi tiết|Xem thêm/ })).not.toBeInTheDocument();
  expect(within(others).getByRole("button", { name: "Đi đến cảnh báo bán chậm" })).toHaveTextContent("Đi đến cảnh báo →");
  expect(others).not.toHaveTextContent(/Nên cân nhắc|cảnh báo\*\*|có thêm/);
  expect(block(dialog, "Đề xuất nhập hàng").getByText(/đề xuất cân nhắc nhập 24 sản phẩm/)).toBeInTheDocument();
  expect(dialog.queryByText(/Cảnh báo lần đầu/)).not.toBeInTheDocument();
  // The basis, no pace per day and no label of the forecast; the projected stock is one row further down.
  const reason = openGuide(dialog, "Vì sao cần nhập hàng?");
  expect(await reason.findByRole("button", { name: /^Xem tồn kho có thể bán dự kiến/ })).toBeInTheDocument();
  // Without a live read there is no order of today to walk: no table of the waiting days.
  expect(reason.queryByRole("button", { name: /^Xem nhu cầu và lượng hàng trước khi nhận/ })).not.toBeInTheDocument();
  expect(reason.queryByText("3 cái/ngày")).not.toBeInTheDocument();
  expect(dialog.getByRole("region", { name: "Vì sao cần nhập hàng?" }).querySelector(".td-badge")).toBeNull();
  expect(openGuide(reason, "Xem tồn kho có thể bán dự kiến").getByText(/Cảnh báo lần đầu: 29\/11\/2026/)).toBeInTheDocument();
  expect(dialog.getByRole("button", { name: /^Vì sao cần nhập hàng\?/ })).toHaveAttribute("aria-expanded", "true");
  expect(dialog.queryByText("INTERNAL_MODEL")).not.toBeInTheDocument();
  expect(dialog.queryByText("technical formula")).not.toBeInTheDocument();
  expect(dialog.getAllByRole("link", { name: /nhập/i }).filter((link) => link.getAttribute("href")?.startsWith("/app/replenishment"))).toHaveLength(1);

  fireEvent.click(dialog.getByRole("button", { name: /^Xem chi tiết dự báo bán hàng/ }));
  expect(dialog.getByRole("tab", { name: "Dự báo bán hàng" })).toHaveAttribute("aria-selected", "true");
  // The 28 days lead, named as what is expected, the 7 and 14 in a line; the forecast started before today, so "kỳ", not "tới".
  const sales = block(dialog, "Dự báo bán hàng");
  const region = dialog.getByRole("region", { name: "Dự báo bán hàng" });
  expect(region.querySelector(".fs-label")).toHaveTextContent("Dự kiến bán trong kỳ 28 ngày · 30/11–27/12");
  expect(region.querySelector(".fs-figure")).toHaveTextContent("56 cái");
  expect(region.querySelector(".fs-short")).toHaveTextContent("7 ngày đầu: 14 cái·14 ngày đầu: 28 cái");
  // No range in the forecast: none is shown; no caption under the figure, no "if there is stock" line (the guide says it).
  expect(region.querySelector(".fs-range")).toBeNull();
  expect(region.querySelector(".fs-caption")).toBeNull();
  expect(sales.queryByText(/Nếu có đủ hàng để bán|nằm ngoài khoảng này/)).not.toBeInTheDocument();
  // Stock-out days are not known: what sold is shown under its own heading, with no verdict against it.
  expect(sales.queryByRole("region", { name: "Đối chiếu trong kỳ 28 ngày" })).not.toBeInTheDocument();
  expect(sales.getByRole("region", { name: "So với 28 ngày trước kỳ dự báo" }).textContent).toBe(
    "So với 28 ngày trước kỳ dự báoĐã bán 02/11–29/1127 cáiChưa đủ thông tin hết hàng để nhận xét theo số đã bán.",
  );
  // The old detail rows are gone; the chart is shown directly.
  expect(sales.queryByRole("button", { name: /^Xem số liệu chi tiết và đối chiếu|^Xem biểu đồ bán hàng/ })).not.toBeInTheDocument();
  expect(await sales.findByRole("img", { name: "Biểu đồ số lượng bán thực tế theo ngày, đơn vị cái." }, { timeout: 15000 })).toBeInTheDocument();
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
    forecast: { model: "SES", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 60, dailyRates: Array.from({ length: 28 }, (_, index) => 3 + (index % 2)) },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: 2 })),
  });
  mocks.api.stockProjection.mockResolvedValue({
    startDate: "2026-12-03", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
    projection: {
      basis: "FORECAST", stock: Array.from({ length: 28 }, (_, index) => Math.max(0, 10 - 3 * (index + 1))), demand: Array.from({ length: 28 }, (_, index) => 3 + (index % 2)),
      sellableStart: 10, writeOff: Array(28).fill(0),
      shortage: { periods: [{ fromOffset: 3, toOffset: 27, from: "2026-12-06", to: "2026-12-30", days: 25, units: 86 }], days: 25, units: 86, beyondHorizon: true },
      withOrder: { qty: 22, arrivalOffset: 5, stock: Array.from({ length: 28 }, (_, index) => (index < 5 ? Math.max(0, 10 - 3 * (index + 1)) : 22)) },
      arrivals: [], stockoutOffset: 3, safetyStock: 6, leadTimeDays: 5,
    },
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const reason = openGuide(dialog, "Vì sao cần nhập hàng?");
  await reason.findByLabelText("Nhu cầu và lượng hàng trước khi nhận");

  // No block of grounds of its own: each ground is where it is read. No order placed or done lately: no block of orders either.
  expect(dialog.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent)).toEqual(["Tình hình tồn kho"]);
  expect(mocks.api.forecast).toHaveBeenCalledTimes(1);
  expect(mocks.api.stockProjection).toHaveBeenCalledWith("alert");
  // The opening: what can be sold, compact; nothing on the way is not said; then the action with when to order and why.
  const opening = dialog.getByRole("region", { name: "Tình hình tồn kho" });
  expect(sentence(opening, ".od-headline")).toBe("10 cái có thể bán");
  expect(opening.querySelector(".ov-figures")).toBeNull();
  expect(within(opening).queryByText("Chưa có hàng đang về.")).not.toBeInTheDocument();
  expect(block(dialog, "Đề xuất nhập hàng").getByText("22 cái")).toHaveClass("ov-qty");
  // The delivery time and the stock-out day are not tied by the rule (04/12 + 5 ≠ 06/12): lines, not a timeline; the shortage once.
  expect(dialog.getByRole("region", { name: "Đề xuất nhập hàng" })).toHaveTextContent(
    "Đề xuất nhập hàng22 cáiNhà cung cấpNhà cung cấp AChi phí dự kiến440.000 đĐặt chậm nhất ngày 04/12Dự kiến hết hàng 06/12 nếu không đặt thêm."
    + "Giao hàng 5 ngày · Nếu đặt hôm nay, dự kiến nhận 08/12.Có thể thiếu hàng trước khi nhậnCó thể thiếu hàng khoảng 5 ngày trước khi nhận hàng."
    + "Hỏi nhà cung cấp xem có thể giao sớm hơn không.Nhập hàng",
  );
  expect(within(opening).queryByLabelText("Hạn đặt, thời gian giao và ngày hết hàng")).not.toBeInTheDocument();
  expect(opening.querySelectorAll(".ov-warning")).toHaveLength(1);
  // The rows that lead on, in order, each saying what it shows.
  expect([...opening.querySelectorAll(":scope > .sb-body > .sb-guides > .sb-guide > .sb-guide-row")].map((row) => row.textContent)).toEqual([
    "Vì sao cần nhập hàng?Căn cứ về thời điểm nhập và nguy cơ thiếu hàng", "Vì sao đề xuất nhập 22 cái?Nhu cầu bán, hàng có để bán và dự phòng", "Kế hoạch nhập hàngThử số lượng và xem thời điểm cần nhập tiếp",
  ]);
  expect(dialog.queryByRole("img", { name: /Biểu đồ tồn kho có thể bán dự kiến/ })).not.toBeInTheDocument();

  // Second layer: the basis only. The delivery time, the waiting demand, the dates and the shortage are not said again.
  const region = dialog.getByRole("region", { name: "Vì sao cần nhập hàng?" });
  expect(reason.queryByText("Nhu cầu trong thời gian chờ")).not.toBeInTheDocument();
  expect(reason.queryByLabelText("Thời gian chờ nhận hàng")).not.toBeInTheDocument();
  expect(reason.queryByLabelText("Mốc ngày dự kiến")).not.toBeInTheDocument();
  expect(region.querySelector(".wo-alert.danger")).toBeNull();
  expect(reason.queryByText(/Cần đặt chậm nhất/)).not.toBeInTheDocument();
  // No pace per day, no label of the forecast and no list of what sold: those are read on the forecast tab.
  expect(reason.queryByText(/cái\/ngày/)).not.toBeInTheDocument();
  expect(region.querySelector(".td-badge")).toBeNull();
  expect(reason.queryByText(/ngày qua đã bán được/)).not.toBeInTheDocument();
  // Told as it happens, in one frame: now, if ordered today, after it lands. No further row for the days until it lands.
  expect([...region.querySelectorAll(".ws-stage h5")].map((title) => title.textContent)).toEqual(["Hiện tại · 03/12", "Nếu đặt hàng hôm nay", "Sau khi nhận hàng"]);
  const now = within(reason.getByRole("region", { name: "Hiện tại · 03/12" }));
  expect(now.getByText("10 cái có thể bán")).toHaveClass("ws-headline");
  expect([...region.querySelectorAll(".ws-stage:first-child .ws-line")].map((line) => line.textContent)).toEqual([
    "Đặt chậm nhất ngày 04/12.", "Dự kiến hết hàng 06/12 nếu không đặt thêm.",
  ]);
  const ifToday = within(reason.getByRole("region", { name: "Nếu đặt hàng hôm nay" }));
  expect(ifToday.getByText(/^Dự kiến nhận hàng ngày/)).toHaveTextContent("Dự kiến nhận hàng ngày 08/12.");
  // What sold is what the stock went down by: the demand, what may go unsold and what is left, no sum to add up.
  expect([...ifToday.getByLabelText("Nhu cầu và lượng hàng trước khi nhận").querySelectorAll(":scope > div")].map((row) => row.textContent)).toEqual([
    "Nhu cầu bán từ 03/12–07/1217 cái", "Số lượng có thể thiếu7 cái", "Lượng còn trước khi nhận hàng0 cái",
  ]);
  expect(ifToday.getByText("Có thể thiếu hàng khoảng 5 ngày trước khi nhận hàng.")).toHaveClass("ws-conclusion", "danger");
  // How the waiting days are counted is not told here; neither the reorder point, which is a look-up.
  expect(reason.queryByText(/nhận vào đầu ngày|chưa trừ số đã bán|Cách hệ thống tính thời gian chờ/)).not.toBeInTheDocument();
  expect(reason.queryByRole("button", { name: /^Xem mức cần đặt hàng/ })).not.toBeInTheDocument();
  // The suggestion's figures do not make one sum here: after it lands, only the quantity.
  const after = within(reason.getByRole("region", { name: "Sau khi nhận hàng" }));
  expect(after.getByText("Đề xuất nhập").parentElement).toHaveTextContent(/^Đề xuất nhập22 cái$/);
  expect(after.queryByText(/Cần bổ sung/)).not.toBeInTheDocument();
  // The forecast tab is a text link, not a row that opens.
  expect(reason.getByRole("button", { name: "Xem chi tiết dự báo bán hàng →" })).toHaveClass("wo-link");
  const what = openGuide(reason, "Xem tồn kho có thể bán dự kiến");
  expect(await what.findByRole("img", { name: /Biểu đồ tồn kho có thể bán dự kiến\. Tồn kho có thể bán tại ngày bắt đầu 03\/12: 10 cái\. Dự kiến hết hàng ngày 06\/12\./ }, { timeout: 15000 })).toBeInTheDocument();
  // Counted from 03/12 and opened later: the day of the plan and its first point, not "hôm nay".
  const marks = within(what.getByRole("list", { name: "Các mốc ngày" }));
  expect(marks.getByText("nếu đặt ngày 03/12")).toBeInTheDocument();
  expect(marks.getByText("Ngày bắt đầu")).toBeInTheDocument();
  expect(marks.queryByText("Hôm nay")).not.toBeInTheDocument();

  // A suggestion without the numbers of the sheet: the result, said to lack the detail, and the older working behind a row.
  const todo = openGuide(dialog, "Vì sao đề xuất nhập 22 cái?");
  // The gap and the quantity are known, not their parts: said so, with no part guessed; the older working one step further.
  expect([...todo.getByLabelText("Lượng cần bổ sung và số đề xuất").querySelectorAll(":scope > div")].map((row) => row.textContent)).toEqual([
    "Lượng cần bổ sung trước quy cách22 cái", "Đề xuất nhập22 cái",
  ]);
  expect(todo.getByText("Chưa đủ số liệu để giải thích cách tính.")).toBeInTheDocument();
  expect(todo.queryByRole("group", { name: "Phép tính lượng cần bổ sung" })).not.toBeInTheDocument();
  // No older working under it: a sum that does not match the gap is not shown one step further either.
  expect(todo.queryByRole("button", { name: "Xem thông tin tính toán hiện có" })).not.toBeInTheDocument();
  expect(todo.queryByText(/24 \+ 6 − 8|Cách tính số lượng cần nhập/)).not.toBeInTheDocument();
  expect(dialog.getAllByRole("link").filter((link) => link.getAttribute("href")?.startsWith("/app/replenishment"))).toHaveLength(1);

  // From the reason's link, the waiting demand it showed is carried over (the walk is read from this very forecast) ...
  fireEvent.click(dialog.getByRole("button", { name: /^Xem chi tiết dự báo bán hàng/ }));
  const carried = block(dialog, "Dự báo bán hàng");
  expect([...carried.getByRole("region", { name: "Nhu cầu bán dùng để tính đề xuất nhập hàng" }).querySelectorAll("dl > div")].map((row) => row.textContent)).toEqual([
    "Trong thời gian chờ hàng · 03/12–07/1217 cái",
  ]);
  // ... and choosing a tab drops it.
  fireEvent.click(dialog.getByRole("tab", { name: "Cảnh báo & xử lý" }));
  fireEvent.click(dialog.getByRole("tab", { name: "Dự báo bán hàng" }));
  const sales = within(await dialog.findByRole("region", { name: "Dự báo bán hàng" }));
  expect(sales.queryByRole("region", { name: "Nhu cầu bán dùng để tính đề xuất nhập hàng" })).not.toBeInTheDocument();
  // The blocks of the forecast tab, in their order; the shop's own adjustments are the next tab.
  expect(dialog.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent)).toEqual([
    "Dự báo bán hàng", "Yếu tố ảnh hưởng đến dự báo", "Chất lượng dự báo", "Thông tin dự báo",
  ]);
  // Block 4: the last sales day and when the result was saved, the method and run behind one row without a subtitle.
  const info = block(dialog, "Thông tin dự báo");
  expect([...dialog.getByRole("region", { name: "Thông tin dự báo" }).querySelectorAll(".fi-cutoff")].map((line) => line.textContent)).toEqual(["Dữ liệu bán hàng được xét đến hết ngày 02/12/2026."]);
  expect(info.getByRole("button", { name: /^Xem thông tin kỹ thuật/ }).textContent).toBe("Xem thông tin kỹ thuật");
  const requests = [mocks.api.forecast.mock.calls.length, mocks.api.forecastHistory.mock.calls.length, mocks.api.summary.mock.calls.length];
  expect(info.queryByText("Phương pháp dự báo")).not.toBeInTheDocument();
  const tech = openGuide(info, "Xem thông tin kỹ thuật");
  // One fact left: no group title or frame of its own.
  expect(tech.getByText("Phương pháp dự báo")).toBeInTheDocument();
  expect(tech.queryByRole("region", { name: "Phương pháp và dữ liệu" })).not.toBeInTheDocument();
  for (const gone of ["Phạm vi dự báo", "Kỳ dự báo", "Điều chỉnh dự báo", "Phương pháp thay thế", "Lưu ý kỹ thuật", "Lịch sử bán hàng được cung cấp để dự báo", "lưu lúc"]) expect(tech.queryByText(new RegExp(gone))).not.toBeInTheDocument();
  expect([mocks.api.forecast.mock.calls.length, mocks.api.forecastHistory.mock.calls.length, mocks.api.summary.mock.calls.length]).toEqual(requests);
  fireEvent.click(info.getByRole("button", { name: /^Xem thông tin kỹ thuật/ }));
  expect(dialog.getByRole("link", { name: "Tìm hiểu cách hệ thống dự báo" })).toHaveAttribute("href", "/app/forecast-guide#du-bao-ban-hang");
  // The 28 days lead, the 7 and 14 in a line; a period that started before today is named "Kỳ", not "tới".
  const salesRegion = dialog.getByRole("region", { name: "Dự báo bán hàng" });
  expect(salesRegion.querySelector(".fs-label")).toHaveTextContent("Dự kiến bán trong kỳ 28 ngày · 03/12–30/12");
  expect(salesRegion.querySelector(".fs-figure")).toHaveTextContent("84 cái");
  expect(salesRegion.querySelector(".fs-short")).toHaveTextContent("7 ngày đầu: 21 cái·14 ngày đầu: 42 cái");
  // No question icon, no daily average, no duplicated detail table.
  expect(sales.queryAllByRole("button", { name: /^Giải thích/ })).toHaveLength(0);
  expect(sales.queryByText(/\/ngày/)).not.toBeInTheDocument();
  expect(sales.queryByRole("table", { name: "Số lượng bán dự kiến theo từng kỳ" })).not.toBeInTheDocument();
  // The history ends three days before the forecast starts: shown with its own days, not called the 28 days before it, no verdict.
  expect(sales.queryByText(/^Đã bán \d/)).not.toBeInTheDocument();
  expect(sales.queryByRole("heading", { name: /^So với/ })).not.toBeInTheDocument();
  expect(sales.getByText("Chưa đủ số liệu để đối chiếu với kỳ trước.")).toBeInTheDocument();
  expect(sales.queryByText(/Dự kiến bán (nhiều|ít|cao|thấp) hơn|Dự kiến bán gần bằng/)).not.toBeInTheDocument();
});

it("carries both demands of the suggestion to the forecast tab when both are read from the very forecast on view", async () => {
  // One world: forecast of 02/12 read on 03/12, 3 or 4 a day; the order lands after 5 days and covers the next 7.
  const daily = Array.from({ length: 28 }, (_, index) => 3 + (index % 2));
  const wait = daily.slice(0, 5).reduce((a, b) => a + b, 0); // 17
  const after = daily.slice(5, 12).reduce((a, b) => a + b, 0); // 25
  const calculation = {
    dailyRate: 3.5, forecast14: 49, leadTimeDays: 5, leadTimeSource: "SUPPLIER", reviewPeriodDays: 7, protectionDays: 12, safetyStock: 6,
    safetyStockSource: "AUTO_90PCT", unsellableLotUnits: 0, sellableStock: 10, onOrder: 0, position: 10, reorderPoint: 23.5,
    landsInDays: 5, stockWhenLands: 0, landingInPeriod: 0, demandAfterLanding: after, lotWriteOffInPeriod: 0, target: 31, rawNeed: after + 6, minOrderQty: 1, orderMultiple: 1,
  };
  const suggestion = { qty: after + 6, amount: 620000, unitCost: 20000, urgency: "HIGH", confidence: "MEDIUM", orderByDate: "2026-12-03", stockoutDate: "2026-12-06", supplierId: "s", supplierName: "Nhà cung cấp A", leadTimeDays: 5, minOrderQty: 1, orderMultiple: 1, calculation };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView({ suggestion }) }] });
  mocks.api.forecast.mockResolvedValue({
    asOf: "2026-12-02", stale: false, status: "OK",
    forecast: { model: "SES", dailyRate: 3.5, totals: { d7: 24, d14: 49, d28: 98 }, wape: null, confidence: "MEDIUM", seriesDays: 60, dailyRates: daily },
    history: Array.from({ length: 28 }, (_, index) => ({ day: addDaysIso("2026-11-05", index), units: 3 })),
  });
  mocks.api.stockProjection.mockResolvedValue({
    startDate: "2026-12-03", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
    projection: {
      basis: "FORECAST", stock: daily.map((_, index) => Math.max(0, 10 - daily.slice(0, index + 1).reduce((a, b) => a + b, 0))), demand: daily,
      sellableStart: 10, writeOff: Array(28).fill(0),
      shortage: { periods: [{ fromOffset: 3, toOffset: 27, from: "2026-12-06", to: "2026-12-30", days: 25, units: 86 }], days: 25, units: 86, beyondHorizon: true },
      withOrder: { qty: after + 6, arrivalOffset: 5, stock: Array(28).fill(10) },
      arrivals: [], stockoutOffset: 3, safetyStock: 6, leadTimeDays: 5,
    },
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const reason = openGuide(dialog, "Vì sao cần nhập hàng?");
  await reason.findByLabelText("Nhu cầu và lượng hàng trước khi nhận");
  fireEvent.click(dialog.getByRole("button", { name: /^Xem chi tiết dự báo bán hàng/ }));
  const carried = dialog.getByRole("region", { name: "Nhu cầu bán dùng để tính đề xuất nhập hàng" });
  expect([...carried.querySelectorAll("dl > div")].map((row) => row.textContent)).toEqual([
    `Trong thời gian chờ hàng · 03/12–07/12${wait} cái`, `Sau khi nhận hàng · 08/12–14/12${after} cái`,
  ]);
});

it("explains a suggestion counted from the day the order lands: the reserve, why it is late and what the stock does afterwards", async () => {
  const calculation = {
    dailyRate: 2.2, forecast14: 31.6, leadTimeDays: 7, leadTimeSource: "SUPPLIER", reviewPeriodDays: 7, protectionDays: 14, safetyStock: 10.6, safetyAuto: 10.6, safetyDemandPart: 10.6,
    safetyLeadTimePart: 0, safetyManualMin: 8, safetyUsedManual: false, safetyWindowDays: 14, safetyMethod: "RANGE", serviceLevelPct: 90, baseServiceLevelPct: 90, importance: "B",
    unsellableLotUnits: 0, sellableStock: 10, onOrder: 0, position: 10, reorderPoint: 30.6, landsInDays: 7, stockWhenLands: 0, landingInPeriod: 0, demandAfterLanding: 11.7,
    lotWriteOffInPeriod: 0, target: 22.3, rawNeed: 22.3, minOrderQty: 12, orderMultiple: 12,
  };
  const suggestion = { qty: 24, amount: 3840000, unitCost: 160000, urgency: "CRITICAL", confidence: "HIGH", orderByDate: "2026-12-03", stockoutDate: "2026-12-07", supplierId: "s", supplierName: "Nhà cung cấp A", leadTimeDays: 7, minOrderQty: 12, orderMultiple: 12, calculation };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView({ suggestion, stockoutInDays: 3, gapDays: 4 }) }] });
  mocks.api.forecast.mockResolvedValue({
    asOf: "2026-12-03", stale: false, status: "OK",
    forecast: { model: "LIGHTGBM_V2", dailyRate: 2.16, totals: { d7: 20, d14: 31.6, d28: 60.6 }, wape: null, confidence: "HIGH", seriesDays: 60,
      details: {
        quantiles: { d7: { p05: 9, p10: 11, p25: 15, p50: 19, p75: 23, p90: 28, p95: 32 }, d14: { p05: 18, p10: 20, p25: 24, p50: 29, p75: 36, p90: 42, p95: 45 }, d28: { p05: 36, p10: 39, p25: 47, p50: 57, p75: 66, p90: 75, p95: 80 } },
        drivers: [{ key: "closure", effect: -0.16 }], events: [{ id: "christmas", date: "2026-12-24", daysFromOrigin: 20 }, { id: "tet", date: dayFromToday(43), daysFromOrigin: 43 }], selectionReason: "MODEL", warnings: [],
        backtest: { count: 4, model: { wape: 0.092, bias: 0.092 }, mean28: { wape: 0.056 } },
        reference: { method: "WEEKDAY_MEAN", daily: [], totals: { d7: 15, d14: 30, d28: 60 } }, stockoutDays28: 0, unknownStockoutDays28: 0,
        factorMeasurements: [
          { key: "promotion", status: "ABSENT", days: 14, from: "2026-12-04", to: "2026-12-17" }, { key: "price", status: "ABSENT", days: 14, from: "2026-12-04", to: "2026-12-17" },
          { key: "events", status: "MEASURED", effect: 0.012, days: 28, from: "2026-12-04", to: "2026-12-31" },
          { key: "closure", status: "MEASURED", effect: -0.16, closedDays: 4, days: 28, from: "2026-12-04", to: "2026-12-31" },
        ],
      } },
    history: Array.from({ length: 28 }, (_, index) => ({ day: new Date(Date.UTC(2026, 10, 6 + index)).toISOString().slice(0, 10), units: 2 })),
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
  // A walk without the stock it starts from (an older server): the waiting days are said not to be worked out, no table.
  expect(await openGuide(dialog, "Vì sao cần nhập hàng?").findByText("Chưa tính được nhu cầu trong thời gian chờ nhận hàng.")).toBeInTheDocument();
  expect(dialog.queryByRole("button", { name: /^Xem nhu cầu và lượng hàng trước khi nhận/ })).not.toBeInTheDocument();

  // Ordering today is already late: the card says so, with the stock-out day, the landing and the shortage once.
  const action = block(dialog, "Đề xuất nhập hàng");
  expect(action.getByText("Đặt ngay hôm nay (03/12)")).toBeInTheDocument();
  const card = dialog.getByRole("region", { name: "Đề xuất nhập hàng" });
  // The quantity is above the need because of the supplier's multiple, not its minimum.
  expect([...card.querySelectorAll(".ov-note")].map((note) => note.textContent)).toEqual(["Số lượng đặt phải là bội số của 12 cái."]);
  expect([...card.querySelectorAll(".od-line")].map((line) => line.textContent)).toEqual([
    "Dự kiến hết hàng 06/12 nếu không đặt thêm.", "Giao hàng 7 ngày · Nếu đặt hôm nay, dự kiến nhận 10/12.",
  ]);
  expect([...card.querySelectorAll(".ov-warning")].map((box) => box.textContent)).toEqual([
    "Có thể thiếu hàng trước khi nhậnCó thể thiếu hàng khoảng 4 ngày trước khi nhận hàng.Hỏi nhà cung cấp xem có thể giao sớm hơn không.",
  ]);
  // "Vì sao…" tells it as it happens: the day to order and the stock-out day now, then what ordering today leads to.
  const why = dialog.getByRole("region", { name: "Vì sao cần nhập hàng?" });
  expect(why.querySelector(".wo-alert.danger")).toBeNull();
  expect([...why.querySelectorAll(".ws-stage:first-child .ws-line")].map((line) => line.textContent)).toEqual([
    "Đặt ngay hôm nay (03/12).", "Dự kiến hết hàng 06/12 nếu không đặt thêm.",
  ]);
  expect(within(why).getByText("Có thể thiếu hàng khoảng 4 ngày trước khi nhận hàng.")).toHaveClass("ws-conclusion", "danger");
  // After it lands: the period's sales and the reserve in the colours of "Vì sao đề xuất nhập…", then the need and the quantity.
  const after = within(within(why).getByRole("region", { name: "Sau khi nhận hàng · 10/12–16/12" }));
  expect([...after.getByLabelText("Nhu cầu bán và dự phòng sau khi nhận").querySelectorAll(":scope > div")].map((row) => [row.className, row.textContent])).toEqual([
    ["ws-demand", "Nhu cầu bán dự kiến11,7 cái"], ["ws-goods", "Hàng dự kiến có để bán0 cái"], ["ws-reserve", "Tồn kho dự phòng cần giữ10,6 cái"],
  ]);
  expect(after.getByText(/^Cần bổ sung/)).toHaveTextContent("Cần bổ sung khoảng 22,3 cái.");
  expect(after.getByText("Theo quy cách đặt hàng, số lượng đặt theo bội số 12 cái.")).toBeInTheDocument();
  expect(after.getByText("Đề xuất nhập").parentElement).toHaveTextContent(/^Đề xuất nhập24 cái$/);
  // No reorder point to look up here.
  expect(within(why).queryByRole("button", { name: /^Xem mức cần đặt hàng/ })).not.toBeInTheDocument();

  const todo = openGuide(dialog, "Vì sao đề xuất nhập 24 cái?");
  expect(todo.queryByText(/Đã trễ/)).not.toBeInTheDocument();
  // Opened once: the period, the three inputs, the sum they make, the rule that took it to the quantity, and the quantity.
  expect(todo.getByText("Tính cho 7 ngày sau khi nhận hàng (10/12–16/12).")).toBeInTheDocument();
  const region = dialog.getByRole("region", { name: "Vì sao đề xuất nhập 24 cái?" });
  expect([...region.querySelectorAll(".qf-input-head")].map((row) => row.textContent)).toEqual([
    "Nhu cầu bán11,7 cái", "Hàng dự kiến có để bán0 cái", "Tồn kho dự phòng10,6 cái",
  ]);
  expect([...region.querySelectorAll(".qf-input > p")].map((line) => line.textContent)).toEqual([
    "Tổng lượng dự kiến bán trong kỳ này.", "Lượng hàng dự kiến còn trước khi nhận đơn mới.",
    "Lượng hàng giữ thêm để hạn chế thiếu hàng khi bán nhiều hơn dự kiến.",
  ]);
  const sum = todo.getByRole("group", { name: "Phép tính lượng cần bổ sung" });
  expect(sum.querySelector(".qf-eq")).toHaveTextContent(/^11,7Nhu cầu bán−trừ0Hàng có để bán\+cộng10,6Dự phòng=bằng22,3Cần bổ sung$/);
  // 11,7 − 0 + 10,6 = 22,3 adds up as shown: "=", no note on rounding; the goods never shown as a minus figure.
  expect(within(sum).getByText("Đơn vị: cái")).toBeInTheDocument();
  expect(todo.queryByText(/đã làm tròn/)).not.toBeInTheDocument();
  expect(region.textContent).not.toMatch(/−\d|Bổ sung cho nhu cầu|Bổ sung để đạt|Tăng theo quy cách|[^\d]1,7 cái/);
  expect(region.querySelector(".qf-terms")).toHaveTextContent(/^Theo quy cách đặt hàng, số lượng đặt theo bội số 12 cái\.$/);
  expect(region.querySelector(".qf-qty")).toHaveTextContent(/^Đề xuất nhập24 cái$/);
  // Read on 03/12, opened later: the day it was counted for, never "hôm nay", then that another day may change it.
  expect([...region.querySelectorAll(".qs-day p")].map((line) => line.textContent)).toEqual([
    "Tính cho phương án đặt ngày 03/12.", "Số lượng có thể thay đổi nếu đặt vào ngày khác.",
  ]);
  // Only the stock left before the new order lands: no further step for the goods.
  expect(todo.queryByRole("button", { name: "Xem căn cứ lượng hàng có thể bán" })).not.toBeInTheDocument();
  // The reserve's grounds one step further: how it was chosen, the target in words right under the level, its days and parts.
  expect(todo.queryByText(/9 trên 10/)).not.toBeInTheDocument();
  const basisRow = todo.getByRole("button", { name: "Xem căn cứ dự phòng" });
  expect(basisRow).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(basisRow);
  const reserve = within(basisRow.parentElement!.querySelector(".qx-deep-panel") as HTMLElement);
  expect(reserve.getByText("Mức tự tính (10,6 cái) cao hơn mức tối thiểu của mặt hàng (8 cái), nên áp dụng mức tự tính.")).toBeInTheDocument();
  const level = reserve.getByLabelText("Mức đáp ứng mục tiêu");
  expect(level).toHaveTextContent("Mức đáp ứng mục tiêu90%");
  expect(level.nextElementSibling).toHaveTextContent(/^Phần dự phòng do nhu cầu được tính với mục tiêu đáp ứng lượng bán trong khoảng 9 trên 10 trường hợp theo mô hình\. Đây là mức mục tiêu, không bảo đảm thực tế luôn đủ hàng\.$/);
  expect([...reserve.getByLabelText("Căn cứ tính dự phòng").querySelectorAll(":scope > div")].map((row) => row.textContent)).toEqual([
    "Khoảng thời gian tính dự phòng14 ngày7 ngày giao hàng + 7 ngày giữa các lần đặt",
    "Thành phần dự phòng do biến động nhu cầu10,6 cái", "Mức dự phòng hệ thống tính10,6 cái",
  ]);
  expect(reserve.getByRole("link", { name: "Tìm hiểu cách tính tồn kho dự phòng" })).toHaveAttribute("href", "/app/forecast-guide#ton-kho-du-phong");
  // The cost is not said here; the plan is one link away, opened where it is with its tried quantity kept.
  expect(todo.queryByText(/Chi phí nhập dự kiến/)).not.toBeInTheDocument();
  fireEvent.click(todo.getByRole("button", { name: "Xem kế hoạch nhập hàng" }));
  const planRow = dialog.getByRole("button", { name: /^Kế hoạch nhập hàng/ });
  expect(planRow).toHaveAttribute("aria-expanded", "true");
  await waitFor(() => expect(document.activeElement).toBe(planRow));
  fireEvent.click(planRow);
  // The cost belongs to the plan, where a quantity is weighed.
  expect(todo.queryByText(/Chi phí nhập dự kiến/)).not.toBeInTheDocument();
  expect(dialog.getByRole("button", { name: /^Kế hoạch nhập hàng/ })).toHaveTextContent("Thử số lượng và xem thời điểm cần nhập tiếp");
  const plan = openGuide(dialog, "Kế hoạch nhập hàng");
  const option = within(plan.getByRole("region", { name: "Phương án nhập hàng" }));
  // One field, its cost and its rules; the suggested quantity is not said again above it.
  expect(plan.queryByText(/Số lượng hệ thống đề xuất/)).not.toBeInTheDocument();
  expect(option.getByText("Theo đề xuất")).toBeInTheDocument();
  expect(option.getByText("Chi phí nhập dự kiến").parentElement).toHaveTextContent("Chi phí nhập dự kiến3.840.000 đNhà cung cấp A");
  expect(option.getByText("Đặt tối thiểu 12 cái · Bội số đặt hàng 12 cái")).toBeInTheDocument();
  expect(option.queryAllByRole("listitem")).toEqual([]);
  // Counted on 03/12, opened later: the day of the plan, never "hôm nay", and a word to read it again.
  expect(await plan.findByText("Theo phương án đặt ngày 03/12, dự kiến nhận hàng 10/12.")).toBeInTheDocument();
  expect(plan.getByText("Cần tính lại theo ngày hiện tại trước khi quyết định đặt.")).toBeInTheDocument();
  // Late already: a shortage before the goods land, by the day they land, not among the quantity's warnings.
  expect(plan.getByRole("note")).toHaveTextContent("Có thể thiếu hàng trước ngày nhận. Thay đổi số lượng không làm hàng về sớm hơn.");
  // The next order in one frame: no mark under the reserve within the range is said as the range, never "no need to order".
  const next = plan.getByRole("region", { name: "Đợt nhập tiếp theo" });
  expect([...next.querySelectorAll(".pl-why")].map((line) => line.textContent)).toEqual([
    "Dự kiến giữ được mức dự phòng đến hết 30/12 (hết kỳ dự báo).", "Chưa xác định ngày cần đặt tiếp vì dự báo chỉ đến 30/12.",
  ]);
  expect(next.querySelector(".pl-pair")).toBeNull();
  expect(next.parentElement!.querySelector(".pl-empty")).toHaveTextContent("Dự kiến hết hàngNếu không nhập thêm sau đợt nàyChưa hết hàng đến hết 30/12 (hết kỳ dự báo).");
  expect(plan.queryByText(/Chưa cần đặt|Kết quả của phương án|Nên đặt đợt tiếp theo/)).not.toBeInTheDocument();
  // No comparison at the suggested quantity, and the two old grounds rows are gone.
  expect(plan.queryByRole("table")).not.toBeInTheDocument();
  expect(plan.queryByText(/Không đổi so với đề xuất|Xem căn cứ lịch nhập tiếp theo|Xem ảnh hưởng của quy cách/)).not.toBeInTheDocument();

  // Trying another quantity: the two side by side, each difference beside the tried figure; the recommendation stays.
  const qtyInput = plan.getByLabelText("Số lượng nhập thử");
  expect(qtyInput).toHaveValue(24);
  fireEvent.change(qtyInput, { target: { value: "30" } });
  expect(option.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Số lượng đặt chưa đúng bội số 12 cái.", "Chỉ để tham khảo, chưa phù hợp quy cách đặt hàng."]);
  expect(option.getByText(/so với đề xuất/).parentElement).toHaveTextContent("Nhiều hơn 6 cái so với đề xuấtDùng lại đề xuất");
  expect(option.queryByText("Chi phí nhập dự kiến")).not.toBeInTheDocument();
  expect(plan.getByText("Theo phương án đặt ngày 03/12, ngày nhận vẫn là 10/12.")).toBeInTheDocument();
  const compared = plan.getByRole("table", { name: "So sánh đề xuất 24 cái với phương án thử 30 cái" });
  expect([...compared.querySelectorAll("tr")].map((tr) => tr.textContent)).toEqual([
    "Đề xuất24 cáiPhương án thử30 cái",
    "Chi phí nhập3.840.000 đ4.800.000 đTăng 960.000 đ",
    "Nên đặt đợt sauĐể duy trì dự phòngChưa xác địnhDuy trì dự phòng đến hết 30/12.Dự báo chưa đủ xa để tính ngày đặt tiếp.09/12Cần nhận 16/12Cần đặt đợt sau trước khi nhận đợt này.",
    "Dự kiến hết hàngNếu không nhập thêmChưa hết hàng đến 30/1219/12Hết hàng sớm hơn",
  ]);
  expect(plan.getByText("Số lượng thử chỉ dùng để xem trước, không tự chuyển sang trang Nhập hàng.")).toBeInTheDocument();
  expect(plan.queryByRole("region", { name: /Nên đặt đợt tiếp theo|Đợt nhập tiếp theo/ })).not.toBeInTheDocument();
  // The quantity tried is not the suggestion: the row still asks about the system's 24.
  expect(dialog.getByRole("button", { name: /^Vì sao đề xuất nhập 24 cái\?/ })).toBeInTheDocument();
  expect(dialog.queryByRole("button", { name: /^Vì sao đề xuất nhập 30 cái/ })).not.toBeInTheDocument();
  // Not a whole number above 0: said by the field, and nothing is worked out from it.
  fireEvent.change(qtyInput, { target: { value: "0" } });
  expect(plan.getByRole("alert")).toHaveTextContent("Nhập số nguyên lớn hơn 0.");
  expect(plan.queryByRole("table")).not.toBeInTheDocument();
  expect(plan.queryByRole("region", { name: /Nên đặt đợt tiếp theo|Đợt nhập tiếp theo/ })).not.toBeInTheDocument();
  expect(option.queryByText("Chi phí nhập dự kiến")).not.toBeInTheDocument();
  expect(plan.queryByRole("button", { name: /Xem biểu đồ tồn kho theo phương án này/ })).not.toBeInTheDocument();
  // The chart then draws no new order at all, rather than the last valid one.
  // One way to the chart only, at the end of the plan (none from the shortage note); here opened where it lives.
  expect(plan.queryByRole("button", { name: /Xem thời gian thiếu hàng/ })).not.toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: /^Xem tồn kho có thể bán dự kiến/ }));
  const chart = block(dialog, "Xem tồn kho có thể bán dự kiến");
  expect(await chart.findByText("Số lượng đang nhập ở Kế hoạch nhập hàng chưa hợp lệ nên biểu đồ chưa vẽ đường tồn kho có đơn mới.", undefined, { timeout: 15000 })).toBeInTheDocument();
  expect(chart.queryByText(/Tồn kho có thể bán nếu đặt thêm/)).not.toBeInTheDocument();
  fireEvent.change(qtyInput, { target: { value: "30" } });
  // The stock chart draws its "if ordered" line for the quantity being tried, on the day the plan is counted for (03/12,
  // opened later: not "hôm nay"); the plan leads to it.
  fireEvent.click(plan.getByRole("button", { name: /^Xem biểu đồ tồn kho theo phương án này/ }));
  expect(dialog.getByRole("button", { name: /^Xem tồn kho có thể bán dự kiến/ })).toHaveAttribute("aria-expanded", "true");
  // From the plan: the chart of that plan — its heading and day, its line, and only its own marks from the same reading.
  expect(await chart.findByText("Tồn kho dự kiến nếu nhập 30 cái", undefined, { timeout: 15000 })).toBeInTheDocument();
  expect(chart.getByText("Theo phương án đặt ngày 03/12 · dự kiến nhận 10/12")).toBeInTheDocument();
  expect(await chart.findByText("Nếu nhập 30 cái trong đợt này", undefined, { timeout: 15000 })).toBeInTheDocument();
  expect(chart.getByText("Nếu không đặt thêm đợt này")).toBeInTheDocument();
  const marks = [...chart.getByRole("list", { name: "Các mốc ngày" }).querySelectorAll(":scope > li")].map((item) => item.textContent);
  expect(marks.some((text) => /Hạn đặt hàng/.test(text ?? ""))).toBe(false);
  expect(marks).toEqual(expect.arrayContaining([
    expect.stringMatching(/^09\/12Nên đặt đợt sau/), expect.stringMatching(/^10\/12Nhận đợt này/), expect.stringMatching(/^16\/12Cần nhận đợt sau chậm nhất/), expect.stringMatching(/^19\/12Dự kiến hết hàng sau đợt này/),
  ]));
  expect(chart.getByRole("img").getAttribute("aria-label")).toMatch(/Nên đặt đợt sau ngày 09\/12 để nhận chậm nhất 16\/12\./);
  // Every figure under the chart is the plan's: its own runs before and after it lands, none of ordering nothing, and no
  // missed sales or money it cannot count for these days.
  expect(chart.getByLabelText("Nguy cơ thiếu hàng nếu nhập 30 cái")).toHaveTextContent(
    /^Thiếu hàng trước khi nhận đợt này4 ngày \(06\/12–09\/12\)Thiếu hàng sau khi nhận đợt này, nếu không đặt thêm20\/12–30\/12 \(hết kỳ dự báo\)Tồn kho dự kiến ngày 30\/120 cái \(nếu nhập 30 cái trong đợt này, không đặt thêm\)$/,
  );
  expect(chart.queryByLabelText("Nguy cơ thiếu hàng")).not.toBeInTheDocument();
  expect(chart.queryByText(/Doanh thu có thể bỏ lỡ|nếu không nhập thêm\)/)).not.toBeInTheDocument();
  expect(chart.getByText("Chưa có ước tính số bán và doanh thu có thể bỏ lỡ trong thời gian thiếu hàng trước và sau khi nhận đợt này.")).toBeInTheDocument();
  // Back to the stock as it stands, its own marks again.
  fireEvent.click(chart.getByRole("button", { name: "Xem kịch bản không đặt thêm" }));
  expect(chart.queryByText("Tồn kho dự kiến nếu nhập 30 cái")).not.toBeInTheDocument();
  expect(await chart.findByText(/Tồn kho có thể bán nếu đặt thêm 30 cái ngày 03\/12/, undefined, { timeout: 15000 })).toBeInTheDocument();
  // …and the table is that of ordering nothing again, none of the plan's left behind.
  expect(chart.queryByLabelText("Nguy cơ thiếu hàng nếu nhập 30 cái")).not.toBeInTheDocument();
  expect(chart.getByLabelText("Nguy cơ thiếu hàng")).toHaveTextContent("Doanh thu có thể bỏ lỡ1.000 đTồn kho dự kiến ngày 30/120 cái (nếu không nhập thêm)");
  expect(chart.queryByText(/Chưa có ước tính số bán/)).not.toBeInTheDocument();
  fireEvent.click(option.getByRole("button", { name: "Dùng lại đề xuất" }));
  expect(qtyInput).toHaveValue(24);
  expect(option.getByText("Theo đề xuất")).toBeInTheDocument();
  expect(plan.queryByText(/Theo đề xuất 24 cái/)).not.toBeInTheDocument();

  fireEvent.click(dialog.getByRole("tab", { name: "Dự báo bán hàng" }));
  const outlook = within(await dialog.findByRole("region", { name: "Dự báo bán hàng" }));
  // The 28 days to one decimal with only their range; the 7 and 14 days in a line; one sentence, and the closed days.
  const result = dialog.getByRole("region", { name: "Dự báo bán hàng" }).querySelector(".fs-result")!;
  expect(result.querySelector(".fs-figure")).toHaveTextContent("60,6 cái");
  expect(result.querySelector(".fs-range")).toHaveTextContent("Khoảng dự báo39–75 cái");
  expect(result.querySelector(".fs-short")).toHaveTextContent("7 ngày đầu: 20 cái·14 ngày đầu: 31,6 cái");
  expect(outlook.queryByText(/Nếu có đủ hàng để bán|nằm ngoài khoảng này/)).not.toBeInTheDocument();
  // The period is over (31/12): the shop's closed days of today are not given to it, in words or on the chart.
  expect(outlook.queryByText(/Lịch nghỉ hiện được khai báo|15–18\/12|đã tính đến lịch nghỉ/)).not.toBeInTheDocument();
  // Each base under its own heading with its own verdict, its words in bold; the 28 days are not said again.
  expect([...dialog.getByRole("region", { name: "Dự báo bán hàng" }).querySelectorAll(".fs-base-group")].map((part) => part.textContent)).toEqual([
    "So với 28 ngày trước kỳ dự báoĐã bán 06/11–03/1256 cáiDự kiến bán gần bằng kỳ trước.",
    "So với mức bán ngày thườngƯớc tính cho 28 ngày60 cáiDự kiến bán gần bằng mức ngày thường.",
  ]);
  expect(outlook.getAllByText("gần bằng", { selector: ".fs-base-remark strong" })).toHaveLength(2);
  expect(outlook.queryByText(/Ước tính từ các ngày mở cửa|gần bằng cả hai mốc/)).not.toBeInTheDocument();
  expect(outlook.getByRole("link", { name: "Tìm hiểu về mức bán ngày thường" })).toHaveAttribute("href", "/app/forecast-guide#muc-ban-ngay-thuong");
  expect(outlook.getByRole("link", { name: "Tìm hiểu về khoảng dự báo" })).toHaveAttribute("href", "/app/forecast-guide#khoang-du-bao");
  // The old detail rows are gone.
  expect(outlook.queryByRole("button", { name: /^Xem số liệu chi tiết và đối chiếu|^Xem các mốc so sánh/ })).not.toBeInTheDocument();
  expect(outlook.queryByRole("table", { name: "Số lượng bán dự kiến theo từng kỳ" })).not.toBeInTheDocument();
  expect(outlook.queryAllByRole("button", { name: /^Giải thích/ })).toHaveLength(0);
  // One measured share, named with its closed days, neutral and with the days it is measured on; one share is not "not added".
  // Block 2: the period over, said once; each factor present with its days beside its share; no row for the absent ones.
  const factorBlock = within(dialog.getByRole("region", { name: "Yếu tố ảnh hưởng đến dự báo" }));
  expect(factorBlock.getByText("Các yếu tố dưới đây thuộc kỳ dự báo 04/12–31/12 đã kết thúc.")).toBeInTheDocument();
  const factors = within(factorBlock.getByRole("list", { name: "Các yếu tố ảnh hưởng" }));
  expect(factors.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "Dịp lễ · Đêm Giáng sinh (24/12)Ảnh hưởng ước tính nhỏ lên dự báo 28 ngày.",
    "Lịch nghỉ của cửa hàngBản dự báo ghi nhận 4 ngày nghỉ.Chưa tách được mức ảnh hưởng riêng của lịch nghỉ.",
  ]);
  // The measured −16% is not the closure's own (it compares against the forecast without the shop's day factors): never shown.
  expect(factorBlock.queryByText(/16%|15–18\/12|mở cửa cả/)).not.toBeInTheDocument();
  expect(factorBlock.queryByText(/Khuyến mãi|Thay đổi giá/)).not.toBeInTheDocument();
  // One share only (the events', small): nothing to say about adding.
  expect(factorBlock.queryByText(/Không cộng trực tiếp/)).not.toBeInTheDocument();
  expect(factorBlock.queryByText(/Mô hình còn dựa trên diễn biến/)).not.toBeInTheDocument();
  // Nothing of the shop's applied: no part of it and no link to a tab with nothing to show.
  expect(factorBlock.queryByRole("region", { name: "Điều chỉnh từ dữ liệu cửa hàng" })).not.toBeInTheDocument();
  expect(factorBlock.queryByRole("button", { name: /^Xem (lịch điều chỉnh|căn cứ tự điều chỉnh|phần điều chỉnh)/ })).not.toBeInTheDocument();
  // The basis, one layer: the shares with their exact days; how they are worked out is the guide's, not a row nested here.
  const requests = mocks.api.forecast.mock.calls.length;
  const factorBasis = openGuide(factorBlock, "Xem căn cứ các yếu tố");
  // The small share keeps its value here, with why it is called small; no row for the closure's unseparated figure.
  expect(factorBasis.getAllByRole("row").map((row) => row.textContent)).toEqual([
    "Yếu tốẢnh hưởng ước tínhPhạm vi tính", "Dịp lễĐêm Giáng sinh (24/12)Tăng 1,2%Dưới 3%28 ngày · 04/12–31/12",
  ]);
  expect(factorBasis.queryByRole("button", { name: "Xem cách ước tính ảnh hưởng" })).not.toBeInTheDocument();
  expect(factorBasis.getByRole("link", { name: /yếu tố ảnh hưởng/i })).toHaveAttribute("href", "/app/forecast-guide#yeu-to-anh-huong");
  expect(mocks.api.forecast.mock.calls.length).toBe(requests);
  const trust = within(dialog.getByRole("region", { name: "Chất lượng dự báo" }));
  expect(trust.getByText("Cần theo dõi thêm")).toHaveClass("td-badge");
  // Four weeks of six: worth watching for the short check alone, though the error is small.
  expect(trust.getByText("Kiểm tra lại dự báo 7 ngày · 4 tuần")).toHaveClass("fq-scope");
  // Only the shares are kept (no weekly figures): no figures, no chart; said once, with the short check.
  expect(trust.getByText("Kết quả này chưa lưu số liệu của từng tuần, chỉ có các chỉ số tổng hợp ở phần chi tiết.")).toBeInTheDocument();
  expect(trust.getByText("Mới kiểm tra 4 tuần.")).toBeInTheDocument();
  expect(trust.queryByRole("group", { name: "Kết quả kiểm tra dự báo" })).not.toBeInTheDocument();
  expect(trust.queryByRole("img")).not.toBeInTheDocument();
  const shares = openGuide(trust, "Xem số liệu kiểm tra chi tiết");
  expect(shares.queryByRole("table")).not.toBeInTheDocument();
  expect([...shares.getByRole("region", { name: "Chỉ số kiểm tra" }).querySelectorAll("dd")].map((cell) => cell.textContent)).toEqual(["Không xác định", "9,2%", "Cao hơn 9%"]);

  // No icon for the block: the detail and the method are rows of their own.
  expect(dialog.queryByRole("button", { name: "Xem chi tiết: Yếu tố ảnh hưởng đến dự báo" })).not.toBeInTheDocument();
  // No row for the method of a model forecast: it is in the technical facts.
  expect(factorBlock.queryByRole("button", { name: /^Phương pháp dự báo/ })).not.toBeInTheDocument();
  expect(factorBlock.queryByText(/Tết Nguyên đán/)).not.toBeInTheDocument();
  expect(dialog.queryByText(/dùng mức bán trung bình sẽ lệch/)).not.toBeInTheDocument();
});

it("keeps the grounds when the forecast and the live supply are missing, and says how far each can be trusted", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [stockout] });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(block(dialog, "Tình hình tồn kho").getByText("Số lượng tồn kho có thể đã thay đổi.")).toBeInTheDocument();
  expect(block(dialog, "Tình hình tồn kho").getByText("Chưa xác định được số hàng đang về.")).toBeInTheDocument();
  const reason = openGuide(dialog, "Vì sao cần nhập hàng?");
  // No forecast is said as such: not as old data, not as a failed read, and not as a grade of the forecast.
  expect(await reason.findByText("Chưa có dự báo bán hàng cho mặt hàng này.")).toBeInTheDocument();
  expect(reason.queryByText(/chưa được cập nhật|Chưa tải được/)).not.toBeInTheDocument();
  expect(dialog.getByRole("region", { name: "Vì sao cần nhập hàng?" }).querySelector(".td-badge")).toBeNull();
  expect(block(dialog, "Đề xuất nhập hàng").getByText(/Chưa đủ thông tin để gợi ý nhập hàng/)).toBeInTheDocument();
  expect(dialog.queryByText(/Vì sao dự báo như vậy/)).not.toBeInTheDocument();
  expect(await openGuide(reason, "Xem tồn kho có thể bán dự kiến").findByText(/Chưa vẽ được tồn kho dự kiến vì mặt hàng chưa có số liệu bán gần đây hoặc chưa có dự báo/)).toBeInTheDocument();
});

it("keeps the rest of the evidence when the stock projection cannot be read", async () => {
  mocks.api.stockProjection.mockRejectedValue(new Error("Không tải được"));
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await openGuide(openGuide(dialog, "Vì sao cần nhập hàng?"), "Xem tồn kho có thể bán dự kiến").findByText(/Chưa tính được tồn kho dự kiến lúc này/)).toBeInTheDocument();
  expect(dialog.getByRole("region", { name: "Đề xuất nhập hàng" })).toBeInTheDocument();
  expect(dialog.queryByRole("img", { name: /Biểu đồ tồn kho có thể bán dự kiến/ })).not.toBeInTheDocument();
});

it("says a large forecast error in a few words, with a link straight to the forecast tab's quality block", async () => {
  const weeks = [1, 2, 3].map((n) => ({ asOf: `2026-11-0${n}`, days: 7, actual: 10, model: 16.4, mean28: 12 }));
  mocks.api.forecast.mockResolvedValue({
    asOf: "2026-12-02", stale: false, status: "OK",
    forecast: {
      model: "LIGHTGBM_V2", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 60,
      details: { quantiles: null, drivers: [], events: [], selectionReason: "MODEL", warnings: [], backtest: { count: 3, weeks, model: { wape: 0.64, bias: 0.64 }, mean28: { wape: 0.2, bias: 0.2 } } },
    },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: 2 })),
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const reason = openGuide(dialog, "Vì sao cần nhập hàng?");
  const alert = await reason.findByText("Dự báo còn sai lệch lớn.", { exact: false });
  expect(alert.closest(".wo-alert")).toHaveTextContent(/^Dự báo còn sai lệch lớn\. Xem chất lượng dự báo →$/);
  expect(reason.queryByText(/Các mốc dự kiến có thể thay đổi/)).not.toBeInTheDocument();
  fireEvent.click(reason.getByRole("button", { name: "Xem chất lượng dự báo →" }));
  expect(dialog.getByRole("tab", { name: "Dự báo bán hàng" })).toHaveAttribute("aria-selected", "true");
  const quality = await dialog.findByRole("region", { name: "Chất lượng dự báo" });
  await waitFor(() => expect(document.activeElement).toBe(within(quality).getByRole("heading", { level: 4, name: "Chất lượng dự báo" })));
});

it("ties the deadline, the delivery time and the stock-out day in one row inside the card, before its button", async () => {
  const suggestion = { qty: 10, amount: 200000, unitCost: 20000, urgency: "MEDIUM", confidence: "MEDIUM", orderByDate: "2026-12-05", stockoutDate: "2026-12-10", supplierId: "s", supplierName: "Nhà cung cấp A", leadTimeDays: 5, minOrderQty: 1, orderMultiple: 1, calculation: { rawNeed: 9.4, leadTimeSource: "HISTORY" } };
  const shortage = { now: { periods: [{ fromOffset: 7, toOffset: 27, from: "2026-12-10", to: "2026-12-30", days: 21, units: 18 }], days: 21, units: 18, beyondHorizon: true }, ifOrdered: { periods: [], days: 0, units: 0, beyondHorizon: false }, orderArrivalOffset: 5 };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView({ stockoutDate: "2026-12-10", stockoutInDays: 7, gapDays: 0, shortage, suggestion }) }] });
  mocks.api.stockProjection.mockResolvedValue({
    startDate: "2026-12-03", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
    projection: { basis: "FORECAST", stock: Array.from({ length: 28 }, (_, day) => Math.max(0, 9 - day)), demand: Array(28).fill(1), sellableStart: 10, writeOff: Array(28).fill(0), withOrder: null,
      shortage: shortage.now, arrivals: [], stockoutOffset: 7, safetyStock: 2, leadTimeDays: 5 },
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const card = await dialog.findByRole("region", { name: "Đề xuất nhập hàng" });
  const timeline = within(card).getByLabelText("Hạn đặt, thời gian giao và ngày hết hàng");
  expect([...timeline.querySelectorAll(":scope > div")].map((cell) => cell.textContent)).toEqual(["Đặt chậm nhất05/12", "Thời gian giao5 ngày", "Dự kiến hết hàng10/12Nếu không đặt thêm"]);
  await waitFor(() => expect(sentence(card, ".od-conclusion")).toBe("Dự kiến đủ hàng đến ngày nhận 08/12, trước khi nhận còn khoảng 5 cái."));
  expect(within(card).getByText("Nếu đặt hôm nay (03/12)")).toHaveClass("od-scenario");
  // Only the date and the quantity are bold; no red box; the delivery time not said twice; the button after the timing.
  expect([...card.querySelectorAll(".od-conclusion strong")].map((bold) => bold.textContent)).toEqual(["08/12", "5 cái"]);
  expect(card.querySelector(".ov-warning")).toBeNull();
  // Once in the timeline; the same row in words (shown instead of it only in a narrow card) is its only other place.
  expect(within(card).getAllByText(/5 ngày/).filter((node) => !node.closest(".od-compact"))).toHaveLength(1);
  expect(sentence(card, ".od-compact")).toBe("Đặt chậm nhất ngày 05/12Thời gian giao 5 ngày. Dự kiến hết hàng ngày 10/12 nếu không đặt thêm.");
  const timing = card.querySelector(".od-timing")!;
  expect(timing.compareDocumentPosition(within(card).getByRole("link", { name: "Nhập hàng" }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  // The opening does not say the stock-out day a second time. "Vì sao…" tells the same timeline as part of what happens now.
  const opening = dialog.getByRole("region", { name: "Tình hình tồn kho" });
  expect(opening.querySelector(".ov-figures")).toBeNull();
  const why = openGuide(dialog, "Vì sao cần nhập hàng?");
  const now = within(why.getByRole("region", { name: "Hiện tại · 03/12" }));
  expect(now.queryByText(/dự kiến hết hàng ngày/)).not.toBeInTheDocument();
  expect([...now.getByLabelText("Hạn đặt, thời gian giao và ngày hết hàng").querySelectorAll(":scope > div")].map((cell) => cell.textContent)).toEqual([
    "Đặt chậm nhất05/12", "Giao hàng 5 ngày", "Dự kiến hết hàng10/12Nếu không đặt thêm",
  ]);
  const ifToday = within(why.getByRole("region", { name: "Nếu đặt hàng hôm nay" }));
  expect(await ifToday.findByText("Dự kiến đủ hàng bán đến ngày nhận.")).toHaveClass("ws-conclusion", "ok");
  expect([...ifToday.getByLabelText("Nhu cầu và lượng hàng trước khi nhận").querySelectorAll(":scope > div")].map((row) => row.textContent)).toEqual([
    "Nhu cầu bán từ 03/12–07/125 cái", "Lượng còn trước khi nhận hàng5 cái",
  ]);
});

it("shows a covered alert as resolved, with the orders that cover it and nothing to order", async () => {
  const order = { poId: "po-2", poCode: "PO-2", qty: 40, arrivalDate: "2026-12-04", overdue: false };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView({ state: "COVERED", coveredBy: "ORDER", severity: null, onOrder: 40, incoming: [order] }) }] });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const opening = await dialog.findByRole("region", { name: "Tình hình tồn kho" });
  // Enough, said once beside the goods on the way and counting them, so the stock alone is not read as enough; no card.
  expect(sentence(opening, ".od-headline")).toBe("10 cái có thể bán");
  expect([...opening.querySelectorAll(".od-incoming")].map((line) => line.textContent)).toEqual(["Còn chờ 40 cái · Dự kiến nhận 04/12"]);
  // One order: its line is enough, the list is right below; no link down to it.
  expect(within(opening).queryByRole("button", { name: "Xem tình hình nhập hàng" })).not.toBeInTheDocument();
  expect(sentence(opening, ".od-covered p")).toBe("Chưa cần nhập thêm hàng trong thời gian tới, đã tính hàng đang về.");
  expect(within(opening).getAllByText(/Chưa cần nhập thêm hàng/)).toHaveLength(1);
  expect(dialog.queryByRole("region", { name: "Việc cần làm" })).not.toBeInTheDocument();
  // Nothing to order: no row for the quantity, and the first row asks why nothing is needed.
  expect(dialog.queryByRole("button", { name: /^Vì sao đề xuất nhập/ })).not.toBeInTheDocument();
  // The row stays for the grounds and the chart, without saying it again.
  const covered = openGuide(dialog, "Vì sao chưa cần nhập thêm?");
  expect(covered.getByRole("button", { name: /^Xem tồn kho có thể bán dự kiến/ })).toBeInTheDocument();
  // Told as what happens now only: the same sentence and the order, no stage of a new order that is not suggested.
  expect([...covered.getByRole("region", { name: "Hiện tại · 03/12" }).querySelectorAll(".ws-line")].map((line) => line.textContent)).toEqual([
    "Chưa cần nhập thêm hàng trong thời gian tới, đã tính hàng đang về.", "Còn chờ 40 cái · Dự kiến nhận 04/12",
  ]);
  expect(covered.queryByRole("region", { name: "Nếu đặt hàng hôm nay" })).not.toBeInTheDocument();
  expect(covered.queryByText(/đủ đáp ứng nhu cầu/)).not.toBeInTheDocument();
  const orders = block(dialog, "Tình hình nhập hàng");
  expect(orders.getByText("PO-2")).toBeInTheDocument();
  // Covered: no advice on the order, nothing said again about being enough.
  expect(orders.queryByText(/^Nên |đủ hàng|Chưa cần nhập/)).not.toBeInTheDocument();
  expect(dialog.getAllByText(/Tồn kho và đơn đang về cập nhật lúc/)).toHaveLength(1);
  // The action and the order's detail both open the order: one name for one place, so a list of links says whose order each opens.
  expect(dialog.getAllByRole("link", { name: "Xem đơn PO-2" })).toHaveLength(1);
  fireEvent.click(orders.getByRole("button", { name: /PO-2/ }));
  expect(dialog.getAllByRole("link", { name: "Xem đơn PO-2" }).map((link) => link.getAttribute("href"))).toEqual(["/purchases/po-2", "/purchases/po-2"]);
  expect(dialog.queryByRole("link", { name: /Nhập/ })).not.toBeInTheDocument();
});

it("lists the orders still to come in one frame by the day the stock counts them on, each opening on its own to its detail and receipts", async () => {
  const overdue = { poId: "po-8", poCode: "PO-8", qty: 8, orderedQty: 10, receivedQty: 2, partlyReceived: true, arrivalDate: "2026-12-01", overdue: true, supplierName: "Xưởng A",
    orderDate: "2026-11-20", receipts: [{ date: "2026-11-28", code: "PN-1", qty: 2 }] };
  const waiting = { poId: "po-9", poCode: "PO-9", qty: 20, arrivalDate: "2026-12-06", overdue: false, supplierName: "Xưởng B" };
  const done = { poId: "po-5", poCode: "PO-5", status: "COMPLETED", orderDate: "2026-11-15", expectedDate: null, orderedQty: 12, receivedQty: 12, supplierName: "Xưởng A", receipts: [{ date: "2026-11-25", code: "PN-0", qty: 12 }] };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView({ state: "ORDER_LATE", onOrder: 28, hasOverdueOrder: true, incoming: [waiting, overdue], recentOrders: [done] }) }] });
  mocks.api.stockProjection.mockResolvedValue({
    startDate: "2026-12-03", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
    projection: { basis: "FORECAST", stock: [7, 12, 9, 26, 23, 20, 17, 14, 11, 8, 5, 2, 0, 0], demand: Array(14).fill(3), withOrder: null,
      arrivals: [{ offset: 1, poCode: "PO-8", qty: 8, overdue: true }, { offset: 3, poCode: "PO-9", qty: 20, overdue: false }], stockoutOffset: 12, safetyStock: 4, leadTimeDays: 5 },
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const region = dialog.getByRole("region", { name: "Tình hình nhập hàng" });
  const orders = within(region);
  // The opening: what is left in all and the order to look at, never each order again; a way down to the list.
  const opening = dialog.getByRole("region", { name: "Tình hình tồn kho" });
  expect([...opening.querySelectorAll(".od-incoming")].map((line) => line.textContent)).toEqual(["Còn chờ 28 cái từ 2 đơn", "1 đơn quá ngày giao"]);
  expect(opening.querySelector(".od-now")).not.toHaveTextContent(/PO-9/);
  fireEvent.click(within(opening).getByRole("button", { name: "Xem tình hình nhập hàng" }));
  expect(document.activeElement).toBe(region.querySelector("h4"));
  // What is still to come is said once, in the opening: the list starts at once.
  expect(region.querySelector(".ip-lead")).toBeNull();
  expect(region).not.toHaveTextContent(/Còn chờ 28 cái từ 2 đơn|1 đơn quá ngày giao/);
  // By the day the projected stock counts each on: the late one only assumed, said so beside the day it was due.
  await waitFor(() => expect(region.querySelector(".ip-day")).toHaveTextContent("04/12 · Tạm tính về"));
  const items = within(orders.getByRole("list", { name: "Đơn đang chờ nhận" })).getAllByRole("listitem");
  expect(items.map((item) => [item.querySelector(".ip-day")?.textContent, item.querySelector(".ip-code")?.textContent, item.querySelector(".ip-qty")?.textContent, item.querySelector(".ip-flags")?.textContent ?? null])).toEqual([
    ["04/12 · Tạm tính về", "PO-8", "Còn chờ8 cái", "Quá ngày giao 01/12·Đã nhận 2 cái"],
    ["06/12 · Dự kiến nhận", "PO-9", "Còn chờ20 cái", null],
  ]);
  expect(items[0].querySelector(".ip-flag.bad")).toHaveTextContent("Quá ngày giao 01/12");
  expect(orders.getByText("Ngày tạm tính chỉ dùng trong dự báo tồn kho, không phải lịch giao đã xác nhận.")).toBeInTheDocument();
  // Nothing behind the rows is built before it is opened; no link inside a row's button.
  expect(orders.queryByRole("link")).not.toBeInTheDocument();
  const calls = mocks.api.stockProjection.mock.calls.length;
  const lateRow = within(items[0]).getAllByRole("button")[0];
  expect(lateRow).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(lateRow);
  expect(lateRow).toHaveAttribute("aria-expanded", "true");
  const late = within(items[0]);
  expect([...items[0].querySelectorAll(".ip-facts > div")].map((cell) => cell.textContent)).toEqual(["Nhà cung cấpXưởng A", "Ngày đặt20/11", "Đã đặt10 cái", "Đã nhận2 cái"]);
  // The opening already asks to confirm this order's day again: not said twice; what to do with the rest stays.
  expect(late.queryByText("Nên xác nhận lại ngày giao với nhà cung cấp.")).not.toBeInTheDocument();
  expect(late.getByText("Nếu nhà cung cấp xác nhận không giao phần còn lại, hãy xử lý phần giao thiếu tại đơn hàng để hệ thống tính lại nhu cầu nhập.")).toBeInTheDocument();
  expect(late.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("aria-label"), link.getAttribute("href")])).toEqual([["Xem đơn PO-8 ", "Xem đơn PO-8", "/purchases/po-8"]]);
  fireEvent.click(late.getByRole("button", { name: "Xem lịch sử nhận hàng · 1 phiếu" }));
  const history = within(late.getByRole("region", { name: "Lịch sử nhận hàng PO-8" }));
  expect(history.getAllByRole("row").map((row) => row.textContent)).toEqual(["Ngày nhậnPhiếu nhậpSố đã nhận", "28/11PN-12 cái"]);
  // One receipt that is all that came in: no total under it.
  expect(items[0].querySelector(".ip-history-total")).toBeNull();
  // Closing the row closes its history with it.
  fireEvent.click(lateRow);
  fireEvent.click(lateRow);
  expect(late.queryByRole("region", { name: "Lịch sử nhận hàng PO-8" })).not.toBeInTheDocument();
  // An order not received yet: no history to open, nothing made up for what came in.
  fireEvent.click(within(items[1]).getAllByRole("button")[0]);
  const next = within(items[1]);
  expect([...items[1].querySelectorAll(".ip-facts > div")].map((cell) => cell.textContent)).toEqual(["Nhà cung cấpXưởng B", "Đã đặtChưa xác định", "Đã nhậnChưa xác định"]);
  expect(next.queryByRole("button", { name: /Xem lịch sử nhận hàng/ })).not.toBeInTheDocument();
  expect(next.queryByText(/^Nên /)).not.toBeInTheDocument();
  expect(mocks.api.stockProjection.mock.calls.length).toBe(calls);
  // No list of each delivery again; the way to the chart opens it where it is, as it stands.
  expect(dialog.queryByRole("button", { name: /^Xem tình hình sau khi nhận hàng/ })).not.toBeInTheDocument();
  fireEvent.click(orders.getByRole("button", { name: "Xem biểu đồ tồn kho tính cả hàng đang về" }));
  expect(dialog.getByRole("button", { name: /^Xem tồn kho có thể bán dự kiến/, expanded: true })).toBeInTheDocument();
  // Done lately: folded, how many, never a total.
  expect(orders.queryByRole("list", { name: "Các đơn đã hoàn tất" })).not.toBeInTheDocument();
  const recent = openGuide(orders as never, "Đơn đã hoàn tất gần đây · 1 đơn");
  const doneItem = within(recent.getByRole("list", { name: "Các đơn đã hoàn tất" })).getByRole("listitem");
  expect(doneItem.querySelector(".ip-done-line")?.textContent).toBe("PO-5 · Đã nhận đủ 12 cái · Nhận đủ ngày 25/11");
  // Opening the group shows the list only: each order's detail, and its receipts, open one layer at a time.
  expect(doneItem.querySelector(".ip-detail")).toBeNull();
  fireEvent.click(within(doneItem).getAllByRole("button")[0]);
  expect(doneItem.querySelector(".ip-detail")).not.toBeNull();
  expect(within(doneItem).queryByRole("region", { name: "Lịch sử nhận hàng PO-5" })).not.toBeInTheDocument();
  expect(recent.getByText("Chỉ hiển thị các đơn đã nhận đủ hoặc đã đóng có lần nhận hàng trong 14 ngày gần đây.")).toBeInTheDocument();
  expect(mocks.api.hide).not.toHaveBeenCalled();
});

it("does not put the orders and the projected stock together, nor draw a line for the plan, when they were read on different days", async () => {
  const waiting = { poId: "po-9", poCode: "PO-9", qty: 20, arrivalDate: "2026-12-06", overdue: false, supplierName: "Xưởng B" };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView({ state: "ORDER_PARTIAL", onOrder: 20, incoming: [waiting],
    suggestion: { qty: 14, amount: 280000, unitCost: 20000, urgency: "HIGH", confidence: "MEDIUM", orderByDate: "2026-12-04", stockoutDate: "2026-12-06", supplierId: "s", supplierName: "Nhà cung cấp A", leadTimeDays: 5, minOrderQty: 1, orderMultiple: 1 } }) }] });
  mocks.api.stockProjection.mockResolvedValue({
    startDate: "2026-12-02", evaluatedAt: "2026-12-02T07:05:00.000Z", forecastAsOf: "2026-12-01",
    projection: { basis: "FORECAST", stock: [7, 4, 1, 0, 20, 17, 14, 11, 8, 5, 2, 0, 0, 0], demand: Array(14).fill(3), withOrder: null,
      arrivals: [{ offset: 4, poCode: "PO-9", qty: 20, overdue: false }], stockoutOffset: 3, safetyStock: 4, leadTimeDays: 5 },
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const orders = block(dialog, "Tình hình nhập hàng");
  expect(await orders.findByText("Chưa xác định ngày dùng trong dự báo vì danh sách đơn và tồn kho dự kiến không cùng lần tính.")).toBeInTheDocument();
  // The order keeps its own day; none of the projected days is lent to it.
  expect(dialog.getByRole("region", { name: "Tình hình nhập hàng" }).querySelector(".ip-day")).toHaveTextContent("06/12 · Dự kiến nhận");
  expect(orders.queryByText(/Ngày tạm tính|Tạm tính về/)).not.toBeInTheDocument();
  // The order is not in the line drawn: the way to the chart does not say it is.
  expect(orders.getByRole("button", { name: "Xem biểu đồ tồn kho dự kiến" })).toBeInTheDocument();
  const what = openGuide(openGuide(dialog, "Vì sao cần nhập thêm?"), "Xem tồn kho có thể bán dự kiến");
  expect(await what.findByText("Đề xuất và tồn kho dự kiến được tính ở hai ngày khác nhau nên biểu đồ chưa vẽ đường tồn kho có đơn mới.", undefined, { timeout: 15000 })).toBeInTheDocument();
  expect(what.queryByText(/Tồn kho có thể bán nếu đặt thêm/)).not.toBeInTheDocument();
});

it("with nothing to suggest, plans only the next order from the orders on the way, with the guess it rests on", async () => {
  const overdue = { poId: "po-8", poCode: "PO-8", qty: 8, arrivalDate: "2026-12-01", overdue: true, supplierName: "Xưởng A" };
  const waiting = { poId: "po-9", poCode: "PO-9", qty: 20, arrivalDate: "2026-12-06", overdue: false, supplierName: "Xưởng B" };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView({ state: "ORDER_LATE", onOrder: 28, hasOverdueOrder: true, incoming: [waiting, overdue], suggestion: null }) }] });
  mocks.api.stockProjection.mockResolvedValue({
    startDate: "2026-12-03", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
    projection: { basis: "FORECAST", stock: [7, 12, 9, 26, 23, 20, 17, 14, 11, 8, 5, 2, 0, 0], demand: Array(14).fill(3), withOrder: null,
      arrivals: [{ offset: 1, poCode: "PO-8", qty: 8, overdue: true }, { offset: 3, poCode: "PO-9", qty: 20, overdue: false }], stockoutOffset: 12, safetyStock: 4, leadTimeDays: 5 },
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const row = await dialog.findByRole("button", { name: /^Kế hoạch nhập hàng/ });
  expect(row).toHaveTextContent("Xem thời điểm dự kiến cần nhập tiếp");
  const plan = openGuide(dialog, "Kế hoạch nhập hàng");
  expect(plan.queryByLabelText("Số lượng nhập thử")).not.toBeInTheDocument();
  expect(plan.queryByText(/Chi phí nhập dự kiến|Dự kiến hết hàng/)).not.toBeInTheDocument();
  expect(plan.getByText("Sau khi nhận hàng từ các đơn đang về (lần nhận cuối dự kiến 06/12):")).toBeInTheDocument();
  expect(plan.getByText("Ngày nhận của một số đơn là ngày hệ thống tạm tính.")).toBeInTheDocument();
  // After the last order lands (06/12) the stock is under 4 on 14/12; 5 days to deliver.
  expect(dialog.getByRole("region", { name: "Kế hoạch nhập hàng" }).querySelector(".pl-pair")).toHaveTextContent("09/12Ngày đặtGiao 5 ngày14/12Cần nhận chậm nhất");
  expect(plan.getByText("Để duy trì mức tồn kho dự phòng.")).toBeInTheDocument();
  expect(dialog.getByRole("region", { name: "Kế hoạch nhập hàng" }).querySelector(".pl-empty")).toBeNull();
  expect(plan.getByRole("button", { name: /^Xem biểu đồ tồn kho có thể bán/ })).toBeInTheDocument();
  expect(plan.queryByText("Xem căn cứ lịch nhập tiếp theo")).not.toBeInTheDocument();
});

it("offers only the buttons that fit where the orders stand, with no repeated link to the suggestions", async () => {
  const order = { poId: "po-7", poCode: "PO-7", qty: 40, arrivalDate: "2026-12-09", overdue: false };
  const suggestion = { qty: 14, amount: 280000, unitCost: 20000, urgency: "HIGH", confidence: "MEDIUM", orderByDate: null, stockoutDate: null, supplierId: "s", supplierName: "A", leadTimeDays: 5, minOrderQty: 1, orderMultiple: 1 };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView({ state: "ORDER_LATE", onOrder: 40, incoming: [order], suggestion }) }] });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect((await dialog.findAllByRole("link", { name: "Xem đơn PO-7" })).map((link) => link.getAttribute("href"))).toEqual(["/purchases/po-7"]);
  // The order's own detail opens it too; nothing to add there to the opening's "giao sớm hơn".
  const orders = block(dialog, "Tình hình nhập hàng");
  fireEvent.click(orders.getByRole("button", { name: /PO-7/ }));
  expect(dialog.getAllByRole("link", { name: "Xem đơn PO-7" })).toHaveLength(2);
  expect(orders.queryByText(/giao sớm/)).not.toBeInTheDocument();
  expect(dialog.getByRole("link", { name: "Nhập thêm" })).toHaveAttribute("href", "/app/replenishment?variant=variant");
  // The late order first, its button beside it; the quantity to order besides after it, with its own button last.
  const todoCard = dialog.getByRole("region", { name: "Việc cần làm" });
  expect(todoCard.querySelector(".od-todo")).toHaveTextContent("Liên hệ nhà cung cấp để kiểm tra khả năng giao sớm đơn PO-7.Xem đơn PO-7");
  expect(todoCard.querySelector(".od-todo")).not.toHaveTextContent(/đặt thêm/);
  const more = within(todoCard).getByRole("group", { name: "Đề xuất nhập thêm" });
  expect(more).toHaveTextContent(/^Đề xuất nhập thêm14 cáiNhà cung cấpAChi phí dự kiến280.000 đNếu đặt thêm hôm nay \(03\/12\)Giao hàng 5 ngày · Dự kiến nhận đơn mới 08\/12/);
  expect(more).not.toHaveTextContent(/Đặt chậm nhất|Đặt ngay/);
  expect(within(more).getByRole("link", { name: "Nhập thêm" })).toBeInTheDocument();
  expect(dialog.queryByRole("link", { name: /gợi ý nhập/i })).not.toBeInTheDocument();
  expect(dialog.getAllByRole("link").filter((link) => link.getAttribute("href")?.startsWith("/app/replenishment"))).toHaveLength(1);
  // "Vì sao…" does not tell the order and the new order again: only its grounds.
  openGuide(dialog, "Vì sao có nguy cơ thiếu hàng?");
  const region = dialog.getByRole("region", { name: "Vì sao có nguy cơ thiếu hàng?" });
  expect(region.querySelector(".wo-order, .wo-more, .wo-scenario")).toBeNull();
  expect(within(region).getByRole("button", { name: /^Xem tồn kho có thể bán dự kiến/ })).toBeInTheDocument();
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

it("says a pace counted from the recent average as its method under the figure, with no quality label", async () => {
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView() }] });
  mocks.api.forecast.mockResolvedValue({
    asOf: "2026-12-02", stale: false, status: "OK",
    forecast: { model: "MEAN_28", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: null, seriesDays: 20, details: { selectionReason: "FEW_CLEAN_DAYS", warnings: [] } },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: 3 })),
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const reason = openGuide(dialog, "Vì sao cần nhập hàng?");
  expect(await reason.findByText("Nhu cầu được tính theo mức bán trung bình gần đây.")).toBeInTheDocument();
  const region = dialog.getByRole("region", { name: "Vì sao cần nhập hàng?" });
  expect(region.querySelector(".td-badge")).toBeNull();
  expect(region.querySelector(".wo-alert.warn")).toBeNull();
  expect(reason.queryByText("Hệ thống đang tính theo mức bán trung bình gần đây.")).not.toBeInTheDocument();
});

it("says a failed read of the forecast as such, with a way to read it again, and keeps the stock and the suggestion", async () => {
  mocks.api.forecast.mockRejectedValueOnce(Object.assign(new Error("boom"), { status: 500 }));
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const reason = openGuide(dialog, "Vì sao cần nhập hàng?");
  expect(await reason.findByText("Chưa tải được chi tiết dự báo bán hàng.")).toBeInTheDocument();
  expect(reason.queryByText(/chưa được cập nhật|Chưa có dự báo bán hàng/)).not.toBeInTheDocument();
  expect(block(dialog, "Tình hình tồn kho").getByText("10 cái")).toBeInTheDocument();
  const calls = mocks.api.forecast.mock.calls.length;
  fireEvent.click(reason.getByRole("button", { name: "Thử lại" }));
  await waitFor(() => expect(mocks.api.forecast.mock.calls.length).toBe(calls + 1));
  // Read again: the product has no forecast (404), said as such.
  expect(await reason.findByText("Chưa có dự báo bán hàng cho mặt hàng này.")).toBeInTheDocument();
});

it("does not say the forecast is missing when only its detail is, and the stock was walked on a forecast", async () => {
  mocks.api.stockProjection.mockResolvedValue({
    startDate: "2026-12-03", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
    projection: { basis: "FORECAST", stock: [7, 4, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], demand: Array(14).fill(3), withOrder: null, arrivals: [], stockoutOffset: 3, safetyStock: 4, leadTimeDays: 5 },
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const reason = openGuide(dialog, "Vì sao cần nhập hàng?");
  await waitFor(() => expect(mocks.api.forecast).toHaveBeenCalled());
  await waitFor(() => expect(mocks.api.stockProjection).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(reason.queryByText("Chưa có dự báo bán hàng cho mặt hàng này.")).not.toBeInTheDocument();
});

it("still shows the alert when no forecast exists for the product", async () => {
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await openGuide(dialog, "Vì sao cần nhập hàng?").findByText("Chưa có dự báo bán hàng cho mặt hàng này.")).toBeInTheDocument();
  expect(block(dialog, "Tình hình tồn kho").getByText("10 cái")).toBeInTheDocument();
  // Opening in place: a chevron down (turned up once open), never the arrow of a way elsewhere.
  const why = dialog.getByRole("button", { name: /^Vì sao cần nhập hàng/ });
  expect(why).toHaveAttribute("aria-expanded", "true");
  expect(why.querySelector(".sb-guide-arrow.down")).not.toBeNull();
  expect(dialog.getByRole("button", { name: /^Xem chi tiết dự báo bán hàng/ }).querySelector(".sb-guide-arrow.down")).toBeNull();
  fireEvent.click(dialog.getByRole("tab", { name: "Dự báo bán hàng" }));
  const forecastTab = within(dialog.getByRole("tabpanel", { name: "Dự báo bán hàng" }));
  // No forecast: said once, and the blocks that only read a forecast are not repeated empty.
  expect(await forecastTab.findAllByText("Chưa có dự báo cho mặt hàng này.")).toHaveLength(1);
  expect(dialog.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent)).toEqual(["Dự báo bán hàng"]);
  expect(forecastTab.queryByText(/Chưa có dự báo để giải thích|chưa có kết quả kiểm tra|Chưa có thông tin dự báo/)).not.toBeInTheDocument();
  expect(forecastTab.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
});

it("says once that the forecast could not be read, reads it again on Thử lại, and opens Tab 2's rows in place", async () => {
  mocks.api.forecast.mockReset()
    .mockRejectedValueOnce(Object.assign(new Error("Server error."), { status: 500 }))
    .mockResolvedValue({
      asOf: "2026-11-29", stale: false, status: "OK",
      forecast: { model: "SES", dailyRate: 2, totals: { d7: 14, d14: 28, d28: 56 }, wape: null, confidence: "MEDIUM", seriesDays: 56 },
      history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: index % 3 })),
    });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("tab", { name: "Dự báo bán hàng" }));
  const forecastTab = within(dialog.getByRole("tabpanel", { name: "Dự báo bán hàng" }));
  expect(await forecastTab.findByText("Chưa tải được dự báo bán hàng.")).toBeInTheDocument();
  // One state, not four blocks each saying there is no forecast.
  expect(forecastTab.queryByText(/Chưa có dự báo/)).not.toBeInTheDocument();
  expect(dialog.queryAllByRole("heading", { level: 4 })).toHaveLength(0);
  expect(mocks.api.forecast).toHaveBeenCalledTimes(1);
  fireEvent.click(forecastTab.getByRole("button", { name: "Thử lại" }));
  expect(await forecastTab.findByText(/^Dự kiến bán trong/)).toBeInTheDocument();
  expect(mocks.api.forecast).toHaveBeenCalledTimes(2);
  expect(forecastTab.queryByText("Chưa tải được dự báo bán hàng.")).not.toBeInTheDocument();
  // The rows of the tab open in place: a chevron down, never the arrow of a way elsewhere.
  const tech = dialog.getByRole("button", { name: /^Xem thông tin kỹ thuật/ });
  expect(tech.querySelector(".sb-guide-arrow.down")).not.toBeNull();
  // Switching the chart between week and day reads nothing again.
  const byDay = forecastTab.queryByRole("button", { name: "Theo ngày" });
  if (byDay) fireEvent.click(byDay);
  expect(mocks.api.forecast).toHaveBeenCalledTimes(2);
});

it("keeps the forecast read earlier on view when reading it again fails, says so once in Tab 2, and reads again on Thử lại", async () => {
  const good = {
    asOf: "2026-11-29", stale: false, status: "OK",
    forecast: { model: "SES", dailyRate: 2, totals: { d7: 14, d14: 28, d28: 56 }, wape: null, confidence: "MEDIUM", seriesDays: 56 },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: index % 3 })),
  };
  mocks.api.forecast.mockReset().mockResolvedValueOnce(good);
  const first = renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  let dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("tab", { name: "Dự báo bán hàng" }));
  expect(await within(dialog.getByRole("tabpanel", { name: "Dự báo bán hàng" })).findByText(/^Dự kiến bán trong/)).toBeInTheDocument();
  // The detail closed (the page left and opened again): the forecast read stays kept for this session.
  first.unmount();

  // Opened again, the read fails: the forecast read before stays, said once to be the earlier one, with a way to read again.
  let answer!: (value: unknown) => void;
  mocks.api.forecast.mockRejectedValueOnce(Object.assign(new Error("Server error."), { status: 500 })).mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  dialog = within(await screen.findByRole("dialog"));
  // The alert tab does not decide on the earlier forecast: it keeps its own failed state.
  expect(await openGuide(dialog, "Vì sao cần nhập hàng?").findByText("Chưa tải được chi tiết dự báo bán hàng.")).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("tab", { name: "Dự báo bán hàng" }));
  const tab = within(dialog.getByRole("tabpanel", { name: "Dự báo bán hàng" }));
  expect(await tab.findByText(/^Chưa cập nhật được dự báo bán hàng\. Đang hiển thị kết quả đã tải lúc \d{2}:\d{2}\.$/)).toBeInTheDocument();
  expect(tab.getAllByRole("alert")).toHaveLength(1);
  expect(tab.getByText(/^Dự kiến bán trong/)).toBeInTheDocument();
  expect(tab.queryByText(/Chưa tải được dự báo bán hàng|Chưa có dự báo/)).not.toBeInTheDocument();
  // While it is read again the earlier forecast stays on view; once read, the warning goes.
  fireEvent.click(tab.getByRole("button", { name: "Thử lại" }));
  expect(await tab.findByRole("button", { name: "Đang tải lại…" })).toBeDisabled();
  expect(tab.getByText(/^Dự kiến bán trong/)).toBeInTheDocument();
  answer(good);
  await waitFor(() => expect(tab.queryByText(/^Chưa cập nhật được dự báo bán hàng/)).not.toBeInTheDocument());
  expect(tab.getByText(/^Dự kiến bán trong/)).toBeInTheDocument();
  expect(mocks.api.forecast).toHaveBeenCalledTimes(3);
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
  // No re-run weeks: the forecasts that were given are the check, named as such, the two figures from their own weeks.
  const trust = within(await dialog.findByRole("region", { name: "Chất lượng dự báo" }));
  expect(await trust.findByText("Đối chiếu dự báo 7 ngày đã đưa ra · 2 tuần · 16/11–29/11/2026")).toHaveClass("fq-scope");
  expect(trust.getByRole("group", { name: "Kết quả kiểm tra dự báo" })).toHaveTextContent("Đối chiếu dự báo 7 ngày đã đưa ra · 2 tuần · 16/11–29/11/2026Bán thực tế trung bình mỗi tuần6 cáiMức lệch dự báo trung bình mỗi tuần2,5 cái");
  // Above what sold in both weeks: the warning of the label, said once with its weeks, then that the check is short.
  expect(trust.getByText("Cần lưu ý sai lệch")).toHaveClass("td-badge", "q-off");
  expect(trust.getByText(/^Dự báo/, { selector: "p.fq-line" })).toHaveTextContent("Dự báo cao hơn thực tế ở 2/2 tuần được kiểm tra.");
  expect(trust.getByText("Mới kiểm tra 2 tuần.")).toBeInTheDocument();
  expect(trust.queryByText(/%/)).not.toBeInTheDocument();
  // The chart of those weeks at once, named as given; no sentence or link about the adjustments (Tab 3 checks re-run weeks only).
  expect(await trust.findByRole("img", { name: /^Biểu đồ dự báo đã đưa ra và số thực bán của 2 tuần được kiểm tra/ })).toBeInTheDocument();
  expect(trust.getByText(/^Chỉ tính các tuần đã kết thúc, có dự báo đưa ra trước ngày đầu tuần/, { selector: ".fq-chart-note" })).toBeInTheDocument();
  expect(trust.queryByRole("button", { name: "Xem kết quả trước và sau điều chỉnh →" })).not.toBeInTheDocument();
  // One row for the figures; none for the methods, scored on other weeks than these.
  expect(trust.getAllByRole("button", { expanded: false }).map((button) => button.textContent)).toEqual(["Xem số liệu kiểm tra chi tiết"]);
  const given = openGuide(trust, "Xem số liệu kiểm tra chi tiết");
  expect(given.queryByText(/^Đây là các dự báo 7 ngày đã đưa ra/)).not.toBeInTheDocument();
  const table = within(given.getByRole("table", { name: "Dự báo đã đưa ra và số thực bán của từng tuần được kiểm tra" }));
  expect(table.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Tuần", "Dự báo", "Thực bán", "Chênh lệch"]);
  expect(table.getAllByRole("row").slice(1).map((row) => [...row.querySelectorAll("th,td")].map((cell) => cell.textContent))).toEqual([
    ["23–29/11", "7Dự báo gốc: 10", "6", "Cao hơn 1"], ["16–22/11", "10", "6", "Cao hơn 4"], ["Tổng", "17", "12", ""],
  ]);
  // The forecast before the level correction is beside the one given, for reference; the gap and the measures are of the one given.
  expect(given.getByText(/^Dự báo gốc là dự báo của mô hình trước khi tự điều chỉnh mức bán/)).toBeInTheDocument();
  // The measures of those weeks; the re-run's day rules are not said of them.
  expect([...given.getByRole("region", { name: "Chỉ số kiểm tra" }).querySelectorAll("dd")].map((cell) => cell.textContent)).toEqual(["2,5 cái/tuần", "41,7%", "Cao hơn 42%"]);
  expect(given.getByText("Khi số bán ít, chênh lệch vài cái có thể tạo ra tỷ lệ sai số và sai lệch tổng lượng rất lớn.")).toBeInTheDocument();
  // No group of how the check was made; the sales not net of returns stay said under the table.
  expect(given.queryByRole("region", { name: "Cách kiểm tra" })).not.toBeInTheDocument();
  expect(given.getByText("Thực bán là số bán tại quầy, chưa trừ hàng trả.")).toHaveClass("fq-note");
  expect(given.queryByText(/dự báo 14 hoặc 28 ngày/)).not.toBeInTheDocument();
  expect(given.queryByText(/ít nhất 4 ngày/)).not.toBeInTheDocument();
  expect(given.getByRole("link", { name: "Tìm hiểu cách hệ thống kiểm tra dự báo" })).toHaveAttribute("href", "/app/forecast-guide#quy-trinh-kiem-chung");
  expect(mocks.api.forecastHistory).toHaveBeenCalled();
  // The forecast tab only points to the correction; the card is in the tab of the shop's adjustments.
  const factors = within(dialog.getByRole("region", { name: "Yếu tố ảnh hưởng đến dự báo" }));
  // Without the days to total, only what is known to be applied; no pair worked back from the scale.
  // A stored result without its measurements: no factor rows made up, said once.
  expect(factors.getByText("Chưa có kết quả ước tính riêng cho các yếu tố của dự báo này.")).toBeInTheDocument();
  expect(factors.queryByRole("list", { name: "Các yếu tố ảnh hưởng" })).not.toBeInTheDocument();
  // The large level correction in the main part, with its reason (the scale is the one in use); no totals worked back
  // from the scale without the days to total them.
  expect(factors.getByRole("region", { name: "Điều chỉnh từ dữ liệu cửa hàng" }).textContent).toBe(
    "Điều chỉnh từ dữ liệu cửa hàngDự báo được tự điều chỉnh giảm 30% trên toàn kỳ, vì các tuần đối chiếu gần đây có số bán ngày thường thấp hơn dự báo gốc.Xem căn cứ tự điều chỉnh mức bán →",
  );
  // What the adjustment changed stands out in the adjustments' colour, the sentence does not.
  expect(factors.getByText("giảm 30%", { selector: "strong" })).toHaveClass("fc-adjust-change");
  // A link to another tab opens it from the start of the dialog, not at the depth the link was read at.
  const scrolled = vi.fn();
  Element.prototype.scrollIntoView = scrolled;
  fireEvent.click(factors.getByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán →" }));
  expect(dialog.getByRole("tab", { name: "Điều chỉnh theo cửa hàng" })).toHaveAttribute("aria-selected", "true");
  expect(scrolled).toHaveBeenCalledWith({ block: "start" });
  expect(scrolled.mock.contexts[0]).toHaveClass("td-detail");
  const applied = within(await dialog.findByRole("region", { name: "Điều chỉnh đang áp dụng" }));
  // …at the part the link named: the level correction's basis is open, then brought into view.
  const level = within(applied.getByRole("region", { name: "Tự điều chỉnh mức bán" }));
  expect(level.getByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán" })).toHaveAttribute("aria-expanded", "true");
  await waitFor(() => expect(scrolled).toHaveBeenCalledWith({ behavior: "smooth", block: "start" }));
  // The level's part: its value by its title and the reason, read whole without opening anything.
  expect(applied.getByRole("region", { name: "Tự điều chỉnh mức bán" })).toHaveTextContent(/^Tự điều chỉnh mức bánGiảm 30%/);
  // No day multipliers kept: no calendar to open.
  expect(applied.queryByRole("button", { name: "Xem lịch điều chỉnh từng ngày" })).not.toBeInTheDocument();
  expect(applied.getByText("Chưa đủ thông tin để xác định dự báo 28 ngày.")).toBeInTheDocument();
  expect(dialog.getByRole("link", { name: "Tìm hiểu cách hệ thống tự điều chỉnh" })).toHaveAttribute("href", "/app/forecast-guide#dieu-chinh");
});

it("says, in block 4, the last sales day, when the result was saved and that it is of an earlier analysis, from ids alone", async () => {
  mocks.api.forecastHistory.mockResolvedValue({ items: [] });
  const made = (status: string, run: { id: string; madeAt: string }) => ({
    asOf: "2026-11-26", stale: true, status, run,
    forecast: { model: status === "OK" ? "LIGHTGBM_V2" : null, modelVersion: "V4", datasetKind: "synthetic-v3", dailyRate: 1, totals: { d7: 7, d14: 14, d28: 28 }, wape: null, confidence: "MEDIUM", seriesDays: 56,
      details: { quantiles: null, drivers: [], events: [], selectionReason: "MODEL", backtest: null, warnings: [] } },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-10-${String(index + 1).padStart(2, "0")}`, units: 1 })),
  });
  mocks.api.forecast.mockResolvedValue(made("OK", { id: "old-run", madeAt: "2026-11-26T19:02:41.000Z" }));
  const { unmount } = renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  let dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("tab", { name: "Dự báo bán hàng" }));
  let info = within(await dialog.findByRole("region", { name: "Thông tin dự báo" }));
  // The forecast's own day and time (its record, not the analysis's end at 02:05), and "lần phân tích trước" from the two ids.
  expect([...document.querySelectorAll(".fi-block .fi-cutoff")].map((line) => line.textContent)).toEqual([
    "Dữ liệu bán hàng được xét đến hết ngày 26/11/2026.", "Kết quả dự báo được lưu lúc 02:02 ngày 27/11/2026.", "Đây là bản dự báo của lần phân tích trước.",
  ]);
  // Block 1 keeps its own advice; block 4 does not say it again.
  expect(info.queryByText(/phân tích lại/)).not.toBeInTheDocument();
  const requests = [mocks.api.forecast.mock.calls.length, mocks.api.summary.mock.calls.length];
  const tech = openGuide(info, "Xem thông tin kỹ thuật");
  expect(tech.getByText("Mã lần phân tích")).toBeInTheDocument();
  expect(tech.getByText("old-run").tagName).toBe("CODE");
  expect(tech.queryByText(/lưu lúc|Lịch sử bán hàng/)).not.toBeInTheDocument();
  expect([mocks.api.forecast.mock.calls.length, mocks.api.summary.mock.calls.length]).toEqual(requests);
  unmount();

  // No forecast could be made, in the latest analysis: the analysis's result, its run id alone, nothing of a method.
  mocks.api.forecast.mockResolvedValue(made("INSUFFICIENT_DATA", { id: "run", madeAt: "2026-11-30T19:03:10.000Z" }));
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("tab", { name: "Dự báo bán hàng" }));
  info = within(await dialog.findByRole("region", { name: "Thông tin dự báo" }));
  expect([...document.querySelectorAll(".fi-block .fi-cutoff")].map((line) => line.textContent)).toEqual([
    "Dữ liệu bán hàng được xét đến hết ngày 26/11/2026.", "Kết quả phân tích được lưu lúc 02:03 ngày 01/12/2026.",
  ]);
  const bare = openGuide(info, "Xem thông tin kỹ thuật");
  expect(bare.queryByRole("region", { name: "Phương pháp và dữ liệu" })).not.toBeInTheDocument();
  expect(bare.queryByRole("heading", { level: 5 })).not.toBeInTheDocument();
  expect(bare.getByText("run").tagName).toBe("CODE");
});

it("opens, from the forecast tab, the part of the shop's adjustments its link names: the day calendar for days moved", async () => {
  mocks.api.forecastHistory.mockResolvedValue({ items: [] });
  // 30/11 is a Monday: the weekday factor alone, rescaled so each week keeps its total (as abc-ml does).
  const weekday = [1.6, 1, 1, 1, 1, 1, 0.5];
  const multipliers = Array.from({ length: 28 }, (_, index) => (weekday[index % 7] * 7) / 7.1);
  mocks.api.forecast.mockResolvedValue({
    asOf: "2026-11-29", stale: false, status: "OK",
    forecast: { model: "LIGHTGBM_V2", dailyRate: 1, totals: { d7: 7, d14: 14, d28: 28 }, wape: null, confidence: "MEDIUM", seriesDays: 56, dailyRates: multipliers,
      details: { quantiles: null, drivers: [], events: [], selectionReason: "MODEL", backtest: null, warnings: [], adjustments: { weekday }, factorMultipliers: multipliers,
        correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1 },
        factorMeasurements: (["promotion", "price", "events", "closure"] as const).map((key) => ({ key, status: key === "events" ? "MEASURED" as const : "ABSENT" as const, effect: key === "events" ? 0 : undefined, days: key === "events" || key === "closure" ? 28 : 14, from: "2026-11-30", to: key === "events" || key === "closure" ? "2026-12-27" : "2026-12-13" })),
      } },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: 1 })),
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("tab", { name: "Dự báo bán hàng" }));
  const factors = within(await dialog.findByRole("region", { name: "Yếu tố ảnh hưởng đến dự báo" }));
  // Nothing of the four kinds present: one line, no rows.
  expect(factors.queryByRole("list", { name: "Các yếu tố ảnh hưởng" })).not.toBeInTheDocument();
  // Days moved within each week: one plain sentence and the link to the calendar; the days themselves are Tab 3's.
  expect(factors.getByText(/^Không có yếu tố nào trong 4 loại/)).toBeInTheDocument();
  expect(factors.getByRole("region", { name: "Điều chỉnh từ dữ liệu cửa hàng" }).textContent).toBe(
    "Điều chỉnh từ dữ liệu cửa hàngDự báo còn được điều chỉnh theo đặc điểm bán hàng của cửa hàng.Xem lịch điều chỉnh từng ngày →",
  );
  // No pair of totals before and after: that is Tab 3's.
  expect(factors.queryByText(/Dự báo gốc|Sau điều chỉnh/)).not.toBeInTheDocument();
  const scrolled = vi.fn();
  Element.prototype.scrollIntoView = scrolled;
  fireEvent.click(factors.getByRole("button", { name: "Xem lịch điều chỉnh từng ngày →" }));
  expect(dialog.getByRole("tab", { name: "Điều chỉnh theo cửa hàng" })).toHaveAttribute("aria-selected", "true");
  const applied = within(await dialog.findByRole("region", { name: "Điều chỉnh đang áp dụng" }));
  // The calendar open, brought into view, the focus on its row; the level correction's basis left closed.
  const calendarRow = applied.getByRole("button", { name: "Xem lịch điều chỉnh từng ngày" });
  expect(calendarRow).toHaveAttribute("aria-expanded", "true");
  expect(document.getElementById("fc-adjust-days")).not.toBeNull();
  await waitFor(() => expect(scrolled).toHaveBeenCalledWith({ behavior: "smooth", block: "start" }));
  await waitFor(() => expect(document.activeElement).toBe(calendarRow));
  expect(applied.getByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán" })).toHaveAttribute("aria-expanded", "false");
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
  // Layer 1: what was checked, the sales a week and the official MAE of the same weeks, the side as the weeks went.
  expect(metrics.getByText("Kiểm tra lại dự báo 7 ngày · 2 tuần · 22/11–05/12/2026")).toHaveClass("fq-scope");
  expect(metrics.getByRole("group", { name: "Kết quả kiểm tra dự báo" })).toHaveTextContent("Bán thực tế trung bình mỗi tuần10 cáiMức lệch dự báo trung bình mỗi tuần1 cái");
  expect(metrics.getByText("Tổng lượng gần bằng, nhưng từng tuần vẫn có sai lệch.")).toBeInTheDocument();
  expect(metrics.getByText("Mới kiểm tra 2 tuần.")).toBeInTheDocument();
  // The chart at once, with its two series and where the forecast comes from; no row of its own.
  expect(await metrics.findByRole("img", { name: /^Biểu đồ dự báo khi kiểm tra và số thực bán của 2 tuần được kiểm tra/ })).toBeInTheDocument();
  expect(metrics.getByText("Dự báo khi kiểm tra", { selector: ".td-chart-legend span" })).toBeInTheDocument();
  expect(metrics.getByText("Chỉ so sánh những ngày còn hàng và có thông tin tồn kho rõ ràng; mỗi tuần cần ít nhất 4 ngày đủ điều kiện.")).toHaveClass("fq-chart-note");
  expect(metrics.queryByText(/dữ liệu có trước từng tuần|Hệ thống dự báo lại từng tuần/)).not.toBeInTheDocument();
  // What the adjustments did on the same two weeks, in one sentence, and the way to Tab 3's weekly check.
  expect(metrics.getByText("Trong 2 tuần kiểm tra, sau điều chỉnh dự báo lệch ít hơn khoảng 1 cái mỗi tuần.")).toBeInTheDocument();
  expect(metrics.queryByText(/%/)).not.toBeInTheDocument();
  // Rows closed, without subtitles; no guide link on the first layer.
  expect(metrics.getAllByRole("button", { expanded: false }).map((button) => button.textContent)).toEqual(["Xem số liệu kiểm tra chi tiết"]);
  expect(metrics.queryByRole("link")).not.toBeInTheDocument();
  const section = openGuide(metrics, "Xem số liệu kiểm tra chi tiết");
  const table = within(section.getByRole("table", { name: "Dự báo khi kiểm tra và số thực bán của từng tuần được kiểm tra" }));
  // The forecast in use only, what sold, and the gap in units; nothing of the adjustments (Tab 3 keeps them).
  expect(table.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Tuần", "Ngày được tính", "Dự báo", "Thực bán", "Chênh lệch"]);
  expect(table.getAllByRole("row").slice(1).map((row) => [...row.querySelectorAll("th,td")].map((cell) => cell.textContent))).toEqual([
    ["29/11–05/12", "5/7", "11", "10", "Cao hơn 1"],
    ["22–28/11", "—", "9", "10", "Thấp hơn 1"], // an older week: its days not kept, never taken as 7
    ["Tổng", "", "20", "20", ""],
  ]);
  expect(section.getByText("Đơn vị: cái")).toBeInTheDocument();
  expect(section.getByText("Cả dự báo và thực bán trong một dòng chỉ tính trên các ngày đủ điều kiện.")).toBeInTheDocument();
  expect(section.getByText("Kết quả này chưa lưu số ngày được tính của từng tuần.")).toBeInTheDocument();
  expect(section.queryByText(/Dự báo gốc|Sau điều chỉnh|Chưa rõ nguồn điều chỉnh|Bắt đầu/)).not.toBeInTheDocument();
  expect([...section.getByRole("region", { name: "Chỉ số kiểm tra" }).querySelectorAll("dd")].map((cell) => cell.textContent)).toEqual(["1 cái/tuần", "10%", "Bằng nhau"]);
  // The rule of the days is beside the chart: no group of how the check was made, no 7-day line.
  expect(section.queryByRole("region", { name: "Cách kiểm tra" })).not.toBeInTheDocument();
  expect(section.queryByText(/ít nhất 4 ngày|dự báo 14 hoặc 28 ngày/)).not.toBeInTheDocument();
  // Nothing opens under the row.
  expect(section.queryAllByRole("button", { expanded: false })).toEqual([]);
  // No simple methods scored: no comparison row that would open on one method.
  expect(metrics.queryByRole("button", { name: /So sánh các phương pháp dự báo/ })).not.toBeInTheDocument();

  // The link: Tab 3 at block B, its title focused; block A and the weeks' rows stay closed, nothing asked again.
  const requests = [mocks.api.forecast.mock.calls.length, mocks.api.forecastHistory.mock.calls.length];
  const scrolled = vi.fn();
  Element.prototype.scrollIntoView = scrolled;
  fireEvent.click(metrics.getByRole("button", { name: "Xem kết quả trước và sau điều chỉnh →" }));
  expect(dialog.getByRole("tab", { name: "Điều chỉnh theo cửa hàng" })).toHaveAttribute("aria-selected", "true");
  const landed = await dialog.findByRole("region", { name: "Kết quả kiểm tra từng tuần" });
  await waitFor(() => expect(document.activeElement).toBe(within(landed).getByRole("heading", { level: 4, name: "Kết quả kiểm tra từng tuần" })));
  expect(scrolled).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
  expect(scrolled.mock.contexts.some((element) => (element as HTMLElement).id === "fc-adjust-weeks")).toBe(true);
  expect(within(dialog.getByRole("region", { name: "Điều chỉnh đang áp dụng" })).getByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán" })).toHaveAttribute("aria-expanded", "false");
  expect(within(landed).getByRole("button", { name: "Xem số liệu và căn cứ từng tuần" })).toHaveAttribute("aria-expanded", "false");
  expect([mocks.api.forecast.mock.calls.length, mocks.api.forecastHistory.mock.calls.length]).toEqual(requests);
  const weekRows = [
    ["29/11–05/12Bắt đầu tự điều chỉnh mức bánĐã dùng: tự điều chỉnh mức bán tăng 20% · điều chỉnh theo dữ liệu cửa hàng", "5/7", "12", "11", "10", "Sát hơn 1Mức lệch 2 → 1Xem căn cứ"],
    // An older forecast: its days not kept, never taken as 7; its decision kept alone, no basis; the shop's part told apart.
    ["22–28/11Đã dùng: điều chỉnh theo dữ liệu cửa hàng", "—", "8", "9", "10", "Sát hơn 1Mức lệch 2 → 1"],
  ];
  // Today's decision against its four conditions, the weeks it read and, behind the icon, how it works: in the adjustment tab.
  fireEvent.click(dialog.getByRole("tab", { name: "Điều chỉnh theo cửa hàng" }));
  await dialog.findByRole("region", { name: "Điều chỉnh đang áp dụng" });
  // Not applied: one sentence by the stored reason, the basis closed under it.
  const card = within(dialog.getByRole("region", { name: "Tự điều chỉnh mức bán" }));
  expect(card.getByText("Chưa tự điều chỉnh mức bán vì các tuần đối chiếu còn lệch khác nhau.")).toBeInTheDocument();
  expect(dialog.queryByRole("region", { name: "Mức bán của mặt hàng" })).not.toBeInTheDocument();
  // The same weeks, open in the adjustment tab, with from which week the forecast was adjusted.
  const weeksBlock = within(dialog.getByRole("region", { name: "Kết quả kiểm tra từng tuần" }));
  // Layer 1: the scope, the weeks closer and farther, the mean gap before → after in units; no share; the weeks drawn at once.
  expect(weeksBlock.getByText("2 tuần kiểm tra · Cả 2 tuần có tổng dự báo thay đổi từ 1% trở lên")).toBeInTheDocument();
  expect(within(weeksBlock.getByRole("list", { name: "Số tuần theo kết quả" })).getAllByRole("listitem").map((item) => [item.className, item.textContent])).toEqual([["wc-tile closer", "2 tuầnDự báo sát hơn"]]);
  expect(weeksBlock.getByRole("group", { name: "Mức lệch trước và sau điều chỉnh" })).toHaveTextContent(
    "Mức lệch trung bình mỗi tuầnTrước điều chỉnh2 cái→Sau điều chỉnh1 cáiLệch ít hơn khoảng 1 cái mỗi tuần.",
  );
  expect(weeksBlock.queryByText(/WAPE|Tỷ lệ sai số|Bias|Mức chênh được tính|Tính trên cả/)).not.toBeInTheDocument();
  expect(weeksBlock.queryByRole("table")).not.toBeInTheDocument();
  // The chart: oldest first, each week in words for a screen reader; its figures open on focus and on a tap, Esc closes them.
  const chart = within(weeksBlock.getByRole("group", { name: "Biểu đồ so sánh từng tuần: dự báo trước điều chỉnh, sau điều chỉnh và thực bán, đơn vị cái" }));
  const weekButtons = chart.getAllByRole("button");
  expect(weekButtons.map((button) => button.getAttribute("aria-label"))).toEqual([
    "Tuần 22–28/11/2026: trước điều chỉnh 8, sau điều chỉnh 9, thực bán 10 cái; mức lệch 2 → 1 cái; sát hơn 1 cái.",
    "Tuần 29/11–05/12/2026: trước điều chỉnh 12, sau điều chỉnh 11, thực bán 10 cái; mức lệch 2 → 1 cái; sát hơn 1 cái.",
  ]);
  expect(weekButtons.map((button) => button.querySelector(".wg-result")?.textContent)).toEqual(["Sát hơn 1 cáiMức lệch 2 → 1", "Sát hơn 1 cáiMức lệch 2 → 1"]);
  fireEvent.focus(weekButtons[1]);
  expect(chart.getByRole("tooltip")).toHaveTextContent("Tuần 29/11–05/12/2026Trước điều chỉnh12 cáiSau điều chỉnh11 cáiThực bán10 cáiMức lệch2 → 1 cáiSát hơn 1 cái");
  fireEvent.blur(weekButtons[1]);
  expect(chart.queryByRole("tooltip")).not.toBeInTheDocument();
  fireEvent.click(weekButtons[0]);
  expect(weekButtons[0]).toHaveAttribute("aria-expanded", "true");
  expect(chart.getByRole("tooltip")).toHaveTextContent(/^Tuần 22–28\/11\/2026/);
  fireEvent.keyDown(weekButtons[0], { key: "Escape" });
  expect(chart.queryByRole("tooltip")).not.toBeInTheDocument();
  expect(weeksBlock.getByText("Chỉ so sánh những ngày còn hàng và có thông tin tồn kho rõ ràng; mỗi tuần cần ít nhất 4 ngày đủ điều kiện.")).toBeInTheDocument();
  const weeksRow = weeksBlock.getByRole("button", { name: "Xem số liệu và căn cứ từng tuần" });
  fireEvent.click(weeksRow);
  // Layer 2: the exact figures, newest first, the rule said once in layer 1 and not again here.
  expect(weeksBlock.queryByText(/dữ liệu có trước từng tuần|chỉ tính các tuần có tổng dự báo/)).not.toBeInTheDocument();
  expect(weeksBlock.getByText("Kết quả này chưa lưu số ngày được tính của một số tuần.")).toBeInTheDocument();
  expect(weeksBlock.getByRole("link", { name: "Tìm hiểu cách kiểm tra lại dự báo" })).toHaveAttribute("href", "/app/forecast-guide#quy-trinh-kiem-chung");
  const weeksTable = within(weeksBlock.getByRole("table"));
  expect(weeksTable.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Tuần", "Ngày được tính", "Số lượng (cái)", "Kết quả", "Trước điều chỉnh", "Sau điều chỉnh", "Thực bán"]);
  expect(weeksTable.getAllByRole("row").slice(2).map((row) => [...row.querySelectorAll("th,td")].map((cell) => cell.textContent))).toEqual(weekRows);
  // The measures one row deeper, on the weeks compared; S equals T, so one table.
  fireEvent.click(weeksBlock.getByRole("button", { name: "Xem chỉ số đánh giá" }));
  const weekMeasures = within(weeksBlock.getByRole("table", { name: "Trên 2 tuần có tổng dự báo thay đổi từ 1% trở lên" }));
  expect(weekMeasures.getAllByRole("row").slice(1).map((row) => [...row.querySelectorAll("th,td")].map((cell) => cell.textContent))).toEqual([
    ["Mức lệch trung bình mỗi tuần (MAE, cái)", "2 cái", "1 cái"], ["Tỷ lệ sai số (WAPE)", "20%", "10%"], ["Sai lệch tổng lượng (Bias)", "Bằng nhau", "Bằng nhau"],
  ]);
  expect(weeksBlock.queryByRole("table", { name: /^Trên cả/ })).not.toBeInTheDocument();
  expect(weeksBlock.queryByText(/Mức lệch trung bình \(MAE\): tổng/)).not.toBeInTheDocument();
  // Closing the weeks closes what opened under them.
  fireEvent.click(weeksRow);
  fireEvent.click(weeksRow);
  expect(weeksBlock.getByRole("button", { name: "Xem chỉ số đánh giá" })).toHaveAttribute("aria-expanded", "false");
  // A week's basis opens under it, dated, in a few sentences; the conditions and the weeks it read one row deeper.
  fireEvent.click(weeksBlock.getByRole("button", { name: "Xem căn cứ điều chỉnh tuần 29/11–05/12" }));
  const basisRegion = weeksBlock.getByRole("region", { name: "Căn cứ điều chỉnh tuần 29/11–05/12/2026" });
  const basis = within(basisRegion);
  expect(basisRegion).toHaveTextContent(/^Căn cứ điều chỉnh tuần 29\/11–05\/12\/2026Dữ liệu đến hết ngày 28\/11\/2026Đã áp dụng tăng 20% theo mức bán của mặt hàng\.Trong 2 tuần đối chiếu gần nhất, số bán đều cao hơn dự báo gốc\. Đạt đủ 4 điều kiện\.Tính trên 2 tuần đối chiếu, số bán bằng 130% dự báo gốc\./);
  expect(basis.getByText("Tuần này dự báo được điều chỉnh theo mức bán của mặt hàng và các yếu tố của cửa hàng.")).toBeInTheDocument();
  expect(basis.queryByRole("list", { name: "Điều kiện tự điều chỉnh" })).not.toBeInTheDocument();
  fireEvent.click(basis.getByRole("button", { name: "Xem các tuần đối chiếu và điều kiện" }));
  expect(within(basis.getByRole("list", { name: "Điều kiện tự điều chỉnh" })).getAllByRole("listitem").map((item) => item.querySelector(".fc-check-state")?.textContent))
    .toEqual(["Đạt", "Đạt", "Đạt", "Đạt"]);
  expect(within(basis.getByRole("table")).getAllByRole("row").slice(1).map((row) => [...row.querySelectorAll("th,td")].map((cell) => cell.textContent))).toEqual([
    ["20–26/11", "5/7", "4", "6", "150% — Cao hơn 50%"], ["13–19/11", "7/7", "4", "5", "125% — Cao hơn 25%"],
  ]);
  fireEvent.click(weeksBlock.getByRole("button", { name: "Thu gọn căn cứ điều chỉnh tuần 29/11–05/12" }));
  expect(weeksBlock.queryByRole("region", { name: /Căn cứ điều chỉnh tuần/ })).not.toBeInTheDocument();
  // Today's own basis behind one row: the weeks it read first, the conditions of this decision under them.
  expect(card.queryByRole("list", { name: "Điều kiện tự điều chỉnh" })).not.toBeInTheDocument();
  fireEvent.click(card.getByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán" }));
  expect(within(card.getByRole("list", { name: "Điều kiện tự điều chỉnh" })).getAllByRole("listitem").map((item) => item.querySelector(".fc-check-state")?.textContent))
    .toEqual(["Đạt", "Chưa đạt", "Chưa xét", "Chưa xét"]);
  expect(card.getByRole("link", { name: "Tìm hiểu cách tính mức điều chỉnh" })).toBeInTheDocument();
  // Two weeks, one drawn per chart… read by a screen reader from oldest to newest, the newest marked in words.
  expect(card.getByText("Chỉ đối chiếu ngày thường còn hàng để bán, không khuyến mãi hoặc thuộc dịp lễ.")).toBeInTheDocument();
  expect(card.getByRole("img").getAttribute("aria-label")).toContain("06–12/11 (gần nhất): dự báo gốc 6, thực bán 4 cái; 20–26/11 (gần nhất): dự báo gốc 4, thực bán 6 cái");
});

it("lists the other alerts by kind of work: several lots as one closed group at their highest level, opened in place with a link each; a low stock on the same matter left out; old information deeper", async () => {
  const signal = (id: string, type: Insight["type"], severity: string, extra: Record<string, unknown> = {}) => ({ id, type, severity, status: "OPEN", reasonCode: "SALES_DROP", suggestedAction: "INVESTIGATE", metrics: { periodDays: 14, recentUnits: 2, previousUnits: 6, dropPct: 66.7 }, lotNumber: null, expirationDate: null, lastDetectedAt: "2026-11-30T00:00:00Z", current: true, dataAsOf: "2026-11-29", finishedAt: null, ...extra });
  const lot = (id: string, severity: string, reasonCode: string, lotNumber: string, suggestedAction = "QUARANTINE") =>
    signal(id, "EXPIRATION_RISK", severity, { reasonCode, suggestedAction, lotNumber, expirationDate: "2026-12-20", metrics: { lotQuantity: 4 } });
  mocks.api.inventoryOutlook.mockResolvedValue({
    state: "READY", latestRun: run, ruleFresh: true, forecastReady: true, warnings: [], hasSyntheticSku: false,
    summary: { totalSku: 1, byPriority: { CRITICAL: 1, HIGH: 0, MEDIUM: 0, LOW: 0 }, withoutCurrentPriority: 0 }, page: 1, pageSize: 1, total: 1,
    items: [{ variantId: "variant", sku: "DEMO-A", productName: "Áo thử", category: "Áo", priority: "CRITICAL", replenishment: null, signals: [
      signal("alert", "STOCKOUT_RISK", "HIGH"),
      lot("l1", "LOW", "DEMAND_BELOW_STOCK_BEFORE_EXPIRY", "L-NEAR", "PROMOTE"), lot("l2", "CRITICAL", "EXPIRED_IN_STOCK", "L-OUT", "PREPARE_SCRAP"), lot("l3", "HIGH", "AT_HANDLING_MARK", "L-MARK"),
      signal("b", "DECLINING_SALES", "HIGH", { reasonCode: "DECLINE_POSSIBLY_STOCKOUT" }), signal("low", "LOW_STOCK", "HIGH", { reasonCode: "BELOW_REORDER_POINT" }),
      signal("old", "OVERSTOCK", "HIGH", { current: false }),
    ] }],
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const region = await dialog.findByRole("region", { name: "Cảnh báo khác của mặt hàng" });
  const others = within(region);
  const current = within(others.getByRole("list", { name: "Các cảnh báo khác hiện tại" }));
  const heads = () => current.getAllByRole("listitem").filter((row) => row.parentElement?.classList.contains("oa-list")).map((row) => row.querySelector(".oa-title")?.textContent);
  expect(heads()).toEqual(["3 lô có cảnh báo hạn dùng", "Số lượng bán giảm 66,7%"]);
  // The drop flagged by the server says so at once, under its figure; the low stock on the same matter is nowhere.
  expect(region).toHaveTextContent("14 ngày đến 29/11 so với 14 ngày trước đóSố bán giảm có thể do có ngày hết hàng.");
  expect(region).not.toHaveTextContent(/Sắp hết hàng|Xem thêm|cách ly|Nên /);

  // The group: one real button over its whole head, closed, with the group's highest level; no link inside it.
  const head = others.getByRole("button", { name: /^3 lô có cảnh báo hạn dùng/ });
  expect(head).toHaveAttribute("aria-expanded", "false");
  expect(head).toHaveTextContent("3 lô có cảnh báo hạn dùng1 hết hạn · 1 đến mốc xử lý · 1 cận hạnKhẩn cấp");
  expect(head.querySelector("button, a")).toBeNull();
  expect(others.queryByRole("button", { name: /lô L-/ })).not.toBeInTheDocument();
  fireEvent.click(head);
  expect(head).toHaveAttribute("aria-expanded", "true");
  const panel = document.getElementById(head.getAttribute("aria-controls")!)!;
  const lots = within(within(panel).getByRole("list", { name: "3 lô có cảnh báo hạn dùng" }));
  expect(lots.getAllByRole("listitem").map((row) => [row.querySelector(".oa-title")?.textContent, row.querySelector(".oa-facts")?.textContent?.replace(/\/\d{4}/g, ""), row.querySelector(".oa-note")?.textContent ?? null, row.querySelector(".ai-sev")?.textContent]))
    .toEqual([
      ["Lô hàng đã hết hạn", "Lô L-OUT · Hạn dùng 20/12 · 4 cái trong lô theo cảnh báo", "Hướng xử lý: chuẩn bị hủy", "Khẩn cấp"],
      ["Lô hàng đã đến mốc xử lý", "Lô L-MARK · Hạn dùng 20/12 · 4 cái trong lô theo cảnh báo", null, "Cao"],
      ["Lô cận hạn", "Lô L-NEAR · Hạn dùng 20/12 · 4 cái trong lô theo cảnh báo", null, "Thấp"],
    ]);
  expect(lots.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Đi đến cảnh báo lô L-OUT", "Đi đến cảnh báo lô L-MARK", "Đi đến cảnh báo lô L-NEAR"]);
  fireEvent.click(head);
  expect(head).toHaveAttribute("aria-expanded", "false");
  expect(others.queryByRole("button", { name: "Đi đến cảnh báo lô L-OUT" })).not.toBeInTheDocument();

  // The old one: not counted with them, no level, no figure; its name and the day its data runs to (with its year once the
  // real clock is far from the fixture's days).
  expect(others.queryByRole("list", { name: "Các cảnh báo có thông tin cũ" })).not.toBeInTheDocument();
  const stale = openGuide(others as never, "Xem 1 cảnh báo có thông tin cũ");
  expect(stale.getByText("Thông tin này chưa được cập nhật.")).toBeInTheDocument();
  expect([...stale.getByRole("list", { name: "Các cảnh báo có thông tin cũ" }).querySelectorAll(".oa-row")].map((row) => row.textContent?.replace(/\/\d{4}/g, ""))).toEqual(["Tồn kho dưDữ liệu đến 29/11Đi đến cảnh báo →Thông tin cũ"]);

  // A lot's own link goes to its own alert; one no longer in the list says so instead of opening something else.
  fireEvent.click(head);
  fireEvent.click(others.getByRole("button", { name: "Đi đến cảnh báo lô L-MARK" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(await screen.findByText("Cảnh báo này không còn trong danh sách hiện tại, có thể đã hết sau lần phân tích gần nhất.")).toBeInTheDocument();
});

it("says once when the other alerts cannot be read, without breaking the alert", async () => {
  mocks.api.inventoryOutlook.mockRejectedValue(new Error("boom"));
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText("Chưa tải được các cảnh báo khác.")).toBeInTheDocument();
  expect(dialog.queryByRole("region", { name: "Cảnh báo khác của mặt hàng" })).not.toBeInTheDocument();
  expect(dialog.getByRole("region", { name: "Tình hình tồn kho" })).toBeInTheDocument();
  // Without a live read of the stock the suggestion comes from the same source: its failure is said, never read as no need.
  const card = block(dialog, "Đề xuất nhập hàng");
  expect(card.getByRole("alert")).toHaveTextContent("Chưa tải được đề xuất nhập hàng. Hệ thống chưa thể cho biết mặt hàng này có cần nhập hay không.");
  expect(card.queryByText(/Chưa đủ thông tin để gợi ý/)).not.toBeInTheDocument();
  const calls = mocks.api.inventoryOutlook.mock.calls.length;
  fireEvent.click(card.getByRole("button", { name: "Thử lại" }));
  await waitFor(() => expect(mocks.api.inventoryOutlook.mock.calls.length).toBe(calls + 1));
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
  const list = within(await dialog.findByRole("region", { name: "Cảnh báo khác của mặt hàng" }));
  // Listed at once, each with its own way; no heading of its own, no advice.
  expect(list.queryByRole("heading", { name: "Chi tiết cảnh báo" })).not.toBeInTheDocument();
  expect(list.getAllByRole("button", { name: /^Đi đến cảnh báo/ }).map((button) => button.getAttribute("aria-label"))).toEqual(["Đi đến cảnh báo nguy cơ hết hạn", "Đi đến cảnh báo bán chậm"]);
  expect(list.queryByText(/Khuyến nghị:/)).not.toBeInTheDocument();

  // Going there closes the alert, shows the list the other one is in and points at its card.
  fireEvent.click(list.getByRole("button", { name: "Đi đến cảnh báo nguy cơ hết hạn" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await waitFor(() => expect(document.querySelector('[data-insight-id="lot"]')).toHaveClass("is-focused"));
  expect(document.querySelector('[data-insight-id="alert"]')).toBeNull();
});

it("out of stock with an order on the way: the order, the step and the chart, none of the blocks of placing an order", async () => {
  const late = { poId: "po-8", poCode: "PO-8", qty: 40, arrivalDate: "2026-11-25", overdue: true, supplierName: "Xưởng A", orderedQty: 40, receivedQty: 0 };
  mocks.api.listAll.mockResolvedValue({ page: 1, pageSize: 10, total: 1, items: [{ ...stockout, supply: supplyView({
    state: "ORDER_LATE", severity: "CRITICAL", stockAvailable: 0, sellableStock: 0, sellableNow: 0, onOrder: 40, hasOverdueOrder: true, incoming: [late],
    stockoutDate: "2026-12-03", stockoutInDays: 0, restockInDays: 1, restockSource: "OPEN_PO", gapDays: 1,
    shortage: { now: { periods: [{ fromOffset: 0, toOffset: 0, from: "2026-12-03", to: "2026-12-03", days: 1, units: 3 }], days: 1, units: 3, beyondHorizon: false }, ifOrdered: null, orderArrivalOffset: null },
  }) }] });
  mocks.api.stockProjection.mockResolvedValue({
    startDate: "2026-12-03", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
    projection: { basis: "FORECAST", stock: [0, 37, 34, 31, 28, 25, 22, 19, 16, 13, 10, 7, 4, 1], demand: Array(14).fill(3), withOrder: null,
      arrivals: [{ offset: 1, poCode: "PO-8", qty: 40, overdue: true }], stockoutOffset: 0, safetyStock: 4, leadTimeDays: 5 },
  });
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: /Xem căn cứ/ }))[0]);
  const dialog = within(await screen.findByRole("dialog"));
  const opening = within(dialog.getByRole("region", { name: "Tình hình tồn kho" }));
  expect(await opening.findByText("Hiện không còn hàng có thể bán")).toBeInTheDocument();
  // One order: the quantity is in its card only.
  expect(opening.queryByText(/^Đang chờ nhận/)).not.toBeInTheDocument();
  const orders = within(opening.getByRole("region", { name: "Đơn hàng đang chờ nhận" }));
  expect(orders.getByText("Quá ngày giao")).toBeInTheDocument();
  expect(orders.getByText("Còn chờ nhận").nextElementSibling).toHaveTextContent("40 cái");
  expect(await orders.findByText("Nếu hàng về ngày 04/12 như hệ thống tạm tính, dự kiến có hàng bán trở lại từ ngày này. Nếu giao muộn hơn, thời gian thiếu hàng có thể kéo dài.")).toBeInTheDocument();
  const todo = within(opening.getByRole("region", { name: "Việc cần làm" }));
  expect(todo.getByText("Liên hệ nhà cung cấp để xác nhận lại ngày giao.")).toBeInTheDocument();
  expect(todo.getByRole("link", { name: "Xem đơn PO-8" })).toHaveAttribute("href", "/purchases/po-8");
  // Nothing of placing an order, and the orders are not listed a second time.
  expect(dialog.queryByRole("region", { name: /^Đề xuất nhập/ })).not.toBeInTheDocument();
  expect(dialog.queryByRole("button", { name: /^Vì sao/ })).not.toBeInTheDocument();
  expect(dialog.queryByRole("button", { name: /^Kế hoạch nhập hàng/ })).not.toBeInTheDocument();
  expect(dialog.queryByRole("region", { name: "Tình hình nhập hàng" })).not.toBeInTheDocument();
  expect(dialog.getByRole("button", { name: /^Xem tồn kho có thể bán dự kiến/ })).toBeInTheDocument();
});

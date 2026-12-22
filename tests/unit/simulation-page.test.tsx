import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";

import type { SimulationBasis, SimulationResult } from "@/api/profit-simulation";
import { SimulationPage } from "@/pages/ai-insights/simulation/simulation-page";

const mocks = vi.hoisted(() => ({ search: vi.fn(), basis: vi.fn(), calculate: vi.fn(), response: vi.fn(), listResponse: vi.fn(), permissions: new Set<string>() }));
vi.mock("@/api/profit-simulation", () => ({ searchSimulationVariants: mocks.search, getSimulationBasis: mocks.basis, calculateProfitSimulation: mocks.calculate, getPriceResponse: mocks.response, getListPriceResponse: mocks.listResponse }));
vi.mock("@/components/layout/app-layout", () => ({ AppLayout: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: (code: string) => mocks.permissions.has(code) }) }));

const norm = (text: string | null | undefined) => (text ?? "").replace(/\u00a0/g, " ");
const variant = { id: "v1", sku: "AT-1", name: "Áo thun", isActive: true };
const basis = (overrides: Partial<SimulationBasis> = {}): SimulationBasis => ({
  variant: { ...variant, templateId: "tpl-1", basePrice: "100000.00", costPrice: "60000.00" },
  today: "2026-11-30", asOf: "2026-11-30T05:00:00Z",
  forecast: { status: "READY", start: "2026-12-01", dataAsOf: "2026-11-29", finishedAt: "2026-11-30T02:00:00Z", model: "SES", confidence: "LOW", modelVersion: "v1", datasetKind: "synthetic", totals: { d7: "44.60", d14: "90.40", d28: "180.00" } },
  recent: { days: 28, from: "2026-11-02", to: "2026-11-29", unitsSold: 56, netRevenue: "5600000.00", cogs: "3360000.00", avgNetPrice: "100000.00", discountPercent: "0.00", marginPercent: "40.00" },
  stock: { sellable: 50, incoming: 10 },
  ...overrides,
});
const amounts = (quantity: string, discount: string, profit: string, revenue: string) => ({
  inputs: { quantity, price: "100000.00", unitCost: "60000.00", discountPercent: discount, operatingExpense: null },
  grossSales: "0.00", discountAmount: "0.00", revenue, cogs: "0.00", grossProfit: profit, afterExpense: null,
});
const result: SimulationResult = {
  variant: { id: "v1", name: "Áo thun", sku: "AT-1" },
  period: { start: "2026-12-01", end: "2026-12-07", days: 7 }, calculatedAt: "2026-11-30T05:00:00Z",
  baseline: amounts("45.00", "0.00", "1800000.00", "4500000.00"), scenario: amounts("54.00", "10.00", "1620000.00", "4860000.00"),
  changes: { revenue: { difference: "360000.00", percent: "8.00" }, cogs: { difference: "540000.00", percent: "20.00" }, grossProfit: { difference: "-180000.00", percent: "-10.00" }, afterExpense: null },
  analysis: {
    baseline: { unitNetPrice: "100000.00", unitProfit: "40000.00", marginPercent: "40.00" },
    scenario: { unitNetPrice: "90000.00", unitProfit: "30000.00", marginPercent: "33.33" },
    bridge: { quantityEffect: "360000.00", priceEffect: "-540000.00", costEffect: "0.00" },
    breakeven: { status: "REACHABLE", quantity: "60", increasePercent: "33.33" },
    curve: Array.from({ length: 21 }, (_, index) => ({ quantity: String(index * 4), scenario: String(index * 4 * 30000) })),
    floorPrice: "66666.67",
  },
};

function Where() { const location = useLocation(); return <output data-testid="where">{location.pathname}{location.search}</output>; }
const renderPage = (url = "/app/scenarios?variant=v1") => render(<MemoryRouter initialEntries={[url]}><SimulationPage /><Where /></MemoryRouter>);
const lastCall = () => mocks.calculate.mock.calls[mocks.calculate.mock.calls.length - 1][0];
const waitCalls = (count: number) => waitFor(() => expect(mocks.calculate.mock.calls.length).toBeGreaterThanOrEqual(count), { timeout: 3000 });

beforeEach(() => {
  mocks.permissions = new Set(["analytics.read", "finance.read", "promotions.manage"]);
  mocks.search.mockReset().mockResolvedValue({ items: [variant, { id: "v2", sku: "QJ-1", name: "Quần jeans", isActive: false }], page: 1, pageSize: 8, hasMore: false });
  mocks.basis.mockReset().mockResolvedValue(basis());
  mocks.calculate.mockReset().mockResolvedValue(result);
  mocks.response.mockReset().mockResolvedValue({ status: "UNAVAILABLE", reason: "Chưa có ước lượng." });
  mocks.listResponse.mockReset().mockResolvedValue({ status: "UNAVAILABLE", reason: "Chưa có ước lượng theo giá." });
});

it("explains where the starting point comes from and calculates it right away", async () => {
  renderPage();
  expect(await screen.findByText("Áo thun · AT-1")).toBeInTheDocument();
  expect(norm(screen.getByText("100.000 đ").textContent)).toBe("100.000 đ");
  expect(screen.getByText("45 cái")).toBeInTheDocument();
  expect(screen.getByText(/Dự kiến bán trong 7 ngày tới, tính từ dữ liệu bán đến hết 29\/11\/26/)).toBeInTheDocument();
  expect(screen.getByText("56 cái")).toBeInTheDocument();
  expect(screen.getByText("50 cái có thể bán")).toBeInTheDocument();
  expect(screen.getByText(/Đang về thêm 10 cái/)).toBeInTheDocument();
  expect(screen.queryByText(/giả lập|synthetic/i)).not.toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "Chưa có gì thay đổi so với hiện tại" }, { timeout: 3000 })).toBeInTheDocument();
  expect(screen.queryByRole("img", { name: /Biểu đồ/ })).not.toBeInTheDocument();
  expect(mocks.calculate).toHaveBeenCalledTimes(1);
  expect(lastCall()).toMatchObject({
    variantId: "v1", days: 7, start: "2026-12-01",
    baseline: { quantity: "45.00", price: "100000.00", discountPercent: "0.00", unitCost: "60000.00", operatingExpense: null },
    scenario: { quantity: "45.00", price: "100000.00", discountPercent: "0.00", unitCost: "60000.00", operatingExpense: null },
  });
});

it("turns a quick suggestion into a scenario, explains the result and can switch it off again", async () => {
  renderPage();
  const preset = await screen.findByRole("button", { name: "Giảm giá 10%" });
  fireEvent.click(preset);
  expect(preset).toHaveAttribute("aria-pressed", "true");
  const headline = await screen.findByRole("heading", { name: /giảm giá 10%/ }, { timeout: 3000 });
  expect(norm(headline.textContent).trim()).toBe("Với giảm giá 10%, lợi nhuận gộp giảm 180.000 đ (10%) trong 7 ngày tới.");
  expect(lastCall().scenario).toMatchObject({ discountPercent: "10.00", quantity: "45.00" });
  expect(lastCall().baseline.discountPercent).toBe("0.00");
  expect(screen.getByText(/cần bán ít nhất 60 cái \(nhiều hơn 33,3% so với mốc 45\)/)).toBeInTheDocument();
  expect(await screen.findByRole("img", { name: /Biểu đồ vì sao lợi nhuận gộp thay đổi/ }, { timeout: 5000 })).toBeInTheDocument();
  expect(await screen.findByRole("img", { name: /Biểu đồ lợi nhuận gộp của kịch bản theo số lượng bán/ }, { timeout: 5000 })).toBeInTheDocument();
  fireEvent.click(preset);
  await waitFor(() => expect(lastCall().scenario.discountPercent).toBe("0.00"), { timeout: 3000 });
  expect(preset).toHaveAttribute("aria-pressed", "false");
});

it("reads Vietnamese number formats and shows what was understood", async () => {
  renderPage();
  const price = await screen.findByLabelText("Giá bán");
  fireEvent.change(price, { target: { value: "103.500" } });
  expect(screen.getByText(/Đang nhập: 103\.500 đ/)).toBeInTheDocument();
  await waitFor(() => expect(lastCall().scenario.price).toBe("103500.00"), { timeout: 3000 });
  expect(lastCall().baseline.price).toBe("100000.00");
  fireEvent.change(screen.getByLabelText("Giảm giá"), { target: { value: "7,5" } });
  await waitFor(() => expect(lastCall().scenario.discountPercent).toBe("7.50"), { timeout: 3000 });
});

it("does not calculate while an input is invalid and says which one", async () => {
  renderPage();
  const quantity = await screen.findByLabelText("Số lượng dự kiến bán");
  await waitCalls(1);
  const before = mocks.calculate.mock.calls.length;
  fireEvent.change(quantity, { target: { value: "abc" } });
  expect(await screen.findByText("Số lượng dự kiến bán phải là số không âm, tối đa 2 chữ số thập phân.", { selector: ".sim-error" })).toBeInTheDocument();
  expect(await screen.findByText("Chưa có kết quả")).toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(mocks.calculate.mock.calls.length).toBe(before);
});

it("sends an extra cost only for the scenario, with zero for the reference", async () => {
  renderPage();
  await screen.findByRole("heading", { name: "Chưa có gì thay đổi so với hiện tại" }, { timeout: 3000 });
  fireEvent.click(screen.getByText(/Thêm chi phí phát sinh/));
  fireEvent.change(screen.getByLabelText("Chi phí phát sinh thêm trong kỳ"), { target: { value: "500.000" } });
  await waitFor(() => expect(lastCall().scenario.operatingExpense).toBe("500000.00"), { timeout: 3000 });
  expect(lastCall().baseline.operatingExpense).toBe("0.00");
});

it("works out a quantity above the stock on the sellable stock only, says so and links to replenishment", async () => {
  renderPage();
  fireEvent.change(await screen.findByLabelText("Số lượng dự kiến bán"), { target: { value: "60" } });
  expect(await screen.findByText(/Số lượng dự kiến \(60\) vượt tồn có thể bán \(50\), nên kết quả chỉ tính trên 50 cái\. Hàng đang về \(10 cái\) chưa được tính/, undefined, { timeout: 3000 })).toBeInTheDocument();
  expect(lastCall().scenario.quantity).toBe("50.00");
  expect(lastCall().baseline.quantity).toBe("45.00");
  for (const link of screen.getAllByRole("link", { name: "Xem gợi ý nhập hàng" })) expect(link).toHaveAttribute("href", "/app/replenishment?variant=v1");
});

it("switches the period, recomputing the quantity and keeping the URL in sync", async () => {
  mocks.basis.mockResolvedValue(basis({ stock: { sellable: 500, incoming: 0 } }));
  renderPage();
  await screen.findByRole("heading", { name: "Chưa có gì thay đổi so với hiện tại" }, { timeout: 3000 });
  fireEvent.click(screen.getByRole("button", { name: "14 ngày" }));
  await waitFor(() => expect(lastCall()).toMatchObject({ days: 14, baseline: { quantity: "90.00" }, scenario: { quantity: "90.00" } }), { timeout: 3000 });
  expect(screen.getByTestId("where").textContent).toContain("days=14");
  expect(mocks.basis).toHaveBeenCalledTimes(1);
});

it("uses real sales when there is no forecast, and lets the owner give the quantity when there is nothing", async () => {
  mocks.basis.mockResolvedValue(basis({ forecast: { status: "UNAVAILABLE", reason: "SKU chưa đủ dữ liệu để dự báo." } }));
  const first = renderPage();
  expect(await screen.findByText("Chưa có dự báo phù hợp")).toBeInTheDocument();
  await waitFor(() => expect(lastCall().baseline.quantity).toBe("14.00"), { timeout: 3000 });
  expect(screen.getAllByText(/Theo mức bán thực tế 28 ngày qua/).length).toBeGreaterThan(0);
  first.unmount();

  mocks.calculate.mockClear();
  mocks.basis.mockResolvedValue(basis({ forecast: { status: "UNAVAILABLE", reason: "x" }, recent: { ...basis().recent, unitsSold: 0, avgNetPrice: null, discountPercent: null, marginPercent: null } }));
  renderPage();
  expect(await screen.findByText("Chưa bán được cái nào")).toBeInTheDocument();
  expect(await screen.findByText("Chưa có kết quả")).toBeInTheDocument();
  expect(screen.getAllByText("Hãy nhập số lượng dự kiến bán.").length).toBeGreaterThan(0);
  fireEvent.change(screen.getByLabelText("Số lượng dự kiến bán"), { target: { value: "20" } });
  await waitFor(() => expect(lastCall()).toMatchObject({ baseline: { quantity: "20.00" }, scenario: { quantity: "20.00" } }), { timeout: 3000 });
});

it("shows a calculation error and retries on request", async () => {
  mocks.calculate.mockRejectedValueOnce(new Error("Máy chủ đang bận."));
  renderPage();
  expect(await screen.findByRole("alert", undefined, { timeout: 3000 })).toHaveTextContent("Máy chủ đang bận.");
  fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  expect(await screen.findByRole("heading", { name: "Chưa có gì thay đổi so với hiện tại" }, { timeout: 3000 })).toBeInTheDocument();
  expect(mocks.calculate).toHaveBeenCalledTimes(2);
});

it("finds a product by name or SKU and opens it from the list", async () => {
  renderPage("/app/scenarios?q=%C3%81o");
  expect(await screen.findByText("Chọn một mã hàng để bắt đầu")).toBeInTheDocument();
  expect(mocks.search).toHaveBeenCalledWith("Áo", 1);
  expect(screen.getByLabelText("Tìm sản phẩm hoặc SKU")).toHaveValue("Áo");
  fireEvent.click(await screen.findByRole("button", { name: /Quần jeans/ }));
  await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/app/scenarios?variant=v2"));
  expect(mocks.basis).toHaveBeenCalledWith("v2");
  expect(await screen.findByRole("button", { name: "Đổi mã hàng" })).toBeInTheDocument();
});

it("sends someone without both permissions back to the start page without reading any data", () => {
  mocks.permissions = new Set(["analytics.read"]);
  renderPage();
  expect(screen.getByTestId("where")).toHaveTextContent(/^\/app$/);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Tìm sản phẩm hoặc SKU")).not.toBeInTheDocument();
  expect(mocks.basis).not.toHaveBeenCalled();
  expect(mocks.search).not.toHaveBeenCalled();
});

it("starts from the discount really given lately and only offers bigger discounts as quick suggestions", async () => {
  mocks.basis.mockResolvedValue(basis({ recent: { ...basis().recent, discountPercent: "10.00" } }));
  renderPage();
  await screen.findByRole("heading", { name: "Chưa có gì thay đổi so với hiện tại" }, { timeout: 3000 });
  expect(screen.getByLabelText("Giảm giá")).toHaveValue("10");
  expect(lastCall().baseline.discountPercent).toBe("10.00");
  expect(screen.getByRole("button", { name: "Giảm giá 10%" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Giảm giá 20%" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: /Bán thêm|Giảm giá 5%/ })).not.toBeInTheDocument();
});

it("offers to create the promotion for the whole product with the scenario's discount and period when it earns more", async () => {
  mocks.calculate.mockResolvedValue({ ...result, changes: { ...result.changes, grossProfit: { difference: "90000.00", percent: "5.00" } } });
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Giảm giá 10%" }));
  const link = await screen.findByRole("link", { name: "Tạo khuyến mãi giảm 10%" }, { timeout: 3000 });
  const url = new URL(link.getAttribute("href")!, "http://x");
  expect(url.pathname).toBe("/promotions");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    new: "1", type: "PERCENTAGE", value: "10", scope: "PRODUCT", product: "tpl-1", name: "Giảm 10% Áo thun", from: "2026-12-01", to: "2026-12-07",
  });
  expect(screen.getByText(/áp dụng cho cả sản phẩm \(mọi mã hàng\)/)).toBeInTheDocument();
});

it("does not offer a promotion without the permission or without a new discount", async () => {
  renderPage();
  await screen.findByRole("heading", { name: "Chưa có gì thay đổi so với hiện tại" }, { timeout: 3000 });
  expect(screen.queryByRole("link", { name: /Tạo khuyến mãi/ })).not.toBeInTheDocument();
  mocks.permissions = new Set(["analytics.read", "finance.read"]);
  fireEvent.click(screen.getByRole("button", { name: "Giảm giá 10%" }));
  await screen.findByRole("heading", { name: /giảm giá 10%/ }, { timeout: 3000 });
  expect(screen.queryByRole("link", { name: /Tạo khuyến mãi/ })).not.toBeInTheDocument();
});

it("still offers a promotion for a discount that earns less, as a second choice for clearing stock, and says the profit is lower", async () => {
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Giảm giá 10%" }));
  expect(await screen.findByText(/Mức giảm này làm lợi nhuận gộp trong kỳ thấp hơn hiện tại\. Nếu bạn ưu tiên bán bớt hàng tồn để thu hồi vốn, vẫn có thể tạo khuyến mãi\./, undefined, { timeout: 3000 })).toBeInTheDocument();
  const link = screen.getByRole("link", { name: "Tạo khuyến mãi giảm 10%" });
  expect(link.getAttribute("href")).toContain("value=10");
});

it("does not offer a promotion to someone who cannot manage promotions, even for a discount that earns less", async () => {
  mocks.permissions.delete("promotions.manage");
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "Giảm giá 10%" }));
  expect(await screen.findByText("Mức giảm này không làm lợi nhuận tốt hơn hiện tại nên chưa gợi ý tạo khuyến mãi.", undefined, { timeout: 3000 })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /Tạo khuyến mãi/ })).not.toBeInTheDocument();
});
it("fills the discount and the expected quantity of a price-table row into the scenario", async () => {
  mocks.response.mockResolvedValue({
    status: "READY", start: "2026-12-01", days: 7, model: "LIGHTGBM_V2", selectionReason: "MODEL", clipped: false, plannedPromotion: false,
    levels: [
      { discountPercent: 0, units: 45, upliftPercent: 0, low: 31, high: 63 },
      { discountPercent: 20, units: 74, upliftPercent: 64, low: 52, high: 103 },
    ],
  });
  renderPage();
  expect(await screen.findByText("Giảm 20%")).toBeInTheDocument();
  expect(mocks.response).toHaveBeenCalledWith("v1", 7);
  const callsBefore = mocks.calculate.mock.calls.length;
  fireEvent.click(screen.getAllByRole("button", { name: "Thử mức này" })[1]);
  await waitCalls(callsBefore + 1);
  // 74 are expected at 20% off, but only 50 can be sold now.
  expect(lastCall().scenario).toMatchObject({ discountPercent: "20.00", quantity: "50.00" });
  expect(lastCall().baseline).toMatchObject({ discountPercent: "0.00", quantity: "45.00" });
});

it("fills a new list price, no discount and the quantity expected at that price into the scenario", async () => {
  mocks.listResponse.mockResolvedValue({
    status: "READY", start: "2026-12-01", days: 7, model: "LIGHTGBM_V2", selectionReason: "MODEL", clipped: false, plannedPromotion: false,
    currentPrice: 100000,
    levels: [
      { price: 100000, changePercent: 0, units: 45, upliftPercent: 0, low: 31, high: 63 },
      { price: 110000, changePercent: 10, units: 40, upliftPercent: -11, low: 28, high: 55 },
    ],
  });
  renderPage();
  expect(await screen.findByText("Tăng giá 10%")).toBeInTheDocument();
  expect(mocks.listResponse).toHaveBeenCalledWith("v1", 7);
  const callsBefore = mocks.calculate.mock.calls.length;
  fireEvent.click(screen.getAllByRole("button", { name: "Thử mức này" })[1]);
  await waitCalls(callsBefore + 1);
  expect(lastCall().scenario).toMatchObject({ price: "110000.00", discountPercent: "0.00", quantity: "40.00" });
  expect(lastCall().baseline).toMatchObject({ price: "100000.00", quantity: "45.00" });
  expect(screen.queryByText(/khác với bảng ước lượng/)).toBeNull();
});

const table = {
  status: "READY", start: "2026-12-01", days: 7, model: "LIGHTGBM_V2", selectionReason: "MODEL", clipped: false, plannedPromotion: false,
  levels: [
    { discountPercent: 0, units: 41, upliftPercent: 0, low: 30, high: 55 },
    { discountPercent: 10, units: 46, upliftPercent: 12, low: 33, high: 60 },
    { discountPercent: 20, units: 48, upliftPercent: 17, low: 35, high: 64 },
  ],
};

it("measures against the table's no-discount row, and a quick discount brings the table's quantity along", async () => {
  mocks.response.mockResolvedValue(table);
  mocks.basis.mockResolvedValue(basis({ recent: { ...basis().recent, discountPercent: "5.00" } }));
  renderPage();
  await waitFor(() => expect(lastCall().baseline).toMatchObject({ discountPercent: "0.00", quantity: "41.00" }), { timeout: 3000 });
  expect(screen.getAllByText(/Theo bảng ước lượng, mức không giảm giá/).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "Giảm giá 20%" }));
  await waitFor(() => expect(lastCall().scenario).toMatchObject({ discountPercent: "20.00", quantity: "48.00" }), { timeout: 3000 });
  expect(screen.queryByText(/khác với bảng ước lượng/)).not.toBeInTheDocument();
});

it("says when a typed quantity no longer follows the table and takes the table's quantity back", async () => {
  mocks.response.mockResolvedValue(table);
  renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: "Thử mức này" }))[1]);
  fireEvent.change(screen.getByLabelText("Số lượng dự kiến bán"), { target: { value: "30" } });
  expect(await screen.findByText(/Số lượng 30 cái khác với bảng ước lượng cho mức giảm 10% \(khoảng 46 cái\)/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Lấy lại theo bảng" }));
  expect(screen.getByLabelText("Số lượng dự kiến bán")).toHaveValue("46");
  expect(screen.queryByText(/khác với bảng ước lượng/)).not.toBeInTheDocument();
});

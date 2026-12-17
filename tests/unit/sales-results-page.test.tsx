import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PerformanceAmounts, PerformanceProduct } from "@/api/product-performance";
import type { SalesResults, Trend } from "@/api/sales-results";
import { SalesResultsPage } from "@/pages/ai-insights/sales/sales-results-page";
import { changeOf } from "@/pages/ai-insights/sales/format";

const mocks = vi.hoisted(() => ({ getSalesResults: vi.fn(), getProductTrend: vi.fn(), permissions: new Set<string>() }));
vi.mock("@/api/sales-results", () => ({ getSalesResults: mocks.getSalesResults, getProductTrend: mocks.getProductTrend }));
vi.mock("@/components/layout/app-layout", () => ({ AppLayout: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/ui/modal", () => ({ Modal: ({ children, open, title }: { children: ReactNode; open: boolean; title: string }) => open ? <div aria-label={title} role="dialog">{children}</div> : null }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: (code: string) => mocks.permissions.has(code) }) }));
vi.mock("@/pages/purchases/shared", async (original) => ({ ...(await original<typeof import("@/pages/purchases/shared")>()), today: () => "2026-11-30" }));

const amounts = (o: Partial<{ gross: string; discount: string; cogs: string; sold: number; returned: number; refund: string }> = {}): PerformanceAmounts => {
  const gross = o.gross ?? "0.00";
  const revenue = (Number(gross) - Number(o.discount ?? 0) - Number(o.refund ?? 0)).toFixed(2);
  const cogs = o.cogs ?? "0.00";
  const profit = (Number(revenue) - Number(cogs)).toFixed(2);
  return { unitsSold: o.sold ?? 0, unitsReturned: o.returned ?? 0, grossSales: gross, discountAmount: o.discount ?? "0.00", refundAmount: o.refund ?? "0.00", netRevenue: revenue, netCogs: cogs, grossProfit: profit, marginPercent: Number(revenue) > 0 ? ((Number(profit) * 100) / Number(revenue)).toFixed(2) : null };
};
const compare = (current: PerformanceAmounts, previous: PerformanceAmounts) => ({
  current, previous,
  changes: { unitsSold: changeOf(`${current.unitsSold}.00`, `${previous.unitsSold}.00`), unitsReturned: changeOf(`${current.unitsReturned}.00`, `${previous.unitsReturned}.00`), netRevenue: changeOf(current.netRevenue, previous.netRevenue), grossProfit: changeOf(current.grossProfit, previous.grossProfit) },
});
const product = (id: string, name: string, current: PerformanceAmounts, previous: PerformanceAmounts, category: string | null = null, skus: string[] = []): PerformanceProduct => ({
  id, name, category, ...compare(current, previous), variants: skus.map((sku) => ({ id: `${id}-${sku}`, sku, ...compare(current, previous) })),
});
const slice = (from: string, revenue: string, partial = false) => ({ from, to: from, partial, unitsSold: 1, unitsReturned: 0, grossSales: revenue, discountAmount: "0.00", refundAmount: "0.00", netRevenue: revenue, netCogs: "0.00", grossProfit: revenue });
const trend: Trend = { granularity: "day", points: Array.from({ length: 7 }, (_, index) => ({
  index: index + 1, days: 1, current: slice(`2026-11-${String(23 + index).padStart(2, "0")}`, `${(index + 1) * 100}.00`), previous: slice(`2026-11-${String(16 + index).padStart(2, "0")}`, `${(index + 1) * 90}.00`),
})) };

const items = [
  product("p1", "Áo thun", amounts({ gross: "6000000.00", cogs: "3000000.00", sold: 60 }), amounts({ gross: "4000000.00", cogs: "2000000.00", sold: 40 }), "Thời trang", ["AT-1", "AT-2"]),
  product("p2", "Quần jeans", amounts({ gross: "1000000.00", cogs: "800000.00", sold: 10, returned: 3 }), amounts({ gross: "3000000.00", cogs: "2000000.00", sold: 30 }), "Thời trang", ["QJ-1"]),
  product("p3", "Kem dưỡng", amounts({ gross: "1000000.00", cogs: "1200000.00", sold: 20 }), amounts({ sold: 0 }), null, ["KD-1"]),
];
const totals = compare(amounts({ gross: "8000000.00", discount: "800000.00", cogs: "5000000.00", sold: 90, returned: 3 }), amounts({ gross: "7000000.00", cogs: "4000000.00", sold: 70 }));
const results = (overrides: Partial<SalesResults> = {}): SalesResults => ({
  ranges: { current: { from: "2026-11-23", to: "2026-11-29", dayCount: 7 }, previous: { from: "2026-11-16", to: "2026-11-22", dayCount: 7 } },
  asOf: "2026-11-30T05:00:00Z", today: "2026-11-30", totals, warnings: { excludedSaleItems: 0, excludedReturnItems: 0, missingReturnCostLinks: 0 }, hasSyntheticSku: false,
  components: {
    grossSales: { current: "8000000.00", previous: "7000000.00", difference: "1000000.00", impact: "1000000.00" },
    discountAmount: { current: "800000.00", previous: "0.00", difference: "800000.00", impact: "-800000.00" },
    refundAmount: { current: "0.00", previous: "0.00", difference: "0.00", impact: "0.00" },
    netRevenue: { current: "7200000.00", previous: "7000000.00", difference: "200000.00", impact: "200000.00" },
    netCogs: { current: "5000000.00", previous: "4000000.00", difference: "1000000.00", impact: "-1000000.00" },
  },
  items, trend, ...overrides,
});

function Where() { const location = useLocation(); return <output data-testid="where">{location.pathname}{location.search}</output>; }
const renderPage = (url = "/app/sales-results") => render(<MemoryRouter initialEntries={[url]}><SalesResultsPage /><Where /></MemoryRouter>);
const norm = (text: string | null | undefined) => (text ?? "").replace(/\u00a0/g, " ");

beforeEach(() => {
  mocks.permissions = new Set(["analytics.read", "finance.read"]);
  mocks.getSalesResults.mockResolvedValue(results());
  mocks.getProductTrend.mockResolvedValue({ ranges: results().ranges, today: "2026-11-30", trend });
});

it("answers in one sentence, then shows three numbers, why profit moved and the trend of both periods", async () => {
  renderPage();
  const headline = await screen.findByRole("heading", { name: /Kỳ này lãi 2,2 triệu ₫/ });
  expect(norm(headline.textContent)).toMatch(/^Kỳ này lãi 2,2 triệu ₫, giảm 800\.000 ₫ so với 7 ngày liền trước\. Giảm chủ yếu vì /);
  expect(mocks.getSalesResults).toHaveBeenCalledWith({ from: "2026-11-23", to: "2026-11-29" });
  for (const label of ["Doanh thu", "Lãi còn lại", "Mất do hàng tồn"]) expect(screen.getByText(label, { selector: "article header span" })).toBeInTheDocument();
  expect(screen.queryByText("Hàng trả", { selector: "article header span" })).not.toBeInTheDocument();
  const bridge = screen.getByRole("region", { name: "Vì sao lãi thay đổi" });
  expect(within(bridge).getByText("Lãi kỳ trước")).toBeInTheDocument();
  expect(within(bridge).getByText("Lãi kỳ này")).toBeInTheDocument();
  expect(await screen.findByRole("img", { name: /Biểu đồ doanh thu thuần theo ngày: kỳ này tổng 2.800 ₫, kỳ trước tổng 2.520 ₫/ }, { timeout: 15000 })).toBeInTheDocument();
  expect(screen.getByText(/Kỳ này: 23\/11\/2026 – 29\/11\/2026/)).toBeInTheDocument();
  expect(screen.getByRole("status", { name: "Tình trạng dữ liệu" })).toHaveTextContent("theo giờ Việt Nam");
});

it("reloads for another period and keeps the old result visible while it loads", async () => {
  renderPage();
  await screen.findByRole("heading", { name: /Kỳ này lãi 2,2 triệu/ });
  let release: (value: SalesResults) => void = () => undefined;
  mocks.getSalesResults.mockReturnValueOnce(new Promise<SalesResults>((resolve) => { release = resolve; }));
  fireEvent.click(screen.getByRole("button", { name: "30 ngày qua" }));
  expect(await screen.findByText(/Đang cập nhật kết quả cho kỳ mới/)).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: /Kỳ này lãi 2,2 triệu/ })).toBeInTheDocument();
  expect(mocks.getSalesResults).toHaveBeenLastCalledWith({ from: "2026-10-31", to: "2026-11-29" });
  expect(screen.getByTestId("where")).toHaveTextContent("from=2026-10-31&to=2026-11-29");
  release(results({ totals: compare(amounts({ gross: "100000.00", sold: 1 }), amounts()) }));
  expect(await screen.findByRole("heading", { name: /Kỳ này lãi 100\.000\s₫/ })).toBeInTheDocument();
});

it("validates a custom period before asking the server", async () => {
  renderPage();
  await screen.findByRole("heading", { name: /Kỳ này lãi/ });
  fireEvent.click(screen.getByRole("button", { name: "Tùy chọn" }));
  fireEvent.change(screen.getByLabelText("Đến ngày"), { target: { value: "2026-12-05" } });
  fireEvent.click(screen.getByRole("button", { name: "Xem kết quả" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("không được kết thúc trong tương lai");
  expect(mocks.getSalesResults).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText("Đến ngày"), { target: { value: "2026-11-30" } });
  fireEvent.click(screen.getByRole("button", { name: "Xem kết quả" }));
  await waitFor(() => expect(mocks.getSalesResults).toHaveBeenLastCalledWith({ from: "2026-11-23", to: "2026-11-30" }));
});

it("states when the period is unfinished or records were skipped", async () => {
  mocks.getSalesResults.mockResolvedValue(results({
    ranges: { current: { from: "2026-11-24", to: "2026-11-30", dayCount: 7 }, previous: { from: "2026-11-17", to: "2026-11-23", dayCount: 7 } },
    warnings: { excludedSaleItems: 2, excludedReturnItems: 1, missingReturnCostLinks: 4 },
  }));
  renderPage("/app/sales-results?from=2026-11-24&to=2026-11-30");
  const status = await screen.findByRole("status", { name: "Tình trạng dữ liệu" });
  expect(status).toHaveTextContent("Kỳ này gồm cả hôm nay");
  expect(status).toHaveTextContent("Đã bỏ qua 2 dòng bán và 1 dòng trả");
  expect(status).toHaveTextContent("Có 4 dòng hàng trả");
});

it("explains the change by product and by money line, never as a business cause", async () => {
  renderPage("/app/sales-results?tab=why&from=2026-11-23&to=2026-11-29");
  const highlights = within(await screen.findByRole("list", { name: "Điểm đáng chú ý" }));
  expect(highlights.getByText(/Áo thun góp nhiều nhất vào mức tăng doanh thu/)).toBeInTheDocument();
  expect(highlights.getByText(/Quần jeans làm giảm doanh thu nhiều nhất/)).toBeInTheDocument();
  expect(screen.getByText("Hàng trả", { selector: "article header span" })).toBeInTheDocument();
  expect(screen.getByText("Từ tiền hàng ra lãi còn lại")).toBeInTheDocument();
  expect(await screen.findByText(/So với kỳ trước, doanh thu thuần tăng 2,86%/)).toBeInTheDocument();
  expect(screen.getByText(/chưa cho biết lý do kinh doanh thực tế/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Hỏi trợ lý về mục này" })).toHaveAttribute("href", "/app/assistant?from=2026-11-23&to=2026-11-29&metric=netRevenue");
  expect(screen.getByRole("heading", { name: "Sản phẩm có mức tăng" })).toBeInTheDocument();
  expect(screen.getByText(/không phải nguyên nhân kinh doanh/)).toBeInTheDocument();
  expect(await screen.findAllByRole("img", { name: /Thay đổi doanh thu thuần theo/ }, { timeout: 15000 })).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Lợi nhuận gộp" }));
  expect(screen.getByTestId("where")).toHaveTextContent("metric=grossProfit");
  expect(await screen.findByText(/So với kỳ trước, lợi nhuận gộp giảm 26,67%/)).toBeInTheDocument();
  expect(screen.getAllByText(/Lợi nhuận gộp = doanh thu thuần − giá vốn/).length).toBeGreaterThan(0);
});

it("totals the contributors outside the top five", async () => {
  const many = Array.from({ length: 8 }, (_, index) => product(`m${index}`, `Mặt hàng ${index}`, amounts({ gross: `${(index + 2) * 1000}.00` }), amounts({ gross: "1000.00" })));
  mocks.getSalesResults.mockResolvedValue(results({ items: many }));
  renderPage("/app/sales-results?tab=why");
  expect(await screen.findByText(/Các sản phẩm còn lại \(3\)/)).toBeInTheDocument();
  expect(screen.getByText("Không có sản phẩm trong nhóm này.")).toBeInTheDocument();
});

it("searches, ranks and pages the whole snapshot without asking the server again", async () => {
  renderPage("/app/sales-results?tab=products");
  const list = await screen.findByText("Hiệu quả từng sản phẩm");
  expect(list).toBeInTheDocument();
  const names = () => screen.getAllByRole("button", { name: /^Xem chi tiết/ }).map((button) => button.getAttribute("aria-label"));
  expect(names()).toEqual(["Xem chi tiết Áo thun", "Xem chi tiết Kem dưỡng", "Xem chi tiết Quần jeans"]);
  fireEvent.change(screen.getByLabelText("Xếp hạng theo"), { target: { value: "profit" } });
  expect(names()).toEqual(["Xem chi tiết Áo thun", "Xem chi tiết Quần jeans", "Xem chi tiết Kem dưỡng"]);
  fireEvent.change(screen.getByLabelText("Tìm sản phẩm hoặc SKU"), { target: { value: "qj-1" } });
  fireEvent.click(screen.getByRole("button", { name: "Tìm" }));
  expect(names()).toEqual(["Xem chi tiết Quần jeans"]);
  expect(mocks.getSalesResults).toHaveBeenCalledTimes(1);
});

describe("a product linked from an alert about falling sales", () => {
  const scrollTo = vi.fn();
  // Twelve products ranked by revenue, so the eleventh is on the second page of ten.
  const twelve = Array.from({ length: 12 }, (_, index) => product(`m${index}`, `Mặt hàng ${index}`, amounts({ gross: `${(20 - index) * 1000}.00`, sold: 5 }), amounts({ gross: "1000.00", sold: 5 }), null, [`S${index}`]));
  const link = (variant: string) => `/app/sales-results?tab=products&from=2026-11-23&to=2026-11-29&variant=${variant}`;
  // The product's name also appears in the note, so the row is found by its mark.
  const linkedRow = async () => {
    await waitFor(() => expect(document.querySelector("article[aria-current]")).not.toBeNull());
    return document.querySelector("article[aria-current]") as HTMLElement;
  };

  beforeEach(() => {
    scrollTo.mockReset();
    Element.prototype.scrollIntoView = scrollTo;
    mocks.getSalesResults.mockResolvedValue(results({ items: twelve }));
  });

  it("takes the owner to the product's page, marks the row, says what the row covers and scrolls to it once", async () => {
    renderPage(link("m10-S10"));
    const row = await linkedRow();
    expect(within(row).getByText("Mặt hàng 10")).toBeInTheDocument();
    expect(within(row).getByText("Từ cảnh báo")).toBeInTheDocument();
    expect(screen.queryByText("Mặt hàng 0")).not.toBeInTheDocument();
    expect(screen.getByText(/Đã đánh dấu/).closest("div")).toHaveTextContent("Đã đánh dấu Mặt hàng 10 (mã S10) từ cảnh báo. Dòng này gồm cả các mã khác của sản phẩm. Số đã bán ở đây chưa trừ hàng trả nên có thể khác cảnh báo.");
    await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(1));
    expect(mocks.getSalesResults).toHaveBeenCalledWith({ from: "2026-11-23", to: "2026-11-29" });
    fireEvent.click(screen.getByRole("button", { name: "Trang trước" }));
    expect(screen.getByText("Mặt hàng 0")).toBeInTheDocument();
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it("drops the mark, and the link parameter, on request or as soon as the owner searches or ranks differently", async () => {
    renderPage(link("m10-S10"));
    await linkedRow();
    fireEvent.click(screen.getByRole("button", { name: "Bỏ đánh dấu" }));
    expect(screen.getByTestId("where")).not.toHaveTextContent("variant=");
    expect(screen.getByTestId("where")).toHaveTextContent("tab=products");
    expect(screen.queryByText("Từ cảnh báo")).not.toBeInTheDocument();
    expect(screen.getByText("Mặt hàng 10").closest("article")).not.toHaveAttribute("aria-current");
    cleanup();

    renderPage(link("m10-S10"));
    await linkedRow();
    fireEvent.change(screen.getByLabelText("Xếp hạng theo"), { target: { value: "units" } });
    expect(screen.getByTestId("where")).not.toHaveTextContent("variant=");
  });

  it("says so when the product did not sell in either period, without marking anything", async () => {
    renderPage(link("unknown-variant"));
    expect(await screen.findByText(/Sản phẩm trong cảnh báo không phát sinh bán trong hai kỳ này/)).toBeInTheDocument();
    expect(document.querySelector("[aria-current]")).toBeNull();
    expect(scrollTo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(screen.getByTestId("where")).not.toHaveTextContent("variant=");
  });

  it("does not mark anything on an ordinary visit", async () => {
    renderPage("/app/sales-results?tab=products");
    await screen.findByText("Mặt hàng 0");
    expect(screen.queryByText("Từ cảnh báo")).not.toBeInTheDocument();
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

it("ranks very large amounts exactly", async () => {
  const big = [
    product("a", "Lớn A", amounts({ gross: "9007199254740993.00" }), amounts()),
    product("b", "Lớn B", amounts({ gross: "9007199254740992.00" }), amounts()),
  ];
  mocks.getSalesResults.mockResolvedValue(results({ items: big }));
  renderPage("/app/sales-results?tab=products");
  await screen.findByText("Hiệu quả từng sản phẩm");
  expect(screen.getAllByRole("button", { name: /^Xem chi tiết/ }).map((button) => button.getAttribute("aria-label"))).toEqual(["Xem chi tiết Lớn A", "Xem chi tiết Lớn B"]);
});

it("marks products worth a look and rolls them up by category on request", async () => {
  renderPage("/app/sales-results?tab=products");
  const kem = within((await screen.findByText("Kem dưỡng")).closest("article")!);
  expect(kem.getByText("Lỗ gộp")).toBeInTheDocument();
  expect(kem.getByText("Mới có doanh thu")).toBeInTheDocument();
  expect(within(screen.getByText("Quần jeans").closest("article")!).getByText("Trả hàng cao")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Nhóm hàng" }));
  expect(screen.getByText("Hiệu quả từng nhóm hàng")).toBeInTheDocument();
  const group = within(screen.getByText("Thời trang").closest("article")!);
  expect(group.getByText("70 đã bán")).toBeInTheDocument();
  expect(screen.getByText("Chưa phân nhóm")).toBeInTheDocument();
  fireEvent.click(group.getByRole("button", { name: "Xem sản phẩm" }));
  expect(await screen.findByText("Hiệu quả từng sản phẩm")).toBeInTheDocument();
  expect(screen.queryByText("Kem dưỡng")).not.toBeInTheDocument();
});

it("opens a product with its own trend, the two periods and its SKUs", async () => {
  renderPage("/app/sales-results?tab=products");
  fireEvent.click(await screen.findByRole("button", { name: "Xem chi tiết Áo thun" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Chi tiết kết quả bán hàng" }));
  expect(mocks.getProductTrend).toHaveBeenCalledWith({ from: "2026-11-23", to: "2026-11-29" }, "p1");
  expect(await dialog.findByRole("img", { name: /Biểu đồ doanh thu thuần theo ngày/ }, { timeout: 15000 })).toBeInTheDocument();
  expect(dialog.getByText("Giá vốn sau hàng trả đủ điều kiện")).toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText("Tìm mã hàng trong chi tiết"), { target: { value: "at-2" } });
  expect(dialog.getByText("Mã hàng AT-2")).toBeInTheDocument();
  expect(dialog.queryByText("Mã hàng AT-1")).not.toBeInTheDocument();
  expect(dialog.getByRole("link", { name: "Xem cảnh báo tồn kho" })).toHaveAttribute("href", "/app/today?q=%C3%81o%20thun");
  expect(dialog.getByRole("link", { name: "Mô phỏng giá bán" })).toHaveAttribute("href", "/app/scenarios?q=%C3%81o%20thun");
});

it("says so when nothing was sold in either period instead of showing zeros", async () => {
  mocks.getSalesResults.mockResolvedValue(results({ items: [], totals: compare(amounts(), amounts()) }));
  renderPage();
  expect(await screen.findByText("Không có phát sinh bán hàng trong hai kỳ")).toBeInTheDocument();
  expect(screen.queryByRole("tab")).not.toBeInTheDocument();
});

it("shows a load error with a retry and does not invent numbers", async () => {
  mocks.getSalesResults.mockRejectedValueOnce(new Error("Không tải được kết quả"));
  renderPage();
  expect(await screen.findByText("Không tải được kết quả")).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: /Kỳ này lãi/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  expect(await screen.findByRole("heading", { name: /Kỳ này lãi 2,2 triệu/ })).toBeInTheDocument();
});

it("sends someone without both permissions back to the start page without fetching financial data", () => {
  mocks.permissions = new Set(["analytics.read"]);
  renderPage();
  expect(screen.getByTestId("where")).toHaveTextContent(/^\/app$/);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: /Phân tích bán hàng/ })).not.toBeInTheDocument();
  expect(mocks.getSalesResults).not.toHaveBeenCalled();
});

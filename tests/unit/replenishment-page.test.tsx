import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ForecastHistory, OrderPreview } from "@/api/ai-insights";
import { shopToday } from "@/pages/ai-insights/hide-utils";
import { ReplenishmentPage } from "@/pages/ai-insights/replenishment/replenishment-page";

const api = vi.hoisted(() => ({
  replenishment: vi.fn(), forecast: vi.fn(), forecastHistory: vi.fn(), forecastFactors: vi.fn(), forecastMethods: vi.fn(), variantStockProjection: vi.fn(), createOrders: vi.fn(), previewOrders: vi.fn(),
  replenishmentSuppliers: vi.fn(), hide: vi.fn(), unhide: vi.fn(),
}));
const env = vi.hoisted(() => ({ search: "", permissions: new Set<string>(), navigate: vi.fn(), setParams: vi.fn() }));
vi.mock("@/api/ai-insights", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/api/ai-insights")>()), aiInsightsApi: api }));
vi.mock("@/components/layout/app-layout", () => ({ AppLayout: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/ui/modal", () => ({ Modal: ({ children, open, title }: { children: ReactNode; open: boolean; title: string }) => open ? <div aria-label={title} role="dialog">{children}</div> : null }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: (code: string) => env.permissions.has(code) }) }));
vi.mock("react-router-dom", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => env.navigate,
  useSearchParams: () => [new URLSearchParams(env.search), env.setParams],
}));

const details = {
  dailyRate: 3, forecast14: 40, leadTimeDays: 5, leadTimeSource: "SUPPLIER", reviewPeriodDays: 3, protectionDays: 8, safetyStock: 6,
  safetyStockSource: "AUTO_90PCT", stockAvailable: 10, unsellableLotUnits: 2, sellableStock: 8, onOrder: 0, position: 8,
  reorderPoint: 21, target: 30, rawNeed: 22, minOrderQty: 6, orderMultiple: 1, model: "INTERNAL_MODEL", modelVersion: "internal-version",
};
const item = {
  id: "suggestion", variantId: "variant", productName: "Áo thử", sku: "TEST-A", category: null, urgency: "HIGH", status: "PENDING",
  suggestedQty: 24, amount: 480, unitCost: 20, confidence: "MEDIUM", orderByDate: "2026-12-01",   stockoutDate: "2026-12-02", hiddenUntil: null, hideId: null,
  supplierId: "supplier", supplierName: "Nhà cung cấp thử", poId: null, poCode: null, poStatus: null, details,
};
const other = { ...item, id: "other", variantId: "other", productName: "Quần thử", sku: "TEST-B", urgency: "LOW", suggestedQty: 6 };
const list = (items: unknown[] = [item], extra: Record<string, unknown> = {}) => ({
  forecastReady: true, forecastAsOf: "2026-11-29", warnings: [], items,
  summary: { pendingCount: items.length, pendingAmount: 480, byUrgency: { HIGH: 1, LOW: 1 },   noSupplierCount: 0, hiddenCount: 0 }, ...extra,
});
  const dayFromToday = (days: number) => new Date(Date.parse(`${shopToday()}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  const preview = (overrides: Partial<OrderPreview> = {}): OrderPreview => ({
    orderDate: "2026-11-30", total: 480, canCreate: true, issues: [], needsConfirmation: false,
  groups: [{ supplierId: "supplier", supplierName: "Nhà cung cấp thử", expectedDeliveryDate: "2026-12-05", total: 480,
    lines: [{ id: "suggestion", variantId: "variant", sku: "TEST-A", productName: "Áo thử", qty: 24, unitPrice: 20, amount: 480, leadTimeDays: 5 }] }],
  ...overrides,
});

const scrollTo = vi.hoisted(() => vi.fn());

beforeEach(() => {
  window.localStorage.clear();
  env.navigate.mockReset();
  env.setParams.mockReset();
  scrollTo.mockReset();
  Element.prototype.scrollIntoView = scrollTo;
  api.hide.mockReset().mockResolvedValue({});
  api.unhide.mockReset().mockResolvedValue({});
  env.search = "";
  env.permissions = new Set(["analytics.read", "ai_insights.manage", "inventory.receive", "inventory.read", "finance.read"]);
  api.replenishment.mockResolvedValue(list());
  api.forecast.mockResolvedValue({ asOf: "2026-11-29", stale: false, status: "INSUFFICIENT_DATA", forecast: {}, history: [] });
  api.forecastHistory.mockResolvedValue({ items: [] });
  api.forecastFactors.mockResolvedValue({ measuredBy: null, factors: null });
  api.forecastMethods.mockResolvedValue({ asOf: null, products: 0, weeks: 0, units: 0, methods: [], versusReference: { better: 0, equal: 0, worse: 0 } });
  api.variantStockProjection.mockReset().mockResolvedValue({ startDate: null, evaluatedAt: null, forecastAsOf: null, projection: null });
  api.previewOrders.mockResolvedValue(preview());
  api.createOrders.mockResolvedValue({ orders: [{ id: "order-1", poCode: "AI-TEST", supplierId: "supplier", lines: 1 }] });
  api.replenishmentSuppliers.mockResolvedValue({ items: [] });
});

const select = async (label = "Chọn Áo thử TEST-A") => fireEvent.click(await screen.findByLabelText(label));

const supplyView = (overrides: Record<string, unknown> = {}) => ({
  state: "NEEDS_ORDER", coveredBy: null, severity: "HIGH", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
  stockAvailable: 10, sellableStock: 8, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 3, daysOfCover: 3, stockoutDate: "2026-12-06",
  stockoutInDays: 3, restockInDays: 8, restockSource: "LEAD_TIME", gapDays: 5, suggestion: null, ...overrides,
});
const partlyOrdered = {
  ...item, suggestedQty: 14, amount: 280,
  details: { ...details, onOrder: 10, incoming: [{ poId: "po-1", poCode: "PO-1", qty: 10, arrivalDate: "2026-12-05", overdue: false }] },
  supply: supplyView({
    state: "ORDER_PARTIAL", onOrder: 10, incoming: [{ poId: "po-1", poCode: "PO-1", qty: 10, arrivalDate: "2026-12-05", overdue: false }],
    suggestion: { qty: 14, amount: 280, unitCost: 20, urgency: "HIGH", confidence: "MEDIUM", orderByDate: "2026-12-01", stockoutDate: "2026-12-06", supplierId: "supplier", supplierName: "Nhà cung cấp thử", leadTimeDays: 5, minOrderQty: 6, orderMultiple: 1 },
  }),
};
const covered = {
  ...other, status: "ORDERED", suggestedQty: 0, amount: 0,
  supply: supplyView({ state: "COVERED", coveredBy: "ORDER", severity: null, onOrder: 40, incoming: [{ poId: "po-2", poCode: "PO-2", qty: 40, arrivalDate: "2026-12-04", overdue: false }] }),
};

it("shows a partly ordered product with its orders on the way, and starts the order from what is still missing", async () => {
  api.replenishment.mockResolvedValue(list([partlyOrdered]));
  render(<ReplenishmentPage />);
  const card = within((await screen.findByText("Áo thử")).closest("article")!);
  expect(card.getByText("Đơn hàng chưa đủ")).toBeInTheDocument();
  expect(card.getByText(/Đã đặt 10 sản phẩm nhưng chưa đủ; nên nhập thêm 14\./)).toBeInTheDocument();
  expect(card.getByText("PO-1: 10 sản phẩm, dự kiến về 05/12/2026")).toBeInTheDocument();
  expect(card.getByText(/Tồn kho và đơn đang về cập nhật lúc \d{2}:\d{2} · Dự báo dựa trên số bán đến hết 02\/12\/2026/)).toBeInTheDocument();
  expect(card.getByText("Nên nhập thêm")).toBeInTheDocument();
  expect(card.getByText("14 sản phẩm")).toBeInTheDocument();
  await select();
  expect(screen.getByLabelText("Số lượng nhập Áo thử TEST-A")).toHaveValue(14);
  fireEvent.click(screen.getByRole("button", { name: "Xem lại và tạo đơn" }));
  await waitFor(() => expect(api.previewOrders).toHaveBeenCalledWith([{ id: "suggestion", qty: 14 }]));
});

it("puts a covered product in its own collapsed list: nothing to select and it is not counted as waiting", async () => {
  api.replenishment.mockResolvedValue(list([item, covered], { summary: { pendingCount: 1, pendingAmount: 480, byUrgency: { HIGH: 1 }, noSupplierCount: 0, hiddenCount: 0, coveredCount: 1 } }));
  render(<ReplenishmentPage />);
  const summary = await screen.findByText(/Đã có đơn hoặc tồn đủ hàng \(1\)/);
  const group = within(summary.closest("details")!);
  expect(summary.closest("details")).not.toHaveAttribute("open");
  expect(group.getByText("Quần thử")).toBeInTheDocument();
  expect(group.getByText(/Hàng đang về \(40 sản phẩm\) đã đủ cho thời gian tới/)).toBeInTheDocument();
  expect(group.queryByLabelText("Chọn Quần thử TEST-B")).not.toBeInTheDocument();
  expect(screen.getByText(/1 đã đủ hàng/)).toBeInTheDocument();
  expect(screen.getByLabelText("Chọn Áo thử TEST-A")).toBeInTheDocument();
});

it("shows an order that arrives too late with nothing more to order, so it cannot be selected", async () => {
  const late = { ...item, suggestedQty: 0, amount: 0, supply: supplyView({
    state: "ORDER_LATE", onOrder: 40, gapDays: 4, incoming: [{ poId: "po-3", poCode: "PO-3", qty: 40, arrivalDate: "2026-12-12", overdue: true }],
  }) };
  api.replenishment.mockResolvedValue(list([late]));
  render(<ReplenishmentPage />);
  const card = within((await screen.findByText("Áo thử")).closest("article")!);
  expect(card.getByText("Đơn hàng về trễ")).toBeInTheDocument();
  expect(card.getByText(/có thể thiếu hàng khoảng 4 ngày/)).toBeInTheDocument();
  expect(card.getByText("PO-3: 40 sản phẩm, dự kiến về 12/12/2026 (đã quá ngày giao)")).toBeInTheDocument();
  expect(card.getByText("Chưa cần nhập thêm")).toBeInTheDocument();
  expect(card.queryByLabelText("Chọn Áo thử TEST-A")).not.toBeInTheDocument();
});

it("explains in the evidence that the numbers are live and lists each order on the way", async () => {
  api.replenishment.mockResolvedValue(list([partlyOrdered]));
  render(<ReplenishmentPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Xem chi tiết Áo thử TEST-A" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Vì sao nên nhập?" }));
  expect(await dialog.findByText("Số lượng đề xuất: 14 sản phẩm")).toBeInTheDocument();
  expect(dialog.getByText(/\(đã trừ hàng đang về\)/)).toBeInTheDocument();
  expect(dialog.getByText("PO-1: 10 sản phẩm, dự kiến về 05/12/2026")).toBeInTheDocument();
  expect(dialog.getByText(/Tồn có thể bán hiện tại/)).toBeInTheDocument();
  expect(dialog.queryByText(/lúc phân tích/)).not.toBeInTheDocument();
});

it("shows the situation, the suggested quantity and the supplier on each card", async () => {
  render(<ReplenishmentPage />);
  const card = within((await screen.findByText("Áo thử")).closest("article")!);
  expect(card.getByText(/Hiện có và đang về 8 sản phẩm, dự kiến bán 3\/ngày\./)).toBeInTheDocument();
  expect(card.getByText(/Có thể hết hàng 02\/12\/2026\. Nên đặt ngay hôm nay\./)).toBeInTheDocument();
  expect(card.getByText("24 sản phẩm")).toBeInTheDocument();
  expect(card.getByText("Nhà cung cấp thử")).toBeInTheDocument();
  expect(screen.getByText(/Tạm tính nếu nhập tất cả/)).toBeInTheDocument();
});

it("reviews the order, then creates it with the edited quantity and opens the purchase list on the new order", async () => {
  render(<ReplenishmentPage />);
  await select();
  fireEvent.change(screen.getByLabelText("Số lượng nhập Áo thử TEST-A"), { target: { value: "30" } });
  expect(screen.getByRole("complementary", { name: "Giỏ nhập hàng" })).toHaveTextContent("Đã chọn 1 mặt hàng · 1 nhà cung cấp");
  fireEvent.click(screen.getByRole("button", { name: "Xem lại và tạo đơn" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Xem lại đơn nhập hàng" }));
  expect(api.previewOrders).toHaveBeenCalledWith([{ id: "suggestion", qty: 30 }]);
  expect(await dialog.findByText("Nhà cung cấp thử")).toBeInTheDocument();
  expect(dialog.getByText(/Dự kiến giao 05\/12\/2026/)).toBeInTheDocument();
  expect(api.createOrders).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "Tạo đơn đặt mua" }));
  await waitFor(() => expect(api.createOrders).toHaveBeenCalledWith([{ id: "suggestion", qty: 30 }], false));
  await waitFor(() => expect(env.navigate).toHaveBeenCalledWith("/purchases?created=order-1"));
});

it("keeps the owner on the page and shows the order codes when the purchase list is not available to them", async () => {
  env.permissions = new Set(["analytics.read", "ai_insights.manage", "inventory.receive"]);
  render(<ReplenishmentPage />);
  await select();
  fireEvent.click(screen.getByRole("button", { name: "Xem lại và tạo đơn" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Xem lại đơn nhập hàng" }));
  fireEvent.click(await dialog.findByRole("button", { name: "Tạo đơn đặt mua" }));
  expect(await screen.findByText(/Đã tạo 1 đơn đặt mua: AI-TEST/)).toBeInTheDocument();
  expect(env.navigate).not.toHaveBeenCalled();
  expect(screen.queryByRole("complementary", { name: "Giỏ nhập hàng" })).not.toBeInTheDocument();
});

it("asks for confirmation when stock and orders already cover a product, then creates with the confirmation", async () => {
  api.previewOrders.mockResolvedValue(preview({
    needsConfirmation: true,
    issues: [{ id: "suggestion", sku: "TEST-A", level: "warning", code: "ALREADY_COVERED", message: "TEST-A: tồn kho và hàng đang về (24 sản phẩm) đã đủ cho nhu cầu hiện tại. Đặt thêm có thể gây dư hàng.", status: 409 }],
  }));
  render(<ReplenishmentPage />);
  await select();
  fireEvent.click(screen.getByRole("button", { name: "Xem lại và tạo đơn" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Xem lại đơn nhập hàng" }));
  expect(await dialog.findByText(/đã đủ cho nhu cầu hiện tại/)).toBeInTheDocument();
  expect(dialog.queryByRole("button", { name: "Tạo đơn đặt mua" })).not.toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Vẫn tạo đơn" }));
  await waitFor(() => expect(api.createOrders).toHaveBeenCalledWith([{ id: "suggestion", qty: 24 }], true));
});

it("blocks creation when the server found a problem and keeps the choices when it fails", async () => {
  api.previewOrders.mockResolvedValue(preview({ canCreate: false, issues: [{ id: "suggestion", sku: "TEST-A", level: "error", message: "TEST-A: nhà cung cấp yêu cầu đặt tối thiểu 50 sản phẩm.", status: 400 }] }));
  render(<ReplenishmentPage />);
  await select();
  fireEvent.click(screen.getByRole("button", { name: "Xem lại và tạo đơn" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Xem lại đơn nhập hàng" }));
  expect(await dialog.findByText(/nhà cung cấp yêu cầu đặt tối thiểu 50/)).toBeInTheDocument();
  expect(dialog.getByRole("button", { name: "Tạo đơn đặt mua" })).toBeDisabled();

  api.previewOrders.mockResolvedValue(preview({ issues: [{ id: "suggestion", sku: "TEST-A", level: "warning", message: "TEST-A: giá nhập đang bằng 0; hãy kiểm tra trước khi đặt hàng.", status: 400 }] }));
  api.createOrders.mockRejectedValueOnce(new Error("Không tạo được đơn"));
  fireEvent.click(dialog.getByRole("button", { name: "Quay lại chỉnh" }));
  fireEvent.click(screen.getByRole("button", { name: "Xem lại và tạo đơn" }));
  const again = within(await screen.findByRole("dialog", { name: "Xem lại đơn nhập hàng" }));
  expect(await again.findByText(/giá nhập đang bằng 0/)).toBeInTheDocument();
  fireEvent.click(again.getByRole("button", { name: "Tạo đơn đặt mua" }));
  expect(await again.findByText("Không tạo được đơn")).toBeInTheDocument();
  expect(screen.getByLabelText("Chọn Áo thử TEST-A")).toBeChecked();
  expect(env.navigate).not.toHaveBeenCalled();
});

it("warns about a stale forecast and prevents selection during an outage", async () => {
  api.replenishment.mockResolvedValue(list([item], { forecastReady: false }));
  render(<ReplenishmentPage />);
  expect(await screen.findByText(/Dự báo chưa cập nhật hoặc dịch vụ dự báo không khả dụng/)).toBeInTheDocument();
  expect(screen.getByLabelText("Chọn Áo thử TEST-A")).toBeDisabled();
  expect(screen.getByLabelText("Chọn tất cả mặt hàng đang hiển thị")).toBeDisabled();
  expect(api.createOrders).not.toHaveBeenCalled();
});

it("keeps selections and edited quantities when searching or filtering", async () => {
  api.replenishment.mockResolvedValue(list([item, other]));
  render(<ReplenishmentPage />);
  await select();
  fireEvent.change(screen.getByLabelText("Số lượng nhập Áo thử TEST-A"), { target: { value: "12" } });
  fireEvent.change(screen.getByLabelText("Tìm sản phẩm hoặc mã hàng"), { target: { value: "Quần" } });
  expect(screen.getByText(/gồm 1 mặt hàng đang bị lọc/)).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Chọn tất cả mặt hàng đang hiển thị"));
  expect(screen.getByRole("complementary", { name: "Giỏ nhập hàng" })).toHaveTextContent("Đã chọn 2 mặt hàng");
  fireEvent.change(screen.getByLabelText("Tìm sản phẩm hoặc mã hàng"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: /Cao.*Cần chú ý sớm/ }));
  expect(screen.getByLabelText("Số lượng nhập Áo thử TEST-A")).toHaveValue(12);
  expect(screen.queryByLabelText("Chọn Quần thử TEST-B")).not.toBeInTheDocument();
  expect(api.replenishment).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Xem lại và tạo đơn" }));
  await waitFor(() => expect(api.previewOrders).toHaveBeenCalledWith([{ id: "suggestion", qty: 12 }, { id: "other", qty: 6 }]));
});

it("groups cards by supplier on request", async () => {
  api.replenishment.mockResolvedValue(list([item, { ...other, supplierId: "s2", supplierName: "Nhà cung cấp hai" }]));
  render(<ReplenishmentPage />);
  await screen.findByText("Áo thử");
  fireEvent.click(screen.getByLabelText("Nhóm theo nhà cung cấp"));
  expect(screen.getByRole("heading", { name: /Nhà cung cấp hai/ })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: /Nhà cung cấp thử/ })).toBeInTheDocument();
});

it("lets the owner order from another supplier within that supplier's terms", async () => {
  api.replenishmentSuppliers.mockResolvedValue({ items: [
    { supplierId: "supplier", supplierName: "Nhà cung cấp thử", supplyPrice: 20, minOrderQty: 6, orderMultiple: 1, leadTimeDays: 5, isPreferred: false, isSuggested: true },
    { supplierId: "s2", supplierName: "Nhà cung cấp hai", supplyPrice: 18, minOrderQty: 10, orderMultiple: 5, leadTimeDays: 7, isPreferred: true, isSuggested: false },
  ] });
  render(<ReplenishmentPage />);
  await select();
  fireEvent.click(screen.getByRole("button", { name: "Đổi nhà cung cấp" }));
  fireEvent.click(await screen.findByRole("radio", { name: /Nhà cung cấp hai/ }));
  expect(screen.getByLabelText("Số lượng nhập Áo thử TEST-A")).toHaveValue(25);
  fireEvent.change(screen.getByLabelText("Số lượng nhập Áo thử TEST-A"), { target: { value: "12" } });
  expect(screen.getByRole("button", { name: "Xem lại và tạo đơn" })).toBeDisabled();
  expect(screen.getByText(/số lượng chưa đúng điều kiện đặt hàng/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Số lượng nhập Áo thử TEST-A"), { target: { value: "30" } });
  fireEvent.click(screen.getByRole("button", { name: "Xem lại và tạo đơn" }));
  await waitFor(() => expect(api.previewOrders).toHaveBeenCalledWith([{ id: "suggestion", qty: 30, supplierId: "s2" }]));
});

it("does not offer selection for suggestions without a supplier and links to set one up", async () => {
  api.replenishment.mockResolvedValue(list([{ ...item, supplierId: null, supplierName: null }], { summary: { pendingCount: 1, pendingAmount: 480, byUrgency: {}, noSupplierCount: 1 } }));
  render(<ReplenishmentPage />);
  expect(await screen.findByText(/1 mặt hàng chưa có nhà cung cấp nên chưa thể tạo đơn/)).toBeInTheDocument();
  expect(screen.getByLabelText("Chọn Áo thử TEST-A")).toBeDisabled();
  expect(screen.getAllByRole("link", { name: /Thêm nhà cung cấp|Thêm sản phẩm vào danh sách/ })[0]).toHaveAttribute("href", "/purchases/suppliers");
});

it("shows an ordered suggestion as already ordered, never as the quantity or cost to order again", async () => {
  api.replenishment.mockResolvedValue(list([{ ...item, status: "ORDERED", poId: "po-1", poCode: "PO-1", poStatus: "ORDERED" }], { summary: { pendingCount: 0, pendingAmount: 0, byUrgency: {}, noSupplierCount: 0, hiddenCount: 0 } }));
  render(<ReplenishmentPage />);
  const card = within((await screen.findByText("Áo thử")).closest("article")!);
  expect(card.getByText("Đã tạo đơn")).toBeInTheDocument();
  expect(card.getByRole("link", { name: "PO-1" })).toHaveAttribute("href", "/purchases/po-1");
  expect(card.queryByText("24 sản phẩm")).not.toBeInTheDocument();
  expect(card.queryByLabelText("Chọn Áo thử TEST-A")).not.toBeInTheDocument();
  expect(card.queryByRole("button", { name: /Ẩn cảnh báo/ })).not.toBeInTheDocument();
  fireEvent.click(card.getByRole("button", { name: "Xem chi tiết Áo thử TEST-A" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Vì sao nên nhập?" }));
  expect(dialog.getByText(/không nhất thiết phản ánh số lượng hoặc chi phí hiện tại/)).toBeInTheDocument();
  expect(dialog.queryByText("Số lượng đề xuất: 24 sản phẩm")).not.toBeInTheDocument();
});

it("still labels an old draft order as not yet incoming", async () => {
  api.replenishment.mockResolvedValue(list([{ ...item, status: "ORDERED", poId: "draft", poCode: "PO-1", poStatus: "DRAFT" }]));
  render(<ReplenishmentPage />);
  expect(await screen.findByText(/Đơn nháp cũ chưa xác nhận, chưa phải hàng đang về/)).toBeInTheDocument();
});

it("hides a suggestion for a chosen number of days and shows it dimmed with its return date", async () => {
  render(<ReplenishmentPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Ẩn cảnh báo Áo thử" }));
  fireEvent.click(screen.getByRole("button", { name: "14 ngày" }));
  await waitFor(() => expect(api.hide).toHaveBeenCalledWith({ variantId: "variant", group: "out_of_stock", days: 14 }));
  await waitFor(() => expect(api.replenishment).toHaveBeenCalledTimes(2));

  api.replenishment.mockResolvedValue(list([{ ...item, hiddenUntil: dayFromToday(10), hideId: "hide-1", stockoutDate: dayFromToday(3) }], { summary: { pendingCount: 1, pendingAmount: 480, byUrgency: { HIGH: 1 }, noSupplierCount: 0, hiddenCount: 1 } }));
  cleanup();
  render(<ReplenishmentPage />);
  const card = (await screen.findByText("Áo thử")).closest("article")!;
  expect(card).toHaveClass("is-hidden");
  expect(within(card).getByText(/Hiện lại ngày \d{2}\/\d{2} \(còn 10 ngày\)/)).toBeInTheDocument();
  expect(within(card).getByText(/Dự kiến hết hàng ngày \d{2}\/\d{2}, trước ngày cảnh báo hiện lại/)).toBeInTheDocument();
  expect(screen.getByText(/1 đã ẩn, không tính/)).toBeInTheDocument();
  fireEvent.click(within(card).getByRole("button", { name: "Bỏ ẩn Áo thử" }));
  await waitFor(() => expect(api.unhide).toHaveBeenCalledWith("hide-1"));
});

it("lets the owner leave hidden suggestions out of the list at once and remembers the choice", async () => {
  const hiddenItem = { ...other, hiddenUntil: dayFromToday(5), hideId: "hide-2" };
  api.replenishment.mockResolvedValue(list([item, hiddenItem], { summary: { pendingCount: 1, pendingAmount: 480, byUrgency: { HIGH: 1 }, noSupplierCount: 0, hiddenCount: 1 } }));
  render(<ReplenishmentPage />);
  expect(api.replenishment).toHaveBeenCalledWith({ includeHidden: true });
  expect(await screen.findByText("Quần thử")).toBeInTheDocument();
  fireEvent.click(await screen.findByLabelText(/Hiện gợi ý đã ẩn \(1\)/));
  expect(screen.queryByText("Quần thử")).not.toBeInTheDocument();
  expect(screen.getByText("Áo thử")).toBeInTheDocument();
  expect(api.replenishment).toHaveBeenCalledTimes(1);
  expect(window.localStorage.getItem("ai-alerts:show-hidden")).toBe("false");
});

it("keeps actionable data warnings but hides model details and avoids false zero totals on error", async () => {
  api.replenishment.mockResolvedValue(list([{ ...item, unitCost: 0 }], { warnings: [
    { code: "FORECAST_SYNTHETIC_MODEL", message: "Mô hình giả lập" }, { code: "FORECAST_OVERDUE_PO", message: "Có đơn đã quá hạn." },
  ] }));
  const page = render(<ReplenishmentPage />);
  expect(await screen.findByText(/Có 1 lưu ý về dữ liệu/)).toBeInTheDocument();
  expect(screen.getByText(/Có đơn hàng đang về đã quá hạn/)).toBeInTheDocument();
  expect(screen.getByText(/giá nhập bằng 0/)).toBeInTheDocument();
  expect(screen.queryByText(/giả lập/)).not.toBeInTheDocument();
  page.unmount();
  api.replenishment.mockRejectedValue(new Error("Không tải được gợi ý"));
  render(<ReplenishmentPage />);
  expect(await screen.findByText("Không tải được gợi ý")).toBeInTheDocument();
  expect(screen.queryByText("Gợi ý đang chờ")).not.toBeInTheDocument();
});

it("hides ordering controls from people who may only view suggestions", async () => {
  env.permissions = new Set(["analytics.read"]);
  render(<ReplenishmentPage />);
  await screen.findByText("Áo thử");
  expect(screen.queryByLabelText("Chọn Áo thử TEST-A")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Chọn tất cả mặt hàng đang hiển thị")).not.toBeInTheDocument();
  expect(screen.getByText(/cần quyền quản lý nhập hàng/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Xem chi tiết Áo thử TEST-A" })).toBeInTheDocument();
});

it("explains the quantity in three steps with the calculation, the incoming orders and how past forecasts fared", async () => {
  const history: ForecastHistory = { items: [{
    id: "h", asOf: "2026-11-01", issuedAt: "", finishedAt: null, model: "SES", modelVersion: "internal-version",
    evaluations: [{ days: 7, start: "2026-11-02", end: "2026-11-08", predicted: 12, actual: 10, absoluteError: 2, status: "COMPARABLE", partialStart: false, stockoutDays: 0, unknownDays: 0 }],
  }] };
  api.forecastHistory.mockResolvedValue(history);
  api.forecast.mockResolvedValue({
    asOf: "2026-11-29", stale: false, status: "OK", forecast: { model: "SES", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 56 },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: 3 })),
  });
  api.replenishment.mockResolvedValue(list([{ ...item, details: { ...details, onOrder: 5, incoming: [{ poCode: "PO-1", qty: 5, arrivalDate: "2026-11-28", overdue: true }] } }]));
  render(<ReplenishmentPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Xem chi tiết Áo thử TEST-A" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Vì sao nên nhập?" }));
  expect(await dialog.findByText("Số lượng đề xuất: 24 sản phẩm")).toBeInTheDocument();
  expect(dialog.getByText("Dự kiến bán 24 sản phẩm trong 8 ngày tới")).toBeInTheDocument();
  expect(dialog.getByText("Nên nhập 24 sản phẩm")).toBeInTheDocument();
  expect(dialog.getByText("24 + 6 − 8 = 22")).toBeInTheDocument();
  expect(dialog.getByText(/đã chạm mức cần đặt thêm/)).toBeInTheDocument();
  expect(dialog.getByText(/đã quá ngày giao/)).toBeInTheDocument();
  expect(await dialog.findByText(/lệch trung bình 20% so với số thực bán/)).toBeInTheDocument();
  expect(await dialog.findByRole("img", { name: /28 ngày gần nhất bán 84 sản phẩm, dự báo 7 ngày tới khoảng 21 sản phẩm/ }, { timeout: 5000 })).toBeInTheDocument();
  expect(dialog.getByText("Độ chắc chắn của dự báo: vừa phải.")).toBeInTheDocument();
  expect(dialog.queryByText(/INTERNAL_MODEL|internal-version|giả lập|WAPE/)).not.toBeInTheDocument();
});

it("shows how the past weeks compared with what sold and why the forecast was moved", async () => {
  const week = (id: string, asOf: string, start: string, end: string, predicted: number, raw: number, actual: number, scale: number) => ({
    id, asOf, issuedAt: "", finishedAt: null, model: "LIGHTGBM_V2", modelVersion: "v", calibrationScale: scale,
    evaluations: [{ days: 7 as const, start, end, predicted, rawPredicted: raw, actual, absoluteError: Math.abs(predicted - actual), status: "COMPARABLE" as const, partialStart: false, stockoutDays: 0, unknownDays: 0 }],
  });
  api.forecastHistory.mockResolvedValue({ items: [
    week("h2", "2026-11-22", "2026-11-23", "2026-11-29", 140, 100, 165, 1.4),
    week("h1", "2026-11-15", "2026-11-16", "2026-11-22", 100, 100, 160, 1),
  ] });
  api.forecast.mockResolvedValue({
    asOf: "2026-11-29", stale: false, status: "OK",
    forecast: { model: "LIGHTGBM_V2", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 56,
      details: { quantiles: null, drivers: [], events: [], selectionReason: "MODEL", backtest: null, warnings: [], correction: { scale: 1.4, reason: "APPLIED", windows: 2, medianRatio: 1.6 } } },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: 3 })),
  });
  render(<ReplenishmentPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Xem chi tiết Áo thử TEST-A" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Vì sao nên nhập?" }));
  const section = within(await dialog.findByRole("region", { name: "Đối chiếu dự báo với thực tế" }));
  expect(await section.findByText(/Trong 2 tuần gần đây đã kết thúc, dự báo 7 ngày lệch trung bình 26% so với số thực bán và thường thấp hơn thực tế\. Nếu chưa điều chỉnh, sẽ lệch khoảng 38%\./)).toBeInTheDocument();
  expect(section.getByText(/Dự báo hiện tại đã được điều chỉnh tăng khoảng 40% vì 2 tuần gần đây liên tiếp bán cao hơn dự báo gốc/)).toBeInTheDocument();
  const table = within(section.getByRole("table", { name: /Dự báo 7 ngày và số thực bán của từng tuần/ }));
  expect(table.getAllByRole("row").slice(1).map((row) => [...row.querySelectorAll("th,td")].map((cell) => cell.textContent))).toEqual([
    ["16/11/2026 – 22/11/2026", "100", "160", "thấp hơn 38%", ""],
    ["23/11/2026 – 29/11/2026", "140 (gốc 100)", "165", "thấp hơn 15%", "Đã điều chỉnh +40%"],
  ]);
  expect(await section.findByRole("img", { name: /Biểu đồ đối chiếu dự báo 7 ngày với thực bán của 2 tuần gần đây/ }, { timeout: 5000 })).toBeInTheDocument();
});

it("lists the factors that can move a forecast, measured on the products whose sales reacted alike", async () => {
  const factor = (overrides: Record<string, unknown>) => ({
    key: "EVENT", scope: "SHOP", segment: null, status: "WAITING", waitingFor: "DATA", value: null,
    evidence: { days: 0, occasions: 0, weeks: 0 }, required: { days: 20, occasions: 2, weeks: 0 }, check: null, ...overrides,
  });
  const none = { segment: null, source: "NONE", reaction: null, lift: null, occasions: 0 };
  api.forecastFactors.mockResolvedValue({ measuredBy: "2026-11-30T00:00:00.000Z", factors: {
    measuredAt: "2026-11-29", days: 900, products: 30,
    factors: [
      factor({ key: "WEEKDAY", evidence: { days: 199, occasions: 31, weeks: 3 }, required: { days: 0, occasions: 40, weeks: 8 } }),
      factor({ key: "PROMOTION", evidence: { days: 8, occasions: 2, weeks: 1 }, required: { days: 30, occasions: 3, weeks: 0 } }),
      factor({ group: "shopping_day", phase: "BUILDUP", status: "READY", waitingFor: undefined, value: 0.76, evidence: { days: 218, occasions: 2, weeks: 2 }, check: { before: 0.5, after: 0.4, days: 60 } }),
      factor({ group: "shopping_day", phase: "BUILDUP", scope: "SEGMENT", segment: "shopping_day:STRONG_UP", status: "READY", waitingFor: undefined, value: 1.3, evidence: { days: 56, occasions: 2, weeks: 2 }, check: { before: 0.45, after: 0.38, days: 20 } }),
      factor({ group: "gift", phase: "BUILDUP", scope: "SEGMENT", segment: "gift:FLAT", evidence: { days: 35, occasions: 1, weeks: 1 } }),
      factor({ group: "gift", phase: "BUILDUP", evidence: { days: 136, occasions: 1, weeks: 1 } }),
    ],
    behaviour: { variant: {
      PROMOTION: { ...none, lift: 1.3, occasions: 1 },
      tet: none,
      gift: { segment: "gift:FLAT", source: "CATEGORY", reaction: "FLAT", lift: 1.02, occasions: 2 },
      shopping_day: { segment: "shopping_day:STRONG_UP", source: "OWN_HISTORY", reaction: "STRONG_UP", lift: 1.62, occasions: 4 },
      school: none,
    } },
  } });
  api.forecastHistory.mockResolvedValue({ items: [] });
  api.forecast.mockResolvedValue({
    asOf: "2026-11-29", stale: false, status: "OK",
    forecast: { model: "LIGHTGBM_V2", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 56,
      details: { quantiles: null, drivers: [], events: [], selectionReason: "MODEL", backtest: null, warnings: [],
        correction: { scale: 1, reason: "NOT_ENOUGH_WINDOWS", windows: 1, medianRatio: 1.2 } } },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: 3 })),
  });
  render(<ReplenishmentPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Xem chi tiết Áo thử TEST-A" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Vì sao nên nhập?" }));
  const table = within(await dialog.findByRole("table", { name: /Các yếu tố có thể điều chỉnh dự báo/ }));
  const reactions = within(dialog.getByText("Lịch sử bán của sản phẩm này cho thấy:").parentElement as HTMLElement);
  expect(reactions.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "Khuyến mãi: chưa rõ (+30% qua 1 đợt, chưa đủ chắc để kết luận).",
    "Dịp tặng quà: chưa đủ dữ liệu riêng, theo cả danh mục thì bán gần như không đổi.",
    "Ngày hội mua sắm: bán tăng mạnh (+62% qua 4 dịp).",
  ]);
  expect(table.getAllByRole("row").slice(1).map((row) => [...row.querySelectorAll("th,td")].map((cell) => cell.textContent))).toEqual([
    ["Tự điều chỉnh mức bán", "Riêng sản phẩm này", "Đang chờ dữ liệu", "Chưa đủ tuần để đối chiếu số bán thực tế với dự báo, nên hệ thống chưa điều chỉnh mức bán của mặt hàng. Số tuần đối chiếu: 1/2."],
    ["Thói quen mua theo thứ", "Cả cửa hàng", "Đang chờ dữ liệu", "Hệ thống cần thêm dữ liệu bán hàng qua nhiều tuần để nhận biết thói quen mua hàng theo từng thứ. Số tuần: 3/8 tuần — chưa đủ. Số lượt mặt hàng-tuần: 31/40 lượt — chưa đủ."],
    ["Khuyến mãi", "Cả cửa hàng", "Đang chờ dữ liệu", "Hệ thống cần thêm cả số đợt khuyến mãi và dữ liệu bán hàng để xác định mức điều chỉnh. Số đợt khuyến mãi: 2/3 đợt — chưa đủ. Lượt mặt hàng-ngày: 8/30 lượt — chưa đủ."],
    ["Dịp tặng quà (8/3, 20/10, 20/11…) — trước và trong dịp", "Cả cửa hàng", "Đang chờ dữ liệu", "Đã đủ lượng dữ liệu bán hàng, nhưng mới ghi nhận 1 dịp. Hệ thống cần ít nhất 2 dịp để học mức điều chỉnh. Số dịp: 1/2 dịp — chưa đủ. Lượt mặt hàng-ngày: 136 lượt · đã đủ (cần ít nhất 20)."],
    ["Ngày hội mua sắm (11/11, 12/12, Black Friday…) — trước và trong dịp", "Các sản phẩm bán tăng mạnh ngày hội mua sắm", "Đang dùng",
      "Đã đủ dữ liệu và việc điều chỉnh giúp giảm sai số đạt mức yêu cầu khi kiểm chứng. Hệ số sẽ được áp dụng vào những ngày phù hợp. Mức điều chỉnh áp dụng: ×1,3 (+30%). Sai số khi kiểm chứng trên các dịp gần nhất: 45% → 38%, giảm khoảng 15,6% — đạt yêu cầu tối thiểu 5%."],
  ]);
});

it("still explains a suggestion when there is no forecast history", async () => {
  render(<ReplenishmentPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Xem chi tiết Áo thử TEST-A" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Vì sao nên nhập?" }));
  expect(await dialog.findByText(/Chưa có đủ tuần dự báo đã kết thúc để so sánh với số thực bán/)).toBeInTheDocument();
  expect(dialog.queryByText(/Xem từng tuần/)).not.toBeInTheDocument();
  expect(dialog.getByText(/Chưa đủ dữ liệu bán để dự báo mặt hàng này/)).toBeInTheDocument();
  expect(api.forecastHistory).toHaveBeenCalledWith("variant");
});

it("draws the stock forecast and the expected sales like the alert does, and says to order today when it is late", async () => {
  api.replenishment.mockResolvedValue(list([partlyOrdered]));
  api.forecast.mockResolvedValue({
    asOf: "2026-12-02", stale: false, status: "OK", forecast: { model: "SES", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 56 },
    history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 5).padStart(2, "0")}`, units: 3 })),
    closedRanges: [{ from: "2026-12-15", to: "2026-12-16", note: "Kiểm kê kho" }],
  });
  api.variantStockProjection.mockResolvedValue({
    startDate: "2026-12-03", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
    projection: { basis: "FORECAST", stock: [7, 4, 1, ...Array(25).fill(0)], demand: Array(28).fill(3), withOrder: null, arrivals: [], stockoutOffset: 3, safetyStock: 6, leadTimeDays: 5 },
  });
  render(<ReplenishmentPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Xem chi tiết Áo thử TEST-A" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Vì sao nên nhập?" }));
  expect(await dialog.findByRole("heading", { name: "Tồn kho dự kiến" })).toBeInTheDocument();
  expect(api.variantStockProjection).toHaveBeenCalledWith("variant");
  const table = within(await dialog.findByRole("table", { name: /Số sản phẩm dự kiến bán trong 7, 14 và 28 ngày tới/ }));
  expect(table.getAllByRole("row")).toHaveLength(4);
  expect(dialog.getByText(/Cửa hàng nghỉ 15–16\/12 \(Kiểm kê kho\): 2 ngày đó dự kiến không bán\./)).toBeInTheDocument();
  expect(dialog.getByText(/Độ chắc chắn của dự báo: vừa phải\./)).toBeInTheDocument();
  expect(dialog.getByText(/nên đặt ngay hôm nay/)).toBeInTheDocument();
  expect(dialog.queryByText(/Hạn đặt hàng/)).not.toBeInTheDocument();
  expect(dialog.queryByText(/Nên cân nhắc đặt trước/)).not.toBeInTheDocument();
});

it("does not read the stock forecast for a suggestion that was already turned into an order", async () => {
  api.replenishment.mockResolvedValue(list([{ ...item, status: "ORDERED", poId: "po", poCode: "PO-9", poStatus: "PLACED", supply: null }]));
  render(<ReplenishmentPage />);
  fireEvent.click(await screen.findByRole("button", { name: /Xem chi tiết/ }));
  const dialog = within(await screen.findByRole("dialog", { name: "Vì sao nên nhập?" }));
  expect(await dialog.findByText(/Đã tạo đơn từ gợi ý này/)).toBeInTheDocument();
  expect(dialog.queryByRole("heading", { name: "Tồn kho dự kiến" })).not.toBeInTheDocument();
  expect(api.variantStockProjection).not.toHaveBeenCalled();
});

it("hides a suggestion from its evidence dialog", async () => {
  render(<ReplenishmentPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Xem chi tiết Áo thử TEST-A" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Vì sao nên nhập?" }));
  fireEvent.click(await dialog.findByRole("button", { name: "Ẩn cảnh báo Áo thử" }));
  fireEvent.click(dialog.getByRole("button", { name: "7 ngày" }));
  await waitFor(() => expect(api.hide).toHaveBeenCalledWith({ variantId: "variant", group: "out_of_stock", days: 7 }));
});

describe("a product linked from the alerts page", () => {
  const rowOf = async (name: string) => (await screen.findAllByText(name)).map((node) => node.closest("article")).find(Boolean)!;

  it("marks and scrolls to its suggestion without opening the evidence or selecting it", async () => {
    env.search = "?variant=variant";
    api.replenishment.mockResolvedValue(list([item, other]));
    render(<ReplenishmentPage />);
    const row = await rowOf("Áo thử");
    expect(row).toHaveAttribute("aria-current", "true");
    expect(within(row).getByText("Từ cảnh báo")).toBeInTheDocument();
    expect(await rowOf("Quần thử")).not.toHaveAttribute("aria-current");
    expect(screen.getByText(/Đã đánh dấu/)).toHaveTextContent("Chọn mặt hàng, chỉnh số lượng rồi tạo đơn nếu bạn muốn nhập.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Chọn Áo thử TEST-A")).not.toBeChecked();
    await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(1));
  });

  it("does not scroll again when the list is refreshed", async () => {
    env.search = "?variant=variant";
    api.replenishment.mockResolvedValue(list([item, other]));
    render(<ReplenishmentPage />);
    await rowOf("Áo thử");
    await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Xem chi tiết Quần thử TEST-B" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Vì sao nên nhập?" }));
    fireEvent.click(await dialog.findByRole("button", { name: "Ẩn cảnh báo Quần thử" }));
    fireEvent.click(dialog.getByRole("button", { name: "7 ngày" }));
    await waitFor(() => expect(api.replenishment).toHaveBeenCalledTimes(2));
    expect(await rowOf("Áo thử")).toHaveAttribute("aria-current", "true");
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it("drops the mark, and the link parameter, on request", async () => {
    env.search = "?variant=variant";
    render(<ReplenishmentPage />);
    await rowOf("Áo thử");
    fireEvent.click(screen.getByRole("button", { name: "Bỏ đánh dấu" }));
    expect(await rowOf("Áo thử")).not.toHaveAttribute("aria-current");
    expect(screen.queryByText(/Đã đánh dấu/)).not.toBeInTheDocument();
    const [next, options] = env.setParams.mock.calls[0] as [URLSearchParams, unknown];
    expect(next.has("variant")).toBe(false);
    expect(options).toEqual({ replace: true });
  });

  it("keeps the marked suggestion in the list when a filter would leave it out, until the filter changes", async () => {
    env.search = "?variant=variant";
    api.replenishment.mockResolvedValue(list([item, other]));
    render(<ReplenishmentPage />);
    await rowOf("Áo thử");
    fireEvent.change(screen.getByLabelText("Tìm sản phẩm hoặc mã hàng"), { target: { value: "Quần" } });
    expect(screen.getByText("Quần thử")).toBeInTheDocument();
    expect(screen.queryByText("Áo thử")).not.toBeInTheDocument();
    expect(screen.queryByText(/Đã đánh dấu/)).not.toBeInTheDocument();
    expect(env.setParams).toHaveBeenCalled();
  });

  it("shows a hidden suggestion, with the day it comes back, without changing the saved choice", async () => {
    env.search = "?variant=variant";
    api.replenishment.mockResolvedValue(list([{ ...item, hiddenUntil: dayFromToday(10), hideId: "hide" }, other]));
    render(<ReplenishmentPage />);
    const row = await rowOf("Áo thử");
    expect(row).toHaveAttribute("aria-current", "true");
    expect(screen.getByText(/Gợi ý này đang ẩn đến/)).toBeInTheDocument();
    expect(window.localStorage.length).toBe(0);
  });

  it("opens the covered list for a covered product and explains there is nothing to order", async () => {
    env.search = "?variant=other";
    api.replenishment.mockResolvedValue(list([item, covered], { summary: { pendingCount: 1, pendingAmount: 480, byUrgency: { HIGH: 1 }, noSupplierCount: 0, hiddenCount: 0, coveredCount: 1 } }));
    render(<ReplenishmentPage />);
    const row = await rowOf("Quần thử");
    expect(row).toHaveAttribute("aria-current", "true");
    await waitFor(() => expect(row.closest("details")).toHaveAttribute("open"));
    expect(screen.getByText(/Mặt hàng này đã đủ hàng nên không còn số lượng cần nhập thêm/)).toBeInTheDocument();
    await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(1));
  });

  it("does not mention creating orders to someone who cannot create them", async () => {
    env.search = "?variant=variant";
    env.permissions = new Set(["analytics.read"]);
    render(<ReplenishmentPage />);
    await rowOf("Áo thử");
    expect(screen.getByText(/Đã đánh dấu/)).toHaveTextContent("Bạn có thể xem căn cứ của gợi ý này.");
    expect(screen.getByText(/Đã đánh dấu/)).not.toHaveTextContent("tạo đơn");
  });

  it("says there is no suggestion for an unknown product, and marks nothing", async () => {
    env.search = "?variant=unknown";
    render(<ReplenishmentPage />);
    expect(await screen.findByText(/Chưa có gợi ý nhập cho mặt hàng bạn chọn/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Về Cảnh báo & ưu tiên" })).toHaveAttribute("href", "/app/today");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.querySelector("[aria-current]")).toBeNull();
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

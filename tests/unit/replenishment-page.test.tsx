import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import type { DraftPreview, ForecastHistory } from "@/api/ai-insights";
import { ReplenishmentPage } from "@/pages/ai-insights/replenishment/replenishment-page";

const api = vi.hoisted(() => ({
  replenishment: vi.fn(), forecast: vi.fn(), forecastHistory: vi.fn(), createDraftOrders: vi.fn(), previewDraftOrders: vi.fn(),
  replenishmentSuppliers: vi.fn(), setReplenishmentStatus: vi.fn(),
}));
const env = vi.hoisted(() => ({ search: "", permissions: new Set<string>() }));
vi.mock("@/api/ai-insights", () => ({ aiInsightsApi: api }));
vi.mock("@/components/layout/app-layout", () => ({ AppLayout: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/ui/modal", () => ({ Modal: ({ children, open, title }: { children: ReactNode; open: boolean; title: string }) => open ? <div aria-label={title} role="dialog">{children}</div> : null }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: (code: string) => env.permissions.has(code) }) }));
vi.mock("react-router-dom", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
  useSearchParams: () => [new URLSearchParams(env.search)],
}));

const details = {
  dailyRate: 3, forecast14: 40, leadTimeDays: 5, leadTimeSource: "SUPPLIER", reviewPeriodDays: 3, protectionDays: 8, safetyStock: 6,
  safetyStockSource: "AUTO_90PCT", stockAvailable: 10, unsellableLotUnits: 2, sellableStock: 8, onOrder: 0, position: 8,
  reorderPoint: 21, target: 30, rawNeed: 22, minOrderQty: 6, orderMultiple: 1, model: "INTERNAL_MODEL", modelVersion: "internal-version",
};
const item = {
  id: "suggestion", variantId: "variant", productName: "Áo thử", sku: "TEST-A", category: null, urgency: "HIGH", status: "PENDING",
  suggestedQty: 24, amount: 480, unitCost: 20, confidence: "MEDIUM", orderByDate: "2026-12-01", stockoutDate: "2026-12-02", snoozeUntil: null,
  supplierId: "supplier", supplierName: "Nhà cung cấp thử", poId: null, poCode: null, poStatus: null, details,
};
const other = { ...item, id: "other", variantId: "other", productName: "Quần thử", sku: "TEST-B", urgency: "LOW", suggestedQty: 6 };
const list = (items: unknown[] = [item], extra: Record<string, unknown> = {}) => ({
  forecastReady: true, forecastAsOf: "2026-11-29", warnings: [], items,
  summary: { pendingCount: items.length, pendingAmount: 480, byUrgency: { HIGH: 1, LOW: 1 }, noSupplierCount: 0 }, ...extra,
});
const preview = (overrides: Partial<DraftPreview> = {}): DraftPreview => ({
  orderDate: "2026-11-30", total: 480, canCreate: true, issues: [],
  groups: [{ supplierId: "supplier", supplierName: "Nhà cung cấp thử", expectedDeliveryDate: "2026-12-05", total: 480,
    lines: [{ id: "suggestion", variantId: "variant", sku: "TEST-A", productName: "Áo thử", qty: 24, unitPrice: 20, amount: 480, leadTimeDays: 5 }] }],
  ...overrides,
});

beforeEach(() => {
  env.search = "";
  env.permissions = new Set(["analytics.read", "ai_insights.manage", "inventory.receive"]);
  api.replenishment.mockResolvedValue(list());
  api.forecast.mockResolvedValue({ asOf: "2026-11-29", stale: false, status: "INSUFFICIENT_DATA", forecast: {}, history: [] });
  api.forecastHistory.mockResolvedValue({ items: [] });
  api.previewDraftOrders.mockResolvedValue(preview());
  api.createDraftOrders.mockResolvedValue({ orders: [{ id: "draft", poCode: "AI-TEST", supplierId: "supplier", lines: 1 }] });
  api.replenishmentSuppliers.mockResolvedValue({ items: [] });
  api.setReplenishmentStatus.mockResolvedValue({});
});

const select = async (label = "Chọn Áo thử TEST-A") => fireEvent.click(await screen.findByLabelText(label));

it("shows the situation, the suggested quantity and the supplier on each card", async () => {
  render(<ReplenishmentPage />);
  const card = within((await screen.findByText("Áo thử")).closest("article")!);
  expect(card.getByText(/Hiện có và đang về 8 sản phẩm, dự kiến bán 3\/ngày\./)).toBeInTheDocument();
  expect(card.getByText(/Có thể hết hàng 02\/12\/2026\. Nên đặt trước 01\/12\/2026\./)).toBeInTheDocument();
  expect(card.getByText("24 sản phẩm")).toBeInTheDocument();
  expect(card.getByText("Nhà cung cấp thử")).toBeInTheDocument();
  expect(screen.getByText(/Tạm tính nếu nhập tất cả/)).toBeInTheDocument();
});

it("reviews the order before creating drafts with the edited quantity", async () => {
  render(<ReplenishmentPage />);
  await select();
  fireEvent.change(screen.getByLabelText("Số lượng nhập Áo thử TEST-A"), { target: { value: "30" } });
  expect(screen.getByRole("complementary", { name: "Giỏ nhập hàng" })).toHaveTextContent("Đã chọn 1 mặt hàng · 1 nhà cung cấp");
  fireEvent.click(screen.getByRole("button", { name: "Xem lại và tạo đơn nháp" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Xem lại đơn nhập hàng" }));
  expect(api.previewDraftOrders).toHaveBeenCalledWith([{ id: "suggestion", qty: 30 }]);
  expect(await dialog.findByText("Nhà cung cấp thử")).toBeInTheDocument();
  expect(dialog.getByText(/Dự kiến giao 05\/12\/2026/)).toBeInTheDocument();
  expect(api.createDraftOrders).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "Tạo đơn nháp" }));
  await waitFor(() => expect(api.createDraftOrders).toHaveBeenCalledWith([{ id: "suggestion", qty: 30 }]));
  expect(await screen.findByText(/Đã tạo 1 đơn nháp/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Mở đơn nhập hàng AI-TEST" })).toHaveAttribute("href", "/purchases/draft");
  expect(screen.queryByRole("complementary", { name: "Giỏ nhập hàng" })).not.toBeInTheDocument();
});

it("blocks creation when the server found a problem and keeps the choices when it fails", async () => {
  api.previewDraftOrders.mockResolvedValue(preview({ canCreate: false, issues: [{ id: "suggestion", sku: "TEST-A", level: "error", message: "TEST-A: nhà cung cấp yêu cầu đặt tối thiểu 50 sản phẩm.", status: 400 }] }));
  render(<ReplenishmentPage />);
  await select();
  fireEvent.click(screen.getByRole("button", { name: "Xem lại và tạo đơn nháp" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Xem lại đơn nhập hàng" }));
  expect(await dialog.findByText(/nhà cung cấp yêu cầu đặt tối thiểu 50/)).toBeInTheDocument();
  expect(dialog.getByRole("button", { name: "Tạo đơn nháp" })).toBeDisabled();

  api.previewDraftOrders.mockResolvedValue(preview({ issues: [{ id: "suggestion", sku: "TEST-A", level: "warning", message: "TEST-A: giá nhập đang bằng 0; hãy kiểm tra trước khi đặt hàng.", status: 400 }] }));
  api.createDraftOrders.mockRejectedValueOnce(new Error("Không tạo được đơn"));
  fireEvent.click(dialog.getByRole("button", { name: "Quay lại chỉnh" }));
  fireEvent.click(screen.getByRole("button", { name: "Xem lại và tạo đơn nháp" }));
  const again = within(await screen.findByRole("dialog", { name: "Xem lại đơn nhập hàng" }));
  expect(await again.findByText(/giá nhập đang bằng 0/)).toBeInTheDocument();
  fireEvent.click(again.getByRole("button", { name: "Tạo đơn nháp" }));
  expect(await again.findByText("Không tạo được đơn")).toBeInTheDocument();
  expect(screen.getByLabelText("Chọn Áo thử TEST-A")).toBeChecked();
  expect(screen.queryByText(/Đã tạo 1 đơn nháp/)).not.toBeInTheDocument();
});

it("warns about a stale forecast and prevents selection during an outage", async () => {
  api.replenishment.mockResolvedValue(list([item], { forecastReady: false }));
  render(<ReplenishmentPage />);
  expect(await screen.findByText(/Dự báo chưa cập nhật hoặc dịch vụ dự báo không khả dụng/)).toBeInTheDocument();
  expect(screen.getByLabelText("Chọn Áo thử TEST-A")).toBeDisabled();
  expect(screen.getByLabelText("Chọn tất cả mặt hàng đang hiển thị")).toBeDisabled();
  expect(api.createDraftOrders).not.toHaveBeenCalled();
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
  fireEvent.click(screen.getByRole("button", { name: "Xem lại và tạo đơn nháp" }));
  await waitFor(() => expect(api.previewDraftOrders).toHaveBeenCalledWith([{ id: "suggestion", qty: 12 }, { id: "other", qty: 6 }]));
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
  expect(screen.getByRole("button", { name: "Xem lại và tạo đơn nháp" })).toBeDisabled();
  expect(screen.getByText(/số lượng chưa đúng điều kiện đặt hàng/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Số lượng nhập Áo thử TEST-A"), { target: { value: "30" } });
  fireEvent.click(screen.getByRole("button", { name: "Xem lại và tạo đơn nháp" }));
  await waitFor(() => expect(api.previewDraftOrders).toHaveBeenCalledWith([{ id: "suggestion", qty: 30, supplierId: "s2" }]));
});

it("does not offer selection for suggestions without a supplier and links to set one up", async () => {
  api.replenishment.mockResolvedValue(list([{ ...item, supplierId: null, supplierName: null }], { summary: { pendingCount: 1, pendingAmount: 480, byUrgency: {}, noSupplierCount: 1 } }));
  render(<ReplenishmentPage />);
  expect(await screen.findByText(/1 mặt hàng chưa có nhà cung cấp nên chưa thể tạo đơn/)).toBeInTheDocument();
  expect(screen.getByLabelText("Chọn Áo thử TEST-A")).toBeDisabled();
  expect(screen.getAllByRole("link", { name: /Thêm nhà cung cấp|Thêm sản phẩm vào danh sách/ })[0]).toHaveAttribute("href", "/purchases/suppliers");
});

it("does not present an old suggestion as the quantity or cost of a draft order", async () => {
  api.replenishment.mockResolvedValue(list([{ ...item, status: "ORDERED", poId: "draft", poCode: "PO-1", poStatus: "DRAFT" }], { summary: { pendingCount: 0, pendingAmount: 0, byUrgency: {}, noSupplierCount: 0 } }));
  render(<ReplenishmentPage />);
  expect(await screen.findByText("Chưa có gợi ý nhập hàng")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Đã tạo đơn nháp" }));
  const card = within((await screen.findByText("Áo thử")).closest("article")!);
  expect(card.getByText(/Đơn nháp chưa xác nhận, chưa phải hàng đang về/)).toBeInTheDocument();
  expect(card.queryByText("24 sản phẩm")).not.toBeInTheDocument();
  expect(card.queryByLabelText("Chọn Áo thử TEST-A")).not.toBeInTheDocument();
  fireEvent.click(card.getByRole("button", { name: "Xem chi tiết Áo thử TEST-A" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Vì sao nên nhập?" }));
  expect(dialog.getByText(/không nhất thiết phản ánh số lượng hoặc chi phí hiện tại/)).toBeInTheDocument();
  expect(dialog.queryByText("Số lượng đề xuất: 24 sản phẩm")).not.toBeInTheDocument();
});

it("loads dismissed suggestions only when that tab is opened", async () => {
  api.replenishment.mockImplementation(async (status?: string) => status === "DISMISSED"
    ? list([{ ...item, status: "DISMISSED", snoozeUntil: "2026-12-07" }]) : list());
  render(<ReplenishmentPage />);
  await screen.findByText("Áo thử");
  expect(api.replenishment).not.toHaveBeenCalledWith("DISMISSED");
  fireEvent.click(screen.getByRole("button", { name: "Đã ẩn" }));
  expect(await screen.findByText(/Gợi ý đang được ẩn đến 07\/12\/2026/)).toBeInTheDocument();
  expect(api.replenishment).toHaveBeenCalledWith("DISMISSED");
  expect(screen.getByRole("button", { name: /Cao.*Cần chú ý sớm/ })).toBeInTheDocument();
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
  expect(dialog.getByText(/Dữ liệu bán gần đây hỗ trợ dự báo ở mức vừa phải/)).toBeInTheDocument();
  expect(dialog.getByText(/Đơn nháp chưa phải đơn đặt hàng đã xác nhận/)).toBeInTheDocument();
  expect(dialog.queryByText(/INTERNAL_MODEL|internal-version|giả lập|WAPE/)).not.toBeInTheDocument();
});

it("still explains a suggestion when there is no forecast history", async () => {
  render(<ReplenishmentPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Xem chi tiết Áo thử TEST-A" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Vì sao nên nhập?" }));
  expect(await dialog.findByText("Chưa có lịch sử dự báo được lưu.")).toBeInTheDocument();
  expect(dialog.getByText(/Chưa có đủ lần dự báo đã kết thúc/)).toBeInTheDocument();
  expect(dialog.getByText(/Chưa có đủ dữ liệu bán để dự báo mặt hàng này/)).toBeInTheDocument();
  expect(api.forecastHistory).toHaveBeenCalledWith("variant");
});

it("snoozes a suggestion from its evidence", async () => {
  render(<ReplenishmentPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Xem chi tiết Áo thử TEST-A" }));
  fireEvent.click(await screen.findByRole("button", { name: "Nhắc lại sau 7 ngày" }));
  await waitFor(() => expect(api.setReplenishmentStatus).toHaveBeenCalledWith("suggestion", { status: "DISMISSED", snoozeDays: 7 }));
});

it("opens the evidence of a product linked from the daily to-do list, or says there is none", async () => {
  env.search = "?variant=variant";
  const page = render(<ReplenishmentPage />);
  expect(await screen.findByRole("dialog", { name: "Vì sao nên nhập?" })).toBeInTheDocument();
  page.unmount();
  env.search = "?variant=unknown";
  render(<ReplenishmentPage />);
  expect(await screen.findByText(/Mặt hàng bạn chọn hiện chưa có gợi ý nhập/)).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

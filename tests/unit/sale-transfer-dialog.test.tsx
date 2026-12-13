import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { SaleDetail } from "@/pages/sales/sale-detail";
import { CatalogHeader } from "@/pages/products/catalog-header";
import { salesApi } from "@/api/sales";

const fixture = vi.hoisted(() => ({
  owner: false,
  reload: vi.fn(),
  order: { id: "order", orderCode: "POS-123", status: "DRAFT", cashierId: "cashier", shiftId: "shift", createdAt: "2026-12-12T02:00:00Z", totalGrossAmount: "339000", totalNetAmount: "339000", discountAmount: "0", customer: null, promotionId: null, promotionSnapshot: null, orderItems: [], orderPayments: [], inventoryLedger: [] },
}));
vi.mock("@/pages/sales/use-sale-order", () => ({ useSaleOrder: () => ({ data: fixture.order, loading: false, error: "", reload: fixture.reload }) }));
vi.mock("@/api/sales", () => ({ salesApi: { shift: vi.fn(), bankTransferStatus: vi.fn(), createBankTransfer: vi.fn(), checkAutomaticBankTransfer: vi.fn(), confirmBankTransfer: vi.fn() } }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ profile: { business: { id: "shop" }, user: { id: "cashier", fullName: "Thu ngân" } } }) }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => true, isOwner: fixture.owner, isStaff: !fixture.owner }) }));
vi.mock("@/components/layout/notification-bell", () => ({ NotificationBell: () => null }));
vi.mock("@/services/auth.service", () => ({ signOut: vi.fn() }));
vi.mock("@/pages/sales/sale-receipt", () => ({ printSaleReceipt: vi.fn(), printSaleReceiptInFrame: vi.fn() }));
vi.mock("qrcode", () => ({ default: { toDataURL: vi.fn(async () => "data:image/png;base64,QR") } }));

beforeEach(() => {
  fixture.owner = false;
  fixture.reload.mockClear();
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value() { this.open = false; } });
  vi.mocked(salesApi.shift).mockResolvedValue({ id: "shift", status: "OPEN", openedAt: "2026-12-12T02:00:00Z", openingCash: "0" });
  vi.mocked(salesApi.bankTransferStatus).mockResolvedValue({ configured: true, ownerNotified: false, payment: null });
  vi.mocked(salesApi.createBankTransfer).mockResolvedValue({ configured: true, ownerNotified: false, payment: { qrCode: "STORE-QR", amount: "339000", reference: "DH123" } });
});

function openTransfer() {
  return render(<MemoryRouter initialEntries={[{ pathname: "/sales/order", state: { paymentMethod: "BANK_TRANSFER", checkoutNotice: "Tiếp tục bước chuyển khoản: tạo mã QR ngân hàng của cửa hàng." } }]}><Routes><Route path="/sales/:id" element={<SaleDetail />} /></Routes></MemoryRouter>);
}

it("opens QR in a wide payment dialog on arrival from checkout, with a neutral status notice", async () => {
  openTransfer();
  const dialog = await screen.findByRole("dialog", { name: "Thanh toán chuyển khoản" });
  expect(dialog).toHaveClass("sales-transfer-modal");
  expect(await screen.findByRole("img", { name: /Mã QR chuyển khoản/ })).toBeInTheDocument();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(dialog).toContainElement(screen.getByText(/Đang tự kiểm tra thanh toán/));
  expect(screen.getByText(/Đơn đang chờ thanh toán/)).toHaveAttribute("role", "status");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("closing and reopening QR keeps the order and never records a payment", async () => {
  openTransfer();
  await screen.findByRole("img");
  await userEvent.click(screen.getByRole("button", { name: "Đóng" }));
  expect(screen.queryByRole("dialog", { name: "Thanh toán chuyển khoản" })).not.toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Mở mã QR thanh toán" }));
  expect(await screen.findByRole("img")).toBeInTheDocument();
  expect(salesApi.confirmBankTransfer).not.toHaveBeenCalled();
  expect(fixture.reload).not.toHaveBeenCalled();
});

it("price changes remain visible warnings and do not immediately open payment", async () => {
  render(<MemoryRouter initialEntries={[{ pathname: "/sales/order", state: { paymentMethod: "BANK_TRANSFER", checkoutNotice: "Giá hoặc khuyến mãi đã thay đổi. Vui lòng kiểm tra tổng tiền mới." } }]}><Routes><Route path="/sales/:id" element={<SaleDetail />} /></Routes></MemoryRouter>);
  expect(await screen.findByRole("alert")).toHaveTextContent("Giá hoặc khuyến mãi đã thay đổi");
  expect(screen.queryByRole("dialog", { name: "Thanh toán chuyển khoản" })).not.toBeInTheDocument();
  expect(salesApi.createBankTransfer).not.toHaveBeenCalled();
});

it("owner can open bank setup from the sales header, staff cannot see the entry", async () => {
  fixture.owner = true;
  const openSettings = vi.fn();
  const view = render(<MemoryRouter><CatalogHeader active="sales" mode="sales" keyword="" onKeywordChange={vi.fn()} onBankSettings={openSettings} /></MemoryRouter>);
  await userEvent.click(screen.getByRole("button", { name: "Ngân hàng nhận tiền" }));
  expect(openSettings).toHaveBeenCalledOnce();
  fixture.owner = false;
  view.rerender(<MemoryRouter><CatalogHeader active="sales" mode="sales" keyword="" onKeywordChange={vi.fn()} onBankSettings={openSettings} /></MemoryRouter>);
  expect(screen.queryByRole("button", { name: "Ngân hàng nhận tiền" })).not.toBeInTheDocument();
});

it("owner missing-bank action opens setup and saving can return to the same order QR", async () => {
  fixture.owner = true;
  vi.mocked(salesApi.createBankTransfer).mockResolvedValueOnce({ configured: false, ownerNotified: true, payment: null });
  const request = vi.fn();
  window.addEventListener("store-bank-settings-open", request);
  try {
    openTransfer();
    await userEvent.click(await screen.findByRole("button", { name: "Thiết lập ngân hàng và kết nối tự động" }));
    expect(request).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog", { name: "Thanh toán chuyển khoản" })).not.toBeInTheDocument();
    fireEvent(window, new Event("store-bank-settings-saved"));
    await waitFor(() => expect(screen.getByRole("dialog", { name: "Thanh toán chuyển khoản" })).toBeInTheDocument());
  } finally { window.removeEventListener("store-bank-settings-open", request); }
});

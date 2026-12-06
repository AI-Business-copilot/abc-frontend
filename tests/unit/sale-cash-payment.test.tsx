import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { salesApi, type SaleDetail as SaleOrder } from "@/api/sales";
import { SaleDetail } from "@/pages/sales/sale-detail";
import { SaleCheckout } from "@/pages/sales/sale-checkout";
import { printSaleReceipt } from "@/pages/sales/sale-receipt";

vi.mock("@/api/sales", () => ({ salesApi: { order: vi.fn(), shift: vi.fn(), pay: vi.fn(), create: vi.fn() } }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ profile: { business: { id: "shop" }, user: { id: "cashier" } } }) }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => true }) }));
vi.mock("@/pages/sales/sale-receipt", () => ({ printSaleReceipt: vi.fn(), printSaleReceiptInFrame: vi.fn(async () => undefined) }));

const fixture = (): SaleOrder => ({
  id: "order", orderCode: "POS-1", status: "DRAFT", cashierId: "cashier", shiftId: "shift", createdAt: "2026-12-05T02:00:00Z",
  totalGrossAmount: "150000.00", discountAmount: "0.00", totalNetAmount: "150000.00", customer: null, promotionId: null, promotionSnapshot: null,
  orderItems: [], orderPayments: [], inventoryLedger: [],
});

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  vi.mocked(salesApi.order).mockReset(); vi.mocked(salesApi.pay).mockReset();
  vi.mocked(salesApi.create).mockReset(); vi.mocked(printSaleReceipt).mockClear();
  vi.mocked(salesApi.shift).mockResolvedValue({ id: "shift", status: "OPEN", openedAt: "2026-12-05T02:00:00Z", openingCash: "0.00" });
});

const openOrder = () => render(<MemoryRouter initialEntries={["/sales/order"]}><Routes><Route path="/sales/:id" element={<SaleDetail />} /></Routes></MemoryRouter>);

it("stores tender when paying a saved draft and reprints server values after reopening the order", async () => {
  let saved = fixture();
  vi.mocked(salesApi.order).mockImplementation(async () => saved);
  vi.mocked(salesApi.pay).mockImplementation(async () => {
    saved = { ...saved, status: "COMPLETED", orderPayments: [{ id: "payment", paymentMethod: "CASH", amount: "150000.00", cashReceived: "200000.00", changeAmount: "50000.00", paymentReference: null, createdAt: "2026-12-05T02:05:00Z" }] };
    return saved;
  });
  const first = openOrder();
  fireEvent.change(await screen.findByLabelText(/Tiền khách đưa/), { target: { value: "200000" } });
  fireEvent.click(screen.getByRole("checkbox"));
  const confirm = screen.getByRole("button", { name: "Xác nhận thanh toán" });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  await screen.findByText("Thanh toán thành công");
  expect(salesApi.pay).toHaveBeenCalledWith("order", "CASH", "150000.00", "", "200000");
  first.unmount();

  openOrder();
  await screen.findByText("Tiền thối lại");
  expect(screen.getByText("Tiền khách đưa").nextElementSibling).toHaveTextContent("200.000");
  expect(screen.getByText("Tiền thối lại").nextElementSibling).toHaveTextContent("50.000");
  fireEvent.click(screen.getByRole("button", { name: /In hóa đơn \/ In lại/ }));
  expect(printSaleReceipt).toHaveBeenCalledWith(saved, "80");
});

it("passes cash tender through the new POS checkout", async () => {
  vi.mocked(salesApi.create).mockResolvedValue(fixture());
  vi.mocked(salesApi.pay).mockResolvedValue({ ...fixture(), status: "COMPLETED" });
  const lines = [{ qty: "1", variant: { id: "variant", sku: "SKU", barcode: null, productName: "Sản phẩm", imageUrl: null, unit: "Cái", hasLotTracking: false, categoryId: null, categoryName: null, costPrice: 100000, basePrice: 150000, onHand: 5, attributeText: "" } }];
  render(<MemoryRouter initialEntries={["/checkout"]}><Routes>
    <Route path="/checkout" element={<SaleCheckout step={3} setStep={vi.fn()} lines={lines} setLines={vi.fn()} orderCode="POS-1" shiftId="shift" shiftReady preview={{ totalGrossAmount: "150000.00", discountAmount: "0.00", totalNetAmount: "150000.00", promotion: null, lineDiscounts: {} }} previewLoading={false} previewError="" reloadPreview={vi.fn()} onBusyChange={vi.fn()} />} />
    <Route path="/sales/order" element={<p>Đã lưu đơn</p>} />
  </Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText(/Tiền khách đưa/), { target: { value: "200000" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Xác nhận thanh toán" }));
  await waitFor(() => expect(salesApi.pay).toHaveBeenCalledWith("order", "CASH", "150000.00", "", "200000"));
  await screen.findByText("Đã lưu đơn");
});

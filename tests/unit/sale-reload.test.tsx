import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { salesApi, type SaleDetail as SaleOrder } from "@/api/sales";
import { SaleDetail } from "@/pages/sales/sale-detail";
import { useSaleOrder } from "@/pages/sales/use-sale-order";

vi.mock("@/api/sales", () => ({ salesApi: { order: vi.fn(), shift: vi.fn() } }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ profile: { business: { id: "shop" }, user: { id: "cashier" } } }) }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => true }) }));
vi.mock("@/pages/sales/sale-receipt", () => ({ printSaleReceipt: vi.fn(), printSaleReceiptInFrame: vi.fn(async () => undefined) }));

const order = (id = "order"): SaleOrder => ({
  id, orderCode: `POS-${id}`, status: "COMPLETED", cashierId: "cashier", shiftId: "shift", createdAt: "2026-12-05T02:00:00Z",
  totalGrossAmount: "150000.00", discountAmount: "0.00", totalNetAmount: "150000.00", customer: { id: "customer", name: "Khách đã thanh toán", phone: "0900000000" }, promotionId: null, promotionSnapshot: null,
  orderItems: [], orderPayments: [{ id: "payment", paymentMethod: "CASH", amount: "150000.00", cashReceived: "200000.00", changeAmount: "50000.00", paymentReference: null, createdAt: "2026-12-05T02:05:00Z" }], inventoryLedger: [],
});

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  vi.mocked(salesApi.order).mockReset().mockResolvedValue(order());
  vi.mocked(salesApi.shift).mockReset().mockResolvedValue(null);
});
const open = () => render(<MemoryRouter initialEntries={["/sales/order"]}><Routes><Route path="/sales/:id" element={<SaleDetail />} /></Routes></MemoryRouter>);

it("keeps a paid bill visible during a fresh reload, skips cash-shift requests and prints only after refresh succeeds", async () => {
  open();
  await screen.findByText("POS-order");
  expect(salesApi.shift).not.toHaveBeenCalled();
  expect(salesApi.order).toHaveBeenLastCalledWith("order", expect.objectContaining({ includeLedger: false }));
  let finish!: (value: SaleOrder) => void;
  vi.mocked(salesApi.order).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  fireEvent.click(screen.getByRole("button", { name: "Tải lại" }));
  expect(screen.getByText("POS-order")).toBeInTheDocument();
  expect(screen.queryByText("Đang tải đơn bán…")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Đang cập nhật/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: /In hóa đơn \/ In lại/ })).toBeDisabled();
  const updated = order();
  updated.orderPayments[0].cashReceived = "300000.00";
  updated.orderPayments[0].changeAmount = "150000.00";
  await act(async () => finish(updated));
  expect(screen.getByText("Tiền khách đưa").nextElementSibling).toHaveTextContent("300.000");
  expect(screen.getByRole("button", { name: /In hóa đơn \/ In lại/ })).toBeEnabled();
  expect(salesApi.shift).not.toHaveBeenCalled();
});

it("loads stock reconciliation only when expanded and does not refetch it just from collapsing it", async () => {
  const view = open();
  await screen.findByText("POS-order");
  expect(salesApi.order).toHaveBeenCalledTimes(1);
  const details = view.container.querySelector<HTMLDetailsElement>("details.sales-ledger")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  await waitFor(() => expect(salesApi.order).toHaveBeenCalledTimes(2));
  expect(salesApi.order).toHaveBeenLastCalledWith("order", expect.objectContaining({ includeLedger: true }));
  await screen.findByText("Chưa có bút toán xuất kho.");
  details.open = false;
  fireEvent(details, new Event("toggle"));
  expect(salesApi.order).toHaveBeenCalledTimes(2);
});

it("exposes refresh failure and prevents printing stale payment data until a successful retry", async () => {
  open();
  await screen.findByText("POS-order");
  vi.mocked(salesApi.order).mockRejectedValueOnce(new Error("Không tải được hóa đơn mới"));
  fireEvent.click(screen.getByRole("button", { name: "Tải lại" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được hóa đơn mới");
  expect(screen.getByText("POS-order")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /In hóa đơn \/ In lại/ })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Tải lại" }));
  await waitFor(() => expect(screen.getByRole("button", { name: /In hóa đơn \/ In lại/ })).toBeEnabled());
});

it("aborts old order requests and never reuses another order's paid receipt", async () => {
  let finish!: (value: SaleOrder) => void;
  vi.mocked(salesApi.order).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const { result, rerender } = renderHook(({ id }) => useSaleOrder(id, false), { initialProps: { id: "old" } });
  const oldSignal = vi.mocked(salesApi.order).mock.calls[0][1]!.signal!;
  vi.mocked(salesApi.order).mockResolvedValue(order("new"));
  rerender({ id: "new" });
  expect(oldSignal.aborted).toBe(true);
  await waitFor(() => expect(result.current.data?.id).toBe("new"));
  await act(async () => finish(order("old")));
  expect(result.current.data?.id).toBe("new");
});

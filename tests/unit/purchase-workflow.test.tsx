import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { ReactNode } from "react";
import type { Order } from "@/api/purchases";
import { OrderConfirmation } from "@/pages/purchases/order-confirmation";
import { OrderDetail } from "@/pages/purchases/orders";
import { PaymentDialog } from "@/pages/purchases/payment-dialog";
import { ReceiveForm } from "@/pages/purchases/receive-form";

const mocks = vi.hoisted(() => ({ isOwner: true, order: vi.fn(), confirmDraft: vi.fn(), receipt: vi.fn(), pay: vi.fn(), shift: vi.fn() }));
vi.mock("@/api/purchases", () => ({ purchasesApi: mocks }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => true, isOwner: mocks.isOwner }) }));
vi.mock("@/pages/purchases/purchase-dialog", () => ({ PurchaseDialog: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
const order = {
  id: "po", approvalFingerprint: "review-1", poCode: "PO-01", supplierId: "ncc", supplier: { id: "ncc", name: "NCC A" }, status: "DRAFT",
  orderDate: "2026-12-01", expectedDeliveryDate: "2026-12-12", purchaseOrderItems: [], purchaseReceipts: [],
  totals: { orderedQty: 10, receivedQty: 0, orderedAmount: "100", receivedAmount: "0", paidAmount: "0", debtAmount: "0" },
} as Order;

beforeEach(() => {
  vi.resetAllMocks(); mocks.isOwner = true;
  mocks.confirmDraft.mockResolvedValue({}); mocks.pay.mockResolvedValue({});
  mocks.shift.mockResolvedValue({ id: "shift" });
  mocks.receipt.mockResolvedValue({ id: "pr", receiptCode: "PR-01", status: "RECEIVED", supplier: { name: "NCC A" }, totalAmount: "100.00", paidAmount: "10.00", debtAmount: "90.00", payableAmount: "70.00" });
});

it("owner reviews a structured summary and approves without mandatory free text", async () => {
  const saved = vi.fn();
  render(<OrderConfirmation order={order} writable onSaved={saved} />);
  const approve = screen.getByRole("button", { name: "Duyệt đơn mua" });
  expect(approve).toBeDisabled();
  expect(screen.queryByRole("textbox", { name: /Thỏa thuận thanh toán/ })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Quy tắc thanh toán"), { target: { value: "INSTALLMENTS" } });
  fireEvent.change(screen.getByLabelText("Số lần trả tối đa / phiếu nhận"), { target: { value: "3" } });
  fireEvent.click(screen.getByRole("checkbox", { name: /Tôi đã kiểm tra NCC/ }));
  fireEvent.click(approve);
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(mocks.confirmDraft).toHaveBeenCalledWith("po", { expectedOrderFingerprint: "review-1", supplierReference: undefined, paymentPolicy: "INSTALLMENTS", maxPayments: 3, paymentDueDate: null });
});

it("staff see a pending-approval summary and cannot access payment confirmation", async () => {
  mocks.isOwner = false;
  const first = render(<OrderConfirmation order={order} writable onSaved={vi.fn()} />);
  expect(screen.getByRole("heading", { name: "Chờ chủ cửa hàng duyệt" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Duyệt đơn mua" })).not.toBeInTheDocument();
  first.unmount();
  render(<PaymentDialog receiptId="pr" onClose={vi.fn()} onSaved={vi.fn()} />);
  expect(screen.getByText(/Chỉ chủ cửa hàng được đối chiếu/)).toBeInTheDocument();
  expect(mocks.receipt).not.toHaveBeenCalled();
});

it("staff receiving cannot change approved prices or include an immediate supplier payment", async () => {
  mocks.isOwner = false;
  const approved = { ...order, status: "ORDERED", purchaseOrderItems: [{ id: "line", variantId: "sku", orderedQty: 10, receivedQty: 0, remainingQty: 10, unitPrice: "100", subtotal: "1000", variant: { id: "sku", sku: "SKU-A", template: { name: "Hàng A", unitOfMeasure: "Cái", hasLotTracking: false } } }] } as Order;
  render(<ReceiveForm order={approved} onClose={vi.fn()} onSaved={vi.fn()} />);
  expect(screen.getByLabelText("Giá nhận / Cái (đ)")).toHaveAttribute("readonly");
  expect(screen.queryByLabelText("Trả ngay NCC (đ)")).not.toBeInTheDocument();
});

it("copies the supplier policy and requires an agreed limit for installments", async () => {
  render(<OrderConfirmation order={{ ...order, supplier: { ...order.supplier, paymentPolicy: "INSTALLMENTS", maxPayments: 3, paymentDueDays: 7 } }} writable onSaved={vi.fn()} />);
  expect(screen.getByLabelText("Quy tắc thanh toán")).toHaveValue("INSTALLMENTS");
  expect(screen.getByLabelText("Số lần trả tối đa / phiếu nhận")).toHaveValue(3);
  expect(screen.getByLabelText("Hạn thanh toán (nếu đã chốt)")).not.toHaveValue("");
  fireEvent.change(screen.getByLabelText("Số lần trả tối đa / phiếu nhận"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("checkbox", { name: /Tôi đã kiểm tra NCC/ }));
  fireEvent.click(screen.getByRole("button", { name: "Duyệt đơn mua" }));
  expect(mocks.confirmDraft).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Số lần trả tối đa / phiếu nhận"), { target: { value: "4" } });
  fireEvent.click(screen.getByRole("button", { name: "Duyệt đơn mua" }));
  await waitFor(() => expect(mocks.confirmDraft).toHaveBeenCalledOnce());
  expect(mocks.confirmDraft.mock.calls[0][1]).toMatchObject({ paymentPolicy: "INSTALLMENTS", maxPayments: 4 });
});

it("a draft has an edit link and no receiving action; confirmed orders cannot be edited", async () => {
  mocks.order.mockResolvedValue(order);
  const view = render(<MemoryRouter initialEntries={["/purchases/po"]}><Routes><Route path="/purchases/:id" element={<OrderDetail />} /></Routes></MemoryRouter>);
  expect(await screen.findByRole("link", { name: "Sửa đơn" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Nhận hàng" })).not.toBeInTheDocument();
  view.unmount();
  mocks.order.mockResolvedValue({ ...order, status: "ORDERED" });
  render(<MemoryRouter initialEntries={["/purchases/po"]}><Routes><Route path="/purchases/:id" element={<OrderDetail />} /></Routes></MemoryRouter>);
  expect(await screen.findByRole("button", { name: "Nhận hàng" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Sửa đơn" })).not.toBeInTheDocument();
});

it("retains the same payment request on network retry and limits payment after return credits", async () => {
  const saved = vi.fn(); mocks.pay.mockRejectedValueOnce(new Error("Mất kết nối"));
  render(<PaymentDialog receiptId="pr" onClose={vi.fn()} onSaved={saved} />);
  const amount = await screen.findByLabelText("Số tiền trả lần này (đ)");
  fireEvent.change(amount, { target: { value: "71" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục thanh toán" }));
  expect(screen.queryByRole("button", { name: /Xác nhận đã trả/ })).not.toBeInTheDocument();
  fireEvent.change(amount, { target: { value: "0,01" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục thanh toán" }));
  const confirm = await screen.findByRole("button", { name: /Xác nhận đã trả/ });
  fireEvent.click(screen.getByRole("checkbox", { name: /Tôi đã đối chiếu đơn mua/ }));
  fireEvent.click(confirm);
  await screen.findByText("Mất kết nối");
  const first = mocks.pay.mock.calls[0][1];
  expect(first).toMatchObject({ paidAmount: "10.01", expectedPaidAmount: "10.00", paymentMethod: "CASH" });
  expect(first.paymentRequestId).toMatch(/^[a-f\d-]{36}$/);
  fireEvent.click(screen.getByRole("button", { name: /Xác nhận đã trả/ }));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(mocks.pay.mock.calls[1][1]).toEqual(first);
});

it("settled receipts show no installment form, including fully credited receipts", async () => {
  mocks.receipt.mockResolvedValue({ id: "pr", status: "RECEIVED", supplier: { name: "NCC A" }, totalAmount: "100", paidAmount: "100", debtAmount: "0", payableAmount: "0" });
  render(<PaymentDialog receiptId="pr" onClose={vi.fn()} onSaved={vi.fn()} />);
  expect(await screen.findByText("Đã thanh toán đủ")).toBeInTheDocument();
  expect(screen.queryByLabelText("Số tiền trả lần này (đ)")).not.toBeInTheDocument();
});

it("the last permitted installment shows the counter and fixes the amount to net outstanding debt", async () => {
  mocks.receipt.mockResolvedValue({ id: "pr", receiptCode: "PR-LAST", status: "RECEIVED", supplier: { name: "NCC A" }, totalAmount: "100.00", paidAmount: "30.00", payableAmount: "60.00", debtAmount: "70.00", paymentCount: 2, po: { poCode: "PO-01", paymentPolicy: "INSTALLMENTS", maxPayments: 3 } });
  render(<PaymentDialog receiptId="pr" onClose={vi.fn()} onSaved={vi.fn()} />);
  const amount = await screen.findByLabelText("Số tiền trả lần này (đ)");
  expect(amount).toHaveAttribute("readonly"); expect(amount).toHaveValue("60,00");
  expect(screen.getByText(/Đã trả 2 \/ 3 lần/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục thanh toán" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: /Tôi đã đối chiếu đơn mua/ }));
  fireEvent.click(screen.getByRole("button", { name: /Xác nhận đã trả/ }));
  await waitFor(() => expect(mocks.pay).toHaveBeenCalledOnce());
  expect(mocks.pay.mock.calls[0][1]).toMatchObject({ paidAmount: "90.00", expectedPaidAmount: "30.00" });
});

it("exhausted payment slots block entry and do not send a new cash payment", async () => {
  mocks.receipt.mockResolvedValue({ id: "pr", status: "RECEIVED", supplier: { name: "NCC A" }, totalAmount: "100", paidAmount: "20", payableAmount: "80", debtAmount: "80", paymentCount: 3, po: { paymentPolicy: "INSTALLMENTS", maxPayments: 3 } });
  render(<PaymentDialog receiptId="pr" onClose={vi.fn()} onSaved={vi.fn()} />);
  expect(await screen.findByText(/Phiếu đã hết số lần trả/)).toBeInTheDocument();
  expect(screen.queryByLabelText("Số tiền trả lần này (đ)")).not.toBeInTheDocument();
  expect(mocks.pay).not.toHaveBeenCalled();
});

it("staff cannot receive a pay-in-full delivery without the owner's simultaneous payment", async () => {
  mocks.isOwner = false;
  render(<ReceiveForm order={{ ...order, paymentPolicy: "FULL_ON_RECEIPT", maxPayments: null }} onClose={vi.fn()} onSaved={vi.fn()} />);
  expect(screen.getByText(/Nhân viên không thể nhận đợt này/)).toBeInTheDocument();
  expect(screen.queryByLabelText("Trả ngay NCC (đ)")).not.toBeInTheDocument();
});

it("a pending schema update keeps the order visible and disables financial actions", async () => {
  mocks.order.mockResolvedValue({ ...order, paymentPolicyAvailable: false, schemaWarning: "Cửa hàng đang chờ cập nhật dữ liệu thanh toán." });
  render(<MemoryRouter initialEntries={["/purchases/po"]}><Routes><Route path="/purchases/:id" element={<OrderDetail />} /></Routes></MemoryRouter>);
  expect(await screen.findByText("PO-01")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("đang chờ cập nhật");
  expect(screen.queryByRole("button", { name: "Duyệt đơn mua" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Sửa đơn" })).not.toBeInTheDocument();
});

it("payment entry shows the migration notice instead of treating missing policy columns as unlimited", async () => {
  mocks.receipt.mockResolvedValue({ id: "pr", status: "RECEIVED", paymentPolicyAvailable: false, schemaWarning: "Cửa hàng đang chờ cập nhật dữ liệu thanh toán." });
  render(<PaymentDialog receiptId="pr" onClose={vi.fn()} onSaved={vi.fn()} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("đang chờ cập nhật");
  expect(screen.queryByLabelText("Số tiền trả lần này (đ)")).not.toBeInTheDocument();
  expect(mocks.pay).not.toHaveBeenCalled();
});

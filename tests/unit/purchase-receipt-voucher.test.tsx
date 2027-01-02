import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ReceiptDetail } from "@/api/purchases";
import { renderReceiptVoucher } from "@/pages/purchases/receipt-voucher";
import { ReceiptVoucherButton } from "@/pages/purchases/receipt-voucher-dialog";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { OrderDetail } from "@/pages/purchases/orders";

const mocks = vi.hoisted(() => ({ receipt: vi.fn(), order: vi.fn() }));
vi.mock("@/api/purchases", () => ({ purchasesApi: { receipt: mocks.receipt, order: mocks.order } }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => true }) }));
vi.mock("@/pages/purchases/receive-form", () => ({ ReceiveForm: ({ onSaved }: { onSaved: (id: string) => void }) => <button onClick={() => onSaved("receipt-1")}>Lưu phiếu nhận thử</button> }));
vi.mock("@/pages/purchases/purchase-dialog", () => ({ PurchaseDialog: ({ children, footer }: { children: ReactNode; footer: ReactNode }) => <div>{children}{footer}</div> }));

function receipt(): ReceiptDetail {
  return {
    id: "receipt-1", receiptCode: "PR-001", poId: "po-1", status: "RECEIVED", receivedAt: "2026-11-28T02:00:00Z",
    totalAmount: "24691.34", paidAmount: "10000.00", debtAmount: "14691.34", po: { id: "po-1", poCode: "PO-new" },
    supplier: { id: "supplier", name: "NCC mới", supplierCode: null, address: null, phone: null, taxCode: null, contactPerson: null },
    business: { name: "Cửa hàng mới", address: null, phone: null }, createdByUser: { fullName: "Tên người lập mới" },
    documentSnapshot: {
      version: 1, business: { name: "Cửa hàng ban đầu", address: "Địa chỉ ban đầu", phone: "0901234567" },
      supplier: { id: "supplier", name: "NCC ban đầu", supplierCode: "NCC-01", address: "Địa chỉ NCC", phone: null, taxCode: "0123456789", contactPerson: "Người giao" },
      creatorName: "Người nhận ban đầu", poCode: "PO-001",
      items: [{ receiptItemId: "line-1", name: "Sữa <script>alert(1)</script>", sku: "SKU-001", unit: "Hộp", barcode: "8930000000000", lotNumber: "LOT-01", manufacturingDate: "2026-01-01", expirationDate: "2027-01-01" }],
    },
    purchaseReceiptItems: [{ id: "line-1", receivedQty: 2, actualCost: "12345.67", subtotal: "24691.34", lot: null,
      variant: { id: "variant", sku: "SKU-new", template: { name: "Tên hàng mới", unitOfMeasure: "Cái", hasLotTracking: true } } }],
    inventoryLedger: [],
  };
}

beforeEach(() => mocks.receipt.mockReset().mockResolvedValue(receipt()));

it("prints saved identities with current receipt amounts and safely renders user text", () => {
  const doc = document.implementation.createHTMLDocument();
  const data = receipt();
  data.paidAmount = "20000.00"; data.debtAmount = "4691.34";
  renderReceiptVoucher(doc, data);
  expect(doc.title).toContain("PR-001");
  expect(doc.body.textContent).toContain("Cửa hàng ban đầu");
  expect(doc.body.textContent).toContain("NCC ban đầu");
  expect(doc.body.textContent).toContain("SKU-001");
  expect(doc.body.textContent).toContain("LOT-01");
  expect(doc.body.textContent).toContain("01/01/2027");
  expect(doc.body.textContent).toContain("Sữa <script>alert(1)</script>");
  expect(doc.querySelector("script")).toBeNull();
  expect(doc.body.textContent).not.toContain("Tên hàng mới");
  expect(doc.body.textContent).not.toContain("NCC mới");
  expect(doc.querySelector(".summary")?.textContent).toContain("20.000");
  expect(doc.querySelector(".summary")?.textContent).toContain("4.691,34");
  expect(doc.querySelectorAll(".signatures > div")).toHaveLength(3);
});

it("keeps operational receipt values but excludes finance from a staff printout", () => {
  const doc = document.implementation.createHTMLDocument();
  renderReceiptVoucher(doc, receipt(), false);
  expect(doc.querySelector(".summary")?.textContent).toContain("Tổng tiền hàng");
  expect(doc.querySelector(".summary")?.textContent).toContain("24.691,34");
  for (const label of ["Đã thanh toán", "Còn phải trả NCC", "Tín dụng còn bù trừ", "Bù trừ vào"]) {
    expect(doc.body.textContent).not.toContain(label);
  }
  expect(doc.body.textContent).toContain("SKU-001");
  expect(doc.querySelectorAll(".signatures > div")).toHaveLength(3);
});

it("prints an operational response with finance and inventory ledger omitted", () => {
  const doc = document.implementation.createHTMLDocument();
  const data = receipt();
  for (const field of ["paidAmount", "debtAmount", "inventoryLedger"]) Reflect.deleteProperty(data, field);
  renderReceiptVoucher(doc, data);
  expect(doc.body.textContent).toContain("PR-001");
  expect(doc.body.textContent).not.toContain("Đã thanh toán");
  expect(doc.body.textContent).not.toContain("Còn phải trả NCC");
  expect(doc.body.textContent).not.toContain("NaN");
});

it("prints original purchase-unit price and quantity alongside the converted stock quantity", () => {
  const doc = document.implementation.createHTMLDocument();
  const data = receipt();
  Object.assign(data.purchaseReceiptItems[0], { receivedQty: 14, actualCost: "14.29", subtotal: "200.00", purchaseUnit: "Thùng", purchaseQty: 2, unitsPerPurchase: 7, purchasePrice: "100.00", purchaseGroup: "Nhóm A" });
  renderReceiptVoucher(doc, data);
  const row = doc.querySelector("tbody tr")!;
  expect(row.textContent).toContain("2 Thùng × 7 = 14 Hộp");
  expect(row.textContent).toContain("Nhóm kiện: Nhóm A");
  expect(row.children[2].textContent).toBe("Thùng");
  expect(row.children[3].textContent).toBe("2");
  expect(row.children[4].textContent).toContain("100");
  expect(row.children[5].textContent).toContain("200");
});

it("labels cancelled and corrected receipts, and transparently supports legacy standalone receipts", () => {
  const doc = document.implementation.createHTMLDocument();
  const data = receipt();
  data.documentSnapshot = null; data.status = "CANCELLED"; data.po = undefined;
  data.inventoryLedger = [{ id: "ledger", createdAt: "2026-11-28", transactionType: "STOCK_ADJUSTMENT_IN", quantityChanged: 1, balanceAfter: 2, totalCostValue: "10" }];
  renderReceiptVoucher(doc, data);
  expect(doc.body.textContent).toContain("PHIẾU ĐÃ HỦY");
  expect(doc.body.textContent).toContain("Phiếu đã có điều chỉnh");
  expect(doc.body.textContent).toContain("Phiếu cũ chưa lưu bản thông tin");
  expect(doc.body.textContent).toContain("Phiếu nhập trực tiếp");
  expect(doc.body.textContent).toContain("Tên hàng mới");
});

it("reopens the persisted receipt on every preview and prints its isolated frame", async () => {
  render(<ReceiptVoucherButton receiptId="receipt-1" />);
  expect(mocks.receipt).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /Xem \/ In phiếu/ }));
  const frame = await screen.findByTitle("Bản in phiếu PR-001") as HTMLIFrameElement;
  await waitFor(() => expect(screen.getByRole("button", { name: /In A4/ })).toBeEnabled());
  expect(mocks.receipt).toHaveBeenCalledWith("receipt-1");
  const print = vi.spyOn(frame.contentWindow!, "print").mockImplementation(() => {});
  vi.spyOn(frame.contentWindow!, "focus").mockImplementation(() => {});
  fireEvent.click(screen.getByRole("button", { name: /In A4/ }));
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
  fireEvent.click(screen.getByRole("button", { name: /Xem \/ In phiếu/ }));
  await screen.findByTitle("Bản in phiếu PR-001");
  expect(mocks.receipt).toHaveBeenCalledTimes(2);
});

it("keeps printing disabled when loading fails and allows retry", async () => {
  mocks.receipt.mockRejectedValueOnce(new Error("Không tải được phiếu"));
  render(<ReceiptVoucherButton receiptId="receipt-1" />);
  fireEvent.click(screen.getByRole("button", { name: /Xem \/ In phiếu/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được phiếu");
  expect(screen.getByRole("button", { name: /In A4/ })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  await waitFor(() => expect(screen.getByRole("button", { name: /In A4/ })).toBeEnabled());
});

it("opens the saved receipt after receiving and retains it if the order refresh fails", async () => {
  mocks.order.mockResolvedValueOnce({
    id: "po-1", poCode: "PO-001", supplier: { name: "NCC" }, status: "ORDERED", orderDate: "2026-11-28", expectedDeliveryDate: "2026-11-29",
    purchaseOrderItems: [], purchaseReceipts: [], totals: { receivedQty: 0, orderedQty: 2, orderedAmount: "100", receivedAmount: "0", paidAmount: "0", debtAmount: "0" },
  }).mockRejectedValueOnce(new Error("Không tải lại được đơn"));
  render(<MemoryRouter initialEntries={["/purchases/po-1"]}><Routes><Route path="/purchases/:id" element={<OrderDetail />} /></Routes></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Nhận hàng" }));
  fireEvent.click(screen.getByRole("button", { name: "Lưu phiếu nhận thử" }));
  expect(await screen.findByTitle("Bản in phiếu PR-001")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Không tải lại được đơn"));
  await waitFor(() => expect(screen.getByRole("button", { name: /In A4/ })).toBeEnabled());
  expect(mocks.receipt).toHaveBeenCalledTimes(1);
});

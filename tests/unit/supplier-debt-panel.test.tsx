import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { SupplierDebtPanel } from "@/pages/purchases/supplier-debt-panel";
const mocks = vi.hoisted(() => ({ statement: vi.fn(), transferCredit: vi.fn(), linkReturn: vi.fn(), applyReconciliation: vi.fn() }));
vi.mock("@/api/purchases", () => ({ purchasesApi: mocks }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ isOwner: true, can: () => true }) }));
const data = { supplierId: "supplier", supplierName: "NCC A", supplierLedgerAvailable: true, payableAmount: "500", creditAmount: "300", unallocatedCreditAmount: "0", calculatedDebtAmount: "200", storedDebtAmount: "200", difference: "0", unlinkedReturns: [], items: [
  { id: "source", receiptCode: "PR-01", receivedAt: "2026-12-01", totalAmount: "1000", paidAmount: "1000", returnCreditAmount: "300", creditAmount: "300.00", debtAmount: "0", payableAmount: "0", po: { id: "po", poCode: "PO-01" } },
  { id: "target", receiptCode: "PR-02", receivedAt: "2026-12-02", totalAmount: "500", paidAmount: "0", returnCreditAmount: "0", creditAmount: "0", debtAmount: "500", payableAmount: "500.00", po: null },
] };
beforeEach(() => { vi.resetAllMocks(); mocks.statement.mockResolvedValue(data); mocks.transferCredit.mockResolvedValue({}); });
it("drills into PO/receipts and sends explicit credit allocation with expected balances", async () => {
  const changed = vi.fn();
  render(<MemoryRouter><SupplierDebtPanel supplierId="supplier" onClose={vi.fn()} onChanged={changed} /></MemoryRouter>);
  expect(await screen.findByRole("link", { name: "PO-01" })).toHaveAttribute("href", "/purchases/po");
  expect(screen.getByRole("link", { name: /PR-01/ })).toHaveAttribute("href", "/purchases/receipts/source");
  fireEvent.change(screen.getByLabelText("Phiếu có tín dụng"), { target: { value: "source" } });
  fireEvent.change(screen.getByLabelText("Phiếu cần bù trừ"), { target: { value: "target" } });
  fireEvent.change(screen.getByLabelText("Số tiền bù trừ"), { target: { value: "200" } });
  fireEvent.change(screen.getByLabelText("Lý do / căn cứ đối chiếu *"), { target: { value: "Đã đối chiếu với NCC" } });
  fireEvent.click(screen.getByRole("button", { name: "Xác nhận bù trừ, không phát sinh tiền" }));
  await waitFor(() => expect(changed).toHaveBeenCalledOnce());
  expect(mocks.transferCredit.mock.calls[0][1]).toMatchObject({ sourceReceiptId: "source", targetReceiptId: "target", amount: "200", reason: "Đã đối chiếu với NCC", expectedSourceCreditAmount: "300.00", expectedTargetPayableAmount: "500.00" });
});
it("shows unresolved historical returns and requires source review before credit allocation", async () => {
  mocks.statement.mockResolvedValue({ ...data, unlinkedReturns: [{ id: "ret", returnCode: "VRET-OLD", totalReturnValue: "100" }], unallocatedCreditAmount: "100" });
  render(<MemoryRouter><SupplierDebtPanel supplierId="supplier" onClose={vi.fn()} onChanged={vi.fn()} /></MemoryRouter>);
  expect(await screen.findByText(/Thanh toán\/bù trừ đang được khóa/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Xác nhận bù trừ, không phát sinh tiền" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Xác nhận liên kết phiếu trả" })).toBeDisabled();
});

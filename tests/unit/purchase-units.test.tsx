import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import type { Order, Supplier } from "@/api/purchases";
import { Editor } from "@/pages/purchases/orders";
import { ReceiveForm } from "@/pages/purchases/receive-form";
import { minimumPurchaseQty, supplierOrderLine } from "@/pages/purchases/supplier-purchase-defaults";
import type { SupplierProduct } from "@/api/purchases";

const mocks = vi.hoisted(() => ({ suppliers: vi.fn(), supplierProducts: vi.fn(), saveOrder: vi.fn(), preview: vi.fn(), confirm: vi.fn(), shift: vi.fn(), returnPolicies: vi.fn(async () => ({ policies: [] })) }));
vi.mock("@/api/purchases", () => ({ purchasesApi: mocks }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => true, isOwner: true }) }));
vi.mock("@/pages/purchases/purchase-dialog", () => ({ PurchaseDialog: ({ children, footer }: { children: ReactNode; footer?: ReactNode }) => <div>{children}{footer}</div> }));
const supplier = { id: "supplier", name: "NCC", isActive: true } as Supplier;
const order: Order = {
  id: "order", poCode: "PO-PACK", supplierId: supplier.id, supplier, status: "ORDERED", orderDate: "2026-11-30", expectedDeliveryDate: "2099-12-31",
  purchaseOrderItems: [{ id: "line", variantId: "sku", orderedQty: 28, receivedQty: 0, remainingQty: 28, unitPrice: "14.29", subtotal: "400.00", purchaseUnit: "Thùng", purchaseQty: 4, unitsPerPurchase: 7, purchasePrice: "100", variant: { id: "sku", sku: "SHIRT", template: { name: "Áo đen M", unitOfMeasure: "Cái", hasLotTracking: false } } }],
  purchaseReceipts: [], totals: { orderedQty: 28, receivedQty: 0, orderedAmount: "400", receivedAmount: "0", paidAmount: "0", debtAmount: "0" },
};

beforeEach(() => {
  mocks.suppliers.mockResolvedValue({ items: [supplier], pagination: { total: 1 } });
  mocks.supplierProducts.mockResolvedValue({ items: [], pagination: { total: 0 } });
  mocks.saveOrder.mockResolvedValue({ id: "saved" });
  mocks.preview.mockImplementation(async (_id, payload) => ({ receipt: payload, totalAmount: "200", debtAmount: "200", draftToken: "token", expiresAt: "2099-12-31T00:00:00Z" }));
  mocks.confirm.mockResolvedValue({ id: "received" });
  mocks.shift.mockResolvedValue({ id: "shift", status: "OPEN" });
});

it("switches details without losing quantities, loose products or packaging price history, then saves every SKU", async () => {
  render(<MemoryRouter><Editor initial={{ supplier, lines: [
    { variantId: "a", sku: "BOX", name: "Hàng theo thùng", qty: "3", price: "20", baseUnit: "Chai" },
    { variantId: "b", sku: "BOTTLE", name: "Hàng mua lẻ", qty: "2", price: "50", baseUnit: "Chai" },
  ] }} onSaved={vi.fn()} /></MemoryRouter>);
  expect(screen.getByRole("button", { name: "Chỉnh BOX" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByLabelText("Số lượng BOX")).toBeVisible();
  expect(screen.getByLabelText("Số lượng BOTTLE")).not.toBeVisible();
  expect(screen.getByLabelText("Số lượng BOTTLE")).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Cách nhập BOX"), { target: { value: "custom" } });
  fireEvent.change(screen.getByLabelText("Đơn vị mua BOX"), { target: { value: "Thùng" } });
  fireEvent.change(screen.getByLabelText("Quy đổi BOX"), { target: { value: "7" } });
  fireEvent.change(screen.getByLabelText("Số lượng BOX"), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "Thêm hàng lẻ BOX" }));
  fireEvent.change(screen.getByLabelText("Số lượng lẻ BOX"), { target: { value: "1" } });
  fireEvent.click(screen.getByRole("button", { name: "Chỉnh BOTTLE" }));
  expect(screen.getByLabelText("Số lượng BOTTLE")).toBeVisible();
  expect(screen.getByLabelText("Số lượng BOX")).not.toBeVisible();
  fireEvent.change(screen.getByLabelText("Số lượng BOTTLE"), { target: { value: "4" } });
  fireEvent.click(screen.getByRole("button", { name: "Chỉnh BOX" }));
  expect(screen.getByLabelText("Số lượng BOX")).toHaveValue(2);
  expect(screen.getByLabelText("Số lượng lẻ BOX")).toHaveValue(1);
  // The per-SKU packaging component must stay mounted so its loose-price history survives a switch.
  fireEvent.change(screen.getByLabelText("Cách nhập BOX"), { target: { value: "loose" } });
  expect(screen.getByLabelText("Số lượng BOX")).toHaveValue(3);
  expect(screen.getByLabelText("Đơn giá BOX")).toHaveValue("20");
  fireEvent.change(screen.getByLabelText(/Ngày giao dự kiến/), { target: { value: "2099-12-31" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu đơn nháp" }));
  await waitFor(() => expect(mocks.saveOrder).toHaveBeenCalledTimes(1));
  expect(mocks.saveOrder.mock.calls[0][0].items).toEqual([
    expect.objectContaining({ variantId: "a", orderedQty: 3, unitPrice: "20" }),
    expect.objectContaining({ variantId: "b", orderedQty: 4, unitPrice: "50" }),
  ]);
});

it("selects and deselects products before continuing, then selects a neighbor on removal", async () => {
  const product = (id: string) => ({ id, sku: id, productName: `Hàng ${id}`, isActive: true, unitOfMeasure: "Chai", onHand: 0, supplyPrice: "100", catalog: { isActive: true, minOrderQty: 1, orderMultiple: 1 } });
  mocks.supplierProducts.mockResolvedValue({ items: [product("A"), product("B")], pagination: { total: 2 } });
  render(<MemoryRouter><Editor initial={{ supplier, lines: [] }} /></MemoryRouter>);
  expect(screen.getByRole("button", { name: "Tiếp theo: Nhập chi tiết" })).toBeDisabled();
  fireEvent.click(await screen.findByRole("button", { name: /^A:.*Thêm$/ }));
  expect(screen.getByLabelText("Số lượng A")).not.toBeVisible();
  expect(screen.getByLabelText("Số lượng A")).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /^B:.*Thêm$/ }));
  fireEvent.click(screen.getByRole("button", { name: /^A:.*Bỏ chọn$/ }));
  expect(screen.queryByRole("button", { name: "Bỏ chọn A" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /^A:.*Thêm$/ }));
  fireEvent.click(screen.getByRole("button", { name: "Tiếp theo: Nhập chi tiết" }));
  expect(mocks.saveOrder).not.toHaveBeenCalled();
  expect(screen.getAllByRole("button", { name: /^Chỉnh [AB]$/ })).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Xóa A" }));
  expect(screen.getByLabelText("Số lượng B")).toBeVisible();
  expect(screen.queryByLabelText("Số lượng A")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Xóa B" }));
  expect(screen.getByRole("heading", { name: "Chọn sản phẩm đặt mua" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Tiếp theo: Nhập chi tiết" })).toBeDisabled();
});

it("opens an invalid inactive SKU and prevents saving until it is corrected", async () => {
  render(<MemoryRouter><Editor initial={{ supplier, lines: [
    { variantId: "a", sku: "GOOD", name: "Hàng đủ thông tin", qty: "1", price: "20" },
    { variantId: "b", sku: "MISSING", name: "Hàng thiếu số lượng", qty: "", price: "50" },
  ] }} onSaved={vi.fn()} /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText(/Ngày giao dự kiến/), { target: { value: "2099-12-31" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu đơn nháp" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("MISSING:");
  expect(screen.getByLabelText("Số lượng MISSING")).toBeVisible();
  expect(mocks.saveOrder).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Số lượng MISSING"), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu đơn nháp" }));
  await waitFor(() => expect(mocks.saveOrder).toHaveBeenCalledTimes(1));
});

it("clears the previous supplier's selection and product details when the supplier changes", async () => {
  mocks.suppliers.mockResolvedValue({ items: [supplier, { ...supplier, id: "other", name: "NCC khác" }], pagination: { total: 2 } });
  render(<MemoryRouter><Editor initial={{ supplier, lines: [{ variantId: "a", sku: "OLD", name: "Hàng cũ", qty: "1", price: "20" }] }} /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Quay lại chọn sản phẩm" }));
  await screen.findByRole("option", { name: "NCC khác" });
  fireEvent.change(screen.getByLabelText("Nhà cung cấp *"), { target: { value: "other" } });
  expect(screen.queryByRole("button", { name: "Chỉnh OLD" })).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Số lượng OLD")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Tiếp theo: Nhập chi tiết" })).toBeDisabled();
});

it("starts a new order with product selection and only validates delivery and quantities in the details step", async () => {
  const product = { id: "sku", sku: "ITEM", productName: "Hàng chọn", isActive: true, unitOfMeasure: "Chai", supplyPrice: "100", onHand: 5, catalog: { isActive: true, minOrderQty: 1, orderMultiple: 1 } };
  mocks.supplierProducts.mockResolvedValue({ items: [product], pagination: { total: 1 } });
  render(<MemoryRouter><Editor onSaved={vi.fn()} /></MemoryRouter>);
  expect(screen.getByRole("heading", { name: "Chọn sản phẩm đặt mua" })).toBeVisible();
  expect(screen.getByLabelText(/Ngày giao dự kiến/)).not.toBeVisible();
  expect(screen.getByLabelText(/Ngày giao dự kiến/)).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Lưu đơn nháp" })).not.toBeInTheDocument();
  await screen.findByRole("option", { name: "NCC" });
  fireEvent.change(screen.getByLabelText("Nhà cung cấp *"), { target: { value: supplier.id } });
  fireEvent.click(await screen.findByRole("button", { name: /ITEM.*Thêm/ }));
  fireEvent.click(screen.getByRole("button", { name: "Tiếp theo: Nhập chi tiết" }));
  expect(screen.getByLabelText(/Ngày giao dự kiến/)).toBeVisible();
  expect(screen.getByLabelText("Số lượng ITEM")).toBeVisible();
  expect(screen.queryByRole("button", { name: /ITEM.*Bỏ chọn/ })).not.toBeInTheDocument();
  expect(mocks.saveOrder).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Lưu đơn nháp" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Ngày giao dự kiến");
  expect(mocks.saveOrder).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/Ngày giao dự kiến/), { target: { value: "2099-12-31" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu đơn nháp" }));
  await waitFor(() => expect(mocks.saveOrder).toHaveBeenCalledTimes(1));
});

it("preserves package and loose details while returning to selection and adding another product", async () => {
  const product = { id: "b", sku: "NEW", productName: "Hàng thêm", isActive: true, unitOfMeasure: "Chai", supplyPrice: "50", onHand: 5, catalog: { isActive: true, minOrderQty: 1, orderMultiple: 1 } };
  mocks.supplierProducts.mockResolvedValue({ items: [product], pagination: { total: 1 } });
  render(<MemoryRouter><Editor initial={{ supplier, lines: [{ variantId: "a", sku: "BOX", name: "Hàng đã chọn", qty: "1", price: "200", baseUnit: "Chai", purchaseUnit: "Thùng", unitsPerPurchase: "10" }] }} onSaved={vi.fn()} /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Số lượng BOX"), { target: { value: "3" } });
  fireEvent.click(screen.getByRole("button", { name: "Thêm hàng lẻ BOX" }));
  fireEvent.change(screen.getByLabelText("Số lượng lẻ BOX"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText(/Ngày giao dự kiến/), { target: { value: "2099-12-31" } });
  fireEvent.click(screen.getByRole("button", { name: "Quay lại chọn sản phẩm" }));
  expect(screen.getByLabelText("Số lượng BOX")).not.toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: /NEW.*Thêm/ }));
  fireEvent.click(screen.getByRole("button", { name: "Tiếp theo: Nhập chi tiết" }));
  fireEvent.click(screen.getByRole("button", { name: "Chỉnh BOX" }));
  expect(screen.getByLabelText("Số lượng BOX")).toHaveValue(3);
  expect(screen.getByLabelText("Số lượng lẻ BOX")).toHaveValue(2);
  expect(screen.getByLabelText("Đơn giá lẻ BOX")).toHaveValue("20,00");
  expect(screen.getByLabelText(/Ngày giao dự kiến/)).toHaveValue("2099-12-31");
  fireEvent.click(screen.getByRole("button", { name: "Lưu đơn nháp" }));
  await waitFor(() => expect(mocks.saveOrder).toHaveBeenCalledTimes(1));
  expect(mocks.saveOrder.mock.calls[0][0].items).toEqual([
    expect.objectContaining({ variantId: "a", orderedQty: 32, purchaseQty: 3, extraQty: 2 }),
    expect.objectContaining({ variantId: "b", orderedQty: 1, unitPrice: "50" }),
  ]);
});

it("allows returning to selection and continuing with unfinished details without losing the inputs", () => {
  render(<MemoryRouter><Editor initial={{ supplier, lines: [{ variantId: "a", sku: "BOX", name: "Hàng đã chọn", qty: "1", price: "200" }] }} /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Số lượng BOX"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Quay lại chọn sản phẩm" }));
  fireEvent.click(screen.getByRole("button", { name: "Tiếp theo: Nhập chi tiết" }));
  expect(screen.getByLabelText("Số lượng BOX")).toBeVisible();
  expect(screen.getByLabelText("Số lượng BOX")).toHaveValue(null);
  expect(mocks.saveOrder).not.toHaveBeenCalled();
});

it("keeps the price, calculates custom packaging, and accepts a negotiated price", async () => {
  const onSaved = vi.fn();
  render(<MemoryRouter><Editor initial={{ supplier, lines: [{ variantId: "sku", sku: "SHIRT", name: "Áo đen M", qty: "1", price: "10", baseUnit: "Cái", minOrderQty: 14, orderMultiple: 7 }] }} onSaved={onSaved} /></MemoryRouter>);
  expect(screen.getByRole("combobox", { name: "Cách nhập SHIRT" })).toBeVisible();
  expect(screen.getByRole("combobox", { name: "Cách nhập SHIRT" }).closest("details")).toBeNull();
  fireEvent.change(screen.getByLabelText(/Ngày giao dự kiến/), { target: { value: "2099-12-31" } });
  fireEvent.change(screen.getByLabelText("Cách nhập SHIRT"), { target: { value: "custom" } });
  expect(screen.getByLabelText("Đơn vị mua SHIRT")).toBeVisible();
  expect(screen.getByLabelText("Quy đổi SHIRT")).toBeVisible();
  expect(screen.getByLabelText("Số lượng SHIRT")).toHaveValue(14);
  expect(screen.getByLabelText("Đơn giá SHIRT")).toHaveValue("10");
  expect(screen.getByLabelText("Quy đổi SHIRT")).toHaveValue(1);
  fireEvent.change(screen.getByLabelText("Đơn vị mua SHIRT"), { target: { value: "Kiện" } });
  fireEvent.change(screen.getByLabelText("Quy đổi SHIRT"), { target: { value: "7" } });
  expect(screen.getByLabelText("Đơn giá SHIRT")).toHaveValue("70,00");
  fireEvent.change(screen.getByLabelText("Số lượng SHIRT"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Đơn giá SHIRT"), { target: { value: "100" } });
  fireEvent.change(screen.getByLabelText("Nhóm kiện SHIRT"), { target: { value: "Áo đen" } });
  expect(screen.getByText("2 Kiện → 14 Cái")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Lưu đơn nháp" }));
  await waitFor(() => expect(mocks.saveOrder).toHaveBeenCalled());
  expect(mocks.saveOrder.mock.calls[0][0].items[0]).toMatchObject({ orderedQty: 14, unitPrice: "14.29", purchaseQty: 2, unitsPerPurchase: 7, purchasePrice: "100", purchaseGroup: "Áo đen" });
  expect(onSaved).toHaveBeenCalledWith("saved");
});

it.each(["1", "6"])("restores loose quantity %s and its price after turning packaging off", async (qty) => {
  render(<MemoryRouter><Editor initial={{ supplier, lines: [{ variantId: "sku", sku: "SHIRT", name: "Áo đen M", qty, price: "75000", baseUnit: "Cái" }] }} onSaved={vi.fn()} /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText(/Ngày giao dự kiến/), { target: { value: "2099-12-31" } });
  const packing = screen.getByLabelText("Cách nhập SHIRT");
  for (let cycle = 0; cycle < 2; cycle++) {
    fireEvent.change(packing, { target: { value: "custom" } });
    fireEvent.change(screen.getByLabelText("Số lượng SHIRT"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Đơn giá SHIRT"), { target: { value: "900000" } });
    fireEvent.change(packing, { target: { value: "loose" } });
    expect(screen.getByLabelText("Số lượng SHIRT")).toHaveValue(Number(qty));
    expect(screen.getByLabelText("Đơn giá SHIRT")).toHaveValue("75.000");
    expect(screen.queryByLabelText("Quy đổi SHIRT")).not.toBeInTheDocument();
  }
  fireEvent.click(screen.getByRole("button", { name: "Lưu đơn nháp" }));
  await waitFor(() => expect(mocks.saveOrder).toHaveBeenCalledTimes(1));
  const item = mocks.saveOrder.mock.calls[0][0].items[0];
  expect(item).toMatchObject({ orderedQty: Number(qty), unitPrice: "75000" });
  expect(item.unitsPerPurchase).toBeUndefined();
});

it("submits the popup form from its separate footer and blocks duplicate submissions", async () => {
  // jsdom does not implement native dialog methods.
  const dialogMethods = Object.getOwnPropertyDescriptors(HTMLDialogElement.prototype);
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  try {
    let finishSave!: (value: { id: string }) => void;
    mocks.saveOrder.mockReturnValue(new Promise(resolve => { finishSave = resolve; }));
    const onSaved = vi.fn();
    render(<MemoryRouter><div className="purchases"><Editor popup initial={{ supplier, lines: [{ variantId: "sku", sku: "SHIRT", name: "Áo đen M", qty: "2", price: "125000", baseUnit: "Cái" }] }} onClose={vi.fn()} onSaved={onSaved} /></div></MemoryRouter>);
    fireEvent.change(screen.getByLabelText(/Ngày giao dự kiến/), { target: { value: "2099-12-31" } });
    const save = screen.getByRole("button", { name: "Lưu đơn nháp" });
    expect(save.closest("form")).toBeNull();
    expect((save as HTMLButtonElement).form).toBe(screen.getByLabelText("Số lượng SHIRT").closest("form"));
    fireEvent.click(save);
    await waitFor(() => expect(mocks.saveOrder).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Đang lưu…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Hủy" })).toBeDisabled();
    expect(mocks.saveOrder.mock.calls[0][0].items[0]).toMatchObject({ orderedQty: 2, unitPrice: "125000" });
    finishSave({ id: "saved-popup" });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("saved-popup"));
  } finally {
    cleanup();
    for (const name of ["showModal", "close"]) {
      if (dialogMethods[name]) Object.defineProperty(HTMLDialogElement.prototype, name, dialogMethods[name]);
      else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
    }
  }
});

it("receiving previews converted counts and confirms the signed draft", async () => {
  const onSaved = vi.fn();
  render(<ReceiveForm order={order} onClose={vi.fn()} onSaved={onSaved} />);
  expect(screen.getByRole("combobox", { name: "Cách nhập SHIRT dòng 1" })).toBeVisible();
  expect(screen.getByRole("combobox", { name: "Cách nhập SHIRT dòng 1" }).closest("details")).toBeNull();
  expect(screen.getByLabelText("Thực nhận SHIRT")).toHaveAttribute("max", "4");
  expect(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Thực nhận SHIRT"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Mã phiếu giao hàng / Người giao"), { target: { value: "PG-NCC-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  await screen.findByText("SHIRT: 2 Thùng × 7 → 14 Cái");
  expect(mocks.preview.mock.calls[0][1].items[0]).toMatchObject({ receivedQty: 14, actualCost: "14.29", purchasePrice: "100", unitsPerPurchase: 7 });
  let finishConfirm!: (value: { id: string }) => void;
  mocks.confirm.mockReturnValue(new Promise(resolve => { finishConfirm = resolve; }));
  const confirm = screen.getByRole("button", { name: "Xác nhận nhập kho & thanh toán" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(mocks.confirm).toHaveBeenCalledTimes(1));
  expect(mocks.confirm).toHaveBeenCalledWith("order", "token");
  expect(screen.getByRole("button", { name: "Đang ghi nhận…" })).toBeDisabled();
  finishConfirm({ id: "received" });
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith("received"));
});

it("permits a loose receipt after turning off the ordered packaging", async () => {
  render(<ReceiveForm order={order} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Cách nhập SHIRT dòng 1"), { target: { value: "loose" } });
  fireEvent.change(screen.getByLabelText("Thực nhận SHIRT"), { target: { value: "3" } });
  fireEvent.change(screen.getByLabelText("Giá nhận / Cái (đ)"), { target: { value: "15" } });
  fireEvent.change(screen.getByLabelText("Mã phiếu giao hàng / Người giao"), { target: { value: "PG-NCC-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  await waitFor(() => expect(mocks.preview).toHaveBeenCalled());
  expect(mocks.preview.mock.calls.at(-1)?.[1].items[0]).toMatchObject({ receivedQty: 3, actualCost: "15" });
  expect(mocks.preview.mock.calls.at(-1)?.[1].items[0].unitsPerPurchase).toBeUndefined();
});

it("uses supplier packaging by default, switches to loose units, and saves converted stock", async () => {
  const product = { id: "sku", sku: "SHIRT", productName: "Áo đen M", unitOfMeasure: "Cái", isActive: true, supplyPrice: "125000", onHand: 0,
    catalog: { isActive: true, minOrderQty: 1, orderMultiple: 1, purchaseUnit: "Thùng", unitsPerPurchase: 12, purchasePrice: "1500000" } } as SupplierProduct;
  mocks.supplierProducts.mockResolvedValue({ items: [product], pagination: { total: 1 } });
  render(<MemoryRouter><Editor initial={{ supplier, lines: [] }} onSaved={vi.fn()} /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: /SHIRT.*Thêm/ }));
  fireEvent.click(screen.getByRole("button", { name: "Tiếp theo: Nhập chi tiết" }));
  expect(screen.getByLabelText("Cách nhập SHIRT")).toHaveValue("default");
  expect(screen.getByRole("combobox", { name: "Cách nhập SHIRT" })).toBeVisible();
  expect(screen.getByRole("option", { name: "Thùng (12 Cái)" })).toBeInTheDocument();
  expect(screen.getByLabelText("Số lượng SHIRT")).toHaveValue(1);
  expect(screen.getByLabelText("Đơn giá SHIRT")).toHaveValue("1.500.000");
  fireEvent.change(screen.getByLabelText("Số lượng SHIRT"), { target: { value: "2" } });
  expect(screen.getByText("2 Thùng → 24 Cái")).toBeInTheDocument();
  expect(screen.getByText("2 Thùng → 24 Cái")).toBeVisible();
  expect(screen.getByRole("button", { name: "Thêm hàng lẻ SHIRT" })).toBeVisible();
  fireEvent.change(screen.getByLabelText("Cách nhập SHIRT"), { target: { value: "loose" } });
  expect(screen.getByLabelText("Số lượng SHIRT")).toHaveValue(1);
  expect(screen.getByLabelText("Đơn giá SHIRT")).toHaveValue("125.000");
  fireEvent.change(screen.getByLabelText("Cách nhập SHIRT"), { target: { value: "default" } });
  expect(screen.getByLabelText("Số lượng SHIRT")).toHaveValue(2);
  fireEvent.change(screen.getByLabelText(/Ngày giao dự kiến/), { target: { value: "2099-12-31" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu đơn nháp" }));
  await waitFor(() => expect(mocks.saveOrder).toHaveBeenCalledTimes(1));
  expect(mocks.saveOrder.mock.calls[0][0].items[0]).toMatchObject({ orderedQty: 24, unitPrice: "125000.00", purchaseQty: 2, unitsPerPurchase: 12, purchasePrice: "1500000" });
  expect(supplierOrderLine(product).baseUnit).toBe("Cái");
});

it("chooses whole packages satisfying supplier minimums and base-unit multiples", () => {
  expect(minimumPurchaseQty(25, 6, 12)).toBe("3");
  expect(minimumPurchaseQty(1, 5, 12)).toBe("5");
  expect(minimumPurchaseQty(14, 7)).toBe("14");
});

it("calculates the price for 20 bottles without losing it when opening advanced options", async () => {
  render(<MemoryRouter><Editor initial={{ supplier, lines: [{ variantId: "sku", sku: "SHIRT", name: "Dầu tẩy trang", qty: "1", price: "135000", baseUnit: "Chai" }] }} onSaved={vi.fn()} /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Cách nhập SHIRT"), { target: { value: "custom" } });
  expect(screen.getByLabelText("Đơn giá SHIRT")).toHaveValue("135.000");
  fireEvent.change(screen.getByLabelText("Đơn vị mua SHIRT"), { target: { value: "Thùng" } });
  fireEvent.change(screen.getByLabelText("Quy đổi SHIRT"), { target: { value: "20" } });
  expect(screen.getByLabelText("Đơn giá SHIRT")).toHaveValue("2.700.000,00");
  fireEvent.click(screen.getByText("Nâng cao: kiện trộn nhiều SKU"));
  fireEvent.change(screen.getByLabelText("Nhóm kiện SHIRT"), { target: { value: "Kiện A" } });
  expect(screen.getByLabelText("Đơn giá SHIRT")).toHaveValue("2.700.000,00");
  fireEvent.change(screen.getByLabelText(/Ngày giao dự kiến/), { target: { value: "2099-12-31" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu đơn nháp" }));
  await waitFor(() => expect(mocks.saveOrder).toHaveBeenCalledTimes(1));
  expect(mocks.saveOrder.mock.calls[0][0].items[0]).toMatchObject({ orderedQty: 20, unitPrice: "135000.00", purchaseQty: 1, unitsPerPurchase: 20, purchasePrice: "2700000.00" });
});

it("preserves a manually negotiated price when the custom factor changes", () => {
  render(<MemoryRouter><Editor initial={{ supplier, lines: [{ variantId: "sku", sku: "SHIRT", name: "Dầu tẩy trang", qty: "1", price: "135000", baseUnit: "Chai" }] }} onSaved={vi.fn()} /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Cách nhập SHIRT"), { target: { value: "custom" } });
  fireEvent.change(screen.getByLabelText("Quy đổi SHIRT"), { target: { value: "20" } });
  fireEvent.change(screen.getByLabelText("Đơn giá SHIRT"), { target: { value: "2600000" } });
  fireEvent.change(screen.getByLabelText("Quy đổi SHIRT"), { target: { value: "24" } });
  expect(screen.getByLabelText("Đơn giá SHIRT")).toHaveValue("2.600.000");
  expect(screen.getByText("Đang dùng đơn giá bạn nhập; đổi quy cách sẽ giữ giá này.")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Cách nhập SHIRT"), { target: { value: "loose" } });
  expect(screen.getByLabelText("Đơn giá SHIRT")).toHaveValue("135.000");
  expect(screen.getByLabelText("Số lượng SHIRT")).toHaveValue(1);
});

it("keeps the exact original package price when switching to custom packaging", () => {
  render(<ReceiveForm order={order} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Cách nhập SHIRT dòng 1"), { target: { value: "custom" } });
  expect(screen.getByLabelText("Giá nhận / Thùng (đ)")).toHaveValue("100");
  expect(screen.getByLabelText("Quy đổi SHIRT dòng 1")).toHaveValue(7);
  fireEvent.change(screen.getByLabelText("Quy đổi SHIRT dòng 1"), { target: { value: "14" } });
  expect(screen.getByLabelText("Giá nhận / Thùng (đ)")).toHaveValue("200,00");
});

it("orders packages plus loose products on one SKU and includes both in the total", async () => {
  const line = { variantId: "sku", sku: "SHIRT", name: "Dầu tẩy trang", qty: "2", price: "2700000", baseUnit: "Chai", purchaseUnit: "Thùng", unitsPerPurchase: "20", loosePrice: "135000" };
  render(<MemoryRouter><Editor initial={{ supplier, lines: [line] }} onSaved={vi.fn()} /></MemoryRouter>);
  expect(screen.queryByLabelText("Số lượng lẻ SHIRT")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Thêm hàng lẻ SHIRT" }));
  expect(screen.getByLabelText("Đơn giá lẻ SHIRT")).toHaveValue("135.000");
  fireEvent.change(screen.getByLabelText("Số lượng lẻ SHIRT"), { target: { value: "3" } });
  expect(screen.getByText("2 Thùng + 3 Chai lẻ → 43 Chai")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Ngày giao dự kiến/), { target: { value: "2099-12-31" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu đơn nháp" }));
  await waitFor(() => expect(mocks.saveOrder).toHaveBeenCalledTimes(1));
  expect(mocks.saveOrder.mock.calls[0][0].items).toHaveLength(1);
  expect(mocks.saveOrder.mock.calls[0][0].items[0]).toMatchObject({ orderedQty: 43, purchaseQty: 2, extraQty: 3, extraPrice: "135000", purchasePrice: "2700000" });
});

it("removes only the loose part and permits zero packages with positive loose quantity", async () => {
  render(<MemoryRouter><Editor initial={{ supplier, lines: [{ variantId: "sku", sku: "SHIRT", name: "Áo", qty: "2", price: "100", purchaseUnit: "Thùng", unitsPerPurchase: "7", loosePrice: "14.29" }] }} onSaved={vi.fn()} /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Thêm hàng lẻ SHIRT" }));
  fireEvent.change(screen.getByLabelText("Số lượng lẻ SHIRT"), { target: { value: "3" } });
  fireEvent.click(screen.getByRole("button", { name: "Bỏ hàng lẻ SHIRT" }));
  expect(screen.queryByLabelText("Số lượng lẻ SHIRT")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Số lượng SHIRT")).toHaveValue(2);
  fireEvent.click(screen.getByRole("button", { name: "Thêm hàng lẻ SHIRT" }));
  fireEvent.change(screen.getByLabelText("Số lượng SHIRT"), { target: { value: "0" } });
  fireEvent.change(screen.getByLabelText("Số lượng lẻ SHIRT"), { target: { value: "3" } });
  fireEvent.change(screen.getByLabelText(/Ngày giao dự kiến/), { target: { value: "2099-12-31" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu đơn nháp" }));
  await waitFor(() => expect(mocks.saveOrder).toHaveBeenCalledTimes(1));
  expect(mocks.saveOrder.mock.calls[0][0].items[0]).toMatchObject({ orderedQty: 3, purchaseQty: 0, extraQty: 3 });
});

it("receives packages and loose products together in one signed receipt", async () => {
  render(<ReceiveForm order={order} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Thực nhận SHIRT"), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "Thêm hàng lẻ SHIRT 1" }));
  fireEvent.change(screen.getByLabelText("Số lượng lẻ SHIRT 1"), { target: { value: "3" } });
  fireEvent.change(screen.getByLabelText("Đơn giá lẻ SHIRT 1"), { target: { value: "15" } });
  fireEvent.change(screen.getByLabelText("Mã phiếu giao hàng / Người giao"), { target: { value: "PG-NCC-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  await waitFor(() => expect(mocks.preview).toHaveBeenCalledTimes(1));
  const items = mocks.preview.mock.calls[0][1].items;
  expect(items).toHaveLength(2);
  expect(items[0]).toMatchObject({ poItemId: "line", receivedQty: 14, purchaseQty: 2, purchasePrice: "100" });
  expect(items[1]).toMatchObject({ poItemId: "line", receivedQty: 3, actualCost: "15" });
  expect(items[1].purchaseUnit).toBeUndefined();
});

it("blocks a combined package and loose receipt exceeding the remaining stock", async () => {
  render(<ReceiveForm order={order} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Thực nhận SHIRT"), { target: { value: "4" } });
  fireEvent.click(screen.getByRole("button", { name: "Thêm hàng lẻ SHIRT 1" }));
  fireEvent.change(screen.getByLabelText("Số lượng lẻ SHIRT 1"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText("Mã phiếu giao hàng / Người giao"), { target: { value: "PG-NCC-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/vượt/);
  expect(mocks.preview).not.toHaveBeenCalled();
});

it("receives the remainder of a partial order as one package and loose units", async () => {
  const partial = { ...order, status: "PARTIALLY_RECEIVED", purchaseOrderItems: [{ ...order.purchaseOrderItems[0], receivedQty: 18, remainingQty: 10 }] } as Order;
  render(<ReceiveForm order={partial} onClose={vi.fn()} onSaved={vi.fn()} />);
  expect(screen.getByLabelText("Thực nhận SHIRT")).toHaveAttribute("max", "1");
  fireEvent.change(screen.getByLabelText("Thực nhận SHIRT"), { target: { value: "1" } });
  fireEvent.click(screen.getByRole("button", { name: "Thêm hàng lẻ SHIRT 1" }));
  expect(screen.getByLabelText("Số lượng lẻ SHIRT 1")).toHaveAttribute("max", "3");
  fireEvent.change(screen.getByLabelText("Số lượng lẻ SHIRT 1"), { target: { value: "3" } });
  expect(screen.getByText("1 Thùng + 3 Cái lẻ → 10 Cái")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Mã phiếu giao hàng / Người giao"), { target: { value: "PG-NCC-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  await waitFor(() => expect(mocks.preview).toHaveBeenCalledTimes(1));
  expect(mocks.preview.mock.calls[0][1].items).toEqual([
    expect.objectContaining({ receivedQty: 7, purchaseQty: 1, purchasePrice: "100" }),
    expect.objectContaining({ receivedQty: 3, actualCost: "14.29" }),
  ]);
});

it("shares remaining stock across duplicate receiving rows", async () => {
  render(<ReceiveForm order={order} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Thực nhận SHIRT"), { target: { value: "3" } });
  fireEvent.click(screen.getByRole("button", { name: "+ Dòng SHIRT" }));
  expect(screen.getByLabelText("Thực nhận SHIRT dòng 2")).toHaveAttribute("max", "1");
  fireEvent.change(screen.getByLabelText("Thực nhận SHIRT dòng 2"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Mã phiếu giao hàng / Người giao"), { target: { value: "PG-NCC-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/vượt/);
  expect(mocks.preview).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Thực nhận SHIRT dòng 2"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText("Mã phiếu giao hàng / Người giao"), { target: { value: "PG-NCC-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  await waitFor(() => expect(mocks.preview).toHaveBeenCalledTimes(1));
  expect(mocks.preview.mock.calls[0][1].items.map((item: { receivedQty: number }) => item.receivedQty)).toEqual([21, 7]);
});

it("ignores unfinished prices, packaging and lots on products not delivered in this receipt", async () => {
  const untouched = { ...order.purchaseOrderItems[0], id: "unused", variantId: "unused", variant: { ...order.purchaseOrderItems[0].variant, sku: "UNUSED", template: { ...order.purchaseOrderItems[0].variant.template, hasLotTracking: true } } };
  render(<ReceiveForm order={{ ...order, purchaseOrderItems: [order.purchaseOrderItems[0], untouched] }} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Cách nhập UNUSED dòng 2"), { target: { value: "custom" } });
  fireEvent.change(screen.getByLabelText("Đơn vị mua UNUSED dòng 2"), { target: { value: "" } });
  fireEvent.change(screen.getAllByLabelText(/Giá nhận \/.*\(đ\)/)[1], { target: { value: "" } });
  fireEvent.change(screen.getByLabelText("Thực nhận SHIRT"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText("Mã phiếu giao hàng / Người giao"), { target: { value: "PG-NCC-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  await waitFor(() => expect(mocks.preview).toHaveBeenCalledTimes(1));
  expect(mocks.preview.mock.calls[0][1].items).toHaveLength(1);
  expect(mocks.preview.mock.calls[0][1].items[0].poItemId).toBe("line");
});

it("requires lot data for delivered products and applies the same lot to package and loose parts", async () => {
  const tracked = { ...order.purchaseOrderItems[0], variant: { ...order.purchaseOrderItems[0].variant, template: { ...order.purchaseOrderItems[0].variant.template, hasLotTracking: true } } };
  render(<ReceiveForm order={{ ...order, purchaseOrderItems: [tracked] }} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Thực nhận SHIRT"), { target: { value: "1" } });
  fireEvent.click(screen.getByRole("button", { name: "Thêm hàng lẻ SHIRT 1" }));
  fireEvent.change(screen.getByLabelText("Số lượng lẻ SHIRT 1"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Mã phiếu giao hàng / Người giao"), { target: { value: "PG-NCC-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Mã lô sản xuất");
  expect(mocks.preview).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Mã lô sản xuất"), { target: { value: "LOT-RECEIVE" } });
  fireEvent.change(screen.getByLabelText("Hạn sử dụng"), { target: { value: "2099-12-31" } });
  fireEvent.change(screen.getByLabelText("Mã phiếu giao hàng / Người giao"), { target: { value: "PG-NCC-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  await waitFor(() => expect(mocks.preview).toHaveBeenCalledTimes(1));
  const items = mocks.preview.mock.calls[0][1].items;
  expect(items).toHaveLength(2);
  for (const item of items) expect(item).toMatchObject({ lotNumber: "LOT-RECEIVE", expirationDate: "2099-12-31" });
});

it("blocks an expired preview and preserves the count when returning to the receiving form", async () => {
  mocks.preview.mockImplementation(async (_id, payload) => ({ receipt: payload, totalAmount: "100", debtAmount: "100", draftToken: "expired", expiresAt: new Date(Date.now() - 1000).toISOString() }));
  render(<ReceiveForm order={order} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Thực nhận SHIRT"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText("Mã phiếu giao hàng / Người giao"), { target: { value: "PG-NCC-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  expect(await screen.findByRole("button", { name: "Xác nhận nhập kho & thanh toán" })).toBeDisabled();
  expect(screen.getByLabelText("Thực nhận SHIRT")).not.toBeVisible();
  expect(mocks.confirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Quay lại kiểm đếm" }));
  expect(screen.getByLabelText("Thực nhận SHIRT")).toBeVisible();
  expect(screen.getByLabelText("Thực nhận SHIRT")).toHaveValue(1);
});

it("prevents overpayment and previews only the entered payment", async () => {
  render(<ReceiveForm order={order} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Thực nhận SHIRT"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText("Trả ngay NCC (đ)"), { target: { value: "101" } });
  fireEvent.change(screen.getByLabelText("Mã phiếu giao hàng / Người giao"), { target: { value: "PG-NCC-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/vượt/);
  expect(mocks.preview).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Trả ngay NCC (đ)"), { target: { value: "50" } });
  expect(screen.getByText(/^Còn nợ: 50/)).toBeVisible();
  fireEvent.change(screen.getByLabelText("Mã phiếu giao hàng / Người giao"), { target: { value: "PG-NCC-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  await waitFor(() => expect(mocks.preview).toHaveBeenCalledTimes(1));
  expect(mocks.preview.mock.calls[0][1].paidAmount).toBe("50");
});

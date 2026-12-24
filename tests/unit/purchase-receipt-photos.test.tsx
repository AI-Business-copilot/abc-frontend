import { webcrypto } from "node:crypto";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useState, type ReactNode } from "react";
import type { Order } from "@/api/purchases";
import { ReceiveForm } from "@/pages/purchases/receive-form";
import { ReceiptPhotoGallery, ReceiptPhotoPicker, receiptPhotoManifest } from "@/pages/purchases/receipt-photos";

const mocks = vi.hoisted(() => ({ preview: vi.fn(), confirm: vi.fn(), shift: vi.fn(), receiptPhotos: vi.fn() }));
vi.mock("@/api/purchases", () => ({ purchasesApi: mocks }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ isOwner: true, can: () => true }) }));
vi.mock("@/pages/purchases/purchase-dialog", () => ({ PurchaseDialog: ({ children, footer }: { children: ReactNode; footer?: ReactNode }) => <div>{children}{footer}</div> }));
const order: Order = {
  id: "po", poCode: "PO-01", supplierId: "ncc", supplier: { id: "ncc", name: "NCC" }, status: "ORDERED", paymentPolicy: "FULL_ON_RECEIPT",
  orderDate: "2026-12-01", expectedDeliveryDate: "2026-12-16",
  purchaseReceipts: [],
  purchaseOrderItems: [{ id: "line", variantId: "sku", orderedQty: 10, remainingQty: 10, receivedQty: 0, unitPrice: "100", subtotal: "1000", variant: { id: "sku", sku: "SKU-A", template: { name: "Hàng A", unitOfMeasure: "Cái", hasLotTracking: false } } }],
  totals: { orderedQty: 10, receivedQty: 0, orderedAmount: "1000", receivedAmount: "0", paidAmount: "0", debtAmount: "0" },
};
const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
function photo(name = "phieu-giao.png") {
  const file = new File([bytes], name, { type: "image/png" });
  Object.defineProperty(file, "arrayBuffer", { value: async () => bytes.buffer });
  return file;
}
beforeEach(() => {
  vi.resetAllMocks();
  const NativeURL = globalThis.URL;
  vi.stubGlobal("URL", class extends NativeURL { static createObjectURL = vi.fn(() => "blob:photo-preview"); static revokeObjectURL = vi.fn(); });
  vi.stubGlobal("crypto", webcrypto);
  mocks.shift.mockResolvedValue({ id: "shift" });
  mocks.preview.mockImplementation(async (_id, payload) => ({ receipt: payload, totalAmount: String(payload.items.reduce((sum: number, line: { receivedQty: number; actualCost: string }) => sum + line.receivedQty * Number(line.actualCost), 0)), debtAmount: String(payload.items.reduce((sum: number, line: { receivedQty: number; actualCost: string }) => sum + line.receivedQty * Number(line.actualCost), 0) - Number(payload.paidAmount)), draftToken: "photo-token", expiresAt: "2099-12-31T00:00:00Z" }));
  mocks.confirm.mockResolvedValue({ id: "received" });
  mocks.receiptPhotos.mockResolvedValue({ items: [] });
});
afterEach(() => vi.unstubAllGlobals());

it("offers rear-camera capture separately from selecting several existing images", () => {
  render(<ReceiptPhotoPicker files={[]} onChange={vi.fn()} />);
  expect(screen.getByLabelText("Chụp ảnh giao nhận")).toHaveAttribute("capture", "environment");
  expect(screen.getByLabelText("Chọn ảnh giao nhận")).toHaveAttribute("multiple");
  expect(screen.getByLabelText("Chọn ảnh giao nhận")).not.toHaveAttribute("capture");
});

it("rejects unsupported, oversized and excessive photos before changing the selection", async () => {
  const change = vi.fn();
  const view = render(<ReceiptPhotoPicker files={[]} onChange={change} />);
  fireEvent.change(screen.getByLabelText("Chọn ảnh giao nhận"), { target: { files: [new File(["text"], "fake.svg", { type: "image/svg+xml" })] } });
  expect(screen.getByRole("alert")).toHaveTextContent("JPG, PNG hoặc WebP");
  fireEvent.change(screen.getByLabelText("Chọn ảnh giao nhận"), { target: { files: [new File([new Uint8Array(5242881)], "large.png", { type: "image/png" })] } });
  expect(change).not.toHaveBeenCalled();
  await expect(receiptPhotoManifest(Array.from({ length: 11 }, () => photo()))).rejects.toThrow(/tối đa 10 ảnh/);
  view.rerender(<ReceiptPhotoPicker files={Array.from({ length: 10 }, () => photo())} onChange={change} />);
  expect(screen.getByRole("button", { name: "Chụp ảnh" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Chọn ảnh" })).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent(/Xóa ít nhất 1 ảnh cũ/);
  fireEvent.change(screen.getByLabelText("Chọn ảnh giao nhận"), { target: { files: [photo()] } });
  expect(screen.getByRole("alert")).toHaveTextContent("tối đa 10 ảnh");
  expect(change).not.toHaveBeenCalled();
});

it("limits the cumulative selection to ten without replacing old photos, then allows deleting and adding a replacement", () => {
  const change = vi.fn();
  function Picker() {
    const [files, setFiles] = useState<File[]>([]);
    return <ReceiptPhotoPicker files={files} onChange={next => { change(next); setFiles(next); }} />;
  }
  render(<Picker />);
  const input = screen.getByLabelText("Chọn ảnh giao nhận");
  const existing = Array.from({ length: 9 }, (_, index) => photo(`old-${index}.png`));
  fireEvent.change(input, { target: { files: existing } });
  fireEvent.change(input, { target: { files: [photo("extra-1.png"), photo("extra-2.png")] } });
  expect(screen.getByRole("alert")).toHaveTextContent(/Đã chọn 9 ảnh, chỉ còn 1 chỗ/);
  expect(screen.getAllByRole("img")).toHaveLength(9);
  expect(change).toHaveBeenCalledTimes(1);
  expect(change).toHaveBeenLastCalledWith(existing);
  const tenth = photo("tenth.png");
  fireEvent.change(input, { target: { files: [tenth] } });
  expect(screen.getAllByRole("img")).toHaveLength(10);
  expect(change).toHaveBeenLastCalledWith([...existing, tenth]);
  expect(screen.getByRole("button", { name: "Chụp ảnh" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Bỏ ảnh 1" }));
  expect(change).toHaveBeenLastCalledWith([...existing.slice(1), tenth]);
  expect(screen.getByRole("button", { name: "Chọn ảnh" })).toBeEnabled();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  const replacement = photo("replacement.png");
  fireEvent.change(input, { target: { files: [replacement] } });
  expect(screen.getAllByRole("img")).toHaveLength(10);
  expect(change).toHaveBeenLastCalledWith([...existing.slice(1), tenth, replacement]);
  expect(screen.getByRole("img", { name: "Ảnh giao nhận 1" })).toBeVisible();
  expect(screen.getByRole("img", { name: "Ảnh giao nhận 10" })).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent(/Đã đủ 10 ảnh/);
});

it("accepts five million against 5.6 million received in cartons and blocks small payments before preview", async () => {
  const saved = vi.fn();
  const packaged: Order = {
    ...order,
    purchaseOrderItems: [{ ...order.purchaseOrderItems[0], orderedQty: 200, remainingQty: 200, unitPrice: "140000", subtotal: "28000000", purchaseUnit: "Thùng", purchaseQty: 10, unitsPerPurchase: 20, purchasePrice: "2800000" }],
    totals: { ...order.totals, orderedQty: 200, orderedAmount: "28000000" },
  };
  const { container } = render(<ReceiveForm order={packaged} onClose={vi.fn()} onSaved={saved} />);
  fireEvent.change(screen.getByLabelText("Phương thức trả ngay"), { target: { value: "CASH_EXTERNAL" } });
  expect(container.querySelectorAll('input[type="datetime-local"]')).toHaveLength(1);
  expect(screen.queryByLabelText("Biên nhận / Căn cứ khoản trả *")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Mã phiếu giao hàng / Người giao")).not.toBeInTheDocument();
  const paid = screen.getByLabelText("Trả ngay NCC (đ)");
  expect(paid).not.toHaveAttribute("readonly");
  fireEvent.change(screen.getByLabelText("Thực nhận SKU-A"), { target: { value: "2" } });
  const file = photo();
  fireEvent.change(screen.getByLabelText("Chụp ảnh giao nhận"), { target: { files: [file] } });
  for (const amount of ["1000", "10000", "20000", "499999"]) {
    fireEvent.change(paid, { target: { value: amount } });
    fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/500.000/);
    expect(mocks.preview).not.toHaveBeenCalled();
  }
  fireEvent.change(paid, { target: { value: "5000000" } });
  fireEvent.change(screen.getByLabelText("Ngày giờ nhận hàng / trả ngay (giờ Việt Nam) *"), { target: { value: "2026-12-16T20:00" } });
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/Chọn ít nhất 1 ảnh làm minh chứng khoản trả/);
  fireEvent.click(screen.getByRole("checkbox", { name: "Ảnh 1 · Minh chứng trả tiền" }));
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  const confirm = await screen.findByRole("button", { name: "Xác nhận nhập kho & thanh toán" });
  const payload = mocks.preview.mock.calls[0][1];
  expect(payload.paidAmount).toBe("5000000");
  expect(payload.initialPayment).toMatchObject({ paymentMethod: "CASH", cashSource: "OUTSIDE_SHIFT" });
  expect(mocks.shift).not.toHaveBeenCalled();
  expect(payload.items[0]).toMatchObject({ receivedQty: 40, purchaseQty: 2, purchasePrice: "2800000" });
  expect(payload.initialPayment).not.toHaveProperty("recipient");
  expect(payload.initialPayment).not.toHaveProperty("paymentReference");
  expect(payload.initialPayment.paidAt).toBe("2026-12-16T13:00:00.000Z");
  expect(payload.receivedAt).toBe(payload.initialPayment.paidAt);
  expect(payload.initialPayment.evidencePhotoHashes).toEqual([payload.photoManifest[0].sha256]);
  expect(screen.getByText(/^Còn nợ:/)).toHaveTextContent(/600.000/);
  fireEvent.click(confirm);
  await waitFor(() => expect(saved).toHaveBeenCalledWith("received"));
  expect(mocks.confirm).toHaveBeenCalledWith("po", "photo-token", [file], []);
});

it("removing the only photo blocks receiving until another photo is attached", async () => {
  render(<ReceiveForm order={order} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Thực nhận SKU-A"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText("Trả ngay NCC (đ)"), { target: { value: "100" } });
  fireEvent.change(screen.getByLabelText("Chọn ảnh giao nhận"), { target: { files: [photo()] } });
  fireEvent.click(await screen.findByRole("button", { name: "Bỏ ảnh 1" }));
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Đính kèm ít nhất 1 ảnh giao nhận");
  expect(mocks.preview).not.toHaveBeenCalled();
});

it("loads saved photos with uploader details and lets the user refresh expired links", async () => {
  mocks.receiptPhotos.mockResolvedValue({ items: [{ id: "image", name: "thung-hang.png", url: "https://private.test/temporary", uploadedAt: "2026-12-13T06:30:00Z", uploadedByName: "Lan" }] });
  render(<ReceiptPhotoGallery receiptId="receipt" />);
  expect(await screen.findByRole("img", { name: "Ảnh giao nhận 1" })).toBeVisible();
  expect(screen.getByText(/Lan · Lưu lúc/)).toBeInTheDocument();
  expect(screen.getByRole("link")).toHaveAttribute("href", "https://private.test/temporary");
  fireEvent.click(screen.getByRole("button", { name: "Tải lại ảnh" }));
  await waitFor(() => expect(mocks.receiptPhotos).toHaveBeenCalledTimes(2));
});

it("receives a full-payment order by bank transfer with explicitly selected proof and no cash shift", async () => {
  render(<ReceiveForm order={order} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Phương thức trả ngay"), { target: { value: "BANK_TRANSFER" } });
  fireEvent.change(screen.getByLabelText("Thực nhận SKU-A"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Trả ngay NCC (đ)"), { target: { value: "200" } });
  fireEvent.change(screen.getByLabelText("Mã giao dịch chuyển khoản *"), { target: { value: "TX-INITIAL" } });
  fireEvent.change(screen.getByLabelText("Tài khoản nguồn trả ngay *"), { target: { value: "Bank · 1234" } });
  fireEvent.change(screen.getByLabelText("Chọn ảnh giao nhận"), { target: { files: [photo()] } });
  fireEvent.click(await screen.findByRole("checkbox", { name: "Ảnh 1 · Minh chứng trả tiền" }));
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  await waitFor(() => expect(mocks.preview).toHaveBeenCalledOnce());
  expect(mocks.preview.mock.calls[0][1].initialPayment.paidAt).toBe(mocks.preview.mock.calls[0][1].receivedAt);
  expect(mocks.preview.mock.calls[0][1].initialPayment).toMatchObject({ paymentMethod: "BANK_TRANSFER", paymentReference: "TX-INITIAL", bankSource: "Bank · 1234", evidencePhotoHashes: [expect.stringMatching(/^[a-f0-9]{64}$/)] });
  expect(mocks.shift).not.toHaveBeenCalled();
});

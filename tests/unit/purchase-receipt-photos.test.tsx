import { webcrypto } from "node:crypto";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { Order } from "@/api/purchases";
import { ReceiveForm } from "@/pages/purchases/receive-form";
import { ReceiptPhotoGallery, ReceiptPhotoPicker } from "@/pages/purchases/receipt-photos";

const mocks = vi.hoisted(() => ({ preview: vi.fn(), confirm: vi.fn(), shift: vi.fn(), receiptPhotos: vi.fn() }));
vi.mock("@/api/purchases", () => ({ purchasesApi: mocks }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ isOwner: true, can: () => true }) }));
vi.mock("@/pages/purchases/purchase-dialog", () => ({ PurchaseDialog: ({ children, footer }: { children: ReactNode; footer?: ReactNode }) => <div>{children}{footer}</div> }));
const order = {
  id: "po", poCode: "PO-01", supplierId: "ncc", supplier: { name: "NCC" }, status: "ORDERED", paymentPolicy: "FULL_ON_RECEIPT",
  purchaseOrderItems: [{ id: "line", variantId: "sku", orderedQty: 10, remainingQty: 10, receivedQty: 0, unitPrice: "100", variant: { sku: "SKU-A", template: { name: "Hàng A", unitOfMeasure: "Cái", hasLotTracking: false } } }],
} as Order;
const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
function photo() {
  const file = new File([bytes], "phieu-giao.png", { type: "image/png" });
  Object.defineProperty(file, "arrayBuffer", { value: async () => bytes.buffer });
  return file;
}
beforeEach(() => {
  vi.resetAllMocks();
  const NativeURL = globalThis.URL;
  vi.stubGlobal("URL", class extends NativeURL { static createObjectURL = vi.fn(() => "blob:photo-preview"); static revokeObjectURL = vi.fn(); });
  vi.stubGlobal("crypto", webcrypto);
  mocks.shift.mockResolvedValue({ id: "shift" });
  mocks.preview.mockImplementation(async (_id, payload) => ({ receipt: payload, totalAmount: "200", debtAmount: "0", draftToken: "photo-token", expiresAt: "2099-12-31T00:00:00Z" }));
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

it("rejects unsupported, oversized and excessive photos before changing the selection", () => {
  const change = vi.fn();
  const view = render(<ReceiptPhotoPicker files={[]} onChange={change} />);
  fireEvent.change(screen.getByLabelText("Chọn ảnh giao nhận"), { target: { files: [new File(["text"], "fake.svg", { type: "image/svg+xml" })] } });
  expect(screen.getByRole("alert")).toHaveTextContent("JPG, PNG hoặc WebP");
  fireEvent.change(screen.getByLabelText("Chọn ảnh giao nhận"), { target: { files: [new File([new Uint8Array(5242881)], "large.png", { type: "image/png" })] } });
  expect(change).not.toHaveBeenCalled();
  view.rerender(<ReceiptPhotoPicker files={Array.from({ length: 10 }, photo)} onChange={change} />);
  expect(screen.getByRole("button", { name: "Chụp ảnh" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Chọn ảnh giao nhận"), { target: { files: [photo()] } });
  expect(screen.getByRole("alert")).toHaveTextContent("tối đa 10 ảnh");
  expect(change).not.toHaveBeenCalled();
});

it("previews a photo-only receipt, keeps automatic values hidden and sends the reviewed files on confirmation", async () => {
  const saved = vi.fn();
  render(<ReceiveForm order={order} onClose={vi.fn()} onSaved={saved} />);
  expect(screen.queryByLabelText("Mã phiếu nhận *")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Trả ngay NCC (đ)")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Thực nhận SKU-A"), { target: { value: "2" } });
  const file = photo();
  fireEvent.change(screen.getByLabelText("Chụp ảnh giao nhận"), { target: { files: [file] } });
  expect(await screen.findByAltText(/Ảnh giao nhận 1/)).toBeVisible();
  expect(mocks.confirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  const confirm = await screen.findByRole("button", { name: "Xác nhận nhập kho & thanh toán" });
  const payload = mocks.preview.mock.calls[0][1];
  expect(payload).toMatchObject({ deliveryReference: null, paidAmount: "200.00", photoManifest: [{ name: "phieu-giao.png", size: 8, sha256: expect.stringMatching(/^[a-f0-9]{64}$/) }] });
  const images = screen.getAllByAltText(/Ảnh giao nhận 1/);
  expect(images.some(image => !image.closest("form[hidden]"))).toBe(true);
  fireEvent.click(confirm);
  await waitFor(() => expect(saved).toHaveBeenCalledWith("received"));
  expect(mocks.confirm).toHaveBeenCalledWith("po", "photo-token", [file]);
});

it("removing the only photo requires either another photo or a supplier delivery reference", async () => {
  render(<ReceiveForm order={order} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Thực nhận SKU-A"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText("Chọn ảnh giao nhận"), { target: { files: [photo()] } });
  fireEvent.click(await screen.findByRole("button", { name: "Bỏ ảnh 1" }));
  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục: kiểm tra phiếu nhận" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Đính kèm ảnh giao nhận hoặc nhập mã phiếu");
  expect(mocks.preview).not.toHaveBeenCalled();
});

it("loads saved photos with uploader details and lets the user refresh expired links", async () => {
  mocks.receiptPhotos.mockResolvedValue({ items: [{ id: "image", name: "thung-hang.png", url: "https://private.test/temporary", uploadedAt: "2026-12-13T06:30:00Z", uploadedByName: "Lan" }] });
  render(<ReceiptPhotoGallery receiptId="receipt" />);
  expect(await screen.findByAltText("thung-hang.png")).toBeVisible();
  expect(screen.getByText(/Lan · Lưu lúc/)).toBeInTheDocument();
  expect(screen.getByRole("link")).toHaveAttribute("href", "https://private.test/temporary");
  fireEvent.click(screen.getByRole("button", { name: "Tải lại ảnh" }));
  await waitFor(() => expect(mocks.receiptPhotos).toHaveBeenCalledTimes(2));
});

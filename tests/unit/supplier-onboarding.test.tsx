import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SupplierImport } from "@/pages/purchases/supplier-import";
import { SupplierForm } from "@/pages/purchases/supplier-form";
import type { Supplier } from "@/api/purchases";

vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => true, isOwner: true }) }));
const mocks = vi.hoisted(() => ({ preview: vi.fn(), confirm: vi.fn(), lookup: vi.fn() }));
vi.mock("@/api/purchases", () => ({ purchasesApi: { previewSupplierImport: mocks.preview, confirmSupplierImport: mocks.confirm, lookupSupplierTax: mocks.lookup } }));
vi.mock("@/pages/purchases/purchase-dialog", () => ({ PurchaseDialog: ({ children, footer }: { children: ReactNode; footer?: ReactNode }) => <div>{children}{footer}</div> }));
const supplier = { id: "supplier", name: "Supplier", taxCode: null, isActive: true } as Supplier;
const preview = { headers: ["SKU", "Name", "Price"], mapping: { sku: 1, name: 2, price: 3 }, issues: [], digest: "digest", valid: true,
  items: [{ row: 2, sku: "001", name: "Milk", price: "12500", action: "create", currentName: null }] };
beforeEach(() => { mocks.preview.mockReset().mockResolvedValue(preview); mocks.confirm.mockReset().mockResolvedValue({ created: 1, linked: 0, updated: 0, total: 1 }); mocks.lookup.mockReset(); });
afterEach(() => vi.useRealTimers());

it("uploads for preview and requires revalidation after column mapping changes", async () => {
  const onSaved = vi.fn();
  render(<SupplierImport supplier={supplier} onClose={vi.fn()} onSaved={onSaved} />);
  const file = new File(["SKU,Name,Price\n001,Milk,12500"], "products.csv", { type: "text/csv" });
  fireEvent.change(screen.getByLabelText("File danh sách sản phẩm"), { target: { files: [file] } });
  const button = await screen.findByRole("button", { name: "Nhập 1 sản phẩm" });
  await waitFor(() => expect(button).toBeEnabled());
  const columnToggle = screen.getByRole("button", { name: "Chỉnh cột Excel" });
  expect(columnToggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByLabelText("SKU nội bộ *")).not.toBeInTheDocument();
  fireEvent.click(columnToggle);
  fireEvent.change(screen.getByLabelText("SKU nội bộ *"), { target: { value: "2" } });
  expect(button).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Kiểm tra và xem trước lại" }));
  await waitFor(() => expect(mocks.preview).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.getByRole("button", { name: "Nhập 1 sản phẩm" })).toBeEnabled());
  expect(screen.getByRole("button", { name: "Chỉnh cột Excel" })).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(screen.getByRole("button", { name: "Nhập 1 sản phẩm" }));
  await waitFor(() => expect(mocks.confirm).toHaveBeenCalledWith("supplier", file, preview));
  expect(onSaved).toHaveBeenCalledWith(expect.stringContaining("1 mới"));
});
it("does not allow importing a preview containing errors", async () => {
  mocks.preview.mockResolvedValue({ ...preview, valid: false, items: [{ ...preview.items[0], error: "Giá không hợp lệ" }] });
  render(<SupplierImport supplier={supplier} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("File danh sách sản phẩm"), { target: { files: [new File(["bad"], "bad.csv")] } });
  expect(await screen.findByText("Giá không hợp lệ")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Chỉnh cột Excel" })).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByRole("button", { name: "Nhập 1 sản phẩm" })).toBeDisabled();
  expect(mocks.confirm).not.toHaveBeenCalled();
});

it("shows the applied retail price per product, the previous price and preserves blank recommendations", async () => {
  const onSaved = vi.fn();
  const retailPreview = { ...preview, headers: [...preview.headers, "Giá bán đề xuất của NCC"], mapping: { ...preview.mapping, suggestedRetailPrice: 4 },
    items: [
      { ...preview.items[0], sku: "UPDATE", unit: "Chai", action: "update", suggestedRetailPrice: "25000", currentSellingPrice: "20000", purchaseUnit: "Thùng", unitsPerPurchase: 12 },
      { ...preview.items[0], sku: "KEEP", unit: "Cái", action: "link", suggestedRetailPrice: null, currentSellingPrice: "19000" },
      { ...preview.items[0], sku: "ZERO", unit: "Cái", suggestedRetailPrice: "0.00", currentSellingPrice: null },
      { ...preview.items[0], sku: "NEW", unit: "Cái", suggestedRetailPrice: null, currentSellingPrice: null },
    ].map((item, i) => ({ ...item, row: i + 2 })) };
  mocks.preview.mockResolvedValue(retailPreview);
  mocks.confirm.mockResolvedValue({ created: 2, linked: 1, updated: 1, total: 4 });
  render(<SupplierImport supplier={supplier} onClose={vi.fn()} onSaved={onSaved} />);
  fireEvent.change(screen.getByLabelText("File danh sách sản phẩm"), { target: { files: [new File(["data"], "products.xlsx")] } });
  expect(await screen.findByRole("columnheader", { name: "Giá bán sau nhập" })).toBeInTheDocument();
  const update = within(screen.getByRole("row", { name: /UPDATE/ }));
  expect(update.getByText(/25\.000/)).toBeInTheDocument();
  expect(update.getByText(/Hiện tại: 20\.000/)).toBeInTheDocument();
  expect(within(screen.getByRole("row", { name: /KEEP/ })).getByText("Giữ nguyên giá bán hiện tại")).toBeInTheDocument();
  expect(within(screen.getByRole("row", { name: /ZERO/ })).getByText("Áp dụng giá NCC đề xuất")).toBeInTheDocument();
  expect(within(screen.getByRole("row", { name: /NEW/ })).getByText("Chưa có giá đề xuất, dùng giá bán 0")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Chỉnh cột Excel" }));
  expect(screen.getByLabelText("Giá bán đề xuất của NCC (tùy chọn)")).toHaveValue("4");
  fireEvent.click(screen.getByRole("button", { name: "Nhập 4 sản phẩm" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.stringContaining("Đã áp dụng giá bán đề xuất cho 2 SKU.")));
});

it("changing the retail column requires a fresh preview before importing", async () => {
  mocks.preview.mockResolvedValue({ ...preview, headers: [...preview.headers, "Retail"], mapping: { ...preview.mapping, suggestedRetailPrice: 4 } });
  render(<SupplierImport supplier={supplier} onClose={vi.fn()} onSaved={vi.fn()} />);
  const file = new File(["data"], "products.csv");
  fireEvent.change(screen.getByLabelText("File danh sách sản phẩm"), { target: { files: [file] } });
  fireEvent.click(await screen.findByRole("button", { name: "Chỉnh cột Excel" }));
  fireEvent.change(screen.getByLabelText("Giá bán đề xuất của NCC (tùy chọn)"), { target: { value: "" } });
  expect(screen.getByRole("button", { name: "Nhập 1 sản phẩm" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Kiểm tra và xem trước lại" }));
  await waitFor(() => expect(mocks.preview).toHaveBeenLastCalledWith("supplier", file, preview.mapping, "base"));
});

it("previews the package conversion and labels the quoted price per package", async () => {
  mocks.preview.mockResolvedValue({ ...preview, headers: ["SKU", "Name", "Price", "Unit", "purchaseUnit", "unitsPerPurchase"],
    mapping: { sku: 1, name: 2, price: 3, unit: 4, purchaseUnit: 5, unitsPerPurchase: 6 },
    items: [{ ...preview.items[0], price: "1500000", unit: "Chai", purchaseUnit: "Thùng", unitsPerPurchase: 12, purchasePrice: "1500000", basePrice: "125000" }] });
  render(<SupplierImport supplier={supplier} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("File danh sách sản phẩm"), { target: { files: [new File(["data"], "pack.xlsx")] } });
  expect(await screen.findByText("1 Thùng = 12 Chai")).toBeInTheDocument();
  expect(screen.getByText("/ Thùng")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Chỉnh cột Excel" }));
  expect(screen.getByLabelText("Tên thùng/lô (tùy chọn)")).toHaveValue("5");
  expect(screen.getByLabelText("Số sản phẩm mỗi thùng/lô")).toHaveValue("6");
});

it("requires a fresh preview when switching between per-product and per-shipment prices", async () => {
  render(<SupplierImport supplier={supplier} onClose={vi.fn()} onSaved={vi.fn()} />);
  const file = new File(["data"], "lot.csv");
  fireEvent.change(screen.getByLabelText("File danh sách sản phẩm"), { target: { files: [file] } });
  await screen.findByRole("button", { name: "Nhập 1 sản phẩm" });
  expect(mocks.preview).toHaveBeenCalledWith("supplier", file, undefined, "base");
  fireEvent.change(screen.getByLabelText("Giá chào trong file tính cho"), { target: { value: "purchase" } });
  expect(screen.getByRole("button", { name: "Nhập 1 sản phẩm" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Kiểm tra và xem trước lại" }));
  await waitFor(() => expect(mocks.preview).toHaveBeenLastCalledWith("supplier", file, preview.mapping, "purchase"));
});

it("automatically opens missing required columns and collapses after a valid preview", async () => {
  mocks.preview.mockResolvedValueOnce({ ...preview, valid: false, mapping: { sku: 1, name: 2 }, issues: ["Chọn cột giá chào."], items: [] });
  render(<SupplierImport supplier={supplier} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("File danh sách sản phẩm"), { target: { files: [new File(["data"], "missing.csv")] } });
  expect(await screen.findByLabelText("Giá chào *")).toHaveValue("");
  expect(screen.getByRole("button", { name: "Chỉnh cột Excel" })).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("button", { name: "Nhập 0 sản phẩm" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Giá chào *"), { target: { value: "3" } });
  fireEvent.click(screen.getByRole("button", { name: "Kiểm tra và xem trước lại" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Chỉnh cột Excel" })).toHaveAttribute("aria-expanded", "false"));
  expect(screen.queryByLabelText("Giá chào *")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Nhập 1 sản phẩm" })).toBeEnabled();
});

it("keeps the column editor available after a rejected mapping and requires a successful retry", async () => {
  render(<SupplierImport supplier={supplier} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("File danh sách sản phẩm"), { target: { files: [new File(["data"], "products.csv")] } });
  fireEvent.click(await screen.findByRole("button", { name: "Chỉnh cột Excel" }));
  fireEvent.change(screen.getByLabelText("SKU nội bộ *"), { target: { value: "2" } });
  mocks.preview.mockRejectedValueOnce(new Error("Mỗi cột chỉ được dùng cho một trường."));
  fireEvent.click(screen.getByRole("button", { name: "Kiểm tra và xem trước lại" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Mỗi cột chỉ được dùng cho một trường.");
  expect(screen.getByLabelText("SKU nội bộ *")).toHaveValue("2");
  expect(screen.getByRole("button", { name: "Nhập 1 sản phẩm" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("SKU nội bộ *"), { target: { value: "1" } });
  fireEvent.click(screen.getByRole("button", { name: "Kiểm tra và xem trước lại" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Nhập 1 sản phẩm" })).toBeEnabled());
  expect(screen.getByRole("button", { name: "Chỉnh cột Excel" })).toHaveAttribute("aria-expanded", "false");
});
it("shows the current import stage and disables repeat submission while saving", async () => {
  let resolvePreview!: (value: typeof preview) => void;
  let resolveConfirm!: (value: { created: number; linked: number; updated: number; total: number }) => void;
  mocks.preview.mockImplementationOnce(() => new Promise(resolve => { resolvePreview = resolve; }));
  mocks.confirm.mockImplementationOnce(() => new Promise(resolve => { resolveConfirm = resolve; }));
  const onSaved = vi.fn();
  render(<SupplierImport supplier={supplier} onClose={vi.fn()} onSaved={onSaved} />);
  fireEvent.change(screen.getByLabelText("File danh sách sản phẩm"), { target: { files: [new File(["SKU,Name,Price\n001,Milk,12500"], "products.csv")] } });
  expect(screen.getByRole("status")).toHaveTextContent("Đang đọc file và kiểm tra sản phẩm");
  expect(screen.getByRole("button", { name: "Đang kiểm tra…" })).toBeDisabled();
  await act(async () => { resolvePreview(preview); });
  fireEvent.click(screen.getByRole("button", { name: "Nhập 1 sản phẩm" }));
  expect(screen.getByRole("status")).toHaveTextContent("Đang lưu 1 sản phẩm");
  const saving = screen.getByRole("button", { name: "Đang nhập 1 sản phẩm…" });
  expect(saving).toBeDisabled();
  fireEvent.click(saving);
  expect(mocks.confirm).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText("File danh sách sản phẩm")).toBeDisabled();
  await act(async () => { resolveConfirm({ created: 1, linked: 0, updated: 0, total: 1 }); });
  expect(onSaved).toHaveBeenCalledWith(expect.stringContaining("1 mới"));
});
it("debounces tax lookup and discards a response for a previous tax code", async () => {
  vi.useFakeTimers();
  let resolveFirst!: (value: unknown) => void;
  mocks.lookup.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }))
    .mockResolvedValueOnce({ name: "Second company", address: "Second address", source: "Casso" });
  render(<SupplierForm onSaved={vi.fn()} onClose={vi.fn()} />);
  const input = screen.getByLabelText("Mã số thuế");
  fireEvent.change(input, { target: { value: "0316794479" } });
  await act(async () => { await vi.advanceTimersByTimeAsync(800); });
  expect(mocks.lookup).toHaveBeenCalledTimes(1);
  fireEvent.change(input, { target: { value: "0316794480" } });
  await act(async () => { resolveFirst({ name: "Old company", address: "Old address", source: "Casso" }); await vi.advanceTimersByTimeAsync(800); });
  expect(screen.getByLabelText("Tên nhà cung cấp *")).toHaveValue("Second company");
  expect(screen.getByLabelText("Địa chỉ")).toHaveValue("Second address");
});

import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import type { Supplier, SupplierProduct } from "@/api/purchases";
import { SupplierProducts } from "@/pages/purchases/supplier-products";

const mocks = vi.hoisted(() => ({ supplierProducts: vi.fn(), variants: vi.fn(), saveSupplierProduct: vi.fn(), returnPolicies: vi.fn(async () => ({ policies: [] })) }));
vi.mock("@/api/purchases", () => ({ purchasesApi: mocks }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => true, isOwner: true }) }));
vi.mock("@/pages/purchases/purchase-dialog", () => ({ PurchaseDialog: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
const supplier = { id: "supplier", name: "NCC", isActive: true } as Supplier;
const product = { id: "sku", sku: "SKU-BOX", productName: "Nước tẩy trang", unitOfMeasure: "Chai", isActive: true, onHand: 0, supplyPrice: "125000",
  catalog: { supplierSku: "NCC-BOX", supplierProductName: "Nước tẩy trang", minOrderQty: 1, orderMultiple: 1, isActive: true,
    purchaseUnit: "Thùng", unitsPerPurchase: 12, purchasePrice: "1500000" } } as SupplierProduct;

beforeEach(() => {
  mocks.supplierProducts.mockResolvedValue({ items: [], pagination: { total: 0, totalPages: 1 } });
  mocks.variants.mockResolvedValue({ items: [product], total: 1 });
  mocks.saveSupplierProduct.mockResolvedValue({});
});

it("manual entry saves the package quote together with a consistent base price", async () => {
  render(<MemoryRouter><SupplierProducts supplier={supplier} onClose={vi.fn()} /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: /Thêm sản phẩm NCC/ }));
  fireEvent.click(await screen.findByRole("button", { name: /SKU-BOX/ }));
  fireEvent.change(screen.getByLabelText("Hình thức mua mặc định"), { target: { value: "packed" } });
  fireEvent.change(screen.getByLabelText("Số Chai trong mỗi đơn vị mua"), { target: { value: "12" } });
  fireEvent.change(screen.getByLabelText("Giá chào / Thùng (đ)"), { target: { value: "1500000" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu SKU cung cấp" }));
  await waitFor(() => expect(mocks.saveSupplierProduct).toHaveBeenCalledTimes(1));
  expect(mocks.saveSupplierProduct).toHaveBeenCalledWith("supplier", "sku", "125000.00", expect.objectContaining({ purchaseUnit: "Thùng", unitsPerPurchase: 12, purchasePrice: "1500000" }));
});

it("editing loads the package price and clearing the default submits null packaging", async () => {
  mocks.supplierProducts.mockResolvedValue({ items: [product], pagination: { total: 1, totalPages: 1 } });
  render(<MemoryRouter><SupplierProducts supplier={supplier} onClose={vi.fn()} /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Sửa điều kiện / kích hoạt" }));
  expect(screen.getByLabelText("Giá chào / Thùng (đ)")).toHaveValue("1.500.000");
  expect(screen.getByLabelText("Số Chai trong mỗi đơn vị mua")).toHaveValue(12);
  fireEvent.change(screen.getByLabelText("Hình thức mua mặc định"), { target: { value: "loose" } });
  fireEvent.change(screen.getByLabelText("Giá chào / Chai (đ)"), { target: { value: "125000" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu SKU cung cấp" }));
  await waitFor(() => expect(mocks.saveSupplierProduct).toHaveBeenCalledTimes(1));
  expect(mocks.saveSupplierProduct).toHaveBeenCalledWith("supplier", "sku", "125000", expect.objectContaining({ purchaseUnit: null, unitsPerPurchase: null, purchasePrice: null }));
});

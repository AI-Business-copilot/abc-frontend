import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { InventoryCostHistory } from "@/pages/products/inventory-cost-history";

const mocks = vi.hoisted(() => ({ api: vi.fn(), finance: true }));
vi.mock("@/lib/api-client", () => ({ apiJson: mocks.api }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => mocks.finance }) }));
const data = { sku: "SKU-01", costPrice: "15000", basePrice: "25000", quantity: 16, value: "240000", count: 31,
  baselineNotice: "Số dư cũ chưa được tính lại.", events: [{ id: "event", quantityBefore: 20, quantityChanged: -4, quantityAfter: 16,
    valueBefore: "300000", valueChanged: "-60000", valueAfter: "240000", costBefore: "15000", costAfter: "15000",
    referenceDocType: "ORDER", referenceDocId: "order-original", createdAt: "2026-12-16T00:00:00Z", reason: null }] };
beforeEach(() => { vi.resetAllMocks(); mocks.finance = true; mocks.api.mockResolvedValue(data); });

it("shows the actual movement, original source, baseline notice and separate selling price", async () => {
  render(<InventoryCostHistory variantId="sku" />);
  expect(mocks.api).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Diễn giải giá vốn" }));
  expect(await screen.findByText("order-original")).toBeInTheDocument();
  expect(screen.getByText("Số dư cũ chưa được tính lại.")).toBeInTheDocument();
  expect(screen.getByText(/Giá bán niêm yết/)).toBeInTheDocument();
  expect(screen.getByText("-4 sp")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Cũ hơn" }));
  await waitFor(() => expect(mocks.api).toHaveBeenLastCalledWith("/inventory/costs/sku?offset=30"));
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("does not request or expose costs without finance permission", () => {
  mocks.finance = false;
  render(<InventoryCostHistory variantId="sku" />);
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(mocks.api).not.toHaveBeenCalled();
});

it("shows an error instead of displaying a fabricated zero cost", async () => {
  mocks.api.mockRejectedValue(new Error("Cần đối chiếu dữ liệu"));
  render(<InventoryCostHistory variantId="sku" />);
  fireEvent.click(screen.getByRole("button", { name: "Diễn giải giá vốn" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Cần đối chiếu dữ liệu");
  expect(screen.queryByText(/Giá trị tồn:/)).not.toBeInTheDocument();
});

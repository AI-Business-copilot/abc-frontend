import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { OrderList } from "@/pages/purchases/orders";

const mocks = vi.hoisted(() => ({ orderSummaries: vi.fn() }));
vi.mock("@/api/purchases", () => ({ purchasesApi: mocks }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => false }) }));

beforeEach(() => {
  mocks.orderSummaries.mockReset();
  mocks.orderSummaries.mockResolvedValue({
    items: [{ id: "order", poCode: "PO-SUMMARY", supplier: { id: "supplier", name: "NCC thử nghiệm" },
      status: "PARTIALLY_RECEIVED", orderDate: "2026-12-04", expectedDeliveryDate: null,
      totals: { orderedQty: 20, receivedQty: 8, orderedAmount: "243.17", receivedAmount: "100.10", paidAmount: "40.05", debtAmount: "60.05" },
    }], pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
  });
});

it("renders summary-only orders and opens their full detail through the existing link", async () => {
  render(<MemoryRouter><OrderList /></MemoryRouter>);
  expect(await screen.findByText("PO-SUMMARY")).toBeInTheDocument();
  expect(screen.getByText("NCC thử nghiệm")).toBeInTheDocument();
  expect(screen.getByText("8 / 20")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Xem chi tiết đơn PO-SUMMARY" })).toHaveAttribute("href", "/purchases/order");
  expect(mocks.orderSummaries).toHaveBeenCalledWith({ search: "", page: 1 });
});

it("preserves URL search, submitted filters and explicit reload with summary requests", async () => {
  render(<MemoryRouter initialEntries={["/purchases?search=NCC"]}><OrderList /></MemoryRouter>);
  await screen.findByText("PO-SUMMARY");
  expect(mocks.orderSummaries).toHaveBeenCalledWith({ search: "NCC", page: 1 });
  fireEvent.change(screen.getByPlaceholderText("Mã chứng từ, nhà cung cấp, SKU"), { target: { value: "SKU-BOX" } });
  fireEvent.click(screen.getByRole("button", { name: "Lọc dữ liệu" }));
  await waitFor(() => expect(mocks.orderSummaries).toHaveBeenLastCalledWith({ search: "SKU-BOX", status: "", from: "", to: "", page: 1 }));
  await screen.findByText("PO-SUMMARY");
  const calls = mocks.orderSummaries.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "Tải lại" }));
  await waitFor(() => expect(mocks.orderSummaries).toHaveBeenCalledTimes(calls + 1));
});

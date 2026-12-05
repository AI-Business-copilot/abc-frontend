import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OrderList } from "@/pages/purchases/orders";
import { MAX_CREATED_ORDERS, parseCreatedIds } from "@/pages/purchases/created-orders";

const api = vi.hoisted(() => ({ orderSummaries: vi.fn() }));
vi.mock("@/api/purchases", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/api/purchases")>()), purchasesApi: api }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => false }) }));

const NEW_ID = "11111111-1111-4111-8111-111111111111";
const OLD_ID = "22222222-2222-4222-8222-222222222222";
const order = (id: string, poCode: string) => ({
  id, poCode, orderDate: "2026-11-30", status: "ORDERED", supplier: { name: "Nhà cung cấp thử" },
  totals: { receivedQty: 0, orderedQty: 10, orderedAmount: 100, debtAmount: 0 },
});
const page = (items: unknown[]) => ({ items, pagination: { page: 1, pageSize: 20, total: items.length, totalPages: 1 } });
const renderList = (search: string) => render(<MemoryRouter initialEntries={[`/purchases${search}`]}><OrderList /></MemoryRouter>);

beforeEach(() => {
  api.orderSummaries.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});

describe("parseCreatedIds", () => {
  it("keeps only unique order ids and drops anything else", () => {
    expect(parseCreatedIds(null)).toEqual([]);
    expect(parseCreatedIds(`${NEW_ID.toUpperCase()}, ${NEW_ID},not-an-id,<script>`)).toEqual([NEW_ID]);
  });

  it("limits how many orders one link can bring forward", () => {
    const ids = Array.from({ length: MAX_CREATED_ORDERS + 5 }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`);
    expect(parseCreatedIds(ids.join(","))).toHaveLength(MAX_CREATED_ORDERS);
  });
});

describe("order list after creating orders", () => {
  it("marks the new order, scrolls to it and lets the owner dismiss the notice", async () => {
    api.orderSummaries.mockImplementation(async (query: { ids?: string }) => page(query.ids ? [order(NEW_ID, "PO-NEW")] : [order(NEW_ID, "PO-NEW"), order(OLD_ID, "PO-OLD")]));
    renderList(`?created=${NEW_ID}`);

    const row = (await screen.findByText("PO-NEW")).closest("tr")!;
    expect(row).toHaveClass("is-new");
    expect(row).toHaveAttribute("aria-current", "true");
    expect(within(row).getByText("Mới tạo")).toBeInTheDocument();
    expect(screen.getByText("PO-OLD").closest("tr")).not.toHaveClass("is-new");
    expect(screen.getByRole("status")).toHaveTextContent("Hệ thống vừa tạo 1 đơn đặt mua");
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1));
    expect(api.orderSummaries).toHaveBeenCalledWith(expect.objectContaining({ ids: NEW_ID }));

    fireEvent.click(screen.getByRole("button", { name: "Đã hiểu" }));
    expect(screen.queryByText("Mới tạo")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("still shows a new order on top when the page of results does not include it", async () => {
    api.orderSummaries.mockImplementation(async (query: { ids?: string }) => page(query.ids ? [order(NEW_ID, "PO-NEW")] : [order(OLD_ID, "PO-OLD")]));
    renderList(`?created=${NEW_ID}`);
    await screen.findByText("PO-OLD");
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("PO-NEW");
    expect(rows[1]).toHaveTextContent("PO-OLD");
  });

  it("shows the plain list for a link with no valid order id", async () => {
    api.orderSummaries.mockResolvedValue(page([order(OLD_ID, "PO-OLD")]));
    renderList("?created=oops");
    await screen.findByText("PO-OLD");
    expect(screen.queryByText("Mới tạo")).not.toBeInTheDocument();
    expect(api.orderSummaries).not.toHaveBeenCalledWith(expect.objectContaining({ ids: expect.anything() }));
  });
});

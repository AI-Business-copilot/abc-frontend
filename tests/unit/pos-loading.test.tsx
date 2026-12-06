import { act, render, renderHook, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { salesApi } from "@/api/sales";
import type { SearchVariantsResponse } from "@/api/inventory";
import { usePosVariants } from "@/pages/sales/use-pos-variants";
import { SaleEditor } from "@/pages/sales/sale-editor";

vi.mock("@/api/sales", () => ({ salesApi: { variants: vi.fn(), shift: vi.fn(async () => null) } }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => true }) }));
vi.mock("@/pages/sales/sale-checkout", () => ({ SaleCheckout: () => null }));

const categories = [{ id: "drinks", name: "Đồ uống", count: 2 }];
const response = (name = "Nước suối"): SearchVariantsResponse => ({
  total: 1, categories,
  items: [{ id: name, sku: name, barcode: null, productName: name, imageUrl: "/water.jpg", unit: "chai", hasLotTracking: false,
    categoryId: "drinks", categoryName: "Đồ uống", costPrice: 5000, basePrice: 10000, onHand: 10, attributeText: "" }],
});

beforeEach(() => vi.mocked(salesApi.variants).mockReset().mockResolvedValue(response()));

describe("POS product loading", () => {
  it("hides zero-price products and shows them after their listed price is updated and POS is refreshed", async () => {
    const unpriced = { ...response("Chưa niêm yết").items[0], basePrice: 0 };
    vi.mocked(salesApi.variants).mockResolvedValue({ ...response(), items: [unpriced, ...response().items], total: 2 });
    render(<MemoryRouter><SaleEditor /></MemoryRouter>);
    await screen.findByRole("button", { name: /Nước suối/ });
    expect(screen.queryByRole("button", { name: /Chưa niêm yết/ })).not.toBeInTheDocument();

    vi.mocked(salesApi.variants).mockResolvedValue({ ...response(), items: [{ ...unpriced, basePrice: 25000 }, ...response().items], total: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Tải lại sản phẩm" }));
    expect(await screen.findByRole("button", { name: /Chưa niêm yết/ })).toHaveTextContent("25.000");

    vi.mocked(salesApi.variants).mockResolvedValue({ ...response(), items: [unpriced], total: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Tải lại sản phẩm" }));
    await screen.findByText("Không có sản phẩm phù hợp.");
    expect(screen.queryByRole("button", { name: /Chưa niêm yết/ })).not.toBeInTheDocument();
  });

  it("reuses categories while always fetching current stock and prices, and refreshes metadata explicitly", async () => {
    const { result, rerender } = renderHook(({ search }) => usePosVariants(search, "", true), { initialProps: { search: "" } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(salesApi.variants).toHaveBeenLastCalledWith("", "", expect.objectContaining({ includeCategories: true }));

    vi.mocked(salesApi.variants).mockResolvedValue({ ...response("Trà"), categories: [] });
    rerender({ search: "Trà" });
    await waitFor(() => expect(result.current.data?.items[0].productName).toBe("Trà"));
    expect(salesApi.variants).toHaveBeenLastCalledWith("Trà", "", expect.objectContaining({ includeCategories: false }));
    expect(result.current.data?.categories).toEqual(categories);

    vi.mocked(salesApi.variants).mockResolvedValue({ ...response("Trà"), categories: [] });
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(salesApi.variants).toHaveBeenLastCalledWith("Trà", "", expect.objectContaining({ includeCategories: true }));
    expect(result.current.data?.categories).toEqual([]);
  });

  it("aborts superseded searches and ignores late responses even when the transport does not abort", async () => {
    let finishOld!: (value: SearchVariantsResponse) => void;
    vi.mocked(salesApi.variants).mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
    const { result, rerender, unmount } = renderHook(({ search }) => usePosVariants(search, "", true), { initialProps: { search: "old" } });
    const oldSignal = vi.mocked(salesApi.variants).mock.calls[0][2]!.signal!;
    vi.mocked(salesApi.variants).mockResolvedValue(response("new"));
    rerender({ search: "new" });
    expect(oldSignal.aborted).toBe(true);
    // The aborted initial request did not populate category metadata.
    expect(salesApi.variants).toHaveBeenLastCalledWith("new", "", expect.objectContaining({ includeCategories: true }));
    await waitFor(() => expect(result.current.data?.items[0].productName).toBe("new"));
    await act(async () => finishOld(response("old")));
    expect(result.current.data?.items[0].productName).toBe("new");
    const latestSignal = vi.mocked(salesApi.variants).mock.calls[1][2]!.signal!;
    unmount();
    expect(latestSignal.aborted).toBe(true);
  });

  it("retries category loading after failure and does not request inventory without permission", async () => {
    vi.mocked(salesApi.variants).mockRejectedValueOnce(new Error("Mất mạng"));
    const { result, rerender } = renderHook(({ allowed }) => usePosVariants("", "", allowed), { initialProps: { allowed: true } });
    await waitFor(() => expect(result.current.error).toBe("Mất mạng"));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.data?.categories).toEqual(categories));
    expect(salesApi.variants).toHaveBeenLastCalledWith("", "", expect.objectContaining({ includeCategories: true }));
    rerender({ allowed: false });
    expect(result.current.data).toBeUndefined();
    expect(salesApi.variants).toHaveBeenCalledTimes(2);
  });

  it("submits a barcode once, without requesting the previous keyword again", async () => {
    const view = render(<MemoryRouter><SaleEditor /></MemoryRouter>);
    await screen.findByRole("button", { name: /Nước suối/ });
    const image = view.container.querySelector<HTMLImageElement>(".sales-product-art img")!;
    expect(image).toHaveAttribute("loading", "lazy");
    expect(image).toHaveAttribute("decoding", "async");
    vi.mocked(salesApi.variants).mockClear();
    fireEvent.change(screen.getByRole("textbox", { name: "Tìm sản phẩm bán" }), { target: { value: "893123456" } });
    fireEvent.submit(screen.getByRole("textbox", { name: "Tìm sản phẩm bán" }).closest("form")!);
    await waitFor(() => expect(salesApi.variants).toHaveBeenCalledTimes(1));
    expect(salesApi.variants).toHaveBeenCalledWith("893123456", "", expect.objectContaining({ includeCategories: false }));
    // Also allow the automatic search timer to run: it must not repeat the submitted search.
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 350)); });
    expect(salesApi.variants).toHaveBeenCalledTimes(1);
  });
});

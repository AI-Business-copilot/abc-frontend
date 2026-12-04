import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";

import type { Promotion, PromotionLotOption } from "@/api/promotions";
import { PromotionsPage } from "@/pages/promotions/promotions-page";

const mocks = vi.hoisted(() => ({
  api: { list: vi.fn(), options: vi.fn(), create: vi.fn(), update: vi.fn(), setStatus: vi.fn() },
}));
vi.mock("@/api/promotions", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/api/promotions")>()), promotionsApi: mocks.api }));
vi.mock("@/components/layout/app-layout", () => ({ AppLayout: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/ui/modal", () => ({ Modal: ({ children, open }: { children: ReactNode; open: boolean }) => (open ? <div role="dialog">{children}</div> : null) }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => true }) }));

const LOT_ID = "5ffd4efd-e9b2-4766-ab38-79bee3afdfc9";
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const lot = (overrides: Partial<PromotionLotOption> = {}): PromotionLotOption => ({
  id: LOT_ID, lotNumber: "L1", expirationDate: day(3), quantity: 70, variantId: "v1", sku: "KEM-1", productTemplateId: "t1", productName: "Kem dưỡng", earlierLotCount: 0, ...overrides,
});
const lotPromotion = (overrides: Partial<Promotion> = {}): Promotion => ({
  id: "promo", name: "Giảm lô L1", description: null, discountType: "PERCENTAGE", discountValue: "30", scope: "LOT", startsAt: new Date(Date.now() - 86_400_000).toISOString(),
  endsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(), minOrderAmount: null, usageLimit: null, priority: 0, targetIds: [LOT_ID], status: "ACTIVE",
  createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), usedCount: 0, totalDiscountAmount: "1200000", soldQuantity: 12,
  targets: [{ id: "tg", targetType: "LOT", categoryId: null, productTemplateId: null, lotItemId: LOT_ID, category: null, productTemplate: null, lotItem: { id: LOT_ID, expirationDate: `${day(3)}T00:00:00.000Z`, lot: { lotNumber: "L1" }, variant: { sku: "KEM-1", template: { name: "Kem dưỡng" } } } }],
  ...overrides,
});

const renderAt = (url = "/promotions") => render(<MemoryRouter initialEntries={[url]}><PromotionsPage /></MemoryRouter>);

beforeEach(() => {
  Object.values(mocks.api).forEach((fn) => fn.mockReset());
  mocks.api.list.mockResolvedValue([]);
  mocks.api.options.mockResolvedValue({ categories: [], products: [], lots: [lot()] });
  mocks.api.create.mockResolvedValue({});
});

it("opens from an alert's link with the lot chosen and named, ends it on the expiry day and sends no basket minimum or usage limit", async () => {
  mocks.api.options.mockResolvedValue({ categories: [], products: [], lots: [lot({ earlierLotCount: 1 })] });
  renderAt(`/promotions?new=1&scope=LOT&lot=${LOT_ID}`);
  const dialog = within(await screen.findByRole("dialog"));
  await waitFor(() => expect(dialog.getByLabelText("Lô hàng áp dụng")).toHaveValue(LOT_ID));
  await waitFor(() => expect(dialog.getByLabelText("Tên chương trình")).toHaveValue("Giảm giá lô L1 Kem dưỡng"));
  await waitFor(() => expect(dialog.getByLabelText("Kết thúc")).toHaveValue(`${day(3)}T23:59`));
  expect(dialog.getByText(/còn 1 lô khác hết hạn sớm hơn/)).toBeInTheDocument();
  expect(dialog.queryByLabelText(/Đơn tối thiểu/)).not.toBeInTheDocument();
  expect(dialog.queryByLabelText(/Giới hạn lượt dùng/)).not.toBeInTheDocument();

  expect(dialog.getByLabelText("Phần trăm giảm (%)")).toHaveValue(null);
  fireEvent.change(dialog.getByLabelText("Phần trăm giảm (%)"), { target: { value: "25" } });
  fireEvent.click(dialog.getByRole("button", { name: "Tạo chương trình" }));
  await waitFor(() => expect(mocks.api.create).toHaveBeenCalledTimes(1));
  expect(mocks.api.create).toHaveBeenCalledWith(expect.objectContaining({
    scope: "LOT", targetIds: [LOT_ID], minOrderAmount: null, usageLimit: null, discountValue: "25", endsAt: new Date(`${day(3)}T23:59`).toISOString(),
  }));
});

it("offers only lots that can still be sold and says when the chosen lot is in the way of an earlier one", async () => {
  mocks.api.options.mockResolvedValue({ categories: [], products: [], lots: [lot(), lot({ id: "lot-2", lotNumber: "L2", expirationDate: day(40), earlierLotCount: 1 })] });
  renderAt();
  fireEvent.click(await screen.findByRole("button", { name: "+ Tạo chương trình khuyến mãi mới" }));
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("Phạm vi áp dụng"), { target: { value: "LOT" } });
  const options = within(dialog.getByLabelText("Lô hàng áp dụng")).getAllByRole("option").map((option) => option.textContent);
  expect(options[1]).toMatch(/^Kem dưỡng · Lô L1 · hạn \d{2}\/\d{2}\/\d{4} · còn 70$/);
  expect(options).toHaveLength(3);
  expect(dialog.queryByText(/hết hạn sớm hơn/)).not.toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText("Lô hàng áp dụng"), { target: { value: "lot-2" } });
  expect(dialog.getByText(/chỉ phát huy khi các lô đó đã bán hết/)).toBeInTheDocument();
  expect(dialog.getByLabelText("Kết thúc")).toHaveAttribute("max", `${day(40)}T23:59`);
});

it("lists a lot promotion with its lot and what it has sold instead of a usage count", async () => {
  mocks.api.list.mockResolvedValue([lotPromotion()]);
  renderAt();
  const row = within((await screen.findByText("Giảm lô L1")).closest("tr")!);
  expect(row.getByText(/Lô L1 · Kem dưỡng \(hạn \d{2}\/\d{2}\/\d{4}\)/)).toBeInTheDocument();
  expect(row.getByText("Chỉ hàng lấy từ lô này")).toBeInTheDocument();
  expect(row.getByText("Đã bán 12 sản phẩm")).toBeInTheDocument();
  expect(row.queryByText(/không giới hạn/)).not.toBeInTheDocument();
});

it("warns when the chosen lot already has an active promotion", async () => {
  mocks.api.list.mockResolvedValue([lotPromotion()]);
  renderAt(`/promotions?new=1&scope=LOT&lot=${LOT_ID}`);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText(/Lô này đã có khuyến mãi “Giảm lô L1” đang kích hoạt/)).toBeInTheDocument();
});

it("keeps showing the lot of a promotion being edited after the lot has sold out and left the choices", async () => {
  mocks.api.options.mockResolvedValue({ categories: [], products: [], lots: [] });
  mocks.api.list.mockResolvedValue([lotPromotion({ name: "Đã bán hết" })]);
  renderAt();
  fireEvent.click(await within((await screen.findByText("Đã bán hết")).closest("tr")!).findByRole("button", { name: "Sửa" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByLabelText("Lô hàng áp dụng")).toHaveValue(LOT_ID);
  expect(dialog.getByText("Lô này hiện không còn hàng để bán.")).toBeInTheDocument();
});

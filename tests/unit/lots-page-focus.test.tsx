import type { ReactNode } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";

import type { ExpiringLot, ExpiringProductsResponse, LotStatus } from "@/types/scrap";
import { LotsPage } from "@/pages/inventory/scrap/lots-page";

const mocks = vi.hoisted(() => ({ scrap: { getExpiringProducts: vi.fn() } }));
vi.mock("@/api/scrap", () => ({ scrapApi: mocks.scrap }));
vi.mock("@/pages/products/catalog-header", () => ({ CatalogHeader: () => null }));
vi.mock("@/components/common/permission-gate", () => ({ PermissionGate: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => true, isStaff: true }) }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ profile: { user: { id: "staff-1" } } }) }));

const lot = (id: string, lotNumber: string, effectiveStatus: LotStatus, overrides: Partial<ExpiringLot> = {}): ExpiringLot => ({
  id, lotId: `lot-${id}`, variantId: "v1", lotNumber, expirationDate: "2026-11-20", dbStatus: effectiveStatus, calculatedStatus: effectiveStatus, effectiveStatus,
  daysUntilExpiry: -5, quarantineQty: null, quarantinedAt: null, onHand: 4, damaged: 0, scrapOrder: null, scrapTask: null,
  variant: { id: "v1", sku: "MILK-1", template: { id: "p1", name: "Sữa tươi", imageUrl: null } },
  ...overrides,
});
const summary = { healthy: 1, warning: 0, unusable: 2, quarantined: 0, scrapped: 0, total: 2 };
const response = (lots: ExpiringLot[], focus?: ExpiringProductsResponse["focus"]): ExpiringProductsResponse => ({
  lots: [{ id: "p1", name: "Sữa tươi", imageUrl: null, skus: [{ id: "v1", sku: "MILK-1", lots }] }],
  total: 1, summary, ...(focus ? { focus } : {}),
});

const renderAt = (url: string) => render(<MemoryRouter initialEntries={[url]}><LotsPage /></MemoryRouter>);

beforeEach(() => mocks.scrap.getExpiringProducts.mockReset());

it("opens on the tab of the focused lot, opens the tree and marks the row", async () => {
  mocks.scrap.getExpiringProducts.mockResolvedValue(
    response([lot("li-1", "L-001", "UNUSABLE"), lot("li-2", "L-002", "UNUSABLE")], { lotItemId: "li-2", found: true, status: "UNUSABLE", page: 1, productId: "p1", skuId: "v1" }),
  );
  renderAt("/inventory/lots?focus=li-2");

  const row = await waitFor(() => {
    const element = document.getElementById("lot-row-li-2");
    expect(element).not.toBeNull();
    return element!;
  });
  expect(row).toHaveAttribute("aria-current", "true");
  expect(within(row).getByText("Từ cảnh báo")).toBeInTheDocument();
  expect(document.getElementById("lot-row-li-1")).not.toHaveAttribute("aria-current");
  expect(screen.getByText(/Lô L-002 \(SKU MILK-1\) được đánh dấu từ cảnh báo/)).toBeInTheDocument();

  // The first load names the lot; the tab it lands on is not asked for again.
  expect(mocks.scrap.getExpiringProducts).toHaveBeenCalledTimes(1);
  expect(mocks.scrap.getExpiringProducts).toHaveBeenCalledWith(expect.objectContaining({ focus: "li-2", status: undefined }));
});

it("explains a lot that has since been scrapped instead of hiding it", async () => {
  mocks.scrap.getExpiringProducts.mockResolvedValue(
    response([lot("li-3", "L-003", "SCRAPPED")], { lotItemId: "li-3", found: true, status: "SCRAPPED", page: 1, productId: "p1", skuId: "v1" }),
  );
  renderAt("/inventory/lots?focus=li-3");
  expect(await screen.findByText(/Lô này đã được hủy\./)).toBeInTheDocument();
});

it("falls back to the lots that need action when the focused lot no longer exists", async () => {
  mocks.scrap.getExpiringProducts.mockResolvedValue(response([lot("li-1", "L-001", "UNUSABLE")], { lotItemId: "gone", found: false }));
  renderAt("/inventory/lots?focus=gone");
  expect(await screen.findByText(/Không tìm thấy lô hàng được nhắc trong cảnh báo/)).toBeInTheDocument();
  expect(document.querySelector("[aria-current='true']")).toBeNull();
});

it("opens the usual healthy list when there is no focus", async () => {
  mocks.scrap.getExpiringProducts.mockResolvedValue(response([lot("li-1", "L-001", "HEALTHY", { daysUntilExpiry: 90 })]));
  renderAt("/inventory/lots");
  await screen.findByText("Sữa tươi");
  expect(mocks.scrap.getExpiringProducts).toHaveBeenCalledTimes(1);
  expect(mocks.scrap.getExpiringProducts).toHaveBeenCalledWith(expect.objectContaining({ status: "HEALTHY", focus: undefined }));
});

import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import type { LotHandling } from "@/types/scrap";

const perms = vi.hoisted(() => ({ allowed: new Set<string>(["inventory.scrap.create", "vendor_returns.create"]) }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: (key: string) => perms.allowed.has(key), isOwner: false }) }));
vi.mock("@/api/scrap", () => ({
  scrapApi: {
    quarantineHistory: vi.fn(async () => ({
      items: [{ id: "q1", quantity: 5, totalAfter: 5, note: null, reason: "DEFECTIVE", createdAt: "2026-12-06T04:00:00.000Z", createdBy: { id: "u1", fullName: "Lan" } }],
      returns: [{ id: "r1", returnId: "vr1", returnCode: "VRET-1", status: "COMPLETED", quantity: 50, supplier: { id: "s1", name: "NCC A" }, createdAt: "2026-12-06T02:00:00.000Z", createdBy: { id: "u2", fullName: "Tài" } }],
    })),
    lotHandling: vi.fn(),
    quarantineLot: vi.fn(),
  },
}));

const { LotHandlingActions, LotHandlingOverview } = await import("@/pages/inventory/scrap/components/lot-handling");

const handling = (over: Partial<LotHandling> = {}, ret: Partial<LotHandling["return"]> = {}): LotHandling => ({
  lotItemId: "li-1", today: "2026-12-06", daysToExpiry: 20, clearanceDays: 30, markDays: 40, markDate: "2026-11-11", markBy: "SUPPLIER",
  stage: "AT_MARK", stock: 25, quarantined: 5, defective: 5, returned: { quantity: 50, slips: 1, lastAt: "2026-12-06T02:00:00.000Z" },
  quarantine: "PARTIAL", handling: "RETURN", nextAction: "RETURN",
  return: {
    status: "ELIGIBLE", source: "POLICY", supplier: { id: "s1", name: "NCC A" }, supplierFrom: "CATALOG", receipt: null, refundPct: 50,
    minDaysLeft: 14, maxDaysLeft: 40, windowStated: true, opensOn: "2026-11-11", deadline: "2026-12-07", minOrderQty: null, orderedQty: null,
    cap: null, returnableQty: 20, ...ret,
  },
  ...over,
} as LotHandling);
const lot = { id: "li-1", lotId: "lot-1", lotNumber: "L2", sku: "SRM-1" };
const wrap = (node: React.ReactNode) => render(<MemoryRouter>{node}</MemoryRouter>);

describe("handling a lot at its mark", () => {
  it("offers both the return slip and quarantine, so the goods decide", () => {
    wrap(<LotHandlingActions handling={handling()} lot={lot} />);
    expect(screen.getByRole("link", { name: "Lập phiếu trả NCC" }).getAttribute("href")).toBe("/purchases/returns?lotItemId=li-1");
    fireEvent.click(screen.getByRole("button", { name: "Cách ly thêm" }));
    expect(screen.getByRole("dialog", { name: "Cách ly lô L2 · SRM-1" })).toBeTruthy();
  });

  it("offers only what is possible and allowed, or the fallback", () => {
    const { unmount } = wrap(<LotHandlingActions handling={handling({}, { status: "WINDOW_PASSED", returnableQty: 0 })} lot={lot} />);
    expect(screen.queryByRole("link", { name: "Lập phiếu trả NCC" })).toBeNull();
    expect(screen.getByRole("button", { name: "Cách ly thêm" })).toBeTruthy();
    unmount();
    perms.allowed = new Set();
    wrap(<LotHandlingActions fallback={<span>Xem lô hàng</span>} handling={handling()} lot={lot} />);
    expect(screen.getByText("Xem lô hàng")).toBeTruthy();
    perms.allowed = new Set(["inventory.scrap.create", "vendor_returns.create"]);
  });

  it("shows what went back, what is quarantined and what is left, with the history of both", async () => {
    wrap(<LotHandlingOverview handling={handling()} lotId="lot-1" lotItemId="li-1" />);
    const tile = (label: string) => screen.getByText(label).parentElement?.textContent;
    expect(tile("Đã trả NCC")).toBe("Đã trả NCC501 phiếu");
    expect(tile("Còn lại của lô")).toBe("Còn lại của lô25");
    expect(tile("Đã cách ly")).toBe("Đã cách ly5trong đó 5 lỗi");
    expect(tile("Còn trên kệ")).toBe("Còn trên kệ20");
    expect(tile("Còn trả NCC được")).toBe("Còn trả NCC được20");
    expect(await screen.findByText("trả NCC 50")).toBeTruthy();
    expect(screen.getByText("cách ly 5")).toBeTruthy();
  });
});

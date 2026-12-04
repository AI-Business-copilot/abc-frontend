import type { ReactNode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { LotOutcome, LotScenario, LotSimulation } from "@/api/profit-simulation";
import {
  DEFAULT_HANDLING, NO_HANDLING, bestStart, breakdown, clearanceLinkFor, clearanceSellShare, parseRefund, pickBest, promotionLinkFor, riskOf, rowsFor,
} from "@/pages/ai-insights/simulation/lot-model";
import { LotSimulation as LotSimulationView } from "@/pages/ai-insights/simulation/lot-simulation";

const mocks = vi.hoisted(() => ({ getLotSimulation: vi.fn() }));
vi.mock("@/api/profit-simulation", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/api/profit-simulation")>()), getLotSimulation: mocks.getLotSimulation }));
// The chart library draws nothing in the test environment; the figures are what matter here.
vi.mock("@/pages/ai-insights/simulation/lot-chart", () => ({ LotProfitChart: ({ ariaLabel }: { ariaLabel: string }) => <div aria-label={ariaLabel} role="img" /> }));
vi.mock("@/components/layout/app-layout", () => ({ AppLayout: ({ children }: { children: ReactNode }) => <>{children}</> }));

type Ready = Extract<LotSimulation, { status: "READY" }>;
const outcome = (full: number, discounted: number, leftover: number): LotOutcome => ({ fullPriceUnits: full, discountedUnits: discounted, leftover });
const scenario = (discountPercent: number, startDay: number, mid: LotOutcome, low = mid, high = mid): LotScenario => ({
  id: `d${discountPercent}-s${startDay}`, discountPercent, startDay, windowDays: 10 - startDay + 1, extrapolated: false, low, mid, high,
});
// A lot of 30 at price 100 and cost 60, expiring in 20 days, with the handling mark 10 days before expiry (day 10 from tomorrow).
const lot = { id: "lot-1", lotNumber: "L1", expirationDate: "2026-12-24", daysToExpiry: 20, quantity: 30, variantId: "v1", sku: "KEM-1", productName: "Kem dưỡng", unitPrice: "100", unitCost: "60", earlierLots: [] };
const phases = { thresholds: { planDays: 180, discountDays: 90, clearanceDays: 10, custom: false }, markDay: 10, markDate: "2026-12-14" };
const sim = (overrides: Partial<Ready> = {}): Ready => ({
  status: "READY", today: "2026-12-04", lot, responsive: true, model: { name: "LIGHTGBM_V2", selectionReason: "MODEL", clipped: false }, baselinePerDay: 1,
  ...phases,
  baseline: scenario(0, 1, outcome(10, 0, 20)),
  noPromotion: scenario(0, 1, outcome(5, 0, 25)),
  scenarios: [
    scenario(20, 1, outcome(0, 20, 10), outcome(0, 15, 15), outcome(0, 25, 5)),
    scenario(40, 1, outcome(0, 25, 5), outcome(0, 20, 10), outcome(0, 30, 0)),
    scenario(20, 7, outcome(2, 6, 22)),
  ],
  startDays: [{ startDay: 1, date: "2026-12-05", windowDays: 10 }, { startDay: 7, date: "2026-12-11", windowDays: 4 }],
  ...overrides,
});
const money = { price: 100, cost: 60, quantity: 30 };

describe("lot profit in two phases", () => {
  it("adds the promotion and the deep clearance as in the owner's example: 20% off on 20 sold, 80% off on 8 of the 10 left", () => {
    const b = breakdown(outcome(0, 20, 10), 20, money, DEFAULT_HANDLING);
    expect([b.promotionDiscount, b.clearanceDiscount, b.discountGiven]).toEqual([400, 640, 1040]);
    expect([b.revenue, b.profit, b.destroyedUnits]).toEqual([1760, -40, 2]);
  });

  it("sells a little more of the leftover when the clearance is deeper, but never all of it", () => {
    expect(clearanceSellShare(80)).toBe(0.8);
    expect(clearanceSellShare(60)).toBeLessThan(clearanceSellShare(80));
    expect(clearanceSellShare(80) - clearanceSellShare(60)).toBeLessThan(0.1);
    expect(clearanceSellShare(100)).toBeLessThan(1);
    const deeper = breakdown(outcome(0, 20, 10), 20, money, { method: "CLEARANCE", deepDiscountPct: 90 });
    const lighter = breakdown(outcome(0, 20, 10), 20, money, { method: "CLEARANCE", deepDiscountPct: 60 });
    expect(deeper.clearanceUnits).toBeGreaterThan(lighter.clearanceUnits);
    expect(lighter.clearanceUnits).toBeCloseTo(7.4);
  });

  it("returns all of the leftover to the supplier for a share of its cost, or destroys it when nothing is done", () => {
    const returned = breakdown(outcome(0, 20, 10), 20, money, { method: "RETURN", refundPct: 50 });
    expect([returned.refund, returned.profit, returned.destroyedUnits]).toEqual([300, 100, 0]);
    const nothing = breakdown(outcome(0, 20, 10), 20, money, NO_HANDLING);
    expect([nothing.destroyedUnits, nothing.profit]).toEqual([10, -200]);
  });

  it("rates the risk of destroyed goods by the share of the lot", () => {
    expect([riskOf(0), riskOf(0.05), riskOf(0.1), riskOf(0.2), riskOf(0.21)]).toEqual(["LOW", "LOW", "MEDIUM", "MEDIUM", "HIGH"]);
  });

  it("accepts a refund from 0 to 100", () => {
    expect(parseRefund("50")).toEqual({ ok: true, value: 50 });
    expect(parseRefund("120")).toMatchObject({ ok: false });
    expect(parseRefund("abc")).toMatchObject({ ok: false });
  });
});

describe("lot recommendation", () => {
  it("compares doing nothing, no discount and each discount, and picks the best by expected profit", () => {
    const rows = rowsFor(sim(), 1, DEFAULT_HANDLING);
    expect(rows.nothing.profit.mid).toBe(-800);
    expect(rows.handleOnly.profit.mid).toBeCloseTo(-900);
    expect(rows.discounts.map((row) => [row.scenario.discountPercent, row.profit.mid])).toEqual([[20, -40], [40, -220]]);
    const pick = pickBest(rows, true);
    expect(pick.row.scenario.discountPercent).toBe(20);
    expect(pick.beatsNothing).toBe(true);
    expect(pickBest(rows, false).row.kind).toBe("HANDLE_ONLY");
  });

  it("handles the whole lot now when it is already past the mark", () => {
    const rows = rowsFor(sim({ noPromotion: null, scenarios: [], startDays: [], markDay: 0 }), 1, DEFAULT_HANDLING);
    expect(rows.handleOnly).toMatchObject({ kind: "HANDLE_NOW" });
    expect(rows.handleOnly.mid.leftover).toBe(30);
    expect(rows.discounts).toEqual([]);
  });

  it("chooses the start day that leaves the best result, and the links open the promotions for the promotion phase and for the clearance", () => {
    const data = sim();
    expect(bestStart(data, DEFAULT_HANDLING)).toBe(1);
    const promotion = new URL(promotionLinkFor(data, data.scenarios[0]), "http://x");
    expect(Object.fromEntries(promotion.searchParams)).toMatchObject({ new: "1", scope: "LOT", lot: "lot-1", value: "20", from: "2026-12-05", to: "2026-12-14" });
    expect(promotion.searchParams.get("name")).toBe("Giảm 20% lô L1 Kem dưỡng");
    const clearance = new URL(clearanceLinkFor(data, 80), "http://x");
    expect(Object.fromEntries(clearance.searchParams)).toMatchObject({ scope: "LOT", lot: "lot-1", value: "80", from: "2026-12-15", to: "2026-12-24" });
  });
});

describe("lot simulation screen", () => {
  beforeEach(() => mocks.getLotSimulation.mockReset());
  const renderView = () => render(<MemoryRouter><LotSimulationView lotItemId="lot-1" /></MemoryRouter>);
  const result = () => within(screen.getByRole("region", { name: "Kết quả dự kiến" }));

  it("walks through the lot, the two phases, the discount to choose, how to clear what is left, and the result", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim());
    renderView();
    expect(await screen.findByText(/Kem dưỡng · Lô L1/)).toBeInTheDocument();
    expect(screen.getByText(/Còn 10 ngày/)).toBeInTheDocument();
    expect(screen.getByText(/Còn khoảng 20 sản phẩm hết hạn: lỗ khoảng 800 ₫/)).toBeInTheDocument();
    const phasesList = within(screen.getByRole("list", { name: "Hai giai đoạn" }));
    expect(phasesList.getByText(/từ 05\/12 đến 14\/12/)).toBeInTheDocument();
    expect(phasesList.getByText(/từ 15\/12 đến hết hạn 24\/12/)).toBeInTheDocument();

    const step1 = within(screen.getByRole("region", { name: "Bước 1: giảm giá" }));
    expect(step1.getAllByRole("radio").map((radio) => radio.closest("label")?.textContent)).toEqual(["Không giảm giá", "Giảm 20%", "Giảm 40%"]);
    expect(step1.getByRole("radio", { name: "Giảm 20%" })).toBeChecked();
    expect(step1.getByText("Gợi ý")).toBeInTheDocument();

    const step2 = within(screen.getByRole("region", { name: "Bước 2: xử lý" }));
    expect(step2.getByText(/đến mốc xử lý \(14\/12\) còn khoảng 10 sản phẩm/)).toBeInTheDocument();
    expect(step2.getByText(/Giảm 80% dự kiến bán khoảng 8\/10 sản phẩm/)).toBeInTheDocument();
    expect(step2.queryByText(/nội bộ/i)).not.toBeInTheDocument();

    expect(result().getByText(/lỗ khoảng 40 ₫ thay vì lỗ khoảng 800 ₫ khi không làm gì/)).toBeInTheDocument();
    const plan = within(result().getByRole("list", { name: "Kế hoạch" }));
    expect(plan.getByText(/giảm 20%, dự kiến bán khoảng 20 sản phẩm/)).toBeInTheDocument();
    expect(plan.getByText(/xả rẻ giảm 80%, dự kiến bán khoảng 8 sản phẩm, hủy 2/)).toBeInTheDocument();
    expect(result().getByRole("link", { name: "Tạo khuyến mãi giảm 20% cho lô" })).toHaveAttribute("href", expect.stringContaining("scope=LOT&lot=lot-1&value=20"));
    expect(result().queryByRole("link", { name: /xả rẻ/ })).not.toBeInTheDocument();
    expect(result().getByText(/Số hàng còn lại ở mốc xử lý mới chỉ là dự kiến\. Đến 14\/12 \(còn 10 ngày\).*tạo khuyến mãi xả rẻ theo số tồn thật/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Gợi ý giảm 20%/ })).toBeInTheDocument();
  });

  it("follows the sum step by step, with the promotion and the clearance discounts added", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim());
    renderView();
    const details = within((await screen.findByText("Xem cách tính")).closest("details") as HTMLElement);
    expect(details.getByText(/Khuyến mãi giảm 20% đến mốc xử lý/)).toBeInTheDocument();
    expect(details.getByText(/Xả rẻ giảm 80%/)).toBeInTheDocument();
    expect(details.getByText("1.760 ₫")).toBeInTheDocument();
    expect(details.getByText("1.040 ₫")).toBeInTheDocument();
    expect(details.getByText("-40 ₫")).toBeInTheDocument();
  });

  it("changes the leftover and the result when another discount is chosen in step 1", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim());
    renderView();
    fireEvent.click(await screen.findByRole("radio", { name: "Giảm 40%" }));
    expect(within(screen.getByRole("region", { name: "Bước 2: xử lý" })).getByText(/đến mốc xử lý \(14\/12\) còn khoảng 5 sản phẩm/)).toBeInTheDocument();
    expect(result().getByText(/giảm 40%, dự kiến bán khoảng 25 sản phẩm/)).toBeInTheDocument();
    expect(result().getByRole("link", { name: "Tạo khuyến mãi giảm 40% cho lô" })).toBeInTheDocument();
  });

  it("sells a little more when the clearance goes deeper", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim());
    renderView();
    const step2 = within(await screen.findByRole("region", { name: "Bước 2: xử lý" }));
    fireEvent.click(step2.getByRole("button", { name: "Giảm 60%" }));
    expect(step2.getByText(/Giảm 60% dự kiến bán khoảng 7\/10 sản phẩm/)).toBeInTheDocument();
    expect(result().getByText(/xả rẻ giảm 60%, dự kiến bán khoảng 7 sản phẩm/)).toBeInTheDocument();
  });

  it("returns the leftover to the supplier instead, and asks for a valid refund instead of a result when it is wrong", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim());
    renderView();
    const step2 = within(await screen.findByRole("region", { name: "Bước 2: xử lý" }));
    fireEvent.click(step2.getByRole("radio", { name: /^Trả nhà cung cấp/ }));
    expect(result().getByText(/lãi khoảng 100 ₫ thay vì lỗ khoảng 800 ₫/)).toBeInTheDocument();
    expect(result().getByText(/trả 10 sản phẩm cho nhà cung cấp, hoàn 300 ₫/)).toBeInTheDocument();
    // The slip is made at the handling mark, when the real stock is known, so nothing to open yet.
    expect(result().queryByRole("link", { name: "Lập phiếu trả nhà cung cấp" })).not.toBeInTheDocument();
    expect(result().getByText(/lập phiếu trả nhà cung cấp theo số tồn thật/)).toBeInTheDocument();
    fireEvent.change(step2.getByLabelText("Nhà cung cấp hoàn bao nhiêu % giá vốn"), { target: { value: "150" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Nhập tỷ lệ hoàn từ 0 đến 100.");
    expect(screen.queryByRole("region", { name: "Kết quả dự kiến" })).not.toBeInTheDocument();
  });

  it("lets the owner start the discount later", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim());
    renderView();
    fireEvent.change(await screen.findByLabelText("Bắt đầu giảm giá"), { target: { value: "7" } });
    expect(within(screen.getByRole("region", { name: "Bước 1: giảm giá" })).getAllByRole("radio")).toHaveLength(2);
  });

  it("only offers the handling for a lot past the mark", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim({ noPromotion: null, scenarios: [], startDays: [], markDay: 0, markDate: "2026-12-04", lot: { ...lot, daysToExpiry: 6 }, baseline: scenario(0, 1, outcome(6, 0, 24)) }));
    renderView();
    expect(await screen.findByText(/Lô đã qua mốc xử lý \(còn 6 ngày\)/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Bước 1: giảm giá" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Bước 1: xử lý" })).getByText(/Còn 30 sản phẩm, đã qua mốc xử lý/)).toBeInTheDocument();
    expect(result().queryByRole("link", { name: /Tạo khuyến mãi giảm \d+% cho lô/ })).not.toBeInTheDocument();
    expect(result().getByRole("link", { name: /Tạo khuyến mãi xả rẻ giảm 80%/ })).toHaveAttribute("href", expect.stringContaining("value=80&from=2026-12-05&to=2026-12-24"));
    // At the mark the stock is real, so the owner can make the return slip, filled in from the lot and the refund typed.
    fireEvent.click(within(screen.getByRole("region", { name: "Bước 1: xử lý" })).getByRole("radio", { name: /^Trả nhà cung cấp/ }));
    expect(result().getByRole("link", { name: "Lập phiếu trả nhà cung cấp" })).toHaveAttribute("href", "/purchases/returns?lotItemId=lot-1&refundPct=50");
    expect(result().queryByText(/mới chỉ là dự kiến/)).not.toBeInTheDocument();
  });

  it("does not advise a discount when the model does not lift sales", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim({ responsive: false }));
    renderView();
    expect(await screen.findByText(/Chưa ước lượng được mức bán tăng thêm khi giảm giá/)).toBeInTheDocument();
    const step1 = within(screen.getByRole("region", { name: "Bước 1: giảm giá" }));
    expect(step1.getByRole("radio", { name: "Không giảm giá" })).toBeChecked();
    expect(step1.queryByText("Gợi ý")).not.toBeInTheDocument();
  });

  it("says no handling is needed when the lot sells out before expiry", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim({ baseline: scenario(0, 1, outcome(30, 0, 0)), noPromotion: scenario(0, 1, outcome(30, 0, 0)), scenarios: [scenario(20, 1, outcome(0, 30, 0))] }));
    renderView();
    expect(await screen.findByText(/dự kiến bán hết trước hạn ở tốc độ hiện tại nên chưa cần khuyến mãi/)).toBeInTheDocument();
    expect(screen.getByText(/dự kiến không còn hàng, nên không cần xử lý thêm/)).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /^Xả rẻ/ })).not.toBeInTheDocument();
  });

  it("explains why a lot cannot be simulated and still shows the earlier lots and the owner's own threshold", async () => {
    mocks.getLotSimulation.mockResolvedValue({
      status: "UNAVAILABLE", reason: "Dự báo chưa sẵn sàng.", today: "2026-12-04", ...phases, thresholds: { ...phases.thresholds, custom: true },
      lot: { ...lot, earlierLots: [{ lotNumber: "L0", expirationDate: "2026-12-10", quantity: 12 }] },
    });
    renderView();
    expect(await screen.findByText("Dự báo chưa sẵn sàng.")).toBeInTheDocument();
    expect(screen.getByText(/còn 1 lô hết hạn sớm hơn \(L0: 12 sản phẩm, hạn 10\/12\)/)).toBeInTheDocument();
    expect(screen.getByText(/mốc riêng của sản phẩm/)).toBeInTheDocument();
  });
});

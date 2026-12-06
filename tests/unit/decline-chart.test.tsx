import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Insight, PromotionNote, SalesHistory } from "@/api/ai-insights";
import { DeclineChart } from "@/pages/ai-insights/charts/decline-chart";
import { buildDeclineChart } from "@/pages/ai-insights/charts/decline-chart-data";
import { declineEvidence } from "@/pages/ai-insights/today/decline-evidence";

const dayOf = (index: number) => new Date(Date.parse("2026-10-04T00:00:00Z") + index * 86_400_000).toISOString().slice(0, 10);
/** 60 days ending 2026-12-02: 14 days at 3 (42) before 14 days that sell 20; the last two days are out of stock. */
const history = (overrides: Partial<SalesHistory> = {}): SalesHistory => ({
  asOf: "2026-12-02", stockAvailable: 0, ageDays: 120, daysSinceLastSale: 2, incoming: [], promotions: [],
  days: Array.from({ length: 60 }, (_, index) => {
    const recent = index - 46;
    const units = index < 32 ? 1 : index < 46 ? 3 : recent < 8 ? 2 : recent < 12 ? 1 : 0;
    return { day: dayOf(index), units, outOfStock: index >= 58 };
  }),
  ...overrides,
});
const calm = () => history({ stockAvailable: 8, days: history().days.map((day) => ({ ...day, outOfStock: false })) });
const promotion = (overrides: Partial<PromotionNote> = {}): PromotionNote => ({
  id: "p", name: "Sale cuối tuần", discountType: "PERCENTAGE", discountValue: 15, scope: "STORE", categoryNames: [], productCount: 0,
  startsOn: "2026-11-07", endsOn: "2026-11-10", state: "ENDED", usageLimitReached: false, lotItemId: null, ...overrides,
});
const finding = (metrics: Record<string, unknown> = {}): Insight => ({
  id: "d", type: "DECLINING_SALES", severity: "HIGH", current: true, reasonCode: "SALES_DROP", suggestedAction: "INVESTIGATE",
  metrics: { periodDays: 14, recentUnits: 20, previousUnits: 42, dropPct: 52.4, stockAvailable: 0, possibleStockoutBias: false, ...metrics },
  valueAtRisk: null, priorityScore: 70, hiddenUntil: null, hideId: null, firstDetectedAt: "2026-11-29T00:00:00Z", lastDetectedAt: "2026-11-30T00:00:00Z",
  variantId: "v1", sku: "S1", productName: "Áo thử", category: null, lotItemId: null, lotNumber: null, expirationDate: null, supply: null,
});
const evidenceOf = (h: SalesHistory | null, metrics: Record<string, unknown> = {}, stored = { recentUnits: 20, previousUnits: 42 }) =>
  declineEvidence(finding(metrics), h, buildDeclineChart(h, 14, stored));

describe("buildDeclineChart", () => {
  it("splits the last two periods and gives each its total, pace and days without stock", () => {
    const model = buildDeclineChart(history(), 14)!;
    expect(model.rows).toHaveLength(28);
    expect(model.previous).toMatchObject({ from: "2026-11-05", to: "2026-11-18", units: 42, perDay: 3, outOfStockDays: 0 });
    expect(model.recent).toMatchObject({ from: "2026-11-19", to: "2026-12-02", units: 20, outOfStockDays: 2 });
    expect(model.recent.perDay).toBeCloseTo(20 / 14);
    expect(model.dropPct).toBe(52.4);
    expect(model.rows.filter((row) => row.period === "recent")).toHaveLength(14);
    expect(model.outOfStockRuns).toEqual([{ from: "01/12", to: "02/12" }]);
    expect(model.differsFromAlert).toBe(false);
  });

  it("matches the alert's own numbers when the alert is up to date, and says when the sales read now differ", () => {
    expect(buildDeclineChart(history(), 14, { recentUnits: 20, previousUnits: 42 })!.differsFromAlert).toBe(false);
    expect(buildDeclineChart(history(), 14, { recentUnits: 25, previousUnits: 42 })!.differsFromAlert).toBe(true);
    expect(buildDeclineChart(history(), 14, { recentUnits: null, previousUnits: null })!.differsFromAlert).toBe(false);
  });

  it("uses periods up to the whole window, and has nothing to draw without enough days", () => {
    expect(buildDeclineChart(history(), 30)!.rows).toHaveLength(60);
    expect(buildDeclineChart(history(), 31)).toBeNull();
    expect(buildDeclineChart(history({ days: history().days.slice(-20) }), 14)).toBeNull();
    expect(buildDeclineChart(null, 14)).toBeNull();
    expect(buildDeclineChart(history(), null)).toBeNull();
  });

  it("finds each run of days without stock and has no drop when the earlier period sold nothing", () => {
    const days = history().days.map((day, index) => ({ ...day, outOfStock: [40, 41, 50, 58, 59].includes(index), units: index >= 32 && index < 46 ? 0 : day.units }));
    const model = buildDeclineChart(history({ days }), 14)!;
    expect(model.outOfStockRuns).toEqual([{ from: "13/11", to: "14/11" }, { from: "23/11", to: "23/11" }, { from: "01/12", to: "02/12" }]);
    expect(model.dropPct).toBeNull();
  });
});

describe("declineEvidence: the two periods and running out of stock", () => {
  it("gives three cards and points at running out of stock when the product was out in the latest period", () => {
    const { cards, guidance, stockMayExplain } = evidenceOf(history());
    expect(cards.map((card) => card.title)).toEqual(["Hai kỳ so sánh", "Có hết hàng không?", "Đợt khuyến mãi vừa kết thúc?"]);
    expect(cards[0].headline).toBe("Kỳ này 20 · Kỳ trước 42");
    expect(cards[0].badge).toEqual({ label: "Khớp cảnh báo", tone: "good" });
    expect(cards[1].headline).toBe("Hết hàng 2/14 ngày kỳ này");
    expect(cards[1].badge.label).toBe("Có thể ảnh hưởng");
    expect(stockMayExplain).toBe(true);
    expect(guidance.join(" ")).toMatch(/Nếu số bán giảm vì hết hàng/);
  });

  it("says nothing explains the drop when neither stock nor a promotion that ended shifted the sales", () => {
    const { cards, guidance, stockMayExplain } = evidenceOf(calm(), { stockAvailable: 8 });
    expect(cards[1].badge).toEqual({ label: "Không thấy", tone: "good" });
    expect(cards[2].headline).toBe("Không thấy đợt khuyến mãi nào vừa kết thúc");
    expect(cards[2].badge).toEqual({ label: "Không thấy", tone: "good" });
    expect(stockMayExplain).toBe(false);
    expect(guidance).toEqual(["Không thấy hết hàng hay khuyến mãi vừa kết thúc làm lệch số bán: nên xem lại giá, đối thủ, mùa vụ và vị trí trưng bày."]);
  });

  it("notes when the sales read now differ from the alert", () => {
    const { cards } = evidenceOf(history(), {}, { recentUnits: 25, previousUnits: 42 });
    expect(cards[0].badge.label).toBe("Khác lần phân tích");
    expect(cards[0].lines.at(-1)).toMatch(/hãy phân tích lại/);
  });

  it("falls back to the numbers stored in the alert when the daily sales cannot be read", () => {
    const { cards, guidance } = declineEvidence(finding({ possibleStockoutBias: true }), null, null);
    expect(cards[0].headline).toBe("Kỳ này 20 · Kỳ trước 42");
    expect(cards[0].badge).toEqual({ label: "Có thể đã cũ", tone: "limited" });
    expect(cards[1].badge.label).toBe("Có thể ảnh hưởng");
    expect(cards[2].badge).toEqual({ label: "Chưa rõ", tone: "missing" });
    expect(guidance.at(-1)).toMatch(/phân tích bán hàng/);
    expect(declineEvidence(finding({ recentUnits: null, previousUnits: null, periodDays: null }), null, null).cards[0].headline).toBe("Chưa rõ số bán hai kỳ");
  });
});

describe("declineEvidence: promotions", () => {
  const withPromotions = (promotions: PromotionNote[] | null) => ({ ...calm(), promotions });

  it("names a promotion that ended within the two periods, with its days and scope, as a possible reason", () => {
    const { cards, guidance } = evidenceOf(withPromotions([promotion()]), { stockAvailable: 8 });
    expect(cards[2].headline).toBe("1 đợt khuyến mãi vừa kết thúc");
    expect(cards[2].lines[0]).toBe("“Sale cuối tuần”: giảm 15%, toàn cửa hàng, từ 07/11 đến 10/11.");
    expect(cards[2].lines.at(-1)).toMatch(/số bán đang trở về mức thường/);
    expect(cards[2].badge).toEqual({ label: "Có thể là lý do", tone: "limited" });
    expect(guidance.join(" ")).toMatch(/Khuyến mãi vừa kết thúc: số bán có thể đang trở về mức bình thường/);
    expect(guidance.join(" ")).not.toMatch(/Không thấy hết hàng hay khuyến mãi/);
  });

  it("describes the scope of each promotion in plain words and says when one stopped because its limit was used up", () => {
    const lines = evidenceOf(withPromotions([
      promotion({ id: "a", name: "Áo mùa đông", scope: "CATEGORY", categoryNames: ["Áo", "Áo khoác"], discountType: "FIXED_AMOUNT", discountValue: 20000, endsOn: "2026-11-30", usageLimitReached: true }),
      promotion({ id: "b", name: "Hàng mới", scope: "PRODUCT", productCount: 3, endsOn: "2026-11-20" }),
      promotion({ id: "c", name: "Riêng", scope: "PRODUCT", productCount: 1, endsOn: "2026-11-12" }),
      promotion({ id: "d", name: "Thêm", endsOn: "2026-11-08" }),
    ]), { stockAvailable: 8 }).cards[2].lines;
    expect(lines[0]).toBe("“Áo mùa đông”: giảm 20.000 ₫, nhóm hàng Áo, Áo khoác, từ 07/11 đến 30/11 (đã hết lượt dùng).");
    expect(lines[1]).toBe("“Hàng mới”: giảm 15%, sản phẩm này và 2 sản phẩm khác, từ 07/11 đến 20/11.");
    expect(lines[2]).toBe("“Riêng”: giảm 15%, riêng sản phẩm này, từ 07/11 đến 12/11.");
    expect(lines[3]).toBe("Và 1 đợt khác.");
  });

  it("ignores promotions that ended before the two periods, are running or are still to come", () => {
    const { cards } = evidenceOf(withPromotions([
      promotion({ id: "old", startsOn: "2026-09-01", endsOn: "2026-09-10" }),
      promotion({ id: "now", state: "ACTIVE", startsOn: "2026-11-25", endsOn: "2026-12-10" }),
      promotion({ id: "soon", state: "UPCOMING", startsOn: "2026-12-10", endsOn: "2026-12-12" }),
    ]), { stockAvailable: 8 });
    expect(cards[2].headline).toBe("Không thấy đợt khuyến mãi nào vừa kết thúc");
  });

  it("is marked unknown when the promotions could not be read, and says nothing about them", () => {
    const evidence = evidenceOf(withPromotions(null), { stockAvailable: 8 });
    expect(evidence.cards[2].badge).toEqual({ label: "Chưa rõ", tone: "missing" });
    expect(evidence.promotionHint).toBeNull();
    expect(evidence.canSuggestPromotion).toBe(false);
  });

  it("suggests a promotion only when none is running or coming and the product is in stock and did not just run out", () => {
    expect(evidenceOf(withPromotions([]), { stockAvailable: 8 }).promotionHint).toBe("Hiện chưa có khuyến mãi cho sản phẩm này. Có thể cân nhắc tạo khuyến mãi để bán nhiều hơn.");
    expect(evidenceOf(withPromotions([]), { stockAvailable: 8 }).canSuggestPromotion).toBe(true);
    expect(evidenceOf(withPromotions([promotion()]), { stockAvailable: 8 }).canSuggestPromotion).toBe(true);
    // out of stock now, or ran out in the latest period: a promotion would not help
    expect(evidenceOf({ ...history(), promotions: [] }).canSuggestPromotion).toBe(false);
    expect(evidenceOf({ ...calm(), stockAvailable: 0, promotions: [] }).canSuggestPromotion).toBe(false);
  });

  it("only reports a promotion that is running or coming, and does not suggest another", () => {
    const running = evidenceOf(withPromotions([promotion({ name: "Áo mùa đông", state: "ACTIVE", startsOn: "2026-11-25", endsOn: "2026-12-10" })]), { stockAvailable: 8 });
    expect(running.promotionHint).toBe("Đang có khuyến mãi “Áo mùa đông” đến 10/12.");
    expect(running.canSuggestPromotion).toBe(false);
    const coming = evidenceOf(withPromotions([promotion({ name: "Sản phẩm mới", state: "UPCOMING", startsOn: "2026-12-10", endsOn: "2026-12-12" })]), { stockAvailable: 8 });
    expect(coming.promotionHint).toBe("Sắp có khuyến mãi “Sản phẩm mới” từ 10/12.");
    expect(coming.canSuggestPromotion).toBe(false);
  });
});

describe("DeclineChart", () => {
  it("draws the two periods with an accessible description and only the legend entries it shows", () => {
    render(<DeclineChart model={buildDeclineChart(history(), 14)!} />);
    expect(screen.getByRole("img", { name: /Kỳ trước \(05\/11–18\/11\) bán 42\. Kỳ này \(19\/11–02\/12\) bán 20, giảm 52,4%\./ })).toBeInTheDocument();
    expect(screen.getByText("Kỳ trước: 42 (~3/ngày)")).toBeInTheDocument();
    expect(screen.getByText("Ngày hết hàng")).toBeInTheDocument();
    expect(screen.queryByText(/giảm giá/i)).not.toBeInTheDocument();
    const { container } = render(<DeclineChart model={buildDeclineChart(calm(), 14)!} />);
    expect(container.querySelector("figcaption")!.textContent).not.toMatch(/Ngày hết hàng/);
  });
});

import { describe, expect, it } from "vitest";

import type { ForecastDetail, ForecastFactorEstimate, ForecastFactors } from "@/api/ai-insights";
import { factorRows, type FactorRow } from "@/pages/ai-insights/replenishment/forecast-factors";
import {
  changeWord, errorPair, lossPair, purposeSummary, relativeWord, snapshotNote, statusFilters, trackedDetail, trackedGroups, trackedItem, trackedPurposes, VERSUS_B_NOTE,
} from "@/pages/ai-insights/today/tracked-factors";
import { trackedStatus, trackedStatusLabel } from "@/pages/ai-insights/today/tracked-status";

type Details = NonNullable<ForecastDetail["forecast"]["details"]>;
const forecast = (details: Partial<Details> | null, more: Partial<ForecastDetail> = {}): ForecastDetail => ({
  asOf: "2026-12-02", stale: false, status: "OK",
  forecast: {
    model: "LIGHTGBM_V2", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 60, dailyRates: Array(28).fill(3),
    details: details ? ({ quantiles: null, drivers: [], events: [], selectionReason: "MODEL", warnings: [], ...details } as Details) : undefined,
  },
  history: [], ...more,
} as ForecastDetail);

const estimate = (overrides: Partial<ForecastFactorEstimate>): ForecastFactorEstimate => ({
  key: "EVENT", scope: "SHOP", segment: null, group: "shopping_day", phase: "BUILDUP", status: "READY", value: 1.517,
  evidence: { days: 244, occasions: 5, weeks: 0 }, required: { days: 20, occasions: 2, weeks: 0 }, check: { before: 0.5, after: 0.437, days: 60 }, ...overrides,
} as ForecastFactorEstimate);
const factorsOf = (list: ForecastFactorEstimate[], more: Partial<ForecastFactors> = {}): ForecastFactors => ({ measuredAt: "2026-12-28", days: 900, products: 30, factors: list, ...more });
const itemOf = (factor: ForecastFactorEstimate, detail: ForecastDetail | null = null) => {
  const key = factor.key === "EVENT" || factor.key === "PROMO_EVENT" ? `${factor.key}-${factor.group}-${factor.phase}` : factor.key;
  // A segment's estimate is the product's only when the product is in that segment.
  const behaviour = factor.segment ? { v: { [factor.segment.split(":")[0]]: { segment: factor.segment, source: "CATEGORY", reaction: null, lift: null, occasions: 0 } } as never } : undefined;
  const row = factorRows(factorsOf([factor], behaviour ? { behaviour } : {}), undefined, "v").find((entry) => entry.key === key)!;
  return trackedItem(row, detail);
};
const detailOf = (factor: ForecastFactorEstimate, detail: ForecastDetail | null = null) => trackedDetail(itemOf(factor, detail), detail, false);

describe("block C's numbers, against the thresholds they are read by", () => {
  it("never shows a relative change that contradicts the verdict beside it", () => {
    expect(relativeWord(-0.126, 0.05)).toBe("khoảng 12,6%");
    // Under 5% but one decimal would say 5%; over it but would say 5%; exactly 5% (the strict rule fails it).
    expect(relativeWord(-0.0497, 0.05)).toBe("dưới 5%");
    expect(relativeWord(-0.0503, 0.05)).toBe("hơn 5%");
    expect(relativeWord(-0.05, 0.05)).toBe("5%");
    expect(relativeWord(-0.0496, 0.01)).toBe("khoảng 5%");
    // Above 0 but under what one decimal shows; a rise is never read against the threshold.
    expect(relativeWord(0.0004, 0.05)).toBe("dưới 0,1%");
    expect(relativeWord(-0.0004, 0.01)).toBe("dưới 0,1%");
    expect(relativeWord(0.0497, 0.05)).toBe("khoảng 5%");
    expect(relativeWord(-0.00996, 0.01)).toBe("dưới 1%");
    expect(relativeWord(-0.01004, 0.01)).toBe("hơn 1%");
  });

  it("shows two errors apart when they differ, and says so when they still look the same", () => {
    expect(errorPair(0.35, 0.352)).toEqual({ before: "35%", after: "35,2%", note: null });
    expect(errorPair(0.3501, 0.3504)).toEqual({ before: "35,01%", after: "35,04%", note: null });
    expect(errorPair(0.35001, 0.35002)).toEqual({ before: "35%", after: "35%", note: "Hai mức sai số hiển thị bằng nhau sau khi làm tròn." });
    expect(errorPair(0.355, 0.355).note).toBeNull();
    // The range's loss is a number, not a share.
    expect(lossPair(0.484, 0.488)).toEqual({ before: "0,484", after: "0,488", note: null });
    expect(lossPair(0.4841, 0.4844)).toEqual({ before: "0,4841", after: "0,4844", note: null });
  });

  it("names a multiplier's change from the raw value, never 5% for one under it", () => {
    expect(changeWord(1.517)).toBe("Tăng 51,7%");
    expect(changeWord(0.974)).toBe("Giảm 2,6%");
    expect(changeWord(0.9504)).toBe("Giảm dưới 5%");
    expect(changeWord(0.95)).toBe("Giảm 5%");
    expect(changeWord(1.0004)).toBe("Không đổi");
  });
});

describe("block C's states", () => {
  const level = (reason: string | null): FactorRow => ({ key: "LEVEL", label: "Tự điều chỉnh mức bán", scope: "", state: "WAITING", text: "",
    ...(reason ? { correction: { scale: 1, reason, windows: 3, medianRatio: 1 } as never } : {}) });
  it("names the stored decision, the level's weeks that did not lean one way as not applied", () => {
    expect([trackedStatus(level("APPLIED")), trackedStatusLabel(level("APPLIED"))]).toEqual(["READY", "Đủ điều kiện sử dụng"]);
    expect([trackedStatus(level("INCONSISTENT")), trackedStatusLabel(level("INCONSISTENT"))]).toEqual(["NOT_USED", "Chưa áp dụng"]);
    expect(trackedStatusLabel(level("WITHIN_NOISE"))).toBe("Không cần chỉnh");
    expect(trackedStatusLabel(level("SMALL_DEVIATION"))).toBe("Không cần chỉnh");
    expect(trackedStatusLabel(level("NOT_ENOUGH_WINDOWS"))).toBe("Chờ dữ liệu");
    // No decision kept: not taken as waiting for weeks.
    expect(trackedStatusLabel(level(null))).toBe("Chưa xác định");
    const rows = factorRows(factorsOf([]), undefined, "v");
    // A placeholder of factorRows (no weekday measured): no state made up.
    expect(rows.map((row) => [row.key, trackedStatusLabel(row)])).toEqual([["LEVEL", "Chưa xác định"], ["WEEKDAY", "Chưa xác định"], ["PROMOTION", "Chưa xác định"]]);
    expect(trackedStatusLabel(itemOf(estimate({ status: "WAITING", waitingFor: "CHECK", value: 1.3 })).row)).toBe("Chờ kiểm chứng");
    // An older analysis: waiting with no reason, read off its counts only.
    expect(trackedStatusLabel(itemOf(estimate({ status: "WAITING", waitingFor: undefined, evidence: { days: 244, occasions: 1, weeks: 0 } })).row)).toBe("Chờ dữ liệu");
    expect(trackedStatusLabel(itemOf(estimate({ status: "WAITING", waitingFor: undefined })).row)).toBe("Chưa xác định");
  });

  it("counts a purpose's eligible rows, and claims none only when every state is known", () => {
    const items = factorRows(factorsOf([estimate({ key: "WEEKDAY", values: [1, 1, 1, 1, 1, 1.2, 0.8], group: undefined, phase: undefined })]), { scale: 0.8, reason: "APPLIED", windows: 3, medianRatio: 0.8 }, "v")
      .map((row) => trackedItem(row, null));
    expect(purposeSummary(items)).toBe("3 mục · 2 đã đủ điều kiện sử dụng");
    expect(purposeSummary(items.filter((item) => item.key === "PROMOTION"))).toBe("1 mục · Chưa ghi nhận mục đủ điều kiện sử dụng");
    expect(purposeSummary([itemOf(estimate({ status: "NOT_HELPFUL" }))])).toBe("1 mục · Chưa có mục đủ điều kiện sử dụng");
    // No rows of a purpose: no purpose.
    expect(trackedPurposes(items.map((item) => item.row), null).map((purpose) => purpose.key)).toEqual(["quantity"]);
  });

  it("shows chips only when they help, each with its count", () => {
    const ready = itemOf(estimate({}));
    const notUsed = itemOf(estimate({ status: "NOT_HELPFUL" }));
    expect(statusFilters([ready, notUsed])).toEqual([]);
    expect(statusFilters([ready, ready, ready])).toEqual([]);
    expect(statusFilters([ready, notUsed, notUsed]).map((chip) => `${chip.label} ${chip.count}`)).toEqual(["Tất cả 3", "Đủ điều kiện 1", "Chưa sử dụng 2"]);
  });

  it("groups by kind without a heading for a kind named as its one row", () => {
    const rows = factorRows(factorsOf([estimate({ key: "PROMOTION", group: undefined, phase: undefined })]), undefined, "v");
    expect(trackedGroups(rows.map((row) => trackedItem(row, null))).map((group) => group.title)).toEqual([null, "Đặc điểm theo chu kỳ", null]);
  });

  it("says the forecast is of an earlier analysis only when it was written before the measurement began", () => {
    const at = (madeAt: string) => forecast({}, { run: { id: "r", madeAt } });
    expect(snapshotNote("2026-12-28T19:02:18.482Z", at("2026-12-20T03:00:00.000Z"))).toBe("Trạng thái các yếu tố của cửa hàng dựa trên bản đo ngày 29/12. Dự báo đang xem không phải kết quả của cùng lần đo.");
    expect(snapshotNote("2026-12-28T19:02:18.482Z", at("2026-12-28T19:10:00.000Z"))).toBeNull();
    expect(snapshotNote("2026-12-28T19:02:18.482Z", forecast({}))).toBeNull();
    expect(snapshotNote(null, at("2026-12-20T03:00:00.000Z"))).toBeNull();
  });
});

describe("block C's rows opened", () => {
  it("READY: the check that decided, the scope learned on, the accepted figure, not called applied", () => {
    const view = detailOf(estimate({ scope: "SEGMENT", segment: "shopping_day:STRONG_UP" }));
    expect(view.lines).toEqual(["Sai số khi kiểm chứng giảm tương đối khoảng 12,6%, đạt yêu cầu."]);
    expect(view.scope).toBe("Các mặt hàng bán tăng mạnh vào ngày hội mua sắm");
    expect(view.value).toEqual({ label: "Mức điều chỉnh đã được chấp nhận", value: "Tăng 51,7%" });
    expect(view.checks!.parts).toEqual([expect.objectContaining({
      title: null, scope: "Kiểm chứng trên các dịp gần nhất", rows: [{ label: "Tỷ lệ sai số", before: "50%", after: "43,7%" }],
      lines: ["Sai số giảm tương đối khoảng 12,6%."], verdict: "Đạt yêu cầu giảm hơn 5%.",
    })]);
    expect(view.data!.figures).toEqual([{ label: "Hệ số tương ứng", value: "×1,517" }, { label: "Các dịp thuộc nhóm", value: "11/11, 12/12, Black Friday…" }]);
    // With the combined check kept as well: both said passed, each its own table.
    const both = detailOf(estimate({ systemCheck: { before: 0.4, after: 0.36, groups: 20 } }));
    expect(both.lines).toEqual(["Sai số khi kiểm chứng giảm tương đối khoảng 12,6%, đạt yêu cầu khi kiểm chứng riêng và khi kết hợp với các điều chỉnh đã được chọn."]);
    // The comparison with the weekly check of block B is told where the check is, never in the list.
    expect(view.checks!.notes).toEqual([VERSUS_B_NOTE]);
    expect(both.checks!.parts.map((part) => [part.title, part.verdict])).toEqual([["Kiểm chứng riêng", "Đạt yêu cầu giảm hơn 5%."], ["Kiểm chứng kết hợp", "Đạt yêu cầu giảm hơn 5%."]]);
    // The forecast in view was sent another figure than the one now accepted: told apart, the accepted one never "đang áp dụng".
    const sent = (buildup: number) => forecast({ adjustments: { events: { shopping_day: { buildup } } } });
    const older = detailOf(estimate({}), sent(1.4));
    expect(older.value).toEqual({ label: "Mức điều chỉnh đã được chấp nhận", value: "Tăng 51,7%" });
    expect(older.notes).toContain("Dự báo đang xem dùng mức tăng 40% (×1,4), khác với kết quả của bản đo hiện tại.");
    expect(JSON.stringify(older)).not.toContain("đang áp dụng");
    // The same figure, or nothing kept of what was sent: no note.
    expect(detailOf(estimate({}), sent(1.517)).notes.some((note) => note.startsWith("Dự báo đang xem dùng"))).toBe(false);
    expect(detailOf(estimate({}), forecast({})).notes.some((note) => note.startsWith("Dự báo đang xem dùng"))).toBe(false);
    // The weekday: one sentence, no seven figures.
    const weekdayValues = [0.819, 1.085, 1.089, 1.08, 0.884, 1.018, 1.023];
    const weekdayOf = (weekday: number[]) => detailOf(estimate({ key: "WEEKDAY", group: undefined, phase: undefined, value: null, values: weekdayValues }), forecast({ adjustments: { weekday } }));
    expect(weekdayOf(weekdayValues.map((value) => value * 1.01)).notes).toContain("Dự báo đang xem dùng hệ số theo thứ khác với kết quả của bản đo hiện tại.");
    expect(weekdayOf(weekdayValues).notes.some((note) => note.startsWith("Dự báo đang xem dùng"))).toBe(false);
    // No check kept: no share made up.
    expect(detailOf(estimate({ check: null })).lines).toEqual([]);
    expect(detailOf(estimate({ check: null })).notes).toContain("Kết quả đang xem chưa lưu số liệu kiểm chứng.");
    expect(detailOf(estimate({ check: null })).checks).toBeNull();
  });

  it("NOT_HELPFUL: up, held, down short of 5%, or passed alone but not with the factors chosen before", () => {
    expect(detailOf(estimate({ status: "NOT_HELPFUL", check: { before: 0.35, after: 0.352, days: 60 } })).lines).toEqual(["Sai số tăng khi kiểm chứng, nên chưa sử dụng điều chỉnh này."]);
    expect(detailOf(estimate({ status: "NOT_HELPFUL", check: { before: 0.355, after: 0.355, days: 60 } })).lines).toEqual(["Sai số không đổi khi kiểm chứng, chưa đạt yêu cầu."]);
    expect(detailOf(estimate({ status: "NOT_HELPFUL", check: { before: 0.6, after: 0.59985, days: 60 } })).lines).toEqual(["Sai số giảm dưới 0,1% khi kiểm chứng, chưa đạt yêu cầu."]);
    expect(detailOf(estimate({ status: "NOT_HELPFUL", check: { before: 0.672, after: 0.655, days: 60 } })).lines).toEqual(["Sai số giảm tương đối khoảng 2,5%, chưa đạt yêu cầu giảm hơn 5%."]);
    // Exactly 5% fails the strict rule, and is said as exactly 5%.
    const exact = detailOf(estimate({ status: "NOT_HELPFUL", check: { before: 0.4, after: 0.38, days: 60 } }));
    expect(exact.lines).toEqual(["Sai số giảm tương đối 5%, chưa đạt yêu cầu giảm hơn 5%."]);
    expect(exact.value).toEqual({ label: "Mức điều chỉnh tính được", value: "Tăng 51,7%" });
    const system = detailOf(estimate({ status: "NOT_HELPFUL", rejectedBy: "SYSTEM", systemCheck: { before: 0.4, after: 0.395, groups: 20 } }));
    expect(system.lines).toEqual(["Đạt yêu cầu khi kiểm chứng riêng, nhưng chưa đạt khi kiểm chứng kết hợp với các điều chỉnh đã được chọn."]);
    expect(system.checks!.parts.map((part) => [part.title, part.columns, part.verdict])).toEqual([
      ["Kiểm chứng riêng", ["Trước điều chỉnh", "Sau điều chỉnh"], "Đạt yêu cầu giảm hơn 5%."],
      ["Kiểm chứng kết hợp", ["Chưa thêm yếu tố này", "Thêm yếu tố này"], "Chưa đạt yêu cầu giảm hơn 5%."],
    ]);
    // An error of 0 before: the figures, no relative change and no verdict on it.
    const zero = detailOf(estimate({ status: "NOT_HELPFUL", check: { before: 0, after: 0.1, days: 60 } }));
    expect(zero.lines).toEqual(["Điều chỉnh chưa đạt yêu cầu sử dụng."]);
    expect(zero.checks!.parts[0]).toMatchObject({ rows: [{ before: "0%", after: "10%" }], lines: ["Sai số trước điều chỉnh bằng 0 nên không tính được mức thay đổi tương đối."], verdict: null });
    expect(detailOf(estimate({ status: "NOT_HELPFUL", check: null })).lines).toEqual(["Điều chỉnh chưa đạt yêu cầu sử dụng."]);
  });

  it("NO_CHANGE stops before its check: the check kept is not shown as what decided", () => {
    const view = detailOf(estimate({ key: "PROMOTION", group: undefined, phase: undefined, status: "NO_CHANGE", value: 0.974, check: { before: 0.455, after: 0.491, days: 60 } }));
    expect(view.lines).toEqual(["Mức cần điều chỉnh dưới 5%, nên hệ thống giữ nguyên dự báo đối với yếu tố này."]);
    expect(view.value).toEqual({ label: "Mức điều chỉnh tính được", value: "Giảm 2,6%" });
    expect(view.checks).toBeNull();
    expect(view.guide).toEqual({ section: "khuyen-mai", label: "Tìm hiểu cách tính điều chỉnh khuyến mãi" });
  });

  it("the promotion inside an occasion: one name for its extra figure, by state", () => {
    const extra = (status: ForecastFactorEstimate["status"]) => detailOf(estimate({ key: "PROMO_EVENT", group: "gift", status, value: 1.388 }));
    expect(extra("NOT_HELPFUL").value).toEqual({ label: "Mức điều chỉnh bổ sung tính được", value: "Tăng 38,8%" });
    expect(extra("READY").value).toEqual({ label: "Mức điều chỉnh bổ sung đã được chấp nhận", value: "Tăng 38,8%" });
    expect(extra("READY").notes).toContain("Đây là mức điều chỉnh thêm khi khuyến mãi trùng dịp lễ, sau khi đã xét các điều chỉnh liên quan.");
    expect(extra("NO_CHANGE").lines).toEqual(["Sau khi đã xét các điều chỉnh riêng của khuyến mãi và dịp lễ, mức cần điều chỉnh thêm dưới 5% nên không điều chỉnh thêm."]);
    expect(extra("READY").guide.section).toBe("khuyen-mai-dip-le");
  });

  it("waiting: the counts still short, or the check's own data, never a verdict", () => {
    const data = detailOf(estimate({ status: "WAITING", waitingFor: "DATA", value: null, check: null, evidence: { days: 4, occasions: 1, weeks: 0 } }));
    expect(data.lines).toEqual(["Chưa đủ dữ liệu để học điều chỉnh: Số dịp 1/2 · Lượt mặt hàng-ngày 4/20."]);
    expect(data.data!.title).toBe("Xem dữ liệu cần bổ sung");
    expect(data.data!.conditions!.notes.slice(0, 2)).toEqual(["Cần ghi nhận thêm ít nhất 1 dịp.", "Cần ghi nhận thêm ít nhất 16 lượt mặt hàng-ngày."]);
    // A count that is not there is not known, never 0.
    const unknown = detailOf(estimate({ status: "WAITING", waitingFor: "DATA", value: null, evidence: { days: Number.NaN, occasions: 1, weeks: 0 } as never }));
    expect(unknown.data!.conditions!.rows[1]).toEqual({ label: "Lượt mặt hàng-ngày", progress: "Chưa xác định", result: "Chưa xác định" });
    const check = detailOf(estimate({ status: "WAITING", waitingFor: "CHECK", value: 0.657, check: { before: 0.6, after: 0.5, days: 15 } }));
    expect(check.lines).toEqual(["Đã đủ dữ liệu để học nhưng chưa đủ dữ liệu dành riêng cho kiểm chứng, nên chưa thể sử dụng."]);
    expect(check.checks).toBeNull();
    expect(check.value).toBeNull();
    expect(check.data!.figures[0]).toEqual({ label: "Mức điều chỉnh tính được, chưa sử dụng", value: "Giảm 34,3% (×0,657)" });
    expect(check.data!.checkData!.rows).toEqual([{ label: "Lượt mặt hàng-ngày dành riêng để kiểm chứng", progress: "15/40 lượt", result: "Chưa đủ" }]);
    expect(check.data!.checkData!.notes[0]).toBe("Hệ thống giữ riêng dữ liệu của các dịp gần nhất để kiểm chứng.");
    // No check kept: what is kept aside is still told, with no count made up.
    expect(detailOf(estimate({ status: "WAITING", waitingFor: "CHECK", value: 0.657, check: null })).data!.checkData).toEqual({ title: "Dữ liệu dành riêng cho kiểm chứng", rows: [], notes: ["Hệ thống giữ riêng dữ liệu của các dịp gần nhất để kiểm chứng."] });
  });

  it("weekday and month: what they do in layer 3, the learned values only in layer 4", () => {
    const weekday = detailOf(estimate({ key: "WEEKDAY", group: undefined, phase: undefined, value: null, values: [0.819, 1.085, 1.089, 1.08, 0.884, 1.018, 1.023], check: { before: 0.147, after: 0.11, days: 400 } }));
    expect(weekday.value).toEqual({ label: "Mức điều chỉnh đã được chấp nhận", value: "Phân bổ lượng dự báo giữa các thứ" });
    expect(weekday.checks!.parts[0].scope).toBe("Kiểm chứng trên 2 tuần gần nhất");
    expect(weekday.data!.values!.rows[0]).toEqual(["Thứ hai", "×0,819 (giảm 18,1%)"]);
    expect(weekday.data!.values!.note).toMatch(/^Khi áp dụng cho từng mặt hàng/);
    const month = detailOf(estimate({ key: "MONTH_CYCLE", group: undefined, phase: undefined, value: null, values: [1.08, 0.97, 0.95], check: { before: 0.2, after: 0.18, days: 400 },
      evidence: { days: 0, occasions: 8, weeks: 0 }, required: { days: 0, occasions: 8, weeks: 0 } }));
    expect(month.value).toEqual({ label: "Mức điều chỉnh đã được chấp nhận", value: "Điều chỉnh theo từng giai đoạn trong tháng" });
    expect(month.checks!.parts[0].scope).toBe("Kiểm chứng trên 2 tháng gần nhất");
    expect(month.data!.values!.rows).toEqual([["Ngày 1–10", "×1,08 (tăng 8%)"], ["Ngày 11–20", "×0,97 (giảm 3%)"], ["Ngày 21–cuối tháng", "×0,95 (giảm 5%)"]]);
    expect(detailOf(estimate({ key: "MONTH_CYCLE", group: undefined, phase: undefined, status: "WAITING", waitingFor: "DATA", value: null, check: null,
      evidence: { days: 0, occasions: 5, weeks: 0 }, required: { days: 0, occasions: 8, weeks: 0 } })).lines).toEqual(["Mới ghi nhận 5/8 tháng đủ ngày bán thường cần để học điều chỉnh."]);
  });

  it("says the shop's figure stands in only when the product's segment is still waiting", () => {
    const factors = factorsOf([
      estimate({ key: "PROMOTION", group: undefined, phase: undefined, value: 0.9 }),
      estimate({ key: "PROMOTION", group: undefined, phase: undefined, scope: "SEGMENT", segment: "PROMOTION:DOWN", status: "WAITING", waitingFor: "CHECK" }),
    ], { behaviour: { v: { PROMOTION: { segment: "PROMOTION:DOWN", source: "CATEGORY", reaction: "DOWN", lift: 0.8, occasions: 0 } } as never, w: {} as never } });
    const row = (variant: string) => factorRows(factors, undefined, variant).find((entry) => entry.key === "PROMOTION")!;
    const fallback = trackedItem(row("v"), null, factors, "v");
    expect(fallback.fallback).toBe(true);
    expect(trackedDetail(fallback, null, false).notes).toContain("Nhóm mặt hàng này chưa có kết quả đủ để sử dụng, nên hệ thống lấy kết quả của cả cửa hàng.");
    expect(trackedDetail(fallback, null, false).scope).toBe("Cả cửa hàng");
    expect(trackedItem(row("w"), null, factors, "w").fallback).toBe(false);
  });

  it("days: the table counts them, the detail lists them; partly known is said so", () => {
    const adjustments = { promotion: 0.9 };
    const sent = forecast({ adjustments, factorMultipliers: [0.9, 0.9, ...Array(26).fill(1)], plannedDiscounts: [0.1, 0.1, ...Array(26).fill(0)] });
    const item = itemOf(estimate({ key: "PROMOTION", group: undefined, phase: undefined, value: 0.9 }), sent);
    expect([item.applied, item.appliedFull]).toEqual(["2 ngày", "2 ngày (03–04/12)"]);
    expect(trackedDetail(item, sent, false).notes).toContain("Ngày áp dụng trong kỳ: 03–04/12.");
    // In use but not sent to this forecast: not applied, from the forecast; no forecast at all: not known.
    expect(itemOf(estimate({}), sent).applied).toBe("Không áp dụng");
    expect(itemOf(estimate({}), null)).toMatchObject({ applied: "Chưa có dự báo để xác định", appliedMuted: true });
  });

  it("the range: its loss and the share inside for reference, the windows it moved, and no quantity", () => {
    const band = { p05: 0, p10: 1, p25: 1.5, p50: 2, p75: 2.5, p90: 3, p95: 4 };
    const wider = { ...band, p10: 0.8, p90: 3.3 };
    const moved = forecast({ quantiles: { d7: wider, d14: wider, d28: band }, serviceQuantiles: { d7: band, d14: band, d28: band }, intervalStrata: { d7: "ORDINARY", d14: "ORDINARY", d28: "SPECIAL" } });
    const calibration = { status: "READY", weeks: 149, requiredWeeks: 60, coverage80: 0.75, scales: { p05: 1.1, p10: 1.2, p25: 1.1, p75: 1.1, p90: 1.1, p95: 1.1 },
      check: { weeks: 47, before: 0.484, after: 0.47, coverageBefore: 0.75, coverageAfter: 0.8 } } as const;
    const rows = factorRows(factorsOf([], { intervals: { ORDINARY: calibration as never, SPECIAL: { ...calibration, status: "NOT_HELPFUL", check: { ...calibration.check, after: 0.488 } } as never } }), undefined, "v");
    const range = trackedPurposes(rows, moved).find((purpose) => purpose.key === "range")!;
    expect(range.summary).toBe("2 mục · 1 đã đủ điều kiện sử dụng");
    expect(range.items.map((item) => [item.name, item.statusLabel, item.applied])).toEqual([
      ["Tuần thường", "Đủ điều kiện sử dụng", "Đã điều chỉnh khoảng có thể bán"],
      ["Tuần có khuyến mãi hoặc dịp lễ", "Chưa sử dụng", "Khoảng không thay đổi trong kỳ này"],
    ]);
    const ready = trackedDetail(range.items[0], moved, false);
    expect(ready.lines).toEqual(["Sai số của khoảng dự báo giảm tương đối khoảng 2,9%, đạt yêu cầu."]);
    expect(ready.value).toEqual({ label: "Mức điều chỉnh đã được chấp nhận", value: "Cận trên nới rộng 10%, cận dưới nới rộng 20%" });
    expect(ready.notes).toEqual(["Đã điều chỉnh khoảng của kỳ 7 ngày, 14 ngày."]);
    expect(ready.checks!.parts[0]).toMatchObject({ scope: "Kiểm chứng trên 47 tuần", rows: [{ label: "Sai số của khoảng dự báo", before: "0,484", after: "0,47" }], verdict: "Đạt yêu cầu giảm hơn 1%." });
    expect(ready.checks!.figures).toEqual([{ label: "Tỷ lệ số bán nằm trong khoảng (tham khảo)", value: "75% → 80%" }]);
    expect(ready.guide.section).toBe("dieu-chinh-khoang-du-bao");
    expect(trackedDetail(range.items[1], moved, false).lines).toEqual(["Sai số của khoảng dự báo tăng khi kiểm chứng, nên chưa sử dụng điều chỉnh này."]);
    // Another method: the shop's range is not used; without the service's range, not known.
    expect(trackedItem(rows.find((row) => row.key === "INTERVAL-ORDINARY")!, forecast({ selectionReason: "LOW_VOLUME" }))).toMatchObject({ applied: "Không áp dụng", appliedFull: "Không áp dụng với phương pháp đang dùng" });
    expect(trackedItem(rows.find((row) => row.key === "INTERVAL-ORDINARY")!, forecast({ quantiles: { d7: band, d14: band, d28: band } })).applied).toBe("Chưa xác định");
  });

  it("the level: block A's reason, the figure served, and both said when the forecast and the decision differ", () => {
    const row = (correction: object, details: Partial<Details>) => {
      const detail = forecast({ correction: correction as never, ...details });
      return trackedDetail(trackedItem(factorRows(factorsOf([]), detail.forecast.details!.correction, "v")[0], detail), detail, true);
    };
    const applied = row({ scale: 0.7, reason: "APPLIED", windows: 6, medianRatio: 0.6 }, { calibrationScale: 0.7 });
    expect(applied).toMatchObject({ lines: ["Ở ngày thường, số bán các tuần đối chiếu gần đây thấp hơn dự báo gốc."], scope: "Riêng mặt hàng này", value: { label: "Mức đang áp dụng", value: "Giảm 30%" }, notes: [], levelBasis: true, checks: null, data: null });
    expect(row({ scale: 0.7, reason: "APPLIED", windows: 6, medianRatio: 0.6 }, { calibrationScale: 0.75 }).notes).toEqual(["Mức đang áp dụng trong dự báo khác với quyết định đã lưu."]);
    const moved = row({ scale: 1, reason: "INCONSISTENT", windows: 4, medianRatio: 0.9 }, { calibrationScale: 0.9 });
    expect([moved.value, moved.notes]).toEqual([{ label: "Mức đang áp dụng", value: "Giảm 10%" }, ["Mức đang áp dụng trong dự báo khác với quyết định đã lưu."]]);
    expect(row({ scale: 1, reason: "WITHIN_NOISE", windows: 4, medianRatio: 1.1 }, {}).lines).toEqual(["Sai lệch vẫn nằm trong mức dao động thường gặp của số bán."]);
    expect(row({ scale: 1, reason: "SMALL_DEVIATION", windows: 4, medianRatio: 1.03 }, {}).value).toBeNull();
    const none = trackedDetail(trackedItem(factorRows(factorsOf([]), undefined, "v")[0], null), null, true);
    expect([none.lines, none.levelBasis]).toEqual([["Chưa có kết quả đối chiếu cho mặt hàng này."], false]);
  });
});

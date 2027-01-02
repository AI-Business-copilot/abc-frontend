import { describe, expect, it } from "vitest";

import type { ForecastDetail, ForecastFactorEstimate, ForecastFactors } from "@/api/ai-insights";
import { factorRows, type FactorRow } from "@/pages/ai-insights/replenishment/forecast-factors";
import {
  changeWord, errorPair, factorGroups, groupOf, lossPair, METHOD_LINE, rangePart, relativeWord, singleLeaf, snapshotNote, trackedBlock, trackedDetail, trackedItem, trackedLead,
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
const detailOf = (factor: ForecastFactorEstimate, detail: ForecastDetail | null = null) => trackedDetail(itemOf(factor, detail), detail);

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
    expect(trackedStatusLabel(level("NOT_ENOUGH_WINDOWS"))).toBe("Chờ dữ liệu");
    expect(trackedStatusLabel(level(null))).toBe("Chưa xác định");
    const rows = factorRows(factorsOf([]), undefined, "v");
    // A placeholder of factorRows (no weekday measured): no state made up.
    expect(rows.map((row) => [row.key, trackedStatusLabel(row)])).toEqual([["LEVEL", "Chưa xác định"], ["WEEKDAY", "Chưa xác định"], ["PROMOTION", "Chưa xác định"]]);
    expect(trackedStatusLabel(itemOf(estimate({ status: "WAITING", waitingFor: "CHECK", value: 1.3 })).row)).toBe("Chờ kiểm chứng");
    // An older analysis: waiting with no reason, read off its counts only.
    expect(trackedStatusLabel(itemOf(estimate({ status: "WAITING", waitingFor: undefined, evidence: { days: 244, occasions: 1, weeks: 0 } })).row)).toBe("Chờ dữ liệu");
    expect(trackedStatusLabel(itemOf(estimate({ status: "WAITING", waitingFor: undefined })).row)).toBe("Chưa xác định");
  });

  it("says when the forecast is of an earlier analysis only when it was written before the measurement began", () => {
    const at = (madeAt: string) => forecast({}, { run: { id: "r", madeAt } });
    expect(snapshotNote("2026-12-28T19:02:18.482Z", at("2026-12-20T03:00:00.000Z"))).toBe("Trạng thái các yếu tố của cửa hàng dựa trên bản đo ngày 29/12. Dự báo đang xem không phải kết quả của cùng lần đo.");
    expect(snapshotNote("2026-12-28T19:02:18.482Z", at("2026-12-28T19:10:00.000Z"))).toBeNull();
    expect(snapshotNote("2026-12-28T19:02:18.482Z", forecast({}))).toBeNull();
    expect(snapshotNote(null, at("2026-12-20T03:00:00.000Z"))).toBeNull();
  });
});

describe("block C's list, by factor", () => {
  const rows = factorRows(factorsOf([
    estimate({ key: "WEEKDAY", group: undefined, phase: undefined, value: null, values: [1, 1, 1, 1, 1, 1.2, 0.8] }),
    estimate({ key: "PROMOTION", group: undefined, phase: undefined, status: "NO_CHANGE", value: 0.966 }),
    estimate({ group: "tet", phase: "BUILDUP" }),
    estimate({ group: "gift", phase: "BUILDUP", status: "NO_CHANGE", value: 0.98 }),
    estimate({ group: "gift", phase: "AFTER", status: "WAITING", waitingFor: "CHECK", value: 0.695 }),
    estimate({ key: "PROMO_EVENT", group: "gift", phase: "BUILDUP", status: "NOT_HELPFUL", value: 1.118 }),
    estimate({ group: "school", phase: "BUILDUP", status: "WAITING", waitingFor: "DATA", value: null, evidence: { days: 3, occasions: 0, weeks: 0 } }),
    estimate({ group: "school", phase: "AFTER", status: "WAITING", waitingFor: "DATA", value: null, evidence: { days: 1, occasions: 0, weeks: 0 } }),
  ]), { scale: 0.7, reason: "APPLIED", windows: 3, medianRatio: 0.6 }, "v");

  it("groups each occasion's phases and its promotions under it, in the order the data gives, the level left to block A", () => {
    const block = trackedBlock(rows, null);
    expect(block.items.some((item) => item.key === "LEVEL")).toBe(false);
    const groups = block.groups;
    expect(groups.map((group) => [group.key, group.title])).toEqual([
      ["WEEKDAY", "Thứ trong tuần"], ["PROMOTION", "Khuyến mãi"], ["event-tet", "Tết"], ["event-gift", "Dịp tặng quà"], ["event-school", "Mùa tựu trường"],
    ]);
    // 8 results before and after grouping: none lost, none made up (Tết has one phase only, and shows only it).
    expect(groups.flatMap((group) => [...group.leaves, ...group.overlaps]).map((item) => item.key)).toHaveLength(8);
    const tet = groups[2];
    expect(tet.lines).toEqual([{ label: "Trước và trong dịp", status: "READY", statusLabel: "Đủ điều kiện sử dụng", use: null }]);
    expect(singleLeaf(tet)).toBeNull();
    // Phases that differ keep a line each, never the "worst" for the whole; the promotions inside said on a line of their own.
    const gift = groups[3];
    expect(gift.lines.map((line) => [line.label, line.statusLabel])).toEqual([["Trước và trong dịp", "Không cần chỉnh"], ["Sau dịp", "Chờ kiểm chứng"]]);
    expect(gift.overlaps.map((item) => item.key)).toEqual(["PROMO_EVENT-gift-BUILDUP"]);
    expect(gift.overlapLine).toBe("Có kết quả riêng về khuyến mãi trùng dịp");
    // Phases alike: one line for both, each still its own result when opened.
    expect(groups[4].lines).toEqual([{ label: "Cả hai giai đoạn", status: "DATA", statusLabel: "Chờ dữ liệu", use: null }]);
    expect(groups[4].leaves).toHaveLength(2);
    expect(singleLeaf(groups[0])?.key).toBe("WEEKDAY");
    expect(groupOf(groups, "PROMO_EVENT-gift-BUILDUP")?.key).toBe("event-gift");
    expect(groupOf(groups, "EVENT-shopping_day-BUILDUP")).toBeNull();
    // A promotion inside the occasion applied in the period is seen on the closed group.
    const applied = factorGroups(gift.leaves.concat(gift.overlaps.map((item) => ({ ...item, use: { text: "Đang áp dụng trong kỳ", on: true, days: null } }))));
    expect(applied[0].overlapLine).toBe("Khuyến mãi trùng dịp: đang áp dụng trong kỳ");
  });

  it("keeps the range apart, with a conclusion only when its kinds of week agree", () => {
    const calibration = (status: string) => ({ status, weeks: 149, requiredWeeks: 60, coverage80: 0.75, scales: { p05: 1, p10: 1.1, p25: 1, p75: 1, p90: 1.1, p95: 1 }, check: { weeks: 47, before: 0.484, after: 0.488, coverageBefore: 0.81, coverageAfter: 0.79 } });
    const of = (a: string, b: string, detail: ForecastDetail | null = null) => rangePart(factorRows(factorsOf([], { intervals: { ORDINARY: calibration(a) as never, SPECIAL: calibration(b) as never } }), undefined, "v").map((row) => trackedItem(row, detail)));
    expect(of("NOT_HELPFUL", "NOT_HELPFUL")!.summary).toBe("Cả hai loại tuần đều chưa đạt yêu cầu kiểm chứng.");
    expect(of("READY", "NOT_HELPFUL")!.summary).toBeNull();
    // Another method, or a forecast that did not keep its range: said once, never as "not applied" on each row.
    expect(of("NOT_HELPFUL", "NOT_HELPFUL", forecast({ selectionReason: "LOW_VOLUME" }))!.notes).toEqual(["Phương pháp dự báo đang dùng không áp dụng điều chỉnh khoảng có thể bán."]);
    const unkept = of("READY", "NOT_HELPFUL", forecast({}));
    expect(unkept!.notes).toEqual(["Bản dự báo đang xem chưa lưu đủ thông tin để xác định khoảng đã được điều chỉnh hay chưa."]);
    expect(unkept!.items.map((item) => item.use)).toEqual([null, null]);
    expect(rangePart([])).toBeNull();
  });
});

describe("block C's first layer: what the forecast in view applies", () => {
  const promotion = estimate({ key: "PROMOTION", group: undefined, phase: undefined, value: 0.9 });
  const weekday = estimate({ key: "WEEKDAY", group: undefined, phase: undefined, value: null, values: [1, 1, 1, 1, 1, 1.2, 0.8] });
  const sent = forecast({ adjustments: { promotion: 0.9 }, factorMultipliers: [0.9, 0.9, ...Array(26).fill(1)], plannedDiscounts: [0.1, 0.1, ...Array(26).fill(0)] });

  it("names what applies, from the forecast, and what is eligible yet not applied", () => {
    expect(trackedLead([itemOf(promotion, sent), itemOf(weekday, sent)], sent)).toEqual([
      "Điều chỉnh theo ngày đang áp dụng: Khuyến mãi.",
      "Thứ trong tuần đã đủ điều kiện nhưng không áp dụng trong kỳ này.",
    ]);
    // Nothing sent at all: none applies, said once.
    const none = forecast({ adjustments: {} });
    expect(trackedLead([itemOf(estimate({ status: "NOT_HELPFUL" }), none)], none)).toEqual(["Không có điều chỉnh theo ngày nào áp dụng trong kỳ này."]);
  });

  it("never reads applied off a state: no forecast, another method, or a forecast that kept too little", () => {
    expect(trackedLead([itemOf(weekday)], null)).toEqual(["Chưa có dự báo để xác định điều chỉnh đang áp dụng trong kỳ."]);
    const other = forecast({ selectionReason: "LOW_VOLUME" });
    expect(trackedLead([itemOf(weekday, other)], other)).toEqual([METHOD_LINE, "Thứ trong tuần đã đủ điều kiện sử dụng ở cấp cửa hàng, nhưng không áp dụng với phương pháp này."]);
    expect(trackedLead([itemOf(estimate({ status: "NOT_HELPFUL" }), other)], other)).toEqual([METHOD_LINE]);
    const unkept = forecast({});
    expect(trackedLead([itemOf(weekday, unkept), itemOf(promotion, unkept)], unkept)).toEqual(["Bản dự báo đang xem chưa lưu đủ thông tin để xác định các điều chỉnh theo ngày."]);
  });

  it("says beside a result whether it applies only when it tells something", () => {
    const item = itemOf(promotion, sent);
    expect([item.appliedFull, item.use]).toEqual(["2 ngày (03–04/12)", { text: "Đang áp dụng 2 ngày trong kỳ", on: true, days: "03–04/12" }]);
    // Eligible, not sent: said so; not eligible and not sent: nothing to add; no forecast: nothing (layer 1 says it).
    expect(itemOf(estimate({}), sent).use).toEqual({ text: "Không áp dụng trong bản dự báo đang xem", on: false, days: null });
    expect(itemOf(estimate({ status: "NOT_HELPFUL" }), sent).use).toBeNull();
    expect(itemOf(estimate({}), null).use).toBeNull();
  });

  it("names whose is which only when the forecast applied what the current measurement does not accept", () => {
    const parted = itemOf(estimate({ key: "PROMOTION", group: undefined, phase: undefined, status: "NO_CHANGE", value: 0.966 }), sent);
    expect(parted.split).toBe(true);
    expect(parted.statusLabel).toBe("Đánh giá hiện tại: không cần chỉnh");
    expect(parted.use).toEqual({ text: "Bản dự báo đang xem: đã điều chỉnh trong 2 ngày", on: true, days: "03–04/12" });
    // Accepted and applied: the ordinary labels.
    const same = itemOf(promotion, sent);
    expect([same.split, same.statusLabel]).toEqual([false, "Đủ điều kiện sử dụng"]);
  });
});

describe("block C's results opened", () => {
  it("READY: the check that decided leads, the accepted figure apart, the scope; never called applied", () => {
    const view = detailOf(estimate({ scope: "SEGMENT", segment: "shopping_day:STRONG_UP" }));
    expect(view.lead).toBeNull();
    expect(view.pair).toEqual({ label: "Tỷ lệ sai số khi thử điều chỉnh", before: "50%", after: "43,7%", line: "Sai số giảm tương đối khoảng 12,6%, đạt yêu cầu giảm hơn 5%." });
    expect(view.value).toEqual({ label: "Mức điều chỉnh bổ sung đã được chấp nhận", value: "Tăng 51,7%" });
    expect(view.scope).toBe("Nhóm mặt hàng bán tăng mạnh vào ngày hội mua sắm");
    // One check: no table of one row in layer 4, only what it was made on.
    expect(view.deep!.title).toBe("Xem số liệu kiểm chứng và dữ liệu học");
    expect(view.deep!.checks).toEqual({ rows: [], figures: [], notes: ["Kiểm chứng trên các dịp gần nhất.", "Sai số được tính trên tổng số bán từng tuần của mỗi mặt hàng thuộc phạm vi học.", "Lượt mặt hàng-ngày dùng để kiểm chứng: 60."] });
    expect(view.deep!.figures).toEqual([{ label: "Hệ số tương ứng", value: "×1,517" }, { label: "Các dịp thuộc nhóm", value: "11/11, 12/12, Black Friday…" }]);
    // Both checks kept: the one with the adjustments chosen before leads; both in one table, each against its own baseline.
    const both = detailOf(estimate({ systemCheck: { before: 0.4, after: 0.36, groups: 20 } }));
    expect(both.pair).toEqual({ label: "Tỷ lệ sai số khi thêm vào các điều chỉnh đã chọn", before: "40%", after: "36%", line: "Sai số giảm tương đối khoảng 10%, đạt yêu cầu giảm hơn 5%." });
    expect(both.lines).toEqual(["Cũng đạt yêu cầu khi thử riêng."]);
    expect(both.deep!.checks!.rows).toEqual([
      { label: "Khi thử riêng", before: "50%", after: "43,7%", change: "Giảm khoảng 12,6% · Đạt" },
      { label: "Khi thêm vào các điều chỉnh đã chọn", before: "40%", after: "36%", change: "Giảm khoảng 10% · Đạt" },
    ]);
    expect(both.deep!.checks!.notes).toContain("Ở phép thử khi thêm vào các điều chỉnh đã chọn, mức trước là dự báo đã có các điều chỉnh được chọn trước đó.");
    // The forecast in view was sent another figure than the one now accepted: told apart, never as applied.
    const sentOf = (buildup: number) => forecast({ adjustments: { events: { shopping_day: { buildup } } } });
    const older = detailOf(estimate({}), sentOf(1.4));
    expect(older.value).toEqual({ label: "Mức điều chỉnh bổ sung đã được chấp nhận", value: "Tăng 51,7%" });
    expect(older.notes).toContain("Dự báo đang xem dùng mức tăng 40% (×1,4), khác với kết quả của bản đo hiện tại.");
    expect(older.use?.on).toBeFalsy();
    expect(detailOf(estimate({}), sentOf(1.517)).notes.some((note) => note.startsWith("Dự báo đang xem dùng"))).toBe(false);
    const weekdayValues = [0.819, 1.085, 1.089, 1.08, 0.884, 1.018, 1.023];
    const weekdayOf = (weekday: number[]) => detailOf(estimate({ key: "WEEKDAY", group: undefined, phase: undefined, value: null, values: weekdayValues }), forecast({ adjustments: { weekday } }));
    expect(weekdayOf(weekdayValues.map((value) => value * 1.01)).notes).toContain("Dự báo đang xem dùng hệ số theo thứ khác với kết quả của bản đo hiện tại.");
    expect(weekdayOf(weekdayValues).notes.some((note) => note.startsWith("Dự báo đang xem dùng"))).toBe(false);
    // No check kept: no figure made up.
    const bare = detailOf(estimate({ check: null }));
    expect([bare.pair, bare.deep!.checks]).toEqual([null, null]);
    expect(bare.notes).toContain("Kết quả đang xem chưa lưu số liệu kiểm chứng.");
  });

  it("NOT_HELPFUL: the pair of the step that refused it, the right way round, against the strict 5%", () => {
    const line = (check: { before: number; after: number }) => detailOf(estimate({ status: "NOT_HELPFUL", check: { ...check, days: 60 } })).pair!.line;
    expect(line({ before: 0.35, after: 0.352 })).toBe("Sai số tăng tương đối khoảng 0,6%, nên chưa sử dụng.");
    expect(line({ before: 0.355, after: 0.355 })).toBe("Sai số không đổi, chưa đạt yêu cầu.");
    expect(line({ before: 0.6, after: 0.59985 })).toBe("Sai số giảm tương đối dưới 0,1%, chưa đạt yêu cầu giảm hơn 5%.");
    expect(line({ before: 0.672, after: 0.655 })).toBe("Sai số giảm tương đối khoảng 2,5%, chưa đạt yêu cầu giảm hơn 5%.");
    // Exactly 5% fails the strict rule, and is said as exactly 5%; 4,97% is under it, 5,03% over.
    expect(line({ before: 0.4, after: 0.38 })).toBe("Sai số giảm tương đối 5%, chưa đạt yêu cầu giảm hơn 5%.");
    expect(line({ before: 1, after: 0.9503 })).toBe("Sai số giảm tương đối dưới 5%, chưa đạt yêu cầu giảm hơn 5%.");
    const exact = detailOf(estimate({ status: "NOT_HELPFUL", check: { before: 0.4, after: 0.38, days: 60 } }));
    expect(exact.value).toEqual({ label: "Mức điều chỉnh bổ sung tính được, chưa sử dụng", value: "Tăng 51,7%" });
    expect(exact.lead).toBeNull();
    // Passed alone, not with the adjustments chosen before (C1's shopping days, in its own figures).
    const system = detailOf(estimate({ status: "NOT_HELPFUL", value: 1.378, rejectedBy: "SYSTEM", check: { before: 0.501, after: 0.445, days: 106 }, systemCheck: { before: 0.353, after: 0.339, groups: 20 } }));
    expect(system.lead).toBe("Đạt yêu cầu khi thử riêng, nhưng chưa đạt khi thêm vào các điều chỉnh đã chọn.");
    expect(system.value).toEqual({ label: "Mức điều chỉnh bổ sung tính được, chưa sử dụng", value: "Tăng 37,8%" });
    expect(system.pair).toEqual({ label: "Tỷ lệ sai số khi thêm vào các điều chỉnh đã chọn", before: "35,3%", after: "33,9%", line: "Sai số giảm tương đối khoảng 4%, chưa đạt yêu cầu giảm hơn 5%." });
    expect(system.deep!.checks!.rows.map((row) => [row.label, row.before, row.after, row.change])).toEqual([
      ["Khi thử riêng", "50,1%", "44,5%", "Giảm khoảng 11,2% · Đạt"],
      ["Khi thêm vào các điều chỉnh đã chọn", "35,3%", "33,9%", "Giảm khoảng 4% · Chưa đạt"],
    ]);
    // The combined check not kept: said so, the check alone still shown in layer 4.
    const unkept = detailOf(estimate({ status: "NOT_HELPFUL", rejectedBy: "SYSTEM" }));
    expect([unkept.pair, unkept.lines]).toEqual([null, ["Kết quả đang xem chưa lưu số liệu của phép thử khi thêm vào các điều chỉnh đã chọn."]]);
    expect(unkept.deep!.checks!.rows).toEqual([{ label: "Khi thử riêng", before: "50%", after: "43,7%", change: "Giảm khoảng 12,6% · Đạt" }]);
    // An error of 0 before: the figures, no share and no verdict on it.
    expect(detailOf(estimate({ status: "NOT_HELPFUL", check: { before: 0, after: 0.1, days: 60 } })).pair).toEqual({ label: "Tỷ lệ sai số khi thử điều chỉnh", before: "0%", after: "10%", line: "Sai số trước điều chỉnh bằng 0 nên không tính được mức thay đổi tương đối." });
    expect(detailOf(estimate({ status: "NOT_HELPFUL", check: null })).lead).toBe("Điều chỉnh chưa đạt yêu cầu sử dụng.");
  });

  it("NO_CHANGE: the figure worked out and why not, in one sentence; no check shown", () => {
    const view = detailOf(estimate({ key: "PROMOTION", group: undefined, phase: undefined, status: "NO_CHANGE", value: 0.966, check: { before: 0.455, after: 0.491, days: 60 } }));
    expect(view.lead).toBe("Mức điều chỉnh bổ sung tính được là giảm 3,4%, dưới mức 5% cần để điều chỉnh.");
    expect([view.value, view.pair, view.deep!.checks]).toEqual([null, null, null]);
    expect(view.deep!.title).toBe("Xem dữ liệu học và mức tính được");
    expect(view.deep!.guide).toEqual({ section: "khuyen-mai", label: "Tìm hiểu cách tính điều chỉnh khuyến mãi" });
    expect(detailOf(estimate({ key: "PROMOTION", group: undefined, phase: undefined, status: "NO_CHANGE", value: 0.9504 })).lead).toBe("Mức điều chỉnh bổ sung tính được là giảm dưới 5%, chưa tới mức cần để điều chỉnh.");
    expect(detailOf(estimate({ key: "WEEKDAY", group: undefined, phase: undefined, status: "NO_CHANGE", value: null, values: [1, 1, 1, 1, 1, 1.02, 0.98] })).lead).toBe("Mức điều chỉnh tính được ở mọi thứ đều dưới 5%, nên không cần chỉnh thêm dự báo.");
  });

  it("the promotion inside an occasion: its own name for its extra figure", () => {
    const extra = (status: ForecastFactorEstimate["status"], value: number | null = 1.388) => detailOf(estimate({ key: "PROMO_EVENT", group: "gift", status, value }));
    expect(extra("NOT_HELPFUL").value).toEqual({ label: "Mức điều chỉnh bổ sung khi khuyến mãi trùng dịp (tính được, chưa sử dụng)", value: "Tăng 38,8%" });
    expect(extra("READY").value).toEqual({ label: "Mức điều chỉnh bổ sung khi khuyến mãi trùng dịp (đã được chấp nhận)", value: "Tăng 38,8%" });
    expect(extra("NO_CHANGE", null).lead).toBe("Sau khi đã xét các điều chỉnh riêng của khuyến mãi và dịp lễ, mức cần điều chỉnh thêm dưới 5% nên không điều chỉnh thêm.");
    expect(extra("READY").deep!.guide.section).toBe("khuyen-mai-dip-le");
  });

  it("waiting: the counts still short, or the figure worked out before its check; never a verdict", () => {
    const data = detailOf(estimate({ status: "WAITING", waitingFor: "DATA", value: null, check: null, evidence: { days: 4, occasions: 1, weeks: 0 } }));
    expect(data.lead).toBe("Chưa đủ dữ liệu để học điều chỉnh: Số dịp 1/2 · Lượt mặt hàng-ngày 4/20.");
    expect(data.deep!.title).toBe("Xem dữ liệu cần bổ sung");
    expect(data.deep!.conditions!.notes).toEqual(["Cần ghi nhận thêm ít nhất 1 dịp.", "Cần ghi nhận thêm ít nhất 16 lượt mặt hàng-ngày."]);
    const unknown = detailOf(estimate({ status: "WAITING", waitingFor: "DATA", value: null, evidence: { days: Number.NaN, occasions: 1, weeks: 0 } as never }));
    expect(unknown.deep!.conditions!.rows[1]).toEqual({ label: "Lượt mặt hàng-ngày", progress: "Chưa xác định", result: "Chưa xác định" });
    const check = detailOf(estimate({ status: "WAITING", waitingFor: "CHECK", value: 0.695, check: { before: 0.6, after: 0.5, days: 15 } }));
    expect(check.lead).toBe("Đã có dữ liệu để tính thử, nhưng chưa đủ dữ liệu kiểm chứng nên chưa thể sử dụng.");
    expect(check.value).toEqual({ label: "Mức điều chỉnh bổ sung tính được, chưa sử dụng", value: "Giảm 30,5%" });
    expect([check.pair, check.deep!.checks]).toEqual([null, null]);
    expect(check.deep!.checkData!.rows).toEqual([{ label: "Lượt mặt hàng-ngày dành riêng để kiểm chứng", progress: "15/40 lượt", result: "Chưa đủ" }]);
    expect(check.deep!.figures[0]).toEqual({ label: "Hệ số tương ứng", value: "×0,695" });
    expect(detailOf(estimate({ key: "MONTH_CYCLE", group: undefined, phase: undefined, status: "WAITING", waitingFor: "DATA", value: null, check: null,
      evidence: { days: 0, occasions: 0, weeks: 0 }, required: { days: 0, occasions: 8, weeks: 0 } })).lead).toBe("Mới có 0/8 tháng đủ ngày bán thường cần để học điều chỉnh.");
  });

  it("weekday and month: their values only in layer 4, named as learned, never as the days applied", () => {
    const weekday = detailOf(estimate({ key: "WEEKDAY", group: undefined, phase: undefined, value: null, values: [0.858, 1.068, 1.069, 1.063, 0.908, 1.015, 1.019], check: { before: 0.147, after: 0.116, days: 400 }, systemCheck: { before: 0.183, after: 0.162, groups: 20 } }));
    expect(weekday.value).toBeNull();
    expect(weekday.pair).toMatchObject({ before: "18,3%", after: "16,2%", line: "Sai số giảm tương đối khoảng 11,5%, đạt yêu cầu giảm hơn 5%." });
    expect(weekday.deep!.checks!.rows[0]).toEqual({ label: "Khi thử riêng", before: "14,7%", after: "11,6%", change: "Giảm khoảng 21,1% · Đạt" });
    expect(weekday.deep!.checks!.notes[0]).toBe("Kiểm chứng trên 2 tuần gần nhất.");
    expect(weekday.deep!.values!.title).toBe("Hệ số đã được chấp nhận (trước chuẩn hóa cho từng mặt hàng)");
    expect(weekday.deep!.values!.rows[0]).toEqual(["Thứ hai", "×0,858 (giảm 14,2%)"]);
    expect(weekday.deep!.values!.note).toMatch(/^Đây không phải mức thay đổi thực tế theo ngày của mặt hàng đang xem/);
    expect(detailOf(estimate({ key: "WEEKDAY", group: undefined, phase: undefined, status: "NOT_HELPFUL", value: null, values: [1, 1, 1, 1, 1, 1.2, 0.8] })).deep!.values!.title).toBe("Hệ số tính được, chưa sử dụng");
    const month = detailOf(estimate({ key: "MONTH_CYCLE", group: undefined, phase: undefined, value: null, values: [1.08, 0.97, 0.95], check: { before: 0.2, after: 0.18, days: 400 },
      evidence: { days: 0, occasions: 8, weeks: 0 }, required: { days: 0, occasions: 8, weeks: 0 } }));
    expect(month.deep!.checks!.notes[0]).toBe("Kiểm chứng trên 2 tháng gần nhất.");
    expect(month.deep!.values!.rows).toEqual([["Ngày 1–10", "×1,08 (tăng 8%)"], ["Ngày 11–20", "×0,97 (giảm 3%)"], ["Ngày 21–cuối tháng", "×0,95 (giảm 5%)"]]);
  });

  it("says the shop's figure stands in only when the product's segment is still waiting", () => {
    const factors = factorsOf([
      estimate({ key: "PROMOTION", group: undefined, phase: undefined, value: 0.9 }),
      estimate({ key: "PROMOTION", group: undefined, phase: undefined, scope: "SEGMENT", segment: "PROMOTION:DOWN", status: "WAITING", waitingFor: "CHECK" }),
    ], { behaviour: { v: { PROMOTION: { segment: "PROMOTION:DOWN", source: "CATEGORY", reaction: "DOWN", lift: 0.8, occasions: 0 } } as never, w: {} as never } });
    const row = (variant: string) => factorRows(factors, undefined, variant).find((entry) => entry.key === "PROMOTION")!;
    const fallback = trackedItem(row("v"), null, factors, "v");
    expect(fallback.fallback).toBe(true);
    expect(trackedDetail(fallback, null).notes).toContain("Nhóm mặt hàng chưa có kết quả phù hợp để sử dụng, nên hệ thống lấy kết quả của cả cửa hàng.");
    expect(trackedDetail(fallback, null).scope).toBe("Cả cửa hàng");
    expect(trackedItem(row("w"), null, factors, "w").fallback).toBe(false);
  });

  it("the range: a sentence up top, its loss as plain numbers and the share inside only in layer 4, the windows it moved", () => {
    const band = { p05: 0, p10: 1, p25: 1.5, p50: 2, p75: 2.5, p90: 3, p95: 4 };
    const wider = { ...band, p10: 0.8, p90: 3.3 };
    const moved = forecast({ quantiles: { d7: wider, d14: wider, d28: band }, serviceQuantiles: { d7: band, d14: band, d28: band }, intervalStrata: { d7: "ORDINARY", d14: "ORDINARY", d28: "SPECIAL" } });
    const calibration = { status: "READY", weeks: 149, requiredWeeks: 60, coverage80: 0.75, scales: { p05: 1.1, p10: 1.2, p25: 1.1, p75: 1.1, p90: 1.1, p95: 1.1 },
      check: { weeks: 47, before: 0.484, after: 0.47, coverageBefore: 0.75, coverageAfter: 0.8 } } as const;
    const rows = factorRows(factorsOf([], { intervals: { ORDINARY: calibration as never, SPECIAL: { ...calibration, status: "NOT_HELPFUL", check: { ...calibration.check, after: 0.488 } } as never } }), undefined, "v");
    const range = trackedBlock(rows, moved).range!;
    expect(range.items.map((item) => [item.name, item.statusLabel, item.use?.text ?? null])).toEqual([
      ["Tuần thường", "Đủ điều kiện sử dụng", "Đã điều chỉnh khoảng trong kỳ"],
      ["Tuần có khuyến mãi hoặc dịp lễ", "Chưa sử dụng", null],
    ]);
    const ready = trackedDetail(range.items[0], moved);
    expect(ready.lead).toBe("Khi thử điều chỉnh khoảng, sai số giảm tương đối khoảng 2,9%, đạt yêu cầu giảm hơn 1%.");
    expect(ready.value).toEqual({ label: "Mức điều chỉnh đã được chấp nhận", value: "Cận trên nới rộng 10%, cận dưới nới rộng 20%" });
    expect(ready.use?.text).toBe("Đã điều chỉnh khoảng của kỳ 7 ngày, 14 ngày");
    expect(ready.deep!.checks!.figures).toEqual([{ label: "Sai số của khoảng dự báo (trước → sau)", value: "0,484 → 0,47" }, { label: "Tỷ lệ số bán nằm trong khoảng (tham khảo)", value: "75% → 80%" }]);
    expect(ready.deep!.checks!.notes).toContain("Kiểm chứng trên 47 tuần.");
    expect(ready.deep!.guide.section).toBe("dieu-chinh-khoang-du-bao");
    expect(trackedDetail(range.items[1], moved).lead).toBe("Khi thử điều chỉnh khoảng, sai số tăng tương đối khoảng 0,8%, nên chưa sử dụng.");
    // A loss, not a share of sales nor a quantity: no unit given to it.
    expect(JSON.stringify(trackedDetail(range.items[1], moved).deep!.checks)).not.toMatch(/0,48\d?%| cái/);
  });
});

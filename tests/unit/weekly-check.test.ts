import { describe, expect, it } from "vitest";

import type { ForecastDetail } from "@/api/ai-insights";
import { chartScale, NONE_TEXT, ONE_LIMIT, ROUNDED_TEXT, weekBasis, weeklyCheck, type WeeklyCheck } from "@/pages/ai-insights/today/weekly-check";

type Details = NonNullable<ForecastDetail["forecast"]["details"]>;
type Week = { asOf: string; model?: number | null; mean28?: number | null; served?: number | null; actual?: number | null; days?: number };

const detail = (weeks: Week[], more: Partial<Details> = {}): ForecastDetail => ({
  asOf: "2026-12-28", stale: false, status: "OK",
  forecast: {
    model: "LIGHTGBM_V2", dailyRate: 1, totals: { d7: 7, d14: 14, d28: 28 }, wape: null, confidence: "MEDIUM", seriesDays: 90,
    details: {
      quantiles: null, drivers: [], events: [], selectionReason: "MODEL", warnings: [],
      backtest: { count: weeks.length, model: null, mean28: null, weeks: weeks.map((week) => ({ mean28: 0, model: 0, weekday: 0, ses: 0, croston: 0, ...week })) },
      ...more,
    } as unknown as Details,
  },
} as ForecastDetail);
/** "2 sát hơn · 1 lệch thêm": the tiles of the tally, in order. */
const tally = (view: WeeklyCheck) => view.tally.map((item) => `${item.weeks} ${item.label}`).join(" · ");
const check = (weeks: Week[], more: Partial<Details> = {}, unit = "cái") => weeklyCheck(detail(weeks, more), unit)!;
const w = (asOf: string, model: number | null, served: number | null, actual: number | null, more: Partial<Week> = {}): Week => ({ asOf, model, served, actual, ...more });
/** Weeks one after another from 30/11, each sold `actual`. */
const weeks = (pairs: Array<[number, number, number]>) => pairs.map(([model, served, actual], index) => w(["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"][index], model, served, actual));

/** The four weeks of KEMDUONGAM (Juno, 28/12/2026) as the service keeps them, newest first. */
const KEM = [
  w("2026-12-21", 10.141561141245212, 11.699838925448944, 1), w("2026-12-14", 9.039277579366942, 9.039277579366942, 13),
  w("2026-12-07", 9.515883056347043, 9.515883056347043, 10), w("2026-11-30", 8.82615427480426, 8.826154274804262, 8),
];
/** AOSOMIOX-M: both weeks changed by 1% or more, the forecast on both sides of the sales. */
const AOM = [w("2026-12-07", 3.416511608218464, 3.107560853895312, 7), w("2026-11-30", 3.140458592164631, 2.198321014515242, 2)];

describe("block B: how many weeks, how much on average, week by week", () => {
  it("says the weeks closer and farther and the mean gap as two answers (AOSOMIOX-M), the change from the raw figures", () => {
    const view = check(AOM);
    expect([view.total, view.n, view.m, view.kind]).toEqual([2, 2, 2, "MANY"]);
    expect(view.head).toBe("2 tuần kiểm tra · Cả 2 tuần có tổng dự báo thay đổi từ 1% trở lên");
    expect(tally(view)).toBe("1 Dự báo sát hơn · 1 Dự báo lệch thêm");
    expect(view.pair).toEqual({ label: "Mức lệch trung bình mỗi tuần", before: "2,4 cái", after: "2 cái" });
    // 2,36 → 2,04: about 0,3 less, not the 0,4 the rounded figures would make; so the note.
    expect(view.verdict).toBe("Lệch ít hơn khoảng 0,3 cái mỗi tuần.");
    expect(view.rounded).toBe(ROUNDED_TEXT);
    // S equals T: no line on all weeks, one table of measures.
    expect(view.allLine).toBeNull();
    expect(view.measures.map((table) => table.title)).toEqual(["Trên 2 tuần có tổng dự báo thay đổi từ 1% trở lên"]);
    expect(view.rows.map((row) => [row.span, row.move, row.result, row.gaps])).toEqual([
      ["01–07/12", "CLOSER", "Sát hơn 0,9", "1,1 → 0,2"], ["08–14/12", "FARTHER", "Lệch thêm 0,3", "3,6 → 3,9"],
    ]);
    expect([view.chart, view.detail]).toEqual([true, "PLAIN"]);
  });

  it("keeps the count and the mean apart when they point different ways", () => {
    // Two weeks a little closer, one far off: most weeks closer, the mean gap larger.
    const most = check(weeks([[12, 11, 10], [12, 11, 10], [10, 16, 10]]));
    expect([tally(most), most.pair!.before, most.pair!.after, most.verdict]).toEqual(["2 Dự báo sát hơn · 1 Dự báo lệch thêm", "1,3 cái", "2,7 cái", "Lệch thêm khoảng 1,3 cái mỗi tuần."]);
    // And the other way: most weeks farther, the mean gap smaller.
    const few = check(weeks([[10, 11, 10], [10, 11, 10], [20, 11, 10]]));
    expect([tally(few), few.pair!.before, few.pair!.after, few.verdict]).toEqual(["1 Dự báo sát hơn · 2 Dự báo lệch thêm", "3,3 cái", "1 cái", "Lệch ít hơn khoảng 2,3 cái mỗi tuần."]);
  });

  it("reads closer or farther from the two gaps, never from the way the forecast moved", () => {
    // Sold 5: 4 → 7 crosses the sales and lands farther (1 → 2); 4 → 6 crosses it at the same gap; 3 → 6 crosses it and is closer.
    const view = check(weeks([[4, 7, 5], [4, 6, 5], [3, 6, 5]]));
    expect(view.rows.map((row) => [row.move, row.result, row.gaps])).toEqual([
      ["FARTHER", "Lệch thêm 1", "1 → 2"], ["SAME", "Mức lệch không đổi", "1 → 1"], ["CLOSER", "Sát hơn 1", "2 → 1"],
    ]);
    expect(tally(view)).toBe("1 Dự báo sát hơn · 1 Dự báo lệch thêm · 1 Mức lệch không đổi");
    expect(view.verdict).toBe("Mức lệch trung bình không đổi.");
    // 0,66 → 0,44 shows as 0,7 → 0,4 beside a change of 0,22: said "khoảng 0,2".
    expect(check([w("2026-12-21", 3.66, 2.56, 3)]).rows[0]).toMatchObject({ result: "Sát hơn khoảng 0,2", gaps: "0,7 → 0,4" });
    // Every gap the same: one tile, no tiles of 0.
    expect(tally(check(weeks([[8, 12, 10], [12, 8, 10]])))).toBe("2 Mức lệch không đổi");
  });

  it("says all of T beside S when S leaves weeks out, with Tab 2's figures on the same weeks", () => {
    // Two weeks of four changed: 0 → 4 on them; over all four 2,5 → 4,5.
    const view = check([w("2026-12-21", 10, 14, 10), w("2026-12-14", 10, 6, 10), w("2026-12-07", 10, 10, 13), w("2026-11-30", 10, 10, 3)]);
    expect(view.head).toBe("4 tuần kiểm tra · 2 tuần có tổng dự báo thay đổi từ 1% trở lên");
    expect([tally(view), view.pair!.before, view.pair!.after]).toEqual(["2 Dự báo lệch thêm", "0 cái", "4 cái"]);
    expect(view.allLine).toBe("Tính trên cả 4 tuần đủ số liệu so sánh, sau điều chỉnh dự báo lệch thêm khoảng 2 cái mỗi tuần.");
    expect(view.measures.map((table) => [table.title, table.before.mae, table.after.mae])).toEqual([
      ["Trên 2 tuần có tổng dự báo thay đổi từ 1% trở lên", "0 cái", "4 cái"], ["Trên cả 4 tuần đủ số liệu so sánh", "2,5 cái", "4,5 cái"],
    ]);
  });

  it("tells one week by its own two gaps, never a mean, and keeps the other weeks (KEMDUONGAM)", () => {
    const view = check(KEM, {}, "hũ");
    expect([view.n, view.m, view.kind]).toEqual([4, 1, "ONE"]);
    expect(view.head).toBe("Chỉ 1/4 tuần có tổng dự báo thay đổi từ 1% trở lên.");
    expect(view.pair).toEqual({ label: "Mức lệch tuần 22–28/12", before: "9,1 hũ", after: "10,7 hũ" });
    expect([view.verdict, view.limits, view.rounded, view.tally]).toEqual(["Lệch thêm khoảng 1,6 hũ.", [ONE_LIMIT], null, []]);
    // All four weeks beside the one week, as Tab 2 says it on the same weeks.
    expect(view.allLine).toBe("Tính trên cả 4 tuần đủ số liệu so sánh, sau điều chỉnh dự báo lệch thêm khoảng 0,4 hũ mỗi tuần.");
    expect(ONE_LIMIT).toBe("Chưa đủ số tuần có thay đổi tổng dự báo để đánh giá hiệu quả lâu dài.");
    expect(view.rows.map((row) => row.result)).toEqual(["Tổng không đổi", "Tổng không đổi", "Tổng không đổi", "Lệch thêm 1,6"]);
    expect(view.rows.map((row) => row.gaps)).toEqual([null, null, null, "9,1 → 10,7"]);
    expect(view.measures[1]).toMatchObject({ title: "Trên cả 4 tuần đủ số liệu so sánh", before: { mae: "3,6 hũ" }, after: { mae: "4 hũ" } });
    expect(view.measures[0]).toMatchObject({ maeName: "Mức lệch (MAE trên 1 tuần, hũ)", before: { wape: "914%", bias: "Cao hơn 914%" } });
    expect(check([w("2026-12-21", 8, 12, 10)]).head).toBe("1 tuần kiểm tra · Tổng dự báo thay đổi từ 1% trở lên");
    expect(check([w("2026-12-21", 8, 12, 10)]).verdict).toBe("Mức lệch không đổi.");
  });

  it("says a change under 0,1 as such, and notes when the shown figures do not make the change", () => {
    // QUANJEAN-30: 0,64 → 0,68, shown 0,6 and 0,7.
    const small = check([w("2026-12-07", 4.356252435589983, 5.68068882109825, 5)]);
    expect([small.pair!.before, small.pair!.after, small.verdict, small.rounded]).toEqual(["0,6 cái", "0,7 cái", "Lệch thêm dưới 0,1 cái.", ROUNDED_TEXT]);
    expect(small.rows[0].result).toBe("Lệch thêm dưới 0,1");
    expect(check([w("2026-12-21", 10, 10.55, 10.3), w("2026-12-14", 10, 10.2, 10.15)]).verdict).toBe("Lệch ít hơn dưới 0,1 cái mỗi tuần.");
    expect(check([w("2026-12-21", 10, 10.33, 11)]).rounded).toBeNull();
    expect(check([w("2026-12-21", 10, 10.96, 11)]).pair!.after).toBe("Dưới 0,1 cái");
  });

  it("holds the 1% rule on the raw totals and never draws a change under 1% as none", () => {
    const view = check([w("2026-12-21", 100, 101, 90), w("2026-12-14", 100, 100.99, 90)]);
    expect(view.rows.map((row) => [row.state, row.result, row.gaps])).toEqual([["SMALL", "Tổng thay đổi dưới 1%", "10 → 11"], ["COMPARED", "Lệch thêm 1", "10 → 11"]]);
    expect(view.m).toBe(1);
  });

  it("counts nothing sold as a figure, not as missing; the shares are then not worked out", () => {
    const view = check([w("2026-12-21", 3, 2, 0), w("2026-12-14", 3, 5, 0)]);
    expect([view.m, view.verdict, view.limits]).toEqual([2, "Lệch thêm khoảng 0,5 cái mỗi tuần.", ["Các tuần so sánh không ghi nhận số bán ở những ngày được tính."]]);
    expect(view.measures[0]).toMatchObject({ before: { mae: "3 cái", wape: "—", bias: "—" }, notes: ["Không tính được tỷ lệ vì tổng thực bán bằng 0."] });
    expect(check([w("2026-12-21", 3, 2, 0)]).limits).toEqual([ONE_LIMIT, "Tuần này không ghi nhận số bán ở những ngày được tính."]);
  });

  it("names a rise from 0 in the scope instead of claiming 1% for it", () => {
    expect(check([w("2026-12-21", 0, 0, 1)]).rows[0].state).toBe("HELD");
    expect(check([w("2026-12-21", 0, 1.5, 1), w("2026-12-14", 2, 2, 1)]).head).toBe("Chỉ 1/2 tuần có tổng dự báo tăng từ 0.");
    expect(check([w("2026-12-21", 0, 1.5, 1)]).head).toBe("1 tuần kiểm tra · Tổng dự báo tăng từ 0");
    const many = check([w("2026-12-21", 0, 1.5, 1), w("2026-12-14", 2, 3, 1)]);
    expect(many.head).toBe("2 tuần kiểm tra · Cả 2 tuần có tổng dự báo thay đổi từ 1% trở lên hoặc tăng từ 0");
    expect(many.measures[0].title).toBe("Trên 2 tuần có tổng dự báo thay đổi từ 1% trở lên hoặc tăng từ 0");
    expect(many.notes).toContain("Tuần có dự báo gốc bằng 0 không tính được tỷ lệ thay đổi. Tuần đó vẫn được so sánh vì dự báo sau điều chỉnh lớn hơn 0.");
  });

  it("never fills a missing figure with 0: N, T and S are said apart", () => {
    const view = check([w("2026-12-21", 10, null, 4), w("2026-12-14", 10, 12, Number.NaN), w("2026-12-07", null, 12, 9), w("2026-11-30", 10, 12, 9)]);
    expect([view.total, view.n, view.m, view.missing]).toEqual([4, 1, 1, 3]);
    expect(view.rows.filter((row) => row.state === "MISSING").map((row) => [row.base, row.served, row.actual, row.result, row.gaps]))
      .toEqual([[null, 12, 9, "Chưa đủ số liệu so sánh", null], [10, 12, null, "Chưa đủ số liệu so sánh", null], [10, null, 4, "Chưa đủ số liệu so sánh", null]]);
    expect(view.head).toBe("Trong 4 tuần kiểm tra, 1 tuần đủ số liệu so sánh; 1 tuần có tổng dự báo thay đổi từ 1% trở lên.");
    const some = check([w("2026-12-21", 10, 12, 4), w("2026-12-14", 10, 12, 9), w("2026-12-07", 10, 10, 9), w("2026-11-30", null, 10, 9)]);
    expect(some.head).toBe("Trong 4 tuần kiểm tra, 3 tuần đủ số liệu so sánh; 2 tuần có tổng dự báo thay đổi từ 1% trở lên.");
    expect(some.allLine).toMatch(/^Tính trên cả 3 tuần đủ số liệu so sánh/);
    // No week with all three figures: nothing drawn, nothing to open; an older result without the forecasts served says so.
    expect([check([w("2026-12-21", 10, null, 4)]).lines, check([w("2026-12-21", 10, null, 4)]).detail]).toEqual([[NONE_TEXT.NO_PAIR, NONE_TEXT.NO_SERVED], null]);
    expect(check([w("2026-12-21", null, 12, 4)]).lines).toEqual([NONE_TEXT.NO_PAIR]);
  });

  it("gives each case with nothing to compare its own short layout, without a row that would repeat Tab 2", () => {
    // No week checked at all: one sentence.
    const empty = weeklyCheck(detail([]), "cái")!;
    expect([empty.kind, empty.lines, empty.detail, empty.chart]).toEqual(["NONE", [NONE_TEXT.NO_WEEKS], null, false]);
    expect(weeklyCheck(null, "cái")).toBeNull();
    // Model weeks, every total held: the days may still have moved; block A may be pointed at.
    const held = check([w("2026-12-21", 5, 5, 6), w("2026-12-14", 4, 4, 3)]);
    expect([held.kind, held.lines, held.held, held.detail, held.chart, held.measures]).toEqual(["NONE", ["Tổng dự báo không thay đổi trong cả 2 tuần được kiểm tra.", NONE_TEXT.DAYS_NOTE], true, null, false, []]);
    // Held on the weeks with all figures only: never "cả N tuần".
    expect(check([w("2026-12-21", 5, 5, 6), w("2026-12-14", 4, null, 3)]).lines[0]).toBe("Tổng dự báo không thay đổi ở 1/2 tuần đủ số liệu so sánh.");
    // A change of 0,5%: not called unchanged; the small change on all weeks in Tab 2's words.
    expect(check([w("2026-12-21", 20, 20.1, 18), w("2026-12-14", 20, 20, 18)]).lines)
      .toEqual([NONE_TEXT.SMALL, "Tính trên cả 2 tuần đủ số liệu so sánh, sau điều chỉnh mức lệch tăng dưới 0,1 cái mỗi tuần."]);
    // The recent average: the days cannot move; without the decisions nothing is claimed of them.
    const mean = (more: Partial<Details> = {}) => check([{ asOf: "2026-12-21", mean28: 3, served: 3, actual: 2 }, { asOf: "2026-12-14", mean28: 2, served: 2, actual: 1 }], { selectionReason: "LOW_VOLUME", ...more } as Partial<Details>);
    expect([mean().lines, mean().held]).toEqual([["Tổng dự báo không thay đổi trong cả 2 tuần được kiểm tra."], false]);
    // Each week's decision kept and none applied: nothing was adjusted.
    const decided = mean({ correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1, past: [{ asOf: "2026-12-21", scale: 1, reason: "INCONSISTENT" }, { asOf: "2026-12-14", scale: 1, reason: "NOT_ENOUGH_WINDOWS" }] } } as Partial<Details>);
    expect(decided.lines).toEqual([NONE_TEXT.APPLIED]);
    // The recent average can still get the level correction: a week moved by it is compared as any other.
    const level = check([{ asOf: "2026-12-21", mean28: 3, served: 3.6, actual: 4 }], { selectionReason: "LOW_VOLUME", correction: { scale: 1.2, reason: "APPLIED", windows: 3, medianRatio: 1.2, past: [{ asOf: "2026-12-21", scale: 1.2, reason: "APPLIED" }] } } as Partial<Details>);
    expect([level.m, level.verdict]).toEqual([1, "Lệch ít hơn khoảng 0,6 cái."]);
  });

  it("shows the days scored only when kept, and says which weeks lack them, their basis, or a week between them", () => {
    expect(check(KEM).notes).toEqual(["Kết quả này chưa lưu số ngày được tính và căn cứ điều chỉnh của từng tuần."]);
    const some = check([w("2026-12-21", 10, 12, 9, { days: 5 }), w("2026-12-07", 10, 12, 9)], { correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1, past: [{ asOf: "2026-12-21", scale: 1.2, reason: "APPLIED" }] } } as Partial<Details>);
    expect(some.rows.map((row) => row.days)).toEqual([null, 5]);
    expect(some.notes).toEqual([
      "Các tuần được kiểm tra không liền nhau: không phải mọi tuần trong khoảng thời gian này đều được kiểm tra.",
      "Kết quả này chưa lưu số ngày được tính của một số tuần.", "Một số tuần chưa lưu căn cứ điều chỉnh.",
    ]);
    expect(check([w("2026-12-21", 10, 12, 9, { days: 9 })]).rows[0].days).toBeNull();
  });
});

describe("block B: a checked week's own basis", () => {
  const decision = (asOf: string, scale: number, more: object = {}) => ({ asOf, scale, reason: scale === 1 ? "INCONSISTENT" as const : "APPLIED" as const, windows: 3, medianRatio: scale, recent: 3, noise: null, weeks: [], ...more });

  it("opens only from the week's own kept decision, marks a start only when both are known, says what was used", () => {
    const view = check([w("2026-12-21", 10, 12, 11), w("2026-12-14", 10, 10, 9), w("2026-12-07", 10, 10.5, 9)], {
      correction: { scale: 0.8, reason: "APPLIED", windows: 3, medianRatio: 0.8, past: [decision("2026-12-21", 1.2), decision("2026-12-14", 1)] },
    } as Partial<Details>);
    expect(view.rows.map((row) => [row.span, row.basis, row.mark, row.used])).toEqual([
      ["08–14/12", false, null, null], ["15–21/12", true, null, null], ["22–28/12", true, "Bắt đầu tự điều chỉnh mức bán", "Đã dùng: tự điều chỉnh mức bán tăng 20%"],
    ]);
    expect(view.detail).toBe("BASIS");
    // Today's decision (×0,8) is never read into a past week.
    expect(view.rows[2].week!.scale).toBe(1.2);
    expect(weekBasis(view.rows[2])).toMatchObject({
      title: "Căn cứ điều chỉnh tuần 22–28/12/2026", asOf: "Dữ liệu đến hết ngày 21/12/2026",
      lines: ["Đã áp dụng tăng 20% theo mức bán của mặt hàng.", "Các tuần đối chiếu gần đây có số bán ở ngày thường cao hơn dự báo gốc. Đạt đủ 4 điều kiện."],
    });
    expect(weekBasis(view.rows[1])!.lines).toEqual([
      "Chưa tự điều chỉnh mức bán vì các tuần đối chiếu còn lệch khác nhau.", "Tuần này không áp dụng tự điều chỉnh mức bán. Tổng dự báo của tuần không thay đổi sau điều chỉnh.",
    ]);
    expect(weekBasis(view.rows[0])).toBeNull();
  });

  it("says the recent weeks, the pooled share and the limit only as the week's decision kept them; the shop's part apart", () => {
    const read = [
      { from: "2026-11-23", to: "2026-11-29", days: 7, actual: 1, predicted: 3.3 }, { from: "2026-11-16", to: "2026-11-22", days: 6, actual: 1, predicted: 3.2 },
      { from: "2026-11-09", to: "2026-11-15", days: 7, actual: 1, predicted: 5 },
    ];
    const view = check([w("2026-11-30", 10, 7.7, 5)], {
      correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1, past: [decision("2026-11-30", 0.7, { medianRatio: 0.31, weeks: read, noise: { ratio: 0.26, low: 0.6, high: 1.66 } })] },
    } as Partial<Details>);
    const row = view.rows[0];
    expect(row.used).toBe("Đã dùng: tự điều chỉnh mức bán giảm 30% · điều chỉnh theo dữ liệu cửa hàng");
    expect(weekBasis(row)!.lines).toEqual([
      "Đã áp dụng giảm 30% theo mức bán của mặt hàng.", "Trong 3 tuần đối chiếu gần nhất, số bán đều thấp hơn dự báo gốc. Đạt đủ 4 điều kiện.",
      "Tính trên 3 tuần đối chiếu, số bán chỉ bằng 26% dự báo gốc.", "Mức giảm tính được 52%, áp dụng 30%.",
      "Tuần này dự báo được điều chỉnh theo mức bán của mặt hàng và các yếu tố của cửa hàng.",
    ]);
  });
});

it("says a level decision as kept, not applied, when the week's forecast did not move", () => {
  const view = check([w("2026-11-30", 10, 10, 6)], {
    correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1, past: [{ asOf: "2026-11-30", scale: 0.7, reason: "APPLIED", windows: 3, medianRatio: 0.7, recent: 3, noise: null, weeks: [] }] },
  } as Partial<Details>);
  const row = view.rows[0];
  expect(row.used).toBe("Quyết định điều chỉnh đã lưu: giảm 30%");
  expect(weekBasis(row)!.lines).toEqual([
    "Quyết định điều chỉnh đã lưu: giảm 30% theo mức bán của mặt hàng.", "Các tuần đối chiếu gần đây có số bán ở ngày thường thấp hơn dự báo gốc. Đạt đủ 4 điều kiện.",
    "Tổng dự báo của tuần không thay đổi so với dự báo gốc.",
  ]);
});

describe("block B: the chart's one axis", () => {
  it("starts at 0 and ends on a round figure over every value drawn", () => {
    const rows = (values: number[]) => check(values.map((value, index) => w(`2026-12-${String(7 + index * 7).padStart(2, "0")}`, value, value + 1, value))).rows;
    expect(chartScale(rows([2, 7]))).toEqual({ top: 8, ticks: [0, 2, 4, 6, 8] });
    expect(chartScale(rows([10.7]))).toEqual({ top: 15, ticks: [0, 5, 10, 15] });
    expect(chartScale(check([w("2026-12-21", 0, 0, 0)]).rows)).toEqual({ top: 1, ticks: [0, 1] });
  });
});

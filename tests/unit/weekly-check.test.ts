import { describe, expect, it } from "vitest";

import type { ForecastDetail } from "@/api/ai-insights";
import { NONE_TEXT, ONE_LIMIT, ROUNDED_TEXT, weeklyCheck } from "@/pages/ai-insights/today/weekly-check";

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
const check = (weeks: Week[], more: Partial<Details> = {}, unit = "cái") => weeklyCheck(detail(weeks, more), unit)!;
const w = (asOf: string, model: number | null, served: number | null, actual: number | null, more: Partial<Week> = {}): Week => ({ asOf, model, served, actual, ...more });

/** The four weeks of KEMDUONGAM (Juno, 28/12/2026) as the service keeps them, newest first. */
const KEM = [
  w("2026-12-21", 10.141561141245212, 11.699838925448944, 1), w("2026-12-14", 9.039277579366942, 9.039277579366942, 13),
  w("2026-12-07", 9.515883056347043, 9.515883056347043, 10), w("2026-11-30", 8.82615427480426, 8.826154274804262, 8),
];
/** AOSOMIOX-M: both weeks changed by 1% or more, the forecast on both sides of the sales. */
const AOM = [w("2026-12-07", 3.416511608218464, 3.107560853895312, 7), w("2026-11-30", 3.140458592164631, 2.198321014515242, 2)];

describe("block B: the weeks compared and their figures", () => {
  it("compares the one week whose total changed (KEMDUONGAM), and keeps all four weeks deeper down", () => {
    const view = check(KEM, {}, "hũ");
    expect([view.n, view.m, view.kind]).toEqual([4, 1, "ONE"]);
    const week = view.rows.find((row) => row.state === "COMPARED")!;
    expect([week.span, week.before!.toFixed(2), week.after!.toFixed(2), week.change!.toFixed(2)]).toEqual(["22–28/12", "9.14", "10.70", "1.56"]);
    expect(view.scope).toEqual(["So sánh 1/4 tuần được kiểm tra", "Tuần 22–28/12 · Tổng dự báo thay đổi từ 1% trở lên"]);
    expect(view.figures).toEqual({ base: "10,1 hũ", served: "11,7 hũ", actual: "1 hũ", beforeGap: "Lệch 9,1 hũ", afterGap: "Lệch 10,7 hũ" });
    expect(view.verdict).toBe("Sau điều chỉnh, dự báo lệch thêm khoảng 1,6 hũ.");
    expect(view.limits).toEqual([ONE_LIMIT]);
    expect(view.rounded).toBeNull();
    // Layer 2: the other weeks kept, newest first in the view, said why they are not compared.
    expect(view.rows.map((row) => row.result)).toEqual(["Tổng không đổi", "Tổng không đổi", "Tổng không đổi", "Lệch thêm 1,6"]);
    // Layer 3: the shares on that week only; all four weeks on their own, matching the analysis's MAE over the same weeks.
    expect(view.measures).toMatchObject({
      title: "Chỉ số trên 1 tuần có tổng dự báo thay đổi từ 1% trở lên", maeName: "Mức lệch (MAE trên 1 tuần, hũ)",
      before: { mae: "9,1 hũ", wape: "914%", bias: "Cao hơn 914%" }, after: { mae: "10,7 hũ", wape: "1.070%", bias: "Cao hơn 1.070%" },
      notes: ["Các tỷ lệ được tính trên số thực bán của các tuần so sánh.", "Tổng thực bán trong các tuần so sánh: 1 hũ."],
      all: { before: { mae: "3,6 hũ", total: "37,5 hũ" }, after: { mae: "4 hũ", total: "39,1 hũ" }, sold: "32 hũ" },
    });
    expect(view.chart).toBe(true);
  });

  it("averages the gap over the weeks compared only (AOSOMIOX-M), with the change worked out from the raw figures", () => {
    const view = check(AOM);
    expect([view.n, view.m, view.kind]).toEqual([2, 2, "MANY"]);
    expect(view.scope).toEqual(["So sánh 2 tuần được kiểm tra có tổng dự báo thay đổi từ 1% trở lên."]);
    expect([view.figures!.base, view.figures!.served]).toEqual(["2,4 cái", "2 cái"]);
    // 2,36 → 2,04: about 0,3 less, not the 0,4 the rounded figures would make; so the note.
    expect(view.verdict).toBe("Sau điều chỉnh, dự báo lệch ít hơn khoảng 0,3 cái mỗi tuần.");
    expect(view.rounded).toBe(ROUNDED_TEXT);
    // S equals T: no second table of all the weeks.
    expect(view.measures!.all).toBeNull();
    expect(view.measures!.maeName).toBe("Mức lệch trung bình mỗi tuần (MAE, cái)");
  });

  it("never takes the MAE of every week for the weeks compared when they differ", () => {
    // Two weeks of four changed: 0 → 4 on them; the analysis's MAE over all four would say 2,5 → 4,5.
    const view = check([w("2026-12-21", 10, 14, 10), w("2026-12-14", 10, 6, 10), w("2026-12-07", 10, 10, 13), w("2026-11-30", 10, 10, 3)]);
    expect([view.m, view.figures!.base, view.figures!.served]).toEqual([2, "0 cái", "4 cái"]);
    expect(view.scope).toEqual(["So sánh 2/4 tuần được kiểm tra có tổng dự báo thay đổi từ 1% trở lên."]);
    expect(view.measures!.all).toMatchObject({ before: { mae: "2,5 cái" }, after: { mae: "4,5 cái" } });
  });

  it("reads the change of the gaps, not of the forecasts: on both sides of the sales, and equal gaps the other way", () => {
    // 8 → 12 around 10: the forecast moved by 4, the gap did not move.
    const same = check([w("2026-12-21", 8, 12, 10)]);
    expect([same.verdict, same.rounded, same.rows[0].result]).toEqual(["Mức lệch không đổi sau điều chỉnh.", null, "Mức lệch không đổi"]);
    expect(same.scope[0]).toBe("So sánh 1 tuần được kiểm tra");
    // 7 → 12 around 10: 3 → 2, one less, though the forecast moved by 5.
    expect(check([w("2026-12-21", 7, 12, 10)]).verdict).toBe("Sau điều chỉnh, dự báo lệch ít hơn khoảng 1 cái.");
    // Gaps of opposite sides that offset in the totals still count week by week.
    const offset = check([w("2026-12-21", 10, 14, 12), w("2026-12-14", 10, 6, 8)]);
    expect([offset.figures!.base, offset.figures!.served, offset.verdict]).toEqual(["2 cái", "2 cái", "Mức lệch không đổi sau điều chỉnh."]);
    expect(offset.measures!.before.bias).toBe("Bằng nhau");
  });

  it("says a change under 0,1 as such, and notes when the shown figures do not make the change", () => {
    // QUANJEAN-30: 0,64 → 0,68, shown 0,6 and 0,7.
    const small = check([w("2026-12-07", 4.356252435589983, 5.68068882109825, 5)]);
    expect([small.figures!.beforeGap, small.figures!.afterGap, small.verdict, small.rounded]).toEqual(["Lệch 0,6 cái", "Lệch 0,7 cái", "Mức lệch tăng dưới 0,1 cái.", ROUNDED_TEXT]);
    expect(small.rows[0].result).toBe("Lệch tăng dưới 0,1");
    expect(check([w("2026-12-21", 10, 10.55, 10.3), w("2026-12-14", 10, 10.2, 10.15)]).verdict).toBe("Mức lệch giảm dưới 0,1 cái mỗi tuần.");
    // The shown gaps make the change said: no note; they make another one: the note.
    expect(check([w("2026-12-21", 10, 10.33, 11)]).rounded).toBeNull();
    const apart = check([w("2026-12-21", 10, 10.4, 10.26)]);
    expect([apart.figures!.beforeGap, apart.figures!.afterGap, apart.verdict, apart.rounded]).toEqual(["Lệch 0,3 cái", "Lệch 0,1 cái", "Sau điều chỉnh, dự báo lệch ít hơn khoảng 0,1 cái.", ROUNDED_TEXT]);
    // A positive figure that would show as 0.
    expect(check([w("2026-12-21", 10, 10.96, 11)]).figures!.afterGap).toBe("Lệch dưới 0,1 cái");
  });

  it("holds the 1% rule on the raw totals: 0,99% is not compared, 1% is", () => {
    const view = check([w("2026-12-21", 100, 101, 90), w("2026-12-14", 100, 100.99, 90)]);
    expect(view.rows.map((row) => [row.state, row.result])).toEqual([["SMALL", "Thay đổi dưới 1%"], ["COMPARED", "Lệch thêm 1"]]);
    expect(view.m).toBe(1);
  });

  it("counts nothing sold as a figure, not as missing; the shares are then not worked out", () => {
    const view = check([w("2026-12-21", 3, 2, 0), w("2026-12-14", 3, 5, 0)]);
    expect([view.m, view.verdict, view.limits]).toEqual([2, "Sau điều chỉnh, dự báo lệch thêm khoảng 0,5 cái mỗi tuần.", ["Các tuần so sánh không ghi nhận số bán ở những ngày được tính."]]);
    expect(view.measures).toMatchObject({ before: { mae: "3 cái", wape: "—", bias: "—" }, notes: ["Không tính được tỷ lệ vì tổng thực bán bằng 0."] });
    expect(check([w("2026-12-21", 3, 2, 0)]).limits).toEqual([ONE_LIMIT, "Tuần này không ghi nhận số bán ở những ngày được tính."]);
  });

  it("keeps the rule for a base of 0: 0 → 0 held, 0 → more compared and said in units", () => {
    expect(check([w("2026-12-21", 0, 0, 1)]).rows[0].state).toBe("HELD");
    const view = check([w("2026-12-21", 0, 1.5, 1), w("2026-12-14", 2, 2, 1)]);
    expect([view.m, view.scope[1]]).toEqual([1, "Tuần 22–28/12 · Tổng dự báo từ 0 lên 1,5 cái"]);
    expect(view.notes).toContain("Tuần có dự báo gốc bằng 0 không tính được tỷ lệ thay đổi. Tuần đó vẫn được so sánh vì dự báo sau điều chỉnh lớn hơn 0.");
    // Several weeks, one of them from 0: the scope and the measures name the exception instead of claiming 1% for each.
    const many = check([w("2026-12-21", 0, 1.5, 1), w("2026-12-14", 2, 3, 1)]);
    expect(many.scope).toEqual(["So sánh 2 tuần được kiểm tra có tổng dự báo thay đổi từ 1% trở lên hoặc tăng từ 0."]);
    expect(many.measures!.title).toBe("Chỉ số trên 2 tuần có tổng dự báo thay đổi từ 1% trở lên hoặc tăng từ 0");
  });

  it("never fills a missing figure with 0: the week is listed, not compared, and counted apart", () => {
    const view = check([w("2026-12-21", 10, null, 4), w("2026-12-14", 10, 12, Number.NaN), w("2026-12-07", null, 12, 9), w("2026-11-30", 10, 12, 9)]);
    expect([view.n, view.m, view.missing]).toEqual([1, 1, 3]);
    expect(view.rows.filter((row) => row.state === "MISSING").map((row) => [row.base, row.served, row.actual, row.result]))
      .toEqual([[null, 12, 9, "Chưa đủ số liệu so sánh"], [10, 12, null, "Chưa đủ số liệu so sánh"], [10, null, 4, "Chưa đủ số liệu so sánh"]]);
    expect(view.notes[0]).toBe("Có 3 tuần chưa đủ số liệu để so sánh trước và sau điều chỉnh; các tuần này không được tính.");
    // The counts are of the weeks with all figures, said so, out of the weeks checked.
    expect(view.scope[0]).toBe("So sánh 1 tuần có đủ số liệu, trong 4 tuần được kiểm tra.");
    expect(check([w("2026-12-21", 10, 12, 4), w("2026-12-14", 10, 10, 9), w("2026-12-07", 10, null, 9)]).scope[0]).toBe("So sánh 1/2 tuần có đủ số liệu, trong 3 tuần được kiểm tra.");
    expect(check([w("2026-12-21", 10, 12, 4), w("2026-12-14", 10, 12, 9), w("2026-12-07", 10, 10, 9), w("2026-11-30", null, 10, 9)]).scope[0])
      .toBe("So sánh 2/3 tuần có đủ số liệu và có tổng dự báo thay đổi từ 1% trở lên, trong 4 tuần được kiểm tra.");
    expect(check([w("2026-12-21", 10, null, 4)]).lines).toEqual([NONE_TEXT.NO_PAIR]);
    expect(weeklyCheck(detail([]), "cái")).toBeNull();
  });

  it("says why nothing is compared, by what is known", () => {
    // Model weeks, every total held: the days may still have moved.
    const held = check([w("2026-12-21", 5, 5, 6), w("2026-12-14", 4, 4, 3)]);
    expect([held.kind, held.lines, held.table, held.figures, held.measures, held.chart])
      .toEqual(["NONE", ["Tổng dự báo không thay đổi trong cả 2 tuần được kiểm tra.", NONE_TEXT.DAYS_NOTE], "HELD", null, null, false]);
    // A change of 0,5%: not called unchanged.
    expect(check([w("2026-12-21", 20, 20.1, 18), w("2026-12-14", 20, 20, 18)]).lines).toEqual([NONE_TEXT.SMALL, NONE_TEXT.SMALL_NOTE]);
    // The recent average: the days cannot move; without the decisions nothing is claimed of them.
    const mean = (more: Partial<Details> = {}) => check([{ asOf: "2026-12-21", mean28: 3, served: 3, actual: 2 }, { asOf: "2026-12-14", mean28: 2, served: 2, actual: 1 }], { selectionReason: "LOW_VOLUME", ...more } as Partial<Details>);
    expect([mean().lines, mean().table]).toEqual([["Tổng dự báo không thay đổi trong cả 2 tuần được kiểm tra."], "HELD"]);
    // Each week's decision kept and none applied: nothing was adjusted.
    const decided = mean({ correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1, past: [{ asOf: "2026-12-21", scale: 1, reason: "INCONSISTENT" }, { asOf: "2026-12-14", scale: 1, reason: "NOT_ENOUGH_WINDOWS" }] } } as Partial<Details>);
    expect([decided.lines, decided.table]).toEqual([[NONE_TEXT.APPLIED], "NONE"]);
    // The recent average can still get the level correction: a week moved by it is compared as any other.
    const level = check([{ asOf: "2026-12-21", mean28: 3, served: 3.6, actual: 4 }], { selectionReason: "LOW_VOLUME", correction: { scale: 1.2, reason: "APPLIED", windows: 3, medianRatio: 1.2, past: [{ asOf: "2026-12-21", scale: 1.2, reason: "APPLIED" }] } } as Partial<Details>);
    expect([level.m, level.verdict]).toEqual([1, "Sau điều chỉnh, dự báo lệch ít hơn khoảng 0,6 cái."]);
  });

  it("shows the days scored only when kept, and says which weeks lack them, their basis, or a week between them", () => {
    const none = check(KEM);
    expect(none.rows.every((row) => row.days === null)).toBe(true);
    // Both missing for every week: one sentence.
    expect(none.notes).toEqual(["Kết quả này chưa lưu số ngày được tính và căn cứ điều chỉnh của từng tuần."]);
    const some = check([w("2026-12-21", 10, 12, 9, { days: 5 }), w("2026-12-07", 10, 12, 9)], { correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1, past: [{ asOf: "2026-12-21", scale: 1.2, reason: "APPLIED" }] } } as Partial<Details>);
    expect(some.rows.map((row) => row.days)).toEqual([null, 5]);
    expect(some.notes).toEqual([
      "Các tuần được kiểm tra không liền nhau: không phải mọi tuần trong khoảng thời gian này đều được kiểm tra.",
      "Kết quả này chưa lưu số ngày được tính của một số tuần.", "Một số tuần chưa lưu căn cứ điều chỉnh.",
    ]);
    // Days out of range are not taken as a count.
    expect(check([w("2026-12-21", 10, 12, 9, { days: 9 })]).rows[0].days).toBeNull();
  });

  it("opens a week's basis only from its own kept decision, and marks a start only when both decisions are known", () => {
    const decision = (asOf: string, scale: number) => ({ asOf, scale, reason: scale === 1 ? "INCONSISTENT" as const : "APPLIED" as const, windows: 3, medianRatio: scale, recent: 3, noise: null, weeks: [] });
    const view = check([w("2026-12-21", 10, 12, 11), w("2026-12-14", 10, 10, 9), w("2026-12-07", 10, 10.5, 9)], {
      correction: { scale: 0.8, reason: "APPLIED", windows: 3, medianRatio: 0.8, past: [decision("2026-12-21", 1.2), decision("2026-12-14", 1)] },
    } as Partial<Details>);
    expect(view.rows.map((row) => [row.span, row.basis, row.mark])).toEqual([
      ["08–14/12", false, null], ["15–21/12", true, null], ["22–28/12", true, "Bắt đầu tự điều chỉnh mức bán"],
    ]);
    // Today's decision (×0,8) is never read into a past week.
    expect(view.rows[2].week!.scale).toBe(1.2);
  });
});

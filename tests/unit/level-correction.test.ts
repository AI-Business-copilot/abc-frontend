import { describe, expect, it } from "vitest";

import type { ForecastCorrection } from "@/api/ai-insights";
import { decisionLabel, levelCorrectionView } from "@/pages/ai-insights/today/level-correction";

const weeks = [
  { from: "2026-12-04", to: "2026-12-10", days: 4, actual: 4, predicted: 8 },
  { from: "2026-11-06", to: "2026-11-12", days: 3, actual: 1, predicted: 4 },
  { from: "2026-10-30", to: "2026-11-05", days: 7, actual: 9, predicted: 6 },
  { from: "2026-10-02", to: "2026-10-08", days: 7, actual: 7, predicted: 7 },
];

describe("level correction", () => {
  it("names the first condition not met, keeps the ones before as met and does not judge the ones after", () => {
    const correction: ForecastCorrection = { scale: 1, reason: "INCONSISTENT", windows: 4, medianRatio: 0.75, weeks, recent: 3, noise: { ratio: 0.84, low: 0.64, high: 1.56 } };
    const view = levelCorrectionView(correction)!;
    expect(view.lead).toBe("Các tuần gần đây có lúc bán nhiều hơn, có lúc bán ít hơn dự báo. Hệ thống chưa nhận thấy sai lệch kéo dài về một phía nên chưa điều chỉnh mức bán của mặt hàng.");
    expect(view.checks.map((check) => [check.title, check.state])).toEqual([
      ["Đủ dữ liệu để đối chiếu", "PASS"],
      ["Sai lệch kéo dài về cùng một phía", "FAIL"],
      ["Mức lệch đủ lớn", "SKIPPED"],
      ["Mức điều chỉnh đủ đáng kể", "SKIPPED"],
    ]);
    expect(view.checks.map((check) => check.need)).toEqual([
      "Cần ít nhất 2 tuần hợp lệ.",
      "Các tuần được xét phải lệch trên 10% và cùng một phía.",
      "Mức lệch chung phải vượt mức dao động thường gặp.",
      "Mức cần điều chỉnh phải từ 5% trở lên.",
    ]);
    expect(view.checks[1].detail).toBe("3 tuần đối chiếu gần nhất có số bán lần lượt thấp hơn 50%, thấp hơn 75% và cao hơn 50% so với dự báo gốc.");
    expect(view.weeks.map((week) => week.recent)).toEqual([true, true, true, false]);
  });

  it("tells a correction made, with the size it needed", () => {
    const view = levelCorrectionView({ scale: 1.4, reason: "APPLIED", windows: 2, medianRatio: 1.6, recent: 2, weeks: weeks.slice(0, 2), noise: { ratio: 1.6, low: 0.8, high: 1.25 } })!;
    expect(view.lead).toBe("Các tuần gần đây liên tục bán nhiều hơn dự báo và đã đạt đủ điều kiện điều chỉnh. Mức bán của mặt hàng được điều chỉnh tăng 40%.");
    expect(view.checks.every((check) => check.state === "PASS")).toBe(true);
    // With only two weeks both are judged, which is what "at least two weeks" allows.
    expect(view.checks[1].detail).toBe("2 tuần đối chiếu gần nhất có số bán thấp hơn dự báo gốc lần lượt 50% và 75%.");
    expect(view.checks[2].detail).toBe("Tính chung 2 tuần, số bán bằng 160% dự báo. Điều kiện cần là dưới 80% hoặc trên 125%.");
    expect(view.checks[3].detail).toBe("Mức cần điều chỉnh tính được: tăng khoảng 40%.");
    // 1 + 0,6 × 2/3 = 1,4: inside the limits, nothing was cut.
    expect(view).toMatchObject({ limited: false });
    expect(view.needed).toBeCloseTo(1.4);
    // Worked out at −36%, applied at the floor of ×0,7: cut to the limits.
    const cut = levelCorrectionView({ scale: 0.7, reason: "APPLIED", windows: 6, medianRatio: 0.58 })!;
    expect(cut.limited).toBe(true);
    expect(cut.checks[3].detail).toBe("Mức cần điều chỉnh tính được: giảm khoảng 36%.");
  });

  it("still reads an older analysis that kept only the decision", () => {
    const view = levelCorrectionView({ scale: 1, reason: "NOT_ENOUGH_WINDOWS", windows: 1, medianRatio: 1.1 })!;
    expect(view.checks[0]).toMatchObject({ state: "FAIL", detail: "Hiện có 1 tuần hợp lệ." });
    expect(view.weeks).toEqual([]);
    expect(levelCorrectionView(undefined)).toBeNull();
  });

  it("labels each past week's decision briefly", () => {
    expect(decisionLabel(1.2, "APPLIED")).toBe("Có, ×1,2");
    expect(decisionLabel(1, "INCONSISTENT")).toBe("Không: lệch không cùng chiều");
    expect(decisionLabel(1, "WITHIN_NOISE")).toBe("Không: lệch trong mức ngẫu nhiên");
  });
});

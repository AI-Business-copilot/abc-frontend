import { describe, expect, it } from "vitest";

import { adjustmentSentence, factorText, segmentLabel } from "@/pages/ai-insights/replenishment/forecast-factors";

describe("the shop's own factors in the forecast explanation", () => {
  it("names the factors that moved the next 28 days", () => {
    const moved = [0.76, 0.76, 0.76, ...Array(25).fill(1)];
    expect(adjustmentSentence({ promotion: 1.4, events: { shopping_day: { buildup: 0.76 } } }, moved)).toBe(
      "Dự báo đã được chỉnh theo cách cửa hàng thực sự bán trong các lần trước: ngày khuyến mãi +40%; trước và trong ngày hội mua sắm −24%.",
    );
  });

  it("says nothing when the factors fall outside the window or nothing was sent", () => {
    expect(adjustmentSentence({ events: { tet: { buildup: 1.5 } } }, Array(28).fill(1))).toBeNull();
    expect(adjustmentSentence(undefined, [1.2, ...Array(27).fill(1)])).toBeNull();
    expect(adjustmentSentence({ promotion: 1.3 }, undefined)).toBeNull();
  });

  it("describes a segment by how its products reacted", () => {
    expect(segmentLabel("gift:STRONG_UP")).toBe("Các sản phẩm bán tăng mạnh dịp tặng quà");
    expect(segmentLabel("PROMOTION:FLAT")).toBe("Các sản phẩm bán gần như không đổi khi khuyến mãi");
  });
});

describe("factor check wording", () => {
  const base = { scope: "SHOP" as const, segment: null, status: "WAITING" as const, waitingFor: "CHECK" as const, value: 1.2,
    evidence: { days: 40, occasions: 3, weeks: 6 }, required: { days: 30, occasions: 3, weeks: 0 }, check: null };
  it("says a promotion or event waits for its own newest occasions, the weekday pattern for the newest weeks", () => {
    expect(factorText({ ...base, key: "PROMOTION" })).toBe("Đủ dữ liệu, đang chờ các đợt khuyến mãi gần nhất đủ ngày bán để kiểm chứng.");
    expect(factorText({ ...base, key: "EVENT", group: "gift", phase: "BUILDUP" })).toBe("Đủ dữ liệu, đang chờ các dịp gần nhất đủ ngày bán để kiểm chứng.");
    expect(factorText({ ...base, key: "WEEKDAY", value: null })).toBe("Đủ dữ liệu, đang chờ kiểm chứng trên 2 tuần gần nhất.");
  });
});

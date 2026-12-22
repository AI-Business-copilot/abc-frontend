import { describe, expect, it } from "vitest";

import { adjustmentSentence, behaviourLines, factorRows, factorText, intervalText, segmentLabel } from "@/pages/ai-insights/replenishment/forecast-factors";

describe("the shop's own factors in the forecast explanation", () => {
  it("names the factors that moved the next 28 days", () => {
    const moved = [0.76, 0.76, 0.76, ...Array(25).fill(1)];
    expect(adjustmentSentence({ promotion: 1.4, events: { shopping_day: { buildup: 0.76 } } }, moved)).toBe(
      "Dự báo đã được chỉnh theo cách cửa hàng thực sự bán trong các lần trước: ngày khuyến mãi +40%; trước và trong ngày hội mua sắm −24%.",
    );
  });

  it("names the shop's own context for promotions inside an event", () => {
    const moved = [1.2, ...Array(27).fill(1)];
    expect(adjustmentSentence({ events: { gift: { buildup: 1.3 } }, overlaps: { gift: { buildup: 0.8 } } }, moved)).toBe(
      "Dự báo đã được chỉnh theo cách cửa hàng thực sự bán trong các lần trước: trước và trong dịp tặng quà +30%; khuyến mãi trùng dịp tặng quà thêm −20%.",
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

describe("promotions inside an event, as a context of their own", () => {
  const context = { key: "PROMO_EVENT" as const, scope: "SHOP" as const, segment: null, group: "gift" as const, phase: "BUILDUP" as const,
    status: "READY" as const, value: 0.82, combined: 1.54, evidence: { days: 72, occasions: 3, weeks: 3 }, required: { days: 20, occasions: 2, weeks: 0 },
    check: { before: 0.28, after: 0.11, days: 48 } };
  it("shows a row once the shop has had one, saying what the two factors alone missed and what it comes to all told", () => {
    const rows = factorRows({ measuredAt: "2026-12-16", days: 900, products: 8, factors: [context] }, undefined, "v");
    const row = rows.find((item) => item.key === "PROMO_EVENT-gift-BUILDUP");
    expect(row?.label).toBe("Khuyến mãi trùng dịp tặng quà — trước và trong dịp");
    expect(row?.state).toBe("IN_USE");
    expect(row?.text).toBe("Đủ dữ liệu và đã kiểm chứng (bán thực thấp hơn 18% so với nhân riêng hệ số khuyến mãi và hệ số dịp; tính chung cả khuyến mãi và dịp: ×1,5 so với mô hình), nên dự báo những ngày này được chỉnh theo. Thử trên các dịp có khuyến mãi gần nhất: sai lệch 28% → 11%.");
    expect(rows.some((item) => item.key.startsWith("PROMO_EVENT-gift-AFTER"))).toBe(false);
  });
  it("waits on its own occasions and needs no change when the product of the two already fits", () => {
    expect(factorText({ ...context, status: "WAITING", waitingFor: "DATA", value: null, combined: null, evidence: { days: 24, occasions: 1, weeks: 1 } }))
      .toBe("Đang chờ thêm dữ liệu: 1/2 dịp có khuyến mãi, 24/20 ngày bán.");
    expect(factorText({ ...context, status: "NO_CHANGE", value: 1.02 })).toBe("Đủ dữ liệu, nhân hệ số khuyến mãi với hệ số dịp đã sát với thực tế nên không cần chỉnh thêm.");
  });
});

describe("the shop's calibration of the expected range", () => {
  const ready = {
    status: "READY" as const, weeks: 525, coverage80: 0.79, scales: { p05: 0.96, p10: 0.85, p25: 0.68, p75: 1.29, p90: 1.14, p95: 1.15 },
    check: { weeks: 157, before: 0.458, after: 0.445, coverageBefore: 0.803, coverageAfter: 0.815 },
  };
  it("says how each side moved and what the check showed", () => {
    expect(intervalText(ready)).toBe(
      "Đang dùng: cận trên nới rộng 14%, cận dưới thu hẹp 15%. Trước đây 79% số tuần nằm trong khoảng dự kiến (cam kết 80%). Thử trên 157 tuần gần nhất: tỷ lệ nằm trong khoảng 80% → 82%.",
    );
    expect(intervalText({ ...ready, status: "WAITING", waitingFor: "DATA", weeks: 12, scales: null, coverage80: 0.7, check: null }))
      .toBe("Đang chờ thêm dữ liệu: 12/60 tuần trọn vẹn.");
    expect(intervalText({ ...ready, status: "WAITING", waitingFor: "DATA", weeks: 12, requiredWeeks: 80, scales: null, coverage80: 0.7, check: null }))
      .toBe("Đang chờ thêm dữ liệu: 12/80 tuần trọn vẹn.");
  });
  it("adds a row per kind of week to the forecast check", () => {
    const rows = factorRows({ measuredAt: "2026-12-16", days: 1, products: 1, factors: [], intervals: {
      ORDINARY: { ...ready, status: "NOT_HELPFUL" }, SPECIAL: ready,
    } }, undefined, "v");
    expect(rows.filter((row) => row.key.startsWith("INTERVAL-")).map((row) => [row.label, row.state])).toEqual([
      ["Khoảng dự kiến — tuần thường", "NOT_HELPFUL"], ["Khoảng dự kiến — tuần có khuyến mãi hoặc dịp", "IN_USE"],
    ]);
  });
});

describe("how a product reacted, in the forecast check", () => {
  it("says why a product did not take its category's reaction", () => {
    const none = { segment: null, source: "NONE" as const, reaction: null, lift: null, occasions: 0 };
    expect(behaviourLines({
      gift: { ...none, lift: 1, occasions: 2, declined: "OWN_DIFFERS" },
      PROMOTION: { ...none, declined: "CATEGORY_MIXED" },
      shopping_day: { segment: "shopping_day:STRONG_UP", source: "CATEGORY", reaction: "STRONG_UP", lift: 1.5, occasions: 0 },
    })).toEqual([
      "Khuyến mãi: chưa đủ dữ liệu riêng; các sản phẩm cùng danh mục phản ứng khác nhau nên chưa dựa vào danh mục.",
      "Dịp tặng quà: chưa đủ dữ liệu riêng (+0% qua 2 dịp), nhưng khác cách bán của danh mục nên không áp theo danh mục.",
      "Ngày hội mua sắm: chưa đủ dữ liệu riêng, theo cả danh mục thì bán tăng mạnh.",
    ]);
  });
});

describe("the month cycle of the shop", () => {
  const month = { key: "MONTH_CYCLE" as const, scope: "SHOP" as const, segment: null, status: "WAITING" as const, waitingFor: "DATA" as const, value: null,
    evidence: { days: 1800, occasions: 3, weeks: 0 }, required: { days: 0, occasions: 8, weeks: 0 }, check: null };
  it("shows a row after the weekday pattern that waits for whole months", () => {
    const rows = factorRows({ measuredAt: "2026-12-21", days: 1800, products: 30, factors: [month] }, undefined, "v");
    const keys = rows.map((row) => row.key);
    expect(keys.indexOf("MONTH_CYCLE")).toBe(keys.indexOf("WEEKDAY") + 1);
    const row = rows.find((item) => item.key === "MONTH_CYCLE");
    expect([row?.label, row?.scope, row?.state]).toEqual(["Chu kỳ trong tháng", "Cả cửa hàng", "WAITING"]);
    expect(row?.text).toBe("Đang chờ thêm dữ liệu: 3/8 tháng đủ ngày bán thường để so sánh.");
    expect(factorText({ ...month, waitingFor: "CHECK" })).toBe("Đủ dữ liệu, đang chờ kiểm chứng trên 2 tháng gần nhất.");
  });
  it("gives the three phases once in use, checked on the newest two months", () => {
    const ready = { ...month, status: "READY" as const, waitingFor: undefined, values: [1.1, 1, 0.9], evidence: { days: 5200, occasions: 9, weeks: 0 },
      check: { before: 0.2, after: 0.17, days: 1200 } };
    expect(factorText(ready)).toBe("Đủ dữ liệu và đã kiểm chứng (Ngày 1–10 ×1,1 · ngày 11–20 ×1 · ngày 21–cuối tháng ×0,9), nên dự báo những ngày này được chỉnh theo. Thử trên 2 tháng gần nhất: sai lệch 20% → 17%.");
    expect(adjustmentSentence({ month_cycle: [1.1, 1, 0.9] }, [1.1, ...Array(27).fill(1)]))
      .toBe("Dự báo đã được chỉnh theo cách cửa hàng thực sự bán trong các lần trước: chu kỳ đầu, giữa và cuối tháng.");
  });
  it("leaves the row out for an analysis made before the month cycle existed", () => {
    expect(factorRows({ measuredAt: "2026-12-01", days: 10, products: 1, factors: [] }, undefined, "v").some((row) => row.key === "MONTH_CYCLE")).toBe(false);
  });
});

describe("a factor that did not make the whole forecast closer", () => {
  it("says so with the check of the whole forecast, not its own", () => {
    const factor = { key: "PROMOTION" as const, scope: "SHOP" as const, segment: null, status: "NOT_HELPFUL" as const, rejectedBy: "SYSTEM" as const, value: 1.2,
      evidence: { days: 120, occasions: 5, weeks: 10 }, required: { days: 30, occasions: 3, weeks: 0 },
      check: { before: 0.3, after: 0.2, days: 48 }, systemCheck: { before: 0.12, after: 0.14, groups: 16 } };
    expect(factorText(factor)).toBe("Đủ dữ liệu (bán thực cao hơn dự báo 20%) nhưng khi tính chung với các hệ số đang dùng, dự báo không sát hơn, nên chưa dùng. Thử trên các đợt khuyến mãi gần nhất, tính cả các hệ số đang dùng: sai lệch 12% → 14%.");
  });
});

describe("the product's level after the forecast model changed", () => {
  it("says the new model is gathering its own weeks instead of a bare wait", () => {
    const rows = factorRows({ measuredAt: "2026-12-22", days: 10, products: 1, factors: [] },
      { scale: 1, reason: "NOT_ENOUGH_WINDOWS", windows: 0, medianRatio: null, modelSince: "2026-12-21" }, "v");
    expect(rows.find((row) => row.key === "LEVEL")?.text)
      .toBe("Mô hình dự báo vừa được cập nhật, đang chờ đủ 2 tuần so sánh của mô hình mới (đã có 0/2 tuần, mô hình mới dự báo từ ngày 21/12).");
    const plain = factorRows({ measuredAt: "2026-12-22", days: 10, products: 1, factors: [] }, { scale: 1, reason: "NOT_ENOUGH_WINDOWS", windows: 1, medianRatio: null }, "v");
    expect(plain.find((row) => row.key === "LEVEL")?.text).toBe("Đang chờ thêm dữ liệu: 1/2 tuần so sánh được.");
  });
});

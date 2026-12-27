import { describe, expect, it } from "vitest";

import { adjustmentSentence, behaviourLines, factorDetail, factorRows, factorText, intervalText, segmentLabel, rowGuide } from "@/pages/ai-insights/replenishment/forecast-factors";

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
    expect(factorText({ ...base, key: "PROMOTION" })).toBe("Đã đủ dữ liệu để học, nhưng cần thêm dữ liệu từ các đợt khuyến mãi gần nhất để kiểm chứng.");
    expect(factorText({ ...base, key: "EVENT", group: "gift", phase: "BUILDUP" })).toBe("Đã đủ dữ liệu để học, nhưng cần thêm dữ liệu từ các dịp gần nhất để kiểm chứng.");
    expect(factorText({ ...base, key: "WEEKDAY", value: null })).toBe("Đã đủ dữ liệu để học, đang chờ đủ 2 tuần gần nhất để kiểm chứng mức điều chỉnh.");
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
    expect(row?.text).toBe("Khi khuyến mãi trùng dịp lễ, việc điều chỉnh thêm giúp giảm sai số đạt mức yêu cầu khi kiểm chứng. Hệ thống sẽ áp dụng điều chỉnh này vào những ngày có cả hai yếu tố. Hệ số điều chỉnh bổ sung: ×0,82 (−18%). Sai số khi kiểm chứng trên các dịp có khuyến mãi gần nhất: 28% → 11%, giảm khoảng 60,7% — đạt yêu cầu tối thiểu 5%.");
    expect(rows.some((item) => item.key.startsWith("PROMO_EVENT-gift-AFTER"))).toBe(false);
  });
  it("waits on its own occasions and needs no change when the product of the two already fits", () => {
    expect(factorText({ ...context, status: "WAITING", waitingFor: "DATA", value: null, combined: null, evidence: { days: 24, occasions: 1, weeks: 1 } }))
      .toBe("Đã đủ lượng dữ liệu bán hàng, nhưng mới ghi nhận 1 dịp có khuyến mãi. Hệ thống cần ít nhất 2 dịp có khuyến mãi để học mức điều chỉnh. Số dịp có khuyến mãi: 1/2 dịp — chưa đủ. Lượt mặt hàng-ngày: 24 lượt · đã đủ (cần ít nhất 20).");
    expect(factorText({ ...context, status: "NO_CHANGE", value: 1.02 })).toBe("Sau khi đã tính đến ảnh hưởng riêng của khuyến mãi và dịp lễ, mức cần điều chỉnh thêm dưới 5% nên hệ thống không điều chỉnh thêm.");
  });
});

describe("the shop's calibration of the expected range", () => {
  const ready = {
    status: "READY" as const, weeks: 525, coverage80: 0.79, scales: { p05: 0.96, p10: 0.85, p25: 0.68, p75: 1.29, p90: 1.14, p95: 1.15 },
    check: { weeks: 157, before: 0.458, after: 0.445, coverageBefore: 0.803, coverageAfter: 0.815 },
  };
  it("says how each side moved and what the check showed", () => {
    expect(intervalText(ready)).toBe(
      "Khi kiểm chứng trên các tuần gần nhất, việc điều chỉnh giúp giảm sai số của khoảng dự báo đạt mức yêu cầu nên hệ thống sử dụng. Cận trên nới rộng 14%, cận dưới thu hẹp 15%. Sai số của khoảng dự báo trên 157 tuần kiểm chứng: 0,458 → 0,445, giảm khoảng 2,8% (yêu cầu giảm ít nhất 1%). Tỷ lệ số bán nằm trong khoảng (tham khảo, mục tiêu khoảng 80%): 80% → 82%.",
    );
    expect(intervalText({ ...ready, status: "WAITING", waitingFor: "DATA", weeks: 12, scales: null, coverage80: 0.7, check: null }))
      .toBe("Chưa đủ số tuần bán hàng trọn vẹn để học cách điều chỉnh khoảng dự báo. Số tuần trọn vẹn: 12/60.");
    expect(intervalText({ ...ready, status: "WAITING", waitingFor: "DATA", weeks: 12, requiredWeeks: 80, scales: null, coverage80: 0.7, check: null }))
      .toBe("Chưa đủ số tuần bán hàng trọn vẹn để học cách điều chỉnh khoảng dự báo. Số tuần trọn vẹn: 12/80.");
  });
  it("adds a row per kind of week to the forecast check", () => {
    const rows = factorRows({ measuredAt: "2026-12-16", days: 1, products: 1, factors: [], intervals: {
      ORDINARY: { ...ready, status: "NOT_HELPFUL" }, SPECIAL: ready,
    } }, undefined, "v");
    expect(rows.filter((row) => row.key.startsWith("INTERVAL-")).map((row) => [row.label, row.state])).toEqual([
      ["Khoảng dự báo — tuần thường", "NOT_HELPFUL"], ["Khoảng dự báo — tuần có khuyến mãi hoặc dịp lễ", "IN_USE"],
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
    expect([row?.label, row?.scope, row?.state]).toEqual(["Chu kỳ tháng", "Cả cửa hàng", "WAITING"]);
    expect(row?.text).toBe("Đang chờ thêm dữ liệu: 3/8 tháng đủ ngày bán thường để so sánh.");
    expect(factorText({ ...month, waitingFor: "CHECK" })).toBe("Đã đủ dữ liệu để học, đang chờ đủ 2 tháng gần nhất để kiểm chứng mức điều chỉnh.");
  });
  it("gives the three phases once in use, checked on the newest two months", () => {
    const ready = { ...month, status: "READY" as const, waitingFor: undefined, values: [1.1, 1, 0.9], evidence: { days: 5200, occasions: 9, weeks: 0 },
      check: { before: 0.2, after: 0.17, days: 1200 } };
    expect(factorText(ready)).toBe("Đã đủ dữ liệu và việc điều chỉnh giúp giảm sai số đạt mức yêu cầu khi kiểm chứng. Hệ số sẽ được áp dụng vào những ngày phù hợp. Mức điều chỉnh áp dụng: Ngày 1–10 ×1,1 · ngày 11–20 ×1 · ngày 21–cuối tháng ×0,9. Sai số khi kiểm chứng trên 2 tháng gần nhất: 20% → 17%, giảm khoảng 15% — đạt yêu cầu tối thiểu 5%.");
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
    expect(factorText(factor)).toBe("Điều chỉnh này đạt yêu cầu khi thử riêng, nhưng khi kết hợp với các điều chỉnh đang dùng, sai số không giảm đủ 5% nên chưa được sử dụng. Mức điều chỉnh tính được: ×1,2 (+20%). Kiểm chứng riêng: 30% → 20%, giảm khoảng 33,3% — đạt yêu cầu tối thiểu 5%. Kiểm chứng kết hợp: 12% → 14%, tăng khoảng 16,7% — chưa đạt yêu cầu 5%.");
  });
});

describe("the product's level after the forecast model changed", () => {
  it("says the new model is gathering its own weeks instead of a bare wait", () => {
    const rows = factorRows({ measuredAt: "2026-12-22", days: 10, products: 1, factors: [] },
      { scale: 1, reason: "NOT_ENOUGH_WINDOWS", windows: 0, medianRatio: null, modelSince: "2026-12-21" }, "v");
    expect(rows.find((row) => row.key === "LEVEL")?.text)
      .toBe("Mô hình AI vừa được cập nhật. Hệ thống cần ít nhất 2 tuần dự báo bằng mô hình mới để đánh giá lại mức bán của mặt hàng. Số tuần đối chiếu từ mô hình mới: 0/2.");
    const plain = factorRows({ measuredAt: "2026-12-22", days: 10, products: 1, factors: [] }, { scale: 1, reason: "NOT_ENOUGH_WINDOWS", windows: 1, medianRatio: null }, "v");
    expect(plain.find((row) => row.key === "LEVEL")?.text).toBe("Chưa đủ tuần để đối chiếu số bán thực tế với dự báo, nên hệ thống chưa điều chỉnh mức bán của mặt hàng. Số tuần đối chiếu: 1/2.");
  });
});

describe("why a factor with enough data is not used", () => {
  const base = {
    key: "EVENT" as const, scope: "SHOP" as const, segment: null, group: "shopping_day" as const, phase: "AFTER" as const,
    status: "NOT_HELPFUL" as const, value: 0.91, evidence: { days: 200, occasions: 4, weeks: 20 }, required: { days: 20, occasions: 2, weeks: 0 },
  };
  it("tells a worse error, an unchanged one and one cut by less than 5% apart", () => {
    expect(factorText({ ...base, check: { before: 0.33, after: 0.34, days: 50 } })).toMatch(/^Đã đủ dữ liệu để học, nhưng việc điều chỉnh làm sai số tăng/);
    expect(factorText({ ...base, check: { before: 0.64, after: 0.64, days: 50 } })).toMatch(/gần như không làm thay đổi sai số/);
    // 67% → 66% did get closer, only not by the 5% asked: it is not said to have made nothing closer.
    expect(factorText({ ...base, check: { before: 0.67, after: 0.66, days: 50 } })).toBe(
      "Việc điều chỉnh có giúp giảm sai số khi kiểm chứng, nhưng mức giảm chưa đạt yêu cầu 5% nên hệ thống chưa sử dụng. Mức điều chỉnh tính được: ×0,91 (−9%). Sai số khi kiểm chứng trên các dịp gần nhất: 67% → 66%, giảm khoảng 1,5% — chưa đạt yêu cầu 5%.",
    );
  });
});

describe("the product's own level, said of the level alone", () => {
  it("says the weeks went both ways only when they did", () => {
    const rows = (weeks: Array<{ actual: number; predicted: number }>) => factorRows(null, {
      scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1, recent: 3,
      weeks: weeks.map((week, index) => ({ from: `2026-11-0${index + 1}`, to: `2026-11-0${index + 7}`, days: 7, ...week })),
    }, "v")[0].text;
    expect(rows([{ actual: 12, predicted: 10 }, { actual: 8, predicted: 10 }, { actual: 11, predicted: 10 }])).toMatch(/^Các tuần gần đây có lúc bán nhiều hơn, có lúc bán ít hơn dự báo/);
    expect(rows([{ actual: 12, predicted: 10 }, { actual: 10.5, predicted: 10 }, { actual: 13, predicted: 10 }])).toMatch(/^Các tuần gần đây chưa có mức lệch trên 10% kéo dài về cùng một phía/);
  });
});

describe("the expected range, decided on its quantile loss", () => {
  it("gives the loss as the reason and the share inside the range only for reference", () => {
    const text = intervalText({ status: "NOT_HELPFUL", weeks: 200, requiredWeeks: 60, scales: { p05: 1, p10: 1, p25: 1, p75: 1, p90: 1.1, p95: 1.1 }, coverage80: 0.85,
      check: { weeks: 47, before: 0.4, after: 0.399, coverageBefore: 0.81, coverageAfter: 0.79 } });
    expect(text).toBe(
      "Việc điều chỉnh chưa giúp giảm sai số của khoảng dự báo đủ 1% theo yêu cầu nên hệ thống giữ nguyên khoảng dự báo. Sai số của khoảng dự báo trên 47 tuần kiểm chứng: 0,4 → 0,399, giảm khoảng 0,3% (yêu cầu giảm ít nhất 1%). Tỷ lệ số bán nằm trong khoảng (tham khảo, mục tiêu khoảng 80%): 81% → 79%.",
    );
    expect(text).not.toContain("cam kết");
  });
});

describe("one tracked adjustment's detail, part by part (Tab 3)", () => {
  const shop = { scope: "SHOP" as const, segment: null, evidence: { days: 472, occasions: 1, weeks: 20 }, required: { days: 20, occasions: 2, weeks: 0 } };
  const detailOf = (factor: object, applies = false) =>
    factorDetail({ key: "PROMOTION", label: "Khuyến mãi", scope: "Cả cửa hàng", state: "IN_USE", text: "", factor: factor as never }, applies)!;

  it("gives a factor in use its value, labelled by whether it moves this forecast, and its check from the exact errors", () => {
    const used = detailOf({ ...shop, key: "PROMOTION", status: "READY", value: 0.85, check: { before: 0.43, after: 0.384, days: 60 } }, true);
    expect(used.lead).toBe("Điều chỉnh đã đạt yêu cầu về dữ liệu và kết quả kiểm chứng.");
    expect(used.value).toEqual({ label: "Mức điều chỉnh đang áp dụng", main: "Giảm 15%", sub: "×0,85" });
    expect(used.checks).toEqual([{
      title: "Kết quả kiểm chứng", scope: "Kiểm chứng trên các đợt khuyến mãi gần nhất", before: "43%", after: "38%",
      labels: ["Sai số trước điều chỉnh", "Sai số sau điều chỉnh"], passed: true, note: "Sai số giảm tương đối khoảng 10,7%, đạt yêu cầu giảm ít nhất 5%.", hint: null,
    }]);
    expect(detailOf({ ...shop, key: "PROMOTION", status: "READY", value: 0.85, check: null }).value?.label).toBe("Mức điều chỉnh đã được chấp nhận");
  });

  it("keeps both checks when a factor passed alone but not with the ones in use", () => {
    const both = detailOf({ ...shop, key: "PROMOTION", status: "NOT_HELPFUL", rejectedBy: "SYSTEM", value: 1.2,
      check: { before: 0.3, after: 0.2, days: 48 }, systemCheck: { before: 0.12, after: 0.14, groups: 16 } });
    expect(both.lead).toBe("Điều chỉnh đạt yêu cầu khi thử riêng, nhưng chưa đạt khi kết hợp với các điều chỉnh đang dùng.");
    expect(both.checks.map((check) => [check.title, check.passed])).toEqual([["Kiểm chứng riêng", true], ["Kiểm chứng kết hợp", false]]);
    expect(both.checks[1].note).toBe("Sai số tăng tương đối khoảng 16,7%, trong khi yêu cầu là giảm ít nhất 5%.");
  });

  it("tells a worse, an unchanged and a too small improvement apart", () => {
    const lead = (before: number, after: number) => detailOf({ ...shop, key: "PROMOTION", status: "NOT_HELPFUL", value: 0.9, check: { before, after, days: 50 } }).lead;
    expect(lead(0.33, 0.34)).toBe("Điều chỉnh đã được kiểm chứng nhưng làm dự báo lệch nhiều hơn, nên chưa được sử dụng.");
    expect(lead(0.64, 0.64)).toBe("Điều chỉnh chưa tạo ra sự cải thiện đáng kể khi kiểm chứng.");
    expect(lead(0.67, 0.66)).toBe("Điều chỉnh giúp giảm sai số, nhưng chưa đạt mức cải thiện tối thiểu để sử dụng.");
  });

  it("never rounds a figure onto the other side of the threshold it is read against", () => {
    const value = (factor: number) => detailOf({ ...shop, key: "PROMOTION", status: "NO_CHANGE", value: factor, check: null }).value?.main;
    expect([value(0.953), value(0.9504), value(0.95), value(0.7), value(1.378), value(1.0003)]).toEqual(["Giảm 4,7%", "Giảm dưới 5%", "Giảm 5%", "Giảm 30%", "Tăng 37,8%", "Không đổi"]);
    const note = (before: number, after: number) => detailOf({ ...shop, key: "PROMOTION", status: "NOT_HELPFUL", value: 0.9, check: { before, after, days: 50 } }).checks[0].note;
    expect(note(1, 0.9504)).toBe("Sai số giảm tương đối dưới 5%, chưa đạt yêu cầu giảm ít nhất 5%.");
    expect(note(0.5, 0.5)).toBe("Sai số gần như không đổi, chưa đạt yêu cầu giảm ít nhất 5%.");
    expect(note(0, 0.1)).toBe("Sai số trước điều chỉnh bằng 0 nên không tính được mức thay đổi tương đối.");
  });

  it("lays out the data a factor still waits for, each condition with what it has and needs", () => {
    const waiting = detailOf({ ...shop, key: "PROMOTION", status: "WAITING", waitingFor: "DATA", value: null, check: null });
    expect(waiting.progress?.title).toBe("Dữ liệu dùng để học điều chỉnh");
    expect(waiting.progress?.rows.map((row) => [row.label, row.value, row.met, row.hint])).toEqual([
      ["Số đợt khuyến mãi được ghi nhận", "1/2 đợt", false, "Cần ghi nhận thêm ít nhất 1 đợt."],
      ["Lượt mặt hàng-ngày", "472 lượt", true, "Yêu cầu tối thiểu: 20 lượt."],
    ]);
    expect(waiting.progress?.note).toBe("Một mặt hàng được ghi nhận trong một ngày đủ điều kiện được tính là một lượt mặt hàng-ngày.");
    const check = detailOf({ ...shop, key: "PROMOTION", status: "WAITING", waitingFor: "CHECK", value: 1.1, check: null });
    expect(check.lead).toBe("Đã đủ dữ liệu để học mức điều chỉnh. Hệ thống đang chờ thêm dữ liệu phù hợp để kiểm chứng trước khi sử dụng.");
    expect(check.notes).toEqual(["Hệ thống giữ riêng dữ liệu của các đợt khuyến mãi gần nhất để kiểm chứng."]);
  });

  it("gives the range its loss as the check and the share inside for reference only", () => {
    const range = factorDetail({ key: "INTERVAL-ORDINARY", label: "", scope: "", state: "NOT_HELPFUL", text: "",
      calibration: { status: "NOT_HELPFUL", weeks: 200, requiredWeeks: 60, scales: { p10: 1, p90: 1.1 } as never, coverage80: 0.85,
        check: { weeks: 47, before: 0.4, after: 0.399, coverageBefore: 0.81, coverageAfter: 0.79 } } }, false)!;
    expect(range.facts).toEqual([{ label: "Loại tuần được học", value: "Tuần thường" }, { label: "Tỷ lệ số bán nằm trong khoảng (tham khảo)", value: "81% → 79%" }]);
    expect(range.checks[0]).toMatchObject({ before: "0,4", after: "0,399", passed: false, note: "Sai số giảm tương đối khoảng 0,3%, chưa đạt yêu cầu giảm ít nhất 1%." });
    expect(range.notes[1]).toBe("Hệ thống hướng tới việc khoảng 8 trên 10 kỳ dự báo có lượng bán thực tế nằm trong khoảng dự kiến. Đây là mức mục tiêu, không bảo đảm số bán của từng kỳ sẽ nằm trong khoảng.");
    expect(range.checks[0].hint).toBe("Chỉ số này dùng để đánh giá mức độ phù hợp của giới hạn dưới và giới hạn trên của khoảng dự báo, không phải tỷ lệ số bán nằm trong khoảng.");
    expect(factorDetail({ key: "LEVEL", label: "", scope: "", state: "IN_USE", text: "" }, true)).toBeNull();
    // The range calibration has its own article, apart from the one on what the range is.
    expect([rowGuide("INTERVAL-ORDINARY"), rowGuide("INTERVAL-SPECIAL")]).toEqual(["dieu-chinh-khoang-du-bao", "dieu-chinh-khoang-du-bao"]);
  });
});

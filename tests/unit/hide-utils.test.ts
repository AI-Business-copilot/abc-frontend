import { describe, expect, it } from "vitest";

import { expectedStockoutDate, hiddenNote, hideReminder, isHidden, parseHideDays, readShowHidden, shopToday, writeShowHidden } from "@/pages/ai-insights/hide-utils";

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
};

describe("parseHideDays", () => {
  it("accepts whole days from 1 to 28 only", () => {
    expect(parseHideDays("1")).toBe(1);
    expect(parseHideDays(" 28 ")).toBe(28);
    for (const bad of ["", "0", "29", "-3", "3.5", "1e1", "abc", "٣"]) expect(parseHideDays(bad)).toBeNull();
  });
});

describe("hidden state", () => {
  it("is hidden until the day it shows again, which is already visible", () => {
    expect(isHidden("2026-12-10", "2026-12-09")).toBe(true);
    expect(isHidden("2026-12-10", "2026-12-10")).toBe(false);
    expect(isHidden(null, "2026-12-10")).toBe(false);
  });

  it("describes the return day and the days left", () => {
    expect(hiddenNote("2026-12-10", "2026-12-03")).toBe("Hiện lại ngày 10/12 (còn 7 ngày)");
    expect(hiddenNote("2026-12-10", "2026-12-12")).toBe("Hiện lại ngày 10/12 (còn 0 ngày)");
  });

  it("dates today in the shop's time zone", () => {
    expect(shopToday(new Date("2026-12-03T18:00:00Z"))).toBe("2026-12-04");
    expect(shopToday(new Date("2026-12-03T10:00:00Z"))).toBe("2026-12-03");
  });
});

describe("expectedStockoutDate", () => {
  it("prefers the stock-out date, then the alert's own date, then today plus the days of cover", () => {
    expect(expectedStockoutDate({ daysOfCover: 3 }, "2026-12-03", "2026-12-20")).toBe("2026-12-20");
    expect(expectedStockoutDate({ stockoutDate: "2026-12-08", daysOfCover: 3 }, "2026-12-03")).toBe("2026-12-08");
    expect(expectedStockoutDate({ daysOfCover: 2.2 }, "2026-12-03")).toBe("2026-12-06");
    expect(expectedStockoutDate({}, "2026-12-03")).toBeNull();
    expect(expectedStockoutDate({ daysOfCover: Number.NaN }, "2026-12-03")).toBeNull();
  });
});

describe("hideReminder", () => {
  it("warns only when the product runs out before the alert shows again", () => {
    expect(hideReminder("2026-12-17", "2026-12-06", "2026-12-03")).toBe("Dự kiến hết hàng ngày 06/12, trước ngày cảnh báo hiện lại (17/12).");
    expect(hideReminder("2026-12-17", "2026-12-03", "2026-12-03")).toContain("Đang hết hàng hoặc sẽ hết ngay hôm nay");
    expect(hideReminder("2026-12-05", "2026-12-06", "2026-12-03")).toBeNull();
    expect(hideReminder("2026-12-06", "2026-12-06", "2026-12-03")).toBeNull();
    expect(hideReminder("2026-12-17", null, "2026-12-03")).toBeNull();
    expect(hideReminder(null, "2026-12-06", "2026-12-03")).toBeNull();
    expect(hideReminder("2026-12-02", "2026-12-01", "2026-12-03")).toBeNull();
  });
});

describe("show-hidden preference", () => {
  it("shows hidden alerts unless the owner switched them off", () => {
    const storage = memory();
    expect(readShowHidden(storage)).toBe(true);
    writeShowHidden(false, storage);
    expect(readShowHidden(storage)).toBe(false);
    writeShowHidden(true, storage);
    expect(readShowHidden(storage)).toBe(true);
  });

  it("survives blocked storage", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(readShowHidden(blocked)).toBe(true);
    expect(() => writeShowHidden(false, blocked)).not.toThrow();
  });
});

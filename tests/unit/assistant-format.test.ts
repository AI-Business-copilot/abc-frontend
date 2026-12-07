import { describe, expect, it } from "vitest";

import { changeTone, formatCell } from "@/pages/ai-insights/assistant/format";

describe("assistant answer cells", () => {
  it("colours a change by its sign, whichever minus the server used", () => {
    expect(changeTone("+8,5%")).toBe("up");
    expect(changeTone("+1,2 triệu ₫")).toBe("up");
    expect(changeTone("Mới")).toBe("up");
    expect(changeTone("-4%")).toBe("down");
    expect(changeTone("\u2212350.000 ₫")).toBe("down");
    expect(changeTone("Không đổi")).toBe("flat");
  });

  it("shows a dash for a missing value and formats the rest by kind", () => {
    expect(formatCell(null, "money")).toBe("—");
    expect(formatCell("\u2212350.000 ₫", "change")).toBe("\u2212350.000 ₫");
    expect(formatCell("2026-12-08", "date")).toBe("08/12/2026");
  });
});

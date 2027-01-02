import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import type { QualityBlock } from "@/pages/ai-insights/today/quality-block";
import { ForecastQuality } from "@/pages/ai-insights/today/quality-view";
import { InlineExpandContext } from "@/pages/ai-insights/today/summary-block";

const block: QualityBlock = {
  label: null, tone: "neutral", source: "REPLAY", scope: "Kiểm tra lại dự báo 7 ngày · 6 tuần · 17/11–28/12/2026", lead: null,
  figures: { sold: "12 cái", miss: "8,9 cái" }, lines: [], stale: null, basis: null, chart: null, adjust: null, detail: null,
  methods: {
    scope: null,
    rows: [
      { key: "SERVED", name: "Dự báo đang dùng (mô hình AI)", inUse: true, lowest: false, wape: "31%", lean: "Cao hơn 6%" },
      { key: "SES", name: "Ưu tiên số bán gần đây (SES)", inUse: false, lowest: true, wape: "24%", lean: "Thấp hơn 8%" },
    ],
    lines: ["Trong 6 tuần kiểm tra, phương pháp Ưu tiên số bán gần đây (SES) có sai số thấp hơn nhưng chỉ được dùng để đối chiếu. Chưa đủ căn cứ để kết luận phương pháp này sẽ tiếp tục dự báo tốt hơn."],
  },
};

const show = (value: QualityBlock) => render(
  <MemoryRouter><InlineExpandContext.Provider value><ForecastQuality block={value} unit="cái" /></InlineExpandContext.Provider></MemoryRouter>,
);

describe("block 3's first layer and its methods, as shown", () => {
  it("puts the two figures with the check they were read from, named as a week's sales and a week's miss", () => {
    show(block);
    const group = screen.getByRole("group", { name: "Kết quả kiểm tra dự báo" });
    expect(group).toHaveTextContent("Kiểm tra lại dự báo 7 ngày · 6 tuần · 17/11–28/12/2026Bán thực tế trung bình mỗi tuần12 cáiMức lệch dự báo trung bình mỗi tuần8,9 cái");
    // Named once: not again outside the group.
    expect(screen.getAllByText(/^Kiểm tra lại dự báo 7 ngày/)).toHaveLength(1);
    // Without the figures, the check is named on its own.
    const { container } = show({ ...block, figures: null, lead: "Mới có 1 tuần đủ điều kiện kiểm tra." });
    expect(container.querySelector(".fq-totals")).toBeNull();
    expect(within(container).getByText(/^Kiểm tra lại dự báo 7 ngày/)).toHaveClass("fq-scope");
  });

  it("marks the method in use green and the lowest error blue, by state, and names the method in the sentence", () => {
    show(block);
    fireEvent.click(screen.getByRole("button", { name: /So sánh các phương pháp dự báo/ }));
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.className)).toEqual(["fq-in-use", "fq-lowest"]);
    expect(within(rows[0]).getByText("Đang dùng")).toHaveClass("fq-tag", "in-use");
    const lowest = within(rows[1]).getByText("Sai số thấp nhất trong kỳ");
    expect(lowest).toHaveClass("fq-tag", "lowest");
    expect(lowest).not.toHaveClass("in-use");
    expect(screen.getByText(/^Trong 6 tuần kiểm tra, phương pháp Ưu tiên số bán gần đây \(SES\)/)).toBeInTheDocument();
  });
});

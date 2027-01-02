import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ForecastDetail } from "@/api/ai-insights";
import { AdjustTab } from "@/pages/ai-insights/today/adjust-tab";

const api = vi.hoisted(() => ({ forecastFactors: vi.fn() }));
vi.mock("@/api/ai-insights", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/api/ai-insights")>()), aiInsightsApi: api }));

const factor = (overrides: object) => ({
  key: "EVENT", scope: "SHOP", segment: null, status: "WAITING", waitingFor: "DATA", value: null,
  evidence: { days: 0, occasions: 0, weeks: 0 }, required: { days: 20, occasions: 2, weeks: 0 }, check: null, ...overrides,
});
// From 03/12/2026, a Thursday.
const shared = Array.from({ length: 28 }, (_, index) => ((index + 3) % 7 === 6 ? 0.6 : 1.1) * (7 / 7.2));
const detail = (selectionReason: string) => ({
  asOf: "2026-12-02", stale: false, status: "OK",
  forecast: {
    model: "LIGHTGBM_V2", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 60,
    // As abc-ml makes them: the weekday rescaled so each week keeps its total (7 / 7,2), then the level ×0,8.
    dailyRates: shared.map((value) => 3 * 0.8 * value),
    details: {
      quantiles: null, drivers: [], events: [], selectionReason, warnings: [],
      adjustments: { weekday: [1.1, 1.1, 1.1, 1.1, 1.1, 1.1, 0.6] }, factorMultipliers: shared, plannedDiscounts: Array(28).fill(0), calibrationScale: 0.8,
      correction: { scale: 0.8, reason: "APPLIED", windows: 3, medianRatio: 0.8, recent: 3 },
    },
  },
  history: [],
}) as unknown as ForecastDetail;

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  api.forecastFactors.mockResolvedValue({ measuredBy: "2026-11-30T00:00:00.000Z", factors: {
    measuredAt: "2026-11-29", days: 900, products: 30,
    factors: [
      factor({ key: "WEEKDAY", status: "READY", waitingFor: undefined, values: [1.1, 1.1, 1.1, 1.1, 1.1, 1.1, 0.6], check: { before: 0.43, after: 0.384, days: 14 } }),
      factor({ key: "PROMOTION", status: "NOT_HELPFUL", waitingFor: undefined, value: 0.9, evidence: { days: 300, occasions: 5, weeks: 10 }, check: { before: 0.33, after: 0.34, days: 50 } }),
      factor({ group: "gift", phase: "BUILDUP", evidence: { days: 472, occasions: 1, weeks: 1 } }),
    ],
    intervals: { ORDINARY: { status: "WAITING", waitingFor: "DATA", weeks: 40, requiredWeeks: 60, scales: null, coverage80: null, check: null } },
  } });
});

describe("Tab 3 block C, the adjustments the system keeps track of", () => {
  const blockOf = () => screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
  const openList = async (block: HTMLElement) => {
    fireEvent.click(await within(block).findByRole("button", { name: "Xem các yếu tố hệ thống theo dõi" }));
    return within(block).getByRole("region", { name: "Xem các yếu tố hệ thống theo dõi" });
  };

  it("starts with what this forecast applies and two closed rows; no counts, no chips, no table", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await blockOf();
    expect(await within(block).findByText("Điều chỉnh theo ngày đang áp dụng: Thứ trong tuần.")).toHaveClass("tf-lead");
    // The level: block A has it, one link away; its share is not repeated here.
    expect(within(block).getByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán →" })).toBeInTheDocument();
    expect(block).not.toHaveTextContent(/Giảm 20%|mục ·|đủ điều kiện sử dụng/);
    expect(within(block).getByRole("button", { name: "Xem các yếu tố hệ thống theo dõi" })).toHaveAttribute("aria-expanded", "false");
    // The range's closed row: a conclusion only.
    expect(within(block).getByRole("button", { name: /^Điều chỉnh khoảng có thể bán/ })).toHaveTextContent("Điều chỉnh khoảng có thể bánTuần thường chưa đủ dữ liệu để học điều chỉnh khoảng.");
    expect(within(block).queryByRole("table")).toBeNull();
    expect(within(block).queryByRole("group")).toBeNull();
  });

  it("opens to the factors by name, each with its state, applied said apart; a result opens in place, its data one row deeper", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await blockOf();
    const list = await openList(block);
    expect(list).toHaveTextContent("Hệ thống theo dõi các yếu tố dưới đây để xác định dự báo có cần điều chỉnh thêm hay không.");
    const groups = within(list).getByRole("list", { name: "Các yếu tố hệ thống theo dõi" });
    expect(within(groups).getAllByRole("listitem").map((item) => item.querySelector("button")!.getAttribute("aria-label"))).toEqual([
      "Thứ trong tuần: đủ điều kiện sử dụng, đang áp dụng trong kỳ",
      "Khuyến mãi: chưa sử dụng",
      "Dịp tặng quà: trước và trong dịp chờ dữ liệu",
    ]);
    // No level row, no filter, no table.
    expect(within(list).queryByRole("button", { name: /Tự điều chỉnh mức bán/ })).toBeNull();
    expect(within(list).queryByRole("group")).toBeNull();
    expect(within(list).queryByRole("table")).toBeNull();
    expect(list.querySelector("button button")).toBeNull();

    const weekday = within(groups).getByRole("button", { name: /^Thứ trong tuần/ });
    fireEvent.click(weekday);
    expect(weekday).toHaveAttribute("aria-expanded", "true");
    const opened = list.querySelector(".tf-body") as HTMLElement;
    expect(opened).toHaveTextContent("Tỷ lệ sai số khi thử điều chỉnh43% → 38,4%Sai số giảm tương đối khoảng 10,7%, đạt yêu cầu giảm hơn 5%.Phạm vi học: Cả cửa hàng.Đang áp dụng trong kỳ.");
    expect(opened).not.toHaveTextContent("×1,1");
    // Layer 4: the check's basis, what it learned from, the values under their own name; the guide's article.
    fireEvent.click(within(opened).getByRole("button", { name: "Xem số liệu kiểm chứng và dữ liệu học" }));
    expect(within(opened).getByRole("region", { name: "Số liệu kiểm chứng" })).toHaveTextContent("Kiểm chứng trên 2 tuần gần nhất.");
    expect(within(opened).queryByRole("table", { name: /Phép thử/ })).toBeNull();
    const values = within(opened).getByRole("region", { name: "Hệ số đã được chấp nhận (trước chuẩn hóa cho từng mặt hàng)" });
    expect(within(values).getByRole("row", { name: /Chủ nhật/ })).toHaveTextContent("Chủ nhật×0,6 (giảm 40%)");
    expect(values).toHaveTextContent("Đây không phải mức thay đổi thực tế theo ngày của mặt hàng đang xem.");
    expect(within(opened).getByRole("link", { name: "Tìm hiểu cách tính điều chỉnh theo thứ trong tuần" })).toBeInTheDocument();
    expect(within(list).getAllByRole("link", { name: "Tìm hiểu cách hệ thống học và kiểm chứng các điều chỉnh" })).toHaveLength(1);

    // The days as applied are block A's: the link opens its calendar.
    fireEvent.click(within(opened).getByRole("button", { name: "Xem lịch điều chỉnh từng ngày →" }));
    const applied = screen.getByRole("region", { name: "Điều chỉnh đang áp dụng" });
    expect(within(applied).getByRole("button", { name: "Xem lịch điều chỉnh từng ngày" })).toHaveAttribute("aria-expanded", "true");

    // Closing the list closes every group; reopened, all start closed.
    fireEvent.click(within(block).getByRole("button", { name: "Xem các yếu tố hệ thống theo dõi" }));
    const again = await openList(block);
    expect(again.querySelector(".tf-body")).toBeNull();
    expect(within(again).getByRole("button", { name: /^Thứ trong tuần/ })).toHaveAttribute("aria-expanded", "false");
  });

  it("opens an occasion to its phases, each its own result, and says what a factor still lacks", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await blockOf();
    const list = await openList(block);
    const gift = within(list).getByRole("button", { name: /^Dịp tặng quà/ });
    fireEvent.click(gift);
    // Opened, the phase is listed below instead of on the group's row.
    expect(gift).toHaveTextContent(/^Dịp tặng quà$/);
    const phase = within(list).getByRole("button", { name: "Dịp tặng quà, trước và trong dịp: chờ dữ liệu" });
    fireEvent.click(phase);
    const opened = list.querySelector(".tf-body") as HTMLElement;
    expect(opened).toHaveTextContent("Mới có 1/2 dịp cần để học điều chỉnh.Phạm vi học: Cả cửa hàng.");
    expect(within(opened).queryByRole("button", { name: "Xem số liệu kiểm chứng và dữ liệu học" })).toBeNull();
    fireEvent.click(within(opened).getByRole("button", { name: "Xem dữ liệu cần bổ sung" }));
    expect(within(opened).getByRole("row", { name: /Số dịp/ })).toHaveTextContent("Số dịp1/2 dịpChưa đủ");
    expect(within(opened).getByRole("row", { name: /Lượt mặt hàng-ngày/ })).toHaveTextContent("472 lượt · tối thiểu 20Đã đủ");
    expect(opened).toHaveTextContent("Cần ghi nhận thêm ít nhất 1 dịp.");
    expect(opened).toHaveTextContent("Các dịp thuộc nhóm8/3, 20/10, 20/11…");
    expect(opened).not.toHaveTextContent("lượt mặt hàng-ngày là");
    // Closing the occasion closes its phase.
    fireEvent.click(gift);
    fireEvent.click(gift);
    expect(within(list).getByRole("button", { name: /^Dịp tặng quà, trước và trong dịp/ })).toHaveAttribute("aria-expanded", "false");
    // Not used: the figure worked out, the check that refused it.
    fireEvent.click(within(list).getByRole("button", { name: /^Khuyến mãi/ }));
    expect(list).toHaveTextContent("Mức điều chỉnh bổ sung tính được, chưa sử dụng: Giảm 10%Tỷ lệ sai số khi thử điều chỉnh33% → 34%Sai số tăng tương đối khoảng 3%, nên chưa sử dụng.");
  });

  it("keeps the range on its own: what it changes, what this forecast did not keep, each kind of week", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await blockOf();
    fireEvent.click(await within(block).findByRole("button", { name: /^Điều chỉnh khoảng có thể bán/ }));
    const range = within(block).getByRole("region", { name: "Điều chỉnh khoảng có thể bán" });
    expect(range).toHaveTextContent("Điều chỉnh này chỉ thay đổi khoảng dự báo, không đổi lượng dự báo chính.");
    expect(range).toHaveTextContent("Bản dự báo đang xem chưa lưu đủ thông tin để xác định khoảng đã được điều chỉnh hay chưa.");
    expect(range).not.toHaveTextContent("Chưa xác định");
    fireEvent.click(within(range).getByRole("button", { name: "Khoảng có thể bán — Tuần thường: chờ dữ liệu" }));
    expect(range).toHaveTextContent("Mới có 40/60 tuần trọn vẹn cần để học điều chỉnh khoảng.");
    fireEvent.click(within(range).getByRole("button", { name: "Xem dữ liệu cần bổ sung" }));
    expect(within(range).getByRole("row", { name: /Số tuần trọn vẹn/ })).toHaveTextContent("40/60 tuầnChưa đủ");
    expect(within(range).getByRole("link", { name: "Tìm hiểu cách tính điều chỉnh khoảng dự báo" })).toHaveAttribute("href", expect.stringContaining("dieu-chinh-khoang-du-bao"));
  });

  it("says once that the recent average does not use the shop's factors, and never calls the eligible weekday applied", async () => {
    render(<AdjustTab detail={detail("LOW_VOLUME")} loading={false} variantId="v" />);
    const block = await blockOf();
    expect(await within(block).findByText("Phương pháp trung bình 28 ngày không sử dụng điều chỉnh theo từng ngày.")).toBeInTheDocument();
    expect(within(block).getByText("Thứ trong tuần đã đủ điều kiện sử dụng ở cấp cửa hàng, nhưng không áp dụng với phương pháp này.")).toBeInTheDocument();
    const list = await openList(block);
    expect(within(list).getByRole("button", { name: /^Thứ trong tuần/ })).toHaveAttribute("aria-label", "Thứ trong tuần: đủ điều kiện sử dụng");
    fireEvent.click(within(list).getByRole("button", { name: /^Thứ trong tuần/ }));
    expect(block).not.toHaveTextContent(/Đang áp dụng|Không áp dụng trong kỳ này vì|Không áp dụng với phương pháp đang dùng/);
    fireEvent.click(within(block).getByRole("button", { name: /^Điều chỉnh khoảng có thể bán/ }));
    expect(within(block).getAllByText("Phương pháp dự báo đang dùng không áp dụng điều chỉnh khoảng có thể bán.")).toHaveLength(1);
  });

  it("says nothing of another method for a model forecast", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await blockOf();
    await openList(block);
    expect(block).not.toHaveTextContent("Phương pháp");
  });

  it("opens the level's basis in the first block instead of repeating it", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await blockOf();
    fireEvent.click(await within(block).findByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán →" }));
    const applied = screen.getByRole("region", { name: "Điều chỉnh đang áp dụng" });
    const row = within(applied).getByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán" });
    expect(row).toHaveAttribute("aria-expanded", "true");
    expect(within(applied).getByRole("list", { name: "Điều kiện tự điều chỉnh" })).toBeInTheDocument();
    await vi.waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    await vi.waitFor(() => expect(document.activeElement).toBe(row));
  });

  it("asks why the level was not adjusted when block A explains a decision against it", async () => {
    const off = detail("MODEL");
    off.forecast.details!.correction = { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1 };
    off.forecast.details!.calibrationScale = 1;
    render(<AdjustTab detail={off} loading={false} variantId="v" />);
    const block = await blockOf();
    fireEvent.click(await within(block).findByRole("button", { name: "Vì sao chưa tự điều chỉnh mức bán? →" }));
    expect(within(block).queryByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán →" })).toBeNull();
    const applied = screen.getByRole("region", { name: "Điều chỉnh đang áp dụng" });
    await vi.waitFor(() => expect(within(applied).getByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán" })).toHaveAttribute("aria-expanded", "true"));
  });

  it("opens in place with a down chevron, never a right arrow", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await blockOf();
    await within(block).findByRole("button", { name: "Xem các yếu tố hệ thống theo dõi" });
    expect(block.querySelectorAll(".tf .sb-guide-arrow:not(.down)")).toHaveLength(0);
  });

  it("renders after the forecast loads", async () => {
    const { rerender } = render(<AdjustTab detail={null} loading variantId="v" />);
    rerender(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    expect(await blockOf()).toBeInTheDocument();
  });

  it("lists the states without a forecast, and says there is none to tell the period by", async () => {
    render(<AdjustTab detail={null} loading={false} variantId="v" />);
    const block = await blockOf();
    expect(await within(block).findByText("Chưa có dự báo để xác định điều chỉnh đang áp dụng trong kỳ.")).toBeInTheDocument();
    expect(within(block).queryByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán →" })).toBeNull();
    const list = await openList(block);
    expect(within(list).getByRole("button", { name: /^Thứ trong tuần/ })).toHaveAttribute("aria-label", "Thứ trong tuần: đủ điều kiện sử dụng");
  });

  it("says up front when the states are of a later measurement than the forecast", async () => {
    const older = detail("MODEL");
    older.run = { id: "r1", madeAt: "2026-11-20T10:00:00.000Z" };
    render(<AdjustTab detail={older} loading={false} variantId="v" />);
    const block = await blockOf();
    expect(await within(block).findByText("Trạng thái các yếu tố của cửa hàng dựa trên bản đo ngày 30/11. Dự báo đang xem không phải kết quả của cùng lần đo.")).toBeInTheDocument();
  });

  it("says when the list could not load, with nothing made up, and loads it again", async () => {
    api.forecastFactors.mockRejectedValueOnce(new Error("down"));
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await blockOf();
    expect(await within(block).findByText(/Chưa tải được thông tin các điều chỉnh/)).toBeInTheDocument();
    expect(block).not.toHaveTextContent(/đang áp dụng|Xem các yếu tố/);
    fireEvent.click(within(block).getByRole("button", { name: "Thử lại" }));
    expect(await within(block).findByRole("button", { name: "Xem các yếu tố hệ thống theo dõi" })).toBeInTheDocument();
  });

  it("says when there is no measurement to show", async () => {
    api.forecastFactors.mockResolvedValueOnce({ measuredBy: null, factors: null });
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await blockOf();
    expect(await within(block).findByText("Chưa có kết quả học và kiểm chứng các điều chỉnh để hiển thị.")).toBeInTheDocument();
    expect(within(block).queryByRole("button")).toBeNull();
  });
});

describe("Tab 3 block A, the adjustments applied", () => {
  it("puts the result first: the 28 days before and after, the level with its reason, the weekday pattern; nothing to open to read them", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Điều chỉnh đang áp dụng" });
    const total = within(block).getByRole("group", { name: "Tổng dự báo 28 ngày" });
    // The level alone moved the total (the weekday only spread it): one pair, the change under it, no steps.
    expect(total.textContent).toBe("Kỳ dự báo 28 ngày · 03–30/12Trước điều chỉnh84 cái→Sau điều chỉnh67,2 cáiGiảm 16,8 cái (20%)");
    expect(within(block).queryByText(/Xem từng bước|Chỉ tính tự điều chỉnh/)).toBeNull();
    // No weeks or pooled share kept with this decision: the reason in general words, no "3 tuần", no made-up figures.
    const level = within(block).getByRole("region", { name: "Tự điều chỉnh mức bán" });
    expect(level).toHaveTextContent(/^Tự điều chỉnh mức bánGiảm 20%Các tuần đối chiếu gần đây có số bán ở ngày thường thấp hơn dự báo gốc\.Xem căn cứ tự điều chỉnh mức bán$/);
    // The weekday chart, from the days as served: Sundays −41,7%, the other days +6,9% (7 ÷ 7,2 × 1,1), one direction sentence.
    const chart = within(block).getByRole("list", { name: "Mức thay đổi dự báo theo thứ trong tuần" });
    expect(within(chart).getAllByRole("listitem").map((bar) => bar.getAttribute("aria-label"))).toEqual([
      "Thứ Hai: tăng 6,9%, 4 ngày trong kỳ", "Thứ Ba: tăng 6,9%, 4 ngày trong kỳ", "Thứ Tư: tăng 6,9%, 4 ngày trong kỳ", "Thứ Năm: tăng 6,9%, 4 ngày trong kỳ",
      "Thứ Sáu: tăng 6,9%, 4 ngày trong kỳ", "Thứ Bảy: tăng 6,9%, 4 ngày trong kỳ", "Chủ nhật: giảm 41,7%, 4 ngày trong kỳ",
    ]);
    expect(within(chart).getAllByRole("listitem").map((bar) => bar.querySelector("b")?.textContent)).toEqual(["+7%", "+7%", "+7%", "+7%", "+7%", "+7%", "−42%"]);
    // The chart says it: no sentence repeating it.
    expect(block).not.toHaveTextContent("Dự báo được điều chỉnh");
    expect(within(block).getByRole("button", { name: "Xem lịch điều chỉnh từng ngày" })).toHaveAttribute("aria-expanded", "false");
    expect(block.querySelector(".fc-caution, .badge")).toBeNull();
    expect(block.querySelector("button button")).toBeNull();
  });

  it("opens the calendar with no day chosen, a day on choosing it, and the conditions each behind its own row", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Điều chỉnh đang áp dụng" });
    fireEvent.click(within(block).getByRole("button", { name: "Xem lịch điều chỉnh từng ngày" }));
    const calendar = within(block).getByRole("table", { name: "Mức điều chỉnh theo yếu tố của cửa hàng trong 28 ngày" });
    expect(within(calendar).queryAllByRole("button", { pressed: true })).toHaveLength(0);
    expect(block).toHaveTextContent("Chọn một ngày để xem chi tiết.");
    expect(block).toHaveTextContent("Mức thay đổi dự báo theo yếu tố cửa hàng, chưa tính tự điều chỉnh mức bán · 03–30/12");
    expect(block).not.toHaveTextContent("Dự báo gốc được xác định từ");
    expect(within(calendar).getByRole("button", { name: /06\/12/ })).toHaveTextContent("−41,7%");
    fireEvent.click(within(calendar).getByRole("button", { name: /06\/12/ }));
    expect(within(calendar).getByRole("button", { name: /06\/12/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(block).getByRole("region", { name: "Chi tiết ngày Chủ Nhật, 06/12" })).toHaveTextContent("Tự điều chỉnh mức bánGiảm 20%Thứ trong tuầnGiảm 41,7%");
    expect(block).not.toHaveTextContent("Yếu tố khác");
    fireEvent.click(within(block).getByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán" }));
    expect(within(block).getByRole("list", { name: "Điều kiện tự điều chỉnh" })).toBeInTheDocument();
    expect(within(block).getByRole("button", { name: "Xem lịch điều chỉnh từng ngày" })).toHaveAttribute("aria-expanded", "true");
  });

  it("starts closed again on another product, and points to block C for what is eligible without a day", async () => {
    const { rerender } = render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Điều chỉnh đang áp dụng" });
    fireEvent.click(within(block).getByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán" }));
    expect(within(block).getByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán" })).toHaveAttribute("aria-expanded", "true");
    const other = detail("MODEL");
    other.forecast.details!.adjustments = { weekday: [1.1, 1.1, 1.1, 1.1, 1.1, 1.1, 0.6], events: { shopping_day: { buildup: 1.5 } } };
    rerender(<AdjustTab detail={other} loading={false} variantId="w" />);
    const again = await screen.findByRole("region", { name: "Điều chỉnh đang áp dụng" });
    expect(within(again).getByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán" })).toHaveAttribute("aria-expanded", "false");
    expect(again).toHaveTextContent("Có điều chỉnh đã đủ điều kiện nhưng chưa áp dụng trong kỳ này.");
    fireEvent.click(within(again).getByRole("button", { name: "Xem các điều chỉnh hệ thống theo dõi →" }));
    // The factors open; the one A pointed to is not tracked here, so none is opened in its place.
    const tracked = screen.getByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    const list = await within(tracked).findByRole("region", { name: "Xem các yếu tố hệ thống theo dõi" });
    expect(within(tracked).getByRole("button", { name: "Xem các yếu tố hệ thống theo dõi" })).toHaveAttribute("aria-expanded", "true");
    expect(list.querySelector(".tf-body")).toBeNull();
    await vi.waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
  });

  it("says when the forecast is made another way, when the days were not kept, and when there is none", async () => {
    const { rerender } = render(<AdjustTab detail={detail("LOW_VOLUME")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Điều chỉnh đang áp dụng" });
    // Another method: the level alone moved it (its days are all ×1 there); no weekday chart, no calendar.
    expect(within(block).getByRole("group", { name: "Tổng dự báo 28 ngày" }).textContent).toContain("Trước điều chỉnh");
    expect(block).toHaveTextContent("Phương pháp trung bình 28 ngày không sử dụng các điều chỉnh theo từng ngày.");
    expect(within(block).queryByRole("list", { name: "Mức thay đổi dự báo theo thứ trong tuần" })).toBeNull();
    expect(within(block).queryByRole("button", { name: "Xem lịch điều chỉnh từng ngày" })).toBeNull();
    // No day multipliers kept and no level applied: the forecast in use, what cannot be told, one reason; nothing drawn.
    const older = detail("MODEL");
    delete older.forecast.details!.factorMultipliers;
    older.forecast.details!.calibrationScale = 1;
    older.forecast.details!.correction = { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1 };
    rerender(<AdjustTab detail={older} loading={false} variantId="w" />);
    const summary = await screen.findByRole("group", { name: "Tổng dự báo 28 ngày" });
    expect(summary.textContent).toBe("Kỳ dự báo 28 ngày · 03–30/12Dự báo 28 ngày đang dùng: 67,2 cái.Chưa đủ thông tin để xác định mức thay đổi so với dự báo gốc.");
    const again = screen.getByRole("region", { name: "Điều chỉnh đang áp dụng" });
    expect(again).toHaveTextContent("Kết quả đang xem chưa lưu đủ thông tin về điều chỉnh theo ngày.");
    expect(again).toHaveTextContent("Chưa tự điều chỉnh mức bán vì các tuần đối chiếu còn lệch khác nhau.");
    expect(within(again).queryByRole("list", { name: "Mức thay đổi dự báo theo thứ trong tuần" })).toBeNull();
    rerender(<AdjustTab detail={null} loading={false} variantId="v" />);
    expect(await screen.findByText("Chưa có dự báo để xác định các điều chỉnh đang áp dụng.")).toBeInTheDocument();
  });
});

describe("Tab 3 block D, the sales history's traits", () => {
  const withTraits = (behaviour: object = {
    PROMOTION: { segment: "PROMOTION:UP", source: "CATEGORY", reaction: "UP", lift: 1.27, occasions: 4 },
    gift: { segment: "gift:DOWN", source: "OWN_HISTORY", reaction: "DOWN", lift: 0.82, occasions: 3 },
    tet: { segment: "tet:FLAT", source: "CATEGORY", reaction: "FLAT", lift: 1.02, occasions: 0 },
    // Looked at, not concluded: their figures are not the history's and are never shown.
    shopping_day: { segment: null, source: "NONE", reaction: null, lift: 0.7, occasions: 1, declined: "OWN_DIFFERS" },
    school: { segment: null, source: "NONE", reaction: null, lift: 1.3, occasions: 2 },
  }) => api.forecastFactors.mockResolvedValue({ measuredBy: "2026-11-30T00:00:00.000Z", factors: {
    measuredAt: "2026-11-29", days: 900, products: 30,
    factors: [
      factor({ key: "PROMOTION", status: "READY", waitingFor: undefined, value: 0.85, evidence: { days: 300, occasions: 5, weeks: 10 }, check: { before: 0.43, after: 0.384, days: 60 } }),
      factor({ group: "gift", phase: "BUILDUP", evidence: { days: 472, occasions: 1, weeks: 1 } }),
      factor({ group: "gift", phase: "AFTER", status: "NO_CHANGE", waitingFor: undefined, value: 0.97, evidence: { days: 472, occasions: 4, weeks: 4 } }),
    ],
    behaviour: { v: behaviour },
  } });
  const blockOf = () => screen.findByRole("region", { name: "Đặc điểm bán hàng trong lịch sử" });
  const rowOf = (block: HTMLElement, name: string) => within(block).getByRole("button", { name: new RegExp(`^${name}`) });

  it("lists each concluded trait once, with its source and a conclusion in words, and nothing of block C", async () => {
    withTraits();
    const model = detail("MODEL");
    model.forecast.details!.adjustments = { promotion: 0.85 };
    model.forecast.details!.factorMultipliers = Array(28).fill(1);
    render(<AdjustTab detail={model} loading={false} variantId="v" />);
    const block = await blockOf();
    expect(within(block).getByText("Mức bán so với ngày thường, ước tính từ lịch sử.")).toBeInTheDocument();
    const list = within(block).getByRole("list", { name: "Đặc điểm bán hàng đã xác định" });
    expect(within(list).getAllByRole("button").map((row) => row.textContent)).toEqual([
      "Khuyến mãiDữ liệu các mặt hàng cùng loạiCao hơn khoảng 27%",
      "Dịp tặng quàDữ liệu của mặt hàng nàyThấp hơn khoảng 18%",
      "Dịp TếtDữ liệu các mặt hàng cùng loạiGần như không đổi",
    ]);
    // No sign, no colour, no state, figure or period of the adjustments; the old cards and comparisons are gone.
    expect(block).not.toHaveTextContent(/\+27%|−18%|Đủ điều kiện sử dụng|×0,85|Giảm 15%|Không có ngày phù hợp|Mức tăng 27%|ngược chiều|Bán nhiều hơn ngày thường/);
    expect(within(block).queryByRole("button", { name: /Xem chi tiết đặc điểm bán hàng/ })).toBeNull();
    // What was looked at without a conclusion: one closed row, by name and reason, never its figure.
    const pending = within(block).getByRole("button", { name: "Xem 2 dịp chưa đủ căn cứ" });
    expect(pending).toHaveTextContent(/^Xem 2 dịp chưa đủ căn cứ$/);
    expect(pending).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(pending);
    const reasons = within(block).getByRole("list", { name: "Các dịp chưa đủ căn cứ" });
    expect(within(reasons).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Ngày hội mua sắmKết quả của riêng mặt hàng chưa phù hợp với đặc điểm của danh mục.",
      "Mùa tựu trườngChưa đủ căn cứ để kết luận mức bán so với ngày thường.",
    ]);
    expect(reasons).not.toHaveTextContent(/%|Gần như không đổi/);
  });

  it("opens a trait to what its figure rests on, then how it is found and how it relates to the adjustments", async () => {
    withTraits();
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await blockOf();
    // Its own history: the occasions it counted.
    const gift = rowOf(block, "Dịp tặng quà");
    fireEvent.click(gift);
    expect(gift).toHaveAttribute("aria-expanded", "true");
    const giftPanel = document.getElementById(gift.getAttribute("aria-controls")!)!;
    expect(giftPanel).toHaveTextContent("Số dịp được ghi nhận3 dịpNgày được xétNgày trước và trong dịp, không có khuyến mãi giảm giá từ 5% trở lên, còn hàng và mở cửa.");
    // The category's: said so, with no count of the product's own occasions taken for the category's.
    const promo = rowOf(block, "Khuyến mãi");
    fireEvent.click(promo);
    const promoPanel = document.getElementById(promo.getAttribute("aria-controls")!)!;
    expect(promoPanel).toHaveTextContent("Ước tính từ các mặt hàng cùng loại, không phải mức bán đã xác định riêng cho mặt hàng này.");
    expect(promoPanel).not.toHaveTextContent(/Số đợt|Số lần quan sát|Chưa xác định|4 đợt/);
    expect(promoPanel).toHaveTextContent("Ngày được xétNgày khuyến mãi không trùng dịp lễ, còn hàng và mở cửa.");
    fireEvent.click(within(promoPanel).getByRole("button", { name: "Xem cách xác định đặc điểm" }));
    expect(promoPanel).toHaveTextContent("Hệ thống so sánh mức bán vào những ngày có yếu tố với mức bán ước tính theo ngày thường.");
    expect(promoPanel).toHaveTextContent("Dữ liệu đang xem chưa có số dịp quan sát của cả danh mục.");
    expect(within(promoPanel).getByRole("link", { name: "Tìm hiểu cách xác định đặc điểm bán hàng" })).toHaveAttribute("href", expect.stringContaining("lich-su-nhom-hang"));
    fireEvent.click(within(promoPanel).getByRole("button", { name: "Xem điều chỉnh liên quan" }));
    expect(promoPanel).toHaveTextContent("Hệ thống dùng đặc điểm bán hàng để xếp các mặt hàng có phản ứng tương đồng vào cùng nhóm khi học điều chỉnh.Mức thay đổi ở trên không phải mức tăng hoặc giảm được cộng vào dự báo.");
    expect(within(promoPanel).getByRole("button", { name: "Xem điều chỉnh khuyến mãi →" })).toBeInTheDocument();
    expect(promoPanel).not.toHaveTextContent(/Đủ điều kiện|×0,85|Giảm 15%|Áp dụng/);
    // An occasion: its two phases linked apart, the phase after said to be judged on its own.
    fireEvent.click(within(giftPanel).getByRole("button", { name: "Xem điều chỉnh liên quan" }));
    expect(giftPanel).toHaveTextContent("Đặc điểm ở trên phản ánh giai đoạn trước và trong dịp. Điều chỉnh sau dịp được đánh giá riêng.");
    expect(within(giftPanel).getAllByRole("button", { name: /→$/ }).map((link) => link.textContent)).toEqual(["Xem điều chỉnh trước và trong dịp →", "Xem điều chỉnh sau dịp →"]);
    // No row of block C for it: said so, no empty link.
    const tet = rowOf(block, "Dịp Tết");
    fireEvent.click(tet);
    const tetPanel = document.getElementById(tet.getAttribute("aria-controls")!)!;
    fireEvent.click(within(tetPanel).getByRole("button", { name: "Xem điều chỉnh liên quan" }));
    expect(tetPanel).toHaveTextContent("Chưa có thông tin điều chỉnh tương ứng.");
    expect(within(tetPanel).queryByRole("button", { name: /→$/ })).toBeNull();
    // Closing a trait closes what was opened under it.
    fireEvent.click(promo);
    fireEvent.click(promo);
    const again = document.getElementById(promo.getAttribute("aria-controls")!)!;
    expect(within(again).getByRole("button", { name: "Xem cách xác định đặc điểm" })).toHaveAttribute("aria-expanded", "false");
    expect(within(again).getByRole("button", { name: "Xem điều chỉnh liên quan" })).toHaveAttribute("aria-expanded", "false");
  });

  it("links to block C's factor, opening it in place, again after it was closed, and the phase after to its own result", async () => {
    withTraits();
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await blockOf();
    const tracked = screen.getByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    fireEvent.click(rowOf(block, "Khuyến mãi"));
    fireEvent.click(within(block).getByRole("button", { name: "Xem điều chỉnh liên quan" }));
    const link = within(block).getByRole("button", { name: "Xem điều chỉnh khuyến mãi →" });
    fireEvent.click(link);
    const opened = await within(tracked).findByRole("region", { name: "Xem các yếu tố hệ thống theo dõi" });
    const promotion = await within(opened).findByRole("button", { name: /^Khuyến mãi:/ });
    expect(promotion).toHaveAttribute("aria-expanded", "true");
    expect(opened.querySelector('[data-row="PROMOTION"] .tf-body')).not.toBeNull();
    await vi.waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    fireEvent.click(promotion);
    fireEvent.click(link);
    await vi.waitFor(() => expect(within(opened).getByRole("button", { name: /^Khuyến mãi:/ })).toHaveAttribute("aria-expanded", "true"));
    // By keyboard: the link followed, the focus lands on the factor's own toggle.
    fireEvent.click(within(opened).getByRole("button", { name: /^Khuyến mãi:/ }));
    link.focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(document.activeElement).toBe(within(opened).getByRole("button", { name: /^Khuyến mãi:/ })));
    // The phase after: its occasion opens, then its own result, never the promotions inside the occasion.
    fireEvent.click(rowOf(block, "Dịp tặng quà"));
    fireEvent.click(within(block).getAllByRole("button", { name: "Xem điều chỉnh liên quan" })[1]);
    fireEvent.click(within(block).getByRole("button", { name: "Xem điều chỉnh sau dịp →" }));
    const after = await within(opened).findByRole("button", { name: /^Dịp tặng quà, sau dịp/ });
    await vi.waitFor(() => expect(after).toHaveAttribute("aria-expanded", "true"));
    expect(within(opened).getByRole("button", { name: /^Dịp tặng quà, trước và trong dịp/ })).toHaveAttribute("aria-expanded", "false");
    await vi.waitFor(() => expect(document.activeElement).toBe(after));
    // And back: from the factors, the history's traits.
    fireEvent.click(within(opened).getByRole("button", { name: "Xem đặc điểm bán hàng trong lịch sử →" }));
    expect(document.activeElement).toBe(within(block).getByRole("heading", { name: "Đặc điểm bán hàng trong lịch sử" }));
  });

  it("keeps the traits without a forecast or on the recent average, and starts closed on another product", async () => {
    withTraits();
    const { rerender } = render(<AdjustTab detail={null} loading={false} variantId="v" />);
    let block = await blockOf();
    expect(within(block).getAllByRole("button", { name: /Dữ liệu/ })).toHaveLength(3);
    fireEvent.click(rowOf(block, "Khuyến mãi"));
    expect(rowOf(block, "Khuyến mãi")).toHaveAttribute("aria-expanded", "true");
    rerender(<AdjustTab detail={detail("LOW_VOLUME")} loading={false} variantId="v" />);
    block = await blockOf();
    expect(rowOf(block, "Khuyến mãi")).toHaveAttribute("aria-expanded", "true");
    expect(block).not.toHaveTextContent(/phương pháp|Chưa có dự báo/);
    rerender(<AdjustTab detail={detail("LOW_VOLUME")} loading={false} variantId="w" />);
    expect(await screen.findByText("Chưa có kết quả xác định đặc điểm bán hàng trong lịch sử.")).toBeInTheDocument();
    rerender(<AdjustTab detail={detail("LOW_VOLUME")} loading={false} variantId="v" />);
    block = await blockOf();
    expect(rowOf(block, "Khuyến mãi")).toHaveAttribute("aria-expanded", "false");
  });

  it("tells apart no measurement, none concluded, and nothing looked at; never one sentence for all", async () => {
    // Only dimensions looked at without a conclusion: said so, then the row of reasons.
    withTraits({ school: { segment: null, source: "NONE", reaction: null, lift: 1.3, occasions: 1 } });
    const { unmount } = render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    let block = await blockOf();
    expect(within(block).getByText("Chưa xác định được đặc điểm bán hàng đủ căn cứ.")).toBeInTheDocument();
    expect(within(block).queryByText("Mức bán so với ngày thường, ước tính từ lịch sử.")).toBeNull();
    fireEvent.click(within(block).getByRole("button", { name: "Xem 1 dịp chưa đủ căn cứ" }));
    expect(within(block).getByRole("list", { name: "Các dịp chưa đủ căn cứ" })).toHaveTextContent("Mùa tựu trườngChưa có đủ dữ liệu để xác định đặc điểm bán hàng.");
    unmount();
    // Nothing seen at all: no row of reasons made up.
    withTraits({ tet: { segment: null, source: "NONE", reaction: null, lift: null, occasions: 0 } });
    const second = render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    block = await blockOf();
    expect(within(block).getByText("Chưa xác định được đặc điểm bán hàng đủ căn cứ.")).toBeInTheDocument();
    expect(within(block).queryByRole("button", { name: /chưa đủ căn cứ/ })).toBeNull();
    second.unmount();
    // Every result unreadable: not taken for history without a conclusion.
    withTraits({ PROMOTION: { source: "OWN_HISTORY", reaction: "UP", lift: "x" }, gift: null, school: { source: "NONE", occasions: Number.NaN } });
    const third = render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    block = await blockOf();
    expect(within(block).getByText("Chưa đọc được kết quả đặc điểm bán hàng.")).toBeInTheDocument();
    expect(block).not.toHaveTextContent(/đủ căn cứ|Chưa có đủ dữ liệu/);
    third.unmount();
    // No measurement.
    api.forecastFactors.mockResolvedValue({ measuredBy: null, factors: null });
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    expect(await screen.findByText("Chưa có kết quả xác định đặc điểm bán hàng trong lịch sử.")).toBeInTheDocument();
  });

  it("says it is loading, or could not load, with no trait told, and loads again", async () => {
    let resolve: (value: unknown) => void = () => {};
    api.forecastFactors.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const { unmount } = render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    expect(screen.getByText("Đang tải thông tin đặc điểm bán hàng…")).toBeInTheDocument();
    resolve({ measuredBy: null, factors: null });
    expect(await screen.findByText("Chưa có kết quả xác định đặc điểm bán hàng trong lịch sử.")).toBeInTheDocument();
    unmount();
    api.forecastFactors.mockRejectedValueOnce(new Error("down"));
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await blockOf();
    const alert = await within(block).findByRole("alert");
    expect(alert).toHaveTextContent("Chưa tải được thông tin đặc điểm bán hàng.");
    expect(block).not.toHaveTextContent(/Chưa xác định được|Chưa có kết quả/);
    withTraits();
    fireEvent.click(within(alert).getByRole("button", { name: "Thử lại" }));
    expect(await within(block).findByRole("list", { name: "Đặc điểm bán hàng đã xác định" })).toBeInTheDocument();
  });
});

import { fireEvent, render, screen, within } from "@testing-library/react";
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
  const cells = (row: HTMLElement) => within(row).getAllByRole("cell").slice(0, 2).map((cell) => cell.textContent);
  const rowOf = (scope: HTMLElement, name: RegExp) => within(scope).getByRole("rowheader", { name }).closest("tr")!;

  it("starts with one line per purpose, and opens a list with its chips and one three-column table", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    // Layer 1: the two purposes, counted; eligible is not applied, and nothing else is said.
    const quantityRow = await within(block).findByRole("button", { name: /^Điều chỉnh số lượng dự báo/ });
    expect(quantityRow).toHaveTextContent("Điều chỉnh số lượng dự báo4 mục · 2 đã đủ điều kiện sử dụng");
    expect(within(block).getByRole("button", { name: /^Điều chỉnh khoảng có thể bán/ })).toHaveTextContent("1 mục · Chưa có mục đủ điều kiện sử dụng");
    expect(block).not.toHaveTextContent(/Hệ thống đang theo dõi|Chọn một trạng thái|Xem tất cả các điều chỉnh|Mỗi điều chỉnh chỉ được sử dụng/);
    expect(within(block).queryByRole("table")).toBeNull();
    expect(within(block).queryByRole("link")).toBeNull();

    fireEvent.click(quantityRow);
    expect(quantityRow).toHaveAttribute("aria-expanded", "true");
    const list = within(block).getByRole("region", { name: "Điều chỉnh số lượng dự báo" });
    const chips = within(list).getByRole("group", { name: "Lọc điều chỉnh số lượng dự báo theo trạng thái" });
    expect(within(chips).getAllByRole("button").map((chip) => chip.textContent)).toEqual(["Tất cả 4", "Đủ điều kiện 2", "Chưa sử dụng 1", "Chờ dữ liệu 1"]);
    expect([...list.querySelectorAll("thead th")].map((cell) => cell.textContent)).toEqual(["Yếu tố điều chỉnh", "Trạng thái", "Áp dụng trong kỳ", "Chi tiết"]);
    expect(within(list).getAllByRole("table")).toHaveLength(1);
    expect(cells(rowOf(list, /Tự điều chỉnh mức bán/))).toEqual(["Đủ điều kiện sử dụng", "Cả 28 ngày"]);
    expect(cells(rowOf(list, /Thứ trong tuần/))).toEqual(["Đủ điều kiện sử dụng", "Cả 28 ngày"]);
    // The promotion was not sent to this forecast: not applied, from the forecast itself.
    expect(cells(rowOf(list, /^Khuyến mãi$/))).toEqual(["Chưa sử dụng", "Không áp dụng"]);
    // The occasion's phase on its own line, under its kind's heading; a kind named as its one row has none.
    expect(rowOf(list, /Dịp tặng quà/).querySelector("th")).toHaveTextContent("Dịp tặng quàTrước và trong dịp");
    expect(within(list).getAllByRole("columnheader", { name: /Đặc điểm theo chu kỳ|Dịp lễ/ }).map((cell) => cell.textContent)).toEqual(["Đặc điểm theo chu kỳ", "Dịp lễ"]);
    expect(within(list).queryByText("Phạm vi học")).toBeNull();
    expect(list.querySelector("button button")).toBeNull();

    // A chip keeps only its rows; the same chip again shows them all.
    fireEvent.click(within(chips).getByRole("button", { name: "Chưa sử dụng 1" }));
    expect(within(chips).getByRole("button", { name: "Chưa sử dụng 1" })).toHaveAttribute("aria-pressed", "true");
    expect(within(list).getAllByRole("rowheader").map((cell) => cell.textContent)).toEqual(["Khuyến mãi"]);
    expect(list).not.toHaveTextContent("Đang lọc");
    fireEvent.click(within(chips).getByRole("button", { name: "Chưa sử dụng 1" }));
    expect(within(list).getAllByRole("rowheader")).toHaveLength(4);

    // A row opens to its reason, its scope and one figure; the check is one level further.
    fireEvent.click(within(list).getByRole("button", { name: "Xem chi tiết: Thứ trong tuần" }));
    const opened = list.querySelector(".tf-body") as HTMLElement;
    expect(within(opened).getByText("Sai số khi kiểm chứng giảm tương đối khoảng 10,7%, đạt yêu cầu.")).toHaveClass("tf-reason");
    expect(opened).not.toHaveTextContent("Đạt yêu cầu kiểm chứng");
    expect(list).not.toHaveTextContent("Kết quả kiểm tra từng tuần ở trên");
    expect(opened).toHaveTextContent("đạt yêu cầu.Phạm vi học: Cả cửa hàng.Mức điều chỉnh đã được chấp nhận: Phân bổ lượng dự báo giữa các thứ");
    expect(opened).not.toHaveTextContent("×1,1");
    fireEvent.click(within(opened).getByRole("button", { name: "Xem kết quả kiểm chứng" }));
    const check = within(opened).getByRole("region", { name: "Kết quả kiểm chứng" });
    expect(check).toHaveTextContent("Kiểm chứng trên 2 tuần gần nhất");
    expect(within(check).getByRole("row", { name: /Tỷ lệ sai số/ })).toHaveTextContent("Tỷ lệ sai số43%38,4%");
    expect(check).toHaveTextContent("Đạt yêu cầu giảm hơn 5%.");
    expect(opened.querySelector(".tf-l4")).toHaveTextContent("Kết quả kiểm tra từng tuần ở trên phản ánh tác động chung trên mặt hàng đang xem.");
    fireEvent.click(within(opened).getByRole("button", { name: "Xem dữ liệu và mức điều chỉnh" }));
    expect(within(opened).getByRole("row", { name: /Chủ nhật/ })).toHaveTextContent("Chủ nhật×0,6 (giảm 40%)");
    expect(opened).toHaveTextContent("Khi áp dụng cho từng mặt hàng, hệ số theo ngày có thể được chuẩn hóa để giữ tổng dự báo tuần");
    expect(within(opened).getByRole("link", { name: "Tìm hiểu cách tính điều chỉnh theo thứ trong tuần" })).toBeInTheDocument();

    // Another chip closes the rows; closing the list drops its chip and rows.
    fireEvent.click(within(chips).getByRole("button", { name: "Đủ điều kiện 2" }));
    expect(list.querySelector(".tf-body")).toBeNull();
    fireEvent.click(quantityRow);
    fireEvent.click(quantityRow);
    const again = within(block).getByRole("region", { name: "Điều chỉnh số lượng dự báo" });
    expect(within(again).getByRole("button", { name: "Tất cả 4" })).toHaveAttribute("aria-pressed", "true");
    expect(again.querySelector(".tf-body")).toBeNull();
  });

  it("lists the range on its own, said once to move the range only, and links the principles once", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    fireEvent.click(await within(block).findByRole("button", { name: /^Điều chỉnh khoảng có thể bán/ }));
    const range = within(block).getByRole("region", { name: "Điều chỉnh khoảng có thể bán" });
    expect(range).toHaveTextContent("Các điều chỉnh này chỉ thay đổi khoảng có thể bán, không làm thay đổi số lượng dự báo chính.");
    expect(within(range).queryByRole("group")).toBeNull();
    // Without the service's range to compare with, whether it applies is not known.
    expect(cells(rowOf(range, /Tuần thường/))).toEqual(["Chờ dữ liệu", "Chưa xác định"]);
    fireEvent.click(within(range).getByRole("button", { name: "Xem chi tiết: Khoảng có thể bán — Tuần thường" }));
    expect(range).toHaveTextContent("Mới có 40/60 tuần trọn vẹn cần để học điều chỉnh khoảng.");
    fireEvent.click(within(range).getByRole("button", { name: "Xem dữ liệu cần bổ sung" }));
    expect(within(range).getByRole("row", { name: /Số tuần trọn vẹn/ })).toHaveTextContent("40/60 tuầnChưa đủ");
    expect(within(range).getByRole("link", { name: "Tìm hiểu cách tính điều chỉnh khoảng dự báo" })).toHaveAttribute("href", expect.stringContaining("dieu-chinh-khoang-du-bao"));
    fireEvent.click(within(block).getByRole("button", { name: /^Điều chỉnh số lượng dự báo/ }));
    expect(within(block).getAllByRole("link", { name: "Tìm hiểu cách hệ thống học và kiểm chứng các điều chỉnh" })).toHaveLength(1);
  });

  it("says what a factor still lacks, and only the counts known", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    fireEvent.click(await within(block).findByRole("button", { name: /^Điều chỉnh số lượng dự báo/ }));
    fireEvent.click(within(block).getByRole("button", { name: "Xem chi tiết: Dịp tặng quà, trước và trong dịp" }));
    const opened = block.querySelector(".tf-body") as HTMLElement;
    expect(opened).toHaveTextContent("Mới ghi nhận 1/2 dịp cần để học điều chỉnh.Phạm vi học: Cả cửa hàng.");
    expect(within(opened).queryByRole("button", { name: "Xem kết quả kiểm chứng" })).toBeNull();
    fireEvent.click(within(opened).getByRole("button", { name: "Xem dữ liệu cần bổ sung" }));
    expect(within(opened).getByRole("row", { name: /Số dịp/ })).toHaveTextContent("Số dịp1/2 dịpChưa đủ");
    expect(within(opened).getByRole("row", { name: /Lượt mặt hàng-ngày/ })).toHaveTextContent("472 lượt · tối thiểu 20Đã đủ");
    expect(opened).toHaveTextContent("Cần ghi nhận thêm ít nhất 1 dịp.");
    expect(opened).toHaveTextContent("Các dịp thuộc nhóm8/3, 20/10, 20/11…");
  });

  it("says the shop's factors do not apply to the recent average, the level still does", async () => {
    render(<AdjustTab detail={detail("LOW_VOLUME")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    fireEvent.click(await within(block).findByRole("button", { name: /^Điều chỉnh số lượng dự báo/ }));
    expect(cells(rowOf(block, /Tự điều chỉnh mức bán/))[1]).toBe("Cả 28 ngày");
    expect(cells(rowOf(block, /Thứ trong tuần/))[1]).toBe("Không áp dụng với phương pháp đang dùng");
  });

  it("opens the level's basis in the first block instead of repeating it", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    fireEvent.click(await within(block).findByRole("button", { name: /^Điều chỉnh số lượng dự báo/ }));
    fireEvent.click(within(block).getByRole("button", { name: "Xem chi tiết: Tự điều chỉnh mức bán" }));
    const opened = block.querySelector(".tf-body") as HTMLElement;
    expect(opened).toHaveTextContent("Ở ngày thường, số bán các tuần đối chiếu gần đây thấp hơn dự báo gốc.Phạm vi học: Riêng mặt hàng này.Mức đang áp dụng: Giảm 20%");
    expect(within(opened).queryByRole("button", { name: /Xem kết quả kiểm chứng|Xem dữ liệu/ })).toBeNull();
    fireEvent.click(within(opened).getByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán →" }));
    // Block A's level row opens at its basis, and the page scrolls to it.
    expect(await screen.findByRole("button", { name: "Tự điều chỉnh mức bán: Giảm 20%. Ẩn căn cứ tự điều chỉnh mức bán" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("region", { name: "Căn cứ tự điều chỉnh mức bán" })).toHaveTextContent("Mức điều chỉnh đang áp dụngGiảm 20%");
    await vi.waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
  });

  it("renders after the forecast loads", async () => {
    const { rerender } = render(<AdjustTab detail={null} loading variantId="v" />);
    rerender(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    expect(await screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" })).toBeInTheDocument();
  });

  it("lists the states without a forecast, and says there is none to tell the period by", async () => {
    render(<AdjustTab detail={null} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    // No forecast, so no level decision: none is claimed eligible.
    expect(await within(block).findByRole("button", { name: /^Điều chỉnh số lượng dự báo/ })).toHaveTextContent("4 mục · 1 đã đủ điều kiện sử dụng");
    fireEvent.click(within(block).getByRole("button", { name: /^Điều chỉnh số lượng dự báo/ }));
    expect(cells(rowOf(block, /Tự điều chỉnh mức bán/))).toEqual(["Chưa xác định", "Chưa có dự báo để xác định"]);
    expect(cells(rowOf(block, /Thứ trong tuần/))[1]).toBe("Chưa có dự báo để xác định");
  });

  it("says when the states are of a later measurement than the forecast", async () => {
    const older = detail("MODEL");
    older.run = { id: "r1", madeAt: "2026-11-20T10:00:00.000Z" };
    render(<AdjustTab detail={older} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    fireEvent.click(await within(block).findByRole("button", { name: /^Điều chỉnh số lượng dự báo/ }));
    expect(block).toHaveTextContent("Trạng thái các yếu tố của cửa hàng dựa trên bản đo ngày 30/11. Dự báo đang xem không phải kết quả của cùng lần đo.");
  });

  it("says when the list could not load, with no count made up, and loads it again", async () => {
    api.forecastFactors.mockRejectedValueOnce(new Error("down"));
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    expect(await within(block).findByText(/Chưa tải được thông tin các điều chỉnh/)).toBeInTheDocument();
    expect(block).not.toHaveTextContent(/mục ·/);
    fireEvent.click(within(block).getByRole("button", { name: "Thử lại" }));
    expect(await within(block).findByRole("button", { name: /^Điều chỉnh số lượng dự báo/ })).toBeInTheDocument();
  });

  it("says when there is no measurement to show", async () => {
    api.forecastFactors.mockResolvedValueOnce({ measuredBy: null, factors: null });
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    expect(await within(block).findByText("Chưa có kết quả học và kiểm chứng các điều chỉnh để hiển thị.")).toBeInTheDocument();
    expect(within(block).queryByRole("button")).toBeNull();
  });
});

describe("Tab 3 block A, the adjustments applied", () => {
  it("puts the result first: the 28 days before and after, then the two kinds as rows, with no colour badges or caution", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Điều chỉnh đang áp dụng" });
    const summary = within(block).getByRole("group", { name: "Dự báo 28 ngày trước và sau điều chỉnh" });
    expect(summary).toHaveTextContent("Dự báo 28 ngày · 03–30/12");
    expect(summary).toHaveTextContent("Dự báo gốc84 cái→Sau điều chỉnh67,2 cái");
    expect(summary).toHaveTextContent("Giảm 16,8 cái (20%)");
    const level = within(block).getByRole("button", { name: "Tự điều chỉnh mức bán: Giảm 20%. Xem căn cứ tự điều chỉnh mức bán" });
    expect(level).toHaveTextContent("Ở ngày thường, số bán các tuần đối chiếu gần đây thấp hơn dự báo gốc.");
    const shop = within(block).getByRole("button", { name: "Yếu tố của cửa hàng: Phân bổ lại theo ngày. Xem lịch điều chỉnh từng ngày" });
    expect(shop).toHaveTextContent("Điều chỉnh lượng dự báo giữa các ngày, không làm thay đổi tổng.");
    expect(level).toHaveAttribute("aria-expanded", "false");
    expect(block.querySelector(".fc-caution, .badge")).toBeNull();
    expect(block.querySelector("button button")).toBeNull();

    // The steps: only with both kinds, each number exact.
    fireEvent.click(within(block).getByRole("button", { name: "Xem từng bước điều chỉnh" }));
    expect(within(block).getByRole("button", { name: "Xem từng bước điều chỉnh" })).toHaveAttribute("aria-expanded", "true");
    expect(within(block).getByText("Dự báo gốc", { selector: "dt" }).nextSibling).toHaveTextContent("84 cái");
    expect(within(block).getByText("Sau tự điều chỉnh mức bán").nextSibling).toHaveTextContent("67,2 cái");
  });

  it("opens the calendar at the first changed day, and closing a row closes what was opened inside it", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Điều chỉnh đang áp dụng" });
    fireEvent.click(within(block).getByRole("button", { name: /^Yếu tố của cửa hàng/ }));
    const calendar = within(block).getByRole("region", { name: "Lịch điều chỉnh từng ngày" });
    // 03/12 a Thursday: every day rescaled (7 / 7,2), Sundays down.
    const selected = within(calendar).getAllByRole("button", { pressed: true });
    expect(selected).toHaveLength(1);
    expect(selected[0]).toHaveTextContent("03/12");
    expect(within(calendar).getByRole("button", { name: /06\/12/ })).toHaveTextContent("−41,7%");
    fireEvent.click(within(calendar).getByRole("button", { name: /06\/12/ }));
    expect(within(calendar).getByRole("button", { name: /06\/12/ })).toHaveAttribute("aria-pressed", "true");
    expect(calendar).not.toHaveTextContent("Yếu tố khác");

    // The level's nested rows close with it.
    fireEvent.click(within(block).getByRole("button", { name: /^Tự điều chỉnh mức bán/ }));
    fireEvent.click(within(block).getByRole("button", { name: "Xem điều kiện và cách tính mức điều chỉnh" }));
    expect(within(block).getByRole("button", { name: "Xem điều kiện và cách tính mức điều chỉnh" })).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(within(block).getByRole("button", { name: /^Tự điều chỉnh mức bán/ }));
    fireEvent.click(within(block).getByRole("button", { name: /^Tự điều chỉnh mức bán/ }));
    expect(within(block).getByRole("button", { name: "Xem điều kiện và cách tính mức điều chỉnh" })).toHaveAttribute("aria-expanded", "false");
  });

  it("starts closed again on another product, and points to block C for what is eligible without a day", async () => {
    const { rerender } = render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Điều chỉnh đang áp dụng" });
    fireEvent.click(within(block).getByRole("button", { name: /^Tự điều chỉnh mức bán/ }));
    expect(within(block).getByRole("button", { name: /^Tự điều chỉnh mức bán/ })).toHaveAttribute("aria-expanded", "true");
    const other = detail("MODEL");
    other.forecast.details!.adjustments = { weekday: [1.1, 1.1, 1.1, 1.1, 1.1, 1.1, 0.6], events: { shopping_day: { buildup: 1.5 } } };
    rerender(<AdjustTab detail={other} loading={false} variantId="w" />);
    const again = await screen.findByRole("region", { name: "Điều chỉnh đang áp dụng" });
    expect(within(again).getByRole("button", { name: /^Tự điều chỉnh mức bán/ })).toHaveAttribute("aria-expanded", "false");
    expect(again).toHaveTextContent("Có điều chỉnh đã đủ điều kiện nhưng chưa áp dụng trong kỳ này.");
    fireEvent.click(within(again).getByRole("button", { name: "Xem các điều chỉnh hệ thống theo dõi →" }));
    // The list of quantities opens; the factor A pointed to is not tracked here, so no row is opened in its place.
    const tracked = screen.getByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    const list = await within(tracked).findByRole("region", { name: "Điều chỉnh số lượng dự báo" });
    expect(within(tracked).getByRole("button", { name: /^Điều chỉnh số lượng dự báo/ })).toHaveAttribute("aria-expanded", "true");
    expect(list.querySelector(".tf-body")).toBeNull();
    await vi.waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
  });

  it("says when the forecast is made another way, and when there is none", async () => {
    const { rerender } = render(<AdjustTab detail={detail("LOW_VOLUME")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Điều chỉnh đang áp dụng" });
    expect(within(block).getByText("Không áp dụng")).toBeInTheDocument();
    expect(within(block).getByText("Không áp dụng với phương pháp đang dùng.")).toBeInTheDocument();
    // No day multipliers kept and no level applied: one number, no label claiming it was adjusted, no second "Dự báo 28 ngày".
    const older = detail("MODEL");
    delete older.forecast.details!.factorMultipliers;
    older.forecast.details!.calibrationScale = 1;
    older.forecast.details!.correction = { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1 };
    rerender(<AdjustTab detail={older} loading={false} variantId="w" />);
    const summary = await screen.findByRole("group", { name: "Dự báo 28 ngày trước và sau điều chỉnh" });
    expect(summary.textContent).toBe("Dự báo 28 ngày · 03–30/1267,2 cáiChưa đủ thông tin để xác định mức thay đổi so với dự báo gốc.");
    rerender(<AdjustTab detail={null} loading={false} variantId="v" />);
    expect(await screen.findByText("Chưa có dự báo để xác định các điều chỉnh đang áp dụng.")).toBeInTheDocument();
  });
});

describe("Tab 3 block D, the sales history's traits", () => {
  const withTraits = () => api.forecastFactors.mockResolvedValue({ measuredBy: "2026-11-30T00:00:00.000Z", factors: {
    measuredAt: "2026-11-29", days: 900, products: 30,
    factors: [
      factor({ key: "PROMOTION", status: "READY", waitingFor: undefined, value: 0.85, evidence: { days: 300, occasions: 5, weeks: 10 }, check: { before: 0.43, after: 0.384, days: 60 } }),
      factor({ group: "gift", phase: "BUILDUP", evidence: { days: 472, occasions: 1, weeks: 1 } }),
      factor({ group: "gift", phase: "AFTER", status: "NO_CHANGE", waitingFor: undefined, value: 0.97, evidence: { days: 472, occasions: 4, weeks: 4 } }),
    ],
    behaviour: { v: {
      PROMOTION: { segment: null, source: "CATEGORY", reaction: "UP", lift: 1.27, occasions: 0 },
      gift: { segment: null, source: "OWN_HISTORY", reaction: "DOWN", lift: 0.82, occasions: 3 },
      tet: { segment: null, source: "CATEGORY", reaction: "FLAT", lift: 1.02, occasions: 0 },
    } },
  } });

  it("shows the figure and its source first, then each trait's reading and the adjustments of its days", async () => {
    withTraits();
    const model = detail("MODEL");
    // Like MIMI's MASCARADAI: the promotion's adjustment in use, no promotion day in the next 28 days.
    model.forecast.details!.adjustments = { promotion: 0.85 };
    model.forecast.details!.factorMultipliers = Array(28).fill(1);
    render(<AdjustTab detail={model} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Đặc điểm bán hàng trong lịch sử" });
    expect(within(block).getByText("Cho biết mặt hàng hoặc các mặt hàng cùng loại từng bán nhiều hơn hay ít hơn ngày thường trong những dịp nhất định.")).toBeInTheDocument();
    const cards = within(block).getByRole("list", { name: "Đặc điểm bán hàng đã ghi nhận" });
    expect(cards).toHaveTextContent("Khuyến mãi+27%Bán nhiều hơn ngày thườngDữ liệu các mặt hàng cùng loại");
    expect(cards).toHaveTextContent("Dịp tặng quà−18%Bán ít hơn ngày thườngDữ liệu của mặt hàng này");
    expect(cards).toHaveTextContent("Dịp TếtGần như không đổiDữ liệu các mặt hàng cùng loại");
    // Nothing on layer 1 says an adjustment is in use, and no colour judges the figure.
    expect(within(block).queryByText(/Có điều chỉnh tương ứng|Chỉ để tham khảo/)).toBeNull();
    expect(within(cards).getByText("+27%")).toHaveClass("neutral");
    expect(within(block).getByText("Đây là đặc điểm được ước tính từ lịch sử bán hàng, không phải mức điều chỉnh dự báo.")).toBeInTheDocument();

    fireEvent.click(within(block).getByRole("button", { name: /Xem chi tiết đặc điểm bán hàng/ }));
    const list = within(block).getByRole("list", { name: "Chi tiết đặc điểm bán hàng" });
    fireEvent.click(within(list).getByRole("button", { name: "Xem chi tiết: Khuyến mãi" }));
    expect(within(list).getByText("Ước tính mức bán của các mặt hàng cùng loại khi có khuyến mãi cao hơn ngày thường khoảng 27%.")).toBeInTheDocument();
    expect(within(list).getByText("Ngày khuyến mãi không trùng dịp lễ, còn hàng và mở cửa")).toBeInTheDocument();
    const promo = within(list).getByRole("region", { name: "Điều chỉnh liên quan" });
    expect(within(promo).getByText("Đủ điều kiện sử dụng")).toBeInTheDocument();
    expect(within(promo).getByText("Giảm 15% · ×0,85")).toBeInTheDocument();
    expect(within(promo).getByText("Không có ngày phù hợp")).toBeInTheDocument();
    expect(within(promo).getByText("Mức tăng 27% là ước tính số bán trong lịch sử so với ngày thường. Mức giảm 15% là mức điều chỉnh đã đủ điều kiện sử dụng, nhưng chưa áp dụng trong kỳ này. Hai mức này có mốc so sánh khác nhau nên có thể ngược chiều.")).toBeInTheDocument();

    // The trait was measured before and during the occasion: the phase after is said apart, never under one label.
    fireEvent.click(within(list).getByRole("button", { name: "Xem chi tiết: Dịp tặng quà" }));
    const gift = within(list).getAllByRole("region", { name: "Điều chỉnh liên quan" })[1];
    expect(within(gift).getByText("Chờ dữ liệu")).toBeInTheDocument();
    expect(within(gift).getByText("Không cần chỉnh")).toBeInTheDocument();
    expect(within(gift).getByText("Đặc điểm lịch sử ở trên chỉ phản ánh giai đoạn trước và trong dịp. Điều chỉnh sau dịp được đánh giá riêng.")).toBeInTheDocument();
    expect(within(gift).queryByText(/so sánh số bán trong lịch sử/)).toBeNull();

    // The link opens block C's list at the promotion's row, its detail open, even from a chip that hides it.
    const tracked = screen.getByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    fireEvent.click(within(tracked).getByRole("button", { name: /^Điều chỉnh số lượng dự báo/ }));
    fireEvent.click(within(tracked).getByRole("button", { name: "Chờ dữ liệu 1" }));
    expect(within(tracked).queryByRole("rowheader", { name: "Khuyến mãi" })).toBeNull();
    fireEvent.click(within(promo).getByRole("button", { name: "Xem căn cứ điều chỉnh khuyến mãi →" }));
    const opened = await within(tracked).findByRole("region", { name: "Điều chỉnh số lượng dự báo" });
    expect(await within(opened).findByRole("button", { name: "Ẩn chi tiết: Khuyến mãi" })).toHaveAttribute("aria-expanded", "true");
    expect(within(opened).getByRole("button", { name: /^Tất cả/ })).toHaveAttribute("aria-pressed", "true");
    await vi.waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    // Asked again after closing it: the row opens again.
    fireEvent.click(within(opened).getByRole("button", { name: "Ẩn chi tiết: Khuyến mãi" }));
    fireEvent.click(within(promo).getByRole("button", { name: "Xem căn cứ điều chỉnh khuyến mãi →" }));
    expect(await within(opened).findByRole("button", { name: "Ẩn chi tiết: Khuyến mãi" })).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps the traits without a forecast, and says what is not known", async () => {
    withTraits();
    render(<AdjustTab detail={null} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Đặc điểm bán hàng trong lịch sử" });
    fireEvent.click(within(block).getByRole("button", { name: /Xem chi tiết đặc điểm bán hàng/ }));
    fireEvent.click(within(block).getByRole("button", { name: "Xem chi tiết: Dịp Tết" }));
    expect(within(block).getByText("Chưa ghi nhận sự thay đổi đáng kể của mức bán so với ngày thường.")).toBeInTheDocument();
    expect(within(block).getByText("Chưa có thông tin điều chỉnh tương ứng")).toBeInTheDocument();
    fireEvent.click(within(block).getByRole("button", { name: "Xem chi tiết: Khuyến mãi" }));
    expect(within(block).getByText("Chưa có dự báo để xác định")).toBeInTheDocument();
  });

  it("says why there is no trait", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    expect(await screen.findByText("Chưa đủ dữ liệu bán hàng để xác định đặc điểm bán hàng trong lịch sử.")).toBeInTheDocument();
  });
});

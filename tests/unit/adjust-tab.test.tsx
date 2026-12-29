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
  it("counts them by purpose and state, and opens one list filtered by a state", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    expect(within(block).getByText("Hệ thống đang theo dõi 5 mục điều chỉnh.")).toBeInTheDocument();
    const purposes = within(block).getByRole("list", { name: "Các mục điều chỉnh theo mục đích" });
    expect(purposes).toHaveTextContent("4Điều chỉnh số lượng dự báo");
    expect(purposes).toHaveTextContent("1Điều chỉnh khoảng có thể bán");
    expect(within(block).queryByText(/đều áp dụng vào kỳ dự báo/)).toBeNull();

    // A state opens the list with only its rows; choosing it again shows them all, in the same list.
    fireEvent.click(within(block).getByRole("button", { name: /Chưa dùng/ }));
    const list = within(block).getByRole("region", { name: "Xem tất cả các điều chỉnh" });
    expect(within(list).getByText(/Đang lọc: Chưa dùng/)).toBeInTheDocument();
    expect(within(list).getAllByRole("rowheader").map((cell) => cell.textContent)).toEqual(["Khuyến mãi"]);
    fireEvent.click(within(list).getByRole("button", { name: "Bỏ lọc" }));
    expect(within(list).getByRole("region", { name: "Điều chỉnh khoảng có thể bán" })).toBeInTheDocument();

    // The rows: one table each kind, short, the period read off the forecast.
    const quantity = within(list).getByRole("region", { name: "Điều chỉnh số lượng dự báo" });
    expect(within(quantity).getByText("4 mục")).toBeInTheDocument();
    const level = within(quantity).getByRole("rowheader", { name: /Tự điều chỉnh mức bán/ }).closest("tr")!;
    expect(within(level).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["Riêng mặt hàng này", "Đang dùng", "Cả 28 ngày"]);
    const weekday = within(quantity).getByRole("rowheader", { name: /Thứ trong tuần/ }).closest("tr")!;
    expect(within(weekday).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["Cả cửa hàng", "Đang dùng", "Cả 28 ngày"]);

    // A row's detail opens by its icon.
    fireEvent.click(within(weekday).getByRole("button", { name: "Xem chi tiết: Thứ trong tuần" }));
    const opened = within(quantity).getByText("Điều chỉnh đã đạt yêu cầu về dữ liệu và kết quả kiểm chứng.").closest(".fc-row-detail") as HTMLElement;
    expect(within(opened).getByText("Mức điều chỉnh đang áp dụng")).toBeInTheDocument();
    expect(within(opened).getByText("Sai số giảm tương đối khoảng 10,7%, đạt yêu cầu giảm ít nhất 5%.")).toBeInTheDocument();
    expect(within(opened).getByRole("link", { name: "Tìm hiểu cách tính điều chỉnh theo thứ trong tuần" })).toBeInTheDocument();
  });

  it("says the shop's factors do not apply to the recent average, the level still does", async () => {
    render(<AdjustTab detail={detail("LOW_VOLUME")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    fireEvent.click(await within(block).findByRole("button", { name: /^Xem tất cả các điều chỉnh/ }));
    const row = (name: RegExp) => within(within(block).getByRole("rowheader", { name }).closest("tr")!).getAllByRole("cell").map((cell) => cell.textContent);
    expect(row(/Tự điều chỉnh mức bán/)[2]).toBe("Cả 28 ngày");
    expect(row(/Thứ trong tuần/)[2]).toBe("Không áp dụng với phương pháp đang dùng");
  });

  it("opens the level's basis in the first block instead of repeating it", async () => {
    render(<AdjustTab detail={detail("MODEL")} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    fireEvent.click(await within(block).findByRole("button", { name: /^Xem tất cả các điều chỉnh/ }));
    fireEvent.click(within(block).getByRole("button", { name: "Xem chi tiết: Tự điều chỉnh mức bán" }));
    expect(within(block).getByText(/Giảm 20% · ×0,8/)).toBeInTheDocument();
    fireEvent.click(within(block).getByRole("button", { name: "Xem căn cứ tự điều chỉnh mức bán →" }));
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

  it("says there is no forecast to tell the period by", async () => {
    render(<AdjustTab detail={null} loading={false} variantId="v" />);
    const block = await screen.findByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    fireEvent.click(await within(block).findByRole("button", { name: /^Xem tất cả các điều chỉnh/ }));
    const cells = within(within(block).getByRole("rowheader", { name: /Thứ trong tuần/ }).closest("tr")!).getAllByRole("cell");
    expect(cells[2].textContent).toBe("Chưa có dự báo để xác định");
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
    const tracked = screen.getByRole("region", { name: "Các điều chỉnh hệ thống theo dõi" });
    expect(await within(tracked).findByRole("region", { name: "Xem tất cả các điều chỉnh" })).toBeInTheDocument();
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
    expect(within(promo).getByText("Đang dùng")).toBeInTheDocument();
    expect(within(promo).getByText("Giảm 15% · ×0,85")).toBeInTheDocument();
    expect(within(promo).getByText("Không có ngày phù hợp")).toBeInTheDocument();
    expect(within(promo).getByText("Mức tăng 27% là ước tính số bán trong lịch sử so với ngày thường. Mức giảm 15% là mức điều chỉnh đã đủ điều kiện sử dụng, nhưng chưa áp dụng trong kỳ này. Hai mức này có mốc so sánh khác nhau nên có thể ngược chiều.")).toBeInTheDocument();

    // The trait was measured before and during the occasion: the phase after is said apart, never under one label.
    fireEvent.click(within(list).getByRole("button", { name: "Xem chi tiết: Dịp tặng quà" }));
    const gift = within(list).getAllByRole("region", { name: "Điều chỉnh liên quan" })[1];
    expect(within(gift).getByText("Đang chờ dữ liệu")).toBeInTheDocument();
    expect(within(gift).getByText("Không cần chỉnh")).toBeInTheDocument();
    expect(within(gift).getByText("Đặc điểm lịch sử ở trên chỉ phản ánh giai đoạn trước và trong dịp. Điều chỉnh sau dịp được đánh giá riêng.")).toBeInTheDocument();
    expect(within(gift).queryByText(/so sánh số bán trong lịch sử/)).toBeNull();

    // The link opens block C's list at the promotion's row, its detail open.
    fireEvent.click(within(promo).getByRole("button", { name: "Xem căn cứ điều chỉnh khuyến mãi →" }));
    const tracked = screen.getByRole("region", { name: "Xem tất cả các điều chỉnh" });
    expect(within(tracked).getByRole("button", { name: "Ẩn chi tiết: Khuyến mãi" })).toHaveAttribute("aria-expanded", "true");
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

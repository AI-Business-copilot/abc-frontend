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
const detail = (selectionReason: string) => ({
  asOf: "2026-12-02", stale: false, status: "OK",
  forecast: {
    model: "LIGHTGBM_V2", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 60,
    dailyRates: Array(28).fill(2.4),
    details: {
      quantiles: null, drivers: [], events: [], selectionReason, warnings: [],
      adjustments: { weekday: [1.1, 1.1, 1.1, 1.1, 1.1, 1.1, 0.6] },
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
    expect(await screen.findByRole("button", { name: /Xem căn cứ tự điều chỉnh mức bán.*Các điều kiện/ })).toHaveAttribute("aria-expanded", "true");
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

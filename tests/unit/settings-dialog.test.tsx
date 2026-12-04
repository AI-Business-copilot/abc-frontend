import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import type { NumberSettingPath, SettingLimit, SettingsScreen, ThresholdSettings } from "@/api/ai-insights";
import { SettingsDialog } from "@/pages/ai-insights/today/settings-dialog";
import { shopToday } from "@/pages/ai-insights/hide-utils";

const api = vi.hoisted(() => ({
  saveSettings: vi.fn(), run: vi.fn(), createSettingsPlan: vi.fn(), updateSettingsPlan: vi.fn(), deleteSettingsPlan: vi.fn(),
  skuThresholds: vi.fn(), searchSkuVariants: vi.fn(), skuThreshold: vi.fn(), saveSkuThreshold: vi.fn(), deleteSkuThreshold: vi.fn(),
}));
vi.mock("@/api/ai-insights", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/api/ai-insights")>()), aiInsightsApi: api }));
vi.mock("@/components/ui/modal", () => ({ Modal: ({ children, open }: { children: ReactNode; open: boolean }) => (open ? <div role="dialog">{children}</div> : null) }));

const limit = (min: number, max: number, _default?: number): SettingLimit => ({ min, max, label: "" });
const limits: Record<NumberSettingPath, SettingLimit> = {
  minHistoryDays: limit(7, 60, 14), "slowMoving.noSaleDays": limit(7, 90, 30), "slowMoving.maxUnitsInWindow": limit(0, 50, 2),
  "declining.periodDays": limit(7, 30, 14), "declining.minBaseUnits": limit(1, 1000, 5), "declining.mediumPct": limit(5, 95, 30), "declining.highPct": limit(10, 100, 50),
  "overstock.thresholdDays": limit(30, 180, 60), "overstock.targetDays": limit(7, 179, 45), "forecast.minSeriesDays": limit(28, 60, 28),
  "stockout.highSlackDays": limit(1, 14, 7), "stockout.mediumSlackDays": limit(2, 28, 14),
  "expiry.planDays": limit(30, 365, 180), "expiry.discountDays": limit(15, 364, 90), "expiry.clearanceDays": limit(8, 120, 30),
};
const defaults: ThresholdSettings = {
  minHistoryDays: 14, slowMoving: { noSaleDays: 30, maxUnitsInWindow: 2 }, declining: { periodDays: 14, minBaseUnits: 5, mediumPct: 30, highPct: 50 },
  overstock: { thresholdDays: 60, targetDays: 45 }, forecast: { minSeriesDays: 28, serviceLevelPct: 90 }, stockout: { highSlackDays: 7, mediumSlackDays: 14 },
  expiry: { planDays: 180, discountDays: 90, clearanceDays: 30 },
};
const quiet: ThresholdSettings = { ...defaults, declining: { ...defaults.declining, mediumPct: 40, highPct: 60 }, forecast: { minSeriesDays: 28, serviceLevelPct: 95 } };
const dayFromToday = (days: number) => new Date(Date.parse(`${shopToday()}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const screenOf = (overrides: Partial<SettingsScreen> = {}): SettingsScreen => ({
  settings: { ...defaults, forecast: { ...defaults.forecast, closedRanges: [] } },
  adjusted: [], updatedAt: "2026-12-02T10:00:00.000Z", updatedByName: "Chủ cửa hàng",
  plans: [
    { id: "default", name: "Mặc định", description: "Cân bằng.", system: true, settings: defaults },
    { id: "quiet", name: "Ít báo hơn (việc quan trọng)", description: "Chỉ báo việc rõ ràng.", system: true, settings: quiet },
    { id: "mine", name: "Mùa Tết", description: null, system: false, settings: { ...defaults, minHistoryDays: 21 } },
  ],
  limits, serviceLevels: [80, 85, 90, 95, 97, 99], closedRangeKeepDays: 60, ...overrides,
});

const onSaved = vi.fn();
const onClose = vi.fn();
const open = (screen = screenOf()) => render(<SettingsDialog onClose={onClose} onSaved={onSaved} screen={screen} />);
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const save = () => screen.getByRole("button", { name: "Lưu ngưỡng" });

beforeEach(() => {
  Object.values(api).forEach((mock) => mock.mockReset());
  onSaved.mockReset();
  onClose.mockReset();
  api.saveSettings.mockResolvedValue({ settings: {}, droppedClosedRanges: 0, updatedAt: "2026-12-03T10:00:00.000Z" });
  api.run.mockResolvedValue({ findings: 1, created: 0, resolved: 0, updated: 1 });
  api.skuThresholds.mockResolvedValue({ defaults: { planDays: 180, discountDays: 90, clearanceDays: 30 }, limits: {}, items: [] });
});

it("shows plain number boxes without up/down arrows, each with its allowed range", () => {
  open();
  expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
  const box = field("Số ngày bán tối thiểu để đánh giá");
  expect(box.type).toBe("text");
  expect(box.inputMode).toBe("numeric");
  expect(box.value).toBe("14");
  expect(box.closest(".st-box")).not.toBeNull();
  expect(screen.getAllByText("Cho phép 7 – 60").length).toBe(1);
  expect(screen.getByText("Cập nhật lần cuối bởi Chủ cửa hàng lúc", { exact: false })).toBeInTheDocument();
});

it("explains a wrong value next to its box and blocks saving until it is fixed", () => {
  open();
  type("Số ngày bán tối thiểu để đánh giá", "0");
  const box = field("Số ngày bán tối thiểu để đánh giá");
  expect(box).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByText("Nhập từ 7 đến 60 ngày.")).toBeInTheDocument();
  expect(save()).toBeDisabled();
  expect(screen.getByText("Còn 1 mục cần sửa trước khi lưu.")).toBeInTheDocument();
  for (const bad of ["", "abc", "-5", "2.5", "99999"]) {
    type("Số ngày bán tối thiểu để đánh giá", bad);
    expect(box).toHaveAttribute("aria-invalid", "true");
  }
  type("Số ngày bán tối thiểu để đánh giá", "20");
  expect(box).not.toHaveAttribute("aria-invalid");
  expect(save()).toBeEnabled();
});

it("accepts 0 where it means something and refuses it where it would break the alert", () => {
  open();
  type("Hoặc 30 ngày qua chỉ bán tối đa", "0");
  expect(field("Hoặc 30 ngày qua chỉ bán tối đa")).not.toHaveAttribute("aria-invalid");
  type("Kỳ trước phải bán ít nhất", "0");
  expect(screen.getByText("Nhập từ 1 đến 1000 sản phẩm.")).toBeInTheDocument();
});

it("refuses a Medium level that is not below the High level and says which numbers clash", () => {
  open();
  type("Báo mức “Trung bình” khi giảm từ", "50");
  expect(screen.getByText("Mức “Cao” (50%) phải lớn hơn mức “Trung bình” (50%).")).toBeInTheDocument();
  expect(save()).toBeDisabled();
  type("Báo mức “Cao” khi giảm từ", "70");
  expect(screen.queryByText(/phải lớn hơn mức “Trung bình”/)).not.toBeInTheDocument();
  expect(save()).toBeEnabled();
  type("Mức tồn hợp lý nên giữ", "60");
  expect(screen.getByText(/phải nhỏ hơn ngưỡng báo tồn nhiều/)).toBeInTheDocument();
});

it("has no reset buttons: going back to the defaults is done by applying the “Mặc định” plan", () => {
  open();
  type("Báo mức “Trung bình” khi giảm từ", "45");
  type("Độ dài mỗi kỳ so sánh", "21");
  expect(screen.queryByRole("button", { name: /Đặt lại/ })).not.toBeInTheDocument();
  expect(screen.getByText("Đã chỉnh riêng, chưa trùng phương án nào.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Áp dụng phương án Mặc định" }));
  expect(field("Báo mức “Trung bình” khi giảm từ").value).toBe("30");
  expect(field("Độ dài mỗi kỳ so sánh").value).toBe("14");
  expect(screen.getByText("Mặc định", { selector: "strong" })).toBeInTheDocument();
});

it("lets the service level be picked only from the six allowed values, with what each means", () => {
  open();
  const select = screen.getByLabelText("Mức phục vụ để tính tồn dự phòng") as HTMLSelectElement;
  expect([...select.options].map((option) => option.value)).toEqual(["80", "85", "90", "95", "97", "99"]);
  expect(screen.getByText("Phù hợp với phần lớn cửa hàng.")).toBeInTheDocument();
  fireEvent.change(select, { target: { value: "99" } });
  expect(screen.getByText(/Giữ nhiều hàng dự phòng nhất/)).toBeInTheDocument();
  expect(screen.getByText("Mức phục vụ là gì?")).toBeInTheDocument();
});

it("applies a plan into the form without saving, and recognises which plan is in use", () => {
  open();
  expect(screen.getByText("Mặc định", { selector: "strong" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Áp dụng phương án Ít báo hơn (việc quan trọng)" }));
  expect(field("Báo mức “Trung bình” khi giảm từ").value).toBe("40");
  expect((screen.getByLabelText("Mức phục vụ để tính tồn dự phòng") as HTMLSelectElement).value).toBe("95");
  expect(screen.getByText("Ít báo hơn (việc quan trọng)", { selector: "strong" })).toBeInTheDocument();
  expect(api.saveSettings).not.toHaveBeenCalled();
  type("Báo mức “Trung bình” khi giảm từ", "41");
  expect(screen.getByText("Đã chỉnh riêng, chưa trùng phương án nào.")).toBeInTheDocument();
});

it("saves the current values as a named plan, renames it and deletes it", async () => {
  api.createSettingsPlan.mockImplementation(async (name: string, settings: ThresholdSettings) => ({ id: "new", name, description: null, system: false, settings }));
  api.updateSettingsPlan.mockImplementation(async (id: string, body: { name?: string }) => ({ id, name: body.name ?? "", description: null, system: false, settings: defaults }));
  api.deleteSettingsPlan.mockResolvedValue(undefined);
  open();
  type("Báo mức “Trung bình” khi giảm từ", "35");
  fireEvent.click(screen.getByRole("button", { name: "Lưu giá trị hiện tại thành phương án" }));
  fireEvent.change(screen.getByLabelText("Tên phương án mới"), { target: { value: "  Cuối năm " } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu phương án" }));
  await waitFor(() => expect(api.createSettingsPlan).toHaveBeenCalledWith("Cuối năm", expect.objectContaining({ declining: expect.objectContaining({ mediumPct: 35 }) })));
  expect(await screen.findByText("Cuối năm", { selector: "span" })).toBeInTheDocument();
  expect(api.createSettingsPlan.mock.calls[0][1].forecast).not.toHaveProperty("closedRanges");

  fireEvent.click(screen.getAllByRole("button", { name: "Đổi tên" })[1]);
  fireEvent.change(screen.getByLabelText("Tên mới của phương án Cuối năm"), { target: { value: "Giữa năm" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu tên" }));
  await waitFor(() => expect(api.updateSettingsPlan).toHaveBeenCalledWith("new", { name: "Giữa năm" }));

  fireEvent.click(screen.getAllByRole("button", { name: "Xóa" })[0]);
  fireEvent.click(screen.getAllByRole("button", { name: "Xóa" })[0]);
  await waitFor(() => expect(api.deleteSettingsPlan).toHaveBeenCalledWith("mine"));
  await waitFor(() => expect(screen.queryByText("Mùa Tết")).not.toBeInTheDocument());
});

it("cannot save a plan while the form has mistakes, and shows the server's reason when saving a plan fails", async () => {
  api.createSettingsPlan.mockRejectedValue(new Error("Đã có một phương án với tên này. Hãy đặt tên khác."));
  open();
  type("Số ngày bán tối thiểu để đánh giá", "1");
  expect(screen.getByRole("button", { name: "Lưu giá trị hiện tại thành phương án" })).toBeDisabled();
  type("Số ngày bán tối thiểu để đánh giá", "14");
  fireEvent.click(screen.getByRole("button", { name: "Lưu giá trị hiện tại thành phương án" }));
  fireEvent.change(screen.getByLabelText("Tên phương án mới"), { target: { value: "Mùa Tết" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu phương án" }));
  expect(await screen.findByText("Đã có một phương án với tên này. Hãy đặt tên khác.")).toBeInTheDocument();
});

it("saves with the version it loaded, and can analyse again straight away", async () => {
  open();
  expect(save()).toBeDisabled();
  type("Báo khi tồn đủ bán hơn", "90");
  fireEvent.click(save());
  await waitFor(() => expect(api.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ overstock: { thresholdDays: 90, targetDays: 45 } }), "2026-12-02T10:00:00.000Z"));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ analyzed: false, message: expect.stringContaining("Cảnh báo hết hàng đổi ngay") })));
  expect(api.run).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Lưu và phân tích lại ngay" }));
  await waitFor(() => expect(api.run).toHaveBeenCalledOnce());
  await waitFor(() => expect(onSaved).toHaveBeenLastCalledWith(expect.objectContaining({ analyzed: true, message: expect.stringContaining("Đã phân tích lại theo ngưỡng mới") })));
});

it("keeps the owner informed when the analysis cannot start after saving", async () => {
  api.run.mockRejectedValue(new Error("Hãy đợi một phút."));
  open();
  type("Báo khi tồn đủ bán hơn", "90");
  fireEvent.click(screen.getByRole("button", { name: "Lưu và phân tích lại ngay" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ analyzed: false, message: expect.stringContaining("Chưa phân tích lại được (Hãy đợi một phút.)") })));
});

it("shows the server's refusal, such as a change made by someone else, and stays open", async () => {
  api.saveSettings.mockRejectedValue(new Error("Ngưỡng cảnh báo vừa được người khác thay đổi."));
  open();
  type("Báo khi tồn đủ bán hơn", "90");
  fireEvent.click(save());
  expect(await screen.findByText(/người khác thay đổi/)).toBeInTheDocument();
  expect(onSaved).not.toHaveBeenCalled();
});

it("tells the owner when stored values were brought back into range and lets them save the fix", () => {
  open(screenOf({ adjusted: ["minHistoryDays", "overstock.targetDays"] }));
  expect(screen.getByRole("status")).toHaveTextContent("đang được dùng ở mức gần nhất");
  expect(save()).toBeEnabled();
});

it("splits the closed days: upcoming in the list, recent ones folded, very old ones left out and reported", async () => {
  const ranges = [
    { from: dayFromToday(-150), to: dayFromToday(-140) },
    { from: dayFromToday(-20), to: dayFromToday(-18), note: "Sửa cửa hàng" },
    { from: dayFromToday(10), to: dayFromToday(12), note: "Nghỉ Tết" },
  ];
  const base = screenOf();
  open({ ...base, settings: { ...base.settings, forecast: { ...base.settings.forecast, closedRanges: ranges } } });
  expect(screen.getByText(/1 đợt nghỉ đã kết thúc quá 60 ngày/)).toBeInTheDocument();
  expect(screen.getByLabelText("Từ ngày (đợt 1)")).toHaveValue(dayFromToday(10));
  const recent = screen.getByText("Đã qua gần đây (1)").closest("details")!;
  expect(recent).not.toHaveAttribute("open");
  expect(within(recent).getByLabelText("Từ ngày (đợt 2)")).toHaveValue(dayFromToday(-20));
  expect(screen.getAllByLabelText(/Từ ngày/)).toHaveLength(2);

  fireEvent.click(save());
  await waitFor(() => expect(api.saveSettings).toHaveBeenCalled());
  const sent = api.saveSettings.mock.calls[0][0];
  expect(sent.forecast.closedRanges.map((range: { from: string }) => range.from)).toEqual([dayFromToday(-20), dayFromToday(10)]);
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining("Đã bỏ 1 đợt nghỉ") })));
});

it("checks new closed days before saving: both dates, order, overlap", () => {
  open();
  fireEvent.click(screen.getByRole("button", { name: "Thêm đợt nghỉ" }));
  expect(screen.getByText("Hãy chọn cả ngày bắt đầu và ngày kết thúc.")).toBeInTheDocument();
  expect(save()).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Từ ngày (đợt 1)"), { target: { value: dayFromToday(10) } });
  fireEvent.change(screen.getByLabelText("Đến ngày (đợt 1)"), { target: { value: dayFromToday(8) } });
  expect(screen.getByText("Ngày kết thúc phải từ ngày bắt đầu trở đi.")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Đến ngày (đợt 1)"), { target: { value: dayFromToday(12) } });
  expect(save()).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Thêm đợt nghỉ" }));
  fireEvent.change(screen.getByLabelText("Từ ngày (đợt 2)"), { target: { value: dayFromToday(12) } });
  fireEvent.change(screen.getByLabelText("Đến ngày (đợt 2)"), { target: { value: dayFromToday(14) } });
  expect(screen.getByText(/Chồng lên đợt nghỉ/)).toBeInTheDocument();
  expect(save()).toBeDisabled();
  fireEvent.click(screen.getAllByRole("button", { name: "Xóa" }).find((button) => button.closest(".st-range-row"))!);
  expect(screen.queryByText(/Chồng lên đợt nghỉ/)).not.toBeInTheDocument();
});


import type { ClosedRange, InsightSettings, NumberSettingPath, SettingLimit, SettingsPlan, ThresholdSettings } from "@/api/ai-insights";

export interface FieldDef {
  path: NumberSettingPath;
  label: string;
  unit: string;
  hint: string;
  /** A sentence that shows what the number does once it is valid. */
  example?: (value: number) => string;
}
export type GroupItem = FieldDef | { service: true };
export interface GroupDef { id: string; title: string; description: string; items: GroupItem[] }

export const isService = (item: GroupItem): item is { service: true } => "service" in item;

export const SETTING_GROUPS: GroupDef[] = [
  {
    id: "general", title: "Chung", description: "Áp dụng cho các cảnh báo bán chậm, doanh số giảm và tồn kho nhiều.",
    items: [{
      path: "minHistoryDays", label: "Số ngày bán tối thiểu để đánh giá", unit: "ngày",
      hint: "Sản phẩm mới có ít ngày bán hơn mức này chưa được đánh giá, để tránh báo nhầm hàng mới về.",
    }],
  },
  {
    id: "slow", title: "Hàng bán chậm", description: "Báo khi còn hàng trong kho nhưng gần như không bán được.",
    items: [
      {
        path: "slowMoving.noSaleDays", label: "Báo khi không bán được trong", unit: "ngày",
        hint: "Còn tồn nhưng không có lần bán nào trong khoảng này. Không được ít hơn số ngày bán tối thiểu ở trên.",
        example: (value) => `Ví dụ: sản phẩm còn hàng mà ${value} ngày không bán được lần nào sẽ bị báo.`,
      },
      {
        path: "slowMoving.maxUnitsInWindow", label: "Hoặc 30 ngày qua chỉ bán tối đa", unit: "sản phẩm",
        hint: "Bán ít hơn hoặc bằng số này vẫn bị coi là bán chậm. Nhập 0 nếu chỉ muốn báo hàng hoàn toàn không bán được.",
      },
    ],
  },
  {
    id: "declining", title: "Số lượng bán giảm", description: "So sánh số lượng bán của kỳ gần nhất với kỳ liền trước.",
    items: [
      { path: "declining.periodDays", label: "Độ dài mỗi kỳ so sánh", unit: "ngày", hint: "Ví dụ 14 ngày: so 14 ngày gần nhất với 14 ngày trước đó." },
      { path: "declining.minBaseUnits", label: "Kỳ trước phải bán ít nhất", unit: "sản phẩm", hint: "Bỏ qua hàng vốn bán rất ít để tránh báo nhầm." },
      {
        path: "declining.mediumPct", label: "Báo mức “Trung bình” khi giảm từ", unit: "%", hint: "Mức giảm thấp nhất bị cảnh báo.",
        example: (value) => `Ví dụ: kỳ trước bán 100, kỳ này còn ${100 - value} trở xuống thì bị báo.`,
      },
      { path: "declining.highPct", label: "Báo mức “Cao” khi giảm từ", unit: "%", hint: "Phải lớn hơn mức Trung bình." },
    ],
  },
  {
    id: "forecast", title: "Dự báo hết hàng", description: "Cách hệ thống dự báo nhu cầu, tính tồn dự phòng và đánh giá nguy cơ hết hàng.",
    items: [
      { path: "forecast.minSeriesDays", label: "Cần ít nhất bao nhiêu ngày dữ liệu để dự báo", unit: "ngày", hint: "Sản phẩm có ít dữ liệu hơn sẽ chưa được dự báo." },
      { service: true },
      {
        path: "stockout.highSlackDays", label: "Báo “Cao” khi hết hàng chỉ sau ngày hàng về dưới", unit: "ngày",
        hint: "Hết hàng trước khi hàng kịp về luôn là mức Khẩn cấp (không chỉnh được). Nếu hết hàng chỉ sau ngày hàng về dưới số ngày này thì báo mức Cao.",
      },
      { path: "stockout.mediumSlackDays", label: "Báo “Trung bình” khi hết hàng chỉ sau ngày hàng về dưới", unit: "ngày", hint: "Phải lớn hơn số ngày của mức Cao." },
    ],
  },
  {
    id: "overstock", title: "Tồn kho quá nhiều", description: "Báo khi hàng trong kho đủ bán quá lâu, làm đọng vốn.",
    items: [
      {
        path: "overstock.thresholdDays", label: "Báo khi tồn đủ bán hơn", unit: "ngày", hint: "Hàng còn đủ bán lâu hơn số ngày này thì bị cảnh báo.",
        example: (value) => `Ví dụ: hàng còn đủ bán trên ${value} ngày sẽ bị báo tồn nhiều.`,
      },
      { path: "overstock.targetDays", label: "Mức tồn hợp lý nên giữ", unit: "ngày bán", hint: "Dùng để tính số lượng dư; phải nhỏ hơn ngưỡng báo ở trên." },
    ],
  },
  {
    id: "expiry", title: "Lô sắp hết hạn", description: "Ba mốc theo số ngày còn lại đến hạn dùng. Mỗi mốc có gợi ý xử lý và mức cảnh báo riêng. Mặc định hợp với hàng hạn dùng dài như mỹ phẩm; hàng tươi nên chọn mốc ngắn hơn.",
    items: [
      {
        path: "expiry.planDays", label: "Bắt đầu lên kế hoạch khi còn", unit: "ngày",
        hint: "Chỉ báo nếu ít nhất một phần tư lô có nguy cơ không bán kịp. Mức cảnh báo Thấp.",
        example: (value) => `Ví dụ: lô còn ${value} ngày đến hạn mà bán chậm sẽ được báo sớm để chuẩn bị khuyến mãi.`,
      },
      { path: "expiry.discountDays", label: "Nên giảm giá khi còn", unit: "ngày", hint: "Phải ít hơn mốc lên kế hoạch. Mức cảnh báo Trung bình." },
      { path: "expiry.clearanceDays", label: "Mốc xử lý khi còn", unit: "ngày", hint: "Phải ít hơn mốc giảm giá. Từ mốc này ngừng bán lô: trả nhà cung cấp nếu được nhận trả, không thì cách ly và hủy khi hết hạn." },
    ],
  },
];

export const FIELDS: FieldDef[] = SETTING_GROUPS.flatMap((group) => group.items.filter((item): item is FieldDef => !isService(item)));
export const PATHS: NumberSettingPath[] = FIELDS.map((field) => field.path);

export const SERVICE_LEVEL_OPTIONS: Record<number, { title: string; note: string }> = {
  80: { title: "80% · Tiết kiệm vốn", note: "Giữ ít hàng dự phòng, dễ bị thiếu hàng hơn." },
  85: { title: "85% · Vừa phải", note: "Dự phòng thấp hơn mức cân bằng." },
  90: { title: "90% · Cân bằng (mặc định)", note: "Phù hợp với phần lớn cửa hàng." },
  95: { title: "95% · An toàn", note: "Giữ nhiều hàng dự phòng hơn, ít thiếu hàng hơn." },
  97: { title: "97% · Rất an toàn", note: "Dự phòng nhiều, tốn thêm vốn tồn kho." },
  99: { title: "99% · Tối đa", note: "Giữ nhiều hàng dự phòng nhất, dễ dư hàng và tốn vốn." },
};

export const segments = (path: NumberSettingPath) => path.split(".");

export function valueAt(settings: ThresholdSettings, path: NumberSettingPath): number {
  let value: unknown = settings;
  for (const key of segments(path)) value = (value as Record<string, unknown>)[key];
  return value as number;
}

export interface DraftRange { key: number; from: string; to: string; note: string }
export interface Draft {
  numbers: Record<NumberSettingPath, string>;
  serviceLevelPct: number;
  closedRanges: DraftRange[];
}

let rangeKey = 0;
export const newRange = (range: Partial<ClosedRange> = {}): DraftRange => ({ key: ++rangeKey, from: range.from ?? "", to: range.to ?? "", note: range.note ?? "" });

export function draftFromSettings(settings: InsightSettings, closedRanges: readonly ClosedRange[] = settings.forecast.closedRanges): Draft {
  return {
    numbers: Object.fromEntries(PATHS.map((path) => [path, String(valueAt(settings, path))])) as Draft["numbers"],
    serviceLevelPct: settings.forecast.serviceLevelPct,
    closedRanges: closedRanges.map((range) => newRange(range)),
  };
}

/** Puts a plan's thresholds into the draft, leaving the closed days as they are. */
export const applyThresholds = (draft: Draft, thresholds: ThresholdSettings): Draft => ({
  ...draft,
  ...draftFromSettings({ ...thresholds, forecast: { ...thresholds.forecast, closedRanges: [] } }, []),
  closedRanges: draft.closedRanges,
});

/** A whole number written with digits only; anything else (blank, sign, decimal point, text) is not a number. */
export function parseWhole(text: string): number | null {
  return /^\d{1,6}$/.test(text.trim()) ? Number(text.trim()) : null;
}

export type NumberErrors = { errors: Partial<Record<NumberSettingPath, string>>; related: Partial<Record<NumberSettingPath, true>> };

const unitOf = (path: NumberSettingPath) => FIELDS.find((field) => field.path === path)?.unit ?? "";

/** The same rules the server enforces, so mistakes show next to the box while typing. The server stays the final check. */
export function validateNumbers(numbers: Draft["numbers"], limits: Record<NumberSettingPath, SettingLimit>): NumberErrors {
  const errors: NumberErrors["errors"] = {};
  const related: NumberErrors["related"] = {};
  const parsed = new Map<NumberSettingPath, number>();
  for (const path of PATHS) {
    const text = numbers[path];
    const { min, max } = limits[path];
    const value = parseWhole(text);
    if (text.trim() === "") errors[path] = "Hãy nhập một số.";
    else if (value === null) errors[path] = "Chỉ nhập số nguyên, không dùng dấu âm, dấu chấm hay dấu phẩy.";
    else if (value < min || value > max) errors[path] = `Nhập từ ${min} đến ${max} ${unitOf(path)}.`;
    else parsed.set(path, value);
  }
  const both = (a: NumberSettingPath, b: NumberSettingPath) => parsed.has(a) && parsed.has(b);
  const n = (path: NumberSettingPath) => parsed.get(path)!;
  const conflict = (first: NumberSettingPath, second: NumberSettingPath, message: string) => { errors[second] = message; related[first] = true; };
  if (both("declining.mediumPct", "declining.highPct") && n("declining.highPct") <= n("declining.mediumPct")) {
    conflict("declining.mediumPct", "declining.highPct", `Mức “Cao” (${n("declining.highPct")}%) phải lớn hơn mức “Trung bình” (${n("declining.mediumPct")}%).`);
  }
  if (both("stockout.highSlackDays", "stockout.mediumSlackDays") && n("stockout.mediumSlackDays") <= n("stockout.highSlackDays")) {
    conflict("stockout.highSlackDays", "stockout.mediumSlackDays", `Số ngày mức “Trung bình” (${n("stockout.mediumSlackDays")}) phải lớn hơn số ngày mức “Cao” (${n("stockout.highSlackDays")}).`);
  }
  if (both("overstock.targetDays", "overstock.thresholdDays") && n("overstock.targetDays") >= n("overstock.thresholdDays")) {
    conflict("overstock.thresholdDays", "overstock.targetDays", `Mức tồn hợp lý (${n("overstock.targetDays")} ngày) phải nhỏ hơn ngưỡng báo tồn nhiều (${n("overstock.thresholdDays")} ngày).`);
  }
  if (both("minHistoryDays", "slowMoving.noSaleDays") && n("slowMoving.noSaleDays") < n("minHistoryDays")) {
    conflict("minHistoryDays", "slowMoving.noSaleDays", `Không được ít hơn số ngày bán tối thiểu để đánh giá (${n("minHistoryDays")} ngày).`);
  }
  if (both("expiry.planDays", "expiry.discountDays") && n("expiry.discountDays") >= n("expiry.planDays")) {
    conflict("expiry.planDays", "expiry.discountDays", `Mốc giảm giá (${n("expiry.discountDays")} ngày) phải ít hơn mốc lên kế hoạch (${n("expiry.planDays")} ngày).`);
  }
  if (both("expiry.discountDays", "expiry.clearanceDays") && n("expiry.clearanceDays") >= n("expiry.discountDays")) {
    conflict("expiry.discountDays", "expiry.clearanceDays", `Mốc xử lý (${n("expiry.clearanceDays")} ngày) phải ít hơn mốc giảm giá (${n("expiry.discountDays")} ngày).`);
  }
  return { errors, related };
}

const DAY_MS = 86_400_000;
const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
export const displayDate = (date: string) => date.split("-").reverse().join("/");
export const MAX_RANGE_DAYS = 45;
export const MAX_RANGES = 40;

/** Closed days: ongoing or coming up, and recent ones that still shape the forecast. */
export function splitRanges(ranges: readonly DraftRange[], today: string) {
  const sorted = [...ranges].sort((a, b) => (a.from || "9999").localeCompare(b.from || "9999") || a.key - b.key);
  const finished = (range: DraftRange) => range.to !== "" && range.to < today;
  return { upcoming: sorted.filter((range) => !finished(range)), recent: sorted.filter(finished) };
}

export function validateRanges(ranges: readonly DraftRange[], today: string, keepDays: number): Record<number, string> {
  const errors: Record<number, string> = {};
  const oldest = addDays(today, -keepDays);
  const latest = addDays(today, 365);
  for (const range of ranges) {
    if (!range.from || !range.to) errors[range.key] = "Hãy chọn cả ngày bắt đầu và ngày kết thúc.";
    else if (range.to < range.from) errors[range.key] = "Ngày kết thúc phải từ ngày bắt đầu trở đi.";
    else if (dayNumber(range.to) - dayNumber(range.from) + 1 > MAX_RANGE_DAYS) errors[range.key] = `Mỗi đợt nghỉ tối đa ${MAX_RANGE_DAYS} ngày. Hãy tách thành nhiều đợt.`;
    else if (range.to < oldest) errors[range.key] = `Đợt nghỉ đã kết thúc quá ${keepDays} ngày trước nên không còn ảnh hưởng đến dự báo.`;
    else if (range.to > latest) errors[range.key] = "Chỉ khai báo các đợt nghỉ trong vòng 1 năm tới.";
  }
  const complete = ranges.filter((range) => range.from && range.to && !errors[range.key]).sort((a, b) => a.from.localeCompare(b.from));
  for (let index = 1; index < complete.length; index++) {
    const previous = complete[index - 1];
    if (complete[index].from <= previous.to) {
      errors[complete[index].key] = `Chồng lên đợt nghỉ ${displayDate(previous.from)} – ${displayDate(previous.to)}. Hãy gộp hoặc sửa lại ngày.`;
    }
  }
  return errors;
}

export function thresholdsFromDraft(draft: Draft): ThresholdSettings | null {
  const n = (path: NumberSettingPath) => parseWhole(draft.numbers[path]);
  const values = Object.fromEntries(PATHS.map((path) => [path, n(path)])) as Record<NumberSettingPath, number | null>;
  if (Object.values(values).some((value) => value === null)) return null;
  const v = values as Record<NumberSettingPath, number>;
  return {
    minHistoryDays: v.minHistoryDays,
    slowMoving: { noSaleDays: v["slowMoving.noSaleDays"], maxUnitsInWindow: v["slowMoving.maxUnitsInWindow"] },
    declining: { periodDays: v["declining.periodDays"], minBaseUnits: v["declining.minBaseUnits"], mediumPct: v["declining.mediumPct"], highPct: v["declining.highPct"] },
    overstock: { thresholdDays: v["overstock.thresholdDays"], targetDays: v["overstock.targetDays"] },
    forecast: { minSeriesDays: v["forecast.minSeriesDays"], serviceLevelPct: draft.serviceLevelPct },
    stockout: { highSlackDays: v["stockout.highSlackDays"], mediumSlackDays: v["stockout.mediumSlackDays"] },
    expiry: { planDays: v["expiry.planDays"], discountDays: v["expiry.discountDays"], clearanceDays: v["expiry.clearanceDays"] },
  };
}

export function settingsFromDraft(draft: Draft): InsightSettings | null {
  const thresholds = thresholdsFromDraft(draft);
  if (!thresholds) return null;
  const closedRanges = draft.closedRanges
    .filter((range) => range.from && range.to)
    .map((range): ClosedRange => (range.note.trim() ? { from: range.from, to: range.to, note: range.note.trim() } : { from: range.from, to: range.to }))
    .sort((a, b) => a.from.localeCompare(b.from));
  return { ...thresholds, forecast: { ...thresholds.forecast, closedRanges } };
}

export const sameThresholds = (a: ThresholdSettings, b: ThresholdSettings) =>
  PATHS.every((path) => valueAt(a, path) === valueAt(b, path)) && a.forecast.serviceLevelPct === b.forecast.serviceLevelPct;

/** The plan whose thresholds equal the draft, if any; the first one wins when two plans are identical. */
export function matchingPlan(plans: readonly SettingsPlan[], thresholds: ThresholdSettings | null): SettingsPlan | null {
  return thresholds ? plans.find((plan) => sameThresholds(plan.settings, thresholds)) ?? null : null;
}

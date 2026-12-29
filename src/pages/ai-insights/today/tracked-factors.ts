import type { BehaviourDimension, EventGroup, ForecastDetail, ForecastFactorEstimate, ForecastFactors, IntervalStratum, Reaction, StratumCalibration } from "@/api/ai-insights";
import { rowGuide, rowGuideLabel, type FactorRow } from "../replenishment/forecast-factors";
import type { GuideSection } from "./guide-link";
import { appliedText, isRangeRow, levelReason, movedWindows, NO_FORECAST_TEXT, OTHER_METHOD_TEXT, PARTIAL_DAYS, sentValue } from "./adjust-summary";
import { appliedFactors, appliedScale, shareText } from "./applied-factors";
import { FILTER_LABELS, TRACKED_ORDER, trackedStatus, trackedStatusLabel, type TrackedStatus } from "./tracked-status";

/**
 * Block C of Tab 3, "Các điều chỉnh hệ thống theo dõi": which adjustments the system keeps track of, where each stands in its
 * learning and check (or for the level, the decision kept with the forecast), and whether this forecast applies it. Layer 1
 * counts the two purposes; layer 2 lists one purpose's rows; layer 3 opens a row to its reason; layer 4 holds the check and the
 * data. The rows are `factorRows`' own (its choice of segment or shop kept); nothing missing is filled in.
 */

/* ------------------------------------------------------------------ rules of abc-backend, as the words below state them */

/** FACTOR_RULES: a factor is used when its check's error falls by more than this (`after < before × (1 − 5%)`, strict). */
const FACTOR_IMPROVEMENT = 0.05;
/** FACTOR_RULES.minDeviation: a factor closer to 1 than this on every value is not worth a correction. */
const FACTOR_DEVIATION = 0.05;
/** INTERVAL_RULES: the range's loss must fall by more than 1% (strict); every side closer to 1 than 5% is no change. */
const INTERVAL_IMPROVEMENT = 0.01;
const INTERVAL_DEVIATION = 0.05;
const INTERVAL_CHECK = { share: 0.25, minWeeks: 30 } as const;

/* ------------------------------------------------------------------ numbers */

const num = (value: number, digits: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: digits });
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const percentOf = (value: number, digits = 1) => `${num(value * 100, digits)}%`;

/** A pair of errors before and after: one decimal, two when one would show different errors as the same; a note if still. */
export function errorPair(before: number, after: number): { before: string; after: string; note: string | null } {
  const digits = before !== after && percentOf(before) === percentOf(after) ? 2 : 1;
  const pair = { before: percentOf(before, digits), after: percentOf(after, digits) };
  return { ...pair, note: before !== after && pair.before === pair.after ? "Hai mức sai số hiển thị bằng nhau sau khi làm tròn." : null };
}

/** The range's loss, a plain number (no %): three decimals, four when three would show different losses as the same. */
export function lossPair(before: number, after: number): { before: string; after: string; note: string | null } {
  const digits = before !== after && num(before, 3) === num(after, 3) ? 4 : 3;
  const pair = { before: num(before, digits), after: num(after, digits) };
  return { ...pair, note: before !== after && pair.before === pair.after ? "Hai mức sai số hiển thị bằng nhau sau khi làm tròn." : null };
}

/**
 * How far an error moved, relative to where it was, for "Sai số giảm tương đối …": "khoảng 12,6%", "dưới 0,1%", and against the
 * threshold a fall is read by, never a figure that contradicts the verdict: "dưới 5%" for a fall under it that would round onto
 * it, "hơn 5%" for one over it that would, "5%" for exactly it.
 */
export function relativeWord(change: number, threshold: number): string {
  const size = Math.abs(change);
  if (Math.round(size * 1000) === 0) return "dưới 0,1%";
  if (change < 0) {
    const shown = Math.round(size * 1000);
    const line = Math.round(threshold * 1000);
    if (Math.abs(size - threshold) < 1e-9) return percentOf(threshold);
    if (size < threshold && shown >= line) return `dưới ${percentOf(threshold)}`;
    if (size > threshold && shown <= line) return `hơn ${percentOf(threshold)}`;
  }
  return `khoảng ${percentOf(size)}`;
}

/** A check's relative change; null when the error before is 0 (or not a number), so there is no share to give. */
const changeOf = (check: { before: number; after: number }) => (finite(check.before) && finite(check.after) && check.before > 0 ? (check.after - check.before) / check.before : null);

/** "Tăng 51,7%" / "Giảm 2,6%" / "Giảm dưới 5%" from the raw multiplier; a change under the 5% worth adjusting never reads 5%. */
export function changeWord(value: number): string {
  const change = Math.abs(value - 1);
  if (Math.round(change * 1000) === 0) return "Không đổi";
  const under = change < FACTOR_DEVIATION && Math.round(change * 1000) >= Math.round(FACTOR_DEVIATION * 1000);
  return `${value > 1 ? "Tăng" : "Giảm"} ${under ? `dưới ${percentOf(FACTOR_DEVIATION)}` : percentOf(change)}`;
}

const times = (value: number) => `×${num(value, 3)}`;

/* ------------------------------------------------------------------ names */

const GROUP_TITLES: Record<EventGroup, string> = { tet: "Tết", gift: "Dịp tặng quà", shopping_day: "Ngày hội mua sắm", school: "Mùa tựu trường" };
const GROUP_WORDS: Record<EventGroup, string> = { tet: "Tết", gift: "dịp tặng quà", shopping_day: "ngày hội mua sắm", school: "mùa tựu trường" };
/** The days a group stands for, kept to the detail. */
const GROUP_DAYS: Partial<Record<EventGroup, string>> = { gift: "8/3, 20/10, 20/11…", shopping_day: "11/11, 12/12, Black Friday…" };
const PHASES = { BUILDUP: "Trước và trong dịp", AFTER: "Sau dịp" } as const;

const SCOPE_PHRASES: Record<BehaviourDimension, string> = {
  PROMOTION: "khi khuyến mãi", tet: "vào dịp Tết", gift: "vào dịp tặng quà", shopping_day: "vào ngày hội mua sắm", school: "vào mùa tựu trường",
};
const REACTIONS: Record<Reaction, string> = { STRONG_UP: "bán tăng mạnh", UP: "bán tăng nhẹ", FLAT: "bán gần như không đổi", DOWN: "bán giảm" };

/** Who a row was learned from: the product alone, the whole shop, or the products whose sales reacted alike (not a category). */
export function scopeText(row: FactorRow): string {
  if (row.key === "LEVEL") return "Riêng mặt hàng này";
  const factor = row.factor;
  if (!factor || factor.scope !== "SEGMENT" || !factor.segment) return "Cả cửa hàng";
  const [dimension, reaction] = factor.segment.split(":") as [BehaviourDimension, Reaction];
  return SCOPE_PHRASES[dimension] && REACTIONS[reaction] ? `Các mặt hàng ${REACTIONS[reaction]} ${SCOPE_PHRASES[dimension]}` : "Các mặt hàng có phản ứng tương đồng";
}

/** A row's name in the table and, for an occasion, its phase on a line of its own. */
export function rowName(key: string, label: string): { name: string; phase: string | null } {
  if (key === "INTERVAL-ORDINARY") return { name: "Tuần thường", phase: null };
  if (key === "INTERVAL-SPECIAL") return { name: "Tuần có khuyến mãi hoặc dịp lễ", phase: null };
  const match = /^(EVENT|PROMO_EVENT)-(\w+)-(BUILDUP|AFTER)$/.exec(key);
  if (!match) return { name: label, phase: null };
  const group = match[2] as EventGroup;
  const phase = PHASES[match[3] as keyof typeof PHASES];
  if (match[1] === "EVENT") return { name: GROUP_TITLES[group] ?? label, phase };
  return { name: `Khuyến mãi trùng ${GROUP_WORDS[group] ?? group}`, phase };
}

/* ------------------------------------------------------------------ layers 1 and 2 */

export interface TrackedItem {
  key: string;
  name: string;
  phase: string | null;
  /** The whole name, its phase in, for the button that opens the row. */
  fullName: string;
  status: TrackedStatus;
  statusLabel: string;
  /** "Áp dụng trong kỳ" as the table shows it (days counted, not listed); `appliedFull` keeps them for the detail. */
  applied: string;
  appliedFull: string;
  /** The table's applied text says nothing is known. */
  appliedMuted: boolean;
  group: string;
  row: FactorRow;
  /** The shop's estimate stands in for the product's segment, whose own estimate is still waiting. */
  fallback: boolean;
}

export interface TrackedGroup { key: string; title: string | null; items: TrackedItem[] }

export interface TrackedPurpose {
  key: "quantity" | "range";
  title: string;
  /** "12 mục · 1 đã đủ điều kiện sử dụng". */
  summary: string;
  items: TrackedItem[];
}

const GROUPS: Array<{ key: string; title: string; has: (key: string) => boolean }> = [
  { key: "level", title: "Tự điều chỉnh mức bán", has: (key) => key === "LEVEL" },
  { key: "cycle", title: "Đặc điểm theo chu kỳ", has: (key) => key === "WEEKDAY" || key === "MONTH_CYCLE" },
  { key: "promotion", title: "Khuyến mãi", has: (key) => key === "PROMOTION" },
  { key: "event", title: "Dịp lễ", has: (key) => key.startsWith("EVENT-") },
  { key: "promo-event", title: "Khuyến mãi trong dịp lễ", has: (key) => key.startsWith("PROMO_EVENT-") },
  { key: "interval", title: "Khoảng dự báo", has: (key) => key.startsWith("INTERVAL-") },
];

const UNKNOWN_TEXTS = new Set(["Chưa xác định", "Chưa xác định ngày áp dụng", PARTIAL_DAYS, NO_FORECAST_TEXT]);

/** "2 ngày (03–04/12)" → "2 ngày": the table counts the days, the detail lists them. */
const shortDays = (text: string) => /^(\d+ ngày) \(/.exec(text)?.[1] ?? text;

/**
 * Another method than the model: the table says "Không áp dụng" on each such row and the reason once above the lists; the
 * row's detail still says why. Only how it is shown: `appliedText` is unchanged.
 */
export const OTHER_METHOD_NOTE = "Phương pháp dự báo đang dùng không áp dụng các yếu tố của cửa hàng và điều chỉnh khoảng có thể bán.";
const OTHER_METHOD_ROW = "Không áp dụng trong kỳ này vì phương pháp dự báo đang dùng không sử dụng điều chỉnh này.";
export const byOtherMethod = (item: TrackedItem) => item.appliedFull === OTHER_METHOD_TEXT;

/**
 * Whether the shop's estimate was taken because the product's segment has one still waiting (`pick`'s one fallback): only then
 * is it said so; a shop row with no segment estimate at all is just the shop's.
 */
function fellBack(row: FactorRow, factors: ForecastFactors | null | undefined, variantId: string | undefined): boolean {
  const factor = row.factor;
  if (!factor || factor.scope !== "SHOP" || (factor.key !== "PROMOTION" && factor.key !== "EVENT") || !variantId) return false;
  const dimension: BehaviourDimension | undefined = factor.key === "PROMOTION" ? "PROMOTION" : factor.group;
  const segment = dimension ? factors?.behaviour?.[variantId]?.[dimension]?.segment : null;
  if (!segment) return false;
  return (factors?.factors ?? []).some((item) => item.key === factor.key && item.scope === "SEGMENT" && item.segment === segment
    && item.group === factor.group && item.phase === factor.phase && item.status === "WAITING");
}

export function trackedItem(row: FactorRow, detail: ForecastDetail | null, factors?: ForecastFactors | null, variantId?: string): TrackedItem {
  const { name, phase } = rowName(row.key, row.label);
  const appliedFull = appliedText(row, detail);
  const prefix = isRangeRow(row) ? "Khoảng có thể bán — " : "";
  return {
    key: row.key, name, phase, fullName: `${prefix}${phase ? `${name}, ${phase.toLowerCase()}` : name}`,
    status: trackedStatus(row), statusLabel: trackedStatusLabel(row),
    applied: appliedFull === OTHER_METHOD_TEXT ? "Không áp dụng" : shortDays(appliedFull), appliedFull, appliedMuted: UNKNOWN_TEXTS.has(appliedFull),
    group: GROUPS.find((group) => group.has(row.key))?.key ?? "other", row, fallback: fellBack(row, factors, variantId),
  };
}

/** Layer 1's line for a purpose: how many rows, and how many are eligible for use (not the same as applied in this period). */
export function purposeSummary(items: readonly TrackedItem[]): string {
  const ready = items.filter((item) => item.status === "READY").length;
  if (ready > 0) return `${items.length} mục · ${ready} đã đủ điều kiện sử dụng`;
  // A row without a decision may be eligible: none is claimed, only none recorded.
  if (items.some((item) => item.status === "UNKNOWN")) return `${items.length} mục · Chưa ghi nhận mục đủ điều kiện sử dụng`;
  return `${items.length} mục · Chưa có mục đủ điều kiện sử dụng`;
}

/** The two purposes with their rows, a purpose without rows left out (no empty list to open). */
export function trackedPurposes(rows: readonly FactorRow[], detail: ForecastDetail | null, factors?: ForecastFactors | null, variantId?: string): TrackedPurpose[] {
  const items = rows.map((row) => trackedItem(row, detail, factors, variantId));
  const quantity = items.filter((item) => !isRangeRow(item));
  const range = items.filter((item) => isRangeRow(item));
  const out: TrackedPurpose[] = [];
  if (quantity.length) out.push({ key: "quantity", title: "Điều chỉnh số lượng dự báo", summary: purposeSummary(quantity), items: quantity });
  if (range.length) out.push({ key: "range", title: "Điều chỉnh khoảng có thể bán", summary: purposeSummary(range), items: range });
  return out;
}

/** The purpose a row belongs to. */
export const purposeOf = (key: string): TrackedPurpose["key"] => (key.startsWith("INTERVAL-") ? "range" : "quantity");

/** The rows by kind, in the order kept since the list began; a kind of one row named as its row carries no heading. */
export function trackedGroups(items: readonly TrackedItem[]): TrackedGroup[] {
  return GROUPS.flatMap((group) => {
    const own = items.filter((item) => item.group === group.key);
    if (!own.length || group.key === "interval") return own.length ? [{ key: group.key, title: null, items: own }] : [];
    const alone = own.length === 1 && own[0].name === group.title && !own[0].phase;
    return [{ key: group.key, title: alone ? null : group.title, items: own }];
  });
}

export interface StatusFilter { status: TrackedStatus | null; label: string; count: number }

/** The chips of a list: "Tất cả" and each state that has a row; none for fewer than 3 rows or a single state. */
export function statusFilters(items: readonly TrackedItem[]): StatusFilter[] {
  const counts = TRACKED_ORDER.map((status) => ({ status, label: FILTER_LABELS[status], count: items.filter((item) => item.status === status).length })).filter((entry) => entry.count > 0);
  if (items.length < 3 || counts.length < 2) return [];
  return [{ status: null, label: "Tất cả", count: items.length }, ...counts];
}

/**
 * A sentence when the forecast is known to come from before the measurement the states were read from: the forecast was last
 * written before that analysis began. A later forecast is not taken as the same analysis either; nothing is said then.
 */
export function snapshotNote(measuredBy: string | null | undefined, detail: ForecastDetail | null): string | null {
  const made = detail?.run?.madeAt;
  if (!measuredBy || !made) return null;
  const measured = Date.parse(measuredBy);
  if (!Number.isFinite(measured) || !(Date.parse(made) < measured)) return null;
  // The shop's day, dd/mm, whatever the browser's locale writes between them.
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit" }).formatToParts(new Date(measured));
  const day = `${parts.find((part) => part.type === "day")?.value}/${parts.find((part) => part.type === "month")?.value}`;
  return `Trạng thái các yếu tố của cửa hàng dựa trên bản đo ngày ${day}. Dự báo đang xem không phải kết quả của cùng lần đo.`;
}

export const RANGE_LEAD = "Các điều chỉnh này chỉ thay đổi khoảng có thể bán, không làm thay đổi số lượng dự báo chính.";
export const VERSUS_B_NOTE = "Kết quả kiểm chứng ở đây dùng để quyết định sử dụng từng yếu tố trên phạm vi học của nó. Kết quả kiểm tra từng tuần ở trên phản ánh tác động chung trên mặt hàng đang xem.";

/* ------------------------------------------------------------------ layers 3 and 4: one row */

export interface Figure { label: string; value: string }
export interface CheckPart {
  title: string | null;
  scope: string | null;
  columns: [string, string];
  rows: Array<{ label: string; before: string; after: string }>;
  lines: string[];
  verdict: string | null;
  notes: string[];
}
export interface CheckPanel { parts: CheckPart[]; figures: Figure[]; notes: string[] }
export interface Condition { label: string; progress: string; result: "Đã đủ" | "Chưa đủ" | "Chưa xác định" }
export interface DataPanel {
  title: string;
  conditions: { title: string; rows: Condition[]; notes: string[] } | null;
  checkData: { title: string; rows: Condition[]; notes: string[] } | null;
  values: { title: string; columns: [string, string]; rows: Array<[string, string]>; note: string | null } | null;
  figures: Figure[];
  notes: string[];
}
export interface TrackedDetail {
  /** The reason, first and in bold, then at most a line more. */
  lines: string[];
  scope: string;
  value: Figure | null;
  notes: string[];
  checks: CheckPanel | null;
  data: DataPanel | null;
  /** The level's basis is in block A, one link away. */
  levelBasis: boolean;
  guide: { section: GuideSection; label: string };
}

const occasionWord = (factor: ForecastFactorEstimate) => (factor.key === "PROMOTION" ? "đợt khuyến mãi" : factor.key === "PROMO_EVENT" ? "dịp có khuyến mãi" : "dịp");
const occasionUnit = (factor: ForecastFactorEstimate) => (factor.key === "PROMOTION" ? "đợt" : "dịp");

/** What a factor's check was made on. */
function checkScope(factor: ForecastFactorEstimate): string {
  if (factor.key === "WEEKDAY") return "Kiểm chứng trên 2 tuần gần nhất";
  if (factor.key === "MONTH_CYCLE") return "Kiểm chứng trên 2 tháng gần nhất";
  return `Kiểm chứng trên các ${occasionWord(factor)} gần nhất`;
}

/** How the errors of a check are summed, in the unit abc-backend sums them. */
const sumNote = (factor: ForecastFactorEstimate) => (factor.key === "WEEKDAY" || factor.key === "MONTH_CYCLE"
  ? "Sai số được tính trên tổng số bán từng ngày của các mặt hàng thuộc phạm vi học."
  : "Sai số được tính trên tổng số bán từng tuần của mỗi mặt hàng thuộc phạm vi học.");

const ZERO_BEFORE = "Sai số trước điều chỉnh bằng 0 nên không tính được mức thay đổi tương đối.";

/** "Sai số giảm tương đối khoảng 12,6%." — or that it held, or that no share can be given. */
function moveLine(check: { before: number; after: number }, threshold: number, subject = "Sai số"): string {
  const change = changeOf(check);
  if (change === null) return ZERO_BEFORE;
  if (check.after === check.before) return `${subject} không đổi khi kiểm chứng.`;
  return `${subject} ${change < 0 ? "giảm" : "tăng"} tương đối ${relativeWord(change, threshold)}.`;
}

const verdictLine = (passed: boolean, threshold: number) => `${passed ? "Đạt" : "Chưa đạt"} yêu cầu giảm hơn ${percentOf(threshold)}.`;

function errorRows(label: string, check: { before: number; after: number }) {
  const pair = errorPair(check.before, check.after);
  return { row: { label, before: pair.before, after: pair.after }, note: pair.note };
}

/** The check part of a factor's own check: as stored, its verdict from the decision kept (never worked out again from figures). */
function ownPart(factor: ForecastFactorEstimate, passed: boolean, titled: boolean): CheckPart | null {
  const check = factor.check;
  if (!check || !finite(check.before) || !finite(check.after)) return null;
  const { row, note } = errorRows("Tỷ lệ sai số", check);
  const days = factor.key !== "WEEKDAY" && factor.key !== "MONTH_CYCLE" && finite(check.days) ? [`Lượt mặt hàng-ngày dùng để kiểm chứng: ${num(check.days, 0)}.`] : [];
  return {
    title: titled ? "Kiểm chứng riêng" : null, scope: checkScope(factor), columns: ["Trước điều chỉnh", "Sau điều chỉnh"], rows: [row],
    lines: [moveLine(check, FACTOR_IMPROVEMENT), ...(note ? [note] : [])], verdict: changeOf(check) === null ? null : verdictLine(passed, FACTOR_IMPROVEMENT),
    notes: [sumNote(factor), ...days],
  };
}

/** The check with the factors taken up before this one, as stored: without and with it, on the same kept-aside days. */
function systemPart(factor: ForecastFactorEstimate, passed: boolean): CheckPart | null {
  const check = factor.systemCheck;
  if (!check || !finite(check.before) || !finite(check.after)) return null;
  const { row, note } = errorRows("Tỷ lệ sai số", check);
  return {
    title: "Kiểm chứng kết hợp", scope: "So dự báo đã có các điều chỉnh được chọn trước với dự báo có thêm yếu tố này, trên cùng dữ liệu kiểm chứng",
    columns: ["Chưa thêm yếu tố này", "Thêm yếu tố này"], rows: [row],
    lines: [moveLine(check, FACTOR_IMPROVEMENT), ...(note ? [note] : [])], verdict: changeOf(check) === null ? null : verdictLine(passed, FACTOR_IMPROVEMENT), notes: [],
  };
}

/** A condition the data must meet: its count, met or not; a count that is not a number is not known, never 0. */
function condition(label: string, have: unknown, need: unknown, unit: string): Condition {
  if (!finite(have) || !finite(need)) return { label, progress: "Chưa xác định", result: "Chưa xác định" };
  return have >= need
    ? { label, progress: `${num(have, 0)} ${unit} · tối thiểu ${num(need, 0)}`, result: "Đã đủ" }
    : { label, progress: `${num(have, 0)}/${num(need, 0)} ${unit}`, result: "Chưa đủ" };
}

/** "Cần ghi nhận thêm ít nhất 1 dịp." for each condition short of its need, only when both counts are known. */
const shortfall = (have: unknown, need: unknown, unit: string) => (finite(have) && finite(need) && have < need ? [`Cần ghi nhận thêm ít nhất ${num(need - have, 0)} ${unit}.`] : []);

const DAY_NOTE = "Mỗi mặt hàng được ghi nhận trong một ngày đủ điều kiện được tính là một lượt mặt hàng-ngày; đây không phải số mặt hàng hay số ngày trên lịch.";
const WEEK_NOTE = "Mỗi mặt hàng được ghi nhận trong một tuần đủ điều kiện được tính là một lượt mặt hàng-tuần; đây không phải số mặt hàng hay số tuần trên lịch.";

/** The data a factor learns from: each condition with its count. */
function learnConditions(factor: ForecastFactorEstimate): { title: string; rows: Condition[]; notes: string[] } {
  const { evidence, required } = factor;
  if (factor.key === "WEEKDAY") {
    return {
      title: "Dữ liệu dùng để học điều chỉnh",
      rows: [condition("Số tuần", evidence?.weeks, required?.weeks, "tuần"), condition("Lượt mặt hàng-tuần", evidence?.occasions, required?.occasions, "lượt")],
      notes: [...shortfall(evidence?.weeks, required?.weeks, "tuần"), ...shortfall(evidence?.occasions, required?.occasions, "lượt mặt hàng-tuần"), WEEK_NOTE],
    };
  }
  if (factor.key === "MONTH_CYCLE") {
    return {
      title: "Dữ liệu dùng để học điều chỉnh",
      rows: [condition("Số tháng đủ ngày bán thường", evidence?.occasions, required?.occasions, "tháng")],
      notes: shortfall(evidence?.occasions, required?.occasions, "tháng"),
    };
  }
  const unit = occasionUnit(factor);
  return {
    title: "Dữ liệu dùng để học điều chỉnh",
    rows: [condition(`Số ${occasionWord(factor)}`, evidence?.occasions, required?.occasions, unit), condition("Lượt mặt hàng-ngày", evidence?.days, required?.days, "lượt")],
    notes: [...shortfall(evidence?.occasions, required?.occasions, unit), ...shortfall(evidence?.days, required?.days, "lượt mặt hàng-ngày"), DAY_NOTE],
  };
}

/** The conditions of a factor's learning as counts: what each counts, what it has, what it needs. */
function learnCounts(factor: ForecastFactorEstimate): Array<{ label: string; what: string; have: unknown; need: unknown }> {
  const { evidence, required } = factor;
  if (factor.key === "WEEKDAY") return [
    { label: "Số tuần", what: "tuần", have: evidence?.weeks, need: required?.weeks },
    { label: "Lượt mặt hàng-tuần", what: "lượt mặt hàng-tuần", have: evidence?.occasions, need: required?.occasions },
  ];
  if (factor.key === "MONTH_CYCLE") return [{ label: "Số tháng", what: "tháng đủ ngày bán thường", have: evidence?.occasions, need: required?.occasions }];
  return [
    { label: `Số ${occasionWord(factor)}`, what: occasionWord(factor), have: evidence?.occasions, need: required?.occasions },
    { label: "Lượt mặt hàng-ngày", what: "lượt mặt hàng-ngày", have: evidence?.days, need: required?.days },
  ];
}

/** The short line of layer 3 for a factor that waits for data: the counts still short, nothing else; none made up when unknown. */
function waitingLine(factor: ForecastFactorEstimate): string {
  const short = learnCounts(factor).filter((entry) => finite(entry.have) && finite(entry.need) && entry.have < entry.need);
  if (!short.length) return "Chưa đủ dữ liệu để học điều chỉnh.";
  const count = (entry: (typeof short)[number]) => `${num(entry.have as number, 0)}/${num(entry.need as number, 0)}`;
  if (short.length === 1) return `Mới ghi nhận ${count(short[0])} ${short[0].what} cần để học điều chỉnh.`;
  return `Chưa đủ dữ liệu để học điều chỉnh: ${short.map((entry) => `${entry.label} ${count(entry)}`).join(" · ")}.`;
}

const WEEKDAYS = ["Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy", "Chủ nhật"];
const MONTH_PHASES = ["Ngày 1–10", "Ngày 11–20", "Ngày 21–cuối tháng"];

/** The learned values of the weekday or month factor, one row each, as the shop learned them. */
function vectorValues(factor: ForecastFactorEstimate, label: string): DataPanel["values"] {
  const values = factor.values;
  if (factor.key === "WEEKDAY" && values?.length === 7 && values.every(finite)) {
    return {
      title: label, columns: ["Thứ", "Hệ số học"], rows: values.map((value, index) => [WEEKDAYS[index], `${times(value)} (${changeWord(value).toLowerCase()})`]),
      note: "Khi áp dụng cho từng mặt hàng, hệ số theo ngày có thể được chuẩn hóa để giữ tổng dự báo tuần; xem lịch ở khối Điều chỉnh đang áp dụng.",
    };
  }
  if (factor.key === "MONTH_CYCLE" && values?.length === 3 && values.every(finite)) {
    return { title: label, columns: ["Giai đoạn trong tháng", "Hệ số học"], rows: values.map((value, index) => [MONTH_PHASES[index], `${times(value)} (${changeWord(value).toLowerCase()})`]), note: null };
  }
  return null;
}

/** What a factor's value is called, by what was decided: accepted, worked out, or worked out and waiting for its check. */
function valueLabel(factor: ForecastFactorEstimate, status: TrackedStatus): string {
  const extra = factor.key === "PROMO_EVENT" ? " bổ sung" : "";
  if (status === "READY") return `Mức điều chỉnh${extra} đã được chấp nhận`;
  if (status === "CHECK") return `Mức điều chỉnh${extra} tính được, chưa sử dụng`;
  return `Mức điều chỉnh${extra} tính được`;
}

const isVector = (factor: ForecastFactorEstimate) => factor.key === "WEEKDAY" || factor.key === "MONTH_CYCLE";

/** Layer 3's reason for a factor, by its state and the check it rests on. */
function factorLines(factor: ForecastFactorEstimate, status: TrackedStatus): string[] {
  const check = factor.check && finite(factor.check.before) && finite(factor.check.after) ? factor.check : null;
  const change = check ? changeOf(check) : null;
  switch (status) {
    // What was accepted is the figure below; the line says only what it passed, once.
    case "READY": {
      if (!check || change === null) return [];
      const pass = factor.systemCheck ? "đạt yêu cầu khi kiểm chứng riêng và khi kết hợp với các điều chỉnh đã được chọn" : "đạt yêu cầu";
      return [`Sai số khi kiểm chứng giảm tương đối ${relativeWord(change, FACTOR_IMPROVEMENT)}, ${pass}.`];
    }
    case "NOT_USED": {
      if (factor.rejectedBy === "SYSTEM") return ["Đạt yêu cầu khi kiểm chứng riêng, nhưng chưa đạt khi kiểm chứng kết hợp với các điều chỉnh đã được chọn."];
      if (!check || change === null) return ["Điều chỉnh chưa đạt yêu cầu sử dụng."];
      if (check.after === check.before) return ["Sai số không đổi khi kiểm chứng, chưa đạt yêu cầu."];
      if (Math.round(Math.abs(change) * 1000) === 0) return [`Sai số ${change > 0 ? "tăng" : "giảm"} dưới 0,1% khi kiểm chứng, chưa đạt yêu cầu.`];
      if (change > 0) return ["Sai số tăng khi kiểm chứng, nên chưa sử dụng điều chỉnh này."];
      return [`Sai số giảm tương đối ${relativeWord(change, FACTOR_IMPROVEMENT)}, chưa đạt yêu cầu giảm hơn ${percentOf(FACTOR_IMPROVEMENT)}.`];
    }
    case "NO_CHANGE": return [factor.key === "PROMO_EVENT"
      ? "Sau khi đã xét các điều chỉnh riêng của khuyến mãi và dịp lễ, mức cần điều chỉnh thêm dưới 5% nên không điều chỉnh thêm."
      : isVector(factor) ? `Mức cần điều chỉnh ở mọi ${factor.key === "WEEKDAY" ? "thứ" : "giai đoạn"} đều dưới 5%, nên hệ thống giữ nguyên dự báo đối với yếu tố này.`
        : "Mức cần điều chỉnh dưới 5%, nên hệ thống giữ nguyên dự báo đối với yếu tố này."];
    case "DATA": return [waitingLine(factor)];
    case "CHECK": return ["Đã đủ dữ liệu để học nhưng chưa đủ dữ liệu dành riêng cho kiểm chứng, nên chưa thể sử dụng."];
    default: return ["Chưa xác định được trạng thái của điều chỉnh này."];
  }
}

/**
 * What this forecast itself was sent for a factor (its own record of the request), when it differs from what the current
 * measurement accepted or worked out: the two are said apart, the forecast's never under the measurement's label.
 */
function servedNote(key: string, factor: ForecastFactorEstimate, detail: ForecastDetail | null): string | null {
  const value = sentValue(key, detail);
  if (value === undefined) return null;
  if (Array.isArray(value)) {
    const same = factor.values?.length === value.length && value.every((entry, index) => Math.abs(entry - factor.values![index]) <= 1e-6);
    return same && factor.status === "READY" ? null : `Dự báo đang xem dùng hệ số theo ${key === "WEEKDAY" ? "thứ" : "giai đoạn trong tháng"} khác với kết quả của bản đo hiện tại.`;
  }
  if (!finite(value) || (factor.status === "READY" && finite(factor.value) && Math.abs(value - factor.value) <= 1e-6)) return null;
  return `Dự báo đang xem dùng mức ${changeWord(value).toLowerCase()} (${times(value)}), khác với kết quả của bản đo hiện tại.`;
}

/** One shop factor opened. */
function factorDetailOf(item: TrackedItem, factor: ForecastFactorEstimate, detail: ForecastDetail | null): Omit<TrackedDetail, "guide" | "levelBasis" | "scope"> {
  const status = item.status;
  const lines = factorLines(factor, status);
  const label = valueLabel(factor, status);
  const single = !isVector(factor) && finite(factor.value) ? factor.value : null;
  // Layer 3 names one figure, when it means something: the accepted or worked-out share, or what the weekday or month does.
  let value: Figure | null = null;
  if (status === "READY" || status === "NO_CHANGE" || status === "NOT_USED") {
    if (single !== null) value = { label, value: changeWord(single) };
    else if (status === "READY" && factor.key === "WEEKDAY") value = { label, value: "Phân bổ lượng dự báo giữa các thứ" };
    else if (status === "READY" && factor.key === "MONTH_CYCLE") value = { label, value: "Điều chỉnh theo từng giai đoạn trong tháng" };
  }
  const notes: string[] = [];
  if (factor.key === "PROMO_EVENT" && single !== null) notes.push("Đây là mức điều chỉnh thêm khi khuyến mãi trùng dịp lễ, sau khi đã xét các điều chỉnh liên quan.");
  if (item.fallback) notes.push("Nhóm mặt hàng này chưa có kết quả đủ để sử dụng, nên hệ thống lấy kết quả của cả cửa hàng.");
  if (/^\d+ ngày \(/.test(item.appliedFull)) notes.push(`Ngày áp dụng trong kỳ: ${item.appliedFull.slice(item.appliedFull.indexOf("(") + 1, -1)}.`);
  const partial = partialCount(item, detail);
  if (partial) notes.push(`Xác nhận được ${partial} ngày áp dụng, chưa xác định đầy đủ các ngày còn lại.`);
  if (status === "READY" && !(factor.check && changeOf(factor.check) !== null)) notes.push("Kết quả đang xem chưa lưu số liệu kiểm chứng.");
  const served = servedNote(item.key, factor, detail);
  if (served) notes.push(served);

  // The check, only where it decided: READY, or not used on it; a factor under 5% stops before its check, one waiting has none yet.
  let checks: CheckPanel | null = null;
  if (status === "READY" || status === "NOT_USED") {
    const system = factor.rejectedBy === "SYSTEM";
    const parts = [ownPart(factor, status === "READY" || system, !!factor.systemCheck || system), systemPart(factor, status === "READY")].filter((part): part is CheckPart => part !== null);
    if (system && !factor.systemCheck) parts.push({ title: "Kiểm chứng kết hợp", scope: null, columns: ["", ""], rows: [], lines: ["Kết quả đang xem chưa lưu số liệu của phép kiểm chứng kết hợp."], verdict: "Chưa đạt yêu cầu khi kết hợp với các điều chỉnh đã được chọn.", notes: [] });
    if (parts.length) checks = { parts, figures: [], notes: [VERSUS_B_NOTE] };
  }

  const conditions = learnConditions(factor);
  const values = vectorValues(factor, status === "DATA" ? "" : label);
  const figures: Figure[] = [];
  if (single !== null) figures.push(status === "CHECK" ? { label, value: `${changeWord(single)} (${times(single)})` } : { label: "Hệ số tương ứng", value: times(single) });
  if (factor.group && GROUP_DAYS[factor.group]) figures.push({ label: "Các dịp thuộc nhóm", value: GROUP_DAYS[factor.group]! });
  const keptAside = factor.key === "WEEKDAY" ? "Hệ thống giữ riêng 2 tuần gần nhất để kiểm chứng." : factor.key === "MONTH_CYCLE" ? "Hệ thống giữ riêng 2 tháng gần nhất để kiểm chứng."
    : `Hệ thống giữ riêng dữ liệu của các ${occasionWord(factor)} gần nhất để kiểm chứng.`;
  const keptRows = factor.check && !isVector(factor) ? [condition("Lượt mặt hàng-ngày dành riêng để kiểm chứng", factor.check.days, 40, "lượt")] : [];
  const kept = status === "CHECK"
    ? { title: "Dữ liệu dành riêng cho kiểm chứng", rows: keptRows, notes: [keptAside, ...(factor.check && !isVector(factor) ? shortfall(factor.check.days, 40, "lượt mặt hàng-ngày") : [])] }
    : null;
  const data: DataPanel = {
    title: status === "DATA" ? "Xem dữ liệu cần bổ sung" : "Xem dữ liệu và mức điều chỉnh",
    conditions, checkData: kept, values: status === "DATA" ? null : values, figures, notes: [],
  };
  return { lines, value, notes, checks, data };
}

const side = (scale: number) => (Math.round(Math.abs(scale - 1) * 1000) === 0 ? "giữ nguyên" : `${scale > 1 ? "nới rộng" : "thu hẹp"} ${percentOf(Math.abs(scale - 1))}`);
const SIDES = [["p05", "Cận dưới 5%"], ["p10", "Cận dưới 10%"], ["p25", "Cận dưới 25%"], ["p75", "Cận trên 75%"], ["p90", "Cận trên 90%"], ["p95", "Cận trên 95%"]] as const;
const TARGET_NOTE = "Hệ thống hướng tới việc khoảng 8 trên 10 kỳ dự báo có lượng bán thực tế nằm trong khoảng dự kiến. Đây là mức mục tiêu, không bảo đảm số bán của từng kỳ sẽ nằm trong khoảng.";
const LOSS_HINT = "Chỉ số này dùng để đánh giá mức độ phù hợp của giới hạn dưới và giới hạn trên của khoảng dự báo, không phải tỷ lệ số bán nằm trong khoảng.";
const share = (value: number) => `${Math.round(value * 100)}%`;

/** The range calibration of one kind of week opened. */
function rangeDetailOf(item: TrackedItem, calibration: StratumCalibration, detail: ForecastDetail | null): Omit<TrackedDetail, "guide" | "levelBasis" | "scope"> {
  const status = item.status;
  const check = calibration.check && finite(calibration.check.before) && finite(calibration.check.after) ? calibration.check : null;
  const change = check ? changeOf(check) : null;
  const subject = "Sai số của khoảng dự báo";
  let lines: string[];
  switch (status) {
    case "READY": lines = check && change !== null ? [`${subject} giảm tương đối ${relativeWord(change, INTERVAL_IMPROVEMENT)}, đạt yêu cầu.`] : ["Kết quả đang xem chưa lưu số liệu kiểm chứng."]; break;
    case "NOT_USED":
      lines = !check || change === null ? ["Điều chỉnh chưa đạt yêu cầu sử dụng."]
        : check.after === check.before ? [`${subject} không đổi khi kiểm chứng, chưa đạt yêu cầu.`]
          : change > 0 ? [`${subject} tăng khi kiểm chứng, nên chưa sử dụng điều chỉnh này.`]
            : [`${subject} giảm tương đối ${relativeWord(change, INTERVAL_IMPROVEMENT)}, chưa đạt yêu cầu giảm hơn ${percentOf(INTERVAL_IMPROVEMENT)}.`];
      break;
    case "NO_CHANGE": lines = [`Mức cần điều chỉnh ở mọi cận của khoảng đều dưới ${percentOf(INTERVAL_DEVIATION)}, nên giữ nguyên khoảng dự báo.`]; break;
    case "DATA": lines = finite(calibration.weeks) && finite(calibration.requiredWeeks)
      ? [`Mới có ${num(calibration.weeks, 0)}/${num(calibration.requiredWeeks, 0)} tuần trọn vẹn cần để học điều chỉnh khoảng.`] : ["Chưa đủ dữ liệu để học điều chỉnh khoảng."]; break;
    case "CHECK": lines = ["Đã đủ dữ liệu để học nhưng chưa đủ tuần dành riêng cho kiểm chứng."]; break;
    default: lines = ["Chưa xác định được trạng thái của điều chỉnh này."];
  }
  const scales = calibration.scales;
  const value = status === "READY" && scales && finite(scales.p90) && finite(scales.p10) ? { label: "Mức điều chỉnh đã được chấp nhận", value: `Cận trên ${side(scales.p90)}, cận dưới ${side(scales.p10)}` } : null;
  const notes: string[] = [];
  const windows = movedWindows(detail, item.key.slice("INTERVAL-".length) as IntervalStratum);
  if (item.appliedFull === "Đã điều chỉnh khoảng có thể bán" && windows?.length) notes.push(`Đã điều chỉnh khoảng của kỳ ${windows.join(", ")}.`);

  let checks: CheckPanel | null = null;
  if ((status === "READY" || status === "NOT_USED") && check) {
    const pair = lossPair(check.before, check.after);
    checks = {
      parts: [{
        title: null, scope: finite(check.weeks) ? `Kiểm chứng trên ${num(check.weeks, 0)} tuần` : null, columns: ["Trước điều chỉnh", "Sau điều chỉnh"],
        rows: [{ label: subject, before: pair.before, after: pair.after }],
        lines: [moveLine(check, INTERVAL_IMPROVEMENT), ...(pair.note ? [pair.note] : [])],
        verdict: change === null ? null : verdictLine(status === "READY", INTERVAL_IMPROVEMENT), notes: [LOSS_HINT],
      }],
      figures: finite(check.coverageBefore) && finite(check.coverageAfter) ? [{ label: "Tỷ lệ số bán nằm trong khoảng (tham khảo)", value: `${share(check.coverageBefore)} → ${share(check.coverageAfter)}` }] : [],
      notes: [TARGET_NOTE],
    };
  }
  const figures: Figure[] = [];
  if (!checks && finite(calibration.coverage80)) figures.push({ label: "Tỷ lệ số tuần có số bán nằm trong khoảng trước đây (tham khảo)", value: share(calibration.coverage80) });
  const valuesOk = scales && SIDES.every(([key]) => finite(scales[key]));
  const data: DataPanel = {
    title: status === "DATA" ? "Xem dữ liệu cần bổ sung" : "Xem dữ liệu và mức điều chỉnh khoảng",
    conditions: {
      title: "Dữ liệu dùng để học điều chỉnh",
      rows: [condition("Số tuần trọn vẹn của loại tuần này", calibration.weeks, calibration.requiredWeeks, "tuần")],
      notes: shortfall(calibration.weeks, calibration.requiredWeeks, "tuần"),
    },
    checkData: status === "CHECK" ? { title: "Dữ liệu dành riêng cho kiểm chứng", rows: [], notes: [`Hệ thống giữ riêng ${share(INTERVAL_CHECK.share)} số tuần mới nhất để kiểm chứng, tối thiểu ${INTERVAL_CHECK.minWeeks} tuần.`] } : null,
    values: valuesOk && status !== "DATA"
      ? { title: status === "READY" ? "Mức điều chỉnh đã được chấp nhận" : status === "CHECK" ? "Mức điều chỉnh tính được, chưa sử dụng" : "Mức điều chỉnh tính được", columns: ["Cận của khoảng", "Hệ số"], rows: SIDES.map(([key, name]) => [name, times(scales![key])]), note: "Hệ số nhân vào khoảng cách giữa từng cận và mức giữa của khoảng dự báo; không làm thay đổi số lượng dự báo chính." }
      : null,
    figures, notes: [],
  };
  if (!checks && status !== "DATA") data.notes.push(TARGET_NOTE);
  return { lines, value, notes, checks, data };
}

/** The level opened: why, from the decision kept with the forecast (block A's words); its figure when the forecast applies one. */
function levelDetailOf(item: TrackedItem, detail: ForecastDetail | null): Omit<TrackedDetail, "guide" | "levelBasis" | "scope"> {
  const correction = item.row.correction;
  if (!correction) return { lines: ["Chưa có kết quả đối chiếu cho mặt hàng này."], value: null, notes: [], checks: null, data: null };
  const scale = detail?.status === "OK" ? appliedScale(detail) : null;
  const notes: string[] = [];
  const value = scale !== null && Math.abs(scale - 1) > 1e-9 ? { label: "Mức đang áp dụng", value: shareText(scale, true) } : null;
  // What the forecast was multiplied by and what the kept decision says may differ: both said, no reason given to the figure.
  if (scale !== null && (correction.reason === "APPLIED" ? Math.abs(scale - correction.scale) > 1e-6 : Math.abs(scale - 1) > 1e-9)) {
    notes.push("Mức đang áp dụng trong dự báo khác với quyết định đã lưu.");
  }
  return { lines: [levelReason(correction)], value, notes, checks: null, data: null };
}

/** One row opened, layer 3 and what layer 4 holds. */
export function trackedDetail(item: TrackedItem, detail: ForecastDetail | null, levelBasis: boolean): TrackedDetail {
  const row = item.row;
  const guide = { section: rowGuide(row.key), label: row.key === "LEVEL" ? "Tìm hiểu cách tự điều chỉnh mức bán" : rowGuideLabel(row.key) };
  const scope = scopeText(row);
  if (row.key === "LEVEL") return { ...levelDetailOf(item, detail), scope, levelBasis: levelBasis && !!row.correction, guide };
  const method = (part: Omit<TrackedDetail, "guide" | "levelBasis" | "scope">) => (byOtherMethod(item) ? { ...part, notes: [OTHER_METHOD_ROW, ...part.notes] } : part);
  if (row.calibration) return { ...method(rangeDetailOf(item, row.calibration, detail)), scope, levelBasis: false, guide };
  if (row.factor) return { ...method(factorDetailOf(item, row.factor, detail)), scope, levelBasis: false, guide };
  // A placeholder of `factorRows`: nothing measured to say more about.
  return { lines: ["Chưa có kết quả đo yếu tố này cho cửa hàng."], scope, value: null, notes: [], checks: null, data: null, levelBasis: false, guide };
}

/** Partial days, as counted when the detail can say how many were confirmed. */
export function partialCount(item: TrackedItem, detail: ForecastDetail | null): number | null {
  if (item.appliedFull !== PARTIAL_DAYS) return null;
  const status = appliedFactors(detail).factors.find((entry) => entry.key === item.key)?.status;
  return status?.state === "partial" ? status.days.length : null;
}

import type { BehaviourDimension, EventGroup, ForecastDetail, ForecastFactorEstimate, ForecastFactors, IntervalStratum, Reaction, StratumCalibration } from "@/api/ai-insights";
import { rowGuide, rowGuideLabel, type FactorRow } from "../replenishment/forecast-factors";
import type { GuideSection } from "./guide-link";
import { appliedText, isRangeRow, movedWindows, OTHER_METHOD_TEXT, PARTIAL_DAYS, sentValue } from "./adjust-summary";
import { appliedFactors } from "./applied-factors";
import { trackedStatus, trackedStatusLabel, type TrackedStatus } from "./tracked-status";

/**
 * Block C of Tab 3, "Các điều chỉnh hệ thống theo dõi": what the system tried to learn from the shop's data, which adjustments
 * have enough behind them to be used, which do not and why. Two sources are kept apart: the states, figures and scopes come
 * from the measurement in view; whether an adjustment applies in the period comes from the forecast in view, never from a state.
 * Layer 1 says what this forecast applies; layer 2 lists the factors an owner knows by name (an occasion's phases and its
 * promotions inside it under the occasion); layer 3 opens one result to its conclusion; layer 4 holds the check and the data.
 * The level correction is block A's and is only linked to. The rows are `factorRows`' own; nothing missing is filled in.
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
  return SCOPE_PHRASES[dimension] && REACTIONS[reaction] ? `Nhóm mặt hàng ${REACTIONS[reaction]} ${SCOPE_PHRASES[dimension]}` : "Nhóm mặt hàng có phản ứng tương đồng";
}

/** A row's name and, for an occasion, its phase apart. */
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

/* ------------------------------------------------------------------ one result, as listed */

/** Whether the forecast in view applies a result in its period, as `appliedText` read it off that forecast. */
export interface TrackedUse {
  /** What the list and the detail say; the detail adds the days. */
  text: string;
  /** Applied in the period (all days, some days, or some confirmed). */
  on: boolean;
  /** "24–26/12", for the detail. */
  days: string | null;
}

export interface TrackedItem {
  key: string;
  name: string;
  phase: string | null;
  /** The whole name, phase in, for buttons and sentences. */
  fullName: string;
  status: TrackedStatus;
  statusLabel: string;
  /** What `appliedText` says of the forecast in view, whole. */
  appliedFull: string;
  /** Said beside the state only when it tells something: applied, or eligible and yet not applied, or sent with days unknown. */
  use: TrackedUse | null;
  row: FactorRow;
  /** The shop's estimate stands in for the product's segment, whose own estimate is still waiting. */
  fallback: boolean;
  /** The forecast in view applied it while the current measurement does not accept it: the two are named apart. */
  split: boolean;
}

export const SPLIT_STATUS = "Đánh giá hiện tại";
export const SPLIT_USE = "Bản dự báo đang xem";

/** The use said as the forecast's own, when it parts from the current measurement's state. */
function splitUse(use: TrackedUse): TrackedUse {
  const some = /^Đang áp dụng (\d+) ngày trong kỳ$/.exec(use.text);
  const text = use.text === "Đang áp dụng trong kỳ" ? "đã điều chỉnh trong kỳ"
    : some ? `đã điều chỉnh trong ${some[1]} ngày`
    : use.text === "Đã điều chỉnh khoảng trong kỳ" ? "đã điều chỉnh khoảng trong kỳ"
    : use.text.charAt(0).toLowerCase() + use.text.slice(1);
  return { ...use, text: `${SPLIT_USE}: ${text}` };
}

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

const WHOLE = /^Cả \d+ ngày$/;
const SOME = /^(\d+) ngày \((.+)\)$/;

/** Partial days, as counted when the detail can say how many were confirmed. */
export function partialCount(key: string, appliedFull: string, detail: ForecastDetail | null): number | null {
  if (appliedFull !== PARTIAL_DAYS) return null;
  const status = appliedFactors(detail).factors.find((entry) => entry.key === key)?.status;
  return status?.state === "partial" ? status.days.length : null;
}

/** The forecast's word on a result, when worth saying beside its state. A day-by-day factor; the range has its own. */
function factorUse(key: string, status: TrackedStatus, appliedFull: string, detail: ForecastDetail | null): TrackedUse | null {
  if (WHOLE.test(appliedFull)) return { text: "Đang áp dụng trong kỳ", on: true, days: null };
  const some = SOME.exec(appliedFull);
  if (some) return { text: `Đang áp dụng ${some[1]} ngày trong kỳ`, on: true, days: some[2] };
  if (appliedFull === PARTIAL_DAYS) {
    const count = partialCount(key, appliedFull, detail);
    return { text: count ? `Đang áp dụng, xác nhận được ${count} ngày; chưa xác định đầy đủ các ngày còn lại` : PARTIAL_DAYS, on: true, days: null };
  }
  // Sent to this forecast, its days not known: said whatever the state, since it was sent.
  if (appliedFull === "Chưa xác định ngày áp dụng") return { text: appliedFull, on: false, days: null };
  if (status !== "READY") return null;
  if (appliedFull === "Không có ngày phù hợp") return { text: "Không có ngày phù hợp trong kỳ này", on: false, days: null };
  if (appliedFull === "Không áp dụng") return { text: "Không áp dụng trong bản dự báo đang xem", on: false, days: null };
  // Not known, another method or no forecast: said once, in layer 1.
  return null;
}

function rangeUse(status: TrackedStatus, appliedFull: string): TrackedUse | null {
  if (appliedFull === "Đã điều chỉnh khoảng có thể bán") return { text: "Đã điều chỉnh khoảng trong kỳ", on: true, days: null };
  if (status !== "READY") return null;
  if (appliedFull === "Khoảng không thay đổi trong kỳ này") return { text: "Khoảng không thay đổi trong kỳ này", on: false, days: null };
  if (appliedFull === "Không áp dụng trong kỳ này") return { text: "Không có kỳ thuộc loại tuần này", on: false, days: null };
  return null;
}

export function trackedItem(row: FactorRow, detail: ForecastDetail | null, factors?: ForecastFactors | null, variantId?: string): TrackedItem {
  const { name, phase } = rowName(row.key, row.label);
  const appliedFull = appliedText(row, detail);
  const status = trackedStatus(row);
  const prefix = isRangeRow(row) ? "Khoảng có thể bán — " : "";
  const use = isRangeRow(row) ? rangeUse(status, appliedFull) : row.key === "LEVEL" ? null : factorUse(row.key, status, appliedFull, detail);
  // Applied by the forecast in view, not accepted by the current measurement: each said with whose it is, so they do not read as one.
  const split = !!use?.on && status !== "READY";
  const label = trackedStatusLabel(row);
  return {
    key: row.key, name, phase, fullName: `${prefix}${phase ? `${name}, ${phase.toLowerCase()}` : name}`,
    status, statusLabel: split ? `${SPLIT_STATUS}: ${label.charAt(0).toLowerCase()}${label.slice(1)}` : label, appliedFull,
    use: split && use ? splitUse(use) : use,
    row, fallback: fellBack(row, factors, variantId), split,
  };
}

/* ------------------------------------------------------------------ layer 2: the factors by name */

/** A line of a group as listed closed: one phase, or the whole factor. */
export interface GroupLine { label: string | null; status: TrackedStatus; statusLabel: string; use: TrackedUse | null }

export interface FactorGroup {
  key: string;
  title: string;
  /** The factor's own results: one, or an occasion's phases. */
  leaves: TrackedItem[];
  /** An occasion's promotions inside it, results of their own. */
  overlaps: TrackedItem[];
  /** What the closed group says. */
  lines: GroupLine[];
  /** A short line for the promotions inside the occasion, when there are any. */
  overlapLine: string | null;
}

const groupKeyOf = (key: string) => {
  const event = /^(?:EVENT|PROMO_EVENT)-(\w+)-(?:BUILDUP|AFTER)$/.exec(key);
  return event ? `event-${event[1]}` : key;
};

const phaseLabel = (item: TrackedItem) => item.phase ?? item.name;

function groupLines(leaves: readonly TrackedItem[]): GroupLine[] {
  if (!leaves.length) return [];
  if (leaves.length === 1 && !leaves[0].phase) {
    const item = leaves[0];
    return [{ label: null, status: item.status, statusLabel: item.statusLabel, use: item.use }];
  }
  // Every phase alike and nothing applied or unknown to tell apart: one line; opened, each phase keeps its own result.
  const first = leaves[0];
  if (leaves.length > 1 && leaves.every((item) => item.status === first.status && item.statusLabel === first.statusLabel && !item.use)) {
    return [{ label: leaves.length === 2 ? "Cả hai giai đoạn" : "Mọi giai đoạn", status: first.status, statusLabel: first.statusLabel, use: null }];
  }
  return leaves.map((item) => ({ label: phaseLabel(item), status: item.status, statusLabel: item.statusLabel, use: item.use }));
}

/** The factors as an owner knows them, in the order of `factorRows`; the level is block A's, the range is apart. */
export function factorGroups(items: readonly TrackedItem[]): FactorGroup[] {
  const order: string[] = [];
  const byKey = new Map<string, { title: string; leaves: TrackedItem[]; overlaps: TrackedItem[] }>();
  for (const item of items) {
    if (item.key === "LEVEL" || isRangeRow(item)) continue;
    const key = groupKeyOf(item.key);
    let group = byKey.get(key);
    if (!group) {
      const event = /^event-(\w+)$/.exec(key);
      group = { title: event ? (GROUP_TITLES[event[1] as EventGroup] ?? event[1]) : item.name, leaves: [], overlaps: [] };
      byKey.set(key, group);
      order.push(key);
    }
    (item.key.startsWith("PROMO_EVENT-") ? group.overlaps : group.leaves).push(item);
  }
  return order.map((key) => {
    const { title, leaves, overlaps } = byKey.get(key)!;
    const appliedInside = overlaps.some((item) => item.use?.on);
    return {
      key, title, leaves, overlaps, lines: groupLines(leaves),
      overlapLine: !overlaps.length ? null : appliedInside ? "Khuyến mãi trùng dịp: đang áp dụng trong kỳ" : "Có kết quả riêng về khuyến mãi trùng dịp",
    };
  });
}

/** The group a result is listed in, for a link from block A or D. */
export const groupOf = (groups: readonly FactorGroup[], key: string) =>
  groups.find((group) => group.leaves.some((item) => item.key === key) || group.overlaps.some((item) => item.key === key)) ?? null;

/** A group opens straight to its result when it has only one, with no phase to choose. */
export const singleLeaf = (group: FactorGroup) => (group.leaves.length === 1 && !group.overlaps.length && !group.leaves[0].phase ? group.leaves[0] : null);

/* ------------------------------------------------------------------ the range, a part of its own */

export interface RangePart {
  items: TrackedItem[];
  /** Under the closed row, only a conclusion worth reading; none for states that differ. */
  summary: string | null;
  /** Said once when opened: another method, or a forecast that did not keep what its range was. */
  notes: string[];
}

export const RANGE_LEAD = "Điều chỉnh này chỉ thay đổi khoảng dự báo, không đổi lượng dự báo chính.";
const RANGE_METHOD = "Phương pháp dự báo đang dùng không áp dụng điều chỉnh khoảng có thể bán.";
const RANGE_UNKNOWN = "Bản dự báo đang xem chưa lưu đủ thông tin để xác định khoảng đã được điều chỉnh hay chưa.";

function rangeSummary(items: readonly TrackedItem[]): string | null {
  if (!items.length) return null;
  const first = items[0].status;
  if (!items.every((item) => item.status === first)) return null;
  const all = items.length === 2 ? "Cả hai loại tuần" : items.length === 1 ? items[0].name : "Mọi loại tuần";
  switch (first) {
    case "NOT_USED": return `${all} ${items.length === 1 ? "chưa" : "đều chưa"} đạt yêu cầu kiểm chứng.`;
    case "READY": return `${all} ${items.length === 1 ? "đã" : "đều đã"} đủ điều kiện sử dụng.`;
    case "NO_CHANGE": return `${all} ${items.length === 1 ? "không" : "đều không"} cần chỉnh khoảng.`;
    case "DATA": return `${all} ${items.length === 1 ? "chưa" : "đều chưa"} đủ dữ liệu để học điều chỉnh khoảng.`;
    case "CHECK": return `${all} ${items.length === 1 ? "đang" : "đều đang"} chờ kiểm chứng.`;
    default: return null;
  }
}

export function rangePart(items: readonly TrackedItem[]): RangePart | null {
  const own = items.filter(isRangeRow);
  if (!own.length) return null;
  const notes: string[] = [];
  if (own.some((item) => item.appliedFull === OTHER_METHOD_TEXT)) notes.push(RANGE_METHOD);
  else if (own.some((item) => item.appliedFull === "Chưa xác định")) notes.push(RANGE_UNKNOWN);
  return { items: own, summary: rangeSummary(own), notes };
}

/* ------------------------------------------------------------------ layer 1: what this forecast applies */

export const METHOD_LINE = "Phương pháp trung bình 28 ngày không sử dụng điều chỉnh theo từng ngày.";
const NO_FORECAST_LINE = "Chưa có dự báo để xác định điều chỉnh đang áp dụng trong kỳ.";
const NOT_KEPT_LINE = "Bản dự báo đang xem chưa lưu đủ thông tin để xác định các điều chỉnh theo ngày.";

/** Lower-cased to sit inside a sentence; a proper name ("Tết") keeps its capital. */
const lower = (text: string) => (text.startsWith("Tết") ? text : text.charAt(0).toLowerCase() + text.slice(1));
const nameOf = (item: TrackedItem) => (item.phase ? `${item.name} (${item.phase.toLowerCase()})` : item.name);
const joined = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} và ${names[names.length - 1]}`);

/**
 * Layer 1: one or two sentences from the forecast in view, never from the states: what it applies, or why not when known; the
 * results eligible and yet not applied, by name when few. The level is not counted here: block A has it.
 */
export function trackedLead(items: readonly TrackedItem[], detail: ForecastDetail | null): string[] {
  const shop = items.filter((item) => item.key !== "LEVEL" && !isRangeRow(item));
  if (!detail || detail.status !== "OK") return [NO_FORECAST_LINE];
  const details = detail.forecast.details;
  if (details && details.selectionReason !== "MODEL") {
    const ready = shop.filter((item) => item.status === "READY");
    if (ready.length === 1) {
      const where = scopeText(ready[0].row) === "Cả cửa hàng" ? " ở cấp cửa hàng" : "";
      return [METHOD_LINE, `${nameOf(ready[0])} đã đủ điều kiện sử dụng${where}, nhưng không áp dụng với phương pháp này.`];
    }
    return ready.length ? [METHOD_LINE, "Một số điều chỉnh đã đủ điều kiện sử dụng, nhưng không áp dụng với phương pháp này."] : [METHOD_LINE];
  }
  if (!shop.length) return [];
  if (shop.every((item) => item.appliedFull === "Chưa xác định")) return [NOT_KEPT_LINE];
  const lines: string[] = [];
  const applied = shop.filter((item) => item.use?.on);
  if (applied.length) {
    lines.push(`Điều chỉnh theo ngày đang áp dụng: ${applied.map((item) => (item.appliedFull === PARTIAL_DAYS ? `${nameOf(item)} (chưa xác định đầy đủ ngày)` : nameOf(item))).join(", ")}.`);
  }
  const unknown = shop.filter((item) => item.appliedFull === "Chưa xác định ngày áp dụng");
  if (unknown.length) lines.push(`Chưa xác định ngày áp dụng của ${lower(joined(unknown.map(nameOf)))}.`);
  if (!applied.length && !unknown.length) lines.push("Không có điều chỉnh theo ngày nào áp dụng trong kỳ này.");
  const idle = shop.filter((item) => item.status === "READY" && (item.appliedFull === "Không áp dụng" || item.appliedFull === "Không có ngày phù hợp"));
  if (idle.length) {
    lines.push(idle.length <= 2
      ? `${joined(idle.map(nameOf))} đã đủ điều kiện nhưng không áp dụng trong kỳ này.`
      : "Một số điều chỉnh đã đủ điều kiện nhưng không áp dụng trong kỳ này.");
  }
  return lines;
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

/** Said once, above the factors opened: what these results are, and what they are not. */
export const LIST_NOTE = "Hệ thống theo dõi các yếu tố dưới đây để xác định dự báo có cần điều chỉnh thêm hay không.";

/** The whole block's view model. */
export interface TrackedBlock {
  items: TrackedItem[];
  lead: string[];
  groups: FactorGroup[];
  range: RangePart | null;
}

export function trackedBlock(rows: readonly FactorRow[], detail: ForecastDetail | null, factors?: ForecastFactors | null, variantId?: string): TrackedBlock {
  const items = rows.filter((row) => row.key !== "LEVEL").map((row) => trackedItem(row, detail, factors, variantId));
  return { items, lead: trackedLead(items, detail), groups: factorGroups(items), range: rangePart(items) };
}

/* ------------------------------------------------------------------ layers 3 and 4: one result */

export interface Figure { label: string; value: string }
/** The check that decided, as one pair: its label, the two errors, and what it says. */
export interface CheckPairView { label: string; before: string; after: string; line: string }
export interface Condition { label: string; progress: string; result: "Đã đủ" | "Chưa đủ" | "Chưa xác định" }
export interface CheckRowView { label: string; before: string; after: string; change: string }
export interface DeepPanel {
  title: string;
  /** Both checks in one small table, when both were kept; with one, only what it was made on. */
  checks: { rows: CheckRowView[]; figures: Figure[]; notes: string[] } | null;
  conditions: { title: string; rows: Condition[]; notes: string[] } | null;
  checkData: { title: string; rows: Condition[]; notes: string[] } | null;
  values: { title: string; columns: [string, string]; rows: Array<[string, string]>; note: string | null } | null;
  figures: Figure[];
  notes: string[];
  guide: { section: GuideSection; label: string };
}
export interface TrackedDetail {
  /** The conclusion, first. */
  lead: string | null;
  /** The figure worked out or accepted, under its name. */
  value: Figure | null;
  pair: CheckPairView | null;
  lines: string[];
  scope: string;
  notes: string[];
  use: TrackedUse | null;
  deep: DeepPanel | null;
}

const occasionWord = (factor: ForecastFactorEstimate) => (factor.key === "PROMOTION" ? "đợt khuyến mãi" : factor.key === "PROMO_EVENT" ? "dịp có khuyến mãi" : "dịp");
const occasionUnit = (factor: ForecastFactorEstimate) => (factor.key === "PROMOTION" ? "đợt" : "dịp");
const isVector = (factor: ForecastFactorEstimate) => factor.key === "WEEKDAY" || factor.key === "MONTH_CYCLE";

/** What a factor's check was made on. */
function checkScope(factor: ForecastFactorEstimate): string {
  if (factor.key === "WEEKDAY") return "Kiểm chứng trên 2 tuần gần nhất.";
  if (factor.key === "MONTH_CYCLE") return "Kiểm chứng trên 2 tháng gần nhất.";
  return `Kiểm chứng trên các ${occasionWord(factor)} gần nhất.`;
}

/** How the errors of a check are summed, in the unit abc-backend sums them. */
const sumNote = (factor: ForecastFactorEstimate) => (isVector(factor)
  ? "Sai số được tính trên tổng số bán từng ngày của các mặt hàng thuộc phạm vi học."
  : "Sai số được tính trên tổng số bán từng tuần của mỗi mặt hàng thuộc phạm vi học.");

const ZERO_BEFORE = "Sai số trước điều chỉnh bằng 0 nên không tính được mức thay đổi tương đối.";
const SYSTEM_LABEL = "Tỷ lệ sai số khi thêm vào các điều chỉnh đã chọn";
const OWN_LABEL = "Tỷ lệ sai số khi thử điều chỉnh";
const SYSTEM_ROW = "Khi thêm vào các điều chỉnh đã chọn";
const OWN_ROW = "Khi thử riêng";

const validCheck = <T extends { before: number; after: number }>(check: T | null | undefined): T | null => (check && finite(check.before) && finite(check.after) ? check : null);

/** What a check says against the threshold, in one sentence; `passed` is the decision kept, never worked out again. */
function verdictSentence(check: { before: number; after: number }, passed: boolean, threshold: number, subject = "Sai số"): string {
  const change = changeOf(check);
  if (change === null) return ZERO_BEFORE;
  if (check.after === check.before) return `${subject} không đổi, chưa đạt yêu cầu.`;
  if (change > 0) return `${subject} tăng tương đối ${relativeWord(change, threshold)}, nên chưa sử dụng.`;
  return `${subject} giảm tương đối ${relativeWord(change, threshold)}, ${passed ? "đạt" : "chưa đạt"} yêu cầu giảm hơn ${percentOf(threshold)}.`;
}

function pairOf(check: { before: number; after: number }, label: string, passed: boolean): CheckPairView {
  const pair = errorPair(check.before, check.after);
  return { label, before: pair.before, after: pair.after, line: [verdictSentence(check, passed, FACTOR_IMPROVEMENT), pair.note].filter(Boolean).join(" ") };
}

function checkRow(label: string, check: { before: number; after: number }, passed: boolean): CheckRowView {
  const pair = errorPair(check.before, check.after);
  const change = changeOf(check);
  const moved = change === null ? "Không tính được" : check.after === check.before ? "Không đổi" : `${change < 0 ? "Giảm" : "Tăng"} ${relativeWord(change, FACTOR_IMPROVEMENT)}`;
  return { label, before: pair.before, after: pair.after, change: change === null ? moved : `${moved} · ${passed ? "Đạt" : "Chưa đạt"}` };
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

/** The data a factor learns from: each condition with its count. */
function learnConditions(factor: ForecastFactorEstimate): { title: string; rows: Condition[]; notes: string[] } {
  const { evidence, required } = factor;
  const title = "Dữ liệu dùng để học điều chỉnh";
  if (factor.key === "WEEKDAY") {
    return {
      title, rows: [condition("Số tuần", evidence?.weeks, required?.weeks, "tuần"), condition("Lượt mặt hàng-tuần", evidence?.occasions, required?.occasions, "lượt")],
      notes: [...shortfall(evidence?.weeks, required?.weeks, "tuần"), ...shortfall(evidence?.occasions, required?.occasions, "lượt mặt hàng-tuần")],
    };
  }
  if (factor.key === "MONTH_CYCLE") {
    return { title, rows: [condition("Số tháng đủ ngày bán thường", evidence?.occasions, required?.occasions, "tháng")], notes: shortfall(evidence?.occasions, required?.occasions, "tháng đủ ngày bán thường") };
  }
  const unit = occasionUnit(factor);
  return {
    title, rows: [condition(`Số ${occasionWord(factor)}`, evidence?.occasions, required?.occasions, unit), condition("Lượt mặt hàng-ngày", evidence?.days, required?.days, "lượt")],
    notes: [...shortfall(evidence?.occasions, required?.occasions, unit), ...shortfall(evidence?.days, required?.days, "lượt mặt hàng-ngày")],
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

/** The line of a factor that waits for data: the counts still short, nothing else; none made up when unknown. */
function waitingLine(factor: ForecastFactorEstimate): string {
  const short = learnCounts(factor).filter((entry) => finite(entry.have) && finite(entry.need) && entry.have < entry.need);
  if (!short.length) return "Chưa đủ dữ liệu để tính mức điều chỉnh.";
  const count = (entry: (typeof short)[number]) => `${num(entry.have as number, 0)}/${num(entry.need as number, 0)}`;
  if (short.length === 1) return `Mới có ${count(short[0])} ${short[0].what} cần để học điều chỉnh.`;
  return `Chưa đủ dữ liệu để học điều chỉnh: ${short.map((entry) => `${entry.label} ${count(entry)}`).join(" · ")}.`;
}

const WEEKDAYS = ["Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy", "Chủ nhật"];
const MONTH_PHASES = ["Ngày 1–10", "Ngày 11–20", "Ngày 21–cuối tháng"];
const VECTOR_NOTE = "Đây không phải mức thay đổi thực tế theo ngày của mặt hàng đang xem. Khi áp dụng, hệ số được chuẩn hóa để giữ tổng dự báo tuần; mức thực áp dụng xem ở khối Điều chỉnh đang áp dụng.";

/** The learned values of the weekday or month factor, under a name that says what they are (never the days as applied). */
function vectorValues(factor: ForecastFactorEstimate, status: TrackedStatus): DeepPanel["values"] {
  const values = factor.values;
  const title = status === "READY" ? "Hệ số đã được chấp nhận (trước chuẩn hóa cho từng mặt hàng)" : status === "NO_CHANGE" ? "Hệ số tính được" : "Hệ số tính được, chưa sử dụng";
  const cell = (value: number) => `${times(value)} (${changeWord(value).toLowerCase()})`;
  if (factor.key === "WEEKDAY" && values?.length === 7 && values.every(finite)) {
    return { title, columns: ["Thứ", "Hệ số"], rows: values.map((value, index) => [WEEKDAYS[index], cell(value)]), note: VECTOR_NOTE };
  }
  if (factor.key === "MONTH_CYCLE" && values?.length === 3 && values.every(finite)) {
    return { title, columns: ["Giai đoạn trong tháng", "Hệ số"], rows: values.map((value, index) => [MONTH_PHASES[index], cell(value)]), note: VECTOR_NOTE };
  }
  return null;
}

/** A scalar's name, by what was decided: "Mức điều chỉnh bổ sung đã được chấp nhận", "… tính được, chưa sử dụng". */
function valueLabel(factor: ForecastFactorEstimate, status: TrackedStatus): string {
  const state = status === "READY" ? "đã được chấp nhận" : status === "NO_CHANGE" ? "tính được" : "tính được, chưa sử dụng";
  return factor.key === "PROMO_EVENT" ? `Mức điều chỉnh bổ sung khi khuyến mãi trùng dịp (${state})` : `Mức điều chỉnh bổ sung ${state}`;
}

/** NO_CHANGE's one sentence: the figure worked out and why it is not used, or every value under 5% for a vector. */
function noChangeLine(factor: ForecastFactorEstimate, single: number | null): string {
  if (single !== null) {
    const word = changeWord(single);
    const subject = factor.key === "PROMO_EVENT" ? "Mức điều chỉnh bổ sung khi khuyến mãi trùng dịp" : "Mức điều chỉnh bổ sung";
    if (word === "Không đổi") return `${subject} tính được gần như bằng 0, nên không cần chỉnh thêm dự báo.`;
    if (word.includes("dưới")) return `${subject} tính được là ${lower(word)}, chưa tới mức cần để điều chỉnh.`;
    return `${subject} tính được là ${lower(word)}, dưới mức ${percentOf(FACTOR_DEVIATION)} cần để điều chỉnh.`;
  }
  if (isVector(factor)) return `Mức điều chỉnh tính được ở mọi ${factor.key === "WEEKDAY" ? "thứ" : "giai đoạn trong tháng"} đều dưới ${percentOf(FACTOR_DEVIATION)}, nên không cần chỉnh thêm dự báo.`;
  if (factor.key === "PROMO_EVENT") return "Sau khi đã xét các điều chỉnh riêng của khuyến mãi và dịp lễ, mức cần điều chỉnh thêm dưới 5% nên không điều chỉnh thêm.";
  return `Mức điều chỉnh bổ sung tính được dưới ${percentOf(FACTOR_DEVIATION)}, nên không cần chỉnh thêm dự báo.`;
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

const guideOf = (key: string) => ({ section: rowGuide(key), label: rowGuideLabel(key) });

/** One shop factor opened. */
function factorDetailOf(item: TrackedItem, factor: ForecastFactorEstimate, detail: ForecastDetail | null): TrackedDetail {
  const status = item.status;
  const single = !isVector(factor) && finite(factor.value) ? factor.value : null;
  const own = validCheck(factor.check);
  const system = validCheck(factor.systemCheck);
  let lead: string | null = null;
  let value: Figure | null = null;
  let pair: CheckPairView | null = null;
  const lines: string[] = [];
  const notes: string[] = [];
  switch (status) {
    case "READY": {
      if (single !== null) value = { label: valueLabel(factor, status), value: changeWord(single) };
      // The last step that decided leads: with the adjustments chosen before, when that check was kept.
      const main = system ?? own;
      if (main) {
        pair = pairOf(main, system ? SYSTEM_LABEL : OWN_LABEL, true);
        if (system && own) lines.push("Cũng đạt yêu cầu khi thử riêng.");
      } else notes.push("Kết quả đang xem chưa lưu số liệu kiểm chứng.");
      break;
    }
    case "NOT_USED": {
      if (single !== null) value = { label: valueLabel(factor, status), value: changeWord(single) };
      if (factor.rejectedBy === "SYSTEM") {
        lead = "Đạt yêu cầu khi thử riêng, nhưng chưa đạt khi thêm vào các điều chỉnh đã chọn.";
        if (system) pair = pairOf(system, SYSTEM_LABEL, false);
        else lines.push("Kết quả đang xem chưa lưu số liệu của phép thử khi thêm vào các điều chỉnh đã chọn.");
      } else if (own) pair = pairOf(own, OWN_LABEL, false);
      else lead = "Điều chỉnh chưa đạt yêu cầu sử dụng.";
      break;
    }
    case "NO_CHANGE": lead = noChangeLine(factor, single); break;
    case "DATA": lead = waitingLine(factor); break;
    case "CHECK":
      lead = "Đã có dữ liệu để tính thử, nhưng chưa đủ dữ liệu kiểm chứng nên chưa thể sử dụng.";
      if (single !== null) value = { label: valueLabel(factor, status), value: changeWord(single) };
      break;
    default: lead = "Chưa có kết quả đối chiếu cho yếu tố này.";
  }
  if (item.fallback) notes.push("Nhóm mặt hàng chưa có kết quả phù hợp để sử dụng, nên hệ thống lấy kết quả của cả cửa hàng.");
  const served = servedNote(item.key, factor, detail);
  if (served) notes.push(served);

  // Layer 4: both checks in one table when both were kept; with one, the pair above is the figure, only what it was made on.
  let checks: DeepPanel["checks"] = null;
  if (status === "READY" || status === "NOT_USED") {
    const passedOwn = status === "READY" || factor.rejectedBy === "SYSTEM";
    const rows: CheckRowView[] = [];
    const shown = pair ? (pair.label === SYSTEM_LABEL ? system : own) : null;
    if (own && system) rows.push(checkRow(OWN_ROW, own, passedOwn), checkRow(SYSTEM_ROW, system, status === "READY"));
    // One check only: the pair above is its figure; a check not shown there (passed alone, the other not kept) is its one row.
    else if (own && own !== shown) rows.push(checkRow(OWN_ROW, own, passedOwn));
    const checkNotes: string[] = [];
    if (own || system) checkNotes.push(checkScope(factor), sumNote(factor));
    if (system && rows.length) checkNotes.push("Ở phép thử khi thêm vào các điều chỉnh đã chọn, mức trước là dự báo đã có các điều chỉnh được chọn trước đó.");
    if (own && !isVector(factor) && finite(own.days)) checkNotes.push(`Lượt mặt hàng-ngày dùng để kiểm chứng: ${num(own.days, 0)}.`);
    if (checkNotes.length) checks = { rows, figures: [], notes: checkNotes };
  }
  const keptAside = factor.key === "WEEKDAY" ? "Hệ thống giữ riêng 2 tuần gần nhất để kiểm chứng." : factor.key === "MONTH_CYCLE" ? "Hệ thống giữ riêng 2 tháng gần nhất để kiểm chứng."
    : `Hệ thống giữ riêng dữ liệu của các ${occasionWord(factor)} gần nhất để kiểm chứng.`;
  const keptRows = factor.check && !isVector(factor) ? [condition("Lượt mặt hàng-ngày dành riêng để kiểm chứng", factor.check.days, 40, "lượt")] : [];
  const figures: Figure[] = [];
  if (single !== null) figures.push({ label: "Hệ số tương ứng", value: times(single) });
  if (factor.group && GROUP_DAYS[factor.group]) figures.push({ label: "Các dịp thuộc nhóm", value: GROUP_DAYS[factor.group]! });
  const deep: DeepPanel = {
    title: checks ? "Xem số liệu kiểm chứng và dữ liệu học" : status === "DATA" ? "Xem dữ liệu cần bổ sung" : "Xem dữ liệu học và mức tính được",
    checks, conditions: learnConditions(factor),
    checkData: status === "CHECK" ? { title: "Dữ liệu dành riêng cho kiểm chứng", rows: keptRows, notes: [keptAside, ...(factor.check && !isVector(factor) ? shortfall(factor.check.days, 40, "lượt mặt hàng-ngày") : [])] } : null,
    values: status === "DATA" ? null : vectorValues(factor, status), figures, notes: [], guide: guideOf(item.key),
  };
  return { lead, value, pair, lines, scope: scopeText(item.row), notes, use: item.use, deep };
}

const side = (scale: number) => (Math.round(Math.abs(scale - 1) * 1000) === 0 ? "giữ nguyên" : `${scale > 1 ? "nới rộng" : "thu hẹp"} ${percentOf(Math.abs(scale - 1))}`);
const SIDES = [["p05", "Cận dưới 5%"], ["p10", "Cận dưới 10%"], ["p25", "Cận dưới 25%"], ["p75", "Cận trên 75%"], ["p90", "Cận trên 90%"], ["p95", "Cận trên 95%"]] as const;
const TARGET_NOTE = "Hệ thống hướng tới việc khoảng 8 trên 10 kỳ dự báo có lượng bán thực tế nằm trong khoảng dự kiến. Đây là mức mục tiêu, không bảo đảm số bán của từng kỳ sẽ nằm trong khoảng.";
const LOSS_HINT = "Chỉ số này dùng để đánh giá mức độ phù hợp của giới hạn dưới và giới hạn trên của khoảng dự báo, không phải tỷ lệ số bán nằm trong khoảng.";
const share = (value: number) => `${Math.round(value * 100)}%`;

/** The range calibration of one kind of week opened: a sentence up top, the loss and its pair only in layer 4. */
function rangeDetailOf(item: TrackedItem, calibration: StratumCalibration, detail: ForecastDetail | null): TrackedDetail {
  const status = item.status;
  const check = validCheck(calibration.check);
  const change = check ? changeOf(check) : null;
  const tried = "Khi thử điều chỉnh khoảng, sai số";
  let lead: string;
  switch (status) {
    case "READY": lead = check && change !== null ? `${tried} giảm tương đối ${relativeWord(change, INTERVAL_IMPROVEMENT)}, đạt yêu cầu giảm hơn ${percentOf(INTERVAL_IMPROVEMENT)}.` : "Kết quả đang xem chưa lưu số liệu kiểm chứng."; break;
    case "NOT_USED":
      lead = !check || change === null ? "Điều chỉnh khoảng chưa đạt yêu cầu sử dụng."
        : check.after === check.before ? `${tried} không đổi, nên chưa sử dụng.`
          : change > 0 ? `${tried} tăng tương đối ${relativeWord(change, INTERVAL_IMPROVEMENT)}, nên chưa sử dụng.`
            : `${tried} giảm tương đối ${relativeWord(change, INTERVAL_IMPROVEMENT)}, chưa đạt yêu cầu giảm hơn ${percentOf(INTERVAL_IMPROVEMENT)}.`;
      break;
    case "NO_CHANGE": lead = `Mức cần điều chỉnh ở mọi cận của khoảng đều dưới ${percentOf(INTERVAL_DEVIATION)}, nên giữ nguyên khoảng dự báo.`; break;
    case "DATA": lead = finite(calibration.weeks) && finite(calibration.requiredWeeks)
      ? `Mới có ${num(calibration.weeks, 0)}/${num(calibration.requiredWeeks, 0)} tuần trọn vẹn cần để học điều chỉnh khoảng.` : "Chưa đủ dữ liệu để học điều chỉnh khoảng."; break;
    case "CHECK": lead = "Đã có dữ liệu để tính thử, nhưng chưa đủ tuần dành riêng cho kiểm chứng nên chưa thể sử dụng."; break;
    default: lead = "Chưa có kết quả đối chiếu cho loại tuần này.";
  }
  const scales = calibration.scales;
  const value = status === "READY" && scales && finite(scales.p90) && finite(scales.p10) ? { label: "Mức điều chỉnh đã được chấp nhận", value: `Cận trên ${side(scales.p90)}, cận dưới ${side(scales.p10)}` } : null;
  const windows = movedWindows(detail, item.key.slice("INTERVAL-".length) as IntervalStratum);
  const moved = `${item.split ? `${SPLIT_USE}: đ` : "Đ"}ã điều chỉnh khoảng của kỳ ${windows?.join(", ")}`;
  const use = item.use?.on && windows?.length ? { ...item.use, text: moved } : item.use;

  const figures: Figure[] = [];
  const notes: string[] = [];
  // The check first, its loss as a pair of plain numbers (never a share); the share inside the range only for reference.
  let checks: DeepPanel["checks"] = null;
  if ((status === "READY" || status === "NOT_USED") && check) {
    const pair = lossPair(check.before, check.after);
    const checkFigures = [{ label: "Sai số của khoảng dự báo (trước → sau)", value: `${pair.before} → ${pair.after}` }];
    if (finite(check.coverageBefore) && finite(check.coverageAfter)) checkFigures.push({ label: "Tỷ lệ số bán nằm trong khoảng (tham khảo)", value: `${share(check.coverageBefore)} → ${share(check.coverageAfter)}` });
    checks = { rows: [], figures: checkFigures, notes: [...(pair.note ? [pair.note] : []), ...(finite(check.weeks) ? [`Kiểm chứng trên ${num(check.weeks, 0)} tuần.`] : []), LOSS_HINT] };
  } else if (finite(calibration.coverage80)) figures.push({ label: "Tỷ lệ số tuần có số bán nằm trong khoảng trước đây (tham khảo)", value: share(calibration.coverage80) });
  if (status !== "DATA") notes.push(TARGET_NOTE);
  const valuesOk = scales && SIDES.every(([key]) => finite(scales[key]));
  const deep: DeepPanel = {
    title: status === "DATA" ? "Xem dữ liệu cần bổ sung" : check ? "Xem số liệu kiểm chứng và dữ liệu học" : "Xem dữ liệu học và mức tính được",
    checks,
    conditions: { title: "Dữ liệu dùng để học điều chỉnh", rows: [condition("Số tuần trọn vẹn của loại tuần này", calibration.weeks, calibration.requiredWeeks, "tuần")], notes: shortfall(calibration.weeks, calibration.requiredWeeks, "tuần") },
    checkData: status === "CHECK" ? { title: "Dữ liệu dành riêng cho kiểm chứng", rows: [], notes: [`Hệ thống giữ riêng ${share(INTERVAL_CHECK.share)} số tuần mới nhất để kiểm chứng, tối thiểu ${INTERVAL_CHECK.minWeeks} tuần.`] } : null,
    values: valuesOk && status !== "DATA"
      ? { title: status === "READY" ? "Hệ số đã được chấp nhận" : status === "NO_CHANGE" ? "Hệ số tính được" : "Hệ số tính được, chưa sử dụng", columns: ["Cận của khoảng", "Hệ số"], rows: SIDES.map(([key, name]) => [name, times(scales![key])]), note: "Hệ số nhân vào khoảng cách giữa từng cận và mức giữa của khoảng dự báo; không làm thay đổi số lượng dự báo chính." }
      : null,
    figures, notes, guide: guideOf(item.key),
  };
  return { lead, value, pair: null, lines: [], scope: scopeText(item.row), notes: [], use, deep };
}

/** One result opened: layer 3, and what layer 4 holds. */
export function trackedDetail(item: TrackedItem, detail: ForecastDetail | null): TrackedDetail {
  const row = item.row;
  if (row.calibration) return rangeDetailOf(item, row.calibration, detail);
  if (row.factor) return factorDetailOf(item, row.factor, detail);
  // A placeholder of `factorRows`: nothing measured to say more about.
  return { lead: "Chưa có kết quả đo yếu tố này cho cửa hàng.", value: null, pair: null, lines: [], scope: scopeText(row), notes: [], use: item.use, deep: null };
}

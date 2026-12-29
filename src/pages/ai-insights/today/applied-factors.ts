import type { EventGroup, ForecastAdjustments, ForecastDetail } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";

/**
 * Which of the shop's factors this forecast really applied, and on which days: the one source the adjustment tab (blocks A,
 * C and D) and the forecast tab read. Nothing is guessed. A day's parts are named only when the stored forecast accounts for
 * the day's multiplier exactly, the way abc-ml builds it (`day_multipliers` in abcml/serving/adjustments.py):
 *
 *   weekday × month phase × promotion (a planned discount of 5% or more) × event phases × promotion-in-event, kept to ×0,5–×2,
 *
 * the weekday part rescaled for the product so each whole week from the first day keeps the model's total. Every part is
 * set by the stored inputs and abc-ml's rules (the plan, the calendar, the factors sent); none is fitted to the result. The
 * weekday part is the one the forecast kept (`weekdayMultipliers`) or, for an older one, the rescale worked out by the same
 * rule from the forecast as served. A day counts as told apart only when those parts give its multiplier exactly and no
 * other choice of parts would (`unique`); otherwise it is unknown, never a "Yếu tố khác" made of the leftover.
 */

export const HORIZON_DAYS = 28;
const LIMITS = { min: 0.5, max: 2 } as const;
/** abc-ml `MIN_PROMOTION_DISCOUNT`: a day is a promotion day for the shop's factor from this discount. */
const PROMOTION_DISCOUNT = 0.05;
/** Two multipliers this close (relative) are the same: the service's floats, multiplied again here. */
const SAME = 1e-7;
/** Below this a factor does not move a day, as the factor table reads it. */
export const moved = (value: number) => Math.abs(value - 1) > 0.005;

/**
 * The days around each event its factors apply to, as abc-ml `EVENTS` (abcml/simulator/config.py) and abc-backend
 * `EVENT_SPECS` set them: `pre` days before it through its `during` days are its build-up, the `post` days after its after-phase.
 */
export const EVENT_WINDOWS: Record<string, { group: EventGroup; pre: number; during: number; post: number }> = {
  tet: { group: "tet", pre: 21, during: 7, post: 14 },
  valentine: { group: "gift", pre: 5, during: 1, post: 2 },
  womens_day_intl: { group: "gift", pre: 5, during: 1, post: 2 },
  womens_day_vn: { group: "gift", pre: 5, during: 1, post: 2 },
  mothers_day: { group: "gift", pre: 5, during: 1, post: 2 },
  teachers_day: { group: "gift", pre: 4, during: 1, post: 1 },
  trung_thu: { group: "gift", pre: 7, during: 1, post: 3 },
  christmas: { group: "gift", pre: 10, during: 3, post: 7 },
  double_9_9: { group: "shopping_day", pre: 2, during: 1, post: 2 },
  double_10_10: { group: "shopping_day", pre: 2, during: 1, post: 2 },
  singles_day: { group: "shopping_day", pre: 2, during: 1, post: 2 },
  double_12_12: { group: "shopping_day", pre: 2, during: 1, post: 2 },
  black_friday: { group: "shopping_day", pre: 3, during: 3, post: 3 },
  back_to_school: { group: "school", pre: 14, during: 1, post: 5 },
};

export const GROUP_NAMES: Record<EventGroup, string> = { tet: "dịp Tết", gift: "dịp tặng quà", shopping_day: "ngày hội mua sắm", school: "mùa tựu trường" };
const MONTH_PHASES = ["Ngày 1–10", "Ngày 11–20", "Ngày 21 đến cuối tháng"];
type Phase = "buildup" | "after";
const PHASE_WORDS: Record<Phase, string> = { buildup: "Trước và trong dịp", after: "Sau dịp" };
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;
export const weekdayOf = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
const monthPhaseOf = (day: string) => { const date = Number(day.slice(8, 10)); return date <= 10 ? 0 : date <= 20 ? 1 : 2; };
const clamp = (value: number) => Math.min(LIMITS.max, Math.max(LIMITS.min, value));
const positive = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;
const same = (a: number, b: number) => Math.abs(a - b) <= SAME * Math.max(1, Math.abs(a), Math.abs(b));

/** One factor of the shop on one day: its name, the phase or event it is for, and its multiplier. */
export interface DayPart { key: string; label: string; sub: string | null; value: number }

export interface DayFactor {
  date: string;
  /** The day's multiplier from the shop's factors, as the service sent it; null when missing or not valid. */
  total: number | null;
  /** The factors that make it, when the stored forecast accounts for the day exactly; null when they cannot be told apart. */
  parts: DayPart[] | null;
  /** The factors multiplied before the limits (×0,5–×2), when they went past one. */
  limited: number | null;
}

/** Whether a factor applies in this forecast: on which days, on none, on some known days with others unknown, or unknown. */
export type FactorStatus =
  | { state: "applied"; days: string[] }
  | { state: "none" }
  | { state: "partial"; days: string[] }
  | { state: "unknown" };

export interface AppliedFactors {
  /** The model's forecast, which the shop's factors may move; another method, which they never move; or not known. */
  kind: "model" | "other" | "unknown";
  /** Each of the 28 days; null without the day multipliers. */
  days: DayFactor[] | null;
  /** Each factor sent with the forecast, by the factor table's row key, in the table's order. */
  factors: Array<{ key: string; status: FactorStatus }>;
  /** Every day's parts are known. */
  separated: boolean;
}

/** The factor keys the forecast was sent, as the factor table names its rows. */
function factorKeys(adjustments: ForecastAdjustments): string[] {
  const keys: string[] = [];
  if (adjustments.weekday?.some(moved)) keys.push("WEEKDAY");
  if (adjustments.month_cycle?.some(moved)) keys.push("MONTH_CYCLE");
  if (adjustments.promotion !== undefined) keys.push("PROMOTION");
  for (const [table, prefix] of [[adjustments.events, "EVENT"], [adjustments.overlaps, "PROMO_EVENT"]] as const) {
    for (const [group, entry] of Object.entries(table ?? {}) as Array<[EventGroup, { buildup?: number; after?: number }]>) {
      if (entry.buildup !== undefined) keys.push(`${prefix}-${group}-BUILDUP`);
      if (entry.after !== undefined) keys.push(`${prefix}-${group}-AFTER`);
    }
  }
  return keys;
}

/** Whether a day's known parts count as the factor applying: weekday and month only when they move it, the rest when present. */
function hits(key: string, parts: DayPart[]): boolean {
  if (key === "WEEKDAY") return parts.some((part) => part.key === "weekday" && moved(part.value));
  if (key === "MONTH_CYCLE") return parts.some((part) => part.key === "month" && moved(part.value));
  if (key === "PROMOTION") return parts.some((part) => part.key === "promotion" && !same(part.value, 1));
  const match = /^(EVENT|PROMO_EVENT)-(\w+)-(BUILDUP|AFTER)$/.exec(key);
  if (!match) return false;
  const phase = match[3] === "BUILDUP" ? "buildup" : "after";
  return parts.some((part) => part.key === `${match[1] === "EVENT" ? "event" : "overlap"}-${match[2]}-${phase}` && !same(part.value, 1));
}

/**
 * Whether the day's multiplier tells its parts apart: no other choice of which parts applied (each part that moves the day
 * left in or out) gives the same multiplier once kept to the limits. A day kept at ×2 with a promotion that was not needed
 * to reach ×2 cannot say whether the promotion applied; nor can two parts that cancel out.
 */
function unique(parts: DayPart[], total: number): boolean {
  const moving = parts.filter((part) => !same(part.value, 1));
  if (moving.length > 10) return false;
  const full = (1 << moving.length) - 1;
  for (let mask = 0; mask < full; mask += 1) {
    const value = moving.reduce((made, part, bit) => (mask & (1 << bit) ? made * part.value : made), 1);
    if (same(clamp(value), total)) return false;
  }
  return true;
}

const UNKNOWN: AppliedFactors = { kind: "unknown", days: null, factors: [], separated: false };

export function appliedFactors(detail: ForecastDetail | null, eventNames: Record<string, string> = {}): AppliedFactors {
  if (!detail || detail.status !== "OK" || !detail.asOf) return UNKNOWN;
  const details = detail.forecast.details;
  if (!details) return UNKNOWN;
  // abc-ml multiplies the shop's factors onto the model's forecast only; another method's days are all ×1.
  if (details.selectionReason !== "MODEL") return { kind: "other", days: null, factors: [], separated: false };
  const asOf = detail.asOf;
  const adjustments = details.adjustments ?? {};
  const keys = factorKeys(adjustments);
  const dates = Array.from({ length: HORIZON_DAYS }, (_, index) => addDays(asOf, index + 1));
  const raw = details.factorMultipliers;
  const totals = Array.isArray(raw) && raw.length >= HORIZON_DAYS ? dates.map((_, index) => (positive(raw[index]) ? raw[index] : null)) : null;
  if (!totals) return { kind: "model", days: null, factors: keys.map((key) => ({ key, status: { state: "unknown" } })), separated: false };

  // The plan the forecast was made with: abc-ml reads a missing discount as none (`column(plan, "discount", 0.0)`).
  const plan = details.plannedDiscounts;
  const planKnown = Array.isArray(plan) && plan.length >= HORIZON_DAYS
    && plan.slice(0, HORIZON_DAYS).every((value) => value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0));
  const needsPlan = adjustments.promotion !== undefined || Object.keys(adjustments.overlaps ?? {}).length > 0;

  // The event phases of each day from the events the forecast lists; one the list leaves out shows up as a day not accounted for.
  const events = details.events.flatMap((event) => (EVENT_WINDOWS[event.id] && event.date ? [{ id: event.id, ...EVENT_WINDOWS[event.id], at: dayNumber(event.date) }] : []));
  const phasesOn = (day: string) => {
    const found = new Map<string, { group: EventGroup; phase: Phase; names: string[] }>();
    for (const event of events) {
      const offset = dayNumber(day) - event.at;
      const phase: Phase | null = offset >= -event.pre && offset < event.during ? "buildup" : offset >= event.during && offset < event.during + event.post ? "after" : null;
      if (!phase) continue;
      const key = `${event.group}-${phase}`;
      const entry = found.get(key) ?? { group: event.group, phase, names: [] };
      entry.names.push(eventNames[event.id] ?? event.id);
      found.set(key, entry);
    }
    return [...found.values()];
  };

  // Every part but the weekday's, or null when the plan is needed and not known.
  const rest = dates.map((day, index): DayPart[] | null => {
    const promoted = planKnown ? ((plan![index] as number | null) ?? 0) >= PROMOTION_DISCOUNT : null;
    if (needsPlan && promoted === null) return null;
    const parts: DayPart[] = [];
    if (adjustments.month_cycle) parts.push({ key: "month", label: "Chu kỳ tháng", sub: MONTH_PHASES[monthPhaseOf(day)], value: adjustments.month_cycle[monthPhaseOf(day)] });
    if (adjustments.promotion !== undefined && promoted) parts.push({ key: "promotion", label: "Khuyến mãi", sub: null, value: adjustments.promotion });
    for (const item of phasesOn(day)) {
      const value = adjustments.events?.[item.group]?.[item.phase];
      if (value !== undefined) parts.push({ key: `event-${item.group}-${item.phase}`, label: `${capital(GROUP_NAMES[item.group])} — ${PHASE_WORDS[item.phase]}`, sub: item.names.join(", "), value });
      const overlap = promoted ? adjustments.overlaps?.[item.group]?.[item.phase] : undefined;
      if (overlap !== undefined) parts.push({ key: `overlap-${item.group}-${item.phase}`, label: "Khuyến mãi trùng dịp lễ", sub: item.names.join(", "), value: overlap });
    }
    return parts;
  });
  const product = (parts: DayPart[]) => parts.reduce((value, part) => value * part.value, 1);

  // The weekday part of each day: as kept with the forecast, or else worked out by abc-ml's own rule (`weekday_multipliers`):
  // each whole week from the first day is rescaled by Σ base ÷ Σ (base × weekday), the base being the model's daily forecast
  // before the factors. That base is the forecast as served ÷ (level × the day's multiplier), exactly, since the service
  // multiplies nothing else in; the level is one number for every day, so it drops out. Nothing is fitted to the totals.
  const kept = details.weekdayMultipliers;
  const weekday = adjustments.weekday?.length === 7 ? adjustments.weekday : null;
  const served = detail.forecast.dailyRates;
  const servedOk = Array.isArray(served) && served.length >= HORIZON_DAYS && served.slice(0, HORIZON_DAYS).every((value) => typeof value === "number" && Number.isFinite(value) && value >= 0);
  const weekdayParts: Array<number | null> = dates.map(() => null);
  if (Array.isArray(kept) && kept.length >= HORIZON_DAYS && kept.slice(0, HORIZON_DAYS).every(positive)) {
    kept.slice(0, HORIZON_DAYS).forEach((value, index) => { weekdayParts[index] = value; });
  } else if (weekday && servedOk) {
    for (let start = 0; start + 7 <= HORIZON_DAYS; start += 7) {
      const week = Array.from({ length: 7 }, (_, step) => start + step);
      if (week.some((index) => totals[index] === null)) continue;
      const base = week.map((index) => served![index] / totals[index]!);
      const values = week.map((index) => weekday[weekdayOf(dates[index])]);
      const total = base.reduce((sum, value) => sum + value, 0);
      const weighted = base.reduce((sum, value, step) => sum + value * values[step], 0);
      const scale = total > 0 && weighted > 0 ? total / weighted : 1;
      week.forEach((index, step) => { weekdayParts[index] = scale * values[step]; });
    }
  } else if (!weekday) {
    dates.forEach((_, index) => { weekdayParts[index] = 1; });
  }

  const days = dates.map((date, index): DayFactor => {
    const total = totals[index];
    const others = rest[index];
    const weekdayPart = weekdayParts[index];
    if (total === null || others === null || weekdayPart === null) return { date, total, parts: null, limited: null };
    const parts: DayPart[] = weekday ? [{ key: "weekday", label: "Thứ trong tuần", sub: null, value: weekdayPart }, ...others] : others;
    const made = product(parts);
    if (!same(clamp(made), total) || !unique(parts, total)) return { date, total, parts: null, limited: null };
    const limited = made > LIMITS.max + SAME || made < LIMITS.min - SAME ? made : null;
    return { date, total, parts, limited };
  });

  const known = days.filter((day) => day.parts !== null);
  const unknownDays = days.length - known.length;
  const factors = keys.map((key) => {
    const applied = known.filter((day) => hits(key, day.parts!)).map((day) => day.date);
    const status: FactorStatus = !unknownDays
      ? (applied.length ? { state: "applied", days: applied } : { state: "none" })
      : (applied.length ? { state: "partial", days: applied } : { state: "unknown" });
    return { key, status };
  });
  return { kind: "model", days, factors, separated: unknownDays === 0 };
}

/** The level correction abc-ml multiplied this forecast by; null when that cannot be told. */
export function appliedScale(detail: ForecastDetail | null): number | null {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  if (!details) return null;
  const correction = details.correction;
  const sent = details.calibrationScale;
  // The scale the service reports it applied is the one in the forecast as served, whatever the decision kept beside it says.
  if (positive(sent)) return sent;
  // An older forecast: the backend sends the decision's scale only when it applies.
  if (!correction) return null;
  return correction.reason === "APPLIED" ? (positive(correction.scale) ? correction.scale : null) : 1;
}

/** The days as periods: "24–26/12, 31/12". */
export function daysText(days: string[], periodText: (from: string, to: string) => string): string {
  const runs: Array<[string, string]> = [];
  for (const day of days) {
    const last = runs[runs.length - 1];
    if (last && dayNumber(day) - dayNumber(last[1]) === 1) last[1] = day;
    else runs.push([day, day]);
  }
  return runs.map(([from, to]) => periodText(from, to)).join(", ");
}

/**
 * A share of a multiplier as the tab shows it, one decimal: "+8,5%", "−12%", "0%" when it is 1, "+<0,1%" when it rounds to
 * nothing. `words` gives the full words for a screen reader or a sentence: "Tăng 8,5%", "Giảm dưới 0,1%", "Không đổi".
 */
export function shareText(value: number, words = false): string {
  const gap = (value - 1) * 100;
  if (Math.abs(value - 1) <= SAME) return words ? "Không đổi" : "0%";
  const up = gap > 0;
  const figure = Math.abs(gap) < 0.05 ? null : Math.abs(gap).toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  if (words) return `${up ? "Tăng" : "Giảm"} ${figure === null ? "dưới 0,1" : figure}%`;
  return `${up ? "+" : "−"}${figure === null ? "<0,1" : figure}%`;
}

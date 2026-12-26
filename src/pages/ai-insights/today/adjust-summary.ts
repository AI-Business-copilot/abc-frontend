import type { EventGroup, ForecastAdjustments, ForecastCorrection, ForecastDetail, PastDecision } from "@/api/ai-insights";
import type { FactorRow, FactorState } from "../replenishment/forecast-factors";
import { addDays } from "../charts/chart-utils";
import { periodText } from "./demand-table";
import { LEVEL_RULE } from "./level-correction";
import { effectText, forecastFactors, type FactorCard } from "./forecast-summary";

/**
 * The tab "Điều chỉnh theo cửa hàng": what the shop's own history changed in this forecast, apart from what the model
 * itself reads from the plan (promotions, events, closed days, price), which stays in the forecast tab.
 */

/** The cards of the level correction and of the shop's factors: they belong to the adjustment tab, not to the model. */
const SHOP_KEYS = new Set(["correction", "shop"]);

export interface FactorSplit {
  /** What the model reads from the plan. */
  model: FactorCard[];
  /** What the shop's own history adjusted. */
  shop: FactorCard[];
  /** The forecast tab's one line pointing to the adjustment tab; null when nothing was adjusted. */
  shopLine: string | null;
}

/** Both adjustments together, as one share: they multiply. Null when one of them has no share. */
function combined(cards: FactorCard[]): number | null {
  if (!cards.length || cards.some((card) => card.effect === null)) return null;
  return cards.reduce((product, card) => product * (1 + (card.effect as number)), 1) - 1;
}

export function splitFactorCards(cards: FactorCard[]): FactorSplit {
  const model = cards.filter((card) => !SHOP_KEYS.has(card.key));
  const shop = cards.filter((card) => SHOP_KEYS.has(card.key));
  return { model, shop, shopLine: shopLineOf(shop) };
}

/**
 * The forecast tab's line on the forecast's adjustments, the two kinds named: the level correction ("Tự điều chỉnh mức bán")
 * and the shop's factors ("Yếu tố của cửa hàng"), and that the level is not corrected when only the factors are.
 */
function shopLineOf(shop: FactorCard[]): string | null {
  if (!shop.length) return null;
  const level = shop.some((card) => card.key === "correction");
  const factors = shop.some((card) => card.key === "shop");
  const effect = combined(shop);
  // Below half a percent the share would read "−0%".
  const tiny = effect !== null && Math.abs(effect) < 0.005;
  if (level && factors) {
    if (tiny) return "Dự báo được tự điều chỉnh mức bán và điều chỉnh theo các yếu tố của cửa hàng, nhưng tổng số lượng dự kiến bán thay đổi không đáng kể (dưới 1%).";
    return `Dự báo được tự điều chỉnh mức bán và điều chỉnh theo các yếu tố của cửa hàng${effect === null ? "" : `, tổng cộng **${effectText(effect)}**`}.`;
  }
  if (level) return `Dự báo được tự điều chỉnh mức bán${effect === null ? "" : ` **${effectText(effect)}**`}.`;
  if (tiny) return "Dự báo được điều chỉnh theo các yếu tố của cửa hàng, nhưng tổng số lượng dự kiến bán thay đổi không đáng kể (dưới 1%). Chưa áp dụng tự điều chỉnh mức bán.";
  return `Dự báo được điều chỉnh theo các yếu tố của cửa hàng${effect === null ? "" : ` **${effectText(effect)}**`}. Chưa áp dụng tự điều chỉnh mức bán.`;
}

const GROUP_NAMES: Record<EventGroup, string> = { tet: "dịp Tết", gift: "dịp tặng quà", shopping_day: "ngày hội mua sắm", school: "mùa tựu trường" };

/** The shop's factors this product can be adjusted by, in words: "thứ trong tuần", "trước và trong ngày hội mua sắm"… */
export function adjustmentNames(adjustments: ForecastAdjustments | undefined): string[] {
  if (!adjustments) return [];
  const names: string[] = [];
  if (adjustments.weekday) names.push("thứ trong tuần");
  if (adjustments.month_cycle) names.push("chu kỳ trong tháng");
  if (adjustments.promotion !== undefined) names.push("ngày khuyến mãi");
  const when = (entry: { buildup?: number; after?: number } | undefined) => {
    const buildup = entry?.buildup !== undefined, after = entry?.after !== undefined;
    return buildup && after ? "trước, trong và sau" : buildup ? "trước và trong" : after ? "sau" : null;
  };
  for (const [group, entry] of Object.entries(adjustments.events ?? {}) as Array<[EventGroup, { buildup?: number; after?: number }]>) {
    const phase = when(entry);
    if (phase) names.push(`${phase} ${GROUP_NAMES[group]}`);
  }
  for (const [group, entry] of Object.entries(adjustments.overlaps ?? {}) as Array<[EventGroup, { buildup?: number; after?: number }]>) {
    if (when(entry)) names.push(`khuyến mãi trùng ${GROUP_NAMES[group]}`);
  }
  return names;
}

export interface AdjustView {
  /** The first sentence of the tab. */
  lead: string;
  /** The adjustments in use, as cards; `flat` when one moves the days but not the total. */
  cards: Array<FactorCard & { flat?: boolean }>;
  /** Whether each of the two kinds of adjustment is in use for the next 28 days, the shop's factors by name. */
  status: AdjustStatus | null;
}

export interface AdjustStatus { level: boolean; shop: string[] }

/** The shop's factors that move one of the next 28 days, short: "thứ trong tuần", "dịp tặng quà"… */
function shortKinds(applied: Record<string, string> | null): string[] {
  if (!applied) return [];
  const on = (key: string) => applied[key] !== undefined && applied[key] !== NO_DAYS;
  const kinds: string[] = [];
  if (on("WEEKDAY")) kinds.push("thứ trong tuần");
  if (on("MONTH_CYCLE")) kinds.push("chu kỳ tháng");
  if (on("PROMOTION")) kinds.push("khuyến mãi");
  for (const group of Object.keys(GROUP_NAMES) as EventGroup[]) {
    if (on(`EVENT-${group}-BUILDUP`) || on(`EVENT-${group}-AFTER`)) kinds.push(GROUP_NAMES[group]);
    if (on(`PROMO_EVENT-${group}-BUILDUP`) || on(`PROMO_EVENT-${group}-AFTER`)) kinds.push(`khuyến mãi trùng ${GROUP_NAMES[group]}`);
  }
  return kinds;
}

/** The tab's first line, its parts: "Tự điều chỉnh mức bán: Chưa áp dụng · Yếu tố của cửa hàng: Đang áp dụng (dịp tặng quà)". */
export function adjustStatus(detail: ForecastDetail | null): AdjustStatus | null {
  if (!detail || detail.status !== "OK") return null;
  return { level: detail.forecast.details?.correction?.reason === "APPLIED", shop: shortKinds(appliedDays(detail)) };
}

/** The next 28 days' total with the shop's factors and without them (each day's forecast over its multiplier); null without the days. */
function factorSums(detail: ForecastDetail): { with: number; without: number } | null {
  const daily = detail.forecast.dailyRates?.slice(0, DAYS);
  const multipliers = detail.forecast.details?.factorMultipliers?.slice(0, DAYS);
  if (!daily || !multipliers || daily.length !== multipliers.length || multipliers.some((value) => !(value > 0))) return null;
  return { with: daily.reduce((sum, value) => sum + value, 0), without: daily.reduce((sum, value, index) => sum + value / multipliers[index], 0) };
}

/** Below this the 28 days' total reads as unchanged. */
const SMALL_TOTAL = 0.01;

/** The applied-day keys of `appliedDays`, in words for the card of the shop's factors. */
function appliedKinds(applied: Record<string, string> | null): string[] {
  if (!applied) return [];
  const kinds: string[] = [];
  const on = (key: string) => applied[key] !== undefined && applied[key] !== NO_DAYS;
  if (on("WEEKDAY")) kinds.push("thói quen mua hàng vào từng thứ trong tuần");
  if (on("MONTH_CYCLE")) kinds.push("chu kỳ đầu, giữa và cuối tháng");
  if (on("PROMOTION")) kinds.push("ngày khuyến mãi");
  for (const group of Object.keys(GROUP_NAMES) as EventGroup[]) {
    if (on(`EVENT-${group}-BUILDUP`)) kinds.push(`trước và trong ${GROUP_NAMES[group]}`);
    if (on(`EVENT-${group}-AFTER`)) kinds.push(`sau ${GROUP_NAMES[group]}`);
    if (on(`PROMO_EVENT-${group}-BUILDUP`) || on(`PROMO_EVENT-${group}-AFTER`)) kinds.push(`khuyến mãi trùng ${GROUP_NAMES[group]}`);
  }
  return kinds;
}

/**
 * Layer 1 of the adjustment tab: whether the shop's history changed this forecast and by how much in total, the shop's
 * factors that really move one of the next 28 days (a factor in use with no day to apply to is not named), and why the
 * product's own level was or was not corrected.
 */
export function adjustView(detail: ForecastDetail | null, unit = ""): AdjustView {
  if (!detail || detail.status !== "OK") return { lead: "Chưa có dự báo nên chưa có điều chỉnh nào.", cards: [], status: null };
  const details = detail.forecast.details;
  const status = adjustStatus(detail);
  const kinds = appliedKinds(appliedDays(detail));
  const shop = splitFactorCards(forecastFactors(detail).cards).shop.map((card) => {
    if (card.key !== "shop") return card;
    const tiny = card.effect !== null && Math.abs(card.effect) < SMALL_TOTAL;
    const points = [kinds.length ? `Dự báo đã được điều chỉnh theo ${kinds.join(", ")}.` : "Dự báo đã được điều chỉnh theo đặc điểm bán hàng ghi nhận tại cửa hàng."];
    if (tiny) {
      // Days up and days down cancel out: said with the 28 days' totals without and with these factors, and where each day's is.
      const sums = factorSums(detail);
      const amount = (value: number) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}${unit ? ` ${unit}` : ""}`;
      // Weekdays alone share each week out, so the total does not move; other factors may move it a little.
      const same = sums !== null && amount(sums.with) === amount(sums.without);
      const change = same ? "không đổi" : "gần như không đổi";
      points.push(sums
        ? `Có ngày được tăng, có ngày được giảm so với dự báo gốc, nên tổng dự báo 28 ngày tới ${change}: ${amount(sums.without)} trước và ${amount(sums.with)} sau khi điều chỉnh theo yếu tố này.`
        : `Có ngày được tăng, có ngày được giảm so với dự báo gốc, nên tổng dự báo 28 ngày tới ${change}.`);
      if (appliedWeekdays(detail).length) points.push("Mức tăng, giảm của từng thứ xem ở bảng \"Điều chỉnh theo thứ trong tuần\" bên dưới.");
    }
    else if (card.effect === null) points.push("Chưa xác định được mức ảnh hưởng riêng của yếu tố này.");
    return { ...card, effect: tiny ? null : card.effect, flat: tiny, points };
  });
  const totals = adjustTotals(detail);
  const effect = totals && totals.model > 0 ? totals.served / totals.model - 1 : combined(shop);
  if (shop.length) {
    const lead = effect === null
      ? "Dự báo này đã được điều chỉnh theo những gì hệ thống học được từ cửa hàng."
      : Math.abs(effect) < SMALL_TOTAL
        ? "Dự báo đã được điều chỉnh theo đặc điểm bán hàng của cửa hàng, nhưng tổng số lượng dự kiến bán gần như không thay đổi (chênh lệch dưới 1%)."
        : `Tổng số lượng dự kiến bán trong 28 ngày tới được điều chỉnh **${effect > 0 ? "tăng" : "giảm"} ${Math.round(Math.abs(effect) * 100)}%** so với dự báo gốc.`;
    return { lead, cards: shop, status };
  }
  const kept = "Dự báo 28 ngày tới được giữ nguyên, không có điều chỉnh nào được áp dụng trong kỳ này.";
  const names = adjustmentNames(details?.adjustments);
  if (names.length) {
    return { lead: `${kept} Có ${names.length} điều chỉnh đã đủ điều kiện sử dụng (${names.join(", ")}), nhưng không có ngày nào phù hợp để áp dụng trong 28 ngày tới.`, cards: [], status };
  }
  if (details && details.selectionReason !== "MODEL") {
    return { lead: "Mặt hàng này đang dùng cách dự báo đơn giản theo số bán gần đây, nên chưa áp các điều chỉnh theo thứ, khuyến mãi hay dịp lễ.", cards: [], status };
  }
  return { lead: kept, cards: [], status };
}

type CountedState = FactorState | "CHECK";
const STATE_ORDER: CountedState[] = ["IN_USE", "NO_CHANGE", "NOT_HELPFUL", "CHECK", "WAITING"];
const STATE_WORDS: Record<CountedState, string> = {
  IN_USE: "đang dùng", NO_CHANGE: "không cần chỉnh", NOT_HELPFUL: "chưa dùng", CHECK: "đang chờ kiểm chứng", WAITING: "đang chờ dữ liệu",
};
const countedState = (row: FactorRow): CountedState => (row.state === "WAITING" && row.waitingFor === "CHECK" ? "CHECK" : row.state);

/** The factors the system keeps track of, counted by state: "Hệ thống theo dõi 9 điều chỉnh: 2 đang dùng, …". */
export function factorCountLine(rows: FactorRow[]): string | null {
  if (!rows.length) return null;
  const parts = STATE_ORDER.flatMap((state) => {
    const count = rows.filter((row) => countedState(row) === state).length;
    return count ? [state === "IN_USE" ? `**${count} ${STATE_WORDS[state]}**` : `${count} ${STATE_WORDS[state]}`] : [];
  });
  return `Hệ thống đang theo dõi ${rows.length} mục điều chỉnh: ${parts.join(", ")}.`;
}

/* ------------------------------------------------------------------ before and after */

const DAYS = 28;
const moved = (value: number) => Math.abs(value - 1) > 0.005;

/** The level correction the forecast was multiplied by; 1 when none. */
const levelScale = (detail: ForecastDetail) => {
  const correction = detail.forecast.details?.correction;
  return correction?.reason === "APPLIED" && correction.scale > 0 ? correction.scale : 1;
};

export interface AdjustTotals { model: number; served: number; days: number }

/**
 * The next 28 days as the model gave them and as served after the shop's adjustments. The served day is the model's day times
 * the level correction times the day's multiplier of the shop's factors, so the model's is found by dividing them out. Null
 * when nothing was adjusted or the days cannot be read.
 */
export function adjustTotals(detail: ForecastDetail | null): AdjustTotals | null {
  if (!detail || detail.status !== "OK") return null;
  const daily = detail.forecast.dailyRates?.slice(0, DAYS);
  if (!daily || daily.length < DAYS) return null;
  const multipliers = detail.forecast.details?.factorMultipliers?.slice(0, DAYS);
  const usable = multipliers && multipliers.length === DAYS && multipliers.every((value) => value > 0) ? multipliers : null;
  const scale = levelScale(detail);
  if (scale === 1 && !usable?.some(moved)) return null;
  const served = daily.reduce((sum, value) => sum + value, 0);
  const model = daily.reduce((sum, value, index) => sum + value / scale / (usable?.[index] ?? 1), 0);
  return Math.abs(served - model) < 0.05 ? null : { model, served, days: DAYS };
}

/** The model's and the served totals: "Dự báo gốc: 16 cái. Sau điều chỉnh: 18 cái. Chênh lệch: +2 cái (+12%)." */
export function totalsLine(totals: AdjustTotals, unit: string): string {
  const fmt = (value: number) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ${unit}`;
  const gap = totals.served - totals.model;
  const ratio = totals.model > 0 ? gap / totals.model : null;
  const change = ratio === null ? "" : Math.abs(ratio) < SMALL_TOTAL ? " Chênh lệch dưới 1%."
    : ` Chênh lệch: ${gap > 0 ? "+" : "−"}${fmt(Math.abs(gap))} (${effectText(ratio)}).`;
  return `Dự báo gốc ${totals.days} ngày tới: **${fmt(totals.model)}**. Sau điều chỉnh: **${fmt(totals.served)}**.${change}`;
}

/* ------------------------------------------------------------------ the days each factor moves */

/**
 * The days around each event its factors apply to, as abc-backend `EVENT_SPECS` sets them: `pre` days before it through its
 * `during` days are its build-up, the `post` days after are its after-phase.
 */
const EVENT_WINDOWS: Record<string, { group: EventGroup; pre: number; during: number; post: number }> = {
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

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;
const weekdayOf = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
const monthPhaseOf = (day: string) => { const date = Number(day.slice(8, 10)); return date <= 10 ? 0 : date <= 20 ? 1 : 2; };
type Phase = "buildup" | "after";

/** The days as periods: "24–26/12, 31/12". */
function daysText(days: string[]): string {
  const runs: Array<[string, string]> = [];
  for (const day of days) {
    const last = runs[runs.length - 1];
    if (last && dayNumber(day) - dayNumber(last[1]) === 1) last[1] = day;
    else runs.push([day, day]);
  }
  return runs.map(([from, to]) => periodText(from, to)).join(", ");
}

export const NO_DAYS = "Không có ngày phù hợp trong kỳ này";
const countText = (days: string[]) => (days.length >= DAYS ? `Cả ${DAYS} ngày` : days.length ? `${days.length} ngày: ${daysText(days)}` : NO_DAYS);

/**
 * Whether each adjustment moves this product's next 28 days, by the row keys of the factor table: "Cả 28 ngày", "3 ngày:
 * 24–26/12", "Không có ngày nào". A factor in use is not always one that applies: a promotion factor moves only promotion
 * days, an event factor only the days around the event. Promotion days are read off the days' multipliers: a day the
 * weekday, month and event factors do not account for. Null for a product forecast another way, or without the days.
 */
export function appliedDays(detail: ForecastDetail | null): Record<string, string> | null {
  if (!detail || detail.status !== "OK" || !detail.asOf) return null;
  const details = detail.forecast.details;
  if (!details || details.selectionReason !== "MODEL") return null;
  const adjustments = details.adjustments ?? {};
  const multipliers = details.factorMultipliers?.slice(0, DAYS);
  const days = Array.from({ length: DAYS }, (_, index) => addDays(detail.asOf!, index + 1));
  const result: Record<string, string> = {};
  if (levelScale(detail) !== 1) result.LEVEL = countText(days);
  if (adjustments.weekday?.some(moved)) result.WEEKDAY = countText(days.filter((day) => moved(adjustments.weekday![weekdayOf(day)])));
  if (adjustments.month_cycle?.some(moved)) result.MONTH_CYCLE = countText(days.filter((day) => moved(adjustments.month_cycle![monthPhaseOf(day)])));

  const events = details.events.flatMap((event) => (EVENT_WINDOWS[event.id] && event.date ? [{ ...EVENT_WINDOWS[event.id], at: dayNumber(event.date) }] : []));
  const phasesOn = (day: string) => events.flatMap((event): Array<{ group: EventGroup; phase: Phase }> => {
    const offset = dayNumber(day) - event.at;
    if (offset >= -event.pre && offset < event.during) return [{ group: event.group, phase: "buildup" }];
    if (offset >= event.during && offset < event.during + event.post) return [{ group: event.group, phase: "after" }];
    return [];
  });
  for (const [group, entry] of Object.entries(adjustments.events ?? {}) as Array<[EventGroup, { buildup?: number; after?: number }]>) {
    for (const phase of ["buildup", "after"] as const) {
      if (entry[phase] === undefined) continue;
      result[`EVENT-${group}-${phase === "buildup" ? "BUILDUP" : "AFTER"}`] = countText(days.filter((day) => phasesOn(day).some((item) => item.group === group && item.phase === phase)));
    }
  }

  // A promotion day: the served multiplier is not what the weekday, month and event factors make on their own.
  const promoted = multipliers?.length === DAYS ? days.filter((day, index) => {
    let plain = (adjustments.weekday?.[weekdayOf(day)] ?? 1) * (adjustments.month_cycle?.[monthPhaseOf(day)] ?? 1);
    for (const item of phasesOn(day)) plain *= adjustments.events?.[item.group]?.[item.phase] ?? 1;
    return Math.abs(multipliers[index] - Math.min(2, Math.max(0.5, plain))) > 0.005;
  }) : null;
  if (adjustments.promotion !== undefined) result.PROMOTION = promoted ? countText(promoted) : "Chưa xác định";
  for (const [group, entry] of Object.entries(adjustments.overlaps ?? {}) as Array<[EventGroup, { buildup?: number; after?: number }]>) {
    for (const phase of ["buildup", "after"] as const) {
      if (entry[phase] === undefined) continue;
      result[`PROMO_EVENT-${group}-${phase === "buildup" ? "BUILDUP" : "AFTER"}`] = promoted
        ? countText(promoted.filter((day) => phasesOn(day).some((item) => item.group === group && item.phase === phase)))
        : "Chưa xác định";
    }
  }
  for (const stratum of ["ORDINARY", "SPECIAL"] as const) result[`INTERVAL-${stratum}`] = "Chỉ đổi khoảng có thể bán";
  return result;
}

/** One past scored week with the forecast before and after the shop's adjustments of that time. */
export interface AdjustWeek {
  from: string; to: string; days: number; actual: number;
  /** The method in use alone: the AI model, or the 28-day mean. */
  base: number;
  /** The forecast as served that week: the base with the level correction and the shop's factors of that time. */
  served: number;
  /** The level correction that week, 1 when it was not applied; null when that decision is unknown. */
  scale: number | null;
  /** What the shop's factors changed beyond the level, as a share; null when it cannot be told apart. */
  shop: number | null;
  adjusted: boolean;
  /** The level decision that week's forecast got, with what it was read from when known; null when unknown. */
  decision: PastDecision | null;
}

/** Below this the before and after forecasts of a week read as the same. */
const SAME_WEEK = 0.01;

/**
 * The weeks the forecast was checked on, oldest first, with the forecast before and after the adjustments of each week's
 * time, so the owner sees how far it was off and from which week it was adjusted. Empty when the forecast as served was
 * not scored on every week (older forecasts).
 */
export function adjustWeeks(detail: ForecastDetail | null): AdjustWeek[] {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  const weeks = details?.backtest?.weeks;
  if (!details || !weeks?.length || !weeks.every((week) => typeof week.served === "number")) return [];
  const byModel = details.selectionReason === "MODEL";
  const past = details.correction?.past;
  return [...weeks].sort((a, b) => a.asOf.localeCompare(b.asOf)).map((week) => {
    const base = byModel ? week.model : week.mean28;
    const served = week.served!;
    const decision = past?.find((entry) => entry.asOf === week.asOf);
    const scale = decision ? (decision.reason === "APPLIED" ? decision.scale : 1) : null;
    const shop = scale !== null && base > 0 && byModel ? served / (base * scale) - 1 : null;
    const adjusted = base > 0 ? Math.abs(served / base - 1) >= SAME_WEEK : served > 0;
    return { from: addDays(week.asOf, 1), to: addDays(week.asOf, 7), days: week.days ?? 7, actual: week.actual, base, served, scale, shop, adjusted, decision: decision ?? null };
  });
}

const share = (value: number) => `${value > 0 ? "+" : "−"}${Math.round(Math.abs(value) * 100)}%`;

const times = (value: number) => `×${value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}`;
const levelMoved = (week: AdjustWeek) => week.scale !== null && week.scale !== 1;
const shopMoved = (week: AdjustWeek) => week.shop !== null && Math.abs(week.shop) >= SAME_WEEK;

/**
 * Where a week's change came from, one line each, under its total: "Tự điều chỉnh mức bán ×0,7", "Yếu tố của cửa hàng", both
 * (then with the shop's share), or "Chưa rõ nguồn điều chỉnh" when the week's level decision is not known. Empty when not adjusted.
 */
export function weekSources(week: AdjustWeek): string[] {
  if (!week.adjusted) return [];
  if (week.scale === null) return ["Chưa rõ nguồn điều chỉnh"];
  const lines: string[] = [];
  if (levelMoved(week)) lines.push(`Tự điều chỉnh mức bán ${times(week.scale)}`);
  if (shopMoved(week)) lines.push(lines.length ? `Yếu tố của cửa hàng ${share(week.shop!)}` : "Yếu tố của cửa hàng");
  return lines.length ? lines : ["Chưa rõ nguồn điều chỉnh"];
}

/**
 * The mark under a week's dates, oldest first at `index`: the level correction starting or stopping when both weeks' decisions
 * are known, else the forecast starting to be adjusted; the oldest week, adjusted, was so from before the weeks checked.
 */
export function weekMark(weeks: readonly AdjustWeek[], index: number): string | null {
  const week = weeks[index], before = weeks[index - 1];
  if (!before) return week.adjusted ? "Đã điều chỉnh từ trước" : null;
  if (before.scale !== null && week.scale !== null) {
    if (!levelMoved(before) && levelMoved(week)) return "Bắt đầu tự điều chỉnh mức bán";
    if (levelMoved(before) && !levelMoved(week)) return "Dừng tự điều chỉnh mức bán";
  }
  return !before.adjusted && week.adjusted ? "Bắt đầu điều chỉnh" : null;
}

/** A past decision as the level correction it was, when it carries what it was read from; null for older analyses. */
export function decisionCorrection(decision: PastDecision | null): ForecastCorrection | null {
  if (!decision || decision.weeks === undefined || decision.windows === undefined) return null;
  return { ...decision, windows: decision.windows, medianRatio: decision.medianRatio ?? null };
}

/** The sentences that open a week's basis: its level decision, then where the rest of its change came from. */
export function weekBasisLines(week: AdjustWeek): string[] {
  const decision = week.decision;
  if (!decision) return [];
  const gap = Math.round(Math.abs(decision.scale - 1) * 100);
  const level = {
    APPLIED: decision.scale > 1
      ? `Số bán trong các tuần trước liên tục cao hơn dự báo và đạt đủ điều kiện để điều chỉnh. Dự báo tuần này được tăng thêm ${gap}% (${times(decision.scale)}) theo mức bán của mặt hàng.`
      : `Số bán trong các tuần trước liên tục thấp hơn dự báo và đạt đủ điều kiện để điều chỉnh. Dự báo tuần này được giảm ${gap}% (${times(decision.scale)}) theo mức bán của mặt hàng.`,
    NOT_ENOUGH_WINDOWS: `Chưa có đủ ${LEVEL_RULE.minWeeks} tuần hợp lệ để đối chiếu số bán với dự báo, nên chưa tự điều chỉnh mức bán.`,
    INCONSISTENT: `Các tuần gần nhất chưa cùng bán cao hơn hoặc cùng bán thấp hơn dự báo trên ${Math.round(LEVEL_RULE.deviation * 100)}%, nên chưa tự điều chỉnh mức bán.`,
    WITHIN_NOISE: "Mức lệch khi tính chung các tuần vẫn nằm trong mức dao động thường gặp của lượng bán, nên chưa tự điều chỉnh mức bán.",
    SMALL_DEVIATION: `Mức cần điều chỉnh dưới ${Math.round(LEVEL_RULE.deadband * 100)}%, nên không tự điều chỉnh mức bán.`,
  }[decision.reason];
  const applied = decision.reason === "APPLIED";
  const source = applied
    ? (shopMoved(week) ? "Tuần này dự báo được điều chỉnh theo mức bán của mặt hàng và các yếu tố của cửa hàng." : null)
    : shopMoved(week) ? "Tuần này không áp dụng tự điều chỉnh mức bán. Phần thay đổi so với dự báo gốc đến từ các yếu tố của cửa hàng."
      : !week.adjusted ? "Tuần này không áp dụng tự điều chỉnh mức bán hay điều chỉnh theo các yếu tố của cửa hàng." : null;
  return source ? [level, source] : [level];
}

/** A week read for a decision, sold against the forecast before correction: "160% — Cao hơn 60%", "100% — Bằng dự báo". */
export function soldAgainstText(ratio: number | null): string {
  if (ratio === null) return "—";
  const gap = Math.round(Math.abs(ratio - 1) * 100);
  return `${Math.round(ratio * 100)}% — ${gap === 0 ? "Bằng dự báo" : `${ratio > 1 ? "Cao hơn" : "Thấp hơn"} ${gap}%`}`;
}

/** The share the forecasts were off by over the weeks, by units sold (WAPE); null without sales. */
function offShare(weeks: AdjustWeek[], pick: (week: AdjustWeek) => number): number | null {
  const sold = weeks.reduce((sum, week) => sum + week.actual, 0);
  return sold > 0 ? weeks.reduce((sum, week) => sum + Math.abs(pick(week) - week.actual), 0) / sold : null;
}

/** The lines above the weekly table: from which week the forecast was adjusted and whether that brought it closer. */
export function adjustWeeksLead(weeks: AdjustWeek[]): string[] {
  if (!weeks.length) return [];
  const first = weeks.find((week) => week.adjusted);
  const span = (week: AdjustWeek) => periodText(week.from, week.to);
  if (!first) return ["Không có điều chỉnh nào được áp dụng trong các tuần được kiểm tra."];
  const scored = weeks.filter((week) => week.adjusted);
  const fromFirst = weeks.slice(weeks.indexOf(first));
  // "From week X" only when every week since was adjusted; otherwise how many of them were.
  const since = scored.length === fromFirst.length ? "" : ` Từ đó, **${scored.length}/${fromFirst.length} tuần** có điều chỉnh; các tuần còn lại giữ dự báo gốc.`;
  // The level correction is named when it is what started; the change is then known to be its.
  const byLevel = levelMoved(first);
  const lines = [first === weeks[0]
    ? byLevel
      ? `Mặt hàng này đã được tự điều chỉnh mức bán từ trước khoảng thời gian kiểm tra.${since}`
      : `Dự báo đã được điều chỉnh từ trước tuần **${span(first)}**. Căn cứ điều chỉnh nằm ở các tuần trước đó.${since}`
    : byLevel
      ? `Hệ thống bắt đầu tự điều chỉnh mức bán của mặt hàng này từ tuần **${span(first)}**.${since}`
      : `Trong các tuần được kiểm tra, dự báo bắt đầu được điều chỉnh từ tuần **${span(first)}**.${since}`];
  const before = offShare(scored, (week) => week.base), after = offShare(scored, (week) => week.served);
  if (before !== null && after !== null) {
    const verdict = after < before - 0.005 ? "sát thực tế hơn" : after > before + 0.005 ? "lệch nhiều hơn" : "lệch như cũ";
    lines.push(`Trên ${scored.length} tuần có điều chỉnh, dự báo gốc lệch **${Math.round(before * 100)}%** so với số bán, sau điều chỉnh lệch **${Math.round(after * 100)}%**: ${verdict}.`);
  }
  return lines;
}

/** A checked week, short: "18–24/12" or "27/11–03/12"; the year is added only when the weeks span more than one. */
export function weekSpan(from: string, to: string, withYear = false): string {
  const [fy, fm, fd] = from.split("-");
  const [ty, tm, td] = to.split("-");
  const end = `${td}/${tm}${withYear ? `/${ty}` : ""}`;
  if (withYear && fy !== ty) return `${fd}/${fm}/${fy}–${end}`;
  return fm === tm ? `${fd}–${end}` : `${fd}/${fm}–${end}`;
}

/** Whether every week lies in one calendar year, so their dates can go without it. */
export function weeksInOneYear(weeks: ReadonlyArray<{ from: string; to: string }>): boolean {
  return new Set(weeks.flatMap((week) => [week.from.slice(0, 4), week.to.slice(0, 4)])).size <= 1;
}

/** How the forecast of a week stood against what sold, for the line under its value: "Cao hơn 5%", "Sát thực tế". */
export function weekGapText(predicted: number, actual: number | null): string {
  if (actual === null || actual <= 0) return "—";
  const ratio = (predicted - actual) / actual;
  if (Math.abs(ratio) < 0.03) return "Sát thực tế";
  return `${ratio > 0 ? "Cao hơn" : "Thấp hơn"} ${Math.round(Math.abs(ratio) * 100)}%`;
}

/** What the adjustments changed a week's forecast by, all together: "+21%", or "Không chỉnh". */
export function weekChangeText(week: AdjustWeek): string {
  return week.adjusted ? share(week.served / week.base - 1) : "Không chỉnh";
}

/* ------------------------------------------------------------------ layout of the tab */

const WEEKDAY_NAMES = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật"];

export interface WeekdayGroup { label: string; value: number; text: string }

/**
 * The shop's weekday factors as the owner reads them: weekdays side by side with the same multiplier (to two decimals) go
 * together, "Thứ Ba – Thứ Năm ×1,09 Tăng 9%". Empty when the factors move no weekday.
 */
export function weekdayGroups(weekday: readonly number[] | undefined): WeekdayGroup[] {
  if (!weekday || weekday.length !== 7 || !weekday.some(moved)) return [];
  const groups: Array<{ from: number; to: number; value: number }> = [];
  weekday.forEach((value, index) => {
    const last = groups[groups.length - 1];
    if (last && Math.round(last.value * 100) === Math.round(value * 100)) last.to = index;
    else groups.push({ from: index, to: index, value });
  });
  return groups.map(({ from, to, value }) => {
    const gap = Math.round(Math.abs(value - 1) * 100);
    return {
      label: from === to ? WEEKDAY_NAMES[from] : `${WEEKDAY_NAMES[from]} – ${WEEKDAY_NAMES[to]}`,
      value, text: gap === 0 ? "Không đổi" : `${value > 1 ? "Tăng" : "Giảm"} ${gap}%`,
    };
  });
}

/**
 * The weekday factors this forecast applies, when it is the model's and they move a day: as the service rescaled them for
 * this product so each week keeps its total (each weekday's mean over the 28 days), else the shop's own.
 */
export function appliedWeekdays(detail: ForecastDetail | null): WeekdayGroup[] {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  if (!details || details.selectionReason !== "MODEL") return [];
  const applied = details.weekdayMultipliers;
  if (applied?.length && detail!.asOf) {
    const sums = Array.from({ length: 7 }, () => ({ total: 0, days: 0 }));
    applied.forEach((value, index) => {
      const entry = sums[weekdayOf(addDays(detail!.asOf!, index + 1))];
      entry.total += value;
      entry.days += 1;
    });
    if (sums.every((entry) => entry.days > 0)) return weekdayGroups(sums.map((entry) => entry.total / entry.days));
  }
  return weekdayGroups(details.adjustments?.weekday);
}

/** How a day's multiplier is shaded in the calendar: up or down by 5% or more, or a small change. */
export function dayTone(value: number): "up" | "down" | "flat" {
  return value >= 1.05 ? "up" : value <= 0.95 ? "down" : "flat";
}

export interface FactorGroup { key: string; title: string; rows: FactorRow[]; summary: string }

const GROUPS: Array<{ key: string; title: string; has: (key: string) => boolean }> = [
  { key: "level", title: "Tự điều chỉnh mức bán", has: (key) => key === "LEVEL" },
  { key: "cycle", title: "Đặc điểm theo chu kỳ", has: (key) => key === "WEEKDAY" || key === "MONTH_CYCLE" },
  { key: "promotion", title: "Khuyến mãi", has: (key) => key === "PROMOTION" },
  { key: "event", title: "Dịp lễ", has: (key) => key.startsWith("EVENT-") },
  { key: "promo-event", title: "Khuyến mãi trong dịp lễ", has: (key) => key.startsWith("PROMO_EVENT-") },
  { key: "interval", title: "Khoảng dự báo", has: (key) => key.startsWith("INTERVAL-") },
];

/** A row's state as counted and filtered: a factor that only awaits its check is apart from one awaiting data. */
export const rowState = countedState;

/** The states in the order the tab counts them, with their names. */
export const COUNTED_STATES = STATE_ORDER.map((state) => ({ state, label: STATE_WORDS[state].charAt(0).toUpperCase() + STATE_WORDS[state].slice(1) }));

/** How many of the rows stand in each state, the empty states left out. */
export function stateCounts(rows: FactorRow[]): Array<{ state: CountedState; label: string; count: number }> {
  return COUNTED_STATES.map((entry) => ({ ...entry, count: rows.filter((row) => countedState(row) === entry.state).length })).filter((entry) => entry.count > 0);
}

/**
 * The factors by kind, each with a line that sums it up: its state when it holds one row, its states counted when more.
 * Kinds without a row are left out.
 */
export function factorGroups(rows: FactorRow[]): FactorGroup[] {
  return GROUPS.flatMap((group) => {
    const own = rows.filter((row) => group.has(row.key));
    if (!own.length) return [];
    const counts = stateCounts(own);
    const summary = own.length === 1 ? counts[0].label : counts.map((entry) => `${entry.count} ${STATE_WORDS[entry.state]}`).join(" · ");
    return [{ key: group.key, title: group.title, rows: own, summary }];
  });
}

/** Of the factors in use, the ones that move a day of this forecast's next 28: "Trong 2 điều chỉnh đang dùng, …". */
export function inUseLine(rows: FactorRow[], applied: Record<string, string> | null): string | null {
  const inUse = rows.filter((row) => row.state === "IN_USE" && !row.key.startsWith("INTERVAL-"));
  if (!inUse.length || !applied) return null;
  const moving = inUse.filter((row) => applied[row.key] !== undefined && applied[row.key] !== NO_DAYS);
  if (!moving.length) return `Trong ${inUse.length} điều chỉnh đang dùng, không có điều chỉnh nào áp dụng vào kỳ dự báo 28 ngày tới.`;
  const names = moving.map((row) => row.label.charAt(0).toLowerCase() + row.label.slice(1)).join(", ");
  return moving.length === inUse.length
    ? `Cả ${inUse.length} điều chỉnh đang dùng đều áp dụng vào kỳ dự báo 28 ngày tới: ${names}.`
    : `Trong ${inUse.length} điều chỉnh đang dùng, chỉ có ${moving.length} điều chỉnh áp dụng vào kỳ dự báo 28 ngày tới: ${names}.`;
}

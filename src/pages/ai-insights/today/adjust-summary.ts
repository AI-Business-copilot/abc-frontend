import type { EventGroup, ForecastAdjustments, ForecastDetail } from "@/api/ai-insights";
import { correctionSentence } from "../replenishment/forecast-check";
import type { FactorRow, FactorState } from "../replenishment/forecast-factors";
import { addDays } from "../charts/chart-utils";
import { periodText } from "./demand-table";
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
  const effect = combined(shop);
  const shopLine = !shop.length ? null
    : effect === null ? "Dự báo còn được điều chỉnh theo những gì hệ thống học được từ cửa hàng."
      // Below half a percent the share would read "−0%".
      : Math.abs(effect) < 0.005 ? "Hệ thống đã điều chỉnh dự báo theo đặc điểm bán hàng học được từ cửa hàng, nhưng tổng số lượng dự kiến bán thay đổi không đáng kể (dưới 1%)."
      : `Dự báo còn được điều chỉnh **${effectText(effect)}** theo những gì hệ thống học được từ cửa hàng.`;
  return { model, shop, shopLine };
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
  /** The adjustments in use, as cards. */
  cards: FactorCard[];
  /** Why the forecast's level was or was not corrected, when it was not already said in a card. */
  level: string | null;
}

/** Layer 1 of the adjustment tab: whether the shop's history changed this forecast, by how much, and if not, why not. */
export function adjustView(detail: ForecastDetail | null): AdjustView {
  if (!detail || detail.status !== "OK") return { lead: "Chưa có dự báo nên chưa có điều chỉnh nào.", cards: [], level: null };
  const details = detail.forecast.details;
  const shop = splitFactorCards(forecastFactors(detail).cards).shop;
  const correction = details?.correction;
  const level = correction?.reason === "APPLIED" ? null : correctionSentence(correction, correction?.windows ?? 0);
  const effect = combined(shop);
  if (shop.length) {
    return {
      lead: effect === null
        ? "Dự báo này đã được điều chỉnh theo những gì hệ thống học được từ cửa hàng."
        : `Dự báo 28 ngày tới đã được điều chỉnh **${effectText(effect)}** theo những gì hệ thống học được từ cửa hàng.`,
      cards: shop, level,
    };
  }
  const names = adjustmentNames(details?.adjustments);
  if (names.length) {
    return {
      lead: `Có **${names.length} điều chỉnh** dùng được cho mặt hàng này (${names.join(", ")}), nhưng trong 28 ngày tới chưa có ngày nào cần chỉnh nên dự báo giữ nguyên.`,
      cards: [], level,
    };
  }
  if (details && details.selectionReason !== "MODEL") {
    return { lead: "Mặt hàng này đang dùng cách dự báo đơn giản theo số bán gần đây, nên chưa áp các điều chỉnh theo thứ, khuyến mãi hay dịp lễ.", cards: [], level };
  }
  return { lead: "Dự báo này chưa được điều chỉnh: hệ thống chưa học được điều gì đủ chắc chắn từ cửa hàng để áp cho mặt hàng này.", cards: [], level };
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
  return `Hệ thống đang theo dõi ${rows.length} điều chỉnh: ${parts.join(", ")}.`;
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

/** How the model's and the served totals are said: "mô hình dự báo 16 cái, sau điều chỉnh 18 cái (+12%)". */
export function totalsLine(totals: AdjustTotals, unit: string): string {
  const fmt = (value: number) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ${unit}`;
  const share = totals.model > 0 ? ` (${effectText(totals.served / totals.model - 1)})` : "";
  return `${totals.days} ngày tới: mô hình dự báo **${fmt(totals.model)}**, sau điều chỉnh là **${fmt(totals.served)}**${share}.`;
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

const countText = (days: string[]) => (days.length >= DAYS ? `Cả ${DAYS} ngày` : days.length ? `${days.length} ngày: ${daysText(days)}` : "Không có ngày nào");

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
    return { from: addDays(week.asOf, 1), to: addDays(week.asOf, 7), days: week.days ?? 7, actual: week.actual, base, served, scale, shop, adjusted };
  });
}

const share = (value: number) => `${value > 0 ? "+" : "−"}${Math.round(Math.abs(value) * 100)}%`;

/** What was adjusted in one week, in words: "Mức bán ×1,15 · yếu tố cửa hàng +4%", or "Không điều chỉnh". */
export function weekAdjustText(week: AdjustWeek): string {
  if (!week.adjusted) return "Không điều chỉnh";
  const parts: string[] = [];
  if (week.scale !== null && week.scale !== 1) parts.push(`Mức bán ×${week.scale.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}`);
  if (week.shop !== null && Math.abs(week.shop) >= SAME_WEEK) parts.push(`yếu tố cửa hàng ${share(week.shop)}`);
  if (!parts.length || week.scale === null) return `Có, ${share(week.served / week.base - 1)}`;
  const text = parts.join(" · ");
  return text.charAt(0).toUpperCase() + text.slice(1);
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
  if (!first) return [`Trong ${weeks.length} tuần được kiểm chứng, dự báo **chưa được điều chỉnh tuần nào**: dự báo đang dùng chính là dự báo gốc.`];
  const scored = weeks.filter((week) => week.adjusted);
  const fromFirst = weeks.slice(weeks.indexOf(first));
  // "From week X" only when every week since was adjusted; otherwise how many of them were.
  const since = scored.length === fromFirst.length ? "" : ` Từ đó, **${scored.length}/${fromFirst.length} tuần** có điều chỉnh; các tuần còn lại giữ dự báo gốc.`;
  const lines = [first === weeks[0]
    ? `Ngay từ tuần đầu được kiểm chứng (**${span(first)}**), dự báo đã được điều chỉnh.${since}`
    : scored.length === fromFirst.length
      ? `Dự báo **bắt đầu được điều chỉnh từ tuần ${span(first)}**; các tuần trước đó dùng dự báo gốc.`
      : `Dự báo **được điều chỉnh lần đầu ở tuần ${span(first)}**; các tuần trước đó dùng dự báo gốc.${since}`];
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

/** What made up a week's change, when it had more than one part: "Mức bán ×1,2 · yếu tố cửa hàng −24%". */
export function weekChangeParts(week: AdjustWeek): string | null {
  if (!week.adjusted) return null;
  const text = weekAdjustText(week);
  // A single part says no more than the total beside it.
  return text.includes(" · ") ? text : null;
}

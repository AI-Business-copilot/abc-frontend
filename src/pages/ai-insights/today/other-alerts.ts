import type { InsightSeverity, InsightType, InventoryOutlookItem, InventorySignal } from "@/api/ai-insights";
import { shortDate } from "./describe-finding";
import { SEVERITY_ORDER, TYPE_LABELS } from "./labels";
import { qtyText } from "./stock-summary";

/**
 * "Cảnh báo khác của mặt hàng": the other open alerts of the same product, as one list by the kind of work, each saying
 * what it is, at most one fact that helps, and the way to it. The lot alerts are one entry when there are several.
 * Nothing here claims another alert is behind the stockout or turns it into advice on the order: a relation is said
 * only where the server itself recorded it (a sales drop flagged as possibly from days out of stock) or where the two
 * rules are known to read different figures (too much stock beside a suggestion to order).
 *
 * The outlook keeps a lot alert's reason, lot code, quantity and expiry as of the analysis; it does not send the lot's
 * handling (quarantined or not, what is left to do), its mark's day or its id. So a lot at its mark is said to be at its
 * mark, never to be quarantined or still to quarantine, and an expiry is never read as the mark.
 */

export type OtherAlertRow = {
  id: string;
  type: InsightType;
  /** What the alert is, e.g. "Lô hàng đã đến mốc xử lý", "Số lượng bán giảm 38,5%". */
  title: string;
  /** The figures behind it, each a short phrase; empty when the alert sends none that can be trusted. */
  facts: string[];
  /** One sentence the server's own record backs, said under the facts; null when there is none. */
  note: string | null;
  severity: InsightSeverity | null;
  /** Says whose alert the link opens, for a screen reader's list of links. */
  linkLabel: string;
};

/** Several current alerts of one kind (in practice the lots), opened in place; each keeps its own link. */
export type OtherAlertGroup = {
  key: string;
  type: InsightType;
  title: string;
  /** By the alerts' own reasons, e.g. "1 hết hạn · 2 cận hạn"; null when it would say nothing more than the title. */
  summary: string | null;
  /** The highest level among them, the group's own sign: not every one of them is at that level. */
  severity: InsightSeverity;
  rows: OtherAlertRow[];
};

export type OtherAlertEntry = { kind: "row"; row: OtherAlertRow } | { kind: "group"; group: OtherAlertGroup };

export type OtherAlerts = {
  /** Current entries, in order; `shown` of them are listed before "Xem thêm". */
  current: OtherAlertEntry[];
  shown: number;
  /** Alerts marked as old information: kept apart, one line each, with no figures and no level. */
  stale: OtherAlertRow[];
};

const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const pct = (value: number) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
const count = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const lower = (text: string) => text.toLocaleLowerCase("vi-VN");

/** The kinds of work the list knows, in this order among the same level; a kind not listed comes after them. */
const KNOWN: InsightType[] = ["EXPIRATION_RISK", "DECLINING_SALES", "OVERSTOCK", "SLOW_MOVING"];
const kindOrder = (type: InsightType) => { const index = KNOWN.indexOf(type); return index < 0 ? KNOWN.length : index; };

/** A lot alert's state, by the reason the alert itself recorded; the order is the order of the work. */
const LOT_STATES = [
  { codes: ["EXPIRED_IN_STOCK"], title: "Lô hàng đã hết hạn", short: "hết hạn" },
  { codes: ["UNSELLABLE_NEAR_EXPIRY"], title: "Lô hàng không thể bán", short: "không thể bán" },
  { codes: ["AT_HANDLING_MARK"], title: "Lô hàng đã đến mốc xử lý", short: "đến mốc xử lý" },
  { codes: ["DEMAND_BELOW_STOCK_BEFORE_EXPIRY", "NO_DEMAND_BEFORE_EXPIRY"], title: "Lô cận hạn", short: "cận hạn" },
];
const lotState = (reasonCode: string) => {
  const index = LOT_STATES.findIndex((state) => state.codes.includes(reasonCode));
  return index < 0 ? null : { index, ...LOT_STATES[index] };
};

/**
 * The way a lot is to be handled, only where the alert's suggestion is surely what is left to do: an expired lot is to be
 * scrapped (its handling's next step is always that), a lot at its mark that the supplier takes back goes back (the
 * suggestion follows the lot's own next step). "QUARANTINE" may be a step already done, a damaged lot may still go back,
 * and "PROMOTE" is one option among others: none of those is said.
 */
function lotAction(signal: InventorySignal): string | null {
  if (signal.reasonCode === "EXPIRED_IN_STOCK" && signal.suggestedAction === "PREPARE_SCRAP") return "Hướng xử lý: chuẩn bị hủy";
  if (signal.reasonCode === "AT_HANDLING_MARK" && signal.suggestedAction === "RETURN_TO_SUPPLIER") return "Hướng xử lý: trả nhà cung cấp";
  return null;
}

/** The days the data of the analysis runs to, or "gần đây" when it runs to yesterday. */
function periodLabel(days: number, dataAsOf: string | null, today: string): string {
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return !dataAsOf || dataAsOf.slice(0, 10) >= yesterday ? `${count(days)} ngày gần đây` : `${count(days)} ngày đến ${shortDate(dataAsOf)}`;
}

/** dd/mm, with the year only when the day is far enough from today that dd/mm alone could be read as another year's. */
const dayLabel = (day: string, today: string) =>
  Math.abs(Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) > 300 * 86_400_000 ? `${shortDate(day)}/${day.slice(0, 4)}` : shortDate(day);

export type RowOptions = {
  /** False when the opening already says this lot's quantity. */
  lotQty?: boolean;
  stale?: boolean;
  /** The alert being read is about ordering: too much stock is then said with the figures it reads. */
  orderContext?: boolean;
  /** The alert being read works from the forecast. */
  forecast?: boolean;
  /** What the other side is, when `orderContext`: the suggestion to order, or (without one) the alert being read. */
  against?: string;
};

/** One alert as its line. */
export function otherAlertRow(signal: InventorySignal, unit: string, today: string, options: RowOptions = {}): OtherAlertRow {
  const m = signal.metrics ?? {};
  const q = (value: number) => qtyText(value, unit);
  const lot = signal.lotNumber ?? (typeof m.lotNumber === "string" ? m.lotNumber : null);
  const base = { id: signal.id, type: signal.type, severity: options.stale ? null : signal.severity, note: null };
  if (options.stale) {
    // Old information: its name, its lot, and how far its data went when the day is known.
    const facts = [...(lot ? [`Lô ${lot}`] : []), ...(signal.dataAsOf ? [`Dữ liệu đến ${dayLabel(signal.dataAsOf.slice(0, 10), today)}`] : [])];
    const linkLabel = signal.type === "EXPIRATION_RISK" && lot ? `Đi đến cảnh báo lô ${lot}` : `Đi đến cảnh báo ${lower(TYPE_LABELS[signal.type])}`;
    return { ...base, title: TYPE_LABELS[signal.type], facts, linkLabel };
  }
  if (signal.type === "EXPIRATION_RISK") {
    const facts: string[] = [];
    if (lot) facts.push(`Lô ${lot}`);
    const expiry = signal.expirationDate ?? (typeof m.expirationDate === "string" ? m.expirationDate : null);
    if (expiry) facts.push(`Hạn dùng ${dayLabel(expiry.slice(0, 10), today)}`);
    const lotQty = num(m.lotQuantity);
    if (options.lotQty !== false && lotQty !== null) facts.push(`${q(lotQty)} trong lô theo cảnh báo`);
    const title = lotState(signal.reasonCode)?.title ?? TYPE_LABELS.EXPIRATION_RISK;
    return { ...base, title, facts, note: lotAction(signal), linkLabel: lot ? `Đi đến cảnh báo lô ${lot}` : `Đi đến cảnh báo ${lower(title)}` };
  }
  const linkLabel = `Đi đến cảnh báo ${lower(TYPE_LABELS[signal.type])}`;
  switch (signal.type) {
    case "DECLINING_SALES": {
      // The alert's own drop and the days it compares; the units of the two periods are on the alert itself.
      const drop = num(m.dropPct);
      const days = num(m.periodDays);
      const facts = days !== null && days > 0 ? [`${periodLabel(days, signal.dataAsOf, today)} so với ${count(days)} ngày trước đó`] : [];
      const note = signal.reasonCode === "DECLINE_POSSIBLY_STOCKOUT" ? "Số bán giảm có thể do có ngày hết hàng." : null;
      return { ...base, title: `${TYPE_LABELS.DECLINING_SALES}${drop === null ? "" : ` ${pct(drop)}`}`, facts, note, linkLabel };
    }
    case "SLOW_MOVING": {
      const days = num(m.daysWithoutSale);
      const sold = num(m.sold30);
      const facts = m.neverSold === true ? ["Chưa ghi nhận lần bán nào"]
        : days !== null && days > 0 ? [`${count(days)} ngày chưa ghi nhận số bán`]
          : sold !== null ? [`30 ngày gần nhất bán ${q(sold)}`] : [];
      return { ...base, title: TYPE_LABELS.SLOW_MOVING, facts, linkLabel };
    }
    case "OVERSTOCK": {
      // Only the excess, against the alert's own target; beside a suggestion to order, the figures each side reads.
      const excess = num(m.excessQty);
      const facts = excess === null ? [] : [`Dư khoảng ${q(excess)} so với mức tồn mục tiêu`];
      const note = options.orderContext
        ? `Cảnh báo này dựa trên tồn kho và mức bán 30 ngày gần đây; ${options.against ?? "đề xuất nhập"} dựa trên lượng có thể bán${options.forecast ? " và dự báo sắp tới" : ""}.`
        : null;
      return { ...base, title: TYPE_LABELS.OVERSTOCK, facts, note, linkLabel };
    }
    default:
      return { ...base, title: TYPE_LABELS[signal.type], facts: [], linkLabel };
  }
}

const rank = (severity: InsightSeverity) => SEVERITY_ORDER.indexOf(severity);
const lotRank = (signal: InventorySignal) => lotState(signal.reasonCode)?.index ?? LOT_STATES.length;
const byOrder = (a: InventorySignal, b: InventorySignal) =>
  rank(a.severity) - rank(b.severity)
  || kindOrder(a.type) - kindOrder(b.type)
  || lotRank(a) - lotRank(b)
  || (a.lotNumber ?? "").localeCompare(b.lotNumber ?? "") || a.id.localeCompare(b.id);

const URGENT = new Set<InsightSeverity>(["CRITICAL", "HIGH"]);
/** Up to this many entries show at once; past it, only the low and medium ones of kinds not known wait behind "Xem thêm". */
const SHOWN = 4;

/**
 * Several lot alerts as one group. One live lot alert is kept per lot of the product (the alert's fingerprint is
 * type:variant:lot item, and a lot has one item per product), so the current ones are as many lots, as long as each
 * names its lot; otherwise they are counted as alerts.
 */
function lotGroup(signals: InventorySignal[], rows: OtherAlertRow[]): OtherAlertGroup {
  const lots = signals.every((signal) => signal.lotNumber);
  const tally = new Map<string, number>();
  for (const signal of signals) {
    const label = lotState(signal.reasonCode)?.short ?? "cảnh báo khác";
    tally.set(label, (tally.get(label) ?? 0) + 1);
  }
  const order = [...LOT_STATES.map((state) => state.short), "cảnh báo khác"];
  const parts = [...tally].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([label, n]) => `${n} ${label}`);
  return {
    key: "EXPIRATION_RISK", type: "EXPIRATION_RISK",
    title: lots ? `${signals.length} lô có cảnh báo hạn dùng` : `${signals.length} cảnh báo hạn dùng`,
    summary: parts.join(" · "), severity: signals[0].severity, rows,
  };
}

export type OtherAlertsOptions = {
  /** The units the opening says are at their handling mark. */
  openingAtMark?: number;
  /** The type of the alert being read: an alert on the same matter (a low stock beside a stockout) is left out here. */
  skipType?: InsightType;
  /** The alert being read works from the forecast. */
  forecast?: boolean;
  /** Whether a suggestion to order stands beside the alert being read. */
  suggested?: boolean;
};

/** The alerts said elsewhere in the modal: the one being read and, beside a stockout, the low stock on the same matter. */
const sameMatter = (skipType: InsightType | undefined, type: InsightType) => skipType === "STOCKOUT_RISK" && type === "LOW_STOCK";

/**
 * The other alerts of the product, without the one being read; null when there is none left to list. A lot's quantity
 * is left out only when it is surely the opening's: the one lot alert at its mark, with that quantity.
 */
export function otherAlerts(signals: readonly InventorySignal[], skipId: string, unit: string, today: string, options: OtherAlertsOptions = {}): OtherAlerts | null {
  const { openingAtMark = 0, skipType, forecast = false, suggested = true } = options;
  const seen = new Set<string>([skipId]);
  const others = signals.filter((signal) => (seen.has(signal.id) || sameMatter(skipType, signal.type) ? false : (seen.add(signal.id), true)));
  if (!others.length) return null;
  const current = others.filter((signal) => signal.current).sort(byOrder);
  const stale = others.filter((signal) => !signal.current).sort(byOrder);
  const atMark = current.filter((signal) => signal.type === "EXPIRATION_RISK" && signal.reasonCode === "AT_HANDLING_MARK");
  const said = (signal: InventorySignal) => openingAtMark > 0 && atMark.length === 1 && atMark[0] === signal && num(signal.metrics?.lotQuantity) === openingAtMark;
  const orderContext = skipType === "STOCKOUT_RISK" || skipType === "LOW_STOCK";
  // Too much stock is set against what stands beside it: the suggestion, or without one the alert being read.
  const against = suggested ? "đề xuất nhập" : skipType === "LOW_STOCK" ? "cảnh báo sắp hết hàng" : "cảnh báo thiếu hàng";
  const row = (signal: InventorySignal) => otherAlertRow(signal, unit, today, { lotQty: !said(signal), orderContext, forecast, against });

  // One entry per kind: a kind with several current alerts is a group, the lots first among them.
  const byType = new Map<InsightType, InventorySignal[]>();
  for (const signal of current) byType.set(signal.type, [...(byType.get(signal.type) ?? []), signal]);
  const entries: OtherAlertEntry[] = [...byType].map(([type, list]) => {
    if (list.length === 1) return { kind: "row", row: row(list[0]) };
    const rows = list.map(row);
    return type === "EXPIRATION_RISK"
      ? { kind: "group", group: lotGroup(list, rows) }
      : { kind: "group", group: { key: type, type, title: `${list.length} cảnh báo ${lower(TYPE_LABELS[type])}`, summary: null, severity: list[0].severity, rows } };
  });
  const level = (entry: OtherAlertEntry) => (entry.kind === "row" ? entry.row.severity! : entry.group.severity);
  const type = (entry: OtherAlertEntry) => (entry.kind === "row" ? entry.row.type : entry.group.type);
  entries.sort((a, b) => rank(level(a)) - rank(level(b)) || kindOrder(type(a)) - kindOrder(type(b)));
  // Cao or Khẩn cấp entries of kinds not known always stay in sight; past one of them they are one group at their highest
  // level, each still with its own link, so the list cannot grow without end.
  const urgentOthers = entries.filter((entry) => !KNOWN.includes(type(entry)) && URGENT.has(level(entry)));
  if (urgentOthers.length > 1) {
    const rows = urgentOthers.flatMap((entry) => (entry.kind === "row" ? [entry.row] : entry.group.rows));
    const group: OtherAlertEntry = { kind: "group", group: {
      key: "OTHER_URGENT", type: type(urgentOthers[0]), title: `${rows.length} cảnh báo mức cao/khẩn cấp khác`,
      summary: [...new Set(rows.map((row) => row.title))].join(" · "), severity: level(urgentOthers[0]), rows,
    } };
    entries.splice(entries.indexOf(urgentOthers[0]), 1, group);
    for (const entry of urgentOthers.slice(1)) entries.splice(entries.indexOf(entry), 1);
  }
  // All at once when few; else the known kinds and every Cao or Khẩn cấp entry first, the rest behind one row.
  const first = entries.length <= SHOWN ? entries : [
    ...entries.filter((entry) => KNOWN.includes(type(entry)) || URGENT.has(level(entry))),
    ...entries.filter((entry) => !(KNOWN.includes(type(entry)) || URGENT.has(level(entry)))),
  ];
  const shown = entries.length <= SHOWN ? entries.length : first.filter((entry) => KNOWN.includes(type(entry)) || URGENT.has(level(entry))).length;
  return {
    current: first,
    shown,
    stale: stale.map((signal) => otherAlertRow(signal, unit, today, { stale: true })),
  };
}

/** What the block's open rows belong to: another alert, product or analysis starts them all closed again. */
export const otherAlertsKey = (findingId: string, item: InventoryOutlookItem) =>
  `${findingId}|${item.variantId}|${item.signals.map((signal) => `${signal.id}:${signal.lastDetectedAt}`).join(",")}`;

import type { InsightSeverity, InventorySignal } from "@/api/ai-insights";
import { shortDate } from "./describe-finding";
import { SEVERITY_ORDER, TYPE_LABELS } from "./labels";
import { qtyText } from "./stock-summary";

/**
 * "Cảnh báo khác của mặt hàng": the other open alerts of the same product, each as one short line that says what it is,
 * the one figure that matters, and the way to it. Nothing here claims the other alert is behind the stockout, and nothing
 * turns it into advice on the order: the line says what the alert says, from the fields the inventory outlook sends.
 *
 * The outlook keeps a lot alert's reason, stage, lot code, quantity and expiry as of the analysis; it does not send the
 * lot's handling (quarantined or not, what is left to do). So a lot at its mark is said to be at its mark, never to be
 * quarantined or still to quarantine.
 */

export type OtherAlertRow = {
  id: string;
  type: InventorySignal["type"];
  /** What the alert is, e.g. "Lô hàng đã đến mốc xử lý", "Số lượng bán giảm · 38,5%". */
  title: string;
  /** The figures behind it, each a short phrase; empty when the alert sends none that can be trusted. */
  facts: string[];
  severity: InsightSeverity | null;
  /** Says whose alert the link opens, for a screen reader's list of links. */
  linkLabel: string;
};

export type OtherAlerts = {
  /** Current alerts, in order; `shown` of them are listed before "Xem thêm". */
  current: OtherAlertRow[];
  shown: number;
  /** Alerts marked as old information: kept apart, with no figures. */
  stale: OtherAlertRow[];
};

const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const pct = (value: number) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
const count = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const lower = (text: string) => text.toLocaleLowerCase("vi-VN");

/** Lot alerts whose lot needs handling now come first among those of one level. */
const HANDLE_NOW = new Set(["EXPIRED_IN_STOCK", "UNSELLABLE_NEAR_EXPIRY", "AT_HANDLING_MARK"]);
const TYPE_ORDER: InventorySignal["type"][] = ["EXPIRATION_RISK", "DECLINING_SALES", "SLOW_MOVING", "OVERSTOCK", "LOW_STOCK", "STOCKOUT_RISK"];

/** The title of a lot alert, by what the alert itself recorded about the lot. */
function lotTitle(signal: InventorySignal): string {
  switch (signal.reasonCode) {
    case "EXPIRED_IN_STOCK": return "Lô hàng đã hết hạn";
    case "UNSELLABLE_NEAR_EXPIRY": return "Lô hàng không thể bán";
    case "AT_HANDLING_MARK": return "Lô hàng đã đến mốc xử lý";
    case "DEMAND_BELOW_STOCK_BEFORE_EXPIRY":
    case "NO_DEMAND_BEFORE_EXPIRY": return "Lô cận hạn";
    default: return TYPE_LABELS.EXPIRATION_RISK;
  }
}

/** The days of a sales comparison: "14 ngày gần đây" when the data of the analysis runs to yesterday, else up to its own day. */
function periodLabel(days: number, dataAsOf: string | null, today: string): string {
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return !dataAsOf || dataAsOf.slice(0, 10) >= yesterday ? `${count(days)} ngày gần đây` : `${count(days)} ngày đến ${shortDate(dataAsOf)}`;
}

/**
 * One alert as its line. A lot's quantity is said, with where it comes from, unless `lotQty` is false: the opening has
 * already said that same quantity.
 */
export function otherAlertRow(signal: InventorySignal, unit: string, today: string, options: { lotQty?: boolean; stale?: boolean } = {}): OtherAlertRow {
  const m = signal.metrics ?? {};
  const q = (value: number) => qtyText(value, unit);
  const lot = signal.lotNumber ?? (typeof m.lotNumber === "string" ? m.lotNumber : null);
  const base = { id: signal.id, type: signal.type, severity: options.stale ? null : signal.severity };
  if (signal.type === "EXPIRATION_RISK") {
    const facts: string[] = [];
    if (lot) facts.push(`Lô ${lot}`);
    if (!options.stale) {
      const expiry = signal.expirationDate ?? (typeof m.expirationDate === "string" ? m.expirationDate : null);
      if (signal.reasonCode === "EXPIRED_IN_STOCK" && expiry) facts.push(`Hạn dùng ${shortDate(expiry.slice(0, 10))}`);
      const lotQty = num(m.lotQuantity);
      if (options.lotQty !== false && lotQty !== null) facts.push(`${q(lotQty)} trong lô theo cảnh báo`);
    }
    return { ...base, title: options.stale ? TYPE_LABELS.EXPIRATION_RISK : lotTitle(signal), facts, linkLabel: lot ? `Đi đến cảnh báo lô ${lot}` : `Đi đến cảnh báo ${lower(TYPE_LABELS.EXPIRATION_RISK)}` };
  }
  const linkLabel = `Đi đến cảnh báo ${lower(TYPE_LABELS[signal.type])}`;
  if (options.stale) return { ...base, title: TYPE_LABELS[signal.type], facts: [], linkLabel };
  switch (signal.type) {
    case "DECLINING_SALES": {
      // The alert's own figures: its drop, its two periods. Nothing worked out again from rounded numbers.
      const drop = num(m.dropPct);
      const days = num(m.periodDays);
      const recent = num(m.recentUnits);
      const previous = num(m.previousUnits);
      const facts = days !== null && recent !== null && previous !== null
        ? [`${periodLabel(days, signal.dataAsOf, today)}: ${q(recent)}`, `${count(days)} ngày trước đó: ${q(previous)}`] : [];
      return { ...base, title: `${TYPE_LABELS.DECLINING_SALES}${drop === null ? "" : ` · ${pct(drop)}`}`, facts, linkLabel };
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
      // Only the excess: the alert's days of cover rest on its own stock, not the sellable stock of the stockout above.
      const excess = num(m.excessQty);
      const facts = excess === null ? [] : [`Dư khoảng ${q(excess)} so với mức tồn mục tiêu`];
      return { ...base, title: TYPE_LABELS.OVERSTOCK, facts, linkLabel };
    }
    default:
      return { ...base, title: TYPE_LABELS[signal.type], facts: [], linkLabel };
  }
}

const rank = (severity: InsightSeverity) => SEVERITY_ORDER.indexOf(severity);
const byOrder = (a: InventorySignal, b: InventorySignal) =>
  rank(a.severity) - rank(b.severity)
  || Number(!HANDLE_NOW.has(a.reasonCode)) - Number(!HANDLE_NOW.has(b.reasonCode))
  || TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type)
  || (a.lotNumber ?? "").localeCompare(b.lotNumber ?? "") || a.id.localeCompare(b.id);

/** Up to three lines show at first, and every Cao or Khẩn cấp one, however many. */
const SHOWN = 3;
const URGENT = new Set<InsightSeverity>(["CRITICAL", "HIGH"]);

/**
 * The other alerts of the product, without the one being read; null when there is none. `openingAtMark`: the units the
 * opening says are at their handling mark. A lot's quantity is left out only when it is surely that same figure: the one
 * lot alert at its mark, with that quantity.
 */
export function otherAlerts(signals: readonly InventorySignal[], skipId: string, unit: string, today: string, openingAtMark = 0): OtherAlerts | null {
  const seen = new Set<string>([skipId]);
  const others = signals.filter((signal) => (seen.has(signal.id) ? false : (seen.add(signal.id), true)));
  if (!others.length) return null;
  const current = others.filter((signal) => signal.current).sort(byOrder);
  const stale = others.filter((signal) => !signal.current).sort(byOrder);
  const lots = current.filter((signal) => signal.type === "EXPIRATION_RISK");
  const atMark = lots.filter((signal) => signal.reasonCode === "AT_HANDLING_MARK");
  const said = (signal: InventorySignal) => openingAtMark > 0 && atMark.length === 1 && atMark[0] === signal && num(signal.metrics?.lotQuantity) === openingAtMark;
  const urgent = current.filter((signal) => URGENT.has(signal.severity)).length;
  return {
    current: current.map((signal) => otherAlertRow(signal, unit, today, { lotQty: !said(signal) })),
    shown: Math.min(current.length, Math.max(SHOWN, urgent)),
    stale: stale.map((signal) => otherAlertRow(signal, unit, today, { stale: true })),
  };
}

import type { AlertHide, Insight, InsightGroup, InsightSeverity } from "@/api/ai-insights";
import { isHidden } from "../hide-utils";
import { GROUP_OF_TYPE } from "./labels";

/** Lower case without accents, so "ao" finds "Áo" and "dau" finds "Đầu". */
export const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLocaleLowerCase("vi");

export interface InsightFilter { group: InsightGroup | ""; severity: InsightSeverity | ""; search: string; showHidden: boolean }

/** The alerts that match the filters, in the order they came in. */
export function filterInsights(items: readonly Insight[], filter: InsightFilter, today: string): Insight[] {
  const needle = fold(filter.search.trim());
  return items.filter((item) =>
    (!filter.group || GROUP_OF_TYPE[item.type] === filter.group) &&
    (!filter.severity || item.severity === filter.severity) &&
    (filter.showHidden || !isHidden(item.hiddenUntil, today)) &&
    (!needle || fold(item.productName).includes(needle) || fold(item.sku).includes(needle)));
}

/** The server's order: not hidden first, then hidden, then the ones stock or orders already cover; by priority and recency. */
export function sortInsights(items: readonly Insight[], today: string): Insight[] {
  const rank = (item: Insight) => (item.supply?.state === "COVERED" ? 2 : isHidden(item.hiddenUntil, today) ? 1 : 0);
  return [...items].sort((a, b) => rank(a) - rank(b) || b.priorityScore - a.priorityScore || b.lastDetectedAt.localeCompare(a.lastDetectedAt));
}

/** Shows an alert as hidden straight away, before the server's next answer confirms it. */
export function withHide(items: readonly Insight[], hide: Pick<AlertHide, "id" | "variantId" | "group" | "lotItemId" | "hiddenUntil">, today: string): Insight[] {
  return sortInsights(items.map((item) =>
    item.variantId === hide.variantId && GROUP_OF_TYPE[item.type] === hide.group && (hide.group !== "expiry" || item.lotItemId === hide.lotItemId)
      ? { ...item, hiddenUntil: hide.hiddenUntil, hideId: hide.id } : item), today);
}

export function withoutHide(items: readonly Insight[], hideId: string, today: string): Insight[] {
  return sortInsights(items.map((item) => (item.hideId === hideId ? { ...item, hiddenUntil: null, hideId: null } : item)), today);
}

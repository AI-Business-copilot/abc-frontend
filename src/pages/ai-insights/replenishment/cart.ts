import type { ReplenishmentItem, ReplenishmentSupplierOption } from "@/api/ai-insights";
import { incomingOrders } from "./explain-replenishment";
import { isOrderable } from "../supply/supply-text";

/** Same rounding the server applies to a suggestion: at least the minimum, then up to a whole multiple. */
export function roundOrderQty(raw: number, minOrderQty: number, orderMultiple: number) {
  const needed = Math.max(Math.ceil(raw), Math.max(1, minOrderQty));
  const step = Math.max(1, orderMultiple);
  return Math.ceil(needed / step) * step;
}

export interface CartEntry { qty: number; supplier?: ReplenishmentSupplierOption }
export interface CartLine {
  item: ReplenishmentItem;
  qty: number;
  supplierId: string | null;
  supplierName: string | null;
  unitCost: number;
  amount: number;
  minOrderQty: number;
  orderMultiple: number;
  leadTimeDays: number | null;
  changedSupplier: boolean;
}
export interface SupplierGroup { supplierId: string | null; supplierName: string | null; lines: CartLine[]; total: number }

const num = (details: Record<string, unknown>, key: string) => (typeof details[key] === "number" ? (details[key] as number) : null);
const money = (value: number) => Math.round(value * 100) / 100;

export function cartLines(items: ReplenishmentItem[], picked: Record<string, CartEntry>): CartLine[] {
  return items.filter((item) => isOrderable(item) && item.id in picked).map((item) => {
    const entry = picked[item.id];
    const option = entry.supplier;
    const unitCost = option ? option.supplyPrice : item.unitCost;
    return {
      item,
      qty: entry.qty,
      supplierId: option ? option.supplierId : item.supplierId,
      supplierName: option ? option.supplierName : item.supplierName,
      unitCost,
      amount: money(entry.qty * unitCost),
      minOrderQty: option ? option.minOrderQty : num(item.details, "minOrderQty") ?? 1,
      orderMultiple: option ? option.orderMultiple : num(item.details, "orderMultiple") ?? 1,
      leadTimeDays: option ? option.leadTimeDays ?? num(item.details, "leadTimeDays") : num(item.details, "leadTimeDays"),
      changedSupplier: option !== undefined && option.supplierId !== item.supplierId,
    };
  });
}

export function groupBySupplier(lines: CartLine[]): SupplierGroup[] {
  const groups = new Map<string, SupplierGroup>();
  for (const line of lines) {
    const key = line.supplierId ?? "none";
    const group = groups.get(key) ?? { supplierId: line.supplierId, supplierName: line.supplierName, lines: [], total: 0 };
    group.lines.push(line);
    group.total = money(group.total + line.amount);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => Number(a.supplierId === null) - Number(b.supplierId === null) || (a.supplierName ?? "").localeCompare(b.supplierName ?? "", "vi"));
}

/** Quantity to start from when the owner switches supplier: the raw need rounded to that supplier's own terms. */
export function quantityForSupplier(item: ReplenishmentItem, option: ReplenishmentSupplierOption) {
  const raw = num(item.details, "rawNeed");
  return raw === null ? Math.max(item.suggestedQty, option.minOrderQty) : roundOrderQty(raw, option.minOrderQty, option.orderMultiple);
}

/** Soft warnings the owner should see before ordering; the server still has the final say. */
export function lineWarnings(line: CartLine): string[] {
  const warnings: string[] = [];
  if (line.supplierId === null) warnings.push("Chưa có nhà cung cấp");
  if (line.qty < line.minOrderQty) warnings.push(`Dưới mức đặt tối thiểu (${line.minOrderQty})`);
  else if (line.orderMultiple > 1 && line.qty % line.orderMultiple !== 0) warnings.push(`Không theo bội số đặt hàng (${line.orderMultiple})`);
  if (line.unitCost === 0) warnings.push("Giá nhập bằng 0");
  if (incomingOrders(line.item.details).some((po) => po.overdue)) warnings.push("Có đơn đang về đã quá hạn");
  return warnings;
}

/** True when a different supplier would reject the quantity (the server blocks these). */
export function violatesSupplierTerms(line: CartLine) {
  return line.changedSupplier && (line.qty < line.minOrderQty || line.qty % Math.max(1, line.orderMultiple) !== 0);
}

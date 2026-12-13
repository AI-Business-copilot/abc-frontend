import type { Order, ReceiptPayload, PurchaseUnits } from "@/api/purchases";
import { CATALOG_CHOICE, termsOf, type ReturnChoice } from "./return-choice";

export function formatMoneyInput(value: string) {
  if (!value) return "";
  const [whole, fraction] = value.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (fraction === undefined ? "" : `,${fraction}`);
}

export function parseMoneyInput(value: string): string | undefined {
  const plain = value.replace(/\./g, "").replace(/\s/g, "").replace(",", ".");
  if (!/^\d*(\.\d{0,2})?$/.test(plain)) return undefined;
  if (!plain) return "";
  const [whole, fraction] = plain.split(".");
  return (whole.replace(/^0+(?=\d)/, "") || "0") + (fraction === undefined ? "" : `.${fraction}`);
}

export function moneyInputError(value: string, min = "0", max?: string | number) {
  if (!value) return ""; // The required attribute handles empty input.
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return "Vui lòng nhập số tiền hợp lệ, tối đa 2 chữ số thập phân.";
  if (Number(value) < Number(min)) return `Số tiền phải từ ${formatMoneyInput(min)} đ trở lên.`;
  if (max !== undefined && Number(value) > Number(max)) return `Số tiền không được vượt quá ${formatMoneyInput(String(max))} đ.`;
  return "";
}

export function validateDeliveryDate(value: string, orderDate: string) {
  if (!value) throw new Error("Vui lòng chọn ngày giao dự kiến.");
  if (value < orderDate) throw new Error("Ngày giao dự kiến không được trước ngày đặt.");
  return value;
}

export function validateMoney(value: string, max = 1_000_000_000_000) {
  if (!/^\d+(\.\d{1,2})?$/.test(value) || Number(value) >= max) throw new Error("Số tiền phải không âm, tối đa 2 chữ số thập phân và trong giới hạn cho phép.");
  return value;
}
export function validateQty(value: string, allowZero = false) {
  if (!/^\d+$/.test(value) || !Number.isInteger(Number(value)) || Number(value) < (allowZero ? 0 : 1) || Number(value) > 2_147_483_647) throw new Error("Số lượng phải là số nguyên trong giới hạn cho phép.");
  return Number(value);
}
function cents(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}
function decimal(value: bigint) { return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`; }
export function rescalePurchasePrice(price: string, fromFactor: string, toFactor: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(price) || !/^\d+$/.test(fromFactor) || !/^\d+$/.test(toFactor)) return undefined;
  if ([fromFactor, toFactor].some(value => Number(value) < 1 || Number(value) > 2_147_483_647)) return undefined;
  const divisor = BigInt(fromFactor);
  return decimal((cents(price) * BigInt(toFactor) + divisor / 2n) / divisor);
}
export function total(lines: { qty: string; price: string; extraQty?: string; extraPrice?: string }[]) {
  let amount = 0n;
  for (const line of lines) {
    if (/^\d+(\.\d{1,2})?$/.test(line.price) && /^\d+$/.test(line.qty)) amount += cents(line.price) * BigInt(line.qty);
    if (/^\d+(\.\d{1,2})?$/.test(line.extraPrice ?? "") && /^\d+$/.test(line.extraQty ?? "")) amount += cents(line.extraPrice!) * BigInt(line.extraQty!);
  }
  return decimal(amount);
}
export function paymentDelta(previous: string, next: string, receiptTotal: string) {
  validateMoney(next, 1_000_000_000_000);
  const difference = cents(next) - cents(previous);
  if (difference <= 0n || cents(next) > cents(receiptTotal)) throw new Error("Tổng mới phải lớn hơn tổng đã trả và không vượt tiền hàng.");
  // Each actual cash transaction has a smaller database precision than receipt totals.
  const result = decimal(difference);
  validateMoney(result);
  return result;
}
export function paymentTotal(previous: string, amount: string, receiptTotal: string) {
  validateMoney(amount);
  if (cents(amount) <= 0n || cents(previous) + cents(amount) > cents(receiptTotal)) throw new Error("Số tiền trả lần này phải lớn hơn 0 và không vượt số tiền còn nợ.");
  return decimal(cents(previous) + cents(amount));
}
export type PurchaseUnitInput = { purchaseUnit?: string; unitsPerPurchase?: string; purchaseGroup?: string; extraQty?: string; extraPrice?: string };
export function purchaseUnitInput(item: PurchaseUnits): PurchaseUnitInput {
  return { purchaseUnit: item.purchaseUnit ?? undefined, unitsPerPurchase: item.unitsPerPurchase == null ? undefined : String(item.unitsPerPurchase), purchaseGroup: item.purchaseGroup ?? undefined, extraQty: item.extraQty == null ? undefined : String(item.extraQty), extraPrice: item.extraPrice ?? undefined };
}
export function convertPurchaseLine(line: { qty: string; price: string } & PurchaseUnitInput) {
  const extraQty = line.extraQty === undefined ? 0 : validateQty(line.extraQty, true);
  const qty = validateQty(line.qty, line.unitsPerPurchase !== undefined && extraQty > 0); const price = validateMoney(line.price);
  const group = line.purchaseGroup?.trim() || null;
  if (group && group.length > 100) throw new Error("Tên nhóm kiện tối đa 100 ký tự.");
  if (line.unitsPerPurchase === undefined) {
    if (extraQty) throw new Error("Hàng lẻ đi kèm chỉ dùng khi mua theo thùng/lô.");
    return { baseQty: qty, basePrice: price, purchaseGroup: group };
  }
  const unit = line.purchaseUnit?.trim();
  if (!unit || unit.length > 50) throw new Error("Nhập tên đơn vị mua, tối đa 50 ký tự.");
  const factor = validateQty(line.unitsPerPurchase);
  const baseQty = validateQty(String(qty * factor + extraQty));
  const divisor = BigInt(factor);
  const basePrice = decimal((cents(price) + divisor / 2n) / divisor);
  return { baseQty, basePrice, purchaseUnit: unit, purchaseQty: qty, unitsPerPurchase: factor, purchasePrice: price, purchaseGroup: group,
    ...(extraQty ? { extraQty, extraPrice: validateMoney(line.extraPrice ?? "") } : {}) };
}
/** `returns`: the near-expiry return terms of a lot line; left out or CATALOG, the supplier's catalog terms apply. */
export type CountLine = PurchaseUnitInput & { key: string; poItemId: string; qty: string; price: string; lot: string; expiration: string; manufacturing: string; returns?: ReturnChoice };
export function receiptLineLimits(remainingQty: number, lines: CountLine[], line: CountLine) {
  const quantity = (value?: string) => value && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : 0;
  const factor = (row: CountLine) => row.unitsPerPurchase === undefined ? 1 : quantity(row.unitsPerPurchase);
  const baseQty = (row: CountLine) => quantity(row.qty) * factor(row) + quantity(row.extraQty);
  const otherQty = lines.filter(row => row.poItemId === line.poItemId && row.key !== line.key).reduce((sum, row) => sum + baseQty(row), 0);
  const availableQty = Math.max(0, remainingQty - otherQty);
  const units = factor(line);
  const maxQty = units > 0 ? Math.max(0, Math.floor((availableQty - quantity(line.extraQty)) / units)) : 0;
  return { availableQty, baseQty: baseQty(line), maxQty, maxExtraQty: Math.max(0, availableQty - quantity(line.qty) * units) };
}

export function receiptDebt(amount: string, paid: string) {
  const payment = /^\d+(\.\d{0,2})?$/.test(paid) ? cents(paid) : 0n;
  const debt = cents(amount) - payment;
  return decimal(debt > 0n ? debt : 0n);
}

export function buildReceiptPayload(order: Order, receiptCode: string, paid: string, lines: CountLine[]): ReceiptPayload {
  const counts = new Map<string, number>();
  const selected = lines.flatMap(line => {
    const qty = validateQty(line.qty, true);
    const extraQty = line.extraQty === undefined ? 0 : validateQty(line.extraQty, true);
    if (extraQty && line.unitsPerPurchase === undefined) throw new Error("Hàng lẻ đi kèm cần dòng thùng/lô.");
    const { extraQty: _extraQty, extraPrice, ...main } = line;
    return [...(qty > 0 ? [main] : []), ...(extraQty > 0 ? [{ ...main, key: `${line.key}-loose`, qty: String(extraQty), price: extraPrice ?? "", purchaseUnit: undefined, unitsPerPurchase: undefined }] : [])];
  });
  if (!selected.length || selected.length > 500) throw new Error("Nhập số lượng thực nhận lớn hơn 0 cho ít nhất một dòng, tối đa 500 dòng.");
  const items = selected.map((line) => {
    const item = order.purchaseOrderItems.find((item) => item.id === line.poItemId);
    if (!item) throw new Error("Dòng nhận không thuộc đơn đặt mua.");
    const { baseQty: qty, basePrice: actualCost, ...units } = convertPurchaseLine(line);
    const counted = (counts.get(item.id) || 0) + qty; counts.set(item.id, counted);
    if (counted > item.remainingQty) throw new Error(`SKU ${item.variant.sku}: tổng số nhận vượt ${item.remainingQty} còn thiếu.`);
    if (item.variant.template.hasLotTracking && (!line.lot.trim() || !line.expiration)) throw new Error(`SKU ${item.variant.sku} cần số lô và hạn sử dụng.`);
    if (line.manufacturing && line.expiration && line.manufacturing > line.expiration) throw new Error("Ngày sản xuất không được sau hạn sử dụng.");
    return { poItemId: item.id, receivedQty: qty, actualCost, ...units, ...(item.variant.template.hasLotTracking ? { lotNumber: line.lot.trim(), expirationDate: line.expiration, ...(line.manufacturing ? { manufacturingDate: line.manufacturing } : {}), ...termsOf(line.returns ?? CATALOG_CHOICE, `SKU ${item.variant.sku}`) } : {}) };
  });
  const sum = total(selected);
  validateMoney(sum, 1_000_000_000_000); validateMoney(paid, 1_000_000_000_000);
  if (cents(paid) > cents(sum)) throw new Error("Tiền trả không được vượt tiền hàng thực nhận.");
  validateMoney(paid);
  return { receiptCode: receiptCode.trim(), paidAmount: paid, items };
}

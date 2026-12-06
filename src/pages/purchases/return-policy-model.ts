import type { ReturnCycle, ReturnPolicy, ReturnPolicyInput } from "@/api/purchases";

/**
 * A supplier's near-expiry return policy as the form edits it: every number is the text typed in. A row with no SKU is
 * the supplier's default for every product; a SKU row overrides it.
 */
export type PolicyDraft = {
  key: string;
  variant: { id: string; sku: string; productName: string } | null;
  returnable: "YES" | "NO";
  refundPct: string;
  minDaysLeft: string;
  maxDaysLeft: string;
  packSize: string;
  minOrderQty: string;
  maxReturnQty: string;
  returnCycle: "" | ReturnCycle;
  documentRef: string;
  note: string;
};

/** 7 and 14 days count back from today; a month or year is the calendar one. */
export const CYCLE_TEXT: Record<ReturnCycle, string> = { DAYS_7: "7 ngày", DAYS_14: "14 ngày", MONTH: "tháng", YEAR: "năm" };
export const MAX_DAYS_LEFT = 3650;

let keySeed = 0;
const nextKey = () => `policy-${++keySeed}`;

export function emptyDraft(variant: PolicyDraft["variant"] = null): PolicyDraft {
  return { key: nextKey(), variant, returnable: "YES", refundPct: "", minDaysLeft: "", maxDaysLeft: "", packSize: "", minOrderQty: "", maxReturnQty: "", returnCycle: "", documentRef: "", note: "" };
}

const text = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(value));

export function draftOf(policy: ReturnPolicy): PolicyDraft {
  return {
    key: nextKey(),
    variant: policy.variant ? { id: policy.variant.id, sku: policy.variant.sku, productName: policy.variant.productName } : null,
    returnable: policy.returnable ? "YES" : "NO",
    refundPct: text(policy.refundPct),
    minDaysLeft: text(policy.minDaysLeft),
    maxDaysLeft: text(policy.maxDaysLeft),
    packSize: text(policy.packSize),
    minOrderQty: text(policy.minOrderQty),
    maxReturnQty: text(policy.maxReturnQty),
    returnCycle: policy.returnCycle ?? "",
    documentRef: policy.documentRef ?? "",
    note: policy.note ?? "",
  };
}

/** The name of a row in messages: "Mọi sản phẩm" or the SKU. */
export const rowName = (draft: Pick<PolicyDraft, "variant">) => (draft.variant ? `SKU ${draft.variant.sku}` : "Mọi sản phẩm");

function whole(value: string, label: string, min: number, max: number): number | null {
  const raw = value.trim();
  if (!raw) return null;
  if (!/^\d+$/.test(raw) || Number(raw) < min || Number(raw) > max) throw new Error(`${label} phải là số nguyên từ ${min.toLocaleString("vi-VN")} đến ${max.toLocaleString("vi-VN")}.`);
  return Number(raw);
}

/**
 * Checks one row the way the server does and gives what to send. Throws a message naming what is wrong.
 * - yes needs a refund of 0-100% and a window "từ min đến max ngày còn hạn" with min <= max;
 * - the minimum order goes with the pack size and is a whole number of packs (12, 24, 36 for packs of 12), per SKU only;
 * - a return cap goes with its cycle.
 */
export function policyOf(draft: PolicyDraft): ReturnPolicyInput {
  const documentRef = draft.documentRef.trim() || null;
  const note = draft.note.trim() || null;
  if (documentRef && documentRef.length > 255) throw new Error("Số hoặc tên văn bản tối đa 255 ký tự.");
  if (note && note.length > 1000) throw new Error("Ghi chú tối đa 1000 ký tự.");
  const variantId = draft.variant?.id ?? null;
  if (draft.returnable === "NO") {
    return { variantId, returnable: false, refundPct: null, minDaysLeft: null, maxDaysLeft: null, packSize: null, minOrderQty: null, maxReturnQty: null, returnCycle: null, documentRef, note };
  }
  const refundRaw = draft.refundPct.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(refundRaw) || Number(refundRaw) > 100) throw new Error("Tỷ lệ hoàn phải từ 0 đến 100%, tối đa 2 chữ số thập phân.");
  const minDaysLeft = whole(draft.minDaysLeft, "Số ngày còn hạn tối thiểu", 0, MAX_DAYS_LEFT);
  const maxDaysLeft = whole(draft.maxDaysLeft, "Số ngày còn hạn tối đa", 1, MAX_DAYS_LEFT);
  if (minDaysLeft === null || maxDaysLeft === null) throw new Error("Hãy nhập lô được trả khi còn từ bao nhiêu đến bao nhiêu ngày trước hạn dùng.");
  if (minDaysLeft > maxDaysLeft) throw new Error(`Số ngày còn hạn tối thiểu (${minDaysLeft}) không được lớn hơn tối đa (${maxDaysLeft}).`);
  const packSize = draft.variant ? whole(draft.packSize, "Quy cách đóng gói", 1, 1_000_000) : null;
  const minOrderQty = draft.variant ? whole(draft.minOrderQty, "Số lượng đặt tối thiểu", 1, 1_000_000) : null;
  if (minOrderQty !== null) {
    if (packSize === null) throw new Error("Hãy nhập quy cách đóng gói (số đơn vị trong 1 lốc/thùng) để kiểm tra số lượng đặt tối thiểu.");
    if (minOrderQty < packSize || minOrderQty % packSize !== 0) {
      throw new Error(`Số lượng đặt tối thiểu phải là bội số của quy cách ${packSize} (${[1, 2, 3].map((n) => (n * packSize).toLocaleString("vi-VN")).join(", ")}…).`);
    }
  }
  const maxReturnQty = whole(draft.maxReturnQty, "Số lượng trả tối đa", 1, 1_000_000);
  const returnCycle = draft.returnCycle || null;
  if ((maxReturnQty === null) !== (returnCycle === null)) throw new Error("Số lượng trả tối đa và chu kỳ (7 ngày/14 ngày/tháng/năm) phải nhập cùng nhau.");
  return { variantId, returnable: true, refundPct: Number(refundRaw), minDaysLeft, maxDaysLeft, packSize, minOrderQty, maxReturnQty, returnCycle, documentRef, note };
}

/** The message of a row's problem, or null when it can be saved. */
export function rowError(draft: PolicyDraft): string | null {
  try { policyOf(draft); return null; } catch (error) { return error instanceof Error ? error.message : "Dòng chưa hợp lệ."; }
}

/** All rows to send, or the first problem with the row it is in. At most one default row and one row per SKU. */
export function policiesOf(drafts: PolicyDraft[]): ReturnPolicyInput[] {
  const seen = new Set<string>();
  return drafts.map((draft) => {
    const key = draft.variant?.id ?? "default";
    if (seen.has(key)) throw new Error(`${rowName(draft)}: đã có một dòng chính sách khác.`);
    seen.add(key);
    try { return policyOf(draft); } catch (error) { throw new Error(`Chính sách đổi trả (${rowName(draft)}): ${error instanceof Error ? error.message : "chưa hợp lệ."}`); }
  });
}

const number = (value: number) => value.toLocaleString("vi-VN");

/** "Nhận trả khi còn 14–30 ngày, hoàn 50% giá vốn · đặt tối thiểu 24 (2 lốc × 12) · tối đa 100/tháng". */
export function policyText(policy: Pick<ReturnPolicyInput, "returnable" | "refundPct" | "minDaysLeft" | "maxDaysLeft" | "packSize" | "minOrderQty" | "maxReturnQty" | "returnCycle">): string {
  if (!policy.returnable) return "Không nhận trả hàng cận date";
  const parts = [`Nhận trả khi lô còn ${number(policy.minDaysLeft ?? 0)}–${number(policy.maxDaysLeft ?? 0)} ngày, hoàn ${number(policy.refundPct ?? 0)}% giá vốn`];
  if (policy.minOrderQty) parts.push(`đặt tối thiểu ${number(policy.minOrderQty)}${policy.packSize ? ` (${number(policy.minOrderQty / policy.packSize)} lốc × ${number(policy.packSize)})` : ""}`);
  if (policy.maxReturnQty && policy.returnCycle) parts.push(`trả tối đa ${number(policy.maxReturnQty)}/${CYCLE_TEXT[policy.returnCycle]}`);
  return parts.join(" · ");
}

/** The policy that applies to a SKU: its own row, else the supplier's default. */
export function policyFor<T extends Pick<ReturnPolicyInput, "variantId">>(policies: readonly T[], variantId: string): T | undefined {
  return policies.find((policy) => policy.variantId === variantId) ?? policies.find((policy) => policy.variantId === null);
}

/** Why ordering `orderedQty` of a SKU would make its lots not returnable, or null when it is fine. */
export function minOrderWarning(policy: Pick<ReturnPolicyInput, "returnable" | "minOrderQty" | "packSize"> | undefined, orderedQty: number): string | null {
  if (!policy?.returnable || !policy.minOrderQty || !(orderedQty > 0) || orderedQty >= policy.minOrderQty) return null;
  return `Đặt ít nhất ${number(policy.minOrderQty)}${policy.packSize ? ` (${number(policy.minOrderQty / policy.packSize)} lốc × ${number(policy.packSize)})` : ""} thì lô mới được nhà cung cấp nhận trả khi cận date.`;
}

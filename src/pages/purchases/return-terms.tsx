import type { ReturnTerms } from "@/api/purchases";
import { Field } from "./shared";

/**
 * How the owner states near-expiry return terms of one lot line. CATALOG (receiving only): apply the supplier's return
 * policy as it stands. YES: the supplier takes the lot back and refunds `pct`% of its cost, while it has `minDays`-`maxDays`
 * days left (left empty: the policy's window). NO: it does not. UNKNOWN: not stated yet.
 */
export type ReturnChoice = { mode: "CATALOG" | "YES" | "NO" | "UNKNOWN"; pct: string; minDays?: string; maxDays?: string };

export const CATALOG_CHOICE: ReturnChoice = { mode: "CATALOG", pct: "" };

const text = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(value));

export function choiceOf(terms: Partial<ReturnTerms> | null | undefined): ReturnChoice {
  if (terms?.nearExpiryReturnable === true) {
    return { mode: "YES", pct: terms.nearExpiryRefundPct == null ? "" : String(Number(terms.nearExpiryRefundPct)), minDays: text(terms.nearExpiryMinDays), maxDays: text(terms.nearExpiryMaxDays) };
  }
  if (terms?.nearExpiryReturnable === false) return { mode: "NO", pct: "" };
  return { mode: "UNKNOWN", pct: "" };
}

function days(value: string | undefined, name: string, min: number, prefix: string): number | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  if (!/^\d+$/.test(raw) || Number(raw) < min || Number(raw) > 3650) throw new Error(`${prefix}${name} phải là số nguyên từ ${min} đến 3.650.`);
  return Number(raw);
}

/** The terms to send, or undefined for CATALOG. Throws a message the form can show when the refund or the window is wrong. */
export function termsOf(choice: ReturnChoice, label = ""): ReturnTerms | undefined {
  const prefix = label ? `${label}: ` : "";
  if (choice.mode === "CATALOG") return undefined;
  if (choice.mode === "NO") return { nearExpiryReturnable: false, nearExpiryRefundPct: null, nearExpiryMinDays: null, nearExpiryMaxDays: null };
  if (choice.mode === "UNKNOWN") return { nearExpiryReturnable: null, nearExpiryRefundPct: null, nearExpiryMinDays: null, nearExpiryMaxDays: null };
  const raw = choice.pct.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(raw) || Number(raw) > 100) throw new Error(`${prefix}tỷ lệ hoàn khi trả hàng cận date phải từ 0 đến 100%.`);
  const minDays = days(choice.minDays, "số ngày còn hạn tối thiểu", 0, prefix);
  const maxDays = days(choice.maxDays, "số ngày còn hạn tối đa", 1, prefix);
  if ((minDays === null) !== (maxDays === null)) throw new Error(`${prefix}hãy nhập đủ khoảng ngày còn hạn được trả (từ … đến …), hoặc để trống cả hai để theo chính sách NCC.`);
  if (minDays !== null && maxDays !== null && minDays > maxDays) throw new Error(`${prefix}số ngày còn hạn tối thiểu (${minDays}) không được lớn hơn tối đa (${maxDays}).`);
  return { nearExpiryReturnable: true, nearExpiryRefundPct: Number(raw), nearExpiryMinDays: minDays, nearExpiryMaxDays: maxDays };
}

/** "Nhận trả khi còn 14–30 ngày, hoàn 50% giá vốn" · "Không nhận trả (đặt dưới mức tối thiểu 24)" · "Chưa khai". */
export function returnTermsText(terms: Partial<ReturnTerms> | null | undefined): string {
  if (terms?.nearExpiryReturnable === true) {
    const window = terms.nearExpiryMinDays != null && terms.nearExpiryMaxDays != null ? ` khi lô còn ${terms.nearExpiryMinDays}–${terms.nearExpiryMaxDays} ngày` : "";
    return `Nhận trả cận date${window}, hoàn ${Number(terms.nearExpiryRefundPct ?? 0).toLocaleString("vi-VN")}% giá vốn`;
  }
  if (terms?.nearExpiryReturnable === false) {
    return terms.nearExpiryMinOrderQty
      ? `Không được trả cận date: đơn đặt dưới mức tối thiểu ${terms.nearExpiryMinOrderQty.toLocaleString("vi-VN")} của chính sách NCC`
      : "Không nhận trả cận date";
  }
  return "Chưa khai đổi trả cận date";
}

const LABELS: Record<ReturnChoice["mode"], string> = {
  CATALOG: "Theo chính sách đổi trả của NCC",
  YES: "NCC nhận trả (thỏa thuận riêng)",
  NO: "NCC không nhận trả",
  UNKNOWN: "Chưa rõ",
};

/** The controls: whether the supplier takes the lot back near expiry, the refund, and the days-left window. */
export function ReturnTermsFields({ value, onChange, catalog = false, label = "Đổi trả hàng cận date" }: {
  value: ReturnChoice; onChange: (value: ReturnChoice) => void; catalog?: boolean; label?: string;
}) {
  const modes: ReturnChoice["mode"][] = catalog ? ["CATALOG", "YES", "NO"] : ["YES", "NO", "UNKNOWN"];
  return (
    <>
      <Field label={label}>
        <select value={value.mode} onChange={(event) => onChange({ ...value, mode: event.target.value as ReturnChoice["mode"] })}>
          {modes.map((mode) => <option key={mode} value={mode}>{LABELS[mode]}</option>)}
        </select>
      </Field>
      {value.mode === "YES" && <>
        <Field label="Hoàn bao nhiêu % giá vốn">
          <input inputMode="decimal" maxLength={6} placeholder="Ví dụ: 50" required value={value.pct} onChange={(event) => onChange({ ...value, pct: event.target.value })} />
        </Field>
        <Field label="Trả khi lô còn từ (ngày)">
          <input type="number" min={0} max={3650} step={1} placeholder="Theo chính sách" value={value.minDays ?? ""} onChange={(event) => onChange({ ...value, minDays: event.target.value })} />
        </Field>
        <Field label="đến (ngày còn hạn)">
          <input type="number" min={1} max={3650} step={1} placeholder="Theo chính sách" value={value.maxDays ?? ""} onChange={(event) => onChange({ ...value, maxDays: event.target.value })} />
        </Field>
      </>}
    </>
  );
}

import type { ReturnTerms } from "@/api/purchases";
import { Field } from "./shared";

/**
 * How the owner states near-expiry return terms in a form. CATALOG (receiving only): keep the supplier's catalog terms.
 * YES: the supplier takes the lot back and refunds `pct`% of its cost. NO: it does not. UNKNOWN: not stated yet.
 */
export type ReturnChoice = { mode: "CATALOG" | "YES" | "NO" | "UNKNOWN"; pct: string };

export const CATALOG_CHOICE: ReturnChoice = { mode: "CATALOG", pct: "" };

export function choiceOf(terms: Partial<ReturnTerms> | null | undefined): ReturnChoice {
  if (terms?.nearExpiryReturnable === true) return { mode: "YES", pct: terms.nearExpiryRefundPct == null ? "" : String(Number(terms.nearExpiryRefundPct)) };
  if (terms?.nearExpiryReturnable === false) return { mode: "NO", pct: "" };
  return { mode: "UNKNOWN", pct: "" };
}

/** The terms to send, or undefined for CATALOG. Throws a message the form can show when the refund is not 0-100%. */
export function termsOf(choice: ReturnChoice, label = ""): ReturnTerms | undefined {
  if (choice.mode === "CATALOG") return undefined;
  if (choice.mode === "NO") return { nearExpiryReturnable: false, nearExpiryRefundPct: null };
  if (choice.mode === "UNKNOWN") return { nearExpiryReturnable: null, nearExpiryRefundPct: null };
  const raw = choice.pct.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(raw) || Number(raw) > 100) throw new Error(`${label ? `${label}: ` : ""}tỷ lệ hoàn khi trả hàng cận date phải từ 0 đến 100%.`);
  return { nearExpiryReturnable: true, nearExpiryRefundPct: Number(raw) };
}

/** "Nhận trả, hoàn 50% giá vốn" · "Không nhận trả" · "Chưa khai". */
export function returnTermsText(terms: Partial<ReturnTerms> | null | undefined): string {
  if (terms?.nearExpiryReturnable === true) return `Nhận trả cận date, hoàn ${Number(terms.nearExpiryRefundPct ?? 0).toLocaleString("vi-VN")}% giá vốn`;
  if (terms?.nearExpiryReturnable === false) return "Không nhận trả cận date";
  return "Chưa khai đổi trả cận date";
}

const LABELS: Record<ReturnChoice["mode"], string> = {
  CATALOG: "Theo điều kiện của NCC",
  YES: "NCC nhận trả",
  NO: "NCC không nhận trả",
  UNKNOWN: "Chưa rõ",
};

/** The pair of controls: whether the supplier takes the lot back near expiry, and the refund when it does. */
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
      {value.mode === "YES" && (
        <Field label="Hoàn bao nhiêu % giá vốn">
          <input inputMode="decimal" maxLength={6} placeholder="Ví dụ: 50" required value={value.pct} onChange={(event) => onChange({ ...value, pct: event.target.value })} />
        </Field>
      )}
    </>
  );
}

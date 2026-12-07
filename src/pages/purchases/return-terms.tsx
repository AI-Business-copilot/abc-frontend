import { Field } from "./shared";
import type { ReturnChoice } from "./return-choice";

// The rules live in return-choice.ts (no React), so plain modules such as purchase-input.ts can use them.
export { CATALOG_CHOICE, choiceOf, returnTermsText, termsOf, type ReturnChoice } from "./return-choice";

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

import type { CatalogIntent, ItemOption } from "@/api/assistant";
import { Button } from "@/components/ui/button";
import { fillQuestion, missingInputs, type Values } from "./ask";
import { ItemPicker } from "./item-picker";

type Props = {
  intent: CatalogIntent; values: Values; itemLabel: string; itemQuery: string; busy: boolean;
  onChange: (values: Values) => void; onItem: (item: ItemOption) => void; onRun: () => void; onCancel: () => void;
};

/** The inputs a question takes, shown under the question so the owner sees exactly what will be asked. */
export function SlotForm({ intent, values, itemLabel, itemQuery, busy, onChange, onItem, onRun, onCancel }: Props) {
  const missing = missingInputs(intent, values);
  const set = (key: string, value: string) => onChange({ ...values, [key]: value });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
  return (
    <form className="qa-form" onSubmit={(event) => { event.preventDefault(); if (!missing.length && !busy) onRun(); }}>
      <p className="qa-form-question">{fillQuestion(intent, values, itemLabel || undefined)}</p>
      <div className="qa-form-fields">
        {intent.slots.filter((spec) => spec.key !== "item").map((spec) => {
          const id = `qa-${intent.id}-${spec.key}`;
          return (
            <div className="qa-field" key={spec.key}>
              <label htmlFor={id}>{spec.label}</label>
              {spec.options ? (
                <select id={id} onChange={(event) => set(spec.key, event.target.value)} value={values[spec.key] ?? ""}>
                  {spec.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  {spec.key === "period" && <option value="custom">Chọn ngày…</option>}
                </select>
              ) : <input id={id} onChange={(event) => set(spec.key, event.target.value)} value={values[spec.key] ?? ""} />}
              {spec.key === "period" && values.period === "custom" && (
                <div className="qa-dates">
                  <input aria-label="Từ ngày" max={today} onChange={(event) => set("from", event.target.value)} type="date" value={values.from ?? ""} />
                  <input aria-label="Đến ngày" max={today} min={values.from} onChange={(event) => set("to", event.target.value)} type="date" value={values.to ?? ""} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      {intent.slots.some((spec) => spec.key === "item") && <ItemPicker initialQuery={itemQuery} onSelect={onItem} selectedId={values.item ?? ""} selectedLabel={itemLabel} />}
      {values.period === "custom" && (!values.from || !values.to || values.to < values.from) && <p className="qa-error">Hãy chọn đủ hai ngày và ngày kết thúc không trước ngày bắt đầu.</p>}
      <div className="qa-form-actions">
        <Button disabled={busy || missing.length > 0 || (values.period === "custom" && (!values.from || !values.to || values.to < values.from))} type="submit">{busy ? "Đang tìm câu trả lời…" : "Xem câu trả lời"}</Button>
        <Button disabled={busy} onClick={onCancel} type="button" variant="outline">Đóng</Button>
        {missing.length > 0 && <span className="qa-hint">Cần chọn: {missing.join(", ")}.</span>}
      </div>
    </form>
  );
}

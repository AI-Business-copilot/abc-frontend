import { useState } from "react";

import { Button } from "@/components/ui/button";
import { dayCount, detectPreset, MAX_DAYS, PRESETS, presetRange, previousRange, validateRange, type PresetId, type Range } from "./periods";

const short = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

export function PeriodPicker({ range, today, busy, onChange }: { range: Range; today: string; busy: boolean; onChange: (range: Range) => void }) {
  const active = detectPreset(range, today);
  const [custom, setCustom] = useState(active === "custom");
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const [error, setError] = useState("");
  const previous = previousRange(range);

  const choose = (id: PresetId) => {
    if (id === "custom") { setCustom(true); return; }
    setCustom(false); setError("");
    const next = presetRange(id, today);
    setFrom(next.from); setTo(next.to);
    onChange(next);
  };
  const apply = () => {
    const message = validateRange({ from, to }, today);
    setError(message);
    if (!message) onChange({ from, to });
  };

  return (
    <section aria-label="Chọn kỳ phân tích" className="sl-period">
      <div className="ai-chips" role="group" aria-label="Kỳ phân tích">
        {PRESETS.map((preset) => (
          <button aria-pressed={(custom ? "custom" : active) === preset.id} className={`ai-chip${(custom ? "custom" : active) === preset.id ? " active" : ""}`} disabled={busy} key={preset.id} onClick={() => choose(preset.id)} type="button">{preset.label}</button>
        ))}
      </div>
      {custom && (
        <form className="sl-period-custom" noValidate onSubmit={(event) => { event.preventDefault(); apply(); }}>
          <label><span>Từ ngày</span><input max={today} onChange={(event) => setFrom(event.target.value)} required type="date" value={from} /></label>
          <label><span>Đến ngày</span><input max={today} onChange={(event) => setTo(event.target.value)} required type="date" value={to} /></label>
          <Button disabled={busy} size="sm" type="submit">Xem kết quả</Button>
          <small>Tối đa {MAX_DAYS} ngày. Có thể chọn đến hôm nay; ngày chưa kết thúc sẽ được đánh dấu.</small>
          {error && <p className="sl-period-error" role="alert">{error}</p>}
        </form>
      )}
      <p className="sl-period-caption">
        <strong>Kỳ này: {short(range.from)} – {short(range.to)}</strong> ({dayCount(range)} ngày) · so với kỳ liền trước {short(previous.from)} – {short(previous.to)}
      </p>
    </section>
  );
}

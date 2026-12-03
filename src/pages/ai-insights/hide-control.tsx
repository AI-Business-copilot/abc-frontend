import { useState } from "react";
import { EyeOff } from "lucide-react";

import { MAX_HIDE_DAYS } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { HIDE_PRESETS, hiddenNote, parseHideDays, shopToday } from "./hide-utils";

function HideForm({ busy, initial, onHide, onDone }: { busy: boolean; initial: string; onHide: (days: number) => void; onDone: () => void }) {
  const [text, setText] = useState(initial);
  const days = parseHideDays(text);
  const submit = (value: number) => { onHide(value); onDone(); };
  return (
    <div className="td-hide-form">
      <p>Ẩn trong bao nhiêu ngày? Cảnh báo vẫn được cập nhật và sẽ hiện lại sau số ngày bạn chọn (tối đa {MAX_HIDE_DAYS} ngày).</p>
      <div className="td-hide-presets" role="group" aria-label="Chọn nhanh số ngày ẩn">
        {HIDE_PRESETS.map((value) => <button disabled={busy} key={value} onClick={() => submit(value)} type="button">{value} ngày</button>)}
      </div>
      <form className="td-hide-custom" onSubmit={(event) => { event.preventDefault(); if (days !== null) submit(days); }}>
        <label>
          Số ngày khác
          <input aria-invalid={text !== "" && days === null} inputMode="numeric" maxLength={2} onChange={(event) => setText(event.target.value)} placeholder={`1–${MAX_HIDE_DAYS}`} value={text} />
        </label>
        <Button disabled={busy || days === null} size="sm" type="submit">Ẩn cảnh báo</Button>
      </form>
      {text !== "" && days === null && <p className="td-hide-error" role="alert">Nhập số ngày nguyên từ 1 đến {MAX_HIDE_DAYS}.</p>}
    </div>
  );
}

/**
 * Hides an alert for a number of days, or shows a hidden one again. A hidden alert keeps updating; it only
 * goes dim and moves to the end of the list.
 */
export function HideControl({ hiddenUntil, busy, name, onHide, onUnhide }: {
  hiddenUntil: string | null; busy: boolean; name: string; onHide: (days: number) => void; onUnhide: () => void;
}) {
  const [open, setOpen] = useState(false);
  const today = shopToday();
  return (
    <div className="td-hide">
      {hiddenUntil && <span className="td-chip hidden-note">{hiddenNote(hiddenUntil, today)}</span>}
      <div className="td-hide-actions">
        <Button aria-expanded={open} aria-label={hiddenUntil ? `Đổi số ngày ẩn ${name}` : `Ẩn cảnh báo ${name}`} disabled={busy} onClick={() => setOpen(!open)} size="sm" type="button" variant="outline">
          <EyeOff aria-hidden="true" size={14} /> {hiddenUntil ? "Đổi số ngày" : "Ẩn cảnh báo"}
        </Button>
        {hiddenUntil && <Button aria-label={`Bỏ ẩn ${name}`} disabled={busy} onClick={onUnhide} size="sm" type="button" variant="outline">Bỏ ẩn</Button>}
      </div>
      {open && <HideForm busy={busy} initial="" onDone={() => setOpen(false)} onHide={onHide} />}
    </div>
  );
}

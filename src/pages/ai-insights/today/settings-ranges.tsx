import { Button } from "@/components/ui/button";
import { MAX_RANGES, addDays, newRange, splitRanges, validateRanges, type DraftRange } from "./settings-model";

function RangeRow({ range, index, today, keepDays, error, onChange, onRemove }: {
  range: DraftRange; index: number; today: string; keepDays: number; error: string | undefined;
  onChange: (range: DraftRange) => void; onRemove: () => void;
}) {
  const label = `đợt ${index}`;
  const min = addDays(today, -keepDays);
  const max = addDays(today, 365);
  return (
    <div className={`st-range-row${error ? " invalid" : ""}`}>
      <label>
        Từ ngày
        <input aria-label={`Từ ngày (${label})`} className="st-text" max={max} min={min} onChange={(event) => onChange({ ...range, from: event.target.value })} type="date" value={range.from} />
      </label>
      <label>
        Đến ngày
        <input aria-label={`Đến ngày (${label})`} className="st-text" max={max} min={range.from || min} onChange={(event) => onChange({ ...range, to: event.target.value })} type="date" value={range.to} />
      </label>
      <label>
        Ghi chú (không bắt buộc)
        <input aria-label={`Ghi chú (${label})`} className="st-text" maxLength={100} onChange={(event) => onChange({ ...range, note: event.target.value })} placeholder="Ví dụ: Nghỉ Tết" value={range.note} />
      </label>
      <Button onClick={onRemove} size="sm" type="button" variant="outline">Xóa</Button>
      {error && <p className="st-error" role="alert">{error}</p>}
    </div>
  );
}

/**
 * The days the shop is closed. Upcoming and ongoing ones are the main list. Finished ones stay for a while because the
 * forecast still looks at recent sales, then they are dropped by the server.
 */
export function ClosedRangesEditor({ ranges, today, keepDays, onChange }: {
  ranges: DraftRange[]; today: string; keepDays: number; onChange: (ranges: DraftRange[]) => void;
}) {
  const errors = validateRanges(ranges, today, keepDays);
  const { upcoming, recent } = splitRanges(ranges, today);
  const position = new Map([...upcoming, ...recent].map((range, index) => [range.key, index + 1]));
  const update = (next: DraftRange) => onChange(ranges.map((range) => (range.key === next.key ? next : range)));
  const remove = (key: number) => onChange(ranges.filter((range) => range.key !== key));
  const row = (range: DraftRange) => (
    <RangeRow error={errors[range.key]} index={position.get(range.key)!} key={range.key} keepDays={keepDays} onChange={update} onRemove={() => remove(range.key)} range={range} today={today} />
  );
  return (
    <section className="st-group st-closed">
      <h4>Ngày cửa hàng nghỉ</h4>
      <p className="st-group-desc">Khai báo các đợt nghỉ lễ, nghỉ Tết hoặc sửa chữa để dự báo không coi những ngày này là ngày bán kém. Mỗi đợt tối đa 45 ngày, tính cả ngày đầu và ngày cuối.</p>
      {upcoming.length === 0 && <p className="st-note" style={{ textAlign: "left" }}>Chưa có đợt nghỉ nào đang diễn ra hoặc sắp tới.</p>}
      {upcoming.map(row)}
      <Button disabled={ranges.length >= MAX_RANGES} onClick={() => onChange([...ranges, newRange()])} size="sm" type="button" variant="outline">Thêm đợt nghỉ</Button>
      {recent.length > 0 && (
        <details className="st-recent">
          <summary>Đã qua gần đây ({recent.length})</summary>
          <p className="st-group-desc">Các đợt này đã kết thúc nhưng nằm trong {keepDays} ngày bán gần nhất mà dự báo còn xem lại, nên vẫn được giữ. Sau thời gian đó hệ thống tự bỏ.</p>
          {recent.map(row)}
        </details>
      )}
    </section>
  );
}

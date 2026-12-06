const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

/** The two periods an alert about falling sales compares, as two bars on one scale. */
export function PeriodBars({ periods }: { periods: { days: number; recent: number; previous: number; dropPct: number | null } }) {
  const scale = Math.max(periods.recent, periods.previous, 1);
  const width = (value: number) => `${Math.max(2, (value / scale) * 100)}%`;
  const fell = periods.recent < periods.previous;
  return (
    <div className="td-compare" role="group" aria-label={`Số bán ${periods.days} ngày gần đây so với ${periods.days} ngày trước đó`}>
      <div className="td-compare-row">
        <span>Kỳ này ({fmt(periods.days)} ngày)</span>
        <div className="td-track"><i className={fell ? "bad" : "good"} style={{ width: width(periods.recent) }} /></div>
        <strong>{fmt(periods.recent)}</strong>
      </div>
      <div className="td-compare-row">
        <span>Kỳ trước</span>
        <div className="td-track"><i className="ref" style={{ width: width(periods.previous) }} /></div>
        <strong>{fmt(periods.previous)}</strong>
      </div>
    </div>
  );
}

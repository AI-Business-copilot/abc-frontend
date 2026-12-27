import { useEffect, useId, useState } from "react";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";

import { aiInsightsApi, type ForecastCorrection, type ForecastDetail, type ForecastFactorsResult } from "@/api/ai-insights";
import { useLoad } from "@/pages/purchases/shared";
import { factorDetail, factorRows, rowGuide, rowGuideLabel, stateLabel, type FactorDetail, type FactorRow } from "../replenishment/forecast-factors";
import {
  adjustCaution, adjustOverview, adjustWeeks, appliedText, appliedWeekdays, dayBreakdowns, factorGroups, isRangeRow, levelDetail, purposeGroups, rowState,
  shopResultExplain, stateCounts, trackedLabel, trackedScope, type AdjustOverview,
} from "./adjust-summary";
import { AdjustWeeks, EffectCards, FactorDays, LevelBasis, TraitTable, WeekdayTable } from "./forecast-tab";
import { EVENT_NAMES } from "../charts/forecast-explain";
import { shopTraits } from "./forecast-summary";
import { GuideLink } from "./guide-link";
import { ExplainButton, ExplainPanel, GuideRow, Spoken, SummaryBlock } from "./summary-block";
import { LEVEL_EXPLANATION } from "./level-correction";
import { UNKNOWN_TEXT } from "./adjust-summary";

/** Where layer 1's links take the owner: the weekly check and the tracked adjustments, further down the tab. */
const WEEKS_ID = "fc-adjust-weeks";
const TRACKED_ID = "fc-adjust-tracked";
/** The level's basis in layer 1, which a tracked row's link opens. */
const LEVEL_BASIS_ID = "fc-adjust-level-basis";
const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

const TRAITS_LEAD = "Đây là những gì lịch sử bán ghi nhận được, **chỉ để tham khảo, không cộng thẳng vào dự báo**. Dự báo chỉ thay đổi theo các điều chỉnh ở trên.";

/**
 * The tab "Điều chỉnh theo cửa hàng": what the shop's own history changed in this forecast (A), every adjustment the
 * system keeps track of and where each stands (B), and what the sales history shows, for reference only (C).
 */
export function AdjustTab({ detail, loading, variantId, unit = "cái" }: {
  detail: ForecastDetail | null; loading: boolean; variantId: string; unit?: string;
}) {
  const factors = useLoad<ForecastFactorsResult | null>(() => aiInsightsApi.forecastFactors().catch(() => null), []);
  // Each ask from block C opens layer 1's level basis and scrolls to it.
  const [levelAsk, setLevelAsk] = useState(0);
  if (loading) return <p className="bd-modal-note" role="status">Đang tải dự báo…</p>;
  const ready = detail?.status === "OK";
  const correction = ready ? detail.forecast.details?.correction : undefined;
  const overview = adjustOverview(detail, unit);
  const rows = factors.data?.factors ? factorRows(factors.data.factors, correction, variantId) : [];
  const groups = factorGroups(rows);
  const traits = shopTraits(factors.data?.factors, variantId, detail);
  const weeks = adjustWeeks(detail);
  const levelLink = overview && ready && correction ? () => setLevelAsk((value) => value + 1) : null;

  return (
    <div className="sb-stack fc-tab">
      {/* No expand icon for the whole block: each detail opens by name, where it belongs, and only when it has something. */}
      <SummaryBlock title="Điều chỉnh đang áp dụng">
        {overview && ready
          ? <Overview caution={adjustCaution(weeks)} correction={correction} detail={detail} levelAsk={levelAsk} overview={overview} unit={unit} />
          : <p>Chưa có dự báo nên chưa có điều chỉnh nào.</p>}
      </SummaryBlock>

      {weeks.length > 0 && (
        <div id={WEEKS_ID}>
          <SummaryBlock title="Kết quả kiểm tra từng tuần">
            <AdjustWeeks detail={detail} unit={unit} />
          </SummaryBlock>
        </div>
      )}

      <div id={TRACKED_ID}>
      <SummaryBlock title="Các điều chỉnh hệ thống theo dõi">
        {factors.loading ? <p className="bd-modal-note" role="status">Đang tải…</p>
          : groups.length ? <TrackedFactors detail={detail} onLevelBasis={levelLink} rows={rows} />
            : <p>Cửa hàng chưa có đủ lần phân tích để đo các điều chỉnh.</p>}
      </SummaryBlock>
      </div>

      <SummaryBlock
        detail={traits.cards.length ? <TraitTable cards={traits.cards} /> : undefined}
        title="Lịch sử bán của nhóm hàng"
      >
        {factors.loading ? <p className="bd-modal-note" role="status">Đang tải…</p> : traits.cards.length ? <>
          <Spoken text={TRAITS_LEAD} />
          <EffectCards
            items={traits.cards.slice(0, 4).map((card) => ({
              key: card.key, title: card.title, effect: card.change, flat: card.change === null,
              points: [card.source, card.applied ? "Có điều chỉnh tương ứng đang dùng cho những ngày này." : "Chỉ để tham khảo, chưa dùng để điều chỉnh."],
            }))}
            label="Lịch sử bán đã ghi nhận"
          />
        </> : <Spoken text={traits.intro} />}
      </SummaryBlock>

      <GuideLink section="dieu-chinh">Tìm hiểu cách hệ thống tự điều chỉnh</GuideLink>
    </div>
  );
}

type Shared = { detail: ForecastDetail | null; onLevelBasis: (() => void) | null };

const PURPOSES = [
  { range: false, title: "Điều chỉnh số lượng dự báo", text: "Những điều chỉnh có thể làm tăng, giảm hoặc phân bổ lại lượng bán dự kiến." },
  { range: true, title: "Điều chỉnh khoảng có thể bán", text: "Điều chỉnh khoảng lượng bán thấp và cao có thể xảy ra, không làm thay đổi số lượng dự báo chính." },
] as const;

const SCOPE_NOTE = "Tự điều chỉnh mức bán dựa trên việc đối chiếu dự báo với số bán thực tế của riêng mặt hàng này. Các yếu tố của cửa hàng được học từ toàn cửa hàng hoặc nhóm mặt hàng có phản ứng tương đồng, không nhất thiết thuộc cùng danh mục.";

/**
 * Every adjustment the system keeps track of. Layer 1 counts them by purpose and by state; the list opens below, by purpose
 * then kind, and a state's count opens it filtered to that state's rows (the same list, never a second one).
 */
function TrackedFactors({ rows, detail, onLevelBasis }: Shared & { rows: FactorRow[] }) {
  const [filter, setFilter] = useState<ReturnType<typeof rowState> | null>(null);
  const [open, setOpen] = useState(false);
  const counts = stateCounts(rows);
  const shown = filter ? rows.filter((row) => rowState(row) === filter) : rows;
  const range = rows.filter(isRangeRow).length;
  const pick = (state: ReturnType<typeof rowState>) => { setFilter((value) => (value === state ? null : state)); setOpen(true); };
  return (
    <>
      <p>Hệ thống đang theo dõi {rows.length} mục điều chỉnh.</p>
      <ul aria-label="Các mục điều chỉnh theo mục đích" className="fc-purpose-counts">
        <li><strong>{rows.length - range}</strong><span>Điều chỉnh số lượng dự báo</span></li>
        {range > 0 && <li><strong>{range}</strong><span>Điều chỉnh khoảng có thể bán</span></li>}
      </ul>
      <div aria-label="Lọc theo trạng thái" className="fc-state-counts" role="group">
        {counts.map((entry) => (
          <button aria-pressed={filter === entry.state} className={`fc-state-count ${entry.state.toLowerCase()}`} key={entry.state} onClick={() => pick(entry.state)} type="button">
            <strong>{entry.count}</strong><span>{entry.label}</span>
          </button>
        ))}
      </div>
      <p className="bd-modal-note">Chọn một trạng thái để xem các điều chỉnh tương ứng.</p>
      <GuideRow description="Điều kiện sử dụng, phạm vi học và kết quả kiểm chứng" onToggle={() => setOpen((value) => !value)} open={open} title="Xem tất cả các điều chỉnh">
        {filter && (
          <p className="fc-filter-note">
            Đang lọc: {counts.find((entry) => entry.state === filter)?.label}.{" "}
            <Button className="sb-link" onClick={() => setFilter(null)} size="sm" type="button" variant="link">Bỏ lọc</Button>
          </p>
        )}
        {PURPOSES.map((purpose) => {
          const own = shown.filter((row) => isRangeRow(row) === purpose.range);
          if (!own.length) return null;
          return (
            <section aria-label={purpose.title} className="fc-purpose" key={purpose.title}>
              <h5>{purpose.title} <small>{own.length} mục</small></h5>
              <p className="bd-modal-note">{purpose.text}</p>
              {!purpose.range && <p className="bd-modal-note">{SCOPE_NOTE}</p>}
              <div className="fc-folds">
                {purposeGroups(own, purpose.range).map((group) => group.rows.length === 1
                  // A kind of one adjustment needs no fold: its row already says its name.
                  ? <FactorRowsTable detail={detail} key={`${group.key}-${filter ?? "all"}`} onLevelBasis={onLevelBasis} rows={group.rows} />
                  : (
                    <details className="fc-fold" key={`${group.key}-${filter ?? "all"}`} open={filter !== null}>
                      <summary>
                        <span className="fc-fold-text"><strong>{group.title}</strong><small aria-label={group.summary} className="fc-fold-states">{group.parts.map((part) => <span className={`fc-factor-state ${part.state.toLowerCase()}`} key={part.state}>{part.text}</span>)}</small></span>
                      </summary>
                      <div className="fc-fold-body"><FactorRowsTable detail={detail} onLevelBasis={onLevelBasis} rows={group.rows} /></div>
                    </details>
                  ))}
              </div>
            </section>
          );
        })}
      </GuideRow>
      <p className="bd-modal-note">Mỗi điều chỉnh chỉ được sử dụng khi đạt các điều kiện tương ứng. Những điều chỉnh chưa đủ điều kiện sẽ tiếp tục được theo dõi và đánh giá lại.</p>
      <GuideLink section="nguyen-tac-dieu-chinh" small>Tìm hiểu cách hệ thống học và kiểm chứng các điều chỉnh</GuideLink>
    </>
  );
}

/** What a period text says about whether the adjustment moves this forecast: days, or the range. */
const moves = (text: string) => text.startsWith("Cả ") || /^\d+ ngày/.test(text) || text === "Đã điều chỉnh khoảng có thể bán";

/** One table of tracked adjustments: a short row each, its detail opening under it by the icon. */
function FactorRowsTable({ rows, detail, onLevelBasis }: Shared & { rows: FactorRow[] }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const id = useId();
  const flip = (key: string) => setOpen((value) => { const next = new Set(value); if (!next.delete(key)) next.add(key); return next; });
  return (
    <div className="bd-table-wrap">
      <table className="bd-table fc-factor-table">
        <caption className="sr-only">Các yếu tố có thể điều chỉnh dự báo và trạng thái của từng yếu tố</caption>
        <thead><tr><th>Yếu tố điều chỉnh</th><th>Phạm vi học</th><th>Trạng thái</th><th>Áp dụng trong kỳ</th></tr></thead>
        {rows.map((row) => {
          const label = trackedLabel(row);
          const period = appliedText(row, detail);
          const shown = open.has(row.key);
          const panel = `${id}-${row.key}`;
          return (
            <tbody className={`fc-factor-item${shown ? " open" : ""}`} key={row.key}>
              <tr>
                <th scope="row">
                  <span className="fc-factor-name">
                    <button aria-controls={panel} aria-expanded={shown} aria-label={`${shown ? "Ẩn" : "Xem"} chi tiết: ${label}`} className="sb-toggle fc-row-toggle"
                      onClick={() => flip(row.key)} title={shown ? "Ẩn chi tiết" : "Xem chi tiết"} type="button">
                      <ChevronDown aria-hidden="true" size={16} />
                    </button>
                    <span>{label}</span>
                  </span>
                </th>
                <td>{trackedScope(row)}</td>
                <td><span className={`fc-factor-state ${rowState(row).toLowerCase()}`}>{stateLabel(row)}</span></td>
                <td>{period}</td>
              </tr>
              {shown && (
                <tr className="fc-factor-detail" id={panel}>
                  <td colSpan={4}>
                    {row.key === "LEVEL"
                      ? <LevelRowDetail onLevelBasis={onLevelBasis} row={row} />
                      : <RowDetail detail={factorDetail(row, row.state === "IN_USE" && moves(period))} period={row.state === "IN_USE" ? period : null} row={row} />}
                  </td>
                </tr>
              )}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

/** The level's row: its value when applied and why, short; the conditions and weeks are in layer 1's basis, one link away. */
function LevelRowDetail({ row, onLevelBasis }: { row: FactorRow; onLevelBasis: (() => void) | null }) {
  const level = levelDetail(row.correction);
  return (
    <div className="fc-row-detail">
      {level.value && <div className="fc-detail-value"><span>Mức điều chỉnh đang áp dụng</span><strong>{level.value}</strong></div>}
      <p>{level.text}</p>
      {onLevelBasis && <Button className="sb-link" onClick={onLevelBasis} size="sm" type="button" variant="link">Xem căn cứ tự điều chỉnh mức bán →</Button>}
    </div>
  );
}

/** A shop factor's or range's detail, part by part: why, its value, its checks or the data it waits for, the guide. */
function RowDetail({ row, detail, period }: { row: FactorRow; detail: FactorDetail | null; period: string | null }) {
  if (!detail) return null;
  const facts = period ? [...detail.facts, { label: "Áp dụng trong kỳ dự báo", value: period }] : detail.facts;
  return (
    <div className="fc-row-detail">
      <p>{detail.lead}</p>
      {detail.value && (
        <div className="fc-detail-value"><span>{detail.value.label}</span><strong>{detail.value.main}</strong>{detail.value.sub && <small>{detail.value.sub}</small>}</div>
      )}
      {facts.length > 0 && (
        <dl className="fc-detail-facts">{facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
      )}
      {detail.checks.map((check) => (
        <section aria-label={check.title} className="fc-detail-check" key={check.title}>
          <h6>{check.title}{check.scope && <small>{check.scope}</small>}</h6>
          <dl className="fc-detail-facts">
            <div><dt>{check.labels[0]}</dt><dd>{check.before}</dd></div>
            <div><dt>{check.labels[1]}</dt><dd>{check.after}</dd></div>
          </dl>
          {check.hint && <p className="bd-modal-note">{check.hint}</p>}
          <p>
            <span className={`fc-factor-state ${check.passed ? "in_use" : "not_helpful"}`}>{check.passed ? "Đạt yêu cầu kiểm chứng" : "Chưa đạt yêu cầu kiểm chứng"}</span>{" "}
            {check.note}
          </p>
        </section>
      ))}
      {detail.progress && (
        <section aria-label={detail.progress.title} className="fc-detail-check">
          <h6>{detail.progress.title}</h6>
          <ul className="fc-progress">
            {detail.progress.rows.map((item) => (
              <li key={item.label}>
                <span className="fc-progress-head"><span>{item.label}</span><strong>{item.value}</strong><span className={`fc-factor-state ${item.met ? "in_use" : "waiting"}`}>{item.met ? "Đã đủ" : "Chưa đủ"}</span></span>
                {item.share !== null && <span aria-hidden="true" className="fc-progress-bar"><span style={{ width: `${Math.round(item.share * 100)}%` }} /></span>}
                <small>{item.hint}</small>
              </li>
            ))}
          </ul>
          {detail.progress.note && <p className="bd-modal-note">{detail.progress.note}</p>}
        </section>
      )}
      {detail.notes.map((note) => <p className="bd-modal-note" key={note}>{note}</p>)}
      <GuideLink section={rowGuide(row.key)} small>{rowGuideLabel(row.key)}</GuideLink>
    </div>
  );
}

const amountOf = (value: number, unit: string) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ${unit}`;

/**
 * Layer 1, alike for every product: the 28 days before and after, then the level correction and the shop's factors, each with
 * its detail opening by name inside its own card, and a note when the checked weeks say the adjustments made things worse.
 */
function Overview({ overview, unit, correction, detail, caution, levelAsk }: {
  overview: AdjustOverview; unit: string; correction?: ForecastCorrection; detail: ForecastDetail; caution: string | null;
  /** Counts the asks from block C to open the level's basis; each new one opens it and scrolls to it. */
  levelAsk: number;
}) {
  const [explained, setExplained] = useState<"level" | "shop" | null>(null);
  // Each detail opens on its own: the basis and the calendar can be read side by side.
  const [open, setOpen] = useState<ReadonlySet<"level" | "days">>(new Set());
  const flip = (which: "level" | "days") => setOpen((value) => { const next = new Set(value); if (!next.delete(which)) next.add(which); return next; });
  useEffect(() => {
    if (!levelAsk) return;
    setOpen((value) => new Set(value).add("level"));
    // After the row has opened: its section, so the row's title shows above the basis.
    const timer = window.setTimeout(() => document.getElementById(LEVEL_BASIS_ID)?.closest("section")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    return () => window.clearTimeout(timer);
  }, [levelAsk]);
  const levelId = useId(), shopId = useId();
  const toggle = (which: "level" | "shop") => setExplained((value) => (value === which ? null : which));
  const badge = (on: boolean) => <span className={`td-badge ${on ? "good" : "limited"}`}>{on ? "Đang áp dụng" : "Chưa áp dụng"}</span>;
  const { totals, level, shop } = overview;
  const shopExplain = shopResultExplain(shop, unit);
  const hasDays = dayBreakdowns(detail, EVENT_NAMES).length > 0;
  const weekdays = appliedWeekdays(detail);
  return (
    <>
      {totals ? (
        <div aria-label="Dự báo 28 ngày trước và sau điều chỉnh" className="fc-overview-totals" role="group">
          <p className="fc-overview-period">Dự báo 28 ngày · {totals.period}</p>
          <div><span>Dự báo gốc</span><strong>{amountOf(totals.model, unit)}</strong></div>
          <div><span>Sau điều chỉnh</span><strong>{amountOf(totals.served, unit)}</strong></div>
          <p className="fc-overview-change">{totals.change}</p>
          {totals.afterLevel !== null && (
            <details className="ai-details fc-overview-steps">
              <summary>Xem từng bước điều chỉnh</summary>
              <div>
                <table className="bd-table">
                  <caption className="sr-only">Dự báo 28 ngày sau từng bước điều chỉnh</caption>
                  <thead><tr><th>Bước</th><th>Dự báo 28 ngày</th></tr></thead>
                  <tbody>
                    <tr><th scope="row">Dự báo gốc</th><td>{amountOf(totals.model, unit)}</td></tr>
                    <tr><th scope="row">Sau Tự điều chỉnh mức bán</th><td>{amountOf(totals.afterLevel, unit)}</td></tr>
                    <tr><th scope="row">Sau khi áp dụng Yếu tố của cửa hàng</th><td>{amountOf(totals.served, unit)}</td></tr>
                  </tbody>
                </table>
                <p className="bd-modal-note">Các mức điều chỉnh được tính kết hợp. Tổng mức thay đổi không phải là phép cộng trực tiếp các tỷ lệ phần trăm.</p>
              </div>
            </details>
          )}
        </div>
      ) : <p className="bd-modal-note">Chưa đủ số liệu để so sánh trước và sau điều chỉnh.</p>}
      <div className="fc-overview-cards">
        <article aria-label="Tự điều chỉnh mức bán" className="fc-overview-card">
          <h5>Tự điều chỉnh mức bán <ExplainButton controls={levelId} onToggle={() => toggle("level")} open={explained === "level"} title="Tự điều chỉnh mức bán" /></h5>
          {explained === "level" && <ExplainPanel explain={LEVEL_EXPLANATION} id={levelId} onClose={() => setExplained(null)} title="Tự điều chỉnh mức bán" />}
          <p className="fc-overview-status">{badge(level.on)}{level.result && <strong>{level.result}</strong>}</p>
          {level.text && <p>{level.text}</p>}
          {correction && (
            <GuideRow description="Các điều kiện và số liệu dùng để đối chiếu" id={LEVEL_BASIS_ID} onToggle={() => flip("level")} open={open.has("level")} small title="Xem căn cứ tự điều chỉnh mức bán">
              <LevelBasis correction={correction} unit={unit} />
            </GuideRow>
          )}
        </article>
        <article aria-label="Yếu tố của cửa hàng" className="fc-overview-card">
          <h5>Yếu tố của cửa hàng</h5>
          <p className="fc-overview-status">
            {shop.unknown.length && !shop.items.length ? <span className="td-badge limited">Chưa xác định ngày áp dụng</span> : badge(shop.on)}
            {shop.result && <strong>{shop.result}</strong>}
            {shopExplain && <ExplainButton controls={shopId} onToggle={() => toggle("shop")} open={explained === "shop"} title={shop.result!} />}
          </p>
          {shopExplain && explained === "shop" && <ExplainPanel explain={shopExplain} id={shopId} onClose={() => setExplained(null)} title={shop.result!} />}
          {shop.text && <p>{shop.text}</p>}
          {shop.items.length > 0 && (
            <ul aria-label="Đang áp dụng trong kỳ này" className="fc-overview-items">
              {shop.items.map((item) => (
                <li key={item.key}>
                  <span className="fc-overview-item"><span>{item.label}</span><span>{item.days}</span></span>
                  {item.note && <small>{item.note}</small>}
                </li>
              ))}
            </ul>
          )}
          {shop.unknown.length > 0 && (
            <div className="fc-overview-idle">
              {shop.items.length > 0 && <p className="bd-modal-note">{UNKNOWN_TEXT}</p>}
              <ul className="fc-overview-items">{shop.unknown.map((item) => <li key={item.key}><span className="fc-overview-item"><span>{item.label}</span><span>{item.days}</span></span></li>)}</ul>
            </div>
          )}
          {shop.idle.length > 0 && (
            <div className="fc-overview-idle">
              <strong>{shop.items.length ? "Đã đủ điều kiện nhưng chưa áp dụng trong kỳ này" : "Các điều chỉnh đã đủ điều kiện sử dụng"}</strong>
              {shop.items.length
                ? <ul className="fc-overview-items">{shop.idle.map((item) => <li key={item.key}><span className="fc-overview-item"><span>{item.label}</span><span>{item.days}</span></span></li>)}</ul>
                : <ul className="fc-overview-names">{shop.idle.map((item) => <li key={item.key}>{item.label}</li>)}</ul>}
              {!shop.items.length && (
                <Button className="sb-link" onClick={() => goTo(TRACKED_ID)} size="sm" type="button" variant="link">Xem các điều chỉnh hệ thống theo dõi →</Button>
              )}
            </div>
          )}
          {hasDays && (
            <GuideRow description="Mức thay đổi của từng ngày và các yếu tố được áp dụng" onToggle={() => flip("days")} open={open.has("days")} small title="Xem lịch điều chỉnh từng ngày">
              <FactorDays detail={detail} unit={unit} />
              {weekdays.length > 0 && (
                <details className="fc-fold">
                  <summary><span className="fc-fold-text"><strong>Xem điều chỉnh theo thứ trong tuần</strong></span></summary>
                  <div className="fc-fold-body"><WeekdayTable groups={weekdays} /></div>
                </details>
              )}
            </GuideRow>
          )}
        </article>
      </div>
      {caution && (
        <section aria-label="Cần lưu ý kết quả điều chỉnh" className="fc-caution">
          <strong>Cần lưu ý kết quả điều chỉnh</strong>
          <p>{caution}</p>
          <Button className="sb-link" onClick={() => goTo(WEEKS_ID)} size="sm" type="button" variant="link">Xem kết quả kiểm tra từng tuần →</Button>
        </section>
      )}
    </>
  );
}

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";

import { aiInsightsApi, type ForecastCorrection, type ForecastDetail, type ForecastFactorsResult } from "@/api/ai-insights";
import { useLoad } from "@/pages/purchases/shared";
import { factorRows, rowGuide, stateLabel, type FactorRow } from "../replenishment/forecast-factors";
import {
  adjustCaution, adjustOverview, adjustWeeks, appliedDays, appliedWeekdays, dayBreakdowns, factorGroups, inUseLine, rowState, shopResultExplain, stateCounts, type AdjustOverview,
} from "./adjust-summary";
import { AdjustWeeks, EffectCards, FactorDays, LevelBasis, TraitTable, WeekdayTable } from "./forecast-tab";
import { EVENT_NAMES } from "../charts/forecast-explain";
import { guideHref } from "./guide-link";
import { shopTraits } from "./forecast-summary";
import { GuideLink } from "./guide-link";
import { ExplainButton, ExplainPanel, GuideRow, Spoken, SummaryBlock } from "./summary-block";
import { LEVEL_EXPLANATION } from "./level-correction";
import { UNKNOWN_TEXT } from "./adjust-summary";

/** Where layer 1's links take the owner: the weekly check and the tracked adjustments, further down the tab. */
const WEEKS_ID = "fc-adjust-weeks";
const TRACKED_ID = "fc-adjust-tracked";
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
  if (loading) return <p className="bd-modal-note" role="status">Đang tải dự báo…</p>;
  const ready = detail?.status === "OK";
  const correction = ready ? detail.forecast.details?.correction : undefined;
  const overview = adjustOverview(detail, unit);
  const rows = factors.data?.factors ? factorRows(factors.data.factors, correction, variantId) : [];
  const groups = factorGroups(rows);
  const traits = shopTraits(factors.data?.factors, variantId, detail);
  const applied = appliedDays(detail);
  const weeks = adjustWeeks(detail);

  return (
    <div className="sb-stack fc-tab">
      {/* No expand icon for the whole block: each detail opens by name, where it belongs, and only when it has something. */}
      <SummaryBlock title="Điều chỉnh đang áp dụng">
        {overview && ready
          ? <Overview caution={adjustCaution(weeks)} correction={correction} detail={detail} overview={overview} unit={unit} />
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
          : groups.length ? <TrackedFactors applied={applied} rows={rows} />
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

/**
 * Every adjustment the system keeps track of: counted by state (each count filters the list to its rows), which of those in
 * use move this forecast's next 28 days, and the rows by kind, each kind folded under one line that sums it up.
 */
function TrackedFactors({ rows, applied }: { rows: FactorRow[]; applied: Record<string, string> | null }) {
  const [filter, setFilter] = useState<ReturnType<typeof rowState> | null>(null);
  const counts = stateCounts(rows);
  const line = inUseLine(rows, applied);
  const shown = filter ? rows.filter((row) => rowState(row) === filter) : null;
  return (
    <>
      <p>Hệ thống đang theo dõi {rows.length} mục điều chỉnh.</p>
      <div aria-label="Lọc theo trạng thái" className="fc-state-counts" role="group">
        {counts.map((entry) => (
          <button aria-pressed={filter === entry.state} className={`fc-state-count ${entry.state.toLowerCase()}`} key={entry.state}
            onClick={() => setFilter((value) => (value === entry.state ? null : entry.state))} type="button">
            <strong>{entry.count}</strong><span>{entry.label}</span>
          </button>
        ))}
      </div>
      {line && <p>{line}</p>}
      <p className="bd-modal-note">Điều chỉnh ở trạng thái Đang dùng đã đủ điều kiện sử dụng, nhưng chỉ tác động đến dự báo khi có hoàn cảnh tương ứng. Ví dụ, điều chỉnh khuyến mãi chỉ được áp dụng vào những ngày có khuyến mãi.</p>
      {shown ? (
        <section aria-label="Các điều chỉnh theo trạng thái đã chọn" className="fc-factor-filtered">
          <p className="bd-modal-note">Đang lọc: {counts.find((entry) => entry.state === filter)?.label}. Chọn lại trạng thái để xem tất cả.</p>
          <FactorRowsTable applied={applied} rows={shown} />
        </section>
      ) : (
        <div className="fc-folds">
          {factorGroups(rows).map((group) => (
            <details className="fc-fold" key={group.key}>
              <summary>
                <span className="fc-fold-text"><strong>{group.title}</strong><small aria-label={group.summary} className="fc-fold-states">{group.parts.map((part) => <span className={`fc-factor-state ${part.state.toLowerCase()}`} key={part.state}>{part.text}</span>)}</small></span>
              </summary>
              <div className="fc-fold-body"><FactorRowsTable applied={applied} rows={group.rows} /></div>
            </details>
          ))}
        </div>
      )}
      <p className="bd-modal-note">
        Hệ thống học các đặc điểm bán hàng từ từng mặt hàng, nhóm mặt hàng có phản ứng tương đồng hoặc toàn cửa hàng. Mỗi điều chỉnh
        chỉ được áp dụng khi đạt các điều kiện về dữ liệu và kiểm tra tương ứng. Những điều chỉnh chưa đủ điều kiện vẫn tiếp tục được
        theo dõi và đánh giá lại. Hệ thống kiểm tra cả hiệu quả của từng điều chỉnh và kết quả khi kết hợp với các điều chỉnh đang sử dụng.
      </p>
    </>
  );
}

function FactorRowsTable({ rows, applied }: { rows: FactorRow[]; applied: Record<string, string> | null }) {
  return (
    <div className="bd-table-wrap">
      <table className="bd-table fc-factor-table">
        <caption className="sr-only">Các yếu tố có thể điều chỉnh dự báo và trạng thái của từng yếu tố</caption>
        <thead><tr><th>Yếu tố điều chỉnh</th><th>Phạm vi học</th><th>Trạng thái</th><th>Áp dụng trong 28 ngày tới</th></tr></thead>
        {/* Each factor's detail runs the table's full width on its own row, under the factor. */}
        {rows.map((row) => (
          <tbody className="fc-factor-item" key={row.key}>
            <tr>
              <th scope="row">{row.label}</th>
              <td>{row.scope}</td>
              <td><span className={`fc-factor-state ${row.state.toLowerCase()}`}>{stateLabel(row)}</span></td>
              <td>{row.state !== "IN_USE" ? "Không áp dụng" : applied?.[row.key] ?? "Chưa áp cho mặt hàng này"}</td>
            </tr>
            <tr className="fc-factor-detail">
              <td colSpan={4}>
                {row.text}{" "}
                <a aria-label={`Cách tính: ${row.label}`} className="fc-row-guide" href={guideHref(rowGuide(row.key))} rel="noreferrer" target="_blank">Cách tính</a>
              </td>
            </tr>
          </tbody>
        ))}
      </table>
    </div>
  );
}

const amountOf = (value: number, unit: string) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ${unit}`;

/**
 * Layer 1, alike for every product: the 28 days before and after, then the level correction and the shop's factors, each with
 * its detail opening by name inside its own card, and a note when the checked weeks say the adjustments made things worse.
 */
function Overview({ overview, unit, correction, detail, caution }: {
  overview: AdjustOverview; unit: string; correction?: ForecastCorrection; detail: ForecastDetail; caution: string | null;
}) {
  const [explained, setExplained] = useState<"level" | "shop" | null>(null);
  // Each detail opens on its own: the basis and the calendar can be read side by side.
  const [open, setOpen] = useState<ReadonlySet<"level" | "days">>(new Set());
  const flip = (which: "level" | "days") => setOpen((value) => { const next = new Set(value); if (!next.delete(which)) next.add(which); return next; });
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
            <GuideRow description="Các điều kiện và số liệu dùng để đối chiếu" onToggle={() => flip("level")} open={open.has("level")} small title="Xem căn cứ tự điều chỉnh mức bán">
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

import { useId, useState } from "react";

import { aiInsightsApi, type ForecastCorrection, type ForecastDetail, type ForecastFactorsResult } from "@/api/ai-insights";
import { useLoad } from "@/pages/purchases/shared";
import { factorRows, rowGuide, stateLabel, type FactorRow } from "../replenishment/forecast-factors";
import {
  adjustOverview, adjustWeeks, appliedDays, appliedWeekdays, factorGroups, inUseLine, rowState, shopResultExplain, stateCounts, type AdjustOverview,
} from "./adjust-summary";
import { AdjustWeeks, EffectCards, FactorDays, LevelConditions, TraitTable, WeekdayTable } from "./forecast-tab";
import { guideHref } from "./guide-link";
import { shopTraits } from "./forecast-summary";
import { GuideLink } from "./guide-link";
import { ExplainButton, ExplainPanel, Spoken, SummaryBlock } from "./summary-block";
import { LEVEL_EXPLANATION } from "./level-correction";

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

  return (
    <div className="sb-stack fc-tab">
      <SummaryBlock
        detail={ready ? (
          <>
            <WeekdayTable groups={appliedWeekdays(detail)} />
            <FactorDays detail={detail} unit={unit} />
          </>
        ) : undefined}
        title="Điều chỉnh đang áp dụng"
      >
        {overview ? <Overview correction={correction} overview={overview} unit={unit} /> : <p>Chưa có dự báo nên chưa có điều chỉnh nào.</p>}
      </SummaryBlock>

      {adjustWeeks(detail).length > 0 && (
        <SummaryBlock title="Kết quả kiểm tra từng tuần">
          <AdjustWeeks detail={detail} unit={unit} />
        </SummaryBlock>
      )}

      <SummaryBlock title="Các điều chỉnh hệ thống theo dõi">
        {factors.loading ? <p className="bd-modal-note" role="status">Đang tải…</p>
          : groups.length ? <TrackedFactors applied={applied} rows={rows} />
            : <p>Cửa hàng chưa có đủ lần phân tích để đo các điều chỉnh.</p>}
      </SummaryBlock>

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

/** Layer 1, alike for every product: the 28 days before and after, then the level correction and the shop's factors. */
function Overview({ overview, unit, correction }: { overview: AdjustOverview; unit: string; correction?: ForecastCorrection }) {
  const [explained, setExplained] = useState<"level" | "shop" | null>(null);
  const levelId = useId(), shopId = useId();
  const toggle = (which: "level" | "shop") => setExplained((value) => (value === which ? null : which));
  const amount = (value: number) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ${unit}`;
  const badge = (on: boolean) => <span className={`td-badge ${on ? "good" : "limited"}`}>{on ? "Đang áp dụng" : "Chưa áp dụng"}</span>;
  const { totals, level, shop } = overview;
  const shopExplain = shopResultExplain(shop, unit);
  return (
    <>
      {totals && (
        <div aria-label="Dự báo 28 ngày tới trước và sau điều chỉnh" className="fc-overview-totals" role="group">
          <div><span>Dự báo gốc — 28 ngày tới</span><strong>{amount(totals.model)}</strong></div>
          <div><span>Sau điều chỉnh</span><strong>{amount(totals.served)}</strong></div>
          <p>{totals.change}</p>
        </div>
      )}
      <div className="fc-overview-cards">
        <article aria-label="Tự điều chỉnh mức bán" className="fc-overview-card">
          <h5>Tự điều chỉnh mức bán <ExplainButton controls={levelId} onToggle={() => toggle("level")} open={explained === "level"} title="Tự điều chỉnh mức bán" /></h5>
          {explained === "level" && <ExplainPanel explain={LEVEL_EXPLANATION} id={levelId} onClose={() => setExplained(null)} title="Tự điều chỉnh mức bán" />}
          <p className="fc-overview-status">{badge(level.on)}{level.result && <strong>{level.result}</strong>}</p>
          {level.text && <p>{level.text}</p>}
          <LevelConditions correction={correction} />
        </article>
        <article aria-label="Yếu tố của cửa hàng" className="fc-overview-card">
          <h5>Yếu tố của cửa hàng</h5>
          <p className="fc-overview-status">
            {badge(shop.on)}{shop.result && <strong>{shop.result}</strong>}
            {shopExplain && <ExplainButton controls={shopId} onToggle={() => toggle("shop")} open={explained === "shop"} title={shop.result!} />}
          </p>
          {shopExplain && explained === "shop" && <ExplainPanel explain={shopExplain} id={shopId} onClose={() => setExplained(null)} title={shop.result!} />}
          {shop.text && <p>{shop.text}</p>}
          {shop.items.length > 0 && (
            <ul className="fc-overview-items">
              {shop.items.map((item) => (
                <li key={item.key}>
                  <span>{item.label} · {item.days}</span>
                  {item.note && <small>{item.note}</small>}
                </li>
              ))}
            </ul>
          )}
          {shop.idle && <p className="bd-modal-note">{shop.idle}</p>}
        </article>
      </div>
    </>
  );
}

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";

import { aiInsightsApi, type ForecastDetail, type ForecastFactorsResult } from "@/api/ai-insights";
import { useLoad } from "@/pages/purchases/shared";
import { factorRows, type FactorRow } from "../replenishment/forecast-factors";
import { adjustOverview, traitAdjustments } from "./adjust-summary";
import { snapshotNote, trackedPurposes } from "./tracked-factors";
import { TrackedFactorsView, type RowAsk } from "./tracked-factors-view";
import { AppliedAdjustments } from "./adjust-overview";
import { EffectCards } from "./forecast-tab";
import { weeklyCheck } from "./weekly-check";
import { WeeklyCheckView } from "./weekly-check-view";
import { effectText, shopTraits, type TraitCard } from "./forecast-summary";
import { GuideLink } from "./guide-link";
import { GuideRow, SummaryBlock } from "./summary-block";

/** Where layer 1's links take the owner: the weekly check and the tracked adjustments, further down the tab. */
const WEEKS_ID = "fc-adjust-weeks";
const TRACKED_ID = "fc-adjust-tracked";
const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

const TRAITS_LEAD = "Cho biết mặt hàng hoặc các mặt hàng cùng loại từng bán nhiều hơn hay ít hơn ngày thường trong những dịp nhất định.";
const TRAITS_NOTE = "Đây là đặc điểm được ước tính từ lịch sử bán hàng, không phải mức điều chỉnh dự báo.";
/** The cards layer 1 shows; the rest are in the detail. */
const TRAIT_CARDS = 4;

/**
 * The tab "Điều chỉnh theo cửa hàng": what the shop's own history changed in this forecast (A), every adjustment the
 * system keeps track of and where each stands (B), and what the sales history shows, for reference only (C).
 */
export function AdjustTab({ detail, loading, variantId, unit = "cái" }: {
  detail: ForecastDetail | null; loading: boolean; variantId: string; unit?: string;
}) {
  const factors = useLoad<ForecastFactorsResult>(() => aiInsightsApi.forecastFactors(), []);
  // Each ask from block C opens layer 1's level basis and scrolls to it.
  const [levelAsk, setLevelAsk] = useState(0);
  const [rowAsk, setRowAsk] = useState<RowAsk>(null);
  if (loading) return <p className="bd-modal-note" role="status">Đang tải dự báo…</p>;
  const ready = detail?.status === "OK";
  const correction = ready ? detail.forecast.details?.correction : undefined;
  const overview = adjustOverview(detail, unit);
  const rows = factors.data?.factors ? factorRows(factors.data.factors, correction, variantId) : [];
  const purposes = trackedPurposes(rows, detail, factors.data?.factors, variantId);
  const traits = shopTraits(factors.data?.factors, variantId);
  const askRow = (key: string | null) => setRowAsk((value) => ({ key, n: (value?.n ?? 0) + 1 }));
  const check = weeklyCheck(detail, unit);
  const viewKey = `${variantId}:${detail?.run?.id ?? ""}:${detail?.asOf ?? ""}`;
  const levelLink = overview && ready && correction ? () => setLevelAsk((value) => value + 1) : null;

  return (
    <div className="sb-stack fc-tab">
            <SummaryBlock className="aa-block" title="Điều chỉnh đang áp dụng">
        {overview && ready
          ? (
            <AppliedAdjustments
              correction={correction} detail={detail} key={`${variantId}:${detail.run?.id ?? ""}:${detail.asOf ?? ""}`} levelAsk={levelAsk}
              onShowTracked={() => (purposes.length ? askRow(overview.idle[0] ?? null) : goTo(TRACKED_ID))} overview={overview} unit={unit}
            />
          )
          : <p>Chưa có dự báo để xác định các điều chỉnh đang áp dụng.</p>}
      </SummaryBlock>

      {check && (
        <div id={WEEKS_ID}>
          <SummaryBlock className="wc-block" title="Kết quả kiểm tra từng tuần">
            <WeeklyCheckView check={check} key={viewKey} unit={unit} />
          </SummaryBlock>
        </div>
      )}

      <div id={TRACKED_ID}>
        <SummaryBlock className="tf-block" title="Các điều chỉnh hệ thống theo dõi">
          {factors.loading ? <p className="bd-modal-note" role="status">Đang tải thông tin điều chỉnh…</p>
            : factors.error ? (
              <p className="tf-error" role="alert">
                Chưa tải được thông tin các điều chỉnh.{" "}
                <Button className="sb-link" onClick={factors.reload} size="sm" type="button" variant="link">Thử lại</Button>
              </p>
            )
              : purposes.length && factors.data?.factors
                ? <TrackedFactorsView ask={rowAsk} detail={detail} key={`${viewKey}:${factors.data.measuredBy ?? ""}`} note={snapshotNote(factors.data.measuredBy, detail)} onLevelBasis={levelLink} purposes={purposes} />
                : <p>Chưa có kết quả học và kiểm chứng các điều chỉnh để hiển thị.</p>}
        </SummaryBlock>
      </div>

      <SummaryBlock title="Đặc điểm bán hàng trong lịch sử">
        {factors.loading ? <p className="bd-modal-note" role="status">Đang tải…</p>
          : traits.cards.length ? <HistoryTraits cards={traits.cards} detail={detail} onRow={askRow} rows={rows} /> : <p>{traits.intro}</p>}
      </SummaryBlock>

      <GuideLink section="dieu-chinh">Tìm hiểu cách hệ thống tự điều chỉnh</GuideLink>
    </div>
  );
}

/**
 * Block D: how the product or its category sold on promotions and occasions against ordinary days. Layer 1 the cards, with a
 * figure and its source only; the detail lists each trait, opening by its icon to how it was read and the adjustments of the
 * same days, as block C has them. The figures are not the forecast's adjustments and are said so once.
 */
function HistoryTraits({ cards, rows, detail, onRow }: { cards: TraitCard[]; rows: FactorRow[]; detail: ForecastDetail | null; onRow: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set());
  const flip = (key: string) => setShown((value) => { const next = new Set(value); if (!next.delete(key)) next.add(key); return next; });
  const id = useId();
  const more = cards.length - TRAIT_CARDS;
  return (
    <>
      <p>{TRAITS_LEAD}</p>
      <EffectCards
        items={cards.slice(0, TRAIT_CARDS).map((card) => ({
          key: card.key, title: card.title, effect: card.change, flat: card.change === null,
          points: card.direction ? [card.direction, card.source] : [card.source],
        }))}
        label="Đặc điểm bán hàng đã ghi nhận"
        neutral
      />
      {more > 0 && <p className="bd-modal-note">Còn {more} đặc điểm khác trong phần chi tiết.</p>}
      <p className="bd-modal-note">{TRAITS_NOTE}</p>
      <GuideRow description="Nguồn số liệu, phạm vi quan sát và điều chỉnh liên quan" onToggle={() => setOpen((value) => !value)} open={open} title="Xem chi tiết đặc điểm bán hàng">
        <ul aria-label="Chi tiết đặc điểm bán hàng" className="fc-traits">
          {cards.map((card) => {
            const opened = shown.has(card.key);
            const panel = `${id}-${card.key}`;
            return (
              <li className={`fc-trait${opened ? " open" : ""}`} key={card.key}>
                <div className="fc-trait-head">
                  <span className="fc-factor-name">
                    <button aria-controls={panel} aria-expanded={opened} aria-label={`${opened ? "Ẩn" : "Xem"} chi tiết: ${card.title}`} className="sb-toggle fc-row-toggle"
                      onClick={() => flip(card.key)} title={opened ? "Ẩn chi tiết" : "Xem chi tiết"} type="button">
                      <ChevronDown aria-hidden="true" size={16} />
                    </button>
                    <strong>{card.title}</strong>
                  </span>
                  <b>{card.change === null ? "Gần như không đổi" : effectText(card.change)}</b>
                </div>
                {opened && <TraitDetail card={card} detail={detail} id={panel} onRow={onRow} rows={rows} />}
              </li>
            );
          })}
        </ul>
        <GuideLink section="lich-su-nhom-hang" small>Tìm hiểu cách xác định đặc điểm bán hàng</GuideLink>
      </GuideRow>
    </>
  );
}

/** One trait opened: the estimate, where and on which days it was read, then the adjustments of the same days. */
function TraitDetail({ card, rows, detail, onRow, id }: { card: TraitCard; rows: FactorRow[]; detail: ForecastDetail | null; onRow: (key: string) => void; id: string }) {
  const related = traitAdjustments(card, rows, detail);
  return (
    <div className="fc-row-detail" id={id}>
      <p>{card.estimate}</p>
      <dl className="fc-detail-facts">
        <div><dt>Phạm vi dữ liệu</dt><dd>{card.scope}</dd></div>
        <div><dt>Số lần quan sát</dt><dd>{card.observations}</dd></div>
        <div><dt>Ngày được tính</dt><dd>{card.counted}</dd></div>
      </dl>
      <p className="fc-trait-scope">{card.scopeText}</p>
      <section aria-label="Điều chỉnh liên quan" className="fc-detail-check">
        <h6>Điều chỉnh liên quan</h6>
        {related.map((item) => (
          <div className="fc-trait-adjust" key={item.key ?? "none"}>
            <p className="fc-trait-adjust-head"><strong>{item.label}</strong><span className={`fc-factor-state ${item.stateClass}`}>{item.state}</span></p>
            {(item.value || item.period) && (
              <dl className="fc-detail-facts">
                {item.value && <div><dt>{item.value.label}</dt><dd>{item.value.main}</dd></div>}
                {item.period && <div><dt>Áp dụng trong kỳ dự báo</dt><dd>{item.period}</dd></div>}
              </dl>
            )}
            {item.compare && <p className="bd-modal-note">{item.compare}</p>}
            {item.note && <p className="bd-modal-note">{item.note}</p>}
            {item.key && item.link && <Button className="sb-link" onClick={() => onRow(item.key!)} size="sm" type="button" variant="link">{item.link}</Button>}
          </div>
        ))}
      </section>
    </div>
  );
}

/**
 * Layer 1, alike for every product: the 28 days before and after, then the level correction and the shop's factors, each with
 * its detail opening by name inside its own card, and a note when the checked weeks say the adjustments made things worse.
 */

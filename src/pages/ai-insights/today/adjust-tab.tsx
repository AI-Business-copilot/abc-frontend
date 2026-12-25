import { aiInsightsApi, type ForecastDetail, type ForecastFactorsResult } from "@/api/ai-insights";
import { useLoad } from "@/pages/purchases/shared";
import { ForecastFactorsPanel } from "../replenishment/forecast-check-section";
import { factorRows } from "../replenishment/forecast-factors";
import { adjustTotals, adjustView, adjustWeeks, appliedDays, factorCountLine, totalsLine } from "./adjust-summary";
import { AdjustWeeks, EffectCards, FactorDays, LevelCorrection, TraitTable } from "./forecast-tab";
import { shopTraits } from "./forecast-summary";
import { GuideLink } from "./guide-link";
import { Spoken, SummaryBlock } from "./summary-block";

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
  const view = adjustView(detail);
  const rows = factors.data?.factors ? factorRows(factors.data.factors, correction, variantId) : [];
  const count = factorCountLine(rows);
  const traits = shopTraits(factors.data?.factors, variantId, detail);
  const totals = adjustTotals(detail);
  const applied = appliedDays(detail);

  return (
    <div className="sb-stack fc-tab">
      <SummaryBlock
        detail={ready ? (
          <>
            <FactorDays detail={detail} />
            <LevelCorrection correction={correction} unit={unit} />
          </>
        ) : undefined}
        title="Điều chỉnh đang áp dụng"
      >
        <Spoken text={view.lead} />
        {totals && <Spoken className="fc-adjust-totals" text={totalsLine(totals, unit)} />}
        {view.cards.length > 0 && <EffectCards items={view.cards} label="Điều chỉnh đang áp dụng" />}
        {view.level && <p>{view.level}</p>}
      </SummaryBlock>

      {adjustWeeks(detail).length > 0 && (
        <SummaryBlock title="Kết quả kiểm tra từng tuần">
          <AdjustWeeks detail={detail} unit={unit} />
        </SummaryBlock>
      )}

      <SummaryBlock
        detail={factors.loading || !factors.data?.factors ? undefined : <ForecastFactorsPanel applied={applied} bare correction={correction} data={factors.data} variantId={variantId} withBehaviour={false} />}
        title="Các điều chỉnh hệ thống theo dõi"
      >
        {factors.loading ? <p className="bd-modal-note" role="status">Đang tải…</p>
          : count ? <Spoken text={count} />
            : <p>Cửa hàng chưa có đủ lần phân tích để đo các điều chỉnh.</p>}
        {count && <p className="bd-modal-note">Một điều chỉnh đang dùng chỉ thay đổi dự báo vào những ngày nó áp vào, ví dụ điều chỉnh khuyến mãi chỉ áp vào ngày có khuyến mãi. Mở chi tiết để xem từng điều chỉnh có áp vào 28 ngày tới hay không.</p>}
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

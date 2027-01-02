import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

import { aiInsightsApi, type ForecastDetail, type ForecastFactorsResult } from "@/api/ai-insights";
import { useLoad } from "@/pages/purchases/shared";
import { factorRows } from "../replenishment/forecast-factors";
import { adjustOverview } from "./adjust-summary";
import { snapshotNote, trackedPurposes } from "./tracked-factors";
import { TrackedFactorsView, type RowAsk } from "./tracked-factors-view";
import { AppliedAdjustments } from "./adjust-overview";
import { weeklyCheck } from "./weekly-check";
import { WeeklyCheckView } from "./weekly-check-view";
import { historyTraits } from "./history-traits";
import { HistoryTraitsView } from "./history-traits-view";
import { GuideLink } from "./guide-link";
import { SummaryBlock } from "./summary-block";

/** Where layer 1's links take the owner: the weekly check and the tracked adjustments, further down the tab. */
const WEEKS_ID = "fc-adjust-weeks";
const TRACKED_ID = "fc-adjust-tracked";
const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

/**
 * The tab "Điều chỉnh theo cửa hàng": what the shop's own history changed in this forecast (A), every adjustment the
 * system keeps track of and where each stands (C), and what the sales history shows of the product's own trade (D).
 */
export function AdjustTab({ detail, loading, variantId, unit = "cái", ask = null }: {
  detail: ForecastDetail | null; loading: boolean; variantId: string; unit?: string;
  /** From the forecast tab's block 2: the part of block A to open and bring into view, counted per ask. */
  ask?: { target: "level" | "shop" | "weeks"; n: number } | null;
}) {
  const factors = useLoad<ForecastFactorsResult>(() => aiInsightsApi.forecastFactors(), []);
  // Each ask from block C opens layer 1's level basis and scrolls to it.
  const [levelAsk, setLevelAsk] = useState(0);
  const [rowAsk, setRowAsk] = useState<RowAsk>(null);
  const [shopAsk, setShopAsk] = useState(0);
  useEffect(() => {
    if (!ask) return;
    if (ask.target === "level") setLevelAsk((value) => value + 1);
    else if (ask.target === "shop") setShopAsk((value) => value + 1);
  }, [ask]);
  // The quality block's link brings block B into view once the tab is built, and moves the focus to its title; nothing opens.
  useEffect(() => {
    if (ask?.target !== "weeks" || loading) return;
    let frame = 0;
    let tries = 0;
    const find = () => {
      const box = document.getElementById(WEEKS_ID);
      if (box) {
        box.scrollIntoView?.({ behavior: "smooth", block: "start" });
        const title = box.querySelector<HTMLElement>(".sb-head h4");
        if (title) {
          title.tabIndex = -1;
          title.focus({ preventScroll: true });
        }
      } else if (tries++ < 60) frame = requestAnimationFrame(find);
    };
    frame = requestAnimationFrame(find);
    return () => cancelAnimationFrame(frame);
  }, [ask, loading]);
  if (loading) return <p className="bd-modal-note" role="status">Đang tải dự báo…</p>;
  const ready = detail?.status === "OK";
  const correction = ready ? detail.forecast.details?.correction : undefined;
  const overview = adjustOverview(detail, unit);
  const rows = factors.data?.factors ? factorRows(factors.data.factors, correction, variantId) : [];
  const purposes = trackedPurposes(rows, detail, factors.data?.factors, variantId);
  const traits = historyTraits(factors.data?.factors, variantId, new Set(purposes.flatMap((purpose) => purpose.items.map((item) => item.key))));
  const askRow = (key: string | null) => setRowAsk((value) => ({ key, n: (value?.n ?? 0) + 1 }));
  const check = weeklyCheck(detail, unit);
  const viewKey = `${variantId}:${detail?.run?.id ?? ""}:${detail?.asOf ?? ""}`;
  const levelLink = overview && ready && correction ? () => setLevelAsk((value) => value + 1) : null;
  // Block A's calendar of the days, from block B when every checked total was held: only when this forecast has one to show.
  const currentDays = overview?.shop.open && ready && detail.forecast.details?.selectionReason === "MODEL" ? () => setShopAsk((value) => value + 1) : null;

  return (
    <div className="sb-stack fc-tab">
            <SummaryBlock className="aa-block" title="Điều chỉnh đang áp dụng">
        {overview && ready
          ? (
            <AppliedAdjustments
              detail={detail} key={`${variantId}:${detail.run?.id ?? ""}:${detail.asOf ?? ""}`} levelAsk={levelAsk} shopAsk={shopAsk}
              onShowTracked={() => (purposes.length ? askRow(overview.idle[0] ?? null) : goTo(TRACKED_ID))} overview={overview} unit={unit}
            />
          )
          : <p>Chưa có dự báo để xác định các điều chỉnh đang áp dụng.</p>}
      </SummaryBlock>

      {check && (
        <div id={WEEKS_ID}>
          <SummaryBlock className="wc-block" title="Kết quả kiểm tra từng tuần">
            <WeeklyCheckView check={check} key={viewKey} onShowCurrent={currentDays} unit={unit} />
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

      <SummaryBlock className="ht-block" title="Đặc điểm bán hàng trong lịch sử">
        {factors.loading ? <p className="ht-empty" role="status">Đang tải thông tin đặc điểm bán hàng…</p>
          : factors.error ? (
            <p className="ht-empty" role="alert">
              Chưa tải được thông tin đặc điểm bán hàng.{" "}
              <Button className="sb-link" onClick={factors.reload} size="sm" type="button" variant="link">Thử lại</Button>
            </p>
          )
            : <HistoryTraitsView key={`${variantId}:${factors.data?.measuredBy ?? ""}`} onRow={askRow} view={traits} />}
      </SummaryBlock>

      <GuideLink section="dieu-chinh">Tìm hiểu cách hệ thống tự điều chỉnh</GuideLink>
    </div>
  );
}

/**
 * Layer 1, alike for every product: the 28 days before and after, then the level correction and the shop's factors, each with
 * its detail opening by name inside its own card, and a note when the checked weeks say the adjustments made things worse.
 */

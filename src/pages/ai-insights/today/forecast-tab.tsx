import { Suspense, lazy, useState } from "react";

import { aiInsightsApi, type ForecastDetail, type ForecastHistory } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/pages/purchases/shared";
import { shopToday } from "../hide-utils";
import { levelCorrectionView } from "./level-correction";
import {
  checkMetrics, replayMetrics, daySpan, salesOutlook, technicalView, NO_CUTOFF_TEXT, type SalesOutlook, type TechView,
} from "./forecast-summary";
import { salesForecast, type WaitContext } from "./sales-overview";
import { GuideLink } from "./guide-link";
import { qualityBlock } from "./quality-block";
import { ForecastQuality } from "./quality-view";
import { APART, effectWords, factorBlock, LEGACY_NOTE, periodWords, type FactorBlock, type MeasuredRow } from "./factor-block";
import { GuideRow, InlineExpandContext, SummaryBlock } from "./summary-block";

const SalesForecastChart = lazy(() => import("../charts/sales-forecast-chart").then((module) => ({ default: module.SalesForecastChart })));

const loadingChart = <p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>;

const CHECK_MARKS = { PASS: "Đạt", FAIL: "Chưa đạt", SKIPPED: "Chưa xét" } as const;

/** The four conditions of a level decision in the order they are checked, each with what it needs and what was found. */
export function LevelChecks({ checks }: { checks: LevelCorrectionChecks }) {
  return (
    <ol aria-label="Điều kiện tự điều chỉnh" className="fc-level-checks">
      {checks.map((check) => (
        <li key={check.key} className={check.state.toLowerCase()}>
          <span className="fc-check-state">{CHECK_MARKS[check.state]}</span>
          <span>{check.title}<small>{check.need}</small>{check.detail && check.state !== "SKIPPED" && <small>{check.detail}</small>}</span>
        </li>
      ))}
    </ol>
  );
}
type LevelCorrectionChecks = NonNullable<ReturnType<typeof levelCorrectionView>>["checks"];

/** What the alert tab's suggestion rests on, carried over from its link: each demand on its own line, only as verified. */
function CarriedDemand({ context }: { context: WaitContext }) {
  return (
    <section aria-label="Nhu cầu bán dùng để tính đề xuất nhập hàng" className="fs-carried">
      <h5>Nhu cầu bán dùng để tính đề xuất nhập hàng</h5>
      <dl>
        {context.wait && <div><dt>Trong thời gian chờ hàng · {daySpan(context.wait.from, context.wait.to)}</dt><dd>{context.wait.value}</dd></div>}
        {context.after && <div><dt>Sau khi nhận hàng · {daySpan(context.after.from, context.after.to)}</dt><dd>{context.after.value}</dd></div>}
      </dl>
    </section>
  );
}

/** The chart of what sold and what is expected, as accepted: by week when every day is there, else by day. */
function SalesChart({ detail, outlook, unit }: { detail: ForecastDetail; outlook: SalesOutlook; unit: string }) {
  return (
    <Suspense fallback={loadingChart}>
      <SalesForecastChart
        asOf={detail.asOf} closed={detail.closedRanges ?? []} daily={detail.status === "OK" ? detail.forecast.dailyRates : null} history={detail.history}
        stale={!!detail.stale} stockoutDays={outlook.stockoutDays} today={shopToday()} unit={unit} unknownDays={outlook.unknownDays}
      />
    </Suspense>
  );
}

/**
 * The sales forecast in one reading (round 3): the 28 days with their range, the 7 and 14 days in a line, the two bases the
 * 28 days are held against with a verdict naming each, and the chart right under them, nothing folded. A product that sold
 * nothing and is expected to sell nothing reads in a few lines, with its chart behind one row. Coming from the alert tab's
 * link, the two demands its suggestion rests on come first.
 */
function SalesOverview({ detail, outlook, unit, context }: { detail: ForecastDetail | null; outlook: SalesOutlook; unit: string; context: WaitContext | null }) {
  const [chartOpen, setChartOpen] = useState(false);
  const view = salesForecast(detail, unit, shopToday());
  const stale = view?.stale ?? [];
  const history = !!detail && detail.history.length > 0;
  return (
    <>
      {context && <CarriedDemand context={context} />}
      {stale.length > 0 && (
        <p className={`fs-stale${detail?.stale ? " warn" : ""}`} role="status">
          {detail?.stale ? <><strong>{stale[0]}</strong> {stale.slice(1).join(" ")}</> : stale.join(" ")}
        </p>
      )}
      {!view && <p className="fc-sales-message">{detail ? outlook.message : "Chưa có dự báo cho mặt hàng này."}</p>}
      {view && (
        <div className="fs-result">
          <p className="fs-label">{view.label}</p>
          {view.kind === "ZERO" ? (
            <>
              <p className="fs-zero">Dự kiến bán <strong>{view.main}</strong>.</p>
              {view.zero.map((line) => <p className="fs-line" key={line}>{line}</p>)}
            </>
          ) : (
            <>
              <div className="fs-main-row">
                <div className="fs-main">
                  {view.main ? <strong className="fs-figure">{view.main}</strong> : <p className="fs-missing">{view.missing}</p>}
                  {view.main && <span className="fs-caption">Dự kiến bán</span>}
                </div>
                {view.range && (
                  <div className="fs-range">
                    <span className="fs-caption">{view.range.label}</span>
                    <strong>{view.range.text}</strong>
                  </div>
                )}
              </div>
              <p className="fs-line">Nếu có đủ hàng để bán.{view.range ? ` ${view.range.note}` : ""}</p>
              {view.short.length > 0 && <p className="fs-short">{view.short.map((line, index) => <span key={line}>{index > 0 && <span aria-hidden="true" className="fs-dot">·</span>}{line}</span>)}</p>}
              {view.method && <p className="fs-line">{view.method}</p>}
            </>
          )}
          {view.closed && <p className="fs-line">{view.closed}</p>}
        </div>
      )}
      {view?.compare && (
        <section aria-label="Đối chiếu trong kỳ 28 ngày" className="fs-compare">
          <h5>Đối chiếu trong kỳ 28 ngày</h5>
          {view.compare.rows.length > 0 && (
            <dl>
              {view.compare.rows.map((row) => (
                <div className="fs-base" key={row.key}>
                  <dt>{row.label}</dt>
                  <dd className="fs-base-value">{row.value}</dd>
                  {row.remark && <dd className="fs-base-remark">{row.remark}</dd>}
                  {row.notes.map((note) => <dd className="fs-base-note" key={note}>{note}</dd>)}
                </div>
              ))}
            </dl>
          )}
          {view.compare.joint && <p className="fs-base-remark">{view.compare.joint}</p>}
          {view.compare.empty && <p className="fs-line">{view.compare.empty}</p>}
        </section>
      )}
      {detail && history && (view?.kind === "ZERO" ? (
        <div className="sb-guides">
          <GuideRow description="Số bán và diễn biến dự kiến" onToggle={() => setChartOpen((value) => !value)} open={chartOpen} title="Xem biểu đồ bán hàng">
            <SalesChart detail={detail} outlook={outlook} unit={unit} />
          </GuideRow>
        </div>
      ) : <SalesChart detail={detail} outlook={outlook} unit={unit} />)}
      {view?.kind === "READY" && (
        <p className="fs-guides">
          <GuideLink section="khoang-du-bao" small>Tìm hiểu về khoảng dự báo</GuideLink>
          {view.compare?.rows.some((row) => row.key === "usual") && <GuideLink section="muc-ban-ngay-thuong" small>Tìm hiểu về mức bán ngày thường</GuideLink>}
        </p>
      )}
    </>
  );
}

/** A measured share, neutral (a rise or a fall in sales is not good or bad here), with its period under it. */
function MeasuredList({ rows }: { rows: MeasuredRow[] }) {
  return (
    <ul aria-label="Ảnh hưởng do mô hình ước tính" className="fc-measured">
      {rows.map((row) => (
        <li key={row.key}>
          <div className="fc-measured-name">
            <strong>{row.title}</strong>
            {row.context && <span>{row.context}</span>}
          </div>
          <div className="fc-measured-value">
            <b>{effectWords(row.effect)}</b>
            <span>Kỳ đo: {row.days} ngày</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The second layer: every measured share (any size) with its exact period, then the factors without one. */
function FactorBasis({ block }: { block: FactorBlock }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="fc-period-wrap">
        <table className="fc-period-table fc-basis-table">
          <caption className="sr-only">Căn cứ các yếu tố ảnh hưởng đến dự báo</caption>
          <thead><tr><th scope="col">Yếu tố</th><th scope="col">Ảnh hưởng ước tính</th><th scope="col">Kỳ đo</th></tr></thead>
          <tbody>
            {block.measured.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.title}{row.context && <small>{row.context}</small>}</th>
                <td>{effectWords(row.effect)}{!row.significant && row.effect !== 0 && <small>Dưới 3%</small>}</td>
                <td>{periodWords(row)}</td>
              </tr>
            ))}
            {block.unmeasured.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.title}{row.context && <small>{row.context}</small>}</th>
                <td className="fc-basis-none">{row.state}</td>
                <td className="fc-basis-none">{row.period}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {block.overlap && <p className="fc-sub-note">{block.overlap}</p>}
      {block.legacy && <p className="fc-sub-note">{LEGACY_NOTE}</p>}
      {block.how.length > 0 && (
        <div className="sb-guides fc-sub-guides">
          <GuideRow onToggle={() => setOpen((value) => !value)} open={open} small title="Xem cách ước tính ảnh hưởng">
            {block.how.map((line) => <p key={line}>{line}</p>)}
            <GuideLink section="yeu-to-anh-huong" small>Tìm hiểu về các yếu tố ảnh hưởng</GuideLink>
          </GuideRow>
        </div>
      )}
    </>
  );
}

/**
 * What moves the forecast, only as far as it is measured or applied: the factors the model measured at 3% or more, each with
 * the days it is measured on, then what the adjustments did to the 28 days, then one row to the basis. The 28-day mean says
 * why it is used instead. Nothing here explains the forecast against past sales: that is the first block's.
 */
function FactorOverview({ detail, unit, onShowAdjust }: { detail: ForecastDetail | null; unit: string; onShowAdjust?: () => void }) {
  const [open, setOpen] = useState(false);
  const block = factorBlock(detail, unit);
  const adjust = block.adjust;
  const showModel = block.byModel && (block.significant.length > 0 || block.status.length > 0);
  return (
    <>
      {block.note && <p>{block.note}</p>}
      {block.fallback && (
        <div className="fc-factor-group">
          <p>{block.fallback}</p>
          {block.status.map((line) => <p key={line}>{line}</p>)}
          <GuideLink section="phuong-phap-thay-the" small>Tìm hiểu phương pháp dự báo</GuideLink>
        </div>
      )}
      {showModel && (
        <section aria-label="Ảnh hưởng do mô hình ước tính" className="fc-factor-group">
          <h5>Ảnh hưởng do mô hình ước tính</h5>
          {block.significant.length > 0 && <MeasuredList rows={block.significant} />}
          {block.status.map((line) => <p key={line}>{line}</p>)}
          {block.apart && <p className="fc-factor-aside">{APART}</p>}
          {block.limits.map((limit) => <p className="fc-note" key={limit}>{limit}</p>)}
        </section>
      )}
      {adjust && (
        <section aria-label="Điều chỉnh đã áp dụng" className="fc-factor-group">
          <h5>Điều chỉnh đã áp dụng</h5>
          {adjust.pair ? (
            <div className="fc-adjust-pair">
              <dl>
                <div><dt>Dự báo gốc 28 ngày</dt><dd>{adjust.pair.model}</dd></div>
                <span aria-hidden="true" className="fc-adjust-arrow">→</span>
                <div><dt>Sau điều chỉnh</dt><dd>{adjust.pair.served}</dd></div>
              </dl>
              <p className="fc-adjust-change">{adjust.change}</p>
              {adjust.source && <p className="fc-adjust-source">{adjust.source}</p>}
            </div>
          ) : <p>{adjust.change}</p>}
          {onShowAdjust && <Button className="sb-link" onClick={onShowAdjust} size="sm" type="button" variant="link">Xem phần điều chỉnh →</Button>}
        </section>
      )}
      {block.measured.length > 0 && (
        <div className="sb-guides">
          <GuideRow description="Mức ảnh hưởng, kỳ đo và cách hệ thống ước tính" onToggle={() => setOpen((value) => !value)} open={open} title="Xem căn cứ các yếu tố">
            <FactorBasis block={block} />
          </GuideRow>
        </div>
      )}
    </>
  );
}

/** The run's id, whole and free to wrap, with a button to copy it for a report; says whether the copy worked. */
function RunIdValue({ id }: { id: string }) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const copy = () => {
    if (!navigator.clipboard) { setCopied("failed"); return; }
    void navigator.clipboard.writeText(id).then(() => setCopied("done"), () => setCopied("failed"));
  };
  return (
    <dd className="fi-run-id">
      <code>{id}</code>
      <Button className="sb-link" onClick={copy} size="sm" type="button" variant="link">{copied === "done" ? "Đã sao chép" : "Sao chép"}</Button>
      {copied !== "idle" && <small role="status">{copied === "done" ? "Đã sao chép mã lần dự báo." : "Không sao chép được. Hãy chọn và sao chép mã thủ công."}</small>}
    </dd>
  );
}

/**
 * Block 4: up to which day the sales go; how the forecast was made and what to quote for it behind one row. Keyed by the product
 * and the forecast, so another product or forecast starts folded and with "Sao chép", even when it shares the run's id.
 */
export function ForecastInfo({ tech, variantId }: { tech: TechView; variantId: string }) {
  return <ForecastInfoBody key={`${variantId}:${tech.runId ?? ""}:${tech.saved ?? ""}`} tech={tech} />;
}

function ForecastInfoBody({ tech }: { tech: TechView }) {
  const [open, setOpen] = useState(false);
  if (tech.empty) return <p className="fi-cutoff">{tech.empty}</p>;
  const run = !!(tech.saved || tech.runId);
  return (
    <>
      <p className="fi-cutoff">{tech.cutoff ? <>Dữ liệu bán hàng dùng cho dự báo đến hết ngày <strong>{tech.cutoff}</strong>.</> : NO_CUTOFF_TEXT}</p>
      {(tech.facts.length > 0 || run || tech.warnings.length > 0) && (
        <div className="sb-guides">
          <GuideRow description="Phương pháp, dữ liệu và mã tra cứu" onToggle={() => setOpen((value) => !value)} open={open} title="Xem thông tin kỹ thuật">
            <div className="fi-detail">
              {tech.facts.length > 0 && (
                <section aria-label="Phương pháp và dữ liệu" className="fi-group">
                  <h5>Phương pháp và dữ liệu</h5>
                  <dl className="fi-facts">{tech.facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
                  {tech.note && <p className="fi-note">{tech.note}</p>}
                </section>
              )}
              {run && (
                <section aria-label="Thông tin lần dự báo" className="fi-group">
                  <h5>Thông tin lần dự báo</h5>
                  <dl className="fi-facts">
                    {tech.saved && <div><dt>Bản ghi dự báo cập nhật lúc</dt><dd>{tech.saved}</dd></div>}
                    {tech.runId && <div><dt>Mã lần dự báo</dt><RunIdValue id={tech.runId} /></div>}
                  </dl>
                </section>
              )}
              {tech.warnings.length > 0 && (
                <section aria-label="Lưu ý kỹ thuật" className="fi-group">
                  <h5>Lưu ý kỹ thuật</h5>
                  <ul className="fi-warnings">{tech.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
                </section>
              )}
            </div>
          </GuideRow>
        </div>
      )}
    </>
  );
}

/**
 * The forecast side of an alert, in four blocks with the same layout as the alert tab: the sales forecast (F1), what moves
 * it (F2), how far to trust it (F3) and the forecast's own facts (F5). What the shop's own history adjusted is the next tab.
 * Each block says the main point first; its detail is in rows that open in place (a chevron, as on the alert tab).
 * Loading, a failed read and no forecast at all are one state each, never four blocks saying there is none.
 */
const readTime = (at: number) => new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hour12: false }).format(at);

export function ForecastTab(props: Parameters<typeof ForecastTabBody>[0]) {
  return <InlineExpandContext.Provider value><ForecastTabBody {...props} /></InlineExpandContext.Provider>;
}

function ForecastTabBody({ detail, loading, failed = false, onRetry, refresh = null, variantId, unit = "cái", onShowAdjust, waitContext = null }: {
  detail: ForecastDetail | null; loading: boolean; variantId: string; unit?: string;
  /** The forecast on view was read earlier: reading it again failed (busy while it is being retried). */
  refresh?: { readAt: number; busy: boolean } | null;
  /** The forecast could not be read (not the same as none: a 404 is none). */
  failed?: boolean;
  /** Reads the forecast again, as the hook does; nothing is worked out anew. */
  onRetry?: () => void;
  /** The waiting demand the alert tab showed, when the owner came from its link and it is read from this forecast. */
  waitContext?: WaitContext | null;
  /** Opens the tab of the shop's own adjustments. */
  onShowAdjust?: () => void;
  /** The product the tab is about, so the check can say which one it was run on. */
  product?: { name: string; sku: string } | null;
}) {
  const history = useLoad<ForecastHistory | null>(() => aiInsightsApi.forecastHistory(variantId).catch(() => null), [variantId]);
  if (loading) return <p className="bd-modal-note" role="status">Đang tải dự báo bán hàng…</p>;
  if (!detail && failed) {
    return (
      <div className="sb-stack fc-tab">
        <div className="fc-failed" role="alert">
          <p>Chưa tải được dự báo bán hàng.</p>
          {onRetry && <Button onClick={onRetry} size="sm" type="button" variant="outline">Thử lại</Button>}
        </div>
      </div>
    );
  }
  const correction = detail?.forecast.details?.correction;
  const outlook = salesOutlook(detail);
  // The verdict, the totals, the measures and the method table read the same re-run weeks; the forecasts that were given are
  // the check only when there are none, and keep their own section.
  const replay = replayMetrics(detail, 2);
  const metrics = replay ?? checkMetrics(detail, history.data);
  const quality = qualityBlock(detail, metrics, !replay && history.loading, unit, !!detail?.stale && detail.status === "OK" && !!detail.asOf);
  const tech = technicalView(detail);
  const ready = !!detail && detail.status === "OK" && !!detail.asOf;

  return (
    <div className="sb-stack fc-tab">
      {refresh && detail && (
        <div className="fc-failed fc-refresh-failed" role="alert">
          <p>Chưa cập nhật được dự báo bán hàng. Đang hiển thị kết quả đã tải lúc {readTime(refresh.readAt)}.</p>
          {onRetry && <Button disabled={refresh.busy} onClick={onRetry} size="sm" type="button" variant="outline">{refresh.busy ? "Đang tải lại…" : "Thử lại"}</Button>}
        </div>
      )}
      <SummaryBlock title="Dự báo bán hàng">
        <SalesOverview context={waitContext} detail={detail} outlook={outlook} unit={unit} />
      </SummaryBlock>

      {/* Without a forecast that can be used, the blocks that only explain one are left out, not shown empty. */}
      {ready && (
        <SummaryBlock title="Yếu tố ảnh hưởng đến dự báo">
          <FactorOverview detail={detail} onShowAdjust={onShowAdjust} unit={unit} />
        </SummaryBlock>
      )}

      {ready && (
        <SummaryBlock badge={quality.label ? { label: quality.label, tone: `q-${quality.tone}` } : undefined} className="fq-block" title="Chất lượng dự báo">
          <ForecastQuality block={quality} correction={correction} history={history.data ?? null} historyLoading={history.loading} key={variantId} unit={unit} variantId={variantId} />
        </SummaryBlock>
      )}

      {/* The record of a forecast the service could not make still says up to which day its sales go. */}
      {detail && (
        <SummaryBlock className="fi-block" title="Thông tin dự báo">
          <ForecastInfo tech={tech} variantId={variantId} />
        </SummaryBlock>
      )}
      <GuideLink section="du-bao-ban-hang">Tìm hiểu cách hệ thống dự báo</GuideLink>
    </div>
  );
}

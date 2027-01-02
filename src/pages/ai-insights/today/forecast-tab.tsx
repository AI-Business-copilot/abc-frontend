import { Suspense, lazy, useState, type ReactNode } from "react";

import { aiInsightsApi, type ForecastDetail, type ForecastHistory } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/pages/purchases/shared";
import { shopToday } from "../hide-utils";
import { addDays } from "../charts/chart-utils";
import { levelCorrectionView } from "./level-correction";
import {
  checkMetrics, replayMetrics, daySpan, salesOutlook, technicalView, NO_CUTOFF_TEXT, type LatestRun, type SalesOutlook, type TechView,
} from "./forecast-summary";
import { salesForecast, type WaitContext } from "./sales-overview";
import { GuideLink } from "./guide-link";
import { qualityBlock } from "./quality-block";
import { ForecastQuality } from "./quality-view";
import { factorView, LEGACY_NOTE, type FactorView } from "./factor-block";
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
  // The shop's closed days as they stand today are not marked on a period that is over.
  const ended = !!detail.asOf && addDays(detail.asOf, 28) < shopToday();
  return (
    <Suspense fallback={loadingChart}>
      <SalesForecastChart
        asOf={detail.asOf} closed={ended ? [] : detail.closedRanges ?? []} daily={detail.status === "OK" ? detail.forecast.dailyRates : null} history={detail.history}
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
              <strong className="fs-figure">{view.main}</strong>
              {view.zero.map((line) => <p className="fs-line" key={line}>{line}</p>)}
            </>
          ) : (
            <>
              <div className="fs-main-row">
                <div className="fs-main">
                  {view.main ? <strong className="fs-figure">{view.main}</strong> : <p className="fs-missing">{view.missing}</p>}
                </div>
                {view.range && (
                  <div className="fs-range">
                    <span className="fs-caption">{view.range.label}</span>
                    <strong>{view.range.text}</strong>
                  </div>
                )}
              </div>
              {view.range?.note && <p className="fs-line">{view.range.note}</p>}
              {view.short.length > 0 && <p className="fs-short">{view.short.map((line, index) => <span key={line}>{index > 0 && <span aria-hidden="true" className="fs-dot">·</span>}{line}</span>)}</p>}
              {view.method && <p className="fs-line">{view.method}</p>}
            </>
          )}
          {view.closed && <p className="fs-line">{view.closed}</p>}
        </div>
      )}
      {/* Each base under its own heading, its verdict first to catch; the 28 days are not said again. */}
      {view?.compare && (
        <div className="fs-compare">
          {view.compare.rows.map((row) => (
            <section aria-label={row.title} className={`fs-base-group ${row.key}`} key={row.key}>
              <h5>{row.title}</h5>
              <dl className="fs-base"><div><dt>{row.label}</dt><dd className="fs-base-value">{row.value}</dd></div></dl>
              {row.remark && <p className="fs-base-remark">{marked(row.remark, VERDICT)}</p>}
              {row.notes.map((note) => <p className="fs-base-note" key={note}>{note}</p>)}
            </section>
          ))}
          {view.compare.empty && <p className="fs-line">{view.compare.empty}</p>}
        </div>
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
/** Where a link of block 2 opens tab 3: the level correction's basis or the calendar of the days. */
export type AdjustTarget = "level" | "shop" | "weeks";

/** The second layer: every measured share (any size) with the exact days it covers, then the notes of the result. */
function FactorBasis({ basis }: { basis: NonNullable<FactorView["basis"]> }) {
  return (
    <>
      <div className="fc-period-wrap">
        <table className="fc-period-table fc-basis-table">
          <caption className="sr-only">Căn cứ các yếu tố ảnh hưởng đến dự báo</caption>
          <thead><tr><th scope="col">Yếu tố</th><th scope="col">Ảnh hưởng ước tính</th><th scope="col">Phạm vi tính</th></tr></thead>
          <tbody>
            {basis.rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.title}{row.context && <small>{row.context}</small>}</th>
                <td>{row.value}{row.small && <small>Dưới 3%</small>}</td>
                <td>{row.scope}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {basis.notes.map((note) => <p className="fc-sub-note" key={note}>{note}</p>)}
      <GuideLink section="yeu-to-anh-huong" small>Tìm hiểu về các yếu tố ảnh hưởng</GuideLink>
    </>
  );
}

/**
 * Block 2 (round 3): the factors in the forecast's days, each with its days and facts beside its share, then what the shop's
 * own data adjusted, short, with the way to its basis in tab 3; one row to the basis. The method and the closed days are
 * block 1's: only why and how much here.
 */
function FactorOverview({ detail, unit, onShowAdjust }: { detail: ForecastDetail | null; unit: string; onShowAdjust?: (target?: AdjustTarget) => void }) {
  const [open, setOpen] = useState(false);
  const view = factorView(detail, unit, shopToday());
  const adjust = view.adjust;
  return (
    <>
      {view.note && <p>{view.note}</p>}
      {view.period && <p className="fc-factor-period">{view.period}</p>}
      {view.fallback.length > 0 && (
        <div className="fc-factor-group">
          {view.fallback.map((line) => <p key={line}>{line}</p>)}
          <GuideLink section="phuong-phap-thay-the" small>Tìm hiểu phương pháp dự báo</GuideLink>
        </div>
      )}
      {view.items.length > 0 && (
        <ul aria-label="Các yếu tố ảnh hưởng" className="fc-factors">
          {view.items.map((item) => (
            <li key={item.key}>
              <p className="fc-factor-head"><strong>{item.title}</strong>{item.when && <span> · {item.when}</span>}</p>
              {item.facts.map((fact) => <p className="fc-factor-fact" key={fact}>{fact}</p>)}
              <p className="fc-factor-note">{item.significant ? marked(item.effect, SHARE) : item.effect}</p>
              {item.illustration && <p className="fc-factor-dates">{marked(item.illustration, AMOUNT)}</p>}
            </li>
          ))}
        </ul>
      )}
      {view.summary.map((line) => <p className="fc-factor-line" key={line}>{line}</p>)}
      {view.apart.map((line) => <p className="fc-factor-period" key={line}>{line}</p>)}
      {view.limits.map((limit) => <p className="fc-note" key={limit}>{limit}</p>)}
      {view.legacy && !view.basis && view.byModel && <p className="fc-factor-aside">{LEGACY_NOTE}</p>}
      {adjust && (
        <section aria-label="Điều chỉnh từ dữ liệu cửa hàng" className="fc-factor-group fc-adjust">
          <h5>Điều chỉnh từ dữ liệu cửa hàng</h5>
          {adjust.lines.map((line) => <p key={line}>{marked(line, CHANGE, "fc-adjust-change")}</p>)}
          {onShowAdjust && (
            <p className="fc-adjust-links">
              {adjust.links.map((link) => (
                <Button className="sb-link" key={link.label} onClick={() => onShowAdjust(link.target ?? undefined)} size="sm" type="button" variant="link">{link.label} →</Button>
              ))}
            </p>
          )}
        </section>
      )}
      {view.basis && (
        <div className="sb-guides">
          <GuideRow onToggle={() => setOpen((value) => !value)} open={open} title="Xem căn cứ các yếu tố">
            <FactorBasis basis={view.basis} />
          </GuideRow>
        </div>
      )}
      {!view.basis && view.byModel && view.items.length > 0 && <GuideLink section="yeu-to-anh-huong" small>Tìm hiểu về các yếu tố ảnh hưởng</GuideLink>}
    </>
  );
}

/**
 * The share in a sentence ("tăng 21,2%"), a day's amount ("3,1 chai"), the verdict against a base ("nhiều hơn khoảng 25%",
 * "gần bằng") and what an adjustment changed ("tăng 12%", "giảm 3 chai (khoảng 5%)"): the figures stand out, never the sentence.
 */
const SHARE = /(?:tăng|giảm) [\d.,]+%/g;
const AMOUNT = /(?:dưới )?[\d.,]+ [^\s·.]+(?= ·|\.$)/g;
const VERDICT = /(?:nhiều|ít|cao|thấp) hơn khoảng [\d.,]+%|gần bằng/g;
const CHANGE = /(?:tăng|giảm) (?:dưới )?[\d.,]+(?:%| [^\s(]+(?: \(khoảng [\d.,]+%\))?)/g;
function marked(text: string, pattern: RegExp, className?: string): ReactNode {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(pattern)) {
    parts.push(text.slice(at, match.index), <strong className={className} key={match.index}>{match[0]}</strong>);
    at = match.index + match[0].length;
  }
  parts.push(text.slice(at));
  return parts;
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
      {copied !== "idle" && <small role="status">{copied === "done" ? "Đã sao chép mã lần phân tích." : "Không sao chép được. Hãy chọn và sao chép mã thủ công."}</small>}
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
  // A group of one line keeps no title and no frame of its own.
  const grouped = tech.facts.length > 1;
  return (
    <>
      <div className="fi-lines">
        <p className="fi-cutoff">{tech.cutoff ? <>Dữ liệu bán hàng được xét đến hết ngày <strong>{tech.cutoff}</strong>.</> : NO_CUTOFF_TEXT}</p>
        {tech.saved && <p className="fi-cutoff">{tech.savedWhat} được lưu lúc {tech.saved}.</p>}
        {tech.previous && <p className="fi-cutoff">{tech.previous}</p>}
      </div>
      {(tech.facts.length > 0 || tech.runId || tech.warnings.length > 0) && (
        <div className="sb-guides">
          <GuideRow onToggle={() => setOpen((value) => !value)} open={open} title="Xem thông tin kỹ thuật">
            <div className="fi-detail">
              {tech.facts.length > 0 && (grouped ? (
                <section aria-label="Phương pháp và dữ liệu" className="fi-group">
                  <h5>Phương pháp và dữ liệu</h5>
                  <dl className="fi-facts">{tech.facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
                  {tech.note && <p className="fi-note">{tech.note}</p>}
                </section>
              ) : (
                <dl className="fi-facts fi-plain">{tech.facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
              ))}
              {tech.runId && <dl className="fi-facts fi-plain"><div><dt>Mã lần phân tích</dt><RunIdValue id={tech.runId} /></div></dl>}
              {tech.warnings.length > 1 && (
                <section aria-label="Lưu ý kỹ thuật" className="fi-group">
                  <h5>Lưu ý kỹ thuật</h5>
                  <ul className="fi-warnings">{tech.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
                </section>
              )}
              {tech.warnings.length === 1 && <p className="fi-note">Lưu ý kỹ thuật: {tech.warnings[0]}</p>}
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

function ForecastTabBody({ detail, loading, failed = false, onRetry, refresh = null, variantId, unit = "cái", onShowAdjust, waitContext = null, latestRun = null }: {
  detail: ForecastDetail | null; loading: boolean; variantId: string; unit?: string;
  /** The latest analysis the page read, to tell a forecast of an earlier one; nothing is asked for it. */
  latestRun?: LatestRun;
  /** The forecast on view was read earlier: reading it again failed (busy while it is being retried). */
  refresh?: { readAt: number; busy: boolean } | null;
  /** The forecast could not be read (not the same as none: a 404 is none). */
  failed?: boolean;
  /** Reads the forecast again, as the hook does; nothing is worked out anew. */
  onRetry?: () => void;
  /** The waiting demand the alert tab showed, when the owner came from its link and it is read from this forecast. */
  waitContext?: WaitContext | null;
  /** Opens the tab of the shop's own adjustments. */
  onShowAdjust?: (target?: AdjustTarget) => void;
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
  const outlook = salesOutlook(detail);
  // The verdict, the totals, the measures and the method table read the same re-run weeks; the forecasts that were given are
  // the check only when there are none, and keep their own section.
  const replay = replayMetrics(detail, 2);
  const metrics = replay ?? checkMetrics(detail, history.data);
  const quality = qualityBlock(detail, metrics, !replay && history.loading, unit, !!detail?.stale && detail.status === "OK" && !!detail.asOf, history.data ?? null);
  const tech = technicalView(detail, latestRun);
  const ready = !!detail && detail.status === "OK" && !!detail.asOf;

  return (
    <div className="sb-stack fc-tab fc-forecast">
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
          {/* Tab 3 reads the forecast just loaded: while an older one is shown, its block B is not there to go to. */}
          <ForecastQuality block={quality} key={variantId} onShowWeeks={onShowAdjust && !refresh ? () => onShowAdjust("weeks") : undefined} unit={unit} />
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

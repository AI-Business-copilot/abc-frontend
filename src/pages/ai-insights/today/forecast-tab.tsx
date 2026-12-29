import { Suspense, lazy, useState } from "react";

import { aiInsightsApi, type ForecastDetail, type ForecastHistory } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/pages/purchases/shared";
import { shopToday } from "../hide-utils";
import { levelCorrectionView } from "./level-correction";
import {
  checkMetrics, effectText, replayMetrics, daySpan, salesOutlook, technicalView, NO_CUTOFF_TEXT, type SalesOutlook, type TechView,
} from "./forecast-summary";
import { basesDescription, rangeDetailText, rangeText, salesBases, salesBlock, waitContextText, type BaseLine, type SalesBases, type SalesBlock, type ShownQty, type WaitContext } from "./sales-overview";
import { GuideLink } from "./guide-link";
import { qualityBlock } from "./quality-block";
import { ForecastQuality } from "./quality-view";
import { APART, effectWords, factorBlock, LEGACY_NOTE, periodWords, type FactorBlock, type MeasuredRow } from "./factor-block";
import { GuideRow, Spoken, SummaryBlock } from "./summary-block";

const SalesForecastChart = lazy(() => import("../charts/sales-forecast-chart").then((module) => ({ default: module.SalesForecastChart })));

const num = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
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

/** A cell's figure: "Khoảng" and the unit beside the number, smaller than it. */
function CellFigure({ shown }: { shown: ShownQty }) {
  return (
    <p className="fc-period-figure">
      {shown.lead && <span className="fc-period-lead">{shown.lead} </span>}
      <strong>{shown.figure}</strong> <span className="fc-period-unit">{shown.unit}</span>
    </p>
  );
}

/**
 * The opening of the sales forecast: the 7, 14 and 28 days side by side with their ranges, the one sentence on what they
 * mean and the notes that change how they read, then the rows to the exact figures with the bases and to the chart, folded
 * until asked for. Coming from the alert tab's link, the waiting demand it showed is carried over first.
 */
function SalesOverview({ detail, outlook, unit, context }: { detail: ForecastDetail | null; outlook: SalesOutlook; unit: string; context: WaitContext | null }) {
  const [open, setOpen] = useState<Set<"detail" | "chart">>(new Set());
  const block = salesBlock(detail, unit);
  const bases = salesBases(detail, outlook, unit);
  const words = basesDescription(bases);
  const ranged = !!block && block.cells.some((cell) => cell.range !== null);
  const toggle = (row: "detail" | "chart") => setOpen((rows) => {
    const nextRows = new Set(rows);
    if (nextRows.has(row)) nextRows.delete(row); else nextRows.add(row);
    return nextRows;
  });
  return (
    <>
      {context && <Spoken className="fc-context" text={waitContextText(context)} />}
      {block && outlook.stale && <p className="fc-stale-note" role="status"><strong>Dự báo chưa cập nhật.</strong> Nên phân tích lại trước khi quyết định nhập hàng.</p>}
      {block ? (
        <>
          <ul aria-label="Dự kiến bán theo từng kỳ" className="fc-periods">
            {block.cells.map((cell) => (
              <li className="fc-period" key={cell.key}>
                <h5>{cell.label}</h5>
                {cell.shown ? <CellFigure shown={cell.shown} /> : <p className="fc-period-missing">Chưa có dự báo</p>}
                <p className="fc-period-days">{daySpan(cell.from, cell.to)}</p>
                {ranged && cell.shown && (
                  <div className="fc-period-range">
                    <span>Khoảng có thể bán</span>
                    {cell.range ? <strong>{rangeText(cell.range, unit)}</strong> : <em>Chưa có khoảng ước tính</em>}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="fc-sales-notes">
            <p>{block.note}</p>
            {block.approximate && <p>Khoảng dự báo được ước lượng gần đúng.</p>}
            {block.closed && <p>{block.closed.line}</p>}
          </div>
        </>
      ) : outlook.message && <p className="fc-sales-message">{outlook.message}</p>}
      {(block || (detail && detail.history.length > 0)) && (
        <div className="sb-guides">
          {block && (
            <GuideRow description={words.detail} onToggle={() => toggle("detail")} open={open.has("detail")} title="Xem số liệu chi tiết và đối chiếu">
              <SalesDetail bases={bases} basesWords={words.bases} block={block} ranged={ranged} unit={unit} />
            </GuideRow>
          )}
          {detail && detail.history.length > 0 && (
            <GuideRow description="Diễn biến bán hàng và dự báo theo tuần hoặc theo ngày" onToggle={() => toggle("chart")} open={open.has("chart")} title="Xem biểu đồ bán hàng">
              <Suspense fallback={loadingChart}>
                <SalesForecastChart
                  asOf={detail.asOf} closed={detail.closedRanges ?? []} daily={detail.status === "OK" ? detail.forecast.dailyRates : null} history={detail.history}
                  stale={!!detail.stale} stockoutDays={outlook.stockoutDays} today={shopToday()} unit={unit} unknownDays={outlook.unknownDays}
                />
              </Suspense>
            </GuideRow>
          )}
        </div>
      )}
    </>
  );
}

/**
 * The exact figures of each period, then the two rows under them: the bases the 28 days are held against, and what the range
 * is. Each row's own rows close with it, as they live in it.
 */
function SalesDetail({ block, bases, basesWords, ranged, unit }: { block: SalesBlock; bases: SalesBases | null; basesWords: string | null; ranged: boolean; unit: string }) {
  const [open, setOpen] = useState<"bases" | "range" | null>(null);
  const approximate = block.approximate;
  return (
    <>
      <div className="fc-period-wrap">
        <table className="fc-period-table">
          <caption className="sr-only">Số lượng bán dự kiến theo từng kỳ</caption>
          <thead><tr><th scope="col">Kỳ dự báo</th><th scope="col">Dự kiến bán</th><th scope="col">Khoảng có thể bán</th></tr></thead>
          <tbody>{block.cells.map((cell) => (
            <tr key={cell.key}>
              <th scope="row">{cell.days} ngày · {daySpan(cell.from, cell.to)}</th>
              <td>{cell.value === null ? "Chưa có dự báo" : `${num(cell.value)} ${unit}`}</td>
              <td>{cell.range ? rangeDetailText(cell.range, unit) : "Chưa có"}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="fc-sub-note">Các kỳ đều tính từ ngày bắt đầu dự báo.{block.rounded ? " Số ở phần tổng quan được làm tròn để dễ đọc." : ""}</p>
      {block.closed?.list && <p className="fc-sub-note">{block.closed.list}</p>}
      {!bases && <p className="fc-sub-note">Chưa đủ số liệu để đối chiếu.</p>}
      {(bases || ranged) && (
        <div className="sb-guides fc-sub-guides">
          {bases && (
            <GuideRow description={basesWords ?? undefined} onToggle={() => setOpen((row) => row === "bases" ? null : "bases")} open={open === "bases"} small title="Xem các mốc so sánh">
              <BasesView bases={bases} unit={unit} />
            </GuideRow>
          )}
          {ranged && (
            <GuideRow onToggle={() => setOpen((row) => row === "range" ? null : "range")} open={open === "range"} small title="Hiểu về khoảng có thể bán">
              <p>Khoảng dự báo giúp hình dung nhu cầu bán có thể thấp hơn hoặc cao hơn con số dự kiến. Đây là ước tính, không phải số lượng được bảo đảm.</p>
              {approximate
                ? <p>Với cách tính theo mức bán trung bình, khoảng này chỉ là ước lượng gần đúng.</p>
                : <p>Hệ thống hướng tới khoảng 8 trên 10 kỳ tương ứng có số bán thực tế nằm trong khoảng dự báo.</p>}
              <GuideLink section="khoang-du-bao" small>Tìm hiểu về khoảng có thể bán</GuideLink>
            </GuideRow>
          )}
        </div>
      )}
    </>
  );
}

/** The 28 days against each base, a name and its value a line, with how they compare when that can be said. */
function BasesView({ bases, unit }: { bases: SalesBases; unit: string }) {
  const [open, setOpen] = useState(false);
  const line = (base: BaseLine) => (
    <div key={base.label}>
      <dt>{base.label}</dt>
      <dd>{base.value}</dd>
      {base.compare && <dd className="fc-base-compare">{base.compare}</dd>}
      {base.note && <dd className="fc-base-note">{base.note}</dd>}
    </div>
  );
  return (
    <>
      <h5 className="fc-bases-title">{bases.title}</h5>
      <dl aria-label={bases.title} className="fc-base-list">
        <div className="fc-base-expected"><dt>Dự kiến bán</dt><dd>{bases.expected}</dd></div>
        {bases.past && line(bases.past)}
        {bases.usual && line(bases.usual)}
      </dl>
      {bases.usual && (
        <div className="sb-guides fc-sub-guides">
          <GuideRow onToggle={() => setOpen((value) => !value)} open={open} small title="Xem cách xác định mức bán ngày thường">
            <p>Ước tính lượng bán theo thói quen mua hàng vào các ngày thường, dựa trên những ngày còn hàng và không có khuyến mãi.</p>
            {bases.usualShort.length > 0 && (
              <dl aria-label="Mức bán ngày thường theo kỳ" className="fc-base-list compact">
                {bases.usualShort.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
              </dl>
            )}
            <p className="fc-sub-note">Mỗi mốc được so riêng với số dự kiến bán 28 ngày. Nếu chênh lệch không quá 10% hoặc không quá 1 {unit}, hệ thống ghi là gần bằng; nếu không, ghi phần trăm chênh lệch so với mốc.</p>
            <GuideLink section="muc-ban-ngay-thuong" small>Tìm hiểu về mức bán ngày thường</GuideLink>
          </GuideRow>
        </div>
      )}
    </>
  );
}

/** A factor (F2) or a trait (F4): its name, its signed share on the right, and a few points below. */
export function EffectCards({ items, label, neutral = false }: {
  items: Array<{ key: string; title: string; effect: number | null; flat?: boolean; points: string[] }>; label: string;
  /** No green or red: the figure describes how sales behaved, not whether that is good. */
  neutral?: boolean;
}) {
  return (
    <ul aria-label={label} className="fc-effects">
      {items.map((item) => (
        <li className="fc-effect" key={item.key}>
          <div className="fc-effect-head">
            <strong>{item.title}</strong>
            {item.effect !== null
              ? <b className={neutral ? "neutral" : item.effect >= 0 ? "up" : "down"}>{effectText(item.effect)}</b>
              : item.flat ? <b className="flat">Gần như không đổi</b> : null}
          </div>
          {item.points.length > 0 && <ul>{item.points.map((point) => <Spoken as="li" key={point} text={point} />)}</ul>}
        </li>
      ))}
    </ul>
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
 * Each block says the main point first; its detail is behind its icon, folded until opened.
 */
export function ForecastTab({ detail, loading, variantId, unit = "cái", onShowAdjust, waitContext = null }: {
  detail: ForecastDetail | null; loading: boolean; variantId: string; unit?: string;
  /** The waiting demand the alert tab showed, when the owner came from its link and it is read from this forecast. */
  waitContext?: WaitContext | null;
  /** Opens the tab of the shop's own adjustments. */
  onShowAdjust?: () => void;
  /** The product the tab is about, so the check can say which one it was run on. */
  product?: { name: string; sku: string } | null;
}) {
  const history = useLoad<ForecastHistory | null>(() => aiInsightsApi.forecastHistory(variantId).catch(() => null), [variantId]);
  if (loading) return <p className="bd-modal-note" role="status">Đang tải dự báo…</p>;
  const correction = detail?.forecast.details?.correction;
  const outlook = salesOutlook(detail);
  // The verdict, the totals, the measures and the method table read the same re-run weeks; the forecasts that were given are
  // the check only when there are none, and keep their own section.
  const replay = replayMetrics(detail, 2);
  const metrics = replay ?? checkMetrics(detail, history.data);
  const quality = qualityBlock(detail, metrics, !replay && history.loading, unit, !!detail?.stale && !!salesBlock(detail, unit));
  const tech = technicalView(detail);

  return (
    <div className="sb-stack fc-tab">
      <SummaryBlock title="Dự báo bán hàng">
        <SalesOverview context={waitContext} detail={detail} outlook={outlook} unit={unit} />
      </SummaryBlock>

      <SummaryBlock title="Yếu tố ảnh hưởng đến dự báo">
        <FactorOverview detail={detail} onShowAdjust={onShowAdjust} unit={unit} />
      </SummaryBlock>

      <SummaryBlock badge={quality.label ? { label: quality.label, tone: `q-${quality.tone}` } : undefined} className="fq-block" title="Chất lượng dự báo">
        <ForecastQuality block={quality} correction={correction} history={history.data ?? null} historyLoading={history.loading} key={variantId} unit={unit} variantId={variantId} />
      </SummaryBlock>

      <SummaryBlock className="fi-block" title="Thông tin dự báo">
        <ForecastInfo tech={tech} variantId={variantId} />
      </SummaryBlock>
      <GuideLink section="du-bao-ban-hang">Tìm hiểu cách hệ thống dự báo</GuideLink>
    </div>
  );
}

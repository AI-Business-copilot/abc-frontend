import { Suspense, lazy } from "react";
import { Link } from "react-router-dom";

import { aiInsightsApi, type ForecastDetail, type ForecastHistory, type ReplenishmentItem } from "@/api/ai-insights";
import { Modal } from "@/components/ui/modal";
import { DetailLine } from "@/pages/business-data/shared";
import { ErrorBox, money, useLoad } from "@/pages/purchases/shared";
import { demandSummary } from "../charts/chart-utils";
import { ForecastExplain } from "../charts/forecast-explain";
import { formatDate } from "../today/describe-finding";
import { SeverityBadge } from "../today/finding-card";
import { HideControl } from "../hide-control";
import { hideReminder, isHidden, shopToday } from "../hide-utils";
import { accuracySentence, summarizeAccuracy } from "./accuracy";
import { SupplyPanel } from "../supply/supply-panel";
import { isOrderable, needsAction } from "../supply/supply-text";
import { explainReplenishment } from "./explain-replenishment";
import { replenishmentMarkers } from "./markers";

const DemandChart = lazy(() => import("../charts/demand-chart").then((module) => ({ default: module.DemandChart })));

const fmt = (value: number | null | undefined, digits = 1) =>
  value === null || value === undefined ? "—" : value.toLocaleString("vi-VN", { maximumFractionDigits: digits });
const detailNum = (item: ReplenishmentItem, key: string) => (typeof item.details[key] === "number" ? (item.details[key] as number) : null);

const EVIDENCE_LABELS = { HIGH: "khá tốt", MEDIUM: "vừa phải", LOW: "còn hạn chế" } as const;
const evidenceLabel = (value: ReplenishmentItem["confidence"]) =>
  value ? `Dữ liệu bán gần đây hỗ trợ dự báo ở mức ${EVIDENCE_LABELS[value]}` : "Chưa đủ dữ liệu để đánh giá mức độ tin cậy của dự báo";
const LEAD_SOURCES: Record<string, string> = {
  SUPPLIER: "theo thông tin nhà cung cấp", HISTORY: "dựa trên các lần nhập hàng trước", VARIANT: "theo thông tin của sản phẩm", DEFAULT: "theo giá trị mặc định",
};
const EVALUATION_LABELS = {
  PENDING: "Chưa đến thời điểm đánh giá",
  OUTSIDE_HISTORY: "Ngoài khoảng thời gian có dữ liệu",
  UNKNOWN_STOCK: "Chưa xác định được lượng hàng",
  STOCKOUT: "Có ngày hết hàng, số bán có thể chưa phản ánh đủ nhu cầu",
  PARTIAL_START: "Kỳ bán đã bắt đầu trước khi có dự báo",
  COMPARABLE: "Đủ điều kiện đối chiếu",
  PUBLICATION_UNKNOWN: "Chưa rõ thời điểm có dự báo",
} as const;

type Evaluation = ForecastHistory["items"][number]["evaluations"][number];

function EvaluationTable({ rows, label }: { rows: Evaluation[]; label: string }) {
  return (
    <div className="bd-table-wrap"><table className="bd-table">
      <thead><tr><th>{label}</th><th>Dự báo</th><th>Đã bán tại quầy</th><th>Mức chênh lệch</th><th>Kết quả đối chiếu</th></tr></thead>
      <tbody>{rows.map((evaluation) => (
        <tr key={`${evaluation.start}-${evaluation.days}`}>
          <td>{formatDate(evaluation.start)} – {formatDate(evaluation.end)} ({evaluation.days} ngày)</td>
          <td>{fmt(evaluation.predicted)}</td><td>{fmt(evaluation.actual)}</td><td>{fmt(evaluation.absoluteError)}</td>
          <td>{EVALUATION_LABELS[evaluation.status]}{evaluation.partialStart && evaluation.status !== "PARTIAL_START" ? "; kỳ này đã bắt đầu trước khi có dự báo" : ""}</td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}

function Chart({ item, forecast }: { item: ReplenishmentItem; forecast: ForecastDetail | null }) {
  if (!forecast) return <p className="bd-modal-note">Chưa có dữ liệu dự báo cho mặt hàng này.</p>;
  const ready = forecast.status === "OK";
  const totals = ready ? { d7: forecast.forecast.totals.d7, d14: forecast.forecast.totals.d14, d28: forecast.forecast.totals.d28, daily: forecast.forecast.dailyRates } : null;
  const summary = demandSummary(forecast.history, totals);
  return (
    <>
      <p className="td-chart-caption">
        {summary.days > 0
          ? <>{summary.days} ngày gần nhất bán <strong>{fmt(summary.total, 0)}</strong> sản phẩm, trung bình <strong>{fmt(summary.average)}</strong>/ngày. Số bán tại quầy chưa trừ hàng trả.</>
          : "Chưa có dữ liệu bán gần đây để so sánh với dự báo."}
        {totals && <> Dự kiến 7 ngày tới bán khoảng <strong>{fmt(totals.d7, 0)}</strong>, 28 ngày tới khoảng <strong>{fmt(totals.d28, 0)}</strong> sản phẩm.</>}
      </p>
      <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}>
        <DemandChart asOf={forecast.asOf} forecast={totals} history={forecast.history} markers={replenishmentMarkers(item)} />
      </Suspense>
      {!ready && <p className="bd-modal-note">Chưa có đủ dữ liệu bán để dự báo mặt hàng này.</p>}
      {ready && <ForecastExplain forecast={forecast.forecast} />}
      {forecast.stale && ready && <p className="inventory-stale">Dự báo này đã cũ hoặc chưa được cập nhật; không nên dùng riêng để quyết định nhập hàng.</p>}
    </>
  );
}

function DetailBody({ item, canManage, forecastReady, busy, error, onHide, onUnhide }: {
  item: ReplenishmentItem; canManage: boolean; forecastReady: boolean; busy: boolean; error: string;
  onHide: (item: ReplenishmentItem, days: number) => void; onUnhide: (item: ReplenishmentItem) => void;
}) {
  const forecast = useLoad<ForecastDetail | null>(() => aiInsightsApi.forecast(item.variantId).catch(() => null), [item.variantId]);
  const history = useLoad<ForecastHistory | null>(() => aiInsightsApi.forecastHistory(item.variantId).catch(() => null), [item.variantId]);
  const pending = needsAction(item);
  const orderable = isOrderable(item);
  const covered = item.supply?.state === "COVERED";
  const explanation = explainReplenishment(item);
  const accuracy = summarizeAccuracy(history.data);
  const lead = detailNum(item, "leadTimeDays");
  const today = shopToday();
  const hidden = isHidden(item.hiddenUntil, today);
  const reminder = hideReminder(item.hiddenUntil, item.stockoutDate, today);
  const legacyDraft = item.status === "ORDERED" && item.poStatus === "DRAFT";

  return (
    <div className="bd-modal-content rp-detail">
      <div className="bd-modal-intro">
        <div><h3>{item.productName}</h3><p>{item.sku}{item.category ? ` · ${item.category}` : ""}</p></div>
        {pending ? <SeverityBadge severity={item.urgency} /> : <span>{covered ? "Đã đủ hàng" : "Đã tạo đơn"}</span>}
      </div>

      {item.supply && <SupplyPanel showSuggestion={false} supply={item.supply} />}

      {orderable ? <>
        {(!forecastReady || forecast.data?.stale) && <div className="bd-notice warning" role="status">Gợi ý có thể đã cũ. Hãy chạy lại phân tích trước khi tạo đơn và kiểm tra thực tế.</div>}
        <div className="ai-callout action">
          <strong>Số lượng đề xuất: {fmt(item.suggestedQty, 0)} sản phẩm</strong>{item.supply && item.supply.onOrder > 0 ? " (đã trừ hàng đang về)" : ""} · Chi phí dự kiến {money(item.amount)}{item.orderByDate ? ` · Nên cân nhắc đặt trước ${formatDate(item.orderByDate)}` : ""}.
          <p>Đây chỉ là đề xuất. Bạn quyết định có nhập hay không và có thể chỉnh số lượng trước khi tạo đơn. Đơn tạo ra được ghi nhận là đã đặt; hệ thống không gửi đơn cho nhà cung cấp.</p>
        </div>
        {reminder && <p className="td-hide-reminder" role="status">{reminder}</p>}
        {explanation.whyNow && <p className="rp-why">{explanation.whyNow}</p>}
      </> : item.supply ? (
        <div className="ai-callout">
          <strong>{covered ? "Không còn số lượng cần nhập thêm" : "Chưa cần nhập thêm số lượng"}</strong>
          <p>Số lượng cần nhập được tính lại theo tồn kho và hàng đang về hiện tại. Phần bán gần đây và dự báo bên dưới vẫn là căn cứ của lần phân tích gần nhất.</p>
        </div>
      ) : (
        <div className="ai-callout">
          <strong>{legacyDraft ? "Đơn nháp cũ chưa xác nhận" : "Đã tạo đơn từ gợi ý này"}</strong>
          <p>Các thông tin bên dưới là căn cứ của gợi ý tại thời điểm tạo đơn. Chúng có thể đã thay đổi và không nhất thiết phản ánh số lượng hoặc chi phí hiện tại.{legacyDraft ? " Đơn nháp chưa phải hàng đang về." : ""}</p>
          {item.poId && <Link to={`/purchases/${item.poId}`}>Xem {item.poCode ?? "đơn mua hàng"}</Link>}
        </div>
      )}

      {(orderable || !item.supply) && <>
        <section className="rp-steps" aria-label="Căn cứ tính số lượng nhập">
          {explanation.steps.map((step) => (
            <article className="rp-step" key={step.key}>
              <h4>{step.title}</h4>
              <strong>{step.headline}</strong>
              {step.lines.map((line) => <p key={line}>{line}</p>)}
            </article>
          ))}
        </section>
        {explanation.formula && (
          <p className="rp-formula"><span>Phép tính:</span> <code>{explanation.formula}</code> <small>(nhu cầu + tồn dự phòng − hàng có sẵn và đang về)</small></p>
        )}
        {!explanation.complete && <p className="bd-modal-note">Hệ thống chưa lưu đủ số liệu để diễn giải đầy đủ gợi ý này.</p>}
      </>}

      <section className="td-detail-section">
        <h4>Bán gần đây và dự báo</h4>
        {history.loading || forecast.loading ? <p role="status" className="bd-modal-note">Đang tải dự báo và lịch sử…</p> : <Chart forecast={forecast.data ?? null} item={item} />}
        {!pending && !item.supply && <p className="bd-modal-note">Đây là dự báo gần nhất; có thể khác dự báo dùng khi tạo đơn.</p>}
      </section>

      {!item.supply && explanation.incoming.length > 0 && (
        <section className="td-detail-section">
          <h4>Hàng đang về</h4>
          <ul className="rp-incoming">{explanation.incoming.map((order) => (
            <li className={order.overdue ? "overdue" : ""} key={`${order.poCode}-${order.arrivalDate}`}>
              <strong>{order.poCode}</strong> · {fmt(order.qty, 0)} sản phẩm · dự kiến {formatDate(order.arrivalDate)}
              {order.overdue && <> — <b>đã quá ngày giao</b>; khi tính gợi ý, hệ thống tạm giả định hàng về sớm nhất vào ngày sau lần phân tích (nhà cung cấp chưa xác nhận).</>}
            </li>
          ))}</ul>
        </section>
      )}

      <section className="td-detail-section">
        <h4>Nhà cung cấp và điều kiện đặt hàng</h4>
        <div className="bd-detail-grid">
          <DetailLine label="Nhà cung cấp tham khảo" value={item.supplierName ?? "Chưa có nhà cung cấp"} />
          <DetailLine label="Giá nhập" value={money(item.unitCost)} />
          <DetailLine label="Thời gian giao hàng ước tính" value={lead === null ? "Chưa rõ" : `Khoảng ${fmt(lead, 0)} ngày (${LEAD_SOURCES[String(item.details.leadTimeSource)] ?? "theo thông tin sản phẩm"})`} />
          <DetailLine label="Điều kiện đặt hàng" value={`Tối thiểu ${fmt(detailNum(item, "minOrderQty"), 0)} sản phẩm; theo bội số ${fmt(detailNum(item, "orderMultiple"), 0)}`} />
        </div>
        <p className="bd-modal-note">Thời gian giao hàng chỉ là ước tính, chưa có nghĩa là bạn đã đặt hàng. Các đơn đang chờ cũng có thể giao trễ.</p>
      </section>

      <section className="td-detail-section">
        <h4>Độ tin cậy của dự báo</h4>
        <p>{evidenceLabel(item.confidence)}. Dự báo chỉ để tham khảo; lượng bán thực tế có thể khác do khuyến mãi hoặc thay đổi nhu cầu.</p>
        {!history.loading && <p>{accuracySentence(accuracy)}</p>}
        <details className="ai-details">
          <summary>Xem các lần dự báo trước và kết quả đối chiếu</summary>
          <p className="bd-modal-note">So sánh dự báo với số bán tại quầy trước khi trừ hàng trả. Nếu kỳ bán đã bắt đầu trước khi có dự báo, kết quả chỉ để tham khảo; ngày hết hàng hoặc thiếu thông tin tồn kho có thể khiến số bán thấp hơn nhu cầu thực tế.</p>
          {history.data && history.data.items.length === 0 && <p className="bd-modal-note">Chưa có lịch sử dự báo được lưu.</p>}
          {history.data?.items.map((entry) => (
            <div key={entry.id}>
              <p className="bd-modal-note"><strong>Dữ liệu bán được tính đến hết {formatDate(entry.asOf)}</strong></p>
              <EvaluationTable label="Thời gian" rows={entry.evaluations} />
              {entry.segmentEvaluations && <EvaluationTable label="Khoảng ngày dự báo (8–14, 15–28)" rows={entry.segmentEvaluations} />}
              {entry.nextDayEvaluation?.status === "OK" && <EvaluationTable label="Bắt đầu từ ngày thứ hai" rows={entry.nextDayEvaluation.evaluations} />}
            </div>
          ))}
        </details>
      </section>

      <ErrorBox error={error} />
      {canManage && pending && (
        <div className="bd-range-actions">
          <HideControl busy={busy} hiddenUntil={hidden ? item.hiddenUntil : null} name={item.productName} onHide={(days) => onHide(item, days)} onUnhide={() => onUnhide(item)} />
        </div>
      )}
    </div>
  );
}

export function ItemDetail({ item, canManage, forecastReady, busy, error, onClose, onHide, onUnhide }: {
  item: ReplenishmentItem | null; canManage: boolean; forecastReady: boolean; busy: boolean; error: string; onClose: () => void;
  onHide: (item: ReplenishmentItem, days: number) => void; onUnhide: (item: ReplenishmentItem) => void;
}) {
  return (
    <Modal onClose={onClose} open={item !== null} size="wide" title="Vì sao nên nhập?">
      {item && <DetailBody busy={busy} canManage={canManage} error={error} forecastReady={forecastReady} item={item} key={item.id} onHide={onHide} onUnhide={onUnhide} />}
    </Modal>
  );
}

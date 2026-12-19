import { Suspense } from "react";
import { Link } from "react-router-dom";

import { aiInsightsApi, type ForecastHistory, type ReplenishmentItem, type StockProjectionResult } from "@/api/ai-insights";
import { Modal } from "@/components/ui/modal";
import { DetailLine } from "@/pages/business-data/shared";
import { ErrorBox, money, useLoad } from "@/pages/purchases/shared";
import { formatDate } from "../today/describe-finding";
import { DemandPart, ExplainPart, StockChart, useForecast } from "../today/detail-parts";
import { SeverityBadge } from "../today/finding-card";
import { afterOrderCheck, confidenceSentence } from "../today/stock-evidence";
import { HideControl } from "../hide-control";
import { hideReminder, isHidden, shopToday } from "../hide-utils";
import { ForecastCheck } from "./forecast-check-section";
import { SupplyPanel } from "../supply/supply-panel";
import { isOrderable, lateOrderNote, needsAction, orderByPhrase } from "../supply/supply-text";
import { explainReplenishment } from "./explain-replenishment";
import { Spoken } from "../today/summary-block";

const fmt = (value: number | null | undefined, digits = 1) =>
  value === null || value === undefined ? "—" : value.toLocaleString("vi-VN", { maximumFractionDigits: digits });
const detailNum = (item: ReplenishmentItem, key: string) => (typeof item.details[key] === "number" ? (item.details[key] as number) : null);

const LEAD_SOURCES: Record<string, string> = {
  SUPPLIER: "theo thông tin nhà cung cấp", HISTORY: "dựa trên các lần nhập hàng trước", VARIANT: "theo thông tin của sản phẩm", DEFAULT: "theo giá trị mặc định",
};

function DetailBody({ item, canManage, forecastReady, busy, error, onHide, onUnhide }: {
  item: ReplenishmentItem; canManage: boolean; forecastReady: boolean; busy: boolean; error: string;
  onHide: (item: ReplenishmentItem, days: number) => void; onUnhide: (item: ReplenishmentItem) => void;
}) {
  const forecast = useForecast(item.variantId);
  const history = useLoad<ForecastHistory | null>(() => aiInsightsApi.forecastHistory(item.variantId).catch(() => null), [item.variantId]);
  const hasSupply = item.supply !== null;
  // Only a product read live has a stock picture to draw; one already ordered keeps what was stored.
  const projection = useLoad<StockProjectionResult | null>(
    () => (hasSupply ? aiInsightsApi.variantStockProjection(item.variantId) : Promise.resolve(null)),
    [item.variantId, hasSupply],
  );
  const pending = needsAction(item);
  const orderable = isOrderable(item);
  const covered = item.supply?.state === "COVERED";
  const explanation = explainReplenishment(item);
  const lead = detailNum(item, "leadTimeDays");
  const today = shopToday();
  const hidden = isHidden(item.hiddenUntil, today);
  const reminder = hideReminder(item.hiddenUntil, item.stockoutDate, today);
  const legacyDraft = item.status === "ORDERED" && item.poStatus === "DRAFT";
  const detail = forecast.data ?? null;
  const confidence = confidenceSentence(detail);
  const orderBy = item.supply ? orderByPhrase(item.supply) : null;
  const late = item.supply ? lateOrderNote(item.supply) : null;
  const check = afterOrderCheck(projection.data, item.supply);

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
          <strong>Số lượng đề xuất: {fmt(item.suggestedQty, 0)} sản phẩm</strong>{item.supply && item.supply.onOrder > 0 ? " (đã trừ hàng đang về)" : ""} · Chi phí dự kiến {money(item.amount)}
          {item.supply ? (orderBy ? ` · ${orderBy}` : "") : item.orderByDate ? ` · Nên cân nhắc đặt trước ${formatDate(item.orderByDate)}` : ""}.
          {late && <p className="sp-late">{late}</p>}
          <p>Đây chỉ là đề xuất. Bạn quyết định có nhập hay không và có thể chỉnh số lượng trước khi tạo đơn. Đơn tạo ra được ghi nhận là đã đặt; hệ thống không gửi đơn cho nhà cung cấp.</p>
        </div>
        {reminder && <p className="td-hide-reminder" role="status">{reminder}</p>}
        {explanation.whyNow && <p className="rp-why">{explanation.whyNow}</p>}
        {check && <p className="td-confidence">{check}</p>}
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
              <Spoken as="p" className="rp-step-head" text={step.headline} />
              {step.lines.map((line) => <Spoken key={line} text={line} />)}
            </article>
          ))}
        </section>
        {explanation.levelNote && <p className="bd-modal-note">{explanation.levelNote}</p>}
        {explanation.formula && (
          <p className="rp-formula"><span>Phép tính:</span> <code>{explanation.formula}</code> <small>{explanation.formulaNote}</small></p>
        )}
        {!explanation.complete && <p className="bd-modal-note">Hệ thống chưa lưu đủ số liệu để diễn giải đầy đủ gợi ý này.</p>}
      </>}

      {item.supply && (
        <section aria-label="Tồn kho dự kiến" className="td-detail-section">
          <h4>Tồn kho dự kiến</h4>
          {projection.loading && <p className="bd-modal-note" role="status">Đang tính tồn kho dự kiến…</p>}
          {!projection.loading && projection.error && <p className="bd-modal-note" role="alert">Chưa tính được tồn kho dự kiến lúc này. Các phần còn lại vẫn dùng được.</p>}
          {!projection.loading && !projection.error && (projection.data?.projection
            ? <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}><StockChart currentStock={item.supply.stockAvailable} result={projection.data} /></Suspense>
            : <p className="bd-modal-note">Chưa vẽ được tồn kho dự kiến vì mặt hàng chưa có số liệu bán gần đây hoặc chưa có dự báo (hoặc dự báo đã cũ).</p>)}
        </section>
      )}

      <section className="td-detail-section">
        <h4>Bán hàng gần đây và dự báo</h4>
        {forecast.loading
          ? <p role="status" className="bd-modal-note">Đang tải lịch sử bán và dự báo…</p>
          : <>
            <DemandPart detail={detail} foldChart perDay={false} />
            {detail && <>
              {confidence && <p className="td-confidence">{confidence}</p>}
              <details className="ai-details"><summary>Vì sao dự báo như vậy và độ tin cậy</summary><ExplainPart detail={detail} showRange={false} /></details>
            </>}
          </>}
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

      <ForecastCheck correction={detail?.forecast.details?.correction} history={history.data} loading={history.loading} variantId={item.variantId} />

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
    <Modal onClose={onClose} open={item !== null} size="insight" title="Vì sao nên nhập?">
      {item && <DetailBody busy={busy} canManage={canManage} error={error} forecastReady={forecastReady} item={item} key={item.id} onHide={onHide} onUnhide={onUnhide} />}
    </Modal>
  );
}

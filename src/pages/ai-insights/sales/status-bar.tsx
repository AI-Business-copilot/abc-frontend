import { AlertTriangle, CheckCircle2 } from "lucide-react";

import type { SalesResults } from "@/api/sales-results";

const dateTime = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", hourCycle: "h23" });
function stamp(value: string) {
  const parts = dateTime.formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("hour")}:${get("minute")} ngày ${get("day")}/${get("month")}`;
}

/** One box for how fresh and complete the numbers are: snapshot time, unfinished days and skipped records. */
export function SalesStatusBar({ data }: { data: SalesResults }) {
  const { warnings } = data;
  const includesToday = data.ranges.current.to >= data.today;
  const notes: string[] = [];
  if (includesToday) notes.push("Kỳ này gồm cả hôm nay, ngày chưa kết thúc, nên số liệu chưa đầy đủ.");
  if (warnings.excludedSaleItems > 0 || warnings.excludedReturnItems > 0) {
    notes.push(`Đã bỏ qua ${warnings.excludedSaleItems} dòng bán và ${warnings.excludedReturnItems} dòng trả có thông tin sản phẩm không hợp lệ; số lượng, doanh thu và lợi nhuận có thể chưa đầy đủ.`);
  }
  if (warnings.missingReturnCostLinks > 0) {
    notes.push(`Có ${warnings.missingReturnCostLinks} dòng hàng trả có thể nhập kho chưa liên kết được với đơn bán hợp lệ; giá vốn hoàn lại chưa được tính, lợi nhuận có thể chưa chính xác.`);
  }
  const Icon = notes.length ? AlertTriangle : CheckCircle2;
  return (
    <section aria-label="Tình trạng dữ liệu" className={`td-status ${notes.length ? "warn" : "ok"}`} role="status">
      <div className="td-status-main">
        <Icon aria-hidden="true" size={18} />
        <p>Số liệu bán tại quầy (POS) lúc {stamp(data.asOf)}, theo giờ Việt Nam. Hàng trả và hoàn tiền tính theo ngày tạo phiếu trả, có thể khác kỳ bán.</p>
      </div>
      {notes.length > 0 && <ul className="sl-status-notes">{notes.map((note) => <li key={note}>{note}</li>)}</ul>}
    </section>
  );
}

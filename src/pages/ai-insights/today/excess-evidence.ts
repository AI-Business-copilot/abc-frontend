import type { Insight, PromotionNote, SalesHistory } from "@/api/ai-insights";
import { money } from "@/pages/purchases/shared";
import type { SlowChartModel } from "../charts/slow-chart-data";
import { shortDay } from "../charts/stock-chart-data";
import { incomingLine } from "../supply/supply-text";
import type { EvidenceCard } from "./stock-evidence";

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const pace = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: value < 1 ? 2 : 1 });
const num = (record: Record<string, unknown>, key: string) => {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

export interface ExcessEvidence {
  cards: EvidenceCard[];
  /** What the owner can do about it, depending on what the numbers show. */
  guidance: string[];
  limits: string[];
  /** Goods are still on the way, so ordering more would deepen the excess; null when nothing is on order. */
  pauseNote: string | null;
  /** The first order on the way, for the link to it. */
  firstOrder: SalesHistory["incoming"][number] | null;
  /** What the promotions say right now; null when they could not be read. */
  promotionHint: string | null;
  /** The product has never been sold: no chart, and the owner should first check it was really offered. */
  neverSold: boolean;
}

export function promotionHint(promotions: PromotionNote[] | null): string | null {
  if (promotions === null) return null;
  const running = promotions.filter((note) => note.state === "ACTIVE");
  const coming = promotions.filter((note) => note.state === "UPCOMING");
  if (running.length > 0) return `Đang có khuyến mãi ${running.map((note) => `“${note.name}”`).join(", ")} đến ${shortDay(running[0].endsOn)}. Hãy xem số bán có tăng không trước khi giảm giá thêm.`;
  if (coming.length > 0) return `Sắp có khuyến mãi “${coming[0].name}” từ ${shortDay(coming[0].startsOn)}.`;
  return "Hiện chưa có khuyến mãi cho sản phẩm này. Có thể cân nhắc giảm giá hoặc tạo khuyến mãi để bán nhanh hơn.";
}

function incomingCard(history: SalesHistory | null | undefined): EvidenceCard {
  if (!history) {
    return { key: "incoming", title: "Hàng đang về", headline: "Chưa đọc được", lines: ["Chưa đọc được các đơn nhập đang về lúc này."], badge: { label: "Chưa rõ", tone: "missing" } };
  }
  const { incoming } = history;
  if (incoming.length === 0) {
    return { key: "incoming", title: "Hàng đang về", headline: "Không có đơn nhập đang về", lines: ["Không có đơn đặt mua nào chưa về cho sản phẩm này."], badge: { label: "Số liệu trực tiếp", tone: "good" } };
  }
  const qty = incoming.reduce((sum, order) => sum + order.qty, 0);
  const shown = incoming.slice(0, 3);
  return {
    key: "incoming", title: "Hàng đang về",
    headline: `${fmt(incoming.length)} đơn, ${fmt(qty)} sản phẩm chưa về`,
    lines: [...shown.map(incomingLine), ...(incoming.length > shown.length ? [`Và ${fmt(incoming.length - shown.length)} đơn khác.`] : []), `Tồn sẽ lên ${fmt(history.stockAvailable + qty)} sản phẩm khi các đơn về.`],
    badge: { label: "Nên tạm dừng nhập", tone: "limited" },
  };
}

function stockCard(finding: Insight, history: SalesHistory | null | undefined, cost: number | null, excessQty: number | null, targetDays: number | null): EvidenceCard {
  const stored = num(finding.metrics, "stockAvailable");
  const stock = history?.stockAvailable ?? stored;
  const lines: string[] = [];
  if (stock !== null && cost !== null) lines.push(`Giá vốn ${money(cost)}/sản phẩm → đang giữ khoảng ${money(stock * cost)} vốn.`);
  if (finding.type === "OVERSTOCK" && excessQty !== null && targetDays !== null) {
    lines.push(`Dư khoảng ${fmt(excessQty)} sản phẩm so với mức hợp lý (${fmt(targetDays)} ngày bán)${finding.valueAtRisk ? `, tương đương ${money(finding.valueAtRisk)} vốn` : ""}.`);
  }
  if (history && stored !== null && stored !== history.stockAvailable) lines.push(`Số tồn vừa đọc khác lần phân tích (${fmt(stored)}); hãy phân tích lại.`);
  return {
    key: "stock", title: "Tồn và vốn",
    headline: stock === null ? "Chưa rõ tồn kho" : `${fmt(stock)} sản phẩm có thể bán`,
    lines: lines.length ? lines : ["Số liệu tại lần phân tích gần nhất."],
    badge: history ? { label: "Số liệu trực tiếp", tone: "good" } : { label: "Có thể đã cũ", tone: "limited" },
  };
}

/**
 * What an alert about excess or slow stock rests on: the stock and the money it holds, how fast it sells (or that it
 * has never sold) and what is still on order. These alerts are about money tied up, so the advice is to stop ordering
 * and to consider a price cut; nothing here claims why the goods do not sell.
 */
export function excessEvidence(finding: Insight, history: SalesHistory | null | undefined, slow: SlowChartModel | null): ExcessEvidence {
  const m = finding.metrics;
  const overstock = finding.type === "OVERSTOCK";
  const neverSold = !overstock && m.neverSold === true;
  const cost = num(m, "costPrice");
  const stockCardValue = stockCard(finding, history, cost, num(m, "excessQty"), num(m, "targetDays"));
  const incoming = incomingCard(history);
  const orders = history?.incoming ?? [];
  const onOrderQty = orders.reduce((sum, order) => sum + order.qty, 0);

  let sales: EvidenceCard;
  if (overstock) {
    const avg = num(m, "avgDaily30");
    const cover = num(m, "daysOfCover");
    const threshold = num(m, "thresholdDays");
    const bias = m.possibleStockoutBias === true;
    const last30 = history ? history.days.slice(-30).reduce((sum, day) => sum + day.units, 0) : null;
    sales = {
      key: "pace", title: "Tốc độ bán",
      headline: avg === null ? "Chưa rõ tốc độ bán" : `Khoảng ${pace(avg)} sản phẩm/ngày`,
      lines: [
        last30 !== null ? `30 ngày gần nhất bán ${fmt(last30)} sản phẩm (đã trừ hàng trả).` : "Trung bình 30 ngày gần nhất, đã trừ hàng trả.",
        ...(cover !== null ? [`Với tốc độ này, tồn đủ bán khoảng ${fmt(cover)} ngày${threshold === null ? "" : `, trong khi ngưỡng báo là ${fmt(threshold)} ngày`}.`] : []),
        ...(bias ? ["Sản phẩm từng hết hàng gần đây nên số bán có thể thấp hơn nhu cầu thật."] : []),
      ],
      badge: bias ? { label: "Có thể thấp hơn thực tế", tone: "limited" } : { label: "Từ số bán thực tế", tone: "good" },
    };
  } else if (neverSold) {
    const age = num(m, "ageDays");
    sales = {
      key: "pace", title: "Lịch sử bán",
      headline: "Chưa ghi nhận lần bán nào",
      lines: [
        ...(age !== null ? [`Sản phẩm đã có trong hệ thống ${fmt(age)} ngày.`] : []),
        "Hệ thống chỉ đếm các đơn bán đã được ghi nhận; hàng bán ngoài hệ thống sẽ không có ở đây.",
      ],
      badge: { label: "Cần kiểm tra", tone: "limited" },
    };
  } else {
    const days = num(m, "daysWithoutSale");
    const sold = num(m, "sold30");
    const noSaleDays = num(m, "noSaleDays");
    const maxUnits = num(m, "maxUnitsInWindow");
    const outDays = slow ? slow.rows.filter((row) => row.outOfStock).length : 0;
    sales = {
      key: "pace", title: "Lần bán gần nhất",
      headline: days === null ? "Chưa rõ lần bán gần nhất" : `${fmt(days)} ngày chưa bán được`,
      lines: [
        ...(slow?.lastSale ? [`Lần bán gần nhất trong ${fmt(slow.rows.length)} ngày qua: ngày ${slow.lastSale.label}.`] : slow ? [`Không bán được ngày nào trong ${fmt(slow.rows.length)} ngày qua.`] : []),
        ...(sold !== null ? [`30 ngày gần nhất bán ${fmt(sold)} sản phẩm (đã trừ hàng trả).`] : []),
        ...(noSaleDays !== null && maxUnits !== null ? [`Báo khi từ ${fmt(noSaleDays)} ngày chưa bán, hoặc bán từ ${fmt(maxUnits)} sản phẩm trở xuống trong 30 ngày.`] : []),
        ...(outDays > 0 ? [`Có ${fmt(outDays)} ngày hết hàng trong ${fmt(slow?.rows.length ?? 0)} ngày qua nên số bán có thể thấp hơn nhu cầu thật.`] : []),
      ],
      badge: outDays > 0 ? { label: "Có thể thấp hơn thực tế", tone: "limited" } : { label: "Từ số bán thực tế", tone: "good" },
    };
  }

  const pauseNote = orders.length > 0
    ? `Đang có ${fmt(orders.length)} đơn nhập chưa về (${fmt(onOrderQty)} sản phẩm). Nên tạm dừng nhập thêm, và cân nhắc hoãn hoặc giảm các đơn này nếu còn kịp.`
    : null;

  const guidance: string[] = [];
  if (overstock) {
    if (!pauseNote) guidance.push("Nên tạm dừng nhập thêm cho đến khi tồn về mức hợp lý.");
    guidance.push("Có thể giảm giá hoặc làm khuyến mãi để bán nhanh hơn. Trang mô phỏng giúp ước tính lợi nhuận trước khi giảm.");
    if (m.possibleStockoutBias === true) guidance.push("Sản phẩm từng hết hàng gần đây nên nhu cầu thật có thể cao hơn; hãy cân nhắc trước khi giảm giá mạnh.");
  } else if (neverSold) {
    guidance.push("Kiểm tra sản phẩm đã được bán tại quầy hoặc trưng bày chưa. Nếu có bán ngoài hệ thống, hãy ghi nhận đơn để số liệu đúng.");
    guidance.push("Nếu hàng thật sự chưa có khách, có thể giảm giá để bán thử và nên ngừng nhập thêm.");
  } else {
    guidance.push("Xem lại giá, vị trí trưng bày và nhu cầu của sản phẩm trước khi quyết định.");
    guidance.push("Có thể giảm giá hoặc làm khuyến mãi để bán nhanh hơn; nếu không còn nhu cầu, nên ngừng nhập thêm.");
  }

  return {
    cards: overstock ? [stockCardValue, sales, incoming] : [sales, stockCardValue, incoming],
    guidance,
    limits: overstock
      ? ["Số ngày đủ bán tính theo tốc độ bán 30 ngày gần nhất; hệ thống không biết mùa vụ hay kế hoạch bán sắp tới.", "Giá trị theo giá vốn đang lưu, không phải khoản lỗ đã xảy ra."]
      : ["Hệ thống chỉ biết các đơn bán đã ghi nhận, chưa chứng minh được vì sao hàng không bán.", "Giá trị theo giá vốn đang lưu, không phải khoản lỗ đã xảy ra."],
    pauseNote,
    firstOrder: orders[0] ?? null,
    promotionHint: promotionHint(history?.promotions ?? null),
    neverSold,
  };
}

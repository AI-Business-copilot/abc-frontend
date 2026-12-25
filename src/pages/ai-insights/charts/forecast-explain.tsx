import type { ForecastDetail, ForecastDriver } from "@/api/ai-insights";
import { shopToday } from "../hide-utils";
import { periodText } from "../today/demand-table";
import { correctionSentence } from "../replenishment/forecast-check";
import { adjustmentSentence } from "../replenishment/forecast-factors";

type Forecast = ForecastDetail["forecast"];
type Details = NonNullable<Forecast["details"]>;
type ClosedRanges = NonNullable<ForecastDetail["closedRanges"]>;

export const EVENT_NAMES: Record<string, string> = {
  back_to_school: "Khai giảng", black_friday: "Black Friday", childrens_day: "Quốc tế Thiếu nhi", christmas: "Đêm Giáng sinh",
  doan_ngo: "Tết Đoan Ngọ", double_10_10: "Sale 10/10", double_12_12: "Sale 12/12", double_9_9: "Sale 9/9", gio_to: "Giỗ Tổ Hùng Vương",
  labor_day: "Quốc tế Lao động 1/5", mothers_day: "Ngày của Mẹ", national_day: "Quốc khánh 2/9", new_year: "Tết Dương lịch", ong_tao: "Ông Công Ông Táo",
  ram_thang_gieng: "Rằm tháng Giêng", reunification_day: "Ngày Thống nhất 30/4", singles_day: "Sale 11/11", teachers_day: "Ngày Nhà giáo 20/11",
  tet: "Tết Nguyên đán", trung_thu: "Tết Trung thu", valentine: "Valentine", vu_lan: "Lễ Vu Lan", womens_day_intl: "Quốc tế Phụ nữ 8/3",
  womens_day_vn: "Ngày Phụ nữ Việt Nam 20/10",
};

const REASONS: Record<Exclude<NonNullable<Forecast["details"]>["selectionReason"], "MODEL">, string> = {
  FEW_CLEAN_DAYS: "Mặt hàng này hết hàng hoặc nghỉ bán nhiều ngày gần đây nên số liệu chưa đủ ổn định; hệ thống dùng mức bán trung bình gần đây thay cho mô hình.",
  LOW_VOLUME: "Mặt hàng này bán rất chậm (dưới 1 sản phẩm mỗi 5 ngày) nên chưa đủ tín hiệu để mô hình dự báo tốt hơn mức bán trung bình gần đây; hệ thống dùng mức bán trung bình.",
  CALENDAR_UNSUPPORTED: "Kỳ dự báo nằm ngoài lịch ngày lễ mà hệ thống hỗ trợ; hệ thống dùng mức bán trung bình gần đây.",
  BACKTEST_WORSE: "Trong các tuần gần đây, mô hình dự báo kém hơn mức bán trung bình ở mặt hàng này nên hệ thống dùng mức bán trung bình.",
};

const percent = (value: number) => `${Math.round(Math.abs(value) * 100)}%`;
const count = (value: number) => Math.round(value).toLocaleString("vi-VN");
const signed = (effect: number) => `${effect >= 0 ? "tăng" : "giảm"} khoảng ${percent(effect)}`;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** "Giá bán tăng từ 200.000 đ lên 230.000 đ từ ngày 20/01"; "sẽ tăng" when that day is still ahead, "giảm … xuống" the other way. */
export function priceChangeText(change: NonNullable<ForecastDriver["priceChange"]>, today: string): string {
  const money = (value: number) => `${Math.round(value).toLocaleString("vi-VN")} đ`;
  const up = change.to > change.from;
  const ahead = change.date > today ? "sẽ " : "";
  return `Giá bán ${ahead}${up ? "tăng" : "giảm"} từ ${money(change.from)} ${up ? "lên" : "xuống"} ${money(change.to)} từ ngày ${change.date.slice(8, 10)}/${change.date.slice(5, 7)}`;
}

function describeDriver(driver: ForecastDriver, closed: ClosedRanges, today: string): string {
  if (driver.key === "price") {
    const change = driver.priceChange ? `${priceChangeText(driver.priceChange, today)}: ` : "Lần đổi giá bán gần đây: ";
    return `${change}lượng bán 14 ngày tới ${signed(driver.effect)}.`;
  }
  if (driver.key === "promotion") {
    const depth = driver.maxDiscount ? ` giảm tối đa ${percent(driver.maxDiscount)}` : "";
    const days = driver.daysIn14 ? ` (${driver.daysIn14} ngày trong 14 ngày tới)` : "";
    const shared = driver.overlapDays
      ? ` ${driver.overlapDays} ngày khuyến mãi trùng dịp lễ: phần tăng chung của hai yếu tố được chia đều cho mỗi bên, nên con số này là ước tính.`
      : "";
    return `Khuyến mãi${depth}${days} làm lượng bán 14 ngày tới ${signed(driver.effect)}.${shared}`;
  }
  if (driver.key === "events") {
    const shared = driver.overlapDays ? " (ước tính, vì có ngày trùng khuyến mãi)" : "";
    return `Ngày lễ và sự kiện trong 4 tuần tới làm lượng bán ${signed(driver.effect)}${shared}.`;
  }
  if (driver.key === "closure") {
    if (closed.length === 0) return `Ngày cửa hàng nghỉ đã khai báo làm lượng bán 4 tuần tới ${signed(driver.effect)}.`;
    const ranges = closed.map((range) => `${periodText(range.from, range.to)}${range.note ? ` (${range.note})` : ""}`).join("; ");
    return `Cửa hàng nghỉ ${ranges}: những ngày đó dự kiến không bán, làm lượng bán 4 tuần tới ${signed(driver.effect)}.`;
  }
  return "";
}

/** "Sale 12/12 ngày 12/12 (còn 8 ngày)": the day is given, and the days left count from today. Events already past are left out. */
function eventLabel(event: { id: string; date: string; daysFromOrigin: number }, today: string): string | null {
  const name = EVENT_NAMES[event.id] ?? event.id;
  const left = event.date ? daysBetween(today, event.date) : event.daysFromOrigin;
  if (left < 0) return null;
  const date = event.date ? ` ${event.date.slice(8, 10)}/${event.date.slice(5, 7)}` : "";
  return `${name}${date} (${left === 0 ? "hôm nay" : `còn ${left} ngày`})`;
}

/** What the last weeks say about the forecast of this product alone: whether it tends to run above or below what was sold. */
function accuracyText(backtest: NonNullable<NonNullable<Forecast["details"]>["backtest"]>, error: number): string {
  const bias = backtest.model?.bias;
  const lean = typeof bias === "number" && Math.abs(bias) >= 0.03
    ? `dự báo ${bias > 0 ? "cao hơn" : "thấp hơn"} số thực bán khoảng ${percent(bias)}`
    : `dự báo sát số thực bán (lệch khoảng ${percent(error)})`;
  return `Đối chiếu ${backtest.count} tuần gần nhất của mặt hàng này: ${lean}. Mới chỉ có ${backtest.count} tuần nên chỉ để tham khảo.`;
}

/** "Vì sao dự báo như vậy": factors, events and recent accuracy of one forecast, and the expected range unless it is given elsewhere. */
/** Which of the two ranges shown the shop's own calibration moved, in words; nothing when neither moved. */
function calibratedNote(shown: Details["quantiles"], service: Details["serviceQuantiles"]): string {
  if (!shown || !service) return "";
  const moved = (key: "d7" | "d28") => shown[key].p10 !== service[key].p10 || shown[key].p90 !== service[key].p90;
  const which = moved("d7") && moved("d28") ? "Hai khoảng này" : moved("d7") ? "Khoảng 7 ngày" : moved("d28") ? "Khoảng 28 ngày" : null;
  return which ? ` ${which} đã được chỉnh theo mức dao động thực tế của cửa hàng trong những tuần tương tự.` : "";
}

export function ForecastExplain({ forecast, closedRanges = [], showRange = true, today = shopToday() }: { forecast: Forecast; closedRanges?: ClosedRanges; showRange?: boolean; today?: string }) {
  const details = forecast.details;
  if (!details) return null;
  const drivers = details.drivers.map((driver) => describeDriver(driver, closedRanges, today)).filter(Boolean);
  const band = details.quantiles;
  const backtest = details.backtest;
  const model = backtest?.model?.wape;
  // Only the 28 days forecast: the analysis also sends later events (a Tết 43 days ahead), which are not "in 4 weeks".
  const events = details.events.filter((event) => event.daysFromOrigin <= 28).map((event) => eventLabel(event, today)).filter((label): label is string => label !== null);
  const eventsMatter = details.drivers.some((driver) => driver.key === "events");
  const adjusted = adjustmentSentence(details.adjustments, details.factorMultipliers);
  return (
    <section className="td-detail-section fc-explain" aria-label="Vì sao dự báo như vậy">
      <h4>Vì sao dự báo như vậy</h4>
      {details.selectionReason !== "MODEL" && <p className="inventory-stale">{REASONS[details.selectionReason]}</p>}
      {showRange && band && (
        <p>
          Khả năng cao (khoảng 80%) cửa hàng bán được <strong>{count(band.d7.p10)}–{count(band.d7.p90)}</strong> sản phẩm trong 7 ngày tới
          và <strong>{count(band.d28.p10)}–{count(band.d28.p90)}</strong> sản phẩm trong 28 ngày tới.
          {calibratedNote(band, details.serviceQuantiles)}
        </p>
      )}
      {drivers.length > 0
        ? <ul className="fc-drivers">{drivers.map((text) => <li key={text}>{text}</li>)}</ul>
        : details.selectionReason === "MODEL" && <p className="bd-modal-note">Không có khuyến mãi, ngày lễ hay ngày nghỉ nào làm dự báo thay đổi đáng kể.</p>}
      {details.correction?.reason === "APPLIED" && <p className="fc-correction">{correctionSentence(details.correction, details.correction.windows)}</p>}
      {adjusted && <p className="fc-correction">{adjusted}</p>}
      {events.length > 0 && (
        <p className="bd-modal-note">
          Sự kiện trong 4 tuần tới: {events.join("; ")}.
          {details.selectionReason === "MODEL" && !eventsMatter && " Ảnh hưởng nhỏ (dưới 3%) nên không làm dự báo thay đổi đáng kể."}
        </p>
      )}
      {backtest && backtest.count >= 2 && typeof model === "number" && <p className="bd-modal-note">{accuracyText(backtest, model)}</p>}
    </section>
  );
}

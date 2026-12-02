import type { ForecastDetail, ForecastDriver } from "@/api/ai-insights";

type Forecast = ForecastDetail["forecast"];

const EVENT_NAMES: Record<string, string> = {
  back_to_school: "Khai giảng", black_friday: "Black Friday", childrens_day: "Quốc tế Thiếu nhi", christmas: "Giáng sinh",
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

function describeDriver(driver: ForecastDriver): string {
  if (driver.key === "promotion") {
    const depth = driver.maxDiscount ? ` giảm tối đa ${percent(driver.maxDiscount)}` : "";
    const days = driver.daysIn14 ? ` (${driver.daysIn14} ngày trong 14 ngày tới)` : "";
    return `Khuyến mãi${depth}${days} làm lượng bán 14 ngày tới ${signed(driver.effect)}.`;
  }
  if (driver.key === "events") return `Ngày lễ và sự kiện trong 4 tuần tới làm lượng bán ${signed(driver.effect)}.`;
  if (driver.key === "closure") return `Ngày cửa hàng nghỉ đã khai báo làm lượng bán 4 tuần tới ${signed(driver.effect)}.`;
  return "";
}

function eventLabel(event: { id: string; daysFromOrigin: number }) {
  const name = EVENT_NAMES[event.id] ?? event.id;
  return event.daysFromOrigin <= 0 ? `${name} (hôm nay)` : `${name} (còn ${event.daysFromOrigin} ngày)`;
}

/** "Vì sao dự báo như vậy": factors, expected range and recent accuracy of one forecast. */
export function ForecastExplain({ forecast }: { forecast: Forecast }) {
  const details = forecast.details;
  if (!details) return null;
  const drivers = details.drivers.map(describeDriver).filter(Boolean);
  const band = details.quantiles;
  const backtest = details.backtest;
  const model = backtest?.model?.wape;
  const baseline = backtest?.mean28?.wape;
  return (
    <section className="td-detail-section fc-explain" aria-label="Vì sao dự báo như vậy">
      <h4>Vì sao dự báo như vậy</h4>
      {details.selectionReason !== "MODEL" && <p className="inventory-stale">{REASONS[details.selectionReason]}</p>}
      {band && (
        <p>
          Khả năng cao (khoảng 80%) cửa hàng bán được <strong>{count(band.d7.p10)}–{count(band.d7.p90)}</strong> sản phẩm trong 7 ngày tới
          và <strong>{count(band.d28.p10)}–{count(band.d28.p90)}</strong> sản phẩm trong 28 ngày tới.
        </p>
      )}
      {drivers.length > 0
        ? <ul className="fc-drivers">{drivers.map((text) => <li key={text}>{text}</li>)}</ul>
        : details.selectionReason === "MODEL" && <p className="bd-modal-note">Không có khuyến mãi, ngày lễ hay ngày nghỉ nào làm dự báo thay đổi đáng kể.</p>}
      {details.events.length > 0 && (
        <p className="bd-modal-note">Sự kiện trong 4 tuần tới: {details.events.map(eventLabel).join("; ")}.</p>
      )}
      {backtest && backtest.count >= 2 && typeof model === "number" && (
        <p className="bd-modal-note">
          Kiểm tra lại {backtest.count} tuần gần nhất: dự báo lệch khoảng {percent(model)} so với số thực bán
          {typeof baseline === "number" ? ` (dùng mức bán trung bình sẽ lệch khoảng ${percent(baseline)})` : ""}.
        </p>
      )}
    </section>
  );
}

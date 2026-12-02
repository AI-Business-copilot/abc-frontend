import type { ClosedRange, InsightSettings } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ErrorBox } from "@/pages/purchases/shared";

type SettingField = { label: string; hint: string; unit: string; read: (s: InsightSettings) => number; write: (s: InsightSettings, v: number) => InsightSettings };

const SETTING_GROUPS: Array<{ title: string; description: string; fields: SettingField[] }> = [
  {
    title: "Chung",
    description: "Áp dụng cho các cảnh báo bán chậm, doanh số giảm và tồn kho dư.",
    fields: [
      { label: "Số ngày bán tối thiểu để đánh giá", unit: "ngày", hint: "Sản phẩm mới bán dưới số ngày này sẽ chưa được đánh giá, tránh cảnh báo nhầm hàng mới về.", read: (s) => s.minHistoryDays, write: (s, v) => ({ ...s, minHistoryDays: v }) },
    ],
  },
  {
    title: "Hàng bán chậm",
    description: "Báo khi còn hàng trong kho nhưng gần như không bán được.",
    fields: [
      { label: "Báo khi không bán được trong", unit: "ngày", hint: "Còn tồn nhưng không có lần bán nào trong khoảng này.", read: (s) => s.slowMoving.noSaleDays, write: (s, v) => ({ ...s, slowMoving: { ...s.slowMoving, noSaleDays: v } }) },
      { label: "Hoặc 30 ngày qua chỉ bán tối đa", unit: "sản phẩm", hint: "Bán ít hơn hoặc bằng số này vẫn được coi là bán chậm.", read: (s) => s.slowMoving.maxUnitsInWindow, write: (s, v) => ({ ...s, slowMoving: { ...s.slowMoving, maxUnitsInWindow: v } }) },
    ],
  },
  {
    title: "Số lượng bán giảm",
    description: "So sánh số lượng bán của kỳ gần nhất với kỳ liền trước.",
    fields: [
      { label: "Độ dài mỗi kỳ so sánh", unit: "ngày", hint: "Ví dụ 14 ngày: so 14 ngày gần nhất với 14 ngày trước đó.", read: (s) => s.declining.periodDays, write: (s, v) => ({ ...s, declining: { ...s.declining, periodDays: v } }) },
      { label: "Kỳ trước phải bán ít nhất", unit: "sản phẩm", hint: "Bỏ qua hàng vốn bán rất ít để tránh báo nhầm.", read: (s) => s.declining.minBaseUnits, write: (s, v) => ({ ...s, declining: { ...s.declining, minBaseUnits: v } }) },
      { label: "Báo mức “Trung bình” khi giảm từ", unit: "%", hint: "Mức giảm thấp nhất bị cảnh báo.", read: (s) => s.declining.mediumPct, write: (s, v) => ({ ...s, declining: { ...s.declining, mediumPct: v } }) },
      { label: "Báo mức “Cao” khi giảm từ", unit: "%", hint: "Phải bằng hoặc lớn hơn mức Trung bình.", read: (s) => s.declining.highPct, write: (s, v) => ({ ...s, declining: { ...s.declining, highPct: v } }) },
    ],
  },
  {
    title: "Dự báo hết hàng",
    description: "Cách hệ thống dự báo nhu cầu và nhập hàng.",
    fields: [
      { label: "Cần ít nhất bao nhiêu ngày dữ liệu để dự báo", unit: "ngày", hint: "Tối thiểu 28 ngày; sản phẩm ít dữ liệu hơn sẽ chưa được dự báo.", read: (s) => s.forecast.minSeriesDays, write: (s, v) => ({ ...s, forecast: { ...s.forecast, minSeriesDays: v } }) },
      { label: "Mức phục vụ để tính tồn an toàn", unit: "%", hint: "Chỉ nhận 80, 85, 90, 95, 97 hoặc 99. Đây là giả định tính toán, không đảm bảo tỷ lệ thực tế.", read: (s) => s.forecast.serviceLevelPct, write: (s, v) => ({ ...s, forecast: { ...s.forecast, serviceLevelPct: v } }) },
      { label: "Báo “Cao” khi hết hàng sát ngày hàng về trong", unit: "ngày", hint: "Hết hàng trước hoặc sát ngày hàng về trong khoảng này là mức Cao.", read: (s) => s.stockout.highSlackDays, write: (s, v) => ({ ...s, stockout: { ...s.stockout, highSlackDays: v } }) },
      { label: "Báo “Trung bình” trong", unit: "ngày", hint: "Phải bằng hoặc lớn hơn mức Cao.", read: (s) => s.stockout.mediumSlackDays, write: (s, v) => ({ ...s, stockout: { ...s.stockout, mediumSlackDays: v } }) },
    ],
  },
  {
    title: "Tồn kho quá nhiều",
    description: "Báo khi hàng trong kho đủ bán quá lâu, làm đọng vốn.",
    fields: [
      { label: "Báo khi tồn đủ bán hơn", unit: "ngày", hint: "Ví dụ 60 ngày: hàng còn đủ bán trên 60 ngày thì bị cảnh báo.", read: (s) => s.overstock.thresholdDays, write: (s, v) => ({ ...s, overstock: { ...s.overstock, thresholdDays: v } }) },
      { label: "Mức tồn hợp lý nên giữ", unit: "ngày bán", hint: "Dùng để tính số lượng dư; phải nhỏ hơn hoặc bằng ngưỡng ở trên.", read: (s) => s.overstock.targetDays, write: (s, v) => ({ ...s, overstock: { ...s.overstock, targetDays: v } }) },
    ],
  },
];

const emptyRange = (): ClosedRange => ({ from: "", to: "" });

function ClosedRangesEditor({ settings, onChange }: { settings: InsightSettings; onChange: (settings: InsightSettings) => void }) {
  const ranges = settings.forecast.closedRanges ?? [];
  const update = (next: ClosedRange[]) => onChange({ ...settings, forecast: { ...settings.forecast, closedRanges: next } });
  return (
    <section className="ai-setting-group">
      <h4>Ngày cửa hàng nghỉ</h4>
      <p className="ai-setting-description">Khai báo các đợt nghỉ lễ, nghỉ Tết hoặc sửa chữa sắp tới để dự báo không tính doanh số cho những ngày này.</p>
      {ranges.map((range, index) => (
        <div className="ai-setting-row" key={index}>
          <span className="ai-setting-label">
            Đợt nghỉ {index + 1}
            <small>Tính cả ngày đầu và ngày cuối; mỗi đợt tối đa 45 ngày.</small>
          </span>
          <span className="ai-setting-input">
            <input aria-label={`Từ ngày (đợt ${index + 1})`} onChange={(event) => update(ranges.map((item, i) => (i === index ? { ...item, from: event.target.value } : item)))} type="date" value={range.from} />
            <input aria-label={`Đến ngày (đợt ${index + 1})`} onChange={(event) => update(ranges.map((item, i) => (i === index ? { ...item, to: event.target.value } : item)))} type="date" value={range.to} />
            <Button onClick={() => update(ranges.filter((_, i) => i !== index))} size="sm" type="button" variant="outline">Xóa</Button>
          </span>
        </div>
      ))}
      <Button disabled={ranges.length >= 40} onClick={() => update([...ranges, emptyRange()])} size="sm" type="button" variant="outline">Thêm đợt nghỉ</Button>
    </section>
  );
}

export function SettingsDialog({ settings, busy, error, onChange, onSave, onClose }: {
  settings: InsightSettings | null; busy: boolean; error: string;
  onChange: (settings: InsightSettings) => void; onSave: () => void; onClose: () => void;
}) {
  return (
    <Modal open={settings !== null} onClose={onClose} size="wide" title="Điều chỉnh ngưỡng cảnh báo">
      {settings && (
        <div className="bd-modal-content">
          <p className="ai-howto">Các con số này quyết định khi nào hệ thống cảnh báo. Hãy điều chỉnh theo cách bán hàng của cửa hàng; thay đổi áp dụng từ lần phân tích tiếp theo.</p>
          <div className="ai-setting-grid">
            {SETTING_GROUPS.map((group) => (
              <section className="ai-setting-group" key={group.title}>
                <h4>{group.title}</h4>
                <p className="ai-setting-description">{group.description}</p>
                {group.fields.map((field) => (
                  <label className="ai-setting-row" key={field.label}>
                    <span className="ai-setting-label">{field.label}<small>{field.hint}</small></span>
                    <span className="ai-setting-input">
                      <input min={0} onChange={(event) => onChange(field.write(settings, Number(event.target.value)))} type="number" value={field.read(settings)} />
                      <em>{field.unit}</em>
                    </span>
                  </label>
                ))}
              </section>
            ))}
            <ClosedRangesEditor onChange={onChange} settings={settings} />
          </div>
          <p className="bd-modal-note">Cảnh báo sắp hết hàng dùng thời gian nhập hàng và tồn an toàn của từng sản phẩm; cảnh báo hết hạn dùng hạn sử dụng của từng lô.</p>
          <ErrorBox error={error} />
          <div className="bd-range-actions">
            <Button disabled={busy} onClick={onSave} type="button">Lưu ngưỡng</Button>
            <Button disabled={busy} onClick={onClose} type="button" variant="outline">Hủy</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

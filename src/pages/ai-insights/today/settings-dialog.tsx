import { useMemo, useState } from "react";

import { aiInsightsApi, type NumberSettingPath, type SettingsPlan, type SettingsScreen } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ErrorBox, useAction } from "@/pages/purchases/shared";
import { shopToday } from "../hide-utils";
import { ClosedRangesEditor } from "./settings-ranges";
import { SkuThresholdsPanel } from "./sku-thresholds";
import { PlansPanel } from "./settings-plans";
import {
  FIELDS, SERVICE_LEVEL_OPTIONS, SETTING_GROUPS, addDays, applyThresholds, draftFromSettings, isService, parseWhole,
  settingsFromDraft, thresholdsFromDraft, validateNumbers, validateRanges, type Draft, type NumberErrors, type FieldDef,
} from "./settings-model";
import "./settings.css";

export type SettingsSaved = { message: string; analyzed: boolean };

const LAST_SAVED = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const APPLY_NOTE = "Cảnh báo hết hàng đổi ngay; các cảnh báo khác đổi sau lần phân tích kế tiếp.";

function NumberField({ def, screen, draft, result, onChange }: {
  def: FieldDef; screen: SettingsScreen; draft: Draft; result: NumberErrors;
  onChange: (path: NumberSettingPath, text: string) => void;
}) {
  const { path } = def;
  const limit = screen.limits[path];
  const error = result.errors[path];
  const value = parseWhole(draft.numbers[path]);
  const id = `st-${path}`;
  return (
    <div className="st-row">
      <div className="st-label">
        <label htmlFor={id}>{def.label}</label>
        <small>{def.hint}</small>
        {!error && value !== null && def.example && <small className="st-example">{def.example(value)}</small>}
      </div>
      <div className="st-control">
        <span className={`st-box${error ? " invalid" : result.related[path] ? " related" : ""}`}>
          <input
            aria-describedby={error ? `${id}-error` : undefined}
            aria-invalid={error ? true : undefined}
            autoComplete="off"
            id={id}
            inputMode="numeric"
            maxLength={6}
            onChange={(event) => onChange(path, event.target.value)}
            type="text"
            value={draft.numbers[path]}
          />
          <em>{def.unit}</em>
        </span>
        <small className="st-range">Cho phép {limit.min} – {limit.max}</small>
      </div>
      {error && <p className="st-error" id={`${id}-error`} role="alert">{error}</p>}
    </div>
  );
}

function ServiceLevelField({ screen, draft, onChange }: { screen: SettingsScreen; draft: Draft; onChange: (level: number) => void }) {
  return (
    <div className="st-row">
      <div className="st-label">
        <label htmlFor="st-service-level">Mức đáp ứng mục tiêu</label>
        <small>Dùng để tính tồn kho dự phòng. Mức mục tiêu càng cao, hệ thống thường đề xuất giữ nhiều hàng dự phòng hơn để hạn chế nguy cơ thiếu hàng.</small>
        <small>Đây là mục tiêu tính toán theo dự báo, không bảo đảm cửa hàng sẽ không hết hàng.</small>
        <details className="st-help">
          <summary>Mức đáp ứng mục tiêu là gì?</summary>
          <p>Khi chờ hàng về, lượng bán có thể cao hơn dự báo. Hệ thống giữ thêm một lượng hàng dự phòng để hạn chế thiếu hàng; mức đáp ứng mục tiêu quyết định lượng này. Ví dụ với 90%, phần dự phòng do nhu cầu được tính để đủ đáp ứng số bán trong khoảng 9 trên 10 trường hợp theo mô hình dự báo.</p>
          <ul>
            <li><strong>Tự điều chỉnh theo sản phẩm:</strong> sản phẩm đem lại nhiều lợi nhuận được giữ cao hơn một mức, sản phẩm ít quan trọng thấp hơn một mức; sản phẩm mới bán dưới 4 tuần dùng đúng mức này.</li>
            <li><strong>Mức cao hơn:</strong> ít thiếu hàng hơn nhưng gợi ý nhập nhiều hơn, tốn vốn và dễ dư hàng.</li>
            <li><strong>Mức thấp hơn:</strong> tiết kiệm vốn nhưng dễ thiếu hàng.</li>
            <li>Nếu bạn đặt "Tồn tối thiểu muốn giữ" riêng cho sản phẩm, hệ thống vẫn tự tính hàng dự phòng và lấy số lớn hơn.</li>
          </ul>
        </details>
      </div>
      <div className="st-control">
        <select aria-label="Mức đáp ứng mục tiêu" className="st-text st-select" id="st-service-level" onChange={(event) => onChange(Number(event.target.value))} value={draft.serviceLevelPct}>
          {screen.serviceLevels.map((level) => <option key={level} value={level}>{SERVICE_LEVEL_OPTIONS[level]?.title ?? `${level}%`}</option>)}
        </select>
        <small className="st-note">{SERVICE_LEVEL_OPTIONS[draft.serviceLevelPct]?.note}</small>
        <small className="st-note">Mặt hàng mang lại nhiều lợi nhuận được tự nâng lên một bậc, mặt hàng ít lời được hạ một bậc.</small>
      </div>
    </div>
  );
}

function SettingsForm({ screen, onClose, onSaved }: { screen: SettingsScreen; onClose: () => void; onSaved: (result: SettingsSaved) => void }) {
  const action = useAction();
  const today = shopToday();
  const keepDays = screen.closedRangeKeepDays;
  const start = useMemo(() => {
    const all = screen.settings.forecast.closedRanges;
    const kept = all.filter((range) => range.to >= addDays(today, -keepDays));
    const draft = draftFromSettings(screen.settings, kept);
    return { draft, dropped: all.length - kept.length, json: JSON.stringify(settingsFromDraft(draft)) };
  }, [screen, today, keepDays]);
  const [draft, setDraft] = useState<Draft>(start.draft);
  const [plans, setPlans] = useState<SettingsPlan[]>(screen.plans);

  const result = validateNumbers(draft.numbers, screen.limits);
  const rangeErrors = validateRanges(draft.closedRanges, today, keepDays);
  const mistakes = Object.keys(result.errors).length + Object.keys(rangeErrors).length;
  const thresholds = mistakes === 0 ? thresholdsFromDraft(draft) : null;
  const edited = JSON.stringify(settingsFromDraft(draft)) !== start.json;
  // Stored values that were brought back into range only stick once the owner saves.
  const dirty = edited || screen.adjusted.length > 0 || start.dropped > 0;

  const setNumber = (path: NumberSettingPath, text: string) => setDraft((current) => ({ ...current, numbers: { ...current.numbers, [path]: text } }));

  const save = (analyze: boolean) => action.run(async () => {
    const settings = settingsFromDraft(draft);
    if (!settings || mistakes > 0) return;
    const saved = await aiInsightsApi.saveSettings(settings, screen.updatedAt);
    let analyzed = false;
    let failure = "";
    if (analyze) {
      try { await aiInsightsApi.run(); analyzed = true; } catch (error) { failure = error instanceof Error ? error.message : "Không rõ lý do."; }
    }
    const dropped = saved.droppedClosedRanges + start.dropped;
    onSaved({
      analyzed,
      message: `Đã lưu ngưỡng cảnh báo. ${analyzed ? "Đã phân tích lại theo ngưỡng mới." : failure ? `Chưa phân tích lại được (${failure}). ${APPLY_NOTE}` : APPLY_NOTE}${dropped > 0 ? ` Đã bỏ ${dropped} đợt nghỉ đã qua lâu, không còn ảnh hưởng đến dự báo.` : ""}`,
    });
  });

  const labelOf = (path: NumberSettingPath) => FIELDS.find((field) => field.path === path)?.label ?? path;

  return (
    <div className="bd-modal-content st">
      <p className="ai-howto">Điều chỉnh khi nào hệ thống báo cho bạn. {APPLY_NOTE}</p>
      {screen.adjusted.length > 0 && (
        <p className="st-notice warn" role="status">
          Một số ngưỡng đã lưu trước đây nằm ngoài mức cho phép nên đang được dùng ở mức gần nhất: {screen.adjusted.map(labelOf).join("; ")}. Hãy kiểm tra rồi bấm “Lưu ngưỡng”.
        </p>
      )}
      {start.dropped > 0 && (
        <p className="st-notice info" role="status">Có {start.dropped} đợt nghỉ đã kết thúc quá {keepDays} ngày, không còn ảnh hưởng đến dự báo nên được ẩn đi và sẽ bị bỏ khi bạn lưu.</p>
      )}
      {screen.updatedAt && (
        <p className="st-meta">Cập nhật lần cuối{screen.updatedByName ? ` bởi ${screen.updatedByName}` : ""} lúc {LAST_SAVED.format(new Date(screen.updatedAt))}.</p>
      )}

      <PlansPanel current={thresholds} onApply={(plan) => setDraft((current) => applyThresholds(current, plan.settings))} onChanged={setPlans} plans={plans} />

      <div className="st-grid">
        {SETTING_GROUPS.map((group) => (
          <section className="st-group" key={group.id}>
            <div className="st-group-head">
              <div>
                <h4>{group.title}</h4>
                <p className="st-group-desc">{group.description}</p>
              </div>
            </div>
            {group.items.map((item) => isService(item)
              ? <ServiceLevelField draft={draft} key="service" onChange={(level) => setDraft((current) => ({ ...current, serviceLevelPct: level }))} screen={screen} />
              : <NumberField def={item} draft={draft} key={item.path} onChange={setNumber} result={result} screen={screen} />)}
          </section>
        ))}
        <ClosedRangesEditor keepDays={keepDays} onChange={(closedRanges) => setDraft((current) => ({ ...current, closedRanges }))} ranges={draft.closedRanges} today={today} />
        <SkuThresholdsPanel />
      </div>

      <p className="bd-modal-note">Cảnh báo sắp hết hàng dùng thời gian nhập hàng và hàng dự phòng tự tính của từng sản phẩm; cảnh báo hết hạn dùng hạn sử dụng của từng lô.</p>
      <ErrorBox error={action.error} />
      <div className="st-footer">
        {mistakes > 0 && <span className="st-count" role="alert">Còn {mistakes} mục cần sửa trước khi lưu.</span>}
        <Button disabled={action.busy || mistakes > 0 || !dirty} onClick={() => void save(false)} type="button">Lưu ngưỡng</Button>
        <Button disabled={action.busy || mistakes > 0 || !dirty} onClick={() => void save(true)} type="button" variant="outline">Lưu và phân tích lại ngay</Button>
        <Button disabled={action.busy} onClick={onClose} type="button" variant="outline">Hủy</Button>
      </div>
    </div>
  );
}

export function SettingsDialog({ screen, onClose, onSaved }: { screen: SettingsScreen | null; onClose: () => void; onSaved: (result: SettingsSaved) => void }) {
  return (
    <Modal open={screen !== null} onClose={onClose} size="insight" title="Điều chỉnh ngưỡng cảnh báo">
      {screen && <SettingsForm key={screen.updatedAt ?? "new"} onClose={onClose} onSaved={onSaved} screen={screen} />}
    </Modal>
  );
}

import { useState } from "react";

import { aiInsightsApi, type SettingsPlan, type ThresholdSettings } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { ErrorBox, useAction } from "@/pages/purchases/shared";
import { matchingPlan } from "./settings-model";

export const MAX_PLANS = 10;
const NAME_MAX = 50;

/**
 * Threshold plans: three built in and the ones the owner saved. Applying a plan only fills in the form below; nothing
 * changes until the owner saves. A plan holds thresholds only, never the closed days.
 */
export function PlansPanel({ plans, current, onApply, onChanged }: {
  plans: SettingsPlan[];
  /** The thresholds in the form now; null while the form has mistakes. */
  current: ThresholdSettings | null;
  onApply: (plan: SettingsPlan) => void;
  onChanged: (plans: SettingsPlan[]) => void;
}) {
  const action = useAction();
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const active = matchingPlan(plans, current);
  const custom = plans.filter((plan) => !plan.system);
  const nameError = name.trim().length > NAME_MAX ? `Tên tối đa ${NAME_MAX} ký tự.` : "";

  const create = () => action.run(async () => {
    if (!current) return;
    const created = await aiInsightsApi.createSettingsPlan(name.trim(), current);
    onChanged([...plans, created]);
    setSaving(false);
    setName("");
  });
  const rename = () => action.run(async () => {
    if (!renaming) return;
    const updated = await aiInsightsApi.updateSettingsPlan(renaming.id, { name: renaming.name.trim() });
    onChanged(plans.map((plan) => (plan.id === updated.id ? updated : plan)));
    setRenaming(null);
  });
  const overwrite = (plan: SettingsPlan) => action.run(async () => {
    if (!current) return;
    const updated = await aiInsightsApi.updateSettingsPlan(plan.id, { settings: current });
    onChanged(plans.map((entry) => (entry.id === updated.id ? updated : entry)));
  });
  const remove = (plan: SettingsPlan) => action.run(async () => {
    await aiInsightsApi.deleteSettingsPlan(plan.id);
    onChanged(plans.filter((entry) => entry.id !== plan.id));
    setDeleting(null);
  });

  return (
    <section aria-label="Phương án ngưỡng" className="st-plans">
      <div className="st-plans-head">
        <h4>Phương án ngưỡng</h4>
        <p className="st-current">
          {current === null ? "Hãy sửa các mục đang báo lỗi để so với phương án."
            : active ? <>Đang dùng: <strong>{active.name}</strong></> : "Đã chỉnh riêng, chưa trùng phương án nào."}
        </p>
      </div>
      <p className="st-meta">Bấm “Áp dụng” để nạp phương án vào biểu mẫu bên dưới; ngưỡng chỉ đổi sau khi bạn bấm “Lưu ngưỡng”. Phương án không gồm ngày cửa hàng nghỉ.</p>
      <div className="st-plan-list">
        {plans.map((plan) => (
          <article className={`st-plan${active?.id === plan.id ? " active" : ""}`} key={plan.id}>
            <div className="st-plan-title">
              {renaming?.id === plan.id ? (
                <input aria-label={`Tên mới của phương án ${plan.name}`} className="st-text" maxLength={NAME_MAX} onChange={(event) => setRenaming({ id: plan.id, name: event.target.value })} value={renaming.name} />
              ) : <span>{plan.name}</span>}
              {active?.id === plan.id && <span className="st-badge">Đang dùng</span>}
            </div>
            {plan.description && <p>{plan.description}</p>}
            {!plan.system && <p>Phương án do bạn lưu.</p>}
            <div className="st-plan-actions">
              {renaming?.id === plan.id ? <>
                <button className="st-link" disabled={action.busy || renaming.name.trim() === ""} onClick={() => void rename()} type="button">Lưu tên</button>
                <button className="st-link" onClick={() => setRenaming(null)} type="button">Hủy</button>
              </> : deleting === plan.id ? <>
                <span className="st-note">Xóa “{plan.name}”?</span>
                <button className="st-link danger" disabled={action.busy} onClick={() => void remove(plan)} type="button">Xóa</button>
                <button className="st-link" onClick={() => setDeleting(null)} type="button">Giữ lại</button>
              </> : <>
                <Button aria-label={`Áp dụng phương án ${plan.name}`} onClick={() => onApply(plan)} size="sm" type="button" variant="outline">Áp dụng</Button>
                {!plan.system && <>
                  <button className="st-link" disabled={action.busy} onClick={() => setRenaming({ id: plan.id, name: plan.name })} type="button">Đổi tên</button>
                  <button className="st-link" disabled={action.busy || current === null} onClick={() => void overwrite(plan)} title="Thay các ngưỡng của phương án này bằng giá trị đang nhập" type="button">Ghi đè bằng giá trị hiện tại</button>
                  <button className="st-link danger" disabled={action.busy} onClick={() => setDeleting(plan.id)} type="button">Xóa</button>
                </>}
              </>}
            </div>
          </article>
        ))}
      </div>
      {saving ? (
        <form className="st-save-plan" onSubmit={(event) => { event.preventDefault(); if (name.trim() && !nameError) void create(); }}>
          <label>
            Tên phương án mới
            <input className="st-text" maxLength={NAME_MAX + 10} onChange={(event) => setName(event.target.value)} placeholder="Ví dụ: Mùa Tết" value={name} />
          </label>
          <Button disabled={action.busy || current === null || name.trim() === "" || nameError !== ""} size="sm" type="submit">Lưu phương án</Button>
          <Button onClick={() => { setSaving(false); setName(""); }} size="sm" type="button" variant="outline">Hủy</Button>
          {nameError && <p className="st-error" role="alert">{nameError}</p>}
        </form>
      ) : (
        <div>
          <Button disabled={action.busy || current === null || custom.length >= MAX_PLANS} onClick={() => setSaving(true)} size="sm" type="button" variant="outline">Lưu giá trị hiện tại thành phương án</Button>
          {custom.length >= MAX_PLANS && <span className="st-note"> Đã lưu tối đa {MAX_PLANS} phương án; hãy xóa bớt một phương án.</span>}
          {current === null && <span className="st-note"> Cần sửa hết các mục báo lỗi trước.</span>}
        </div>
      )}
      <ErrorBox error={action.error} />
    </section>
  );
}

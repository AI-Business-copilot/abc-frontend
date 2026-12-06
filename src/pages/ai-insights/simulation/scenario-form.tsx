import { useId, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { posMoney } from "../pos-format";
import {
  FIELDS, FIELD_KEYS, PRESETS, formatNumber, parseNumber, presetActive, presetAvailable,
  type Draft, type FieldKey, type ParsedDraft, type PresetId,
} from "./scenario";

function NumberField({ label, unit, value, onChange, hint, error, id }: {
  label: string; unit: string; value: string; onChange: (value: string) => void; hint?: ReactNode; error?: string; id: string;
}) {
  return (
    <div className={`sim-field${error ? " invalid" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <div className="sim-input">
        <input aria-describedby={`${id}-note`} aria-invalid={error ? true : undefined} id={id} inputMode="decimal" maxLength={18} onChange={(event) => onChange(event.target.value)} type="text" value={value} />
        <span aria-hidden="true">{unit}</span>
      </div>
      <small id={`${id}-note`}>{error ? <span className="sim-error">{error}</span> : hint}</small>
    </div>
  );
}

function currentHint(key: FieldKey, baseline: ParsedDraft) {
  if (!baseline.ok) return null;
  const value = baseline.values[key];
  return key === "price" || key === "unitCost" ? `Hiện tại: ${posMoney(value)}` : `Hiện tại: ${formatNumber(value)}${FIELDS[key].unit === "%" ? "%" : ""}`;
}

type Props = {
  baseline: Draft; baselineParsed: ParsedDraft; baselineEdited: boolean;
  scenario: Draft; scenarioParsed: ParsedDraft;
  extraCost: string; extraError: string;
  sourceText: string;
  onScenario: (key: FieldKey, value: string) => void;
  onBaseline: (key: FieldKey, value: string) => void;
  onPreset: (id: PresetId) => void;
  onResetScenario: () => void;
  onResetBaseline: () => void;
  onExtraCost: (value: string) => void;
  /** The price table, shown first: picking a row is the usual way to set the discount and the quantity. */
  children?: ReactNode;
};

export function ScenarioForm(props: Props) {
  const uid = useId();
  const { baseline, baselineParsed, scenario, scenarioParsed } = props;
  const errorOf = (parsed: ParsedDraft, key: FieldKey) => (!parsed.ok && parsed.field === key ? parsed.message : undefined);
  const hintFor = (key: FieldKey) => {
    const canonical = parseNumber(scenario[key]);
    const typed = canonical !== null && (key === "price" || key === "unitCost") ? `Đang nhập: ${posMoney(canonical)}` : null;
    return [typed, currentHint(key, baselineParsed), key === "quantity" ? props.sourceText : null].filter(Boolean).join(" · ");
  };
  return (
    <section aria-labelledby={`${uid}-title`} className="sl-section sim-form">
      <div className="sl-section-head">
        <div>
          <h3 id={`${uid}-title`}>Bạn muốn thử điều gì?</h3>
          <p>Chọn một mức giảm trong bảng, bấm gợi ý nhanh hoặc tự sửa các số. Kết quả tự cập nhật. Đây chỉ là phép thử, không đổi giá hay tồn kho thật.</p>
        </div>
        <Button onClick={props.onResetScenario} size="sm" type="button" variant="outline"><RotateCcw aria-hidden="true" size={14} /> Đặt lại</Button>
      </div>
      {props.children}
      <div aria-label="Gợi ý nhanh" className="sim-presets" role="group">
        {PRESETS.map((preset) => (
          <button aria-pressed={presetActive(preset.id, baselineParsed, scenarioParsed)} disabled={!presetAvailable(preset.id, baselineParsed)} key={preset.id} onClick={() => props.onPreset(preset.id)} type="button">{preset.label}</button>
        ))}
      </div>
      <div className="sim-grid">
        {FIELD_KEYS.map((key) => (
          <NumberField error={errorOf(scenarioParsed, key)} hint={hintFor(key)} id={`${uid}-s-${key}`} key={key} label={FIELDS[key].label} onChange={(value) => props.onScenario(key, value)} unit={FIELDS[key].unit} value={scenario[key]} />
        ))}
      </div>
      <details className="sim-more">
        <summary>Thêm chi phí phát sinh (quảng cáo, vận chuyển…)</summary>
        <NumberField error={props.extraError || undefined} hint="Chỉ trừ vào kịch bản thử, không trừ vào mốc hiện tại. Để trống nếu không có." id={`${uid}-extra`} label="Chi phí phát sinh thêm trong kỳ" onChange={props.onExtraCost} unit="₫" value={props.extraCost} />
      </details>
      <details className="sim-more">
        <summary>Sửa mốc hiện tại{props.baselineEdited ? " (đã chỉnh)" : ""}</summary>
        <p className="sim-hint">{props.sourceText}. Chỉ sửa khi bạn biết số chính xác hơn hệ thống.</p>
        <div className="sim-grid">
          {FIELD_KEYS.map((key) => (
            <NumberField error={errorOf(baselineParsed, key)} id={`${uid}-b-${key}`} key={key} label={`Mốc: ${FIELDS[key].label}`} onChange={(value) => props.onBaseline(key, value)} unit={FIELDS[key].unit} value={baseline[key]} />
          ))}
        </div>
        {props.baselineEdited && <Button onClick={props.onResetBaseline} size="sm" type="button" variant="outline">Dùng lại mốc từ hệ thống</Button>}
      </details>
    </section>
  );
}

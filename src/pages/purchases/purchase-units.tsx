import { useRef, useState } from "react";
import type { PurchaseUnits } from "@/api/purchases";
import { rescalePurchasePrice, type PurchaseUnitInput } from "./purchase-input";
import { Field, money } from "./shared";
import { MoneyInput } from "./money-input";
import type { PurchaseDefault } from "./supplier-purchase-defaults";

export function PurchaseUnitFields({ value, onChange, baseUnit = "sản phẩm", label, defaultPurchase, loosePrice, looseQty = "1", defaultQty = "1", expanded = false, receiving = false, manualPricing = false }: {
  value: PurchaseUnitInput & { qty: string; price?: string }; onChange: (patch: PurchaseUnitInput & { qty?: string; price?: string }) => void; baseUnit?: string; label: string;
  defaultPurchase?: PurchaseDefault; loosePrice?: string; looseQty?: string; defaultQty?: string; expanded?: boolean; receiving?: boolean; manualPricing?: boolean;
}) {
  const packed = value.unitsPerPurchase !== undefined;
  const matchesDefault = !!defaultPurchase && value.purchaseUnit === defaultPurchase.purchaseUnit && Number(value.unitsPerPurchase) === defaultPurchase.unitsPerPurchase;
  const [custom, setCustom] = useState(packed && !matchesDefault);
  const looseValues = useRef({ qty: packed ? looseQty : value.qty, price: packed ? loosePrice ?? "" : value.price });
  const packedValues = useRef<{ qty: string; price?: string } | null>(null);
  const customPricing = useRef({ price: value.price ?? "", factor: value.unitsPerPurchase || "1", lastPrice: value.price });
  const factor = Number(value.unitsPerPurchase);
  const chooseUnit = (mode: string) => {
    if (matchesDefault && mode !== "default") packedValues.current = { qty: value.qty, price: value.price };
    if (!packed && mode !== "loose") {
      looseValues.current = { qty: value.qty, price: value.price };
    }
    if (mode === "loose") {
      setCustom(false);
      onChange({ purchaseUnit: undefined, unitsPerPurchase: undefined, extraQty: undefined, extraPrice: undefined, ...looseValues.current });
    } else if (mode === "default" && defaultPurchase) {
      setCustom(false);
      onChange({ purchaseUnit: defaultPurchase.purchaseUnit, unitsPerPurchase: String(defaultPurchase.unitsPerPurchase),
        qty: packedValues.current?.qty ?? defaultQty, price: packedValues.current?.price ?? defaultPurchase.price ?? "" });
    } else {
      setCustom(true);
      customPricing.current = { price: value.price ?? "", factor: packed ? value.unitsPerPurchase || "1" : "1", lastPrice: value.price };
      onChange({ purchaseUnit: packed ? value.purchaseUnit : "", unitsPerPurchase: customPricing.current.factor,
        qty: packed ? value.qty : defaultQty, price: manualPricing ? "" : value.price });
    }
  };
  const changeFactor = (unitsPerPurchase: string) => {
    if (manualPricing) { onChange({ unitsPerPurchase, price: "" }); return; }
    const source = customPricing.current;
    const price = value.price === source.lastPrice ? rescalePurchasePrice(source.price, source.factor, unitsPerPurchase) : undefined;
    if (price !== undefined) source.lastPrice = price;
    onChange({ unitsPerPurchase, ...(price !== undefined ? { price } : {}) });
  };
  const overview = packed && <div className="purchase-unit-overview"><strong>1 {value.purchaseUnit || "thùng/lô"} = {value.unitsPerPurchase || "…"} {baseUnit}</strong><span>{Number.isInteger(factor) && factor > 0 ? `${value.qty || 0} ${value.purchaseUnit || "thùng/lô"}${Number(value.extraQty) > 0 ? ` + ${value.extraQty} ${baseUnit} lẻ` : ""} → ${Number(value.qty || 0) * factor + Number(value.extraQty || 0)} ${baseUnit}` : "Nhập chính xác số sản phẩm trong mỗi thùng/lô."}</span></div>;
  const settings = <div className="purchase-unit-settings-body">
    <Field label={expanded ? `Hình thức ${receiving ? "nhận" : "mua"} / Quy cách` : "Đơn vị mua"}><select aria-label={`Cách nhập ${label}`} value={!packed ? "loose" : custom || !matchesDefault ? "custom" : "default"} onChange={e => chooseUnit(e.target.value)}>
      <option value="loose">{baseUnit} ({receiving ? "nhận" : "mua"} lẻ)</option>
      {defaultPurchase && <option value="default">{defaultPurchase.purchaseUnit} ({defaultPurchase.unitsPerPurchase} {baseUnit})</option>}
      <option value="custom">{expanded ? defaultPurchase ? "Thùng / hộp / kiện khác…" : `${receiving ? "Nhận" : "Mua"} theo thùng / hộp / kiện…` : "Quy cách khác…"}</option>
    </select></Field>
    {packed && (custom || !matchesDefault) && <div className="purchase-unit-custom"><Field label="Tên đơn vị mua"><input required maxLength={50} aria-label={`Đơn vị mua ${label}`} placeholder="Thùng, hộp, kiện…" value={value.purchaseUnit || ""} onChange={e => onChange({ purchaseUnit: e.target.value, ...(manualPricing ? { price: "" } : {}) })} /></Field>
      <Field label={`Số ${baseUnit} trong mỗi đơn vị mua`}><input required aria-label={`Quy đổi ${label}`} type="number" min="1" max="2147483647" step="1" value={value.unitsPerPurchase} onChange={e => changeFactor(e.target.value)} /></Field></div>}
    {packed && (custom || !matchesDefault) && <small className="purchase-unit-conversion">{manualPricing ? "Quy cách khác cần nhập lại giá thỏa thuận cho lần mua này." : value.price === customPricing.current.lastPrice ? "Đơn giá tự quy đổi theo số sản phẩm. Bạn có thể sửa giá thỏa thuận." : "Đang dùng đơn giá bạn nhập; đổi quy cách sẽ giữ giá này."}</small>}
  </div>;
  return <div className={`purchase-unit-fields${packed ? " is-packed" : ""}${expanded ? " purchase-unit-fields-expanded" : ""}`}>
    {expanded ? <>{settings}{overview}{!packed && <small className="purchase-unit-loose-hint">Đang {receiving ? "nhận" : "mua"} lẻ theo {baseUnit}. Chọn thùng / hộp / kiện ở trên để nhập quy cách.</small>}</> : <>{overview}<details className="purchase-unit-settings"><summary>{packed ? "Thay đổi quy cách" : "Khai báo quy cách thùng/lô"}</summary>{settings}</details><PurchaseGroupFields label={label} value={value} onChange={onChange} /></>}
  </div>;
}

export function PurchaseGroupFields({ value, onChange, label }: { value: PurchaseUnitInput; onChange: (patch: PurchaseUnitInput) => void; label: string }) {
  return <details className="purchase-unit-advanced" open={value.purchaseGroup ? true : undefined}><summary>Nâng cao: kiện trộn nhiều SKU</summary><Field label="Nhóm kiện (tùy chọn)"><input aria-label={`Nhóm kiện ${label}`} maxLength={100} placeholder="Cùng tên để gom các màu / size" value={value.purchaseGroup || ""} onChange={e => onChange({ purchaseGroup: e.target.value })} /></Field></details>;
}

export function AddExtraUnits({ value, onChange, basePrice, label }: {
  value: PurchaseUnitInput & { price: string }; onChange: (patch: PurchaseUnitInput) => void; basePrice?: string; label: string;
}) {
  if (value.unitsPerPurchase === undefined || value.extraQty !== undefined) return null;
  return <button className="purchase-add-extra" type="button" aria-label={`Thêm hàng lẻ ${label}`} onClick={() => onChange({ extraQty: "0", extraPrice: basePrice ?? rescalePurchasePrice(value.price, value.unitsPerPurchase || "1", "1") ?? "" })}>+ Thêm hàng lẻ</button>;
}

export function ExtraUnitFields({ value, onChange, baseUnit = "sản phẩm", label, maxQty = 2147483647 }: {
  value: PurchaseUnitInput; onChange: (patch: PurchaseUnitInput) => void; baseUnit?: string; label: string; maxQty?: number;
}) {
  if (value.extraQty === undefined) return null;
  return <div className="purchase-extra-units"><div className="purchase-extra-heading"><strong>Hàng lẻ đi kèm</strong><button type="button" aria-label={`Bỏ hàng lẻ ${label}`} onClick={() => onChange({ extraQty: undefined, extraPrice: undefined })}>Bỏ hàng lẻ</button></div>
    <Field label={`Số lượng lẻ (${baseUnit})`}><input aria-label={`Số lượng lẻ ${label}`} data-purchase-quantity required type="number" min="0" max={maxQty} step="1" value={value.extraQty} onChange={event => onChange({ extraQty: event.target.value })} /></Field>
    <Field label={`Đơn giá mỗi ${baseUnit} lẻ (đ)`}><MoneyInput aria-label={`Đơn giá lẻ ${label}`} required={Number(value.extraQty) > 0} min="0" max="9999999999.99" value={value.extraPrice ?? ""} onValueChange={extraPrice => onChange({ extraPrice })} /></Field>
    <small>Cộng cùng đơn hàng và cùng lần nhận; tồn kho tăng theo tổng số {baseUnit}.</small>
  </div>;
}

export function PurchaseUnitSummary({ item, baseQty, baseUnit = "sản phẩm" }: { item: PurchaseUnits; baseQty: number; baseUnit?: string | null }) {
  return <>{item.purchaseGroup && <small>Nhóm kiện: {item.purchaseGroup}</small>}{item.purchaseQty != null && <small>{item.purchaseQty} {item.purchaseUnit} × {item.unitsPerPurchase}{item.extraQty ? ` + ${item.extraQty} ${baseUnit || "sản phẩm"} lẻ` : ""} → {baseQty} {baseUnit || "sản phẩm"} · {money(item.purchasePrice || "0")} / {item.purchaseUnit}{item.extraQty ? ` · Giá lẻ ${money(item.extraPrice || "0")} / ${baseUnit || "sản phẩm"}` : ""}</small>}</>;
}

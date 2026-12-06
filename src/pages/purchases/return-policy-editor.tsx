import { FileText, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { purchasesApi, type ReturnCycle, type StockVariant } from "@/api/purchases";
import { Field } from "./shared";
import { CYCLE_TEXT, emptyDraft, policyOf, policyText, rowError, rowName, type PolicyDraft } from "./return-policy-model";

/**
 * Where the shop types in a supplier's near-expiry return policy, from the document or spreadsheet the supplier sent.
 * One optional row applies to every product of the supplier; a row per SKU overrides it. The policy is applied by itself
 * when the goods are received, and decides whether a lot near its expiry goes back to the supplier or is quarantined.
 */
export function ReturnPolicyEditor({ value, onChange, disabled = false, headingId }: {
  value: PolicyDraft[];
  onChange: (value: PolicyDraft[]) => void;
  disabled?: boolean;
  headingId?: string;
}) {
  const [searching, setSearching] = useState(false);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<StockVariant[] | null>(null);
  const [searchError, setSearchError] = useState("");
  const [loading, setLoading] = useState(false);
  const hasDefault = value.some((row) => !row.variant);
  const update = (key: string, patch: Partial<PolicyDraft>) => onChange(value.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const remove = (key: string) => onChange(value.filter((row) => row.key !== key));

  const find = async () => {
    setLoading(true); setSearchError("");
    try {
      const found = await purchasesApi.variants(search.trim());
      setResults(found.items.filter((item) => item.hasLotTracking));
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : "Không tìm được sản phẩm.");
    } finally {
      setLoading(false);
    }
  };
  const add = (variant: StockVariant) => {
    if (value.some((row) => row.variant?.id === variant.id)) return;
    onChange([...value, emptyDraft({ id: variant.id, sku: variant.sku, productName: variant.productName })]);
    setSearching(false); setResults(null); setSearch("");
  };

  return (
    <div className="return-policy">
      <p className="return-policy-intro" id={headingId ? `${headingId}-intro` : undefined}>
        Nhập theo văn bản hoặc file chính sách nhà cung cấp gửi. Khi nhận hàng, chính sách được tự áp dụng cho từng lô nếu đơn đặt
        đạt điều kiện; khi lô còn trong khoảng ngày được trả, hệ thống đề xuất tạo phiếu trả nhà cung cấp, ngoài khoảng đó thì cách ly lô.
        Nếu khoảng trả mở sớm hơn mốc xử lý cận date của sản phẩm, lô sẽ được cảnh báo sớm hơn theo nhà cung cấp.
      </p>
      {value.length === 0 && <p className="return-policy-empty">Chưa có chính sách đổi trả. Lô của nhà cung cấp này sẽ được coi như không trả được và phải cách ly khi đến mốc xử lý.</p>}
      {value.map((row) => <PolicyRow key={row.key} row={row} disabled={disabled} onChange={(patch) => update(row.key, patch)} onRemove={() => remove(row.key)} />)}
      <div className="return-policy-actions">
        {!hasDefault && <button type="button" disabled={disabled} onClick={() => onChange([emptyDraft(null), ...value])}><Plus size={15} aria-hidden="true" />Áp dụng chung cho mọi sản phẩm</button>}
        <button type="button" disabled={disabled} onClick={() => setSearching((open) => !open)} aria-expanded={searching}><Plus size={15} aria-hidden="true" />Thêm chính sách cho sản phẩm</button>
      </div>
      {searching && (
        <div className="return-policy-search">
          <div className="return-policy-search-bar">
            <label className="sr-only" htmlFor="return-policy-search">Tìm sản phẩm theo dõi lô</label>
            <input id="return-policy-search" value={search} maxLength={255} placeholder="SKU, mã vạch hoặc tên sản phẩm" disabled={disabled}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void find(); } }} />
            <button type="button" disabled={disabled || loading} onClick={() => void find()}><Search size={15} aria-hidden="true" />{loading ? "Đang tìm…" : "Tìm"}</button>
          </div>
          {searchError && <p role="alert" className="purchase-error">{searchError}</p>}
          {results && results.length === 0 && <p className="purchase-hint">Không có sản phẩm theo dõi lô và hạn dùng khớp từ khóa. Chỉ sản phẩm theo dõi lô mới áp dụng đổi trả cận date.</p>}
          {results && results.length > 0 && (
            <ul className="return-policy-results">
              {results.map((variant) => {
                const added = value.some((row) => row.variant?.id === variant.id);
                return <li key={variant.id}><button type="button" disabled={disabled || added} onClick={() => add(variant)}><strong>{variant.sku}</strong><span>{variant.productName}</span><b>{added ? "Đã thêm" : "+ Thêm"}</b></button></li>;
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function PolicyRow({ row, disabled, onChange, onRemove }: { row: PolicyDraft; disabled: boolean; onChange: (patch: Partial<PolicyDraft>) => void; onRemove: () => void }) {
  const error = rowError(row);
  const yes = row.returnable === "YES";
  const name = rowName(row);
  return (
    <fieldset className={`return-policy-row ${error ? "has-error" : ""}`} disabled={disabled}>
      <legend className="sr-only">Chính sách đổi trả: {name}</legend>
      <header>
        <div>
          <strong>{row.variant ? row.variant.sku : "Mọi sản phẩm của nhà cung cấp"}</strong>
          <span>{row.variant ? row.variant.productName : "Áp dụng cho sản phẩm không có dòng riêng"}</span>
        </div>
        <button type="button" className="return-policy-remove" aria-label={`Xóa chính sách ${name}`} onClick={onRemove}><Trash2 size={15} aria-hidden="true" /></button>
      </header>
      <div className="return-policy-grid">
        <Field label="Nhận trả hàng cận date">
          <select value={row.returnable} onChange={(event) => onChange({ returnable: event.target.value as PolicyDraft["returnable"] })}>
            <option value="YES">Có, NCC nhận trả</option>
            <option value="NO">Không nhận trả</option>
          </select>
        </Field>
        {yes && <>
          <Field label="Hoàn bao nhiêu % giá vốn"><input inputMode="decimal" maxLength={6} placeholder="Ví dụ: 50" value={row.refundPct} onChange={(event) => onChange({ refundPct: event.target.value })} /></Field>
          <Field label="Trả khi lô còn từ (ngày)"><input type="number" min={0} max={3650} step={1} placeholder="Ví dụ: 14" value={row.minDaysLeft} onChange={(event) => onChange({ minDaysLeft: event.target.value })} /></Field>
          <Field label="đến (ngày còn hạn)"><input type="number" min={1} max={3650} step={1} placeholder="Ví dụ: 30" value={row.maxDaysLeft} onChange={(event) => onChange({ maxDaysLeft: event.target.value })} /></Field>
          {row.variant && <>
            <Field label="Quy cách (đơn vị / lốc)"><input type="number" min={1} step={1} placeholder="Ví dụ: 12" value={row.packSize} onChange={(event) => onChange({ packSize: event.target.value })} /></Field>
            <Field label="Đặt tối thiểu để được trả"><input type="number" min={1} step={row.packSize && Number(row.packSize) > 0 ? Number(row.packSize) : 1} placeholder={row.packSize ? `${row.packSize}, ${Number(row.packSize) * 2}…` : "Bội số của quy cách"} value={row.minOrderQty} onChange={(event) => onChange({ minOrderQty: event.target.value })} /></Field>
          </>}
          <Field label="Trả tối đa (đơn vị)"><input type="number" min={1} step={1} placeholder="Không giới hạn" value={row.maxReturnQty} onChange={(event) => onChange({ maxReturnQty: event.target.value })} /></Field>
          <Field label="Mỗi chu kỳ">
            <select value={row.returnCycle} onChange={(event) => onChange({ returnCycle: event.target.value as PolicyDraft["returnCycle"] })}>
              <option value="">Không giới hạn</option>
              {(Object.keys(CYCLE_TEXT) as ReturnCycle[]).map((cycle) => <option key={cycle} value={cycle}>Mỗi {CYCLE_TEXT[cycle]}{cycle === "DAYS_7" || cycle === "DAYS_14" ? " (tính lùi từ hôm nay)" : ""}</option>)}
            </select>
          </Field>
        </>}
        <Field label="Số / tên văn bản chính sách"><input maxLength={255} placeholder="Ví dụ: CS-ĐT 2026" value={row.documentRef} onChange={(event) => onChange({ documentRef: event.target.value })} /></Field>
        <Field label="Ghi chú"><input maxLength={1000} value={row.note} onChange={(event) => onChange({ note: event.target.value })} /></Field>
      </div>
      <p className={error ? "return-policy-error" : "return-policy-summary"} role={error ? "alert" : undefined}>
        {error ?? <><FileText size={14} aria-hidden="true" />{policyText(policyOf(row))}</>}
      </p>
    </fieldset>
  );
}

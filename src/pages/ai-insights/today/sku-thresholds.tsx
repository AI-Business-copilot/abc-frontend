import { useState } from "react";

import { aiInsightsApi, type SkuThresholdDetail } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { ErrorBox, useAction, useLoad } from "@/pages/purchases/shared";
import { THRESHOLD_KEYS, THRESHOLD_LABELS, checkFields, daysText, effectiveThresholds, fieldsOf, thresholdsText, type ThresholdFields } from "./sku-thresholds-model";

/** Asking the analysis to run again after thresholds changed; they apply from the next analysis. */
export function ApplyNow() {
  const action = useAction();
  const [done, setDone] = useState(false);
  return (
    <div className="st-notice info" role="status">
      {done ? "Đã phân tích lại theo mốc mới." : "Đã lưu. Mốc mới được áp dụng từ lần phân tích kế tiếp."}
      {!done && <> <Button disabled={action.busy} onClick={() => void action.run(async () => { await aiInsightsApi.run(); setDone(true); })} size="sm" type="button" variant="outline">{action.busy ? "Đang phân tích…" : "Phân tích lại ngay"}</Button></>}
      <ErrorBox error={action.error} />
    </div>
  );
}

function EditorForm({ detail, onSaved, onClose }: { detail: SkuThresholdDetail; onSaved: () => void; onClose?: () => void }) {
  const action = useAction();
  const [fields, setFields] = useState<ThresholdFields>(fieldsOf(detail.override));
  const hasOwn = THRESHOLD_KEYS.some((key) => detail.override[key] !== null);
  const check = checkFields(fields, detail.defaults, detail.limits);
  const effective = effectiveThresholds(fields, detail.defaults);
  const fieldError = THRESHOLD_KEYS.some((key) => check.errors[key]);

  const save = () => action.run(async () => {
    if (!check.values) return;
    await aiInsightsApi.saveSkuThreshold(detail.variantId, check.values);
    onSaved();
  });
  const reset = () => action.run(async () => {
    await aiInsightsApi.deleteSkuThreshold(detail.variantId);
    onSaved();
  });

  return (
    <div className="st-sku-editor">
      <p className="st-group-desc">
        Mỗi lô của sản phẩm này đi qua ba giai đoạn theo số ngày còn lại đến hạn dùng. Để trống ô nào thì ô đó dùng mốc mặc định của cửa hàng ({thresholdsText(detail.defaults)}).
      </p>
      <div className="sk-stages">
        {THRESHOLD_KEYS.map((key, index) => {
          const id = `sku-${detail.variantId}-${key}`;
          const error = check.errors[key];
          const meta = THRESHOLD_LABELS[key];
          return (
            <div className={`sk-stage ${meta.stage}${error ? " invalid" : ""}`} key={key}>
              <div className="sk-stage-head"><span aria-hidden="true" className="sk-stage-no">{index + 1}</span><strong>{meta.title}</strong></div>
              <label htmlFor={id}>{meta.label}</label>
              <span className={`st-box${error ? " invalid" : ""}`}>
                <input
                  aria-invalid={error ? true : undefined} autoComplete="off" id={id} inputMode="numeric" maxLength={4}
                  onChange={(event) => setFields((current) => ({ ...current, [key]: event.target.value }))}
                  placeholder={String(detail.defaults[key])} type="text" value={fields[key]}
                />
                <em>ngày</em>
              </span>
              <small>{meta.hint}</small>
              <small className="sk-default">Mặc định: {daysText(detail.defaults[key])} · cho phép {detail.limits[key].min} – {detail.limits[key].max}</small>
              {error && <p className="st-error" role="alert">{error}</p>}
            </div>
          );
        })}
      </div>
      {!fieldError && (
        <ol aria-label="Xem trước các giai đoạn" className="sk-preview">
          <li className="plan"><strong>Lên kế hoạch</strong> còn {effective.discountDays + 1}–{effective.planDays} ngày</li>
          <li className="discount"><strong>Giảm giá</strong> còn {effective.clearanceDays + 1}–{effective.discountDays} ngày</li>
          <li className="clearance"><strong>Xử lý</strong> còn {effective.clearanceDays} ngày trở xuống</li>
        </ol>
      )}
      {check.errors.form && <p className="st-meta">{check.errors.form}</p>}
      <ErrorBox error={action.error} />
      <div className="st-footer">
        <Button disabled={action.busy || !check.values} onClick={() => void save()} size="sm" type="button">Lưu mốc riêng</Button>
        {hasOwn && <Button disabled={action.busy} onClick={() => void reset()} size="sm" type="button" variant="outline">Dùng mốc mặc định</Button>}
        {onClose && <Button disabled={action.busy} onClick={onClose} size="sm" type="button" variant="outline">Đóng</Button>}
      </div>
    </div>
  );
}

/** Edits the expiry thresholds of one SKU. They save at once; they apply from the next analysis. */
export function SkuThresholdEditor({ variantId, onChanged, onClose }: { variantId: string; onChanged?: () => void; onClose?: () => void }) {
  const load = useLoad(() => aiInsightsApi.skuThreshold(variantId), [variantId]);
  const [saved, setSaved] = useState(false);
  return (
    <div aria-label="Mốc hết hạn của sản phẩm" className="st-sku" role="group">
      {load.loading && !load.data && <p className="bd-modal-note" role="status">Đang tải mốc của sản phẩm…</p>}
      <ErrorBox error={load.error} />
      {load.data && (
        <>
          <h5>{load.data.productName} <small>{load.data.sku}</small></h5>
          <EditorForm detail={load.data} key={load.data.updatedAt ?? "none"} onClose={onClose} onSaved={() => { setSaved(true); load.reload(); onChanged?.(); }} />
          {saved && <ApplyNow />}
        </>
      )}
    </div>
  );
}

/** The SKUs with expiry thresholds of their own, and a search to give another one its own. */
export function SkuThresholdsPanel() {
  const list = useLoad(() => aiInsightsApi.skuThresholds(), []);
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [query, setQuery] = useState<string | null>(null);
  const found = useLoad(() => (query === null ? Promise.resolve({ items: [] }) : aiInsightsApi.searchSkuVariants(query)), [query]);
  const data = list.data;

  return (
    <section aria-label="Mốc riêng cho từng sản phẩm" className="st-group">
      <div className="st-group-head">
        <div>
          <h4>Mốc riêng cho từng sản phẩm</h4>
          <p className="st-group-desc">
            Mỗi sản phẩm có hạn dùng và tốc độ bán khác nhau, nên có thể cần báo sớm hoặc muộn hơn mức chung. Mốc riêng được lưu ngay tại đây, không cần bấm “Lưu ngưỡng” bên dưới.
          </p>
          {data && <p className="st-default-line">Mốc mặc định của cửa hàng: {thresholdsText(data.defaults)}.</p>}
        </div>
      </div>
      {list.loading && !data && <p className="bd-modal-note">Đang tải…</p>}
      <ErrorBox error={list.error} />
      {data && data.items.length === 0 && <p className="st-empty">Chưa có sản phẩm nào đặt mốc riêng; tất cả dùng mốc mặc định.</p>}
      {data && data.items.length > 0 && (
        <ul className="st-sku-list">
          {data.items.map((item) => (
            <li key={item.variantId}>
              <div className="st-sku-info">
                <span><strong>{item.productName}</strong> <small>{item.sku}</small></span>
                <small className="st-sku-values">{thresholdsText(item.effective)}</small>
              </div>
              <Button onClick={() => setEditing(editing === item.variantId ? null : item.variantId)} size="sm" type="button" variant="outline">{editing === item.variantId ? "Đóng" : "Sửa"}</Button>
              {editing === item.variantId && <SkuThresholdEditor onChanged={list.reload} onClose={() => setEditing(null)} variantId={item.variantId} />}
            </li>
          ))}
        </ul>
      )}
      <form className="st-sku-search" onSubmit={(event) => { event.preventDefault(); setQuery(text.trim()); }}>
        <label htmlFor="st-sku-search">Thêm sản phẩm</label>
        <div className="st-sku-search-row">
          <input id="st-sku-search" onChange={(event) => setText(event.target.value)} placeholder="Tìm theo tên hoặc mã SKU" type="search" value={text} />
          <Button size="sm" type="submit" variant="outline">Tìm</Button>
        </div>
      </form>
      {query !== null && (
        <div className="st-sku-results">
          {found.loading && <p className="bd-modal-note" role="status">Đang tìm…</p>}
          <ErrorBox error={found.error} />
          {!found.loading && found.data && found.data.items.length === 0 && <p className="bd-modal-note">Không có sản phẩm theo dõi lô nào khớp “{query}”.</p>}
          {found.data?.items.map((item) => (
            <div className="st-sku-result" key={item.variantId}>
              <span><strong>{item.productName}</strong> <small>{item.sku}</small></span>
              <Button onClick={() => { setEditing(item.variantId); setQuery(null); setText(""); }} size="sm" type="button" variant="outline">{item.hasOverride ? "Sửa mốc riêng" : "Đặt mốc riêng"}</Button>
            </div>
          ))}
        </div>
      )}
      {editing !== null && !data?.items.some((item) => item.variantId === editing) && <SkuThresholdEditor onChanged={list.reload} onClose={() => setEditing(null)} variantId={editing} />}
    </section>
  );
}

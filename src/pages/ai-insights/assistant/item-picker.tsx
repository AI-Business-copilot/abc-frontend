import { useEffect, useState } from "react";
import { Check, Search } from "lucide-react";

import { lookupItems, type ItemOption } from "@/api/assistant";
import { Button } from "@/components/ui/button";

type Props = { selectedId: string; selectedLabel: string; initialQuery?: string; onSelect: (item: ItemOption) => void };

/** Type a name or SKU, pick a row. Shows what is chosen once there is a choice. */
export function ItemPicker({ selectedId, selectedLabel, initialQuery = "", onSelect }: Props) {
  const [input, setInput] = useState(initialQuery);
  const [search, setSearch] = useState(initialQuery.trim());
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<ItemOption[]>([]);
  const [state, setState] = useState<{ loading: boolean; error: string; hasMore: boolean }>({ loading: true, error: "", hasMore: false });
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => { const next = input.trim(); if (next !== search) { setPage(1); setSearch(next); } }, 300);
    return () => window.clearTimeout(timer);
  }, [input, search]);

  useEffect(() => {
    let active = true;
    setState((previous) => ({ ...previous, loading: true, error: "" }));
    lookupItems(search, page).then((data) => {
      if (!active) return;
      setItems((previous) => (data.page === 1 ? data.items : [...previous, ...data.items]));
      setState({ loading: false, error: "", hasMore: data.hasMore });
    }).catch((error: unknown) => { if (active) setState({ loading: false, error: error instanceof Error ? error.message : "Không tìm được mã hàng.", hasMore: false }); });
    return () => { active = false; };
  }, [search, page, revision]);

  return (
    <div className="qa-picker">
      {selectedId && <p className="qa-picked">Đã chọn: <strong>{selectedLabel}</strong></p>}
      <label className="bd-search">
        <Search aria-hidden="true" size={17} />
        <input aria-label="Tìm sản phẩm hoặc SKU" maxLength={100} onChange={(event) => setInput(event.target.value)} placeholder="Gõ tên sản phẩm hoặc mã SKU…" value={input} />
      </label>
      {state.loading && <p className="qa-hint" role="status">Đang tìm mã hàng…</p>}
      {state.error && <p className="qa-error" role="alert">{state.error} <button onClick={() => setRevision((value) => value + 1)} type="button">Thử lại</button></p>}
      {!state.loading && !state.error && items.length === 0 && <p className="qa-hint">Không tìm thấy mã hàng phù hợp.</p>}
      {items.length > 0 && (
        <div className="qa-options">
          {items.map((item) => (
            <button aria-pressed={item.id === selectedId} className={`qa-option${item.id === selectedId ? " selected" : ""}`} key={item.id} onClick={() => onSelect(item)} type="button">
              <span><strong>{item.name}</strong><small>{item.sku}{item.isActive !== true ? " · Không hoạt động" : ""}</small></span>
              {item.id === selectedId && <Check aria-hidden="true" size={16} />}
            </button>
          ))}
        </div>
      )}
      {state.hasMore && <Button disabled={state.loading} onClick={() => setPage((value) => value + 1)} size="sm" type="button" variant="outline">Xem thêm mã hàng</Button>}
    </div>
  );
}

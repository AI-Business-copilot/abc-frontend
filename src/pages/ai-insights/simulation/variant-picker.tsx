import { useEffect, useState } from "react";
import { Check, Search } from "lucide-react";

import { searchSimulationVariants, type SimulationVariant } from "@/api/profit-simulation";
import { Button } from "@/components/ui/button";
import { ErrorBox, useLoad } from "@/pages/purchases/shared";

type Props = { initialQuery: string; selectedId: string | null; selectedLabel: string | null; onSelect: (item: SimulationVariant) => void };

/** One search box instead of a category dialog: type a name or SKU, pick a row, and the page loads that product. */
export function VariantPicker({ initialQuery, selectedId, selectedLabel, onSelect }: Props) {
  const [input, setInput] = useState(initialQuery);
  const [search, setSearch] = useState(initialQuery.trim());
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<SimulationVariant[]>([]);
  const [open, setOpen] = useState(selectedId === null);
  const result = useLoad(() => searchSimulationVariants(search, page), [search, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = input.trim();
      if (next !== search) { setPage(1); setSearch(next); }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [input, search]);

  useEffect(() => {
    const data = result.data;
    if (!data) return;
    setItems((previous) => (data.page === 1 ? data.items : [...previous, ...data.items]));
  }, [result.data]);

  if (!open && selectedId) {
    return (
      <section className="sim-picker compact" aria-label="Mã hàng đang thử">
        <div><span className="sim-label">Mã hàng đang thử</span><strong>{selectedLabel ?? "Đang tải thông tin…"}</strong></div>
        <Button onClick={() => setOpen(true)} size="sm" type="button" variant="outline">Đổi mã hàng</Button>
      </section>
    );
  }

  return (
    <section className="sim-picker" aria-label="Chọn mã hàng">
      <label className="bd-search">
        <Search aria-hidden="true" size={17} />
        <input aria-label="Tìm sản phẩm hoặc SKU" autoFocus={selectedId === null} maxLength={100} onChange={(event) => setInput(event.target.value)} placeholder="Gõ tên sản phẩm hoặc mã SKU để chọn…" value={input} />
      </label>
      {result.loading && <p className="sim-hint" role="status">Đang tìm mã hàng…</p>}
      <ErrorBox error={result.error} />
      {result.error && <Button onClick={result.reload} size="sm" type="button" variant="outline">Thử lại</Button>}
      {!result.loading && !result.error && items.length === 0 && <p className="sim-hint">Không tìm thấy mã hàng phù hợp. Hãy thử gõ tên ngắn hơn.</p>}
      {items.length > 0 && (
        <div className="sim-options">
          {items.map((item) => (
            <button aria-pressed={item.id === selectedId} className={`sim-option${item.id === selectedId ? " selected" : ""}`} key={item.id} onClick={() => { onSelect(item); setOpen(false); }} type="button">
              <span><strong>{item.name}</strong><small>{item.sku}{item.isActive !== true ? " · Không hoạt động" : ""}</small></span>
              {item.id === selectedId && <Check aria-hidden="true" size={16} />}
            </button>
          ))}
        </div>
      )}
      {result.data?.hasMore && <Button disabled={result.loading} onClick={() => setPage((value) => value + 1)} size="sm" type="button" variant="outline">Xem thêm mã hàng</Button>}
      {selectedId && <Button onClick={() => setOpen(false)} size="sm" type="button" variant="ghost">Thu gọn</Button>}
    </section>
  );
}

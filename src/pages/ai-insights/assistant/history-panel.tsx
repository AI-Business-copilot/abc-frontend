import { MessageCircle, Plus } from "lucide-react";

import { deleteConversation, listConversations } from "@/api/assistant";
import { Button } from "@/components/ui/button";
import { ErrorBox, useAction, useLoad } from "@/pages/purchases/shared";
import { useState } from "react";

type Props = { selected: string | null; busy: boolean; version: number; onSelect: (id: string | null) => void };

export function HistoryPanel({ selected, busy, version, onSelect }: Props) {
  const [page, setPage] = useState(1);
  const list = useLoad(() => listConversations(page), [page, version]);
  const action = useAction();
  const locked = busy || action.busy;
  return (
    <aside className="qa-history">
      <Button disabled={locked} onClick={() => onSelect(null)} size="sm" type="button" variant="outline"><Plus aria-hidden="true" size={15} /> Cuộc trò chuyện mới</Button>
      <ErrorBox error={list.error} /><ErrorBox error={action.error} />
      {list.loading && <p className="qa-hint" role="status">Đang tải lịch sử…</p>}
      {!list.loading && !list.error && list.data?.items.length === 0 && <p className="qa-hint">Các cuộc trò chuyện của bạn sẽ xuất hiện ở đây.</p>}
      <ul>
        {list.data?.items.map((item) => (
          <li key={item.id}>
            <button aria-current={selected === item.id ? "true" : undefined} disabled={locked} onClick={() => onSelect(item.id)} type="button">
              <MessageCircle aria-hidden="true" size={14} />
              <span>{new Date(item.updatedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</span>
            </button>
            <button aria-label={`Xóa cuộc trò chuyện ${new Date(item.createdAt).toLocaleString("vi-VN")}`} disabled={locked} onClick={() => {
              if (window.confirm("Xóa cuộc trò chuyện này?")) void action.run(async () => { await deleteConversation(item.id); if (selected === item.id) onSelect(null); list.reload(); });
            }} type="button">Xóa</button>
          </li>
        ))}
      </ul>
      <div className="qa-pager">
        <button disabled={page === 1 || locked} onClick={() => setPage(page - 1)} type="button">Trang trước</button> · {page} · <button disabled={!list.data?.hasMore || locked} onClick={() => setPage(page + 1)} type="button">Trang sau</button>
      </div>
    </aside>
  );
}

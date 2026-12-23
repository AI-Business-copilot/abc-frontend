import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/use-auth";
import { useRealtimeInvalidate } from "@/hooks/use-realtime";
import { getNotifications, readNotifications, type NotificationItem, type NotificationPage } from "@/api/notifications";
import "./notification-bell.css";

export function NotificationBell() {
  const { profile } = useAuth();
  if (!profile?.business || profile.business.status !== "ACTIVE" || profile.business.membershipStatus !== "ACTIVE") return null;
  return <MemberNotificationBell key={`${profile.user.id}:${profile.business.id}:${profile.permissions.join(",")}`} />;
}

function MemberNotificationBell() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<NotificationPage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const page = useRef(1);
  const controller = useRef<AbortController | null>(null);
  const mutation = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const alive = useRef(true);
  const isOwner = profile?.business?.role === "OWNER";
  const refresh = useCallback(async (targetPage = page.current) => {
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    setLoading(true);
    try {
      const result = await getNotifications(targetPage, next.signal);
      if (next.signal.aborted || !alive.current) return;
      if (targetPage > 1 && !result.items.length) {
        page.current = 1;
        const first = await getNotifications(1, next.signal);
        if (!next.signal.aborted && alive.current) setData(first);
      } else {
        page.current = targetPage;
        setData(result);
      }
      if (!next.signal.aborted && alive.current) setError("");
    } catch (err) {
      if (!next.signal.aborted && alive.current) setError(err instanceof Error ? err.message : "Không tải được thông báo.");
    } finally {
      if (!next.signal.aborted && alive.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void refresh();
    const update = () => {
      if (document.visibilityState === "visible" && !mutation.current) void refresh();
    };
    // Realtime handles operational updates; focus/visibility recover missed events.
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    // A periodic check for everything realtime cannot deliver: the private bank settings
    // (no browser Realtime access) and the notices computed from several tables at once.
    const pollTimer = window.setInterval(update, 30000);
    return () => {
      alive.current = false;
      controller.current?.abort();
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
      window.clearInterval(pollTimer);
    };
  }, [refresh]);

  // Chuông báo đếm từ dữ liệu thật (lô hàng, phiếu hủy, dòng kiểm kê được giao), nên
  // khi có thay đổi thì tải lại danh sách. Việc đánh dấu đã đọc là riêng của từng người,
  // nên vẫn phải gọi API chứ không dựng lại từ payload của sự kiện.
  const businessId = profile?.business?.id;
  const userId = profile?.user?.id;
  // The Owner decides every scrap order of the shop, so he listens to all of them. Everybody
  // else only needs the orders they raised or count: a shop-wide subscription would rebuild
  // their inbox on every scrap order of the shop.
  const seesAllScrapOrders = isOwner || Boolean(profile?.permissions.includes("inventory.scrap.approve"));
  useRealtimeInvalidate(
    businessId && userId
      ? [
          { table: "product_lot_items", filter: `business_id=eq.${businessId}` },
          ...(seesAllScrapOrders
            ? [{ table: "scrap_orders", filter: `business_id=eq.${businessId}` }]
            : [
                { table: "scrap_orders", filter: `created_by=eq.${userId}` },
                { table: "scrap_orders", filter: `second_counter_user_id=eq.${userId}` },
              ]),
          { table: "stock_audits", filter: `business_id=eq.${businessId}` },
          // A row may be assigned to me as the first counter or as the second one, and each
          // filter only delivers the rows it matches.
          { table: "stock_audit_items", filter: `assigned_to_user_id=eq.${userId}` },
          { table: "stock_audit_items", filter: `second_counter_user_id=eq.${userId}` },
        ]
      : [],
    () => {
      if (document.visibilityState === "visible" && !mutation.current) void refresh(1);
    },
    [businessId, userId, seesAllScrapOrders]
  );

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const markRead = async (items: NotificationItem[], href?: string) => {
    if (mutation.current) return;
    mutation.current = true;
    controller.current?.abort();
    setSaving(true);
    try {
      const ids = items.filter(item => !item.readAt).map(item => item.id);
      if (ids.length) await readNotifications(ids);
      if (!alive.current) return;
      // Stay on the page the member is reading: only a stale page falls back to page 1.
      await refresh(page.current);
      if (href && alive.current) { setOpen(false); navigate(href); }
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : "Không lưu được trạng thái đã đọc.");
    } finally {
      mutation.current = false;
      if (alive.current) setSaving(false);
    }
  };

  // The read endpoint takes at most 100 ids per call, so every unread id of every page is
  // collected first and then sent in chunks.
  const markAllRead = async () => {
    if (mutation.current) return;
    mutation.current = true;
    controller.current?.abort();
    setSaving(true);
    try {
      const ids: string[] = [];
      let targetPage = 1;
      let totalPages = 1;
      do {
        const result = await getNotifications(targetPage);
        totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));
        ids.push(...result.items.filter(item => !item.readAt).map(item => item.id));
        targetPage += 1;
      } while (targetPage <= totalPages);
      for (let start = 0; start < ids.length; start += 100) {
        await readNotifications(ids.slice(start, start + 100));
      }
      if (!alive.current) return;
      await refresh(page.current);
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : "Không lưu được trạng thái đã đọc.");
    } finally {
      mutation.current = false;
      if (alive.current) setSaving(false);
    }
  };
  const unread = !error ? data?.unreadCount : undefined;
  return <div className="notification-bell" ref={root}>
    <button ref={trigger} type="button" className="notification-trigger" aria-label={error ? "Thông báo: chưa tải được" : unread ? `Thông báo: ${unread} chưa đọc` : "Thông báo"}
      aria-expanded={open} aria-controls={panelId} onClick={() => {
        setOpen(value => !value);
        if (!open && !mutation.current) void refresh(1);
      }}>
      <Bell size={21} aria-hidden="true" />
      {unread !== undefined && unread > 0 && <span className="notification-badge">{unread > 99 ? "99+" : unread}</span>}
      {error && <span className="notification-unavailable" aria-hidden="true">!</span>}
    </button>
    {open && <section id={panelId} className="notification-panel" aria-label="Danh sách thông báo" aria-busy={loading || saving}>
      <div className="notification-heading"><strong>Thông báo</strong><button type="button" disabled={loading || saving} onClick={() => void refresh()}>Làm mới</button></div>
      <p className="notification-hint">Các việc cần xử lý · cập nhật mỗi 30 giây</p>
      {error && <div className="notification-error" role="alert">{error}<button type="button" disabled={loading || saving} onClick={() => void refresh()}>Thử lại</button></div>}
      {loading && !data && <p className="notification-empty" role="status">Đang tải thông báo…</p>}
      {!error && data && <>
        {data.items.length === 0 ? <p className="notification-empty">Không có thông báo cần xử lý.</p> : <>
          <div className="notification-summary">
            <span>{data.unreadCount} chưa đọc</span>
            <span className="notification-summary-actions">
              <button type="button" disabled={loading || saving || !data.items.some(item => !item.readAt)} onClick={() => void markRead(data.items)}>Đọc trang này</button>
              <button type="button" disabled={loading || saving || data.unreadCount === 0} onClick={() => void markAllRead()}>Đọc tất cả</button>
            </span>
          </div>
          <ul className="notification-list">{data.items.map(item => <li key={item.id} className={item.readAt ? "" : "notification-unread"}>
            <button type="button" className="notification-item" disabled={saving || loading} onClick={() => void markRead([item], item.href)}>
              <span className="notification-item-title">{!item.readAt && <span className="notification-dot" />} {item.title}</span>
              <span className="notification-message">{item.message}</span>
              <span className="notification-action">Xem chi tiết</span>
            </button>
            {!item.readAt && <button className="notification-read" type="button" disabled={saving || loading} onClick={() => void markRead([item])}>Đánh dấu đã đọc</button>}
          </li>)}</ul>
          {data.total > data.pageSize && <div className="notification-pagination">
            <button type="button" disabled={data.page === 1 || loading || saving} onClick={() => void refresh(data.page - 1)}>Trước</button>
            <span>Trang {data.page}/{Math.ceil(data.total / data.pageSize)}</span>
            <button type="button" disabled={data.page * data.pageSize >= data.total || loading || saving} onClick={() => void refresh(data.page + 1)}>Sau</button>
          </div>}
        </>}
      </>}
    </section>}
  </div>;
}

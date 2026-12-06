import { useEffect, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { lotStatusLabel, scrapStatusLabel, type LotStatus, type ScrapStatus } from "@/types/scrap";

const lotStatusStyle: Record<LotStatus, { label: string; className: string }> = {
  HEALTHY: { label: lotStatusLabel.HEALTHY, className: "bg-emerald-100 text-emerald-800" },
  WARNING: { label: lotStatusLabel.WARNING, className: "bg-amber-100 text-amber-800" },
  UNUSABLE: { label: lotStatusLabel.UNUSABLE, className: "bg-rose-100 text-rose-800" },
  QUARANTINED: { label: lotStatusLabel.QUARANTINED, className: "bg-amber-100 text-amber-900 border border-amber-200" },
  SCRAPPED: { label: lotStatusLabel.SCRAPPED, className: "bg-slate-200 text-slate-700" },
};

const scrapStatusStyle: Record<ScrapStatus, { label: string; className: string }> = {
  PENDING: { label: scrapStatusLabel.PENDING, className: "bg-amber-100 text-amber-800" },
  COMPLETED: { label: scrapStatusLabel.COMPLETED, className: "bg-emerald-100 text-emerald-800" },
  REJECTED: { label: scrapStatusLabel.REJECTED, className: "bg-rose-100 text-rose-800" },
  CANCELLED: { label: scrapStatusLabel.CANCELLED, className: "bg-slate-200 text-slate-700" },
};

const badgeClass = "inline-block rounded-full px-3 py-1 text-xs font-semibold";

export function LotStatusBadge({ status }: { status: LotStatus }) {
  const style = lotStatusStyle[status] ?? lotStatusStyle.HEALTHY;
  return <span className={`${badgeClass} ${style.className}`}>{style.label}</span>;
}

export function ScrapStatusBadge({ status }: { status: ScrapStatus }) {
  const style = scrapStatusStyle[status] ?? scrapStatusStyle.PENDING;
  return <span className={`${badgeClass} ${style.className}`}>{style.label}</span>;
}

export const rejectionReasonLabel: Record<string, string> = {
  WRONG_QUANTITY: "Số lượng không đúng",
  PHOTO_UNCLEAR: "Ảnh không rõ ràng",
  NOT_REMOVED_FROM_SHELF: "Hàng chưa được gỡ khỏi kệ",
  OTHER: "Lý do khác",
};

export function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium" }).format(new Date(value));
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

export function formatMoney(value: string | number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return `${new Intl.NumberFormat("vi-VN").format(Number(value))} đ`;
}

export function formatDaysLeft(days: number) {
  if (days < 0) return `Quá hạn ${Math.abs(days)} ngày`;
  if (days === 0) return "Hết hạn hôm nay";
  return `Còn ${days} ngày`;
}

/** Simple accessible dialog: closes on Escape and when the backdrop is clicked. */
export function Modal({
  title,
  children,
  footer,
  onClose,
  busy = false,
  size = "default",
}: {
  title: string;
  children: ReactNode;
  /**
   * The actions of the dialog. They sit outside the scrolling body, so the buttons are always
   * reachable, even when the form is taller than the window.
   */
  footer?: ReactNode;
  onClose: () => void;
  busy?: boolean;
  /** "wide" gives the room a long form needs; "default" is the narrow dialog. */
  size?: "default" | "wide";
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-xl ${
          size === "wide" ? "max-w-2xl" : "max-w-md"
        }`}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <Button aria-label="Đóng" disabled={busy} onClick={onClose} size="sm" type="button" variant="ghost">
            ✕
          </Button>
        </div>
        {/* The body scrolls on its own so a long form never pushes the dialog off the screen. */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer && (
          <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 px-6 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

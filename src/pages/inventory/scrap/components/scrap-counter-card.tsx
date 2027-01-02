import { useState } from "react";
import { Eye } from "lucide-react";

import { ImageViewer, type ViewerImage } from "@/components/common/image-viewer";
import { Button } from "@/components/ui/button";
import type { AnyScrapCauseCode, ScrapImage, ScrapOrderCount, ScrapOrderDetail, ScrapUser } from "@/types/scrap";
import { formatDateTime } from "./scrap-ui";

const DAMAGE_CAUSE_CODES: readonly AnyScrapCauseCode[] = ["DAMAGED", "QUALITY_FAIL", "DAMAGED_TRANSIT"];

/** The stock type being scrapped, from the order's cause and its audit-broken pool. */
export function scrapStockTypeLabel({
  causeCode,
  fromAudit,
}: {
  causeCode?: AnyScrapCauseCode | null;
  fromAudit: boolean;
}): string {
  if (causeCode === "EXPIRED") return "Hết hạn";
  if (causeCode === "OLD_STOCK") return "Hàng tồn kho cũ";
  if (fromAudit) return "Hàng hỏng từ kiểm kê";
  return "Hàng hỏng";
}

/** The quantity label on a counter card, from the order's cause and its audit-broken pool. */
export function scrapCounterTileLabel(order: Pick<ScrapOrderDetail, "causeCode" | "fromAudit" | "countHint">): string {
  const fromAudit = Boolean(order.fromAudit || order.countHint?.fromAudit || (order.countHint?.damagedFromAudit ?? 0) > 0);
  return scrapStockTypeLabel({
    causeCode: order.causeCode,
    fromAudit: fromAudit && (!order.causeCode || DAMAGE_CAUSE_CODES.includes(order.causeCode)),
  });
}

/** One employee's count and evidence photos, like F07's employee count card. */
export function ScrapCounterCard({
  count,
  images,
  onImageError,
  extraLabel,
  label,
  value,
  note,
  countLabel,
}: {
  count: ScrapOrderCount;
  /** The photos filed by this counter (or by the order creator, for the first card). */
  images: ScrapImage[];
  onImageError: () => void;
  /** Optional number of the order creator, shown only when the viewer is allowed to see it. */
  extraLabel?: string | null;
  /** The label of the counted quantity, derived from the order's mode. */
  label: string;
  /** The quantity this counter submitted, regardless of which source column holds it. */
  value: number;
  /** The reason this counter gave; falls back to the order's causeDetail for the creator. */
  note?: string | null;
  /** Which counter's number this card shows ("Số đếm của người thứ nhất/thứ hai"). */
  countLabel?: string | null;
}) {
  const [viewing, setViewing] = useState<number | null>(null);
  const viewerImages: ViewerImage[] = images.map((image) => ({
    id: image.id,
    url: image.url ?? null,
    caption: `${image.uploadedByName} · ${formatDateTime(image.createdAt)}`,
  }));

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">
          {count.counterUser?.fullName ?? "Người kiểm kê"}
        </p>
        <span className="text-xs text-slate-600">
          {count.submittedAt ? `Đã nộp ${formatDateTime(count.submittedAt)}` : "Chưa nộp"}
        </span>
      </div>

      {extraLabel && (
        <p className="mt-1 text-xs text-slate-600">Số đếm của người lập phiếu: <b>{extraLabel}</b></p>
      )}

      <div className="mt-3 grid grid-cols-1 gap-2 text-center">
        <div className="rounded-md bg-slate-50 p-2">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">{countLabel ?? label}</p>
          <p className="text-base font-semibold text-slate-900">{value}</p>
        </div>
      </div>

      <p className="mt-3 whitespace-pre-wrap break-words text-xs text-slate-700">
        <span className="text-slate-500">Lý do: </span>
        {note || "—"}
      </p>

      {viewerImages.length > 0 && (
        <div className="mt-3">
          <Button onClick={() => setViewing(0)} size="sm" type="button" variant="outline">
            <Eye size={14} /> Xem ảnh ({viewerImages.length})
          </Button>
        </div>
      )}

      {viewing !== null && (
        <ImageViewer
          alt="Ảnh bằng chứng"
          images={viewerImages}
          index={viewing}
          onClose={() => setViewing(null)}
          onImageError={onImageError}
          onIndexChange={setViewing}
        />
      )}
    </div>
  );
}

export function creatorPhotos(images: ScrapImage[], creator?: ScrapUser | null): ScrapImage[] {
  if (!creator) return [];
  return images.filter((image) => image.uploadedBy === creator.id);
}

export function counterPhotos(images: ScrapImage[], counterUserId: string): ScrapImage[] {
  return images.filter((image) => image.uploadedBy === counterUserId);
}

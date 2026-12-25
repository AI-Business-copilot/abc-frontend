import { useState } from 'react';
import { ChevronDown, Eye } from 'lucide-react';

import { Button } from '../../../../components/ui/button';
import { Modal } from '../../../../components/ui/modal';
import { AuditCountGallery } from './audit-count-gallery';
import { AuditHistoryGallery } from './audit-history-gallery';
import { useAuditCountImages } from '../hooks/use-audit-count-images';
import type { AuditItemCountImage, AuditItemHistoryCount } from '../../../../types/audit';

const formatDateTime = (value?: string | Date | null) =>
  value ? new Date(value).toLocaleString('vi-VN') : '—';

const formatDate = (value?: string | Date | null) =>
  value ? new Date(value).toLocaleDateString('vi-VN') : '—';

export interface EmployeeCountCardData {
  id: string;
  counterUserId: string;
  name: string;
  countedQty?: number | null;
  countedDamagedQty?: number | null;
  discrepancyReason?: string | null;
  newLotExpirationDate?: string | Date | null;
  newLotManufacturingDate?: string | Date | null;
  submittedAt?: string | Date | null;
  /** Photos of this count (live count) or of this history moment's counter (history). */
  images?: AuditItemCountImage[];
}

/**
 * One employee's count, used for both the newest count and every history revision.
 *
 * `mode="full"` shows the whole card right away. `mode="collapsible"` (history) shows only the
 * employee's name until clicked, then reveals the same card with status, time, numbers, dates,
 * reason and photos.
 */
export function AuditEmployeeCountCard({
  data,
  mode = 'full',
  lotExpirationDate,
  lotManufacturingDate,
  auditId,
  itemId,
  historyCounts,
  historyImages,
}: {
  data: EmployeeCountCardData;
  mode?: 'full' | 'collapsible';
  lotExpirationDate?: string | Date | null;
  lotManufacturingDate?: string | Date | null;
  /** Present for current counts: their signed photo links are fetched on demand. */
  auditId?: string;
  itemId?: string;
  /** Present for history counts: photos are already signed and filed under the history. */
  historyCounts?: AuditItemHistoryCount[];
  historyImages?: AuditItemCountImage[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [photosOpen, setPhotosOpen] = useState(false);
  const isHistory = Boolean(historyImages);
  const visibleHistoryImages = (historyImages ?? []).filter(
    (image) => image.uploadedBy === data.counterUserId,
  );
  const knownPhotos = (data.images ?? []).filter(
    (image) => !image.uploadedBy || image.uploadedBy === data.counterUserId,
  );
  // Signed photo links for live counts are only fetched when the employee opens them, and only
  // when the item did not already carry signed photos from the latest history round.
  const { images: liveImages } = useAuditCountImages(
    photosOpen && !isHistory && knownPhotos.length === 0 && auditId && itemId ? auditId : '',
    photosOpen && !isHistory && knownPhotos.length === 0 && auditId && itemId ? itemId : '',
    photosOpen && !isHistory && knownPhotos.length === 0 && auditId && itemId ? data.id : '',
    photosOpen && !isHistory && knownPhotos.length === 0,
  );

  const livePhotos = (liveImages.length > 0 ? liveImages : knownPhotos).filter(
    (image) => !image.uploadedBy || image.uploadedBy === data.counterUserId,
  );
  const photoCount = isHistory ? visibleHistoryImages.length : livePhotos.length;
  const showBody = mode === 'full' || expanded;

  const body = (
    <EmployeeCountCardBody
      data={data}
      lotExpirationDate={lotExpirationDate}
      lotManufacturingDate={lotManufacturingDate}
      photoCount={photoCount}
      onShowPhotos={() => setPhotosOpen(true)}
    />
  );

  if (mode === 'collapsible') {
    return (
      <div className="rounded-lg border border-slate-200 bg-white">
        <button
          aria-expanded={expanded}
          className="flex w-full items-center gap-2 px-3 py-2 text-left"
          onClick={() => setExpanded((value) => !value)}
          type="button"
        >
          <ChevronDown
            className={`h-4 w-4 text-slate-500 transition-transform ${expanded ? 'rotate-180' : ''}`}
          />
          <span className="text-sm font-medium text-slate-900">{data.name}</span>
        </button>

        {showBody && <div className="border-t border-slate-100 p-3">{body}</div>}

        {photoCount > 0 && (
          <div className="px-3 pb-3">
            <AuditHistoryGallery
              counts={historyCounts}
              counterUserId={data.counterUserId}
              images={historyImages ?? []}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      {body}

      {isHistory && photoCount > 0 && (
        <div className="mt-3">
          <AuditHistoryGallery
            counts={historyCounts}
            counterUserId={data.counterUserId}
            images={historyImages ?? []}
          />
        </div>
      )}

      <Modal
        onClose={() => setPhotosOpen(false)}
        open={photosOpen && !isHistory && photoCount > 0}
        size="wide"
        title={`Ảnh bằng chứng của ${data.name}`}
      >
        <AuditCountGallery
          auditId={auditId ?? ''}
          countId={data.id}
          images={data.images}
          itemId={itemId ?? ''}
        />
      </Modal>
    </div>
  );
}

function EmployeeCountCardBody({
  data,
  lotExpirationDate,
  lotManufacturingDate,
  photoCount,
  onShowPhotos,
}: {
  data: EmployeeCountCardData;
  lotExpirationDate?: string | Date | null;
  lotManufacturingDate?: string | Date | null;
  photoCount: number;
  onShowPhotos?: () => void;
}) {
  const total =
    data.countedQty === undefined || data.countedQty === null
      ? null
      : data.countedQty + (data.countedDamagedQty ?? 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">{data.name}</p>
        <span className="text-xs text-slate-600">
          {data.submittedAt ? `Đã nộp ${formatDateTime(data.submittedAt)}` : 'Chưa nộp'}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-md bg-slate-50 p-2">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Số dùng được</p>
          <p className="text-base font-semibold text-slate-900">{data.countedQty ?? '—'}</p>
        </div>
        <div className="rounded-md bg-slate-50 p-2">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Hàng hỏng</p>
          <p className="text-base font-semibold text-slate-900">{data.countedDamagedQty ?? '—'}</p>
        </div>
        <div className="rounded-md bg-slate-50 p-2">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Tổng</p>
          <p className="text-base font-semibold text-slate-900">{total ?? '—'}</p>
        </div>
      </div>

      <p className="text-xs">
        <span className="text-slate-500">Ngày sửa (HSD / NSX): </span>
        <span
          className={
            data.newLotExpirationDate ? 'font-medium text-amber-700' : 'text-slate-900'
          }
        >
          HSD {formatDate(data.newLotExpirationDate ?? lotExpirationDate)}
        </span>
        {' / '}
        <span
          className={
            data.newLotManufacturingDate ? 'font-medium text-amber-700' : 'text-slate-900'
          }
        >
          NSX {formatDate(data.newLotManufacturingDate ?? lotManufacturingDate)}
        </span>
      </p>

      <p className="whitespace-pre-wrap break-words text-xs text-slate-700">
        <span className="text-slate-500">Lý do: </span>
        {data.discrepancyReason || '—'}
      </p>

      {photoCount > 0 && onShowPhotos && (
        <div>
          <Button onClick={onShowPhotos} size="sm" type="button" variant="outline">
            <Eye size={14} /> Xem ảnh ({photoCount})
          </Button>
        </div>
      )}
    </div>
  );
}

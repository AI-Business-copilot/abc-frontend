
import { Button } from '../../../../components/ui/button';
import { formatAuditDiff, resolveAuditDiff } from '../audit-diff';
import type { AuditStatus, CountAgreement, StockAuditItem, AuditItemStatus } from '../../../../types/audit';
import { shelfLocationText } from '../../../../types/shelf';

interface AuditItemListProps {
  items: StockAuditItem[];
  loading?: boolean;
  /** The audit's own status, so a row of a draft does not claim to be counting. */
  auditStatus?: AuditStatus;
  onItemClick?: (item: StockAuditItem) => void;
  canEdit?: boolean;
  /** Decides per item whether the action button is shown. Defaults to `canEdit` for every item. */
  canEditItem?: (item: StockAuditItem) => boolean;
  /** Label of the per-item action button. It may differ per item, e.g. "Count" or "View details". */
  actionLabel?: string | ((item: StockAuditItem) => string);
  /** When set, the whole card is clickable and a "View details" button is shown on every item. */
  onViewDetails?: (item: StockAuditItem) => void;
  /** Decides per item whether the detail button and the card click are shown. Defaults to every item. */
  canViewDetailsItem?: (item: StockAuditItem) => boolean;
  /** When set, a delete button is shown on every item. Used for the rows of a draft. */
  onDeleteItem?: (item: StockAuditItem) => void;
}

const statusColorConfig: Record<AuditItemStatus, string> = {
  IN_PROGRESS: 'bg-emerald-50 text-emerald-800',
  PENDING_APPROVAL: 'bg-amber-50 text-amber-700',
  APPROVED: 'bg-green-50 text-green-700',
};

const statusLabelConfig: Record<AuditItemStatus, string> = {
  IN_PROGRESS: 'Đang đếm',
  PENDING_APPROVAL: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
};

export function AuditItemStatusBadge({
  status,
  auditStatus,
}: {
  status: AuditItemStatus;
  /** The audit's own status, so a row of a draft does not claim to be counting. */
  auditStatus?: AuditStatus;
}) {
  const isDraftRow = auditStatus === 'DRAFT' && status === 'IN_PROGRESS';
  if (isDraftRow) {
    return (
      <span className="inline-block px-2 py-1 rounded text-xs font-medium whitespace-nowrap bg-gray-100 text-gray-600">
        Chưa bắt đầu
      </span>
    );
  }
  return (
    <span
      className={`inline-block px-2 py-1 rounded text-xs font-medium whitespace-nowrap ${statusColorConfig[status]}`}
    >
      {statusLabelConfig[status]}
    </span>
  );
}

const agreementConfig: Record<CountAgreement, { label: string; className: string } | null> = {
  SINGLE: null,
  // Nobody has counted yet, so the row is not waiting for anyone in particular.
  NOT_STARTED: null,
  PENDING: {
    label: 'Chờ người còn lại',
    className: 'bg-blue-50 text-blue-700',
  },
  AGREED: {
    label: 'Hai người khớp',
    className: 'bg-emerald-50 text-emerald-700',
  },
  CONFLICT: {
    label: 'Hai người khác nhau',
    className: 'bg-orange-50 text-orange-700',
  },
};

/** Badge telling the owner how the two counters of a row compare. */
export function CountAgreementBadge({ agreement }: { agreement?: CountAgreement }) {
  const config = agreement ? agreementConfig[agreement] : null;
  if (!config) return null;
  return (
    <span
      className={`inline-block px-2 py-1 rounded text-xs font-medium whitespace-nowrap ${config.className}`}
    >
      {config.label}
    </span>
  );
}

export function AuditItemList({
  items,
  loading = false,
  onItemClick,
  canEdit,
  canEditItem,
  actionLabel = 'Sửa',
  onViewDetails,
  canViewDetailsItem,
  onDeleteItem,
}: AuditItemListProps) {
  if (loading) {
    return (
      <div className="space-y-2">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-16 rounded-md bg-gray-200 animate-pulse" />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="rounded-md bg-gray-50 p-8 text-center">
        <p className="text-gray-600">Không có dòng kiểm kê nào</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {items.map((item) => {
        // A row nobody has counted yet has no number to compare with the snapshot, so it shows a
        // dash instead of a difference that was never measured.
        const diff = resolveAuditDiff(item);
        const hasDiscrepancy = diff !== null && diff !== 0;
        const wasRejected = item.itemStatus === 'IN_PROGRESS' && Boolean(item.rejectionReason);
        // The broken goods are counted separately from the usable quantity.
        const brokenQty = item.countedDamagedQty ?? 0;
        // The row's own broken figure belongs to the first counter. Only the viewer who sees every
        // counter (the owner) needs the label saying which one it belongs to.
        const hasTwoCounters = (item.counterDetails?.length ?? 0) > 1;
        // The detail page is a read of the row: the owner always may open it, a counter only when
        // the caller says so (after they submitted their count).
        const viewDetails =
          onViewDetails && (canViewDetailsItem ? canViewDetailsItem(item) : true)
            ? () => onViewDetails(item)
            : undefined;

        return (
          <div
            key={item.id}
            role={viewDetails ? 'button' : undefined}
            tabIndex={viewDetails ? 0 : undefined}
            onClick={viewDetails}
            onKeyDown={
              viewDetails
                ? (e) => {
                  if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    viewDetails();
                  }
                }
                : undefined
            }
            className={`rounded-lg border border-gray-200 bg-white p-4 hover:shadow-md transition-shadow ${viewDetails ? 'cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]' : ''
              }`}
          >
            <div className="flex flex-col gap-3">
              <div className="flex-1 min-w-0">
                {/* The state of the row comes first: the owner reads the badge before the numbers. */}
                <div className="flex items-center gap-2 mb-2">
                  <AuditItemStatusBadge status={item.itemStatus} />
                  <CountAgreementBadge agreement={item.countAgreement} />
                  {wasRejected && (
                    <span className="inline-block px-2 py-1 rounded text-xs font-medium whitespace-nowrap bg-red-50 text-red-700">
                      Bị trả lại
                    </span>
                  )}
                </div>

                <h3 className="font-semibold text-gray-900 truncate mb-1">{item.productName}</h3>

                <div className="text-xs text-gray-600 mb-1">
                  <span className="font-mono">SKU: {item.sku}</span>
                  {item.attributeText && (
                    <>
                      <span className="mx-2">•</span>
                      <span>{item.attributeText}</span>
                    </>
                  )}
                  {item.lotNumber ? (
                    <>
                      <span className="mx-2">•</span>
                      <span>
                        Lô: {item.lotNumber}
                        {item.expirationDate
                          ? ` (HSD ${new Date(item.expirationDate).toLocaleDateString('vi-VN')})`
                          : ''}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="mx-2">•</span>
                      <span className="text-amber-700">
                        Lô: chưa nhập
                      </span>
                    </>
                  )}
                  {/* Where the goods sit, so the counters know which shelf to walk to. */}
                  {item.shelfCell && (
                    <>
                      <span className="mx-2">•</span>
                      <span className="font-medium text-slate-700">
                        {shelfLocationText(item.shelfCell)}
                      </span>
                    </>
                  )}
                </div>

                {(item.assignedTo || item.createdBy || item.secondCounter) && (
                  <div className="text-xs text-gray-500 mb-2">
                    {item.assignedTo && <span>Giao cho: {item.assignedTo.name}</span>}
                    {item.secondCounter && (
                      <span>
                        {item.assignedTo && ' • '}
                        Kiểm kê thứ hai: {item.secondCounter.name}
                      </span>
                    )}
                    {item.assignedTo && item.createdBy && <span className="mx-2">•</span>}
                    {item.createdBy && <span>Người tạo: {item.createdBy.name}</span>}
                  </div>
                )}

                {/* A row the scope generated has no counters yet. The owner assigns them here,
                    and the counting cannot start until every row has its two people. */}
                {(!item.assignedTo || !item.secondCounter) && (
                  <div className="mb-2 text-xs">
                    <span className="inline-block rounded bg-amber-50 px-2 py-1 font-medium text-amber-800">
                      Chưa gán nhân viên
                    </span>
                  </div>
                )}

                {/* The owner compares the two numbers here. A staff member never sees this block,
                    because the backend only sends them their own count. */}
                {item.countAgreement === 'CONFLICT' && item.counts && item.counts.length === 2 && (
                  <div className="mt-2 rounded border border-orange-300 bg-orange-50 px-3 py-2 text-xs text-orange-900">
                    <p className="font-medium mb-1">Hai người kiểm kê có số khác nhau:</p>
                    <ul className="space-y-1">
                      {item.counts.map((count) => (
                        <li key={count.id} className="flex justify-between gap-4">
                          <span>{count.counter?.name ?? 'Nhân viên'}</span>
                          <span className="font-semibold">
                            {count.countedQty + (count.countedDamagedQty ?? 0)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {item.resolvedCountUserId ? (
                      <p className="mt-1 font-semibold text-green-800">
                        Đã duyệt theo số của{' '}
                        {item.counts.find((count) => count.counterUserId === item.resolvedCountUserId)?.counter?.name ??
                          (item.resolvedCountSource === 'SECOND_COUNTER'
                            ? item.secondCounter?.name
                            : item.assignedTo?.name) ??
                          'Nhân viên'}
                      </p>
                    ) : (
                      <p className="mt-1">Cần kiểm kê lại để chủ cửa hàng quyết định.</p>
                    )}
                  </div>
                )}

                {wasRejected && (
                  <div className="bg-red-50 border border-red-200 px-3 py-2 rounded text-xs text-red-800 mt-2">
                    <p className="font-medium mb-1">
                      Bị trả lại{item.rejectedBy ? ` bởi ${item.rejectedBy.name}` : ''}:
                    </p>
                    <p className="whitespace-pre-wrap break-words">{item.rejectionReason}</p>
                  </div>
                )}
              </div>

              <div className="flex-shrink-0">
                <div className="grid gap-4 mb-3 grid-cols-4">
                  <div>
                    <p className="text-xs text-gray-500">Số lượng hàng dùng được trong hệ thống</p>
                    <p className="text-lg font-semibold text-gray-900">{item.snapshotQty}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Số lượng hàng sử dụng được</p>
                    <p className="text-lg font-semibold text-gray-900">{item.countedQty}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">
                      Số Lượng Hàng Hỏng
                      {hasTwoCounters && ' (người 1)'}
                    </p>
                    <p className="text-lg font-semibold text-gray-900">{brokenQty}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Chênh lệch</p>
                    <p
                      className={`text-lg font-semibold ${diff === null ? 'text-gray-400' : hasDiscrepancy ? 'text-red-600' : 'text-green-600'
                        }`}
                    >
                      {formatAuditDiff(diff)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {viewDetails && (
                    <Button
                      onClick={(e) => {
                        e.stopPropagation();
                        viewDetails();
                      }}
                      variant="outline"
                      size="sm"
                      className="w-full"
                    >
                      Xem chi tiết
                    </Button>
                  )}
                  {onItemClick && (canEditItem ? canEditItem(item) : canEdit) && (
                    <Button
                      onClick={(e) => {
                        e.stopPropagation();
                        onItemClick(item);
                      }}
                      variant="outline"
                      size="sm"
                      className="w-full"
                    >
                      {typeof actionLabel === 'function' ? actionLabel(item) : actionLabel}
                    </Button>
                  )}
                  {onDeleteItem && (
                    <Button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteItem(item);
                      }}
                      variant="outline"
                      size="sm"
                      className="w-full"
                    >
                      Xoá dòng
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

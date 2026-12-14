import { useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Button } from '../../../components/ui/button';
import { Alert } from '../../../components/ui/alert';
import { Spinner } from '../../../components/ui/spinner';
import { PermissionGate } from '../../../components/common/permission-gate';
import { useConfirm } from '../../../components/common/confirm-provider';
import { AuditStatusBadge, AUDIT_STATUS_LABELS } from './components/audit-status-badge';
import { AuditItemList } from './components/audit-item-list';
import { AssignStaffModal } from './components/assign-staff-modal';
import { ReassignItemsModal } from './components/reassign-items-modal';
import { useAudit } from './hooks/use-audit';
import { useAuditItems } from './hooks/use-audit-items';
import { useAuditActions } from './hooks/use-audit-actions';
import { useAuth } from '../../../hooks/use-auth';
import { usePermissions } from '../../../hooks/use-permissions';
import { CatalogHeader } from '../../products/catalog-header';
import type { StockAuditItem } from '../../../types/audit';

export function AuditDetailPage() {
  const { auditId } = useParams<{ auditId: string }>();
  const navigate = useNavigate();
  const [keyword, setKeyword] = useState('');
  const { profile } = useAuth();
  const { can, isOwner, isStaff } = usePermissions();
  // Staff only count the items assigned to them, so they can filter the list down to those.
  const [onlyMine, setOnlyMine] = useState(isStaff);
  const { audit, loading: auditLoading, error: auditError, refetch: refetchAudit } = useAudit(auditId);
  const {
    items,
    total,
    page,
    totalPages,
    loading: itemsLoading,
    error: itemsError,
    goToPage,
    refetch: refetchItems,
  } = useAuditItems(auditId, { mine: onlyMine });

  // Right after an audit is created, the create page sends the owner here with a message. The
  // dialog that assigns the counters is opened from the button on this page, not forced on top
  // of it, so the owner sees the audit first.
  const location = useLocation();
  const navState = location.state as { message?: string } | null;

  const [actionMessage, setActionMessage] = useState<string | null>(navState?.message ?? null);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [showReassignModal, setShowReassignModal] = useState(false);
  const [acting, setActing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const { startAudit, cancelAudit, deleteAudit, deleteAuditItem } = useAuditActions();
  const confirm = useConfirm();

  /** Owner: start the counting. The SKUs are locked from this moment on. */
  const handleStart = async () => {
    if (!auditId) return;
    try {
      setActing(true);
      setActionError(null);
      await startAudit(auditId);
      setActionMessage('Đợt kiểm kê đã bắt đầu. Các SKU liên quan đã bị khoá.');
      setTimeout(() => setActionMessage(null), 4000);
      refetchAudit();
      refetchItems();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không bắt đầu được đợt kiểm kê');
    } finally {
      setActing(false);
    }
  };

  /** Owner: cancel a running audit. The locked SKUs are freed again. */
  const handleCancelAudit = async () => {
    if (!auditId) return;
    await confirm({
      title: "Huỷ đợt kiểm kê",
      message: `Huỷ đợt kiểm kê ${audit?.auditCode}? Các SKU đang bị khoá sẽ được mở lại.`,
      confirmLabel: "Huỷ kiểm kê",
      variant: "destructive",
      onConfirm: async () => {
        try {
          setActing(true);
          setActionError(null);
          await cancelAudit(auditId);
          setActionMessage('Đợt kiểm kê đã được huỷ. Các SKU đã được mở khoá.');
          setTimeout(() => setActionMessage(null), 4000);
          refetchAudit();
        } catch (err) {
          setActionError(err instanceof Error ? err.message : 'Không huỷ được đợt kiểm kê');
        } finally {
          setActing(false);
        }
      },
    });
  };

  /** Owner: delete a draft and go back to the list. */
  const handleDeleteAudit = async () => {
    if (!auditId) return;
    await confirm({
      title: "Xoá đợt kiểm kê",
      message: `Xoá đợt kiểm kê ${audit?.auditCode}? Toàn bộ dòng đã giao sẽ bị xoá.`,
      confirmLabel: "Xoá",
      variant: "destructive",
      onConfirm: async () => {
        try {
          setActing(true);
          setActionError(null);
          await deleteAudit(auditId);
          navigate('/inventory/audit');
        } catch (err) {
          setActionError(err instanceof Error ? err.message : 'Không xoá được đợt kiểm kê');
          setActing(false);
        }
      },
    });
  };

  /** Owner: remove one row from a draft. */
  const handleDeleteItem = async (itemId: string, productName?: string) => {
    if (!auditId) return;
    await confirm({
      title: "Xoá dòng kiểm kê",
      message: `Xoá dòng ${productName ?? "kiểm kê"}?`,
      confirmLabel: "Xoá",
      variant: "destructive",
      onConfirm: async () => {
        try {
          setActionError(null);
          await deleteAuditItem(auditId, itemId);
          refetchItems();
          refetchAudit();
        } catch (err) {
          setActionError(err instanceof Error ? err.message : 'Không xoá được dòng kiểm kê');
        }
      },
    });
  };

  if (auditLoading) {
    return (
      <div className="min-h-screen bg-[#f5f6fa] text-[#101828]">
        <CatalogHeader active="stock-audit" mode="inventory" keyword={keyword} onKeywordChange={setKeyword} />
        <main id="workspace-content" tabIndex={-1} className="mx-auto max-w-[1580px] px-5 py-5">
          <div className="flex items-center justify-center py-12">
            <Spinner />
          </div>
        </main>
      </div>
    );
  }

  if (!audit || auditError) {
    return (
      <div className="min-h-screen bg-[#f5f6fa] text-[#101828]">
        <CatalogHeader active="stock-audit" mode="inventory" keyword={keyword} onKeywordChange={setKeyword} />
        <main id="workspace-content" tabIndex={-1} className="mx-auto max-w-[1580px] space-y-4 px-5 py-5">
          <Button variant="outline" onClick={() => navigate('/inventory/audit')}>
            ← Quay lại danh sách
          </Button>
          <Alert className="bg-red-50 border-red-200 text-red-700">
            {auditError || 'Không tìm thấy đợt kiểm kê'}
          </Alert>
        </main>
      </div>
    );
  }

  // Counting happens per item: only a counter of the row counts it. The owner does not count,
  // they review the two counters' numbers and resolve the rows that disagree.
  /** The employee is one of the two counters of this row. */
  const isCounterOf = (item: StockAuditItem) =>
    item.assignedTo?.id === profile?.user.id ||
    item.secondCounterUserId === profile?.user.id;

  /** The employee's own count of the row. The server only sends a staff member their own. */
  const ownCountOf = (item: StockAuditItem) =>
    item.counts?.find((count) => count.counterUserId === profile?.user.id);

  /**
   * The employee is done with the row once they pressed "Gửi duyệt": their count carries a
   * submittedAt. A row the owner sends back has that cleared, so it falls back to counting again.
   */
  const hasFinishedTask = (item: StockAuditItem) => Boolean(ownCountOf(item)?.submittedAt);

  const canCountItem = (item: StockAuditItem) =>
    audit.status === 'IN_PROGRESS' &&
    can('inventory.audit.count') &&
    !isOwner &&
    isCounterOf(item);

  return (
    <div className="min-h-screen bg-[#f5f6fa] text-[#101828]">
      <CatalogHeader active="stock-audit" mode="inventory" keyword={keyword} onKeywordChange={setKeyword} />
      <main id="workspace-content" tabIndex={-1} className="mx-auto max-w-[1580px] space-y-6 px-5 py-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button variant="outline" onClick={() => navigate('/inventory/audit')}>
              ← Quay lại
            </Button>
            <div>
              <div className="flex items-center gap-3 mb-2">
                <h1 className="text-3xl font-bold text-gray-900">{audit.auditCode}</h1>
                <AuditStatusBadge status={audit.status} />
                <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
                  Kiểm kê lô có sẵn
                </span>
              </div>
              <p className="text-gray-600">
                Số dòng: {audit.itemCount} | Bắt đầu:{' '}
                {audit.countStartAt
                  ? new Date(audit.countStartAt).toLocaleDateString('vi-VN')
                  : 'Chưa bắt đầu'}
                {audit.createdBy ? ` | Người tạo: ${audit.createdBy.name}` : ''}
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            {(audit.status === 'DRAFT' || audit.status === 'IN_PROGRESS') && (
              <PermissionGate permission="inventory.audit.create" fallback={null}>
                <Button onClick={() => setShowAssignModal(true)}>Thêm dòng</Button>
                <Button onClick={() => setShowReassignModal(true)} variant="outline">
                  Gán nhân viên cho dòng
                </Button>
              </PermissionGate>
            )}
            {audit.status === 'DRAFT' && can('inventory.audit.create') && (
              <>
                <Button disabled={acting} onClick={handleStart}>
                  {acting ? 'Đang bắt đầu...' : 'Bắt đầu kiểm kê'}
                </Button>
                <Button
                  disabled={acting}
                  onClick={() => void handleDeleteAudit()}
                  variant="outline"
                >
                  Xoá đợt kiểm kê
                </Button>
              </>
            )}
            {audit.status === 'IN_PROGRESS' && can('inventory.audit.create') && (
              <Button
                disabled={acting}
                onClick={() => void handleCancelAudit()}
                variant="outline"
              >
                Huỷ đợt kiểm kê
              </Button>
            )}
          </div>
        </div>

        {audit.note && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Ghi chú kiểm kê</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-800">{audit.note}</p>
          </div>
        )}

        {itemsError && (
          <Alert className="bg-red-50 border-red-200 text-red-700">
            {itemsError}
          </Alert>
        )}

        {actionMessage && (
          <Alert className="bg-green-50 border-green-200 text-green-700">
            {actionMessage}
          </Alert>
        )}

        {actionError && (
          <Alert className="bg-red-50 border-red-200 text-red-700">
            {actionError}
          </Alert>
        )}

        {audit.status === 'DRAFT' && (
          <Alert className="bg-slate-50 border-slate-200 text-slate-700 text-sm">
            Đây là đợt kiểm kê nháp: nhân viên chưa thấy và các SKU chưa bị khoá. Bạn có thể thêm, xoá dòng
            và xoá cả đợt cho tới khi bấm "Bắt đầu kiểm kê".
          </Alert>
        )}

        {audit.status === 'IN_PROGRESS' && can('inventory.audit.approve_item') && (
          <Alert className="bg-emerald-50 border-emerald-200 text-emerald-800 text-sm">
            Duyệt từng dòng bên dưới. Đợt kiểm kê sẽ được áp dụng vào tồn kho ngay khi dòng cuối cùng được
            duyệt, sau đó chuyển sang trạng thái Hoàn thành.
          </Alert>
        )}

        {showAssignModal && auditId && (
          <AssignStaffModal
            auditId={auditId}
            existingItems={items}
            onClose={() => setShowAssignModal(false)}
            onAssignSuccess={() => {
              setActionMessage('Đã cập nhật phân công');
              setTimeout(() => setActionMessage(null), 3000);
              refetchItems();
              refetchAudit();
            }}
          />
        )}

        {showReassignModal && auditId && (
          <ReassignItemsModal
            auditId={auditId}
            onClose={() => setShowReassignModal(false)}
            onReassigned={(count) => {
              setShowReassignModal(false);
              setActionMessage(`Đã gán ${count} dòng cho nhân viên mới`);
              setTimeout(() => setActionMessage(null), 3000);
              refetchItems();
              refetchAudit();
            }}
          />
        )}

        <div className="grid grid-cols-2 gap-4 mb-6 md:grid-cols-4">
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">Trạng thái</p>
            <p className="text-lg font-semibold text-gray-900 mt-1">
              {AUDIT_STATUS_LABELS[audit.status]}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">Số dòng</p>
            <p className="text-lg font-semibold text-gray-900 mt-1">{audit.itemCount}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">Bắt đầu</p>
            <p className="text-lg font-semibold text-gray-900 mt-1">
              {audit.countStartAt ? new Date(audit.countStartAt).toLocaleDateString('vi-VN') : 'Chưa bắt đầu'}
            </p>
          </div>
          {audit.completedAt && (
            <div>
              <p className="text-xs text-gray-500 uppercase tracking-wide">Hoàn thành</p>
              <p className="text-lg font-semibold text-gray-900 mt-1">
                {new Date(audit.completedAt).toLocaleDateString('vi-VN')}
              </p>
            </div>
          )}
        </div>

        <div>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-gray-900">Dòng kiểm kê</h2>
            {isStaff && (
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={onlyMine}
                  onChange={(e) => setOnlyMine(e.target.checked)}
                />
                Chỉ dòng của tôi ({total})
              </label>
            )}
          </div>
          {itemsLoading ? (
            <div className="flex items-center justify-center py-8">
              <Spinner />
            </div>
          ) : (
            <>
              {items.length === 0 ? (
                <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-8 text-center space-y-3">
                  <p className="text-gray-700 font-medium">
                    {onlyMine ? 'Bạn chưa được giao dòng nào trong đợt kiểm kê này' : 'Chưa có dòng nào'}
                  </p>
                  <p className="text-sm text-gray-500">
                    {onlyMine
                      ? 'Bỏ chọn "Chỉ dòng của tôi" để xem toàn bộ đợt kiểm kê.'
                      : 'Thêm các SKU cần kiểm kê và giao từng dòng cho nhân viên. Mỗi dòng cần một lô có sẵn cho SKU đó.'}
                  </p>
                  {(audit.status === 'DRAFT' || audit.status === 'IN_PROGRESS') && !onlyMine && (
                    <PermissionGate permission="inventory.audit.create" fallback={null}>
                      <Button onClick={() => setShowAssignModal(true)}>Thêm dòng</Button>
                    </PermissionGate>
                  )}
                </div>
              ) : (
                <AuditItemList
                  items={items}
                  auditStatus={audit.status}
                  onItemClick={(item) =>
                    // A finished task is read-only, so the employee reads the row instead of
                    // counting it again.
                    hasFinishedTask(item)
                      ? navigate(`/inventory/audit/${auditId}/items/${item.id}`)
                      : navigate(`/inventory/audit/${auditId}/count?itemId=${item.id}`)
                  }
                  canEditItem={canCountItem}
                  actionLabel={(item) => (hasFinishedTask(item) ? 'Xem chi tiết' : 'Đếm')}
                  onViewDetails={
                    can('inventory.audit.approve_item')
                      ? (item) => navigate(`/inventory/audit/${auditId}/items/${item.id}`)
                      : undefined
                  }
                  onDeleteItem={
                    audit.status === 'DRAFT' && can('inventory.audit.create')
                      ? (item) => void handleDeleteItem(item.id, item.productName)
                      : undefined
                  }
                />
              )}
              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 mt-4">
                  <Button
                    variant="outline"
                    onClick={() => goToPage(page - 1)}
                    disabled={page === 1}
                  >
                    Trước
                  </Button>
                  <span className="text-sm text-gray-600">
                    Trang {page} / {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    onClick={() => goToPage(page + 1)}
                    disabled={page === totalPages}
                  >
                    Sau
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

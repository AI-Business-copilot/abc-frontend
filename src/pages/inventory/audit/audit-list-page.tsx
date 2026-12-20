import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { Alert } from '../../../components/ui/alert';
import { PermissionGate } from '../../../components/common/permission-gate';
import { useAlert, useConfirm } from '../../../components/common/confirm-provider';
import { AuditStatusBadge } from './components/audit-status-badge';
import { useAudits } from './hooks/use-audits';
import { useAuditActions } from './hooks/use-audit-actions';
import { usePermissions } from '../../../hooks/use-permissions';
import { CatalogHeader } from '../../products/catalog-header';
import type { AuditScopeType, AuditStatus } from '../../../types/audit';

export function AuditListPage() {
  const navigate = useNavigate();
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<AuditStatus | undefined>(undefined);
  const { can } = usePermissions();
  const { deleteAudit } = useAuditActions();
  const confirm = useConfirm();
  const showAlert = useAlert();
  const SCOPE_LABELS: Record<AuditScopeType, string> = {
    FULL_STORE: 'Toàn cửa hàng',
    CATEGORY: 'Theo danh mục',
    SHELF: 'Theo kệ',
    MANUAL: 'Tự chọn dòng kiểm kê',
  };

  const { audits, total, statusCounts, page, totalPages, loading, error, goToPage, updateFilter, refetch } = useAudits({
    status: statusFilter,
  });

  const handleStatusChange = (status: AuditStatus | undefined) => {
    setStatusFilter(status);
    updateFilter({ status });
  };

  const handleViewAudit = (auditId: string) => {
    navigate(`/inventory/audit/${auditId}`);
  };

  /**
   * Owner: a draft can be deleted. The list is reloaded so the row disappears.
   *
   * The failure is kept aside while the confirm modal is still open, so the error modal only
   * opens once that one is closed.
   */
  const handleDelete = async (auditId: string, auditCode: string) => {
    let failure: string | null = null;
    await confirm({
      title: "Xoá đợt kiểm kê",
      message: `Xoá đợt kiểm kê ${auditCode}? Toàn bộ dòng đã giao sẽ bị xoá.`,
      confirmLabel: "Xoá",
      variant: "destructive",
      onConfirm: async () => {
        try {
          await deleteAudit(auditId);
          await refetch();
        } catch (err) {
          failure = err instanceof Error ? err.message : 'Không xoá được đợt kiểm kê.';
        }
      },
    });
    if (failure) {
      await showAlert({
        title: "Không xoá được đợt kiểm kê",
        message: failure,
      });
    }
  };

  // The backend has no text search, so the header box narrows the loaded page.
  const needle = keyword.trim().toLowerCase();
  const visible = needle
    ? audits.filter((audit) => audit.auditCode.toLowerCase().includes(needle))
    : audits;

  return (
    <div className="min-h-screen bg-[#f5f6fa] text-[#101828]">
      <CatalogHeader active="stock-audit" mode="inventory" keyword={keyword} onKeywordChange={setKeyword} />
      <main className="mx-auto max-w-[1580px] space-y-6 px-5 py-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Kiểm kê tồn kho</h1>
          <p className="text-gray-600 mt-1">Quản lý các đợt kiểm kê tồn kho</p>
        </div>
        <PermissionGate permission="inventory.audit.create">
          <Button onClick={() => navigate('/inventory/audit/create')}>
            + Tạo đợt kiểm kê
          </Button>
        </PermissionGate>
      </div>

      {error && (
        <Alert className="bg-red-50 border-red-200 text-red-700">
          {error}
        </Alert>
      )}

      <div className="flex gap-2 flex-wrap">
        <Button
          variant={statusFilter === undefined ? 'default' : 'outline'}
          onClick={() => handleStatusChange(undefined)}
        >
          Tất cả ({statusCounts.ALL ?? total})
        </Button>
        <Button
          variant={statusFilter === 'DRAFT' ? 'default' : 'outline'}
          onClick={() => handleStatusChange('DRAFT')}
        >
          Nháp ({statusCounts.DRAFT ?? 0})
        </Button>
        <Button
          variant={statusFilter === 'IN_PROGRESS' ? 'default' : 'outline'}
          onClick={() => handleStatusChange('IN_PROGRESS')}
        >
          Đang thực hiện ({statusCounts.IN_PROGRESS ?? 0})
        </Button>
        <Button
          variant={statusFilter === 'PENDING_APPROVAL' ? 'default' : 'outline'}
          onClick={() => handleStatusChange('PENDING_APPROVAL')}
        >
          Chờ duyệt ({statusCounts.PENDING_APPROVAL ?? 0})
        </Button>
        <Button
          variant={statusFilter === 'DONE' ? 'default' : 'outline'}
          onClick={() => handleStatusChange('DONE')}
        >
          Hoàn thành ({statusCounts.DONE ?? 0})
        </Button>
        <Button
          variant={statusFilter === 'CANCELLED' ? 'default' : 'outline'}
          onClick={() => handleStatusChange('CANCELLED')}
        >
          Đã hủy ({statusCounts.CANCELLED ?? 0})
        </Button>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-20 rounded-lg bg-gray-200 animate-pulse" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <Card className="p-12 text-center">
          <p className="text-gray-600">Không có đợt kiểm kê nào</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {visible.map((audit) => (
            <Card key={audit.id} className="p-4">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h2 className="font-semibold text-gray-900">{audit.auditCode}</h2>
                    <AuditStatusBadge status={audit.status} />
                  </div>
                  <div className="text-sm text-gray-600 space-x-3">
                    <span>Phạm vi: {SCOPE_LABELS[audit.scopeType]}</span>
                    {audit.categoryName && (
                      <>
                        <span>•</span>
                        <span>Danh mục: {audit.categoryName}</span>
                      </>
                    )}
                    {audit.shelfLabel && (
                      <>
                        <span>•</span>
                        <span>{audit.shelfLabel}</span>
                      </>
                    )}
                    <span>•</span>
                    <span>Số dòng: {audit.itemCount}</span>
                    <span>•</span>
                    <span>
                      Bắt đầu:{' '}
                      {audit.countStartAt
                        ? new Date(audit.countStartAt).toLocaleDateString('vi-VN')
                        : 'Chưa bắt đầu'}
                    </span>
                  </div>
                </div>
                <div className="flex gap-2">

                  {audit.status === 'DRAFT' && can('inventory.audit.create') && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleDelete(audit.id, audit.auditCode)}
                    >
                      Xoá
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleViewAudit(audit.id)}
                  >
                    Xem chi tiết
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            onClick={() => goToPage(page - 1)}
            disabled={page === 1 || loading}
          >
            Trước
          </Button>
          <span className="text-sm text-gray-600">
            Trang {page} / {totalPages}
          </span>
          <Button
            variant="outline"
            onClick={() => goToPage(page + 1)}
            disabled={page === totalPages || loading}
          >
            Sau
          </Button>
        </div>
      )}
      </main>
    </div>
  );
}

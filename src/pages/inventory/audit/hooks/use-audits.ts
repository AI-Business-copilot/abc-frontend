import { useState, useEffect, useCallback } from 'react';
import { auditApi } from '../../../../api/audit';
import { useRealtimeInvalidate } from '../../../../hooks/use-realtime';
import { useAuth } from '../../../../hooks/use-auth';
import type { StockAudit, AuditFilter } from '../../../../types/audit';

export interface UseAuditsState {
  audits: StockAudit[];
  total: number;
  /** Audits per status, so the tabs can show `Nháp (4)`. Keyed by status, with `ALL`. */
  statusCounts: Record<string, number>;
  page: number;
  pageSize: number;
  totalPages: number;
  loading: boolean;
  error: string | null;
}

export function useAudits(initialFilter?: AuditFilter) {
  const [state, setState] = useState<UseAuditsState>({
    audits: [],
    total: 0,
    statusCounts: {},
    page: initialFilter?.page ?? 1,
    pageSize: initialFilter?.pageSize ?? 10,
    totalPages: 0,
    loading: true,
    error: null,
  });

  const [filter, setFilter] = useState<AuditFilter>({
    status: initialFilter?.status,
    page: initialFilter?.page ?? 1,
    pageSize: initialFilter?.pageSize ?? 10,
  });

  const fetchAudits = useCallback(async () => {
    try {
      setState((prev) => ({ ...prev, loading: true, error: null }));
      const result = await auditApi.listAudits(
        filter.status,
        filter.page ?? 1,
        filter.pageSize ?? 10
      );
      setState((prev) => ({
        ...prev,
        audits: result.items,
        total: result.pagination.total,
        statusCounts: result.statusCounts ?? {},
        page: result.pagination.page,
        pageSize: result.pagination.pageSize,
        totalPages: result.pagination.totalPages,
        loading: false,
      }));
    } catch (error) {
      setState((prev) => ({
        ...prev,
        error: error instanceof Error ? error.message : 'Không tải được danh sách đợt kiểm kê',
        loading: false,
      }));
    }
  }, [filter]);

  useEffect(() => {
    fetchAudits();
  }, [fetchAudits]);

  // Một đợt kiểm kê mới hoặc trạng thái đổi thì danh sách tự cập nhật, không cần F5.
  const { profile } = useAuth();
  const businessId = profile?.business?.id;

  useRealtimeInvalidate(
    businessId ? [{ table: 'stock_audits', filter: `business_id=eq.${businessId}` }] : [],
    () => {
      void fetchAudits();
    },
    [businessId]
  );

  const updateFilter = useCallback(
    (newFilter: Partial<AuditFilter>) => {
      setFilter((prev) => ({
        ...prev,
        ...newFilter,
        page: newFilter.page ?? (newFilter.status !== undefined ? 1 : prev.page),
      }));
    },
    []
  );

  const goToPage = useCallback((page: number) => {
    setFilter((prev) => ({ ...prev, page }));
  }, []);

  return {
    ...state,
    filter,
    updateFilter,
    goToPage,
    refetch: fetchAudits,
  };
}

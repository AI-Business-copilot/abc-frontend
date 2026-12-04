import { useState, useEffect, useCallback } from 'react';
import { auditApi } from '../../../../api/audit';
import { useRealtimeInvalidate } from '../../../../hooks/use-realtime';
import type { StockAudit } from '../../../../types/audit';

export interface UseAuditState {
  audit: StockAudit | null;
  loading: boolean;
  error: string | null;
}

export function useAudit(auditId: string | undefined) {
  const [state, setState] = useState<UseAuditState>({
    audit: null,
    loading: !auditId,
    error: null,
  });

  const fetchAudit = useCallback(async () => {
    if (!auditId) {
      setState({ audit: null, loading: false, error: null });
      return;
    }

    try {
      setState((prev) => ({ ...prev, loading: true, error: null }));
      const audit = await auditApi.getAuditDetails(auditId);
      setState({ audit, loading: false, error: null });
    } catch (error) {
      setState({
        audit: null,
        loading: false,
        error: error instanceof Error ? error.message : 'Không tải được đợt kiểm kê',
      });
    }
  }, [auditId]);

  useEffect(() => {
    fetchAudit();
  }, [fetchAudit]);

  // Trạng thái đợt kiểm kê đổi (bắt đầu đếm, huỷ, áp dụng) thì header tự cập nhật.
  useRealtimeInvalidate(
    auditId ? [{ table: 'stock_audits', filter: `id=eq.${auditId}` }] : [],
    () => {
      void fetchAudit();
    },
    [auditId]
  );

  const refetch = useCallback(() => {
    fetchAudit();
  }, [fetchAudit]);

  return {
    ...state,
    refetch,
  };
}

import { useState, useCallback, useEffect } from 'react';
import { auditApi } from '../../../../api/audit';
import { useRealtimeInvalidate } from '../../../../hooks/use-realtime';
import type { StockAuditItem, UpdateAuditItemRequest } from '../../../../types/audit';

export interface UseAuditItemsState {
  items: StockAuditItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  loading: boolean;
  error: string | null;
}

export function useAuditItems(auditId: string | undefined, options: { mine?: boolean } = {}) {
  const mine = options.mine ?? false;
  const [state, setState] = useState<UseAuditItemsState>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 20,
    totalPages: 0,
    loading: !auditId,
    error: null,
  });

  const [page, setPage] = useState(1);

  const fetchItems = useCallback(
    async (pageNum: number = 1) => {
      if (!auditId) return;

      try {
        setState((prev) => ({ ...prev, loading: true, error: null }));
        const result = await auditApi.getAuditItems(auditId, pageNum, 20, mine);
        setState({
          items: result.items,
          total: result.pagination.total,
          page: result.pagination.page,
          pageSize: result.pagination.pageSize,
          totalPages: result.pagination.totalPages,
          loading: false,
          error: null,
        });
      } catch (error) {
        setState((prev) => ({
          ...prev,
          error: error instanceof Error ? error.message : 'Không tải được danh sách dòng kiểm kê',
          loading: false,
        }));
      }
    },
    [auditId, mine]
  );

  const goToPage = useCallback(
    (pageNum: number) => {
      setPage(pageNum);
      fetchItems(pageNum);
    },
    [fetchItems]
  );

  // Chủ cửa hàng gán dòng, phê duyệt hoặc từ chối thì danh sách tự cập nhật, không cần F5.
  // Sự kiện không mang dữ liệu để ghi vào state: API trả sẵn dòng đã format.
  useRealtimeInvalidate(
    auditId ? [{ table: 'stock_audit_items', filter: `audit_id=eq.${auditId}` }] : [],
    () => {
      void fetchItems(page);
    },
    [auditId]
  );

  // Load the first page on mount and whenever the audit or the "mine" filter changes
  useEffect(() => {
    if (!auditId) return;
    setPage(1);
    fetchItems(1);
  }, [auditId, fetchItems]);

  const updateItem = useCallback(
    async (
      itemId: string,
      countedQty: number,
      countedDamagedQty: number,
      discrepancyReason?: string | null,
      lot?: Pick<
        UpdateAuditItemRequest,
        'lotItemId' | 'newLotExpirationDate' | 'newLotManufacturingDate'
      >,
      /** The evidence photos of this count. At least one is required by the server. */
      images: File[] = []
    ) => {
      if (!auditId) return;

      try {
        const updated = await auditApi.updateCount(auditId, itemId, {
          countedQty,
          countedDamagedQty,
          discrepancyReason,
          ...lot,
        }, images);

        setState((prev) => ({
          ...prev,
          items: prev.items.map((item) => (item.id === itemId ? updated : item)),
        }));

        return updated;
      } catch (error) {
        throw error instanceof Error ? error : new Error('Không cập nhật được dòng kiểm kê');
      }
    },
    [auditId]
  );

  const submitItem = useCallback(
    async (itemId: string) => {
      if (!auditId) return;

      try {
        const updated = await auditApi.submitAuditItem(auditId, itemId);
        setState((prev) => ({
          ...prev,
          items: prev.items.map((item) => (item.id === itemId ? updated : item)),
        }));
        return updated;
      } catch (error) {
        throw error instanceof Error ? error : new Error('Không gửi duyệt được dòng kiểm kê');
      }
    },
    [auditId]
  );

  const recordCount = useCallback(
    async (variantId: string, countedQty: number, lotItemId?: string | null) => {
      if (!auditId) return;

      try {
        const item = await auditApi.recordCount(auditId, {
          variantId,
          countedQty,
          lotItemId,
        });

        setState((prev) => ({
          ...prev,
          items: [...prev.items, item],
          total: prev.total + 1,
        }));

        return item;
      } catch (error) {
        throw error instanceof Error ? error : new Error('Không ghi nhận được số đếm');
      }
    },
    [auditId]
  );

  return {
    ...state,
    page,
    goToPage,
    updateItem,
    submitItem,
    recordCount,
    refetch: () => fetchItems(page),
  };
}

import { useCallback, useEffect, useRef, useState } from "react";

import { scrapApi } from "@/api/scrap";
import type { ExpiringLotsSummary, LotFocus, LotStatus, ProductLotGroup } from "@/types/scrap";
import { useRealtimeInvalidate } from "@/hooks/use-realtime";
import { useAuth } from "@/hooks/use-auth";


/** Products shown per page. The server pages over products, so this is the page size. */
const PAGE_SIZE = 12;

const emptySummary: ExpiringLotsSummary = {
  healthy: 0,
  warning: 0,
  unusable: 0,
  quarantined: 0,
  scrapped: 0,
  total: 0,
};

/**
 * Products of one status, soonest expiry first. The page opens on HEALTHY; the "Cần xử lý" tab
 * leaves the status unset, which asks the server for WARNING, UNUSABLE and QUARANTINED.
 * One entry per product, each holding its SKUs and the lot items of each SKU.
 * Each lot item carries the scrap order it already has, so the page can point at it instead of
 * offering to create a second one.
 *
 * With `focusLotItemId` the first load asks the server where that lot sits. The answer names the
 * tab and page that hold it, so the list opens there instead of on HEALTHY; `focus` reports
 * whether the lot was found. Later loads follow the tab and page the user picks.
 */
export function useExpiringLots(focusLotItemId?: string) {
  const [status, setStatus] = useState<LotStatus | undefined>("HEALTHY");
  const [page, setPage] = useState(1);
  const [lots, setLots] = useState<ProductLotGroup[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<ExpiringLotsSummary>(emptySummary);
  const [focus, setFocus] = useState<LotFocus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The focus is asked once per value. A new focus (a second assignment, or the same notice
  // clicked again while the page is already open) must be asked again, so it is tracked by value.
  const pendingFocus = useRef(focusLotItemId);
  // The tab and page the focus answer already loaded, so setting them does not load the same page twice.
  const loadedKey = useRef<string | null>(null);

  const load = useCallback(async (options: { silent?: boolean } = {}) => {
    if (!options.silent) setLoading(true);
    setError(null);
    try {
      const asking = pendingFocus.current;
      const lotResult = await scrapApi.getExpiringProducts({
        status: asking ? undefined : status,
        skip: asking ? 0 : (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        focus: asking,
      });
      setLots(lotResult.lots);
      setTotal(lotResult.total);
      setSummary(lotResult.summary);
      if (asking) {
        pendingFocus.current = undefined;
        setFocus(lotResult.focus ?? { lotItemId: asking, found: false });
        if (lotResult.focus?.found && lotResult.focus.status) {
          loadedKey.current = `${lotResult.focus.status}|${lotResult.focus.page ?? 1}`;
          setStatus(lotResult.focus.status);
          setPage(lotResult.focus.page ?? 1);
        } else {
          // Not found: the server answered with the default "Cần xử lý" list, so show that tab.
          loadedKey.current = "undefined|1";
          setStatus(undefined);
          setPage(1);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải danh sách lô hàng.");
    } finally {
      if (!options.silent) setLoading(false);
    }
  }, [status, page]);

  useEffect(() => {
    const key = `${status}|${page}`;
    const alreadyLoaded = loadedKey.current === key;
    loadedKey.current = null;
    if (alreadyLoaded) return;
    void load();
  }, [load, status, page]);

  // A new ?focus= in the URL restarts the focus: the page may already be mounted with an older
  // value (a second assignment, or the notice clicked again), and without this the new lot would
  // never be opened. The first value is handled by the initial load, so only a change runs here.
  const lastFocus = useRef(focusLotItemId);
  useEffect(() => {
    if (lastFocus.current === focusLotItemId) return;
    lastFocus.current = focusLotItemId;
    pendingFocus.current = focusLotItemId;
    setFocus(null);
    if (focusLotItemId) void load();
  }, [focusLotItemId, load]);

  // Lô hàng bị đổi trạng thái (cách ly, hủy, hết hạn) hoặc có phiếu hủy mới thì danh sách
  // tự cập nhật, không cần F5. Tải lại kiểu lặng nên không làm nhảy màn hình.
  const { profile } = useAuth();
  const businessId = profile?.business?.id;

  useRealtimeInvalidate(
    businessId
      ? [
          { table: "product_lot_items", filter: `business_id=eq.${businessId}` },
          { table: "scrap_orders", filter: `business_id=eq.${businessId}` },
        ]
      : [],
    () => {
      void load({ silent: true });
    },
    [businessId]
  );

  const changeStatus = useCallback((next: LotStatus | undefined) => {
    setStatus(next);
    setPage(1);
  }, []);

  return {
    lots,
    total,
    summary,
    status,
    page,
    pageSize: PAGE_SIZE,
    totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    focus,
    loading,
    error,
    setError,
    changeStatus,
    goToPage: setPage,
    refetch: load,
  };
}

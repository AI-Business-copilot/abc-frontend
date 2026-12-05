import { useCallback, useEffect, useState } from "react";
import { salesApi, type SaleDetail } from "@/api/sales";

export function useSaleOrder(id: string, includeLedger: boolean) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ id: string; includeLedger: boolean; data?: SaleDetail; loading: boolean; error: string }>({ id, includeLedger, loading: true, error: "" });
  const reload = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setState(current => ({ id, includeLedger, data: current.id === id && current.data?.status === "COMPLETED" ? current.data : undefined, loading: true, error: "" }));
    salesApi.order(id, { includeLedger, signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setState({ id, includeLedger, data, loading: false, error: "" });
    }).catch(error => {
      if (!controller.signal.aborted) setState(current => ({ ...current, loading: false, error: error instanceof Error ? error.message : "Không thể tải hóa đơn." }));
    });
    return () => controller.abort();
  }, [id, includeLedger, revision]);
  return { data: state.id === id ? state.data : undefined, loading: state.id !== id || state.includeLedger !== includeLedger || state.loading, error: state.id === id ? state.error : "", reload };
}

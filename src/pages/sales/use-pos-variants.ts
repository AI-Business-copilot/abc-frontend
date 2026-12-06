import { useCallback, useEffect, useRef, useState } from "react";
import { salesApi } from "@/api/sales";
import type { SearchVariantsResponse } from "@/api/inventory";

// Keep only category metadata for this mounted POS. Stock and prices are always fetched.
export function usePosVariants(search: string, categoryId: string, allowed: boolean) {
  const categories = useRef<SearchVariantsResponse["categories"] | undefined>(undefined);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{
    data?: SearchVariantsResponse; error: string; loading: boolean;
  }>({ error: "", loading: true });
  const reload = useCallback(() => {
    categories.current = undefined;
    setRevision(value => value + 1);
  }, []);

  useEffect(() => {
    if (!allowed) {
      categories.current = undefined;
      setState({ error: "", loading: false });
      return;
    }
    const controller = new AbortController();
    const includeCategories = categories.current === undefined;
    setState(current => ({ ...current, error: "", loading: true }));
    salesApi.variants(search, categoryId, { signal: controller.signal, includeCategories })
      .then(result => {
        if (controller.signal.aborted) return;
        if (includeCategories) categories.current = result.categories;
        setState({ data: { ...result, categories: categories.current ?? [] }, error: "", loading: false });
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        setState(current => ({ ...current, error: error instanceof Error ? error.message : "Không thể tải sản phẩm.", loading: false }));
      });
    return () => controller.abort();
  }, [search, categoryId, allowed, revision]);

  return { ...state, reload };
}

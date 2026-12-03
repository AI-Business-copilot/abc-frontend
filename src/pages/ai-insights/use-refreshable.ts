import { useEffect, useState } from "react";

/**
 * Like a plain load, but the data on screen is never thrown away: a new request (a reload or changed inputs) leaves the
 * last answer in place while `refreshing` is true, so the page does not blink. A failed request keeps the last answer and
 * reports `error`. Late answers from an older request are ignored. With `enabled: false` nothing is requested.
 */
export function useRefreshable<T>(read: () => Promise<T>, deps: unknown[], options: { enabled?: boolean } = {}) {
  const enabled = options.enabled ?? true;
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [fetching, setFetching] = useState(enabled);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) { setFetching(false); return; }
    let active = true;
    setFetching(true);
    read()
      .then((value) => { if (active) { setData(value); setError(""); } })
      .catch((err: unknown) => { if (active) setError(err instanceof Error ? err.message : "Không thể tải dữ liệu."); })
      .finally(() => { if (active) setFetching(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps, revision]);
  return {
    data,
    error,
    /** The first answer has not arrived yet. */
    loading: fetching && data === undefined,
    /** An answer is on screen and a newer one is on its way. */
    refreshing: fetching && data !== undefined,
    /** The last request failed, so what is on screen may be out of date. */
    stale: error !== "" && data !== undefined,
    reload: () => setRevision((value) => value + 1),
  };
}

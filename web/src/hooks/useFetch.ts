import { useEffect, useState } from "react";

export function useFetch<T>(fetcher: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let stale = false;
    setLoading(true);
    fetcher()
      .then((result) => !stale && setData(result))
      .finally(() => !stale && setLoading(false));
    return () => {
      stale = true;
    };
  }, [...deps, reloads]);

  return { data, loading, reload: () => setReloads((n) => n + 1) };
}

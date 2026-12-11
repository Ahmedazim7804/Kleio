import { useEffect, useState } from "react";

// Runs `fetcher` whenever `deps` change or `reload()` is called.
// Responses that arrive after a newer request started are ignored.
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

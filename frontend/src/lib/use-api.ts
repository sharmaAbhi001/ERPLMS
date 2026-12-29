import { useCallback, useEffect, useState } from "react";
import { apiGet } from "@/lib/api";

/**
 * Loads one GET endpoint. While a new path loads, `data` is cleared so a page never
 * shows one school's figures under another school's name.
 */
export function useApi<T>(path: string) {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>({ path });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState({ path });
    apiGet<T>(path)
      .then((data) => active && setState({ path, data }))
      .catch((e: unknown) => active && setState({ path, error: e instanceof Error ? e.message : "Unknown error" }));
    return () => {
      active = false;
    };
  }, [path, attempt]);

  const current = state.path === path ? state : { path };
  return {
    data: current.data,
    error: current.error,
    loading: current.data === undefined && current.error === undefined,
    retry: useCallback(() => setAttempt((n) => n + 1), []),
  };
}

import { useEffect, useEffectEvent, useState } from "react";
import { errorMessage } from "@/lib/flow-format";

export function useResource<T>(key: string | number, load: () => Promise<T>, fallback?: string) {
  const [result, setResult] = useState<{ key: typeof key; data?: T; error?: string }>();
  const fetchResource = useEffectEvent(load);

  useEffect(() => {
    let current = true;
    fetchResource()
      .then((data) => { if (current) setResult({ key, data }); })
      .catch((error) => { if (current) setResult({ key, error: errorMessage(error, fallback) }); });
    return () => { current = false; };
  }, [key, fallback]);

  const active = result?.key === key ? result : undefined;
  return { data: active?.data, error: active?.error, loading: !active };
}

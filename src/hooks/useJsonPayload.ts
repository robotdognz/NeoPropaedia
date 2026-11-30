import { useEffect, useState } from 'preact/hooks';

import { cachedJsonPayload, loadJsonPayload } from '../utils/jsonPayload';

interface JsonPayloadState<T> {
  data: T | null;
  error: boolean;
}

export function useJsonPayload<T>(url: string): JsonPayloadState<T> {
  const [state, setState] = useState<JsonPayloadState<T>>({
    data: cachedJsonPayload<T>(url) ?? null,
    error: false,
  });

  useEffect(() => {
    let active = true;

    const cached = cachedJsonPayload<T>(url);
    if (cached) {
      setState({
        data: cached,
        error: false,
      });
      return () => {
        active = false;
      };
    }

    loadJsonPayload<T>(url)
      .then((data) => {
        if (!active) return;
        setState({
          data,
          error: false,
        });
      })
      .catch((error) => {
        if (!active) return;
        setState({
          data: null,
          error: true,
        });
      });

    return () => {
      active = false;
    };
  }, [url]);

  return state;
}

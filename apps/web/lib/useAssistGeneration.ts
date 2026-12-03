import { useLayoutEffect, useRef, useState } from 'react';

/** An in-flight generation can settle after the draft changes or its panel closes. */
export function useAssistGeneration() {
  const pending = useRef<{ outdated: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => () => {
    pending.current = null;
  }, []);

  function invalidate() {
    if (pending.current) pending.current.outdated = true;
  }

  async function generate<T>(
    load: () => Promise<T>,
    onResult: (result: T) => void,
    onError: (error: unknown) => void,
  ): Promise<void> {
    if (pending.current) return;
    const request = { outdated: false };
    pending.current = request;
    setBusy(true);
    try {
      const result = await load();
      if (pending.current === request && !request.outdated) onResult(result);
    } catch (error) {
      if (pending.current === request && !request.outdated) onError(error);
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  return { busy, generate, invalidate };
}

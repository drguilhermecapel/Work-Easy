import { useEffect, useMemo, useRef } from 'react';
import { searchServices } from '../../catalog/search';
import { useLexicalEngine } from '../../catalog/useLexicalEngine';
import { useRidesShown } from '../../lib/useRidesShown';

/** Three big options fit a small screen together with the field and "Continuar". */
export const SUGGESTIONS = 3;

/** The services for what is typed in "O que você precisa?". `waiting`: words without a service were here already. */
export const useServiceSearch = (query: string, waiting: boolean) => {
  const { engine, loading, failed, prime } = useLexicalEngine('cliente');
  const { shown } = useRidesShown();
  // The engine is asked for on the first focus of the field, which words brought by another screen never had
  const opened = useRef(waiting);
  useEffect(() => {
    if (opened.current) prime();
  }, [prime]);
  const matches = useMemo(
    () => searchServices(query, engine).slice(0, SUGGESTIONS),
    [query, engine],
  );
  return {
    engine,
    loading,
    failed,
    prime,
    matches,
    typed: query.trim().length >= 2,
    ride: shown && (engine?.isRide(query) ?? false),
    work: engine?.isWork(query) ?? false,
  };
};

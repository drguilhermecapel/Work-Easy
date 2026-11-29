import { useState } from 'react';
import { isFuture, toInstant } from '../../../components/mobility/modes/modeState';
import { TextInput } from './ui';

/** Evidence of the act and its validity: required on every proposal. */
export function useEvidence() {
  const [ref, setRef] = useState('');
  const [until, setUntil] = useState('');
  const instant = toInstant(until);
  return {
    ref: ref.trim(),
    instant,
    problem: !ref.trim() ? 'Informe a referência da evidência arquivada.' : !isFuture(instant) ? 'Informe uma validade futura.' : '',
    fields: (prefix: string) => (
      <>
        <TextInput id={prefix + '-evidencia'} label="Referência da evidência" value={ref} onChange={setRef} hint="O documento arquivado no repositório restrito. Referência de ensaio, fictícia ou de teste é recusada." />
        <TextInput id={prefix + '-validade'} label="Validade (horário de São Paulo)" type="datetime-local" value={until} onChange={setUntil} hint="No máximo 24 meses." />
      </>
    ),
  };
}

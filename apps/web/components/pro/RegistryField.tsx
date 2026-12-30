import React from 'react';
import { cidade } from '../../copy/cliente/cidade';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import Select from '../ui/Select';
import { simpleInput, simpleLabel } from '../ui/classes';

// São Paulo comes first: it is the city of the site, so the state of nearly every registry
const STATES = (Object.keys(cidade.estados) as Array<keyof typeof cidade.estados>)
  .sort((a, b) => Number(b === 'SP') - Number(a === 'SP'))
  .map(uf => ({ value: uf, label: cidade.estados[uf] }));

/** The registry a regulated occupation needs (plan QT-02): its number and state, checked later by the team. */
const RegistryField: React.FC<{
  id: string;
  /** "COREN", "Licença sanitária"; '' when the policy does not name it. */
  name: string;
  number: string;
  uf: string;
  /** Id of the line of the screen that says what is missing here: the number first, then the state. */
  missingId?: string;
  /** What to do without one, on a screen that is not the registration question by question. */
  without?: string;
  onNumber: (number: string) => void;
  onUf: (uf: string) => void;
}> = ({ id, name, number, uf, missingId, without = t.registroSem, onNumber, onUf }) => {
  const numberId = number.trim() ? undefined : missingId;
  return (
    <div className="space-y-4 text-base text-gray-700">
      <p id={`${id}-dica`}>{t.registroTexto(name)}</p>
      <div>
        <label htmlFor={id} className={simpleLabel}>{t.registroNumero}</label>
        <input
          id={id}
          type="text"
          autoComplete="off"
          className={simpleInput}
          value={number}
          aria-invalid={numberId ? true : undefined}
          aria-describedby={`${id}-dica ${id}-sem ${numberId ?? ''}`.trim()}
          onChange={e => onNumber(e.target.value)}
        />
      </div>
      <div role="group" aria-label={t.registroEstado} aria-describedby={numberId ? undefined : missingId}>
        <Select label={t.registroEstado} options={STATES} value={uf || null} onChange={onUf} />
      </div>
      <p id={`${id}-sem`}>{without}</p>
    </div>
  );
};

export default RegistryField;

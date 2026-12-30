import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { findOccupation } from '../../catalog';
import { BASIC_SERVICES, MAX_OTHER_SERVICES } from '../../config/basicServices';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import { useAsync } from '../../lib/useAsync';
import { getPolicies } from '../../services/providers';
import OccupationPicker from '../catalog/OccupationPicker';
import ErrorAlert from '../ErrorAlert';
import LinkButton from '../ui/LinkButton';
import OptionButton from '../ui/OptionButton';

const nameOf = (slug: string): string => findOccupation(slug)?.name ?? slug;

/**
 * The other services of a professional, besides the main one (DD252): the everyday ones a tap away, any other in the
 * full list. The main service is never among them, and each one is there once.
 */
const OtherServicesField: React.FC<{
  id: string;
  main: string;
  value: readonly string[];
  onChange: (value: string[]) => void;
  /** Where no registry number can be asked: a service that needs one is not taken, and the screen says where to add it. */
  withoutRegistry?: boolean;
}> = ({ id, main, value, onChange, withoutRegistry = false }) => {
  const [listOpen, setListOpen] = useState(false);
  // One taken off stays on the screen, or a mistaken tap could not be undone
  const [added, setAdded] = useState<readonly string[]>(value);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<unknown>(null);
  const shown = [...new Set([...BASIC_SERVICES, ...added, ...value])].filter(slug => slug !== main);
  const policies = useAsync(() => (withoutRegistry ? getPolicies([...BASIC_SERVICES]) : Promise.resolve(null)), String(withoutRegistry));
  const options = withoutRegistry ? shown.filter(slug => value.includes(slug) || policies.data?.[slug]?.requiresRegistry === false) : shown;
  const full = value.length >= MAX_OTHER_SERVICES;

  const add = (slug: string) => {
    if (slug === main) setNotice(t.outrosJaPrincipal(nameOf(slug)));
    else if (value.includes(slug)) setNotice(t.outrosJaEsta(nameOf(slug)));
    else if (full) setNotice(t.outrosLimite);
    else {
      onChange([...value, slug]);
      setAdded(list => [...list, slug]);
      setNotice(t.outrosEntrou(nameOf(slug)));
      setListOpen(false);
    }
  };

  const toggle = (slug: string) => {
    setNotice('');
    if (value.includes(slug)) onChange(value.filter(item => item !== slug));
    else if (full) setNotice(t.outrosLimite);
    else onChange([...value, slug]);
  };

  const pick = async (slug: string) => {
    setNotice('');
    setError(null);
    if (!withoutRegistry) return add(slug);
    try {
      const policy = (await getPolicies([slug]))[slug];
      if (policy?.requiresRegistry) setNotice(t.outrosPedeRegistro(nameOf(slug)));
      else add(slug);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div className="space-y-3">
      <ul aria-label={t.outrosOpcoes} className="space-y-2">
        {options.map(slug => (
          <li key={slug}>
            <OptionButton
              selected={value.includes(slug)}
              icon={<Plus size={20} aria-hidden="true" className="shrink-0 text-gray-500" />}
              onClick={() => toggle(slug)}
            >
              {nameOf(slug)}
            </OptionButton>
          </li>
        ))}
      </ul>
      <p role="status" className={notice ? 'text-base font-medium text-gray-800' : 'sr-only'}>{notice}</p>
      <ErrorAlert error={error} />
      <LinkButton className="text-base" aria-expanded={listOpen} aria-controls={`${id}-lista`} onClick={() => setListOpen(!listOpen)}>
        {listOpen ? t.fecharLista : t.outrosProcurar}
      </LinkButton>
      {listOpen && (
        <div id={`${id}-lista`}>
          <OccupationPicker id={`${id}-completa`} audience="profissional" label={t.listaRotulo} onSelect={item => void pick(item.slug)} />
        </div>
      )}
    </div>
  );
};

export default OtherServicesField;

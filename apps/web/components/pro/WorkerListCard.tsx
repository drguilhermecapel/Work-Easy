import React from 'react';
import SwitchProvider from './SwitchProvider';
import { Clock } from 'lucide-react';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import LinkButton from '../ui/LinkButton';
import { cardClassRoomy } from '../ui/classes';

/** The place in the waiting list of who works outside the launch cell, and the way to the registration once it opens. */
const WorkerListCard: React.FC<{
  occupation: string;
  /** '' while the list of districts does not answer. */
  district: string;
  opened: boolean;
  busy: boolean;
  /** Leaving the list was refused. */
  error: unknown;
  /** The districts did not load, so it is not known whether it opened. */
  districtsError: unknown;
  onRetry: () => void;
  onChange: () => void;
  onLeave: () => void;
}> = ({ occupation, district, opened, busy, error, districtsError, onRetry, onChange, onLeave }) => (
  <section aria-labelledby="trab-lista" className={`${cardClassRoomy} space-y-4`}>
    <h2 id="trab-lista" tabIndex={-1} className="flex items-center gap-2 text-lg font-bold text-gray-800 focus:outline-hidden">
      <Clock size={20} className="shrink-0 text-primary" aria-hidden="true" /> {opened ? t.abriuTitulo : t.naListaTitulo}
    </h2>
    <p className="text-base text-gray-700">{opened ? t.abriuTexto(occupation, district) : t.naListaTexto(occupation, district)}</p>
    <ErrorAlert error={districtsError} withAction onRetry={onRetry} />
    <ErrorAlert error={error} />
    <Button variant={opened ? 'simple' : 'simpleSecondary'} disabled={busy} onClick={onChange}>
      {opened ? t.abriuBotao : t.mudar}
    </Button>
    {!busy && <SwitchProvider />}
    <LinkButton className="text-base" disabled={busy} onClick={onLeave}>{t.sair}</LinkButton>
  </section>
);

export default WorkerListCard;

import React from 'react';
import { Link } from 'react-router-dom';
import { BriefcaseBusiness, CarFront, Check } from 'lucide-react';
import LargeChoice from '../ui/LargeChoice';
import { linkClass } from '../ui/classes';
import { useAuth } from '../../contexts/AuthContext';
import { porta } from '../../copy/trabalho/porta';
import { useRideNetwork } from '../../lib/useRideNetwork';
import { useRidesShown } from '../../lib/useRidesShown';
import { WORK_DOOR_TARGETS } from './workDoorTargets';

const Facts: React.FC<{ id: string; title: string; items: readonly string[] }> = ({ id, title, items }) => (
  <section aria-labelledby={id} className="space-y-2">
    <h2 id={id} className="text-lg font-semibold text-gray-800">
      {title}
    </h2>
    <ul className="space-y-2">
      {items.map(item => (
        <li key={item} className="flex items-start gap-3 text-base text-gray-700">
          <Check size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  </section>
);

/**
 * The door of /para-profissionais (plan QT-01): one question, two big choices that start at once, what it costs and a
 * few facts in plain words. Each choice is the start button of its path, so the main path is one tap and no login comes
 * before it. "Dirigir" is there only while the rides are part of the site (DD238) and, closed, says so before the tap.
 * The long page below keeps everything else.
 */
const WorkDoor: React.FC<{ title: string }> = ({ title }) => {
  const rides = useRideNetwork();
  const { shown } = useRidesShown();
  const { mode, authUser, provider } = useAuth();
  return (
    <header className="space-y-5">
      <h1 className="text-3xl font-bold text-gray-800">{title}</h1>
      <section aria-labelledby="porta-escolha" className="space-y-3">
        <h2 id="porta-escolha" className="text-lg font-semibold text-gray-800">
          {porta.pergunta}
        </h2>
        <LargeChoice
          to={WORK_DOOR_TARGETS.servicos}
          icon={<BriefcaseBusiness size={24} />}
          label={porta.servicos}
          description={porta.servicosDetalhe}
        />
        {shown && <LargeChoice
          to={WORK_DOOR_TARGETS.dirigir}
          icon={<CarFront size={24} />}
          label={porta.dirigir}
          description={rides.open ? porta.dirigirDetalhe : porta.dirigirFechado}
        />}
        {/* Not for who is signed in and never registered: the first choice above is theirs */}
        {mode === 'backend' && (!authUser || provider) && (
          <Link to={provider ? '/pro' : '/entrar?next=/pro'} className={`${linkClass} inline-flex min-h-11 items-center text-base`}>{porta.jaTenho}</Link>
        )}
      </section>
      <Facts id="porta-custo" title={porta.custoTitulo} items={porta.custo} />
      <Facts id="porta-fatos" title={porta.fatosTitulo} items={porta.fatos} />
    </header>
  );
};

export default WorkDoor;

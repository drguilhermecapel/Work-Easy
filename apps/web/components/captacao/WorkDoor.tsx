import React from 'react';
import { BriefcaseBusiness, CarFront, Check } from 'lucide-react';
import LargeChoice from '../ui/LargeChoice';
import { porta } from '../../copy/trabalho/porta';
import { WORK_DOOR_TARGETS } from './workDoorTargets';

/**
 * The door of /para-profissionais (plan QT-01): one question, two big choices that start at once, and three facts
 * in plain words. Each choice is the start button of its path, so the main path is one tap and no login comes
 * before it. The long page below keeps everything else.
 */
const WorkDoor: React.FC<{ title: string }> = ({ title }) => (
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
      <LargeChoice to={WORK_DOOR_TARGETS.dirigir} icon={<CarFront size={24} />} label={porta.dirigir} description={porta.dirigirDetalhe} />
    </section>
    <section aria-labelledby="porta-fatos" className="space-y-2">
      <h2 id="porta-fatos" className="text-lg font-semibold text-gray-800">
        {porta.fatosTitulo}
      </h2>
      <ul className="space-y-2">
        {porta.fatos.map(fact => (
          <li key={fact} className="flex items-start gap-3 text-base text-gray-700">
            <Check size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
            <span>{fact}</span>
          </li>
        ))}
      </ul>
    </section>
  </header>
);

export default WorkDoor;

import React, { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { features } from '../../config/features';
import { inicio as t } from '../../copy/trabalho/inicio';
import { conciergeLink } from '../../pages/cliente/concierge';
import { externalLinkProps } from '../../platform/external';
import { cardClassRoomy, simpleButton } from '../ui/classes';
import { HELP, type NextStep } from './nextStep';

/** One sentence and one button: what to do now (plan QT-07). */
const NextStepCard: React.FC<{ step: NextStep; children?: ReactNode }> = ({ step, children }) => {
  const phone = features.conciergeWhatsApp;
  return (
    <section aria-labelledby="pro-proximo" className={`${cardClassRoomy} space-y-4`}>
      <div>
        <p className="text-base text-gray-600">{t.proximo}</p>
        <h2 id="pro-proximo" className="text-xl font-bold text-gray-800">{step.title}</h2>
      </div>
      {step.reason && <p className="rounded-xl bg-amber-50 p-4 text-base text-amber-900">{t.motivo(step.reason)}</p>}
      <div className="space-y-1">
        {children}
        <p className="text-base text-gray-700">{step.text}</p>
      </div>
      {step.to === HELP && phone ? (
        <a {...externalLinkProps(conciergeLink(phone, t.ajudaMensagem))} className={simpleButton}>{step.button}</a>
      ) : (
        <Link to={step.to === HELP ? '/sac' : step.to} className={simpleButton}>{step.button}</Link>
      )}
    </section>
  );
};

export default NextStepCard;

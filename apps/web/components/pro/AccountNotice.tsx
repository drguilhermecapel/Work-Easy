import React from 'react';
import { Link } from 'react-router-dom';
import { features } from '../../config/features';
import { ganhos } from '../../copy/trabalho/ganhos';
import { conciergeLink } from '../../pages/cliente/concierge';
import { externalLinkProps } from '../../platform/external';
import { cardClassRoomy, simpleSecondaryButton } from '../ui/classes';

const t = ganhos.conta;

/** The person already said where to receive: it is being prepared, somebody has to help, or it works and the money waits there. */
const AccountNotice: React.FC<{ state: 'creating' | 'help' | 'active' }> = ({ state }) => {
  const phone = features.conciergeWhatsApp;
  if (state === 'creating') return <p role="status" className="text-base text-gray-700">{t.preparando}</p>;
  return (
    <div className={`${cardClassRoomy} space-y-3`}>
      <p className="text-base text-gray-700">{state === 'active' ? t.ondeFica : t.ajuda}</p>
      {phone ? (
        <a {...externalLinkProps(conciergeLink(phone, state === 'active' ? t.ondeFicaMensagem : t.ajudaMensagem))} className={simpleSecondaryButton}>{t.falar}</a>
      ) : (
        <Link to="/sac" className={simpleSecondaryButton}>{t.falar}</Link>
      )}
    </div>
  );
};

export default AccountNotice;

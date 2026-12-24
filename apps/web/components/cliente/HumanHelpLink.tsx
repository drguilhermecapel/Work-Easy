import React from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { features } from '../../config/features';
import { atendimento as t } from '../../copy/cliente/atendimento';
import { externalLinkProps } from '../../platform/external';
import { conciergeLink } from '../../pages/cliente/concierge';
import { simpleSecondaryButton } from '../ui/classes';

/** "Falar com uma pessoa" on WhatsApp with the booking number, also written on the screen; without a WhatsApp number, the help page. */
const HumanHelpLink: React.FC<{ occupationName: string; number: string }> = ({ occupationName, number }) => {
  const phone = features.conciergeWhatsApp;
  return (
    <div className="space-y-2">
      <p className="text-base text-gray-600">{t.numero(number)}</p>
      {phone ? (
        <a {...externalLinkProps(conciergeLink(phone, t.pessoaMensagem(occupationName, number)))} className={`${simpleSecondaryButton} gap-2`}>
          <MessageCircle size={18} aria-hidden="true" /> {t.pessoa}
        </a>
      ) : (
        <Link to="/sac" className="inline-flex min-h-11 items-center text-base text-primary underline">{t.sac}</Link>
      )}
    </div>
  );
};

export default HumanHelpLink;

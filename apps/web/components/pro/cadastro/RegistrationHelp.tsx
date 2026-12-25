import React from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { features } from '../../../config/features';
import { documentos as t } from '../../../copy/trabalho/documentos';
import { conciergeLink } from '../../../pages/cliente/concierge';
import { externalLinkProps } from '../../../platform/external';
import { simpleButton } from '../../ui/classes';

/** "Falar com uma pessoa", the way out of every screen of the registration; `main` when it is the only thing to do. */
const RegistrationHelp: React.FC<{ main?: boolean }> = ({ main = false }) => {
  const phone = features.conciergeWhatsApp;
  const look = main ? simpleButton : 'inline-flex min-h-11 items-center gap-2 text-base text-primary underline';
  return phone ? (
    <a {...externalLinkProps(conciergeLink(phone, t.pessoaMensagem))} className={look}>
      <MessageCircle size={18} aria-hidden="true" /> {t.pessoa}
    </a>
  ) : (
    <Link to="/sac" className={look}>{t.pessoa}</Link>
  );
};

export default RegistrationHelp;

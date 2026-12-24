import React from 'react';
import { MessageCircle, Phone } from 'lucide-react';
import { combinado as t } from '../../copy/cliente/combinado';
import { formatPhoneBR } from '../../lib/phone';
import { conciergeLink } from '../../pages/cliente/concierge';
import { simpleButton, simpleSecondaryButton } from '../ui/classes';

/**
 * Plan SC-08: WhatsApp (wa.me with a ready message) and a phone call, shown only after the accept, when the other
 * side's phone is readable (private.shares_contact). Without a phone, one line says who calls whom.
 */
const ContactBlock: React.FC<{
  phone: string | null;
  role: 'client' | 'provider';
  occupationName: string;
  when: string;
}> = ({ phone, role, occupationName, when }) => (
  <section aria-labelledby="combinado-contato" className="space-y-3">
    <h2 id="combinado-contato" className="text-lg font-bold text-gray-900">
      {role === 'client' ? t.contatoTitulo : t.contatoTituloCliente}
    </h2>
    {phone ? (
      <>
        <a
          href={conciergeLink(phone, t.mensagem(occupationName, when))}
          target="_blank"
          rel="noopener noreferrer"
          className={`${simpleButton} gap-2`}
        >
          <MessageCircle size={20} aria-hidden="true" /> {t.whatsapp}
        </a>
        <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className={`${simpleSecondaryButton} gap-2`}>
          <Phone size={20} aria-hidden="true" /> {t.ligar} · {formatPhoneBR(phone)}
        </a>
      </>
    ) : (
      <p className="text-base text-gray-700">{role === 'client' ? t.semTelefone : t.semTelefoneCliente}</p>
    )}
  </section>
);

export default ContactBlock;

import React from 'react';
import { MessageCircle, Phone } from 'lucide-react';
import { combinado as t } from '../../copy/cliente/combinado';
import { formatPhoneBR } from '../../lib/phone';
import { conciergeLink } from '../../pages/cliente/concierge';
import { simpleButton, simpleSecondaryButton } from '../ui/classes';

/**
 * WhatsApp (wa.me with a ready message) and a phone call. `main` paints WhatsApp as the main button of the screen; on
 * the screens of who works the main button is the next action of the job.
 */
export const ContactLinks: React.FC<{ phone: string; occupationName: string; when: string; main?: boolean }> = ({ phone, occupationName, when, main = false }) => (
  <>
    <a
      href={conciergeLink(phone, t.mensagem(occupationName, when))}
      target="_blank"
      rel="noopener noreferrer"
      className={`${main ? simpleButton : simpleSecondaryButton} gap-2`}
    >
      <MessageCircle size={20} aria-hidden="true" /> {t.whatsapp}
    </a>
    <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className={`${simpleSecondaryButton} gap-2`}>
      <Phone size={20} aria-hidden="true" /> {t.ligar} · {formatPhoneBR(phone)}
    </a>
  </>
);

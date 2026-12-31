import React from 'react';
import { Link } from 'react-router-dom';
import { inicio } from '../../copy/trabalho/inicio';
import { simpleButton, simpleSecondaryButton } from '../ui/classes';
import { RECEIVING } from './receivingAccount';

const t = inicio.passos.receber;

/** A job was accepted and its client cannot pay yet: the same sentence and the same way out of the card of the home. */
const ReceivingNotice: React.FC<{ main: boolean; sent: boolean }> = ({ main, sent }) => (
  <div className="space-y-3 rounded-2xl border border-amber-100 bg-amber-50 p-5">
    <p className="text-base text-gray-800">{sent ? t.emAnalise : t.texto}</p>
    {!sent && <Link to={RECEIVING} className={main ? simpleButton : simpleSecondaryButton}>{t.botao}</Link>}
  </div>
);

export default ReceivingNotice;

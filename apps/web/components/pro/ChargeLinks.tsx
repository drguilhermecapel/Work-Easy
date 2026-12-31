import React, { useId } from 'react';
import { cobrancas as t } from '../../copy/trabalho/cobrancas';
import { externalLinkProps } from '../../platform/external';
import { chargeWhatsAppUrl } from '../../services/charges';
import { simpleButton, simpleInput, simpleSecondaryButton } from '../ui/classes';
import MoreOptions from './MoreOptions';
import AsaasFinancialNotice from '../AsaasFinancialNotice';
import { CopyButton } from './ui';

interface Props {
  amountCents: number;
  invoiceUrl: string | null;
  pixPayload: string | null;
  pixQrCode: string | null;
}

/** How a charge gets to the client: the message ready in the WhatsApp of the person, or the code on this screen. */
const ChargeLinks: React.FC<Props> = ({ amountCents, invoiceUrl, pixPayload, pixQrCode }) => {
  const id = useId();
  const page = externalLinkProps(invoiceUrl);
  return (
    <div className="space-y-4">
      <AsaasFinancialNotice />
      {(invoiceUrl || pixPayload) && (
        <a {...externalLinkProps(chargeWhatsAppUrl({ amountCents, invoiceUrl, pixPayload }))} className={simpleButton}>{t.whatsapp}</a>
      )}
      {pixQrCode && (
        <div className="space-y-2">
          <p className="text-base text-gray-700">{t.leitura}</p>
          <img src={`data:image/png;base64,${pixQrCode}`} alt={t.codigoQr} width={208} height={208} className="rounded-lg border border-gray-200 bg-white p-1" />
        </div>
      )}
      <MoreOptions label={t.outrosJeitos}>
        {pixPayload && (
          <div className="space-y-2">
            <label htmlFor={id} className="block text-base font-semibold text-gray-800">{t.copiaCola}</label>
            <textarea id={id} readOnly rows={3} value={pixPayload} className={`${simpleInput} font-mono`} onFocus={e => e.currentTarget.select()} />
            <CopyButton text={pixPayload} label={t.copiar} />
          </div>
        )}
        {page && <a {...page} className={simpleSecondaryButton}>{t.pagina}</a>}
      </MoreOptions>
    </div>
  );
};

export default ChargeLinks;

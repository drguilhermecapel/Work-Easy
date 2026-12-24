import React, { useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { documentos } from '../../copy/trabalho/documentos';
import { externalLinkProps } from '../../platform/external';
import { recordConsent } from '../../services/account';
import FieldError from '../FieldError';
import BottomSheet from '../ui/BottomSheet';
import LinkButton from '../ui/LinkButton';
import { simpleSecondaryButton } from '../ui/classes';
import DocumentCapture from './DocumentCapture';

const t = documentos.antecedentes;
const OFFICIAL_SITE = 'https://www.gov.br/pt-br/servicos/emitir-certidao-de-antecedentes-criminais';

/**
 * What the certificate of criminal record is, where to get it and where to send it (plan QT-04). The consent is
 * recorded before the file leaves the device; without it, nothing is chosen or sent.
 */
const BackgroundCheckGuide: React.FC<{ userId: string; consented: boolean; onAccept: (file: File) => Promise<void> }> = ({
  userId,
  consented,
  onAccept,
}) => {
  const [checked, setChecked] = useState(false);
  const [missing, setMissing] = useState(false);
  const [reading, setReading] = useState(false);
  const recorded = useRef(consented);
  const box = useRef<HTMLInputElement>(null);

  const allowed = () => {
    if (consented || checked) return true;
    setMissing(true);
    box.current?.focus();
    return false;
  };

  const send = async (file: File) => {
    if (!recorded.current) {
      await recordConsent(userId, 'background_check', true);
      recorded.current = true;
    }
    await onAccept(file);
  };

  return (
    <div className="space-y-4 text-base text-gray-700">
      <p>{t.oQueE}</p>
      <div>
        <p className="font-semibold text-gray-800">{t.comoTitulo}</p>
        <ol className="mt-1 list-decimal space-y-1 pl-5">
          {t.como.map(line => <li key={line}>{line}</li>)}
        </ol>
      </div>
      <a {...externalLinkProps(OFFICIAL_SITE)} className={simpleSecondaryButton}>
        <ExternalLink size={18} aria-hidden="true" /> {t.site}
        <span className="sr-only"> ({t.novaJanela})</span>
      </a>
      <p>{t.estado}</p>
      {!consented && (
        <div>
          <label className="flex min-h-11 items-start gap-3">
            <input
              ref={box}
              type="checkbox"
              className="mt-0.5 h-6 w-6 shrink-0"
              checked={checked}
              aria-invalid={missing ? true : undefined}
              aria-describedby={missing ? 'antecedentes-autorizo-erro' : undefined}
              onChange={event => {
                setChecked(event.target.checked);
                setMissing(false);
              }}
            />
            <span>{t.autorizo}</span>
          </label>
          {missing && <FieldError id="antecedentes-autorizo-erro">{t.marque}</FieldError>}
          <LinkButton className="text-base" onClick={() => setReading(true)}>{t.lerTudo}</LinkButton>
        </div>
      )}
      <DocumentCapture id="antecedentes" fileFirst privacy={documentos.privacidadeCertidao} allowed={allowed} onAccept={send} />
      <BottomSheet open={reading} title={t.textoTitulo} onClose={() => setReading(false)}>
        <div className="space-y-3">{t.texto.map(line => <p key={line}>{line}</p>)}</div>
      </BottomSheet>
    </div>
  );
};

export default BackgroundCheckGuide;

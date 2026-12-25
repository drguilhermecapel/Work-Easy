import React, { useLayoutEffect, useRef, useState } from 'react';
import { ExternalLink, FileDown, FileUp } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { documentos } from '../../copy/trabalho/documentos';
import { useWhenHere } from '../../lib/whenHere';
import { externalLinkProps } from '../../platform/external';
import { recordConsent } from '../../services/account';
import FieldError from '../FieldError';
import BottomSheet from '../ui/BottomSheet';
import Button from '../ui/Button';
import LargeChoice from '../ui/LargeChoice';
import LinkButton from '../ui/LinkButton';
import { simpleButton } from '../ui/classes';
import DocumentCapture from './DocumentCapture';

const t = documentos.antecedentes;
const OFFICIAL_SITE = 'https://www.gov.br/pt-br/servicos/emitir-certidao-de-antecedentes-criminais';

/** Whether the person has it; how to get it; the authorization and the file. */
type Moment = 'pergunta' | 'como' | 'envio';

/** Kept in the history entry: the phone's Back returns one moment, and a reload after the official site stays there. */
interface GuideState {
  certidao?: { moment: Moment; /** Entries since the question. */ depth: number };
}

/**
 * The certificate of criminal record (plan QT-04), one thing at a time: first whether the person has it, then how to
 * get it, and only when sending the authorization and the file. The consent is recorded before the file leaves the
 * device; without it, nothing is chosen or sent.
 */
const BackgroundCheckGuide: React.FC<{ userId: string; consented: boolean; onAccept: (file: File) => Promise<void> }> = ({
  userId,
  consented,
  onAccept,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { moment, depth } = (location.state as GuideState | null)?.certidao ?? { moment: 'pergunta', depth: 0 };
  const [checked, setChecked] = useState(false);
  const [missing, setMissing] = useState(false);
  const [reading, setReading] = useState(false);
  const recorded = useRef(consented);
  const box = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(moment);
  const whenHere = useWhenHere();
  // Where the person is when the file has finished going up, which may not be where the sending began
  const behind = useRef(depth);
  useLayoutEffect(() => {
    behind.current = depth;
    if (shown.current !== moment) title.current?.focus();
    shown.current = moment;
  }, [moment, depth]);

  const open = (next: Moment) => {
    const { pathname, search, hash } = location;
    navigate({ pathname, search, hash }, { state: { ...(location.state as object | null), certidao: { moment: next, depth: depth + 1 } } satisfies GuideState });
  };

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
    // The moments behind belong to a step that is over: the phone's Back must not stop at them. Nor does going back
    // to the question take the focus, which is with the screen that tells what arrived. Who went to another screen in
    // the meantime stays there
    const steps = behind.current;
    if (steps > 0) {
      whenHere(() => {
        shown.current = 'pergunta';
        navigate(-steps);
      });
    }
  };

  const heading = (text: string) => (
    <h3 ref={title} tabIndex={-1} className="text-lg font-semibold text-gray-800 focus:outline-hidden">{text}</h3>
  );

  if (moment === 'pergunta') {
    return (
      <div className="space-y-4 text-base text-gray-700">
        <p>{t.oQueE}</p>
        {heading(t.pergunta)}
        <LargeChoice icon={<FileUp size={24} />} label={t.jaTenho} description={t.jaTenhoDetalhe} onClick={() => open('envio')} />
        <LargeChoice icon={<FileDown size={24} />} label={t.aindaNao} description={t.aindaNaoDetalhe} onClick={() => open('como')} />
      </div>
    );
  }
  if (moment === 'como') {
    return (
      <div className="space-y-4 text-base text-gray-700">
        {heading(t.comoTitulo)}
        <ol className="list-decimal space-y-1 pl-5">
          {t.como.map(line => <li key={line}>{line}</li>)}
        </ol>
        <div className="space-y-2">
          <a {...externalLinkProps(OFFICIAL_SITE)} className={simpleButton}>
            <ExternalLink size={20} aria-hidden="true" /> {t.site}
            <span className="sr-only"> ({t.novaJanela})</span>
          </a>
          <Button variant="simpleSecondary" onClick={() => open('envio')}>{t.baixei}</Button>
        </div>
        <p>{t.estado}</p>
      </div>
    );
  }
  return (
    <div className="space-y-4 text-base text-gray-700">
      {heading(t.envioTitulo)}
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
      <LinkButton className="text-base" onClick={() => open('como')}>{t.naoTenho}</LinkButton>
      <BottomSheet open={reading} title={t.textoTitulo} onClose={() => setReading(false)}>
        <div className="space-y-3">{t.texto.map(line => <p key={line}>{line}</p>)}</div>
      </BottomSheet>
    </div>
  );
};

export default BackgroundCheckGuide;

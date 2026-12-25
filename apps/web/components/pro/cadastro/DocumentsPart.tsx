import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { meuCadastro } from '../../../copy/trabalho/meuCadastro';
import { formatDateBR } from '../../../lib/timezone';
import { useAsync } from '../../../lib/useAsync';
import { latestConsents, listConsents } from '../../../services/account';
import { deleteProviderDocument, listMyDocuments, uploadProviderDocument, type ProviderDocumentRow } from '../../../services/providers';
import ErrorAlert from '../../ErrorAlert';
import PageStatus from '../../PageStatus';
import Button from '../../ui/Button';
import FoldRow from '../../ui/FoldRow';
import { askedDocuments, isToSend, type DocumentTarget } from '../documentQueue';
import { canRemoveDocument } from '../pendencies';
import { useProvider } from '../proContext';
import { ConfirmButton } from '../ui';
import DocumentStep from './DocumentStep';
import { documentWords } from './documentWords';
import { readPlan } from './registration';

const t = meuCadastro.documentos;

/** What was sent, file by file, with where each one stands and the way to send another. */
const DocumentsPart: React.FC = () => {
  const { provider, userId } = useProvider();
  const data = useAsync(async () => {
    const [plan, files, consents] = await Promise.all([readPlan(provider.id), listMyDocuments(provider.id), listConsents(userId)]);
    return { plan, files, consent: latestConsents(consents).background_check?.granted };
  }, provider.id);
  /** What just happened to a file. Said in its row, and takes the focus: the button that did it is gone. */
  const [news, setNews] = useState<{ id: string; text?: string; error?: unknown } | null>(null);
  const said = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => said.current?.focus(), [news]);
  /** The file already sent that the person wants to replace. */
  const [again, setAgain] = useState<string | null>(null);
  const sending = useRef<HTMLDivElement>(null);
  // What "Enviar outro" opens would start under the bottom menu on a small screen
  useEffect(() => {
    if (again) sending.current?.scrollIntoView?.({ block: 'center' });
  }, [again]);

  if (!data.data) {
    return data.error ? <ErrorAlert error={data.error} withAction onRetry={data.reload} /> : <PageStatus />;
  }
  const { plan, files, consent } = data.data;
  const withdrawn = consent === false;
  const asked = askedDocuments(plan, provider.status, withdrawn);
  // A draft is asked for few files but may take back any it sent: the consent of the certificate says so
  const early = askedDocuments(plan, 'approved', withdrawn).filter(item => item.state !== 'missing' && !asked.some(({ id }) => id === item.id));

  const send = async (item: DocumentTarget, file: File) => {
    await uploadProviderDocument({ step: item.step, file, part: item.part });
    setNews({ id: item.id, text: t.recebido });
    setAgain(null);
    data.reload();
  };
  const remove = async (item: DocumentTarget, file: ProviderDocumentRow) => {
    try {
      await deleteProviderDocument(file);
      setNews({ id: item.id, text: t.removido });
      data.reload();
    } catch (error) {
      setNews({ id: item.id, error });
    }
  };

  const row = (item: DocumentTarget) => {
    const file = files.find(({ step, part }) => step === item.step && (!item.part || !part || part === item.part));
    const told = news?.id === item.id ? news : null;
    const replacing = again === item.id;
    return (
      <FoldRow
        key={item.id}
        title={
          <>
            {item.part === 'selfie' ? t.selfie : documentWords(plan, item).title}
            <span className="block font-normal text-gray-600">{item.withdrawn ? t.semAutorizacao : t.estados[item.state]}</span>
          </>
        }
      >
        <div className="space-y-4 px-4 pb-4">
          {told?.text && (
            <p ref={said} role="status" tabIndex={-1} className="text-base font-semibold text-green-800 focus:outline-hidden">{told.text}</p>
          )}
          <ErrorAlert error={told?.error} />
          {/* While the list is read again, the row would still ask for what has just arrived */}
          {!(told && data.loading) && (
            <>
              {file && item.state !== 'missing' && (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-base text-gray-700">{t.enviadoEm(formatDateBR(file.created_at))}</p>
                  {canRemoveDocument(provider, file) && (
                    <ConfirmButton label={t.remover} question={t.removerPergunta} confirmLabel={t.removerSim} onConfirm={() => remove(item, file)} />
                  )}
                </div>
              )}
              {!isToSend(item) && (
                <Button
                  variant="simpleSecondary"
                  aria-expanded={replacing}
                  onClick={() => {
                    setAgain(replacing ? null : item.id);
                    setNews(null);
                  }}
                >
                  {t.enviarOutro}
                </Button>
              )}
              {(isToSend(item) || replacing) && (
                <div ref={replacing ? sending : undefined} className="space-y-4">
                  <DocumentStep item={item} plan={plan} userId={userId} consented={consent === true} onAccept={sent => send(item, sent)} />
                </div>
              )}
            </>
          )}
        </div>
      </FoldRow>
    );
  };

  return (
    <>
      <ErrorAlert error={data.error} withAction onRetry={data.reload} />
      <p className="text-base text-gray-700">{asked.length > 0 ? t.texto : t.nenhum}</p>
      <div className="-mx-4 -mb-4 divide-y divide-gray-100 border-t border-gray-100">{[...asked, ...early].map(row)}</div>
    </>
  );
};

export default DocumentsPart;
